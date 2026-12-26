"""Leest wat een gezin in de agenda schrijft: voor wie het is, of het een toets is, wie er brengt en wat anders is dan normaal.

Zonder klok, netwerk of database, dus goed te testen. Schrijfwijze: 'Naam onderwerp | bijzonderheden'.
"""
import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Amsterdam")

TOETS = r"toets(?:en|je)?|proefwerk|overhoring|examen|tentamen|spreekbeurt|boekbespreking|dictee"
# wat iemand doet bij een afspraak -> hoe dat achter de streep staat
DOET = {"brengen": "brengt", "halen": "haalt", "erbij": "gaat mee", "doen": "doet"}
VRIJE_TIJDEN = {False: ("18:45", "19:15", "17:00", "16:00"), True: ("10:30", "11:30", "14:00", "16:00", "09:30")}
DUUR = 20
DAGEN = ("maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag")


def splits(titel):
    kop, _, detail = titel.partition("|")
    return kop.strip(), detail.strip()


def sleutel(titel):
    """Waaraan home dezelfde soort afspraak herkent: zonder bijzonderheden, cijfers en hoofdletters."""
    return re.sub(r"[\W\d_]+", " ", splits(titel)[0].lower()).strip()


def _heeft(naam, tekst):
    return re.search(rf"(?<!\w){re.escape(naam)}(?!\w)", tekst, re.I)


def namen_in(titel, namen):
    kop = splits(titel)[0]
    return [n for n in namen if _heeft(n, kop)]


def soort(titel, namen):
    kop = splits(titel)[0].lower()
    if re.search(rf"\b({TOETS})\b", kop):
        return "toets"
    if "huiswerk" in kop:
        return "huiswerk"
    if re.search(r"\b(jarig|verjaardag)\b", kop):
        return "verjaardag"
    if re.search(r"\b(\w*feestje|kinderfeest|partijtje)\b", kop):
        return "feestje"
    if re.search(r"\b(mee|meenemen|inleveren)$", kop):
        return "mee"
    if re.search(r"\S \- \S", kop) and not namen_in(titel, namen):
        return "wedstrijd"  # 'Club - Club (2-1)' uit een sportagenda
    return "afspraak"


def vak(titel, namen):
    """'Naam toets Engels' -> 'Engels'"""
    kop, detail = splits(titel)
    for n in namen_in(titel, namen):
        kop = re.sub(rf"(?<!\w){re.escape(n)}(?!\w)", "", kop, flags=re.I)
    kop = re.sub(rf"\b({TOETS}|voor|van)\b", "", kop, flags=re.I).strip(" -:,")
    return re.sub(r"\s+", " ", kop) or detail or "Toets"


def wie_doet(titel, personen):
    """[(persoon, wat)] uit bijvoorbeeld 'Anna brengt, oma haalt' of 'Anna brengt en haalt'."""
    uit = []
    for p in personen:
        for m in re.finditer(rf"(?<!\w){re.escape(p)}\s+((?:{'|'.join(DOET.values())})(?:\s+en\s+(?:{'|'.join(DOET.values())}))*)(?!\w)", titel, re.I):
            uit += [(p, wat) for wat, woord in DOET.items() if re.search(rf"\b{woord}\b", m[1], re.I) and (p, wat) not in uit]
    return uit


def erbij(titel, stuk):
    kop, detail = splits(titel)
    delen = [d.strip() for d in detail.split(",") if d.strip()]
    return titel if stuk.lower() in (d.lower() for d in delen) else f"{kop} | {', '.join([*delen, stuk])}"


def eraf(titel, stuk):
    kop, detail = splits(titel)
    delen = [d.strip() for d in detail.split(",") if d.strip() and d.strip().lower() != stuk.lower()]
    return f"{kop} | {', '.join(delen)}" if delen else kop


