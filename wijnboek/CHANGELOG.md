# Wijzigingen

## 1.38.1

- De iPhone biedt bij het invullen niet meer aan om een contact automatisch in te vullen.
- Welkomstscherm: de titel is weer leesbaar.

## 1.38.0
- Eigen startpagina met uitleg, een inlogknop en aanmelden. Ben je al ingelogd, dan ga je direct door naar je wijnen.
- Alle apps bij elkaar op apps.boendy.com, ook te vinden bij Mijn profiel.
- De app zelf staat voortaan onder /app/. Alleen dat deel hoort achter Cloudflare Access.

## 1.37.2
- Na een update laadt de telefoon altijd meteen alle nieuwe onderdelen, ook als er nog een oude kopie is bewaard.

## 1.37.1
- Kurkentocht (testversie): op de voorpagina een wijnglas dat voller raakt, in plaats van een bolletje.

## 1.37.0
- Testversie van De Kurkentocht: ook Rood, naast Wit. Nog steeds alleen zichtbaar voor de eigenaar.

## 1.36.0
- Testversie van De Kurkentocht (Wit), alleen zichtbaar voor de eigenaar. Voortgang wordt alleen bijgeschreven, nooit gewist, en zit in elke backup.

## 1.35.0
- Zelf kiezen wanneer je een fles wilt drinken, met een schuifje. Weet Kurk het na het scannen niet zeker, dan staat het schuifje meteen open.

## 1.34.0
- Drinkadvies klopt beter: goud = laten liggen (wordt nog beter), groen = nu lekker, rood = snel drinken. Eenvoudige wijnen krijgen "Wordt niet beter".
- Fijne drinkbalk bij de wijn en in de lijst In huis.
- Goedkopere Barolo, Gran Reserva en dergelijke krijgen een korter, realistischer drinkvenster.

## 1.33.2
- Veiliger: elke dag en bij elke update een volledige kopie van alles (wijnen, profielen, smaakportretten, wijnkaarten, logboek), automatisch gecontroleerd. Terugzetten zit nu in de vaste tests.

## 1.33.1
- App-icoon verschijnt nu goed bij "Zet op beginscherm" (telefoons halen het zonder login op en kregen een letter K).

## 1.33.0
- Smaak is nu verdeeld in vlakken: "Wijn bij het eten" en "Mijn smaakportret".
- Smaakportret: korte samenvatting van je smaak met 3 tips. Een nieuw portret kan na 3 nieuw beoordeelde wijnen (was: 1 keer per dag advies).

## 1.32.5
- Wijnkaart scannen zit nu alleen achter de middelste knop en blijft daar (niet meer onder Smaak).

## 1.32.4
- In huis: jaartallen alleen als er 2 of meer jaargangen liggen, anders gewoon "2 flessen".

## 1.32.3
- Drinkadvies noemt de prijs niet meer ("voordeligere wijn"); de uitleg gaat over soort en herkomst. De prijs telt nog wel stil mee. Nettere namen ("Spaanse rode wijn") en korter "(geen jaargang)".

## 1.32.2
- Aanraders heet nu "Aanraders NL": altijd zonder in het buitenland gekochte wijnen (schakelaar weg). Tips per vriend toont alles.

## 1.32.1
- "Tips van vrienden" heet nu "Tips per vriend".
- Aanraders: wijnen zonder winkel werden verborgen door het standaardfilter. Nu worden alleen wijnen verborgen die in het buitenland zijn gekocht.

## 1.32.0
- Aanraders toont nu alles wat vrienden geproefd hebben, ook zonder sterren. Volgorde: favorieten, dan hoogste sterren, dan de rest. Zelfde volgorde als bij Tips van vrienden.

## 1.31.2
- Aanraders: favorieten van vrienden staan nu bovenaan, daarna de rest op sterren.

## 1.31.1
- Wijnkaart scannen zit nu ook achter de middelste knop, onder 'Foto van etiket maken'.

