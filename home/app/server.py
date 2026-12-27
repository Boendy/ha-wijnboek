"""home: gezinsplanner met de gedeelde Google-agenda, taken voor elkaar en herinneringen die terugkomen.

Draait als Home Assistant-app. Toegang alleen voor wie bij 'personen' in de instellingen staat, via ingress of Cloudflare Access.
Google Agenda blijft de baas over afspraken; hier staat een kopie (tabel afspraken) plus de taken. Het lezen van de agenda zit in
herken.py, het praten met Google in google.py. In deze repository staan nooit echte namen of afspraken, die is openbaar.
"""
import hashlib
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import unicodedata
import urllib.request
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import jwt
from websockets.sync.client import connect

import herken
from google import Google, GoogleFout
from herken import TZ

OPTIONS_FILE = os.environ.get("HOME_OPTIONS", "/data/options.json")
DB_FILE = os.environ.get("HOME_DB", "/data/home.db")
BACKUP_DIR = os.environ.get("HOME_BACKUP_DIR", "/data/backup")
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
PORT = int(os.environ.get("HOME_PORT", "8099"))
HA_API = os.environ.get("HOME_HA_API", "http://supervisor/core/api")
HA_WS = os.environ.get("HOME_HA_WS", "ws://supervisor/core/websocket")
INGRESS_IP = os.environ.get("HOME_INGRESS_IP", "172.30.32.2")
TIK = float(os.environ.get("HOME_TIK", "30"))  # hoe vaak de achtergrond kijkt, in seconden
SYNC_ELKE = 180
TERUG, VOORUIT = 95, 95  # dagen van de agenda die home bijhoudt; andere weken komen los van Google
ZOEK_VOORUIT, ZOEK_VERS = 731, 1800  # hoeveel dagen vooruit zoeken kijkt, en hoeveel seconden dat bewaard blijft
MAX_BODY = 256 * 1024
MAX_TAKEN = 5000
BEWAAR_DAGEN, BEWAAR_UPDATES, BEWAAR_KLAAR = 14, 5, 60

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
       "connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'")

# soort taak -> hoeveel dagen vooraf het herinneren begint
VOORLOOP = {"taak": 1, "kopen": 3, "regelen": 7, "oppas": 14, "vrij": 14, "tas": 1, "oefenen": 0, "brengen": 0, "halen": 0, "erbij": 0, "doen": 0}
NODIG = ("taak", "kopen", "regelen", "tas")  # wat je zelf bij een afspraak zet; oppas en vrij nemen hebben een vaste knop
BEGIN = ("Tas klaarzetten", "Cadeautje kopen", "Vervoer regelen", "Eten meenemen", "Afmelden", "Betalen")  # tot er genoeg eigen woorden zijn
RIJ = tuple(herken.DOET)  # staat in de titel van de afspraak: '| Naam brengt'
STANDAARD = {"avond": "19:30", "stilVan": "22:00", "stilTot": "08:00", "huiswerk": False, "toets": True, "anders": True}


def load_options():
    try:
        with open(OPTIONS_FILE) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


OPT = load_options()
PERSONEN = {}
KLEUREN = ("#1477e0", "#f26a1b", "#7a3ec8", "#00a3b4")  # voor de groten, zo ver mogelijk van roze, groen en geel
for _p in OPT.get("personen") or []:
    _naam = _p["naam"].strip()
    PERSONEN[_naam.lower()] = {"naam": _naam, "email": (_p.get("email") or "").strip().lower(), "ha": (_p.get("ha_gebruiker") or "").strip(),
                               "melding": (_p.get("melding") or "").strip().removeprefix("notify."),
                               "start": _p.get("start") or "overzicht",
                               "kleur": _p.get("kleur") or KLEUREN[len(PERSONEN) % len(KLEUREN)]}
KINDEREN = [{"naam": k["naam"].strip(), "kleur": k.get("kleur") or "#66717f"} for k in OPT.get("kinderen") or []]
KIND_NAMEN = [k["naam"] for k in KINDEREN]
NAMEN = [p["naam"] for p in PERSONEN.values()]
ADRES = (OPT.get("adres") or "").strip().rstrip("/")
TEAM = (OPT.get("cf_team_domain") or "").strip().replace("https://", "").strip("/")
AUD = (OPT.get("cf_aud") or "").strip()
jwks = jwt.PyJWKClient(os.environ.get("HOME_CERTS", f"https://{TEAM}/cdn-cgi/access/certs"), cache_keys=True) if TEAM and AUD else None

_lock = threading.RLock()       # database
_google_lock = threading.Lock()  # één ding tegelijk met Google, zodat ophalen en wegschrijven elkaar niet kruisen
_zoek_lock = threading.Lock()    # twee keer tegelijk zoeken haalt het maar één keer op
_archief = {}                    # agenda -> (wanneer opgehaald, afspraken), alleen om in te zoeken
_wek = threading.Event()


class Conflict(Exception):
    pass


def nu():
    return datetime.now(TZ)


def vandaag():
    return nu().date().isoformat()


# ---------------------------------------------------------------- database en back-up
def maak_backup(doel, bron):
    """Kopie van de hele database. Telt pas als hij leesbaar is; anders blijft er niets staan."""
    tmp = doel + ".tmp"
    try:
        kopie = sqlite3.connect(tmp)
        try:
            with _lock:
                bron.backup(kopie)
            if kopie.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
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
        maak_backup(os.path.join(BACKUP_DIR, f"update-{nu():%Y%m%d-%H%M%S}-{merk}.db"), oud)
    finally:
        oud.close()
    ruim_op("update-", BEWAAR_UPDATES)


os.makedirs(BACKUP_DIR, exist_ok=True)
try:
    backup_bij_update()
except Exception as e:  # een volle schijf mag de app niet tegenhouden
    print("Kopie voor update mislukt:", e, flush=True)

con = sqlite3.connect(DB_FILE, check_same_thread=False)
con.row_factory = sqlite3.Row
con.executescript("""
CREATE TABLE IF NOT EXISTS taken(id TEXT PRIMARY KEY, data TEXT NOT NULL, versie INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS afspraken(agenda TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(agenda, id));
CREATE TABLE IF NOT EXISTS instel(sleutel TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gewoon(sleutel TEXT PRIMARY KEY, gewoon INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS overgeslagen(agenda TEXT, id TEXT, soort TEXT, PRIMARY KEY(agenda, id, soort));
CREATE TABLE IF NOT EXISTS gebruikt(sleutel TEXT PRIMARY KEY, wat TEXT NOT NULL, n INTEGER NOT NULL, laatst INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS gestuurd(sleutel TEXT PRIMARY KEY, t INTEGER NOT NULL, later INTEGER);
CREATE TABLE IF NOT EXISTS knoppen(code TEXT PRIMARY KEY, wie TEXT NOT NULL, soort TEXT NOT NULL, ref TEXT NOT NULL, t INTEGER NOT NULL);
""")
con.commit()


def instel(sleutel, anders=None):
    with _lock:
        r = con.execute("SELECT data FROM instel WHERE sleutel=?", (sleutel,)).fetchone()
    return json.loads(r["data"]) if r else anders


def zet_instel(sleutel, data):
    with _lock, con:
        con.execute("INSERT OR REPLACE INTO instel VALUES(?,?)", (sleutel, json.dumps(data, ensure_ascii=False)))


def voorkeur(wie):
    return {**STANDAARD, **(instel(f"voorkeur:{wie}") or {})}


def lees_taken():
    with _lock:
        return [{**json.loads(r["data"]), "id": r["id"], "versie": r["versie"]} for r in con.execute("SELECT * FROM taken")]


def lees_taak(tid):
    with _lock:
        r = con.execute("SELECT * FROM taken WHERE id=?", (tid,)).fetchone()
    if not r:
        raise ValueError("Deze taak is er niet meer.")
    return {**json.loads(r["data"]), "id": r["id"], "versie": r["versie"]}


def schrijf_taak(t):
    data = {k: v for k, v in t.items() if k not in ("id", "versie")}
    with _lock, con:
        con.execute("INSERT INTO taken VALUES(?,?,1) ON CONFLICT(id) DO UPDATE SET data=excluded.data, versie=versie+1",
                    (t["id"], json.dumps(data, ensure_ascii=False)))
    return t


def wis_taak(tid):
    with _lock, con:
        con.execute("DELETE FROM taken WHERE id=?", (tid,))


# ---------------------------------------------------------------- agenda's
_google = None


def google():
    global _google
    if not _google:
        s = instel("google")
        if not s:
            raise GoogleFout("Google Agenda is nog niet gekoppeld. Dat doe je bij Meer.")
        _google = Google(s)
    return _google


def agendas():
    return instel("agendas") or []


