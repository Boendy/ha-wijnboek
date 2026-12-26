# BCS

Planning, klanten en inkomsten voor een glazenwasser.

## Zo werkt het

- De planning is een vaste ronde van vier weken. Week 1 begon op 12 januari 2026 en komt elke 28 dagen terug (`ANKER` in `reken.js`; niet veranderen, want klanten en beurten verwijzen naar rondenummers).
- Elke klant heeft een vaste week, dag en tijd, en komt elke 4, 8 of 12 weken aan de beurt. De app rekent de planning uit; alleen wat afwijkt of gedaan is wordt bewaard.
- Bij afvinken bewaart de app het bedrag van dat moment. Contant telt meteen als betaald, Tikkie en bank vink je apart af.
- Een klant houdt altijd hetzelfde nummer. Wie al beurten had kan stoppen, maar niet weg.
- Antwoorden bij Vragen veranderen de app niet vanzelf. Ze zijn bedoeld voor de volgende versie.

## Instellingen

| Optie | Uitleg |
|---|---|
| `toegestane_ha_gebruikers` | Id's van Home Assistant-gebruikers die erin mogen |
| `toegestane_emails` | E-mailadressen die via Cloudflare Access erin mogen |
| `cf_team_domain`, `cf_aud` | Van de Access-applicatie. Leeg: toegang van buiten staat uit |
| `telegram` | Entity voor het seintje bij Vragen. Leeg: geen seintjes |

Van buiten is alleen de startpagina op `/` open. De app staat onder `/app/`; zet de Access-applicatie op het pad `app`.

## Gegevens

Alles staat in `/data/bcs.db` op je eigen Home Assistant en is niet versleuteld: wie bij Home Assistant kan, kan erbij. Elke dag een gecontroleerde back-up in `/data/backup` (14 dagen), en een kopie vóór elke update.

Onder Meer > Back-up stel je een versleutelde back-up in die naar Telegram gaat. Het wachtwoord blijft in de browser: de server krijgt alleen een publieke sleutel en kan de back-up dus zelf niet openen. Wachtwoord kwijt betekent dat die back-ups niet meer te openen zijn. Terugzetten kan op dezelfde plek, ook op een nieuwe installatie.

Zet nooit echte klantgegevens in deze repository, die is openbaar.

## Testen

`node bcs/tests/test_reken.js` en `python3 bcs/tests/test_server.py`
