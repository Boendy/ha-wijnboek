// Weekweergave in twee kolommen, en het blad van één afspraak met 'Kan jij?'.
'use strict';
function weeknummer(ma) {
  const don = erbij(ma, 3), jan4 = maandagVan(don.slice(0, 4) + '-01-04');
  return Math.round((utc(ma) - utc(jan4)) / 6048e5) + 1;
}
const EEN = ['brengen', 'halen']; // doet er één, ook als dat iemand anders is
function standVan(a) { // staat er nog iets open bij deze afspraak?
  const ts = takenBij(a).filter(t => !VRIJ.includes(t.soort) && t.soort !== 'oefenen');
  return !ts.length ? '' : ts.every(t => t.status === 'klaar') ? ' <em class="klaar">✓ geregeld</em>' : ' <em>nog regelen</em>';
}
const isVanMij = a => a.van === D.wie ? !!a.home : takenBij(a).some(t => t.wie === D.wie && t.status === 'open') || (a.home && (taak(a.home) || {}).wie === D.wie);
// Weken buiten D.bereik komen los van Google. Ze blijven staan zolang de gegevens niet vernieuwd zijn.
const VER = new Map(); // maandag -> { bij: D van toen, lijst, fout }
const haalt = new Set();
function weekVan(ma) {
  if (ma >= D.bereik[0] && erbij(ma, 6) <= D.bereik[1]) return { lijst: D.afspraken };
  const w = VER.get(ma);
  if ((!w || w.bij !== D) && !haalt.has(ma)) haalWeken(ma);
  return w || { lijst: [], laadt: true };
}
async function haalWeken(ma) { // met twee weken eromheen, zodat verder vegen meteen gaat
  const bij = D, weken = [-2, -1, 0, 1, 2].map(n => erbij(ma, n * 7));
  let lijst = [], fout = '';
  haalt.add(ma);
  try { ({ afspraken: lijst } = await api(`dagen?van=${weken[0]}&tot=${erbij(weken[4], 6)}`)); } catch (e) { fout = e.message; }
  haalt.delete(ma);
  for (const w of fout ? [ma] : weken) VER.set(w, { bij, lijst: fout ? (VER.get(w) || { lijst: [] }).lijst : lijst, fout });
  if (S.tab === 'agenda') { teken(); naarDoel(); }
}
function dagVak(lijst, d, half) {
  const as = lijst.filter(a => a.op <= d && a.eindOp >= d);
  return `<div class="dg ${half ? 'half' : ''} ${d === D.vandaag ? 'nu' : ''} ${S.doel && S.doel.dag === d ? 'doel' : ''}"><button class="dk" data-a="nieuweafspraak" data-v="${d}" aria-label="Afspraak toevoegen op ${metDag(d)}">${kort(d)}</button>${as.map(a => {
    const k = kleurVan(a), label = a.op < d ? '…' : a.home && !a.tijd ? 'taak' : a.tijd || 'dag';
    return `<button class="af_ ${isVanMij(a) ? 'mij' : ''} ${a.vervallen ? 'weg_' : ''} ${S.doel && S.doel.ref === ref(a) ? 'doel' : ''}" data-a="afspraak" data-v="${esc(ref(a))}"><i style="background:${esc(k)};color:${inkt(k)}">${label}</i> ${esc(a.titel)}${standVan(a)}</button>`;
  }).join('')}</div>`;
}
SCHERM.agenda = () => {
  const ma = erbij(maandagVan(D.vandaag), S.week * 7), d = n => erbij(ma, n), { lijst, laadt, fout } = weekVan(ma), vak = (n, half) => dagVak(lijst, d(n), half);
  return `<div class="weekkop"><button data-a="week" data-v="-1" aria-label="Vorige week">${ICOON.links}</button><button class="midden" data-a="kiesdag" aria-label="Naar een andere dag"><b>${kort(d(3)).split(' ').pop()} ${d(3).slice(0, 4)} ${ICOON.omlaag}</b><small>${laadt ? 'Ophalen…' : `week ${weeknummer(ma)}`}</small></button>
    ${S.week ? '<button class="knopt" data-a="week" data-v="0">Vandaag</button>' : ''}<button data-a="zoek" aria-label="Zoeken in de agenda">${ICOON.zoek}</button><button data-a="week" data-v="1" aria-label="Volgende week">${ICOON.rechts}</button></div>
    ${fout ? `<div style="padding:10px"><div class="let" style="margin:0"><span>${esc(fout.replace(' Er is niets opgeslagen.', ''))}</span><button class="knopt" data-a="weekopnieuw" data-v="${ma}">Opnieuw</button></div></div>` : ''}
    <div class="wk"><div>${vak(0)}${vak(1)}${vak(2)}</div><div>${vak(3)}${vak(4)}${vak(5, true)}${vak(6, true)}</div></div>`;
};
ACTIE.week = v => { S.week = v === '0' ? 0 : S.week + Number(v); S.doel = null; teken(); scrollTo(0, 0); };
ACTIE.weekopnieuw = ma => { VER.delete(ma); teken(); };

