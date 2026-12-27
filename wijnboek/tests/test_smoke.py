"""Rooktest voor Kurk. Start een schone server met een tijdelijke database en loopt de kernstroom door.
Draaien:  python3 wijnboek/tests/test_smoke.py   (vanuit de repo-map; vereist de anthropic- en PyJWT-pakketten)"""
import json, os, subprocess, sys, tempfile, time, unittest, urllib.request, urllib.error

HIER = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(HIER, "..", "app", "server.py")
PORT = "18099"
BASE = f"http://127.0.0.1:{PORT}"


def call(pad, methode="GET", body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + pad, data=data, method=methode, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}"), r.headers
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}"), e.headers


class Rook(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        opt = os.path.join(cls.tmp, "opt.json")
        json.dump({"owner_email": "test@example.nl", "scan_limiet": 2}, open(opt, "w"))
        env = dict(os.environ, WIJN_PORT=PORT, WIJN_OPTIONS=opt, WIJN_DB=os.path.join(cls.tmp, "db.sqlite"),
                   WIJN_BACKUP_DIR=os.path.join(cls.tmp, "bk"), WIJN_DEV_USER="test@example.nl")
        cls.proc = subprocess.Popen([sys.executable, SERVER], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try:
                call("/api/me")
                break
            except Exception:
                time.sleep(0.2)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()

    def test_1_headers(self):
        _, _, h = call("/api/me")
        self.assertEqual(h.get("X-Content-Type-Options"), "nosniff")
        self.assertIn("default-src 'self'", h.get("Content-Security-Policy", ""))

    def test_1b_scripts_altijd_van_deze_versie(self):
        import hashlib, re
        with urllib.request.urlopen(BASE + "/") as r:
            html = r.read().decode()
        links = re.findall(r'<script src="([^"]+)"', html)
        self.assertEqual([x.split("?")[0] for x in links], ["tekstvak.js", "tocht.js", "tocht-ui.js"])
        for x in links:
            with urllib.request.urlopen(BASE + "/" + x) as r:
                self.assertEqual(x.split("?v=")[1], hashlib.sha1(r.read()).hexdigest()[:10])

    def test_2_wijn_bewaren_wijzigen_terugzetten(self):
        call("/api/me", "POST", {"naam": "Test"})
        wid = "testwijn1"
        wijn = {"naam": "Testwijn", "status": "kelder", "flessen": 2, "voorraad": {"2020": 2}}
        st, _, _ = call(f"/api/wines/{wid}", "PUT", {"wijn": wijn})
        self.assertEqual(st, 200)
        st, _, _ = call(f"/api/wines/{wid}", "PUT", {"wijn": {**wijn, "naam": "Testwijn 2"}})
        self.assertEqual(st, 200)
        lijst = call("/api/wines")[1]
        self.assertTrue(any(x["id"] == wid and x["naam"] == "Testwijn 2" for x in lijst))
        log = [l for l in call("/api/log")[1] if l["wine_id"] == wid and l["terug"]]
        self.assertTrue(log, "logboek bevat een eerdere versie")
        st, _, _ = call(f"/api/log/{log[0]['id']}/revert", "POST", {})
        self.assertEqual(st, 200)
        lijst = call("/api/wines")[1]
        self.assertTrue(any(x["id"] == wid and x["naam"] == "Testwijn" for x in lijst), "terugzetten werkt")
        self.assertEqual(call(f"/api/wines/{wid}/trash", "POST", {})[0], 200)
        self.assertEqual(call(f"/api/wines/{wid}/restore", "POST", {})[0], 200)

    def test_2b_foto_los_en_behouden(self):
        import base64
        raw = b"\xff\xd8\xff\xe0fake-jpeg-bytes"
        foto = "data:image/jpeg;base64," + base64.b64encode(raw).decode()
        wid = "fotowijn1"
        call(f"/api/wines/{wid}", "PUT", {"wijn": {"naam": "Fotowijn", "status": "kelder", "foto": foto}})
        w = [x for x in call("/api/wines")[1] if x["id"] == wid][0]
        self.assertTrue(w["foto"].startswith("api/foto/"), "lijst bevat een korte fotolink, geen zware data")
        with urllib.request.urlopen(BASE + "/" + w["foto"]) as r:
            self.assertEqual(r.read(), raw)
            self.assertIn("immutable", r.headers.get("Cache-Control"))
        call(f"/api/wines/{wid}", "PUT", {"wijn": {**w, "naam": "Fotowijn 2"}})  # browser stuurt de link terug
        with urllib.request.urlopen(BASE + "/" + w["foto"]) as r:
            self.assertEqual(r.read(), raw, "foto blijft bewaard na opslaan met link")
        w2 = {k: v for k, v in w.items() if k != "foto"}
        call(f"/api/wines/{wid}", "PUT", {"wijn": w2})  # foto weghalen
        w3 = [x for x in call("/api/wines")[1] if x["id"] == wid][0]
        self.assertFalse(w3.get("foto"))

    def test_3_andere_site_wordt_geweigerd(self):
        st, _, _ = call("/api/me", "POST", {"naam": "X"}, {"Sec-Fetch-Site": "cross-site", "Origin": "https://kwaad.example"})
        self.assertEqual(st, 403)
        st, _, _ = call("/api/me", "POST", {"naam": "Test"}, {"Sec-Fetch-Site": "same-origin"})
        self.assertEqual(st, 200)

    def test_4_zonder_ai_geen_scan(self):
        st, j, _ = call("/api/recognize", "POST", {"text": "Rioja"})
        self.assertEqual(st, 503)
        st, _, _ = call("/api/portret", "POST", {})
        self.assertEqual(st, 503)

    def test_5_kurkentocht_raakt_niets_kwijt(self):
        import sqlite3
        regel = lambda cid, **m: {"cid": cid, "tocht": "tocht-1", "t": 5, "soort": "antwoord", "stap": 1, "data": {"k": "body", "v": "goed"}, **m}
        aantal = lambda: len(call("/api/tocht")[1]["tochten"][0]["log"])
        nieuw = {"id": "tocht-1", "kleur": "Wit", "versie": 1, "plan": {"stappen": [1]}}
        self.assertEqual(call("/api/tocht", "POST", {"tocht": nieuw, "regels": [regel("regel-1")]})[1], {"bewaard": ["regel-1"]})
        # dubbel insturen verandert niets, ook het plan niet
        self.assertEqual(call("/api/tocht", "POST", {"tocht": {**nieuw, "plan": {"stappen": []}}, "regels": [regel("regel-1", data={"k": "x"})]})[0], 200)
        t = call("/api/tocht")[1]["tochten"]
        self.assertEqual((len(t), t[0]["plan"], t[0]["log"][0]["data"]["k"], aantal()), (1, {"stappen": [1]}, "body", 1))
        # alles of niets
        for fout in (regel("regel-3", soort="wissen"), regel("regel-3", tocht="van-iemand-anders"), regel("regel-3", data=None), regel("regel-3", stap="x")):
            self.assertEqual(call("/api/tocht", "POST", {"regels": [regel("regel-2"), fout]})[0], 400)
        self.assertEqual(aantal(), 1)
        c = sqlite3.connect(os.path.join(self.tmp, "db.sqlite"))
        for sql in ("DELETE FROM tochten", "DELETE FROM tocht_log", "UPDATE tocht_log SET data='{}'", "UPDATE tochten SET plan='{}'"):
            with self.assertRaises(sqlite3.DatabaseError):
                c.execute(sql)
        c.close()

    def test_6_kurkentocht_alleen_eigenaar(self):
        opt = os.path.join(self.tmp, "opt.json")
        env = dict(os.environ, WIJN_PORT="18097", WIJN_OPTIONS=opt, WIJN_DB=os.path.join(self.tmp, "db2.sqlite"),
                   WIJN_BACKUP_DIR=os.path.join(self.tmp, "bk2"), WIJN_DEV_USER="vriend@example.nl")
        p = subprocess.Popen([sys.executable, SERVER], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(50):
                try:
                    me = json.loads(urllib.request.urlopen("http://127.0.0.1:18097/api/me", timeout=5).read())
                    break
                except Exception:
                    time.sleep(0.2)
            self.assertFalse(me["tocht"])
            with self.assertRaises(urllib.error.HTTPError) as e:
                urllib.request.urlopen("http://127.0.0.1:18097/api/tocht", timeout=5)
            self.assertEqual(e.exception.code, 404)
        finally:
            p.terminate()
            p.wait()

    def test_9_volledige_backup_terugzetten(self):
        """Na een update en een teruggezette kopie is alles er nog, van elke gebruiker en uit elke tabel."""
        import glob, shutil, sqlite3
        T = ("wines", "log", "profiles", "aanmeldingen", "wijnkaarten", "feedback", "tochten", "tocht_log")

        def inhoud(pad):
            c = sqlite3.connect(pad)
            try:
                return {t: c.execute(f"SELECT * FROM {t} ORDER BY 1,2").fetchall() for t in T}
            finally:
                c.close()

        tmp = tempfile.mkdtemp()
        db, bk = os.path.join(tmp, "db.sqlite"), os.path.join(tmp, "bk")
        server = os.path.join(tmp, "app", "server.py")
        shutil.copytree(os.path.dirname(SERVER), os.path.dirname(server))
        opt = os.path.join(tmp, "opt.json")
        with open(opt, "w") as f:
            json.dump({"owner_email": "a@example.nl"}, f)
        poort = "18098"

        def draai(actie=None):
            env = dict(os.environ, WIJN_PORT=poort, WIJN_OPTIONS=opt, WIJN_DB=db, WIJN_BACKUP_DIR=bk, WIJN_DEV_USER="a@example.nl")
            p = subprocess.Popen([sys.executable, server], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                for _ in range(50):
                    try:
                        urllib.request.urlopen(f"http://127.0.0.1:{poort}/api/me", timeout=5).read()
                        break
                    except Exception:
                        time.sleep(0.2)
                else:
                    self.fail("server start niet")
                time.sleep(0.5)
                return actie() if actie else None
            finally:
                p.terminate()
                p.wait()

        draai()  # maakt de tabellen
        c = sqlite3.connect(db)
        for u in ("a@example.nl", "b@example.nl"):
            c.execute("INSERT INTO wines VALUES(?,?,?,?,?)", (u, "w1", json.dumps({"id": "w1", "naam": "Rioja", "gekochtOp": "2026-01-01", "foto": "data:image/jpeg;base64,AAAA"}), 1, 0))
            c.execute("INSERT INTO log(user,t,action,name,wine_id,before) VALUES(?,?,?,?,?,?)", (u, 1, "gewijzigd", "Rioja", "w1", "{}"))
            c.execute("INSERT OR REPLACE INTO profiles VALUES(?,?,?)", (u, "Naam", json.dumps({"portret": {"zin": "x"}})))
            c.execute("INSERT INTO wijnkaarten(user,t,plek,foto,data) VALUES(?,?,?,?,?)", (u, 1, "Bistro", "f", "{}"))
            c.execute("INSERT INTO tochten VALUES(?,?,?,?,?,?)", ("tocht-" + u[0], u, "Wit", 1, '{"stappen":[]}', 1))
            c.execute("INSERT INTO tocht_log(cid,tocht,t,soort,stap,data) VALUES(?,?,?,?,?,?)", ("regel-" + u[0], "tocht-" + u[0], 1, "proef", 1, '{"sterren":4}'))
        c.execute("INSERT INTO aanmeldingen(email,naam,t) VALUES('c@example.nl','C',1)")
        c.execute("INSERT INTO feedback(user,name,t,text) VALUES('b@example.nl','B',1,'top')")
        c.commit()
        c.close()
        voor = inhoud(db)
        with open(server, "a") as f:
            f.write("\n# nieuwe versie\n")
        draai()  # start na een update
        kopie = sorted(glob.glob(os.path.join(bk, "kurk-update-*.db")))
        self.assertEqual(len(kopie), 1, "precies één kopie van voor de update")
        self.assertEqual(inhoud(kopie[0]), voor, "kopie bevat alles")
        draai()  # gewone herstart: geen nieuwe kopie
        self.assertEqual(len(glob.glob(os.path.join(bk, "kurk-update-*.db"))), 1)
        self.assertTrue(glob.glob(os.path.join(bk, "kurk-dag-*.db")), "dagkopie bestaat")
        with open(db, "wb") as f:
            f.write(b"kapot")  # ramp
        shutil.copy(kopie[0], db)  # terugzetten
        wijnen = draai(lambda: json.loads(urllib.request.urlopen(f"http://127.0.0.1:{poort}/api/wines", timeout=5).read()))
        self.assertEqual([w["naam"] for w in wijnen], ["Rioja"], "app draait op de teruggezette kopie")
        self.assertEqual(inhoud(db), voor, "alles is precies terug")


class Startpagina(unittest.TestCase):
    """Met Cloudflare Access aan: buiten /app/ alles openbaar, gegevens alleen onder /app/ met de header van Access."""

    def test_open_en_dicht(self):
        import threading
        from http.server import BaseHTTPRequestHandler, HTTPServer
        import jwt
        from cryptography.hazmat.primitives.asymmetric import rsa
        sleutel = rsa.generate_private_key(public_exponent=65537, key_size=2048)

        class Certs(BaseHTTPRequestHandler):
            def do_GET(self):
                k = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(sleutel.public_key())) | {"kid": "k", "alg": "RS256", "use": "sig"}
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"keys": [k]}).encode())

            def log_message(self, *a):
                pass

        certs = HTTPServer(("127.0.0.1", 0), Certs)
        threading.Thread(target=certs.serve_forever, daemon=True).start()
        tmp = tempfile.mkdtemp()
        opt = os.path.join(tmp, "o")
        with open(opt, "w") as f:
            json.dump({"owner_email": "test@example.nl", "cf_team_domain": "team.test", "cf_aud": "app"}, f)
        env = {k: v for k, v in os.environ.items() if k != "WIJN_DEV_USER"}
        env |= dict(WIJN_PORT="18097", WIJN_OPTIONS=opt, WIJN_DB=os.path.join(tmp, "db"), WIJN_BACKUP_DIR=os.path.join(tmp, "bk"),
                    WIJN_CERTS=f"http://127.0.0.1:{certs.server_port}")
        p = subprocess.Popen([sys.executable, SERVER], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(p.terminate)

        class Geen(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a):
                return None

        def kaal(pad, headers=None, methode="GET", body=None):
            req = urllib.request.Request("http://127.0.0.1:18097" + pad, headers=headers or {}, method=methode, data=body)
            try:
                with urllib.request.build_opener(Geen).open(req, timeout=10) as r:
                    return r.status, None, r.read().decode("utf-8", "replace")
            except urllib.error.HTTPError as e:
                return e.code, e.headers.get("Location"), ""

        for _ in range(50):
            try:
                kaal("/")
                break
            except OSError:
                time.sleep(0.2)
        t = jwt.encode({"email": "vriend@example.nl", "aud": "app", "exp": int(time.time()) + 600}, sleutel, "RS256", headers={"kid": "k"})
        header, koek = {"Cf-Access-Jwt-Assertion": t}, {"Cookie": "x=1; CF_Authorization=" + t}
        self.assertIn('href="/app/">Inloggen', kaal("/")[2])
        self.assertEqual(kaal("/", koek)[:2], (302, "/app/"))
        self.assertEqual(kaal("/", {"Cookie": "CF_Authorization=onzin"})[0], 200)
        self.assertEqual(kaal("/app")[:2], (302, "/app/"))
        self.assertIn('href="/aanmelden/manifest.webmanifest"', kaal("/app/")[2])
        self.assertEqual(kaal("/aanmelden")[0], 200)
        self.assertEqual(kaal("/app/api/me", header)[0], 200)
        self.assertEqual((kaal("/app/api/me")[0], kaal("/app/api/me", koek)[0]), (401, 401))
        self.assertEqual(kaal("/api/me", header)[:2], (307, "/app/api/me"))
        self.assertEqual(kaal("/api/wines/a1", header, "PUT", b"{}")[:2], (307, "/app/api/wines/a1"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
