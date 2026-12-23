# Poen

Inkomen, vaste lasten, jaarlasten en sparen in één overzicht, met contracten en spaarpotjes.
De app bevat zelf geen gegevens: alles staat in `/data` op je eigen Home Assistant.

## Instellingen

| Optie | Uitleg |
|---|---|
| `toegestane_ha_gebruikers` | Gebruikers-id's uit Home Assistant (Instellingen → Personen → Gebruikers) die de app via de zijbalk mogen openen. |
| `toegestane_emails` | E-mailadressen die via Cloudflare Access bij het thuisboekje mogen. Zet hier nooit een familielid in dat een eigen boekje moet krijgen. |
| `cf_team_domain` | Cloudflare Zero Trust-teamdomein, bijv. `naam.cloudflareaccess.com`. |
| `cf_aud` | De *Application Audience (AUD) tag* van de Access-applicatie voor dit adres. |
| `familie_toegang` | Aan: iedereen die Cloudflare Access doorlaat en niet in `toegestane_emails` staat, krijgt een eigen versleuteld boekje. Uit: die mensen worden geweigerd. |
| `telegram` | Notify-entiteit voor contractmeldingen en feedback. Leeg = geen meldingen. |

Wie niet in een van de lijsten staat, wordt geweigerd, tenzij `familie_toegang` aan staat en Cloudflare Access de persoon heeft toegelaten.

## Twee soorten boekjes

| | Thuisboekje | Familieboekje |
|---|---|---|
| Voor wie | `toegestane_ha_gebruikers` en `toegestane_emails` | Ieder ander die Access toelaat |
| Opslag | Leesbaar voor de server | Versleuteld op het eigen apparaat (AES-256-GCM) |
| Telegram-melding | Ja | Nee, een contract dat afloopt staat alleen in de app |

Een familieboekje gaat open met een geheime code. Die code en de herstelcode verlaten het apparaat nooit.
De server bewaart alleen onleesbare gegevens.

**Wat de beheerder wel ziet:** e-mailadres, aantal posten, potjes, rekeningen en aandelen, en wanneer iets is gewijzigd. Feedback is leesbaar, met het e-mailadres erbij.

**Wat je moet weten:**

- Wie geheime code én herstelcode kwijt is, is de gegevens definitief kwijt. Niemand kan ze terughalen.
- De app komt van de server van de beheerder. Wie de server beheert, zou in theorie een aangepaste versie kunnen plaatsen die de code onderschept. De broncode en alle wijzigingen staan daarom openbaar op GitHub.
- "Posten voor Excel" maakt een gewoon, leesbaar bestand op het eigen apparaat. "Back-up bewaren" is bij een familieboekje versleuteld en gaat alleen open met de geheime code van toen.

## Vermogen en koersen

- Spaargeld vul je zelf in. Elk saldo blijft met datum bewaard, zodat de grafiek klopt.
- Koersen komen van Yahoo Finance: gratis, onofficieel en alleen voor eigen gebruik. Ze kunnen een kwartier achterlopen en de bron kan zonder aankondiging stoppen.
- De browser vraagt de server alleen om koersen van fondsen. Aantallen en bedragen gaan niet mee. De server onthoudt de koers vijf minuten in het geheugen en noteert niet wie erom vroeg.
- Vreemde valuta wordt omgerekend naar euro met de wisselkoers van dezelfde dag.
- Dividend en winst op verkochte aandelen telt de app niet mee.

## Eigen adres via Cloudflare

1. Maak in Zero Trust → Access → Applications een Self-hosted applicatie voor het adres met pad `app` (dus `poen.voorbeeld.nl/app`). Alles buiten `/app/` is een openbare startpagina; de app geeft gegevens alleen onder `/app/`. Voeg een policy *Allow* toe met alleen de e-mailadressen die mogen meedoen, en gebruik One-time PIN als inlogmethode.
2. Vul `cf_team_domain`, `cf_aud` en `toegestane_emails` in, zet `familie_toegang` aan en herstart de app.
3. Voeg daarna in de Cloudflared-app bij *additional_hosts* de hostnaam toe met service `http://<hostnaam-van-deze-app>:8099`.
4. Optioneel: een overzichtspagina met alle apps staat op poort 8098. Voeg daarvoor een tweede hostnaam toe met service `http://<hostnaam-van-deze-app>:8098`, zonder Access. Die poort kent alleen die pagina.

Iemand toevoegen is daarna alleen een e-mailadres in de Access-policy zetten.

## Back-up

- `/data` gaat mee in elke Home Assistant-back-up.
- Elke dag, en bij de eerste start na een update, maakt de app een gecontroleerde kopie in `/data/backup`.
- Elke wijziging staat in het Logboek en is een herstelpunt: zet één onderdeel terug of het hele boekje. Dat kost geen extra kopieën, want het logboek bewaart per wijziging wat er stond.
- Iedereen kan onder Meer zelf een back-up bewaren en terugzetten.
- Kopieën van familieboekjes zijn net zo versleuteld als het origineel. Een gewist familieboekje kan nog in oudere kopieën staan, onleesbaar zonder de code.
