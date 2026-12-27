'use strict';
// Schermen rond het boekje zelf: geheime code, importeren en Meer. Wordt na app.js geladen en start de app.

// ---------------------------------------------------------------- geheime code
let herstel = null, metHerstel = false;
const wieVeld = () => `<input type="text" name="username" autocomplete="username" value="${esc(D.wie)}" hidden>`; // zodat de wachtwoordkluis de code bij dit adres bewaart
const onthoudVeld = '<label class="schak">Onthouden op dit apparaat<input type="checkbox" name="onthoud" checked></label>';

function slotForm(html, werk) {
  $('#scherm').innerHTML = `<form class="slot" novalidate>${html}</form>`;
  const f = $('#scherm form');
  f.onsubmit = async e => {
    e.preventDefault();
    const k = f.querySelector('.knop'), fout = f.querySelector('.fout'), naam = k.textContent;
    k.disabled = true; k.textContent = 'Even geduld…'; fout.textContent = '';
    try { await werk(f); } catch (err) {
      fout.textContent = err.message;
      if (err.code === 409) { await laad().catch(() => {}); teken(); toast(err.message); }
    }
    k.disabled = false; k.textContent = naam;
  };
  return f;
}
async function ontgrendeld(s, onthoud, kluis) {
  sleutel = s; sleutelVan = kluis.herstelZout;
  if (onthoud) await Kluis.onthoud(sleutelVan, s).catch(() => toast('Dit apparaat kan de code niet onthouden.'));
  herstel = null; metHerstel = false; tab = 'overzicht';
  await laad(); teken(); scrollTo(0, 0);
}
function slotScherm() {
  if (!window.isSecureContext) { $('#scherm').innerHTML = '<h1>Geen veilige verbinding</h1><p class="leeg">Open de app via het https-adres.</p>'; return; }
  if (D.slot === 'maak') return herstel ? herstelScherm() : maakScherm();
  const uitgenodigd = D.door ? `<p class="uitleg">Dit boekje deel je met ${esc(D.door)}. Vraag diegene om de geheime code.</p>` : '';
  const f = slotForm(`<h1>${metHerstel ? 'Nieuwe geheime code' : 'Vul je geheime code in'}</h1>${uitgenodigd}${wieVeld()}
  <div class="f"><label for="s-code">${metHerstel ? 'Herstelcode' : 'Geheime code'}</label><input class="in" id="s-code" name="code" type="${metHerstel ? 'text' : 'password'}" autocomplete="${metHerstel ? 'off' : 'current-password'}" autocapitalize="off" spellcheck="false"></div>
  ${metHerstel ? '<div class="f"><label for="s-nieuw">Nieuwe geheime code, minstens 12 tekens</label><input class="in" id="s-nieuw" name="nieuw" autocomplete="new-password" autocapitalize="off" spellcheck="false"></div>' : ''}
  ${onthoudVeld}<div class="fout" role="alert"></div><button class="knop">Openen</button>
  <button type="button" class="knopt" data-a="herstel">${metHerstel ? '‹ Terug' : 'Code vergeten? Gebruik je herstelcode'}</button><br>
  ${D.door ? '<button type="button" class="knopt" data-a="eigen">Liever een eigen boekje</button>' : '<button type="button" class="knopt" data-a="wis">Beide codes kwijt? Begin opnieuw</button>'}`, async f_ => {
    if (!metHerstel) return ontgrendeld(await Kluis.open(D.huis, D.kluis, f_.code.value), f_.onthoud.checked, D.kluis);
    const { kluis, sleutel: s } = await Kluis.wijzigCode(D.huis, D.kluis, f_.code.value, true, f_.nieuw.value);
    await api('kluis', 'PUT', { versie: D.kluis.versie, kluis });
    return ontgrendeld(s, f_.onthoud.checked, kluis);
  });
  f.code.focus();
}
function maakScherm() {
  slotForm(`<h1>Maak je geheime code</h1>
  <p class="uitleg">Je gegevens worden op dit apparaat versleuteld voordat ze worden opgeslagen. Alleen met jouw code zijn ze te lezen. De beheerder van deze app kan ze niet inzien.</p>
  <p class="uitleg">Hieronder staat een sterke code. Je mag ook zelf iets kiezen van minstens 12 tekens, zolang niemand het kan raden.</p>${wieVeld()}
  <div class="f"><label for="s-code">Geheime code</label><input class="in" id="s-code" name="code" autocomplete="new-password" autocapitalize="off" spellcheck="false" value="${Kluis.voorstel()}"></div>
  ${onthoudVeld}<p class="uitleg">Bewaar de code in je wachtwoordenapp of schrijf hem op.</p><div class="fout" role="alert"></div><button class="knop">Verder</button>`, async f => {
    Kluis.controleerCode(f.code.value);
    herstel = { code: f.code.value, onthoud: f.onthoud.checked, herstel: Kluis.herstelcode() };
    teken(); scrollTo(0, 0);
  });
}
function herstelScherm() {
  slotForm(`<h1>Bewaar je herstelcode</h1>
  <p class="uitleg">Vergeet je je geheime code, dan kom je alleen hiermee weer bij je gegevens. <b>Ben je beide kwijt, dan kan niemand je gegevens terughalen.</b></p>
  <div class="code">${herstel.herstel}</div>
  <div class="twee"><button type="button" class="knop stil" data-a="kopieer">Kopieer</button><button type="button" class="knop stil" data-a="bewaarcode">Bewaar bestand</button></div>
  <div class="f" style="margin-top:18px"><label for="s-check">Typ de laatste 4 tekens van je herstelcode over</label><tekst-vak class="in" id="s-check" name="check" autocapitalize="characters" maxlength="4"></tekst-vak></div>
  <div class="fout" role="alert"></div><button class="knop">Boekje openen</button>`, async f => {
    if (f.check.value.toUpperCase() !== herstel.herstel.slice(-4)) throw new Error('Dat klopt niet. Kijk nog eens naar de laatste 4 tekens.');
    const { kluis, sleutel: s } = await Kluis.maak(D.huis, herstel.code, herstel.herstel);
    await api('kluis', 'PUT', { versie: null, kluis });
    return ontgrendeld(s, herstel.onthoud, kluis);
  });
}
function download(naam, inhoud, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([inhoud], { type }));
  a.download = naam;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------------------------------------------------------------- importeren
