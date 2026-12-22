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


if __name__ == "__main__":
    unittest.main(verbosity=2)
