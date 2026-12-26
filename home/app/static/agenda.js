// Weekweergave in twee kolommen, en het blad van één afspraak met 'Kan jij?'.
'use strict';
function weeknummer(ma) {
  const don = erbij(ma, 3), jan4 = maandagVan(don.slice(0, 4) + '-01-04');
  return Math.round((utc(ma) - utc(jan4)) / 6048e5) + 1;
}
const isVanMij = a => a.van === D.wie ? !!a.home : takenBij(a).some(t => t.wie === D.wie && t.status === 'open') || (a.home && (taak(a.home) || {}).wie === D.wie);
function dagVak(d, half) {
  const as = D.afspraken.filter(a => a.op <= d && a.eindOp >= d);
  return `<div class="dg ${half ? 'half' : ''} ${d === D.vandaag ? 'nu' : ''}"><button class="dk" data-a="nieuweafspraak" data-v="${d}" aria-label="Afspraak toevoegen op ${metDag(d)}">${kort(d)}</button>${as.map(a => {
    const k = kleur(a), label = a.op < d ? '…' : a.home && !a.tijd ? 'taak' : a.tijd || 'dag';
    return `<button class="af_ ${isVanMij(a) ? 'mij' : ''} ${a.vervallen ? 'weg_' : ''}" data-a="afspraak" data-v="${esc(ref(a))}"><i style="background:${esc(k)};color:${inkt(k)}">${label}</i> ${esc(a.titel)}</button>`;
  }).join('')}</div>`;
}
SCHERM.agenda = () => {
  const ma = erbij(maandagVan(D.vandaag), S.week * 7), d = n => erbij(ma, n);
  return `<div class="weekkop"><button data-a="week" data-v="-1" aria-label="Vorige week">${ICOON.links}</button><button class="midden" data-a="week" data-v="0"><b>Week ${weeknummer(ma)}, ${MND[utc(d(3)).getUTCMonth()]} ${d(3).slice(0, 4)}</b></button><button data-a="week" data-v="1" aria-label="Volgende week">${ICOON.rechts}</button></div>
    <div class="wk"><div>${dagVak(d(0))}${dagVak(d(1))}${dagVak(d(2))}</div><div>${dagVak(d(3))}${dagVak(d(4))}${dagVak(d(5), true)}${dagVak(d(6), true)}</div></div>`;
};
ACTIE.week = v => { S.week = v === '0' ? 0 : Math.max(-4, Math.min(27, S.week + Number(v))); teken(); scrollTo(0, 0); };
let veeg = null;
document.addEventListener('touchstart', e => { veeg = S.tab === 'agenda' && !blad.open && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
document.addEventListener('touchend', e => {
  if (!veeg) return;
  const x = e.changedTouches[0].clientX - veeg[0], y = e.changedTouches[0].clientY - veeg[1];
  veeg = null;
  if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(y)) ACTIE.week(x < 0 ? '1' : '-1');
}, { passive: true });

ACTIE.afspraak = r => {
  const a = afspraak(r);
  if (!a) return;
  if (a.home && taak(a.home)) { ACTIE.taak(a.home); return; }
  const wanneer = `${groot(metDag(a.op))}${a.eindOp > a.op ? ` tot en met ${metDag(a.eindOp)}` : ''}${uur(a) ? `, ${a.tijd}${a.eind ? ` tot ${a.eind}` : ''}` : ''}${a.reeks ? ' · herhaalt zich' : ''}`;
  const pas = a.vervallen ? undefined : `<button type="button" class="knopt" data-a="wijzigafspraak" data-v="${esc(r)}">Wijzig</button>`;
  const begin = `${kop('Afspraak', 'Sluit', pas)}<div class="lab">${wanneer}</div><h1 style="margin:2px 0 14px">${esc(a.titel)}</h1>${a.reden ? `<div class="let"><span><b>${esc(a.reden)}</b></span></div>` : ''}${a.plek ? `<p class="uitleg">${esc(a.plek)}</p>` : ''}`;
  if (a.van || a.vervallen || a.op < D.vandaag) { toon(begin); return; }
  const ts = takenBij(a).filter(t => t.status !== 'nee');
  const f = toon(`${begin}
    ${anderen().map(p => `<button type="button" class="knop groots" data-w="${p.id}" style="margin-bottom:12px">${esc(p.naam)}, kan jij?</button>`).join('')}
    <div class="chs" role="radiogroup" aria-label="Wat">${Object.entries(WAT).map(([v, n], i) => `<label class="ch"><input type="radio" name="wat" value="${v}" ${(a.soort === 'toets' ? v === 'oefenen' : !i) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>${FOUT}
    <div class="dagk"><b>Wat is er nodig?</b></div><div class="kaart">${ts.map(taakRij).join('')}
      <div class="chs" style="padding:12px 0 0">${[['tas', 'Tas mee'], ['kopen', 'Iets kopen'], ['regelen', 'Iets regelen'], ['oppas', 'Oppas regelen'], ['vrij', 'Vrij nemen']].map(([s, n]) => `<button type="button" class="ch" data-a="erbij" data-v="${s}" data-r="${esc(r)}">${n}</button>`).join('')}</div></div>
    <div class="kaart"><button type="button" class="rij" id="a-zelf"><span class="n">Ik doe het zelf</span><span class="pijl">›</span></button>${a.soort === 'toets' ? `<button type="button" class="rij" data-a="oefen" data-v="${esc(r)}"><span class="n">Oefenen plannen</span><span class="pijl">›</span></button>` : ''}</div>
    <label class="schak"><span>Dit is anders dan normaal</span><input type="checkbox" id="a-anders" ${a.anders ? 'checked' : ''}></label><p class="uitleg">Zet dit uit als het er gewoon bij hoort. home onthoudt het voor de volgende keer.</p>`);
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
ACTIE.erbij = (soort, knop) => {
  const r = knop.dataset.r, a = afspraak(r), wat = { tas: 'Tas klaarzetten', kopen: '', regelen: '', oppas: 'Oppas regelen', vrij: 'Vrij nemen van werk' }[soort];
  taakBlad({ soort, wat, wie: D.wie, afspraak: refLijst(a), op: [erbij(a.op, -1), D.vandaag].sort().pop(), notitie: kopVan(a.titel) });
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
