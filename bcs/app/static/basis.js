// Gereedschap dat elk scherm gebruikt: gegevens ophalen, bewaren, formulieren en opmaak.
'use strict';
const R = window.Reken;
const $ = s => document.querySelector(s);
const MND = 'januari februari maart april mei juni juli augustus september oktober november december'.split(' ');
const DAGEN = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];
const BETAAL = { contant: 'Contant', tikkie: 'Tikkie', bank: 'Bank', '': 'Betaalwijze onbekend' };
const RITME = { 4: 'elke ronde', 8: '1x per 8 weken', 12: '1x per 12 weken' };
const lijn = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICOON = {
  overzicht: lijn('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'),
  klanten: lijn('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'),
  financieel: lijn('<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>'),
  vragen: lijn('<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M10.5 9.8a2.4 2.4 0 1 1 3.3 2.2c-.8.4-1.3.8-1.3 1.6M12.5 16h.01"/>'),
  oog: lijn('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  oogdicht: lijn('<path d="M10 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6M6.5 6.6C3.6 8.5 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.3-1.5M10 10a3 3 0 0 0 4.1 4.2M3 3l18 18"/>'),
  meer: lijn('<path d="M4 7h16M4 12h16M4 17h16"/>'), plus: lijn('<path d="M12 5v14M5 12h14"/>'),
  links: lijn('<path d="M15 5l-7 7 7 7"/>'), rechts: lijn('<path d="M9 5l7 7-7 7"/>'),
};
// iOS negeert autocomplete="off" en raadt aan de hand van woorden als 'naam' in het label, de id en de name. Vermijd die daar dus ook.
const GEENVUL = 'autocomplete="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-form-type="other"';

let D = null;
const S = { tab: 'overzicht', terug: 'klanten' }; // wat er op het scherm staat
const SCHERM = {}; // tab -> functie die html geeft
const ACTIE = {};  // data-a -> functie(waarde, knop)

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const euro = c => c === null ? '€ ?' : (c < 0 ? '− ' : '') + '€ ' + (Math.abs(c) / 100).toLocaleString('nl-NL', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const veldEuro = c => c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ',').replace(',00', '');
const deel = d => d.split('-').map(Number);
const kort = d => { const [, m, g] = deel(d); return `${g} ${m === 3 ? 'mrt' : MND[m - 1].slice(0, 3)}`; };
const datum = d => `${kort(d)} ${d.slice(0, 4)}`;
const lang = d => { const [, m, g] = deel(d); return `${g} ${MND[m - 1]}`; };
const dagVan = d => DAGEN[R.plaats(d).dag - 1];
const metDag = d => `${dagVan(d).toLowerCase()} ${lang(d)}`;
const aantal = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;
const nieuwId = () => 'n' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, '0')).join('');
const klant = id => D.klanten.find(k => k.id === id);
const straat = id => D.straten.find(s => s.id === id) || { afk: '?', straat: '', plaats: '' };
const adres = k => `${straat(k.straat).afk} ${k.huisnr}`;
const adresVol = k => { const s = straat(k.straat); return [`${s.straat || s.afk} ${k.huisnr}`, s.plaats].filter(Boolean).join(', '); };

