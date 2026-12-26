"""Google Agenda via een serviceaccount. Die ziet alleen de agenda's die met zijn e-mailadres gedeeld zijn."""
import json
import os
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import quote, urlencode

import jwt

API = os.environ.get("HOME_GOOGLE_API", "https://www.googleapis.com/calendar/v3")
TOKEN = os.environ.get("HOME_GOOGLE_TOKEN", "https://oauth2.googleapis.com/token")
SCOPE = "https://www.googleapis.com/auth/calendar"


class GoogleFout(ValueError):
    def __init__(self, tekst, code=0):
        super().__init__(tekst)
        self.code = code


class Google:
    def __init__(self, sleutel):
        """sleutel is de inhoud van het JSON-bestand van Google. Alleen adres en sleutel tellen; adressen uit het bestand niet."""
        self.email, self._prive = sleutel["client_email"], sleutel["private_key"]
        self._token, self._tot, self._lock = None, 0, threading.Lock()

    def _open(self, req):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            ruw = e.read()[:300]
            print("Google antwoordt", e.code, ruw, flush=True)
            uitleg = {401: "Google accepteert de sleutel niet.", 403: "Google geeft geen toegang. Mag home deze agenda wijzigen?",
                      404: "Google kent deze agenda of afspraak niet. Is hij gedeeld met home?", 410: "Deze afspraak is al weg."}
            raise GoogleFout(uitleg.get(e.code, "Google Agenda gaf een fout. Probeer het zo nog eens."), e.code) from None
        except (OSError, ValueError):
            raise GoogleFout("Google Agenda is nu niet bereikbaar. Er is niets veranderd.") from None

    def token(self):
        with self._lock:
            nu = int(time.time())
            if self._tot < nu + 60:
                bewijs = jwt.encode({"iss": self.email, "scope": SCOPE, "aud": "https://oauth2.googleapis.com/token", "iat": nu, "exp": nu + 3600},
                                    self._prive, algorithm="RS256")
                b = self._open(urllib.request.Request(TOKEN, data=urlencode(
                    {"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": bewijs}).encode()))
                self._token, self._tot = b["access_token"], nu + int(b.get("expires_in", 3600))
            return self._token

    def vraag(self, methode, pad, body=None, **params):
        url = f"{API}/calendars/{pad}" + (f"?{urlencode(params)}" if params else "")
        return self._open(urllib.request.Request(url, method=methode, data=None if body is None else json.dumps(body).encode(),
                                                 headers={"Authorization": f"Bearer {self.token()}", "Content-Type": "application/json"}))

    def agenda(self, cal):
        return self.vraag("GET", quote(cal, safe=""))

    def lijst(self, cal, van, tot):
        """Alle afspraken, herhalingen uitgeschreven. Met vervallen, zodat een training die uitvalt opvalt."""
        uit, blad = [], None
        while True:
            b = self.vraag("GET", f"{quote(cal, safe='')}/events", singleEvents="true", showDeleted="true", maxResults=2500,
                           timeMin=van, timeMax=tot, **({"pageToken": blad} if blad else {}))
            uit += b.get("items", [])
            blad = b.get("nextPageToken")
            if not blad:
                return uit

    def haal(self, cal, eid):
        return self.vraag("GET", f"{quote(cal, safe='')}/events/{quote(eid, safe='')}")

    def maak(self, cal, body):
        return self.vraag("POST", f"{quote(cal, safe='')}/events", body)

    def wijzig(self, cal, eid, body):
        return self.vraag("PATCH", f"{quote(cal, safe='')}/events/{quote(eid, safe='')}", body)

    def weg(self, cal, eid):
        self.vraag("DELETE", f"{quote(cal, safe='')}/events/{quote(eid, safe='')}")
