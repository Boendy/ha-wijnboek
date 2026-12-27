"""Leest wat een gezin in de agenda schrijft: voor wie het is, of het een toets is, wie er brengt en wat anders is dan normaal.

Zonder klok, netwerk of database, dus goed te testen. Schrijfwijze: 'Naam onderwerp | bijzonderheden'.
"""
import re
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Amsterdam")

TOETS = r"toets(?:en|je)?|proefwerk|overhoring|examen|tentamen|spreekbeurt|boekbespreking|dictee"
# wat iemand doet bij een afspraak -> hoe dat achter de streep staat. Bij 'doen' schrijft home 'wie: Naam'; 'Naam doet' leest hij ook
DOET = {"brengen": "brengt", "halen": "haalt", "erbij": "gaat mee", "doen": "doet"}
VRIJE_TIJDEN = {False: ("18:45", "19:15", "17:00", "16:00"), True: ("10:30", "11:30", "14:00", "16:00", "09:30")}
DUUR = 20
DAGEN = ("maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag")


HERHAAL = {"dag": "FREQ=DAILY", "week": "FREQ=WEEKLY", "2weken": "FREQ=WEEKLY;INTERVAL=2", "maand": "FREQ=MONTHLY", "jaar": "FREQ=YEARLY"}
DAGCODE = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")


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


def kinderen_in(titel, namen):
    """Als namen_in, en 'kids' of 'kinderen' betekent allemaal."""
    return list(namen) if re.search(r"\b(kids|kinderen)\b", splits(titel)[0], re.I) else namen_in(titel, namen)


def grote_in(titel, personen):
    """Om welke volwassene het gaat: wie vooraan staat, en anders wie erachter staat (| Naam brengt)."""
    return namen_in(titel, personen) or [n for n in personen if _heeft(n, splits(titel)[1])]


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
        if (p, "doen") not in uit and any("doen" in doet and p.lower() in (n.lower() for n in namen) for _, namen, doet in _delen(titel)):
            uit.append((p, "doen"))
    return uit


def erbij(titel, stuk):
    kop, detail = splits(titel)
    delen = [d.strip() for d in detail.split(",") if d.strip()]
    return titel if stuk.lower() in (d.lower() for d in delen) else f"{kop} | {', '.join([*delen, stuk])}"


_WERK = "|".join(DOET.values())


def _delen(titel):
    """De stukjes achter de streep als (stuk, [naam], [wat]); zonder namen als het niet over brengen, halen enzovoort gaat."""
    for d in (d.strip() for d in splits(titel)[1].split(",")):
        if m := re.fullmatch(r"wie:\s*(.+)", d, re.I):
            yield d, [n.strip() for n in re.split(r"\s+en\s+", m[1])], ["doen"]
        elif m := re.fullmatch(rf"(.+?)\s+((?:{_WERK})(?:\s+en\s+(?:{_WERK}))*)", d, re.I):
            yield d, [m[1]], [w for w, woord in DOET.items() if re.search(rf"\b{woord}\b", m[2], re.I)]
        elif d:
            yield d, [], []


def rit(titel, wat):
    """Wie er brengt of haalt, ook als dat iemand buiten home is."""
    return " en ".join(n for _, namen, doet in _delen(titel) if wat in doet for n in namen) or None


def oppas(titel):
    return next((d.lower() for d, *_ in _delen(titel) if d.lower().startswith("oppas ")), None)


def zonder_rit(titel, wat, naam=None):
    """Haalt 'Naam brengt' weg, van iedereen of alleen van naam. Van 'Naam brengt en haalt' blijft de rest staan."""
    uit = []
    for d, namen, doet in _delen(titel):
        over = [n for n in namen if naam and n.lower() != naam.lower()]
        if wat in doet and len(over) < len(namen):
            rest = [DOET[w] for w in doet if w != wat]
            d = f"wie: {' en '.join(over)}" if over else rest and f"{namen[0]} {' en '.join(rest)}"
        if d:
            uit.append(d)
    kop = splits(titel)[0]
    return f"{kop} | {', '.join(uit)}" if uit else kop


