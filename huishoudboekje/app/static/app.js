'use strict';
const R = window.Reken;
const $ = s => document.querySelector(s);
const MND = 'januari februari maart april mei juni juli augustus september oktober november december'.split(' ');
const lijn = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICOON = {
  overzicht: lijn('<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>'), posten: lijn('<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
  contracten: lijn('<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M8.5 13h7M8.5 17h4"/>'),
  vermogen: lijn('<path d="M4 19h16M5 15l4.5-5 3.5 3 6-7M15 6h4v4"/>'),
  oog: lijn('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  oogdicht: lijn('<path d="M10 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6M6.5 6.6C3.6 8.5 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.3-1.5M10 10a3 3 0 0 0 4.1 4.2M3 3l18 18"/>'),
  meer: lijn('<path d="M4 7h16M4 12h16M4 17h16"/>'), plus: lijn('<path d="M12 5v14M5 12h14"/>'), dark: lijn('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'),
  light: lijn('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19"/>'),
};
const KLEUR = { vast: 'var(--vast)', jaarlasten: 'var(--jaarlasten)', sparen: 'var(--sparen)', over: 'var(--over)' };
let D = null, tab = 'overzicht', filter = '', zoek = '', kant = 'kosten', kies = null, potId = null, potVan = 'vermogen', logboek = null;
const SOORTEN = ['posten', 'potjes', 'rekeningen', 'aandelen'];

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const euro = (c, dec = 0) => (Math.round(c / (dec ? 1 : 100)) < 0 ? '− ' : '') + '€ ' + (Math.abs(c) / 100).toLocaleString('nl-NL', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const exact = c => euro(c, c % 100 ? 2 : 0);
const datum = d => { const [j, m, g] = d.split('-').map(Number); return `${g} ${m === 3 ? 'mrt' : MND[m - 1].slice(0, 3)} ${j}`; };
const lang = d => { const [j, m, g] = d.split('-').map(Number); return `${g} ${MND[m - 1]} ${j}`; };
const post = id => D.posten.find(p => p.id === id);
// iOS negeert autocomplete="off" en raadt aan de hand van woorden als 'naam' in het label, de id en de name. Vermijd die daar dus ook.
const GEENVUL = 'autocomplete="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-form-type="other"';
const nieuwId = () => 'n' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, '0')).join('');
const dgn = n => n === 1 ? '1 dag' : `${n} dagen`;

// ---------------------------------------------------------------- server
async function api(pad, methode = 'GET', body) {
  let r;
  try {
    r = await fetch('api/' + pad, { method: methode, headers: { 'Content-Type': 'application/json', ...sleutelVan && { 'X-Kluis': sleutelVan } }, body: body && JSON.stringify(body) });
  } catch { throw Object.assign(new Error('Geen verbinding. Er is niets opgeslagen.'), { code: 0 }); }
  const uit = await r.json().catch(() => ({ fout: 'De app gaf geen goed antwoord. Laad de pagina opnieuw.' }));
  if (!r.ok || uit.fout) throw Object.assign(new Error(uit.fout || 'Er ging iets mis.'), { code: r.status });
  return uit;
}
// Bij een versleuteld boekje zegt D.slot welk scherm eerst nodig is: 'maak' (nog geen code) of 'open' (code invullen)
let sleutel = null, sleutelVan = null; // sleutelVan: bij welke kluis de sleutel hoort
const ontcijfer = (soort, i) => Kluis.ontsleutel(sleutel, D.huis, soort, i.id, i.geheim).then(x => ({ ...x, id: i.id, versie: i.versie }));
let rauw = ''; // het laatste antwoord van de server, om te zien of er iets veranderd is
async function laad(nieuw) {
  nieuw = nieuw || await api('alles');
  rauw = JSON.stringify(nieuw);
  D = nieuw;
  if (D.versleuteld) {
    const van = D.kluis && D.kluis.herstelZout; // verandert alleen als het boekje opnieuw is begonnen
    if (sleutelVan !== van) { sleutel = van && await Kluis.haal(van); sleutelVan = van; }
    D.slot = !D.kluis ? 'maak' : !sleutel ? 'open' : null;
    try {
      for (const soort of D.slot ? [] : SOORTEN) D[soort] = await Promise.all(D[soort].map(i => ontcijfer(soort, i)));
    } catch { sleutel = null; D.slot = 'open'; }
    if (D.slot) for (const soort of SOORTEN) D[soort] = [];
  }
  // Eigen categorieën staan nergens apart: ze bestaan zolang er een post in zit
  const vast = D.categorieen, eigen = [...new Set(D.posten.map(p => p.categorie))].filter(c => !vast.includes(c)).sort((a, b) => a.localeCompare(b, 'nl'));
  D.eigen = eigen;
  D.categorieen = [...vast.filter(c => !['Jaarlasten', 'Sparen'].includes(c)), ...eigen, 'Jaarlasten', 'Sparen'];
  D.posten.sort((a, b) => R.perMaand(b) - R.perMaand(a) || a.naam.localeCompare(b.naam, 'nl'));
  for (const soort of ['potjes', 'rekeningen', 'aandelen']) D[soort].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  haalKoersen();
}
const inpakken = async (soort, id, item) => D.versleuteld ? { geheim: await Kluis.versleutel(sleutel, D.huis, soort, id, item) } : item;
// Onthoudt bij een post wanneer het bedrag is ingevuld, zodat Poen na een jaar kan vragen of het nog klopt
const stempel = (soort, id, item) => {
  if (soort !== 'posten') return item;
  const oud = D.posten.find(p => p.id === id), op = oud && oud.bedrag === item.bedrag && oud.freq === item.freq ? item.nagekeken || oud.nagekeken : D.vandaag;
  return op ? { ...item, nagekeken: op } : item;
};
const bewaar = async (soort, id, versie, item) => api(`${soort}/${id}`, 'PUT', { versie, item: await inpakken(soort, id, stempel(soort, id, item)) });
async function haalLog() {
  const regels = await api('log');
  if (D.versleuteld) for (const l of regels) {
    const nu = (D[l.soort] || []).find(x => x.id === l.item);
    l.naam = l.geheim ? (await ontcijfer(l.soort, { id: l.item, geheim: l.geheim })).naam : nu ? nu.naam : { potjes: 'Potje', rekeningen: 'Spaarrekening', aandelen: 'Aandeel' }[l.soort] || 'Post';
  }
  return regels;
}
let toastTijd;
function toast(tekst, knop, actie) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(tekst)}</span>` + (knop ? `<button>${esc(knop)}</button>` : '');
  if (knop) t.querySelector('button').onclick = () => { t.className = ''; actie(); };
  t.className = 'aan';
  clearTimeout(toastTijd);
  toastTijd = setTimeout(() => { t.className = ''; }, knop ? 8000 : 4000);
}
async function doe(werk) { // voor acties buiten een formulier
  try { await werk(); } catch (e) {
    toast(e.message);
    if (e.code === 409) await laad().catch(() => {});
  }
  teken();
}
async function verwijder(soort, item) {
  await api(`${soort}/${item.id}`, 'DELETE', { versie: item.versie });
  await laad();
  toast(`${item.naam} is verwijderd.`, 'Terugzetten', () => doe(async () => {
    const regel = (await api('log')).find(l => l.actie === 'verwijderd' && l.item === item.id && l.terug);
    if (regel) await api(`log/${regel.id}/terug`, 'POST', {});
    await laad();
  }));
}

// ---------------------------------------------------------------- schermen
function contractTekst(p) {
  const s = R.contractStatus(p.contract, D.vandaag);
  if (s.status === 'voorbij') return `Afgelopen op ${lang(p.contract.eind)}. Hoe gaat het verder?`;
  if (s.status === 'telaat') return `Opzegdatum was ${lang(s.voor)}`;
  if (s.status === 'let') return s.nog === 0 ? 'Vandaag is de laatste dag om op te zeggen' : `Nog ${dgn(s.nog)} om op te zeggen`;
  if (s.status === 'rustig') return `Opzeggen kan t/m ${lang(s.voor)}`;
  if (p.contract.vrij) return 'Maandelijks opzegbaar';
  return p.contract.opzeg ? `Opzegtermijn ${p.contract.opzeg} ${p.contract.opzeg > 1 ? 'maanden' : 'maand'}` : 'Altijd opzegbaar';
}
const aandacht = p => ['let', 'voorbij'].includes(R.contractStatus(p.contract, D.vandaag).status);
const voorbij = p => R.contractStatus(p.contract, D.vandaag).status === 'voorbij';
const contracten = () => D.posten.filter(p => p.contract)
  .sort((a, b) => (R.opzegVoor(a.contract) || '9').localeCompare(R.opzegVoor(b.contract) || '9'));

const regels = () => [...D.posten, ...R.inlegRegels(D.potjes, D.posten)].sort((a, b) => R.perMaand(b) - R.perMaand(a) || a.naam.localeCompare(b.naam, 'nl')); // alles wat er elke maand in of uit gaat
// Midden blijft er elke maand op je rekening staan, rechts is daarvan nodig voor kosten zonder potje, links is echt vrij.
// Op hele euro's, zodat midden min rechts op het scherm precies links is.
function drieBedragen(over) {
  const heel = c => Math.round(c / 100) * 100, links = heel(over), midden = heel(over + R.nietOpzij(D.posten, D.potjes).reduce((t, x) => t + x.bedrag, 0));
  return { links, midden, rechts: midden - links };
}
function overBlad() {
  const { links, midden, rechts } = drieBedragen(R.totalen(regels()).over), ps = R.nietOpzij(D.posten, D.potjes);
  const rij = (n, c, sub = '') => `<div class="rij"><span class="n">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="bed">${c}</span></div>`;
  const f = toon(`${kop('Wat hou je over?')}<div class="kaart">${rij('Over per maand', euro(midden), 'blijft op je rekening staan')}${rij('Nog opzij zetten', euro(-rechts), 'voor kosten zonder potje')}${rij('<b>Voor leuke dingen</b>', `<b>${euro(links)}</b>`)}</div>
  ${ps.length ? `<div class="gkop"><span>Nog opzij zetten, per maand</span></div><div class="kaart">${ps.map(x => (x.post ? rij(esc(x.post.naam), euro(x.bedrag, 2), termijn(x.post)) : rij(`Potje ${esc(x.pot.naam)}`, euro(x.bedrag, 2), 'de inleg is lager dan de kosten'))).join('')}</div>` : '<p class="uitleg">Voor al je kwartaal- en jaarkosten leg je genoeg in.</p>'}
  ${zonderPot().length ? '<button type="button" class="knop" id="o-zonder">Potjes kiezen</button>' : ''}`, async () => {});
  if (f.querySelector('#o-zonder')) f.querySelector('#o-zonder').onclick = zonderBlad;
}
// ---- jaarlasten: alles wat per kwartaal of jaar komt, en hoeveel daarvan al in potjes zit
const jaarBalk = (deel, dik = '') => `<span class="doelbalk jaar ${dik}"><i style="width:${deel}%"></i></span>`;
function jaarKaart() {
  const j = R.jaarlasten(D.posten, D.potjes, D.vandaag);
  return j.jaar ? `<div class="kaart"><button class="rij" data-a="tab" data-v="jaarlasten"><span class="n"><span class="tss"><b>Jaarlasten</b><b class="bed">${euro(j.jaar)} per jaar</b></span>${jaarBalk(j.deel)}<small>${j.deel}% gespaard, ${euro(j.gespaard)} in potjes</small></span><span class="pijl">›</span></button></div>` : '';
}
function jaarScherm() {
  const j = R.jaarlasten(D.posten, D.potjes, D.vandaag), nu = Number(D.vandaag.slice(5, 7)), som = xs => xs.reduce((t, x) => t + x.jaar, 0);
  const rij = x => `<button class="rij" data-a="post" data-v="${x.p.id}"><span class="n"><span class="tss"><span>${esc(x.p.naam)}</span><span class="bed">${euro(x.jaar)}</span></span>${x.pot ? jaarBalk(x.gespaard / x.jaar * 100) : ''}<small>${[
    x.pot && `${euro(x.gespaard)} gespaard`, x.p.freq === 'kwartaal' && `${exact(x.p.bedrag)} per kwartaal`, x.p.freq === 'maand' && `${exact(x.p.bedrag)} per maand`,
    x.over !== null && `betalen ${x.over ? 'in ' + MND[(nu - 1 + x.over) % 12] : 'deze maand'}`, x.p.wisselend && 'geen vaste maand', x.p.zelf && 'betaal je zo'].filter(Boolean).join(', ') || 'betaalmaand nog niet ingevuld'}</small></span><span class="pijl">›</span></button>`;
  const deel = (titel, xs) => xs.length ? `<div class="gkop"><span>${titel}</span><span>${euro(som(xs))}</span></div><div class="kaart">${xs.map(rij).join('')}</div>` : '';
  return `<button class="knopt" data-a="tab" data-v="overzicht">‹ Overzicht</button><div class="kop"><h1>Jaarlasten</h1></div>
  ${j.jaar ? `<div class="lab">Samen per jaar</div><div class="groot">${euro(j.jaar)}</div><p class="lab" style="margin:2px 0 0">dat is ${euro(j.jaar / 12)} per maand</p>
  ${jaarBalk(j.deel, 'dik')}<div class="tss kl"><span>${j.deel}% gespaard</span><span>${euro(j.gespaard)} in potjes</span></div>` : '<p class="leeg">Hier komen kosten die je per kwartaal of per jaar betaalt.</p>'}
  ${deel('Met een potje', j.met)}${deel('Nog geen potje', j.zonder)}${zonderPot().length ? '<button class="knop" data-a="zonder">Potjes kiezen</button>' : ''}${deel('Betaal je per maand', j.maand)}`;
}
function overzicht() {
  const t = R.totalen(regels());
  const delen = [['vast', 'Vast'], ['jaarlasten', 'Jaarlasten'], ['sparen', 'Sparen'], ['over', t.over < 0 ? 'Tekort' : 'Vrij']];
  const cats = D.categorieen.map(c => [c, R.som(D.posten.filter(p => p.categorie === c && R.soort(p) === 'vast'))]).filter(c => c[1] > 0).sort((a, b) => b[1] - a[1]);
  const let_ = contracten().filter(aandacht);
  const { midden, rechts, links } = drieBedragen(t.over);
  const kant_ = (c, n) => `<button data-a="over"><b class="${c < 0 && n === 'voor leuke dingen' ? 'min' : ''}">${euro(c)}</b><span>${n}</span></button>`;
  return `<div class="vakken"><div class="vak"><div class="lab mid">${midden < 0 ? 'Tekort per maand' : 'Over per maand'}</div><div class="drie">${kant_(links, 'voor leuke dingen')}<div class="groot">${euro(midden)}</div>${kant_(-rechts, 'nog opzij zetten')}</div>
  <button class="lab mid" data-a="cat" data-v="Inkomen">van ${euro(t.inkomen)} inkomen ›</button>
  <div class="balk" aria-hidden="true">${delen.filter(d => t[d[0]] > 0).map(d => `<i style="flex:${t[d[0]]} 0 0;background:${KLEUR[d[0]]}"></i>`).join('')}</div>
  <div class="leg">${delen.map(([k, n]) => {
    const v = { vast: '*vast', jaarlasten: 'jaarlasten', sparen: 'Sparen' }[k];
    const in_ = `<i style="background:${KLEUR[k]}"></i><span>${n}</span>${euro(t[k])}`;
    return v ? `<button data-a="${k === 'jaarlasten' ? 'tab' : 'cat'}" data-v="${v}">${in_}</button>` : `<div>${in_}</div>`;
  }).join('')}</div></div>
  <div class="vak rechts">${let_.slice(0, 2).map(p => `<button class="let" data-a="${voorbij(p) ? 'verlopen' : 'post'}" data-v="${p.id}"><span><b>${esc(p.naam)}</b><span class="kl">${contractTekst(p)}</span></span><span class="pijl">›</span></button>`).join('')}
  ${let_.length > 2 ? `<button class="knopt" data-a="tab" data-v="contracten">Nog ${let_.length - 2} contracten die aandacht vragen ›</button>` : ''}
  ${verbeterKaart()}${jaarKaart()}${vermogenKaart()}
  ${openRekeningen().slice(0, 3).map(betaalMelding).join('')}</div>
  <div class="vak"><div class="kaart cat">${cats.map(([c, b]) => `<button class="rij" data-a="cat" data-v="${esc(c)}"><span class="n">${esc(c)}</span><span class="streep"><i style="width:${b / cats[0][1] * 100}%"></i></span><span class="bed">${euro(b)}</span><span class="pijl">›</span></button>`).join('')}</div></div></div>`;
}

const postTabs = () => `<div class="seg f">${[['inkomsten', 'Inkomsten'], ['kosten', 'Kosten']].map(([v, n]) => `<button data-a="kant" data-v="${v}" ${kant === v ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</div>`;
const FREQ = { maand: 'per maand', kwartaal: 'per kwartaal', jaar: 'per jaar' };
function onder(p) {
  const pot = p.pot ? potje(p.pot) : D.potjes.find(x => R.gekoppeld(x) && x.posten.includes(p.id));
  // Sparen gaat naar een rekening, een rekening wordt uit een potje betaald
  const waar = pot && (p.categorie === 'Sparen' ? `Naar ${esc((potRekening(pot) || { naam: 'spaarrekening' }).naam)}<br>Potje ${esc(pot.naam)}${pot.inleg ? `, elke ${pot.dag === 31 ? 'laatste dag van de maand' : `maand op ${dagNaam(pot.dag)}`}` : ''}` : `Via potje ${esc(pot.naam)}`);
  return [termijn(p), waar].filter(Boolean).join('. ');
}
function termijn(p) {
  if (p.freq === 'maand') return p.contract && p.contract.eind ? `Contract t/m ${datum(p.contract.eind)}` : '';
  return `${exact(p.bedrag)} ${FREQ[p.freq]}${p.maand ? ', ' + (p.freq === 'jaar' ? 'in ' : 'vanaf ') + MND[p.maand - 1] : p.wisselend ? ', geen vaste maand' : ''}`;
}
// Keuzelijst voor de betaalmaand. 'w' is een rekening die op geen vast moment komt, zoals onderhoud.
const maandKeuze = p => opties([['', 'Weet ik niet'], ['w', 'Geen vaste maand'], ...MND.map((m, i) => [i + 1, m])], p ? p.maand || (p.wisselend ? 'w' : '') : '');
const leesMaand = v => ({ maand: Number(v) || null, ...(v === 'w' ? { wisselend: true } : {}) });
function postRij(p) {
  const sub = onder(p);
  return `<button class="rij" data-a="${kies ? 'vink' : p.pot ? 'pot' : 'post'}" data-v="${p.pot || p.id}" ${kies ? `aria-pressed="${kies.has(p.id)}"` : ''}>
  ${kies ? `<span class="vink">${kies.has(p.id) ? '✓' : ''}</span>` : ''}<span class="n">${esc(p.naam)}${sub ? `<small>${sub}</small>` : ''}</span><span class="bed">${euro(R.perMaand(p), 2)}</span></button>`;
}
function lijst() {
  const z = zoek.trim().toLowerCase();
  const ps = (kies ? D.posten : regels()).filter(p => (p.categorie === 'Inkomen') === (kant === 'inkomsten') && (!z || p.naam.toLowerCase().includes(z)) && (!filter || p.categorie === filter || (filter === '*vast' && R.soort(p) === 'vast')));
  return D.categorieen.map(c => {
    const g = ps.filter(p => p.categorie === c);
    return g.length ? `<section class="groep"><div class="gkop"><span>${esc(c)}</span><span>${euro(R.som(g))} p/m</span></div><div class="kaart">${g.map(postRij).join('')}</div></section>` : '';
  }).join('') || `<p class="leeg">${z ? 'Niets gevonden.' : kant === 'inkomsten' ? 'Nog geen inkomsten. Tik op de plusknop om ze toe te voegen.' : 'Nog geen kosten. Tik op de plusknop om ze toe te voegen.'}</p>`;
}
// Een categorie kan ook jaarlasten hebben; op het overzicht staan die apart
function catUitleg() {
  const deel = s => R.som(D.posten.filter(p => p.categorie === filter && R.soort(p) === s)), vast = deel('vast'), jaar = deel('jaarlasten');
  return jaar && filter !== 'Jaarlasten' ? `<p class="uitleg">${vast ? `${euro(vast)} per maand, en ` : ''}${euro(jaar)} per maand aan jaarlasten.</p>` : '';
}
function posten() {
  const inkomsten = kant === 'inkomsten', alles = regels().filter(p => (p.categorie === 'Inkomen') === inkomsten);
  const titel = filter === '*vast' ? 'Vaste lasten' : filter || (inkomsten ? 'Inkomsten' : 'Kosten');
  return `${kies ? '' : postTabs()}<div class="kop">${kies ? `<button class="knopt" data-a="stopkies">Annuleer</button><b>${kies.size} gekozen</b><span></span>`
    : `<h1>${esc(titel)}</h1>${D.eigen.includes(filter) ? `<button class="knopt" data-a="hernoem" data-v="${esc(filter)}">Wijzig</button>` : inkomsten || !alles.length ? '' : '<button class="knopt" data-a="kies">Selecteer</button>'}`}</div>
  ${filter && !kies ? '<button class="knopt" data-a="kant" data-v="kosten">‹ Alle kosten</button>' : ''}
  ${filter && !kies ? catUitleg() : ''}
  ${filter || kies ? '' : `<p class="uitleg">Samen ${euro(R.som(alles))} per maand</p>`}
  <input class="in" id="zoek" type="search" name="zoekterm-q" autocapitalize="none" enterkeyhint="search" ${GEENVUL} placeholder="Zoeken" aria-label="Zoeken" value="${esc(zoek)}">
  <div id="lijst">${lijst()}</div>`;
}

function contractScherm() {
  const cs = contracten(), met = cs.filter(p => p.contract.eind), zonder = cs.filter(p => !p.contract.eind);
  return `<div class="kop"><h1>Contracten</h1></div>
  ${cs.length ? '' : '<p class="leeg">Nog geen contracten. Tik op de plusknop voor een nieuw contract. Staat het al bij je kosten? Open het daar en zet “Dit is een contract” aan.</p><button class="knop stil" data-a="kant" data-v="kosten">Naar je kosten</button>'}
  <div class="raster">${met.map(p => {
    const s = R.contractStatus(p.contract, D.vandaag);
    return `<button class="contract ${aandacht(p) ? 'aandacht' : ''}" data-a="${voorbij(p) ? 'verlopen' : 'post'}" data-v="${p.id}"><span class="tss"><b>${esc(p.naam)}</b><span class="bed">${euro(R.perMaand(p), 2)} p/m</span></span>
    ${s.deel === null ? '' : `<span class="streep" style="display:block"><i style="width:${s.deel * 100}%"></i></span>`}
    <span class="tss kl"><span>${p.contract.start ? datum(p.contract.start) : ''}</span><span>${datum(p.contract.eind)}</span></span><span style="display:block;font-size:14px;margin-top:8px">${contractTekst(p)}</span></button>`;
  }).join('')}</div>
  ${zonder.length ? `<div class="gkop"><span>Zonder einddatum</span></div><div class="kaart">${zonder.map(p => `<button class="rij" data-a="post" data-v="${p.id}"><span class="n">${esc(p.naam)}<small>${contractTekst(p)}</small></span><span class="bed">${euro(R.perMaand(p), 2)}</span></button>`).join('')}</div>` : ''}`;
}


// Contract is voorbij: vragen hoe het verder gaat. Was de vorige periode een jaar, dan staat nog een jaar bovenaan.
function verlopenBlad(p) {
  const n = R.jaarErbij(p.contract, D.vandaag), pot = D.potjes.find(x => x.posten.includes(p.id));
  const jaar = ['jaar', 'Met een jaar verlengd', `Tot ${lang(n.eind)}`], maand = ['maand', 'Maandelijks opzegbaar', 'Loopt door zonder einddatum'];
  const keuzes = [...(n.jaar ? [jaar, maand] : [maand, jaar]), ['stop', 'Niet verlengd', 'De post verdwijnt uit je kosten'], ['anders', 'Anders', 'Vul zelf een einddatum in']];
  const f = toon(`${kop('Contract afgelopen')}
  <p class="uitleg">${esc(p.naam)} liep tot ${lang(p.contract.eind)}. Hoe gaat het verder?</p>
  <div class="kaart keuzes" role="radiogroup" aria-label="Hoe gaat het verder?">${keuzes.map(([v, t, sub]) => `<label class="rij"><input type="radio" name="verder" value="${v}"><span class="n">${t}<small>${sub}</small></span></label>`).join('')}</div>
  <div class="f" id="v-eindvak" hidden><label for="v-eind">Nieuwe einddatum</label><input class="in" type="date" id="v-eind" name="eind" min="${D.vandaag}"></div>
  <p class="uitleg" id="v-uit" aria-live="polite"></p><div class="fout" role="alert"></div><button class="knop">Opslaan</button>
  <button type="button" class="knop stil" id="v-post" style="margin-top:12px">Post openen</button>`, async () => {
    const w = f.verder.value, c = p.contract;
    if (!w) throw new Error('Kies hoe het verder gaat.');
    if (w === 'stop') return verwijder('posten', p);
    if (w === 'anders' && !(f.eind.value >= D.vandaag)) throw new Error('Vul een einddatum in die nog moet komen.');
    const nieuw = w === 'jaar' ? { start: n.start, eind: n.eind, opzeg: c.opzeg } : w === 'maand' ? { start: c.start, eind: null, opzeg: 1, vrij: true } : { start: c.eind, eind: f.eind.value, opzeg: c.opzeg };
    const { id, versie, ...item } = p;
    await bewaar('posten', id, versie, R.controleer({ ...item, contract: nieuw }, D.categorieen));
  });
  f.oninput = () => {
    $('#v-eindvak').hidden = f.verder.value !== 'anders';
    $('#v-uit').textContent = f.verder.value === 'stop' ? `Vergist? Na het opslaan kun je hem meteen terugzetten, en later via het logboek.${pot ? ` Je potje ${pot.naam} blijft bestaan, pas daar zelf de inleg aan.` : ''}` : '';
    f.querySelector('.fout').textContent = '';
  };
  f.querySelector('#v-post').onclick = () => postBlad(p);
}
// ---- verbeteringen: alles wat nog beter kan staat bij elkaar achter één knop op het overzicht.
// Wat haast heeft (contract opzeggen, rekening betaald?) staat hier niet tussen, dat blijft op het overzicht zelf.
const zonderMaand = () => D.posten.filter(p => R.soort(p) === 'jaarlasten' && p.freq !== 'maand' && p.bedrag > 0 && !p.maand && !p.wisselend && !p.zelf); // zonder potje maakt de maand niet uit
function verbeteringen() {
  const zonder = zonderPot(), maand = zonderMaand(), oud = R.nakijken(D.posten, D.vandaag), lijkt = R.lijktContract(D.posten), eind = R.zonderEind(D.posten), los = D.potjes.filter(p => !R.gekoppeld(p) || !potRekening(p));
  const laag = D.potjes.filter(p => { const b = R.potje(p, D.posten, D.vandaag); return R.tekortKomt(p, D.posten, D.vandaag) && !akkoord(p, b.nodig); });
  const namen = xs => `${esc(xs.slice(0, 2).map(x => x.naam).join(', '))}${xs.length > 2 ? ` en nog ${xs.length - 2}` : ''}`;
  return [
    ['zonder', '', 'Kosten zonder potje', zonder, `${euro(perJaar(zonder))} per jaar. Zet ${euro(inlegVoor(zonder))} per maand opzij.`],
    ['maanden', '', 'Betaalmaand invullen', maand, namen(maand)],
    ['nakijken', '', 'Klopt dit nog?', oud, namen(oud)],
    ['contractvraag', 'lijkt', 'Is dit een contract?', lijkt, namen(lijkt)],
    ['contractvraag', 'zonder', 'Contract zonder einddatum', eind, namen(eind)],
    ['inleg', laag.length && laag[0].id, 'Inleg te laag', laag, namen(laag)],
    ['koppel', los.length && los[0].id, 'Potje zonder spaarrekening', los, namen(los)],
  ].filter(x => x[3].length).map(([actie, v, titel, xs, sub]) => ({ actie, v, titel, sub, n: xs.length }));
}
function verbeterKaart() {
  const n = verbeteringen().reduce((t, x) => t + x.n, 0);
  return n ? `<button class="let beter" data-a="tab" data-v="verbeter"><span class="tel">${n}</span><span><b>Verbeteren</b><span class="kl">${n === 1 ? 'Nog 1 ding' : `Nog ${n} dingen`} om je boekje beter te laten kloppen</span></span><span class="pijl">›</span></button>` : '';
}
function verbeterScherm() {
  const xs = verbeteringen();
  return `<button class="knopt" data-a="tab" data-v="overzicht">‹ Overzicht</button><div class="kop"><h1>Verbeteren</h1></div>
  ${xs.length ? `<p class="uitleg">Hoe meer je invult, hoe beter Poen klopt. Je doet het regel voor regel en kunt altijd stoppen.</p><div class="kaart">${xs.map(x => `<button class="rij" data-a="${x.actie}" data-v="${x.v}"><span class="n">${x.titel}<small>${x.sub}</small></span><span class="bed">${x.n}</span><span class="pijl">›</span></button>`).join('')}</div>` : '<p class="leeg">Alles is ingevuld. Er valt nu niets te verbeteren.</p>'}`;
}
const keuzeRij = (v, n, sub, aan) => `<button type="button" class="rij" data-k="${v}"><span class="n">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="pijl">${aan ? '✓' : '›'}</span></button>`;
// Eén post per scherm. Elke keuze wordt meteen bewaard, dus stoppen kan altijd zonder iets kwijt te raken.
// maak(p, ga, meer, verder) geeft [html, koppel(f)]; ga(item) bewaart en gaat door, ga('weg') verwijdert de post, ga() slaat over.
// verder(keuze) toont een tweede scherm voor dezelfde post, met die keuze in 'meer'.
function perRegel(titel, ps, maak) {
  const ids = ps.map(p => p.id);
  const stap = (i, meer) => {
    const p = post(ids[i]);
    if (!p) { if (i + 1 < ids.length) stap(i + 1); else blad.close(); return; }
    let bezig = false;
    const ga = async item => {
      if (bezig) return;
      bezig = true;
      try {
        if (item === 'weg') { await verwijder('posten', p); teken(); } else if (item) { await bewaar('posten', p.id, p.versie, R.controleer(item, D.categorieen)); await laad(); teken(); }
        if (i + 1 < ids.length) stap(i + 1); else blad.close();
      } catch (err) {
        if (err.code === 409) { await laad().catch(() => {}); teken(); }
        if (blad.contains(f)) f.querySelector('.fout').textContent = err.message;
      }
      bezig = false;
    };
    const [html, koppel] = maak(p, ga, meer, (keuze = true) => stap(i, keuze));
    const f = toon(`${kop(titel).replace('Annuleer', 'Klaar')}${ids.length > 1 && ids.length <= 15 ? `<div class="stap" aria-hidden="true">${ids.map((_, j) => `<i class="${j <= i ? 'aan' : ''}"></i>`).join('')}</div>` : ''}
    <div class="lab">${i + 1} van ${ids.length}</div><div class="tss" style="font-size:20px;font-weight:700;margin:2px 0"><span>${esc(p.naam)}</span><span class="bed">${euro(R.perMaand(p), 2)} p/m</span></div>
    ${termijn(p) ? `<p class="uitleg">${termijn(p)}</p>` : ''}${html}<div class="fout" role="alert"></div>
    ${i || meer ? `<button type="button" class="knopt" id="r-terug">‹ ${meer ? 'Andere keuze' : 'Vorige'}</button>` : ''}`, async () => {});
    f.onsubmit = e => e.preventDefault();
    koppel(f);
    if (i || meer) f.querySelector('#r-terug').onclick = () => stap(meer ? i : i - 1);
    blad.scrollTop = 0; blad.focus();
  };
  if (ids.length) stap(0);
}
const opKeuze = (f, werk) => f.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => werk(b.dataset.k); });
function maandenBlad() {
  perRegel('Betaalmaand invullen', zonderMaand(), (p, ga) => {
    const jaar = p.freq === 'jaar', keuzes = jaar ? MND.map((m, i) => [i + 1, m]) : [0, 1, 2].map(i => [i + 1, [0, 3, 6, 9].map(k => MND[i + k]).join(', ')]);
    return [`<div class="gkop"><span>${jaar ? 'In welke maand betaal je dit?' : 'In welke maanden betaal je dit?'}</span></div>
    ${jaar ? `<div class="maanden">${keuzes.map(([v, m]) => `<button type="button" data-k="${v}" aria-pressed="${p.maand === v}">${m}</button>`).join('')}</div><div class="kaart">` : `<div class="kaart">${keuzes.map(([v, m]) => keuzeRij(v, m, '', p.maand === v)).join('')}`}${keuzeRij('w', 'Geen vaste maand', 'Zoals onderhoud of een reparatie')}${keuzeRij('later', 'Later', 'Weet je het niet? Kijk dan op je vorige rekening')}</div>`,
    f => opKeuze(f, v => { const { id, versie, ...item } = p; ga(v === 'later' ? null : { ...item, ...leesMaand(v) }); })];
  });
}
function nakijkenBlad() {
  perRegel('Klopt dit nog?', R.nakijken(D.posten, D.vandaag), (p, ga, keuze, verder) => {
    const { id, versie, ...item } = p, pot = D.potjes.find(x => x.posten.includes(p.id));
    if (keuze === 'weg') return [`<p class="uitleg">De post verdwijnt uit je boekje. Terugzetten kan later via het logboek.${pot ? ` Potje ${esc(pot.naam)} blijft bestaan, pas daar zelf de inleg aan.` : ''}</p><button class="knop">Ja, verwijderen</button>`,
      f => { f.onsubmit = e => { e.preventDefault(); ga('weg'); }; }];
    if (keuze) return [`<div class="gkop"><span>Wat is het nu ${FREQ[p.freq]}?</span></div><div class="bedrag"><span>€</span><tekst-vak name="bedrag" ${cijfers} placeholder="0,00" aria-label="Nieuw bedrag ${FREQ[p.freq]}"></tekst-vak></div>
      ${pot && R.gekoppeld(pot) ? `<p class="uitleg">Deze post zit in potje ${esc(pot.naam)}. Je inleg blijft gelijk. Is die daarna te laag, dan zie je dat bij Verbeteren.</p>` : ''}<button class="knop">Opslaan</button>`, f => {
      f.bedrag.focus();
      f.onsubmit = e => {
        e.preventDefault();
        const bedrag = R.leesBedrag(f.bedrag.value);
        if (!bedrag) { f.querySelector('.fout').textContent = 'Vul een bedrag in, bijvoorbeeld 45 of 45,50.'; return; }
        ga({ ...item, bedrag, nagekeken: D.vandaag });
      };
    }];
    return [`<p class="uitleg">Dit bedrag is al een jaar of langer niet aangepast.</p><div class="kaart">${keuzeRij('ja', 'Klopt nog', 'Poen vraagt het over een jaar weer')}${keuzeRij('bedrag', 'Bedrag is veranderd', 'Vul in wat het nu is')}${keuzeRij('weg', 'Heb ik niet meer', 'De post verdwijnt uit je boekje')}${keuzeRij('later', 'Later')}</div>`,
      f => opKeuze(f, v => (v === 'ja' ? ga({ ...item, nagekeken: D.vandaag }) : v === 'later' ? ga() : verder(v)))];
  });
}
function contractVraag(soort) {
  const lijkt = soort === 'lijkt';
  perRegel(lijkt ? 'Is dit een contract?' : 'Zonder einddatum', lijkt ? R.lijktContract(D.posten) : R.zonderEind(D.posten), (p, ga, datum_, verder) => {
    const { id, versie, geenContract, ...item } = p, oud = p.contract || { start: null, opzeg: 1 };
    if (datum_) return [`<div class="twee" style="margin-top:14px"><div class="f"><label for="r-eind">Einddatum</label><input class="in" type="date" id="r-eind" name="eind" value="${oud.eind || ''}"></div>
      <div class="f"><label for="r-opzeg">Opzegtermijn</label><select class="in" id="r-opzeg" name="opzeg">${opties([[0, 'Geen'], [1, '1 maand'], [2, '2 maanden'], [3, '3 maanden']], oud.opzeg)}</select></div></div>
      ${lijkt ? '<p class="uitleg">Weet je de einddatum niet, laat die dan leeg.</p>' : ''}<button class="knop">Volgende</button>`, f => {
      f.onsubmit = e => {
        e.preventDefault();
        if (!lijkt && !f.eind.value) { f.querySelector('.fout').textContent = 'Vul de einddatum in.'; return; }
        ga({ ...item, contract: { start: oud.start, eind: f.eind.value || null, opzeg: Number(f.opzeg.value) } });
      };
    }];
    return [`<div class="gkop"><span>${lijkt ? 'Poen denkt dit door de omschrijving' : 'Hoe loopt dit contract?'}</span></div><div class="kaart">${keuzeRij('datum', lijkt ? 'Ja, met een einddatum' : 'Einddatum invullen', 'Poen waarschuwt je op tijd')}${keuzeRij('vrij', lijkt ? 'Ja, maandelijks opzegbaar' : 'Maandelijks opzegbaar', 'Loopt door zonder einddatum')}
      ${lijkt ? keuzeRij('nee', 'Nee, geen contract', 'Poen vraagt het niet meer') : ''}${keuzeRij('later', 'Later', 'Blijft bij Verbeteren staan')}</div>`,
    f => opKeuze(f, v => (v === 'datum' ? verder() : ga(v === 'later' ? null : v === 'nee' ? { ...item, contract: null, geenContract: true } : { ...item, contract: { start: oud.start, eind: null, opzeg: 1, vrij: true } })))];
  });
}

