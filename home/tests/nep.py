"""Nagemaakte Google Agenda en Home Assistant voor de tests. Alles is verzonnen."""
import json
import threading
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse
from zoneinfo import ZoneInfo

from websockets.exceptions import ConnectionClosed
from websockets.sync.server import serve

TZ = ZoneInfo("Europe/Amsterdam")


def losse_keren(e):
    """Schrijft een wekelijkse reeks uit, zoals Google doet: elke keer krijgt een id met de begintijd erin."""
    if not e.get("recurrence"):
        return [e]
    if e["status"] == "cancelled":
        return []
    regel = dict(x.split("=") for x in e["recurrence"][0].removeprefix("RRULE:").split(";"))
    assert regel["FREQ"] == "WEEKLY"
    uit, n = [], 0
    while n < 20:
        def schuif(x):
            if "date" in x:
                return {"date": (date.fromisoformat(x["date"]) + timedelta(weeks=n)).isoformat()}
            t = datetime.fromisoformat(x["dateTime"]).astimezone(TZ).replace(tzinfo=None) + timedelta(weeks=n)
            return {"dateTime": t.replace(tzinfo=TZ).isoformat()}
        begin = schuif(e["start"])
        kern = begin.get("date", "").replace("-", "") or datetime.fromisoformat(begin["dateTime"]).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        if "UNTIL" in regel and kern > regel["UNTIL"]:
            break
        keer = f"{e['id']}_{kern}"
        uit.append({**{k: v for k, v in e.items() if k != "recurrence"}, "id": keer, "recurringEventId": e["id"], "start": begin, "end": schuif(e["end"]), **Google.eigen.get(keer, {})})
        n += int(regel.get("INTERVAL", 1))
    return uit


class Google(BaseHTTPRequestHandler):
    agendas = {}   # id -> {event-id: event}
    eigen = {}     # wat bij een losse keer van een reeks zelf gewijzigd is
    stuk = False
    teller = 0

    def antwoord(self, code, b=None):
        data = json.dumps(b or {}).encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def verwerk(self):
        n = int(self.headers.get("Content-Length") or 0)
        ruw = self.rfile.read(n)
        pad = [unquote(p) for p in urlparse(self.path).path.strip("/").split("/")]
        if pad == ["token"]:
            return self.antwoord(200, {"access_token": "t", "expires_in": 3600})
        if Google.stuk:
            return self.antwoord(503)
        assert self.headers["Authorization"] == "Bearer t"
        cal = self.agendas.get(pad[1])
        if cal is None:
            return self.antwoord(404)
        b = json.loads(ruw or b"{}")
        if len(pad) == 2:
            return self.antwoord(200, {"summary": f"Agenda {pad[1]}"})
        if len(pad) == 3 and self.command == "GET":
            q = {k: v[0][:10] for k, v in parse_qs(urlparse(self.path).query).items()}
            begin = lambda x: next(iter((x.get("start") or x["originalStartTime"]).values()))[:10]
            return self.antwoord(200, {"items": [x for e in cal.values() for x in losse_keren(e) if q["timeMin"] <= begin(x) <= q["timeMax"]]})
        if self.command == "POST":
            Google.teller += 1
            e = {"id": f"nieuw{Google.teller}", "status": "confirmed", **b}
            cal[e["id"]] = e
            return self.antwoord(200, e)
        e = cal.get(pad[3]) or next((x for m in cal.values() for x in losse_keren(m) if x["id"] == pad[3]), None)
        if not e:
            return self.antwoord(404)
        if self.command == "PATCH":
            for k, v in b.items():
                e[k] = {x: y for x, y in {**e.get(k, {}), **v}.items() if y is not None} if isinstance(v, dict) else v
            if e.get("recurringEventId") and "summary" in b and pad[3] not in cal:
                Google.eigen.setdefault(pad[3], {})["summary"] = b["summary"]
        if self.command == "DELETE":
            if e["status"] == "cancelled":
                return self.antwoord(410)
            e["status"] = "cancelled"
        self.antwoord(200, e)

    do_GET = do_POST = do_PATCH = do_DELETE = verwerk

    def log_message(self, *a):
        pass


class HA(BaseHTTPRequestHandler):
    meldingen = []

    def do_POST(self):
        HA.meldingen.append((self.path.rsplit("/", 1)[1], json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
        self.send_response(200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"[]")

    def log_message(self, *a):
        pass


verbonden = []


def socket(ws):
    ws.send('{"type":"auth_required"}')
    ws.recv()
    ws.send('{"type":"auth_ok"}')
    ws.recv()
    verbonden.append(ws)
    try:
        for _ in ws:
            pass
    except ConnectionClosed:
        pass


def druk(actie):
    """Een tik op een knop in een melding."""
    for ws in verbonden:
        ws.send(json.dumps({"id": 1, "type": "event", "event": {"data": {"action": actie}}}))


def start(g=18401, h=18402, w=18403):
    for poort, soort in ((g, Google), (h, HA)):
        threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", poort), soort).serve_forever, daemon=True).start()
    threading.Thread(target=serve(socket, "127.0.0.1", w).serve_forever, daemon=True).start()
    return {"HOME_GOOGLE_API": f"http://127.0.0.1:{g}", "HOME_GOOGLE_TOKEN": f"http://127.0.0.1:{g}/token",
            "HOME_HA_API": f"http://127.0.0.1:{h}", "HOME_HA_WS": f"ws://127.0.0.1:{w}"}


def event(eid, titel, op, van=None, tot=None, **x):
    dag = van is None
    return {"id": eid, "summary": titel, "status": "confirmed", "start": {"date": op} if dag else {"dateTime": f"{op}T{van}:00+01:00"},
            "end": {"date": op} if dag else {"dateTime": f"{op}T{tot or van}:00+01:00"}, **x}
