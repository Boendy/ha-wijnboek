# Huishoudboekje

Inkomen, vaste lasten, jaarlasten en sparen in één overzicht, met contracten en spaarpotjes.
De app bevat zelf geen gegevens: alles staat in `/data` op je eigen Home Assistant.

## Instellingen

| Optie | Uitleg |
|---|---|
| `toegestane_ha_gebruikers` | Gebruikers-id's uit Home Assistant (Instellingen → Personen → Gebruikers) die de app via de zijbalk mogen openen. |
| `toegestane_emails` | E-mailadressen die via Cloudflare Access naar binnen mogen. |
| `cf_team_domain` | Cloudflare Zero Trust-teamdomein, bijv. `naam.cloudflareaccess.com`. |
| `cf_aud` | De *Application Audience (AUD) tag* van de Access-applicatie voor dit adres. |
| `telegram` | Notify-entiteit voor contractmeldingen. Leeg = geen meldingen. |

Wie niet in een van de lijsten staat, wordt geweigerd. Zijn beide lijsten leeg, dan komt niemand binnen.

## Eigen adres via Cloudflare (optioneel)

1. Voeg in de Cloudflared-app bij *additional_hosts* een hostnaam toe met service `http://<hostnaam-van-deze-app>:8099`.
2. Maak in Zero Trust → Access een Self-hosted applicatie voor dat adres, met alleen de toegestane e-mailadressen.
3. Vul `cf_team_domain`, `cf_aud` en `toegestane_emails` in en herstart de app.
4. Zet `/openbaar/*` open als *public path*, anders vindt iOS het app-icoon niet. Daar staan alleen iconen.

## Back-up

- `/data` gaat mee in elke Home Assistant-back-up.
- Elke dag, en bij de eerste start na een update, maakt de app een gecontroleerde kopie in `/data/backup`.
- Elke wijziging staat in Geschiedenis en is daar terug te zetten.