function kopbalk() {
  const ander = Thema.nu() === 'dark' ? 'light' : 'dark', n = D ? D.posten.length : 0;
  $('#top').innerHTML = `<div><img src="openbaar/icon-192.png?v=2" alt=""><span class="n"><b>Poen</b><small>${D && (D.slot || D.intro) ? 'Alleen voor jou' : `${n} ${n === 1 ? 'post' : 'posten'}`}</small></span>
  ${D && !D.slot && !D.intro ? `<button data-a="prive" aria-label="Bedragen verbergen" aria-pressed="${Prive.aan()}">${ICOON[Prive.aan() ? 'oogdicht' : 'oog']}</button><button data-a="tab" data-v="meer" aria-label="Meer">${ICOON.meer}</button>` : ''}<button data-a="thema" data-v="${ander}" aria-label="${ander === 'dark' ? 'Donkere' : 'Lichte'} weergave">${ICOON[ander]}</button></div>`;
}
function teken() {
  kopbalk();
  if (!D) return;
  $('#nav').hidden = !!kies || !!D.slot || !!D.intro;
  if (D.intro) { $('#balk').innerHTML = ''; introScherm(); return; }
  if (D.slot) { $('#balk').innerHTML = ''; slotScherm(); return; }
  const pot = potId && D.potjes.find(p => p.id === potId);
  if (tab === 'potje' && !pot) tab = potVan;
  $('#scherm').className = `t-${tab}${kies ? ' kiezen' : ''}`; // op een groot scherm hangt de breedte af van het tabblad
  $('#scherm').innerHTML = tab === 'log' ? logScherm() : tab === 'fblijst' ? feedbackScherm() : tab === 'meer' ? meerScherm() : tab === 'import' ? importScherm() : tab === 'vermogen' ? vermogenScherm() : tab === 'posten' ? posten() : !D.posten.length ? leeg()
    : tab === 'contracten' ? contractScherm() : tab === 'jaarlasten' ? jaarScherm() : tab === 'verbeter' ? verbeterScherm() : tab === 'potje' ? potScherm(pot) : overzicht();
  const z = $('#zoek');
  if (z) z.oninput = () => { zoek = z.value; $('#lijst').innerHTML = lijst(); };
  const actief = tab === 'potje' ? potVan : ['jaarlasten', 'verbeter'].includes(tab) ? 'overzicht' : tab;
  const knop = (t, n) => `<button data-a="tab" data-v="${t}" class="${actief === t ? 'aan' : ''}" ${actief === t ? 'aria-current="page"' : ''}>${ICOON[t]}${n}</button>`;
  $('#nav').innerHTML = `<div>${knop('overzicht', 'Overzicht')}${knop('posten', 'Posten')}<button class="plus" data-a="nieuw" aria-label="Toevoegen">${ICOON.plus}<span class="pc">Toevoegen</span></button>${knop('vermogen', 'Vermogen')}${knop('contracten', 'Contracten')}</div>`;
  const gekozen = kies ? D.posten.filter(p => kies.has(p.id)) : [];
  $('#balk').innerHTML = kies ? `<div><div><div class="tss"><span>Samen per jaar</span><b>${euro(R.som(gekozen) * 12)}</b></div><div class="tss"><span>Samen per maand</span><b>${euro(R.som(gekozen), 2)}</b></div>
    <div class="twee"><button class="knop stil" data-a="zetcat" ${gekozen.length ? '' : 'disabled'}>Categorie</button><button class="knop" data-a="maakpot" ${gekozen.length ? '' : 'disabled'}>Maak een potje</button></div></div></div>` : '';
}