// ---------------------------------------------------------------- naar een dag springen
function naarDoel() { // brengt de gekozen dag of afspraak één keer in beeld
  if (!S.doel || S.doel.klaar || blad.open) return;
  const e = $('.af_.doel') || (S.doel.ref ? null : $('.dg.doel'));
  if (e) { e.scrollIntoView({ block: 'center' }); S.doel.klaar = true; }
}
blad.addEventListener('close', naarDoel); // na het losmaken van de pagina, dat in basis.js gebeurt
function spring(dag, r) {
  S.tab = 'agenda';
  S.week = Math.round((utc(maandagVan(dag)) - utc(maandagVan(D.vandaag))) / 6048e5);
  S.doel = { dag, ref: r };
  teken();
  if (blad.open) blad.close(); else naarDoel();
}
ACTIE.naardag = d => spring(d);
ACTIE.kiesdag = () => {
  const nu = S.doel ? S.doel.dag : S.week ? erbij(maandagVan(D.vandaag), S.week * 7 + 3) : D.vandaag;
  let jaar = Number(nu.slice(0, 4)), maand = Number(nu.slice(5, 7)) - 1;
  const f = toon(`${kop('Naar een dag', 'Sluit', `<button type="button" class="knopt" data-a="naardag" data-v="${D.vandaag}">Vandaag</button>`)}<div id="k"></div>`);
  const vul = () => {
    const een = `${jaar}-${String(maand + 1).padStart(2, '0')}-01`, begin = maandagVan(een);
    f.querySelector('#k').innerHTML = `<div class="weekkop jaar"><button type="button" data-j="-1" aria-label="Vorig jaar">${ICOON.links}</button><b>${jaar}</b><button type="button" data-j="1" aria-label="Volgend jaar">${ICOON.rechts}</button></div>
      <div class="maanden">${MND.map((m, i) => `<button type="button" data-m="${i}" class="${i === maand ? 'aan' : ''}" aria-pressed="${i === maand}" aria-label="${m}">${i === 2 ? 'mrt' : m.slice(0, 3)}</button>`).join('')}</div>
      <div class="kal"><i>wk</i>${['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map(x => `<i>${x}</i>`).join('')}${[0, 1, 2, 3, 4, 5].map(w => `<i>${weeknummer(erbij(begin, w * 7))}</i>${[0, 1, 2, 3, 4, 5, 6].map(n => {
        const d = erbij(begin, w * 7 + n);
        return `<button type="button" data-a="naardag" data-v="${d}" aria-label="${metDag(d)} ${d.slice(0, 4)}" class="${d.slice(0, 7) === een.slice(0, 7) ? '' : 'buiten'} ${d === D.vandaag ? 'nu' : ''} ${S.doel && d === S.doel.dag ? 'aan' : ''}">${utc(d).getUTCDate()}</button>`;
      }).join('')}`).join('')}</div>`;
  };
  f.addEventListener('click', e => {
    const j = e.target.closest('[data-j]'), m = e.target.closest('[data-m]');
    if (j) jaar = Math.max(2000, Math.min(2099, jaar + Number(j.dataset.j)));
    if (m) maand = Number(m.dataset.m);
    if (j || m) vul();
  });
  vul();
};