def mag_zien(cal, wie):
    """Een privéagenda is alleen zichtbaar voor de eigenaar."""
    return any(a["id"] == cal and a["van"] in ("", wie) for a in agendas())


def gezinsagenda():
    return next((a["id"] for a in agendas() if not a["van"]), None)


def lees_afspraken(wie=None):
    """Alle bewaarde afspraken met wat home erin herkent. Met wie: alleen wat die mag zien."""
    with _lock:
        rijen = [json.loads(r["data"]) for r in con.execute("SELECT data FROM afspraken")]
    return herkend(rijen, wie)


def herkend(rijen, wie=None):
    with _lock:
        onthouden = {r["sleutel"]: bool(r["gewoon"]) for r in con.execute("SELECT * FROM gewoon")}
    van = {a["id"]: a["van"] for a in agendas()}
    rijen = [{**a, "van": van[a["agenda"]]} for a in rijen if a["agenda"] in van and (wie is None or van[a["agenda"]] in ("", wie))]
    gezin = herken.beoordeel([a for a in rijen if not a["van"]], onthouden, KIND_NAMEN)
    prive = [{**a, "soort": "prive", "wie": [], "groot": [], "anders": False, "reden": ""} for a in rijen if a["van"]]
    for a in gezin:
        a["groot"] = [n for n in herken.grote_in(a["titel"], NAMEN) if n in herken.namen_in(a["titel"], NAMEN) or not a["wie"]]
        if a["home"]:  # door home zelf gemaakt: dat is een taak, geen bijzonderheid
            a["soort"], a["anders"] = "taak", False
    return sorted(gezin + prive, key=lambda a: (a["op"], a["tijd"] or "", a["titel"]))


def lees_afspraak(ref, wie):
    cal, eid = ref
    if not mag_zien(cal, wie):
        raise ValueError("Deze afspraak is er niet meer.")
    def zoek():
        return next((a for a in lees_afspraken(wie) if a["agenda"] == cal and a["id"] == eid), None)

    if a := zoek():
        return a
    with _google_lock:  # buiten de bewaarde periode: van Google, en vanaf nu bewaard zodat er een taak aan kan hangen
        try:
            e = google().haal(cal, eid)
        except GoogleFout as fout:
            if fout.code not in (404, 410):
                raise
            e = {}
        if e.get("status") not in (None, "cancelled") and not e.get("recurrence"):
            bewaar_afspraak(cal, e)
    if a := zoek():
        return a
    raise ValueError("Deze afspraak is er niet meer.")


def bewaar_afspraak(cal, e):
    a = herken.uit_google(e, cal)
    with _lock, con:
        con.execute("INSERT OR REPLACE INTO afspraken VALUES(?,?,?)", (cal, a["id"], json.dumps(a, ensure_ascii=False)))
    _archief.pop(cal, None)
    return a


def bewaar_tot():
    """Tot wanneer home de agenda bijhoudt. Hangt er een taak aan een latere afspraak, dan tot voorbij die afspraak."""
    laatste = nu().date() + timedelta(days=VOORUIT)
    with _lock:
        dagen = {(r["agenda"], r["id"]): json.loads(r["data"])["op"] for r in con.execute("SELECT * FROM afspraken")}
    for t in lees_taken():
        if t["status"] in ("open", "gevraagd"):
            for d in (t["op"], dagen.get(tuple(t["afspraak"] or ()))):
                if d:
                    laatste = max(laatste, date.fromisoformat(d) + timedelta(days=31))
    return datetime.combine(laatste, nu().timetz())


def haal_agenda(cal, van=None, tot=None):
    van, tot = van or nu() - timedelta(days=TERUG), tot or bewaar_tot()
    ruw = [herken.uit_google(e, cal) for e in google().lijst(cal, van.isoformat(), tot.isoformat())]
    ruw = [a for a in ruw if a]
    # Een vervallen training telt alleen als de reeks daarna nog doorgaat; anders is de hele reeks gestopt.
    laatste, titel = {}, {}
    for a in ruw:
        if a["reeks"] and not a["vervallen"]:
            laatste[a["reeks"]] = max(laatste.get(a["reeks"], ""), a["op"])
            titel[a["reeks"]] = a["titel"]
    uit = []
    for a in ruw:
        if a["vervallen"]:
            if laatste.get(a["reeks"], "") <= a["op"]:
                continue
            a = {**a, "titel": a["titel"] or titel[a["reeks"]]}
        if a["titel"]:
            uit.append(a)
    return uit


def bewaar_agenda(cal, afspraken):
    with _lock, con:
        con.execute("DELETE FROM afspraken WHERE agenda=?", (cal,))
        con.executemany("INSERT OR REPLACE INTO afspraken VALUES(?,?,?)", [(cal, a["id"], json.dumps(a, ensure_ascii=False)) for a in afspraken])


def bereik():
    """De dagen die home zelf heeft, met een dag speling omdat het ophalen niet precies om middernacht gebeurt."""
    d = nu().date()
    return (d - timedelta(days=TERUG - 2)).isoformat(), (d + timedelta(days=VOORUIT - 2)).isoformat()


def dagen_van_google(van, tot, wie):
    """Afspraken in een periode die home niet bijhoudt, rechtstreeks van Google."""
    if tot < van or date.fromisoformat(tot) - date.fromisoformat(van) > timedelta(days=62):
        raise ValueError("Deze periode is te lang.")
    # vier weken ruimer, want daaraan ziet home of iets gewoon is
    begin, eind = op_tijd(van, "00:00") - timedelta(days=28), op_tijd(tot, "23:59") + timedelta(days=28)
    rijen = [a for x in agendas() if x["van"] in ("", wie) for a in haal_agenda(x["id"], begin, eind)]
    return [{**a, "voorstel": []} for a in herkend(rijen, wie) if a["op"] <= tot and a["eindOp"] >= van]


def kaal(tekst):
    return unicodedata.normalize("NFKD", tekst).encode("ascii", "ignore").decode().lower()


def zoek_verder(q, wie):
    """Zoekt na de dagen die home bijhoudt. Van een reeks alleen de eerste keer."""
    woorden, tot = kaal(_tekst(q, 80)).split(), bereik()[1]
    if not woorden:
        return []
    rijen = []
    for x in agendas():
        if x["van"] not in ("", wie):
            continue
        with _zoek_lock:
            t, lijst = _archief.get(x["id"], (0, None))
            if lijst is None or t < time.time() - ZOEK_VERS:
                lijst = haal_agenda(x["id"], op_tijd(tot, "00:00"), nu() + timedelta(days=ZOEK_VOORUIT))
                _archief[x["id"]] = (time.time(), lijst)
        rijen += [a for a in lijst if not a["vervallen"] and a["op"] > tot and all(w in kaal(f"{a['titel']} {a['plek']}") for w in woorden)]
    uit, gehad = [], set()
    for a in sorted(rijen, key=lambda a: a["op"]):
        if a["reeks"] and a["reeks"] in gehad:
            continue
        gehad.add(a["reeks"])
        uit.append(a)
    return [{**a, "voorstel": []} for a in herkend(uit[:200], wie)]


def sync():
    """Haalt alles op bij Google en brengt de taken in lijn. Fout bij één agenda laat de rest staan zoals het was."""
    if not instel("google") or not agendas():
        return
    fouten = {}
    with _google_lock:
        for a in agendas():
            try:
                nieuw = haal_agenda(a["id"])
            except GoogleFout as e:
                fouten[a["id"]] = str(e)
                continue
            bewaar_agenda(a["id"], nieuw)
        goed = {a["id"] for a in agendas()} - set(fouten)
        with _lock:
            taken_bijwerken(goed)
        zet_instel("sync", {"t": int(time.time()), "fouten": fouten})


