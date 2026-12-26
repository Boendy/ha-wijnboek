"""Draaien: python3 huishoudboekje/tests/test_server.py (vereist PyJWT[crypto]). Alle bedragen zijn verzonnen."""
import importlib.util
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from datetime import date
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import unquote, urlparse

HIER = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(HIER, "..", "app", "server.py")
BASE = "http://127.0.0.1:18199"
IK = {"X-Remote-User-Id": "id-een", "X-Remote-User-Display-Name": "Een"}
DAG = 86400
NU = int(time.time())


def grafiek(valuta, koersen, naam="Fonds"):
    """Antwoord zoals de koersbron het geeft: slotkoersen per dag, met de koers van nu apart."""
    tijden = [NU - DAG * (len(koersen) - 1 - i) for i in range(len(koersen))]
    return {"chart": {"result": [{"meta": {"currency": valuta, "regularMarketPrice": koersen[-1], "regularMarketTime": NU, "gmtoffset": 0,
                                          "longName": naam}, "timestamp": tijden, "indicators": {"quote": [{"close": koersen}]}}]}}


BEURS = {"EURO.AS": grafiek("EUR", [10, None, 12]), "DOLLAR": grafiek("USD", [20, 22, 24]), "PENCE.L": grafiek("GBp", [200, 200, 300]),
         "EURUSD=X": grafiek("USD", [2, 2, 1.5]), "EURGBP=X": grafiek("GBP", [1, 1, 1])}


class NepBeurs(BaseHTTPRequestHandler):
    gevraagd = []
    hapert = 0  # zoveel keer eerst een storing

    def do_GET(self):
        u = urlparse(self.path)
        code = unquote(u.path.rsplit("/", 1)[1])
        self.gevraagd.append(code)
        if NepBeurs.hapert:
            NepBeurs.hapert -= 1
            self.send_response(502)
            self.end_headers()
            return
        uit = {"quotes": [{"symbol": "EURO.AS", "longname": "Euro NV", "exchDisp": "Amsterdam", "quoteType": "EQUITY"},
                          {"symbol": "OPT", "quoteType": "OPTION"}]} if code == "search" else BEURS.get(code)
        self.send_response(200 if uit else 404)
        self.end_headers()
        self.wfile.write(json.dumps(uit).encode())

    def log_message(self, *a):
        pass