// ---------------------------------------------------------------- formulieren
const blad = $('#blad');
blad.tabIndex = -1;
// Zolang het blad open is staat de pagina erachter stil. Vastzetten met 'fixed', want iOS negeert overflow:hidden soms.
let vastOp = null;
function zetVast() {
  vastOp = scrollY;
  Object.assign(document.body.style, { position: 'fixed', top: `-${vastOp}px`, left: 0, right: 0 });
}
blad.addEventListener('close', () => {
  if (vastOp === null || blad.open) return;
  document.body.removeAttribute('style');
  scrollTo(0, vastOp);
  vastOp = null;
});
// Het toetsenbord van een telefoon schuift over de pagina heen. Zolang het er is, staat het blad er precies boven.
const zicht = window.visualViewport;
function boven() {
  const open = !!zicht && blad.open && document.documentElement.clientHeight - zicht.height * zicht.scale > 120;
  blad.classList.toggle('boven', open);
  if (!open) return;
  blad.style.setProperty('--onder', `${zicht.offsetTop + zicht.height}px`);
  blad.style.setProperty('--hoog', `${zicht.height}px`);
  if (blad.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
}
if (zicht) for (const e of ['resize', 'scroll']) zicht.addEventListener(e, boven);
blad.addEventListener('focusin', () => setTimeout(boven, 350)); // na het uitschuiven van het toetsenbord
// Op een telefoon eerst het formulier laten zien; het toetsenbord komt bij de eerste tik in een veld
const begin = veld_ => { if (!matchMedia('(pointer:coarse)').matches) veld_.focus(); };
function toon(html, bewaar) {
  blad.innerHTML = `<form novalidate>${html}</form>`;
  const f = blad.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault();
    const k = f.querySelector('.knop'), fout = f.querySelector('.fout');
    k.disabled = true;
    try { await bewaar(f); await laad(); blad.close(); teken(); } catch (err) {
      fout.textContent = err.message;
      if (err.code === 409) { await laad().catch(() => {}); blad.close(); teken(); toast(err.message); }
    }
    k.disabled = false;
  };
  if (!blad.open) { zetVast(); blad.showModal(); blad.focus(); } // anders krijgt Annuleer een kader
  return f;
}
const kop = t => `<div class="kop"><button type="button" class="knopt" data-a="sluit">Annuleer</button><b>${t}</b><span></span></div>`;
const opties = (lijst_, nu) => lijst_.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(nu) ? 'selected' : ''}>${esc(n)}</option>`).join('');

// Keuzelijst met onderaan een eigen categorie
const NIEUW = '+nieuw';
const catVeld = nu => `<div class="f"><label for="f-cat">Categorie</label><select class="in" id="f-cat" name="categorie">${opties([['', 'Kies een categorie'], ...D.categorieen.map(x => [x, x]), [NIEUW, 'Nieuwe categorie…']], nu)}</select></div>
  <div class="f" id="f-eigen" hidden><label for="f-eigencat">Nieuwe categorie</label><tekst-vak class="in" id="f-eigencat" name="eigencat" maxlength="30" placeholder="Bijvoorbeeld Huisdieren"></tekst-vak></div>`;
const leesCat = f => R.schoneCategorie(f.categorie.value === NIEUW ? f.eigencat.value : f.categorie.value, D.categorieen);
const toonEigen = (f, e) => {
  $('#f-eigen').hidden = f.categorie.value !== NIEUW;
  if (e && e.target === f.categorie && f.categorie.value === NIEUW) f.eigencat.focus();
};
async function zetCategorie(posten_, categorie) {
  for (const { id, versie, ...item } of posten_) if (item.categorie !== categorie) await bewaar('posten', id, versie, { ...item, categorie });
}
function catBlad(ids) {
  const f = toon(`${kop('Andere categorie')}<p class="uitleg">Voor ${ids.length === 1 ? 'de gekozen post' : `de ${ids.length} gekozen posten`}.</p>${catVeld('')}
  <div class="fout" role="alert"></div><button class="knop">Opslaan</button>`, async () => {
    await zetCategorie(ids.map(post).filter(Boolean), leesCat(f));
    kies = null;
  });
  f.oninput = e => toonEigen(f, e);
}
function hernoemBlad(oud) {
  const f = toon(`${kop('Categorie wijzigen')}<div class="f"><label for="f-eigencat">Categorie</label><tekst-vak class="in" id="f-eigencat" name="eigencat" maxlength="30" value="${esc(oud)}"></tekst-vak></div>
  <p class="uitleg">Kies je een categorie die al bestaat, dan worden ze samengevoegd.</p><div class="fout" role="alert"></div><button class="knop">Opslaan</button>`, async () => {
    const nieuw = R.schoneCategorie(f.eigencat.value, D.categorieen.filter(c => c !== oud));
    await zetCategorie(D.posten.filter(p => p.categorie === oud), nieuw);
    filter = nieuw === 'Inkomen' ? '' : nieuw;
    if (nieuw === 'Inkomen') kant = 'inkomsten';
  });
  begin(f.eigencat);
}

function postBlad(p, pot) { // met pot: een nieuwe regel in dat potje
  const nieuwContract = !p && tab === 'contracten', c = p ? p.contract : nieuwContract ? { opzeg: 1 } : null;
  const inkomst = !p && tab === 'posten' && kant === 'inkomsten';
  const f = toon(`${p ? kop('Post wijzigen') : pot ? kop('Regel toevoegen') : kopNieuw('post')}
  <div class="bedrag"><span>€</span><tekst-vak name="bedrag" inputmode="decimal" placeholder="0,00" aria-label="Bedrag op de rekening" value="${p ? (p.bedrag / 100).toFixed(2).replace('.', ',') : ''}"></tekst-vak></div>
  <div class="f seg" role="radiogroup" aria-label="Hoe vaak">${[['maand', 'Maand'], ['kwartaal', 'Kwartaal'], ['jaar', 'Jaar']].map(([v, n]) => `<label><input type="radio" name="freq" value="${v}" ${(p ? p.freq : 'maand') === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
  <p class="uitleg" id="f-pm" aria-live="polite"></p>
  <div class="f"><label for="fwat">Omschrijving</label><tekst-vak class="in" id="fwat" name="wat" maxlength="80" value="${p ? esc(p.naam) : ''}"></tekst-vak></div>
  ${catVeld(p ? p.categorie : inkomst ? 'Inkomen' : D.eigen.includes(filter) ? filter : '')}
  <p class="uitleg" id="f-om" hidden>Je spaarde hier elke maand voor. Vul bovenaan in wat de rekening per jaar is, en hieronder wanneer je hem betaalt. Je potje spaart gewoon door.</p>
  <div class="f" id="f-maandvak"><label for="f-maand"></label><select class="in" id="f-maand" name="maand">${maandKeuze(p)}</select></div>
  ${p && p.zelf ? '<label class="schak" id="f-zelfvak">Betaal ik zo, zonder potje<input type="checkbox" name="zelf" checked></label>' : ''}
  <label class="schak">Dit is een contract<input type="checkbox" name="contract" ${c ? 'checked' : ''}></label>
  <div id="f-contract"><label class="schak">Maandelijks opzegbaar<input type="checkbox" name="vrij" ${c && c.vrij ? 'checked' : ''}></label>
  <div class="twee"><div class="f"><label for="f-start">Startdatum</label><input class="in" type="date" id="f-start" name="start" value="${c && c.start || ''}"></div>
  <div class="f" id="f-eindvak"><label for="f-eind">Einddatum</label><input class="in" type="date" id="f-eind" name="eind" value="${c && c.eind || ''}"></div></div>
  <div class="f" id="f-opzegvak"><label for="f-opzeg">Opzegtermijn</label><select class="in" id="f-opzeg" name="opzeg">${opties([[0, 'Geen'], [1, '1 maand'], [2, '2 maanden'], [3, '3 maanden']], c ? c.opzeg : 1)}</select></div><p class="uitleg"></p></div>
  ${pot && R.gekoppeld(pot) ? `<div class="f" id="f-meervak"><span class="l">Inleg van dit potje verhogen?</span><div class="seg">${['ja', 'nee'].map(v => `<label><input type="radio" name="meer" value="${v}"><span></span></label>`).join('')}</div><p class="uitleg" aria-live="polite"></p></div>` : ''}
  <div class="fout" role="alert"></div><button class="knop">Opslaan</button>${p ? '<button type="button" class="weg">Verwijderen</button>' : ''}`, async () => {
    const bedrag = R.leesBedrag(f.bedrag.value);
    if (bedrag === null) throw new Error('Vul een bedrag in, bijvoorbeeld 45 of 45,50.');
    const item = R.controleer({
      naam: f.wat.value, bedrag, freq: f.freq.value, categorie: leesCat(f), ...leesMaand(f.maand.value),
      contract: f.contract.checked ? { start: f.start.value || null, ...(f.vrij.checked ? { eind: null, opzeg: 1, vrij: true } : { eind: f.eind.value || null, opzeg: Number(f.opzeg.value) }) } : null,
      ...(p && p.geenContract && !f.contract.checked ? { geenContract: true } : {}),
      ...(f.zelf && f.zelf.checked && f.freq.value !== 'maand' ? { zelf: true } : {}) }, D.categorieen);
    if (pot) await regelInPot(pot, item, f.meer && f.meer.value);
    else if (!p || !await postMetPot(p, item)) await bewaar('posten', p ? p.id : nieuwId(), p ? p.versie : null, item);
  });
  let zelfGekozen = !!f.categorie.value;
  // Spaarpost in een potje die eigenlijk voor een rekening is: per maand sparen wordt dan één rekening per jaar, en het potje spaart gewoon door
  const spaarde = p && p.categorie === 'Sparen' && p.freq === 'maand' && D.potjes.some(x => R.gekoppeld(x) && x.posten.includes(p.id));
  const naarRekening = () => {
    if (f.freq.value !== 'maand' || R.leesBedrag(f.bedrag.value) !== p.bedrag) return;
    f.freq.value = 'jaar';
    f.bedrag.value = bedragTekst(p.bedrag * 12);
    if (f.wat.value === p.naam) f.wat.value = potNaam(p.naam);
    $('#f-om').hidden = false;
  };
  const bij = e => {
    toonEigen(f, e);
    $('#f-maandvak').hidden = $('#f-pm').hidden = f.freq.value === 'maand';
    if (f.zelf) $('#f-zelfvak').hidden = f.freq.value === 'maand';
    const b = R.leesBedrag(f.bedrag.value);
    $('#f-pm').textContent = b ? `Dat is ${euro(R.perMaand({ bedrag: b, freq: f.freq.value }), 2)} per maand. Zo telt het mee in je overzicht.` : 'Vul het bedrag van de rekening in. Poen rekent het om naar een bedrag per maand.';
    if (f.meer) { // de inleg gaat alleen omhoog als je dat zelf kiest
      const { naar, blijft } = erbijIn(pot, { id: '', bedrag: b || 0, freq: f.freq.value, categorie: f.categorie.value === NIEUW ? '' : f.categorie.value, maand: Number(f.maand.value) || null }, D.posten);
      if (f.meer.value) f.querySelector('.fout').textContent = '';
      $('#f-meervak').hidden = naar === pot.inleg;
      $('#f-meervak').querySelectorAll('.seg span').forEach((s, i) => { s.textContent = i ? `Nee, blijft ${exact(pot.inleg)}` : `Ja, naar ${exact(naar)}`; });
      $('#f-meervak .uitleg').textContent = f.meer.value === 'ja' ? 'Verhoog dan ook je overboeking in de app van je bank.' : f.meer.value === 'nee' ? blijft : '';
    }
    $('#f-maandvak label').textContent = f.freq.value === 'jaar' ? 'In welke maand betaal je?' : 'Eén van de betaalmaanden';
    $('#f-contract').hidden = !f.contract.checked;
    $('#f-eindvak').hidden = $('#f-opzegvak').hidden = f.vrij.checked;
    const s = !f.vrij.checked && f.eind.value && R.opzegVoor({ eind: f.eind.value, opzeg: Number(f.opzeg.value) });
    f.querySelector('#f-contract .uitleg').textContent = s ? `Uiterlijk opzeggen op ${lang(s)}. ${D.versleuteld ? 'De laatste 30 dagen staat het bovenaan je overzicht.' : 'Je krijgt 30 en 7 dagen van tevoren een seintje.'}` : f.vrij.checked ? 'Je kunt er elke maand vanaf, dus Poen stuurt geen seintje.' : 'Zonder einddatum krijg je geen seintje.';
  };
  f.oninput = e => {
    if (e.target === f.categorie) zelfGekozen = true;
    if (spaarde && e.target === f.categorie && !['', 'Sparen', 'Inkomen'].includes(f.categorie.value)) naarRekening();
    if (e.target === f.wat && !zelfGekozen) f.categorie.value = R.raadCategorie(f.wat.value) || '';
    bij(e);
  };
  bij();
  if (p) f.querySelector('.weg').onclick = () => { blad.close(); doe(() => verwijder('posten', p)); };
  else f.bedrag.focus();
}


