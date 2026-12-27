"""Wijnboek: kleine webserver met SQLite voor een persoonlijk wijnboek.

Draait als Home Assistant-app. Gebruikers worden herkend via Cloudflare Access
(e-mail uit de ondertekende JWT) of via Home Assistant ingress (eigenaar).
"""
import base64
import hashlib
import json
import os
import random
import re
import sqlite3
import threading
import time
import unicodedata
import uuid
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import urllib.request

import anthropic
import jwt

OPTIONS_FILE = os.environ.get("WIJN_OPTIONS", "/data/options.json")
DB_FILE = os.environ.get("WIJN_DB", "/data/wijnboek.db")
BACKUP_DIR = os.environ.get("WIJN_BACKUP_DIR", "/share/wijnboek")
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
PORT = int(os.environ.get("WIJN_PORT", "8099"))
DEV_USER = os.environ.get("WIJN_DEV_USER")  # alleen voor lokaal testen
INGRESS_IP = "172.30.32.2"
MODEL = "claude-opus-5-5"
CHECK_MODEL = "claude-haiku-5-5"  # goedkope controle of een foto een wijnfles is
GEEN_WIJN = "Dit lijkt geen foto van een wijnfles. Maak een foto van de fles of het etiket."
MAX_BODY = 12 * 1024 * 1024


CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'")


def load_options():
    try:
        with open(OPTIONS_FILE) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


OPT = load_options()
OWNER = (OPT.get("owner_email") or "").strip().lower()
API_KEY = (OPT.get("anthropic_api_key") or os.environ.get("ANTHROPIC_API_KEY") or "").strip()
TEAM = (OPT.get("cf_team_domain") or "").strip().replace("https://", "").strip("/")
AUD = (OPT.get("cf_aud") or "").strip()
KEEP_DAYS = int(OPT.get("backup_keep_days") or 30)
BEWAAR_DAGEN = 14  # volledige dagkopieën
BEWAAR_UPDATES = 5  # volledige kopieën van vlak voor een update

client = anthropic.Anthropic(api_key=API_KEY) if API_KEY else None
CERTS = os.environ.get("WIJN_CERTS", f"https://{TEAM}/cdn-cgi/access/certs")
jwks = jwt.PyJWKClient(CERTS, cache_keys=True) if TEAM and AUD else None

# ---------------------------------------------------------------- database
_lock = threading.Lock()


def tel_rijen(c):
    """Aantal rijen per tabel, om een kopie met het origineel te vergelijken."""
    namen = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    return {n: c.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in namen}


def volledige_backup(doel, bron=None):
    """Kopie van de hele database (alle tabellen). Telt pas als hij leesbaar en compleet is; anders blijft er niets staan."""
    tmp = doel + ".tmp"
    if os.path.exists(tmp):
        os.remove(tmp)
    try:
        kopie = sqlite3.connect(tmp)
        try:
            with _lock:
                (bron or con).backup(kopie)
                verwacht = tel_rijen(bron or con)
            if kopie.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise RuntimeError("kopie is beschadigd")
            if tel_rijen(kopie) != verwacht:
                raise RuntimeError("kopie is niet compleet")
        finally:
            kopie.close()
        with open(tmp, "rb") as f:
            os.fsync(f.fileno())
        os.replace(tmp, doel)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise
    return verwacht


def app_vingerafdruk():
    """Verandert zodra de app-code verandert, dus na elke update."""
    h = hashlib.sha1()
    for pad in (os.path.abspath(__file__), os.path.join(STATIC, "index.html"), os.path.join(STATIC, "tekstvak.js"), os.path.join(STATIC, "tocht.js"), os.path.join(STATIC, "tocht-ui.js")):
        with open(pad, "rb") as f:
            h.update(f.read())
    return h.hexdigest()[:10]


def met_versies(html):
    """Zet achter elk eigen script een code die met de inhoud meeverandert. Zo kan een telefoon of Cloudflare
    nooit een oud script bij een nieuwe pagina gebruiken."""
    def versie(m):
        with open(os.path.join(STATIC, m.group(1).decode()), "rb") as f:
            return b'<script src="' + m.group(1) + b"?v=" + hashlib.sha1(f.read()).hexdigest()[:10].encode() + b'">'
    return re.sub(rb'<script src="([\w-]+\.js)">', versie, html)


with open(os.path.join(STATIC, "start.css"), "rb") as f:
    START_CSS = hashlib.sha1(f.read()).hexdigest()[:10].encode()


def backup_bij_update():
    """Eerste start met nieuwe code: eerst een kopie van de database zoals de vorige versie hem achterliet."""
    if not os.path.exists(DB_FILE) or not os.path.getsize(DB_FILE):
        return
    os.makedirs(BACKUP_DIR, exist_ok=True)
    merk = app_vingerafdruk()
    if any(fn.startswith("kurk-update-") and fn.endswith(f"-{merk}.db") for fn in os.listdir(BACKUP_DIR)):
        return
    oud = sqlite3.connect(DB_FILE)
    try:
        doel = os.path.join(BACKUP_DIR, f"kurk-update-{datetime.now():%Y%m%d-%H%M%S}-{merk}.db")
        n = volledige_backup(doel, oud)
    finally:
        oud.close()
    print(f"Kopie voor update gemaakt en gecontroleerd: {sum(n.values())} rijen, {os.path.getsize(doel) / 1e6:.1f} MB", flush=True)
    for fn in sorted(f for f in os.listdir(BACKUP_DIR) if re.match(r"kurk-update-.*\.db$", f))[:-BEWAAR_UPDATES]:
        os.remove(os.path.join(BACKUP_DIR, fn))


try:
    backup_bij_update()  # vóór er iets aan de tabellen verandert
except Exception as e:  # een volle schijf mag de app niet tegenhouden
    print("Kopie voor update mislukt:", e, flush=True)

con = sqlite3.connect(DB_FILE, check_same_thread=False)
con.row_factory = sqlite3.Row
con.executescript(
    """
CREATE TABLE IF NOT EXISTS wines(user TEXT, id TEXT, data TEXT, updated INTEGER, deleted INTEGER,
  PRIMARY KEY(user, id));
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, t INTEGER, action TEXT,
  name TEXT, wine_id TEXT, before TEXT);
CREATE TABLE IF NOT EXISTS profiles(user TEXT PRIMARY KEY, name TEXT, meta TEXT);
CREATE TABLE IF NOT EXISTS aanmeldingen(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, naam TEXT, bericht TEXT, t INTEGER, status TEXT DEFAULT 'nieuw');
CREATE TABLE IF NOT EXISTS wijnkaarten(id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, t INTEGER, plek TEXT, foto TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, name TEXT, t INTEGER, text TEXT, done INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS log_user ON log(user, t);
CREATE TABLE IF NOT EXISTS tochten(id TEXT PRIMARY KEY, user TEXT NOT NULL, kleur TEXT, versie INTEGER, plan TEXT NOT NULL, gestart INTEGER);
CREATE TABLE IF NOT EXISTS tocht_log(id INTEGER PRIMARY KEY AUTOINCREMENT, cid TEXT NOT NULL UNIQUE, tocht TEXT NOT NULL, t INTEGER,
  soort TEXT NOT NULL, stap INTEGER, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS tocht_log_tocht ON tocht_log(tocht, id);
CREATE TRIGGER IF NOT EXISTS tochten_vast_u BEFORE UPDATE ON tochten BEGIN SELECT RAISE(ABORT, 'een tocht wordt nooit gewijzigd'); END;
CREATE TRIGGER IF NOT EXISTS tochten_vast_d BEFORE DELETE ON tochten BEGIN SELECT RAISE(ABORT, 'een tocht wordt nooit gewist'); END;
CREATE TRIGGER IF NOT EXISTS tocht_log_vast_u BEFORE UPDATE ON tocht_log BEGIN SELECT RAISE(ABORT, 'voortgang wordt nooit gewijzigd'); END;
CREATE TRIGGER IF NOT EXISTS tocht_log_vast_d BEFORE DELETE ON tocht_log BEGIN SELECT RAISE(ABORT, 'voortgang wordt nooit gewist'); END;
"""
)
con.commit()


