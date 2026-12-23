'use strict';
// Logboek met herstelpunten, back-upbestand en feedback. Wordt als laatste geladen en start de app.

const tijd = t => new Date(t * 1000).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const SOORTNAAM = { posten: ['post', 'posten'], potjes: ['potje', 'potjes'], rekeningen: ['spaarrekening', 'spaarrekeningen'], aandelen: ['aandeel', 'aandelen'] };

// ---------------------------------------------------------------- logboek
// Wat in één keer gebeurde (een import of herstel) staat als één regel in het logboek
function logGroepen() {
  const uit = [];
  for (const l of logboek) {
    const g = uit[uit.length - 1];
    if (g && l.item && g.item && g.t === l.t && g.actie === l.actie && g.wie === l.wie) { g.regels.push(l); g.id = l.id; } else uit.push({ ...l, regels: [l] });
  }
  return uit;
}
function logTitel(g) {
  if (g.regels.length === 1) return g.naam || '';
  const s = SOORTNAAM[g.soort];
  return g.regels.every(l => l.soort === g.soort) && s ? `${g.regels.length} ${s[1]}` : `${g.regels.length} onderdelen`;
}
function logScherm() {
  return `<button class="knopt" data-a="tab" data-v="meer">‹ Meer</button><div class="kop"><h1>Logboek</h1></div>
  <p class="uitleg">Tik op een wijziging om terug te gaan naar hoe het daarvoor was.</p>
  <div class="kaart">${logGroepen().map(g => {
    const in_ = `<span class="n">${esc(logTitel(g))}<small>${esc(g.actie)} door ${esc(g.wie)}, ${tijd(g.t)}</small></span>`;
    return g.item ? `<button class="rij" data-a="logpunt" data-v="${g.id}">${in_}<span class="pijl">›</span></button>` : `<div class="rij">${in_}</div>`;
  }).join('') || '<p class="leeg">Nog niets gewijzigd.</p>'}</div>`;
}
const naHerstel = async tekst => { await laad(); if (tab === 'log') logboek = await haalLog(); toast(tekst); };
function logBlad(g) {
  const een = g.regels.length === 1 && g.regels[0], later = logboek.filter(l => l.item && l.id >= g.id).length;
  const f = toon(`${kop('Terugzetten')}<p style="margin-bottom:4px"><b>${esc(logTitel(g))}</b></p><p class="uitleg">${esc(g.actie)} door ${esc(g.wie)}, ${tijd(g.t)}</p>
  ${een && een.terug ? `<p class="uitleg">Alleen ${esc(een.naam)} terugzetten? De rest van je boekje blijft zoals het nu is.</p><button type="button" class="knop stil" id="l-een" style="margin-bottom:18px">Alleen dit terugzetten</button>` : ''}
  <p class="uitleg">Of zet je hele boekje terug naar vlak voor deze wijziging. Dat draait ${later === 1 ? 'alleen deze wijziging' : `deze en alle latere wijzigingen terug, samen ${later}`}. In het logboek kun je dit weer ongedaan maken.</p>
  <div class="fout" role="alert"></div><button class="knop">Hele boekje terugzetten</button>`, async () => {
    const { aantal } = await api('herstel', 'POST', { log: g.id });
    await naHerstel(aantal ? 'Je boekje is teruggezet.' : 'Er was niets om terug te zetten.');
  });
  const k = f.querySelector('#l-een');
  if (k) k.onclick = () => { blad.close(); doe(async () => { await api(`log/${een.id}/terug`, 'POST', {}); await naHerstel(`${een.naam} is teruggezet.`); }); };
}

