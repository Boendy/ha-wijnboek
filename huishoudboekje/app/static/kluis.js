// Versleuteling van familieboekjes. Alles gebeurt in de browser; de geheime code, de herstelcode en de sleutel
// gaan nooit naar de server.
//
// - Eén willekeurige boekjessleutel (AES-GCM, 256 bits) versleutelt elke post en elk potje.
// - Die sleutel ligt twee keer ingepakt op de server: met de geheime code en met de herstelcode (PBKDF2-SHA-256).
// - Boekje, soort en id horen bij de versleuteling, zodat gegevens niet ongemerkt verwisseld kunnen worden.
(function (root) {
  'use strict';
  const RONDES = 600000, BLOK = 256;
  const c = root.crypto, tekst = new TextEncoder();
  const willekeurig = n => c.getRandomValues(new Uint8Array(n));
  const naar64 = b => btoa(Array.from(b, x => String.fromCharCode(x)).join(''));
  const van64 = s => Uint8Array.from(atob(s), x => x.charCodeAt(0));

  async function pakIn(sleutel, bytes, context) { // geeft base64 van iv + versleutelde tekst
    const iv = willekeurig(12);
    const uit = new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: tekst.encode(context) }, sleutel, bytes));
    const alles = new Uint8Array(12 + uit.length);
    alles.set(iv); alles.set(uit, 12);
    return naar64(alles);
  }
  async function pakUit(sleutel, s, context) {
    const b = van64(s);
    return new Uint8Array(await c.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: tekst.encode(context) }, sleutel, b.slice(12)));
  }

  const net = code => code.normalize('NFKC').trim();
  const netHerstel = code => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function uitCode(code, zout) {
    const basis = await c.subtle.importKey('raw', tekst.encode(code), 'PBKDF2', false, ['deriveKey']);
    return c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: van64(zout), iterations: RONDES }, basis,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const alsSleutel = ruw => c.subtle.importKey('raw', ruw, 'AES-GCM', false, ['encrypt', 'decrypt']); // niet uit te lezen

  const FOUT = 'Deze code klopt niet.';
  async function ruweSleutel(huis, kluis, code, herstel) {
    const soort = herstel ? 'herstel' : 'code';
    try {
      return await pakUit(await uitCode(herstel ? netHerstel(code) : net(code), kluis[soort + 'Zout']), kluis[soort + 'Sleutel'], `${huis}|${soort}`);
    } catch { throw new Error(FOUT); }
  }
  async function verpak(huis, ruw, code, soort) {
    const zout = naar64(willekeurig(16));
    return { [soort + 'Zout']: zout, [soort + 'Sleutel']: await pakIn(await uitCode(code, zout), ruw, `${huis}|${soort}`) };
  }

  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 tekens, zonder I, O, 0 en 1
  const MEDE = 'bdfghjklmnprstvz', KLINK = 'aeio';
  const Kluis = {
    // Uitspreekbare code van 60 bits, bijvoorbeeld bako-timo-resa-lofi-nado
    voorstel: () => Array.from({ length: 5 }, () => Array.from(willekeurig(2), b => MEDE[b & 15] + KLINK[(b >> 4) & 3]).join('')).join('-'),
    herstelcode: () => Array.from(willekeurig(24), b => LETTERS[b & 31]).join('').match(/.{4}/g).join('-'),
    controleerCode(code) {
      const s = net(code);
      if (s.length < 12 || new Set(s.toLowerCase()).size < 6) throw new Error('Kies een code van minstens 12 tekens die niemand kan raden.');
    },
    async maak(huis, code, herstel) {
      Kluis.controleerCode(code);
      const ruw = willekeurig(32);
      const [a, b] = await Promise.all([verpak(huis, ruw, net(code), 'code'), verpak(huis, ruw, netHerstel(herstel), 'herstel')]);
      return { kluis: { ...a, ...b }, sleutel: await alsSleutel(ruw) };
    },
    open: async (huis, kluis, code, herstel = false) => alsSleutel(await ruweSleutel(huis, kluis, code, herstel)),
    // Nieuwe geheime code; de gegevens en de herstelcode blijven gelijk
    async wijzigCode(huis, kluis, bewijs, herstel, nieuw) {
      Kluis.controleerCode(nieuw);
      const ruw = await ruweSleutel(huis, kluis, bewijs, herstel);
      const { herstelZout, herstelSleutel } = kluis;
      return { kluis: { herstelZout, herstelSleutel, ...await verpak(huis, ruw, net(nieuw), 'code') }, sleutel: await alsSleutel(ruw) };
    },
    async versleutel(sleutel, huis, soort, id, item) {
      let b = tekst.encode(JSON.stringify(item));
      const vol = new Uint8Array(Math.ceil(b.length / BLOK) * BLOK).fill(32); // spaties: de lengte verraadt niets over de inhoud
      vol.set(b);
      return pakIn(sleutel, vol, `${huis}|${soort}|${id}`);
    },
    ontsleutel: async (sleutel, huis, soort, id, s) => JSON.parse(new TextDecoder().decode(await pakUit(sleutel, s, `${huis}|${soort}|${id}`))),
  };

  // Onthouden op dit apparaat: de browser bewaart de sleutel, maar geeft hem aan niemand meer prijs
  function db(modus, werk) {
    return new Promise((ok, fout) => {
      const o = indexedDB.open('huishoudboekje', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('sleutels');
      o.onerror = () => fout(o.error);
      o.onsuccess = () => {
        const t = o.result.transaction('sleutels', modus), v = werk(t.objectStore('sleutels'));
        t.oncomplete = () => { o.result.close(); ok(v.result); };
        t.onerror = t.onabort = () => { o.result.close(); fout(t.error); };
      };
    });
  }
  Kluis.onthoud = (van, sleutel) => db('readwrite', s => s.put(sleutel, van));
  Kluis.haal = van => db('readonly', s => s.get(van)).catch(() => null);
  Kluis.vergeet = () => db('readwrite', s => s.clear()).catch(() => {});

  if (typeof module !== 'undefined') module.exports = Kluis; else root.Kluis = Kluis;
})(globalThis);