def taken_bijwerken(goed):
    """Maakt taken van 'Naam brengt' in de agenda, en volgt afspraken die in Google verplaatst of weggehaald zijn."""
    dag = vandaag()
    afspraken = {(a["agenda"], a["id"]): a for a in lees_afspraken()}
    taken = lees_taken()
    bekend = {(*t["afspraak"], t["soort"], t["wie"]) for t in taken if t["afspraak"] and t["status"] != "nee"}
    for t in taken:
        oud = json.dumps(t, sort_keys=True)
        if t["google"] and t["google"][0] in goed and t["status"] != "klaar":
            g = afspraken.get(tuple(t["google"]))
            if (not g or g["vervallen"]) and (t["op"] or "") >= dag:
                wis_taak(t["id"])  # in Google weggehaald
                continue
            if g and (g["op"], g["tijd"]) != (t["op"], t["tijd"]):
                t["op"], t["tijd"] = g["op"], g["tijd"]
                t["volgende"] = eerste(t)
        if t["afspraak"] and t["afspraak"][0] in goed and t["status"] in ("open", "gevraagd"):
            a = afspraken.get(tuple(t["afspraak"]))
            if not a or a["vervallen"]:
                if (t["op"] or "") >= dag and not t["google"]:
                    wis_taak(t["id"])
                    continue
            elif t["soort"] in RIJ:
                if t["status"] == "open" and (PERSONEN[t["wie"]]["naam"], t["soort"]) not in herken.wie_doet(a["titel"], NAMEN):
                    wis_taak(t["id"])  # iemand heeft het in Google weggehaald
                    continue
                if (a["op"], rij_tijd(t["soort"], a)) != (t["op"], t["tijd"]):
                    t["op"], t["tijd"] = a["op"], rij_tijd(t["soort"], a)
                    t["volgende"] = eerste(t)
        if (t["soort"] in RIJ or t["status"] == "gevraagd") and t["op"] and t["op"] < dag and t["status"] in ("open", "gevraagd"):
            if t["status"] == "gevraagd":
                wis_taak(t["id"])
                continue
            t["status"], t["klaarOp"], t["volgende"] = "klaar", dag, None
        if json.dumps(t, sort_keys=True) != oud:
            schrijf_taak(t)
    for a in afspraken.values():
        if a["van"] or a["vervallen"] or a["home"] or a["op"] < dag:
            continue
        for naam, wat in herken.wie_doet(a["titel"], NAMEN):
            if (a["agenda"], a["id"], wat, naam.lower()) not in bekend:
                tid = "a" + hashlib.sha1(f"{a['agenda']}|{a['id']}|{wat}|{naam.lower()}".encode()).hexdigest()[:20]
                nieuwe_taak(id=tid, wat=rij_wat(a, wat), wie=naam.lower(), door="", soort=wat, afspraak=[a["agenda"], a["id"]],
                            op=a["op"], tijd=rij_tijd(wat, a), bron="agenda")


def rij_tijd(wat, a):
    return a["eind"] or a["tijd"] if wat == "halen" and a["eindOp"] == a["op"] else a["tijd"]


def rij_wat(a, wat):
    kop = herken.splits(a["titel"])[0]
    return {"brengen": f"{kop} brengen", "halen": f"{kop} halen", "erbij": f"Mee naar {kop}", "doen": kop}[wat]


# ---------------------------------------------------------------- taken
def nieuwe_taak(**x):
    t = {"wat": "", "wie": None, "door": "", "op": None, "tijd": None, "soort": "taak", "status": "open", "herinner": True, "afspraak": None,
         "google": None, "bron": "app", "klaarOp": None, "volgende": None, "notitie": "", **x}
    t.setdefault("id", "t" + secrets.token_hex(9))
    t["volgende"] = eerste(t)
    return schrijf_taak(t)


def op_tijd(dag, tijd):
    return datetime.combine(date.fromisoformat(dag), datetime.strptime(tijd, "%H:%M").time(), TZ)


def avond_vanaf(dag, wie):
    """Het eerste herinnermoment 's avonds op of na deze dag."""
    t = op_tijd(max(dag, vandaag()), voorkeur(wie)["avond"])
    return int((t if t > nu() else t + timedelta(days=1)).timestamp())


def eerste(t):
    """Wanneer home voor het eerst iets laat horen over deze taak."""
    if t["status"] == "gevraagd":
        return int(time.time())
    if t["status"] != "open" or not t["wie"] or not t["herinner"] or not t["op"]:
        return None
    if t["soort"] in RIJ:
        if not t["tijd"]:
            return None
        start = op_tijd(t["op"], t["tijd"])
        return int((start - timedelta(hours=1)).timestamp()) if start > nu() else None
    if t["tijd"]:
        return max(int(op_tijd(t["op"], t["tijd"]).timestamp()), int(time.time()) + 60)
    return avond_vanaf((date.fromisoformat(t["op"]) - timedelta(days=VOORLOOP[t["soort"]])).isoformat(), t["wie"])


def daarna(t):
    """En wanneer weer, als er niet gereageerd wordt."""
    if t["status"] == "gevraagd":
        return int(time.time()) + 4 * 3600
    if t["soort"] in RIJ:
        return None
    if t["tijd"]:
        return int(time.time()) + 3600
    nog = (date.fromisoformat(t["op"]) - nu().date()).days
    return avond_vanaf((nu().date() + timedelta(days=3 if nog > 3 else 1)).isoformat(), t["wie"])


def titel_voor_google(t):
    """In de schrijfwijze van het gezin: 'Naam cadeautje kopen | feestje'."""
    wat = t["wat"]
    if t["wie"]:
        wat = f"{PERSONEN[t['wie']]['naam']} {wat[:1].lower()}{wat[1:]}"
    return ("✓ " if t["status"] == "klaar" else "") + wat + (f" | {t['notitie']}" if t["notitie"] else "")


def tijd_voor_google(op, tijd, eind=None, eind_op=None):
    if not tijd:
        return {"start": {"date": op, "dateTime": None, "timeZone": None},
                "end": {"date": (date.fromisoformat(eind_op or op) + timedelta(days=1)).isoformat(), "dateTime": None, "timeZone": None}}
    van = op_tijd(op, tijd)
    tot = op_tijd(eind_op or op, eind) if eind else van + timedelta(minutes=30)
    if tot <= van:
        raise ValueError("Het einde ligt voor het begin.")
    return {"start": {"dateTime": van.isoformat(), "timeZone": "Europe/Amsterdam", "date": None},
            "end": {"dateTime": tot.isoformat(), "timeZone": "Europe/Amsterdam", "date": None}}


def zonder_leeg(body):
    """Bij een nieuwe afspraak horen geen lege velden; bij wijzigen juist wel, om van hele dag naar tijd te gaan."""
    return {**body, **{k: {a: b for a, b in body[k].items() if b is not None} for k in ("start", "end")}}


def taak_naar_google(t, cal=None):
    """Maakt of wijzigt de afspraak die bij een taak hoort. Eerst Google, dan pas de taak bewaren."""
    eind = (op_tijd(t["op"], t["tijd"]) + timedelta(minutes=30)) if t["tijd"] else None
    body = {"summary": titel_voor_google(t), **tijd_voor_google(t["op"], t["tijd"], eind and eind.strftime("%H:%M"), eind and eind.date().isoformat())}
    with _google_lock:
        if t["google"]:
            bewaar_afspraak(t["google"][0], google().wijzig(*t["google"], body))
        else:
            e = google().maak(cal, {**zonder_leeg(body), "extendedProperties": {"private": {"home": t["id"]}}})
            bewaar_afspraak(cal, e)
            t["google"] = [cal, e["id"]]
    return t


def uit_google_weg(ref):
    with _google_lock:
        try:
            google().weg(*ref)
        except GoogleFout as e:
            if e.code not in (404, 410):
                raise
        with _lock, con:
            con.execute("DELETE FROM afspraken WHERE agenda=? AND id=?", ref)
        _archief.pop(ref[0], None)


def wijzig_titel(ref, hoe):
    """Past alleen de titel aan, op basis van hoe die nu bij Google staat."""
    with _google_lock:
        e = google().haal(*ref)
        nieuw = hoe(e.get("summary") or "")
        if nieuw != e.get("summary"):
            e = google().wijzig(*ref, {"summary": nieuw})
        bewaar_afspraak(ref[0], e)


def wijzig_titels(ref, wie, hoe, alle, wat):
    """Past de titel van een afspraak aan, bij een reeks met 'alle' van elke keer. wat(titel) zegt wat er nu staat: een keer waar
    jullie bewust iets anders hebben gezet, blijft zo."""
    a = lees_afspraak(ref, wie)
    if not (a["reeks"] and alle):
        return wijzig_titel(ref, hoe)
    e, _ = reeks_van(ref)
    oud = e.get("summary") or ""
    if hoe(oud) != oud:
        wijzig_reeks(ref[0], e["id"], {"summary": hoe(oud)})
    for x in lees_afspraken(wie):  # een keer die zelf al gewijzigd was, houdt bij Google een eigen titel
        if x["agenda"] == ref[0] and x["reeks"] == e["id"] and not x["vervallen"] and x["op"] >= vandaag() and hoe(x["titel"]) != x["titel"]:
            if x["id"] == a["id"] or wat(x["titel"]) in (None, wat(oud)):
                wijzig_titel([x["agenda"], x["id"]], hoe)


def _tekst(v, lengte, verplicht=None):
    t = re.sub(r"\s+", " ", str(v or "")).strip()[:lengte]
    if verplicht and not t:
        raise ValueError(verplicht)
    return t