def met_rit(titel, wat, naam):
    """Zet 'Naam brengt' of 'wie: Naam' achter de afspraak. Brengen en halen doet er één, dus die komt in de plaats van een ander."""
    nu = rit(titel, wat)
    if wat == "doen":
        namen = nu.split(" en ") if nu else []
        if naam.lower() not in (n.lower() for n in namen):
            namen.append(naam)
        return erbij(zonder_rit(titel, wat), f"wie: {' en '.join(namen)}")
    if (nu or "").lower() == naam.lower():
        return titel
    return erbij(zonder_rit(titel, wat) if wat in ("brengen", "halen") else titel, f"{naam} {DOET[wat]}")


def beoordeel(afspraken, onthouden, namen):
    """Zet bij elke afspraak 'soort', 'wie', 'anders' en 'reden'. onthouden: sleutel -> True (hoort erbij) of False."""
    weken = {}
    for a in afspraken:
        if not a["vervallen"]:
            d = date.fromisoformat(a["op"])
            weken.setdefault((sleutel(a["titel"]), d.weekday()), set()).add(d)
    for a in afspraken:
        k, d = sleutel(a["titel"]), date.fromisoformat(a["op"])
        a["soort"], a["wie"], a["reden"] = soort(a["titel"], namen), kinderen_in(a["titel"], namen), ""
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


# ---------------------------------------------------------------- herhalen
def _einde(tot, tijd):
    """De laatste dag telt mee. Google wil bij een afspraak met een tijd ook hier een tijd, in UTC."""
    if not tijd:
        return tot.replace("-", "")
    return datetime.combine(date.fromisoformat(tot), datetime.max.time(), TZ).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def herhaling(herhaal, tot, tijd):
    return met_einde([f"RRULE:{HERHAAL[herhaal]}"], tot, tijd)


def met_einde(regels, tot, tijd):
    """Dezelfde herhaling, met een andere laatste dag. Zonder tot gaat hij altijd door."""
    uit = []
    for r in regels:
        if r.startswith("RRULE:"):
            delen = [d for d in r[6:].split(";") if not d.startswith(("UNTIL=", "COUNT="))]
            r = "RRULE:" + ";".join(delen + ([f"UNTIL={_einde(tot, tijd)}"] if tot else []))
        uit.append(r)
    return uit


def lees_herhaling(regels, op):
    """{'herhaal', 'tot'} van een reeks die op dag 'op' begint. 'anders' is een patroon dat home niet zelf kan maken."""
    regel = next((r[6:] for r in regels if r.startswith("RRULE:")), "")
    d = dict(x.split("=", 1) for x in regel.split(";") if "=" in x)
    tot = d.pop("UNTIL", None)
    if tot:
        tot = (datetime.strptime(tot, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc).astimezone(TZ).date() if "T" in tot else datetime.strptime(tot, "%Y%m%d").date()).isoformat()
    d.pop("WKST", None)
    if d.get("INTERVAL") == "1":
        d.pop("INTERVAL")
    if d.get("FREQ") == "WEEKLY" and d.get("BYDAY") == DAGCODE[date.fromisoformat(op).weekday()]:
        d.pop("BYDAY")
    kaal = ";".join(f"{k}={d[k]}" for k in ("FREQ", "INTERVAL") if k in d)
    soort = next((k for k, v in HERHAAL.items() if v == kaal), "anders") if not set(d) - {"FREQ", "INTERVAL"} and len(regels) == 1 else "anders"
    return {"herhaal": soort, "tot": tot}


def andere_dag(regels, van, naar):
    """Verzet een reeks naar een andere weekdag, ook als Google de dag in de regel heeft gezet."""
    oud, nieuw = (DAGCODE[date.fromisoformat(d).weekday()] for d in (van, naar))
    uit = []
    for r in regels:
        m = re.search(r"BYDAY=([^;]+)", r)
        if r.startswith("RRULE:") and ("FREQ=WEEKLY" not in r and re.search(r"BYDAY|BYMONTHDAY|BYSETPOS", r) or m and "FREQ=WEEKLY" in r and oud not in m[1].split(",")):
            raise ValueError("Deze reeks herhaalt zich op een bijzondere manier. Verzet hem in Google Agenda.")
        if m and oud != nieuw:
            dagen = {nieuw if x == oud else x for x in m[1].split(",")}
            r = r.replace(m[0], "BYDAY=" + ",".join(x for x in DAGCODE if x in dagen))
        uit.append(r)
    return uit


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

