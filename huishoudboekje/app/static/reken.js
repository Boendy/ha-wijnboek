// Alle rekenregels van het huishoudboekje, zonder schermen. Bedragen zijn centen, datums 'JJJJ-MM-DD'.
(function (root) {
  'use strict';
  const PER = { maand: 1, kwartaal: 3, jaar: 12 };
  const perMaand = p => p.bedrag / PER[p.freq];
  const som = (posten, f = perMaand) => posten.reduce((t, p) => t + f(p), 0);
  const groep = cat => ({ Inkomen: 'inkomen', Sparen: 'sparen', Jaarlasten: 'jaarlasten' })[cat] || 'vast';

  // Wat je per kwartaal of jaar betaalt is een jaarlast, in welke categorie het ook staat
  const soort = p => (groep(p.categorie) === 'vast' && p.freq !== 'maand' ? 'jaarlasten' : groep(p.categorie));
  function totalen(posten) {
    const t = { inkomen: 0, vast: 0, jaarlasten: 0, sparen: 0 };
    for (const p of posten) t[soort(p)] += perMaand(p);
    t.over = t.inkomen - t.vast - t.jaarlasten - t.sparen;
    return t;
  }

  // Hoeveel hele maanden je alle kosten (sparen niet) kunt betalen van spaargeld zonder bestemming, in centen. 'blijft' zijn de
  // inkomsten die wel doorgaan (id's), standaard geen. maanden is null als dat inkomen genoeg is voor alle kosten.
  function vooruit(vrij, posten, blijft = []) {
    const t = totalen(posten), kosten = t.vast + t.jaarlasten, inkomen = som(posten.filter(p => groep(p.categorie) === 'inkomen' && blijft.includes(p.id))), tekort = kosten - inkomen;
    return kosten >= 100 ? { kosten, inkomen, tekort, maanden: tekort < 1 ? null : Math.max(0, Math.floor(vrij / tekort + 1e-9)) } : null;
  }

  // Bedragen die een jaar of langer niet zijn aangepast of bevestigd, oudste eerst. Van vóór het veld 'nagekeken' weten we
  // de datum niet: die tellen vanaf de dag dat het erbij kwam. Sparen kies je zelf, dus daar vragen we niet naar.
  const nagekeken = p => p.nagekeken || '2026-12-26';
  function nakijken(posten, vandaag) {
    const grens = `${Number(vandaag.slice(0, 4)) - 1}${vandaag.slice(4)}`;
    return posten.filter(p => p.bedrag > 0 && groep(p.categorie) !== 'sparen' && nagekeken(p) <= grens).sort((a, b) => (nagekeken(a) < nagekeken(b) ? -1 : nagekeken(a) > nagekeken(b) ? 1 : 0));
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

  // Verlopen contract een jaar verder, of meer jaren als hij al langer voorbij is. 'jaar' zegt of de vorige periode ook een jaar was.
  function jaarErbij(c, vandaag) {
    const [j, m, d] = c.eind.split('-').map(Number), op = n => `${n}-${String(m).padStart(2, '0')}-${String(Math.min(d, new Date(Date.UTC(n, m, 0)).getUTCDate())).padStart(2, '0')}`;
    let n = j + 1;
    while (op(n) < vandaag) n++;
    const duur = c.start ? dagen(c.start, c.eind) : 0;
    return { start: op(n - 1), eind: op(n), jaar: duur >= 350 && duur <= 380 };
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

  // ---- potjes met inleg. Een gekoppeld potje bewaart het saldo op één dag (saldoOp); daarna komt er elke maand 'inleg' bij.
  // Posten per maand gaan er even hard weer af ('maandelijks'), zodat alleen het geld voor kwartaal- en jaarkosten blijft staan.
  // Bij elke betaling of wijziging wordt het saldo van die dag opnieuw vastgelegd. 'betaald' zegt per post tot welke maand hij klaar is.
  const mnr = d => { const [j, m] = d.split('-').map(Number); return j * 12 + m - 1; };
  const mtekst = n => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
  function inlegDagen(na, tot, dag) {
    const uit = [];
    for (let n = mnr(na); n <= mnr(tot); n++) {
      const d = `${mtekst(n)}-${String(Math.min(dag, new Date(Date.UTC(Math.floor(n / 12), n % 12 + 1, 0)).getUTCDate())).padStart(2, '0')}`;
      if (d > na && d <= tot) uit.push(d);
    }
    return uit;
  }
  const gekoppeld = pot => pot.inleg != null;
  const groei = (pot, na, tot) => (pot.inleg - pot.maandelijks) * inlegDagen(na, tot, pot.dag).length;
  const potStand = (pot, dag) => Math.max(0, pot.saldo + groei(pot, pot.saldoOp, dag));
  // Spaardoel: hoe ver je bent en waar je uitkomt. Zonder einddatum tot het doel gehaald is, en zonder doel 10 jaar vooruit.
  function spaardoel(pot, vandaag) {
    const stand = potStand(pot, vandaag), doel = pot.doel || 0, [j, m, d] = vandaag.split('-').map(Number);
    const jaren = n => new Date(Date.UTC(j + n, m - 1, d)).toISOString().slice(0, 10);
    const voorbij = !!pot.eind && pot.eind <= vandaag, klaar = doel > 0 && stand >= doel;
    let eind = voorbij ? null : pot.eind, tien = false;
    if (!eind && doel && !klaar) eind = inlegDagen(vandaag, jaren(50), pot.dag)[Math.ceil((doel - stand) / pot.inleg) - 1] || null;
    if (!eind) { eind = jaren(10); tien = true; }
    const keer = inlegDagen(vandaag, eind, pot.dag).length, straks = stand + pot.inleg * keer;
    return { stand, doel, eind, tien, voorbij, klaar, keer, straks, deel: doel ? Math.min(100, Math.floor(stand / doel * 100)) : null,
      teWeinig: pot.eind && !voorbij && doel - straks >= 100 ? doel - straks : 0, vanaf: pot.vanaf || { op: pot.saldoOp, bedrag: pot.saldo } };
  }
  // Inleg per keer om het doel op tijd te halen, naar boven op hele euro's; null als er geen inlegdag meer voor zit
  function doelInleg(doel, saldo, eind, dag, vandaag) {
    const keer = inlegDagen(vandaag, eind, dag).length;
    return keer ? Math.max(0, Math.ceil((doel - saldo) / keer / 100) * 100) : null;
  }
  // Saldo van een rekening: het laatst bekende bedrag plus wat de potjes erop sindsdien hebben ingelegd
  function rekStand(r, potjes, dag) {
    const s = r.standen.filter(x => x.op <= dag).pop();
    if (!s) return 0;
    return Math.max(0, potjes.reduce((t, pot) => t + (gekoppeld(pot) && pot.rekening === r.id && pot.saldoOp <= dag
      ? groei(pot, pot.saldoOp > s.op ? pot.saldoOp : s.op, dag) : 0), s.bedrag));
  }
  // Legt de inleg tot nu toe vast in de rekening, en telt er 'erbij' bij op (of af)
  function legVast(r, potjes, vandaag, erbij = 0) {
    const laatst = r.standen[r.standen.length - 1].op;
    const dagen_ = new Set(potjes.filter(p => gekoppeld(p) && p.rekening === r.id).flatMap(p => inlegDagen(laatst, vandaag, p.dag)));
    const erin = [...dagen_].filter(d => d < vandaag).sort().map(op => ({ op, bedrag: rekStand(r, potjes, op) }));
    return { naam: r.naam, standen: [...r.standen.filter(s => s.op !== vandaag), ...erin, { op: vandaag, bedrag: Math.max(0, rekStand(r, potjes, vandaag) + erbij) }].slice(-500) };
  }
  const uitPot = (pot, posten) => pot.posten.map(id => posten.find(p => p.id === id)).filter(p => p && groep(p.categorie) !== 'sparen');
  // Inleg die niet voor kosten in het potje is, gaat ook van je betaalrekening af: die telt mee als regel onder Sparen
  const spaarInleg = (pot, posten) => { const b = potje(pot, posten, pot.saldoOp), c = pot.inleg - b.nodig - b.inleg; return c >= 100 ? Math.round(c) : 0; };
  const inlegRegels = (potjes, posten) => potjes.filter(p => gekoppeld(p) && spaarInleg(p, posten))
    .map(p => ({ id: `pot-${p.id}`, pot: p.id, naam: p.naam, categorie: 'Sparen', bedrag: spaarInleg(p, posten), freq: 'maand', maand: null, contract: null }));
  // Kwartaal- en jaarkosten waar nog geen potje voor is, duurste eerst. 'zelf' betekent: bewust geen potje.
  function zonderPotje(posten, potjes) {
    const in_ = new Set(potjes.flatMap(p => p.posten));
    return posten.filter(p => p.freq !== 'maand' && p.bedrag > 0 && !p.zelf && !in_.has(p.id) && !['inkomen', 'sparen'].includes(groep(p.categorie))).sort((a, b) => perMaand(b) - perMaand(a));
  }
  // Geld dat elke maand op je rekening blijft staan maar al een bestemming heeft: kwartaal- en jaarkosten waar je niet
  // voor inlegt (ook als je die bewust zo betaalt), en wat de inleg van een potje te laag is. In centen per maand, grootste eerst.
  function nietOpzij(posten, potjes) {
    const vast = potjes.filter(gekoppeld), in_ = new Set(vast.flatMap(p => p.posten));
    const los = posten.filter(p => p.freq !== 'maand' && p.bedrag > 0 && !in_.has(p.id) && !['inkomen', 'sparen'].includes(groep(p.categorie))).map(p => ({ post: p, bedrag: perMaand(p) }));
    const mist = vast.map(pot => ({ pot, bedrag: som(uitPot(pot, posten)) - pot.inleg })).filter(x => x.bedrag >= 10);
    return [...los, ...mist].sort((a, b) => b.bedrag - a.bedrag);
  }
  // Alle jaarlasten met wat er al voor gespaard is, in centen per jaar. Het geld in een potje is eerst voor de rekening die
  // het eerst komt; is er voor elke rekening genoeg, dan voor de volgende keer.
  function jaarlasten(posten, potjes, vandaag) {
    const alle = posten.filter(p => soort(p) === 'jaarlasten' && p.bedrag > 0).map(p => {
      const g = gespaard(p, vandaag), pot = potjes.find(x => gekoppeld(x) && x.posten.includes(p.id)) || null;
      return { p, pot, jaar: Math.round(perMaand(p) * 12), over: g ? g.overMaanden : null, gespaard: 0 };
    });
    const eerst = (a, b) => (a.over ?? 99) - (b.over ?? 99) || b.jaar - a.jaar, met = alle.filter(x => x.pot && x.p.freq !== 'maand').sort(eerst);
    for (const pot of new Set(met.map(x => x.pot))) {
      let geld = potStand(pot, vandaag);
      for (const tot of [x => x.p.bedrag, x => x.jaar]) for (const x of met) if (x.pot === pot) {
        const erbij = Math.min(geld, tot(x) - x.gespaard);
        x.gespaard += erbij; geld -= erbij;
      }
    }
    const jaar = alle.reduce((t, x) => t + x.jaar, 0), klaar = met.reduce((t, x) => t + x.gespaard, 0);
    return { jaar, gespaard: klaar, deel: jaar ? Math.floor(klaar / jaar * 100) : 0, met,
      zonder: alle.filter(x => !x.pot && x.p.freq !== 'maand').sort((a, b) => b.jaar - a.jaar), maand: alle.filter(x => x.p.freq === 'maand') };
  }
  const maandkosten = (pot, posten) => som(uitPot(pot, posten).filter(p => p.freq === 'maand'));
  const valtIn = (p, n) => p.freq !== 'maand' && p.maand && (n % 12 + 1 - p.maand + 12) % PER[p.freq] === 0;
  // Rekeningen die deze maand of eerder betaald moesten worden en nog niet zijn afgevinkt, oudste eerst
  function teBetalen(pot, posten, vandaag) {
    const uit = [], nu = mnr(vandaag);
    if (gekoppeld(pot)) for (const p of uitPot(pot, posten))
      for (let n = Math.max(nu - 24, (pot.betaald[p.id] ? mnr(pot.betaald[p.id]) : mnr(pot.saldoOp) - 1) + 1); n <= nu; n++) if (valtIn(p, n)) uit.push({ p, maand: mtekst(n) });
    return uit.sort((a, b) => (a.maand < b.maand ? -1 : a.maand > b.maand ? 1 : 0));
  }
  // Wat er nu eenmalig bij moet om alle rekeningen vanaf volgende maand te halen, als elke rekening op de 1e komt
  function tekort(pot, posten, vandaag) {
    const nu = mnr(vandaag), ps = uitPot(pot, posten), saldo_ = potStand(pot, vandaag);
    let laagst = 0, eraf = 0;
    for (let n = nu + 1; n <= nu + 12; n++) {
      eraf += som(ps.filter(p => valtIn(p, n)), p => p.bedrag);
      laagst = Math.min(laagst, saldo_ + groei(pot, vandaag, `${mtekst(n)}-01`) - eraf);
    }
    return laagst > -100 ? 0 : Math.ceil(-laagst / 100) * 100;
  }
  // Legt iemand minder in dan de rekeningen kosten: hoeveel er per jaar mist, en bij welke maand het potje voor het eerst leeg is.
  // Een verschil onder 'min' centen per maand is afronding.
  function tekortKomt(pot, posten, vandaag, min = 100) {
    const mist = gekoppeld(pot) ? potje(pot, posten, vandaag).nodig - pot.inleg : 0, nu = mnr(vandaag), ps = uitPot(pot, posten);
    if (mist < min) return null;
    let eraf = 0, eerst = null;
    for (let n = nu + 1; n <= nu + 24 && !eerst; n++) {
      eraf += som(ps.filter(p => valtIn(p, n)), p => p.bedrag);
      const over = Math.round(potStand(pot, vandaag) + groei(pot, vandaag, `${mtekst(n)}-01`) - eraf);
      if (over <= -100) eerst = { maand: mtekst(n), bedrag: -over };
    }
    return { jaar: Math.round(mist * 12), eerst };
  }
  // Voor posten die nog geen stand hebben telt de lopende maand als eerste
  const metBetaald = (pot, vandaag) => Object.fromEntries(pot.posten.map(id => [id, (pot.betaald || {})[id] || mtekst(mnr(vandaag) - 1)]));

  // '1.490', '0,018054' of '0.018054' naar een getal; null als het geen aantal of prijs is
  function leesGetal(s) {
    s = String(s).replace(/[€\s]/g, '');
    if (s.includes(',') || /^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d{0,8})?$/.test(s) ? parseFloat(s) : null;
  }

  // ---- vermogen. Een reeks is [[datum, koers in euro], ...], oplopend, met de koers van nu als laatste.
  const rond8 = x => Math.round(x * 1e8) / 1e8;
  const opDag = (rij, dag, d, v) => { let uit = null; for (const x of rij) { if (d(x) > dag) break; uit = v(x); } return uit; };
  const saldo = (rekening, dag = '9999') => opDag(rekening.standen, dag, x => x.op, x => x.bedrag) || 0;
  const aantal = (aandeel, dag = '9999') => rond8(aandeel.mutaties.reduce((t, m) => t + (m.op <= dag ? m.aantal : 0), 0));
  // Wat het huidige bezit gekost heeft; bij verkoop gaat het gemiddelde aankoopbedrag eraf
  function kosten(aandeel) {
    let n = 0, k = 0;
    for (const m of aandeel.mutaties) {
      if (m.aantal > 0) k += m.bedrag; else k *= n ? Math.max(0, (n + m.aantal) / n) : 0;
      n = rond8(n + m.aantal);
    }
    return k;
  }
  // Stand van één aandeel in centen. 'dag' is de winst van vandaag, of null als de beurs vandaag nog niet open was.
  function stand(aandeel, reeks, vandaag) {
    const n = aantal(aandeel), [d, k] = reeks[reeks.length - 1], vorige = reeks.length > 1 ? reeks[reeks.length - 2][1] : null;
    const waarde = n * k * 100, inleg = kosten(aandeel), open = d === vandaag && vorige;
    return { aantal: n, koers: k, waarde, inleg, winst: waarde - inleg, dag: open ? n * (k - vorige) * 100 : null, dagPct: open ? (k / vorige - 1) * 100 : null };
  }
  // Totaal per dag, vanaf het eerste aandeel. Van vóór het eerste spaarsaldo is niets bekend; daar telt dat eerste saldo, anders lijkt invullen op winst.
  function verloop(rekeningen, aandelen, koers, vandaag, potjes = []) {
    const eerste = l => l.reduce((a, d) => (d < a ? d : a), '9999');
    const begin = eerste(aandelen.length ? aandelen.map(a => a.mutaties[0].op) : rekeningen.map(r => r.standen[0].op));
    const uit = [];
    for (let t = Math.max(utc(vandaag) - 365 * 864e5, begin === '9999' ? Infinity : utc(begin)); t <= utc(vandaag); t += 864e5) {
      const dag = new Date(t).toISOString().slice(0, 10);
      uit.push([dag, rekeningen.reduce((s, r) => s + (dag < r.standen[0].op ? r.standen[0].bedrag : rekStand(r, potjes, dag)), 0)
        + aandelen.reduce((s, a) => { const n = aantal(a, dag), r = koers(a); return s + (n ? n * 100 * (opDag(r, dag, x => x[0], x => x[1]) ?? r[0][1]) : 0); }, 0)]);
    }
    return uit;
  }
  // Voor wie net begint: wat je nu hebt, met de koersen van het afgelopen jaar
  function terugblik(rekeningen, aandelen, koers, vandaag, potjes) {
    const op = new Date(utc(vandaag) - 365 * 864e5).toISOString().slice(0, 10);
    return verloop(rekeningen.map(r => ({ ...r, standen: [{ op, bedrag: rekStand(r, potjes, vandaag) }] })),
      aandelen.filter(a => aantal(a)).map(a => ({ ...a, mutaties: [{ op, aantal: aantal(a), bedrag: 0 }] })), koers, vandaag);
  }
  // Zelfde regels als schoon_aandeel() in server.py
  function controleerAandeel(a) {
    const mutaties = a.mutaties.slice().sort((x, y) => (x.op < y.op ? -1 : x.op > y.op ? 1 : 0));
    let n = 0;
    if (!a.naam.trim()) throw new Error('Vul een omschrijving in.');
    if (!mutaties.length) throw new Error('Laat minstens één aankoop staan.');
    for (const m of mutaties) {
      if (!m.op) throw new Error('Vul een datum in.');
      if (!m.aantal || Math.abs(m.aantal) > 1e9) throw new Error('Vul een geldig aantal in.');
      if (!Number.isInteger(m.bedrag) || m.bedrag < 0 || m.bedrag > 1e8) throw new Error('Vul een geldig bedrag in.');
      n = rond8(n + m.aantal);
      if (n < 0) throw new Error('Je kunt niet meer verkopen dan je op die datum had.');
    }
    return { naam: a.naam.trim().slice(0, 80), code: a.code, mutaties };
  }

  const HINTS = [
    ['Verzekeringen', /verzeker|dela|uitvaart|polis|interpolis|anwb/], ['Abonnementen', /netflix|spotify|disney|videoland|ziggo|kpn|odido|internet|icloud|claude|loterij|premium/],
    ['Inkomen', /salaris|\bloon\b|\baow\b|pensioen|uitkering|toeslag|kinderbijslag|teruggaaf|kindgebonden/],
    ['Telefoon', /telefoon|mobiel|sim/], ['Wonen', /hypotheek|huur|energie|gas|water|stroom/], ['Auto', /auto|wegenbelasting|parkeer|tesla/],
    ['Sport', /sport|gym|fitness/], ['Boodschappen', /boodschap/], ['Sparen', /spaar|sparen/],
  ];
  const raadCategorie = naam => (HINTS.find(([, r]) => r.test(naam.toLowerCase())) || [null])[0];

  // Omschrijvingen waar bijna altijd een contract of abonnement achter zit
  const CONTRACT = new RegExp(['internet|glasvezel|televisie|telefoon|mobiel|sim[ -]?only|energie|stroom|verzeker|uitvaart|abonnement|lidmaatschap|hypotheek|wegenwacht|fitness|sportschool|kinderopvang|alarm|onderhoudscontract|cv[ -]?ketel|private lease|financiering',
    '\\b(tv|gas|huur|lease|krant|lening|polis|gym|kpn|ziggo|odido|t-mobile|vodafone|tele2|simpel|youfone|hollandsnieuwe|delta|essent|eneco|vattenfall|greenchoice|engie|innova|oxxio|interpolis|dela|monuta|anwb|basic[ -]?fit|netflix|spotify|disney|videoland|hbo|viaplay|prime|storytel|youtube|icloud|google one|chatgpt|claude|office 365|microsoft 365|swapfiets|hellofresh)\\b'].join('|'), 'i');
  // Posten zonder contract die er wel een lijken, en contracten waar de einddatum nog van ontbreekt
  const lijktContract = posten => posten.filter(p => !p.contract && !p.geenContract && p.bedrag > 0 && !['inkomen', 'sparen'].includes(groep(p.categorie)) && CONTRACT.test(p.naam));
  const zonderEind = posten => posten.filter(p => p.contract && !p.contract.eind && !p.contract.vrij);

  // Een eigen categorie mag. 'auto' en 'Auto' zijn dezelfde: dan geldt de schrijfwijze die er al is.
  function schoneCategorie(c, categorieen) {
    const s = typeof c === 'string' ? c.replace(/\s+/g, ' ').trim() : '';
    if (!s) throw new Error('Kies een categorie.');
    if (s.length > 30 || /^[*+]/.test(s)) throw new Error('Kies een categorie van hoogstens 30 tekens, die niet begint met * of +.');
    return categorieen.find(x => x.toLowerCase() === s.toLowerCase()) || s;
  }

  // Zelfde regels als schone_post() in server.py; een versleuteld boekje kan de server niet controleren
  function controleer(p, categorieen) {
    if (!p.naam.trim()) throw new Error('Vul een omschrijving in.');
    if (!Number.isInteger(p.bedrag) || p.bedrag < 0 || p.bedrag > 1e8) throw new Error('Vul een geldig bedrag in.');
    const categorie = schoneCategorie(p.categorie, categorieen);
    const c = p.contract;
    if (c && c.start && c.eind && c.eind <= c.start) throw new Error('De einddatum moet na de startdatum liggen.');
    const { wisselend, ...rest } = p, maand = p.freq === 'maand' ? null : p.maand;
    return { ...rest, categorie, naam: p.naam.trim().slice(0, 80), maand, ...(wisselend === true && p.freq !== 'maand' && !maand ? { wisselend: true } : {}) }; // wisselend: komt op geen vast moment
  }

  // Controleert een item uit een back-upbestand en laat onbekende velden weg. Zelfde regels als SCHOON in server.py.
  function schoonItem(soort, i, categorieen) {
    const mis = () => { throw new Error('Dit back-upbestand is beschadigd.'); };
    const dag = d => (/^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) ? d : mis());
    const centen = b => (Number.isInteger(b) && b >= 0 && b <= 1e8 ? b : mis());
    if (!i || typeof i.naam !== 'string' || !i.naam.trim()) mis();
    const naam = i.naam.trim().slice(0, 80);
    if (soort === 'posten') {
      const c = i.contract;
      if (!PER[i.freq] || !(i.maand == null || (Number.isInteger(i.maand) && i.maand >= 1 && i.maand <= 12)) || (c && ![0, 1, 2, 3].includes(c.opzeg))) mis();
      return controleer({ naam, bedrag: i.bedrag, freq: i.freq, categorie: i.categorie, maand: i.maand ?? null,
        contract: c ? { start: c.start ? dag(c.start) : null, eind: c.eind ? dag(c.eind) : null, opzeg: c.opzeg, ...(c.vrij === true && !c.eind ? { vrij: true } : {}) } : null, ...(!c && i.geenContract === true ? { geenContract: true } : {}), ...(i.zelf === true && i.freq !== 'maand' ? { zelf: true } : {}), wisselend: i.wisselend, ...(i.nagekeken ? { nagekeken: dag(i.nagekeken) } : {}) }, categorieen);
    }
    if (soort === 'potjes') {
      if (!Array.isArray(i.posten) || !i.posten.every(x => typeof x === 'string')) mis();
      const pot = { naam, posten: [...new Set(i.posten)].slice(0, 200), saldo: i.saldo == null ? null : centen(i.saldo), saldoOp: i.saldoOp ? dag(i.saldoOp) : null };
      if (i.inleg == null) return pot;
      const id = x => typeof x === 'string' && /^[A-Za-z0-9_-]{6,60}$/.test(x), b = i.betaald;
      if (pot.saldo === null || !pot.saldoOp || !Number.isInteger(i.dag) || !((i.dag >= 1 && i.dag <= 28) || i.dag === 31) || !id(i.rekening)
        || !b || typeof b !== 'object' || !Object.entries(b).every(([k, v]) => id(k) && /^\d{4}-(0[1-9]|1[0-2])$/.test(v))) mis();
      return { ...pot, inleg: centen(i.inleg), maandelijks: centen(i.maandelijks), dag: i.dag, rekening: i.rekening, betaald: { ...b }, ...(i.laag ? { laag: centen(i.laag) } : {}), ...(i.vrij === true ? { vrij: true } : {}), ...(i.doel ? { doel: centen(i.doel) } : {}),
        ...(i.eind ? { eind: dag(i.eind) } : {}), ...(i.vanaf ? { vanaf: { op: dag(i.vanaf.op), bedrag: centen(i.vanaf.bedrag) } } : {}) };
    }
    if (soort === 'rekeningen') {
      if (!Array.isArray(i.standen) || !i.standen.length) mis();
      return { naam, standen: i.standen.map(s => ({ op: dag(s.op), bedrag: centen(s.bedrag) })) };
    }
    if (!/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(i.code) || !Array.isArray(i.mutaties)) mis();
    return controleerAandeel({ naam, code: i.code, mutaties: i.mutaties.map(m => ({ op: dag(m.op), aantal: Number(m.aantal), bedrag: centen(m.bedrag) })) });
  }

  // Leest een lijst die uit Excel is geplakt of uit een CSV komt. Per regel een naam en een bedrag, en als het erbij staat
  // ook maand/kwartaal/jaar en een categorie. Een regel met alleen een categorienaam geldt als kopje voor wat volgt.
  function leesLijst(tekst, categorieen) {
    const regels = tekst.replace(/^\uFEFF/, '').split(/\r?\n/).filter(r => r.trim());
    const teken = ['\t', ';'].find(t => regels.some(r => r.includes(t))) || ',';
    const cellen = r => {
      const uit = ['']; let in_ = false;
      for (let i = 0; i < r.length; i++) {
        if (r[i] === '"') { if (in_ && r[i + 1] === '"') { uit[uit.length - 1] += '"'; i++; } else in_ = !in_; }
        else if (r[i] === teken && !in_) uit.push(''); else uit[uit.length - 1] += r[i];
      }
      return uit.map(x => x.trim());
    };
    const bedrag = x => leesBedrag(x.replace(/^(€\s*)?[-−–]\s*/, '').replace(/^\+/, ''));
    const categorie = x => categorieen.find(c => c.toLowerCase() === x.toLowerCase().replace(/:$/, ''));
    const posten = [], over = [];
    let kopje = null;
    if (regels.length && cellen(regels[0])[0].toLowerCase() === 'naam') regels.shift(); // kolomkoppen, zoals in poen.csv
    for (const r of regels) {
      const cs = cellen(r).filter(Boolean);
      if (!cs.length) continue;
      const b = cs.findIndex(x => bedrag(x) !== null);
      if (b < 0) { if (cs.length === 1 && categorie(cs[0])) kopje = categorie(cs[0]); else over.push(cs.join(' ')); continue; }
      const f = cs.findIndex((x, i) => i !== b && /^(per |elke? )?(maand|kwartaal|jaar)(elijks)?$|^(maandelijks|jaarlijks)$/i.test(x));
      const freq = f < 0 ? 'maand' : /kwartaal/i.test(cs[f]) ? 'kwartaal' : /jaar/i.test(cs[f]) ? 'jaar' : 'maand';
      const n = cs.findIndex((x, i) => i !== b && i !== f && bedrag(x) === null);
      if (n < 0) { over.push(cs.join(' ')); continue; }
      const c = cs.findIndex((x, i) => ![b, f, n].includes(i) && categorie(x));
      posten.push({ naam: cs[n].slice(0, 80), bedrag: bedrag(cs[b]), freq, maand: null, contract: null,
        categorie: c >= 0 ? categorie(cs[c]) : kopje || raadCategorie(cs[n]) || (freq === 'jaar' ? 'Jaarlasten' : 'Overig') });
    }
    return { posten, over };
  }

  function alsCsv(posten) {
    const cel = v => { const s = String(v ?? ''); return `"${(/^[=+\-@\t]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
    const rijen = posten.map(p => { const k = p.contract || {}; return [p.naam, (p.bedrag / 100).toFixed(2).replace('.', ','), p.freq, p.categorie, k.start, k.eind]; });
    return '\uFEFF' + [['Naam', 'Bedrag', 'Per', 'Categorie', 'Contract vanaf', 'Contract tot'], ...rijen].map(r => r.map(cel).join(';')).join('\r\n');
  }

  const api = { vooruit, nakijken, jaarErbij, lijktContract, zonderEind, zonderPotje, nietOpzij, soort, jaarlasten, spaardoel, doelInleg, spaarInleg, inlegRegels, inlegDagen, gekoppeld, potStand, rekStand, legVast, maandkosten, teBetalen, tekort, tekortKomt, metBetaald, schoneCategorie, schoonItem, leesGetal, saldo, aantal, kosten, stand, verloop, terugblik, controleerAandeel, controleer, leesLijst, alsCsv, perMaand, som, groep, totalen, leesBedrag, dagen, opzegVoor, contractStatus, gespaard, potje, raadCategorie };
  if (typeof module !== 'undefined') module.exports = api; else root.Reken = api;
})(this);
