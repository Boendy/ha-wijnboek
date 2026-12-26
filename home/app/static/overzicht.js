// Startscherm: vragen aan jou, wat vandaag moet, en alleen wat anders is dan normaal.
'use strict';
const WAT = { brengen: 'Brengen', halen: 'Halen', erbij: 'Meegaan', oefenen: 'Oefenen', kopen: 'Iets kopen', doen: 'Iets anders' };

function vraagKaart(t) {
  const druk = D.bezet[t.id] || [], a = t.afspraak && afspraak(t.afspraak.join('\n'));
  return `<div class="kaart"><div class="rij vraag"><b style="font-size:20px;color:var(--kopkleur)">${esc(t.wat)}</b><div class="lab">${groot(zeg(t.op || D.vandaag))}${t.tijd ? ` ${t.tijd}` : ''}${a ? ` · ${esc(a.titel)}` : ''}${t.notitie ? `<br>${esc(t.notitie)}` : ''}</div>
    ${t.op ? `<div class="wrk"><small>Jouw agenda ${dagen(t.op) === 0 ? 'vandaag' : `op ${dagVan(t.op)}`}</small>${druk.length ? druk.map(x => `<div class="tss"><span>${x.tijd ? `${x.tijd}${x.eind ? ` tot ${x.eind}` : ''}` : 'Hele dag'}</span><span>${esc(x.titel)}</span></div>`).join('') : '<div class="vrij">Niets gevonden</div>'}</div>` : '<div style="height:12px"></div>'}
    <div class="twee"><button class="knop" data-a="ja" data-v="${t.id}">Ja, doe ik</button><button class="knop stil" data-a="nee" data-v="${t.id}">Nee, lukt niet</button></div></div></div>`;
}
function afspraakRij(a) {
  const doet = takenBij(a).filter(t => t.status === 'open' && t.wie), kopen = a.voorstel.includes('kopen'), oef = a.voorstel.includes('oefenen');
  const sub = a.reden || (oef ? 'Nog geen oefenmoment' : kopen ? 'Cadeautje nog regelen' : [detailVan(a.titel), doet.map(t => `${naamVan(t.wie)}: ${klein(t.wat)}`).join(', ')].filter(Boolean)[0]) || '';
  const tekst = kopVan(a.titel) + (uur(a) ? `, ${uur(a)}` : '');
  return `<div class="taak"><button class="rij" data-a="afspraak" data-v="${esc(ref(a))}">${bol(a)}<span class="n">${esc(tekst)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${oef || kopen ? '' : '<span class="pijl">›</span>'}</button>
    ${oef ? `<button class="knopt" data-a="oefen" data-v="${esc(ref(a))}">Plan</button>` : kopen ? `<button class="knopt" data-a="cadeau" data-v="${esc(ref(a))}">Ik doe dit</button>` : ''}</div>`;
}
const perDag = xs => Object.entries(Object.groupBy ? Object.groupBy(xs, a => a.op) : xs.reduce((o, a) => { (o[a.op] ||= []).push(a); return o; }, {}))
  .map(([d, as]) => `<div class="dagk"><b>${groot(dagen(d) < 2 ? zeg(d) : metDag(d))}</b></div><div class="kaart">${as.map(afspraakRij).join('')}</div>`).join('');

