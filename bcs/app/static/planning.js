// Overzicht: de planning van één week, met afvinken, verplaatsen en overslaan.
'use strict';
S.open = {}; // welke dagen zijn opengeklapt
const kanTerug = () => S.ronde * 4 + S.week > 1;
function naarNu() { const p = R.plaats(D.vandaag); S.ronde = Math.max(0, p.ronde); S.week = p.week; S.open = {}; }
function blader(n) {
  const i = S.ronde * 4 + S.week - 1 + n;
  if (i < 0) return;
  S.ronde = Math.floor(i / 4); S.week = i % 4 + 1; S.open = {};
}
let beurtenNu = []; // de beurten die nu getekend zijn, zodat een tik de juiste vindt
const zoekBeurt = id => beurtenNu.find(b => b.id === id);
const onthoud = bs => { beurtenNu.push(...bs); return bs; };

function onderBeurt(b) {
  const k = b.k, r = [];
  if (b.status === 'vervallen') return b.notitie ? esc(b.notitie) : 'Overgeslagen';
  if (k.etage) r.push(`etage ${esc(k.etage)}`);
  if (b.binnen) r.push('ook binnen'); else if (k.binnen === 'soms') r.push('soms binnen');
  if (k.ritme > 4) r.push(RITME[k.ritme]);
  if (b.ronde === null) r.push('extra beurt');
  else if (b.vast && b.status === 'gepland') r.push('verplaatst');
  if (b.status === 'gedaan') r.push(b.betaald ? 'betaald' : `<span class="open_">nog betalen</span>`);
  const wijze = b.betaal || k.betaal;
  return [wijze ? BETAAL[wijze] : `<span class="open_">${BETAAL['']}</span>`, ...r].join(' · ') + (k.notitie ? `<br>${esc(k.notitie)}` : '') + (b.notitie ? `<br>${esc(b.notitie)}` : '');
}
const beurtRij = b => `<div class="beurt ${b.status === 'vervallen' ? 'weg_' : ''}"><button class="tik" data-a="tik" data-v="${b.id}" aria-pressed="${b.status === 'gedaan'}" aria-label="${esc(adres(b.k))} gedaan"><span class="vink">${b.status === 'gedaan' ? '✓' : ''}</span></button>
  <button class="rij" data-a="beurt" data-v="${b.id}"><span class="n"><span class="adres">${esc(adres(b.k))}</span><small>${onderBeurt(b)}</small></span><span class="bed">${euro(b.bedrag)}</span></button></div>`;
const rustRij = x => `<div class="beurt rust"><span class="tik"></span><button class="rij" data-a="klant" data-v="${x.k.id}"><span class="n"><span class="adres">${esc(adres(x.k))}</span><small>Deze ronde niet, weer op ${lang(x.weer)}</small></span></button></div>`;