def now_ms():
    return int(time.time() * 1000)


def q(sql, args=(), one=False):
    with _lock:
        cur = con.execute(sql, args)
        rows = cur.fetchall()
        con.commit()
    return (rows[0] if rows else None) if one else rows


# ---------------------------------------------------------------- foto's los en cachebaar (snelheid)
FOTOS = {}  # hash -> data-url; wordt gevuld bij elke lijst, de browser houdt de foto daarna onthouden


def foto_url(data):
    """Vervangt een zware data-url door een korte, cachebare link. Zelfde foto = zelfde link."""
    if not data or not str(data).startswith("data:"):
        return data
    h = hashlib.sha1(data.encode()).hexdigest()[:20]
    FOTOS[h] = data
    return "api/foto/" + h


def foto_in(w, old):
    """Een foto-link die de browser terugstuurt weer omzetten naar de echte foto (of de oude foto behouden)."""
    f = w.get("foto")
    if isinstance(f, str) and f.startswith("api/foto/"):
        data = FOTOS.get(f.rsplit("/", 1)[-1])
        if data:
            w["foto"] = data
        elif old and old.get("foto"):
            w["foto"] = old["foto"]
        else:
            w.pop("foto", None)
    return w


def get_wine(user, wid):
    r = q("SELECT data FROM wines WHERE user=? AND id=?", (user, wid), one=True)
    return json.loads(r["data"]) if r else None


def put_wine(user, w, action, log_before=True):
    old = get_wine(user, w["id"])
    w["bijgewerkt"] = now_ms()
    w.setdefault("aangemaakt", w["bijgewerkt"])
    before = None
    if old and log_before:
        snap = dict(old)
        snap.pop("foto", None)  # foto niet in elke versie opslaan
        before = json.dumps(snap, ensure_ascii=False)
    with _lock:
        con.execute(
            "INSERT OR REPLACE INTO wines(user,id,data,updated,deleted) VALUES(?,?,?,?,?)",
            (user, w["id"], json.dumps(w, ensure_ascii=False), w["bijgewerkt"], w.get("verwijderd") or 0),
        )
        last = con.execute("SELECT id, t, action, wine_id FROM log WHERE user=? ORDER BY id DESC LIMIT 1", (user,)).fetchone()
        if (action == "gewijzigd" and last and last[2] == "gewijzigd" and last[3] == w["id"]
                and now_ms() - last[1] < 10 * 60 * 1000):
            # direct aanpassen: opeenvolgende wijzigingen aan dezelfde wijn samenvoegen tot één logregel
            con.execute("UPDATE log SET t=?, name=? WHERE id=?", (now_ms(), w.get("naam", ""), last[0]))
        else:
            con.execute(
                "INSERT INTO log(user,t,action,name,wine_id,before) VALUES(?,?,?,?,?,?)",
                (user, now_ms(), action, w.get("naam", ""), w["id"], before),
            )
        con.commit()
    return w


def add_log(user, action, name="", wine_id=""):
    q("INSERT INTO log(user,t,action,name,wine_id) VALUES(?,?,?,?,?)", (user, now_ms(), action, name, wine_id))


def profile(user):
    r = q("SELECT name, meta FROM profiles WHERE user=?", (user,), one=True)
    if not r:
        return {"name": "", "meta": {}}
    return {"name": r["name"] or "", "meta": json.loads(r["meta"] or "{}")}


def save_profile(user, name=None, meta=None):
    p = profile(user)
    if name is not None:
        p["name"] = name
    if meta is not None:
        p["meta"].update(meta)
    q("INSERT OR REPLACE INTO profiles(user,name,meta) VALUES(?,?,?)", (user, p["name"], json.dumps(p["meta"], ensure_ascii=False)))
    return p


def vandaag():
    return datetime.now().strftime("%Y-%m-%d")


SCAN_LIMIET = int(OPT.get("scan_limiet") or 15)
MAX_PER_DAG = {"zoek": 2, "scan": SCAN_LIMIET}


def keer_vandaag(user, soort):
    m = profile(user)["meta"]
    return int(m.get(soort + "Aantal") or 1) if m.get(soort + "Dag") == vandaag() else 0


def al_gebruikt(user, soort):
    """AI-zoeken 2x per dag, scannen volgens scan_limiet (scheelt tokens)."""
    return keer_vandaag(user, soort) >= MAX_PER_DAG[soort]


LIMIET_TEKST = {"scan": f"Je hebt vandaag al {SCAN_LIMIET} keer iets laten opzoeken. Morgen kan het weer, of vul zelf in.",
                "zoek": "Je hebt vandaag al 2 keer iets gevraagd. Morgen kan het weer."}


# ---------------------------------------------------------------- groepsboek (anoniem)
WINKELS_NL = ["Albert Heijn", "Jumbo", "Gall & Gall", "Lidl", "Aldi", "Plus", "Dirk", "Hoogvliet", "Hema"]
_WINKEL_HINTS = [("albert", "Albert Heijn"), ("ah", "Albert Heijn"), ("jumbo", "Jumbo"), ("gall", "Gall & Gall"),
                 ("lidl", "Lidl"), ("aldi", "Aldi"), ("plus", "Plus"), ("dirk", "Dirk"), ("buitenland", "Buitenland"),
                 ("hoogvliet", "Hoogvliet"), ("hema", "Hema"), ("slijter", "Anders"), ("wijnhandel", "Anders"), ("wijnkoper", "Anders"),
                 ("wijnwinkel", "Anders")]


def norm_winkel(v):
    """Zet vrije invoer bij 'Gekocht bij' om naar een vaste winkel (of laat hem staan)."""
    v = str(v or "").strip()
    if not v or v in WINKELS_NL or v in ("Buitenland", "Anders", "Onbekend"):
        return v
    low = v.lower()
    words = re.findall(r"[a-z]+", low)
    for key, name in _WINKEL_HINTS:
        if (key == "ah" and "ah" in words) or (key != "ah" and key in low):
            return name
    return v