def _dag(v, verplicht=None):
    if not v and not verplicht:
        return None
    try:
        return date.fromisoformat(v).isoformat()
    except (TypeError, ValueError):
        raise ValueError(verplicht or "Vul een geldige datum in.") from None


def _tijd(v):
    if v and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(v)):
        raise ValueError("Vul een geldige tijd in.")
    return v or None


def _ref(v, wie):
    if not v:
        return None
    if not (isinstance(v, list) and len(v) == 2 and all(isinstance(x, str) for x in v)):
        raise ValueError("Deze afspraak klopt niet.")
    return [(a := lees_afspraak(v, wie))["agenda"], a["id"]]


def _persoon(v):
    if v and v not in PERSONEN:
        raise ValueError("Kies wie het doet.")
    return v or None


def tel(t, erbij):
    """Houdt bij wat jullie het vaakst bij een afspraak zetten. Uit een privéagenda telt niet mee, want deze lijst ziet iedereen."""
    if not t["afspraak"] or t["soort"] not in NODIG or t["afspraak"][0] not in {a["id"] for a in agendas() if not a["van"]}:
        return
    with _lock, con:
        con.execute("INSERT INTO gebruikt VALUES(?,?,?,?) ON CONFLICT(sleutel) DO UPDATE SET n=n+?, wat=excluded.wat, laatst=max(laatst, excluded.laatst)",
                    (t["wat"].lower(), t["wat"], max(erbij, 0), int(time.time()), erbij))
        con.execute("DELETE FROM gebruikt WHERE n<=0")


def veel_gebruikt():
    with _lock:
        eigen = [r["wat"] for r in con.execute("SELECT wat FROM gebruikt ORDER BY n DESC, laatst DESC LIMIT 6")]
    return (eigen + [w for w in BEGIN if w.lower() not in {e.lower() for e in eigen}])[:6]


def taak_maken(b, wie):
    """Nieuwe taak of een wijziging. Voor een ander is het eerst een vraag."""
    oud = lees_taak(b["id"]) if b.get("id") else None
    if oud and b.get("versie") != oud["versie"]:
        raise Conflict
    if not oud and con.execute("SELECT COUNT(*) FROM taken").fetchone()[0] >= MAX_TAKEN:
        raise ValueError("Er staan te veel taken in home.")
    soort = b.get("soort") or "taak"
    if soort not in VOORLOOP or (soort in RIJ and not oud):
        raise ValueError("Deze taak klopt niet.")
    ref = oud["afspraak"] if oud else _ref(b.get("afspraak"), wie)
    op = _dag(b.get("op"))
    if not oud and not op and ref:  # hoort bij een afspraak: klaar op de dag ervoor
        op = max(vandaag(), (date.fromisoformat(lees_afspraak(ref, wie)["op"]) - timedelta(days=1)).isoformat())
    voor = _persoon(b.get("wie"))
    t = {**(oud or {"id": "t" + secrets.token_hex(9), "door": wie, "status": "open", "soort": soort, "afspraak": ref, "google": None, "bron": "app", "klaarOp": None}),
         "wat": _tekst(b.get("wat"), 120, "Vul in wat er moet gebeuren."), "wie": voor, "op": op, "tijd": _tijd(b.get("tijd")) if op else None,
         "notitie": _tekst(b.get("notitie"), 120), "herinner": b.get("herinner") is not False}
    if oud and oud["soort"] in RIJ:
        raise ValueError("Pas hiervoor de afspraak zelf aan.")
    if not oud or oud["wie"] != voor:
        t["status"], t["door"] = "gevraagd" if voor and voor != wie else "open", wie
    in_agenda = b.get("inAgenda") and t["soort"] != "oefenen"  # oefenen staat alleen in home
    if in_agenda and not op:
        raise ValueError("Kies een dag, anders kan het niet in de agenda.")
    if t["google"] and not in_agenda:
        uit_google_weg(t["google"])
        t["google"] = None
    elif in_agenda:
        if not gezinsagenda():
            raise GoogleFout("De gezinsagenda is nog niet gekoppeld. Dat doe je bij Meer.")
        taak_naar_google(t, gezinsagenda())
    t["volgende"] = eerste(t)
    schrijf_taak(t)
    if not oud:
        tel(t, 1)
    _wek.set()
    return t["id"]


def kan_jij(b, wie):
    """'Kan jij?' bij een afspraak. De ander zegt ja of nee; pas bij ja verandert de afspraak."""
    ander, wat = _persoon(b.get("wie")), b.get("wat") or "doen"
    alle = bool(b.get("alle")) and wat in RIJ
    if not ander or ander == wie:
        raise ValueError("Kies aan wie je het vraagt.")
    if wat not in (*RIJ, "oefenen", "kopen"):
        raise ValueError("Kies wat je vraagt.")
    a = lees_afspraak(_ref(b.get("afspraak"), wie), wie)
    if a["van"]:
        raise ValueError("Dit kan alleen bij een afspraak in de gezinsagenda.")
    if a["op"] < vandaag():
        raise ValueError("Deze afspraak is al geweest.")
    ref, alle = [a["agenda"], a["id"]], alle and bool(a["reeks"])
    with _lock:
        for t in lees_taken():
            if t["afspraak"] == ref and t["soort"] == wat and t["wie"] == ander and (t["status"] == "gevraagd" or t["status"] == "open" and not alle):
                raise ValueError(f"{PERSONEN[ander]['naam']} {'heeft deze vraag al' if t['status'] == 'gevraagd' else 'doet dit al'}.")
        kop = herken.splits(a["titel"])[0]
        los = {"oefenen": f"Oefenen: {kop}", "kopen": f"Iets kopen voor {kop}"}
        eerder = max(vandaag(), (date.fromisoformat(a["op"]) - timedelta(days=1)).isoformat())
        t = nieuwe_taak(wat=los.get(wat) or rij_wat(a, wat), wie=ander, door=wie, soort=wat, status="gevraagd", afspraak=ref,
                        op=eerder if wat in los else a["op"], tijd=None if wat in los else rij_tijd(wat, a), notitie="Voor alle keren" if alle else _tekst(b.get("notitie"), 120), alle=alle)
    _wek.set()
    return t["id"]


def rit_zetten(ref, wat, naam, wie, alle):
    """Zet in de agenda wie iets doet (naam leeg: niemand), en laat de taken volgen."""
    hoe = (lambda s: herken.met_rit(s, wat, naam)) if naam else (lambda s: herken.zonder_rit(s, wat))
    wijzig_titels(ref, wie, hoe, alle, lambda s: herken.rit(s, wat))


def taken_volgen(ref):
    with _lock:
        taken_bijwerken({ref[0]})


def zelf_doen(b, wie):
    """'Ik doe dit' bij een afspraak: meteen in de titel."""
    wat, alle = b.get("wat") or "doen", bool(b.get("alle"))
    if wat not in RIJ:
        raise ValueError("Kies wat je doet.")
    ref = _ref(b.get("afspraak"), wie)
    a = lees_afspraak(ref, wie)
    if a["van"]:
        raise ValueError("Dit kan alleen bij een afspraak in de gezinsagenda.")
    def mijn():
        return next((t["id"] for t in lees_taken() if t["afspraak"] == ref and t["soort"] == wat and t["wie"] == wie and t["status"] == "open"), None)
    if mijn() and not alle:
        raise ValueError("Dit staat al bij jouw taken.")
    rit_zetten(ref, wat, PERSONEN[wie]["naam"], wie, alle)
    vraag_weg(ref, wat)
    tid = mijn() or nieuwe_taak(wat=rij_wat(a, wat), wie=wie, door=wie, soort=wat, afspraak=ref, op=a["op"], tijd=rij_tijd(wat, a))["id"]
    taken_volgen(ref)
    return tid


def vraag_weg(ref, wat):
    """Een open vraag over brengen of halen vervalt als het al anders geregeld is."""
    for t in lees_taken():
        if wat in ("brengen", "halen") and t["afspraak"] == ref and t["soort"] == wat and t["status"] == "gevraagd":
            wis_taak(t["id"])


def ander_doet(b, wie):
    """Iemand buiten home brengt of haalt, of toch niemand. Er komt geen taak van, het staat alleen in de agenda."""
    wat, naam = b.get("wat"), _tekst(b.get("naam"), 30)
    if wat not in ("brengen", "halen"):
        raise ValueError("Kies brengen of halen.")
    if naam:
        naam = _helper(naam)
    ref = _ref(b.get("afspraak"), wie)
    if lees_afspraak(ref, wie)["van"]:
        raise ValueError("Dit kan alleen bij een afspraak in de gezinsagenda.")
    rit_zetten(ref, wat, naam, wie, bool(b.get("alle")))
    vraag_weg(ref, wat)
    taken_volgen(ref)