## 1.31.0
- Vraagteken bovenin: kort wat Kurk kan en wat er nieuw is. Een rood getal laat zien hoeveel nieuwe dingen je nog niet hebt gezien.

## 1.30.0
- In huis: klein fotootje in elke kelderregel; tik op de foto opent hem groot.
- Wijnkaart scannen (onder Smaak): foto van de kaart, kies 'wat ik lekker vind' of 'iets nieuws' en eventueel een soort. Kurk geeft 3 keuzes met prijs en match. Tik voor meer info, 'Kies' bewaart de wijn als gedronken. De kaart wordt bewaard voor later.
- Drinkvenster: einddatum telt nu vanaf het einde van het oogstjaar (wijnen stonden soms te vroeg op 'over datum').

## 1.29.0
- Na "Fles geopend" (als er nog flessen over zijn) vraagt Kurk hoe de fles was: nog te jong, precies goed of over z'n top. Je oordeel past het drinkmoment van je overige flessen aan: te jong = mag nog minstens 2 jaar liggen, over z'n top = binnen 2 maanden opdrinken (verschijnt in de zandloper), precies goed = nu op dronk. Overslaan kan altijd.

## 1.28.0
- "In huis" is nu je wijnkelder: alles wat je in huis hebt, gegroepeerd in Nu drinken, Op dronk en Mag nog liggen, met de reden en het aantal flessen per jaargang. Zoeken en filters werken hier ook. Tik op een wijn om hem te openen.

## 1.27.0
- Drinkadvies volledig vernieuwd: het venster komt nu uit wijnregels per soort, druif, streek en kwaliteitsaanduiding (Reserva, Gran Reserva, Crianza, Riserva, Grand Cru, Barolo, Rioja, Bordeaux, Champagne, enzovoort), geteld vanaf de oogst. Prijs past het alleen nog bij (goedkoper = korter, topkwaliteit = langer).
- Je kunt zelf "Drinken vanaf/tot" invullen; dat gaat altijd voor. Leeg laten = de regels beslissen. Bij elke wijn staat erbij waarom.
- De oude AI-schatting bij het scannen wordt alleen nog gebruikt als er geen regel past.

## 1.26.1
- "Aan de beurt" is nu een rood zandlopertje met aantal in de blauwe balk (naast je profiel). Tik erop voor de lijst en kies een wijn om te openen. Alleen wijnen die echt tegen het einde lopen (minder dan 90 dagen of over datum) tellen mee; het grote kader in de lijst is weg.

## 1.26.0
- Sneller: foto's zitten niet meer in de lijst zelf maar worden los en één keer opgehaald (de browser onthoudt ze). De startlading van de app wordt hierdoor ruim 10x kleiner.
- Nieuw bovenaan de lijst: "Aan de beurt". Een kader met de wijnen in huis die bijna of al te oud zijn (rood of geel bolletje), met op welke datum je ze op moet hebben. Tik erop om de wijn te openen; "Alle bekijken" toont ze op volgorde van openmaken.

## 1.25.0
- Scanlimiet: standaard 15 keer opzoeken per persoon per dag (optie scan_limiet). Mislukte pogingen tellen niet mee.
- Beveiliging: schrijf-verzoeken vanaf andere websites worden geweigerd, en de server stuurt nosniff-, referrer- en CSP-headers mee.
- Testscript: python3 wijnboek/tests/test_smoke.py (bewaren, wijzigen, terugzetten, prullenbak, beveiliging).

## 1.24.6
- Contact-autofill boven het toetsenbord weg: de naamvelden gaven iOS de hint dat het om een contact ging.
- App-icoon: B staat nu precies in het midden (stond ca. 5% te ver naar rechts).

## 1.24.5
- Zoekbalk: placeholder zonder het woord "naam", zodat iOS geen contact-autofill aanbiedt.