// ---------------------------------------------------------------- zoeken
let gevonden = []; // ook afspraken die niet in D staan
const kaal = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function vondst(lijst) { // van een reeks alleen de eerstvolgende keer, of anders de laatste
  const gehad = new Set(), uniek = a => { const k = a.reeks || ref(a); return !gehad.has(k) && !!gehad.add(k); };
  const op = (a, b) => (a.op + (a.tijd || '')).localeCompare(b.op + (b.tijd || ''));
  return [['Komt nog', lijst.filter(a => a.eindOp >= D.vandaag).sort(op).filter(uniek)], ['Geweest', lijst.filter(a => a.eindOp < D.vandaag).sort((a, b) => op(b, a)).filter(uniek)]].filter(([, as]) => as.length);
}
ACTIE.zoek = () => {
  const f = toon(`${kop('Zoeken in de agenda', 'Sluit')}<tekst-vak class="in" id="f-zoek" enterkeyhint="search" maxlength="80" aria-label="Zoeken in de agenda" placeholder="Bijvoorbeeld tandarts"></tekst-vak><div id="z" aria-live="polite"></div>`);
  const veld = f.querySelector('#f-zoek'), uit = f.querySelector('#z');
  let klok, beurt = 0;
  const vul = (lijst, stand) => {
    gevonden = lijst;
    uit.innerHTML = vondst(lijst).map(([t, as]) => `<div class="dagk"><b>${t}</b></div><div class="kaart">${as.slice(0, 50).map(a => `<button type="button" class="rij" data-a="naarafspraak" data-v="${esc(ref(a))}">${bol(a)}<span class="n">${esc(a.titel)}<small>${kort(a.op)} ${a.op.slice(0, 4)}${uur(a) ? `, ${a.tijd}` : ''}${a.reeks ? ' · herhaalt zich' : ''}</small></span><span class="pijl">›</span></button>`).join('')}</div>`).join('') + `<p class="uitleg" style="margin-top:14px">${stand}</p>`;
  };
  const zoek = () => {
    const q = veld.value.trim(), woorden = kaal(q).split(/\s+/), mijn = ++beurt;
    clearTimeout(klok);
    if (q.length < 2) { gevonden = []; uit.innerHTML = '<p class="uitleg" style="margin-top:14px">Zoek op een naam, een woord of een plek. Een deel van een woord mag ook.</p>'; return; }
    const hier = D.afspraken.filter(a => !a.vervallen && a.eindOp >= D.bereik[0] && woorden.every(w => kaal(`${a.titel} ${a.plek}`).includes(w)));
    vul(hier, 'Ook verder weg kijken…');
    klok = setTimeout(async () => {
      let ver = [], stand;
      try {
        ({ afspraken: ver } = await api('zoek', { q }));
        stand = `${hier.length + ver.length ? '' : 'Niets gevonden. '}Gezocht van drie maanden terug tot twee jaar vooruit.`;
      } catch (e) { stand = `Verder weg zoeken lukt nu niet. ${esc(e.message.replace(' Er is niets opgeslagen.', ''))}`; }
      if (mijn !== beurt || !f.isConnected) return;
      const al = new Set(hier.map(ref));
      vul([...hier, ...ver.filter(a => !al.has(ref(a)))], stand);
    }, 350);
  };
  veld.oninput = zoek;
  veld.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); veld.blur(); } };
  zoek();
  veld.focus();
};
ACTIE.naarafspraak = r => { const a = afspraak(r); if (a) spring(a.op, r); };

