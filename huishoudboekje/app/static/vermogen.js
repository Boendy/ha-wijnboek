'use strict';
// Vermogen: spaarrekeningen en aandelen. De server geeft alleen koersen; aantallen en bedragen rekent de browser zelf uit.

let K = null, fondsId = null, rekId = null, periode = '1 jaar', G = null, zoekNr = 0; // K: koersen per beurscode, G: punten van de grafiek in beeld
const PERIODES = { '1 maand': 31, '3 maanden': 92, '1 jaar': 366 };
const plusmin = c => (Math.round(c / 100) < 0 ? '' : '+ ') + euro(c);
const pct = x => `${x <= -0.05 ? '−' : '+'} ${Math.abs(x).toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
// Groen als de dag in de plus staat, rood in de min. Wat op 0 afgerond wordt houdt de gewone kleur.
const kleur = (n, tekst) => n ? `<span class="${n > 0 ? 'plus' : 'min'}">${tekst}</span>` : tekst;
const pctKant = x => x >= 0.05 ? 1 : x <= -0.05 ? -1 : 0;
const dagEuro = c => kleur(Math.round(c / 100), plusmin(c));
const dagPct = x => kleur(pctKant(x), pct(x));
const koersTekst = k => '€ ' + k.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: k < 10 ? 3 : 2 });
const getal = n => n.toLocaleString('nl-NL', { maximumFractionDigits: 8 });
const invoer = n => String(Math.round(n * 1e8) / 1e8).replace('.', ',');

let opnieuw = null;
async function haalKoersen() {
  const codes = [...new Set(D.aandelen.map(a => a.code))];
  if (!codes.length) { K = K || {}; return; }
  try { K = { ...K, ...Object.fromEntries((await api('koersen', 'POST', { codes })).map(k => [k.code, k])) }; } catch { K = K || {}; }
  // Hapert de koersbron even, dan niet vijf minuten wachten
  clearTimeout(opnieuw);
  if (codes.some(c => !K[c])) opnieuw = setTimeout(() => { if (!document.hidden && D && !D.slot && !blad.open) haalKoersen(); }, 65000);
  if (['overzicht', 'vermogen'].includes(tab) && !kies && !D.slot && !D.intro) teken();
}
setInterval(() => { if (!document.hidden && D && !D.slot && D.aandelen.length && !blad.open) haalKoersen(); }, 300000);

function vermogen() {
  const spaar = D.rekeningen.reduce((t, r) => t + R.rekStand(r, D.potjes, D.vandaag), 0);
  const met = D.aandelen.filter(a => K && K[a.code]).map(a => ({ a, s: R.stand(a, K[a.code].reeks, D.vandaag) }));
  const dag = met.filter(x => x.s.dag !== null);
  return { spaar, met, aandelen: met.reduce((t, x) => t + x.s.waarde, 0), dag: dag.length ? dag.reduce((t, x) => t + x.s.dag, 0) : null,
    zonder: D.aandelen.filter(a => !K || !K[a.code]) };
}
const fondsen = n => `${n} ${n === 1 ? 'aandeel' : 'aandelen'}`;

function vermogenKaart() {
  if (!D.rekeningen.length && !D.aandelen.length) return '<div class="kaart"><button class="rij" data-a="tab" data-v="vermogen"><span class="n">Vermogen<small>Voeg je spaargeld en aandelen toe</small></span><span class="pijl">›</span></button></div>';
  const v = vermogen(), rij = (n, sub, b, sub2) => `<button class="rij" data-a="tab" data-v="vermogen"><span class="n">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="bed">${b}${sub2 ? `<small>${sub2}</small>` : ''}</span><span class="pijl">›</span></button>`;
  const wacht = v.zonder.length ? (K ? 'niet alle koersen bekend' : 'koersen ophalen…') : '';
  return `<div class="kaart">${rij('<b>Vermogen</b>', wacht, `<b>${euro(v.spaar + v.aandelen)}</b>`)}
  ${D.rekeningen.length ? rij('Spaargeld', `${D.rekeningen.length} ${D.rekeningen.length === 1 ? 'rekening' : 'rekeningen'}`, euro(v.spaar)) : ''}
  ${D.aandelen.length ? rij('Aandelen', fondsen(D.aandelen.length), euro(v.aandelen), v.dag === null ? '' : `vandaag ${dagEuro(v.dag)}`) : ''}</div>`;
}

// ---------------------------------------------------------------- grafiek
const kortDag = d => { const [j, m, g] = d.split('-').map(Number); return `${g} ${m === 3 ? 'mrt' : MND[m - 1].slice(0, 3)}${j === Number(D.vandaag.slice(0, 4)) ? '' : ' ' + j}`; };
function grafiek(alle, toonWaarde) {
  const vanaf = new Date(Date.parse(D.vandaag) - PERIODES[periode] * 864e5).toISOString().slice(0, 10);
  const p = alle.filter(x => x[0] >= vanaf);
  G = null;
  if (p.length < 2) return '<p class="uitleg" style="margin:14px 0 18px">De grafiek begint vandaag en groeit elke dag mee.</p>';
  const w = p.map(x => x[1]), laag = Math.min(...w), hoog = Math.max(...w), t0 = Date.parse(p[0][0]), t1 = Date.parse(p[p.length - 1][0]);
  const xy = p.map(([d, v]) => [4 + (Date.parse(d) - t0) / (t1 - t0) * 344, hoog === laag ? 48 : 84 - (v - laag) / (hoog - laag) * 72]);
  const [ex, ey] = xy[xy.length - 1];
  G = { p, xy, toonWaarde };
  return `<svg class="graf" viewBox="0 0 354 92" role="img" aria-label="Verloop vanaf ${datum(p[0][0])}"><path class="as" d="M4 88H350"/><path class="lijn" d="M${xy.map(q => q.map(n => n.toFixed(1)).join(' ')).join('L')}"/><path class="wijzer" d=""/><circle cx="${ex}" cy="${ey}" r="4.5"/></svg>
  <div class="tss kl graflab"><span>${kortDag(p[0][0])}, ${toonWaarde(w[0])}</span><span>nu, ${toonWaarde(w[w.length - 1])}</span></div>
  <div class="seg f" style="margin-top:12px">${Object.keys(PERIODES).map(x => `<button data-a="periode" data-v="${x}" aria-pressed="${x === periode}">${x}</button>`).join('')}</div>`;
}
// Vinger of muis over de lijn: laat de waarde van die dag zien
function wijs(e) {
  const g = e.target.closest && e.target.closest('.graf');
  if (!g || !G) return;
  const r = g.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 354;
  const i = G.xy.reduce((b, q, n) => (Math.abs(q[0] - x) < Math.abs(G.xy[b][0] - x) ? n : b), 0), [px, py] = G.xy[i];
  g.querySelector('circle').setAttribute('cx', px); g.querySelector('circle').setAttribute('cy', py);
  g.querySelector('.wijzer').setAttribute('d', `M${px} 6V88`);
  $('.graflab').lastElementChild.textContent = `${i === G.p.length - 1 ? 'nu' : kortDag(G.p[i][0])}, ${G.toonWaarde(G.p[i][1])}`;
}
document.addEventListener('pointermove', wijs);
document.addEventListener('pointerdown', wijs);

// ---------------------------------------------------------------- schermen
// Wie nog geen maand aandelen in Poen heeft, ziet het afgelopen jaar van wat er nu in zit; anders zou de grafiek leeg blijven
// Grafiek verbergen geldt alleen op dit apparaat
let grafDicht = false;
try { grafDicht = localStorage.getItem('hb-grafiek') === 'dicht'; } catch { /* privévenster: geldt dan alleen nu */ }
function verloopGrafiek() {
  if (grafDicht) { G = null; return ''; }
  const met = D.aandelen.filter(a => K && K[a.code]); // zonder koers telt een aandeel ook boven de grafiek niet mee
  const begin = met.map(a => a.mutaties[0].op).sort()[0], net = begin && R.dagen(begin, D.vandaag) < 31;
  const lijn_ = grafiek(R[net ? 'terugblik' : 'verloop'](D.rekeningen, met, a => K[a.code].reeks, D.vandaag, D.potjes), c => euro(c));
  return lijn_ + (net && G ? '<p class="uitleg" style="margin-top:10px">Dit is wat je nu hebt, met de koersen van toen. Je spaargeld blijft in de lijn gelijk. Over een maand zie je hier je echte verloop.</p>' : '');
}
// Hoe lang je alle kosten kunt betalen van vrij spaargeld: wat niet in een potje zit, en spaarpotjes die je zelf vrij noemt (pot.vrij)
const spaarpotjes = () => D.potjes.filter(p => spaart(p) && potRekening(p));
const vrijGeld = () => Math.max(0, D.rekeningen.reduce((t, r) => t + vrijOp(r), 0)) + spaarpotjes().filter(p => p.vrij).reduce((t, p) => t + R.potStand(p, D.vandaag), 0);
const zoLang = n => (n < 1 ? 'nog geen maand' : n === 1 ? '1 maand' : n < 24 ? `${n} maanden` : `ruim ${Math.floor(n / 12)} jaar`);
const potDoel = p => `${euro(R.potStand(p, D.vandaag))}, ${p.vrij ? 'vrij geld' : 'voor geplande uitgaven'}`;
function vooruitKaart() {
  const v = D.rekeningen.length ? R.vooruit(vrijGeld(), D.posten) : null;
  return v ? `<div class="kaart"><button class="rij" data-a="vooruit"><span class="n"><span class="tss"><b>Zo lang kun je vooruit</b><b class="bed aantal">${zoLang(v.maanden)}</b></span><small>Met ${euro(vrijGeld())} vrij spaargeld</small></span><span class="pijl">›</span></button></div>` : '';
}
function vooruitBlad() {
  const potten = spaarpotjes(), lonen = D.posten.filter(p => R.groep(p.categorie) === 'inkomen' && p.bedrag > 0).sort((a, b) => R.perMaand(b) - R.perMaand(a));
  if (!R.vooruit(0, D.posten)) return;
  const rij = (n, sub, b) => `<div class="rij"><span class="n">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="bed">${b}</span></div>`;
  const f = toon(`${kop('Zo lang kun je vooruit').replace('Annuleer', 'Sluit')}<div id="v-uit" aria-live="polite"></div>
  ${lonen.length ? `<div class="gkop"><span>Welk inkomen valt weg?</span></div><div class="kaart">${lonen.map(p => `<label class="schak rij"><span class="n">${esc(p.naam)}<small>${euro(R.perMaand(p))} per maand</small></span><input type="checkbox" name="weg" value="${p.id}" checked></label>`).join('')}</div>` : ''}
  ${potten.length ? `<div class="gkop"><span>Welk spaarpotje is vrij geld?</span></div><div class="kaart">${potten.map(p => `<label class="schak rij"><span class="n">${esc(p.naam)}<small>${potDoel(p)}</small></span><input type="checkbox" name="vrij" value="${p.id}" ${p.vrij ? 'checked' : ''}></label>`).join('')}</div><p class="uitleg">Zet een potje aan als het geld nergens voor bedoeld is. Staat het uit, dan is het voor geplande uitgaven en telt het niet mee. Poen onthoudt dit.</p>` : ''}
  <div class="fout" role="alert"></div>
  <p class="uitleg">Potjes voor vaste rekeningen tellen niet mee, want dat geld heeft al een doel. Aandelen ook niet, want die kunnen net laag staan als je ze nodig hebt.</p>`, async () => {});
  const bij = () => {
    const geld = vrijGeld(), v = R.vooruit(geld, D.posten, [...f.querySelectorAll('[name=weg]:not(:checked)')].map(i => i.value));
    $('#v-uit').innerHTML = `<div class="lab">${v.maanden === null ? 'Je houdt over per maand' : 'Je komt tekort per maand'}</div><div class="groot">${euro(Math.abs(v.tekort))}</div>
    <p class="uitleg sterk">${v.maanden === null ? 'Het inkomen dat overblijft is genoeg voor je kosten.' : v.maanden < 1 ? 'Je spaargeld is niet genoeg voor een hele maand.' : `Met je spaargeld kun je <span class="aantal">${zoLang(v.maanden)}</span> vooruit.`}</p>
    <div class="kaart">${rij('Kosten per maand', 'met je jaarlasten erbij, zonder sparen', euro(v.kosten))}${lonen.length ? rij('Inkomen dat blijft', '', euro(v.inkomen)) : ''}${rij('Vrij spaargeld', '', euro(geld))}</div>`;
  };
  f.oninput = bij;
  f.onchange = async e => {
    if (e.target.name !== 'vrij') return;
    const vinken = f.querySelectorAll('[name=vrij]'), pot = potje(e.target.value), aan = e.target.checked;
    vinken.forEach(i => { i.disabled = true; });
    f.querySelector('.fout').textContent = '';
    try { await samen([potZet(pot, { vrij: aan })]); await laad(); } catch (err) {
      if (err.code === 409) await laad().catch(() => {});
      f.querySelector('.fout').textContent = err.message;
    }
    vinken.forEach(i => {
      const p = potje(i.value);
      i.disabled = false;
      i.checked = !!(p && p.vrij);
      if (p) i.closest('label').querySelector('small').textContent = potDoel(p);
    });
    teken(); bij();
  };
  bij();
}
function vermogenScherm() {
  const fonds = fondsId && D.aandelen.find(a => a.id === fondsId);
  if (fonds) return fondsScherm(fonds);
  const rek = rekId && D.rekeningen.find(r => r.id === rekId);
  if (rek) return rekeningScherm(rek);
  if (!D.rekeningen.length && !D.aandelen.length) return `<div class="kop"><h1>Vermogen</h1></div><p class="leeg">Zet hier je spaargeld en aandelen bij elkaar. Je spaargeld vul je zelf in, de koersen van je aandelen haalt de app op.</p>
  <button class="knop" data-a="nieuw" data-v="rekening">Spaarrekening toevoegen</button><button class="knop stil" style="margin-top:12px" data-a="nieuw" data-v="aandeel">Aandeel toevoegen</button>${lossePotjes()}`;
  const v = vermogen(), tijden = v.met.map(x => K[x.a.code].tijd);
  const stand = new Map(v.met.map(x => [x.a.id, x.s]));
  return `<div class="vakken"><div class="vak"><div class="tss"><span class="lab">Vermogen</span><button class="knopt" style="margin:-10px 0" data-a="grafiek" aria-expanded="${!grafDicht}">${grafDicht ? 'Toon grafiek' : 'Verberg grafiek'}</button></div><div class="groot">${euro(v.spaar + v.aandelen)}</div>${v.dag === null ? '' : `<div class="lab">vandaag ${dagEuro(v.dag)}</div>`}
  ${v.zonder.length ? (K ? `<div class="let" style="margin-top:14px"><span><b>Koers niet gevonden</b><span class="kl">${esc(v.zonder.map(a => a.naam).join(', '))} telt nu even niet mee. De app probeert het elke minuut opnieuw.</span></span></div>` : '<p class="uitleg">Koersen ophalen…</p>') : ''}
  ${K || !D.aandelen.length ? verloopGrafiek() : ''}
  ${grafDicht ? '<div style="height:14px"></div>' : ''}
  ${vooruitKaart()}</div>
  <div class="vak rechts">${D.rekeningen.length ? `<div class="gkop"><span>Spaargeld</span><span>${euro(v.spaar)}</span></div><div class="kaart">${D.rekeningen.map(rekeningRij).join('')}<button class="rij" data-a="nieuw" data-v="rekening"><span class="n nieuwrij">Nieuwe spaarrekening</span></button></div>` : ''}
  ${lossePotjes()}
  ${D.aandelen.length ? `<div class="gkop"><span>Aandelen</span><span>${euro(v.aandelen)}</span></div><div class="kaart">${D.aandelen.slice().sort((a, b) => (stand.get(b.id)?.waarde || 0) - (stand.get(a.id)?.waarde || 0)).map(a => {
    const s = stand.get(a.id);
    return `<button class="rij" data-a="fonds" data-v="${a.id}"><span class="n">${esc(a.naam)}<small><span class="aantal">${getal(R.aantal(a))}</span> stuks</small></span><span class="bed">${s ? euro(s.waarde) : '…'}${s && s.dagPct !== null ? `<small>${dagPct(s.dagPct)}</small>` : ''}</span><span class="pijl">›</span></button>`;
  }).join('')}</div>` : ''}
  ${tijden.length ? `<p class="uitleg">Koersen van ${new Date(Math.max(...tijden) * 1000).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Ze kunnen een kwartier achterlopen.</p>` : ''}</div></div>`;
}
function fondsScherm(a) {
  const k = K && K[a.code], s = k && R.stand(a, k.reeks, D.vandaag), n = R.aantal(a), inleg = R.kosten(a);
  const rij = (x, y) => `<div class="rij"><span class="n">${x}</span><span class="bed">${y}</span></div>`;
  return `<button class="knopt" data-a="tab" data-v="vermogen">‹ Vermogen</button><div class="kop"><h1>${esc(a.naam)}</h1><button class="knopt" data-a="fondswijzig" data-v="${a.id}">Wijzig</button></div>
  ${s ? `<div class="lab">Nu waard</div><div class="groot">${euro(s.waarde)}</div>${inleg ? `<div class="lab">${euro(Math.abs(s.winst))} ${s.winst < 0 ? 'verlies' : 'winst'}, dat is ${Math.abs(s.winst / inleg * 100).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}%</div>` : ''}${grafiek(k.reeks, koersTekst)}`
    : `<p class="leeg">${K ? 'De koers is nu niet op te halen. De app probeert het vanzelf opnieuw.' : 'Koers ophalen…'}</p>`}
  <div class="kaart">${rij('Aantal', `<span class="aantal">${getal(n)}</span>`)}${s ? rij('Koers nu', koersTekst(s.koers)) : ''}${n ? rij('Gemiddeld gekocht voor', koersTekst(inleg / 100 / n)) : ''}${s && s.dag !== null ? rij('Vandaag', kleur(pctKant(s.dagPct), `${plusmin(s.dag)} (${pct(s.dagPct)})`)) : ''}</div>
  <button class="knop stil" data-a="mutatie" data-v="${a.id}">Bijgekocht of verkocht</button>`;
}

// ---------------------------------------------------------------- formulieren
const kopNieuw = nu => `${kop('Toevoegen')}<div class="seg f">${[['post', 'Post'], ['rekening', 'Spaarrekening'], ['aandeel', 'Aandeel']].map(([v, n]) => `<button type="button" data-a="nieuw" data-v="${v}" aria-pressed="${v === nu}">${n}</button>`).join('')}</div>`;
const veld = (id, label, waarde = '', extra = '') => `<div class="f"><label for="v${id}">${label}</label>${/type="date"/.test(extra) ? `<input class="in" id="v${id}" name="${id}" value="${esc(waarde)}" ${extra}>` : `<tekst-vak class="in" id="v${id}" name="${id}" value="${esc(waarde)}" ${extra}></tekst-vak>`}</div>`;
const cijfers = 'inputmode="decimal"';
const dagVeld = (label, waarde) => veld('op', label, waarde, `type="date" max="${D.vandaag}"`);
function leesDag(f) {
  if (!f.op.value) throw new Error('Vul een datum in.');
  if (f.op.value > D.vandaag) throw new Error('De datum mag niet in de toekomst liggen.');
  return f.op.value;
}
function leesKoop(f) { // aantal en prijs per stuk naar een mutatie
  const n = R.leesGetal(f.aantal.value), prijs = R.leesGetal(f.prijs.value);
  if (!n) throw new Error('Vul een aantal in, bijvoorbeeld 10 of 0,5.');
  if (prijs === null) throw new Error('Vul een prijs per stuk in, bijvoorbeeld 96 of 96,50.');
  return { op: leesDag(f), aantal: n, bedrag: Math.round(n * prijs * 100) };
}
const slotKnoppen = weg => `<div class="fout" role="alert"></div><button class="knop">Opslaan</button>${weg ? `<button type="button" class="weg">${weg}</button>` : ''}`;

function rekeningBlad(r) {
  const stand = r && R.rekStand(r, D.potjes, D.vandaag), potjes = r ? opRekening(r) : [];
  const mee = potjes.length === 1 && alleenPotjes(r) && potjes[0]; // staat er één potje op en verder niets, dan is het saldo ook dat van het potje
  const f = toon(`${r ? kop('Spaarrekening') : kopNieuw('rekening')}
  <div class="bedrag"><span>€</span><tekst-vak name="bedrag" inputmode="decimal" placeholder="0,00" aria-label="Wat er nu op staat" value="${r ? bedragTekst(stand) : ''}"></tekst-vak></div>
  ${veld('wat', 'Omschrijving', r ? r.naam : '', 'maxlength="80" placeholder="Bijvoorbeeld Spaarrekening"')}${dagVeld('Saldo op', D.vandaag)}${mee ? `<p class="uitleg">Op deze rekening staat alleen potje ${esc(mee.naam)}. Pas je het saldo van vandaag aan, dan gaat het potje mee.</p>` : ''}${slotKnoppen(r && 'Verwijderen')}`, async () => {
    const bedrag = R.leesBedrag(f.bedrag.value), op = leesDag(f), naam = f.wat.value.trim();
    if (bedrag === null || bedrag > 1e8) throw new Error('Vul een bedrag in, bijvoorbeeld 2500 of 2500,50.');
    if (!naam) throw new Error('Vul een omschrijving in.');
    const nu = op === D.vandaag, was = !r ? [] : nu ? R.legVast(r, D.potjes, D.vandaag).standen : r.standen;
    const standen = [...was.filter(s => s.op !== op), { op, bedrag }].sort((a, b) => (a.op < b.op ? -1 : 1)).slice(-500);
    const id = r ? r.id : nieuwId();
    await samen([{ soort: 'rekeningen', id, versie: r ? r.versie : null, item: { naam, standen } },
      ...(mee && nu && bedrag !== stand ? [potZet(mee, { saldo: bedrag, saldoOp: D.vandaag })] : [])]);
    if (!r) { TIK.tab('vermogen'); rekId = id; } // meteen door naar de potjes
  });
  if (r) f.querySelector('.weg').onclick = () => {
    if (potjes.length) { f.querySelector('.fout').textContent = `Op deze rekening staat potje ${potjes[0].naam}. Kies daar eerst een andere rekening.`; return; }
    blad.close(); doe(() => verwijder('rekeningen', r));
  };
  else begin(f.bedrag);
}

function aandeelBlad() {
  let gekozen = null, wacht;
  const f = toon(`${kopNieuw('aandeel')}${veld('q', 'Zoek een aandeel', '', 'maxlength="40" enterkeyhint="search"')}<div id="v-uit" aria-live="polite"></div>
  <div class="twee">${veld('aantal', 'Aantal', '', cijfers)}${veld('prijs', 'Gemiddeld gekocht voor', '', `${cijfers} placeholder="€ per stuk"`)}</div>${dagVeld('In bezit sinds (ongeveer mag)', D.vandaag)}
  <div class="tss" style="margin-bottom:4px"><span class="lab">Nu waard</span><b id="v-waard">–</b></div>${slotKnoppen()}`, async () => {
    if (!gekozen) throw new Error('Zoek eerst een aandeel en tik het aan.');
    await bewaar('aandelen', nieuwId(), null, R.controleerAandeel({ naam: gekozen.naam, code: gekozen.code, mutaties: [leesKoop(f)] }));
    TIK.tab('vermogen');
  });
  const uit = $('#v-uit');
  const waard = () => { const n = R.leesGetal(f.aantal.value), k = gekozen && K && K[gekozen.code]; $('#v-waard').textContent = n && k ? euro(n * k.reeks[k.reeks.length - 1][1] * 100) : '–'; };
  const rij = (x, i, sub) => `<button type="button" class="rij" data-i="${i}" aria-pressed="${x === gekozen}"><span class="vink">${x === gekozen ? '✓' : ''}</span><span class="n">${esc(x.naam)}<small>${esc([x.code, x.beurs].filter(Boolean).join(', '))}</small></span>${sub}</button>`;
  const zoek_ = async () => {
    const nr = ++zoekNr, q = f.q.value.trim();
    if (q.length < 2) { uit.innerHTML = ''; return; }
    uit.innerHTML = '<p class="uitleg">Zoeken…</p>';
    try {
      const lijst_ = await api('zoekfonds', 'POST', { q });
      if (nr !== zoekNr) return;
      uit.innerHTML = lijst_.length ? `<div class="kaart">${lijst_.map((x, i) => rij(x, i, '')).join('')}</div>` : '<p class="uitleg">Niets gevonden. Probeer de beurscode of een ander deel van de naam.</p>';
      uit.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => kiesFonds(lijst_[b.dataset.i]); });
    } catch (e) { if (nr === zoekNr) uit.innerHTML = `<p class="uitleg">${esc(e.message)}</p>`; }
  };
  const kiesFonds = async x => {
    gekozen = x;
    const toonKeuze = sub => { uit.innerHTML = `<div class="kaart">${rij(x, 0, sub)}</div>`; };
    toonKeuze('<span class="bed">…</span>');
    const [k] = await api('koersen', 'POST', { codes: [x.code] }).catch(() => []);
    if (gekozen !== x) return;
    if (k) K = { ...K, [x.code]: k }; else gekozen = null;
    toonKeuze(k ? `<span class="bed">${koersTekst(k.reeks[k.reeks.length - 1][1])}<small>koers nu</small></span>` : '<span class="bed"><small>geen koers</small></span>');
    waard();
  };
  f.oninput = e => {
    if (e.target === f.q) { gekozen = null; clearTimeout(wacht); wacht = setTimeout(zoek_, 500); }
    waard();
  };
  f.q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(wacht); zoek_(); } };
  begin(f.q);
}

function mutatieBlad(a) {
  const f = toon(`${kop(esc(a.naam))}<div class="f seg" role="radiogroup" aria-label="Gekocht of verkocht">${[['1', 'Bijgekocht'], ['-1', 'Verkocht']].map(([v, n], i) => `<label><input type="radio" name="kant" value="${v}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</div>
  <div class="twee">${veld('aantal', 'Aantal', '', cijfers)}${veld('prijs', 'Prijs per stuk', '', `${cijfers} placeholder="€"`)}</div>${dagVeld('Datum', D.vandaag)}${slotKnoppen()}`, async () => {
    const m = leesKoop(f);
    m.aantal *= Number(f.kant.value);
    await bewaar('aandelen', a.id, a.versie, R.controleerAandeel({ ...a, mutaties: [...a.mutaties, m] }));
  });
  begin(f.aantal);
}
function fondsBlad(a) {
  const een = a.mutaties.length === 1 && a.mutaties[0];
  const f = toon(`${kop('Aandeel wijzigen')}${veld('wat', 'Omschrijving', a.naam, 'maxlength="80"')}
  ${een ? `<div class="twee">${veld('aantal', 'Aantal', invoer(een.aantal), cijfers)}${veld('prijs', 'Gemiddeld gekocht voor', invoer(een.bedrag / 100 / een.aantal), cijfers)}</div>${dagVeld('In bezit sinds', een.op)}`
    : `<div class="f"><span class="l">Gekocht en verkocht. Zet uit wat niet klopt.</span><div class="kaart">${a.mutaties.map((m, i) => `<label class="schak" style="font-weight:400;margin:0"><span>${m.aantal > 0 ? 'Gekocht' : 'Verkocht'}: <b class="aantal">${getal(Math.abs(m.aantal))}</b><small class="kl">${datum(m.op)}, ${euro(m.bedrag, 2)}</small></span><input type="checkbox" name="in" value="${i}" checked></label>`).join('')}</div></div>`}
  ${slotKnoppen('Verwijderen')}`, async () => {
    const mutaties = een ? [leesKoop(f)] : a.mutaties.filter((_, i) => f.querySelector(`[name=in][value="${i}"]`).checked);
    await bewaar('aandelen', a.id, a.versie, R.controleerAandeel({ naam: f.wat.value, code: a.code, mutaties }));
  });
  f.querySelector('.weg').onclick = () => { blad.close(); fondsId = null; doe(() => verwijder('aandelen', a)); };
}

const fonds = id => D.aandelen.find(a => a.id === id);
Object.assign(TIK, {
  grafiek: () => {
    grafDicht = !grafDicht;
    try { localStorage.setItem('hb-grafiek', grafDicht ? 'dicht' : 'open'); } catch { /* geldt dan alleen nu */ }
    teken();
  },
  periode: v => { periode = v; teken(); },
  rekening: v => { tab = 'vermogen'; potId = null; rekId = v; teken(); naarBoven(); },
  rekwijzig: v => rekeningBlad(D.rekeningen.find(r => r.id === v)),
  fonds: v => { fondsId = v; teken(); naarBoven(); },
  fondswijzig: v => fondsBlad(fonds(v)),
  mutatie: v => mutatieBlad(fonds(v)),
});
