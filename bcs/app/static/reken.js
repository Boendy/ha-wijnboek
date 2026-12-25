// Rekenregels, zonder scherm of server, zodat ze los te testen zijn (tests/test_reken.js).
// Datums zijn teksten (2026-12-15), bedragen hele centen, dagen 1 (maandag) t/m 7.
'use strict';
(function (wortel) {
  const ANKER = '2026-01-12'; // maandag van week 1 in ronde 0. Verander dit nooit: klanten en beurten verwijzen naar rondenummers.
  const DAG = 86400000;
  const ms = d => Date.parse(d + 'T00:00:00Z');
  const plus = (d, n) => new Date(ms(d) + n * DAG).toISOString().slice(0, 10);
  const verschil = (a, b) => Math.round((ms(b) - ms(a)) / DAG);
  const datumVan = (ronde, week, dag = 1) => plus(ANKER, ronde * 28 + (week - 1) * 7 + dag - 1);
  function plaats(d) { // waar valt een datum in de ronde
    const n = verschil(ANKER, d), ronde = Math.floor(n / 28), rest = n - ronde * 28;
    return { ronde, week: Math.floor(rest / 7) + 1, dag: rest % 7 + 1 };
  }
  const beurtId = (klant, ronde) => `${klant.id}-r${ronde}`;
  // null: nog niet bekend. De app gokt nooit een bedrag.
  const prijs = (k, binnen = k.binnen === 'altijd') => binnen ? k.binnenTarief : k.tarief;
  const aanDeBeurt = (k, ronde) => ronde >= k.start && (ronde - k.start) % (k.ritme / 4) === 0;
  const loopt = (k, op) => k.status === 'actief' || (k.status === 'hold' && !!k.pauzeOk && !!k.pauzeTot && op >= k.pauzeTot); // na een pauze pas weer als de nieuwe afspraak gemaakt is;

  // Pauzes die binnen twee weken aflopen, of al voorbij zijn, zonder nieuwe afspraak
  const pauzeBijna = (klanten, vandaag) => klanten.filter(k => k.status === 'hold' && k.pauzeTot && !k.pauzeOk && plus(k.pauzeTot, -14) <= vandaag).sort((a, b) => a.pauzeTot.localeCompare(b.pauzeTot));
  // Eerste vaste beurt vanaf een datum
  function naPauze(k, vanaf) {
    let r = Math.max(k.start, plaats(vanaf).ronde);
    while (!aanDeBeurt(k, r) || datumVan(r, k.week, k.dag) < vanaf) r++;
    return { ronde: r, op: datumVan(r, k.week, k.dag) };
  }

  // Alle beurten van en met 'van' t/m 'tot'. Wat vastligt (gedaan, verplaatst, overgeslagen, extra beurt) komt uit D.beurten,
  // de rest volgt uit het vaste schema van de klant.
  function beurten(D, van, tot) {
    const klant = new Map(D.klanten.map(k => [k.id, k])), vast = new Set(D.beurten.map(b => b.id)), uit = [];
    for (const b of D.beurten) {
      const k = klant.get(b.klant);
      if (!k || b.op < van || b.op > tot || (b.status === 'gepland' && !loopt(k, b.op))) continue;
      uit.push({ ...b, k, vast: b, bedrag: b.bedrag === null ? prijs(k, b.binnen) : b.bedrag });
    }
    for (const k of D.klanten) for (let r = Math.max(plaats(van).ronde, k.start); r <= plaats(tot).ronde; r++) {
      const op = datumVan(r, k.week, k.dag), id = beurtId(k, r);
      if (op < van || op > tot || !aanDeBeurt(k, r) || !loopt(k, op) || vast.has(id)) continue;
      uit.push({ id, klant: k.id, k, vast: null, ronde: r, op, status: 'gepland', bedrag: prijs(k), binnen: k.binnen === 'altijd', betaal: k.betaal, betaald: null, notitie: '' });
    }
    return uit.sort(volgorde);
  }
  const nummer = k => parseInt(k.huisnr, 10) || 0;
  const klantVolgorde = (a, b) => (a.tijd || '99').localeCompare(b.tijd || '99') || a.plek - b.plek || a.straat.localeCompare(b.straat) || nummer(a) - nummer(b);
  const volgorde = (a, b) => a.op.localeCompare(b.op) || klantVolgorde(a.k, b.k);
  // Klanten van eens per 8 of 12 weken die deze ronde niet hoeven, met de datum waarop ze wel komen
  const rust = (D, ronde, week) => D.klanten.filter(k => k.week === week && k.ritme > 4 && ronde > k.start - k.ritme / 4 && !aanDeBeurt(k, ronde) && loopt(k, datumVan(ronde, week, k.dag)))
    .map(k => { let r = ronde; while (!aanDeBeurt(k, r)) r++; return { k, op: datumVan(ronde, week, k.dag), weer: datumVan(r, week, k.dag) }; }).sort(volgorde);

  // Wat er nog ontbreekt of nagekeken moet worden, per soort
  function todo(D) {
    const mee = D.klanten.filter(k => k.status !== 'gestopt').sort((a, b) => a.week - b.week || a.dag - b.dag || klantVolgorde(a, b)), nu = mee.filter(k => k.status === 'actief');
    const echt = mee.some(k => !k.voorbeeld);
    return {
      vraag: mee.filter(k => k.vraag), tarief: nu.filter(k => k.tarief === null && k.binnen !== 'altijd'), binnen: nu.filter(k => k.binnen === 'altijd' && k.binnenTarief === null),
      betaal: nu.filter(k => !k.betaal), straat: D.straten.filter(s => mee.some(k => k.straat === s.id) && (s.vraag || !s.straat || !s.plaats)),
      week: echt ? [1, 2, 3, 4].filter(w => !mee.some(k => k.week === w) && !D.antwoorden.some(a => a.id === `geen-week-${w}`)) : [],
    };
  }

  const som = xs => xs.reduce((t, x) => t + x.bedrag, 0);
  // Gemist: gepland op een dag die voorbij is en nooit afgevinkt. Telt niet als inkomsten.
  function totaal(bs, vandaag) {
    const gedaan = bs.filter(b => b.status === 'gedaan'), straks = bs.filter(b => b.status === 'gepland' && b.op >= vandaag);
    const gemist = bs.filter(b => b.status === 'gepland' && b.op < vandaag);
    return { gedaan, straks, gemist, verdiend: som(gedaan), betaald: som(gedaan.filter(b => b.betaald)), open: som(gedaan.filter(b => !b.betaald)), verwacht: som(gedaan) + som(straks) };
  }
  const maandEind = m => { const [j, n] = m.split('-').map(Number); return new Date(Date.UTC(j, n, 0)).toISOString().slice(0, 10); };
  const maandPlus = (m, n) => { const [j, k] = m.split('-').map(Number); return new Date(Date.UTC(j, k - 1 + n, 1)).toISOString().slice(0, 7); };
  const jaar = (D, j) => beurten(D, j + '-01-01', j + '-12-31').filter(b => b.status === 'gedaan');
  const maand = (D, m) => beurten(D, m + '-01', maandEind(m));
  const ronde = (D, r) => beurten(D, datumVan(r, 1), datumVan(r, 4, 7));
  const openstaand = D => D.beurten.filter(b => b.status === 'gedaan' && !b.betaald).map(b => ({ ...b, k: D.klanten.find(k => k.id === b.klant) })).filter(b => b.k).sort((a, b) => a.op.localeCompare(b.op));

  // Gedaan: contant geld heb je meteen, Tikkie en bank staan open tot je ze afvinkt
  const alsGedaan = (b, vandaag) => { const op = b.op > vandaag ? vandaag : b.op; return kaal(b, { status: 'gedaan', op, van: b.op, betaald: b.betaal === 'contant' ? op : null }); };
  const kaal = (b, anders = {}) => ({ klant: b.klant, ronde: b.ronde, op: b.op, van: b.van || null, status: b.status, bedrag: b.bedrag, binnen: b.binnen, betaal: b.betaal, betaald: b.betaald, notitie: b.notitie, ...anders });
  // Terug naar gepland. null: de vaste regel kan weg, want de beurt staat dan gewoon weer volgens schema.
  function nietGedaan(b) {
    const op = b.van || b.op;
    return b.ronde !== null && op === datumVan(b.ronde, b.k.week, b.k.dag) ? null : kaal(b, { status: 'gepland', op, van: null, bedrag: null, betaald: null });
  }
  // Verplaatsen voor vast: week en dag van de klant veranderen. Blijft de beurt in dezelfde ronde, dan volgt hij vanzelf mee.
  // Later, over de grens van een ronde: de oude beurt vervalt en het schema begint in de nieuwe ronde.
  // Eerder, over de grens: in die ronde is al een beurt geweest, dus deze wordt een extra beurt en het schema gaat daarna door.
  // 'beurt' is de vaste regel voor de oude plek (null: weghalen, undefined: niets doen), 'los' een extra afspraak.
  function verplaatsVoorgoed(b, op) {
    const p = plaats(op), klant = { ...b.k, week: p.week, dag: p.dag }, weg = b.vast ? null : undefined;
    if (b.ronde === null) return { klant, beurt: undefined, los: undefined };
    if (p.ronde === b.ronde) return { klant, beurt: weg };
    if (p.ronde > b.ronde) return { klant: { ...klant, start: p.ronde }, beurt: kaal(b, { status: 'vervallen', bedrag: null }) };
    return { klant: { ...klant, start: Math.max(0, p.ronde + b.k.ritme / 4) }, beurt: weg, los: kaal(b, { ronde: null, op, status: 'gepland', bedrag: null }) };
  }
  // Vakantie: alles wat in die dagen gepland staat vervalt, of schuift zoveel hele weken op als de vakantie duurt
  function vakantie(D, van, tot, schuift) {
    const dagen = Math.ceil((verschil(van, tot) + 1) / 7) * 7;
    return beurten(D, van, tot).filter(b => b.status === 'gepland').map(b => ({ b, nieuw: schuift
      ? kaal(b, { op: plus(b.op, dagen), bedrag: b.vast ? b.vast.bedrag : null }) : kaal(b, { status: 'vervallen', bedrag: null, notitie: 'Vakantie' }) }));
  }
  // Eerste ronde waarin deze week en dag nog moet komen
  function eersteRonde(week, dag, vandaag) { const r = Math.max(0, plaats(vandaag).ronde); return datumVan(r, week, dag) >= vandaag ? r : r + 1; }
  function centen(t) {
    const s = String(t).trim().replace(/^€\s*/, '');
    if (!/^\d{1,5}([.,]\d{1,2})?$/.test(s)) return null;
    return Math.round(Number(s.replace(',', '.')) * 100);
  }
  // Bestand met klanten omzetten naar wat de app bewaart. Wie er al in staat (zelfde straat, huisnummer en etage) slaat hij over,
  // zodat je week voor week kunt inlezen. Wat niet in het bestand staat blijft open; 'vraag' is iets om na te kijken.
  function leesBestand(D, tekst, nieuwId, vandaag) {
    let b;
    try { b = JSON.parse(tekst); } catch { b = null; }
    if (!b || b.bcs !== 1 || !Array.isArray(b.straten) || !Array.isArray(b.klanten)) throw new Error('Dit is geen bestand met klanten voor BCS.');
    const straten = [], klanten = [], al = [], id = new Map(D.straten.map(s => [s.afk, s.id]));
    const sleutel = k => [k.straat, k.huisnr, k.etage || ''].join('|').toLowerCase(), bekend = new Set(D.klanten.filter(k => k.status !== 'gestopt').map(sleutel));
    for (const s of b.straten) if (!id.has(s.afk)) { id.set(s.afk, nieuwId()); straten.push({ id: id.get(s.afk), afk: s.afk, straat: s.straat || '', plaats: s.plaats || '', vraag: s.vraag || '' }); }
    b.klanten.forEach((x, i) => {
      if (!id.has(x.straat)) throw new Error(`Straat ${x.straat} staat niet in het bestand.`);
      const k = { etage: '', tarief: null, notitie: '', vraag: '', binnen: 'nooit', binnenTarief: null, betaal: '', ritme: 4, tijd: '', status: 'actief', pauzeTot: null, reden: '', extra: {}, ...x, straat: id.get(x.straat), id: nieuwId(), plek: (i + 1) * 10 };
      k.start = x.eerste ? plaats(x.eerste).ronde : eersteRonde(k.week, k.dag, vandaag);
      if (bekend.has(sleutel(k))) al.push(k); else { bekend.add(sleutel(k)); klanten.push(k); }
    });
    const werk = (b.werk || []).filter(w => !(D.werk || []).some(o => o.week === w.week && o.dag === w.dag && o.titel === w.titel)).map(w => ({ tekst: '', ...w, id: nieuwId() }));
    return { straten: straten.filter(s => klanten.some(k => k.straat === s.id)), klanten, al, werk };
  }
  const Reken = { vakantie, jaar, pauzeBijna, naPauze, leesBestand, todo, ANKER, plus, verschil, datumVan, plaats, beurtId, prijs, aanDeBeurt, loopt, beurten, klantVolgorde, rust, som, totaal, maand, maandPlus, maandEind, ronde, openstaand, alsGedaan, nietGedaan, kaal, verplaatsVoorgoed, eersteRonde, centen };
  if (typeof module !== 'undefined') module.exports = Reken; else wortel.Reken = Reken;
})(typeof window === 'undefined' ? null : window);
