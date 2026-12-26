// Draaien: node huishoudboekje/tests/test_reken.js
const assert = require('assert');
const R = require('../app/static/reken.js');
const p = (id, bedrag, freq, categorie, maand = null) => ({ id, naam: id, bedrag, freq, categorie, maand, contract: null });
const posten = [p('loon', 480000, 'maand', 'Inkomen'), p('huis', 118000, 'maand', 'Wonen'), p('water', 9000, 'kwartaal', 'Wonen', 1),
  p('gemeente', 72000, 'jaar', 'Jaarlasten', 2), p('auto', 54000, 'jaar', 'Jaarlasten', 5), p('cv', 18000, 'jaar', 'Jaarlasten', 9), p('spaar', 13000, 'maand', 'Sparen')];

const t = R.totalen(posten);
assert.deepStrictEqual(t, { inkomen: 480000, vast: 118000, jaarlasten: 15000, sparen: 13000, over: 334000 });

for (const [s, c] of [['45', 4500], ['45,5', 4550], ['45.50', 4550], ['1.234,56', 123456], ['1.234', 123400], ['€ 12,00', 1200], ['0', 0], ['', null], ['abc', null], ['-5', null], ['1,234', null]])
  assert.strictEqual(R.leesBedrag(s), c, s);

for (const [eind, opzeg, uit] of require('./opzeg.json')) assert.strictEqual(R.opzegVoor({ eind, opzeg }), uit);

const c = { start: '2026-02-14', eind: '2027-02-14', opzeg: 1 };
assert.strictEqual(R.contractStatus(c, '2026-12-23').nog, 22);
for (const [dag, st] of [['2026-12-14', 'rustig'], ['2026-12-15', 'let'], ['2027-01-14', 'let'], ['2027-01-15', 'telaat'], ['2027-02-15', 'voorbij']])
  assert.strictEqual(R.contractStatus(c, dag).status, st, dag);

const pot = { posten: ['gemeente', 'auto', 'cv', 'spaar', 'bestaat-niet'] };
const b = R.potje(pot, posten, '2026-12-23');
assert.deepStrictEqual([b.hoort, b.nodig, b.inleg, b.posten.length, b.eerst.p.id], [96000, 12000, 13000, 4, 'gemeente']);
assert.strictEqual(R.gespaard(posten[3], '2027-02-01').bedrag, 72000); // betaalmaand: alles moet er zijn
assert.strictEqual(R.gespaard(posten[3], '2027-03-01').bedrag, 6000);
assert.strictEqual(R.gespaard(posten[2], '2026-12-23').bedrag, 6000); // kwartaal: jan, apr, jul, okt
assert.strictEqual(R.raadCategorie('Autoverzekering'), 'Verzekeringen');
const csv = R.leesLijst(R.alsCsv([{ naam: 'Krant', bedrag: 1250, freq: 'maand', categorie: 'Abonnementen' }]), ['Abonnementen']);
assert.deepStrictEqual([csv.posten.length, csv.posten[0].bedrag, csv.over], [1, 1250, []]); // eigen export, zonder kolomkoppen