def beoordeel(afspraken, onthouden, namen):
    """Zet bij elke afspraak 'soort', 'wie', 'anders' en 'reden'. onthouden: sleutel -> True (hoort erbij) of False."""
    weken = {}
    for a in afspraken:
        if not a["vervallen"]:
            d = date.fromisoformat(a["op"])
            weken.setdefault((sleutel(a["titel"]), d.weekday()), set()).add(d)
    for a in afspraken:
        k, d = sleutel(a["titel"]), date.fromisoformat(a["op"])
        a["soort"], a["wie"], a["reden"] = soort(a["titel"], namen), namen_in(a["titel"], namen), ""
        buren = [x for x in weken.get((k, d.weekday()), ()) if x != d and abs((x - d).days) <= 28]
        if a["vervallen"]:
            a["anders"], a["reden"] = True, "Gaat deze keer niet door"
        elif a["normaal"]:
            nd, nt = a["normaal"]
            a["anders"], a["reden"] = True, f"Normaal om {nt}" if nd == a["op"] and nt else f"Normaal op {DAGEN[date.fromisoformat(nd).weekday()]}"
        elif a["soort"] == "toets":
            a["anders"] = True
        elif a["soort"] in ("huiswerk", "verjaardag", "wedstrijd"):
            a["anders"] = False
        else:
            a["anders"] = not a["reeks"] and len(buren) < 2
        if k in onthouden and not a["vervallen"] and not a["normaal"]:
            a["anders"] = not onthouden[k]
    return afspraken


def minuten(t):
    return int(t[:2]) * 60 + int(t[3:5])


def bezet(op, afspraken, dagen_eind=1439):
    """[(van, tot)] in minuten op één dag, van afspraken met een tijd."""
    return [(minuten(a["tijd"]), dagen_eind if a["eindOp"] > op else max(minuten(a["eind"] or a["tijd"]), minuten(a["tijd"]) + 15))
            for a in afspraken if a["op"] == op and a["tijd"] and not a["vervallen"]]


def oefenplan(toetsdag, nu, afspraken, keer=3):
    """Hooguit 'keer' vrije momenten vóór de toets, gespreid over de laatste week en het laatst de dag ervoor."""
    toets = date.fromisoformat(toetsdag)
    dagen = []
    for n in range(7, 0, -1):
        d = toets - timedelta(days=n)
        if d < nu.date():
            continue
        vol = bezet(d.isoformat(), afspraken)
        for t in VRIJE_TIJDEN[d.weekday() >= 5]:
            m = minuten(t)
            if (d > nu.date() or m > nu.hour * 60 + nu.minute + 30) and all(m + DUUR <= v or m >= e for v, e in vol):
                dagen.append({"op": d.isoformat(), "tijd": t})
                break
    if len(dagen) <= keer:
        return dagen
    return [dagen[round(i * (len(dagen) - 1) / (keer - 1))] for i in range(keer)]


def uit_google(e, agenda):
    """Eén afspraak van Google in de vorm die home gebruikt. None als er niets aan te lezen valt."""
    start = e.get("start") or e.get("originalStartTime")
    if not start:
        return None

    def lees(x):
        if x.get("dateTime"):
            t = datetime.fromisoformat(x["dateTime"].replace("Z", "+00:00")).astimezone(TZ)
            return t.date().isoformat(), t.strftime("%H:%M")
        return x["date"], None

    op, tijd = lees(start)
    eind_op, eind = lees(e["end"]) if e.get("end") else (op, None)
    if not tijd and eind_op > op:  # bij Google telt de einddag van een hele dag niet mee
        eind_op = (date.fromisoformat(eind_op) - timedelta(days=1)).isoformat()
    normaal = lees(e["originalStartTime"]) if e.get("originalStartTime") else None
    return {"agenda": agenda, "id": e["id"], "titel": (e.get("summary") or "").strip(), "op": op, "tijd": tijd, "eindOp": eind_op, "eind": eind,
            "reeks": e.get("recurringEventId"), "normaal": normaal if normaal and normaal != (op, tijd) else None,
            "vervallen": e.get("status") == "cancelled", "plek": (e.get("location") or "")[:200],
            "home": ((e.get("extendedProperties") or {}).get("private") or {}).get("home")}

