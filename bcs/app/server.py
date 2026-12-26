"""BCS: kleine webserver met SQLite voor de planning, klanten en inkomsten van een glazenwasser.

Draait als Home Assistant-app. Toegang alleen voor Home Assistant-gebruikers (via ingress) of e-mailadressen (via
Cloudflare Access) die in de instellingen staan. Bedragen zijn hele centen. Het rekenwerk (ronde van 4 weken, inkomsten)
gebeurt in de browser, zie reken.js; de server bewaart en controleert alleen.
"""
import base64
import gzip
import hashlib
import io
import json
import os
import re
import secrets
import socket
import sqlite3
import threading
import time
import urllib.request
import zlib
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import jwt
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

OPTIONS_FILE = os.environ.get("BCS_OPTIONS", "/data/options.json")
DB_FILE = os.environ.get("BCS_DB", "/data/bcs.db")
BACKUP_DIR = os.environ.get("BCS_BACKUP_DIR", "/data/backup")
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
PORT = int(os.environ.get("BCS_PORT", "8099"))
HA_API = os.environ.get("BCS_HA_API", "http://supervisor/core/api")
INGRESS_IP = os.environ.get("BCS_INGRESS_IP", "172.30.32.2")
ZELF = os.environ.get("BCS_ZELF", f"http://{socket.gethostname()}:{PORT}")  # zo haalt Home Assistant de back-up hier op
TZ = ZoneInfo("Europe/Amsterdam")
MAX_BODY = 4 * 1024 * 1024
MAX_KOPIE = 32 * 1024 * 1024
MAX_ITEMS = 50_000
MAX_SAMEN = 500
EERSTE_NR = 1001
BEWAAR_DAGEN, BEWAAR_UPDATES, BEWAAR_VOOR = 14, 5, 5
ITEM_ID = r"[A-Za-z0-9_-]{6,60}"

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
       "connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'")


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
CERTS = os.environ.get("BCS_CERTS", f"https://{TEAM}/cdn-cgi/access/certs")
TELEGRAM = (OPT.get("telegram") or "").strip()
jwks = jwt.PyJWKClient(CERTS, cache_keys=True) if TEAM and AUD else None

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
CREATE TABLE IF NOT EXISTS items(soort TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, versie INTEGER NOT NULL,
  verwijderd INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(soort, id));
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER, wie TEXT, actie TEXT, soort TEXT, item TEXT,
  ervoor TEXT, erna TEXT);