let veeg = null;
document.addEventListener('touchstart', e => { veeg = S.tab === 'agenda' && !blad.open && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
document.addEventListener('touchend', e => {
  if (!veeg) return;
  const x = e.changedTouches[0].clientX - veeg[0], y = e.changedTouches[0].clientY - veeg[1];
  veeg = null;
  if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(y)) ACTIE.week(x < 0 ? '1' : '-1');
}, { passive: true });

// Hoe lang vooraf het aandacht vraagt hangt af van het soort taak.
const soortVan = wat => /\b(kopen|cadeau\w*)\b/i.test(wat) ? 'kopen' : /\b(tas|mee|meenemen)\b/i.test(wat) ? 'tas' : 'regelen';
function afspraakStap(r, nieuw = false) { // nieuw: meteen na het maken, dan met Overslaan
  const a = afspraak(r);
  if (!a) return;
  if (a.home && taak(a.home)) { ACTIE.taak(a.home); return; }
  const wanneer = `${groot(metDag(a.op))}${a.eindOp > a.op ? ` tot en met ${metDag(a.eindOp)}` : ''}${uur(a) ? `, ${a.tijd}${a.eind ? ` tot ${a.eind}` : ''}` : ''}${a.reeks ? ' · herhaalt zich' : ''}`;
  const pas = a.vervallen ? undefined : `<button type="button" class="knopt" data-a="wijzigafspraak" data-v="${esc(r)}">Wijzig</button>`;
  const begin = `${kop(nieuw ? 'Afspraak staat erin' : 'Afspraak', 'Sluit', pas)}<div class="lab">${wanneer}${a.reden ? ` · <b class="reden">${esc(klein(a.reden))}</b>` : ''}</div><h1 style="margin:2px 0 14px">${esc(a.titel)}</h1>${a.plek ? `<p class="uitleg">${esc(a.plek)}</p>` : ''}`;
  if (a.van || a.vervallen || a.op < D.vandaag) { toon(begin); return; }
  // Niets staat vooraf aan: het is gewoon een afspraak, tot je er iets bij kiest. Eerst wat, dan wie. Twee soorten: wie doet het, en wat moet er geregeld worden.
  const f = toon(`${begin}<div id="a-stap"></div>`);
  f.classList.add('krap'); // zo past het op een telefoon zonder schuiven
  const stap = f.querySelector('#a-stap'), ref_ = refLijst(a), nu = () => takenBij(a).filter(t => t.status !== 'nee');
  const RIT = (a.soort === 'toets' ? ['oefenen', 'brengen', 'halen', 'doen'] : ['brengen', 'halen', 'erbij', 'doen']).map(soort => ({ soort, tekst: WAT[soort], rit: true, een: EEN.includes(soort) }));
  const REGEL = [{ soort: 'oppas', tekst: 'Oppas', wat: 'Oppas regelen' }, { soort: 'vrij', tekst: 'Vrij nemen', wat: 'Vrij nemen van werk' }], VAST = [...RIT, ...REGEL];
  let gekozen = null, ander = false, alle = false; // gekozen: { soort, tekst, wat, rit }: rit gaat over de afspraak zelf, de rest wordt een losse taak
  const nog = soort => { const t = nu().find(x => x.soort === soort && x.status === 'gevraagd'); return t ? `${naamVan(t.wie)}?` : ''; };
  const wieDoet = soort => nog(soort) || ((afspraak(r) || a).rit || {})[soort] || '';
  const chip = (x, i) => { const w = x.een ? wieDoet(x.soort) : ''; return `<button type="button" class="ch ${w ? 'heeft' : ''}" data-k="${i}" aria-pressed="${gekozen === x}">${x.tekst}${w ? `<small>${esc(w)}</small>` : ''}</button>`; };
  const wieBlok = () => {
    const x = gekozen, vraag = x.een && ander ? `${x.tekst}: wie dan?` : x.soort === 'doen' ? 'Wie doet het?' : `${esc(x.tekst)}: wie doet het?`;
    const keer = a.reeks && x.rit && x.soort !== 'oefenen' ? `<div class="seg keer">${[[false, 'Alleen deze keer'], [true, 'Alle keren']].map(([v, n]) => `<button type="button" data-keer="${v ? 1 : ''}" aria-pressed="${alle === v}">${n}</button>`).join('')}</div>` : '';
    const knoppen = `<div><button type="button" class="knop stil" data-w="${esc(D.wie)}">Ik doe het</button>${anderen().map(p => `<button type="button" class="knop stil" data-w="${esc(p.id)}">${esc(p.naam)}, kan jij?</button>`).join('')}${x.een ? '<button type="button" class="knop stil" id="n-ander">Iemand anders</button>' : ''}</div>`;
    const namen = `<div class="namen">${(D.helpers || []).map(n => `<button type="button" class="knop stil" data-h="${esc(n)}">${esc(n)}</button>`).join('')}</div><div class="erbij"><tekst-vak class="in" id="f-ander" maxlength="30" enterkeyhint="done" aria-label="Andere naam" placeholder="Andere naam"></tekst-vak><button type="button" class="knop" id="n-ander-zet">Kies</button></div>`;
    return `<div class="wie"><b>${vraag}</b>${keer}${x.een && ander ? namen : knoppen}${x.een && wieDoet(x.soort) ? '<button type="button" class="knopt" id="n-niemand">Toch niemand</button>' : ''}</div>`;
  };
  const kies = () => {
    const ts = nu().filter(t => !EEN.includes(t.soort)), blok = gekozen ? wieBlok() : '';
    f.querySelector('h1').textContent = (afspraak(r) || a).titel; // wie brengt of haalt komt in de titel
    const geregeld = nu().length > 0 || EEN.some(wieDoet);
    stap.innerHTML = `<div class="dagk"><b>Wie doet het?</b></div><div class="chs vast vier">${RIT.map(chip).join('')}</div>${gekozen && gekozen.rit ? blok : ''}
      <div class="dagk"><b>Moet er iets geregeld worden?</b></div>
      ${ts.length ? `<div class="kaart" id="n-taken">${ts.map(t => taakRij({ ...t, wat: VRIJ.includes(t.soort) ? WAT[t.soort] : t.wat, notitie: t.wie === D.wie && t.status === 'open' ? 'Jij' : '' })).join('')}</div>` : ''}
      <div class="chs vast">${REGEL.map((x, i) => chip(x, RIT.length + i)).join('')}<button type="button" class="ch" id="n-anders">Iets anders</button></div>${gekozen && !gekozen.rit ? blok : ''}${FOUT}
      ${nieuw ? `<button type="button" class="knop ${geregeld ? '' : 'stil'}" data-a="sluit">${geregeld ? 'Klaar' : 'Overslaan'}</button>` : `<button type="button" class="knopt" id="a-gewoon">${a.anders ? 'Niet op het overzicht tonen' : 'Op het overzicht tonen'}</button>`}`;
    const bij = (id, doet) => { const x = stap.querySelector(id); if (x) x.onclick = doet; };
    bij('#n-anders', ietsAnders);
    bij('#a-gewoon', () => zet(async () => { await stuur('gewoon', { afspraak: ref_, gewoon: a.anders }); a.anders = !a.anders; }));
    bij('#n-ander', () => { ander = true; kies(); });
    bij('#n-niemand', () => doetAnder(''));
    const veld = stap.querySelector('#f-ander'), klaar = () => { const n = veld.value.trim(); if (n) doetAnder(n, !(D.helpers || []).some(h => h.toLowerCase() === n.toLowerCase())); else veld.focus(); };
    bij('#n-ander-zet', () => klaar());
    if (veld) veld.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); klaar(); } };
  };
  const doetAnder = (naam, bewaar) => { const wat = gekozen.soort; zet(async () => { if (bewaar) await api('helper', { naam }); await stuur('anderdoet', { afspraak: ref_, wat, naam, alle }); }); };
  const ietsAnders = () => {
    gekozen = null;
    const weg = new Set([...VAST.map(x => (x.wat || x.tekst).toLowerCase()), ...nu().map(t => t.wat.toLowerCase())]), veel = (D.veel || []).filter(w => !weg.has(w.toLowerCase()));
    stap.innerHTML = `<button type="button" class="knopt" id="n-terug">‹ Terug</button><div class="erbij"><tekst-vak class="in" id="f-nodig" maxlength="120" enterkeyhint="done" aria-label="Wat is er nodig?" placeholder="Wat is er nodig?"></tekst-vak><button type="button" class="knop" id="n-zet">Verder</button></div>${FOUT}
      ${veel.length ? `<div class="dagk"><b>Vaak gebruikt</b></div><div class="kaart">${veel.map(w => `<button type="button" class="rij" data-n="${esc(w)}"><span class="n">${esc(w)}</span><span class="pijl">›</span></button>`).join('')}</div>` : ''}`;
    const veld = stap.querySelector('#f-nodig'), verder = () => { if (veld.value.trim()) neem(veld.value.trim()); else veld.focus(); };
    stap.querySelector('#n-terug').onclick = kies;
    stap.querySelector('#n-zet').onclick = verder;
    veld.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); verder(); } };
  };
  const neem = wat => { gekozen = { soort: soortVan(wat), tekst: wat, wat }; kies(); };
  const zet = async werk => {
    if (bezig) return;
    bezig = true;
    try { await werk(); gekozen = null; ander = false; kies(); teken(); }
    catch (e) { const x = stap.querySelector('.fout'); if (x) x.textContent = e.message; } finally { bezig = false; }
  };
  stap.addEventListener('click', e => {
    const b = e.target.closest('[data-k],[data-n],[data-w],[data-h],[data-keer]');
    if (!b) return;
    if (b.dataset.n) { neem(b.dataset.n); return; }
    if (b.dataset.k) { const x = VAST[b.dataset.k]; gekozen = gekozen === x ? null : x; ander = false; kies(); return; }
    if (b.dataset.h) { doetAnder(b.dataset.h); return; }
    if (b.dataset.keer !== undefined) { alle = !!b.dataset.keer; kies(); return; }
    const x = gekozen, wie = b.dataset.w, zelf = wie === D.wie;
    if (x.soort === 'oefenen' && zelf) { ACTIE.oefen(r); return; } // oefenen kies je per moment
    zet(() => !x.rit ? stuur('taak', { soort: x.soort, wat: x.wat, wie, afspraak: ref_, notitie: kopVan(a.titel) })
      : zelf ? stuur('ikdoedit', { afspraak: ref_, wat: x.soort, alle }) : stuur('kanjij', { afspraak: ref_, wat: x.soort, wie, alle }));
  });
  kies();
}
ACTIE.afspraak = r => afspraakStap(r);
const HERHAAL = [['', 'Eén keer'], ['dag', 'Elke dag'], ['week', 'Elke week'], ['2weken', 'Om de week'], ['maand', 'Elke maand'], ['jaar', 'Elk jaar']];
function afspraakBlad(a, dag, reeks) { // reeks: hoe de afspraak zich nu herhaalt, anders leeg
  const keuzes = reeks ? [...HERHAAL.slice(1), ...(reeks.herhaal === 'anders' ? [['anders', 'Zoals in Google']] : [])] : HERHAAL;
  const f = toon(`${kop(a ? 'Afspraak wijzigen' : 'Nieuwe afspraak')}${invoer('titel', 'Wat', a ? a.titel : '', `maxlength="200" placeholder="${esc(D.kinderen[0] ? D.kinderen[0].naam + ' ' : '')}hockey | wie brengt"`)}
    ${invoer('op', 'Dag', a ? a.op : dag || D.vandaag, 'type="date"')}<div class="twee">${invoer('tijd', 'Van', a ? a.tijd : '', 'type="time"')}${invoer('eind', 'Tot', a ? a.eind : '', 'type="time"')}</div><p class="uitleg">Zonder tijd staat het er de hele dag.</p>
    ${reeks ? seg('alle', 'Wat wil je wijzigen?', [['nee', 'Alleen deze keer'], ['ja', 'Alle keren']], 'nee') : ''}
    <div id="a-herhaal">${keuzelijst('herhaal', 'Herhalen', keuzes, reeks ? reeks.herhaal : '')}<div id="a-tot">${invoer('tot', 'Tot en met (mag leeg blijven)', reeks ? reeks.tot : '', 'type="date"')}</div></div>${FOUT}<button class="knop">Opslaan</button>
    ${a ? `<button type="button" class="weg" id="a-weg">${reeks ? 'Alleen deze keer verwijderen' : 'Afspraak verwijderen'}</button>` : ''}${reeks ? '<button type="button" class="weg" id="a-volgende">Deze en alle volgende verwijderen</button>' : ''}`, async () => {
    const alle = !!reeks && f.alle.value === 'ja', herhaal = !reeks || alle ? f.herhaal.value : '';
    const uit = await stuur('afspraak', { afspraak: a ? refLijst(a) : null, titel: f.titel.value, op: f.op.value, tijd: f.tijd.value, eind: f.tijd.value ? f.eind.value : '', alle, herhaal, tot: herhaal ? f.tot.value : '' });
    const nieuw = D.afspraken.find(x => x.agenda === uit.afspraak[0] && [x.id, x.reeks].includes(uit.afspraak[1]) && x.op >= f.op.value);
    if (!a && nieuw && nieuw.op >= D.vandaag) { afspraakStap(ref(nieuw), true); return 'open'; }
    toast('Staat ook in Google Agenda.', ...(nieuw ? ['Wijzig', () => ACTIE.wijzigafspraak(ref(nieuw))] : []));
  });
  const toonHerhaal = () => {
    f.querySelector('#a-herhaal').hidden = !!reeks && f.alle.value !== 'ja';
    f.querySelector('#a-tot').hidden = !f.herhaal.value;
  };
  f.addEventListener('change', toonHerhaal);
  toonHerhaal();
  const weg = volgende => () => { blad.close(); doe(async () => {
    const uit = await stuur('afspraak/weg', { afspraak: refLijst(a), volgende });
    toast(volgende ? 'Deze en alle volgende verwijderd.' : 'Afspraak verwijderd.', 'Terugzetten', () => doe(() => stuur('afspraak/terug', uit)));
  }); };
  if (a) f.querySelector('#a-weg').onclick = weg(false);
  if (reeks) f.querySelector('#a-volgende').onclick = weg(true);
}
ACTIE.wijzigafspraak = r => doe(async () => {
  const a = afspraak(r);
  if (a) afspraakBlad(a, null, a.reeks ? await api(`reeks?agenda=${encodeURIComponent(a.agenda)}&id=${encodeURIComponent(a.id)}`) : null);
});
ACTIE.nieuweafspraak = d => afspraakBlad(null, d);
