// Start: kop, menu en wat er gebeurt bij een tik.
'use strict';
const ONDER = { klant: 'klanten', open: 'financieel', gemist: 'financieel', rapport: 'financieel', jaar: 'financieel', adressen: 'klanten', geschiedenis: 'meer', kopie: 'meer' };
function teken() {
  const actief = ONDER[S.tab] || S.tab, n = D ? D.klanten.filter(k => k.status === 'actief').length : 0;
  $('#top').innerHTML = `<div><img src="${document.querySelector('link[rel=icon]').getAttribute('href')}" alt=""><span class="n"><b>BCS</b><small>${D ? aantal(n, 'actieve klant', 'actieve klanten') : ''}</small></span>
    ${D ? `<button data-a="prive" aria-label="Bedragen verbergen" aria-pressed="${Prive.aan()}">${ICOON[Prive.aan() ? 'oogdicht' : 'oog']}</button><button data-a="tab" data-v="meer" aria-label="Meer" ${actief === 'meer' ? 'aria-current="page"' : ''}>${ICOON.meer}</button>` : ''}</div>`;
  if (!D) return;
  beurtenNu = [];
  $('#scherm').innerHTML = SCHERM[S.tab]();
  const z = $('#zoek');
  if (z) z.oninput = () => { S.zoek = z.value; $('#lijst').innerHTML = klantLijst(); };
  const knop = (t, naam) => `<button data-a="tab" data-v="${t}" class="${actief === t ? 'aan' : ''}" ${actief === t ? 'aria-current="page"' : ''}>${ICOON[t]}${naam}</button>`;
  $('#nav').innerHTML = `<div>${knop('overzicht', 'Overzicht')}${knop('klanten', 'Klanten')}<button class="plus" data-a="nieuw" aria-label="Toevoegen">${ICOON.plus}</button>${knop('financieel', 'Financieel')}${knop('vragen', 'Vragen')}</div>`;
}
function naar(tab) { $('#toast').className = ''; S.tab = tab; teken(); scrollTo(0, 0); }

ACTIE.tab = naar;
ACTIE.sluit = () => blad.close();
ACTIE.prive = () => { Prive.zet(!Prive.aan()); teken(); };
ACTIE.nieuw = () => {
  if (!D.klanten.length) { klantBlad(); return; }
  toon(`${kop('Toevoegen')}<div class="kaart"><button type="button" class="rij" data-a="nieuweklant"><span class="n">Nieuwe klant<small>Komt vanzelf terug in de ronde</small></span><span class="pijl">›</span></button>
    <button type="button" class="rij" data-a="afspraak"><span class="n">Extra beurt<small>Eén keer, voor een klant die er al in staat</small></span><span class="pijl">›</span></button>
    <button type="button" class="rij" data-a="vakantie"><span class="n">Vakantie<small>Beurten vervallen of schuiven door</small></span><span class="pijl">›</span></button>
    <button type="button" class="rij" data-a="adres"><span class="n">Leeg of kaartje<small>Een adres dat nog geen klant is</small></span><span class="pijl">›</span></button>
    <button type="button" class="rij" data-a="werk"><span class="n">Ander werk<small>Vaste uren bij een andere baan</small></span><span class="pijl">›</span></button></div>`);
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && ACTIE[b.dataset.a]) ACTIE[b.dataset.a](b.dataset.v, b);
});
// Weer in beeld: ophalen wat er intussen veranderd is, en de datum van vandaag
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !D || blad.open) return;
  const dag = D.vandaag;
  laad().then(() => { if (D.vandaag !== dag) S.week = 0; if (!blad.open) teken(); }).catch(() => {});
});
teken();
laad().then(teken).catch(e => { $('#scherm').innerHTML = `<p class="leeg">${esc(e.message)}</p>`; });
