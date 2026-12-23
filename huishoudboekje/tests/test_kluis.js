// Draaien: node huishoudboekje/tests/test_kluis.js
const assert = require('assert');
const K = require('../app/static/kluis.js');
const R = require('../app/static/reken.js');
const post = { naam: 'Pensioen', bedrag: 123456, freq: 'maand', categorie: 'Inkomen', maand: null, contract: null };
(async () => {
  const code = K.voorstel(), herstel = K.herstelcode();
  assert.match(code, /^([a-z]{4}-){4}[a-z]{4}$/);
  assert.match(herstel, /^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
  assert.notStrictEqual(K.voorstel(), code);
  for (const zwak of ['kort', '            ', 'aaaaaaaaaaaaaaaa']) assert.throws(() => K.controleerCode(zwak));

  const { kluis, sleutel } = await K.maak('h1', code, herstel);
  assert.strictEqual(sleutel.extractable, false);
  const g = await K.versleutel(sleutel, 'h1', 'posten', 'p1', post);
  assert.ok(!Buffer.from(g, 'base64').toString('latin1').includes('Pensioen'));
  assert.notStrictEqual(g, await K.versleutel(sleutel, 'h1', 'posten', 'p1', post)); // elke keer anders
  assert.strictEqual(g.length, (await K.versleutel(sleutel, 'h1', 'posten', 'p1', { ...post, naam: 'X', bedrag: 1 })).length);

  for (const s of [await K.open('h1', kluis, ` ${code} `), await K.open('h1', kluis, herstel.toLowerCase().replace(/-/g, ' '), true)])
    assert.deepStrictEqual(await K.ontsleutel(s, 'h1', 'posten', 'p1', g), post);
  await assert.rejects(K.open('h1', kluis, code + 'x'), /klopt niet/);
  await assert.rejects(K.open('h2', kluis, code), /klopt niet/);
  await assert.rejects(K.ontsleutel(sleutel, 'h1', 'posten', 'p2', g)); // verwisseld item
  await assert.rejects(K.ontsleutel(sleutel, 'h1', 'potjes', 'p1', g));

  const nieuw = await K.wijzigCode('h1', kluis, herstel, true, 'een heel andere code');
  await assert.rejects(K.open('h1', nieuw.kluis, code), /klopt niet/);
  assert.deepStrictEqual(await K.ontsleutel(await K.open('h1', nieuw.kluis, 'een heel andere code'), 'h1', 'posten', 'p1', g), post);
  assert.deepStrictEqual(await K.ontsleutel(await K.open('h1', nieuw.kluis, herstel, true), 'h1', 'posten', 'p1', g), post);

  // importeren
  const C = ['Inkomen', 'Wonen', 'Abonnementen', 'Overig', 'Jaarlasten', 'Sparen'];
  const kort = t => R.leesLijst(t, C).posten.map(p => [p.naam, p.bedrag, p.freq, p.categorie]);
  assert.deepStrictEqual(kort('Naam\tBedrag\nSalaris\t€ 2.500,00\nHypotheek\t-900\r\n\nVispas\t30\tjaar'),
    [['Salaris', 250000, 'maand', 'Inkomen'], ['Hypotheek', 90000, 'maand', 'Wonen'], ['Vispas', 3000, 'jaar', 'Jaarlasten']]);
  assert.deepStrictEqual(kort('Inkomen:\nVerhuur;100\nSparen\nVakantie;50;per kwartaal'), [['Verhuur', 10000, 'maand', 'Inkomen'], ['Vakantie', 5000, 'kwartaal', 'Sparen']]);
  assert.deepStrictEqual(kort('"Krant, weekend","12,50",maandelijks,Abonnementen'), [['Krant, weekend', 1250, 'maand', 'Abonnementen']]);
  assert.deepStrictEqual(R.leesLijst('Pensioen;600\nAOW;1400\nHuurtoeslag;200\nHuur;700', C).posten.map(p => p.categorie), ['Inkomen', 'Inkomen', 'Inkomen', 'Wonen']);
  const uit = R.leesLijst('Iets zonder bedrag\n12;13', C);
  assert.deepStrictEqual([uit.posten.length, uit.over.length], [0, 2]);
  assert.deepStrictEqual(kort(R.alsCsv([post, { ...post, naam: 'A;"b"', bedrag: 5, freq: 'jaar', categorie: 'Overig' }])),
    [['Pensioen', 123456, 'maand', 'Inkomen'], ['A;"b"', 5, 'jaar', 'Overig']]);
  assert.ok(R.alsCsv([{ ...post, naam: '=1+1' }]).includes(`"'=1+1"`));
  console.log('kluis.js en importeren: alles klopt');
})().catch(e => { console.error(e); process.exit(1); });