def name_key(w):
    t = unicodedata.normalize("NFKD", str(w.get("naam") or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


_STOP = set("de la le les el los las del di du des der die das den the of and et y e wine wijn vin vino wein chateau domaine bodega bodegas tenuta weingut".split())
_STIJL = set("tinto blanco rosado rouge blanc rose rosso bianco rosato red white brut sec demi doux dry trocken halbtrocken feinherb crianza reserva gran riserva reserve superiore classico nature extra sweet zoet droog".split())


def name_tok(naam):
    return [t for t in name_key({"naam": naam}).split() if t not in _STOP and not re.fullmatch(r"(19|20)\d\d", t)]


def _lev1(a, b):
    if a == b:
        return True
    if min(len(a), len(b)) < 5 or abs(len(a) - len(b)) > 1:
        return False
    i = j = d = 0
    while i < len(a) and j < len(b):
        if a[i] == b[j]:
            i += 1; j += 1; continue
        d += 1
        if d > 1:
            return False
        if len(a) > len(b):
            i += 1
        elif len(b) > len(a):
            j += 1
        else:
            i += 1; j += 1
    return d + (len(a) - i) + (len(b) - j) <= 1


def name_match(a, b):
    """2 = zelfde wijn, 1 = lijkt erop, 0 = anders (zelfde regels als in de app)."""
    A, B = name_tok(a), name_tok(b)
    if not A or not B:
        return 0
    sa = " ".join(sorted(t for t in A if t in _STIJL))
    sb = " ".join(sorted(t for t in B if t in _STIJL))
    if sa and sb and sa != sb:
        return 0
    ia = sum(1 for x in A if any(_lev1(x, y) for y in B))
    ib = sum(1 for y in B if any(_lev1(y, x) for x in A))
    if ia == len(A) and ib == len(B) and sa == sb:
        return 2
    small = min(len(A), len(B))
    return 1 if small >= 2 and min(ia, ib) / small >= 0.75 else 0


def groep(viewer):
    """Alle geproefde wijnen van iedereen (met of zonder sterren), samengevoegd per wijn, met reviews (naam, sterren, notitie)."""
    groups = {}
    namen = {}
    for r in q("SELECT user, data FROM wines WHERE deleted=0"):
        w = json.loads(r["data"])
        w["_u"] = r["user"]
        if not (w.get("status") == "gedronken" or w.get("geproefd") or w.get("gedeeld")):
            continue
        k = name_key(w)
        if not k:
            continue
        # Net iets anders geschreven? Dan bij dezelfde wijn optellen.
        if k not in groups:
            k = next((gk for gk, gg in groups.items() if name_match(w.get("naam"), gg["w"][0].get("naam")) == 2), k)
        g = groups.setdefault(k, {"users": {}, "w": [], "tasters": set()})
        g["tasters"].add(r["user"])
        if w.get("cijfer"):
            g["users"].setdefault(r["user"], []).append(float(w["cijfer"]))
        g["w"].append(w)
        if r["user"] not in namen:
            namen[r["user"]] = display_name(r["user"])
    allscores = [sum(v) / len(v) for g in groups.values() for v in g["users"].values()]
    prior = sum(allscores) / len(allscores) if allscores else 7.0
    out = []
    for k, g in groups.items():
        per_user = [sum(v) / len(v) for v in g["users"].values()]
        n = len(per_user)
        avg = sum(per_user) / n if n else None
        ws = sorted(g["w"], key=lambda w: -(w.get("bijgewerkt") or 0))
        first = lambda f: next((w.get(f) for w in ws if w.get(f)), None)
        kleuren = [w.get("kleur") for w in ws if w.get("kleur")]
        prijzen = sorted(float(w["prijs"]) for w in ws if isinstance(w.get("prijs"), (int, float)) and w["prijs"] > 0)
        winkels = sorted({norm_winkel(w.get("winkel")) for w in ws if w.get("winkel")} - {""})
        fotos = [w["foto"] for w in ws if w.get("foto")]
        reviews = sorted(({"naam": namen[w["_u"]], "ik": w["_u"] == viewer, "cijfer": w.get("cijfer"),
                           "notitie": (w.get("notitie") or "")[:1000], "jaargang": w.get("jaargang"),
                           "datum": w.get("geproefdOp") or "", "fav": bool(w.get("gedeeld"))} for w in ws),
                         key=lambda x: (not x["fav"], -(x["cijfer"] or 0)))
        favs = sorted({namen[w["_u"]] for w in ws if w.get("gedeeld") and w["_u"] != viewer})
        out.append({
            "key": k, "naam": first("naam"), "producent": first("producent"), "land": first("land"), "streek": first("streek"),
            "druiven": first("druiven") or [], "kleur": max(set(kleuren), key=kleuren.count) if kleuren else None,
            "jaargangen": sorted({w.get("jaargang") for w in ws if w.get("jaargang")}),
            "foto": foto_url(random.choice(fotos)) if fotos else None, "profiel": first("profiel"), "info": first("info"),
            "reviews": reviews, "favs": favs,
            "vrienden": sorted({namen[w["_u"]] for w in ws if w["_u"] != viewer}) + (["jou"] if viewer in g["tasters"] else []),
            "prijs": prijzen[len(prijzen) // 2] if prijzen else None,
            "winkels": winkels, "nl": not winkels or any(x != "Buitenland" for x in winkels),  # alleen verbergen als alleen in buitenland gekocht
            "aantal": len(g["tasters"]), "beoordeeld": n, "gemiddeld": round(avg, 1) if n else None,
            "score": round((avg * n + prior * 2) / (n + 2), 2) if n else None,
        })
    # Volgorde (Boendy): favorieten > hoogste sterren > overig (zonder sterren).
    out.sort(key=lambda x: (not x["favs"], x["score"] is None, -(x["score"] or 0), -x["aantal"]))
    return out


# ---------------------------------------------------------------- tips van vrienden
# Feitelijke gegevens die bij een tip meeverversen met de wijn van de vriend.
# Cijfer, notitie, status en flessen blijven van de gebruiker zelf.
FACT = ("naam", "producent", "jaargang", "land", "streek", "appellatie", "druiven", "kleur", "alcohol",
        "profiel", "info", "drinkVan", "drinkTot", "prijs", "winkel", "foto")
VOLATILE = ("bronStatus", "bronNaam")


def uhash(u):
    return hashlib.sha1(("wijnboek:" + u).encode()).hexdigest()[:12]


def users_by_hash():
    return {uhash(r["user"]): r["user"] for r in q("SELECT DISTINCT user FROM wines")}


def bron_source(bron, cache):
    """Geeft (eigenaar, wijn) van een gedeelde bron-wijn, of (eigenaar|None, None)."""
    try:
        h, wid = str(bron).split(":", 1)
    except ValueError:
        return None, None
    if "users" not in cache:
        cache["users"] = users_by_hash()
    owner = cache["users"].get(h)
    if not owner:
        return None, None
    src = get_wine(owner, wid)
    if not src or src.get("verwijderd"):
        return owner, None
    return owner, src


def display_name(u):
    return profile(u)["name"] or u.split("@")[0]


def linked_wines(user):
    """Wijnen van de gebruiker, met tips bijgewerkt vanuit de wijn van de vriend."""
    rows = [json.loads(r["data"]) for r in q("SELECT data FROM wines WHERE user=?", (user,))]
    cache = {}
    tops = None
    for w in rows:
        # Oudere tips (van voor de koppeling) alsnog koppelen op naam en jaargang.
        if "bron" not in w and w.get("status") == "wens" and str(w.get("notitie", "")).startswith("Tip van "):
            if tops is None:
                tops = [(r["user"], json.loads(r["data"])) for r in q("SELECT user, data FROM wines WHERE user<>? AND deleted=0", (user,))]
            for u, sw in tops:
                if sw.get("naam") == w.get("naam") and str(sw.get("jaargang") or "") == str(w.get("jaargang") or ""):
                    w["bron"] = f"{uhash(u)}:{sw['id']}"
                    break
            if not w.get("bron"):
                w["bron"] = None  # één keer gezocht, niets gevonden
                q("UPDATE wines SET data=? WHERE user=? AND id=?", (json.dumps(w, ensure_ascii=False), user, w["id"]))
        if not w.get("bron"):
            continue
        owner, src = bron_source(w["bron"], cache)
        w["bronNaam"] = display_name(owner) if owner else "je vriend"
        if not src:
            w["bronStatus"] = "los"
            continue
        w["bronStatus"] = "actief"
        changed = False
        for k in FACT:
            if src.get(k) != w.get(k):
                if src.get(k) in (None, "", []):
                    if k in w:
                        w.pop(k)
                        changed = True
                else:
                    w[k] = src[k]
                    changed = True
        if changed or "bron" not in json.loads(q("SELECT data FROM wines WHERE user=? AND id=?", (user, w["id"]), one=True)["data"]):
            store = {k: v for k, v in w.items() if k not in VOLATILE}
            q("UPDATE wines SET data=? WHERE user=? AND id=?", (json.dumps(store, ensure_ascii=False), user, w["id"]))
    # Eenmalig: aankoopdatum voor oudere flessen = dag waarop ze zijn toegevoegd (uit het logboek).
    for w in rows:
        if w.get("gekochtOp") or w.get("status") == "wens" or w.get("verwijderd"):
            continue
        r = q("SELECT MIN(t) AS t FROM log WHERE user=? AND wine_id=?", (user, w["id"]), one=True)
        t = (r and r["t"]) or w.get("bijgewerkt")
        if not t:
            continue
        w["gekochtOp"] = datetime.fromtimestamp(t / 1000).strftime("%Y-%m-%d")
        cur = json.loads(q("SELECT data FROM wines WHERE user=? AND id=?", (user, w["id"]), one=True)["data"])
        cur["gekochtOp"] = w["gekochtOp"]
        q("UPDATE wines SET data=? WHERE user=? AND id=?", (json.dumps(cur, ensure_ascii=False), user, w["id"]))
    for w in rows:
        if w.get("foto"):
            w["foto"] = foto_url(w["foto"])
    return rows


# ---------------------------------------------------------------- feedback naar Telegram
TG_TARGET = (OPT.get("feedback_telegram") or "").strip()
_signup_hits = {}


def send_telegram(text):
    """Stuurt feedback via Home Assistant (telegram_bot) door. Mag nooit de app laten vallen."""
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not (TG_TARGET and token):
        return
    data = {"message": text, "parse_mode": "plain_text"}
    if TG_TARGET.startswith("notify."):
        data["entity_id"] = TG_TARGET
    else:
        data["target"] = [int(x) for x in TG_TARGET.replace(" ", "").split(",") if x.lstrip("-").isdigit()]
    try:
        req = urllib.request.Request(
            "http://supervisor/core/api/services/telegram_bot/send_message",
            data=json.dumps(data).encode(), method="POST",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        urllib.request.urlopen(req, timeout=15).read()
    except Exception as e:
        print("Telegram-melding mislukt:", e, flush=True)


# ---------------------------------------------------------------- Kurkentocht
# Voortgang wordt alleen bijgeschreven, nooit gewijzigd of gewist (zie de triggers). Het plan met vragen en opdrachten
# staat bij de tocht zelf, zodat een lopende tocht zijn eigen versie houdt als Kurk later verandert.
TOCHT_SOORTEN = {"opdracht", "antwoord", "proef", "ongeldig", "oefen", "raad", "verslag", "gestopt", "hervat"}
CID = re.compile(r"[A-Za-z0-9_-]{6,60}")


def mag_tocht(user):
    """Testfase: alleen de eigenaar."""
    return bool(OWNER) and user == OWNER


def tochten(user):
    uit = []
    for r in q("SELECT * FROM tochten WHERE user=? ORDER BY gestart", (user,)):
        log = q("SELECT cid, t, soort, stap, data FROM tocht_log WHERE tocht=? ORDER BY id", (r["id"],))
        uit.append({"id": r["id"], "kleur": r["kleur"], "versie": r["versie"], "plan": json.loads(r["plan"]), "gestart": r["gestart"],
                    "log": [{"cid": l["cid"], "t": l["t"], "soort": l["soort"], "stap": l["stap"], "data": json.loads(l["data"])} for l in log]})
    return uit


def tocht_bewaar(user, b):
    """Bewaart een nieuwe tocht en/of regels in één keer: alles of niets. Dubbel insturen mag en verandert niets."""
    nieuw, regels = b.get("tocht"), b.get("regels") or []
    if not isinstance(regels, list) or len(regels) > 500:
        raise ValueError("ongeldige regels")
    for x in regels:
        if (not isinstance(x, dict) or not CID.fullmatch(str(x.get("cid", ""))) or x.get("soort") not in TOCHT_SOORTEN
                or not isinstance(x.get("data"), dict) or len(json.dumps(x["data"])) > 60000):
            raise ValueError("ongeldige regel")
    with _lock:
        try:
            if nieuw:
                if not CID.fullmatch(str(nieuw.get("id", ""))) or not isinstance(nieuw.get("plan"), dict) or len(json.dumps(nieuw["plan"])) > 200000:
                    raise ValueError("ongeldige tocht")
                con.execute("INSERT OR IGNORE INTO tochten(id,user,kleur,versie,plan,gestart) VALUES(?,?,?,?,?,?)",
                            (nieuw["id"], user, str(nieuw.get("kleur", ""))[:20], int(nieuw.get("versie") or 1),
                             json.dumps(nieuw["plan"], ensure_ascii=False), now_ms()))
            eigen = {r[0] for r in con.execute("SELECT id FROM tochten WHERE user=?", (user,))}
            if (nieuw and nieuw["id"] not in eigen) or any(x.get("tocht") not in eigen for x in regels):
                raise ValueError("tocht niet gevonden")
            for x in regels:
                con.execute("INSERT OR IGNORE INTO tocht_log(cid,tocht,t,soort,stap,data) VALUES(?,?,?,?,?,?)",
                            (x["cid"], x["tocht"], int(x.get("t") or now_ms()), x["soort"], int(x.get("stap") or 0), json.dumps(x["data"], ensure_ascii=False)))
            con.commit()
        except BaseException:
            con.rollback()
            raise
    return [x["cid"] for x in regels]


# ---------------------------------------------------------------- backups
def export_all():
    out = {}
    for r in q("SELECT user, data FROM wines"):
        out.setdefault(r["user"], []).append(json.loads(r["data"]))
    return out


def daily_backup_loop():
    while True:
        try:
            os.makedirs(BACKUP_DIR, exist_ok=True)
            vol = os.path.join(BACKUP_DIR, f"kurk-dag-{datetime.now():%Y-%m-%d}.db")
            if not os.path.exists(vol):
                n = volledige_backup(vol)
                print(f"Volledige backup gemaakt en gecontroleerd: {sum(n.values())} rijen, {os.path.getsize(vol) / 1e6:.1f} MB", flush=True)
            for fn in sorted(f for f in os.listdir(BACKUP_DIR) if re.match(r"kurk-dag-.*\.db$", f))[:-BEWAAR_DAGEN]:
                os.remove(os.path.join(BACKUP_DIR, fn))
        except Exception as e:
            print("Volledige backup mislukt:", e, flush=True)
        try:
            name = os.path.join(BACKUP_DIR, f"wijnboek-{datetime.now():%Y-%m-%d}.json")
            if not os.path.exists(name):
                tmp = name + ".tmp"
                with open(tmp, "w") as f:
                    json.dump({"gemaakt": datetime.now().isoformat(), "gebruikers": export_all()}, f, ensure_ascii=False)
                os.replace(tmp, name)
                print("Backup geschreven:", name, flush=True)
            cutoff = datetime.now() - timedelta(days=KEEP_DAYS)
            for fn in os.listdir(BACKUP_DIR):
                m = re.match(r"wijnboek-(\d{4}-\d{2}-\d{2})\.json$", fn)
                if m and datetime.strptime(m.group(1), "%Y-%m-%d") < cutoff:
                    os.remove(os.path.join(BACKUP_DIR, fn))
        except Exception as e:  # backup mag de app nooit laten crashen
            print("Backup mislukt:", e, flush=True)
        time.sleep(3600)


# ---------------------------------------------------------------- Claude
RECOGNISE = """Je bent een ervaren sommelier. Identificeer de wijn zo precies mogelijk. Antwoord ALLEEN met JSON, in het Nederlands, met deze velden (gebruik null als je het niet weet, verzin niets):
{"naam": string, "producent": string|null, "jaargang": number|null, "land": string|null, "streek": string|null, "appellatie": string|null, "druiven": string[], "kleur": "Rood"|"Wit"|"Rosé"|"Mousserend"|"Dessert"|"Versterkt"|null, "alcohol": number|null, "profiel": {"body":1-5,"zuur":1-5,"zoet":1-5,"tannine":1-5,"eik":1-5} (typisch voor deze wijn), "drinkVan": jaartal|null, "drinkTot": jaartal|null, "info": "2 tot 4 korte zinnen over de streek, de druif en de stijl, voor een beginner", "zekerheid": "hoog"|"midden"|"laag", "match": geheel getal 0-100 (hoe zeker je bent dat naam, producent en jaargang kloppen met het etiket; 90+ alleen als alles duidelijk leesbaar is, onder 60 bij twijfel of een onleesbaar etiket), "barcode": string|null (alleen de cijfers van een streepjescode/EAN als die volledig leesbaar op de foto staat, anders null), "isWijn": true|false (false als de foto geen wijnfles of wijnetiket toont, bijv. een auto, kamer, persoon of ander drankje)}"""


def ask_claude(content, max_tokens=4000):
    resp = client.beta.messages.create(
        model=MODEL,
        max_tokens=max_tokens,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": "low"},
        messages=[{"role": "user", "content": content}],
    )
    if resp.stop_reason == "refusal":
        raise ValueError("geweigerd")
    return "".join(b.text for b in resp.content if b.type == "text")


def is_wijn_foto(data_url):
    """Snelle, goedkope check (klein plaatje, 1 woord antwoord). Bij twijfel of fout: toestaan."""
    try:
        data = str(data_url).split(",", 1)[-1]
        resp = client.messages.create(
            model=CHECK_MODEL, max_tokens=5, thinking={"type": "disabled"},
            messages=[{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": data}},
                {"type": "text", "text": "Staat op deze foto een wijnfles, wijnetiket of wijnglas? Antwoord alleen met ja of nee."}]}],
        )
        antwoord = "".join(b.text for b in resp.content if b.type == "text").strip().lower()
        return not antwoord.startswith("nee")
    except Exception as e:
        print("Fotocheck mislukt (toegestaan):", e, flush=True)
        return True


def vergelijk(user, image, ids):
    """Goedkope fotovergelijking met Haiku: is de nieuwe scan dezelfde wijn als een van deze wijnen? Geeft id of None."""
    ws = [w for w in (get_wine(user, str(i)) for i in list(ids)[:5]) if w and w.get("foto")]
    if not ws:
        return None
    img = lambda d: {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": str(d).split(",", 1)[-1]}}
    content = [{"type": "text", "text": "Foto A is een nieuwe foto van een wijnfles."}, img(image)]
    for n, w in enumerate(ws, 1):
        content += [{"type": "text", "text": f"Foto {n}:"}, img(w["foto"])]
    content.append({"type": "text", "text": "Is foto A dezelfde wijn als een van de genummerde foto's (zelfde producent en wijn, zelfde soort etiket; de jaargang mag verschillen)? Antwoord alleen met het nummer, of 0 als het geen van allen is."})
    try:
        resp = client.messages.create(model=CHECK_MODEL, max_tokens=5, thinking={"type": "disabled"}, messages=[{"role": "user", "content": content}])
        m = re.search(r"\d+", "".join(b.text for b in resp.content if b.type == "text"))
        n = int(m.group(0)) if m else 0
        return ws[n - 1]["id"] if 1 <= n <= len(ws) else None
    except Exception as e:
        print("Fotovergelijking mislukt:", e, flush=True)
        return None


def recognise(body):
    content = []
    if body.get("image"):
        data = body["image"].split(",", 1)[-1]
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": data}})
        content.append({"type": "text", "text": RECOGNISE + "\n\nDe foto toont het etiket van de fles."})
    else:
        content.append({"type": "text", "text": RECOGNISE + "\n\nDe wijn heet: " + str(body.get("text", ""))[:300]})
    text = ask_claude(content)
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        raise ValueError("geen JSON")
    return json.loads(m.group(0))


def wijnkaart(user, image, zin, soort, plek):
    """Leest een wijnkaart (foto) en kiest 3 wijnen: passend bij de eigen smaak en/of iets nieuws. Kaart wordt bewaard."""
    ws = [json.loads(r["data"]) for r in q("SELECT data FROM wines WHERE user=? AND deleted=0", (user,))]
    ws = [w for w in ws if w.get("cijfer")]
    ws.sort(key=lambda w: -(w.get("cijfer") or 0))
    smaak = "\n".join(
        f"- {w.get('naam','')} | {w.get('kleur','')} | {'/'.join(w.get('druiven') or [])} | {w.get('streek','')} {w.get('land','')} | {w.get('cijfer')/2:g} sterren"
        for w in ws[:60]) or "(nog geen beoordeelde wijnen)"
    nieuw = zin == "nieuw"
    soort_txt = f"Alleen {soort}." if soort in ("Rood", "Wit", "Rosé", "Mousserend") else "Elke soort mag."
    data = image.split(",", 1)[-1]
    prompt = (
        "Je bent een sommelier. Op de foto staat een wijnkaart van een restaurant. Lees ALLE wijnen met hun prijs per fles "
        "(of per glas als er geen flesprijs is). Hieronder staat wat deze persoon eerder dronk met sterren (1-5):\n" + smaak +
        f"\n\n{soort_txt} Kies 3 wijnen van de kaart: " +
        ("2 die iets nieuws zijn voor deze persoon (een stijl, druif of land die hij weinig of niet dronk, maar die logisch aansluit) en 1 die past bij wat hij lekker vindt."
         if nieuw else "2 die het best passen bij wat hij lekker vindt en 1 om iets nieuws te ontdekken.") +
        " Antwoord ALLEEN met JSON in het Nederlands, kort: "
        '{"kaart":[{"naam":"...","producent":null,"jaargang":null,"kleur":"Rood|Wit|Rosé|Mousserend|Dessert|Versterkt","druiven":[],"streek":null,"land":null,"prijs":null,"glas":false}],'
        '"keuzes":[{"i":0,"match":0-100,"nieuw":false,"waarom":"max 7 woorden, bv. Lijkt op je Riscal Reserva"}],"plek":"naam restaurant als die op de kaart staat, anders null"}'
        " i = index in kaart. match = hoe goed het bij de smaak past. Verzin geen wijnen die niet op de kaart staan.")
    content = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": data}},
               {"type": "text", "text": prompt}]
    text = ask_claude(content, max_tokens=6000)
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        raise ValueError("Kon de wijnkaart niet lezen. Probeer een scherpere foto.")
    res = json.loads(m.group(0))
    kaart = [k for k in (res.get("kaart") or []) if isinstance(k, dict) and k.get("naam")]
    keuzes = [k for k in (res.get("keuzes") or []) if isinstance(k, dict) and isinstance(k.get("i"), int) and 0 <= k["i"] < len(kaart)][:3]
    plek = (plek or res.get("plek") or "").strip()[:80]
    with _lock:
        cur = con.execute("INSERT INTO wijnkaarten(user,t,plek,foto,data) VALUES(?,?,?,?,?)",
                          (user, now_ms(), plek, image, json.dumps({"kaart": kaart, "keuzes": keuzes, "zin": zin, "soort": soort}, ensure_ascii=False)))
        con.commit()
    return {"id": cur.lastrowid, "plek": plek, "kaart": kaart, "keuzes": keuzes}


PORTRET_NIEUW = 3  # zoveel nieuw beoordeelde wijnen voordat een nieuw smaakportret kan (Boendy)


def beoordeeld(user):
    ws = [json.loads(r["data"]) for r in q("SELECT data FROM wines WHERE user=? AND deleted=0", (user,))]
    return [w for w in ws if (w.get("status") == "gedronken" or w.get("geproefd")) and w.get("cijfer")]


def portret_nog(user):
    """Hoeveel wijnen er nog beoordeeld moeten worden voor een (nieuw) smaakportret. 0 = het mag."""
    gehad = set(profile(user)["meta"].get("portretWijnen") or [])
    return max(0, PORTRET_NIEUW - len([w for w in beoordeeld(user) if w.get("id") not in gehad]))


def portret(user):
    """Smaakportret: korte AI-samenvatting van wat iemand lekker vindt, op basis van alle beoordeelde wijnen."""
    ws = beoordeeld(user)
    lines = "\n".join(
        f"- {w.get('naam','')} | {w.get('land','')}, {w.get('streek','')} | {'/'.join(w.get('druiven') or [])} | "
        f"{w.get('kleur','')} | {w.get('cijfer')/2:g} sterren | {(w.get('notitie') or '')[:160]}"
        for w in ws)
    text = ask_claude(
        "Je bent een vriendelijke sommelier die een beginner vertelt wat hij lekker vindt. Hieronder staan zijn geproefde wijnen "
        f"met sterren (1-5) en notitie.\n\n{lines}\n\n"
        "Schrijf in eenvoudig Nederlands, spreek hem aan met je, zonder opmaaktekens en zonder prijzen te noemen. Trek geen harde conclusie uit 1 wijn. "
        "Antwoord ALLEEN met JSON: "
        '{"zin":"1 of 2 korte zinnen: welke stijl, druif, streek of land hij lekker vindt (max 30 woorden)",'
        '"proberen":[{"wijn":"streek, druif of soort wijn die hij nog niet had en die gewoon te koop is in Nederland","waarom":"max 12 woorden"}],'
        '"minder":"wijnstijl die waarschijnlijk minder bij hem past, met reden, max 15 woorden"} '
        "Geef precies 3 bij proberen.", max_tokens=1200)
    m = re.search(r"\{[\s\S]*\}", text)
    res = json.loads(m.group(0)) if m else {}
    zin = str(res.get("zin") or "").strip()
    if not zin:
        raise ValueError("Het portret maken lukte niet. Probeer het nog eens.")
    uit = {"zin": zin[:300], "minder": str(res.get("minder") or "")[:200],
           "proberen": [{"wijn": str(x["wijn"])[:80], "waarom": str(x.get("waarom") or "")[:140]}
                        for x in (res.get("proberen") or []) if isinstance(x, dict) and x.get("wijn")][:3]}
    meta = {"portret": uit, "portretOp": now_ms(), "portretWijnen": [w["id"] for w in ws]}
    save_profile(user, meta=meta)
    return meta


def zoek(user, vraag):
    """Kiest de 2 best passende wijnen uit het eigen wijnboek. Compacte lijst houdt het goedkoop."""
    ws = [json.loads(r["data"]) for r in q("SELECT data FROM wines WHERE user=? AND deleted=0", (user,))]
    rank = {"kelder": 0, "gedronken": 1, "wens": 2}
    ws.sort(key=lambda w: (rank.get(w.get("status"), 3), -(w.get("cijfer") or 0)))
    st = {"kelder": "in huis", "gedronken": "geproefd", "wens": "wenslijst"}
    lines = []
    for w in ws[:150]:
        prof = w.get("profiel") or {}
        bits = [w.get("naam", ""), w.get("kleur") or "", "/".join(w.get("druiven") or []),
                ", ".join(x for x in (w.get("streek"), w.get("land")) if x),
                st.get(w.get("status"), "") + (f" ({w.get('flessen')} fl.)" if w.get("status") == "kelder" and w.get("flessen") else ""),
                f"cijfer {w['cijfer']}" if w.get("cijfer") else "",
                f"€{w['prijs']}" if w.get("prijs") else "",
                " ".join(f"{k}{v}" for k, v in prof.items()) if isinstance(prof, dict) else "",
                (w.get("notitie") or "")[:80]]
        lines.append(f"{w['id']}: " + " | ".join(b for b in bits if b))
    if not lines:
        return {"keuzes": [], "tip": "Je lijst is nog leeg. Voeg eerst wat wijnen toe."}
    text = ask_claude(
        "Je bent een vriendelijke sommelier. Iemand zoekt in zijn eigen wijnboek. Zijn vraag: " + json.dumps(vraag[:300], ensure_ascii=False) +
        "\n\nZijn wijnen (id: gegevens; 'in huis' = heeft hij nu staan):\n" + "\n".join(lines) +
        "\n\nKies de 2 wijnen uit deze lijst die het best passen; geef voorrang aan wijnen die hij in huis heeft. "
        "Past er niets goed, kies dan minder of geen. Antwoord ALLEEN met JSON in eenvoudig Nederlands: "
        '{"keuzes":[{"id":"...","waarom":"één korte zin"}],"tip":"optioneel één korte zin, bv. wat hij zou kunnen kopen als niets past, anders null"}',
        max_tokens=600)
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        raise ValueError("geen JSON")
    res = json.loads(m.group(0))
    ids = {w["id"] for w in ws}
    keuzes = [k for k in (res.get("keuzes") or []) if isinstance(k, dict) and k.get("id") in ids][:2]
    return {"keuzes": keuzes, "tip": res.get("tip") or None}


# ---------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "Wijnboek/1.0"

    def log_message(self, fmt, *args):
        pass

    # --- helpers
    def veilig(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Content-Security-Policy", CSP)

    def send_json(self, obj, code=200, headers=None):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.veilig()
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("te groot")
        return json.loads(self.rfile.read(n) or b"{}")

    def user(self):
        if DEV_USER:
            return DEV_USER
        if self.client_address[0] == INGRESS_IP and OWNER:
            return OWNER  # via Home Assistant zelf: altijd de eigenaar
        return self.access_email(self.headers.get("Cf-Access-Jwt-Assertion"))

    def access_email(self, token):
        """E-mail uit een geldige Access-token, anders None."""
        if jwks:
            if token:
                try:
                    key = jwks.get_signing_key_from_jwt(token).key
                    claims = jwt.decode(token, key, algorithms=["RS256"], audience=AUD)
                    email = (claims.get("email") or "").lower()
                    if email:
                        return email
                except Exception as e:
                    print("Ongeldige Access-token:", e, flush=True)
        return None

    def naar(self, doel, code=302):
        self.send_response(code)
        for k, v in (("Location", doel), ("Cache-Control", "no-store"), ("Content-Length", "0")):
            self.send_header(k, v)
        self.end_headers()

    def buiten(self, path, method):
        """Alles buiten /app/ is openbaar: startpagina, aanmelden, iconen. True als het verzoek hier is afgehandeld."""
        if path == "/app":
            self.naar("/app/")
        elif "/api/" in path:  # een scherm dat nog van voor de verhuizing openstaat
            n = int(self.headers.get("Content-Length") or 0)
            if n <= MAX_BODY:
                self.rfile.read(n)
            qs = urlparse(self.path).query
            self.naar("/app/api/" + path.split("/api/", 1)[1] + ("?" + qs if qs else ""), 307)
        elif method == "GET" and path in ("/", "/index.html", "/start.html"):
            # Het cookie is alleen goed genoeg om door te sturen. Gegevens geeft Kurk uitsluitend onder /app/, waar
            # Cloudflare zelf controleert: het cookie blijft geldig nadat iemand uit de toegangslijst is gehaald.
            m = re.search(r"(?:^|;\s*)CF_Authorization=([^;]+)", self.headers.get("Cookie") or "")
            if self.access_email(self.headers.get("Cf-Access-Jwt-Assertion") or (m and m.group(1))):
                self.naar("/app/")
            else:
                self.static("start.html")
        else:
            return False
        return True

    def static(self, path):
        rel = path.lstrip("/") or "index.html"
        full = os.path.realpath(os.path.join(STATIC, rel))
        if not full.startswith(os.path.realpath(STATIC)) or not os.path.isfile(full):
            full = os.path.join(STATIC, "index.html")
        ctype = {
            ".html": "text/html; charset=utf-8", ".png": "image/png", ".json": "application/json",
            ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".svg": "image/svg+xml",
            ".css": "text/css; charset=utf-8", ".woff2": "font/woff2",
        }.get(os.path.splitext(full)[1], "application/octet-stream")
        with open(full, "rb") as f:
            data = f.read()
        if full.endswith("index.html"):
            data = met_versies(data)
            if self.path.startswith("/app/"):  # onder /app/ zit alles achter de login, ook de iconen
                data = data.replace(b'href="aanmelden/', b'href="/aanmelden/')
        elif full.endswith("start.html"):
            data = data.replace(b"start.css", b"start.css?v=" + START_CSS)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-cache")
        self.veilig()
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # --- openbare aanmelding (via Cloudflare zonder login bereikbaar)
    def aanmelden(self):
        ip = self.headers.get("Cf-Connecting-IP") or self.client_address[0]
        nu = time.time()
        hits = [t for t in _signup_hits.get(ip, []) if nu - t < 3600]
        if len(hits) >= 5:
            return self.send_json({"fout": "Te veel aanmeldingen vanaf dit adres. Probeer het later nog eens."}, 429)
        _signup_hits[ip] = hits + [nu]
        try:
            b = self.body()
        except Exception:
            return self.send_json({"fout": "Ongeldig verzoek"}, 400)
        if b.get("website"):  # honeypot: robots vullen dit veld
            return self.send_json({"ok": True})
        naam = str(b.get("naam", "")).strip()[:60]
        email = str(b.get("email", "")).strip().lower()[:120]
        bericht = str(b.get("bericht", "")).strip()[:500]
        if not naam or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]{2,}", email):
            return self.send_json({"fout": "Vul je naam en een geldig e-mailadres in."}, 400)
        if q("SELECT 1 FROM aanmeldingen WHERE email=?", (email,), one=True):
            return self.send_json({"ok": True})  # al aangemeld: niet nog een melding sturen
        q("INSERT INTO aanmeldingen(email,naam,bericht,t) VALUES(?,?,?,?)", (email, naam, bericht, now_ms()))
        bekend = q("SELECT 1 FROM profiles WHERE user=?", (email,), one=True)
        tekst = (f"🍷 Nieuwe aanmelding voor Kurk\n\nNaam: {naam}\nE-mail: {email}"
                 + (f"\nBericht: {bericht}" if bericht else "")
                 + ("\n\n(Dit adres heeft al eens ingelogd.)" if bekend else
                    "\n\nVoeg dit e-mailadres toe aan de Access-policy in Cloudflare en laat het weten."))
        threading.Thread(target=send_telegram, args=(tekst,), daemon=True).start()
        return self.send_json({"ok": True})

    def zelfde_herkomst(self):
        """Schrijf-verzoeken vanaf een andere website (CSRF) weigeren. Sec-Fetch-Site is leidend,
        omdat de tunnel de Host-header kan herschrijven; zonder die header vergelijken we Origin met Host."""
        site = (self.headers.get("Sec-Fetch-Site") or "").lower()
        if site:
            return site in ("same-origin", "none")
        origin = self.headers.get("Origin")
        if not origin:
            return True
        host = (self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or "").split(",")[0].strip().lower()
        return urlparse(origin).netloc.lower() == host

    # --- routing
    def route(self, method):
        url = urlparse(self.path)
        path = re.sub(r"^.*?/api/", "/api/", url.path) if "/api/" in url.path else url.path
        if url.path.rstrip("/") == "/aanmelden/verstuur" and method == "POST":
            return self.aanmelden()
        if url.path.rstrip("/") == "/aanmelden" and method == "GET":
            return self.static("aanmelden.html")
        if not DEV_USER and self.client_address[0] != INGRESS_IP and not url.path.startswith("/app/") and self.buiten(url.path, method):
            return
        if not path.startswith("/api/"):
            if method != "GET":
                return self.send_json({"fout": "niet gevonden"}, 404)
            return self.static(os.path.basename(path))
        if method != "GET" and self.client_address[0] != INGRESS_IP and not self.zelfde_herkomst():
            return self.send_json({"fout": "Verzoek geweigerd (onbekende herkomst)."}, 403)
        user = self.user()
        if not user:
            return self.send_json({"fout": "niet ingelogd", "uitleg": "Open de app via je Cloudflare-adres en log in met je e-mail."}, 401)
        try:
            return self.api(method, path[5:], user, parse_qs(url.query))
        except anthropic.AuthenticationError:
            return self.send_json({"fout": "De Claude API-sleutel klopt niet."}, 502)
        except anthropic.RateLimitError:
            return self.send_json({"fout": "Even te veel verzoeken. Probeer het over een minuut opnieuw."}, 429)
        except anthropic.APIError as e:
            print("Claude-fout:", e, flush=True)
            return self.send_json({"fout": "Opzoeken lukte niet."}, 502)
        except (ValueError, KeyError, json.JSONDecodeError) as e:
            return self.send_json({"fout": str(e)}, 400)

    def api(self, method, p, user, qs):
        if p == "me" and method == "GET":
            pr = profile(user)
            return self.send_json({"email": user, "naam": pr["name"], "meta": pr["meta"], "ai": bool(client), "eigenaar": user == OWNER, "tocht": mag_tocht(user), "uitloggen": bool(jwks) and self.client_address[0] != INGRESS_IP})
        if p == "me" and method == "POST":
            b = self.body()
            pr = save_profile(user, name=str(b.get("naam", ""))[:40] if "naam" in b else None, meta=b.get("meta") if isinstance(b.get("meta"), dict) else None)
            return self.send_json({"ok": True, "naam": pr["name"], "meta": pr["meta"]})
        m = re.fullmatch(r"foto/([0-9a-f]{20})", p)
        if m and method == "GET":
            data = FOTOS.get(m.group(1))
            if not data:
                linked_wines(user)  # vult FOTOS opnieuw (na een herstart van de app)
                groep(user)
                data = FOTOS.get(m.group(1))
            if not data:
                return self.send_json({"fout": "foto niet gevonden"}, 404)
            raw = base64.b64decode(data.split(",", 1)[-1])
            mt = data.split(";", 1)[0][5:] or "image/jpeg"
            self.send_response(200)
            self.send_header("Content-Type", mt)
            self.send_header("Cache-Control", "private, max-age=31536000, immutable")
            self.veilig()
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if p == "wines" and method == "GET":
            return self.send_json(linked_wines(user))
        m = re.fullmatch(r"wines/([A-Za-z0-9_-]{1,40})(/trash|/restore)?", p)
        if m:
            wid, sub = m.group(1), m.group(2)
            if method == "PUT" and not sub:
                b = self.body()
                w = b.get("wijn") or {}
                if not isinstance(w, dict) or not str(w.get("naam", "")).strip():
                    raise ValueError("naam ontbreekt")
                w["id"] = wid
                for k in VOLATILE:
                    w.pop(k, None)
                old = get_wine(user, wid)
                foto_in(w, old)
                extra = ""
                if w.get("bron"):
                    # Zelf feitelijke gegevens aangepast? Dan wordt de tip losgekoppeld.
                    owner, src = bron_source(w["bron"], {})
                    if src and any((w.get(k) or None) != (src.get(k) or None) for k in FACT):
                        w["bron"] = None
                        extra = " (losgekoppeld van tip)"
                if old and old.get("verwijderd") and not w.get("verwijderd"):
                    w["verwijderd"] = old["verwijderd"]
                action = (str(b.get("actie") or ("gewijzigd" if old else "toegevoegd"))[:60]) + extra
                return self.send_json(put_wine(user, w, action))
            w = get_wine(user, wid)
            if not w:
                return self.send_json({"fout": "onbekende wijn"}, 404)
            if method == "POST" and sub == "/trash":
                w["verwijderd"] = now_ms()
                w["gedeeld"] = False
                return self.send_json(put_wine(user, w, "naar prullenbak"))
            if method == "POST" and sub == "/restore":
                w.pop("verwijderd", None)
                return self.send_json(put_wine(user, w, "teruggezet uit prullenbak"))
            if method == "DELETE" and not sub:
                if not w.get("verwijderd"):
                    raise ValueError("eerst naar de prullenbak")
                snap = dict(w)
                snap.pop("foto", None)
                with _lock:
                    con.execute("DELETE FROM wines WHERE user=? AND id=?", (user, wid))
                    con.execute("INSERT INTO log(user,t,action,name,wine_id,before) VALUES(?,?,?,?,?,?)",
                                (user, now_ms(), "definitief gewist", w.get("naam", ""), wid, json.dumps(snap, ensure_ascii=False)))
                    con.commit()
                return self.send_json({"ok": True})
        if p == "feedback" and method == "POST":
            b = self.body()
            text = str(b.get("tekst", "")).strip()[:4000]
            if not text:
                return self.send_json({"fout": "Schrijf eerst je feedback"}, 400)
            name = display_name(user)
            q("INSERT INTO feedback(user,name,t,text) VALUES(?,?,?,?)", (user, name, now_ms(), text))
            threading.Thread(target=send_telegram, args=(f"🍷 Feedback Kurk van {name} ({user}):\n\n{text}",), daemon=True).start()
            return self.send_json({"ok": True})
        if p == "aanmeldingen" and method == "GET":
            if user != OWNER:
                return self.send_json({"fout": "Alleen voor de beheerder"}, 403)
            rows = q("SELECT a.id,a.email,a.naam,a.bericht,a.t,a.status, EXISTS(SELECT 1 FROM profiles p WHERE p.user=a.email) AS ingelogd FROM aanmeldingen a ORDER BY a.t DESC LIMIT 200")
            return self.send_json([dict(r) for r in rows])
        m = re.fullmatch(r"aanmeldingen/(\d+)/(toegevoegd|nieuw|afgewezen)", p)
        if m and method == "POST":
            if user != OWNER:
                return self.send_json({"fout": "Alleen voor de beheerder"}, 403)
            q("UPDATE aanmeldingen SET status=? WHERE id=?", (m.group(2), int(m.group(1))))
            return self.send_json({"ok": True})
        if p == "feedback" and method == "GET":
            if user != OWNER:
                return self.send_json({"fout": "Alleen voor de beheerder"}, 403)
            rows = q("SELECT id,user,name,t,text,done FROM feedback ORDER BY t DESC LIMIT 200")
            return self.send_json([dict(r) for r in rows])
        m = re.fullmatch(r"feedback/(\d+)/(klaar|open)", p)
        if m and method == "POST":
            if user != OWNER:
                return self.send_json({"fout": "Alleen voor de beheerder"}, 403)
            q("UPDATE feedback SET done=? WHERE id=?", (1 if m.group(2) == "klaar" else 0, int(m.group(1))))
            return self.send_json({"ok": True})
        if p == "log" and method == "GET":
            rows = q("SELECT id,t,action,name,wine_id,before IS NOT NULL AS terug FROM log WHERE user=? ORDER BY t DESC LIMIT 300", (user,))
            return self.send_json([dict(r) for r in rows])
        m = re.fullmatch(r"log/(\d+)/revert", p)
        if m and method == "POST":
            r = q("SELECT before, wine_id, name FROM log WHERE user=? AND id=?", (user, int(m.group(1))), one=True)
            if not r or not r["before"]:
                raise ValueError("geen eerdere versie")
            snap = json.loads(r["before"])
            cur = get_wine(user, r["wine_id"])
            if cur and cur.get("foto"):
                snap["foto"] = cur["foto"]
            snap.pop("verwijderd", None)
            return self.send_json(put_wine(user, snap, "eerdere versie teruggezet"))
        if p == "recognize" and method == "POST":
            if not client:
                return self.send_json({"fout": "Geen API-sleutel ingesteld"}, 503)
            if al_gebruikt(user, "scan"):
                return self.send_json({"fout": LIMIET_TEKST["scan"], "limiet": True}, 429)
            res = recognise(self.body())
            save_profile(user, meta={"scanDag": vandaag(), "scanAantal": keer_vandaag(user, "scan") + 1})
            if res.get("isWijn") is False:
                return self.send_json({"fout": GEEN_WIJN, "geenWijn": True}, 422)
            return self.send_json(res)
        if p == "vergelijk" and method == "POST":
            if not client:
                return self.send_json({"id": None})
            b = self.body()
            ids = b.get("ids") if isinstance(b.get("ids"), list) else []
            return self.send_json({"id": vergelijk(user, b.get("image", ""), ids)})
        if p == "checkfoto" and method == "POST":
            if not client:
                return self.send_json({"ok": True})
            if not is_wijn_foto(self.body().get("image", "")):
                return self.send_json({"fout": GEEN_WIJN, "geenWijn": True}, 422)
            return self.send_json({"ok": True})
        if p == "zoek" and method == "POST":
            if not client:
                return self.send_json({"fout": "Geen API-sleutel ingesteld"}, 503)
            vraag = str(self.body().get("vraag", "")).strip()
            if not vraag:
                return self.send_json({"fout": "Typ eerst wat je zoekt"}, 400)
            if al_gebruikt(user, "zoek"):
                return self.send_json({"fout": LIMIET_TEKST["zoek"], "limiet": True}, 429)
            try:
                res = zoek(user, vraag)
                save_profile(user, meta={"zoekDag": vandaag(), "zoekAantal": keer_vandaag(user, "zoek") + 1})
                return self.send_json(res)
            except Exception as e:
                print("Zoeken mislukt:", e, flush=True)
                return self.send_json({"fout": "Zoeken lukte niet. Probeer het nog eens."}, 502)
        if p == "wijnkaart" and method == "POST":
            if not client:
                return self.send_json({"fout": "Geen API-sleutel ingesteld"}, 503)
            if al_gebruikt(user, "scan"):
                return self.send_json({"fout": LIMIET_TEKST["scan"], "limiet": True}, 429)
            b = self.body()
            if not str(b.get("image", "")).startswith("data:image"):
                raise ValueError("Maak eerst een foto van de wijnkaart")
            res = wijnkaart(user, b["image"], str(b.get("zin") or ""), str(b.get("soort") or ""), str(b.get("plek") or ""))
            save_profile(user, meta={"scanDag": vandaag(), "scanAantal": keer_vandaag(user, "scan") + 1})
            return self.send_json(res)
        if p == "portret" and method == "POST":
            if not client:
                return self.send_json({"fout": "Geen API-sleutel ingesteld"}, 503)
            nog = portret_nog(user)
            if nog:
                return self.send_json({"fout": f"Beoordeel eerst nog {nog} wijn{'' if nog == 1 else 'en'}.", "limiet": True}, 429)
            return self.send_json(portret(user))
        if p == "groep" and method == "GET":
            return self.send_json({"wijnen": groep(user), "winkels": WINKELS_NL})
        if p == "tops" and method == "GET":
            out = {}
            for r in q("SELECT user, data FROM wines WHERE user<>? AND deleted=0", (user,)):
                w = json.loads(r["data"])
                # Alles wat een vriend geproefd heeft, plus zijn favorieten.
                if w.get("gedeeld") or w.get("status") == "gedronken" or w.get("geproefd"):
                    out.setdefault(r["user"], []).append({"bronId": f"{uhash(r['user'])}:{w['id']}", "fav": bool(w.get("gedeeld")), **{k: w.get(k) for k in
                        ("naam", "producent", "jaargang", "land", "streek", "appellatie", "druiven", "kleur", "alcohol",
                         "cijfer", "notitie", "foto", "profiel", "info", "drinkVan", "drinkTot", "prijs", "winkel", "geproefdOp")}})
                    out[r["user"]][-1]["foto"] = foto_url(out[r["user"]][-1].get("foto"))
            res = []
            for u, ws in out.items():
                nm = display_name(u)
                res.append({"naam": nm, "favorieten": sum(1 for w in ws if w["fav"]),
                            "wijnen": sorted(ws, key=lambda w: (not w["fav"], -(w.get("cijfer") or 0)))})
            res.sort(key=lambda t: t["naam"].lower())
            return self.send_json(res)
        if p == "tocht":
            if not mag_tocht(user):
                return self.send_json({"fout": "niet gevonden"}, 404)
            if method == "GET":
                return self.send_json({"tochten": tochten(user)})
            if method == "POST":
                return self.send_json({"bewaard": tocht_bewaar(user, self.body())})
        if p == "backup" and method == "GET":
            ws = [json.loads(r["data"]) for r in q("SELECT data FROM wines WHERE user=?", (user,))]
            save_profile(user, meta={"laatsteBackup": now_ms()})
            add_log(user, "backup gedownload", f"{len(ws)} wijnen")
            fn = f"wijnboek-backup-{datetime.now():%Y-%m-%d}.json"
            return self.send_json({"app": "Mijn wijnboek", "versie": 1, "gemaakt": datetime.now().isoformat(), "wijnen": ws},
                                  headers={"Content-Disposition": f'attachment; filename="{fn}"'})
        if p == "restore" and method == "POST":
            ws = self.body().get("wijnen")
            if not isinstance(ws, list):
                raise ValueError("geen geldige backup")
            n = 0
            for w in ws:
                if not isinstance(w, dict) or not w.get("naam") or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", str(w.get("id", ""))):
                    continue
                cur = get_wine(user, w["id"])
                if cur and (cur.get("bijgewerkt") or 0) >= (w.get("bijgewerkt") or 0):
                    continue
                put_wine(user, w, "teruggezet uit backup")
                n += 1
            return self.send_json({"teruggezet": n})
        return self.send_json({"fout": "niet gevonden"}, 404)

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")


if __name__ == "__main__":
    threading.Thread(target=daily_backup_loop, daemon=True).start()
    print(f"Wijnboek luistert op poort {PORT}. AI: {'aan' if client else 'uit'}. Cloudflare Access: {'aan' if jwks else 'uit'}.", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
