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

    def test_9_volledige_backup_terugzetten(self):
        """Na een update en een teruggezette kopie is alles er nog, van elke gebruiker en uit elke tabel."""
        import glob, shutil, sqlite3
        T = ("wines", "log", "profiles", "aanmeldingen", "wijnkaarten", "feedback")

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
