"""Nagemaakte Google Agenda en Home Assistant voor de tests. Alles is verzonnen."""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

from websockets.exceptions import ConnectionClosed
from websockets.sync.server import serve


class Google(BaseHTTPRequestHandler):
    agendas = {}   # id -> {event-id: event}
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
            return self.antwoord(200, {"items": list(cal.values())})
        if self.command == "POST":
            Google.teller += 1
            e = {"id": f"nieuw{Google.teller}", "status": "confirmed", **b}
            cal[e["id"]] = e
            return self.antwoord(200, e)
        e = cal.get(pad[3])
        if not e:
            return self.antwoord(404)
        if self.command == "PATCH":
            for k, v in b.items():
                e[k] = {x: y for x, y in {**e.get(k, {}), **v}.items() if y is not None} if isinstance(v, dict) else v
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