def _helper(naam):
    naam = _tekst(re.sub(r"[|,]", " ", str(naam or "")), 30, "Vul een naam in.")
    if naam.lower() in PERSONEN:
        raise ValueError(f"{naam} staat er al bij.")
    return naam


def zet_helper(b, weg=False):
    """De namen onder 'Iemand anders'."""
    with _lock:
        namen, naam = instel("helpers") or [], _helper(b.get("naam"))
        over = [n for n in namen if n.lower() != naam.lower()]
        if not weg and len(over) >= 20:
            raise ValueError("Er staan al 20 namen. Haal er eerst een weg bij Meer.")
        zet_instel("helpers", over if weg else sorted([*over, naam], key=str.lower))


def antwoord(tid, keuze, wie):
    t = lees_taak(tid)
    if t["status"] != "gevraagd" or t["wie"] != wie:
        raise ValueError("Deze vraag is al beantwoord.")
    if keuze == "kijk":
        t["volgende"] = int(time.time()) + 3 * 3600
        schrijf_taak(t)
        return
    if keuze not in ("ja", "nee"):
        raise ValueError("Kies ja of nee.")
    if keuze == "ja" and t["soort"] in RIJ and t["afspraak"]:
        rit_zetten(t["afspraak"], t["soort"], PERSONEN[wie]["naam"], wie, t.get("alle"))
        t = lees_taak(tid)
        for dubbel in lees_taken():  # bij 'alle keren' kan deze keer al van diegene zijn
            if dubbel["id"] != tid and dubbel["status"] == "open" and (dubbel["afspraak"], dubbel["soort"], dubbel["wie"]) == (t["afspraak"], t["soort"], wie):
                wis_taak(dubbel["id"])
    t["status"] = "open" if keuze == "ja" else "nee"
    if keuze == "nee":
        t["neeOp"] = vandaag()
        if t["google"]:  # nog niemand doet het, dus de naam moet eraf
            taak_naar_google({**t, "wie": None})
    t["volgende"] = eerste(t)
    schrijf_taak(t)
    if keuze == "ja" and t["soort"] in RIJ and t["afspraak"]:
        taken_volgen(t["afspraak"])  # wie het eerst zou doen, is er nu vanaf
    if t["door"] in PERSONEN and t["door"] != wie:
        naam = PERSONEN[wie]["naam"]
        meld(t["door"], f"{naam} {'doet het' if keuze == 'ja' else 'kan niet'}", f"{t['wat']}, {wanneer(t)}.", f"antwoord-{tid}")


def taak_klaar(tid, wie, klaar=True, oppas="", alle=False):
    t = lees_taak(tid)
    if t["wie"] and t["wie"] != wie and t["status"] == "gevraagd":
        raise ValueError("Deze taak wacht nog op een antwoord.")
    if klaar and t["soort"] == "oppas" and oppas and t["afspraak"]:
        naam = _tekst(oppas, 60).replace(",", " en")
        wijzig_titels(t["afspraak"], wie, lambda s: herken.erbij(s, f"oppas {naam}"), alle, herken.oppas)
        t = lees_taak(tid)
    t["status"], t["klaarOp"] = ("klaar", vandaag()) if klaar else ("open", None)
    t["wie"] = t["wie"] or wie
    if t["google"]:
        try:
            taak_naar_google(t)
        except GoogleFout as e:  # afvinken mag niet mislukken omdat Google weg is
            print("Afvinken in Google mislukt:", e, flush=True)
    t["volgende"] = eerste(t)
    schrijf_taak(t)


def taak_weg(tid, wie):
    t = lees_taak(tid)
    if t["google"]:
        uit_google_weg(t["google"])
    if t["afspraak"] and t["soort"] in RIJ and t["status"] == "open":
        wijzig_titel(t["afspraak"], lambda s: herken.zonder_rit(s, t["soort"], PERSONEN[t["wie"]]["naam"]))
    wis_taak(tid)
    if t["status"] != "klaar":  # toch niet nodig, of een tikfout
        tel(t, -1)


def verzet(tid, minuten_later):
    t = lees_taak(tid)
    t["volgende"] = int(time.time()) + minuten_later * 60
    schrijf_taak(t)


def oefenblokken(wie=None):
    """Geplande oefenmomenten in de vorm van een afspraak, want ze staan niet in Google."""
    uit = []
    for t in lees_taken():
        if t["soort"] == "oefenen" and t["status"] == "open" and t["op"] and t["tijd"] and wie in (None, t["wie"]):
            eind = op_tijd(t["op"], t["tijd"]) + timedelta(minutes=herken.DUUR)
            uit.append({"agenda": "", "id": t["id"], "titel": t["wat"], "op": t["op"], "tijd": t["tijd"],
                        "eindOp": eind.date().isoformat(), "eind": eind.strftime("%H:%M"), "vervallen": False})
    return uit


def mijn_bezetting(wie):
    """Wat iemand bezet houdt: privéagenda, wat diegene zelf doet in de gezinsagenda, en eigen oefenmomenten."""
    naam = PERSONEN[wie]["naam"]
    return [a for a in lees_afspraken(wie) if a["van"] == wie or herken._heeft(naam, a["titel"])] + oefenblokken(wie)


def oefenplan(ref, wie):
    a = lees_afspraak(ref, wie)
    kind = a["wie"]
    bezig = mijn_bezetting(wie) + [x for x in lees_afspraken(wie) if not x["van"] and set(x["wie"]) & set(kind) and x["tijd"] != "08:00"] + oefenblokken()
    return herken.oefenplan(a["op"], nu(), bezig)


def oefenen_plannen(b, wie):
    ref = _ref(b.get("afspraak"), wie)
    a = lees_afspraak(ref, wie)
    momenten = b.get("momenten")
    if not isinstance(momenten, list) or not 0 < len(momenten) <= 6:
        raise ValueError("Kies minstens één moment.")
    momenten = sorted((_dag(m.get("op"), "Kies een dag."), _tijd(m.get("tijd")) or "18:45") for m in momenten)
    if momenten[-1][0] > a["op"] or momenten[0][0] < vandaag():
        raise ValueError("Kies dagen tussen vandaag en de toets.")
    kind, vak = " en ".join(a["wie"]), herken.vak(a["titel"], KIND_NAMEN)
    for i, (op, tijd) in enumerate(momenten, 1):
        nieuwe_taak(wat=f"Oefenen met {kind}" if kind else "Oefenen", wie=wie, door=wie, op=op, tijd=tijd, soort="oefenen",
                    afspraak=ref, notitie=f"{vak} {i} van {len(momenten)}")


# ---------------------------------------------------------------- afspraken wijzigen
def reeks_van(ref):
    """De reeks waar een afspraak bij hoort: (gegevens van Google, eerste keer in de vorm van home)."""
    e = google().haal(*ref)
    if e.get("recurringEventId"):
        e = google().haal(ref[0], e["recurringEventId"])
    if not e.get("recurrence"):
        raise ValueError("Deze afspraak herhaalt zich niet meer.")
    return e, herken.uit_google(e, ref[0])


def reeks_info(ref):
    e, eerste_keer = reeks_van(ref)
    return herken.lees_herhaling(e["recurrence"], eerste_keer["op"])


def _oorsprong(a):
    return a["normaal"][0] if a["normaal"] else a["op"]


def wijzig_reeks(cal, rid, body, schuif=0):
    """Wijzigt een hele reeks en haalt de losse keren opnieuw op. Die krijgen bij Google een ander id; taken verhuizen mee."""
    with _google_lock:
        with _lock:
            oud = {a["id"]: _oorsprong(a) for a in lees_afspraken() if a["agenda"] == cal and rid in (a["id"], a["reeks"])}
        google().wijzig(cal, rid, body)
        _archief.pop(cal, None)
        afspraken = haal_agenda(cal)
        nieuw = {_oorsprong(a): a["id"] for a in afspraken if rid in (a["id"], a["reeks"])}
        with _lock:
            bewaar_agenda(cal, afspraken)
            for t in lees_taken():
                if t["afspraak"] and t["afspraak"][0] == cal and t["afspraak"][1] in oud:
                    dag = (date.fromisoformat(oud[t["afspraak"][1]]) + timedelta(days=schuif)).isoformat()
                    if nieuw.get(dag, t["afspraak"][1]) != t["afspraak"][1]:
                        schrijf_taak({**t, "afspraak": [cal, nieuw[dag]]})
            taken_bijwerken({cal})