SCHERM.overzicht = () => {
  const mijn = D.taken.filter(t => t.wie === D.wie), vragen = mijn.filter(t => t.status === 'gevraagd');
  const nu = mijn.filter(t => t.status === 'open' && t.op && t.op <= D.vandaag).sort(taakVolgorde);
  const nee = D.taken.filter(t => t.status === 'nee' && t.door === D.wie && t.neeOp >= erbij(D.vandaag, -2) && (!t.op || t.op >= D.vandaag));
  const eind = erbij(D.vandaag, 7), straks = erbij(D.vandaag, 21);
  const komend = D.afspraken.filter(a => a.eindOp >= D.vandaag && a.op < straks && !a.van), anders = komend.filter(a => a.anders);
  const week = anders.filter(a => a.op < eind), later = anders.filter(a => a.op >= eind), gewoon = komend.filter(a => !a.anders && a.op < eind && a.soort !== 'taak');
  const toets = anders.filter(a => a.voorstel.includes('oefenen'));
  return `${!D.koppeling.agendas.some(a => !a.van) ? `<button class="let" data-a="tab" data-v="meer"><span><b>Google Agenda is nog niet gekoppeld</b><br>Taken geven en afvinken werkt al wel.</span><span class="pijl">›</span></button>` : ''}
    ${vragen.map(t => `<div class="dagk"><span>${esc(naamVan(t.door))} vraagt: kan jij?</span></div>${vraagKaart(t)}`).join('')}
    ${nee.map(t => `<div class="let"><span><b>${esc(naamVan(t.wie))} kan niet</b><br>${esc(t.wat)}, ${zeg(t.op || D.vandaag)}</span><button class="knopt" data-a="neegezien" data-v="${t.id}">Oké</button></div>`).join('')}
    ${toets.slice(0, 2).map(a => `<div class="let"><span><b>${esc(kopVan(a.titel))}</b><br>${over(a.op)}. Er staat nog geen oefenmoment.</span><button class="knopt" data-a="oefen" data-v="${esc(ref(a))}">Plan</button></div>`).join('')}
    ${nu.length ? `<div class="dagk"><b>Nu voor jou</b><span>${nu.length}</span></div><div class="kaart">${nu.map(taakRij).join('')}</div>` : ''}
    <div class="kop" style="margin:18px 0 0"><h1>Anders dan normaal</h1></div>
    ${week.length ? perDag(week) : '<p class="leeg">De komende week is alles zoals altijd.</p>'}
    ${gewoon.length ? `<details><summary>Gewone week (${gewoon.length})</summary><div class="kaart">${gewoon.map(a => `<button class="rij" data-a="afspraak" data-v="${esc(ref(a))}">${bol(a)}<span class="n">${esc(kopVan(a.titel))}<small>${groot(zeg(a.op))}${uur(a) ? ` ${uur(a)}` : ''}</small></span><span class="pijl">›</span></button>`).join('')}</div></details>` : ''}
    ${later.length ? `<div class="kop" style="margin:14px 0 0"><h1>Komt eraan</h1></div>${perDag(later)}` : ''}`;
};
ACTIE.ja = id => doe(async () => {
  const t = taak(id), wie = naamVan(t.door);
  await stuur(`taak/${id}/antwoord`, { keuze: 'ja' });
  toast(`${wie} krijgt bericht.`, 'Vrij nemen?', () => taakBlad({ soort: 'vrij', wat: 'Vrij nemen van werk', op: t.op, wie: D.wie, afspraak: t.afspraak }));
});
ACTIE.nee = id => doe(async () => { const wie = naamVan(taak(id).door); await stuur(`taak/${id}/antwoord`, { keuze: 'nee' }); toast(`${wie} krijgt bericht dat het niet lukt.`); });
ACTIE.neegezien = id => doe(() => stuur(`taak/${id}/weg`));
ACTIE.cadeau = r => doe(async () => {
  const uit = await stuur('taak', { soort: 'kopen', wat: 'Cadeautje kopen', wie: D.wie, afspraak: r.split('\n'), notitie: kopVan(afspraak(r).titel) });
  toast('Staat bij jouw taken.', 'Terugzetten', () => doe(() => stuur(`taak/${uit.id}/weg`)));
});

// ---------------------------------------------------------------- oefenen voor een toets
ACTIE.oefen = r => doe(async () => {
  const a = afspraak(r), { momenten } = await api(`oefenplan?agenda=${encodeURIComponent(a.agenda)}&id=${encodeURIComponent(a.id)}`);
  const rij = (m, i) => `<div class="twee" style="align-items:end">${invoer(`op${i}`, `Moment ${i + 1}`, m.op, `type="date" min="${D.vandaag}" max="${a.op}"`)}${invoer(`tijd${i}`, 'Tijd', m.tijd, 'type="time"')}</div>`;
  const n = Math.max(momenten.length, 1);
  if (!momenten.length) momenten.push({ op: D.vandaag, tijd: '18:45' });
  const f = toon(`${kop('Oefenen plannen')}<h1>${esc(kopVan(a.titel))}</h1><p class="uitleg">${groot(metDag(a.op))}, ${klein(over(a.op))}. ${n === 1 ? 'Eén moment' : `${n} momenten`} van 20 minuten waarop jouw agenda vrij is. Maak een dag leeg om die over te slaan.</p>
    ${momenten.map(rij).join('')}${FOUT}<button class="knop">Zet bij mijn taken</button><div style="height:10px"></div><button type="button" class="knop stil" id="o-over">Hier hoef ik niets voor te doen</button>`, async () => {
    await stuur('oefenen', { afspraak: refLijst(a), momenten: momenten.map((_, i) => ({ op: f[`op${i}`].value, tijd: f[`tijd${i}`].value })).filter(m => m.op) });
    toast('Het oefenen staat bij jouw taken.');
  });
  f.querySelector('#o-over').onclick = () => { blad.close(); doe(async () => {
    await stuur('overslaan', { afspraak: refLijst(a), soort: 'oefenen' });
    toast('Overgeslagen.', 'Terugzetten', () => doe(() => stuur('overslaan', { afspraak: refLijst(a), soort: 'oefenen', terug: true })));
  }); };
});