## 1.24.4
- Zoeken negeert nu accenten (Mas vindt Mucho Más) en iOS toont geen "contact automatisch invullen" meer bij de zoekbalk.

## 1.24.3
- Terugzetten uit het logboek en uit de prullenbak vraagt nu een duidelijke bevestiging (wijn, stap en tijd, en dat het ongedaan te maken is).

## 1.24.2
- Match-balk toonde te weinig gevuld (stijlconflict); nu klopt de balk met het percentage.

## 1.24.1
- Wijnpagina: foto klein naast naam, producent, jaargang en herkomst (tik erop voor groot, wijzigen of weghalen). Minder scrollen.
- Sterrenknop zonder woord "Sterren", op één lijn met het eerste aantal flessen.

## 1.24.0
- Wijn toevoegen is nu een wizard: scan, controleer de match, kies Geproefd / In huis / Wenslijst, vul in. Naam typen en zelf invullen gaan door dezelfde stappen.
- Match-percentage na de scan (AI-zekerheid): groen vanaf 80%, oranje 60-79%, rood eronder. Bij lage match zijn naam, producent en jaargang geel.
- Prijs en winkel zijn altijd optioneel.
- Prijsfilter: onder € 6, € 6-9, € 9-12, € 12+.

## 1.23.1
- Nieuw Kurk-logo (B met fles) in de topbalk, welkomstscherm, aanmeldpagina, app-icoon en favicon. + knop in dezelfde kleuren.

## 1.23.0
- Nieuwe Unite-stijl: navy topbalk met stippen en kleurverloop, witte kaarten, blauw als hoofdkleur, tabs, Source Sans 3, nieuw logo en app-icoon.
- Bij Mijn profiel: stijl kiezen (Unite of Klassiek rood) en Licht / Donker / Zoals telefoon. Per apparaat, direct terug te zetten.
- Aanmeldpagina in Unite-stijl.

## 1.22.1
- "Fles geopend" vraagt bij meerdere jaargangen welke je hebt geopend (geen automatische keuze meer).

## 1.22.0
- Scan je een wijn die je al hebt, dan zie je meteen "Deze heb je al!" met knoppen: fles erbij / fles geopend (in huis), weer gekocht / opnieuw geproefd (geproefd), gekocht / geproefd (wenslijst).
- Herkenning op barcode (als die op de foto leesbaar is), dan op naam, en bij twijfel een goedkope fotovergelijking met je eigen wijnen.
- Flessen per jaargang bij dezelfde wijn; "Fles geopend" pakt de oudste.
- Geschiedenis per wijn: aankopen (datum, aantal, prijs, winkel) en eerdere proefnotities.
- Fotocheck gebruikt nu Haiku zonder denkstap (betrouwbaarder).

## 1.21.1
- Wenslijst-knop bij vrienden rustiger: omlijnd, tekst past; "Heb ik" grijs.
- Onderste menu iets van de rand af, zodat "Wijnen" niet meer wegvalt in de hoek.

## 1.21.0
- Alles iets kleiner en compacter: tekst, knoppen, kop, terugknop en navigatie.
- Sterren als één knop met cijfer (bijv. ★ 3,5) naast het aantal flessen; ingedrukt houden en schuiven, loslaten = ingevuld. Tikken kan ook.
- Producent/jaargang en prijs/winkel naast elkaar; foto op de wijnpagina kleiner.

## 1.20.1
- Veld Gekocht op liep op de iPhone buiten de kaart; staat nu netjes uitgelijnd.

## 1.20.0
- Aankoopdatum (Gekocht op): automatisch de dag van toevoegen, aan te passen onder Meer gegevens. Bestaande flessen krijgen de dag waarop ze zijn toegevoegd.
- Drinkadvies per fles in huis: AI-drinkvenster, of een vuistregel (rosé 1 jaar, wit/mousserend 2 jaar, rood onder €10 3 jaar, duurdere rood jaargang + 6).
- Gekleurd bolletje op de foto: groen = mag nog liggen, geel = op dronk, rood = nu opdrinken.
- Sorteren op 'Eerst openmaken' in het filtermenu.
- Halve sterren: tik op de linkerhelft van een ster.

