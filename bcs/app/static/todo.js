// Wat er nog ingevuld moet worden: bovenaan bij Vragen, en per onderdeel één vraag per scherm.
'use strict';
const TODO = {
  vraag: ['Vragen over klanten', 'Vraag'], tarief: ['Tarief ontbreekt', 'Tarief'], binnen: ['Prijs met binnen erbij ontbreekt', 'Prijs met binnen'],
  betaal: ['Betaalwijze ontbreekt', 'Betaalwijze'], straat: ['Straten nakijken', 'Straat'], week: ['Weken waar nog niemand in staat', 'Week'],
};
const todoLabel = (soort, x) => soort === 'week' ? `Week ${x}` : soort === 'straat' ? x.straat || x.afk : adres(x);
function todoKaart() {
  const t = R.todo(D), rijen = Object.keys(TODO).filter(s => t[s].length);
  if (!rijen.length) return '';
  const wie = s => t[s].slice(0, 3).map(x => esc(todoLabel(s, x))).join(', ') + (t[s].length > 3 ? ` en nog ${t[s].length - 3}` : '');
  return `<section class="kaart todo"><h2>Nog in te vullen</h2>${rijen.map(s => `<button class="rij" data-a="todo" data-v="${s}"><span class="telt">${t[s].length}</span><span class="n">${TODO[s][0]}<small>${wie(s)}</small></span><span class="pijl">›</span></button>`).join('')}</section>`;
}
const todoOpen = () => Object.values(R.todo(D)).reduce((n, xs) => n + xs.length, 0);
ACTIE.todoverder = () => { const t = R.todo(D); todoBlad(Object.keys(TODO).find(s => t[s].length), 0); };
ACTIE.todo = soort => todoBlad(soort, 0);