// Vermogen
for (const [x, n] of [['1.490', 1490], ['0,018054', 0.018054], ['0.018054', 0.018054], ['40', 40], ['1.234,5', 1234.5], ['-2', null], ['x', null]]) assert.strictEqual(R.leesGetal(x), n, x);
const a = { naam: 'Fonds', code: 'X', mutaties: [{ op: '2026-12-01', aantal: 10, bedrag: 10000 }, { op: '2026-12-10', aantal: 10, bedrag: 20000 }, { op: '2026-12-20', aantal: -5, bedrag: 9000 }] };
assert.deepStrictEqual([R.aantal(a), R.aantal(a, '2026-12-10'), R.kosten(a)], [15, 20, 22500]); // verkoop tegen gemiddelde inkoop
const reeks = [['2026-11-28', 8], ['2026-12-10', 12], ['2026-12-22', 20], ['2026-12-23', 21]];
assert.deepStrictEqual(R.stand(a, reeks, '2026-12-23'), { aantal: 15, koers: 21, waarde: 31500, inleg: 22500, winst: 9000, dag: 1500, dagPct: 5.000000000000004 });
assert.strictEqual(R.stand(a, reeks, '2026-12-24').dag, null); // beurs vandaag dicht
const r = { naam: 'Spaar', standen: [{ op: '2026-12-09', bedrag: 1000 }, { op: '2026-12-22', bedrag: 5000 }] };
const v = R.verloop([r], [a], () => reeks, '2026-12-23');
assert.deepStrictEqual([v.length, v[0], v[1], v[v.length - 1]], [23, ['2026-12-01', 9000], ['2026-12-02', 9000], ['2026-12-23', 36500]]);
assert.strictEqual(R.verloop([r], [], null, '2026-12-23')[0][0], '2026-12-09');
{ // inleg boven de kosten telt als sparen, kosten in het potje tellen niet dubbel
  const ps = [{ id: 'a', naam: 'A', categorie: 'Jaarlasten', bedrag: 12000, freq: 'jaar', maand: 3 }, { id: 'b', naam: 'B', categorie: 'Sparen', bedrag: 2000, freq: 'maand' }];
  const pot = { id: 'p', naam: 'P', posten: ['a'], inleg: 6000, maandelijks: 0, saldo: 0, saldoOp: '2026-12-23', dag: 1 };
  assert.deepStrictEqual(R.inlegRegels([pot, { ...pot, inleg: undefined }], ps).map(x => [x.pot, x.bedrag, x.categorie]), [['p', 5000, 'Sparen']]);
  assert.strictEqual(R.spaarInleg({ ...pot, posten: ['a', 'b'] }, ps), 3000);
  assert.strictEqual(R.spaarInleg({ ...pot, inleg: 1050 }, ps), 0);
  assert.strictEqual(R.totalen([...ps, ...R.inlegRegels([pot], ps)]).over, -8000);
}
{ // spaardoel: inleg uitrekenen, op schema, zonder datum tot het doel, zonder doel 10 jaar vooruit
  const v = '2026-12-23', pot = { inleg: 12900, maandelijks: 0, saldo: 60000, saldoOp: v, dag: 1 };
  assert.strictEqual(R.doelInleg(150000, 60000, '2027-07-01', 1, v), 12900);
  assert.strictEqual(R.doelInleg(150000, 60000, '2026-12-31', 1, v), null);
  const s = R.spaardoel({ ...pot, doel: 150000, eind: '2027-07-01' }, v);
  assert.deepStrictEqual([s.deel, s.keer, s.straks, s.teWeinig, s.klaar], [40, 7, 150300, 0, false]);
  assert.strictEqual(R.spaardoel({ ...pot, inleg: 10000, doel: 150000, eind: '2027-07-01' }, v).teWeinig, 20000);
  assert.strictEqual(R.spaardoel({ ...pot, doel: 150000 }, v).eind, '2027-07-01');
  const t = R.spaardoel(pot, v);
  assert.deepStrictEqual([t.eind, t.tien, t.keer, t.straks, t.deel], ['2036-12-23', true, 120, 60000 + 120 * 12900, null]);
  assert.strictEqual(R.spaardoel({ ...pot, doel: 50000 }, v).klaar, true);
  assert.strictEqual(R.spaardoel({ ...pot, doel: 150000, eind: v }, v).voorbij, true);
  assert.strictEqual(R.spaardoel({ ...pot, saldo: 0, inleg: 100, doel: 1e8 }, v).tien, true); // haalbaar duurt langer dan 50 jaar
}
const tb = R.terugblik([r], [a], () => reeks, '2026-12-23', []);
assert.deepStrictEqual([tb.length, tb[0], tb[365]], [366, ['2025-12-23', 5000 + 15 * 800], ['2026-12-23', 36500]]); // wat je nu hebt, koersen van toen
assert.strictEqual(R.verloop([], [a], () => reeks, '2026-12-23')[0][0], '2026-12-01');
assert.deepStrictEqual(R.verloop([], [], () => reeks, '2026-12-23'), []);
assert.throws(() => R.controleerAandeel({ ...a, mutaties: [...a.mutaties, { op: '2026-12-02', aantal: -11, bedrag: 1 }] }), /niet meer verkopen/);

