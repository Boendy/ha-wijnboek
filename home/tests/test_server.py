"""Draaien: python3 home/tests/test_server.py (vereist PyJWT[crypto] en websockets). Alle namen en afspraken zijn verzonnen."""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from urllib.parse import quote
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nep

SERVER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "server.py")
BASE = "http://127.0.0.1:18499"
ANNA, TOM = {"X-Remote-User-Id": "id-anna"}, {"X-Remote-User-Id": "id-tom"}
G, PRIVE = "gezin@group", "tom@prive"
VANDAAG = datetime.now(ZoneInfo("Europe/Amsterdam")).date()
SLEUTEL = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
    serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()


def dag(n):
    return (VANDAAG + timedelta(days=n)).isoformat()


def call(pad, body=None, wie=TOM, base=BASE):
    req = urllib.request.Request(f"{base}/api/{pad}", headers=wie, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def wacht(f, tot=6):
    eind = time.time() + tot
    while time.time() < eind:
        if x := f():
            return x
        time.sleep(.05)
    raise AssertionError("duurde te lang")


def start(tmp, poort, ingress, omg):
    with open(os.path.join(tmp, "options.json"), "w") as f:
        json.dump({"personen": [{"naam": "Tom", "email": "tom@example.com", "ha_gebruiker": "id-tom", "melding": "notify.telefoon_tom"},
                                {"naam": "Anna", "ha_gebruiker": "id-anna", "melding": "telefoon_anna", "start": "agenda"}],
                   "kinderen": [{"naam": "Fien", "kleur": "#d6107f"}, {"naam": "Bo", "kleur": "#1f7a4d"}], "adres": "https://home.example.com"}, f)
    p = subprocess.Popen([sys.executable, SERVER], env={**os.environ, **omg, "HOME_OPTIONS": f"{tmp}/options.json", "HOME_DB": f"{tmp}/home.db",
                         "HOME_BACKUP_DIR": f"{tmp}/backup", "HOME_PORT": str(poort), "HOME_INGRESS_IP": ingress, "HOME_TIK": "0.2"})
    for _ in range(100):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{poort}/start.html", timeout=1).close()
            break
        except OSError:
            time.sleep(.1)
    return p


class Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        nep.Google.agendas = {G: {}, PRIVE: {}}
        omg = nep.start()
        cls.tmp, cls.tmp2 = tempfile.TemporaryDirectory(), tempfile.TemporaryDirectory()
        cls.p = [start(cls.tmp.name, 18499, "127.0.0.1", omg), start(cls.tmp2.name, 18498, "10.9.9.9", omg)]
        assert call("google/sleutel", {"client_email": "x@y.nl", "private_key": SLEUTEL})[0] == 400
        assert call("google/sleutel", {"client_email": "home@proef.iam.gserviceaccount.com", "private_key": SLEUTEL})[0] == 200
        for v in (TOM, ANNA):  # geen stille uren, anders hangt de uitslag van de klok af
            assert call("voorkeur", {"avond": "23:59", "stilVan": "00:00", "stilTot": "00:00", "toets": True, "anders": True}, v)[0] == 200
        assert call("google/agenda", {"id": G, "gezin": True})[0] == 200
        assert call("google/agenda", {"id": PRIVE})[0] == 200

    @classmethod
    def tearDownClass(cls):
        for p in cls.p:
            p.terminate()
            p.wait()

    def zet(self, cal, e):
        nep.Google.agendas[cal][e["id"]] = e
        self.assertEqual(call("sync", {})[0], 200)

    def taken(self, wie=TOM):
        return {t["id"]: t for t in call("alles", wie=wie)[1]["taken"]}

    def melding(self, dienst, stuk, na=0):
        return wacht(lambda: next((b for d, b in nep.HA.meldingen[na:] if d == dienst and stuk in b["title"] + b["message"]), None))

    def druk(self, b, keuze):
        nep.druk(next(a["action"] for a in b["data"]["actions"] if a["action"].endswith("_" + keuze)))

    def test_toegang(self):
        self.assertEqual(call("alles", wie={})[0], 403)
        self.assertEqual(call("alles", wie={"X-Remote-User-Id": "ander"})[0], 403)
        self.assertEqual(call("sync", {}, {**TOM, "Sec-Fetch-Site": "cross-site"})[0], 403)
        buiten = "http://127.0.0.1:18498"  # niet via Home Assistant: de kop met een gebruiker telt dan niet
        self.assertEqual(call("alles", base=buiten)[0], 404)
        self.assertEqual(call("alles", base=buiten + "/app")[0], 403)
        self.assertNotIn("PRIVATE KEY", json.dumps(call("alles")[1]))
        with urllib.request.urlopen(buiten + "/sw.js") as r:  # moet op / staan om de hele site te mogen bedienen
            self.assertIn("javascript", r.headers["Content-Type"])
        with urllib.request.urlopen(buiten + "/app/") as r:
            self.assertIn(f'data-app="{call("alles")[1]["app"]}"', r.read().decode())
        with urllib.request.urlopen(buiten + "/") as r:
            self.assertIn("Inloggen", r.read().decode())

    def test_prive_agenda_ziet_alleen_de_eigenaar(self):
        self.zet(PRIVE, nep.event("geheim", "Sollicitatie", dag(3), "10:00", "11:00"))
        self.assertIn("Sollicitatie", json.dumps(call("alles")[1]))
        self.assertNotIn("Sollicitatie", json.dumps(call("alles", wie=ANNA)[1]))
        self.assertEqual(call("afspraak/weg", {"afspraak": [PRIVE, "geheim"]}, ANNA)[0], 400)

    def test_eerste_scherm(self):
        self.assertEqual([call("alles", wie=w)[1]["start"] for w in (TOM, ANNA)], ["overzicht", "agenda"])
        self.assertEqual(call("start", {"scherm": "meer"}, TOM)[0], 400)
        self.assertEqual(call("start", {"scherm": "agenda"}, TOM)[0], 200)
        self.assertEqual(call("start", {"scherm": "overzicht"}, ANNA)[0], 200)
        self.assertEqual([call("alles", wie=w)[1]["start"] for w in (TOM, ANNA)], ["agenda", "overzicht"])

    def test_kan_jij_ja_via_de_melding(self):
        self.zet(G, nep.event("hockey", "Fien hockey", dag(4), "16:30", "17:30"))
        self.assertEqual(call("kanjij", {"afspraak": [G, "hockey"], "wat": "brengen", "wie": "tom"}, ANNA)[0], 200)
        self.assertEqual(call("kanjij", {"afspraak": [G, "hockey"], "wat": "brengen", "wie": "tom"}, ANNA)[0], 400)  # niet dubbel
        b = self.melding("telefoon_tom", "Fien hockey brengen")
        self.assertEqual(b["title"], "Anna: kan jij?")
        wacht(lambda: nep.verbonden)
        self.druk(b, "ja")
        self.melding("telefoon_anna", "Tom doet het")
        self.assertEqual(nep.Google.agendas[G]["hockey"]["summary"], "Fien hockey | Tom brengt")
        call("sync", {})
        mijn = [t for t in self.taken().values() if t["afspraak"] == [G, "hockey"]]
        self.assertEqual([(t["status"], t["wie"], t["op"], t["tijd"]) for t in mijn], [("open", "tom", dag(4), "16:30")])
        nep.Google.agendas[G]["hockey"] |= {"start": {"dateTime": f"{dag(5)}T18:00:00+01:00"}, "end": {"dateTime": f"{dag(5)}T19:00:00+01:00"}}
        call("sync", {})
        self.assertEqual(self.taken()[mijn[0]["id"]]["op"], dag(5))  # de taak verhuist mee
        call(f"taak/{mijn[0]['id']}/weg", {})
        self.assertEqual(nep.Google.agendas[G]["hockey"]["summary"], "Fien hockey")

    def test_kan_jij_nee(self):
        self.zet(G, nep.event("zwem", "Bo zwemmen", dag(6), "09:00", "10:00"))
        tid = call("kanjij", {"afspraak": [G, "zwem"], "wat": "halen", "wie": "anna"})[1]["id"]
        self.assertEqual(call(f"taak/{tid}/antwoord", {"keuze": "ja"}, TOM)[0], 400)  # alleen wie gevraagd is
        self.assertEqual(call(f"taak/{tid}/antwoord", {"keuze": "nee"}, ANNA)[0], 200)
        self.melding("telefoon_tom", "Anna kan niet")
        self.assertEqual(nep.Google.agendas[G]["zwem"]["summary"], "Bo zwemmen")

    def test_taak_uit_de_agenda(self):
        self.zet(G, nep.event("dans", "Fien dans | tom brengt, oma haalt", dag(2), "15:00", "16:00"))
        t = next(t for t in self.taken().values() if t["afspraak"] == [G, "dans"])
        self.assertEqual((t["wat"], t["soort"], t["wie"], t["status"]), ("Fien dans brengen", "brengen", "tom", "open"))
        self.zet(G, nep.event("dans", "Fien dans | oma brengt", dag(2), "15:00", "16:00"))
        self.assertNotIn(t["id"], self.taken())

    def test_taak_in_google_en_terug(self):
        tid = call("taak", {"wat": "Cadeautje kopen", "wie": "tom", "op": dag(5), "notitie": "feestje Bo", "inAgenda": True})[1]["id"]
        eid = self.taken()[tid]["google"][1]
        self.assertEqual(nep.Google.agendas[G][eid]["summary"], "Tom cadeautje kopen | feestje Bo")
        call("sync", {})
        self.assertIn(tid, self.taken())
        nep.Google.agendas[G][eid] |= {"start": {"date": dag(7)}, "end": {"date": dag(8)}}
        call("sync", {})
        self.assertEqual(self.taken()[tid]["op"], dag(7))
        call(f"taak/{tid}/klaar", {})
        self.assertTrue(nep.Google.agendas[G][eid]["summary"].startswith("✓ "))
        call(f"taak/{tid}/open", {})
        nep.Google.agendas[G][eid]["status"] = "cancelled"
        call("sync", {})
        self.assertNotIn(tid, self.taken())

    def keren(self, rid):
        return [a for a in call("alles")[1]["afspraken"] if a["reeks"] == rid]

    def test_reeks(self):
        nieuw = {"titel": "Bo judo | Tom brengt", "op": dag(3), "tijd": "16:00", "eind": "17:00", "herhaal": "week", "tot": dag(31)}
        self.assertEqual(call("afspraak", {**nieuw, "tot": dag(1)})[0], 400)
        rid = call("afspraak", nieuw)[1]["afspraak"][1]
        keren = self.keren(rid)
        self.assertEqual([a["op"] for a in keren], [dag(3 + 7 * n) for n in range(5)])
        self.assertEqual(call(f"reeks?agenda={quote(G)}&id={quote(keren[1]['id'])}")[1], {"herhaal": "week", "tot": dag(31)})
        # een eigen taak bij de tweede keer verhuist mee als de hele reeks een dag en een uur later wordt
        tid = call("taak", {"wat": "Judopak wassen", "wie": "tom", "soort": "tas", "afspraak": [G, keren[1]["id"]], "op": dag(9)})[1]["id"]
        wijzig = {"afspraak": [G, keren[1]["id"]], "titel": "Bo judo | Tom brengt", "op": dag(11), "tijd": "17:00", "eind": "18:00", "alle": True, "herhaal": "week", "tot": dag(31)}
        self.assertEqual(call("afspraak", wijzig)[0], 200)
        keren = self.keren(rid)
        self.assertEqual([(a["op"], a["tijd"], a["eind"]) for a in keren], [(dag(4 + 7 * n), "17:00", "18:00") for n in range(4)])
        self.assertEqual(self.taken()[tid]["afspraak"], [G, keren[1]["id"]])
        self.assertEqual(len([t for t in self.taken().values() if t["wat"] == "Bo judo brengen"]), 4)  # niets dubbel
        # vanaf de derde keer weg, en weer terug
        terug = call("afspraak/weg", {"afspraak": [G, keren[2]["id"]], "volgende": True})[1]
        self.assertEqual([a["op"] for a in self.keren(rid)], [dag(4), dag(11)])
        self.assertEqual(call("afspraak/terug", terug)[0], 200)
        self.assertEqual(len(self.keren(rid)), 4)
        self.assertEqual(call("afspraak/terug", {**terug, "herhaling": ["iets anders"]})[0], 400)
        # vanaf de eerste keer weg is de hele reeks weg
        terug = call("afspraak/weg", {"afspraak": [G, keren[0]["id"]], "volgende": True})[1]
        self.assertEqual(self.keren(rid), [])
        call("afspraak/terug", terug)
        self.assertEqual(len(self.keren(rid)), 4)
        call("afspraak/weg", {"afspraak": [G, keren[0]["id"]], "volgende": True})

    def test_wie_brengt_en_wie_haalt(self):
        self.zet(G, nep.event("rit", "Bo hockey | veld 2", dag(5), "16:30", "17:30"))
        ref = [G, "rit"]
        titel = lambda: nep.Google.agendas[G]["rit"]["summary"]
        mijn = lambda: sorted((t["soort"], t["wie"], t["status"]) for t in self.taken().values() if t["afspraak"] == ref)
        self.assertEqual(call("ikdoedit", {"afspraak": ref, "wat": "brengen"})[0], 200)
        self.assertEqual(call("anderdoet", {"afspraak": ref, "wat": "halen", "naam": "oma, Riet"})[0], 200)
        self.assertEqual(titel(), "Bo hockey | veld 2, Tom brengt, oma Riet haalt")
        self.assertEqual(next(a["rit"] for a in call("alles")[1]["afspraken"] if a["id"] == "rit"), {"brengen": "Tom", "halen": "oma Riet"})
        self.assertEqual(mijn(), [("brengen", "tom", "open")])
        # Anna neemt het over: pas bij ja verandert de afspraak, en dan is Tom eraf
        self.assertEqual(call("kanjij", {"afspraak": ref, "wat": "brengen", "wie": "anna"})[0], 200)
        self.assertIn("Tom brengt", titel())
        vraag = next(t["id"] for t in self.taken().values() if t["afspraak"] == ref and t["status"] == "gevraagd")
        call(f"taak/{vraag}/antwoord", {"keuze": "ja"}, ANNA)
        self.assertEqual(titel(), "Bo hockey | veld 2, oma Riet haalt, Anna brengt")
        self.assertEqual(mijn(), [("brengen", "anna", "open")])
        # een open vraag vervalt als iemand anders het doet, en 'toch niemand' haalt de naam weg
        call("kanjij", {"afspraak": ref, "wat": "halen", "wie": "anna"})
        call("anderdoet", {"afspraak": ref, "wat": "halen", "naam": "opa"})
        call("anderdoet", {"afspraak": ref, "wat": "brengen", "naam": ""})
        self.assertEqual((titel(), mijn()), ("Bo hockey | veld 2, opa haalt", []))
        self.assertEqual([call("anderdoet", {"afspraak": ref, "wat": w, "naam": n})[0] for w, n in (("halen", "Anna"), ("oefenen", "opa"))], [400, 400])

    def test_brengen_bij_een_reeks(self):
        rid = call("afspraak", {"titel": "Fien judo", "op": dag(3), "tijd": "16:00", "eind": "17:00", "herhaal": "week", "tot": dag(24)})[1]["afspraak"][1]
        refs = [[G, a["id"]] for a in self.keren(rid)]
        titels = lambda: [a["titel"] for a in self.keren(rid)]
        mijn = lambda wie: len([t for t in self.taken().values() if t["afspraak"] in refs and t["wie"] == wie and t["status"] == "open"])
        call("anderdoet", {"afspraak": refs[2], "wat": "brengen", "naam": "opa"})
        self.assertEqual(call("ikdoedit", {"afspraak": refs[0], "wat": "brengen", "alle": True})[0], 200)
        self.assertEqual(titels(), ["Fien judo | Tom brengt", "Fien judo | Tom brengt", "Fien judo | opa brengt", "Fien judo | Tom brengt"])  # opa blijft
        self.assertEqual(mijn("tom"), 3)
        self.assertEqual(call("kanjij", {"afspraak": refs[1], "wat": "brengen", "wie": "anna", "alle": True})[0], 200)
        vraag = next(t for t in self.taken().values() if t["afspraak"] == refs[1] and t["status"] == "gevraagd")
        self.assertEqual(vraag["notitie"], "Voor alle keren")
        call(f"taak/{vraag['id']}/antwoord", {"keuze": "ja"}, ANNA)
        self.assertEqual(titels(), ["Fien judo | Anna brengt", "Fien judo | Anna brengt", "Fien judo | opa brengt", "Fien judo | Anna brengt"])
        self.assertEqual((mijn("tom"), mijn("anna")), (0, 3))
        call("sync", {})
        self.assertEqual((mijn("tom"), mijn("anna")), (0, 3))
        call("anderdoet", {"afspraak": refs[0], "wat": "brengen", "naam": "", "alle": True})
        self.assertEqual((titels()[0], mijn("anna")), ("Fien judo", 0))
        call("afspraak/weg", {"afspraak": refs[0], "volgende": True})

    def test_namen_van_iemand_anders(self):
        for n in ("oma Riet", "Buurman", "OMA riet"):
            self.assertEqual(call("helper", {"naam": n})[0], 200)
        self.assertEqual(call("alles", wie=ANNA)[1]["helpers"], ["Buurman", "OMA riet"])
        self.assertEqual([call("helper", {"naam": n})[0] for n in ("Tom", " ")], [400, 400])
        call("helper/weg", {"naam": "buurman"})
        self.assertEqual(call("alles")[1]["helpers"], ["OMA riet"])

    def test_oppas_bij_een_reeks(self):
        def maak():
            rid = call("afspraak", {"titel": "Bo zwemles", "op": dag(3), "tijd": "16:00", "eind": "17:00", "herhaal": "week", "tot": dag(24)})[1]["afspraak"][1]
            ref = [G, self.keren(rid)[0]["id"]]
            return rid, call("taak", {"wat": "Oppas regelen", "wie": "tom", "soort": "oppas", "afspraak": ref})[1]["id"]
        titels = lambda rid: [a["titel"] for a in self.keren(rid)]
        rid, tid = maak()
        self.assertEqual(call(f"taak/{tid}/klaar", {"oppas": "oma"})[0], 200)
        self.assertEqual(titels(rid), ["Bo zwemles | oppas oma"] + ["Bo zwemles"] * 3)
        # alsnog voor alle keren: niets dubbel, en een keer met een eigen titel gaat ook mee
        call(f"taak/{tid}/open", {})
        call("afspraak", {"afspraak": [G, self.keren(rid)[2]["id"]], "titel": "Bo diploma", "op": dag(17), "tijd": "16:00", "eind": "17:00"})
        self.assertEqual(call(f"taak/{tid}/klaar", {"oppas": "oma", "alle": True})[0], 200)
        self.assertEqual(titels(rid), ["Bo zwemles | oppas oma", "Bo zwemles | oppas oma", "Bo diploma | oppas oma", "Bo zwemles | oppas oma"])
        self.assertEqual(self.taken()[tid]["status"], "klaar")
        call("afspraak/weg", {"afspraak": [G, self.keren(rid)[0]["id"]], "volgende": True})

    def test_losse_afspraak_gaat_herhalen(self):
        ref = call("afspraak", {"titel": "Fien turnen", "op": dag(5), "tijd": "15:00", "eind": "16:00"})[1]["afspraak"]
        self.assertEqual(call("afspraak", {"afspraak": ref, "titel": "Fien turnen", "op": dag(5), "tijd": "15:00", "eind": "16:00", "herhaal": "2weken"})[0], 200)
        keren = self.keren(ref[1])
        self.assertEqual([a["op"] for a in keren[:3]], [dag(5), dag(19), dag(33)])
        call("afspraak/weg", {"afspraak": [G, keren[0]["id"]], "volgende": True})

    def test_oefenen(self):
        self.zet(G, nep.event("toets", "Fien toets Engels", dag(10), "08:00", "09:00"))
        a = next(a for a in call("alles")[1]["afspraken"] if a["id"] == "toets")
        self.assertEqual((a["voorstel"], a["anders"], a["wie"]), (["oefenen"], True, ["Fien"]))
        plan = call(f"oefenplan?agenda={quote(G)}&id=toets")[1]["momenten"]
        self.assertEqual(len(plan), 3)
        self.assertEqual(call("oefenen", {"afspraak": [G, "toets"], "momenten": [{"op": dag(11), "tijd": "18:00"}]})[0], 400)
        self.assertEqual(call("oefenen", {"afspraak": [G, "toets"], "momenten": plan})[0], 200)
        for cal in (G, PRIVE):  # oefenen staat alleen in home
            self.assertFalse([e for e in nep.Google.agendas[cal].values() if "oefenen" in e.get("summary", "").lower()])
        t = next(t for t in self.taken().values() if t["notitie"] == "Engels 3 van 3")
        self.assertEqual(call("taak", {**t, "inAgenda": True})[0], 200)
        self.assertIsNone(self.taken()[t["id"]]["google"])
        opnieuw = call(f"oefenplan?agenda={quote(G)}&id=toets")[1]["momenten"]
        self.assertFalse([m for m in opnieuw if m in plan])  # die tijden zijn nu bezet
        call("sync", {})
        d = call("alles")[1]
        self.assertEqual(next(a for a in d["afspraken"] if a["id"] == "toets")["voorstel"], [])
        self.assertEqual(sorted((t["op"], t["tijd"]) for t in d["taken"] if t["soort"] == "oefenen"), [(m["op"], m["tijd"]) for m in plan])

    def test_herinnering_komt_terug(self):
        nu = datetime.now(ZoneInfo("Europe/Amsterdam"))
        tid = call("taak", {"wat": "Tas inpakken", "wie": "tom", "op": dag(0), "tijd": "00:00"})[1]["id"]
        self.assertGreater(self.taken()[tid]["volgende"], nu.timestamp())
        import sqlite3
        with sqlite3.connect(os.path.join(self.tmp.name, "home.db"), timeout=10) as c:
            c.execute("UPDATE taken SET data=json_set(data,'$.volgende',1) WHERE id=?", (tid,))
        b = self.melding("telefoon_tom", "Tas inpakken")
        self.assertEqual([a["title"] for a in b["data"]["actions"]], ["Gedaan", "Over een uur", "Morgen weer"])
        wacht(lambda: self.taken()[tid]["volgende"] > nu.timestamp() + 3500)
        self.druk(b, "klaar")
        wacht(lambda: self.taken()[tid]["status"] == "klaar")
        self.assertIsNone(self.taken()[tid]["volgende"])

    def test_google_stuk(self):
        self.zet(G, nep.event("storing", "Bo judo", dag(3), "18:00", "19:00"))
        nep.Google.stuk = True
        try:
            voor = set(self.taken())
            self.assertEqual(call("taak", {"wat": "Iets", "wie": "tom", "op": dag(5), "inAgenda": True})[0], 400)
            self.assertEqual(set(self.taken()), voor)
            self.assertEqual(call("sync", {})[0], 200)
            d = call("alles")[1]
            self.assertTrue(any(a["id"] == "storing" for a in d["afspraken"]))  # wat er was blijft staan
            self.assertEqual(len(d["koppeling"]["sync"]["fouten"]), 2)
        finally:
            nep.Google.stuk = False

    def test_uitgevallen_training(self):
        reeks = [nep.event(f"r_{n}", "Bo voetbal", dag(n), "17:00", "18:00", recurringEventId="r") for n in (1, 8, 15)]
        reeks[1] = {"id": "r_8", "status": "cancelled", "recurringEventId": "r", "originalStartTime": {"dateTime": f"{dag(8)}T17:00:00+01:00"}}
        gestopt = {"id": "q_9", "status": "cancelled", "recurringEventId": "q", "originalStartTime": {"dateTime": f"{dag(9)}T17:00:00+01:00"}}
        for e in (*reeks, gestopt):
            self.zet(G, e)
        d = {a["id"]: a for a in call("alles")[1]["afspraken"]}
        self.assertEqual((d["r_8"]["titel"], d["r_8"]["anders"], d["r_1"]["anders"]), ("Bo voetbal", True, False))
        self.assertNotIn("q_9", d)

    def test_afspraak_maken_wijzigen_terug(self):
        self.assertEqual(call("afspraak", {"titel": "Bo tandarts", "op": dag(3), "tijd": "11:00", "eind": "10:00"})[0], 400)
        call("afspraak", {"titel": "Bo tandarts", "op": dag(3), "tijd": "11:00", "eind": "11:30"})
        eid = next(i for i, e in nep.Google.agendas[G].items() if e.get("summary") == "Bo tandarts")
        call("afspraak", {"afspraak": [G, eid], "titel": "Bo tandarts", "op": dag(4), "tijd": "", "eind": ""})
        self.assertEqual(nep.Google.agendas[G][eid]["start"], {"date": dag(4)})
        call("afspraak/weg", {"afspraak": [G, eid]})
        self.assertEqual(nep.Google.agendas[G][eid]["status"], "cancelled")
        call("afspraak/terug", {"afspraak": [G, eid]})
        self.assertIn(eid, [a["id"] for a in call("alles")[1]["afspraken"]])

    def test_ver_weg(self):
        ver, oud = dag(400), dag(-300)
        for i, titel, op in (("v1", "Bo beugel | Café Zuid", ver), ("v2", "Bo beugel", oud)):
            self.zet(G, nep.event(i, titel, op, "10:00", "10:30"))
        self.zet(PRIVE, nep.event("v3", "Beugel geheim", ver, "10:00", "10:30"))
        def alle():
            return [a["id"] for a in call("alles")[1]["afspraken"]]
        self.assertNotIn("v1", alle())
        self.assertEqual([a["id"] for a in call("zoek", {"q": "beug cafe"})[1]["afspraken"]], ["v1"])
        self.assertEqual({a["id"] for a in call("zoek", {"q": "BEUGEL"}, ANNA)[1]["afspraken"]}, {"v1"})
        self.assertIn("v3", [a["id"] for a in call("zoek", {"q": "beugel"})[1]["afspraken"]])
        self.assertEqual([a["id"] for a in call(f"dagen?van={ver}&tot={dag(406)}", wie=ANNA)[1]["afspraken"]], ["v1"])
        self.assertEqual(call(f"dagen?van={ver}&tot={dag(600)}")[0], 400)
        # wijzigen kan, en daarna vindt zoeken de nieuwe naam
        self.assertEqual(call("afspraak", {"afspraak": [G, "v1"], "titel": "Bo ortho", "op": dag(401), "tijd": "10:00", "eind": "10:30"})[0], 200)
        self.assertEqual([a["op"] for a in call("zoek", {"q": "ortho"})[1]["afspraken"]], [dag(401)])
        # een taak bij een afspraak ver weg blijft staan als home opnieuw ophaalt
        tid = call("taak", {"wat": "Iets kopen", "soort": "kopen", "wie": "tom", "afspraak": [G, "v1"], "op": dag(2)})[1]["id"]
        for _ in range(2):
            call("sync", {})
        self.assertIn(tid, self.taken())
        self.assertIn("v1", alle())
        call("afspraak/weg", {"afspraak": [G, "v1"]})
        self.assertNotIn(tid, self.taken())
        self.assertEqual(call("zoek", {"q": "ortho"})[1]["afspraken"], [])

    def test_veel_gebruikt(self):
        self.zet(G, nep.event("kamp", "Bo kamp", dag(9)))
        self.zet(PRIVE, nep.event("eigen", "Verrassing", dag(9)))
        def maak(wat, ref=(G, "kamp"), soort="regelen"):
            return call("taak", {"wat": wat, "soort": soort, "wie": "tom", "afspraak": list(ref)})[1]["id"]
        def veel():
            return call("alles", wie=ANNA)[1]["veel"]
        self.assertEqual(len(veel()), 6)
        for wat in ("Slaapzak mee", "slaapzak mee", "Slaapzak mee"):
            maak(wat)
        fout = maak("Slapzak")
        self.assertEqual(veel()[0], "Slaapzak mee")
        self.assertIn("Slapzak", veel())
        call(f"taak/{fout}/weg", {})
        maak("Geheim", (PRIVE, "eigen"))
        maak("Oppas regelen", soort="oppas")
        self.assertFalse({"Slapzak", "Geheim", "Oppas regelen"} & set(veel()))
        self.assertEqual(len(veel()), 6)

    def test_kleur_van(self):
        for i, titel in enumerate(("Kids zwemles", "Anna vergadering", "Fien judo | Tom brengt", "Oom ophalen | Tom brengt")):
            self.zet(G, nep.event(f"kl{i}", titel, dag(20 + i), "10:00", "11:00"))
        d = call("alles")[1]
        van = {a["id"]: (a["wie"], a["groot"]) for a in d["afspraken"]}
        self.assertEqual([van[f"kl{i}"] for i in range(4)], [(["Fien", "Bo"], []), ([], ["Anna"]), (["Fien"], []), ([], ["Tom"])])
        self.assertEqual(len({p["kleur"] for p in d["personen"]}), 2)

    def test_hoort_erbij(self):
        self.zet(G, nep.event("bieb", "Fien bieb", dag(2), "15:00", "16:00"))
        def anders():
            return next(a for a in call("alles")[1]["afspraken"] if a["id"] == "bieb")["anders"]
        self.assertTrue(anders())
        call("gewoon", {"afspraak": [G, "bieb"], "gewoon": True})
        self.assertFalse(anders())

    def test_conflict_en_backup(self):
        tid = call("taak", {"wat": "Lamp", "wie": "tom"})[1]["id"]
        self.assertEqual(call("taak", {"id": tid, "versie": 99, "wat": "Lamp", "wie": "tom"})[0], 409)
        wacht(lambda: any(f.startswith("dag-") for f in os.listdir(os.path.join(self.tmp.name, "backup"))))


if __name__ == "__main__":
    unittest.main()