## 1.19.6
- Filter Gekocht bij: 'Anders' toegevoegd (alle zelf ingevulde winkels) en wijnen zonder winkel vallen onder 'Onbekend', zodat elke wijn te filteren is.

## 1.19.5
- Filterscherm compacter en past nu helemaal op het scherm (ook op iPhone met notch); opent altijd bovenaan.

## 1.19.4
- Status (Alle / Geproefd / In huis / Wenslijst) staat weer als knoppen op de voorpagina, op één regel; niet meer in het filtermenu.

## 1.19.3
- Filter Status past nu op één regel.

## 1.19.2
- Wijnfles op de toevoegknop groter, + beter zichtbaar.

## 1.19.1
- Toevoegknop onderin is nu een wijnfles (lijntekening) met een + erin.

## 1.19.0
- Alleen foto's van wijnflessen: bij scannen controleert de herkenning dit (geen extra kosten); bij een foto vervangen doet een goedkope snelle check dat. Geen wijn? Dan een melding en de foto wordt niet opgeslagen.

## 1.18.0
- Vrienden is niet meer anoniem: bij Aanraders zie je wie een wijn proefde. Tik op een wijn voor reviews (naam, sterren, notitie, datum).
- Het proost-icoon betekent nu Favoriet: je echte aanraders. Die staan bovenaan en zijn gemarkeerd.
- Tips van vrienden: kies eerst een vriend en zie alles wat hij of zij proefde, favorieten bovenaan.
- De schakelaar 'anoniem meetellen' in het profiel is weg.

## 1.17.0
- Slimme naamherkenning zonder AI: jaartal, accenten, kleine woorden en een tikfout tellen niet mee; Tinto/Blanco, Reserva/Gran Reserva e.d. blijven verschillend.
- Lijkt een wijn op een die je al hebt, dan vraagt de app of je hem toch wilt toevoegen.
- Nieuwe fles van een wijn die je al hebt: de app biedt aan de flessen erbij te tellen (of hem weer in huis te zetten).
- Aanraders: dezelfde wijn met net iets andere schrijfwijze telt als één wijn.

## 1.16.1
- Herstel: een wijn die je al op je lijst had (bijv. via Aanraders) kon via Tips van vrienden nog een keer worden toegevoegd. Nu wordt op naam gecontroleerd.

## 1.16.0
- Hema toegevoegd aan de winkels.
- Kies je "Anders" bij Gekocht bij, dan kun je zelf de naam van de winkel invullen.

## 1.15.5
- Herstel: de grote +-knop onderin was te smal geworden, waardoor het woord "Toevoegen" erachter uitstak.

## 1.15.4
- Blokjes bij Aanraders en Tips even groot als op de Wijnen-pagina; prijs netjes als € 21,30.

## 1.15.3
- "Onbekend" is nu een geldige keuze bij Gekocht bij en staat onderaan de lijst. Bovenaan staat "Kies een winkel".

## 1.15.2
- Prijs klein onder de foto. Ontbreekt de prijs, dan staat er "€ ?" (niet bij de wenslijst).

## 1.15.1
- Winkel "Wijnhandel NL" vervangen door Hoogvliet. Oude wijnhandel-invoer telt nu als "Anders".

## 1.15.0
- Vlaggetje van het land met streek en soort wijn op elke wijnkaart (ook bij vrienden en Aanraders), bijv. 🇪🇸 Rioja · Rood.

## 1.14.1
- "Vraag het Kurk" kan nu 2 keer per dag; advies onder Smaak blijft 1 keer per dag.

## 1.14.0
- AI-advies (Smaak) en "Vraag het Kurk" kun je elk 1 keer per dag gebruiken, om de kosten laag te houden.