const LIJST = {
  Inkomen: ['Salaris', 'Salaris partner', 'AOW', 'Pensioen', 'Toeslagen', 'Kinderbijslag'], Wonen: ['Hypotheek of huur', 'Energie', 'Water', 'Gemeentebelasting'],
  Boodschappen: ['Boodschappen'], Verzekeringen: ['Zorgverzekering', 'Woonverzekering', 'Autoverzekering', 'Uitvaartverzekering'],
  Abonnementen: ['Internet en tv', 'Streaming', 'Krant of tijdschrift', 'Loterij'], Telefoon: ['Mobiele telefoon'], Sport: ['Sport of vereniging'],
  Auto: ['Wegenbelasting', 'Brandstof'], Overig: ['Bankkosten', 'Goede doelen'], Sparen: ['Sparen'],
};
const PER = [['maand', 'per maand'], ['kwartaal', 'per kwartaal'], ['jaar', 'per jaar']];
let imp = { stap: 'lijst' };
const bestaat = naam => D.posten.some(p => p.naam.trim().toLowerCase() === naam.trim().toLowerCase());

function importScherm() {
  const kop_ = `<button class="knopt" data-a="tab" data-v="meer">‹ Meer</button><div class="kop"><h1>Importeren</h1></div>`;
  const keuze = `<div class="seg f"><label><input type="radio" name="stap" value="lijst" data-stap ${imp.stap === 'lijst' ? 'checked' : ''}><span>Lijst invullen</span></label><label><input type="radio" name="stap" value="plak" data-stap ${imp.stap !== 'lijst' ? 'checked' : ''}><span>Plakken of bestand</span></label></div>`;
  if (imp.stap === 'lijst') return `${kop_}${keuze}<p class="uitleg">Vul in wat voor jou geldt en laat de rest leeg. Alles is later aan te passen.</p><form id="f-lijst" novalidate>
    ${Object.entries(LIJST).map(([c, namen]) => { const n = namen.filter(x => !bestaat(x)); return n.length ? `<div class="gkop"><span>${c}</span></div><div class="kaart">${n.map(x => `<div class="rij irij" data-cat="${c}" data-naam="${x}"><span class="n">${x}</span><tekst-vak class="in" name="b" inputmode="decimal" placeholder="€" aria-label="Bedrag ${x}"></tekst-vak><select class="in" name="f" aria-label="Hoe vaak ${x}">${PER.map(([v]) => `<option>${v}</option>`).join('')}</select></div>`).join('')}</div>` : ''; }).join('')}
    <div class="fout" role="alert"></div><button class="knop">Toevoegen</button></form>`;
  if (imp.stap === 'plak') return `${kop_}${keuze}<p class="uitleg">Kopieer in Excel of Numbers de kolommen met naam en bedrag en plak ze hier. Staat er ook maand, kwartaal of jaar bij, of een categorie, dan neemt de app dat mee.</p><form id="f-plak" novalidate>
    <textarea class="in" name="tekst" rows="9" aria-label="Geplakte lijst" placeholder="Salaris&#9;2500&#10;Hypotheek&#9;900&#10;Wegenbelasting&#9;120&#9;kwartaal">${esc(imp.tekst || '')}</textarea>
    <label class="knop stil bestand">Kies een CSV-bestand<input type="file" accept=".csv,.txt,text/csv,text/plain"></label>
    <div class="fout" role="alert"></div><button class="knop">Bekijk de lijst</button></form>`;
  return `${kop_}<p class="uitleg">Klopt dit? Zet uit wat je niet wilt en pas de categorie aan waar nodig.</p>
    ${imp.over.length ? `<div class="let"><span><b>${imp.over.length} ${imp.over.length === 1 ? 'regel' : 'regels'} overgeslagen</b><span class="kl">Zonder naam of bedrag: ${esc(imp.over.slice(0, 3).join(', '))}${imp.over.length > 3 ? '…' : ''}</span></span></div>` : ''}
    <form id="f-check" novalidate><div class="kaart">${imp.posten.map((p, i) => `<div class="irij2"><label class="schak"><span>${esc(p.naam)}<small class="kl">${euro(p.bedrag, 2)} ${PER.find(x => x[0] === p.freq)[1]}${bestaat(p.naam) ? ', staat er al in' : ''}</small></span><input type="checkbox" name="aan" value="${i}" ${bestaat(p.naam) ? '' : 'checked'}></label><select class="in" name="c${i}" aria-label="Categorie van ${esc(p.naam)}">${opties(D.categorieen.map(c => [c, c]), p.categorie)}</select></div>`).join('')}</div>
    <div class="fout" role="alert"></div><button class="knop">Toevoegen</button><button type="button" class="knopt" data-a="importterug">‹ Terug</button></form>`;
}
async function voegToe(posten) {
  if (!posten.length) throw new Error('Er is nog niets ingevuld.');
  if (posten.length > 300) throw new Error('Voeg hoogstens 300 posten tegelijk toe.');
  const klaar = await Promise.all(posten.map(async p => { const id = nieuwId(); return { id, item: await inpakken('posten', id, stempel('posten', id, R.controleer(p, D.categorieen))) }; }));
  const { aantal } = await api('import', 'POST', { posten: klaar });
  imp = { stap: 'lijst' }; tab = 'overzicht';
  await laad(); teken(); scrollTo(0, 0);
  toast(aantal === 1 ? '1 post toegevoegd.' : `${aantal} posten toegevoegd.`);
}
const IMPORT = {
  'f-lijst': f => voegToe([...f.querySelectorAll('.irij')].filter(r => r.querySelector('[name=b]').value.trim()).map(r => {
    const bedrag = R.leesBedrag(r.querySelector('[name=b]').value);
    if (bedrag === null) throw new Error(`Het bedrag bij ${r.dataset.naam} klopt niet.`);
    return { naam: r.dataset.naam, bedrag, freq: r.querySelector('select').value, categorie: r.dataset.cat, maand: null, contract: null };
  })),
  'f-plak': async f => {
    const uit = R.leesLijst(f.tekst.value, D.categorieen);
    if (!uit.posten.length) throw new Error('Geen regels met een naam en een bedrag gevonden.');
    imp = { stap: 'check', tekst: f.tekst.value, ...uit };
    teken(); scrollTo(0, 0);
  },
  'f-check': f => voegToe(imp.posten.map((p, i) => ({ ...p, categorie: f['c' + i].value })).filter((_, i) => f.querySelector(`[name=aan][value="${i}"]`).checked)),
};
document.addEventListener('submit', async e => {
  const werk = IMPORT[e.target.id];
  if (!werk) return;
  e.preventDefault();
  const k = e.target.querySelector('button.knop'), fout = e.target.querySelector('.fout');
  k.disabled = true; fout.textContent = '';
  try { await werk(e.target); } catch (err) {
    fout.textContent = err.message;
    if (err.code === 409) { await laad().catch(() => {}); teken(); toast(err.message); }
  }
  k.disabled = false;
});
document.addEventListener('change', async e => {
  if (e.target.matches('[data-stap]')) { imp.stap = e.target.value; teken(); }
  if (e.target.matches('#f-plak [type=file]') && e.target.files[0]) {
    const f = e.target.form, b = await e.target.files[0].arrayBuffer();
    let t = new TextDecoder().decode(b);
    if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(b); // ouder Excel
    f.tekst.value = t;
    f.requestSubmit();
  }
});

