# Huis 3D sync

Deze app haalt de map `www/` uit een privé GitHub-repository (standaard `Boendy/ha-huis3d`) en zet die in
`/config/www/huis3d/`. De kaart is daarna te laden als dashboard-resource `/local/huis3d/huis3d-card.js`.

## Instellen
1. Maak op GitHub een *fine-grained personal access token*: alleen deze repository, permissie **Contents: Read-only**.
2. Vul het token in bij `github_token` en start de app.
3. De app controleert elke `interval_minutes` minuten of er een nieuwe versie is.

Het token blijft alleen in de opties van deze app en wordt nergens anders gebruikt.