// Potjes met inleg
assert.deepStrictEqual(R.inlegDagen('2026-12-23', '2027-03-01', 31), ['2026-12-31', '2027-01-31', '2027-02-28']);
assert.deepStrictEqual(R.inlegDagen('2026-12-01', '2027-02-01', 1), ['2027-01-01', '2027-02-01']); // de dag van vastleggen telt niet nog eens
const weg = p('wegenb', 60000, 'jaar', 'Jaarlasten', 3), krant = p('krant1', 2000, 'maand', 'Overig'), waterq = p('waterq', 9000, 'kwartaal', 'Wonen', 1);
const sp = { id: 'pot001', naam: 'Auto', posten: ['wegenb'], saldo: 0, saldoOp: '2026-12-23', inleg: 5000, maandelijks: 0, dag: 1, rekening: 'rek001', betaald: { wegenb: '2026-11' } };
for (const [dag, eis] of [[1, 45000], [25, 45000], [31, 45000], [15, 50000]]) assert.strictEqual(R.tekort({ ...sp, dag }, [weg], '2026-12-23'), eis); // op de 15e is december al geweest
assert.strictEqual(R.tekort({ ...sp, saldo: 45000 }, [weg], '2026-12-23'), 0);
// Te weinig inleg: 50 per maand nodig. Met 40 mist er 120 per jaar, en in maart (3 x 40 van 600) is het potje voor het eerst leeg.
assert.strictEqual(R.tekortKomt(sp, [weg], '2026-12-23'), null);
assert.deepStrictEqual(R.tekortKomt({ ...sp, inleg: 4000 }, [weg], '2026-12-23'), { jaar: 12000, eerst: { maand: '2027-03', bedrag: 48000 } });
assert.deepStrictEqual(R.tekortKomt({ ...sp, saldo: 48000, inleg: 4000 }, [weg], '2026-12-23'), { jaar: 12000, eerst: { maand: '2028-03', bedrag: 12000 } });
assert.deepStrictEqual(R.tekortKomt({ ...sp, inleg: 4000 }, [{ ...weg, maand: null }], '2026-12-23'), { jaar: 12000, eerst: null });
assert.strictEqual(R.tekortKomt({ ...sp, inleg: 4950 }, [weg], '2026-12-23'), null);
assert.strictEqual(R.tekortKomt({ ...sp, inleg: 4950 }, [weg], '2026-12-23', 10).jaar, 600);
const vol = { ...sp, saldo: 45000 };
assert.deepStrictEqual(['2026-12-31', '2027-01-01', '2027-03-01'].map(d => R.potStand(vol, d)), [45000, 50000, 60000]);
assert.deepStrictEqual(['2027-02-28', '2027-03-01', '2027-05-02'].map(d => R.teBetalen(vol, [weg], d).map(x => x.maand)), [[], ['2027-03'], ['2027-03']]);
assert.strictEqual(R.teBetalen({ ...vol, betaald: { wegenb: '2027-03' } }, [weg], '2028-02-28').length, 0);
assert.strictEqual(R.teBetalen({ ...vol, betaald: { wegenb: '2027-03' } }, [weg], '2028-03-01').length, 1); // volgend jaar weer
assert.deepStrictEqual(R.teBetalen({ ...vol, posten: ['waterq'], betaald: { waterq: '2026-12' } }, [waterq], '2027-07-01').map(x => x.maand), ['2027-01', '2027-04', '2027-07']);
assert.strictEqual(R.potStand({ ...vol, inleg: 7000, maandelijks: 2000 }, '2027-03-01'), 60000); // posten per maand gaan er vanzelf weer af
assert.strictEqual(R.maandkosten({ posten: ['wegenb', 'krant1'] }, [weg, krant]), 2000);
const rek = { id: 'rek001', naam: 'Spaar', standen: [{ op: '2026-12-23', bedrag: 100000 }] };
assert.deepStrictEqual([R.rekStand(rek, [vol], '2026-12-22'), R.rekStand(rek, [vol], '2027-02-10'), R.rekStand(rek, [], '2027-02-10')], [0, 110000, 100000]);
const na = R.legVast(rek, [vol], '2027-03-15', -60000);
assert.deepStrictEqual(na.standen.map(s => [s.op, s.bedrag]), [['2026-12-23', 100000], ['2027-01-01', 105000], ['2027-02-01', 110000], ['2027-03-01', 115000], ['2027-03-15', 55000]]);
assert.strictEqual(R.rekStand({ ...rek, ...na }, [{ ...vol, saldo: 0, saldoOp: '2027-03-15' }], '2027-04-01'), 60000);
assert.strictEqual(R.verloop([rek], [], null, '2027-01-02', [vol]).pop()[1], 105000);
// Tien jaar lang elke rekening op de eerste van de maand betalen: het potje komt nooit tekort
{ let nu = { ...sp, posten: ['wegenb', 'waterq'], inleg: 8000, betaald: { wegenb: '2026-12', waterq: '2026-12' } }, ps = [weg, waterq];
  nu.saldo = R.tekort(nu, ps, '2026-12-23');
  for (let m = 12; m < 132; m++) { const d = `${2026 + Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}-01`;
    for (const x of R.teBetalen(nu, ps, d)) { const s = nu.saldo + (nu.inleg - nu.maandelijks) * R.inlegDagen(nu.saldoOp, d, nu.dag).length; assert(s >= x.p.bedrag, `${d} ${s}`); nu = { ...nu, saldo: s - x.p.bedrag, saldoOp: d, betaald: { ...nu.betaald, [x.p.id]: x.maand } }; }
    assert.strictEqual(R.tekort(nu, ps, d), 0, d); } }