const werkOp = op => { const p = R.plaats(op); return D.werk.filter(w => w.week === p.week && w.dag === p.dag); };
const werkTekst = w => esc([w.titel, w.tekst].filter(Boolean).join(', '));
function dagKaart(op, bs, rust) {
  const t = R.totaal(bs, D.vandaag), tel = bs.filter(b => b.status !== 'vervallen'), alles = [...bs, ...rust].sort((a, b) => R.klantVolgorde(a.k, b.k));
  const werk = werkOp(op);
  let vorig = null, html = werk.map(w => `<button class="rij" data-a="werk" data-v="${w.id}"><span class="n"><span class="adres">${esc(w.titel)}</span><small>${esc(w.tekst) || 'Ander werk'}</small></span><span class="pijl">›</span></button>`).join('');
  for (const x of alles) {
    const blok = `${x.k.tijd}|${x.k.straat}`, s = straat(x.k.straat);
    if (blok !== vorig) html += `<div class="blok"><b>${esc(s.straat || s.afk)}</b><span>${x.k.tijd ? `vanaf ${x.k.tijd}` : ''}</span></div>`;
    vorig = blok;
    html += x.weer ? rustRij(x) : beurtRij(x);
  }
  const open = S.open[op] ?? S.auto === op;
  return `<section class="kaart"><button class="dagkop" data-a="dag" data-v="${op}" aria-expanded="${open}"><span class="n"><b>${dagVan(op)}</b>${op === D.vandaag ? '<span class="label">vandaag</span>' : ''}<small>${lang(op)}${alles.length ? ` · ${aantal(tel.length, 'klant', 'klanten')}${t.gedaan.length ? `, ${t.gedaan.length} gedaan` : ''}` : ''}${werk.length ? `<br>${werk.map(werkTekst).join('<br>')}` : ''}</small></span>${alles.length ? `<span class="bed">${euro(R.som(tel))}</span>` : ''}<span class="pijl">›</span></button>${open ? html : ''}</section>`;
}
SCHERM.overzicht = () => {
  if (!S.week) naarNu();
  const van = R.datumVan(S.ronde, S.week), tot = R.plus(van, 6), nu = R.plaats(D.vandaag);
  if (!D.klanten.length) return leegScherm();
  const bs = onthoud(R.beurten(D, van, tot)), rust = R.rust(D, S.ronde, S.week), t = R.totaal(bs, D.vandaag), tel = bs.filter(b => b.status !== 'vervallen'), onbekend = tel.filter(b => b.bedrag === null).length;
  const metKlant = [...new Set([...bs, ...rust].map(b => b.op))].sort(), dagen = [0, 1, 2, 3, 4, 5, 6].map(i => R.plus(van, i)).filter(d => metKlant.includes(d) || werkOp(d).length);
  S.auto = metKlant.includes(D.vandaag) ? D.vandaag : metKlant.find(d => d > D.vandaag) || metKlant[0];
  return `${pauzeKaart()}<div class="weken" role="group" aria-label="Kies een week">${[1, 2, 3, 4].map(w => `<button data-a="week" data-v="${w}" class="${nu.ronde === S.ronde && nu.week === w ? 'nu' : ''}" ${w === S.week ? 'aria-current="page"' : ''}>Week ${w}<small>${kort(R.datumVan(S.ronde, w))}</small></button>`).join('')}</div>
  <div class="blader"><button data-a="blader" data-v="-1" aria-label="Vorige week" ${kanTerug() ? '' : 'disabled'}>${ICOON.links}</button><span><h1>Week ${S.week}</h1><small>${lang(van)} t/m ${lang(tot)}${nu.ronde === S.ronde && nu.week === S.week ? ', deze week' : ''}</small></span><button data-a="blader" data-v="1" aria-label="Volgende week">${ICOON.rechts}</button></div>
  <div class="tss lab"><span>${t.gedaan.length} van ${aantal(tel.length, 'klant', 'klanten')} gedaan</span><span>${euro(t.verdiend)} van ${euro(R.som(tel))}</span></div>
  ${onbekend ? `<p class="lab open_">${aantal(onbekend, 'tarief ontbreekt', 'tarieven ontbreken')} nog in dit totaal</p>` : ''}<div class="voort" aria-hidden="true"><i style="width:${tel.length ? t.gedaan.length / tel.length * 100 : 0}%"></i></div>
  ${dagen.map(d => dagKaart(d, bs.filter(b => b.op === d), rust.filter(x => x.op === d))).join('') || '<p class="leeg">Deze week staat er nog niets gepland. Tik op de plusknop om een klant of afspraak toe te voegen.</p>'}
  ${nu.ronde !== S.ronde || nu.week !== S.week ? '<button class="knop stil" data-a="nu">Naar deze week</button>' : ''}`;
};
const leegScherm = () => `<h1>Welkom bij BCS</h1><p class="uitleg" style="margin-top:8px">Hier komt je planning, week voor week. Er staan nog geen klanten in.</p>
  <button class="knop" data-a="voorbeeld">Kijk eerst rond met voorbeeldklanten</button><p class="uitleg" style="margin:10px 0 18px">Ze zijn verzonnen. Je haalt ze later met één tik weer weg.</p>
  <button class="knop stil" data-a="nieuweklant">Eerste klant toevoegen</button>`;

ACTIE.week = v => { S.week = Number(v); S.open = {}; teken(); };
ACTIE.blader = v => { blader(Number(v)); teken(); };
ACTIE.nu = () => { naarNu(); teken(); scrollTo(0, 0); };
ACTIE.dag = v => { S.open[v] = !(S.open[v] ?? S.auto === v); teken(); };

// ---------------------------------------------------------------- afvinken
const beurtZet = (b, item) => zet('beurten', b.id, item);
const vink = b => {
  if (b.status === 'gedaan') return beurtZet(b, R.nietGedaan(b));
  if (b.bedrag === null) throw new Error(`Vul eerst het tarief in van ${adres(b.k)}.`);
  return beurtZet(b, R.alsGedaan(b, D.vandaag));
};
ACTIE.tik = id => {
  const b = zoekBeurt(id);
  if (!b) return;
  if (b.status === 'vervallen') { beurtBlad(b); return; }
  if (b.status === 'gepland' && b.bedrag === null) { bedragBlad(b); return; }
  doe(async () => {
    // Altijd terug te draaien: met natte handen tik je snel verkeerd
    await metTerug(`${adres(b.k)} is ${b.status === 'gedaan' ? 'niet meer gedaan' : b.op > D.vandaag ? 'vandaag gedaan' : 'gedaan'}.`, vink(b));
  });
};
ACTIE.beurt = id => { const b = zoekBeurt(id); if (b) beurtBlad(b); };