// Opent het volgende punt en geeft 'open' terug, of niets als er geen meer is. 'over' is hoeveel er zijn overgeslagen.
function todoBlad(soort, over) {
  const xs = R.todo(D)[soort], x = xs[over];
  if (x === undefined) { // klaar met dit onderdeel: meteen door met het volgende
    const verder = !xs.length && Object.keys(TODO).find(s => R.todo(D)[s].length);
    if (verder) return todoBlad(verder, 0);
    if (!xs.length) toast('Alles is ingevuld.');
    if (blad.open) blad.close();
    return;
  }
  const isKlant = !['straat', 'week'].includes(soort), nog = xs.length - over;
  const bij = isKlant ? `<p class="uitleg">${esc(adresVol(x))}<br>Week ${x.week}, ${DAGEN[x.dag - 1].toLowerCase()} · ${RITME[x.ritme]} · ${euro(R.prijs(x))}${x.notitie ? `<br>${esc(x.notitie)}` : ''}</p>` : '';
  const begin = `${kop(TODO[soort][1], 'Klaar')}<div class="lab">${nog === 1 ? 'Dit is de laatste' : `Nog ${nog}`}</div><h1 style="margin:4px 0 6px">${esc(todoLabel(soort, x))}</h1>${bij}`;
  const eind = nog > 1 ? '<button type="button" class="knopt" id="t-over">Sla over</button>' : '';
  const klaar = async (...w) => { await bewaar(...w); return todoBlad(soort, over); };
  const klantZo = anders => klaar(zet('klanten', x.id, { ...x, ...anders }));
  let f;
  if (soort === 'betaal') {
    f = toon(`${begin}<div class="kaart" role="radiogroup" aria-label="Betaalwijze">${['contant', 'tikkie', 'bank'].map(v => `<label class="keus"><input type="radio" name="betaal" value="${v}"><span class="n">${BETAAL[v]}</span></label>`).join('')}</div>${FOUT}<button class="knop" style="display:none">Opslaan</button>${eind}`,
      () => klantZo({ betaal: f.betaal.value }));
    f.onchange = () => f.requestSubmit();
  } else if (soort === 'tarief') {
    f = toon(`${begin}${invoer('bedrag', 'Tarief', '', 'inputmode="decimal" placeholder="Bijvoorbeeld 7 of 12,50"')}${FOUT}<button class="knop">Opslaan</button>${eind}`, () => klantZo({ tarief: leesBedrag(f.bedrag.value) }));
  } else if (soort === 'binnen') {
    f = toon(`${begin}${invoer('bedrag', 'Wat betaalt deze klant in totaal als je ook binnen doet?', '', 'inputmode="decimal"')}
      ${x.tarief ? `<div class="acties"><button type="button" class="knop stil" data-b="${x.tarief}">Zelfde: ${euro(x.tarief)}</button><button type="button" class="knop stil" data-b="${x.tarief * 2}">Dubbel: ${euro(x.tarief * 2)}</button></div>` : ''}${FOUT}<button class="knop">Opslaan</button>${eind}`, () => klantZo({ binnenTarief: leesBedrag(f.bedrag.value) }));
    for (const b of f.querySelectorAll('[data-b]')) b.onclick = () => { f.bedrag.value = veldEuro(Number(b.dataset.b)); };
  } else if (soort === 'vraag') {
    f = toon(`${begin}<div class="let"><span><b>${esc(x.vraag)}</b></span></div>${FOUT}<button type="button" class="knop" id="t-wijzig">Klant aanpassen</button>
      <div class="acties"><button class="knop stil">Klopt zo</button><button type="button" class="knop stil" id="t-stop">Klant stopt</button></div>${eind}`, () => klantZo({ vraag: '' }));
    f.querySelector('#t-wijzig').onclick = () => klantBlad(x, () => todoBlad(soort, over));
    f.querySelector('#t-stop').onclick = () => ACTIE.pauze(x.id);
  } else if (soort === 'straat') {
    f = toon(`${begin}${x.vraag ? `<div class="let"><span><b>${esc(x.vraag)}</b></span></div>` : ''}${invoer('vol', 'Hele straat', x.straat, 'maxlength="80"')}${invoer('plaats', 'Plaats', x.plaats, 'maxlength="60"')}${FOUT}<button class="knop">Opslaan</button>${eind}`, () => {
      if (!f.vol.value.trim() || !f.plaats.value.trim()) throw new Error('Vul de straat en de plaats in.');
      return klaar(zet('straten', x.id, { ...x, straat: f.vol.value, plaats: f.plaats.value, vraag: '' }));
    });
  } else {
    f = toon(`${begin}<p class="uitleg">In deze week staat nog niemand. Stuur je notities van week ${x} door, of voeg de klanten hier zelf toe.</p>${FOUT}<button type="button" class="knop" id="t-nieuw">Klant toevoegen</button>
      <div style="height:10px"></div><button class="knop stil">In week ${x} heb ik geen klanten</button>${eind}`, () => klaar(zet('antwoorden', `geen-week-${x}`, { keuze: 'geen', tekst: '' })));
    f.querySelector('#t-nieuw').onclick = () => { S.week = x; klantBlad(); };
  }
  if (eind) f.querySelector('#t-over').onclick = () => todoBlad(soort, over + 1);
  return 'open';
}
// Afvinken kan pas als het bedrag bekend is
function bedragBlad(b) {
  const k = b.k, veld = b.binnen ? 'binnenTarief' : 'tarief';
  const f = toon(`${kop('Bedrag invullen')}<h1>${esc(adres(k))}</h1><p class="uitleg">Het ${b.binnen ? 'tarief met binnen erbij' : 'tarief'} ${b.binnen && k.binnen === 'soms' ? 'verschilt per keer' : 'is nog niet bekend'}. Vul het in, dan staat de beurt op gedaan.</p>${invoer('bedrag', 'Bedrag', b.binnen ? veldEuro(k.binnenTarief) : '', 'inputmode="decimal"')}${b.binnen && k.binnen === 'soms' ? '' : schakelaar('vast', 'Voortaan dit bedrag', true)}${FOUT}<button class="knop">Gedaan</button>`, () => {
    const bedrag = leesBedrag(f.bedrag.value);
    return metTerug(`${adres(k)} is gedaan.`, ...(f.vast && f.vast.checked ? [zet('klanten', k.id, { ...k, [veld]: bedrag })] : []), vink({ ...b, bedrag }));
  });
  return 'open';
}