const { id: _, ...spKaal } = sp;
assert.deepStrictEqual(R.schoonItem('potjes', spKaal, []), spKaal);
assert.deepStrictEqual(Object.keys(R.schoonItem('potjes', { naam: 'x', posten: [], saldo: null, saldoOp: null }, [])), ['naam', 'posten', 'saldo', 'saldoOp']);
for (const fout of [{ dag: 30 }, { rekening: '../x' }, { betaald: null }, { inleg: 1.5 }, { saldo: null }]) assert.throws(() => R.schoonItem('potjes', { ...spKaal, ...fout }, []), /beschadigd/);
assert.deepStrictEqual(R.schoonItem('potjes', { ...spKaal, laag: 8300 }, []), { ...spKaal, laag: 8300 }); // akkoord met een te lage inleg blijft bewaard
assert.deepStrictEqual(R.schoonItem('potjes', { ...spKaal, vrij: true }, []), { ...spKaal, vrij: true });
// Geen vaste maand: blijft bewaard, maar niet samen met een maand of bij kosten per maand
{ const f = { naam: 'Onderhoud', bedrag: 60000, freq: 'jaar', categorie: 'Jaarlasten', maand: null, contract: null, wisselend: true };
  assert.deepStrictEqual(R.schoonItem('posten', f, []), f);
  for (const x of [{ maand: 3 }, { freq: 'maand' }, { wisselend: 'ja' }]) for (const g of [R.controleer({ ...f, ...x }, []), R.schoonItem('posten', { ...f, ...x }, [])]) assert(!('wisselend' in g)); }
