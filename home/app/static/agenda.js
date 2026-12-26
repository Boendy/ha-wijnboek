// Weekweergave in twee kolommen, en het blad van één afspraak met 'Kan jij?'.
'use strict';
function weeknummer(ma) {
  const don = erbij(ma, 3), jan4 = maandagVan(don.slice(0, 4) + '-01-04');
  return Math.round((utc(ma) - utc(jan4)) / 6048e5) + 1;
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
    const k = kleur(a), label = a.op < d ? '…' : a.home && !a.tijd ? 'taak' : a.tijd || 'dag';
    return `<button class="af_ ${isVanMij(a) ? 'mij' : ''} ${a.vervallen ? 'weg_' : ''} ${S.doel && S.doel.ref === ref(a) ? 'doel' : ''}" data-a="afspraak" data-v="${esc(ref(a))}"><i style="background:${esc(k)};color:${inkt(k)}">${label}</i> ${esc(a.titel)}</button>`;
  }).join('')}</div>`;
}
SCHERM.agenda = () => {
  const ma = erbij(maandagVan(D.vandaag), S.week * 7), d = n => erbij(ma, n), { lijst, laadt, fout } = weekVan(ma), vak = (n, half) => dagVak(lijst, d(n), half);
  return `<div class="weekkop"><button data-a="week" data-v="-1" aria-label="Vorige week">${ICOON.links}</button><button class="midden" data-a="kiesdag" aria-label="Naar een andere dag"><b>${MND[utc(d(3)).getUTCMonth()]} ${d(3).slice(0, 4)} ${ICOON.omlaag}</b><small>${laadt ? 'Ophalen…' : `week ${weeknummer(ma)}`}</small></button>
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
  const f = toon(`${kop('Zoeken in de agenda', 'Sluit')}<input class="in" type="search" id="f-zoek" ${GEENVUL} enterkeyhint="search" maxlength="80" aria-label="Zoeken in de agenda" placeholder="Bijvoorbeeld tandarts"><div id="z" aria-live="polite"></div>`);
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
ACTIE.afspraak = r => {
  const a = afspraak(r);
  if (!a) return;
  if (a.home && taak(a.home)) { ACTIE.taak(a.home); return; }
  const wanneer = `${groot(metDag(a.op))}${a.eindOp > a.op ? ` tot en met ${metDag(a.eindOp)}` : ''}${uur(a) ? `, ${a.tijd}${a.eind ? ` tot ${a.eind}` : ''}` : ''}${a.reeks ? ' · herhaalt zich' : ''}`;
  const pas = a.vervallen ? undefined : `<button type="button" class="knopt" data-a="wijzigafspraak" data-v="${esc(r)}">Wijzig</button>`;
  const begin = `${kop('Afspraak', 'Sluit', pas)}<div class="lab">${wanneer}</div><h1 style="margin:2px 0 14px">${esc(a.titel)}</h1>${a.reden ? `<div class="let"><span><b>${esc(a.reden)}</b></span></div>` : ''}${a.plek ? `<p class="uitleg">${esc(a.plek)}</p>` : ''}`;
  if (a.van || a.vervallen || a.op < D.vandaag) { toon(begin); return; }
  const ts = takenBij(a).filter(t => t.status !== 'nee'), al = ts.some(t => t.wie && VRIJ.includes(t.soort)); // doet iemand het al, dan is de vraag minder nodig
  const f = toon(`${begin}
    ${anderen().map(p => `<button type="button" class="knop ${al ? 'stil' : ''}" data-w="${p.id}" style="margin-bottom:10px">${esc(p.naam)}, kan jij?</button>`).join('')}
    <div class="chs" role="radiogroup" aria-label="Wat">${Object.entries(WAT).map(([v, n], i) => `<label class="ch"><input type="radio" name="wat" value="${v}" ${(a.soort === 'toets' ? v === 'oefenen' : !i) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>${FOUT}
    <div class="dagk"><b>Wat is er nodig?</b></div><div class="kaart"><div id="n-taken"></div><div class="chs" id="n-vast"></div>
      <div class="erbij"><input class="in" id="f-nodig" ${GEENVUL} maxlength="120" enterkeyhint="done" aria-label="Wat is er nodig?" placeholder="Iets anders"><button type="button" class="knop" id="n-zet">Zet erbij</button></div><div class="fout" id="n-fout" role="alert"></div><div class="chs" id="n-veel"></div></div>
    <div class="kaart"><button type="button" class="rij" id="a-zelf"><span class="n">Ik doe het zelf</span><span class="pijl">›</span></button>${a.soort === 'toets' ? `<button type="button" class="rij" data-a="oefen" data-v="${esc(r)}"><span class="n">Oefenen plannen</span><span class="pijl">›</span></button>` : ''}</div>
    <label class="schak"><span>Dit is anders dan normaal</span><input type="checkbox" id="a-anders" ${a.anders ? 'checked' : ''}></label><p class="uitleg">Zet dit uit als het er gewoon bij hoort. home onthoudt het voor de volgende keer.</p>`);
  // Wat er nodig is komt meteen bij jouw taken te staan; tik erop om het te wijzigen of aan een ander te geven.
  const veld = f.querySelector('#f-nodig'), nodigFout = f.querySelector('#n-fout');
  const vulNodig = () => {
    const nu = takenBij(a).filter(t => t.status !== 'nee'), staat = new Set(nu.map(t => t.wat.toLowerCase()));
    const knoppen = lijst => lijst.filter(x => !staat.has(x.wat.toLowerCase())).map(x => `<button type="button" class="ch" data-n="${esc(x.wat)}" data-s="${x.soort || ''}">${esc(x.kort || x.wat)}</button>`).join('');
    f.querySelector('#n-taken').innerHTML = nu.map(taakRij).join('');
    f.querySelector('#n-vast').innerHTML = knoppen([{ wat: 'Oppas regelen', soort: 'oppas' }, { wat: 'Vrij nemen van werk', kort: 'Vrij nemen', soort: 'vrij' }]);
    f.querySelector('#n-veel').innerHTML = knoppen((D.veel || []).map(wat => ({ wat })));
  };
  const zetErbij = async (wat, soort) => {
    if (bezig || !wat) return;
    bezig = true;
    nodigFout.textContent = '';
    try {
      await stuur('taak', { soort: soort || soortVan(wat), wat, wie: D.wie, afspraak: refLijst(a), notitie: kopVan(a.titel) });
      if (!soort && veld.value.trim() === wat) veld.value = '';
      vulNodig();
      teken();
    } catch (e) { nodigFout.textContent = e.message; } finally { bezig = false; }
  };
  f.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) zetErbij(b.dataset.n, b.dataset.s); });
  f.querySelector('#n-zet').onclick = () => { if (veld.value.trim()) zetErbij(veld.value.trim()); else veld.focus(); };
  veld.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); zetErbij(veld.value.trim()); } };
  vulNodig();
  const fout = e => { f.querySelector('.fout').textContent = e.message; };
  const vraag = async (pad, extra, tekst) => {
    if (bezig) return;
    bezig = true;
    try {
      const uit = await stuur(pad, { afspraak: refLijst(a), wat: f.wat.value, ...extra });
      blad.close(); teken();
      toast(tekst, 'Terugzetten', () => doe(() => stuur(`taak/${uit.id}/weg`)));
    } catch (e) { fout(e); } finally { bezig = false; }
  };
  for (const b of f.querySelectorAll('[data-w]')) b.onclick = () => vraag('kanjij', { wie: b.dataset.w }, `${naamVan(b.dataset.w)} krijgt de vraag.`);
  f.querySelector('#a-zelf').onclick = () => ['oefenen', 'kopen'].includes(f.wat.value)
    ? vraag('taak', { soort: f.wat.value, wie: D.wie, wat: `${WAT[f.wat.value]} voor ${kopVan(a.titel)}` }, 'Staat bij jouw taken.')
    : vraag('ikdoedit', {}, 'Staat bij jouw taken en in de agenda.');
  f.querySelector('#a-anders').onchange = e => stuur('gewoon', { afspraak: refLijst(a), gewoon: !e.target.checked }).then(teken).catch(fout);
};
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
