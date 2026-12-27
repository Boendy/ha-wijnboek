// Start: kop, menu en wat er gebeurt bij een tik.
'use strict';
let begonnen = false, wegSinds = 0;
function begin() { // het eigen eerste scherm, met de agenda op deze week
  if (begonnen || !D || !D.start) return;
  begonnen = true;
  if (!SCHERM[location.hash.slice(1)]) Object.assign(S, { tab: D.start, week: 0, doel: null });
}
function teken() {
  begin();
  const open = D ? D.taken.filter(t => t.wie === D.wie && ['open', 'gevraagd'].includes(t.status)).length : 0;
  $('#top').innerHTML = `<div><img src="${document.querySelector('link[rel=icon]').getAttribute('href')}" alt=""><span class="n"><b>home</b><small>${D && zonder ? zonderTekst() : D ? `${metDag(D.vandaag)} · ${open ? aantal(open, 'taak', 'taken') : 'niets te doen'}` : ''}</small></span></div>`;
  if (!D) return;
  $('#scherm').className = S.tab === 'agenda' ? 'week' : '';
  $('#scherm').innerHTML = SCHERM[S.tab]();
  const nieuw = aantalNieuw(); // na het tekenen, want op Taken zelf heb je het dan gezien
  const knop = (t, tekst) => `<button data-a="tab" data-v="${t}" class="${S.tab === t ? 'aan' : ''}" ${S.tab === t ? 'aria-current="page"' : ''}>${ICOON[t]}${tekst}${t === 'taken' && nieuw ? `<i class="nieuw" aria-label="${nieuw} nieuw">${nieuw}</i>` : ''}</button>`;
  $('#nav').innerHTML = `<div>${knop('overzicht', 'Overzicht')}${knop('agenda', 'Agenda')}<button class="plus" data-a="nieuw" aria-label="Toevoegen">${ICOON.plus}</button>${knop('taken', 'Taken')}${knop('meer', 'Meer')}</div>`;
}
ACTIE.tab = tab => { begonnen = true; $('#toast').className = ''; if (tab === 'agenda' && S.tab === tab) S.week = 0; S.doel = null; S.tab = tab; teken(); scrollTo(0, 0); };
ACTIE.sluit = () => blad.close();
ACTIE.nieuw = () => {
  if (!D.koppeling.agendas.some(a => !a.van)) { ACTIE.nieuwetaak(); return; }
  toon(`${kop('Toevoegen')}<div class="kaart"><button type="button" class="rij" data-a="nieuwetaak"><span class="n">Taak<small>Voor jezelf, voor een ander of voor wie kan</small></span><span class="pijl">›</span></button>
    <button type="button" class="rij" data-a="nieuweafspraak"><span class="n">Afspraak<small>Komt in de gezinsagenda van Google</small></span><span class="pijl">›</span></button></div>`);
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && ACTIE[b.dataset.a]) ACTIE[b.dataset.a](b.dataset.v, b);
});
const ververs = () => { if (document.visibilityState === 'visible' && D && !blad.open && !bezig) laad().then(() => { if (!blad.open) teken(); })
  .catch(() => { if (!blad.open) teken(); }); };
addEventListener('online', ververs);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { wegSinds = Date.now(); return; }
  if (D && !blad.open && wegSinds && Date.now() - wegSinds > 30 * 60000) { // de iPhone houdt de app open; na een half uur begint hij weer vooraan
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    begonnen = false;
    teken();
    scrollTo(0, 0);
  }
  ververs();
});
setInterval(ververs, 60000);
const uitHash = () => { const t = location.hash.slice(1); if (SCHERM[t]) S.tab = t; }; // een melding opent meteen het goede scherm
addEventListener('hashchange', () => { uitHash(); teken(); ververs(); });
uitHash();
teken();
vorigeStand().then(() => { if (D) teken(); return laad(); }).then(teken).catch(e => { teken(); if (!D) $('#scherm').innerHTML = `<p class="leeg">${esc(e.message)}</p>`; });