// Klopt dit nog? Na een jaar, sparen en lege bedragen niet; zonder datum telt het vanaf 26 december 2026
{ const p = (id, nagekeken, meer = {}) => ({ id, naam: id, bedrag: 1000, freq: 'maand', categorie: 'Wonen', maand: null, contract: null, ...(nagekeken ? { nagekeken } : {}), ...meer });
  const ps = [p('nieuw', '2027-03-02'), p('oud', '2027-03-01'), p('onbekend'), p('spaar', '2027-01-01', { categorie: 'Sparen' }), p('leeg', '2027-01-01', { bedrag: 0 }), p('loon', '2027-02-01', { categorie: 'Inkomen' })], ids = d => R.nakijken(ps, d).map(x => x.id);
  assert.deepStrictEqual(ids('2027-12-25'), []);
  assert.deepStrictEqual(ids('2027-12-26'), ['onbekend']);
  assert.deepStrictEqual(ids('2028-03-01'), ['onbekend', 'loon', 'oud']);
  const { id, ...f } = ps[1];
  assert.deepStrictEqual(R.schoonItem('posten', f, []), f);
  assert.throws(() => R.schoonItem('posten', { ...f, nagekeken: 'gisteren' }, []), /beschadigd/);
  // Hoe lang vooruit: 10 per maand en 120 per jaar is 20 per maand; sparen en inkomen tellen niet
  const k = [p('a'), p('b', null, { bedrag: 12000, freq: 'jaar' }), p('c', null, { categorie: 'Sparen' }), p('d', null, { categorie: 'Inkomen' })];
  assert.deepStrictEqual([0, 1999, 2000, 11999].map(v => R.vooruit(v, k).maanden), [0, 0, 1, 5]);
  assert.strictEqual(R.vooruit(5000, []), null);
  // Een deel van het inkomen blijft: alleen het tekort gaat van het spaargeld af
  const i = [...k, p('e', null, { bedrag: 500, categorie: 'Inkomen' })];
  assert.deepStrictEqual([['e'], ['d'], ['d', 'e']].map(b => R.vooruit(3000, i, b).maanden), [2, 3, 6]);
  assert.strictEqual(R.vooruit(3000, [...i, p('f', null, { bedrag: 500, categorie: 'Inkomen' })], ['d', 'e', 'f']).maanden, null);
  assert.strictEqual(R.vooruit(3000, k, ['a']).inkomen, 0); }
// Kosten zonder potje: alleen kwartaal en jaar, niet wat al in een potje zit of bewust zonder potje is
{ const p = (id, bedrag, freq, categorie = 'Jaarlasten', meer = {}) => ({ id, naam: id, bedrag, freq, categorie, maand: null, contract: null, ...meer });
  const ps = [p('a', 12000, 'jaar'), p('b', 9000, 'kwartaal', 'Wonen'), p('c', 5000, 'maand', 'Wonen'), p('d', 6000, 'jaar', 'Sparen'), p('e', 6000, 'jaar', 'Inkomen'), p('f', 6000, 'jaar', 'Overig', { zelf: true }), p('g', 6000, 'jaar'), p('h', 0, 'jaar')];
  assert.deepStrictEqual(R.zonderPotje(ps, [{ posten: ['g'] }]).map(x => x.id), ['b', 'a']);
  const los = R.nietOpzij(ps, []), hoort = ps.filter(x => x.freq !== 'maand' && x.bedrag > 0 && !['Inkomen', 'Sparen'].includes(x.categorie)); // ook wat je bewust zo betaalt
  assert.deepStrictEqual(los.map(x => x.post.id).sort(), hoort.map(x => x.id).sort());
  assert.strictEqual(R.nietOpzij(ps, [{ posten: ['b'] }]).length, los.length); // een potje zonder inleg telt nog niet
  const b = ps.find(x => x.id === 'b'), genoeg = Math.ceil(R.perMaand(b));
  assert.strictEqual(R.nietOpzij(ps, [{ posten: ['b'], inleg: genoeg }]).length, los.length - 1);
  assert.strictEqual(Math.round(R.nietOpzij([b], [{ posten: ['b'], inleg: genoeg - 100 }])[0].bedrag), Math.round(R.perMaand(b) - genoeg + 100));
  const { id, ...f } = ps[5];
  assert.deepStrictEqual(R.schoonItem('posten', f, ['Overig']), f);
  assert(!('zelf' in R.schoonItem('posten', { ...f, freq: 'maand' }, ['Overig'])) && !('zelf' in R.schoonItem('posten', { ...f, zelf: 'ja' }, ['Overig']))); }
