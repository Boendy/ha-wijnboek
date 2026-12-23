// Alle rekenregels van het huishoudboekje, zonder schermen. Bedragen zijn centen, datums 'JJJJ-MM-DD'.
(function (root) {
  'use strict';
  const PER = { maand: 1, kwartaal: 3, jaar: 12 };
  const perMaand = p => p.bedrag / PER[p.freq];
  const som = (posten, f = perMaand) => posten.reduce((t, p) => t + f(p), 0);
  const groep = cat => ({ Inkomen: 'inkomen', Sparen: 'sparen', Jaarlasten: 'jaarlasten' })[cat] || 'vast';

  function totalen(posten) {
    const t = { inkomen: 0, vast: 0, jaarlasten: 0, sparen: 0 };
    for (const p of posten) t[groep(p.categorie)] += perMaand(p);
    t.over = t.inkomen - t.vast - t.jaarlasten - t.sparen;
    return t;
  }

  // '1.234,56', '45', '45,5' en '45.50' naar centen; null als het geen bedrag is
  function leesBedrag(s) {
    s = String(s).replace(/[€\s]/g, '');
    if (s.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d{0,2})?$/.test(s) ? Math.round(parseFloat(s) * 100) : null;
  }

  const utc = d => { const [j, m, g] = d.split('-').map(Number); return Date.UTC(j, m - 1, g); };
  const dagen = (van, tot) => Math.round((utc(tot) - utc(van)) / 864e5);

  // Laatste dag om op te zeggen. Zelfde regel als opzeg_voor() in server.py.
  function opzegVoor(c) {
    if (!c || !c.eind) return null;
    const [j, m, d] = c.eind.split('-').map(Number);
    const n = j * 12 + m - 1 - c.opzeg, jaar = Math.floor(n / 12), maand = n % 12;
    const laatste = new Date(Date.UTC(jaar, maand + 1, 0)).getUTCDate();
    return `${jaar}-${String(maand + 1).padStart(2, '0')}-${String(Math.min(d, laatste)).padStart(2, '0')}`;
  }

  // status: open (geen einddatum), voorbij, telaat (opzegdatum gemist), let (binnen 30 dagen), rustig
  function contractStatus(c, vandaag) {
    if (!c.eind) return { status: 'open' };
    const voor = opzegVoor(c), nog = dagen(vandaag, voor);
    const deel = c.start ? Math.min(1, Math.max(0, dagen(c.start, vandaag) / dagen(c.start, c.eind))) : null;
    const status = c.eind < vandaag ? 'voorbij' : nog < 0 ? 'telaat' : nog <= 30 ? 'let' : 'rustig';
    return { status, voor, nog, deel };
  }

  // Hoeveel er van een kwartaal- of jaarpost nu gespaard hoort te zijn. In de betaalmaand is dat het hele bedrag.
  function gespaard(p, vandaag) {
    if (p.freq === 'maand' || !p.maand) return null;
    const n = PER[p.freq], nu = Number(vandaag.slice(5, 7));
    const verstreken = ((nu - p.maand) % n + n) % n || n;
    return { bedrag: p.bedrag * verstreken / n, overMaanden: (n - verstreken) % n };
  }

  function potje(pot, posten, vandaag) {
    const ps = pot.posten.map(id => posten.find(p => p.id === id)).filter(Boolean);
    const kosten = ps.filter(p => groep(p.categorie) !== 'sparen'), inleg = ps.filter(p => groep(p.categorie) === 'sparen');
    const metMaand = kosten.map(p => ({ p, g: gespaard(p, vandaag) }));
    const bekend = metMaand.filter(x => x.g);
    return {
      posten: ps, nodig: som(kosten), inleg: som(inleg), heeftInleg: inleg.length > 0,
      hoort: bekend.length ? bekend.reduce((t, x) => t + x.g.bedrag, 0) : null,
      zonderMaand: metMaand.filter(x => !x.g && x.p.freq !== 'maand').map(x => x.p),
      eerst: bekend.slice().sort((a, b) => a.g.overMaanden - b.g.overMaanden)[0] || null,
    };
  }

  const HINTS = [
    ['Verzekeringen', /verzeker|dela|uitvaart|polis|interpolis|anwb/], ['Abonnementen', /netflix|spotify|disney|videoland|ziggo|kpn|odido|internet|icloud|claude|loterij|premium/],
    ['Telefoon', /telefoon|mobiel|sim/], ['Wonen', /hypotheek|huur|energie|gas|water|stroom/], ['Auto', /auto|wegenbelasting|parkeer|tesla/],
    ['Sport', /sport|gym|fitness/], ['Boodschappen', /boodschap/], ['Inkomen', /salaris|toeslag|kinderbijslag|teruggaaf|kindgebonden/], ['Sparen', /spaar|sparen/],
  ];
  const raadCategorie = naam => (HINTS.find(([, r]) => r.test(naam.toLowerCase())) || [null])[0];

  const api = { perMaand, som, groep, totalen, leesBedrag, dagen, opzegVoor, contractStatus, gespaard, potje, raadCategorie };
  if (typeof module !== 'undefined') module.exports = api; else root.Reken = api;
})(this);
