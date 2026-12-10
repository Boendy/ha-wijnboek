# Kurk (voorheen Wijnboek)

Persoonlijk wijnboek voor op de telefoon. Fotografeer een etiket, geef een cijfer en een notitie,
en ontdek welke wijnen, druiven en streken je het lekkerst vindt. Vrienden krijgen elk een eigen,
privé wijnboek en kunnen topwijnen met elkaar delen.

## Instellingen

| Optie | Uitleg |
|---|---|
| `owner_email` | Jouw e-mailadres. Als je de app via de Home Assistant-zijbalk opent, ben jij dit. |
| `anthropic_api_key` | Sleutel van console.anthropic.com voor etiketherkenning en advies. Leeg laten = alles zelf invullen. |
| `cf_team_domain` | Je Cloudflare Zero Trust-teamdomein, bijv. `boendy.cloudflareaccess.com`. |
| `cf_aud` | De *Application Audience (AUD) tag* van de Access-applicatie voor de wijnsite. |
| `backup_keep_days` | Hoeveel dagen aan dagelijkse kopieën in `/share/wijnboek` bewaard blijven. |

## Bereikbaar maken via Cloudflare

1. Zoek op de infopagina van deze app de **Hostnaam** op (bijv. `xxxxxxxx-wijnboek`).
2. **Cloudflared-app:** voeg onder *additional_hosts* toe:
   ```yaml
   - hostname: wijn.boendy.com
     service: http://xxxxxxxx-wijnboek:8099
   ```
   Beheer je de tunnel in het Cloudflare-dashboard, voeg daar dan een *Public hostname* toe met dezelfde service.
3. **Cloudflare Zero Trust → Access → Applications → Add → Self-hosted**
   - Domein: `wijn.boendy.com`
   - Policy: *Allow*, Include: *Emails* met jouw adres en die van je vrienden
   - Inlogmethode: *One-time PIN* (vrienden krijgen een code per mail, geen account nodig)
   - Kopieer de *Application Audience (AUD) tag* naar `cf_aud`, en je teamdomein naar `cf_team_domain`.
4. Herstart de Wijnboek-app.

Zonder Access-instellingen weigert de app iedereen die niet via Home Assistant zelf binnenkomt.

## Backup

- De database (`/data/wijnboek.db`) gaat automatisch mee in elke Home Assistant-backup.
- Elke dag schrijft de app een kopie naar `/share/wijnboek/wijnboek-JJJJ-MM-DD.json`.
- Verwijderen gaat eerst naar de prullenbak. Het logboek toont alles wat is toegevoegd, gewijzigd
  of weggegooid, en kan een eerdere versie van een wijn terugzetten.
- In de app kan iedereen zijn eigen backup downloaden en terugzetten.


## Aanmeldpagina openzetten in Cloudflare

De pagina `https://wijn.boendy.com/aanmelden` moet zonder login bereikbaar zijn. De rest blijft achter de login.

1. Zero Trust → Access controls → Applications → bij de wijnboek-applicatie: **Edit**.
2. Tab **Destinations** → onder **Public path overrides**: **Manage public paths**.
3. Voeg bij wijn.boendy.com deze drie patronen toe (elk met **Add path pattern**): `/aanmelden`, `/aanmelden/` en `/aanmelden/*`.
4. **Apply** en daarna **Save**.
5. Controleer in een privévenster: /aanmelden opent zonder login, de gewone site vraagt nog wel om in te loggen.