def afspraak_bewaren(b, wie):
    """Nieuwe of gewijzigde afspraak. Bij een reeks: alleen deze keer, of met 'alle' elke keer."""
    titel = _tekst(b.get("titel"), 200, "Vul in wat de afspraak is.")
    op, tijd, eind = _dag(b.get("op"), "Kies een dag."), _tijd(b.get("tijd")), _tijd(b.get("eind"))
    herhaal, tot = b.get("herhaal") or None, _dag(b.get("tot"))
    if herhaal and herhaal != "anders" and herhaal not in herken.HERHAAL:
        raise ValueError("Kies hoe vaak de afspraak terugkomt.")
    if herhaal and tot and tot < op:
        raise ValueError("De laatste keer ligt voor de eerste.")
    if not b.get("afspraak"):
        cal = gezinsagenda()
        if not cal:
            raise GoogleFout("De gezinsagenda is nog niet gekoppeld. Dat doe je bij Meer.")
        body = zonder_leeg({"summary": titel, **tijd_voor_google(op, tijd, eind)})
        if herhaal:
            body["recurrence"] = herken.herhaling(herhaal, tot, tijd)
        with _google_lock:
            e = google().maak(cal, body)
            if not herhaal:
                bewaar_afspraak(cal, e)
        if herhaal:
            _archief.pop(cal, None)
            sync()  # de losse keren komen van Google
        else:
            with _lock:
                taken_bijwerken({cal})
        return {"afspraak": [cal, e["id"]]}
    ref = _ref(b["afspraak"], wie)
    oud = lees_afspraak(ref, wie)
    body = {"summary": titel} if titel != oud["titel"] else {}
    anders = (op, tijd, eind) != (oud["op"], oud["tijd"], oud["eind"])
    verschil = (date.fromisoformat(op) - date.fromisoformat(oud["op"])).days

    def tijden(a):  # meerdaags blijft meerdaags
        begin = date.fromisoformat(a["op"]) + timedelta(days=verschil)
        duur = date.fromisoformat(a["eindOp"]) - date.fromisoformat(a["op"])
        return tijd_voor_google(begin.isoformat(), tijd, eind, (begin + duur).isoformat())

    if oud["reeks"] and b.get("alle"):
        e, eerste_keer = reeks_van(ref)
        regels, nu_zo = e["recurrence"], herken.lees_herhaling(e["recurrence"], eerste_keer["op"])
        if herhaal and herhaal not in ("anders", nu_zo["herhaal"]):
            regels = herken.herhaling(herhaal, tot, tijd)
        else:
            if verschil:
                regels = herken.andere_dag(regels, oud["op"], op)
            if tot != nu_zo["tot"] or tot and anders:
                regels = herken.met_einde(regels, tot, tijd)
        if anders or regels != e["recurrence"]:
            body |= {**(tijden(eerste_keer) if anders else {}), "recurrence": regels}
        if body:
            wijzig_reeks(ref[0], oud["reeks"], body, verschil)
    elif herhaal and not oud["reeks"]:  # een losse afspraak gaat zich herhalen
        wijzig_reeks(ref[0], ref[1], {**body, **tijden(oud), "recurrence": herken.herhaling(herhaal, tot, tijd)}, verschil)
    else:
        if anders:
            body |= tijden(oud)
        if body:
            with _google_lock:
                bewaar_afspraak(ref[0], google().wijzig(*ref, body))
            with _lock:
                taken_bijwerken({ref[0]})
    return {"afspraak": ref}


def afspraak_weg(b, wie):
    """Haalt een afspraak weg, of met 'volgende' ook alle keren daarna. Geeft terug wat nodig is om het te herstellen."""
    ref = _ref(b.get("afspraak"), wie)
    a = lees_afspraak(ref, wie)
    if not (a["reeks"] and b.get("volgende")):
        uit_google_weg(ref)
        with _lock:
            taken_bijwerken({ref[0]})
        return {"afspraak": ref}
    e, eerste_keer = reeks_van(ref)
    if _oorsprong(a) <= eerste_keer["op"]:
        uit_google_weg([ref[0], e["id"]])
        sync()
        return {"afspraak": [ref[0], e["id"]]}
    tot = (date.fromisoformat(_oorsprong(a)) - timedelta(days=1)).isoformat()
    wijzig_reeks(ref[0], e["id"], {"recurrence": herken.met_einde(e["recurrence"], tot, eerste_keer["tijd"])})
    return {"afspraak": [ref[0], e["id"]], "herhaling": e["recurrence"]}


def afspraak_terug(b, wie):
    """Zet terug wat net is weggehaald."""
    ref, regels = b.get("afspraak"), b.get("herhaling")
    if not (isinstance(ref, list) and len(ref) == 2 and mag_zien(ref[0], wie)):
        raise ValueError("Deze afspraak klopt niet.")
    if regels is not None:
        if not (isinstance(regels, list) and regels and all(re.fullmatch(r"(RRULE|EXRULE|RDATE|EXDATE)[:;][\w=;:,/+-]+", str(r)) for r in regels)):
            raise ValueError("Deze afspraak klopt niet.")
        return wijzig_reeks(ref[0], str(ref[1]), {"recurrence": regels})
    with _google_lock:
        e = google().wijzig(ref[0], str(ref[1]), {"status": "confirmed"})
        if not e.get("recurrence"):
            bewaar_afspraak(ref[0], e)
    if e.get("recurrence"):
        _archief.pop(ref[0], None)
        sync()


