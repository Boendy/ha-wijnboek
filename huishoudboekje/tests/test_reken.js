// Draaien: node huishoudboekje/tests/test_reken.js
const assert = require('assert');
const R = require('../app/static/reken.js');
const p = (id, bedrag, freq, categorie, maand = null) => ({ id, naam: id, bedrag, freq, categorie, maand, contract: null });
const posten = [p('loon', 480000, 'maand', 'Inkomen'), p('huis', 118000, 'maand', 'Wonen'), p('water', 9000, 'kwartaal', 'Wonen', 1),
  p('gemeente', 72000, 'jaar', 'Jaarlasten', 2), p('auto', 54000, 'jaar', 'Jaarlasten', 5), p('cv', 18000, 'jaar', 'Jaarlasten', 9), p('spaar', 13000, 'maand', 'Sparen')];

const t = R.totalen(posten);
assert.deepStrictEqual(t, { inkomen: 480000, vast: 121000, jaarlasten: 12000, sparen: 13000, over: 334000 });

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
assert.deepStrictEqual([v.length, v[0], v[1], v[v.length - 1]], [15, ['2026-12-09', 9000], ['2026-12-10', 25000], ['2026-12-23', 36500]]);
assert.strictEqual(R.verloop([], [a], () => reeks, '2026-12-23')[0][0], '2026-12-01');
assert.deepStrictEqual(R.verloop([], [], () => reeks, '2026-12-23'), []);
assert.throws(() => R.controleerAandeel({ ...a, mutaties: [...a.mutaties, { op: '2026-12-02', aantal: -11, bedrag: 1 }] }), /niet meer verkopen/);
console.log('reken.js: alles klopt');