// ---------------------------------------------------------------- back-upbestand
// Een familieboekje gaat versleuteld het bestand in, samen met de ingepakte sleutels. Zonder de code is het onleesbaar.
async function bewaarBackup() {
  const d = await api('alles'), items = {};
  for (const s of SOORTEN) items[s] = d[s].map(({ versie, ...i }) => i);
  const { versie, ...kluis } = d.kluis || {};
  download(`poen-backup-${D.vandaag}.json`, JSON.stringify({ app: 'poen', soort: 'back-up', versie: 1, datum: D.vandaag, ...d.versleuteld && { huis: d.huis, kluis }, items }), 'application/json');
}
async function leesBackup(tekst, code) {
  let b;
  try { b = JSON.parse(tekst); } catch { b = null; }
  if (!b || b.app !== 'poen' || b.versie !== 1 || !b.items) throw new Error('Dit is geen back-up van Poen.');
  let s = null;
  if (b.kluis) {
    s = D.versleuteld && b.huis === D.huis && b.kluis.herstelZout === D.kluis.herstelZout ? sleutel : null;
    if (!s && !code) return null; // andere sleutel: eerst de code van toen vragen
    if (!s) s = await Kluis.open(b.huis, b.kluis, code);
  }
  const uit = [];
  for (const soort of SOORTEN) for (const i of b.items[soort] || []) {
    const { id, geheim, ...leesbaar } = i;
    if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) throw new Error('Dit back-upbestand is beschadigd.');
    uit.push({ soort, id, item: R.schoonItem(soort, b.kluis ? await Kluis.ontsleutel(s, b.huis, soort, id, geheim) : leesbaar, D.categorieen) });
  }
  return { datum: b.datum, items: uit };
}
// Vaste volgorde van velden, zodat gelijke inhoud ook als gelijk telt
const vast = x => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v));
function verschilMet(items) {
  const nu = new Map(SOORTEN.flatMap(s => D[s].map(({ id, versie, ...i }) => [`${s}/${id}`, i])));
  const zet = items.filter(x => vast(nu.get(`${x.soort}/${x.id}`)) !== vast(x.item));
  const blijft = new Set(items.map(x => `${x.soort}/${x.id}`));
  return { zet, weg: [...nu.keys()].filter(k => !blijft.has(k)).map(k => ({ soort: k.split('/')[0], id: k.split('/')[1] })) };
}
function backupBlad() {
  let tekst = null, gelezen = null;
  const f = toon(`${kop('Back-up terugzetten')}<p class="uitleg">Kies een bestand dat je eerder met “Back-up bewaren” hebt gemaakt.</p>
  <label class="knop stil bestand"><span id="b-naam" style="align-self:center">Kies een bestand</span><input type="file" accept=".json,application/json"></label>
  <div class="f" id="b-codevak" hidden><label for="b-code">Geheime code die bij deze back-up hoort</label><input class="in" id="b-code" name="code" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
  <p class="uitleg" id="b-uit" aria-live="polite" style="margin-top:12px"></p><div class="fout" role="alert"></div><button class="knop" disabled>Bekijken</button>`, async () => {
    if (!gelezen) { await bekijk(); throw new Error(''); } // eerst laten zien wat er gebeurt, het blad blijft open
    const { zet, weg } = verschilMet(gelezen.items);
    await api('terugzetten', 'POST', { weg, zet: await Promise.all(zet.map(async x => ({ ...x, item: await inpakken(x.soort, x.id, x.item) }))) });
    await naHerstel('Je back-up is teruggezet.');
  });
  const knop = f.querySelector('button.knop'), uit = $('#b-uit');
  const bekijk = async () => {
    gelezen = await leesBackup(tekst, f.code.value);
    $('#b-codevak').hidden = !!gelezen;
    if (!gelezen) { f.code.focus(); throw new Error('Deze back-up heeft een andere code. Vul die hierboven in.'); }
    const { zet, weg } = verschilMet(gelezen.items), n = zet.length + weg.length;
    uit.textContent = n ? `Back-up van ${datum(gelezen.datum)}. ${zet.length} ${zet.length === 1 ? 'onderdeel wordt' : 'onderdelen worden'} teruggezet${weg.length ? ` en ${weg.length} die er nu bij staan ${weg.length === 1 ? 'verdwijnt' : 'verdwijnen'}` : ''}. In het logboek kun je dit weer ongedaan maken.` : 'Deze back-up is gelijk aan wat er nu in je boekje staat.';
    knop.textContent = 'Terugzetten';
    if (!n) { knop.hidden = true; }
  };
  f.querySelector('[type=file]').onchange = async e => {
    const b = e.target.files[0];
    if (!b) return;
    gelezen = null; uit.textContent = ''; f.querySelector('.fout').textContent = ''; knop.hidden = false; knop.textContent = 'Bekijken'; f.code.value = '';
    $('#b-naam').textContent = b.name;
    tekst = await b.text();
    knop.disabled = false;
    f.requestSubmit();
  };
}