// Afgelopen contract een jaar verder
assert.deepStrictEqual(R.jaarErbij({ start: '2025-12-01', eind: '2026-12-01' }, '2026-12-24'), { start: '2026-12-01', eind: '2027-12-01', jaar: true });
assert.deepStrictEqual(R.jaarErbij({ start: '2022-06-01', eind: '2024-06-01' }, '2026-12-24'), { start: '2026-06-01', eind: '2027-06-01', jaar: false });
assert.deepStrictEqual(R.jaarErbij({ start: null, eind: '2024-02-29' }, '2026-12-24'), { start: '2026-02-28', eind: '2027-02-28', jaar: false });
// Suggesties voor contracten
{ const p = (naam, categorie = 'Overig', meer = {}) => ({ id: naam, naam, bedrag: 100, freq: 'maand', categorie, maand: null, contract: null, ...meer });
  const ja = ['KPN internet', 'Autoverzekering', 'Netflix', 'Huur', 'TV en radio', 'ANWB Wegenwacht', 'Gas en licht', 'Basic-Fit', 'Sim only Rob'], nee = ['Boodschappen', 'Kleding', 'Verhuur', 'Vegas', 'Benzine', 'Gemeentebelasting', 'Zakgeld', 'Simpele dingen', 'Delano'];
  assert.deepStrictEqual(R.lijktContract([...ja, ...nee].map(n => p(n))).map(x => x.naam), ja);
  assert.deepStrictEqual(R.lijktContract([p('Netflix', 'Inkomen'), p('Internet', 'Sparen'), p('Huur', 'Wonen', { geenContract: true }), p('Gym', 'Sport', { contract: { start: null, eind: null, opzeg: 1 } })]), []);
  const c = { start: null, eind: null, opzeg: 1 };
  assert.deepStrictEqual(R.zonderEind([p('a'), p('b', 'Overig', { contract: c }), p('c', 'Overig', { contract: { ...c, vrij: true } }), p('d', 'Overig', { contract: { ...c, eind: '2027-01-01' } })]).map(x => x.id), ['b']);
  const heen = i => { const { id, ...r } = i; return R.schoonItem('posten', r, ['Overig']); };
  assert.strictEqual(heen(p('a', 'Overig', { contract: { ...c, vrij: true } })).contract.vrij, true);
  assert(!('vrij' in heen(p('a', 'Overig', { contract: { ...c, eind: '2027-01-01', vrij: true } })).contract));
  assert.strictEqual(heen(p('a', 'Overig', { geenContract: true })).geenContract, true);
  assert(!('geenContract' in heen(p('a', 'Overig', { contract: c, geenContract: true })))); }
// Jaarlasten: elke categorie, geld in het potje eerst voor de eerste rekening, nooit meer dan het jaarbedrag
{ const x = (id, bedrag, freq, maand, categorie = 'Wonen') => ({ id, naam: id, bedrag, freq, categorie, maand, contract: null });
  const ps = [x('a', 60000, 'jaar', 6), x('b', 9000, 'kwartaal', 1), x('c', 24000, 'jaar', null, 'Verzekeringen'), x('d', 5000, 'maand', null), x('e', 12000, 'jaar', 1, 'Sparen'), x('f', 100000, 'jaar', 5, 'Inkomen')];
  const pot = { id: 'p', posten: ['a', 'b'], saldo: 20000, saldoOp: '2026-12-24', inleg: 8000, maandelijks: 0, dag: 1, betaald: {} };
  const j = R.jaarlasten(ps, [pot], '2026-12-24');
  assert.deepStrictEqual([j.jaar, j.gespaard, j.deel], [120000, 20000, 16]);
  assert.deepStrictEqual(j.met.map(y => [y.p.id, y.gespaard]), [['b', 9000], ['a', 11000]]);
  assert.deepStrictEqual(j.zonder.map(y => y.p.id), ['c']);
  assert.strictEqual(R.jaarlasten(ps, [{ ...pot, saldo: 1e7 }], '2026-12-24').gespaard, 96000);
  assert.strictEqual(R.jaarlasten(ps, [{ ...pot, inleg: undefined }], '2026-12-24').zonder.length, 3); // zonder inleg spaart een potje nog niet
  const t = R.totalen(ps); assert.deepStrictEqual([t.vast, t.jaarlasten * 12, t.sparen], [5000, 120000, 1000]); }
console.log('reken.js: alles klopt');
