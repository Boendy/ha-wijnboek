// Back-up: versleuteld naar Telegram en terugzetten. Het wachtwoord blijft in deze browser en wordt nergens bewaard.
'use strict';
const ITER = 600000, MINLENGTE = 12;
const OAEP = { name: 'RSA-OAEP', hash: 'SHA-256' };
const naarB64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const vanB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const moment = t => new Date(t * 1000).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });

function subtle() {
  if (!window.crypto || !crypto.subtle) throw new Error('Dit kan alleen via het beveiligde adres van de app, dat begint met https.');
  return crypto.subtle;
}
async function wachtwoordSleutel(ww, zout, iter) {
  const ruw = await subtle().importKey('raw', new TextEncoder().encode(ww.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: zout, iterations: iter }, ruw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// Een nieuw slot: de server krijgt de publieke helft, en de geheime helft alleen ingepakt met het wachtwoord
async function maakSlot(ww) {
  const zout = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const paar = await subtle().generateKey({ ...OAEP, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  const prive = await subtle().encrypt({ name: 'AES-GCM', iv }, await wachtwoordSleutel(ww, zout, ITER), await subtle().exportKey('pkcs8', paar.privateKey));
  return { publiek: naarB64(await subtle().exportKey('spki', paar.publicKey)), zout: naarB64(zout), iv: naarB64(iv), prive: naarB64(prive), iter: ITER };
}
async function openKopie(tekst, ww) {
  let b, ingepakt;
  subtle();
  try {
    b = JSON.parse(tekst);
    if (b.app !== 'BCS' || !(b.iter >= ITER && b.iter <= 5000000)) throw 0;
    ingepakt = Object.fromEntries(['zout', 'iv', 'prive', 'sleutel', 'iv2', 'data'].map(v => [v, vanB64(b[v])]));
  } catch { throw new Error('Dit is geen back-up van BCS.'); }
  let ruw;
  try { ruw = await subtle().decrypt({ name: 'AES-GCM', iv: ingepakt.iv }, await wachtwoordSleutel(ww, ingepakt.zout, b.iter), ingepakt.prive); }
  catch { throw new Error('Dit wachtwoord past niet bij deze back-up.'); }
  try {
    const prive = await subtle().importKey('pkcs8', ruw, OAEP, false, ['decrypt']);
    const sleutel = await subtle().importKey('raw', await subtle().decrypt(OAEP, prive, ingepakt.sleutel), 'AES-GCM', false, ['decrypt']);
    return naarB64(await subtle().decrypt({ name: 'AES-GCM', iv: ingepakt.iv2 }, sleutel, ingepakt.data));
  } catch { throw new Error('Deze back-up is beschadigd.'); }
}

const kopieTekst = () => !D.kopie.aan ? 'Nog niet naar Telegram' : D.kopie.fout ? 'Versturen naar Telegram is mislukt' : D.kopie.laatst ? `Laatst naar Telegram: ${moment(D.kopie.laatst)}` : 'Nog niet verstuurd';
let kopieLijst = [];
SCHERM.kopie = () => {
  const k = D.kopie, soort = b => b.startsWith('dag') ? 'Dagelijkse kopie' : b.startsWith('voor') ? 'Vlak voor het terugzetten' : 'Vlak voor een update';
  return `<button class="knopt" data-a="tab" data-v="meer">‹ Meer</button><div class="kop"><h1>Back-up</h1></div>
  <div class="gkop"><span>Naar Telegram</span></div>${!k.kan ? '<p class="uitleg">Er is geen Telegram ingesteld in Home Assistant.</p>' : !k.aan ? `<p class="uitleg">De app stuurt zelf een back-up naar Telegram. Die zit op slot met een wachtwoord dat jij kiest. Zonder dat wachtwoord kan niemand hem openen.</p><button class="knop" data-a="kopiewachtwoord">Wachtwoord kiezen</button>`
    : `<div class="kaart"><div class="rij"><span class="n">${k.fout ? `<span style="color:var(--fout)">${esc(k.fout)}</span>` : 'Staat aan'}<small>${k.laatst ? `Laatst verstuurd: ${moment(k.laatst)}` : 'Nog niets verstuurd'}</small></span></div>
    <button class="rij" data-a="kopiehoe"><span class="n">Hoe vaak<small>Alleen als er iets veranderd is</small></span><span class="lab">${k.hoe === 'week' ? 'Elke week' : 'Elke dag'}</span><span class="pijl">›</span></button>
    <button class="rij" data-a="kopienu"><span class="n">Nu een back-up sturen</span><span class="pijl">›</span></button>
    <button class="rij" data-a="kopiewachtwoord"><span class="n">Ander wachtwoord<small>Ingesteld door ${esc(k.wie)}</small></span><span class="pijl">›</span></button></div>`}
  <div class="gkop"><span>Terugzetten</span></div><div class="kaart"><button class="rij" data-a="kopiebestand"><span class="n">Uit een bestand<small>Een back-up uit Telegram</small></span><span class="pijl">›</span></button>
    ${kopieLijst.map(x => `<button class="rij" data-a="kopieterug" data-v="${esc(x.bestand)}"><span class="n">${moment(x.t)}<small>${soort(x.bestand)}</small></span><span class="pijl">›</span></button>`).join('')}</div>`;
};
ACTIE.kopie = () => doe(async () => { kopieLijst = await api('kopieen'); S.tab = 'kopie'; scrollTo(0, 0); });
const geheim = (id, label, soort) => `<div class="f"><label for="f-${id}">${label}</label><input class="in" type="password" id="f-${id}" name="${id}" autocomplete="${soort}" autocapitalize="off" maxlength="200"></div>`;
ACTIE.kopiewachtwoord = () => {
  const f = toon(`${kop('Wachtwoord kiezen')}<p class="uitleg">Minstens ${MINLENGTE} tekens, bijvoorbeeld vier losse woorden. De app bewaart het nergens. <b>Ben je het kwijt, dan is de back-up niet meer te openen.</b> Zet het dus ook in je wachtwoordkluis.</p>
    ${D.kopie.aan ? '<p class="uitleg">Back-ups die al in Telegram staan, houden hun oude wachtwoord.</p>' : ''}${geheim('een', 'Wachtwoord', 'new-password')}${geheim('twee', 'Nog een keer', 'new-password')}
    ${seg('hoe', 'Hoe vaak sturen?', [['dag', 'Elke dag'], ['week', 'Elke week']], D.kopie.hoe || 'dag')}${FOUT}<button class="knop">Opslaan en back-up sturen</button>`, async () => {
    if (f.een.value.length < MINLENGTE) throw new Error(`Neem een wachtwoord van minstens ${MINLENGTE} tekens.`);
    if (f.een.value !== f.twee.value) throw new Error('De wachtwoorden zijn niet hetzelfde.');
    try { await api('kopie', 'POST', { ...await maakSlot(f.een.value), hoe: f.hoe.value }); } finally { await laad(); teken(); }
    toast('De back-up staat in Telegram.');
  });
};
ACTIE.kopiehoe = () => doe(async () => { await api('kopie/hoe', 'POST', { hoe: D.kopie.hoe === 'week' ? 'dag' : 'week' }); await laad(); });
ACTIE.kopienu = () => doe(async () => { toast('Bezig met versturen.'); try { await api('kopie/nu', 'POST', {}); } finally { await laad(); } toast('De back-up staat in Telegram.'); });
// Laat eerst zien wat erin zit; pas na een tweede tik wordt er iets veranderd
async function terugBlad(bron) {
  const t = await api('terugzetten', 'POST', { ...bron, proef: true });
  toon(`${kop('Terugzetten')}<p class="uitleg">In deze back-up:</p><div class="kaart"><div class="rij"><span class="n">Klanten</span><span class="lab">${t.klanten} (nu ${D.klanten.length})</span></div><div class="rij"><span class="n">Gedane beurten</span><span class="lab">${t.gedaan} (nu ${D.beurten.filter(b => b.status === 'gedaan').length})</span></div>
    <div class="rij"><span class="n">Laatste wijziging</span><span class="lab">${t.laatst ? moment(t.laatst) : 'Geen'}</span></div></div>
    <p class="uitleg">Alles in de app wordt weer zoals in deze back-up. Wat daarna is ingevuld gaat weg. De app bewaart eerst een kopie van hoe het nu is, dus je kunt nog terug.</p>${FOUT}<button class="knop">Terugzetten</button>`, async () => {
    await api('terugzetten', 'POST', { ...bron, proef: false });
    await laad();
    kopieLijst = await api('kopieen');
    toast('De back-up is teruggezet.');
  });
}
ACTIE.kopieterug = bestand => doe(() => terugBlad({ bestand }));
ACTIE.kopiebestand = () => {
  const f = toon(`${kop('Uit een bestand')}<p class="uitleg">Bewaar het bestand uit Telegram eerst op je telefoon, bij Bestanden. Kies het daarna hier.</p><div class="f"><label for="f-best">Bestand</label><input class="in" type="file" id="f-best" name="best"></div>${geheim('een', 'Wachtwoord van de back-up', 'current-password')}${FOUT}<button class="knop">Openen</button>`, async () => {
    if (!f.best.files[0]) throw new Error('Kies eerst het bestand.');
    if (!f.een.value) throw new Error('Vul het wachtwoord in.');
    await terugBlad({ data: await openKopie(await f.best.files[0].text(), f.een.value) });
    return 'open';
  });
};