class NepHA(BaseHTTPRequestHandler):
    berichten = []

    def do_POST(self):
        self.berichten.append((self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"[]")

    def log_message(self, *a):
        pass


def call(pad, methode="GET", body=None, headers=IK):
    req = urllib.request.Request(BASE + "/api/" + pad, method=methode, headers=headers,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


POST = {"naam": "Internet", "bedrag": 4500, "freq": "maand", "categorie": "Abonnementen", "maand": None,
        "contract": {"start": "2026-02-14", "eind": "2027-02-14", "opzeg": 1}}


class Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        ha = HTTPServer(("127.0.0.1", 0), NepHA)
        threading.Thread(target=ha.serve_forever, daemon=True).start()
        opt = os.path.join(cls.tmp, "opt.json")
        with open(opt, "w") as f:
            json.dump({"toegestane_ha_gebruikers": ["id-een"], "telegram": "notify.test"}, f)
        beurs = HTTPServer(("127.0.0.1", 0), NepBeurs)
        threading.Thread(target=beurs.serve_forever, daemon=True).start()
        cls.env = dict(os.environ, HB_PORT="18199", HB_APPS_PORT="19199", HB_OPTIONS=opt, HB_DB=os.path.join(cls.tmp, "db"), HB_INGRESS_IP="127.0.0.1",
                       HB_BACKUP_DIR=os.path.join(cls.tmp, "bk"), HB_HA_API=f"http://127.0.0.1:{ha.server_port}",
                       HB_KOERS_API=f"http://127.0.0.1:{beurs.server_port}")
        cls.start()

    @classmethod
    def start(cls):
        cls.proc = subprocess.Popen([sys.executable, SERVER], env=cls.env, stdout=subprocess.DEVNULL)
        for _ in range(50):
            try:
                return call("alles")
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("server start niet")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()

    def test_1_toegang(self):
        for h in ({}, {"X-Remote-User-Id": "kind"}, {"Cf-Access-Jwt-Assertion": "nep"}):
            self.assertEqual(call("alles", headers=h)[0], 403)
        self.assertEqual(call("alles")[0], 200)
        self.assertEqual(call("feedback", "POST", {"tekst": "x"}, {**IK, "Sec-Fetch-Site": "cross-site"})[0], 403)

    def test_3_wijzigen_botsen_verwijderen_terugzetten(self):
        self.assertEqual(call("posten/internet1", "PUT", {"versie": None, "item": POST}), (200, {"versie": 1}))
        self.assertEqual(call("posten/internet1", "PUT", {"versie": 1, "item": {**POST, "bedrag": 5000}})[0], 200)
        self.assertEqual(call("posten/internet1", "PUT", {"versie": 1, "item": POST})[0], 409)
        self.assertEqual(call("posten/internet1", "DELETE", {"versie": 2})[0], 200)
        self.assertNotIn("Internet", [p["naam"] for p in call("alles")[1]["posten"]])
        regel = next(r for r in call("log")[1] if r["actie"] == "verwijderd")
        self.assertEqual(call(f"log/{regel['id']}/terug", "POST", {})[0], 200)
        p = next(p for p in call("alles")[1]["posten"] if p["id"] == "internet1")
        self.assertEqual((p["bedrag"], p["contract"]), (5000, POST["contract"]))

    def test_4_foute_invoer(self):
        for fout in ({"naam": " "}, {"bedrag": -1}, {"bedrag": 1.5}, {"bedrag": True}, {"freq": "week"}, {"categorie": " "}, {"categorie": None}, {"categorie": "*vast"}, {"categorie": "x" * 31},
                     {"contract": {"start": "2027-01-01", "eind": "2026-01-01", "opzeg": 1}},
                     {"contract": {"start": None, "eind": "31-12-2026", "opzeg": 1}}):
            self.assertEqual(call("posten/fout12", "PUT", {"versie": None, "item": {**POST, **fout}})[0], 400, fout)
        self.assertEqual(call("posten/fout12", "PUT", {"versie": None, "item": None})[0], 400)

    def test_5_potje(self):
        pot = {"naam": "Huis", "posten": ["internet1", "internet1"], "saldo": 1000, "saldoOp": "2026-12-23"}
        self.assertEqual(call("potjes/potje1", "PUT", {"versie": None, "item": pot})[0], 200)
        self.assertEqual(call("alles")[1]["potjes"][0]["posten"], ["internet1"])
        spaar = {**pot, "posten": ["internet1"], "inleg": 5000, "maandelijks": 0, "dag": 31, "rekening": "potrek1", "betaald": {"internet1": "2026-11"},
                 "doel": 150000, "eind": "2027-07-01", "vanaf": {"op": "2026-08-01", "bedrag": 0}, "laag": 6000, "vrij": True}
        rek = {"naam": "Potrekening", "standen": [{"op": "2026-12-23", "bedrag": 1000}]}
        samen = lambda versie, item: call("samen", "POST", {"zet": [{"soort": "rekeningen", "id": "potrek1", "versie": None, "item": rek},
                                                                    {"soort": "potjes", "id": "potje1", "versie": versie, "item": item}]})[0]
        for fout in ({"dag": 30}, {"dag": None}, {"rekening": None}, {"inleg": -1}, {"maandelijks": None}, {"saldo": None}, {"betaald": {"internet1": "2026-13"}}, {"betaald": []}, {"doel": -5}, {"laag": -5}, {"eind": "straks"}, {"vanaf": {"op": "2026-08-01", "bedrag": -1}}):
            self.assertEqual(samen(1, {**spaar, **fout}), 400, fout)
        self.assertEqual(samen(7, spaar), 409)
        self.assertNotIn("Potrekening", [r["naam"] for r in call("alles")[1]["rekeningen"]])  # alles of niets
        self.assertEqual(samen(1, spaar), 200)
        self.assertEqual({k: v for k, v in call("alles")[1]["potjes"][0].items() if k not in ("id", "versie")}, spaar)
        self.assertEqual(call("samen", "POST", {"zet": [{"soort": "rekeningen", "id": "potrek1", "versie": 1, "item": None}]})[0], 200)
        self.assertNotIn("Potrekening", [r["naam"] for r in call("alles")[1]["rekeningen"]])

    def test_5_zonder_potje(self):
        for i, (extra, blijft) in enumerate((({"zelf": True}, True), ({}, False), ({"zelf": "ja"}, False), ({"zelf": True, "freq": "maand"}, False))):
            self.assertEqual(call(f"posten/zelfpost{i}", "PUT", {"versie": None, "item": {**POST, "freq": "jaar", **extra}})[0], 200)
            self.assertEqual(next(p for p in call("alles")[1]["posten"] if p["id"] == f"zelfpost{i}").get("zelf", False), blijft)
            self.assertEqual(call("samen", "POST", {"zet": [{"soort": "posten", "id": f"zelfpost{i}", "versie": 1, "item": None}]})[0], 200)

    def test_5_geen_vaste_maand(self):
        for i, (extra, blijft) in enumerate((({}, True), ({"maand": 3}, False), ({"freq": "maand"}, False), ({"wisselend": "ja"}, False))):
            item = {**POST, "freq": "jaar", "maand": None, "wisselend": True, **extra}
            self.assertEqual(call(f"posten/wisselpost{i}", "PUT", {"versie": None, "item": item})[0], 200)
            self.assertEqual(next(p for p in call("alles")[1]["posten"] if p["id"] == f"wisselpost{i}").get("wisselend", False), blijft)
            self.assertEqual(call("samen", "POST", {"zet": [{"soort": "posten", "id": f"wisselpost{i}", "versie": 1, "item": None}]})[0], 200)

    def test_5_nagekeken(self):
        self.assertEqual(call("posten/nagekeken1", "PUT", {"versie": None, "item": {**POST, "nagekeken": "2026-12-26"}})[0], 200)
        self.assertEqual(next(p for p in call("alles")[1]["posten"] if p["id"] == "nagekeken1")["nagekeken"], "2026-12-26")
        self.assertEqual(call("posten/nagekeken1", "PUT", {"versie": 1, "item": {**POST, "nagekeken": "gisteren"}})[0], 400)
        self.assertEqual(call("samen", "POST", {"zet": [{"soort": "posten", "id": "nagekeken1", "versie": 1, "item": None}]})[0], 200)

    def test_5_contractvelden(self):
        c = {"start": None, "eind": None, "opzeg": 1}
        for i, (extra, contract, geen) in enumerate((({"contract": {**c, "vrij": True}}, {**c, "vrij": True}, False), ({"contract": {**c, "eind": "2027-01-01", "vrij": True}}, {**c, "eind": "2027-01-01"}, False),
                                                     ({"contract": None, "geenContract": True}, None, True), ({"contract": c, "geenContract": True}, c, False))):
            self.assertEqual(call(f"posten/contract{i}", "PUT", {"versie": None, "item": {**POST, **extra}})[0], 200)
            p = next(p for p in call("alles")[1]["posten"] if p["id"] == f"contract{i}")
            self.assertEqual((p["contract"], p.get("geenContract", False)), (contract, geen))
            self.assertEqual(call("samen", "POST", {"zet": [{"soort": "posten", "id": f"contract{i}", "versie": 1, "item": None}]})[0], 200)

    def test_5a_vermogen(self):
        rek = {"naam": "Spaar", "standen": [{"op": "2026-12-20", "bedrag": 5}, {"op": "2026-12-01", "bedrag": 3}]}
        self.assertEqual(call("rekeningen/spaar1", "PUT", {"versie": None, "item": rek})[0], 200)
        self.assertEqual([s["bedrag"] for s in call("alles")[1]["rekeningen"][0]["standen"]], [3, 5])
        koop = {"op": "2026-12-01", "aantal": 2, "bedrag": 500}
        goed = {"naam": "Euro", "code": "EURO.AS", "mutaties": [koop]}
        for fout in ({"code": "../x"}, {"code": None}, {"mutaties": []}, {"mutaties": [{**koop, "aantal": 0}]}, {"mutaties": [{**koop, "op": None}]},
                     {"mutaties": [{**koop, "aantal": float("nan")}]}, {"mutaties": [koop, {**koop, "aantal": -3}]}):
            self.assertEqual(call("aandelen/fonds1", "PUT", {"versie": None, "item": {**goed, **fout}})[0], 400, fout)
        self.assertEqual(call("rekeningen/spaar2", "PUT", {"versie": None, "item": {**rek, "standen": []}})[0], 400)
        self.assertEqual(call("aandelen/fonds1", "PUT", {"versie": None, "item": goed})[0], 200)

    def test_5b_koersen(self):
        st, uit = call("koersen", "POST", {"codes": ["EURO.AS", "DOLLAR", "PENCE.L", "BESTAATNIET"]})
        k = {x["code"]: [w for _, w in x["reeks"]] for x in uit}
        self.assertEqual((st, k), (200, {"EURO.AS": [10, 12], "DOLLAR": [10, 11, 16], "PENCE.L": [2, 2, 3]}))
        n = len(NepBeurs.gevraagd)
        call("koersen", "POST", {"codes": ["EURO.AS", "DOLLAR", "BESTAATNIET"]})
        self.assertEqual(len(NepBeurs.gevraagd), n)  # komt uit het geheugen
        self.assertEqual(call("koersen", "POST", {"codes": ["a/b"]})[0], 400)
        BEURS["HAPERT"] = grafiek("EUR", [1, 2])
        NepBeurs.hapert = 1  # één storing merk je niet
        self.assertEqual(len(call("koersen", "POST", {"codes": ["HAPERT"]})[1]), 1)
        self.assertEqual(call("koersen", "POST", {"codes": ["EURO.AS"]}, {})[0], 403)
        self.assertEqual(call("zoekfonds", "POST", {"q": "euro"}), (200, [{"code": "EURO.AS", "naam": "Euro NV", "beurs": "Amsterdam"}]))

    def test_5c_versiecode(self):
        with urllib.request.urlopen(BASE + "/", timeout=10) as r:
            html, cache = r.read().decode(), r.headers["Cache-Control"]
        links = re.findall(r'(?:src|href)="([\w-]+\.(?:js|css)[^"]*)"', html)
        self.assertEqual((len(links), cache), (10, "no-store"))
        for link in links:
            self.assertRegex(link, r"\?v=[0-9a-f]{10}$")
            with urllib.request.urlopen(f"{BASE}/{link}", timeout=10) as r:
                self.assertEqual(r.status, 200)

    def inhoud(self):
        d = call("alles")[1]
        return {s: {i["id"]: {k: v for k, v in i.items() if k not in ("id", "versie")} for i in d[s]} for s in ("posten", "potjes", "rekeningen", "aandelen")}

    def test_5d_herstelpunt(self):
        voor = self.inhoud()
        self.assertEqual(call("posten/krant1", "PUT", {"versie": None, "item": {**POST, "naam": "Krant"}})[0], 200)
        eerste = call("log")[1][0]["id"]
        for v in (1, 2):
            self.assertEqual(call("posten/krant1", "PUT", {"versie": v, "item": {**POST, "bedrag": v}})[0], 200)
        p = next(p for p in call("alles")[1]["posten"] if p["id"] == "internet1")
        self.assertEqual(call("posten/internet1", "DELETE", {"versie": p["versie"]})[0], 200)
        na = self.inhoud()
        self.assertNotEqual(voor, na)
        self.assertEqual(call("herstel", "POST", {"log": eerste}), (200, {"aantal": 2}))
        self.assertEqual(self.inhoud(), voor)
        punt = min(r["id"] for r in call("log")[1] if r["actie"] == "hersteld")
        self.assertEqual(call("herstel", "POST", {"log": punt}), (200, {"aantal": 2}))  # herstel is zelf ook terug te draaien
        self.assertEqual(self.inhoud(), na)
        self.assertEqual(call("herstel", "POST", {"log": eerste})[0], 200)
        self.assertEqual(call("herstel", "POST", {"log": 99999})[0], 400)

    def test_5e_backup_terugzetten_is_alles_of_niets(self):
        voor = self.inhoud()
        goed = {"soort": "posten", "id": "uitback1", "item": {**POST, "naam": "Oud"}}
        for fout in ({**goed, "soort": "kluizen"}, {**goed, "id": "../x"}, {**goed, "item": {**POST, "bedrag": -1}}):
            self.assertEqual(call("terugzetten", "POST", {"zet": [goed, fout], "weg": []})[0], 400)
        self.assertEqual(call("terugzetten", "POST", {"zet": [goed], "weg": [{"soort": "posten", "id": "bestaatniet"}]})[0], 409)
        self.assertEqual(self.inhoud(), voor)
        self.assertEqual(call("terugzetten", "POST", {"zet": [goed], "weg": [{"soort": "posten", "id": "internet1"}]}), (200, {"aantal": 2}))
        self.assertEqual(set(self.inhoud()["posten"]), {"uitback1"})
        self.assertEqual(call("herstel", "POST", {"log": min(r["id"] for r in call("log")[1] if r["actie"] == "uit back-up")})[0], 200)
        self.assertEqual(self.inhoud(), voor)

    def test_5f_feedback(self):
        self.assertEqual(call("feedback", "POST", {"tekst": "  "})[0], 400)
        self.assertEqual(call("feedback", "POST", {"tekst": "Mooi"})[0], 200)
        f, = call("feedback")[1]
        self.assertEqual((f["wie"], f["tekst"], f["klaar"]), ("Een", "Mooi", 0))
        self.assertEqual(call(f"feedback/{f['id']}/klaar", "POST", {})[0], 200)
        self.assertEqual(call("feedback")[1][0]["klaar"], 1)
        time.sleep(0.3)
        self.assertIn("Mooi", NepHA.berichten[-1][1]["message"])

    def test_6_backup_en_herstel(self):
        voor = call("alles")[1]
        self.proc.terminate()
        self.proc.wait()
        self.assertTrue(any(f.startswith("dag-") for f in os.listdir(self.env["HB_BACKUP_DIR"])))
        type(self).start()  # herstart: kopie van de volledige database
        kopie = next(f for f in os.listdir(self.env["HB_BACKUP_DIR"]) if f.startswith("update-"))
        self.proc.terminate()
        self.proc.wait()
        os.remove(self.env["HB_DB"])
        a, b = sqlite3.connect(os.path.join(self.env["HB_BACKUP_DIR"], kopie)), sqlite3.connect(self.env["HB_DB"])
        a.backup(b)
        a.close(), b.close()
        type(self).start()
        self.assertEqual(call("alles")[1], voor)

    def test_7_meldingen(self):
        os.environ.update(HB_DB=os.path.join(self.tmp, "los"), HB_BACKUP_DIR=os.path.join(self.tmp, "bk2"))
        spec = importlib.util.spec_from_file_location("server", SERVER)
        s = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(s)
        with open(os.path.join(HIER, "opzeg.json")) as f:
            for eind, opzeg, uit in json.load(f):
                self.assertEqual(str(s.opzeg_voor({"eind": eind, "opzeg": opzeg})), uit)
        p = [{**POST, "id": "i"}]
        self.assertEqual(s.te_melden(p, date(2026, 12, 14), set()), [])  # 31 dagen
        (k30, tekst), = s.te_melden(p, date(2026, 12, 23), set())
        self.assertIn("14 januari 2027 (nog 22 dagen)", tekst)
        self.assertEqual(s.te_melden(p, date(2026, 12, 24), set(k30)), [])
        (k7, _), = s.te_melden(p, date(2027, 1, 7), set(k30))
        self.assertEqual(s.te_melden(p, date(2027, 1, 14), set(k7)), [])
        self.assertEqual(s.te_melden(p, date(2027, 1, 15), set()), [])


if __name__ == "__main__":
    unittest.main()
