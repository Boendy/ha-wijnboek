"""Huishoudboekje: kleine webserver met SQLite voor vaste lasten, contracten en spaarpotjes.

Draait als Home Assistant-app. Toegang alleen voor Home Assistant-gebruikers (via ingress) of
e-mailadressen (via Cloudflare Access) die in de instellingen staan. Bedragen zijn hele centen.
"""
import calendar
import hashlib
import json
import os
import re
import sqlite3
import threading
import time
import urllib.request
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import jwt

OPTIONS_FILE = os.environ.get("HB_OPTIONS", "/data/options.json")
DB_FILE = os.environ.get("HB_DB", "/data/huishoudboekje.db")
BACKUP_DIR = os.environ.get("HB_BACKUP_DIR", "/data/backup")
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
PORT = int(os.environ.get("HB_PORT", "8099"))
HA_API = os.environ.get("HB_HA_API", "http://supervisor/core/api")
INGRESS_IP = os.environ.get("HB_INGRESS_IP", "172.30.32.2")
TZ = ZoneInfo("Europe/Amsterdam")
MAX_BODY = 256 * 1024
BEWAAR_DAGEN, BEWAAR_UPDATES = 14, 5
MELD_DAGEN = (30, 7)

CATEGORIEEN = ["Inkomen", "Wonen", "Boodschappen", "Verzekeringen", "Abonnementen", "Telefoon", "Sport", "Auto",
               "Overig", "Jaarlasten", "Sparen"]
FREQS = ("maand", "kwartaal", "jaar")
MAANDEN = "januari februari maart april mei juni juli augustus september oktober november december".split()

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
       "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'")


def load_options():
    try:
        with open(OPTIONS_FILE) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


OPT = load_options()
EMAILS = {e.strip().lower() for e in OPT.get("toegestane_emails") or [] if e.strip()}
HA_IDS = {u.strip() for u in OPT.get("toegestane_ha_gebruikers") or [] if u.strip()}
TEAM = (OPT.get("cf_team_domain") or "").strip().replace("https://", "").strip("/")
AUD = (OPT.get("cf_aud") or "").strip()
TELEGRAM = (OPT.get("telegram") or "").strip()
jwks = jwt.PyJWKClient(f"https://{TEAM}/cdn-cgi/access/certs", cache_keys=True) if TEAM and AUD else None

_lock = threading.RLock()


class Conflict(Exception):
    pass


def vandaag():
    return datetime.now(TZ).date()


# ---------------------------------------------------------------- back-up
def tel_rijen(c):
    namen = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    return {n: c.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in namen}


def maak_backup(doel, bron):
    """Kopie van de hele database. Telt pas als hij leesbaar en compleet is; anders blijft er niets staan."""
    tmp = doel + ".tmp"
    try:
        kopie = sqlite3.connect(tmp)
        try:
            with _lock:
                bron.backup(kopie)
                verwacht = tel_rijen(bron)
            if kopie.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or tel_rijen(kopie) != verwacht:
                raise RuntimeError("kopie klopt niet")
        finally:
            kopie.close()
        os.replace(tmp, doel)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def ruim_op(begin, bewaar):
    for fn in sorted(f for f in os.listdir(BACKUP_DIR) if f.startswith(begin) and f.endswith(".db"))[:-bewaar]:
        os.remove(os.path.join(BACKUP_DIR, fn))


def backup_bij_update():
    """Eerste start met nieuwe code: eerst de database bewaren zoals de vorige versie hem achterliet."""
    if not os.path.exists(DB_FILE) or not os.path.getsize(DB_FILE):
        return
    with open(os.path.abspath(__file__), "rb") as f:
        merk = hashlib.sha1(f.read()).hexdigest()[:10]
    if any(f.startswith("update-") and f.endswith(f"-{merk}.db") for f in os.listdir(BACKUP_DIR)):
        return
    oud = sqlite3.connect(DB_FILE)
    try:
        maak_backup(os.path.join(BACKUP_DIR, f"update-{datetime.now(TZ):%Y%m%d-%H%M%S}-{merk}.db"), oud)
    finally:
        oud.close()
    ruim_op("update-", BEWAAR_UPDATES)


def dagbackup():
    doel = os.path.join(BACKUP_DIR, f"dag-{vandaag()}.db")
    if not os.path.exists(doel):
        maak_backup(doel, con)
        ruim_op("dag-", BEWAAR_DAGEN)


# ---------------------------------------------------------------- database
os.makedirs(BACKUP_DIR, exist_ok=True)
try:
    backup_bij_update()  # vóór er iets aan de tabellen verandert