## 1.13.1
- Bovenin staat nu "8 wijnen · 5 flessen in huis" in plaats van "8 wijnen in je boek".

## 1.13.0
- Nieuwe naam: de app heet nu Kurk (ook op het beginscherm).
- Het groepsboek heet nu Aanraders.

## 1.12.2
- Aantal flessen staat nu als klein label onder de status; rechts per wijn hooguit twee blokjes, zodat de kaart minder hoog is.

## 1.12.1
- Ruimte tussen de zoekbalk en de eerste wijn.

## 1.12.0
- 5 sterren in plaats van een cijfer van 1 tot 10. Oude cijfers worden gedeeld door 2 (een 7 wordt 3,5 ster).
- Achtergrondinformatie staat niet meer als tekstveld in het formulier, maar achter een rond i-knopje naast de naam.
- Eén filterknop naast de zoekbalk (in je lijst en in het groepsboek) met status, soort (ook Mousserend, Rosé, Dessert, Versterkt), prijs en winkel. Actieve filters zie je als knopjes onder de zoekbalk; tik erop om ze weg te halen.
- Prijs en "Gekocht bij" staan nu direct onder naam en jaargang en zijn verplicht bij een nieuwe wijn (niet bij de wenslijst).

## 1.11.0
- Groepsboek onder Vrienden: alle geproefde wijnen met cijfer van iedereen die meedoet, anoniem samengevoegd (gemiddeld cijfer en aantal vrienden), gesorteerd op beste score.
- Filters in het groepsboek: Rood, Wit, prijs en "Alleen te koop in Nederland" (standaard aan); met + zet je een wijn op je wenslijst.
- "Gekocht bij" is nu een vaste keuze (Albert Heijn, Jumbo, Gall & Gall, Lidl, Aldi, Plus, Dirk, Wijnhandel NL, Buitenland, Anders). Oude invoer wordt zo goed mogelijk omgezet.
- Onder je profiel: schakelaar om je wijnen wel of niet anoniem mee te laten tellen (standaard aan).
- De tips met naam (proost-knop) staan onder "Tips van vrienden".

## 1.10.1
- Aanmeldpagina: knop "Naar het inlogscherm" na het aanmelden, en een knop "Ik heb al toegang: inloggen".

## 1.10.0
- Openbare aanmeldpagina op /aanmelden: nieuwe mensen vullen naam en e-mailadres in (met bescherming tegen spam).
- Je krijgt een Telegram-melding bij elke nieuwe aanmelding.
- Onder Meer (alleen voor de beheerder): lijst Aanmeldingen met de aanmeldlink om te delen en knoppen Toegevoegd / Afwijzen.
- Let op: in Cloudflare moet /aanmelden zonder login bereikbaar zijn (zie DOCS.md).

## 1.9.0
- Onderin op Wijnen tikken brengt je altijd terug naar de lijst, ook als je in een wijn zit.
- Aantal flessen (bij In huis) met − en +, standaard 1. Staat nu direct onder de status.
- Alcohol met − en + per 0,5; nieuwe wijnen beginnen op 12,5.
- Extra filters: Rood, Wit, < €6, €6–10, €10+ (te combineren met Alle/Geproefd/In huis/Wenslijst).
- Onder Smaak: "Vraag het je wijnboek". Typ bijv. "ik zoek rood dat bij pizza past" en je krijgt de 2 best passende wijnen uit je eigen wijnboek (voorrang voor wat je in huis hebt).

## 1.8.2
- De vier filterknoppen (Alle, Geproefd, In huis, Wenslijst) passen nu op één regel.

## 1.8.1
- Hulptekst bij een wijn weg; na een wijziging verschijnt rechtsboven even "Opgeslagen ✓".
- Foto wijzigen of weghalen: tik op de foto zelf. Geen foto? Dan staat er één knop "Foto toevoegen".

