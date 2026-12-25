"""Draaien: python3 bcs/tests/test_server.py (vereist PyJWT[crypto]). Alle klanten zijn verzonnen."""
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

SERVER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "server.py")
BASE = "http://127.0.0.1:18299"
IK = {"X-Remote-User-Id": "id-een", "X-Remote-User-Display-Name": "Een"}


class NepHA(BaseHTTPRequestHandler):
    berichten = []

    def do_POST(self):
        self.berichten.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"[]")

    def log_message(self, *a):
        pass


def call(pad, methode="GET", body=None, headers=IK, base=BASE):
    req = urllib.request.Request(base + "/api/" + pad, method=methode, headers=headers, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def zet(soort, iid, item, versie=None):
    return {"soort": soort, "id": iid, "versie": versie, "item": item}


def samen(*z):
    return call("samen", "POST", {"zet": list(z)})


def klant(**x):
    return {"straat": "straat1", "huisnr": "12", "etage": "", "tarief": 700, "binnen": "nooit", "binnenTarief": None, "betaal": "tikkie", "ritme": 4,
            "week": 1, "dag": 2, "tijd": "08:15", "plek": 10, "start": 12, "status": "actief", "pauzeTot": None, "reden": "", "notitie": "", "extra": {}, **x}


def beurt(k, **x):
    return {"klant": k, "ronde": 12, "op": "2026-12-15", "van": None, "status": "gedaan", "bedrag": 700, "binnen": False, "betaal": "tikkie", "betaald": None, "notitie": "", **x}


def start(map_, poort, ingress, **opties):
    with open(os.path.join(map_, "o.json"), "w") as f:
        json.dump({"toegestane_ha_gebruikers": ["id-een"], "telegram": "notify.test", **opties}, f)
    p = subprocess.Popen([sys.executable, SERVER], stdout=subprocess.DEVNULL, env={**os.environ, "BCS_OPTIONS": os.path.join(map_, "o.json"),
        "BCS_DB": os.path.join(map_, "b.db"), "BCS_BACKUP_DIR": os.path.join(map_, "backup"), "BCS_PORT": str(poort), "BCS_INGRESS_IP": ingress,
        "BCS_HA_API": "http://127.0.0.1:18298"})
    for _ in range(50):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{poort}/start.html", timeout=1).close()
            break
        except OSError:
            time.sleep(.1)
    return p


class Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ha = HTTPServer(("127.0.0.1", 18298), NepHA)
        threading.Thread(target=cls.ha.serve_forever, daemon=True).start()
        cls.tmp, cls.tmp2 = tempfile.TemporaryDirectory(), tempfile.TemporaryDirectory()
        cls.p = [start(cls.tmp.name, 18299, "127.0.0.1"), start(cls.tmp2.name, 18297, "10.9.9.9")]

    @classmethod
    def tearDownClass(cls):
        for p in cls.p:
            p.terminate()
            p.wait()
        cls.ha.shutdown()
        cls.ha.server_close()
        cls.tmp.cleanup()
        cls.tmp2.cleanup()

    def alles(self, soort):
        return {x["id"]: x for x in call("alles")[1][soort]}

    def test_toegang(self):
        self.assertEqual(call("alles", headers={})[0], 403)
        self.assertEqual(call("alles", headers={"X-Remote-User-Id": "ander"})[0], 403)
        self.assertEqual(call("samen", "POST", {"zet": []}, {**IK, "Sec-Fetch-Site": "cross-site"})[0], 403)
        buiten = "http://127.0.0.1:18297"  # niet via Home Assistant: de kop met een gebruiker telt dan niet
        self.assertEqual(call("alles", base=buiten)[0], 404)
        self.assertEqual(call("alles", base=buiten + "/app")[0], 403)
        self.assertEqual(call("alles", base=buiten + "/app", headers={**IK, "Cookie": "CF_Authorization=x", "Cf-Access-Jwt-Assertion": "x"})[0], 403)
        with urllib.request.urlopen(buiten + "/") as r:
            self.assertIn("Inloggen", r.read().decode())

    def test_klantnummer(self):
        self.assertEqual(samen(zet("klanten", "nummer1", klant(nr=5)), zet("klanten", "nummer2", klant()))[0], 200)
        a, b = self.alles("klanten")["nummer1"], self.alles("klanten")["nummer2"]
        self.assertGreaterEqual(a["nr"], 1001)
        self.assertEqual(b["nr"], a["nr"] + 1)
        samen(zet("klanten", "nummer1", klant(nr=9, tarief=800), a["versie"]))
        self.assertEqual((self.alles("klanten")["nummer1"]["nr"], self.alles("klanten")["nummer1"]["tarief"]), (a["nr"], 800))
        samen(zet("klanten", "nummer2", None, b["versie"]), zet("klanten", "nummer3", klant()))
        self.assertEqual(self.alles("klanten")["nummer3"]["nr"], b["nr"] + 1)  # een nummer komt nooit twee keer voor

    def test_klant_met_beurten_blijft(self):
        samen(zet("klanten", "blijft1", klant()), zet("beurten", "blijft1-r12", beurt("blijft1")), zet("beurten", "blijft1-r13", beurt("blijft1", status="gepland", bedrag=None)))
        code, uit = samen(zet("klanten", "blijft1", None, 1))
        self.assertEqual(code, 400)
        self.assertIn("Gestopt", uit["fout"])
        samen(zet("beurten", "blijft1-r12", None, 1))
        self.assertEqual(samen(zet("klanten", "blijft1", None, 1))[0], 200)
        self.assertNotIn("blijft1-r13", self.alles("beurten"))
        self.assertEqual(samen(zet("beurten", "blijft1-r14", beurt("blijft1")))[0], 400)

    def test_alles_of_niets_en_conflict(self):
        self.assertEqual(samen(zet("klanten", "half01", klant()), zet("klanten", "half02", klant(week=5)))[0], 400)
        self.assertEqual(samen(zet("klanten", "half01", klant()), zet("beurten", "half-r1", beurt("bestaatniet")))[0], 400)
        self.assertNotIn("half01", self.alles("klanten"))
        samen(zet("klanten", "dubbel1", klant()))
        self.assertEqual(samen(zet("klanten", "dubbel1", klant(tarief=1), 7))[0], 409)

    def test_invoer(self):
        for fout in ({"tarief": -1}, {"tarief": 7.5}, {"ritme": 5}, {"tijd": "25:00"}, {"huisnr": " "}, {"betaal": "goud"}, {"status": "x"}, {"extra": {"a b": 1}}):
            self.assertEqual(samen(zet("klanten", "fout01", klant(**fout)))[0], 400, fout)
        samen(zet("klanten", "goed01", klant()))
        for fout in ({"bedrag": None}, {"op": "2026-13-01"}, {"status": "half"}):
            self.assertEqual(samen(zet("beurten", "fout-r1", beurt("goed01", **fout)))[0], 400, fout)
        self.assertEqual(samen(zet("onbekend", "fout01", {}))[0], 400)

    def test_eigen_kolom_en_terugzetten(self):
        samen(zet("velden", "veld01", {"titel": "Hond", "type": "janee"}), zet("klanten", "kolom1", klant(extra={"veld01": True})))
        self.assertIs(self.alles("klanten")["kolom1"]["extra"]["veld01"], True)
        samen(zet("klanten", "kolom1", klant(tarief=900), 1))
        regel = next(l for l in call("log")[1] if l["item"] == "kolom1")
        self.assertEqual(call(f"log/{regel['id']}/terug", "POST", {})[0], 200)
        self.assertEqual(self.alles("klanten")["kolom1"]["tarief"], 700)

    def test_voorbeeld_weg(self):
        samen(zet("straten", "straat1", {"afk": "VBL", "voorbeeld": True}), zet("straten", "straat2", {"afk": "TES", "voorbeeld": True}))
        samen(zet("klanten", "echt01", klant()), zet("klanten", "nep001", klant(voorbeeld=True)), zet("beurten", "nep001-r12", beurt("nep001")), zet("beurten", "echt01-r12", beurt("echt01")))
        self.assertEqual(call("voorbeeld", "DELETE")[1]["aantal"], 1)
        self.assertNotIn("nep001", self.alles("klanten"))
        self.assertNotIn("nep001-r12", self.alles("beurten"))
        self.assertIn("echt01-r12", self.alles("beurten"))
        self.assertEqual(list(self.alles("straten")), ["straat1"])  # hier woont een echte klant, dus die straat blijft

    def test_vragen_en_seintje(self):
        self.assertEqual(samen(zet("antwoorden", "vraag-leeg", {"keuze": "", "tekst": ""}))[0], 400)
        self.assertEqual(samen(zet("adressen", "adres001", {"straat": "s1", "huisnr": "1", "soort": "x"}))[0], 400)
        self.assertEqual(samen(zet("adressen", "adres001", {"straat": "s1", "huisnr": "1", "soort": "leeg"}))[0], 200)
        self.assertEqual(samen(zet("vragen", "eigen001", {"vraag": "Klopt dit?", "keuzes": ["Ja", ""]}))[0], 400)
        self.assertEqual(samen(zet("vragen", "eigen001", {"vraag": "Klopt dit?", "keuzes": ["Ja", "Nee"]}))[0], 200)
        self.assertEqual(samen(zet("werk", "werk001", {"titel": "Baan", "week": 5, "dag": 1}))[0], 400)
        self.assertEqual(samen(zet("werk", "werk001", {"titel": "Baan", "tekst": "8 uur", "week": 1, "dag": 1}))[0], 200)
        samen(zet("antwoorden", "vraag-contant", {"keuze": "ja", "tekst": "geheime tekst"}))
        self.assertEqual(call("meld", "POST", {})[0], 200)
        self.assertIn("beantwoord: 1,", NepHA.berichten[-1]["message"])
        self.assertNotIn("geheim", NepHA.berichten[-1]["message"])

    def test_backup(self):
        self.assertTrue(any(f.startswith("dag-") for f in os.listdir(os.path.join(self.tmp.name, "backup"))))


if __name__ == "__main__":
    unittest.main()