// ---------------------------------------------------------------- tikken
const naarBoven = () => { if (vastOp !== null) vastOp = 0; scrollTo(0, 0); };
const TIK = {
  tab: v => { tab = v; filter = zoek = ''; potId = kies = fondsId = rekId = null; teken(); naarBoven(); },
  kant: v => { kant = v; TIK.tab('posten'); },
  hernoem: hernoemBlad,
  contractvraag: contractVraag,
  maanden: maandenBlad,
  nakijken: nakijkenBlad,
  vooruit: () => vooruitBlad(),
  over: overBlad,
  verlopen: v => verlopenBlad(post(v)),
  zetcat: () => catBlad([...kies]),
  cat: v => { tab = 'posten'; kant = v === 'Inkomen' ? 'inkomsten' : 'kosten'; filter = v === 'Inkomen' ? '' : v; zoek = ''; teken(); naarBoven(); },
  post: v => postBlad(post(v)),
  nieuw: v => ({ post: postBlad, rekening: rekeningBlad, aandeel: aandeelBlad })[v || (tab === 'vermogen' ? 'rekening' : 'post')](null),
  sluit: () => blad.close(),
  prive: () => { Prive.zet(!Prive.aan()); kopbalk(); $('#top [data-a=prive]').focus(); },
  thema: v => { Thema.zet(v); kopbalk(); },
  kies: () => { if (tab !== 'posten') filter = ''; tab = 'posten'; kant = 'kosten'; zoek = ''; kies = new Set(); $('#toast').className = ''; teken(); naarBoven(); },
  stopkies: () => { kies = null; teken(); },
  vink: v => { kies.has(v) ? kies.delete(v) : kies.add(v); teken(); },
  maakpot: () => potBlad(null, [...kies]),
  pot: v => { potVan = tab === 'posten' ? 'posten' : 'vermogen'; if (tab !== 'vermogen') rekId = null; tab = 'potje'; potId = v; teken(); naarBoven(); },
  potwijzig: v => potBlad(D.potjes.find(p => p.id === v)),
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el) TIK[el.dataset.a](el.dataset.v);
});
async function start() {
  try { await laad(); teken(); } catch (e) {
    kopbalk();
    $('#scherm').innerHTML = `<h1>Poen</h1><p class="leeg">${esc(e.message)}</p>`;
  }
}
// Verse gegevens als er op een ander apparaat iets is veranderd, maar nooit onder een open formulier of selectie door
const bezet = () => document.hidden || !D || blad.open || kies || D.slot || D.intro || tab === 'import' || (document.activeElement && document.activeElement.closest('main input,main textarea,main tekst-vak'));
async function ververs() {
  if (bezet()) return;
  const eerst = rauw, nieuw = await api('alles').catch(() => null);
  if (!nieuw || rauw !== eerst || JSON.stringify(nieuw) === rauw || bezet()) return; // niets nieuws, of intussen zelf iets gedaan
  const versie = D.app; // na een update van de app hoort er ook een nieuwe pagina bij
  await laad(nieuw);
  if (D.app !== versie) location.reload();
  else if (!bezet()) teken();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && D && !D.slot) { haalKoersen(); ververs(); } });
// Op een computer blijft Poen vaak in beeld staan terwijl je op je telefoon iets wijzigt
addEventListener('focus', ververs);
setInterval(ververs, 60000);
