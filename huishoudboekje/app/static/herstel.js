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

start();
