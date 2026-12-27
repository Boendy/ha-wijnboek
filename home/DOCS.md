# home

Gezinsplanner: de gedeelde Google-agenda, taken voor elkaar en herinneringen die terugkomen.

## Zo leest home de agenda

Schrijfwijze: `Naam onderwerp | bijzonderheden`.

| In de agenda | Wat home doet |
|---|---|
| `Fien toets Engels` | Stelt drie keer 20 minuten oefenen voor, op vrije momenten in de week ervoor. Die staan bij de taken in home, niet in Google |
| `Fien hockey \| Tom brengt, oma haalt` | Maakt een taak voor Tom, met een seintje een uur vooraf |
| `Oma tuin \| wie: Tom` | Maakt er een taak van voor Tom |
| `Bo feestje` | Vraagt of er een cadeautje geregeld is |
| `Fien huiswerk`, `Oma jarig`, `Rood - Wit` | Alleen in de agenda |

Het overzicht begint met "Let op": afspraken in de komende twee weken waar nog iets voor moet gebeuren, zoals leren voor een toets of een oppas regelen. Daarna alle afspraken van de komende week. Onder "Komt eraan" staat wat er in de twee weken daarna anders is dan normaal. Gewoon is wat zich herhaalt: een reeks in Google, of dezelfde tekst op dezelfde weekdag in minstens twee andere weken binnen vier weken. De rest is anders dan normaal, net als een reeksafspraak die verplaatst is of uitvalt.

Schoolzaken om 08:00 in de gezinsagenda telt home als "die dag", niet als echte tijd.

home bewaart de agenda van drie maanden terug tot drie maanden vooruit. Weken daarbuiten haalt de weekagenda op bij Google zodra je ernaartoe gaat. Zoeken kijkt van drie maanden terug tot twee jaar vooruit; het verre deel vraagt home pas op als je zoekt en blijft een half uur bewaard.

## Zonder verbinding

Via het adres van buiten bewaart home de app, de laatst opgehaalde afspraken en de taken op het apparaat. Kijken en taken afvinken kan dan; de rest heeft verbinding nodig. Vergrendel het apparaat, want deze kopie is te lezen zonder opnieuw in te loggen. Meldt de server dat iemand geen toegang meer heeft, dan wist home de kopie.

## Instellingen

| Optie | Uitleg |
|---|---|
| `personen` | Wie erin mag: `naam` (zoals in de agenda), `ha_gebruiker` (id), `email` (voor Cloudflare Access) `kleur` (`#rrggbb`) `melding` (`notify.mobile_app_...`) en `start` (`overzicht` of `agenda`: het scherm waarmee home opent, daarna zelf te wijzigen bij Meer). De naam later wijzigen maakt er een andere persoon van |
| `kinderen` | `naam` (zoals in de agenda) en `kleur` (`#rrggbb`) |
| `adres` | Adres van buiten, zodat een melding de app opent |
| `cf_team_domain`, `cf_aud` | Van de Access-applicatie. Leeg: toegang van buiten staat uit |

Van buiten is alleen de startpagina op `/` open. De app staat onder `/app/`; zet de Access-applicatie op het pad `app`.

## Google koppelen

home gebruikt een serviceaccount: een eigen adres bij Google dat alleen de agenda's ziet die je ermee deelt.

1. Maak op console.cloud.google.com een project en zet de Google Calendar API aan.
2. Maak bij IAM en beheer > Serviceaccounts een account `home`, zonder rollen.
3. Maak daar bij Sleutels een nieuwe JSON-sleutel. Die wordt gedownload.
4. Kies dat bestand in home bij Meer, en volg daar de stappen om een agenda te delen.
5. Verwijder het bestand van je computer.

De sleutel is een wachtwoord: niet mailen of in een chat plakken. Ingetrokken is hij door hem in de Google Cloud-console te verwijderen.

## Gegevens

Alles staat in `/data/home.db` op je eigen Home Assistant, ook de Google-sleutel en een kopie van de agenda, en is niet versleuteld: wie bij Home Assistant of een back-up daarvan kan, kan erbij. Elke dag een kopie in `/data/backup` (14 dagen) en één vóór elke update. Een privéagenda is in de app alleen zichtbaar voor wie hem koppelde.

Zet nooit echte namen of afspraken in deze repository, die is openbaar.

## Testen

`python3 home/tests/test_herken.py` en `python3 home/tests/test_server.py`