except Exception as e:  # een volle schijf mag de app niet tegenhouden
    print("Kopie voor update mislukt:", e, flush=True)

con = sqlite3.connect(DB_FILE, check_same_thread=False)
con.row_factory = sqlite3.Row
con.executescript("""
CREATE TABLE IF NOT EXISTS items(soort TEXT, id TEXT, data TEXT NOT NULL, versie INTEGER NOT NULL,
  verwijderd INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(soort, id));
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER, wie TEXT, actie TEXT, naam TEXT,
  soort TEXT, item TEXT, ervoor TEXT);
CREATE TABLE IF NOT EXISTS meldingen(sleutel TEXT PRIMARY KEY, t INTEGER);
""")
con.commit()


def lees(soort):
    with _lock:
        rijen = con.execute("SELECT id, data, versie FROM items WHERE soort=? AND verwijderd=0", (soort,)).fetchall()
    return [{**json.loads(r["data"]), "id": r["id"], "versie": r["versie"]} for r in rijen]


def schrijf(soort, iid, data, wie, actie, versie=None, controleer=True):
    """Bewaart (data) of verwijdert (data=None) een item en schrijft de oude stand in de geschiedenis."""
    with _lock, con:
        oud = con.execute("SELECT * FROM items WHERE soort=? AND id=?", (soort, iid)).fetchone()
        actief = oud is not None and not oud["verwijderd"]
        if controleer and (oud["versie"] if actief else None) != versie:
            raise Conflict
        if data is None and not actief:
            raise Conflict
        naam = (data or json.loads(oud["data"]))["naam"]
        con.execute("INSERT INTO log(t,wie,actie,naam,soort,item,ervoor) VALUES(?,?,?,?,?,?,?)",
                    (int(time.time()), wie, actie, naam, soort, iid, oud["data"] if actief else None))
        nieuw = (oud["versie"] if oud else 0) + 1
        tekst = oud["data"] if data is None else json.dumps(data, ensure_ascii=False)
        con.execute("INSERT OR REPLACE INTO items(soort,id,data,versie,verwijderd) VALUES(?,?,?,?,?)",
                    (soort, iid, tekst, nieuw, int(data is None)))
    return nieuw


# ---------------------------------------------------------------- controle van invoer
def _naam(v):
    naam = str(v or "").strip()[:80]
    if not naam:
        raise ValueError("Vul een naam in.")
    return naam


def _datum(v, wat):
    if not v:
        return None
    try:
        return date.fromisoformat(v).isoformat()
    except (TypeError, ValueError):
        raise ValueError(f"De {wat} klopt niet.") from None


def _centen(v):
    if type(v) is not int or not 0 <= v <= 100_000_000:
        raise ValueError("Vul een geldig bedrag in.")
    return v


def schone_post(b):
    p = {"naam": _naam(b.get("naam")), "bedrag": _centen(b.get("bedrag")), "freq": b.get("freq"),
         "categorie": b.get("categorie"), "maand": None, "contract": None}
    if p["freq"] not in FREQS:
        raise ValueError("Kies per maand, kwartaal of jaar.")
    if p["categorie"] not in CATEGORIEEN:
        raise ValueError("Kies een categorie.")
    if p["freq"] != "maand" and b.get("maand") is not None:
        if type(b["maand"]) is not int or not 1 <= b["maand"] <= 12:
            raise ValueError("Kies een geldige betaalmaand.")
        p["maand"] = b["maand"]
    c = b.get("contract")
    if c:
        start, eind = _datum(c.get("start"), "startdatum"), _datum(c.get("eind"), "einddatum")
        if start and eind and eind <= start:
            raise ValueError("De einddatum moet na de startdatum liggen.")
        if c.get("opzeg") not in (0, 1, 2, 3):
            raise ValueError("Kies een opzegtermijn.")
        p["contract"] = {"start": start, "eind": eind, "opzeg": c["opzeg"]}
    return p


def schoon_potje(b):
    ids = b.get("posten")
    if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
        raise ValueError("Kies welke posten in het potje horen.")
    saldo = b.get("saldo")
    return {"naam": _naam(b.get("naam")), "posten": list(dict.fromkeys(ids))[:200],
            "saldo": None if saldo is None else _centen(saldo), "saldoOp": _datum(b.get("saldoOp"), "saldodatum")}


SCHOON = {"posten": schone_post, "potjes": schoon_potje}