# ---------------------------------------------------------------- meldingen via de Home Assistant-app
def ha(pad, body):
    req = urllib.request.Request(f"{HA_API}/{pad}", method="POST", data=json.dumps(body).encode(),
                                 headers={"Authorization": f"Bearer {os.environ.get('SUPERVISOR_TOKEN', '')}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20):
        pass


def meld(wie, titel, tekst, merk, knoppen=(), soort="", ref="", scherm=""):
    """knoppen: [(keuze, tekst)]. Het antwoord komt terug als HOME_<code>_<keuze>. Geeft False als het niet lukte."""
    dienst = PERSONEN[wie]["melding"]
    if not re.fullmatch(r"\w+", dienst):
        return False
    code = secrets.token_hex(8)
    data = {"tag": f"home-{merk}", "group": "home", "push": {"interruption-level": "time-sensitive"}}
    if knoppen:
        data["actions"] = [{"action": f"HOME_{code}_{k}", "title": t} for k, t in knoppen]
        with _lock, con:
            con.execute("INSERT INTO knoppen VALUES(?,?,?,?,?)", (code, wie, soort, ref, int(time.time())))
    if ADRES:
        data["url"] = f"{ADRES}/app/{'#' + scherm if scherm else ''}"
    try:
        ha(f"services/notify/{dienst}", {"title": titel, "message": tekst, "data": data})
        return True
    except OSError as e:
        print("Melding versturen mislukt:", e, flush=True)
        return False


def wanneer(t):
    if not t["op"]:
        return "geen datum"
    nog = (date.fromisoformat(t["op"]) - nu().date()).days
    d = date.fromisoformat(t["op"])
    dag = {0: "vandaag", 1: "morgen", -1: "gisteren"}.get(nog) or (herken.DAGEN[d.weekday()] + ("" if 0 < nog < 7 else f" {d.day}-{d.month}"))
    return f"{dag} {t['tijd']}" if t["tijd"] else dag


def stil(wie, t):
    v = voorkeur(wie)
    n, van, tot = t.strftime("%H:%M"), v["stilVan"], v["stilTot"]
    return (n >= van or n < tot) if van > tot else van <= n < tot


def meld_taak(t):
    wie, knoppen = t["wie"], [("klaar", "Gedaan"), ("uur", "Over een uur"), ("morgen", "Morgen weer")]
    if t["status"] == "gevraagd":
        door = PERSONEN[t["door"]]["naam"] if t["door"] in PERSONEN else "home"
        return meld(wie, f"{door}: kan jij?", f"{t['wat']}, {wanneer(t)}." + (f" {t['notitie']}" if t["notitie"] else ""), t["id"],
                    [("ja", "Ja"), ("nee", "Nee"), ("kijk", "Ik kijk even")], "taak", t["id"], "overzicht")
    bij = f"{t['notitie']}, {wanneer(t)}" if t["notitie"] else wanneer(t)
    if t["soort"] in RIJ:
        return meld(wie, t["wat"], bij[0].upper() + bij[1:] + ".", t["id"], (), scherm="taken")
    kop = f"Nu: {t['wat']}" if t["tijd"] and t["op"] == vandaag() else t["wat"]
    return meld(wie, kop, bij[0].upper() + bij[1:] + ".", t["id"], knoppen, "taak", t["id"], "taken")


def eens(sleutel, stuur):
    """Stuurt één keer per sleutel, en opnieuw na 'Over een uur'."""
    with _lock:
        r = con.execute("SELECT later FROM gestuurd WHERE sleutel=?", (sleutel,)).fetchone()
    if r and not (r["later"] and r["later"] <= time.time()):
        return
    if stuur():
        with _lock, con:
            con.execute("INSERT OR REPLACE INTO gestuurd VALUES(?,?,NULL)", (sleutel, int(time.time())))


def afwijkend(op, wie):
    return [a for a in lees_afspraken(wie) if a["anders"] and a["op"] == op]


def toetsen(wie):
    """Toetsen binnen twee weken waar nog niets voor gepland of besloten is."""
    tot = (nu().date() + timedelta(days=14)).isoformat()
    with _lock:
        weg = {tuple(r) for r in con.execute("SELECT agenda, id FROM overgeslagen WHERE soort='oefenen'")}
    gepland = {tuple(t["afspraak"]) for t in lees_taken() if t["soort"] == "oefenen" and t["afspraak"]}
    return [a for a in lees_afspraken(wie) if a["soort"] == "toets" and not a["vervallen"] and vandaag() < a["op"] <= tot
            and (a["agenda"], a["id"]) not in weg | gepland]


def bewaak():
    """Eén ronde: stuurt wat nu aan de beurt is."""
    t0 = nu()
    for t in lees_taken():
        if not t["volgende"] or t["volgende"] > time.time() or t["wie"] not in PERSONEN:
            continue
        if stil(t["wie"], t0) and t["soort"] not in RIJ or t["status"] == "gevraagd" and stil(t["wie"], t0):
            continue
        if t["soort"] in RIJ and t["status"] == "open" and op_tijd(t["op"], t["tijd"]) < t0 or meld_taak(t):
            with _lock:
                try:
                    vers = lees_taak(t["id"])
                except ValueError:
                    continue
                if vers["versie"] == t["versie"]:  # intussen kan er geantwoord zijn
                    schrijf_taak({**vers, "volgende": daarna(vers)})
    morgen = (t0.date() + timedelta(days=1)).isoformat()
    for wie in PERSONEN:
        v = voorkeur(wie)
        if stil(wie, t0) or t0.strftime("%H:%M") < v["avond"]:
            continue
        lijst = afwijkend(morgen, wie) if v["anders"] else []
        if lijst:
            tekst = ". ".join(a["titel"] + (f" ({a['reden'].lower()})" if a["reden"] else f" {a['tijd']}" if a["tijd"] and a["tijd"] != "08:00" else "") for a in lijst)
            sleutel = f"anders:{wie}:{morgen}"
            eens(sleutel, lambda: meld(wie, "Morgen anders dan normaal", tekst + ".", "anders", [("gezien", "Gezien"), ("uur", "Over een uur")], "eens", sleutel, "overzicht"))
        if v["huiswerk"]:
            werk = [a["titel"] for a in lees_afspraken(wie) if a["soort"] == "huiswerk" and a["op"] == morgen and not a["vervallen"]]
            if werk:
                eens(f"huiswerk:{wie}:{morgen}", lambda: meld(wie, "Huiswerk voor morgen", ". ".join(werk) + ".", "huiswerk"))
        for a in toetsen(wie) if v["toets"] else ():
            nog = (date.fromisoformat(a["op"]) - t0.date()).days
            merk = hashlib.sha1(f"{a['agenda']}|{a['id']}".encode()).hexdigest()[:12]
            eens(f"toets:{wie}:{merk}:{t0.date().toordinal() // 2}",
                 lambda: meld(wie, herken.splits(a["titel"])[0], f"{'Morgen' if nog == 1 else f'Over {nog} dagen'}. Er staat nog geen oefenmoment. Tik om te plannen.",
                              f"toets-{merk}", scherm="overzicht"))


def knop(actie):
    """Een tik op een knop in een melding."""
    m = re.fullmatch(r"HOME_([0-9a-f]{16})_([a-z]+)", str(actie))
    if not m:
        return
    with _lock:
        r = con.execute("SELECT * FROM knoppen WHERE code=?", (m[1],)).fetchone()
    if not r or r["wie"] not in PERSONEN:
        return
    wie, keuze, ref = r["wie"], m[2], r["ref"]
    try:
        if r["soort"] == "eens":
            if keuze == "uur":
                with _lock, con:
                    con.execute("UPDATE gestuurd SET later=? WHERE sleutel=?", (int(time.time()) + 3600, ref))
        elif keuze in ("ja", "nee", "kijk"):
            antwoord(ref, keuze, wie)
        elif keuze == "klaar":
            taak_klaar(ref, wie)
        elif keuze == "uur":
            verzet(ref, 60)
        elif keuze == "morgen":
            t = lees_taak(ref)
            schrijf_taak({**t, "volgende": avond_vanaf((nu().date() + timedelta(days=1)).isoformat(), wie)})
    except ValueError as e:
        meld(wie, "Dat lukte niet", str(e), f"fout-{ref}")


def luister():
    """Vangt de knoppen in meldingen op, via de websocket van Home Assistant."""
    while True:
        try:
            with connect(HA_WS, max_size=None, open_timeout=20) as ws:
                ws.recv()
                ws.send(json.dumps({"type": "auth", "access_token": os.environ.get("SUPERVISOR_TOKEN", "")}))
                if json.loads(ws.recv())["type"] != "auth_ok":
                    raise RuntimeError("Home Assistant weigert de verbinding")
                ws.send(json.dumps({"id": 1, "type": "subscribe_events", "event_type": "mobile_app_notification_action"}))
                for bericht in ws:
                    b = json.loads(bericht)
                    if b.get("type") == "event":
                        try:
                            knop(b["event"]["data"].get("action"))
                        except Exception as e:
                            print("Knop verwerken mislukt:", type(e).__name__, e, flush=True)
        except Exception as e:
            print("Verbinding met Home Assistant weg:", e, flush=True)
        time.sleep(10)


def onderhoud():
    doel = os.path.join(BACKUP_DIR, f"dag-{vandaag()}.db")
    if os.path.exists(doel):
        return
    maak_backup(doel, con)
    ruim_op("dag-", BEWAAR_DAGEN)
    grens = (nu().date() - timedelta(days=BEWAAR_KLAAR)).isoformat()
    komt = {(a["agenda"], a["id"]) for a in lees_afspraken() if a["eindOp"] >= vandaag()}  # daar moet 'geregeld' bij blijven staan
    for t in lees_taken():
        if t["status"] in ("klaar", "nee") and tuple(t["afspraak"] or ()) not in komt and (t.get("klaarOp") or t.get("neeOp") or vandaag()) < grens:
            wis_taak(t["id"])
    with _lock, con:
        con.execute("DELETE FROM knoppen WHERE t<?", (int(time.time()) - 30 * 86400,))
        con.execute("DELETE FROM gestuurd WHERE t<?", (int(time.time()) - 30 * 86400,))


def achtergrond():
    laatst = 0
    while True:
        taken = [("Back-up", onderhoud), ("Meldingen", bewaak)]
        if time.time() - laatst >= SYNC_ELKE:
            laatst = time.time()
            taken.insert(0, ("Google", sync))
        for wat, werk in taken:
            try:
                werk()
            except Exception as e:  # mag de app nooit laten vallen
                print(f"{wat} mislukt:", type(e).__name__, e, flush=True)
        _wek.wait(TIK)
        _wek.clear()


# ---------------------------------------------------------------- wat het scherm nodig heeft
def alles(wie):
    afspraken = lees_afspraken(wie)
    zichtbaar = {(a["agenda"], a["id"]) for a in afspraken}
    taken = [t for t in lees_taken() if not t["afspraak"] or tuple(t["afspraak"]) in zichtbaar or t["wie"] == wie]
    with _lock:
        weg = {tuple(r) for r in con.execute("SELECT agenda, id, soort FROM overgeslagen")}
    open_toets = {(a["agenda"], a["id"]) for a in toetsen(wie)}
    for a in afspraken:
        a["voorstel"] = []
        a["rit"] = {} if a["van"] else {w: n for w in ("brengen", "halen") if (n := herken.rit(a["titel"], w))}
        ref = (a["agenda"], a["id"])
        if a["op"] < vandaag() or a["vervallen"]:
            continue
        if ref in open_toets:
            a["voorstel"].append("oefenen")
        if a["soort"] == "feestje" and a["wie"] and (*ref, "kopen") not in weg and not any(t["afspraak"] == list(ref) and t["soort"] == "kopen" for t in taken):
            a["voorstel"].append("kopen")
    g = instel("google")
    return {"wie": wie, "vandaag": vandaag(), "app": APP_VERSIE, "bereik": bereik(), "personen": [{"id": i, "naam": p["naam"], "kleur": p["kleur"], "melding": bool(p["melding"])} for i, p in PERSONEN.items()],
            "kinderen": KINDEREN, "afspraken": afspraken, "taken": taken, "voorkeur": voorkeur(wie), "start": instel(f"start:{wie}") or PERSONEN[wie]["start"], "veel": veel_gebruikt(), "helpers": instel("helpers") or [],
            "bezet": {t["id"]: bezet_rond(t, wie) for t in taken if t["wie"] == wie and t["status"] == "gevraagd" and t["op"]},
            "koppeling": {"email": g and g["client_email"], "agendas": agendas(), "sync": instel("sync")}}


def bezet_rond(t, wie):
    """Eigen afspraken op de dag van een vraag, zodat je meteen ziet of het past."""
    return [{"tijd": a["tijd"], "eind": a["eind"], "titel": a["titel"]} for a in mijn_bezetting(wie)
            if a["op"] <= t["op"] <= a["eindOp"] and not a["vervallen"] and [a["agenda"], a["id"]] != t["afspraak"]]


def koppel_sleutel(b):
    global _google
    try:
        s = {k: b[k] for k in ("client_email", "private_key")}
        g = Google(s)
        if not re.fullmatch(r"[\w.-]+@[\w.-]+\.iam\.gserviceaccount\.com", s["client_email"]):
            raise ValueError
        jwt.encode({}, s["private_key"], algorithm="RS256")
    except Exception:
        raise ValueError("Dit is niet het goede bestand. Kies het JSON-bestand dat je bij Google hebt gedownload.") from None
    g.token()  # meteen proberen
    zet_instel("google", s)
    _google = g
    return s["client_email"]


def koppel_agenda(b, wie):
    cal, van = _tekst(b.get("id"), 200, "Plak de agenda-id."), "" if b.get("gezin") else wie
    if any(a["id"] == cal for a in agendas()):
        raise ValueError("Deze agenda is al gekoppeld.")
    with _google_lock:
        naam = google().agenda(cal).get("summary") or cal
    zet_instel("agendas", [*agendas(), {"id": cal, "naam": naam, "van": van}])
    sync()


def zet_voorkeur(b, wie):
    v = {k: _tijd(b.get(k)) or STANDAARD[k] for k in ("avond", "stilVan", "stilTot")}
    zet_instel(f"voorkeur:{wie}", {**v, **{k: b.get(k) is True for k in ("huiswerk", "toets", "anders")}})
    for t in lees_taken():  # de herinneringen verschuiven mee met een andere avondtijd
        if t["wie"] == wie and t["status"] == "open" and t["volgende"] and not t["tijd"]:
            schrijf_taak({**t, "volgende": eerste(t)})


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
APP_VERSIE = hashlib.sha1(INDEX).hexdigest()[:10]
INDEX = INDEX.replace(b'<html ', f'<html data-app="{APP_VERSIE}" '.encode(), 1)  # zo weet de pagina zelf of hij oud is
INDEX_APP = INDEX.replace(b'href="openbaar/', b'href="/openbaar/')  # onder /app/ zit alles achter de login, ook de iconen


class Handler(BaseHTTPRequestHandler):
    server_version = "home"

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
        """Welke persoon dit is, of None als die er niet in mag."""
        if self.client_address[0] == INGRESS_IP:  # de Supervisor zet deze headers zelf en wist wat de browser meestuurt
            uid = self.headers.get("X-Remote-User-Id")
            return next((i for i, p in PERSONEN.items() if uid and p["ha"] == uid), None)
        email = ((self.claims(self.headers.get("Cf-Access-Jwt-Assertion")) or {}).get("email") or "").lower()
        return next((i for i, p in PERSONEN.items() if email and p["email"] == email), None)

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
        if self.client_address[0] != INGRESS_IP and not pad.startswith("/app/") and self.buiten(pad):
            return
        if "/api/" not in pad:
            return self.bestand(pad) if method == "GET" else self.stuur({"fout": "niet gevonden"}, code=404)
        if method != "GET" and not self.zelfde_herkomst():
            return self.stuur({"fout": "Verzoek geweigerd (onbekende herkomst)."}, code=403)
        wie = self.wie()
        if not wie:
            return self.stuur({"fout": "Je hebt geen toegang tot home."}, code=403)
        try:
            uit = self.api(method, pad.split("/api/", 1)[1], wie)
            self.stuur({"fout": "niet gevonden"}, code=404) if uit is False else self.stuur(uit if uit is not None else {"ok": True})
        except Conflict:
            self.stuur({"fout": "Dit is intussen ergens anders aangepast. Je ziet nu de nieuwste versie."}, code=409)
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            eigen = type(e) in (ValueError, GoogleFout)
            if not eigen:
                print("Ongeldig verzoek:", type(e).__name__, e, flush=True)
            self.stuur({"fout": str(e) if eigen else "Ongeldig verzoek."}, code=400)

    def api(self, method, p, wie):
        if method == "GET":
            if p == "alles":
                return alles(wie)
            if p == "oefenplan":
                q = parse_qs(urlparse(self.path).query)
                return {"momenten": oefenplan(_ref([q["agenda"][0], q["id"][0]], wie), wie)}
            if p == "dagen":
                q = parse_qs(urlparse(self.path).query)
                return {"afspraken": dagen_van_google(_dag(q["van"][0], "Kies een dag."), _dag(q["tot"][0], "Kies een dag."), wie)}
            if p == "reeks":
                q = parse_qs(urlparse(self.path).query)
                return reeks_info(_ref([q["agenda"][0], q["id"][0]], wie))
            return False
        b = self.body()
        if method != "POST":
            return False
        if p == "taak":
            return {"id": taak_maken(b, wie)}
        if p == "kanjij":
            return {"id": kan_jij(b, wie)}
        if p == "ikdoedit":
            return {"id": zelf_doen(b, wie)}
        if p == "anderdoet":
            return ander_doet(b, wie)
        if p in ("helper", "helper/weg"):
            return zet_helper(b, p == "helper/weg")
        m = re.fullmatch(r"taak/([at][0-9a-f]{18,20})/(antwoord|klaar|open|weg)", p)
        if m:
            if m[2] == "antwoord":
                return antwoord(m[1], b.get("keuze"), wie)
            if m[2] == "weg":
                return taak_weg(m[1], wie)
            return taak_klaar(m[1], wie, m[2] == "klaar", b.get("oppas") or "", bool(b.get("alle")))
        if p == "oefenen":
            return oefenen_plannen(b, wie)
        if p == "afspraak":
            return afspraak_bewaren(b, wie)
        if p == "afspraak/weg":
            return afspraak_weg(b, wie)
        if p == "afspraak/terug":
            return afspraak_terug(b, wie)
        if p == "overslaan":
            ref = _ref(b.get("afspraak"), wie)
            if b.get("soort") not in ("oefenen", "kopen"):
                raise ValueError("Ongeldig verzoek.")
            with _lock, con:
                con.execute("DELETE FROM overgeslagen WHERE agenda=? AND id=? AND soort=?" if b.get("terug") else "INSERT OR IGNORE INTO overgeslagen VALUES(?,?,?)",
                            (*ref, b["soort"]))
            return None
        if p == "gewoon":
            a = lees_afspraak(_ref(b.get("afspraak"), wie), wie)
            with _lock, con:
                con.execute("INSERT OR REPLACE INTO gewoon VALUES(?,?)", (herken.sleutel(a["titel"]), int(b.get("gewoon") is True)))
            return None
        if p == "voorkeur":
            return zet_voorkeur(b, wie)
        if p == "start":
            if b.get("scherm") not in ("overzicht", "agenda"):
                raise ValueError("Kies het overzicht of de agenda.")
            return zet_instel(f"start:{wie}", b["scherm"])
        if p == "proef":
            if not meld(wie, "Meldingen werken", "Zo hoor je van home als er iets te doen is.", "proef", [("gezien", "Gezien")], "eens", "proef"):
                raise ValueError("De melding kwam niet aan bij Home Assistant. Klopt 'melding' in de instellingen van home?")
            return None
        if p == "google/sleutel":
            return {"email": koppel_sleutel(b)}
        if p == "google/agenda":
            return koppel_agenda(b, wie)
        if p == "google/agenda/weg":
            if not mag_zien(b.get("id"), wie):
                raise ValueError("Deze agenda is niet gekoppeld.")
            zet_instel("agendas", [a for a in agendas() if a["id"] != b["id"]])
            with _lock, con:
                con.execute("DELETE FROM afspraken WHERE agenda=?", (b["id"],))
            return None
        if p == "sync":
            return sync()
        if p == "zoek":
            return {"afspraken": zoek_verder(b.get("q"), wie)}
        return False

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")


if __name__ == "__main__":
    threading.Thread(target=achtergrond, daemon=True).start()
    threading.Thread(target=luister, daemon=True).start()
    print(f"home luistert op poort {PORT}. Cloudflare Access: {'aan' if jwks else 'uit'}.", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