## 1.8.0
- Rechtsboven een profielknopje (je voorletter): naam aanpassen, uitleg opnieuw bekijken en uitloggen.
- Meer bevat nu alleen nog Feedback geven en het Logboek (met weggegooide wijnen). Het backup-blok is weg: backups gaan automatisch, terugzetten doe je via het logboek.
- Feedback komt binnen via Telegram (instelling feedback_telegram, standaard notify.boendy) en is voor de beheerder ook onder Meer terug te lezen.

## 1.7.2
- Bij wijnen die je in huis hebt staat het aantal flessen nu in een eigen blokje met een flesje, onder het deelknopje.

## 1.7.1
- Het grijze blokje met een streepje (wijn zonder cijfer) is weg; tik gewoon op de wijn.
- "Wil ik proberen" heet nu "Wenslijst".

## 1.7.0
- Delen met vrienden doe je nu direct in de lijst: tik op het proost-icoon (twee glazen) rechts bij een wijn. Rood = gedeeld. Het vinkje onderaan de wijn is weg.

## 1.6.1
- Knop "Uitloggen" onder Meer (alleen via wijn.boendy.com; binnen Home Assistant is hij niet nodig).

## 1.6.0
- Welkomstscherm bij de eerste keer: naam invullen, korte uitleg en stap voor stap het wijnboek op het beginscherm zetten (iPhone en Android). Later terug te zien onder Meer.
- Geen knop "Aanpassen" meer: tik op een wijn en pas direct aan. Alles wordt meteen bewaard ("Opgeslagen ✓").
- Opeenvolgende wijzigingen aan dezelfde wijn worden in het logboek samengevoegd tot één regel, zodat je nog steeds de versie van daarvoor kunt terugzetten.

## 1.5.1
- Zet je een geproefde wijn via Aanpassen terug op "In huis", dan blijven je cijfer en notitie bewaard.

## 1.5.0
- Bij een wijn die je in huis hebt heet de knop nu "Fles geopend". Je krijgt de vraag of je nog flessen over hebt. Zo ja, dan blijft de wijn onder "In huis" staan (met één fles minder) en geef je toch je cijfer en notitie. Zo nee, dan gaat hij naar "Geproefd".
- Wijnen die in huis staan en al geproefd zijn, tellen mee in je smaakanalyse en staan ook onder het filter "Geproefd".

## 1.4.0
- Tips van vrienden blijven gekoppeld aan de wijn van je vriend: past die prijs, winkel, foto of een ander gegeven aan, dan ziet iedereen die hem op "Wil ik proberen" heeft dat vanzelf. Je eigen notitie en cijfer blijven van jou.
- Pas je zelf een gegeven van zo'n tip aan, dan wordt de koppeling losgemaakt en blijft jouw versie staan.
- Deelt je vriend de wijn niet meer (of gooit hij hem weg), dan houd je de laatste gegevens.
- Bestaande tips worden automatisch gekoppeld (op naam en jaargang).
- Bij topwijnen van vrienden staat nu een grote **+** om een wijn met één tik op je lijst te zetten; een vinkje laat zien dat hij er al op staat.

## 1.3.0
- Notitie achteraf aanpassen met de knop "Notitie aanpassen" direct onder de notitie.
- Ook bij "In huis" en "Wil ik proberen" kun je nu een notitie schrijven.

## 1.2.0
- Foto's zichtbaar bij de topwijnen van vrienden.
- Tik op een wijn van een vriend voor alle informatie: streek, druiven, smaakprofiel, achtergrond, prijs en waar gekocht.
- Foto achteraf wijzigen, toevoegen of weghalen via Aanpassen.

## 1.1.0
- Nieuw design met eigen logo en kleuren (wijnrood en zwart).
- Logo als app-icoon op het beginscherm.

## 1.0.0
- Eerste versie: etiket scannen, cijfer en notitie, smaakanalyse, topwijnen delen,
  prullenbak, logboek en dagelijkse backup.
