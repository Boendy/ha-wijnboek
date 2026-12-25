// Draaien: node bcs/tests/test_reken.js. Alle klanten zijn verzonnen.
'use strict';
const assert = require('node:assert'), test = require('node:test'), R = require('../app/static/reken.js');
const V = '2026-12-25';
const k = (x = {}) => ({ id: 'klant1', straat: 's', huisnr: '1', tarief: 700, binnen: 'nooit', binnenTarief: null, betaal: 'tikkie', ritme: 4, week: 1, dag: 2, tijd: '', plek: 0, start: 0, status: 'actief', pauzeTot: null, ...x });
const D = (klanten, beurten = []) => ({ klanten, beurten });
const ops = xs => xs.map(b => b.op);

test('de ronde klopt met de bekende weken', () => {
  assert.deepEqual(R.plaats('2026-11-17'), { ronde: 11, week: 1, dag: 2 });
  assert.deepEqual(R.plaats('2026-12-15'), { ronde: 12, week: 1, dag: 2 });
  assert.equal(R.datumVan(13, 1), '2027-01-11');
  for (const d of ['2026-01-12', '2026-12-31', '2027-03-28', '2028-02-29', '2026-01-01']) { const p = R.plaats(d); assert.equal(R.datumVan(p.ronde, p.week, p.dag), d); }
});
test('elke vier, acht en twaalf weken', () => {
  const van = '2026-11-16', tot = '2027-03-31';
  assert.deepEqual(ops(R.beurten(D([k()]), van, tot)), ['2026-11-17', '2026-12-15', '2027-01-12', '2027-02-09', '2027-03-09']);
  assert.deepEqual(ops(R.beurten(D([k({ ritme: 8, start: 11 })]), van, tot)), ['2026-11-17', '2027-01-12', '2027-03-09']);
  assert.deepEqual(ops(R.beurten(D([k({ ritme: 12, start: 12 })]), van, tot)), ['2026-12-15', '2027-03-09']);
});
test('wie niet aan de beurt is staat bij rust, met de volgende datum', () => {
  const r = R.rust(D([k({ ritme: 8, start: 11 }), k({ id: 'klant2' })]), 12, 1);
  assert.deepEqual(r.map(x => [x.k.id, x.weer]), [['klant1', '2027-01-12']]);
});
test('on hold en gestopt', () => {
  const van = '2027-01-01', tot = '2027-02-28';
  assert.equal(R.beurten(D([k({ status: 'hold' })]), van, tot).length, 0);
  assert.deepEqual(ops(R.beurten(D([k({ status: 'hold', pauzeTot: '2027-02-01', pauzeOk: true })]), van, tot)), ['2027-02-09']);
  const gedaan = { id: 'klant1-r13', klant: 'klant1', ronde: 13, op: '2027-01-12', status: 'gedaan', bedrag: 700, betaald: null };
  const los = { id: 'los001', klant: 'klant1', ronde: null, op: '2027-01-20', status: 'gepland', bedrag: 500 };
  assert.deepEqual(ops(R.beurten(D([k({ status: 'gestopt' })], [gedaan, los]), van, tot)), ['2027-01-12']);
});
test('afvinken: contant is betaald, tikkie niet, en een nieuw tarief verandert oude beurten niet', () => {
  const [b] = R.beurten(D([k()]), '2026-12-15', '2026-12-15');
  const g = R.alsGedaan(b, V);
  assert.equal(g.betaald, null);
  assert.equal(R.alsGedaan({ ...b, betaal: 'contant' }, V).betaald, '2026-12-15');
  const d = D([k({ tarief: 900 })], [{ id: b.id, ...g }]);
  assert.equal(R.maand(d, '2026-12')[0].bedrag, 700);
  assert.equal(R.maand(d, '2027-01')[0].bedrag, 900);
  assert.equal(R.openstaand(d).length, 1);
});
test('te vroeg afgevinkt en weer teruggezet staat weer op de oude dag', () => {
  const kl = k(), [b] = R.beurten(D([kl]), '2027-01-12', '2027-01-12'), g = { id: b.id, ...R.alsGedaan(b, V) };
  assert.equal(g.op, V);
  assert.equal(R.nietGedaan({ ...g, k: kl }), null);
  const verplaatst = { ...b, op: '2027-01-14' }, g2 = R.alsGedaan(verplaatst, V);
  assert.equal(R.nietGedaan({ ...g2, k: kl }).op, '2027-01-14');
});
// Voert het resultaat van verplaatsVoorgoed uit zoals het scherm dat doet
function voer(d, b, op) {
  const v = R.verplaatsVoorgoed(b, op), bs = d.beurten.filter(x => v.beurt === undefined || x.id !== b.id);
  if (v.beurt) bs.push({ id: b.id, ...v.beurt });
  if (v.los) bs.push({ id: 'nieuw1', ...v.los });
  return D([v.klant], bs);
}
const gepland = (d, van, tot) => ops(R.beurten(d, van, tot).filter(b => b.status === 'gepland'));
test('voorgoed verplaatsen: zelfde ronde, later en eerder over de grens', () => {
  const d = D([k()]), [b] = R.beurten(d, '2027-01-12', '2027-01-12'), tot = '2027-03-20';
  assert.deepEqual(gepland(voer(d, b, '2027-01-21'), V, tot), ['2027-01-21', '2027-02-18', '2027-03-18']);
  assert.deepEqual(gepland(voer(d, b, '2027-02-10'), V, tot), ['2027-02-10', '2027-03-10']);
  const vorige = { id: 'klant1-r12', klant: 'klant1', ronde: 12, op: '2026-12-15', status: 'gedaan', bedrag: 700, betaald: null };
  assert.deepEqual(gepland(voer(D([k()], [vorige]), b, '2027-01-07'), V, tot), ['2027-01-07', '2027-02-04', '2027-03-04']);
  const acht = D([k({ ritme: 8, start: 11 })]), [c] = R.beurten(acht, '2027-01-12', '2027-01-12');
  assert.deepEqual(gepland(voer(acht, c, '2027-01-07'), V, '2027-05-01'), ['2027-01-07', '2027-03-04', '2027-04-29']);
});
test('verwachting telt gedaan en gepland, niet wat gemist of overgeslagen is', () => {
  const ks = [k(), k({ id: 'klant2', week: 3 }), k({ id: 'klant3', dag: 3 }), k({ id: 'klant4', dag: 4 })];
  const bs = [{ id: 'klant1-r12', klant: 'klant1', ronde: 12, op: '2026-12-15', status: 'gedaan', bedrag: 1000, betaald: null }, { id: 'klant4-r12', klant: 'klant4', ronde: 12, op: '2026-12-17', status: 'vervallen', bedrag: null }];
  const t = R.totaal(R.ronde(D(ks, bs), 12), V);
  assert.deepEqual([t.verdiend, t.verwacht, t.gemist.length], [1000, 1700, 1]);
});
test('bedragen lezen en maanden', () => {
  assert.deepEqual(['7', '12,50', '9.7', '€ 7', '', 'x', '-3', '1,234'].map(R.centen), [700, 1250, 970, 700, null, null, null, null]);
  assert.equal(R.maandPlus('2026-12', 1), '2027-01');
  assert.equal(R.maandEind('2027-02'), '2027-02-28');
});
test('een onbekend bedrag blijft onbekend en telt als nul', () => {
  assert.deepEqual([R.prijs(k(), true), R.prijs(k({ binnenTarief: 1000 }), true), R.prijs(k({ binnen: 'soms' })), R.prijs(k({ tarief: null }))], [null, 1000, 700, null]);
  assert.equal(R.som(R.beurten(D([k({ tarief: null }), k({ id: 'klant2' })]), '2027-01-12', '2027-01-12')), 700);
});
test('todo: alles wat ontbreekt, zonder gestopte klanten', () => {
  const d = { straten: [{ id: 's', straat: 'Testplein', plaats: '' }], antwoorden: [{ id: 'geen-week-4' }],
    klanten: [k({ tarief: null, betaal: '' }), k({ id: 'b', binnen: 'altijd', vraag: 'Klopt dit?' }), k({ id: 'c', tarief: null, status: 'gestopt', week: 2 })] };
  const t = R.todo(d), ids = xs => xs.map(x => x.id || x);
  assert.deepEqual([ids(t.vraag), ids(t.tarief), ids(t.binnen), ids(t.betaal), ids(t.straat), t.week], [['b'], ['klant1'], ['b'], ['klant1'], ['s'], [2, 3]]);
  assert.deepEqual(R.todo({ straten: [], antwoorden: [], klanten: [] }).week, []);
});
test('wie volgende ronde begint staat nu al bij rust', () => {
  assert.deepEqual(R.rust(D([k({ ritme: 8, start: 14 })]), 13, 1).map(x => x.weer), ['2027-02-09']);
  assert.equal(R.rust(D([k({ ritme: 8, start: 14 })]), 12, 1).length, 0);
});
test('bestand inlezen: straten koppelen, dubbele overslaan, eerste beurt', () => {
  let n = 0;
  const id = () => `nieuw${n++}`, x = (a = {}) => ({ straat: 'TES', huisnr: '1', tarief: 700, week: 1, dag: 2, ...a });
  const lees = (d, ks) => R.leesBestand(d, JSON.stringify({ bcs: 1, straten: [{ afk: 'TES' }], klanten: ks }), id, V);
  const leeg = { straten: [], klanten: [] }, u = lees(leeg, [x(), x(), x({ huisnr: '2', ritme: 8, eerste: '2027-02-09', vraag: 'Tarief?', notitie: 'Bellen' })]);
  assert.deepEqual([u.straten.length, u.klanten.length, u.al.length], [1, 2, 1]);
  assert.deepEqual(u.klanten.map(y => [y.start, y.notitie, y.vraag, y.betaal]), [[13, '', '', ''], [14, 'Bellen', 'Tarief?', '']]);
  assert.equal(lees({ straten: u.straten, klanten: u.klanten }, [x()]).klanten.length, 0);
  assert.throws(() => R.leesBestand(leeg, '{}', id, V), /geen bestand/);
  assert.throws(() => lees(leeg, [x({ straat: 'X' })]), /Straat X/);
});
test('pauze: melding vanaf twee weken ervoor, tot er een afspraak is', () => {
  const p = k({ status: 'hold', pauzeTot: '2027-01-20' }), bijna = (x, d) => R.pauzeBijna([x], d).length;
  assert.deepEqual([bijna(p, '2027-01-05'), bijna(p, '2027-01-06'), bijna(p, '2027-02-01'), bijna({ ...p, pauzeOk: true }, '2027-01-10'), bijna({ ...p, pauzeTot: null }, '2027-01-10')], [0, 1, 1, 0, 0]);
  assert.deepEqual(R.naPauze(p, '2027-01-20'), { ronde: 14, op: '2027-02-09' });
  assert.deepEqual(R.naPauze(k({ ritme: 8, start: 13 }), '2027-01-20'), { ronde: 15, op: '2027-03-09' });
});
test('na een pauze komt een klant pas terug met een nieuwe afspraak', () => {
  assert.equal(R.beurten(D([k({ status: 'hold', pauzeTot: '2027-02-01' })]), '2027-01-01', '2027-02-28').length, 0);
});
test('vakantie: vervallen of hele weken doorschuiven, gedane beurten blijven', () => {
  const d = D([k(), k({ id: 'klant2', dag: 4 })], [{ id: 'klant1-r13', klant: 'klant1', ronde: 13, op: '2027-01-12', status: 'gedaan', bedrag: 700 }]);
  assert.deepEqual(R.vakantie(d, '2027-01-11', '2027-01-17', false).map(x => [x.b.id, x.nieuw.status, x.nieuw.notitie]), [['klant2-r13', 'vervallen', 'Vakantie']]);
  assert.deepEqual(R.vakantie(d, '2027-01-11', '2027-01-17', true).map(x => x.nieuw.op), ['2027-01-21']);
  assert.deepEqual(R.vakantie(d, '2027-01-11', '2027-01-20', true).map(x => x.nieuw.op), ['2027-01-28']);
  assert.equal(R.som(R.jaar(d, '2027')), 700);
});