async function api(pad, methode = 'GET', body) {
  let r;
  try {
    r = await fetch('api/' + pad, { method: methode, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  } catch { throw Object.assign(new Error('Geen verbinding. Er is niets opgeslagen.'), { code: 0 }); }
  const uit = await r.json().catch(() => ({ fout: 'De app gaf geen goed antwoord. Laad de pagina opnieuw.' }));
  if (!r.ok || uit.fout) throw Object.assign(new Error(uit.fout || 'Er ging iets mis.'), { code: r.status });
  return uit;
}
async function laad() {
  const nieuw = await api('alles');
  if (D && D.app !== nieuw.app && !blad.open) { location.reload(); return; } // er is een update geweest
  D = nieuw;
  D.klanten.sort(R.klantVolgorde);
  D.straten.sort((a, b) => a.afk.localeCompare(b.afk, 'nl'));
}
// Eén wijziging voor 'samen'. item=null verwijdert. De versie komt van wat er nu op het scherm staat.
function zet(soort, id, item) {
  const oud = D[soort].find(x => x.id === id);
  if (item) { const { id: _, versie, nr, ...rest } = item; item = rest; }
  return { soort, id, versie: oud ? oud.versie : null, item };
}
async function bewaar(...wijzigingen) {
  await api('samen', 'POST', { zet: wijzigingen });
  await laad();
}
let toastTijd;
function toast(tekst, knop, actie) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(tekst)}</span>` + (knop ? `<button>${esc(knop)}</button>` : '');
  if (knop) t.querySelector('button').onclick = () => { t.className = ''; actie(); };
  t.className = 'aan';
  clearTimeout(toastTijd);
  toastTijd = setTimeout(() => { t.className = ''; }, knop ? 6000 : 3000);
}
let bezig = false;
async function doe(werk) { // voor acties buiten een formulier; een dubbele tik telt één keer
  if (bezig) return;
  bezig = true;
  try { await werk(); } catch (e) {
    toast(e.message);
    if (e.code === 409) await laad().catch(() => {});
  } finally { bezig = false; }
  teken();
}
// Bewaart en biedt aan om precies deze wijzigingen weer terug te draaien
async function metTerug(tekst, ...wijzigingen) {
  const oud = wijzigingen.map(w => D[w.soort].find(x => x.id === w.id) || null);
  await bewaar(...wijzigingen);
  toast(tekst, 'Terugzetten', () => doe(() => bewaar(...wijzigingen.map((w, i) => zet(w.soort, w.id, oud[i])).filter(w => w.item || w.versie !== null).reverse())));
}

// ---------------------------------------------------------------- formulieren
const blad = $('#blad');
blad.tabIndex = -1;
// Zolang het blad open is staat de pagina erachter stil. Vastzetten met 'fixed', want iOS negeert overflow:hidden soms.
let vastOp = null;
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
// bewaren(f) bewaart; geeft het 'open' terug, dan blijft het blad staan (er staat al een volgend blad in)
function toon(html, bewaren) {
  blad.innerHTML = `<form novalidate>${html}</form>`;
  const f = blad.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault();
    const k = f.querySelector('.knop:not([type=button])');
    if (!bewaren || !k || k.disabled) return;
    k.disabled = true;
    try {
      const uit = await bewaren(f);
      teken();
      if (uit !== 'open') blad.close();
    } catch (err) {
      if (err.code === 409) { await laad().catch(() => {}); blad.close(); teken(); toast(err.message); }
      else f.querySelector('.fout').textContent = err.message;
    }
    k.disabled = false;
  };
  if (!blad.open) {
    vastOp = scrollY;
    Object.assign(document.body.style, { position: 'fixed', top: `-${vastOp}px`, left: 0, right: 0 });
    blad.showModal();
  }
  blad.scrollTop = 0;
  blad.focus();
  return f;
}
const kop = (t, sluit = 'Annuleer') => `<div class="kop"><button type="button" class="knopt" data-a="sluit">${sluit}</button><b>${t}</b><span></span></div>`;
const FOUT = '<div class="fout" role="alert"></div>';
const opties = (lijst, nu) => lijst.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(nu) ? 'selected' : ''}>${esc(n)}</option>`).join('');
const seg = (id, label, lijst, nu) => `<div class="f"><span class="l">${label}</span><div class="seg" role="radiogroup" aria-label="${label}">${lijst.map(([v, n]) => `<label><input type="radio" name="${id}" value="${v}" ${String(v) === String(nu) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></div>`;
const invoer = (id, label, waarde = '', extra = '') => `<div class="f"><label for="f-${id}">${label}</label>${/type="(date|time)"/.test(extra) ? `<input class="in" id="f-${id}" name="${id}" value="${esc(waarde ?? '')}" ${extra}>` : `<tekst-vak class="in" id="f-${id}" name="${id}" value="${esc(waarde ?? '')}" ${extra}></tekst-vak>`}</div>`;
const keuzelijst = (id, label, lijst, nu) => `<div class="f"><label for="f-${id}">${label}</label><select class="in" id="f-${id}" name="${id}">${opties(lijst, nu)}</select></div>`;
const schakelaar = (id, label, aan) => `<label class="schak"><span>${label}</span><input type="checkbox" name="${id}" ${aan ? 'checked' : ''}></label>`;
function leesBedrag(t, leeg) {
  if (!String(t).trim() && leeg) return null;
  const c = R.centen(t);
  if (c === null) throw new Error('Vul een bedrag in, bijvoorbeeld 7 of 12,50.');
  return c;
}
