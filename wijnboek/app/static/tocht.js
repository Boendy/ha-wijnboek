/* De Kurkentocht: inhoud en rekenregels. Geen schermcode, zodat dit los te testen is (tests/test_tocht.js).
   Afspraak: een tocht bewaart zijn eigen plan, vragen en opdrachten. Wijzig je hier iets inhoudelijks,
   verhoog dan VERSIE; lopende tochten gebruiken wat ze zelf hebben bewaard. */
(function(root){
'use strict';
const VERSIE=2;
const fold=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const STIJL={fris:'Fris',aromatisch:'Aromatisch',zacht:'Zacht',vol:'Vol'};
const STIJLZIN={fris:'fris en strak',aromatisch:'geurig en aromatisch',zacht:'zacht en licht',vol:'vol en rond'};

/* Opdrachten voor Wit. p = hoe zo'n wijn meestal is (1 laag, 5 hoog). rx = herkennen aan naam, druif of streek. */
const WIT=[
 {id:'chardonnay',stijl:'vol',start:1,titel:'Zoek een Chardonnay',rx:'chardonnay',etiket:['Er staat <b>Chardonnay</b> op.','Liefst met iets over hout: <b>oak</b>, <b>eik</b>, <b>barrique</b> of <b>fût de chêne</b>.'],druif:'Chardonnay',land:'',p:{body:4,zuur:3,zoet:1,eik:3},tip:['Arrogant Frog Toasty and Buttery','Gall & Gall','± € 7'],kaart:'Chardonnay, Bourgogne of Mâcon',lijkt:'Mâcon-Villages'},
 {id:'sauvignon',stijl:'fris',start:1,titel:'Zoek een Sauvignon Blanc',rx:'sauvignon blanc|sancerre|touraine',etiket:['Er staat <b>Sauvignon Blanc</b> op.','Uit <b>Marlborough</b> (Nieuw-Zeeland) is hij extra uitgesproken.'],druif:'Sauvignon Blanc',land:'',p:{body:2,zuur:4,zoet:1,eik:1},tip:['Whale’s Tale Sauvignon Blanc','Gall & Gall','± € 9'],kaart:'Sauvignon Blanc, Sancerre of Touraine',lijkt:'Touraine'},
 {id:'riesling',stijl:'aromatisch',start:1,titel:'Zoek een droge Riesling',rx:'riesling',etiket:['Er staat <b>Riesling</b> op.','Kies er een met <b>trocken</b>. Dat betekent droog.'],druif:'Riesling',land:'Duitsland',p:{body:2,zuur:5,zoet:2,eik:1},tip:['Karl Erbes Riesling Trocken','Gall & Gall','± € 9'],kaart:'Riesling, Mosel of Pfalz',lijkt:'Riesling uit de Pfalz'},
 {id:'pinotgrigio',stijl:'zacht',start:1,titel:'Zoek een Pinot Grigio',rx:'pinot grigio|pinot gris|grauburgunder',etiket:['Er staat <b>Pinot Grigio</b> op.','Meestal uit Italië, vaak uit <b>delle Venezie</b>.'],druif:'Pinot Grigio',land:'Italië',p:{body:2,zuur:3,zoet:1,eik:1},tip:['Riporta Pinot Grigio','Gall & Gall','± € 7'],kaart:'Pinot Grigio of Grauburgunder',lijkt:'Grauburgunder'},
 {id:'verdejo',stijl:'fris',alt:1,titel:'Zoek een Rueda Verdejo',rx:'verdejo|rueda',etiket:['Er staat <b>Rueda</b> of <b>Verdejo</b> op.','Rueda is de streek, Verdejo de druif.'],druif:'Verdejo',land:'Spanje',p:{body:3,zuur:4,zoet:1,eik:1},tip:['Excellent Rueda Verdejo','Albert Heijn','± € 7'],kaart:'Rueda',lijkt:'Sauvignon Blanc'},
 {id:'vinhoverde',stijl:'fris',titel:'Zoek een Vinho Verde',rx:'vinho verde|loureiro|alvarinho',etiket:['Er staat <b>Vinho Verde</b> op.','Dat is de naam van de streek, niet van de druif.'],druif:'Loureiro',land:'Portugal',p:{body:1,zuur:4,zoet:2,eik:1},tip:['Vila Nova Vinho Verde','Albert Heijn','± € 6'],kaart:'Vinho Verde',lijkt:'Muscadet'},
 {id:'picpoul',stijl:'fris',titel:'Zoek een Picpoul de Pinet',rx:'picpoul',etiket:['Er staat <b>Picpoul de Pinet</b> op.','Vaak in een smalle, groene fles.'],druif:'Picpoul',land:'Frankrijk',p:{body:2,zuur:4,zoet:1,eik:1},kaart:'Picpoul de Pinet',lijkt:'Muscadet'},
 {id:'gruner',stijl:'aromatisch',alt:1,titel:'Zoek een Grüner Veltliner',rx:'gruner|veltliner',etiket:['Er staat <b>Grüner Veltliner</b> op.','Bijna altijd uit Oostenrijk.'],druif:'Grüner Veltliner',land:'Oostenrijk',p:{body:3,zuur:4,zoet:1,eik:1},tip:['Domäne Grafenegg','Lidl','± € 6'],kaart:'Grüner Veltliner',lijkt:'Silvaner'},
 {id:'gewurz',stijl:'aromatisch',titel:'Zoek een Gewürztraminer',rx:'gewurz|traminer',etiket:['Er staat <b>Gewürztraminer</b> op.','Vaak uit de <b>Alsace</b> (Elzas), in een hoge, slanke fles.'],druif:'Gewürztraminer',land:'Frankrijk',p:{body:4,zuur:2,zoet:3,eik:1},kaart:'Gewürztraminer of Alsace',lijkt:'Torrontés'},
 {id:'torrontes',stijl:'aromatisch',titel:'Zoek een Torrontés',rx:'torrontes',etiket:['Er staat <b>Torrontés</b> op.','Uit Argentinië.'],druif:'Torrontés',land:'Argentinië',p:{body:3,zuur:3,zoet:1,eik:1},kaart:'Torrontés',lijkt:'Gewürztraminer'},
 {id:'silvaner',stijl:'zacht',alt:1,titel:'Zoek een Silvaner',rx:'silvaner|sylvaner',etiket:['Er staat <b>Silvaner</b> op.','Vaak uit <b>Franken</b>, soms in een platte, bolle fles.'],druif:'Silvaner',land:'Duitsland',p:{body:2,zuur:3,zoet:1,eik:1},tip:['Divino Nordheim Silvaner','Albert Heijn','± € 7'],kaart:'Silvaner of Franken',lijkt:'Pinot Blanc'},
 {id:'soave',stijl:'zacht',titel:'Zoek een Soave',rx:'soave|garganega',etiket:['Er staat <b>Soave</b> op.','Dat is een stadje in Noord-Italië.'],druif:'Garganega',land:'Italië',p:{body:2,zuur:3,zoet:1,eik:1},kaart:'Soave',lijkt:'Pinot Blanc'},
 {id:'pinotblanc',stijl:'zacht',titel:'Zoek een Pinot Blanc',rx:'pinot blanc|pinot bianco|weissburgunder|weisser burgunder',etiket:['Er staat <b>Pinot Blanc</b> of <b>Weissburgunder</b> op.','Dat is dezelfde druif.'],druif:'Pinot Blanc',land:'Duitsland',p:{body:3,zuur:3,zoet:1,eik:1},kaart:'Pinot Blanc of Weissburgunder',lijkt:'Chardonnay zonder hout'},
 {id:'falanghina',stijl:'zacht',titel:'Zoek een Falanghina',rx:'falanghina|fiano',etiket:['Er staat <b>Falanghina</b> of <b>Fiano</b> op.','Uit Zuid-Italië.'],druif:'Falanghina',land:'Italië',p:{body:3,zuur:3,zoet:1,eik:1},tip:['Sassi del Mare Falanghina','Lidl','± € 6'],kaart:'Falanghina of Fiano',lijkt:'Soave'},
 {id:'chenin',stijl:'vol',alt:1,titel:'Zoek een Chenin Blanc',rx:'chenin',etiket:['Er staat <b>Chenin Blanc</b> op.','Kies er een uit <b>Zuid-Afrika</b>.'],druif:'Chenin Blanc',land:'Zuid-Afrika',p:{body:4,zuur:4,zoet:1,eik:2},tip:['Porcupine Ridge Chenin Blanc','Albert Heijn','± € 7'],kaart:'Chenin Blanc',lijkt:'Vouvray'},
 {id:'viognier',stijl:'vol',titel:'Zoek een Viognier',rx:'viognier',etiket:['Er staat <b>Viognier</b> op.','Vaak uit het zuiden van Frankrijk: <b>Pays d’Oc</b>.'],druif:'Viognier',land:'Frankrijk',p:{body:4,zuur:2,zoet:2,eik:2},kaart:'Viognier',lijkt:'Witte Côtes du Rhône'},
 {id:'riojablanco',stijl:'vol',titel:'Zoek een witte Rioja',rx:'rioja|viura|macabeo',etiket:['Er staat <b>Rioja</b> op, en de wijn is wit (<b>blanco</b>).','Met <b>crianza</b> erbij heeft hij op hout gerust.'],druif:'Viura',land:'Spanje',p:{body:4,zuur:3,zoet:1,eik:3},kaart:'Rioja Blanco',lijkt:'Chardonnay met hout'},
 {id:'chardchili',stijl:'vol',titel:'Zoek een Chardonnay uit een warm land',rx:'chardonnay',landrx:'chili|chile|australi|zuid-afrika|argentini|californi|verenigde staten|usa|spanje',etiket:['Er staat <b>Chardonnay</b> op.','Uit <b>Chili</b>, <b>Australië</b> of <b>Zuid-Afrika</b>.'],druif:'Chardonnay',land:'Chili',p:{body:4,zuur:2,zoet:2,eik:3},tip:['Casillero del Diablo Chardonnay','Albert Heijn','± € 7'],kaart:'Chardonnay uit Chili of Australië',lijkt:'Zuid-Afrikaanse Chardonnay'},
];
/* Hoe herken je de stijl van een willekeurige witte wijn? De eerste regel die past wint. */
const STIJLRX=[['vol',/chardonnay|chablis|macon|viognier|chenin|viura|rioja|meursault|cotes du rhone/],['aromatisch',/riesling|gewurz|traminer|torrontes|muscat|moscato|veltliner|muskateller/],['fris',/sauvignon|verdejo|rueda|vinho verde|loureiro|alvarinho|albarino|picpoul|muscadet|melon de b|sancerre|colombard/],['zacht',/pinot grigio|pinot gris|grauburgunder|pinot blanc|pinot bianco|weissburgunder|silvaner|sylvaner|soave|garganega|gavi|cortese|verdicchio|falanghina|fiano|trebbiano|vermentino|grillo/]];

const DRUIF={
 'Chardonnay':'Chardonnay smaakt van zichzelf naar appel en citroen. De maker bepaalt de rest: met hout komen er boter en vanille bij.',
 'Sauvignon Blanc':'Je ruikt gras, limoen en soms kruisbes. Altijd fris. Hij is ook een ouder van de rode Cabernet Sauvignon.',
 'Riesling':'Riesling heeft veel frisse zuren en ruikt naar appel, perzik of bloemen. Hij bestaat van kurkdroog tot heel zoet.',
 'Pinot Grigio':'Een lichte, zachte wijn met peer en citroen. De druif zelf is niet geel, maar grijsroze. Grigio betekent grijs.',
 'Verdejo':'Verdejo smaakt naar citrus en venkel, met een klein bittertje aan het eind. Vaak iets voller dan Sauvignon Blanc.',
 'Loureiro':'Loureiro ruikt naar bloemen en limoen. In een Vinho Verde zitten vaak meerdere druiven samen.',
 'Picpoul':'Picpoul is strak en fris, met citroen en iets ziltigs. De naam wordt vaak vertaald als ‘lippenprikker’, vanwege de zuren.',
 'Grüner Veltliner':'Je proeft groene appel en vaak een vleugje witte peper. Het is de meest geplante druif van Oostenrijk.',
 'Gewürztraminer':'Heel herkenbaar: hij ruikt naar rozen en lychee. Gewürz is Duits voor kruiden.',
 'Torrontés':'Hij ruikt zoet, naar bloemen en perzik, maar smaakt meestal droog. Dat verrast bijna iedereen.',
 'Silvaner':'Silvaner is bescheiden: zacht, met appel, peer en iets van kruiden. Hij laat vooral de bodem proeven.',
 'Garganega':'Zacht en droog, met peer en vaak iets van amandel aan het eind.',
 'Pinot Blanc':'Zacht en rond, met appel en peer. Hij is een witte variant van de blauwe Pinot Noir.',
 'Falanghina':'Een oude druif uit Zuid-Italië. Je proeft citrus en geel fruit, met een zachte, volle smaak.',
 'Fiano':'Een oude druif uit Zuid-Italië, met geel fruit, honing en iets van noten.',
 'Chenin Blanc':'Chenin heeft frisse zuren én een volle smaak, met appel, kweepeer en honing.',
 'Viognier':'Viognier is vol en zacht, met abrikoos en bloemen. In de jaren zestig was hij bijna verdwenen.',
 'Viura':'Viura heet elders Macabeo. Jong is hij fris, met hout krijgt hij noten en vanille.',
};
const STREEK=[
 [/bourgogne|macon|chablis|burgundy/,'Bourgogne','Bourgogne ligt in het oosten van Frankrijk. Het is er vrij koel, daarom blijft de wijn fris. Wit is hier bijna altijd Chardonnay.'],
 [/marlborough|nieuw-zeeland|new zealand/,'Marlborough','Marlborough ligt in Nieuw-Zeeland. Zonnige dagen en koude nachten geven veel geur én veel frisheid.'],
 [/loire|touraine|sancerre/,'Loire','De Loire is een lange rivier in Frankrijk. Het is er koel, dus de wijnen zijn licht en fris.'],
 [/pays d.?oc|languedoc|pinet/,'Languedoc','De Languedoc ligt in Zuid-Frankrijk, aan zee. Veel zon geeft rijp fruit en een vollere smaak.'],
 [/alsace|elzas/,'Elzas','De Elzas ligt in Frankrijk, tegen Duitsland aan. Bergen houden de regen tegen. Hier staat de druif op het etiket.'],
 [/mosel|moezel/,'Moezel','Langs de Moezel groeien druiven op steile hellingen van leisteen. Het is er koel, dus de wijn is licht en fris.'],
 [/pfalz/,'Pfalz','De Pfalz is een van de warmste wijnstreken van Duitsland. De wijn wordt er rijper en voller dan aan de Moezel.'],
 [/franken/,'Franken','Franken ligt in het noorden van Beieren. De bekendste flessen zijn plat en bol. Zo’n fles heet een Bocksbeutel.'],
 [/rueda/,'Rueda','Rueda ligt hoog in het midden van Spanje. Druiven worden er vaak ’s nachts geplukt, zodat ze koel en fris blijven.'],
 [/rioja/,'Rioja','Rioja ligt in het noorden van Spanje. De streek is bekend van rood, maar maakt ook wit, soms met hout.'],
 [/venet|venez|soave|friuli/,'Noordoost-Italië','Het noordoosten van Italië ligt tussen de Alpen en de zee. Koele lucht uit de bergen houdt de wijn fris.'],
 [/vinho verde|minho/,'Vinho Verde','Vinho Verde ligt in het natte, groene noorden van Portugal. De wijn is jong, licht en prikkelt soms een beetje.'],
 [/stellenbosch|swartland|zuid-afrika|south africa|western cape/,'Zuid-Afrika','Bij Kaapstad is het warm, maar de wind van zee koelt de druiven. Zo krijg je volle wijn met frisheid.'],
 [/oostenrijk|austria|wachau|niederosterreich|kamptal|weinviertel/,'Oostenrijk','De meeste Oostenrijkse wijn komt uit het oosten van het land. Warme dagen en koele nachten geven kruidige, frisse wijn.'],
 [/argentini|mendoza|salta/,'Argentinië','De druiven groeien hoog tegen de Andes. Veel zon en koude nachten geven sterke geuren.'],
 [/chili|chile|casablanca/,'Chili','Chili ligt tussen de Andes en de oceaan. Veel zon, maar koele wind van zee.'],
 [/australi/,'Australië','In Australië is het vaak warm. Witte wijn smaakt er rijp en vol, met geel fruit.'],
 [/puglia|sicili|campani|benevento|sannio/,'Zuid-Italië','In Zuid-Italië is het warm en droog. Wind van zee en hoge wijngaarden houden de wijn fris.'],
 [/duitsland|germany/,'Duitsland','Duitsland is een koel wijnland. Druiven rijpen langzaam en houden veel frisse zuren.'],
 [/frankrijk|france/,'Frankrijk','Op Franse etiketten staat vaak de streek en niet de druif. De streek vertelt je welke druif erin zit.'],
 [/spanje|spain/,'Spanje','Spanje is warm, maar veel wijngaarden liggen hoog. Koele nachten houden de witte wijn fris.'],
 [/italie|italy/,'Italië','Italië heeft honderden eigen druiven. Bijna elke streek heeft zijn eigen witte wijn.'],
 [/portugal/,'Portugal','Portugal ligt aan de oceaan. Die maakt witte wijn licht en fris.'],
];
const VERHAAL={
 'Chardonnay':['Waarom zo bekend','Chardonnay groeit bijna overal ter wereld. In de Bourgogne ligt zelfs een dorpje dat Chardonnay heet.'],
 'Sauvignon Blanc':['Waarom zo bekend','Nieuw-Zeeland begon er pas in de jaren zeventig mee, en werd er wereldberoemd door.'],
 'Riesling':['Etiket lezen','Trocken is droog. Staat er Kabinett of Spätlese zonder trocken, dan is hij vaak wat zoeter.'],
 'Pinot Grigio':['Twee namen, één druif','Pinot Gris uit Frankrijk is dezelfde druif, maar vaak voller. In Duitsland heet hij Grauburgunder.'],
 'Verdejo':['Tip voor de wijnkaart','Op de kaart staat meestal alleen Rueda. Nu weet je dat je dan Verdejo krijgt.'],
 'Loureiro':['Groene wijn?','Vinho Verde betekent groene wijn. De kleur is gewoon wit, het gaat om jong en fris.'],
 'Picpoul':['Uit de buurt van oesters','De wijngaarden kijken uit op een meer waar oesters worden gekweekt.'],
 'Grüner Veltliner':['Tip voor de wijnkaart','Vind je Sauvignon Blanc lekker, dan is dit vaak een goede en minder bekende keuze.'],
 'Gewürztraminer':['Zoet ruiken, droog smaken','Hij ruikt altijd zoet. Of hij dat ook is, verschilt per fles.'],
 'Torrontés':['Echt Argentijns','Deze druif is in Argentinië zelf ontstaan. Je vindt hem bijna nergens anders.'],
 'Silvaner':['Minder bekend, daarom leuk','Franken is zijn bekendste thuis. Omdat weinig mensen hem kennen, is hij vaak goed geprijsd.'],
 'Garganega':['Tip voor de wijnkaart','Je ziet bijna nooit Garganega staan. Zoek op de kaart naar Soave.'],
 'Pinot Blanc':['Drie namen, één druif','Pinot Blanc in Frankrijk, Weissburgunder in Duitsland en Pinot Bianco in Italië.'],
 'Falanghina':['Van vulkanische grond','Veel Falanghina groeit in Campanië, de streek van de Vesuvius.'],
 'Fiano':['Tip voor de wijnkaart','Fiano is een mooie stap als je Pinot Grigio te licht vindt.'],
 'Chenin Blanc':['Zuid-Afrikaanse trots','Nergens ter wereld staat meer Chenin dan in Zuid-Afrika. Ze noemen hem daar ook Steen.'],
 'Viognier':['Gered op het nippertje','Er waren nog maar een paar wijngaarden over, in het noorden van de Rhône. Nu groeit hij overal.'],
 'Viura':['Wit uit een rode streek','Op de kaart staat Rioja Blanco. Crianza betekent dat hij heeft gerust, vaak op hout.'],
};
const LETOP={
 'Chardonnay':'Ruik je boter, vanille of toast? Dan heeft hij hout gehad. Ruik je vooral appel en citroen, dan niet.',
 'Sauvignon Blanc':'Ruik eerst. Doet het je denken aan gemaaid gras?',
 'Riesling':'Loopt het water je in de mond na een slok? Dat komt door de zuren.',
 'Pinot Grigio':'Hoe snel is de smaak weg na het slikken? Bij een lichte wijn gaat dat vaak vlug.',
 'Verdejo':'Let op het eind. Proef je een klein bittertje?',
 'Loureiro':'Voel je kleine belletjes op je tong?',
 'Picpoul':'Proef je iets ziltigs, alsof je aan zee staat?',
 'Grüner Veltliner':'Zoek de witte peper. Je voelt hem soms achter op je tong.',
 'Gewürztraminer':'Ruik een paar keer. Zijn het rozen, lychee, of allebei?',
 'Torrontés':'Ruik eerst en raad of hij zoet is. Proef dan pas.',
 'Silvaner':'Ruik je iets groens, zoals kruiden of een peer die nog hard is?',
 'Garganega':'Proef je aan het eind iets van amandel?',
 'Pinot Blanc':'Let op hoe hij voelt: iets ronder dan een Pinot Grigio?',
 'Chenin Blanc':'Is hij fris en vol tegelijk? Dat is typisch Chenin.',
 'Viognier':'Ruik je abrikoos?',
 'Viura':'Ruik je noten of vanille? Dan heeft hij hout gehad.',
};
const RAAD={
 'Chardonnay':['Waar komt een botersmaak in Chardonnay vandaan?',['Van de maker','Van de druif','Van de grond'],0,'De druif smaakt naar appel en citroen. Hoe de maker hem laat rijpen, geeft de boter en vanille.'],
 'Sauvignon Blanc':['Op de kaart staat Sancerre. Welke druif drink je?',['Chardonnay','Sauvignon Blanc','Riesling'],1,'Witte Sancerre is altijd Sauvignon Blanc. Een Touraine lijkt erop en is vaak goedkoper.'],
 'Riesling':['Wat betekent trocken?',['Fris','Zoet','Droog'],2,'Trocken is Duits voor droog. Zoek dat woord als je niet van zoet houdt.'],
 'Pinot Grigio':['Wat is dezelfde druif als Pinot Grigio?',['Pinot Gris','Pinot Noir','Chardonnay'],0,'Pinot Gris is de Franse naam. Die wijnen zijn vaak wat voller.'],
 'Verdejo':['Op de kaart staat Rueda. Welke druif verwacht je?',['Riesling','Verdejo','Pinot Grigio'],1,'Rueda is de streek en Verdejo de belangrijkste druif.'],
 'Loureiro':['Wat zegt ‘verde’ in Vinho Verde?',['De kleur','Dat hij jong is','De druif'],1,'Verde is groen, en staat hier voor jong en fris.'],
 'Picpoul':['Wat verwacht je van een Picpoul?',['Strak en fris','Zoet','Vol met hout'],0,'Vind je dat lekker, kijk dan ook eens naar Muscadet.'],
 'Grüner Veltliner':['Uit welk land komt Grüner Veltliner meestal?',['Duitsland','Oostenrijk','Italië'],1,'Zie je Oostenrijk op de kaart, dan is dit vaak de witte wijn.'],
 'Gewürztraminer':['Waar ruikt Gewürztraminer naar?',['Gras','Rozen en lychee','Boter'],1,'Eén keer geroken, en je herkent hem altijd.'],
 'Torrontés':['Uit welk land komt Torrontés?',['Spanje','Chili','Argentinië'],2,'Argentinië ken je van rode Malbec, dit is hun witte trots.'],
 'Silvaner':['Hoe heet de platte, bolle fles uit Franken?',['Magnum','Bocksbeutel','Karaf'],1,'Zie je die fles staan, dan is hij vrijwel zeker uit Franken.'],
 'Garganega':['Wat is Soave?',['Een druif','Een streek','Een merk'],1,'Soave is een stadje met wijngaarden eromheen. De druif heet Garganega.'],
 'Pinot Blanc':['Hoe heet Pinot Blanc in Duitsland?',['Weissburgunder','Silvaner','Grauburgunder'],0,'Grauburgunder is Pinot Gris. Weiss is wit, grau is grijs.'],
 'Falanghina':['Uit welk deel van Italië komt Falanghina?',['Het noorden','Het zuiden'],1,'Zuid-Italiaanse witte wijn is vaak zacht en rijp van smaak.'],
 'Chenin Blanc':['Waar groeit de meeste Chenin Blanc?',['Frankrijk','Zuid-Afrika','Spanje'],1,'In Frankrijk vind je hem langs de Loire, bijvoorbeeld als Vouvray.'],
 'Viognier':['Waar herken je Viognier aan?',['Abrikoos','Gras','Citroen'],0,'Ruik je abrikoos en bloemen, denk dan aan Viognier.'],
 'Viura':['Wat zegt Crianza op een etiket?',['Hij is zoet','Hij heeft gerust','Hij komt van zee'],1,'Crianza betekent dat de wijn eerst heeft gerust voordat hij de winkel in mocht.'],
};
const VRAGEN=[
 {k:'body',t:'In je mond',term:'body',o:[['min','Te licht'],['goed','Precies goed'],['plus','Te zwaar']]},
 {k:'zuur',t:'Fris of zuur',term:'zuren',o:[['min','Te weinig'],['goed','Precies goed'],['plus','Te zuur']]},
 {k:'zoet',t:'Droog of zoet',term:'restsuiker',o:[['min','Te droog'],['goed','Precies goed'],['plus','Te zoet']]},
 {k:'lekker',t:'Wat vond je lekker?',meer:1,o:[['fruit','Fruit'],['bloem','Bloemen'],['hout','Boter en vanille'],['weet','Weet niet']]},
 {k:'niet',t:'Wat vond je niet lekker?',meer:1,o:[['fruit','Fruit'],['bloem','Bloemen'],['hout','Boter en vanille'],['niets','Niets']]},
 {k:'vergelijk',t:'Lekkerder dan de vorige?',vanaf:2,o:[['ja','Ja'],['even','Even lekker'],['nee','Nee']]},
];
const VOORAF=[
 {k:'citroen',t:'Citroen of grapefruit',o:[['ja','Heerlijk'],['mwah','Gaat wel'],['nee','Te zuur']]},
 {k:'koffie',t:'Koffie',o:[['zwart','Zwart'],['melk','Met melk of suiker'],['geen','Drink ik niet']]},
 {k:'chocola',t:'Chocola',o:[['puur','Puur'],['melk','Melk'],['wit','Wit']]},
 {k:'eten',t:'Eten',o:[['licht','Licht en fris'],['stevig','Stevig en romig']]},
 {k:'wijn',t:'Welke witte wijn vind je al lekker?',o:[['vol','Chardonnay'],['fris','Sauvignon Blanc'],['aromatisch','Riesling'],['zacht','Pinot Grigio'],['weet','Weet niet']]},
];
/* Oefenkaarten: bekende en onbekende namen door elkaar. l = land, s = stijl. */
const KAARTEN={
 4:[['Château de Beaulieu, Mâcon-Villages','Frankrijk','vol'],['Bodega Los Olmos, Rueda','Spanje','fris'],['Weingut Hauser, Riesling trocken','Duitsland','aromatisch'],['Cantina Bellavista, Soave','Italië','zacht'],['Domaine du Moulin, Touraine','Frankrijk','fris'],['Casa Lunga, Pinot Grigio','Italië','zacht']],
 8:[['Quinta da Serra, Vinho Verde','Portugal','fris'],['Finca Alta, Rioja Blanco Crianza','Spanje','vol'],['Weingut Berger, Grüner Veltliner','Oostenrijk','aromatisch'],['Maison Laurent, Gewürztraminer','Frankrijk','aromatisch'],['Weingut Lindner, Weissburgunder','Duitsland','zacht'],['Kaapzicht Hoek, Chenin Blanc','Zuid-Afrika','vol']],
};

/* ---------- Rood ---------- */
const R_STIJL={licht:'Licht',zacht:'Zacht',kruidig:'Kruidig',stevig:'Stevig'};
const R_STIJLZIN={licht:'licht en fruitig',zacht:'zacht en rond',kruidig:'kruidig',stevig:'stevig en vol'};
/* streek:1 = het gaat om de streek; dezelfde druif nog een keer proeven is dan juist leerzaam. */
const ROOD=[
 {id:'pinotnoir',stijl:'licht',titel:'Zoek een Pinot Noir',rx:'pinot noir|pinot nero|spatburgunder',etiket:['Er staat <b>Pinot Noir</b> op.','Uit Duitsland heet hij <b>Spätburgunder</b>. Rode <b>Bourgogne</b> is ook goed.'],druif:'Pinot Noir',land:'Frankrijk',p:{body:2,zuur:4,tannine:2,eik:2},tip:['Famille Bougrier Pinot Noir','Gall & Gall','± € 9'],kaart:'Pinot Noir, Bourgogne of Spätburgunder'},
 {id:'primitivo',stijl:'zacht',titel:'Zoek een Primitivo',rx:'primitivo|zinfandel',etiket:['Er staat <b>Primitivo</b> op.','Meestal uit <b>Puglia</b>, de hak van Italië.'],druif:'Primitivo',land:'Italië',p:{body:4,zuur:2,tannine:2,eik:2},tip:['Riporta Primitivo','Gall & Gall','± € 7'],kaart:'Primitivo of Puglia'},
 {id:'rhone',stijl:'kruidig',titel:'Zoek een Côtes du Rhône',rx:'rhone|ventoux|gigondas|vacqueyras',etiket:['Er staat <b>Côtes du Rhône</b> of <b>Ventoux</b> op.','Dat zijn streken in het zuiden van Frankrijk.'],druif:'Grenache',land:'Frankrijk',p:{body:3,zuur:3,tannine:3,eik:1},tip:['Vidal-Fleury Ventoux','Gall & Gall','± € 9'],kaart:'Côtes du Rhône of Ventoux'},
 {id:'rioja',stijl:'stevig',titel:'Zoek een Rioja met hout',rx:'rioja',etiket:['Er staat <b>Rioja</b> op.','Met <b>Crianza</b> of <b>Reserva</b> erbij. Dan heeft hij op hout gerust.'],druif:'Tempranillo',land:'Spanje',p:{body:4,zuur:3,tannine:3,eik:4},tip:['Cune Crianza','Gall & Gall','± € 9'],kaart:'Rioja Crianza of Reserva'},
 {id:'beaujolais',stijl:'licht',alt:1,titel:'Zoek een Beaujolais',rx:'beaujolais|gamay|fleurie|morgon|brouilly',etiket:['Er staat <b>Beaujolais</b> op.','<b>Beaujolais-Villages</b> is vaak net iets voller.'],druif:'Gamay',land:'Frankrijk',p:{body:2,zuur:4,tannine:1,eik:1},tip:['Georges Duboeuf Beaujolais-Villages','Albert Heijn','± € 9'],kaart:'Beaujolais'},
 {id:'bardolino',stijl:'licht',titel:'Zoek een Bardolino of Valpolicella',rx:'bardolino|valpolicella|corvina',etiket:['Er staat <b>Bardolino</b> of <b>Valpolicella</b> op.','Laat <b>Ripasso</b> en <b>Amarone</b> nu staan. Die zijn veel voller.'],druif:'Corvina',land:'Italië',p:{body:2,zuur:3,tannine:2,eik:1},kaart:'Bardolino of Valpolicella'},
 {id:'barbera',stijl:'licht',titel:'Zoek een Barbera',rx:'barbera',etiket:['Er staat <b>Barbera</b> op.','Vaak met <b>d’Asti</b> of <b>d’Alba</b> erachter.'],druif:'Barbera',land:'Italië',p:{body:3,zuur:4,tannine:1,eik:1},tip:['Fontanafredda Briccotondo Barbera','Albert Heijn','± € 8'],kaart:'Barbera d’Asti of d’Alba'},
 {id:'merlot',stijl:'zacht',alt:1,titel:'Zoek een Merlot',rx:'merlot',etiket:['Er staat <b>Merlot</b> op.','Uit een warm land, zoals <b>Chili</b> of <b>Zuid-Afrika</b>.'],druif:'Merlot',land:'Zuid-Afrika',p:{body:3,zuur:2,tannine:2,eik:2},tip:['Welmoed Merlot','Albert Heijn','± € 6'],kaart:'Merlot'},
 {id:'nerodavola',stijl:'zacht',titel:'Zoek een Nero d’Avola',rx:'nero d.?avola',etiket:['Er staat <b>Nero d’Avola</b> op.','Uit <b>Sicilië</b>.'],druif:'Nero d’Avola',land:'Italië',p:{body:3,zuur:3,tannine:2,eik:1},tip:['Settesoli Nero d’Avola','Albert Heijn','± € 6'],kaart:'Nero d’Avola of Sicilia'},
 {id:'montepulciano',stijl:'zacht',titel:'Zoek een Montepulciano d’Abruzzo',rx:'montepulciano',etiket:['Er staat <b>Montepulciano d’Abruzzo</b> op.','Abruzzo ligt in het midden van Italië, aan zee.'],druif:'Montepulciano',land:'Italië',p:{body:3,zuur:3,tannine:3,eik:1},kaart:'Montepulciano d’Abruzzo'},
 {id:'syrah',stijl:'kruidig',titel:'Zoek een Syrah of Shiraz',rx:'syrah|shiraz',etiket:['Er staat <b>Syrah</b> of <b>Shiraz</b> op.','Dat is dezelfde druif.'],druif:'Syrah',land:'Frankrijk',p:{body:4,zuur:3,tannine:3,eik:2},kaart:'Syrah of Shiraz'},
 {id:'chianti',stijl:'kruidig',alt:1,titel:'Zoek een Chianti',rx:'chianti|sangiovese',etiket:['Er staat <b>Chianti</b> op.','Bij <b>Chianti Classico</b> zie je een zwarte haan op de fles.'],druif:'Sangiovese',land:'Italië',p:{body:3,zuur:4,tannine:3,eik:2},tip:['Piccini Chianti Classico','Gall & Gall','± € 7'],kaart:'Chianti of Sangiovese'},
 {id:'monastrell',stijl:'kruidig',titel:'Zoek een Monastrell',rx:'monastrell|mourvedre|jumilla|yecla',etiket:['Er staat <b>Monastrell</b> of <b>Jumilla</b> op.','Jumilla is de streek, Monastrell de druif.'],druif:'Monastrell',land:'Spanje',p:{body:4,zuur:2,tannine:3,eik:2},kaart:'Monastrell of Jumilla'},
 {id:'carmenere',stijl:'kruidig',titel:'Zoek een Carménère',rx:'carmenere',etiket:['Er staat <b>Carménère</b> op.','Bijna altijd uit <b>Chili</b>.'],druif:'Carménère',land:'Chili',p:{body:4,zuur:2,tannine:3,eik:2},tip:['Novas Carménère','Albert Heijn','± € 8'],kaart:'Carménère'},
 {id:'cabernet',stijl:'stevig',alt:1,titel:'Zoek een Cabernet Sauvignon',rx:'cabernet sauvignon',etiket:['Er staat <b>Cabernet Sauvignon</b> op.','Bijvoorbeeld uit <b>Chili</b>, <b>Australië</b> of <b>Zuid-Afrika</b>.'],druif:'Cabernet Sauvignon',land:'Chili',p:{body:4,zuur:3,tannine:4,eik:3},tip:['Casillero del Diablo Cabernet Sauvignon','Albert Heijn','± € 7'],kaart:'Cabernet Sauvignon'},
 {id:'bordeaux',stijl:'stevig',streek:1,titel:'Zoek een Bordeaux',rx:'bordeaux|medoc|saint-emilion|pomerol|graves',etiket:['Er staat <b>Bordeaux</b> of <b>Médoc</b> op.','De druif staat er vaak niet bij.'],druif:'Cabernet Sauvignon',land:'Frankrijk',p:{body:4,zuur:3,tannine:4,eik:3},tip:['Château David Médoc','Gall & Gall','± € 9'],kaart:'Bordeaux of Médoc',waarom:'Stevig en vol, en een van de bekendste namen op elke wijnkaart.'},
 {id:'malbec',stijl:'stevig',titel:'Zoek een Malbec',rx:'malbec|cahors',etiket:['Er staat <b>Malbec</b> op.','Vaak uit <b>Mendoza</b>, in Argentinië.'],druif:'Malbec',land:'Argentinië',p:{body:4,zuur:2,tannine:3,eik:2},tip:['Argento Organic Malbec','Gall & Gall','± € 9'],kaart:'Malbec of Mendoza'},
 {id:'ribera',stijl:'stevig',streek:1,titel:'Zoek een Ribera del Duero',rx:'ribera del duero',etiket:['Er staat <b>Ribera del Duero</b> op.','<b>Roble</b> of <b>Crianza</b> betekent dat er hout bij kwam.'],druif:'Tempranillo',land:'Spanje',p:{body:4,zuur:3,tannine:4,eik:3},tip:['Protos Roble','Albert Heijn','± € 10'],kaart:'Ribera del Duero',waarom:'Dezelfde druif als Rioja, uit een andere streek. Proef jij verschil?'},
 {id:'nebbiolo',stijl:'stevig',titel:'Zoek een Nebbiolo',rx:'nebbiolo|barolo|barbaresco',etiket:['Er staat <b>Nebbiolo</b> op, vaak met <b>Langhe</b> of <b>d’Alba</b>.','<b>Barolo</b> is dezelfde druif, maar duurder.'],druif:'Nebbiolo',land:'Italië',p:{body:3,zuur:4,tannine:5,eik:2},kaart:'Nebbiolo, Langhe of Barolo'},
];
/* De eerste regel die past wint. Herkenbare streken gaan voor, want daar zitten vaak meerdere druiven door elkaar. */
const R_STIJLRX=[['stevig',/amarone|rioja|ribera del duero|bordeaux|medoc|saint-emilion|pomerol/],['kruidig',/chianti|sangiovese|vino nobile|rhone|ventoux|gigondas|vacqueyras|corbieres|minervois/],
 ['stevig',/cabernet sauvignon|tempranillo|malbec|cahors|nebbiolo|barolo|barbaresco|douro|touriga|tannat/],['zacht',/ripasso|primitivo|zinfandel|merlot|nero d.?avola|montepulciano|negroamaro/],
 ['licht',/pinot noir|pinot nero|spatburgunder|gamay|beaujolais|bardolino|valpolicella|corvina|barbera|dolcetto|bourgogne/],['kruidig',/syrah|shiraz|grenache|garnacha|carignan|mourvedre|monastrell|carmenere|pinotage|languedoc/]];
const R_DRUIF={
 'Pinot Noir':'Een druif met een dunne schil. Daarom is de wijn licht van kleur en zacht, met aardbei en kers.',
 'Gamay':'Gamay geeft licht rood dat naar rood fruit smaakt. Er zit weinig tannine in, dus je mond wordt nauwelijks droog.',
 'Corvina':'Corvina smaakt naar zure kersen en is meestal licht. Hij wordt bijna altijd gemengd met andere druiven uit de buurt.',
 'Barbera':'Barbera is donker van kleur, maar fris van smaak. Veel zuren, weinig tannine en veel rood fruit.',
 'Primitivo':'Primitivo rijpt vroeg en wordt heel rijp. Je proeft pruimen en jam, soms met een klein zoetje.',
 'Merlot':'Merlot is zacht en rond, met pruim en donker fruit. Veel mensen vinden hem makkelijk te drinken.',
 'Nero d’Avola':'De bekendste rode druif van Sicilië. Je proeft rijpe kersen en pruimen, met iets van kruiden.',
 'Montepulciano':'Donker van kleur, met zwarte kersen en een zachte smaak. Vaak een vriendelijke wijn voor weinig geld.',
 'Grenache':'Grenache houdt van warmte. Hij smaakt naar rijpe aardbei met wat peper, en wordt vaak gemengd met Syrah.',
 'Syrah':'Syrah smaakt naar bramen en zwarte peper. In warme landen is hij rijper en zachter dan in Frankrijk.',
 'Carignan':'Een stevige druif met rood fruit en kruiden. Hij groeit veel in Zuid-Frankrijk en zit meestal in een mengsel.',
 'Sangiovese':'De bekendste rode druif van Italië. Je proeft zure kers en gedroogde kruiden, met frisse zuren.',
 'Monastrell':'Een druif met een dikke schil, die van hitte houdt. Je proeft braam, pruim en kruiden.',
 'Carménère':'Donker en zacht, met pruim en vaak iets groens, zoals paprika. Dat groene is typisch voor deze druif.',
 'Tempranillo':'De bekendste rode druif van Spanje. Je proeft kers en pruim. Temprano betekent vroeg, want hij is vroeg rijp.',
 'Cabernet Sauvignon':'Een kleine druif met een dikke schil. Dat geeft veel kleur en tannine. Je proeft zwarte bes.',
 'Malbec':'Malbec is diep paars, met pruim en braam. Vol van smaak, maar meestal zachter dan Cabernet.',
 'Nebbiolo':'De wijn ziet er licht uit, maar je mond wordt er flink droog van. Je ruikt rozen en kersen.',
};
const R_ALIAS={shiraz:'Syrah',garnacha:'Grenache',zinfandel:'Primitivo',spatburgunder:'Pinot Noir','pinot nero':'Pinot Noir',mourvedre:'Monastrell',"nero d'avola":'Nero d’Avola',"tinta de toro":'Tempranillo'};
const R_STREEK=[
 [/beaujolais|fleurie|morgon|brouilly/,'Beaujolais','Beaujolais ligt net boven Lyon. De heuvels hebben veel graniet. Bijna alle wijn is hier rood, van Gamay.'],
 [/bourgogne|burgundy/,'Bourgogne','Bourgogne ligt in het oosten van Frankrijk. Het is er vrij koel, daarom blijft Pinot Noir hier licht en fris.'],
 [/bordeaux|medoc|saint-emilion|pomerol/,'Bordeaux','Bordeaux ligt bij de Atlantische Oceaan. Makers mengen er meestal Merlot en Cabernet. Op het etiket staat het kasteel, niet de druif.'],
 [/rhone|ventoux|gigondas|vacqueyras/,'Rhône','De Rhône stroomt door Zuidoost-Frankrijk. In het zuiden is het warm en waait de harde mistral. Dat geeft rijpe, kruidige wijn.'],
 [/languedoc|pays d.?oc|corbieres|minervois|aude/,'Languedoc','De Languedoc ligt in Zuid-Frankrijk, aan zee. Veel zon en wilde kruiden. Hier vind je veel goede wijn voor weinig geld.'],
 [/cahors/,'Cahors','Cahors ligt in Zuidwest-Frankrijk. Hier komt Malbec oorspronkelijk vandaan.'],
 [/rioja/,'Rioja','Rioja ligt in het noorden van Spanje. Bergen beschermen de druiven. De wijn rust hier vaak lang op houten vaten.'],
 [/ribera del duero/,'Ribera del Duero','Deze streek ligt hoog, op zo’n 800 meter. Hete dagen en koude nachten geven stevige wijn.'],
 [/jumilla|yecla|alicante|murcia/,'Jumilla','Jumilla ligt in het droge zuidoosten van Spanje. De druiven krijgen veel zon en weinig water, dus de smaak is krachtig.'],
 [/la mancha|castilla/,'Midden-Spanje','Dit is de droge hoogvlakte in het midden van Spanje. Warme zomers geven rijpe, zachte wijn.'],
 [/piemonte|piedmont|barolo|barbaresco|alba|asti|langhe/,'Piemonte','Piemonte ligt in Noordwest-Italië, aan de voet van de Alpen. In de herfst hangt er vaak mist tussen de heuvels.'],
 [/toscan|tuscan|chianti|montalcino/,'Toscane','Toscane ligt in het midden van Italië. Warme dagen en koele heuvels geven rijp fruit én frisse zuren.'],
 [/venet|bardolino|valpolicella|verona/,'Veneto','De Veneto ligt in Noordoost-Italië. Bij het Gardameer is het zacht weer, en de rode wijn is er vaak licht.'],
 [/puglia|salento/,'Puglia','Puglia is de hak van de laars van Italië. Het is er heet en droog, dus de druiven worden heel rijp.'],
 [/sicili/,'Sicilië','Sicilië is een groot, zonnig eiland. Wind van zee koelt de druiven een beetje af.'],
 [/abruzz/,'Abruzzo','Abruzzo ligt tussen de bergen en de Adriatische Zee. Overdag zon, ’s nachts koele berglucht.'],
 [/mendoza|argentini/,'Mendoza','Mendoza ligt in Argentinië, hoog tegen de Andes. Veel zon en koude nachten geven rijpe wijn die toch fris blijft.'],
 [/chili|chile|maipo|colchagua/,'Chili','Chili ligt tussen de Andes en de oceaan. Veel zon en koele wind geven rijpe wijn voor een nette prijs.'],
 [/australi|barossa/,'Australië','In Australië is het vaak warm. De rode wijn is er rijp en vol, en Shiraz is de bekendste.'],
 [/stellenbosch|swartland|zuid-afrika|south africa|western cape/,'Zuid-Afrika','Bij Kaapstad is het warm, maar wind van zee koelt de druiven. De wijn is rijp en vaak wat rokerig.'],
 [/californi|verenigde staten|usa/,'Californië','In Californië schijnt veel zon. De rode wijn is er vol, zacht en rijp.'],
 [/douro|alentejo|portugal/,'Portugal','Portugal heeft veel eigen druiven, die vaak samen in één wijn gaan. De rode wijn is er meestal stevig.'],
 [/duitsland|germany|ahr|baden/,'Duitsland','Duitsland is koel, dus rode wijn is er licht en fris. De bekendste is Spätburgunder.'],
 [/frankrijk|france/,'Frankrijk','Op Franse etiketten staat vaak de streek en niet de druif. De streek vertelt je welke druif erin zit.'],
 [/spanje|spain/,'Spanje','Spanje is warm en heeft heel veel wijngaarden. Rood is er vaak rijp, en rust regelmatig op hout.'],
 [/italie|italy/,'Italië','Italië heeft honderden eigen druiven. Bijna elke streek heeft zijn eigen rode wijn.'],
];
const R_VERHAAL={
 'Pinot Noir':['Lastig, daarom vaak duurder','Door de dunne schil gaat er snel iets mis in de wijngaard. Goede Pinot Noir kost daarom vaak wat meer.'],
 'Gamay':['Feestje in november','Op de derde donderdag van november komt de Beaujolais Nouveau uit. Die wijn is dan pas een paar weken oud.'],
 'Corvina':['Van licht naar zwaar','Droog je dezelfde druiven een paar maanden, dan maak je er Amarone van. Dat is een zware, dure wijn.'],
 'Barbera':['Tip voor de wijnkaart','Piemonte is beroemd om de dure Barolo. Barbera komt uit dezelfde streek en is vaak veel goedkoper.'],
 'Primitivo':['Twee namen, één druif','In Californië heet hij Zinfandel. Pas na DNA-onderzoek wisten ze zeker dat het dezelfde druif is.'],
 'Merlot':['Vernoemd naar een vogel','De naam komt waarschijnlijk van merle, Frans voor merel. Misschien door de kleur, misschien omdat merels de druiven eten.'],
 'Nero d’Avola':['Zwart uit Avola','De naam betekent: de zwarte uit Avola. Dat is een stadje in het zuidoosten van Sicilië.'],
 'Montepulciano':['Let op de naam','Vino Nobile di Montepulciano is iets anders. Dat is wijn uit het stadje Montepulciano, van Sangiovese.'],
 'Grenache':['Tip voor de wijnkaart','Op de kaart zie je zelden Grenache staan. Zoek naar Côtes du Rhône, of naar Garnacha uit Spanje.'],
 'Syrah':['Twee namen, één druif','In Australië heet hij Shiraz. Die is vaak voller en rijper dan een Franse Syrah.'],
 'Carignan':['Oude stokken','Oude wijnstokken geven minder druiven, maar vaak met meer smaak. Van Carignan staan er in Zuid-Frankrijk nog veel.'],
 'Sangiovese':['De zwarte haan','Een zwarte haan op de fles betekent Chianti Classico: uit het oude hart van de streek.'],
 'Monastrell':['Twee namen, één druif','In Frankrijk heet hij Mourvèdre. Daar zit hij vaak in een mengsel, in Spanje drink je hem ook puur.'],
 'Carménère':['Jaren verwisseld','In Chili dachten ze lang dat het Merlot was. Pas in 1994 ontdekte iemand dat het een andere druif was.'],
 'Tempranillo':['Etiket lezen','Crianza, Reserva, Gran Reserva: hoe verder in dit rijtje, hoe langer de wijn heeft gerust.'],
 'Cabernet Sauvignon':['Bijzondere ouders','Hij is een kind van de blauwe Cabernet Franc en de witte Sauvignon Blanc. Dat gebeurde lang geleden, vanzelf.'],
 'Malbec':['Verhuisd naar Argentinië','Malbec komt uit Frankrijk, maar werd in Argentinië beroemd. Daar staat er nu het meeste van.'],
 'Nebbiolo':['Vernoemd naar mist','De naam komt waarschijnlijk van nebbia, Italiaans voor mist. Die hangt in de herfst vaak tussen de wijngaarden.'],
};
const R_LETOP={
 'Pinot Noir':'Houd het glas tegen het licht. Kun je erdoorheen kijken?',
 'Gamay':'Hoe voelt je mond na het slikken? Bij Gamay wordt hij nauwelijks droog.',
 'Corvina':'Proef je zure kersen?',
 'Barbera':'Loopt het water je in de mond? Dat zijn de zuren.',
 'Primitivo':'Lijkt hij een beetje zoet? Vaak is dat vooral het rijpe fruit.',
 'Merlot':'Let op hoe zacht hij voelt. Glijdt hij makkelijk weg?',
 'Nero d’Avola':'Is het fruit fris of juist rijp, zoals jam?',
 'Montepulciano':'Kijk naar de kleur. Hij is vaak bijna paars.',
 'Grenache':'Zoek de peper. Je voelt hem vaak pas aan het eind.',
 'Syrah':'Ruik je zwarte peper?',
 'Carignan':'Ruik je kruiden, zoals tijm of laurier?',
 'Sangiovese':'Let op twee dingen: frisse zuren en een droge mond.',
 'Monastrell':'Is de smaak zwaar of juist soepel? Neem rustig een tweede slok.',
 'Carménère':'Ruik je iets groens, zoals paprika?',
 'Tempranillo':'Ruik je vanille of kokos? Dat komt van het houten vat.',
 'Cabernet Sauvignon':'Ga met je tong langs je tanden. Voelt het stroef? Dat is tannine.',
 'Malbec':'Voelt hij vol, zonder dat je mond erg droog wordt?',
 'Nebbiolo':'Kijk eerst: lichte kleur. Proef dan: wordt je mond droog? Dat verrast bijna iedereen.',
};
const R_RAAD={
 'Pinot Noir':['Op de kaart staat rode Bourgogne. Welke druif verwacht je?',['Merlot','Pinot Noir','Syrah'],1,'Rode Bourgogne is bijna altijd Pinot Noir. Een Duitse Spätburgunder is dezelfde druif.'],
 'Gamay':['Welke druif zit er in rode Beaujolais?',['Gamay','Grenache','Malbec'],0,'Zoek je iets lichts op de kaart, dan is Beaujolais een veilige keuze.'],
 'Corvina':['Welke is het lichtst?',['Amarone','Ripasso','Bardolino'],2,'Ripasso en Amarone zijn van dezelfde druiven, maar veel voller.'],
 'Barbera':['Wat verwacht je van een Barbera?',['Fris en fruitig','Zwaar met veel hout','Zoet'],0,'Veel zuren en weinig tannine maken hem fris en soepel.'],
 'Primitivo':['Hoe heet Primitivo in Californië?',['Merlot','Shiraz','Zinfandel'],2,'Zie je Zinfandel op de kaart, dan weet je ongeveer wat je krijgt.'],
 'Merlot':['Welke druif staat het meest in Bordeaux?',['Merlot','Malbec','Pinot Noir'],0,'Veel mensen denken aan Cabernet, maar er staat meer Merlot.'],
 'Nero d’Avola':['Van welk eiland komt Nero d’Avola?',['Sardinië','Sicilië','Corsica'],1,'Staat er Sicilia op een rode wijn, dan is het vaak Nero d’Avola.'],
 'Montepulciano':['Wat is Abruzzo in Montepulciano d’Abruzzo?',['De maker','De druif','De streek'],2,'Eerst de druif, dan de streek. Zo werkt het ook bij Barbera d’Asti.'],
 'Grenache':['Hoe heet Grenache in Spanje?',['Garnacha','Tempranillo','Monastrell'],0,'Spaanse Garnacha is vaak een voordelige keuze als je van de Rhône houdt.'],
 'Syrah':['Wat is het verschil tussen Syrah en Shiraz?',['De druif','De kleur','Alleen de naam'],2,'Het is dezelfde druif. Shiraz op het etiket belooft vaak een rijpere, vollere wijn.'],
 'Carignan':['Op het etiket staat Corbières. Wat is dat?',['Een druif','Een streek','Een kasteel'],1,'Corbières ligt in de Languedoc. De wijn is er meestal kruidig en stevig.'],
 'Sangiovese':['Welk dier staat op een Chianti Classico?',['Een haan','Een paard','Een stier'],0,'De zwarte haan is het teken van de makers uit het oude hart van Chianti.'],
 'Monastrell':['Je leest Jumilla op een etiket. Uit welk land komt de wijn?',['Italië','Spanje','Portugal'],1,'Jumilla ligt in het zuidoosten van Spanje, en rood is er meestal Monastrell.'],
 'Carménère':['Met welke druif werd Carménère in Chili lang verward?',['Merlot','Syrah','Malbec'],0,'De planten lijken op elkaar. Carménère wordt alleen veel later rijp.'],
 'Tempranillo':['Welke heeft het langst gerust?',['Crianza','Gran Reserva','Reserva'],1,'Crianza is het kortst, daarna Reserva, en Gran Reserva rust het langst.'],
 'Cabernet Sauvignon':['Waar komt dat droge gevoel in je mond vandaan?',['Van tannine','Van suiker','Van alcohol'],0,'Tannine zit in de schil en pitten. Sterke thee geeft hetzelfde gevoel.'],
 'Malbec':['Waar komt Malbec oorspronkelijk vandaan?',['Argentinië','Frankrijk','Spanje'],1,'Uit Zuidwest-Frankrijk. Daar heet de wijn vaak Cahors.'],
 'Nebbiolo':['Welke bekende wijn is altijd van Nebbiolo?',['Chianti','Rioja','Barolo'],2,'Een Langhe Nebbiolo komt uit dezelfde buurt en is vaak veel goedkoper.'],
};
const R_VRAGEN=[
 {k:'body',t:'In je mond',term:'body',o:[['min','Te licht'],['goed','Precies goed'],['plus','Te zwaar']]},
 {k:'tannine',t:'Werd je mond droog?',term:'tannine',o:[['min','Mag meer'],['goed','Precies goed'],['plus','Te droog']]},
 {k:'zuur',t:'Fris of zuur',term:'zuren',o:[['min','Te weinig'],['goed','Precies goed'],['plus','Te zuur']]},
 {k:'lekker',t:'Wat vond je lekker?',meer:1,o:[['fruit','Fruit'],['kruid','Kruiden of peper'],['hout','Hout en vanille'],['weet','Weet niet']]},
 {k:'niet',t:'Wat vond je niet lekker?',meer:1,o:[['fruit','Fruit'],['kruid','Kruiden of peper'],['hout','Hout en vanille'],['niets','Niets']]},
 VRAGEN[VRAGEN.length-1],
];
const R_VOORAF=[
 {k:'koffie',t:'Koffie',o:[['zwart','Zwart'],['melk','Met melk of suiker'],['geen','Drink ik niet']]},
 {k:'chocola',t:'Chocola',o:[['puur','Puur'],['melk','Melk'],['wit','Wit']]},
 {k:'citroen',t:'Citroen of grapefruit',o:[['ja','Heerlijk'],['mwah','Gaat wel'],['nee','Te zuur']]},
 {k:'eten',t:'Eten',o:[['licht','Licht en fris'],['stevig','Stevig en romig']]},
 {k:'wijn',t:'Welke rode wijn vind je al lekker?',o:[['licht','Pinot Noir'],['zacht','Merlot'],['kruidig','Côtes du Rhône'],['stevig','Rioja'],['weet','Weet niet']]},
];
const R_KAARTEN={
 4:[['Domaine du Moulin, Beaujolais-Villages','Frankrijk','licht'],['Bodega Los Olmos, Rioja Crianza','Spanje','stevig'],['Cantina Bellavista, Primitivo Puglia','Italië','zacht'],['Château de la Tour Basse, Côtes du Rhône','Frankrijk','kruidig'],['Viña Montes Altos, Merlot','Chili','zacht'],['Finca Alta, Malbec Mendoza','Argentinië','stevig']],
 8:[['Weingut Lindner, Spätburgunder','Duitsland','licht'],['Casa Lunga, Chianti Classico','Italië','kruidig'],['Château Belle Rive, Médoc','Frankrijk','stevig'],['Tenuta del Sole, Nero d’Avola','Italië','zacht'],['Bodega San Roque, Ribera del Duero','Spanje','stevig'],['Finca del Monte, Jumilla','Spanje','kruidig']],
};

/* Alles per kleur bij elkaar. as = de smaakassen, balk = hoe ze op het scherm heten. */
const SETS={
 Wit:{lijst:WIT,stijl:STIJL,zin:STIJLZIN,rx:STIJLRX,druif:DRUIF,alias:{},streek:STREEK,verhaal:VERHAAL,letop:LETOP,raad:RAAD,vragen:VRAGEN,vooraf:VOORAF,kaarten:KAARTEN,as:['body','zuur','zoet','eik'],
  balk:[['body','Licht','Vol'],['zuur','Zacht','Fris'],['zoet','Droog','Zoet'],['eik','Geen hout','Hout']],bijv:'witte',hout:'de boter en vanille',
  schenk:{vol:'10 tot 12 graden: 20 minuten voor het schenken uit de koelkast',_:'7 tot 10 graden: zo uit de koelkast is goed'},
  gok:p=>(+p.eik||0)>=3||(+p.body||0)>=4?'vol':(+p.zuur||0)>=4?'fris':'zacht',
  // Zacht beginnen; wie van zuur houdt, begint fris.
  orde:v=>v.citroen==='ja'?['sauvignon','pinotgrigio','chardonnay','riesling']:['pinotgrigio','sauvignon','chardonnay','riesling']},
 Rood:{lijst:ROOD,stijl:R_STIJL,zin:R_STIJLZIN,rx:R_STIJLRX,druif:R_DRUIF,alias:R_ALIAS,streek:R_STREEK,verhaal:R_VERHAAL,letop:R_LETOP,raad:R_RAAD,vragen:R_VRAGEN,vooraf:R_VOORAF,kaarten:R_KAARTEN,as:['body','zuur','tannine','eik'],
  balk:[['body','Licht','Vol'],['zuur','Zacht','Fris'],['tannine','Soepel','Stroef'],['eik','Geen hout','Hout']],bijv:'rode',hout:'het hout en de vanille',
  schenk:{licht:'13 tot 15 graden: leg hem een half uur in de koelkast',_:'16 tot 18 graden: iets koeler dan een warme kamer'},
  gok:p=>(+p.tannine||0)>=4||(+p.eik||0)>=3?'stevig':(+p.body||3)<=2?'licht':'zacht',
  // Van licht naar stevig, zodat elke wijn een stapje voller is.
  orde:()=>['pinotnoir','primitivo','rhone','rioja']},
};
const S=k=>SETS[k]||SETS.Wit;

const tekst=w=>fold([w.naam,(w.druiven||[]).join(' '),w.appellatie,w.streek].join(' | '));
function stijlVan(w){const c=S(w.kleur),h=tekst(w);for(const [s,rx] of c.rx)if(rx.test(h))return{stijl:s,zeker:true};
  return{stijl:c.gok(w.profiel||{}),zeker:false}}
function past(o,w,stap){ // de eerste vier stappen gaan om de stijl, daarna om precies deze wijn
  if(!w||w.kleur!==(o.kleur||'Wit'))return false;
  if(stap<=4){const s=stijlVan(w);return s.zeker&&s.stijl===o.stijl}
  return new RegExp(o.rx).test(tekst(w))&&(!o.landrx||new RegExp(o.landrx).test(fold(w.land)))}
function druifVan(w,o){const c=S(w.kleur),h=tekst(w),namen=[...Object.keys(c.druif).map(d=>[fold(d),d]),...Object.entries(c.alias)];
  const vind=t=>(namen.find(n=>t.includes(n[0]))||[])[1];
  for(const d of w.druiven||[]){const v=vind(fold(d));if(v)return v} // de eerstgenoemde druif is meestal de belangrijkste
  const n=vind(h);if(n)return n;
  const v=c.lijst.find(x=>new RegExp(x.rx).test(h)&&!x.landrx);return v?v.druif:(o&&past(o,w,9)?o.druif:'')}
/* Het woord dat je op een wijnkaart zoekt. */
function kaartVan(w,druif){const l=S(w.kleur).lijst,v=l.find(o=>o.streek&&past({...o,kleur:w.kleur},w,9))||l.find(o=>o.druif===druif);return v?v.kaart:''}
function streekVan(w){const l=S(w.kleur).streek,h=fold([w.appellatie,w.streek,w.naam].join(' | ')),d=fold(w.land);
  for(const x of l)if(x[0].test(h))return x;for(const x of l)if(x[0].test(d))return x;return null}
/* Lesje bij deze fles, opgebouwd uit losse stukjes. Wat we niet weten, laten we weg. */
function les(w,o){const c=S(w.kleur),d=druifVan(w,o),s=streekVan(w),v=c.verhaal[d],u=[];
  if(c.druif[d])u.push(['De druif',c.druif[d]]);if(s)u.push(['De streek',s[2]]);if(v)u.push(v);
  return{druif:d,streek:s?s[1]:'',stukjes:u,letop:c.letop[d]||'Ruik eerst, neem dan een slok. Wat valt je het eerst op?',
    schenk:c.schenk[stijlVan(w).stijl]||c.schenk._,raad:c.raad[d]||null}}

const opdracht=(id,kleur='Wit')=>({...JSON.parse(JSON.stringify(S(kleur).lijst.find(x=>x.id===id))),kleur});
function nieuwPlan(vooraf,kleur='Wit'){const c=S(kleur),v=vooraf||{};
  return{versie:VERSIE,kleur,vooraf:v,vragen:c.vragen,oefen:c.kaarten,stappen:c.orde(v).map(id=>opdracht(id,kleur))}}

/* Voortgang volgt altijd uit het plan en de bewaarde regels, van oud naar nieuw. */
function staat(t){
  const st={},extra=[],oefen={},raad={};let gestopt=false,verslag=null;
  t.plan.stappen.forEach((o,i)=>st[i+1]={n:i+1,o,proef:null,concept:{}});
  for(const r of t.log){const n=r.stap,d=r.data||{};
    if(r.soort==='opdracht'){if(!st[n])st[n]={n,o:d.o,proef:null,concept:{}};else if(!st[n].proef)st[n].o=d.o}
    else if(r.soort==='antwoord'){if(st[n]){if(st[n].concept.wijn!==d.wijn)st[n].concept={wijn:d.wijn};st[n].concept[d.k]=d.v}}
    else if(r.soort==='proef'){if(d.extra)extra.push(d);else if(st[n]){st[n].proef=d;st[n].concept={}}}
    else if(r.soort==='ongeldig'){if(st[n]){st[n].proef=null;st[n].concept={}}}
    else if(r.soort==='oefen')oefen[n]=d;else if(r.soort==='raad')raad[n]=d;
    else if(r.soort==='verslag')verslag=d;else if(r.soort==='gestopt')gestopt=true;else if(r.soort==='hervat')gestopt=false}
  const lijst=Object.values(st).sort((a,b)=>a.n-b.n),klaar=lijst.filter(s=>s.proef);
  return{kleur:t.plan.kleur||'Wit',lijst,klaar,extra,oefen,raad,gestopt,verslag,aantal:klaar.length,open:lijst.filter(s=>!s.proef)}}

/* Smaak uit alles wat geproefd is, ook buiten de tocht. */
function smaak(s,vooraf,buiten){
  const alle=[...s.klaar.map(x=>x.proef),...s.extra,...(buiten||[]).map(b=>({...b,licht:true}))];
  const c=S(s.kleur),as={};
  for(const k of c.as){let som=0,gew=0;
    for(const p of alle){const v=+((p.p||{})[k])||0,st=(+p.sterren||0);if(!v||!st)continue;
      const a=p.a||{};let doel=v,g=st>=4?1:st>=3?.5:.15;
      if(k!=='eik'){if(a[k]==='min'){doel=v+1;g=1}else if(a[k]==='plus'){doel=v-1;g=1}else if(a[k]==='goed')g=1.2}
      else{const l=a.lekker||[],n=a.niet||[];if(l.includes('hout')){doel=Math.max(v,4);g=1.5}if(n.includes('hout')){doel=1;g=1.5}}
      if(p.licht)g*=.5;som+=doel*g;gew+=g}
    let begin=k==='eik'?2:3,bg=.6;if(k==='zoet')begin=1.5;
    if(vooraf){if(k==='zuur'&&vooraf.citroen)begin=vooraf.citroen==='ja'?4:vooraf.citroen==='nee'?2:3;if(k==='body'&&vooraf.eten)begin=vooraf.eten==='stevig'?4:2;if(k==='zoet'&&vooraf.koffie)begin=vooraf.koffie==='zwart'?1.2:2;
      if(k==='tannine')begin+=({zwart:.5,melk:-.5}[vooraf.koffie]||0)+({puur:.5,melk:-.5,wit:-.5}[vooraf.chocola]||0)}
    as[k]=Math.max(1,Math.min(5,(som+begin*bg)/(gew+bg)))}
  const st={};
  for(const k of Object.keys(c.stijl)){const l=alle.filter(p=>p.stijl===k&&+p.sterren);
    const g=l.reduce((t,p)=>t+(p.licht?.5:1),0),v=l.reduce((t,p)=>t+p.sterren*(p.licht?.5:1),0);
    const start=3+(vooraf&&vooraf.wijn===k?.5:0);st[k]={score:(v+start)/(g+1),n:l.length,hoog:l.filter(p=>p.sterren>=4).length}}
  const rang=Object.keys(st).sort((a,b)=>st[b].score-st[a].score);
  return{kleur:s.kleur,as,st,rang,alle}}
const afstand=(p,as)=>Object.keys(as).reduce((t,k)=>t+Math.abs((p[k]||2)-as[k]),0)/4;
const punt=(o,sm)=>sm.st[o.stijl].score-afstand(o.p,sm.as)*.9;

/* Volgende opdracht: 5 t/m 7 dicht bij je beste stijl, 8 een stap opzij, daarna weer dichtbij. */
function kies(s,sm,n,ook,huis){ // huis: ongeproefde flessen die al klaarliggen, die gaan voor
  const c=S(s.kleur),STIJLZIN=c.zin,vast=c.lijst;
  const gehad=new Set([...s.lijst.map(x=>x.o.id),...(ook||[])]);
  const druiven=new Set(sm.alle.map(p=>p.druif).filter(Boolean)),landen=new Set(sm.alle.map(p=>fold(p.land)).filter(Boolean));
  let over=vast.filter(o=>!gehad.has(o.id));if(!over.length)over=vast.filter(o=>!(ook||[]).includes(o.id));
  const top=sm.rang[0];
  const w=o=>{let x=punt(o,sm);if(!o.landrx&&!o.streek&&druiven.has(o.druif))x-=2;if((huis||[]).some(w=>past({...o,kleur:s.kleur},w,9)))x+=.8;
    if(n===8){if(o.stijl===top)x-=1.2;if(!landen.has(fold(o.land)))x+=.6}
    else{if(o.stijl===top)x+=.5;const zelfde=s.lijst.filter(y=>y.n>4&&y.o.stijl===o.stijl).length;if(zelfde>=2)x-=.6}
    return x};
  const o=JSON.parse(JSON.stringify(over.slice().sort((a,b)=>w(b)-w(a))[0]));
  o.kleur=s.kleur;if(o.waarom)return o;
  o.waarom=n===8?`Een verrassing: ${STIJLZIN[o.stijl]}, en iets wat je nog niet had.`:o.stijl===top?`Ook ${STIJLZIN[o.stijl]}, maar met een andere druif of uit een ander land.`:`Een andere stijl die dicht bij jouw smaak ligt: ${STIJLZIN[o.stijl]}.`;
  return o}
function anders(s,sm,stap){ // ‘niet te vinden’: zelfde stijl, andere wijn
  const nu=s.lijst.find(x=>x.n===stap).o,gehad=new Set(s.lijst.map(x=>x.o.id));
  const vast=S(s.kleur).lijst,c=vast.filter(o=>o.stijl===nu.stijl&&!gehad.has(o.id)&&!(nu.niet||[]).includes(o.id));
  let o=stap<=4?(c.find(x=>x.alt)||c[0]):c.sort((a,b)=>punt(b,sm)-punt(a,sm))[0];
  if(!o)o=stap<=4?vast.find(x=>x.stijl===nu.stijl&&x.id!==nu.id):kies(s,sm,stap,[nu.id]);
  return{...JSON.parse(JSON.stringify(o)),kleur:s.kleur,niet:[...(nu.niet||[]),nu.id],waarom:o.waarom||(nu.streek?'':nu.waarom)}}
/* Klaar vanaf 8 als één stijl twee keer 4 sterren of meer kreeg, en uiterlijk bij 12. */
const helder=sm=>Object.values(sm.st).some(x=>x.hoog>=2);
const magKlaar=s=>s.aantal>=8;

function zin(sm){const t=sm.rang[0],a=sm.as,u=[],STIJLZIN=S(sm.kleur).zin;
  if(a.zuur>=3.7)u.push('frisse zuren');else if(a.zuur<=2.4)u.push('weinig zuur');
  if(a.body>=3.6)u.push('een volle smaak');else if(a.body<=2.3)u.push('een lichte wijn');
  if(a.tannine>=3.7)u.push('stevige tannine');else if(a.tannine<=2.3)u.push('zachte tannine');
  if(a.eik>=3)u.push('een beetje hout');if(a.zoet>=2.6)u.push('een klein zoetje');
  return{kop:`Je gaat richting ${STIJLZIN[t]}`,tekst:u.length?`Je houdt van ${u.length>1?u.slice(0,-1).join(', ')+' en '+u.at(-1):u[0]}.`:'Nog geen duidelijke uitschieters. Elke fles maakt het beeld scherper.'}}
function overJou(p){const a=p.a||{},u=[`Je gaf ${String(p.sterren).replace('.',',')} ster${p.sterren===1?'':'ren'}.`];
  const l=(a.lekker||[]).filter(x=>x!=='weet').map(x=>({fruit:'het fruit',bloem:'de bloemen',kruid:'de kruiden',hout:S(p.kleur).hout}[x]));
  if(l.length)u.push(`Je vond ${l.length>1?l.slice(0,-1).join(', ')+' en '+l.at(-1):l[0]} lekker.`);
  const m={tannine:{min:'Hij mag wat stroever',plus:'Hij mag soepeler'},body:{min:'Hij mag voller',plus:'Hij mag lichter'},zuur:{min:'Hij mag frisser',plus:'Hij mag minder zuur'},zoet:{min:'Hij mag iets zoeter',plus:'Hij mag droger'}};
  for(const k in m)if(m[k][a[k]])u.push(m[k][a[k]]+'.');
  if((a.niet||[]).includes('hout'))u.push('Hout is niet jouw smaak, of nog niet.');
  if(p.sterren<=2)u.push('Eén fles zegt niet alles: Kurk schrijft een stijl pas af na twee wijnen.');
  return u.join(' ')}
function spiek(sm){const cs=S(sm.kleur),STIJLZIN=cs.zin,WIT=cs.lijst;const best=sm.rang.filter(k=>sm.st[k].n&&sm.st[k].score>=3.25),min=sm.rang.filter(k=>sm.st[k].n>=2&&sm.st[k].score<2.75);
  const opK=o=>punt(o,sm),geproefd=new Set(sm.alle.map(p=>p.druif));
  const goed=[...new Set(sm.alle.filter(p=>p.sterren>=4&&p.kaart).sort((a,b)=>b.sterren-a.sterren).map(p=>p.kaart))].slice(0,3);
  const leuk=WIT.filter(o=>best.slice(0,2).includes(o.stijl)&&!geproefd.has(o.druif)).sort((a,b)=>opK(b)-opK(a)).slice(0,3).map(o=>o.kaart);
  const minder=min.map(k=>`Wijn die ${STIJLZIN[k]} is`);
  const a=sm.as,w=[];if(best[0])w.push(STIJLZIN[best[0]]);if(a.eik<=1.6)w.push('zonder hout');else if(a.eik>=3.2)w.push('met een beetje hout');
  return{goed,leuk,minder,ober:best[0]?`Ik zoek een ${cs.bijv} wijn die ${STIJLZIN[best[0]]} is${w[1]?', '+w[1]:''}. Wat raadt u aan?`:''}}
function oefenUit(kaart,sm,i){const STIJLZIN=S(sm.kleur).zin;const sc=kaart.map(x=>sm.st[x[2]].score),r=[...sc].sort((a,b)=>b-a),goed=sc[i]>=r[1]-1e-9,b=sc.indexOf(r[0]);
  return{goed,uitleg:goed?`Deze is waarschijnlijk ${STIJLZIN[kaart[i][2]]}, en dat past bij jou.`:`Deze is waarschijnlijk ${STIJLZIN[kaart[i][2]]}. ${kaart[b][0].split(', ').pop()} past beter bij wat je tot nu toe lekker vond.`}}
function maakVerslag(s,sm){
  const zeker=(l)=>l.filter(p=>p.sterren>=4).length>=2?'vrijwel zeker':l.length>=2||l.some(p=>p.sterren>=4.5)?'waarschijnlijk':'nog niet genoeg geproefd';
  const top=k=>{const g={};sm.alle.forEach(p=>{if(p[k])(g[p[k]]=g[p[k]]||[]).push(p)});const r=Object.entries(g).map(([n,l])=>({n,l,v:(l.reduce((t,p)=>t+p.sterren,0)+3)/(l.length+1)})).sort((a,b)=>b.v-a.v)[0];return r?{naam:r.n,zeker:zeker(r.l)}:null};
  const t=sm.rang[0];
  return{...zin(sm),stijl:{naam:S(s.kleur).stijl[t],zeker:zeker(sm.alle.filter(p=>p.stijl===t))},druif:top('druif'),streek:top('streek'),land:top('land'),spiek:spiek(sm),as:sm.as,aantal:s.aantal}}

root.KT={VERSIE,STIJL:{...R_STIJL,...STIJL},SETS,kaartVan,fold,stijlVan,past,les,nieuwPlan,staat,smaak,kies,anders,helder,magKlaar,zin,overJou,spiek,oefenUit,maakVerslag,opdracht,druifVan,streekVan};
})(typeof window!=='undefined'?window:globalThis);