CREATE TABLE IF NOT EXISTS meldingen(t INTEGER);
CREATE TABLE IF NOT EXISTS kluis(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS teller(id INTEGER PRIMARY KEY CHECK(id=1), nr INTEGER NOT NULL);
""")
con.execute("INSERT OR IGNORE INTO teller VALUES(1,?)", (EERSTE_NR,))
con.commit()


def lees(soort):
    with _lock:
        rijen = con.execute("SELECT id, data, versie FROM items WHERE soort=? AND verwijderd=0", (soort,)).fetchall()
    return [{**json.loads(r["data"]), "id": r["id"], "versie": r["versie"]} for r in rijen]


def _schrijf(soort, iid, data, wie, actie, versie=None, controleer=True):
    """Bewaart (data) of verwijdert (data=None) een item en zet de oude stand in de geschiedenis. Binnen een transactie."""
    oud = con.execute("SELECT * FROM items WHERE soort=? AND id=?", (soort, iid)).fetchone()
    actief = oud is not None and not oud["verwijderd"]
    if controleer and (oud["versie"] if actief else None) != versie:
        raise Conflict
    if data is None and not actief:
        raise Conflict
    if not oud and con.execute("SELECT COUNT(*) FROM items").fetchone()[0] >= MAX_ITEMS:
        raise ValueError("De app is vol.")
    if soort == "klanten":
        if data is None:
            _klant_weg(iid, wie)
        elif oud:  # het klantnummer ligt vast, wat de browser ook stuurt
            data = {**data, "nr": json.loads(oud["data"])["nr"]}
        else:
            nr = con.execute("SELECT nr FROM teller").fetchone()[0]
            con.execute("UPDATE teller SET nr=nr+1")
            data = {**data, "nr": nr}
    if soort == "beurten" and data and not con.execute("SELECT 1 FROM items WHERE soort='klanten' AND id=? AND verwijderd=0",
                                                       (data["klant"],)).fetchone():
        raise ValueError("Deze klant is er niet meer.")
    tekst = oud["data"] if data is None else json.dumps(data, ensure_ascii=False)
    con.execute("INSERT INTO log(t,wie,actie,soort,item,ervoor,erna) VALUES(?,?,?,?,?,?,?)",
                (int(time.time()), wie, actie, soort, iid, oud["data"] if actief else None, None if data is None else tekst))
    nieuw = (oud["versie"] if oud else 0) + 1
    con.execute("INSERT OR REPLACE INTO items(soort,id,data,versie,verwijderd) VALUES(?,?,?,?,?)",
                (soort, iid, tekst, nieuw, int(data is None)))
    return nieuw


def _klant_weg(iid, wie):
    """Een klant met gedane beurten telt mee in de inkomsten en mag dus niet weg; stoppen kan wel."""
    eigen = [(r["id"], json.loads(r["data"])) for r in con.execute("SELECT id, data FROM items WHERE soort='beurten' AND verwijderd=0")]
    eigen = [(i, b) for i, b in eigen if b["klant"] == iid]
    if any(b["status"] == "gedaan" for _, b in eigen):
        raise ValueError("Deze klant heeft al beurten gehad. Kies Gestopt, dan blijft de geschiedenis bewaard.")
    for i, _ in eigen:
        _schrijf("beurten", i, None, wie, "verwijderd", controleer=False)


def schrijf_samen(zet, wie):
    """Eén of meer wijzigingen die bij elkaar horen. Alles of niets."""
    if not isinstance(zet, list) or not 0 < len(zet) <= MAX_SAMEN:
        raise ValueError("Deze wijziging klopt niet.")
    klaar = []
    for x in zet:
        if x["soort"] not in SCHOON or not re.fullmatch(ITEM_ID, str(x["id"])):
            raise ValueError("Deze wijziging klopt niet.")
        klaar.append((x["soort"], x["id"], None if x["item"] is None else SCHOON[x["soort"]](x["item"]), x.get("versie")))
    with _lock, con:
        for soort, iid, item, versie in klaar:
            _schrijf(soort, iid, item, wie, "verwijderd" if item is None else "toegevoegd" if versie is None else "gewijzigd", versie)
    return len(klaar)


def wis_voorbeeld():
    """Haalt de verzonnen klanten echt weg, met hun beurten en geschiedenis."""
    with _lock, con:
        weg = {r["id"] for r in con.execute("SELECT id, data FROM items WHERE soort='klanten'") if json.loads(r["data"]).get("voorbeeld")}
        beurten = {r["id"] for r in con.execute("SELECT id, data FROM items WHERE soort='beurten'") if json.loads(r["data"])["klant"] in weg}
        nodig = {json.loads(r["data"])["straat"] for r in con.execute("SELECT id, data FROM items WHERE soort IN ('klanten','adressen')") if r["id"] not in weg}
        straten = {r["id"] for r in con.execute("SELECT id, data FROM items WHERE soort='straten'")
                   if json.loads(r["data"]).get("voorbeeld") and r["id"] not in nodig}
        for soort, ids in (("klanten", weg), ("beurten", beurten), ("straten", straten)):
            for tabel, kolom in (("items", "id"), ("log", "item")):
                con.executemany(f"DELETE FROM {tabel} WHERE soort=? AND {kolom}=?", [(soort, i) for i in ids])
        if not con.execute("SELECT 1 FROM items WHERE soort='klanten'").fetchone():
            con.execute("UPDATE teller SET nr=?", (EERSTE_NR,))
    return len(weg)


# ---------------------------------------------------------------- controle van invoer
def _tekst(v, lengte, verplicht=None):
    t = str(v or "").strip()[:lengte]
    if verplicht and not t:
        raise ValueError(verplicht)
    return t


def _datum(v, verplicht=False):
    if not v and not verplicht:
        return None
    try:
        return date.fromisoformat(v).isoformat()
    except (TypeError, ValueError):
        raise ValueError("Vul een geldige datum in.") from None


def _centen(v, leeg=False):
    if v is None and leeg:
        return None
    if type(v) is not int or not 0 <= v <= 10_000_000:
        raise ValueError("Vul een geldig bedrag in, bijvoorbeeld 7 of 12,50.")
    return v


def _keuze(v, uit, fout):
    if type(v) is bool or v not in uit:
        raise ValueError(fout)
    return v


def _getal(v, van, tot, fout):
    if type(v) is not int or not van <= v <= tot:
        raise ValueError(fout)
    return v


BETAAL = ("", "contant", "tikkie", "bank")
VELDSOORTEN = ("tekst", "janee", "datum", "bedrag")


def schone_straat(b):
    s = {"afk": _tekst(b.get("afk"), 8, "Vul een afkorting in.").upper(), "straat": _tekst(b.get("straat"), 80), "plaats": _tekst(b.get("plaats"), 60),
         "vraag": _tekst(b.get("vraag"), 300)}
    return s | ({"voorbeeld": True} if b.get("voorbeeld") is True else {})


def schone_klant(b):
    tijd = b.get("tijd") or ""
    if tijd and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(tijd)):
        raise ValueError("Vul een geldige tijd in.")
    extra = b.get("extra") or {}
    if not isinstance(extra, dict) or len(extra) > 60 or not all(re.fullmatch(ITEM_ID, k) for k in extra):
        raise ValueError("De eigen kolommen kloppen niet.")
    k = {"straat": _tekst(b.get("straat"), 60, "Kies een straat."), "huisnr": _tekst(b.get("huisnr"), 12, "Vul een huisnummer in."),
         "etage": _tekst(b.get("etage"), 12), "tarief": _centen(b.get("tarief"), leeg=True),
         "binnen": _keuze(b.get("binnen"), ("nooit", "soms", "altijd"), "Kies of er ook binnen gezeemd wordt."),
         "binnenTarief": _centen(b.get("binnenTarief"), leeg=True),
         "betaal": _keuze(b.get("betaal") or "", BETAAL, "Kies een betaalwijze."),
         "ritme": _keuze(b.get("ritme"), (4, 8, 12), "Kies hoe vaak je komt."),
         "week": _getal(b.get("week"), 1, 4, "Kies een week."), "dag": _getal(b.get("dag"), 1, 7, "Kies een dag."), "tijd": tijd,
         "plek": _getal(b.get("plek") or 0, 0, 100_000, "De volgorde klopt niet."),
         "start": _getal(b.get("start"), 0, 5000, "Kies wanneer de eerste beurt is."),
         "status": _keuze(b.get("status"), ("actief", "hold", "gestopt"), "Kies een status."),
         "pauzeTot": _datum(b.get("pauzeTot")) if b.get("status") == "hold" else None,
         "pauzeOk": b.get("pauzeOk") is True and b.get("status") == "hold",
         "reden": _tekst(b.get("reden"), 200), "prive": _tekst(b.get("prive"), 500), "notitie": _tekst(b.get("notitie"), 1000), "vraag": _tekst(b.get("vraag"), 300),
         "extra": {i: v if type(v) in (bool, int) else _tekst(v, 300) for i, v in extra.items() if v not in (None, "")}}
    return k | ({"voorbeeld": True} if b.get("voorbeeld") is True else {})


def schone_beurt(b):
    status = _keuze(b.get("status"), ("gepland", "gedaan", "vervallen"), "Deze beurt klopt niet.")
    if not re.fullmatch(ITEM_ID, str(b.get("klant"))):
        raise ValueError("Kies een klant.")
    ronde = b.get("ronde")
    return {"klant": b["klant"], "ronde": None if ronde is None else _getal(ronde, 0, 5000, "Deze beurt klopt niet."),
            "op": _datum(b.get("op"), True), "van": _datum(b.get("van")), "status": status, "bedrag": _centen(b.get("bedrag"), leeg=status != "gedaan"),
            "binnen": b.get("binnen") is True, "betaal": _keuze(b.get("betaal") or "", BETAAL, "Kies een betaalwijze."),
            "betaald": _datum(b.get("betaald")) if status == "gedaan" else None, "notitie": _tekst(b.get("notitie"), 500)}


def schoon_veld(b):
    return {"titel": _tekst(b.get("titel"), 40, "Vul in hoe de kolom heet."), "type": _keuze(b.get("type"), VELDSOORTEN, "Kies een soort.")}


def schoon_antwoord(b):
    a = {"keuze": _tekst(b.get("keuze"), 40), "tekst": _tekst(b.get("tekst"), 2000)}
    if not a["keuze"] and not a["tekst"]:
        raise ValueError("Kies een antwoord of schrijf er iets bij.")
    return a


def schoon_idee(b):
    return {"tekst": _tekst(b.get("tekst"), 2000, "Schrijf eerst je idee op."), "klaar": b.get("klaar") is True}


def schone_vraag(b):
    keuzes = b.get("keuzes") or []
    if not isinstance(keuzes, list) or len(keuzes) > 6:
        raise ValueError("De antwoorden kloppen niet.")
    return {"vraag": _tekst(b.get("vraag"), 300, "Schrijf eerst de vraag op."), "keuzes": [_tekst(k, 100, "Een antwoord is leeg.") for k in keuzes]}


def schoon_adres(b):
    """Een adres zonder klant: leeg, kaartje gebracht of een nieuwe bewoner."""
    return {"straat": _tekst(b.get("straat"), 60, "Kies een straat."), "huisnr": _tekst(b.get("huisnr"), 12, "Vul een huisnummer in."),
            "soort": _keuze(b.get("soort"), ("leeg", "kaartje", "nieuw"), "Kies wat er is."), "op": _datum(b.get("op")), "notitie": _tekst(b.get("notitie"), 300)}


def schoon_werk(b):
    """Vaste uren bij een andere baan: staat in de planning, telt niet mee in de inkomsten."""
    return {"titel": _tekst(b.get("titel"), 40, "Vul in waar je werkt."), "tekst": _tekst(b.get("tekst"), 80),
            "week": _getal(b.get("week"), 1, 4, "Kies een week."), "dag": _getal(b.get("dag"), 1, 7, "Kies een dag.")}


SCHOON = {"straten": schone_straat, "klanten": schone_klant, "beurten": schone_beurt, "velden": schoon_veld,
          "antwoorden": schoon_antwoord, "ideeen": schoon_idee, "werk": schoon_werk,
          "vragen": schone_vraag, "adressen": schoon_adres}


# ---------------------------------------------------------------- Telegram
def telegram(dienst, gegevens, wacht):
    req = urllib.request.Request(f"{HA_API}/services/telegram_bot/{dienst}", method="POST", data=json.dumps({"entity_id": TELEGRAM, **gegevens}).encode(),
                                 headers={"Authorization": f"Bearer {os.environ.get('SUPERVISOR_TOKEN', '')}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=wacht):
        pass


def meld():
    """Seintje dat er antwoorden klaarstaan. Bewust zonder inhoud: daar kunnen klantgegevens in staan."""
    if not TELEGRAM:
        raise ValueError("Er is geen Telegram ingesteld. Je antwoorden zijn wel bewaard.")
    nu = int(time.time())
    with _lock:
        if con.execute("SELECT COUNT(*) FROM meldingen WHERE t>?", (nu - 86400,)).fetchone()[0] >= 10:
            raise ValueError("Er zijn vandaag al veel seintjes gestuurd. Je antwoorden zijn wel bewaard.")
    tekst = f"🪟 BCS: vragen beantwoord: {len(lees('antwoorden'))}, open ideeën: {len([i for i in lees('ideeen') if not i['klaar']])}. Bekijk ze in de app."
    telegram("send_message", {"message": tekst, "parse_mode": "plain_text"}, 20)
    with _lock, con:
        con.execute("INSERT INTO meldingen VALUES(?)", (nu,))


# ---------------------------------------------------------------- versleutelde back-up naar Telegram
# De browser maakt van het wachtwoord een sleutelpaar. De server krijgt alleen het slot (publiek) en de ingepakte sleutel (prive),
# dus hij kan wel een back-up op slot doen maar hem niet openen. Het wachtwoord komt hier nooit langs.
KLUIS_VELDEN = ("publiek", "zout", "iv", "prive")
LOG_KOLOMMEN = ("t", "wie", "actie", "soort", "item", "ervoor", "erna")
EENMALIG = {}  # pad -> bestand, alleen zolang het versturen duurt
_versturen = threading.Lock()


def lees_kluis():
    with _lock:
        r = con.execute("SELECT data FROM kluis").fetchone()
    return json.loads(r["data"]) if r else None


def zet_kluis(k):
    with _lock, con:
        con.execute("INSERT OR REPLACE INTO kluis VALUES(1,?)", (json.dumps(k),))


def kopie_stand():
    k = lees_kluis()
    return {"kan": bool(TELEGRAM), "aan": bool(k), **({v: k.get(v) for v in ("hoe", "sinds", "wie", "laatst", "fout")} if k else {})}


def schone_kluis(b, wie):
    for v in KLUIS_VELDEN:
        if not re.fullmatch(r"[A-Za-z0-9+/=]{16,8000}", str(b.get(v))):
            raise ValueError("Het wachtwoord instellen is niet gelukt.")
    try:
        sleutel = serialization.load_der_public_key(base64.b64decode(b["publiek"]))
    except Exception:
        raise ValueError("Het wachtwoord instellen is niet gelukt.") from None
    if not isinstance(sleutel, rsa.RSAPublicKey) or sleutel.key_size < 3072:
        raise ValueError("Het wachtwoord instellen is niet gelukt.")
    return {**{v: b[v] for v in KLUIS_VELDEN}, "iter": _getal(b.get("iter"), 600_000, 5_000_000, "Het wachtwoord instellen is niet gelukt."),
            "hoe": _keuze(b.get("hoe"), ("dag", "week"), "Kies hoe vaak."), "sinds": int(time.time()), "wie": wie, "laatst": None, "merk": None, "fout": None}


def inhoud(c):
    """Alles wat nodig is om de app terug te zetten, uit deze database of uit een kopie."""
    return {"items": [list(r) for r in c.execute("SELECT soort, id, data, versie, verwijderd FROM items ORDER BY soort, id")],
            "log": [list(r) for r in c.execute(f"SELECT {','.join(LOG_KOLOMMEN)} FROM log ORDER BY id")],
            "nr": c.execute("SELECT nr FROM teller").fetchone()[0]}


def op_slot(k, tekst):
    """Eén bestand waar alles in zit. Met alleen het wachtwoord is het te openen, ook op een nieuwe Home Assistant."""
    b64 = lambda b: base64.b64encode(b).decode()
    sleutel, iv = AESGCM.generate_key(256), secrets.token_bytes(12)
    slot = serialization.load_der_public_key(base64.b64decode(k["publiek"]))
    return json.dumps({"app": "BCS", "soort": 1, "gemaakt": int(time.time()), "iter": k["iter"], **{v: k[v] for v in KLUIS_VELDEN},
                       "sleutel": b64(slot.encrypt(sleutel, padding.OAEP(padding.MGF1(hashes.SHA256()), hashes.SHA256(), None))),
                       "iv2": b64(iv), "data": b64(AESGCM(sleutel).encrypt(iv, gzip.compress(tekst), None))}).encode()


def stuur_kopie(nu_sturen=False):
    """Stuurt een back-up. Uit zichzelf alleen als er sinds de vorige iets veranderd is."""
    with _versturen:
        k = lees_kluis()
        if not k:
            raise ValueError("Stel eerst een wachtwoord in.")
        if not TELEGRAM:
            raise ValueError("Er is geen Telegram ingesteld.")
        with _lock:
            alles = inhoud(con)
        tekst = json.dumps({**alles, "kluis": {v: k[v] for v in (*KLUIS_VELDEN, "iter", "hoe")}}, ensure_ascii=False).encode()
        merk = hashlib.sha256(tekst).hexdigest()
        if merk == k["merk"] and not nu_sturen:
            return False
        naam = f"BCS-back-up-{vandaag()}.bcs"
        pad = f"/eenmalig/{secrets.token_urlsafe(32)}/{naam}"
        EENMALIG[pad] = op_slot(k, tekst)
        try:
            telegram("send_document", {"url": ZELF + pad, "verify_ssl": True, "caption": "🔒 Back-up van BCS. Openen kan alleen in de app, met je wachtwoord.",
                                       "disable_notification": not nu_sturen}, 120)
            fout = None
        except OSError as e:
            print("Back-up versturen mislukt:", e, flush=True)
            fout = "Het versturen naar Telegram is niet gelukt."
        finally:
            EENMALIG.pop(pad, None)
        nieuw = lees_kluis()
        if nieuw and nieuw["publiek"] == k["publiek"]:  # intussen kan er een ander wachtwoord zijn ingesteld
            zet_kluis({**nieuw, "fout": fout, **({} if fout else {"laatst": int(time.time()), "merk": merk})})
        if fout:
            raise ValueError(fout + " De instelling is wel bewaard.")
        return True


_geprobeerd = {}


def nachtkopie():
    k, nu = lees_kluis(), datetime.now(TZ)
    if not k or nu.hour < 4 or _geprobeerd.get(nu.date(), 0) >= 3:
        return
    if k["laatst"] and (nu.date() - datetime.fromtimestamp(k["laatst"], TZ).date()).days < (7 if k["hoe"] == "week" else 1):
        return
    keer = _geprobeerd.get(nu.date(), 0) + 1
    _geprobeerd.clear()
    _geprobeerd[nu.date()] = keer
    stuur_kopie()


# ---------------------------------------------------------------- terugzetten
def kopieen():
    """De kopieën op Home Assistant zelf, nieuwste eerst."""
    uit = [{"bestand": f, "t": int(os.path.getmtime(os.path.join(BACKUP_DIR, f)))} for f in os.listdir(BACKUP_DIR)
           if re.fullmatch(r"(dag|update|voor)-[\w-]+\.db", f)]
    return sorted(uit, key=lambda x: -x["t"])


def lees_kopie(b):
    """Inhoud van een kopie op Home Assistant (bestand) of van een back-up die de browser met het wachtwoord heeft geopend (data)."""
    fout = "Dit is geen goede back-up van BCS. Er is niets veranderd."
    try:
        if b.get("bestand"):
            if b["bestand"] not in [k["bestand"] for k in kopieen()]:
                raise ValueError
            bron = sqlite3.connect(f"file:{os.path.join(BACKUP_DIR, b['bestand'])}?mode=ro", uri=True)
            try:
                uit = inhoud(bron)
            finally:
                bron.close()
        else:
            with gzip.GzipFile(fileobj=io.BytesIO(base64.b64decode(b["data"], validate=True))) as f:
                tekst = f.read(MAX_KOPIE * 8 + 1)
            if len(tekst) > MAX_KOPIE * 8:
                raise ValueError
            uit = json.loads(tekst)
        for soort, iid, data, versie, weg in uit["items"]:
            if soort not in SCHOON or not re.fullmatch(ITEM_ID, iid) or type(versie) is not int or weg not in (0, 1) or type(json.loads(data)) is not dict:
                raise ValueError
            if soort == "klanten" and type(json.loads(data)["nr"]) is not int:
                raise ValueError
        for r in uit["log"]:
            if len(r) != len(LOG_KOLOMMEN) or type(r[0]) is not int or r[3] not in SCHOON or not isinstance(json.loads(r[5] or "null"), (dict, type(None))) \
                    or not isinstance(json.loads(r[6] or "null"), (dict, type(None))):
                raise ValueError
        if type(uit["nr"]) is not int or len(uit["items"]) > MAX_ITEMS:
            raise ValueError
        return uit
    except (ValueError, KeyError, TypeError, AttributeError, IndexError, EOFError, OSError, sqlite3.Error, RecursionError, zlib.error):
        raise ValueError(fout) from None


def zet_kopie_terug(b, wie):
    """Zet alles terug zoals het in de kopie staat. Eerst gaat hoe het nu is naar een eigen kopie, dus ook dit is terug te draaien."""
    uit = lees_kopie(b)
    levend = [i for i in uit["items"] if not i[4]]
    telling = {"klanten": sum(i[0] == "klanten" for i in levend), "gedaan": sum(i[0] == "beurten" and json.loads(i[2]).get("status") == "gedaan" for i in levend),
               "laatst": max((r[0] for r in uit["log"]), default=None)}
    if b.get("proef") is not False:
        return telling
    with _lock:
        maak_backup(os.path.join(BACKUP_DIR, f"voor-{datetime.now(TZ):%Y%m%d-%H%M%S-%f}.db"), con)
        ruim_op("voor-", BEWAAR_VOOR)
        with con:
            nu = {(r["soort"], r["id"]): r["versie"] for r in con.execute("SELECT soort, id, versie FROM items")}
            con.execute("DELETE FROM items")
            con.execute("DELETE FROM log")
            # de versie gaat omhoog, zodat een telefoon die nog het oude laat zien niets kan overschrijven
            con.executemany("INSERT INTO items(soort,id,data,versie,verwijderd) VALUES(?,?,?,?,?)",
                            [(s, i, d, max(v, nu.get((s, i), 0)) + 1, w) for s, i, d, v, w in uit["items"]])
            con.executemany(f"INSERT INTO log({','.join(LOG_KOLOMMEN)}) VALUES(?,?,?,?,?,?,?)", uit["log"])
            con.execute("UPDATE teller SET nr=MAX(nr,?)", (uit["nr"],))
    if uit.get("kluis") and not lees_kluis():  # een nieuwe installatie: het versturen gaat door met hetzelfde wachtwoord
        try:
            zet_kluis(schone_kluis(uit["kluis"], wie))
        except (ValueError, AttributeError, TypeError):
            pass
    return telling


def achtergrond():
    while True:
        for wat, taak in (("Dagelijkse back-up", dagbackup), ("Back-up naar Telegram", nachtkopie)):
            try:
                taak()
            except Exception as e:  # mag de app nooit laten vallen
                print(f"{wat} mislukt:", e, flush=True)
        time.sleep(3600)


# ---------------------------------------------------------------- webserver
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json"}


def versiecode(naam):
    with open(os.path.join(STATIC, naam), "rb") as f:
        return hashlib.sha1(f.read()).hexdigest()[:10]


def pagina(naam):
    """Zet achter elk script en de stijl een code die met de inhoud meeverandert, zodat een update direct zichtbaar is."""
    with open(os.path.join(STATIC, naam), encoding="utf-8") as f:
        return re.sub(r'(src|href)="([\w-]+\.(?:js|css))"', lambda m: f'{m[1]}="{m[2]}?v={versiecode(m[2])}"', f.read()).encode()


INDEX, START = pagina("index.html"), pagina("start.html")
INDEX_APP = INDEX.replace(b'href="openbaar/', b'href="/openbaar/')  # onder /app/ zit alles achter de login, ook de iconen
APP_VERSIE = hashlib.sha1(INDEX).hexdigest()[:10]  # verandert bij elke update van de schermen


class Handler(BaseHTTPRequestHandler):
    server_version = "BCS"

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

    def body(self, hoogstens=MAX_BODY):
        n = int(self.headers.get("Content-Length") or 0)
        if n > hoogstens:
            raise ValueError("Te veel gegevens.")
        b = json.loads(self.rfile.read(n) or b"{}")
        if not isinstance(b, dict):
            raise ValueError("Ongeldig verzoek.")
        return b

    def wie(self):
        """Wie dit is, of None als die er niet in mag."""
        if self.client_address[0] == INGRESS_IP:  # de Supervisor zet deze headers zelf en wist wat de browser meestuurt
            if self.headers.get("X-Remote-User-Id") in HA_IDS:
                return self.headers.get("X-Remote-User-Display-Name") or self.headers.get("X-Remote-User-Name") or "Home Assistant"
            return None
        email = ((self.claims(self.headers.get("Cf-Access-Jwt-Assertion")) or {}).get("email") or "").lower()
        return email if email in EMAILS else None

    def claims(self, token):
        """Inhoud van een geldige Access-token, anders None."""
        if not (jwks and token):
            return None
        try:
            return jwt.decode(token, jwks.get_signing_key_from_jwt(token).key, algorithms=["RS256"], audience=AUD, issuer=f"https://{TEAM}")
        except Exception as e:
            print("Ongeldige Access-token:", e, flush=True)
            return None

    def ingelogd(self):
        """Alleen om vanaf de startpagina door te sturen. Voor gegevens telt het cookie niet, zie wie()."""
        m = re.search(r"(?:^|;\s*)CF_Authorization=([^;]+)", self.headers.get("Cookie") or "")
        return bool(self.claims(self.headers.get("Cf-Access-Jwt-Assertion") or (m and m[1])))

    def naar(self, doel):
        self.send_response(302)
        for k, v in (("Location", doel), ("Cache-Control", "no-store"), ("Content-Length", "0")):
            self.send_header(k, v)
        self.end_headers()

    def buiten(self, pad):
        """Alles buiten /app/ is openbaar: de startpagina, iconen en stijl. De api hoort daar niet bij."""
        if pad == "/app":
            self.naar("/app/")
        elif "/api/" in pad:
            self.stuur({"fout": "niet gevonden"}, code=404)
        elif self.command == "GET" and pad in ("/", "/index.html", "/start.html"):
            self.naar("/app/") if self.ingelogd() else self.stuur(START, TYPES[".html"])
        else:
            return False
        return True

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
        if naam == "index.html":
            return self.stuur(INDEX_APP if pad.startswith("/app/") else INDEX, TYPES[".html"])
        with open(vol, "rb") as f:
            self.stuur(f.read(), TYPES.get(os.path.splitext(vol)[1], "application/octet-stream"), cache="no-cache")

    def route(self, method):
        pad = urlparse(self.path).path
        if method == "GET" and pad in EENMALIG and not self.headers.get("Cf-Ray"):  # alleen Home Assistant zelf, niet via internet
            return self.stuur(EENMALIG.get(pad) or b"", "application/octet-stream")
        if self.client_address[0] != INGRESS_IP and not pad.startswith("/app/") and self.buiten(pad):
            return
        if "/api/" not in pad:
            return self.bestand(pad) if method == "GET" else self.stuur({"fout": "niet gevonden"}, code=404)
        if method != "GET" and not self.zelfde_herkomst():
            return self.stuur({"fout": "Verzoek geweigerd (onbekende herkomst)."}, code=403)
        wie = self.wie()
        if not wie:
            return self.stuur({"fout": "Je hebt geen toegang tot BCS."}, code=403)
        try:
            self.api(method, pad.split("/api/", 1)[1], wie)
        except Conflict:
            self.stuur({"fout": "Dit is intussen ergens anders aangepast. Je ziet nu de nieuwste versie."}, code=409)
        except OSError as e:
            print("Home Assistant niet bereikbaar:", e, flush=True)
            self.stuur({"fout": "Het seintje versturen lukt nu niet. Je antwoorden zijn wel bewaard."}, code=502)
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            self.stuur({"fout": str(e) if type(e) is ValueError else "Ongeldig verzoek."}, code=400)

    def api(self, method, p, wie):
        if method == "GET" and p == "alles":
            with _lock:
                return self.stuur({"wie": wie, "vandaag": vandaag().isoformat(), "app": APP_VERSIE, "kopie": kopie_stand(), **{s: lees(s) for s in SCHOON}})
        if method == "POST" and p == "samen":
            return self.stuur({"aantal": schrijf_samen(self.body().get("zet"), wie)})
        if method == "POST" and p == "meld":
            meld()
            return self.stuur({"ok": True})
        if method == "POST" and p == "kopie":
            zet_kluis(schone_kluis(self.body(), wie))
            stuur_kopie(True)
            return self.stuur({"ok": True})
        if method == "POST" and p == "kopie/hoe":
            k = lees_kluis()
            if not k:
                raise ValueError("Stel eerst een wachtwoord in.")
            zet_kluis({**k, "hoe": _keuze(self.body().get("hoe"), ("dag", "week"), "Kies hoe vaak.")})
            return self.stuur({"ok": True})
        if method == "POST" and p == "kopie/nu":
            stuur_kopie(True)
            return self.stuur({"ok": True})
        if method == "GET" and p == "kopieen":
            return self.stuur(kopieen())
        if method == "POST" and p == "terugzetten":
            return self.stuur(zet_kopie_terug(self.body(MAX_KOPIE), wie))
        if method == "DELETE" and p == "voorbeeld":
            return self.stuur({"aantal": wis_voorbeeld()})
        if method == "GET" and p == "log":
            with _lock:
                rijen = con.execute("SELECT * FROM log ORDER BY id DESC LIMIT 200").fetchall()
            return self.stuur([{**dict(r), "ervoor": json.loads(r["ervoor"] or "null"), "erna": json.loads(r["erna"] or "null")} for r in rijen])
        m = re.fullmatch(r"log/(\d+)/terug", p)
        if m and method == "POST":  # zet het item terug naar hoe het vóór deze regel was
            with _lock, con:
                r = con.execute("SELECT * FROM log WHERE id=?", (int(m[1]),)).fetchone()
                if not r:
                    raise ValueError("Deze versie is er niet meer.")
                _schrijf(r["soort"], r["item"], json.loads(r["ervoor"] or "null"), wie, "teruggezet", controleer=False)
            return self.stuur({"ok": True})
        self.stuur({"fout": "niet gevonden"}, code=404)

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_DELETE(self):
        self.route("DELETE")


if __name__ == "__main__":
    threading.Thread(target=achtergrond, daemon=True).start()
    print(f"BCS luistert op poort {PORT}. Cloudflare Access: {'aan' if jwks else 'uit'}.", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