// ---------------------------------------------------------------- meer
const leeg = () => `<h1>Welkom</h1><p class="leeg">Begin met je inkomen en vaste uitgaven. Contracten, potjes en je vermogen kun je daarna toevoegen.</p>
  <button class="knop" data-a="import">Lijst invullen of importeren</button><button class="knop stil" style="margin-top:12px" data-a="beginscherm">Zet Poen op je beginscherm</button>`;
function meerScherm() {
  const rij = (a, t, sub = '') => `<button class="rij" data-a="${a}"><span class="n">${t}${sub ? `<small>${sub}</small>` : ''}</span><span class="pijl">›</span></button>`;
  return `<div class="kop"><h1>Meer</h1></div><div class="kaart">${rij('import', 'Importeren', 'Lijst invullen, plakken uit Excel of een bestand')}${rij('intro', 'Zo werkt Poen', 'Wat je ermee kunt en hoe je gegevens veilig zijn')}${rij('beginscherm', 'Zet Poen op je beginscherm')}<a class="rij" href="https://apps.boendy.com/"><span class="n">Alle apps</span><span class="pijl">›</span></a>${rij('feedback', 'Feedback geven', 'Een idee, of iets dat niet goed werkt')}${D.versleuteld ? '' : rij('fblijst', 'Ontvangen feedback')}</div>
  <div class="gkop"><span>Terugzetten en back-up</span></div><div class="kaart">${rij('log', 'Logboek', 'Elke wijziging is een herstelpunt')}${rij('backup', 'Back-up bewaren', D.versleuteld ? 'Alles in één bestand, versleuteld met je geheime code' : 'Alles in één bestand, niet versleuteld')}${rij('backupterug', 'Back-up terugzetten')}${rij('export', 'Posten voor Excel', 'Gewoon leesbaar bestand')}</div>
  ${D.versleuteld ? `<div class="gkop"><span>Samen gebruiken</span></div><div class="kaart">${D.leden.map(l => `<div class="rij"><span class="n">${esc(l)}${l === D.wie ? '<small>Dit ben jij</small>' : ''}</span></div>`).join('')}${rij('lid', 'Partner toevoegen')}</div>
  <div class="gkop"><span>Veiligheid</span></div><div class="kaart">${rij('codewijzig', 'Geheime code wijzigen')}${rij('vergeet', 'Uitloggen', 'Op al je apparaten. Hier heb je daarna je geheime code weer nodig')}${rij('wis', 'Boekje wissen')}</div>
  <p class="uitleg">Je posten, bedragen, potjes en vermogen zijn versleuteld met jouw code. De beheerder ziet wel je e-mailadres, hoeveel regels je hebt en wanneer je iets wijzigt. Voor actuele koersen vraagt de app aan de server welke fondsen je volgt, nooit hoeveel je hebt. Dat wordt niet bij je boekje bewaard.</p>` : location.pathname.includes('/hassio_ingress/') ? '' : `<div class="kaart">${rij('vergeet', 'Uitloggen', 'Op al je apparaten')}</div>`}`;
}
Object.assign(TIK, {
  import: () => { imp = { stap: 'lijst' }; TIK.tab('import'); },
  importterug: () => { imp.stap = 'plak'; teken(); },
  export: () => download('poen.csv', R.alsCsv(D.posten), 'text/csv'),
  herstel: () => { metHerstel = !metHerstel; teken(); },
  kopieer: () => navigator.clipboard.writeText(herstel.herstel).then(() => toast('Gekopieerd.'), () => toast('Kopiëren lukt hier niet. Schrijf de code over.')),
  bewaarcode: () => download('herstelcode-poen.txt', `Herstelcode Poen\n\n${herstel.herstel}\n\nBewaar dit op een veilige plek.\n`, 'text/plain'),
  eigen: () => doe(async () => { await api('leden/ik', 'DELETE', {}); await laad(); }),
  vergeet: async () => { await Kluis.vergeet(); sleutel = null; location.href = '/cdn-cgi/access/logout'; },
  lid: () => {
    const f = toon(`${kop('Partner toevoegen')}<p class="uitleg">Jullie gebruiken dan samen dit boekje. Vertel de geheime code zelf aan je partner. De beheerder moet dit e-mailadres ook toelaten.</p>
    <div class="f"><label for="l-mail">E-mailadres</label><tekst-vak class="in" id="l-mail" name="mail" inputmode="email" autocapitalize="off"></tekst-vak></div><div class="fout" role="alert"></div><button class="knop">Toevoegen</button>`,
    () => api('leden', 'POST', { email: f.mail.value }));
    begin(f.mail);
  },
  codewijzig: () => {
    const f = toon(`${kop('Code wijzigen')}${wieVeld()}<div class="f"><label for="c-oud">Huidige geheime code</label><input class="in" id="c-oud" name="oud" type="password" autocomplete="current-password"></div>
    <div class="f"><label for="c-nieuw">Nieuwe geheime code, minstens 12 tekens</label><input class="in" id="c-nieuw" name="nieuw" autocomplete="new-password" autocapitalize="off" spellcheck="false"></div>
    <p class="uitleg">Je herstelcode blijft hetzelfde.</p><div class="fout" role="alert"></div><button class="knop">Opslaan</button>`, async () => {
      const { kluis } = await Kluis.wijzigCode(D.huis, D.kluis, f.oud.value, false, f.nieuw.value);
      await api('kluis', 'PUT', { versie: D.kluis.versie, kluis });
      toast('Je geheime code is gewijzigd.');
    });
  },
  wis: () => {
    const f = toon(`${kop('Boekje wissen')}<p class="uitleg">Alles in dit boekje verdwijnt, ook voor je partner als je het deelt. Dit kun je niet terugdraaien. Daarna kun je opnieuw beginnen met een nieuwe code.</p>
    <div class="f"><label for="w-b">Typ WISSEN om te bevestigen</label><tekst-vak class="in" id="w-b" name="bevestig" autocapitalize="characters"></tekst-vak></div><div class="fout" role="alert"></div><button class="knop">Alles wissen</button>`, async () => {
      await api('boekje', 'DELETE', { bevestig: f.bevestig.value.trim().toUpperCase() });
      await Kluis.vergeet(); sleutel = null; metHerstel = false; tab = 'overzicht';
    });
  },
});

