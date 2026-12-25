// Vragen: keuzes die de gebruiker zelf maakt over hoe de app moet werken, plus ruimte voor eigen ideeën.
// Een antwoord verandert de app niet vanzelf; het is de opdracht voor de volgende versie. 'nu' zegt hoe het nu werkt.
// Voeg vragen achteraan toe en verander een id of de waarde van een keuze nooit: bewaarde antwoorden verwijzen ernaar.
'use strict';
const VRAGEN = [
  ['Afspraken', [
    ['vraag-start', 'Klopt het dat week 1 weer begint op 11 januari 2027?', '', [['ja', 'Ja, dat klopt'], ['nee', 'Nee, zie mijn toelichting']]],
    ['vraag-nietthuis', 'Een klant kan een keer niet. Wat doe je dan meestal?', 'vragen', [['overslaan', 'Overslaan tot de volgende ronde'], ['inhalen', 'Inhalen op een andere dag'], ['vragen', 'Dat verschilt, vraag het elke keer']]],
    ['vraag-verplaatsen', 'Je verplaatst een klant naar een andere dag. Wat wil je dan?', 'vragen', [['een', 'Altijd alleen voor deze keer'], ['vragen', 'De app vraagt: deze keer of voortaan']]],
    ['vraag-vakantie', 'Je gaat een week op vakantie. Wat gebeurt er met die klanten?', '', [['vervalt', 'De week vervalt, daarna gaat alles gewoon door'], ['schuift', 'Alles schuift een week op'], ['kies', 'Ik kies per klant']]],
    ['vraag-volgorde', 'In welke volgorde wil je de klanten van een dag zien?', 'route', [['route', 'In de volgorde die ik zelf bepaal'], ['nummer', 'Op huisnummer'], ['tijd', 'Alleen op tijd']]],
  ]],
  ['Klanten', [
    ['vraag-nieuweklant', 'Wat vul je meteen in bij een nieuwe klant?', 'alles', [['kort', 'Alleen adres, tarief en dag. De rest later'], ['alles', 'Alles in één keer']]],
    ['vraag-stopt', 'Een klant stopt. Wat wil je dan bewaren?', 'bewaar', [['bewaar', 'Alles, in een lijst met gestopte klanten'], ['weg', 'Niets, de klant mag helemaal weg']]],
    ['vraag-hold', 'Een klant staat even op pauze. Hoe start die weer?', 'zelf', [['datum', 'Vanzelf, op een datum die ik kies'], ['zelf', 'Ik zet hem zelf weer aan'], ['herinner', 'De app vraagt het na een tijdje']]],
    ['vraag-leeg', 'Je houdt nu ook leegstaande woningen bij, en waar je een kaartje bracht. Moet dat in de app?', '', [['ja', 'Ja, dat gebruik ik'], ['nee', 'Nee, niet meer nodig'], ['later', 'Later misschien']]],
    ['vraag-contact', 'Wil je een telefoonnummer bij een klant, zodat je meteen kunt bellen of appen?', '', [['ja', 'Ja'], ['nee', 'Nee, dat staat al in mijn telefoon']]],
  ]],
  ['Geld', [
    ['vraag-contant', 'Je vinkt een klant af die contant betaalt. Is die dan meteen betaald?', 'ja', [['ja', 'Ja, meteen betaald'], ['nee', 'Nee, dat vink ik apart af']]],
    ['vraag-tikkie', 'Iemand betaalt een Tikkie niet. Wat moet de app doen?', 'lijst', [['lijst', 'Alleen laten zien wie nog moet betalen'], ['week', 'Een seintje na een week'], ['tweeweken', 'Een seintje na twee weken']]],
    ['vraag-binnen', 'Binnen zemen kost bij sommige klanten meer. Hoe wil je dat invullen?', 'keer', [['klant', 'Een vast bedrag per klant'], ['keer', 'Elke keer zelf het bedrag invullen']]],
  ]],
  ['Verbeteringen', [
    ['idee-ochtend', 'Elke ochtend een berichtje met wie er vandaag aan de beurt is', '', 'janee'],
    ['idee-tikkie', 'Een kant-en-klaar berichtje voor de klant met het bedrag erin', '', 'janee'],
    ['idee-kaart', 'Een knop die de route naar een adres opent', '', 'janee'],
    ['idee-sleutel', 'Privé-opmerkingen, zoals over een sleutel, pas zichtbaar na een extra tik', '', 'janee'],
    ['idee-prijs', 'Tarieven in één keer verhogen, bijvoorbeeld in januari', '', 'janee'],
    ['idee-jaar', 'Een jaaroverzicht voor de belasting', '', 'janee'],
  ]],
];
const JANEE = [['ja', 'Ja, graag'], ['later', 'Later misschien'], ['nee', 'Nee, niet nodig']];
const VASTEVRAGEN = VRAGEN.flatMap(([groep, vs]) => vs.map(([id, vraag, nu, keuzes]) => ({ id, groep, vraag, nu, keuzes: keuzes === 'janee' ? JANEE : keuzes })));
// Vragen die niet in de code staan maar in de gegevens, omdat ze over echte klanten kunnen gaan. Ze komen bovenaan.
const EIGEN = 'Over je klanten';
const alleVragen = () => [...D.vragen.map(v => ({ id: v.id, groep: EIGEN, vraag: esc(v.vraag), nu: '', keuzes: v.keuzes.map((t, n) => [`k${n}`, esc(t)]) })), ...VASTEVRAGEN];
const antwoord = id => D.antwoorden.find(a => a.id === id);
const beantwoord = () => alleVragen().filter(v => antwoord(v.id)).length;
const antwoordTekst = v => { const a = antwoord(v.id), k = a && v.keuzes.find(x => x[0] === a.keuze); return a ? [k && k[1], a.tekst && `“${esc(a.tekst)}”`].filter(Boolean).join('. ') : ''; };