// ---------------------------------------------------------------- feedback en beginscherm
let feedback = [];
function feedbackBlad() {
  const f = toon(`${kop('Feedback geven')}<p class="uitleg">Werkt iets niet, of heb je een idee? De beheerder leest dit${D.versleuteld ? ', met je e-mailadres erbij. Zet er dus geen bedragen in' : ''}.</p>
  <textarea class="in" name="tekst" rows="6" maxlength="4000" aria-label="Je feedback" placeholder="Wat kan er beter?"></textarea><div class="fout" role="alert"></div><button class="knop">Versturen</button>`, async () => {
    await api('feedback', 'POST', { tekst: f.tekst.value });
    toast('Bedankt voor je feedback!');
  });
  f.tekst.focus();
}
function feedbackScherm() {
  return `<button class="knopt" data-a="tab" data-v="meer">‹ Meer</button><div class="kop"><h1>Ontvangen feedback</h1></div>
  <div class="kaart">${feedback.map(x => `<div class="pp"><span class="kl">${esc(x.wie)}, ${tijd(x.t)}${x.klaar ? ', afgehandeld' : ''}</span><p style="white-space:pre-wrap;margin:4px 0">${esc(x.tekst)}</p><button class="knopt" data-a="fbklaar" data-v="${x.id}/${x.klaar ? 'open' : 'klaar'}">${x.klaar ? 'Weer open zetten' : 'Afgehandeld'}</button></div>`).join('') || '<p class="leeg">Nog geen feedback.</p>'}</div>`;
}
const stappen = l => `<ol style="padding-left:22px;margin:6px 0 16px">${l.map(x => `<li style="padding:4px 0">${x}</li>`).join('')}</ol>`;
function beginschermBlad() {
  const f = toon(`${kop('Op je beginscherm')}<p class="uitleg">Dan open je Poen als een gewone app.</p>
  <b>iPhone of iPad, in Safari</b>${stappen(['Tik op het deelknopje: het vierkantje met de pijl omhoog.', 'Kies “Zet op beginscherm”. Zie je dat niet, scrol dan naar beneden.', 'Tik op “Voeg toe”.'])}
  <b>Android, in Chrome</b>${stappen(['Tik rechtsboven op de drie puntjes.', 'Kies “Toevoegen aan startscherm” of “App installeren”.'])}
  <div class="fout" role="alert"></div><button class="knop">Klaar</button>`, async () => {});
  f.querySelector('.knop').focus();
}

Object.assign(TIK, {
  log: () => doe(async () => { logboek = await haalLog(); tab = 'log'; naarBoven(); }),
  logpunt: v => logBlad(logGroepen().find(g => g.id === Number(v))),
  backup: () => doe(bewaarBackup),
  backupterug: backupBlad,
  feedback: feedbackBlad,
  fblijst: () => doe(async () => { feedback = await api('feedback'); tab = 'fblijst'; naarBoven(); }),
  fbklaar: v => doe(async () => { await api('feedback/' + v, 'POST', {}); feedback = await api('feedback'); }),
  beginscherm: beginschermBlad,
});

