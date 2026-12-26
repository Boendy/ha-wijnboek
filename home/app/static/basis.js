// Gereedschap dat elk scherm gebruikt: gegevens ophalen, formulieren en opmaak.
'use strict';
const $ = s => document.querySelector(s);
const MND = 'januari februari maart april mei juni juli augustus september oktober november december'.split(' ');
const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const lijn = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICOON = {
  overzicht: lijn('<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>'),
  agenda: lijn('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'),
  taken: lijn('<path d="M4 6l2 2 3-4M4 16l2 2 3-4M12 7h8M12 17h8"/>'),
  meer: lijn('<path d="M4 7h16M4 12h16M4 17h16"/>'), plus: lijn('<path d="M12 5v14M5 12h14"/>'),
  zoek: lijn('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'), omlaag: lijn('<path d="M6 9l6 6 6-6"/>'),
  links: lijn('<path d="M15 5l-7 7 7 7"/>'), rechts: lijn('<path d="M9 5l7 7-7 7"/>'),
  zon: lijn('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'),
  maan: lijn('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>'),
};
// iOS biedt bij elk <input> met tekst "Vul contact automatisch in" aan en negeert autocomplete="off".
// Een bewerkbaar tekstvak is voor iOS geen invulveld. Dit element gedraagt zich verder als een <input>: f.titel.value, focus(), oninput.
class Tekstvak extends HTMLElement {
  static formAssociated = true;
  #binnen = this.attachInternals();
  #klaar = false;
  connectedCallback() {
    if (this.#klaar) return;
    this.#klaar = true;
    this.contentEditable = 'true';
    try { this.contentEditable = 'plaintext-only'; } catch { /* oude browser: dan gewoon bewerkbaar */ }
    this.tabIndex = 0;
    this.setAttribute('role', 'textbox');
    this.setAttribute('autocorrect', 'off');
    this.spellcheck = false;
    const plek = this.getAttribute('placeholder');
    if (plek) this.setAttribute('aria-placeholder', plek);
    const label = this.#binnen.labels[0];
    if (label && !this.hasAttribute('aria-label')) this.setAttribute('aria-label', label.textContent);
    this.addEventListener('click', e => { if (e.target === this && document.activeElement !== this) this.focus(); }); // tik op het label
    this.addEventListener('input', e => { if (!e.isComposing) this.#netjes(); });
    this.addEventListener('paste', e => { // alleen platte tekst, op één regel
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain').trim().replace(/\s*[\r\n]+\s*/g, ' '));
    });
    this.addEventListener('compositionend', () => this.#netjes());
    this.addEventListener('blur', () => { this.scrollLeft = 0; });
    this.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (this.getAttribute('name')) this.#binnen.form?.requestSubmit();
    });
    this.value = this.getAttribute('value') || '';
  }
  get value() { return this.textContent.replace(/\u00a0/g, ' ').replace(/[\r\n]+/g, ' ').replace(/^ $/, '').slice(0, this.#max); }
  set value(v) { this.textContent = v; this.#leeg(); }
  get #max() { return +this.getAttribute('maxlength') || Infinity; }
  #leeg() { this.classList.toggle('leeg', !this.textContent); this.#binnen.setFormValue(this.value); }
  #netjes() {
    const t = this.textContent;
    if (this.children.length || /[\r\n]/.test(t) || t.length > this.#max) { // geplakte regels, opmaak of te lang
      this.textContent = this.value;
      getSelection().selectAllChildren(this);
      getSelection().collapseToEnd();
    }
    this.#leeg();
  }
}
customElements.define('tekst-vak', Tekstvak);

let D = null;
const S = { tab: 'overzicht', week: 0, doel: null, van: null }; // wat er op het scherm staat
const SCHERM = {}; // tab -> functie die html geeft
const ACTIE = {};  // data-a -> functie(waarde, knop)

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const aantal = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;
const klein = s => s.charAt(0).toLowerCase() + s.slice(1);
const groot = s => s.charAt(0).toUpperCase() + s.slice(1);
// Datums zijn tekst (2027-01-15). Rekenen gaat in UTC, zodat zomertijd niets verschuift.
const utc = d => new Date(d + 'T00:00:00Z');
const erbij = (d, n) => new Date(utc(d).getTime() + n * 864e5).toISOString().slice(0, 10);
const dagen = d => Math.round((utc(d) - utc(D.vandaag)) / 864e5); // van vandaag tot d
const dagVan = d => DAGEN[utc(d).getUTCDay()];
const lang = d => `${utc(d).getUTCDate()} ${MND[utc(d).getUTCMonth()]}`;
const kort = d => `${dagVan(d).slice(0, 2)} ${utc(d).getUTCDate()} ${utc(d).getUTCMonth() === 2 ? 'mrt' : MND[utc(d).getUTCMonth()].slice(0, 3)}`;
const metDag = d => `${dagVan(d)} ${lang(d)}`;
const maandagVan = d => erbij(d, -((utc(d).getUTCDay() + 6) % 7));
const zeg = d => ({ '-1': 'gisteren', 0: 'vandaag', 1: 'morgen' })[dagen(d)] || (dagen(d) > 0 && dagen(d) < 7 ? dagVan(d) : kort(d));
const over = d => ({ 0: 'Vandaag', 1: 'Morgen' })[dagen(d)] || `Over ${dagen(d)} dagen`;

const ik = () => D.personen.find(p => p.id === D.wie);
const anderen = () => D.personen.filter(p => p.id !== D.wie);
const ikEerst = () => [ik(), ...anderen()]; // ieder ziet zichzelf vooraan
const naamVan = id => (D.personen.find(p => p.id === id) || { naam: 'Wie kan' }).naam;
const ref = a => `${a.agenda}\n${a.id}`;
const refLijst = a => [a.agenda, a.id];
const afspraak = r => { // eerst wat home bijhoudt, dan een week van verder weg of iets uit het zoeken
  for (const lijst of [D.afspraken, ...[...VER.values()].map(w => w.lijst), gevonden]) { const a = lijst.find(x => ref(x) === r); if (a) return a; }
};
const taak = id => D.taken.find(t => t.id === id);
const takenBij = a => D.taken.filter(t => t.afspraak && t.afspraak.join('\n') === ref(a));
const kopVan = titel => titel.split('|')[0].trim();
const detailVan = titel => titel.split('|').slice(1).join('|').trim();
const schooltijd = a => a.tijd === '08:00' && !a.van; // zo zet het gezin iets op een schooldag, het is geen echte tijd
const uur = a => a.tijd && !schooltijd(a) ? a.tijd : '';
const GRIJS = '#66717f'; // van niemand in het bijzonder
function kleuren(a) { // eerst de kinderen, dan de groten
  const t = a.home && taak(a.home), van = D.personen.find(p => p.id === (a.van || (t && t.wie)));
  if (van) return [van.kleur || GRIJS];
  const uit = [...D.kinderen.filter(k => a.wie.includes(k.naam)), ...D.personen.filter(p => (a.groot || []).includes(p.naam))].map(x => x.kleur || GRIJS);
  return uit.length ? uit : [GRIJS];
}
const lagen = ks => ks.length === 1 ? ks[0] : `linear-gradient(${ks.map((k, i) => `${k} ${i * 100 / ks.length}% ${(i + 1) * 100 / ks.length}%`).join(',')})`; // meer mensen: laagjes onder elkaar
const inkt = k => { const [r, g, b] = [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16)); return r * 299 + g * 587 + b * 114 > 150000 ? '#132238' : '#fff'; };
const bol = a => { const ks = kleuren(a); return `<i class="bol ${ks.length > 1 ? 'lagen' : ''}" style="background:${esc(lagen(ks))}"></i>`; };

async function api(pad, body) {
  let r;
  try {
    r = await fetch('api/' + pad, { redirect: 'manual', signal: AbortSignal.timeout(pad === 'alles' ? 10000 : 45000), ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  } catch (e) { throw Object.assign(new Error(e.name === 'TimeoutError' && body ? 'Geen antwoord gekregen. Kijk straks of het is opgeslagen.' : 'Geen verbinding. Er is niets opgeslagen.'), { code: 0 }); }
  if (r.type === 'opaqueredirect') throw Object.assign(new Error('Je login is verlopen. Sluit home en open het opnieuw.'), { code: 401 });
  if (r.status >= 500) throw Object.assign(new Error('home is nu niet bereikbaar. Probeer het zo nog eens.'), { code: 0 });
  const uit = await r.json().catch(() => ({ fout: 'De app gaf geen goed antwoord. Laad de pagina opnieuw.' }));
  if (!r.ok || uit.fout) throw Object.assign(new Error(uit.fout || 'Er ging iets mis.'), { code: r.status });
  return uit;
}
let haaltAlles = null;
const laad = () => haaltAlles ||= haalAlles().finally(() => { haaltAlles = null; });
async function haalAlles() {
  let nieuw;
  try {
    await verstuurWachtrij();
    nieuw = await api('alles');
  } catch (e) {
    if (e.code === 401) opnieuwInloggen();
    if (e.code === 403) { D = null; await Lokaal.wis(); $('#scherm').innerHTML = `<p class="leeg">${esc(e.message)}</p>`; $('#nav').innerHTML = ''; }
    zonder = !e.code;
    throw e;
  }
  zonder = false;
  stand = Date.now();
  if (document.documentElement.dataset.app !== nieuw.app && !blad.open && nogNiet(nieuw.app)) { location.reload(); return; } // er is een update geweest
  D = nieuw;
  await bewaarStand();
}
function nogNiet(versie) { // één keer herladen per versie, anders blijft het rondgaan als de oude pagina terugkomt
  try {
    if (sessionStorage.getItem('herladen') === versie) return false;
    sessionStorage.setItem('herladen', versie);
    return true;
  } catch { return false; }
}
// Is het opslaan gelukt maar het ophalen daarna niet, dan is de actie zelf wel goed gegaan.
async function stuur(pad, body = {}) { const uit = await api(pad, body); await laad().catch(e => { if (e.code) throw e; }); return uit; }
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
const kop = (t, sluit = 'Annuleer', rechts = '<span></span>') => `<div class="kop"><button type="button" class="knopt" data-a="sluit">${sluit}</button><b>${t}</b>${rechts}</div>`;
const FOUT = '<div class="fout" role="alert"></div>';
const opties = (lijst, nu) => lijst.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(nu) ? 'selected' : ''}>${esc(n)}</option>`).join('');
const seg = (id, label, lijst, nu) => `<div class="f"><span class="l">${label}</span><div class="seg" role="radiogroup" aria-label="${label}">${lijst.map(([v, n]) => `<label><input type="radio" name="${id}" value="${v}" ${String(v) === String(nu) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></div>`;
const invoer = (id, label, waarde = '', extra = '') => `<div class="f"><label for="f-${id}">${label}</label>${/type="(date|time)"/.test(extra) ? `<input class="in" id="f-${id}" name="${id}" autocomplete="off" value="${esc(waarde ?? '')}" ${extra}>` : `<tekst-vak class="in" id="f-${id}" name="${id}" value="${esc(waarde ?? '')}" ${extra}></tekst-vak>`}</div>`;
const keuzelijst = (id, label, lijst, nu) => `<div class="f"><label for="f-${id}">${label}</label><select class="in" id="f-${id}" name="${id}">${opties(lijst, nu)}</select></div>`;
const schakelaar = (id, label, aan) => `<label class="schak"><span>${label}</span><input type="checkbox" name="${id}" ${aan ? 'checked' : ''}></label>`;