SCHERM.vragen = () => {
  const alle = alleVragen(), n = beantwoord(), ideeen = [...D.ideeen].sort((a, b) => a.klaar - b.klaar);
  return `<div class="kop"><h1>Vragen</h1></div><p class="uitleg">Zo wordt de app zoals jij werkt. Kies bij elke vraag wat het best past. Je kunt altijd terugkomen en iets anders kiezen.</p>${todoKaart()}
  <div class="tss lab"><span>${n} van ${alle.length} beantwoord</span></div><div class="voort" aria-hidden="true"><i style="width:${n / alle.length * 100}%"></i></div>
  ${n < alle.length ? `<button class="knop" data-a="vraag" data-v="${alle.find(v => !antwoord(v.id)).id}">${n ? 'Verder met de vragen' : 'Begin met de vragen'}</button>` : todoOpen() ? `<button class="knop" data-a="todoverder">Verder met de klanten (nog ${todoOpen()})</button>` : '<p class="uitleg"><b>Alles is beantwoord. Dank je wel!</b></p>'}
  ${[...new Set(alle.map(v => v.groep))].map(g => `<div class="gkop"><span>${g}</span></div><div class="kaart">${alle.filter(v => v.groep === g).map(v => `<button class="rij" data-a="vraag" data-v="${v.id}"><span class="n">${v.vraag}${antwoord(v.id) ? `<small><b>${antwoordTekst(v)}</b></small>` : ''}</span><span class="pijl">${antwoord(v.id) ? '✓' : '›'}</span></button>`).join('')}</div>`).join('')}
  <div class="gkop"><span>Eigen ideeën</span></div>${ideeen.length ? `<div class="kaart">${ideeen.map(i => `<button class="rij" data-a="idee" data-v="${i.id}"><span class="n">${esc(i.tekst)}${i.klaar ? '<small>Klaar</small>' : ''}</span><span class="pijl">›</span></button>`).join('')}</div>` : ''}
  <button class="knop stil" data-a="idee">Idee of verbetering opschrijven</button>
  ${n || D.ideeen.length ? '<button class="knop stil" data-a="meld" style="margin-top:10px">Laat weten dat ik klaar ben</button><p class="uitleg" style="margin-top:8px">Dan gaat er een seintje naar de maker van de app.</p>' : ''}`;
};
function vraagBlad(id) {
  const alle = alleVragen(), i = alle.findIndex(v => v.id === id), v = alle[i], a = antwoord(id) || { keuze: '', tekst: '' };
  const f = toon(`${kop(v.groep, 'Klaar')}<div class="lab">Vraag ${i + 1} van ${alle.length}</div><h1 style="font-size:22px;margin:4px 0 14px">${v.vraag}</h1>
    <div class="kaart" role="radiogroup" aria-label="Antwoord">${v.keuzes.map(([w, t]) => `<label class="keus"><input type="radio" name="keuze" value="${w}" ${a.keuze === w ? 'checked' : ''}><span class="n">${t}${v.nu === w ? '<small>Zo werkt het nu</small>' : ''}</span></label>`).join('')}</div>
    <div class="f"><label for="f-tekst">Toelichting, of een ander antwoord (mag leeg)</label><textarea class="in" id="f-tekst" name="tekst" rows="3" maxlength="2000">${esc(a.tekst)}</textarea></div>
    ${FOUT}<button class="knop">${i + 1 < alle.length ? 'Volgende' : 'Opslaan'}</button>
    <div class="tss">${i ? '<button type="button" class="knopt" id="v-vorige">‹ Vorige</button>' : '<span></span>'}${i + 1 < alle.length ? '<button type="button" class="knopt" id="v-over">Sla over</button>' : ''}</div>`, async () => {
    const keuze = f.keuze.value, tekst = f.tekst.value.trim();
    if (!keuze && !tekst) throw new Error('Kies een antwoord of schrijf er iets bij.');
    if (keuze !== a.keuze || tekst !== a.tekst) await bewaar(zet('antwoorden', id, { keuze, tekst }));
    if (i + 1 >= alle.length) return;
    vraagBlad(alle[i + 1].id);
    return 'open';
  });
  if (i) f.querySelector('#v-vorige').onclick = () => vraagBlad(alle[i - 1].id);
  if (i + 1 < alle.length) f.querySelector('#v-over').onclick = () => vraagBlad(alle[i + 1].id);
}
ACTIE.vraag = vraagBlad;
ACTIE.idee = id => {
  const i = id && D.ideeen.find(x => x.id === id);
  const f = toon(`${kop(i ? 'Idee' : 'Nieuw idee')}<div class="f"><label for="f-tekst">Wat kan beter of wat mis je?</label><textarea class="in" id="f-tekst" name="tekst" rows="5" maxlength="2000">${i ? esc(i.tekst) : ''}</textarea></div>
    ${i ? schakelaar('klaar', 'Dit is klaar', i.klaar) : ''}${FOUT}<button class="knop">Opslaan</button>${i ? '<button type="button" class="weg" id="i-weg">Verwijderen</button>' : ''}`, () => bewaar(zet('ideeen', i ? i.id : nieuwId(), { tekst: f.tekst.value, klaar: !!i && f.klaar.checked })));
  if (i) f.querySelector('#i-weg').onclick = () => { blad.close(); doe(() => metTerug('Het idee is verwijderd.', zet('ideeen', i.id, null))); };
};
ACTIE.meld = () => doe(async () => { await api('meld', 'POST', {}); toast('Het seintje is verstuurd.'); });