// ---------------------------------------------------------------- uitleg na de eerste keer inloggen
// Zonder overslaan: iedereen hoort te weten hoe het met de gegevens zit, voordat er iets wordt ingevuld.
let introStap = 0;
const INTRO = {
  slot: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sleutel: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
  dicht: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16"/>',
  overzicht: '<path d="M5 20V11M12 20V4M19 20v-6M3 20h18"/>',
  agenda: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  groei: '<path d="M4 19h16M5 15l4.5-5 3.5 3 6-7M15 6h4v4"/>',
  terug: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2"/>',
  bestand: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
};
const introStappen = () => [
  ['Welkom bij Poen', 'Je huishoudboekje, helder op een rij.', [
    ['overzicht', 'Zie wat je overhoudt', 'Inkomen en vaste lasten, omgerekend naar per maand'],
    ['agenda', 'Contracten op tijd opzeggen', 'Je ziet wanneer je moet beslissen'],
    ['groei', 'Potjes en vermogen', 'Sparen voor grote rekeningen, met je spaargeld en aandelen erbij']]],
  D.versleuteld ? ['Alleen jij kunt dit lezen', 'Je gegevens worden versleuteld opgeslagen.', [
    ['slot', 'Alles gaat op slot', 'Je telefoon of computer maakt je gegevens onleesbaar voordat ze worden opgeslagen'],
    ['dicht', 'Niemand kan meelezen', 'Ook de beheerder van Poen kan je posten en bedragen niet zien'],
    ['sleutel', 'Jouw code is de sleutel', 'Je maakt zo een geheime code en krijgt een herstelcode. Bewaar ze goed. Ben je ze allebei kwijt, dan kan niemand je boekje nog openen']]]
    : ['Wie kan wat zien?', 'Iedereen heeft een eigen boekje.', [
      ['slot', 'Jouw boekje', 'Je opent het met je eigen login. Het staat op je eigen Home Assistant en is daar niet versleuteld'],
      ['dicht', 'Boekjes van je familie', 'Die zijn versleuteld met hun eigen code. Jij kunt ze niet lezen, en zij kunnen jouw boekje niet zien']]],
  ['Je raakt niets kwijt', 'Daar hoef je zelf niets voor te doen.', [
    ['terug', 'Elke dag automatisch een back-up', D.versleuteld ? 'Ook die is versleuteld' : 'Op je eigen server'],
    ['bestand', 'Elke wijziging is terug te zetten', 'Via het logboek, onder Meer. Daar kun je ook zelf een back-up bewaren']]],
];
function introScherm() {
  const alle = introStappen(), [titel, sub, punten] = alle[introStap], laatste = introStap === alle.length - 1;
  $('#scherm').className = '';
  $('#scherm').innerHTML = `<div class="stap" role="img" aria-label="Stap ${introStap + 1} van ${alle.length}">${alle.map((_, i) => `<i class="${i <= introStap ? 'aan' : ''}"></i>`).join('')}</div>
  <h1>${titel}</h1><p class="uitleg">${sub}</p>
  <div class="kaart">${punten.map(([i, a, b]) => `<div class="punt"><svg viewBox="0 0 24 24" aria-hidden="true">${INTRO[i]}</svg><span><b>${a}</b><small>${b}</small></span></div>`).join('')}</div>
  <button class="knop" data-a="introverder">${!laatste ? 'Verder' : D.slot === 'maak' ? 'Maak je geheime code' : 'Begrepen'}</button>
  ${introStap ? '<button class="knopt" data-a="introterug" style="margin-top:8px">‹ Terug</button>' : ''}`;
}
Object.assign(TIK, {
  intro: () => { introStap = 0; D.intro = true; naarBoven(); teken(); },
  introterug: () => { introStap--; teken(); naarBoven(); },
  introverder: () => {
    if (introStap < introStappen().length - 1) { introStap++; teken(); naarBoven(); return; }
    D.intro = false;
    api('intro', 'POST', {}).catch(() => {}); // lukt dit niet, dan komt de uitleg de volgende keer nog eens
    teken(); naarBoven();
  },
});

start();