# ---------------------------------------------------------------- overnemen uit Home Assistant
def ha(pad, body=None):
    req = urllib.request.Request(HA_API + pad, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {os.environ.get('SUPERVISOR_TOKEN', '')}",
                                          "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read() or b"null")


def neem_over(wie):
    """Eenmalig de posten uit input_text.hb_post_XX ("Naam|Categorie|bedrag|freq"). Alles of niets."""
    nieuw = []
    for s in sorted(ha("/states"), key=lambda s: s["entity_id"]):
        if not s["entity_id"].startswith("input_text.hb_post_") or "|" not in s["state"]:
            continue
        try:
            naam, cat, bedrag, freq = s["state"].split("|")
            post = schone_post({"naam": naam, "categorie": cat, "freq": freq, "bedrag": round(float(bedrag) * 100)})
        except ValueError as e:
            raise ValueError(f"{s['entity_id']} is niet leesbaar ({e}). Er is niets overgenomen.") from None
        nieuw.append((s["entity_id"].split(".")[1], post))
    if not nieuw:
        raise ValueError("Geen posten gevonden in Home Assistant.")
    with _lock, con:
        if con.execute("SELECT 1 FROM items WHERE soort='posten'").fetchone():
            raise ValueError("Er staan al posten in de app. Overnemen kan maar één keer.")
        for iid, post in nieuw:
            con.execute("INSERT INTO items(soort,id,data,versie) VALUES('posten',?,?,1)", (iid, json.dumps(post, ensure_ascii=False)))
        con.execute("INSERT INTO log(t,wie,actie,naam) VALUES(?,?,?,?)",
                    (int(time.time()), wie, "overgenomen", f"{len(nieuw)} posten uit Home Assistant"))
    return len(nieuw)


# ---------------------------------------------------------------- contractmeldingen
def opzeg_voor(contract):
    """Laatste dag om op te zeggen. Zelfde regel als opzegVoor() in reken.js."""
    if not contract or not contract["eind"]:
        return None
    e = date.fromisoformat(contract["eind"])
    m = e.year * 12 + e.month - 1 - contract["opzeg"]
    jaar, maand = m // 12, m % 12 + 1
    return date(jaar, maand, min(e.day, calendar.monthrange(jaar, maand)[1]))


def datum_nl(d):
    return f"{d.day} {MAANDEN[d.month - 1]} {d.year}"


def te_melden(posten, dag, gedaan):
    """Geeft (sleutels, tekst) per contract waarvoor nu een melding hoort."""
    uit = []
    for p in posten:
        d = opzeg_voor(p["contract"])
        if not d or d < dag:
            continue
        nog = (d - dag).days
        sleutels = [f"{p['id']}:{d}:{n}" for n in MELD_DAGEN if nog <= n]
        if not sleutels or sleutels[-1] in gedaan:
            continue
        rest = "vandaag is de laatste dag" if nog == 0 else f"nog {nog} {'dag' if nog == 1 else 'dagen'}"
        uit.append((sleutels, f"📄 {p['naam']}: opzeggen kan tot en met {datum_nl(d)} ({rest}). "
                              f"Het contract loopt tot {datum_nl(date.fromisoformat(p['contract']['eind']))}."))
    return uit


def meld_contracten():
    if not TELEGRAM or not 9 <= datetime.now(TZ).hour < 21:
        return
    with _lock:
        gedaan = {r[0] for r in con.execute("SELECT sleutel FROM meldingen")}
    for sleutels, tekst in te_melden(lees("posten"), vandaag(), gedaan):
        ha("/services/telegram_bot/send_message", {"entity_id": TELEGRAM, "message": tekst, "parse_mode": "plain_text"})
        with _lock, con:  # pas afvinken als het versturen lukte
            con.executemany("INSERT OR IGNORE INTO meldingen VALUES(?,?)", [(s, int(time.time())) for s in sleutels])


def achtergrond():
    while True:
        for taak in (dagbackup, meld_contracten):
            try:
                taak()
            except Exception as e:  # mag de app nooit laten vallen
                print(f"{taak.__name__} mislukt:", e, flush=True)
        time.sleep(3600)


# ---------------------------------------------------------------- webserver
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json"}


class Handler(BaseHTTPRequestHandler):
    server_version = "Huishoudboekje"

    def log_message(self, fmt, *args):
        pass

    def stuur(self, data, ctype="application/json; charset=utf-8", code=200, cache="no-store"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        for k, v in (("Content-Type", ctype), ("Cache-Control", cache), ("X-Content-Type-Options", "nosniff"),
                     ("Referrer-Policy", "same-origin"), ("Content-Security-Policy", CSP), ("Content-Length", str(len(data)))):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("Te veel gegevens.")
        b = json.loads(self.rfile.read(n) or b"{}")
        if not isinstance(b, dict):
            raise ValueError("Ongeldig verzoek.")
        return b

    def wie(self):
        """Naam van de gebruiker, of None als die er niet in mag."""
        if self.client_address[0] == INGRESS_IP:  # de Supervisor zet deze headers zelf en wist wat de browser meestuurt
            if self.headers.get("X-Remote-User-Id") in HA_IDS:
                return self.headers.get("X-Remote-User-Display-Name") or self.headers.get("X-Remote-User-Name") or "Home Assistant"
            return None
        token = self.headers.get("Cf-Access-Jwt-Assertion")
        if not (jwks and token):
            return None
        try:
            claims = jwt.decode(token, jwks.get_signing_key_from_jwt(token).key, algorithms=["RS256"], audience=AUD,
                                issuer=f"https://{TEAM}")
        except Exception as e:
            print("Ongeldige Access-token:", e, flush=True)
            return None
        email = (claims.get("email") or "").lower()
        return email if email in EMAILS else None

    def zelfde_herkomst(self):
        site = (self.headers.get("Sec-Fetch-Site") or "").lower()
        if site:
            return site in ("same-origin", "none")
        origin = self.headers.get("Origin")
        return not origin or urlparse(origin).netloc.lower() == (self.headers.get("Host") or "").lower()

    def bestand(self, pad):
        naam = os.path.basename(pad) or "index.html"
        vol = os.path.join(STATIC, naam)
        if not os.path.isfile(vol):
            return self.stuur({"fout": "niet gevonden"}, code=404)
        with open(vol, "rb") as f:
            self.stuur(f.read(), TYPES.get(os.path.splitext(vol)[1], "application/octet-stream"), cache="no-cache")

    def route(self, method):
        pad = urlparse(self.path).path
        if "/api/" not in pad:
            return self.bestand(pad) if method == "GET" else self.stuur({"fout": "niet gevonden"}, code=404)
        if method != "GET" and not self.zelfde_herkomst():
            return self.stuur({"fout": "Verzoek geweigerd (onbekende herkomst)."}, code=403)
        wie = self.wie()
        if not wie:
            return self.stuur({"fout": "Je hebt geen toegang tot het huishoudboekje."}, code=403)
        try:
            self.api(method, pad.split("/api/", 1)[1], wie)
        except Conflict:
            self.stuur({"fout": "Dit is intussen door iemand anders aangepast. Je ziet nu de nieuwste versie."}, code=409)
        except OSError as e:
            print("Home Assistant niet bereikbaar:", e, flush=True)
            self.stuur({"fout": "Home Assistant is nu niet bereikbaar. Probeer het zo nog eens."}, code=502)
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            self.stuur({"fout": str(e) if type(e) is ValueError else "Ongeldig verzoek."}, code=400)

    def api(self, method, p, wie):
        if method == "GET" and p == "alles":
            return self.stuur({"wie": wie, "vandaag": vandaag().isoformat(), "categorieen": CATEGORIEEN,
                               "posten": lees("posten"), "potjes": lees("potjes")})
        if method == "POST" and p == "overnemen":
            return self.stuur({"aantal": neem_over(wie)})
        if method == "GET" and p == "log":
            with _lock:
                rijen = con.execute("SELECT * FROM log ORDER BY id DESC LIMIT 200").fetchall()
            return self.stuur([{"id": r["id"], "t": r["t"], "wie": r["wie"], "actie": r["actie"], "naam": r["naam"],
                                "terug": r["ervoor"] is not None} for r in rijen])
        m = re.fullmatch(r"log/(\d+)/terug", p)
        if m and method == "POST":
            with _lock:
                r = con.execute("SELECT * FROM log WHERE id=? AND ervoor IS NOT NULL", (int(m[1]),)).fetchone()
            if not r:
                raise ValueError("Deze versie is er niet meer.")
            schrijf(r["soort"], r["item"], json.loads(r["ervoor"]), wie, "teruggezet", controleer=False)
            return self.stuur({"ok": True})
        m = re.fullmatch(r"(posten|potjes)/([A-Za-z0-9_-]{6,60})", p)
        if m and method in ("PUT", "DELETE"):
            b = self.body()
            versie = b.get("versie")
            data = SCHOON[m[1]](b["item"]) if method == "PUT" else None
            actie = "verwijderd" if data is None else "toegevoegd" if versie is None else "gewijzigd"
            return self.stuur({"versie": schrijf(m[1], m[2], data, wie, actie, versie)})
        self.stuur({"fout": "niet gevonden"}, code=404)

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")


if __name__ == "__main__":
    threading.Thread(target=achtergrond, daemon=True).start()
    print(f"Huishoudboekje luistert op poort {PORT}. Cloudflare Access: {'aan' if jwks else 'uit'}.", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