function beurtBlad(b) {
  const k = b.k, titel = `<h1>${esc(adres(k))}</h1><p class="uitleg">${esc(adresVol(k))}<br>${dagVan(b.op)} ${lang(b.op)}, ${euro(b.bedrag)}</p>`;
  const naarKlant = priveKnop(k) + `<button type="button" class="knopt" data-a="klant" data-v="${k.id}">Klant bekijken ›</button>`;
  if (b.status === 'vervallen') {
    const f = toon(`${kop('Overgeslagen', 'Sluit')}${titel}${FOUT}<button class="knop">Toch plannen</button>${naarKlant}`, () =>
      bewaar(beurtZet(b, b.ronde !== null && b.op === R.datumVan(b.ronde, k.week, k.dag) ? null : R.kaal(b, { status: 'gepland', notitie: '' }))));
    return f;
  }
  if (b.status === 'gepland') {
    const f = toon(`${kop('Beurt', 'Sluit')}${titel}${k.notitie ? `<p class="uitleg">${esc(k.notitie)}</p>` : ''}${FOUT}<div class="duim"><button class="knop">Gedaan</button>${k.binnen === 'soms' ? '<button type="button" class="knop stil" id="b-binnen" style="margin-top:10px">Gedaan, ook binnen</button>' : ''}
      <div class="acties"><button type="button" class="knop stil" id="b-weg">Niet thuis</button><button type="button" class="knop stil" id="b-over">Overslaan</button>
      <button type="button" class="knop stil" id="b-plaats" style="grid-column:span 2">Andere dag</button></div></div>
      <div class="acties">      <button type="button" class="knop stil" id="b-eerder">Eerder in de route</button><button type="button" class="knop stil" id="b-later">Later in de route</button></div>${naarKlant}`, () => b.bedrag === null ? bedragBlad(b) : metTerug(`${adres(k)} is gedaan.`, vink(b)));
    f.querySelector('#b-plaats').onclick = () => verplaatsBlad(b);
    const over = (tekst, nieuw) => { blad.close(); doe(() => metTerug(`${adres(k)} ${tekst}.`, beurtZet(b, nieuw))); };
    const vervalt = notitie => R.kaal(b, { status: 'vervallen', bedrag: null, notitie });
    f.querySelector('#b-over').onclick = () => over('is overgeslagen', b.ronde === null ? null : vervalt(b.notitie));
    if (f.querySelector('#b-binnen')) f.querySelector('#b-binnen').onclick = () => bedragBlad({ ...b, binnen: true, bedrag: null });
    f.querySelector('#b-weg').onclick = () => {
      const g = toon(`${kop('Niet thuis')}<div class="duim">${titel}${FOUT}<button type="button" class="knop" id="n-over">Overslaan tot de volgende ronde</button><button type="button" class="knop stil" id="n-inhaal" style="margin-top:10px">Inhalen op een andere dag</button></div>`);
      g.querySelector('#n-over').onclick = () => over('was niet thuis', vervalt('Niet thuis'));
      g.querySelector('#n-inhaal').onclick = () => verplaatsBlad(b);
    };
    f.querySelector('#b-eerder').onclick = () => schuif(b, -1);
    f.querySelector('#b-later').onclick = () => schuif(b, 1);
    return f;
  }
  const f = toon(`${kop('Gedane beurt')}${titel}
    <div class="twee">${invoer('bedrag', 'Bedrag', veldEuro(b.bedrag), 'inputmode="decimal"')}${invoer('op', 'Gedaan op', b.op, `type="date" max="${D.vandaag}"`)}</div>
    ${schakelaar('binnen', 'Ook binnen gezeemd', b.binnen)}
    ${seg('betaal', 'Betaalt met', [['contant', 'Contant'], ['tikkie', 'Tikkie'], ['bank', 'Bank']], b.betaal)}
    ${schakelaar('betaald', 'Betaald', b.betaald)}
    ${invoer('notitie', 'Opmerking bij deze beurt', b.notitie, 'maxlength="500"')}
    ${FOUT}<button class="knop">Opslaan</button><button type="button" class="weg" id="b-niet">Toch niet gedaan</button>${naarKlant}`, () => {
    if (f.op.value > D.vandaag) throw new Error('Deze datum moet nog komen.');
    return bewaar(beurtZet(b, R.kaal(b, { bedrag: leesBedrag(f.bedrag.value), op: f.op.value, binnen: f.binnen.checked, betaal: f.betaal.value,
      betaald: f.betaald.checked ? b.betaald || D.vandaag : null, notitie: f.notitie.value })));
  });
  // Ander tarief als er binnen gezeemd is, tenzij er al een eigen bedrag staat
  f.binnen.onchange = () => { if (R.centen(f.bedrag.value) === R.prijs(k, !f.binnen.checked)) f.bedrag.value = veldEuro(R.prijs(k, f.binnen.checked)); };
  f.querySelector('#b-niet').onclick = () => { blad.close(); doe(() => bewaar(vink(b))); };
  return f;
}
function schuif(b, kant) {
  // Alleen ruilen binnen hetzelfde tijdblok; daarna krijgt het hele blok nieuwe plekken
  const blok = beurtenNu.filter(x => x.op === b.op && x.k.tijd === b.k.tijd).map(x => x.k), i = blok.indexOf(b.k), j = i + kant;
  if (j < 0 || j >= blok.length) { blad.querySelector('.fout').textContent = kant < 0 ? 'Dit is al de eerste van dit tijdblok.' : 'Dit is al de laatste van dit tijdblok.'; return; }
  [blok[i], blok[j]] = [blok[j], blok[i]];
  blad.close();
  doe(() => bewaar(...blok.map((k, n) => zet('klanten', k.id, { ...k, plek: (n + 1) * 10 }))));
}
function verplaatsBlad(b) {
  const f = toon(`${kop('Verplaatsen')}<p class="uitleg">${esc(adres(b.k))} staat nu op ${metDag(b.op)}.</p>${invoer('op', 'Nieuwe datum', b.op, `type="date" min="${D.vandaag}"`)}
    ${b.ronde === null ? '' : seg('duur', 'Voor hoe lang', [['een', 'Alleen deze keer'], ['vast', 'Voortaan']], 'een')}<p class="uitleg" id="v-uitleg"></p>${FOUT}<button class="knop">Verplaatsen</button>`, () => {
    const op = f.op.value;
    if (!op || op < D.vandaag) throw new Error('Kies een datum vanaf vandaag.');
    if (op === b.op) throw new Error('Kies een andere datum.');
    if (b.ronde === null || f.duur.value === 'een') return metTerug(`${adres(b.k)} staat nu op ${metDag(op)}.`, beurtZet(b, R.kaal(b, { op, status: 'gepland', bedrag: b.vast ? b.vast.bedrag : null })));
    const v = R.verplaatsVoorgoed(b, op), w = [zet('klanten', b.klant, v.klant)];
    if (v.beurt !== undefined) w.push(beurtZet(b, v.beurt));
    if (v.los) w.push(zet('beurten', nieuwId(), v.los));
    return metTerug(`${adres(b.k)} komt voortaan op ${dagVan(op).toLowerCase()} in week ${R.plaats(op).week}.`, ...w);
  });
  const uitleg = () => {
    if (!f.op.value) return;
    const p = R.plaats(f.op.value);
    f.querySelector('#v-uitleg').textContent = f.duur && f.duur.value === 'vast' ? `Komt voortaan op ${DAGEN[p.dag - 1].toLowerCase()} in week ${p.week}.` : b.ronde === null ? '' : 'De volgende beurt blijft op de gewone dag.';
  };
  f.oninput = uitleg;
  uitleg();
}
// Een extra beurt buiten de vaste ronde om
function afspraakBlad(k) {
  const ks = D.klanten.filter(x => x.status !== 'gestopt');
  if (!ks.length) { klantBlad(); return; }
  const f = toon(`${kop('Extra beurt')}${keuzelijst('wie', 'Klant', ks.map(x => [x.id, `${adres(x)}`]), k ? k.id : ks[0].id)}
    <div class="twee">${invoer('op', 'Datum', D.vandaag, `type="date" min="${D.vandaag}"`)}${invoer('bedrag', 'Bedrag', '', 'inputmode="decimal"')}</div>
    ${invoer('notitie', 'Opmerking', '', 'maxlength="500"')}${FOUT}<button class="knop">Opslaan</button>`, async () => {
    const x = klant(f.wie.value), op = f.op.value;
    if (!op || op < D.vandaag) throw new Error('Kies een datum vanaf vandaag.');
    await bewaar(zet('beurten', nieuwId(), { klant: x.id, ronde: null, op, van: null, status: 'gepland', bedrag: leesBedrag(f.bedrag.value), binnen: false, betaal: x.betaal, betaald: null, notitie: f.notitie.value }));
    toast(`${adres(x)} staat op ${metDag(op)}.`);
  });
  const vul = () => { f.bedrag.value = veldEuro(R.prijs(klant(f.wie.value))); };
  f.wie.onchange = vul;
  vul();
}
ACTIE.vakantie = () => {
  const f = toon(`${kop('Vakantie')}<div class="twee">${invoer('van', 'Van', D.vandaag, `type="date" min="${D.vandaag}"`)}${invoer('tot', 'Tot en met', R.plus(D.vandaag, 6), `type="date" min="${D.vandaag}"`)}</div>
    ${seg('wat', 'Wat gebeurt er met de beurten', [['vervalt', 'Vervallen'], ['schuift', 'Doorschuiven']], 'vervalt')}<p class="uitleg" id="v-uitleg"></p>${FOUT}<button class="knop">Vakantie invoeren</button>`, () => {
    const xs = lijst();
    if (!xs.length) throw new Error('In deze dagen staat niets gepland.');
    return metTerug(`${aantal(xs.length, 'beurt', 'beurten')} ${f.wat.value === 'schuift' ? 'doorgeschoven' : 'vervallen'}.`, ...xs.map(x => beurtZet(x.b, x.nieuw)));
  });
  const lijst = () => f.van.value >= D.vandaag && f.tot.value >= f.van.value && R.verschil(f.van.value, f.tot.value) < 84 ? R.vakantie(D, f.van.value, f.tot.value, f.wat.value === 'schuift') : [];
  const uitleg = () => { const xs = lijst(); f.querySelector('#v-uitleg').textContent = !xs.length ? 'In deze dagen staat niets gepland.' : f.wat.value === 'schuift' ? `${aantal(xs.length, 'beurt gaat', 'beurten gaan')} ${aantal(R.verschil(xs[0].b.op, xs[0].nieuw.op) / 7, 'week', 'weken')} later. De volgende ronde blijft zoals hij is.` : `${aantal(xs.length, 'beurt vervalt', 'beurten vervallen')}. Daarna gaat alles gewoon door.`; };
  f.oninput = uitleg;
  uitleg();
};
// Vaste uren bij een andere baan
ACTIE.werk = id => {
  const w = D.werk.find(x => x.id === id) || { titel: '', tekst: '', week: S.week || 1, dag: 1 };
  const f = toon(`${kop(w.id ? 'Ander werk wijzigen' : 'Ander werk')}<p class="uitleg">Komt elke ronde terug in je planning. Telt niet mee in je inkomsten.</p>
    ${invoer('titel', 'Waar', w.titel, 'maxlength="40" placeholder="Bijvoorbeeld WZH"')}${invoer('tekst', 'Uren (mag leeg)', w.tekst, 'maxlength="80" placeholder="Bijvoorbeeld 07.30 tot 16.00"')}
    ${seg('week', 'Week in de ronde', [1, 2, 3, 4].map(x => [x, x]), w.week)}${keuzelijst('dag', 'Dag', DAGEN.map((d, i) => [i + 1, d]), w.dag)}
    ${FOUT}<button class="knop">Opslaan</button>${w.id ? '<button type="button" class="weg" id="w-weg">Verwijderen</button>' : ''}`, () =>
    bewaar(zet('werk', w.id || nieuwId(), { titel: f.titel.value, tekst: f.tekst.value, week: Number(f.week.value), dag: Number(f.dag.value) })));
  if (w.id) f.querySelector('#w-weg').onclick = () => { blad.close(); doe(() => metTerug(`${w.titel} is weggehaald.`, zet('werk', w.id, null))); };
};
// Vegen naar de vorige of volgende week
let veeg = null;
$('#scherm').addEventListener('touchstart', e => { veeg = S.tab === 'overzicht' && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
$('#scherm').addEventListener('touchend', e => {
  if (!veeg || !D || !D.klanten.length) return;
  const x = e.changedTouches[0].clientX - veeg[0], y = e.changedTouches[0].clientY - veeg[1];
  if (Math.abs(x) > 80 && Math.abs(y) < 40 && (x < 0 || kanTerug())) { blader(x < 0 ? 1 : -1); teken(); }
});
