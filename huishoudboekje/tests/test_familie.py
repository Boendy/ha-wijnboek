"""Draaien: python3 huishoudboekje/tests/test_familie.py. Familieboekjes, inloggen via Access en overgang vanaf 0.2.0."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

HIER = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(HIER, "..", "app", "server.py")
SLEUTEL = rsa.generate_private_key(public_exponent=65537, key_size=2048)
VREEMD = rsa.generate_private_key(public_exponent=65537, key_size=2048)
KLUIS = {k: "QUJD" for k in ("codeZout", "codeSleutel", "herstelZout", "herstelSleutel")}
OUD = """CREATE TABLE items(soort TEXT, id TEXT, data TEXT NOT NULL, versie INTEGER NOT NULL, verwijderd INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(soort, id));
CREATE TABLE log(id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER, wie TEXT, actie TEXT, naam TEXT, soort TEXT, item TEXT, ervoor TEXT);
CREATE TABLE meldingen(sleutel TEXT PRIMARY KEY, t INTEGER);
INSERT INTO items VALUES('posten','oud_01','{"naam":"Loon","bedrag":100,"freq":"maand","categorie":"Inkomen","maand":null,"contract":null}',3,0);
INSERT INTO items VALUES('posten','oud_02','{"naam":"Weg","bedrag":1,"freq":"maand","categorie":"Wonen","maand":null,"contract":null}',2,1);
INSERT INTO log(t,wie,actie,naam,soort,item,ervoor) VALUES(1,'x','gewijzigd','Loon','posten','oud_01','{"naam":"Loon","bedrag":90,"freq":"maand","categorie":"Inkomen","maand":null,"contract":null}');"""


class Certs(BaseHTTPRequestHandler):
    def do_GET(self):
        k = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(SLEUTEL.public_key())) | {"kid": "k", "alg": "RS256", "use": "sig"}
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({"keys": [k]}).encode())

    def log_message(self, *a):
        pass


def als(email, sleutel=SLEUTEL, aud="app", iss="https://team.test", exp=600):
    return {"Cf-Access-Jwt-Assertion": jwt.encode({"email": email, "aud": aud, "iss": iss, "exp": int(time.time()) + exp}, sleutel, "RS256", headers={"kid": "k"})}


def start(tmp, poort, familie=True):
    opt = os.path.join(tmp, "opt.json")
    with open(opt, "w") as f:
        json.dump({"toegestane_emails": ["ik@test.nl"], "cf_team_domain": "team.test", "cf_aud": "app", "familie_toegang": familie}, f)
    env = dict(os.environ, HB_PORT=str(poort), HB_APPS_PORT=str(poort + 1000), HB_OPTIONS=opt, HB_DB=os.path.join(tmp, "db"), HB_BACKUP_DIR=os.path.join(tmp, "bk"), HB_CERTS=Test.certs)
    p = subprocess.Popen([sys.executable, SERVER], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try:
            call("alles", poort=poort)
            return p
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("server start niet")


def call(pad, methode="GET", body=None, wie=None, poort=18299, kluis="QUJD"):
    req = urllib.request.Request(f"http://127.0.0.1:{poort}/app/api/{pad}", method=methode, headers={"X-Kluis": kluis, **(wie or {})}, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


class GeenOmleiding(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


def kaal(url, headers=None, methode="GET", body=None):
    """(status, doel, tekst) zonder omleidingen te volgen."""
    try:
        with urllib.request.build_opener(GeenOmleiding).open(urllib.request.Request(url, headers=headers or {}, method=methode, data=body), timeout=10) as r:
            return r.status, None, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Location"), e.read().decode("utf-8", "replace")


PA, MA, OOM, IK = (als(f"{n}@test.nl") for n in ("pa", "ma", "oom", "ik"))


class Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        s = HTTPServer(("127.0.0.1", 0), Certs)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        cls.certs = f"http://127.0.0.1:{s.server_port}"
        cls.tmp = tempfile.mkdtemp()
        db = sqlite3.connect(os.path.join(cls.tmp, "db"))
        db.executescript(OUD)
        db.close()
        cls.proc = start(cls.tmp, 18299)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()

    def test_1_overgang_vanaf_0_2(self):
        d = call("alles", wie=IK)[1]
        self.assertEqual((d["versleuteld"], [(p["id"], p["versie"]) for p in d["posten"]]), (False, [("oud_01", 3)]))
        regel, = call("log", wie=IK)[1]
        self.assertEqual(call(f"log/{regel['id']}/terug", "POST", {}, IK)[0], 200)
        self.assertEqual(call("alles", wie=IK)[1]["posten"][0]["bedrag"], 90)
        self.assertTrue(any(f.startswith("update-") for f in os.listdir(os.path.join(self.tmp, "bk"))))

    def test_2_alleen_geldige_logins(self):
        for h in (als("pa@test.nl", VREEMD), als("pa@test.nl", aud="kurk"), als("pa@test.nl", iss="https://ander.test"), als("pa@test.nl", exp=-60), als("")):
            self.assertEqual(call("alles", wie=h)[0], 403)
        p = start(tempfile.mkdtemp(), 18298, familie=False)
        try:
            self.assertEqual((call("alles", wie=PA, poort=18298)[0], call("alles", wie=IK, poort=18298)[0]), (403, 200))
        finally:
            p.terminate()
            p.wait()

    def test_3_boekjes_zijn_gescheiden_en_versleuteld(self):
        pa, oom = call("alles", wie=PA)[1], call("alles", wie=OOM)[1]
        self.assertTrue(pa["versleuteld"] and pa["kluis"] is None and pa["posten"] == [])
        self.assertNotEqual(pa["huis"], oom["huis"])
        self.assertEqual(call("posten/pensioen", "PUT", {"versie": None, "item": {"geheim": "QUJD"}}, PA)[0], 409)  # nog geen code
        for wie in (PA, OOM):
            self.assertEqual(call("kluis", "PUT", {"versie": None, "kluis": KLUIS}, wie)[0], 200)
        leesbaar = {"naam": "Pensioen", "bedrag": 1, "freq": "maand", "categorie": "Inkomen"}
        self.assertEqual(call("posten/pensioen", "PUT", {"versie": None, "item": leesbaar}, PA)[0], 400)
        self.assertEqual(call("posten/pensioen", "PUT", {"versie": None, "item": {"geheim": "QUJD", "naam": "x"}}, PA)[0], 400)
        self.assertEqual(call("posten/pensioen", "PUT", {"versie": None, "item": {"geheim": "QUJD"}}, PA)[0], 200)
        self.assertEqual(call("posten/pensioen", "PUT", {"versie": 1, "item": {"geheim": "REVG"}}, PA)[0], 200)
        regel = call("log", wie=PA)[1][0]
        self.assertEqual((regel["geheim"], regel["naam"]), ("QUJD", None))
        for ander in (OOM, IK):
            self.assertNotIn("pensioen", [p["id"] for p in call("alles", wie=ander)[1]["posten"]])
            self.assertNotIn("pensioen", [r["item"] for r in call("log", wie=ander)[1]])
            self.assertEqual(call(f"log/{regel['id']}/terug", "POST", {}, ander)[0], 400)
            self.assertEqual(call("posten/pensioen", "DELETE", {"versie": 2}, ander)[0], 409)
            self.assertEqual(call("herstel", "POST", {"log": regel["id"]}, ander, kluis="QUJD")[0], 400)
        self.assertEqual(call("herstel", "POST", {"log": regel["id"]}, PA, kluis="anders")[0], 409)
        self.assertEqual(call("feedback", "POST", {"tekst": "Hoi"}, PA)[0], 200)
        self.assertEqual((call("feedback", wie=PA)[0], call("feedback/1/klaar", "POST", {}, PA)[0]), (404, 404))
        self.assertEqual(call("feedback", wie=IK)[1][0]["wie"], "pa@test.nl")
        self.assertEqual(call("terugzetten", "POST", {"zet": [{"soort": "posten", "id": "pensioen", "item": {"naam": "x"}}], "weg": []}, PA)[0], 400)
        leesbaar = {"naam": "Fonds", "code": "X", "mutaties": [{"op": "2026-12-01", "aantal": 1, "bedrag": 1}]}
        self.assertEqual(call("aandelen/fonds1", "PUT", {"versie": None, "item": leesbaar}, PA)[0], 400)
        self.assertEqual(call("aandelen/fonds1", "PUT", {"versie": None, "item": {"geheim": "QUJD"}}, PA)[0], 200)
        self.assertEqual(call("alles", wie=OOM)[1]["aandelen"], [])

    def test_4_import_is_alles_of_niets(self):
        goed = {"id": "import1", "item": {"geheim": "QUJD"}}
        self.assertEqual(call("import", "POST", {"posten": [goed, {"id": "import2", "item": {"naam": "leesbaar"}}]}, OOM)[0], 400)
        self.assertEqual(call("import", "POST", {"posten": [goed, goed]}, OOM)[0], 409)
        self.assertEqual(call("alles", wie=OOM)[1]["posten"], [])
        self.assertEqual(call("import", "POST", {"posten": [goed]}, OOM)[0], 200)
        self.assertEqual(len(call("alles", wie=OOM)[1]["posten"]), 1)

    def test_5_kluis_en_partner(self):
        self.assertEqual(call("kluis", "PUT", {"versie": None, "kluis": {**KLUIS, "code": "geheim"}}, PA)[0], 400)
        self.assertEqual(call("kluis", "PUT", {"versie": None, "kluis": KLUIS}, PA)[0], 409)
        self.assertEqual(call("kluis", "PUT", {"versie": None, "kluis": KLUIS}, IK)[0], 404)
        self.assertEqual(call("leden", "POST", {"email": "ik@test.nl"}, PA)[0], 400)
        self.assertEqual(call("leden", "POST", {"email": "Ma@test.nl "}, PA)[0], 200)
        ma = call("alles", wie=MA)[1]
        self.assertEqual((ma["door"], ma["huis"], ma["kluis"]["versie"]), ("pa@test.nl", call("alles", wie=PA)[1]["huis"], 1))
        self.assertEqual(call("leden", "POST", {"email": "pa@test.nl"}, OOM)[0], 400)  # heeft al een boekje
        self.assertEqual(call("leden/ik", "DELETE", {}, MA)[0], 200)
        self.assertNotEqual(call("alles", wie=MA)[1]["huis"], ma["huis"])

    def test_6_wissen_raakt_alleen_eigen_boekje(self):
        self.assertEqual(call("boekje", "DELETE", {"bevestig": "nee"}, PA)[0], 400)
        self.assertEqual(call("boekje", "DELETE", {"bevestig": "WISSEN"}, IK)[0], 404)
        self.assertEqual(call("boekje", "DELETE", {"bevestig": "WISSEN"}, PA)[0], 200)
        self.assertEqual(call("kluis", "PUT", {"versie": None, "kluis": {**KLUIS, "herstelZout": "TklFVVc="}}, PA)[0], 200)
        nieuw = {"id": "import9", "item": {"geheim": "QUJD"}}
        for pad, methode, body in (("posten/import9", "PUT", {"versie": None, "item": nieuw["item"]}), ("import", "POST", {"posten": [nieuw]})):
            self.assertEqual(call(pad, methode, body, PA)[0], 409)  # scherm van voor het wissen, met de oude sleutel
        self.assertEqual(call("import", "POST", {"posten": [nieuw]}, PA, kluis="TklFVVc=")[0], 200)
        self.assertEqual(call("boekje", "DELETE", {"bevestig": "WISSEN"}, PA)[0], 200)
        pa = call("alles", wie=PA)[1]
        self.assertEqual((pa["posten"], pa["kluis"], call("log", wie=PA)[1]), ([], None, []))
        self.assertEqual((len(call("alles", wie=OOM)[1]["posten"]), len(call("alles", wie=IK)[1]["posten"])), (1, 1))

    def test_7_startpagina_open_gegevens_dicht(self):
        u = "http://127.0.0.1:18299"
        koek = {"Cookie": "a=1; CF_Authorization=" + PA["Cf-Access-Jwt-Assertion"]}
        st, _, html = kaal(u + "/")
        self.assertEqual(st, 200)
        self.assertIn('href="/app/">Inloggen', html)
        self.assertEqual(kaal(u + "/", koek)[:2], (302, "/app/"))
        for fout in (als("pa@test.nl", VREEMD), als("pa@test.nl", aud="ander"), als("pa@test.nl", exp=-9)):
            self.assertEqual(kaal(u + "/", {"Cookie": "CF_Authorization=" + fout["Cf-Access-Jwt-Assertion"]})[0], 200)
        self.assertEqual(kaal(u + "/app")[:2], (302, "/app/"))
        self.assertIn('href="/openbaar/app.webmanifest', kaal(u + "/app/")[2])
        self.assertEqual(kaal(u + "/app/api/alles")[0], 403)
        self.assertEqual(kaal(u + "/app/api/alles", koek)[0], 403)  # een cookie alleen is niet genoeg voor gegevens
        self.assertEqual(kaal(u + "/api/alles", PA)[:2], (307, "/app/api/alles"))
        self.assertEqual(kaal(u + "/api/posten/x", PA, "PUT", b"{}")[:2], (307, "/app/api/posten/x"))
        for pad in ("//evil.test", "/x/..//evil.test", "/start.html", "/db", "/../server.py"):
            self.assertNotIn("evil", str(kaal(u + pad)[1]))

    def test_7b_uitleg_een_keer_per_persoon(self):
        nieuw = als("nieuw@test.nl")
        self.assertTrue(call("alles", wie=nieuw)[1]["intro"])
        self.assertEqual(call("intro", "POST", {}, nieuw)[0], 200)
        self.assertFalse(call("alles", wie=nieuw)[1]["intro"])
        self.assertTrue(call("alles", wie=als("ander@test.nl"))[1]["intro"])

    def test_8_appsadres_kent_geen_gegevens(self):
        u = "http://127.0.0.1:19299"
        self.assertIn("https://wijn.boendy.com/", kaal(u + "/")[2])
        self.assertEqual(kaal(u + "/kurk.png")[0], 200)
        for pad in ("/api/alles", "/app/api/alles", "/app/", "/index.html/../app.js", "/app.js"):
            self.assertEqual(kaal(u + pad, IK)[0], 404)


if __name__ == "__main__":
    unittest.main()
