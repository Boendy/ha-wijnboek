// Startscherm: vragen aan jou, de taken van jullie samen, en daaronder alle afspraken van de komende week.
'use strict';
const WAT = { brengen: 'Brengen', halen: 'Halen', erbij: 'Meegaan', oefenen: 'Oefenen', kopen: 'Iets kopen', doen: 'Wie' };

function vraagKaart(t) {
  const druk = D.bezet[t.id] || [], a = t.afspraak && afspraak(t.afspraak.join('\n'));
  return `<div class="kaart"><div class="rij vraag"><b style="font-size:20px;color:var(--kopkleur)">${esc(t.wat)}</b><div class="lab">${groot(zeg(t.op || D.vandaag))}${t.tijd ? ` ${t.tijd}` : ''}${a ? ` · ${esc(a.titel)}` : ''}${t.notitie ? `<br>${esc(t.notitie)}` : ''}</div>
    ${t.op ? `<div class="wrk"><small>Jouw agenda ${dagen(t.op) === 0 ? 'vandaag' : `op ${dagVan(t.op)}`}</small>${druk.length ? druk.map(x => `<div class="tss"><span>${x.tijd ? `${x.tijd}${x.eind ? ` tot ${x.eind}` : ''}` : 'Hele dag'}</span><span>${esc(x.titel)}</span></div>`).join('') : '<div class="vrij">Niets gevonden</div>'}</div>` : '<div style="height:12px"></div>'}
    <div class="twee"><button class="knop" data-a="ja" data-v="${t.id}">Ja, doe ik</button><button class="knop stil" data-a="nee" data-v="${t.id}">Nee, lukt niet</button></div></div></div>`;
}
function taakKort(t) { // met de naam erbij: tik daarop om de taak aan iemand te geven
  const naam = t.status === 'gevraagd' ? `${naamVan(t.wie)}?` : !t.wie ? 'Wie?' : t.wie === D.wie ? 'Jij' : naamVan(t.wie);
  const a = t.afspraak && afspraak(t.afspraak.join('\n')), laat = t.op && t.op < D.vandaag;
  const sub = [t.op ? `${groot(zeg(t.op))}${t.tijd ? ` ${t.tijd}` : ''}` : '', t.notitie || (a ? kopVan(a.titel) : '')].filter(Boolean).join(' · ');
  return `<div class="taak"><button class="tik" type="button" data-a="tik" data-v="${t.id}" aria-label="${esc(t.wat)} gedaan" ${t.status === 'gevraagd' ? 'style="visibility:hidden"' : ''}><span class="vink"></span></button>
    <button class="rij" type="button" data-a="taak" data-v="${t.id}"><span class="n">${esc(t.wat)}${sub ? `<small class="${laat ? 'laat' : ''}">${esc(sub)}</small>` : ''}</span></button>
    <button class="ch voor ${t.wie ? '' : 'open'}" type="button" data-a="geef" data-v="${t.id}" aria-label="Wie doet ${esc(t.wat)}? Nu: ${esc(naam)}">${esc(naam)}</button></div>`;
}
const cadeauRij = a => `<div class="taak"><button class="rij" data-a="afspraak" data-v="${esc(ref(a))}">${bol(a)}<span class="n">Cadeautje nodig?<small>${esc(kopVan(a.titel))} · ${klein(zeg(a.op))}</small></span></button><button class="knopt" data-a="cadeau" data-v="${esc(ref(a))}">Ik doe dit</button></div>`;
const extra = a => a.reden ? ` <em>${esc(klein(a.reden))}</em>` : a.voorstel.includes('oefenen') ? ' <em>nog oefenen plannen</em>' : '';
const perDag = xs => [...new Set(xs.map(x => x.d))].map(d => `<div class="dagk"><b>${groot(dagen(d) < 2 ? zeg(d) : metDag(d))}</b></div><div class="kaart lijst">${xs.filter(x => x.d === d).map(({ a }) => regel(a, d, extra(a))).join('')}</div>`).join('');

SCHERM.overzicht = () => {
  const mijn = D.taken.filter(t => t.wie === D.wie), vragen = mijn.filter(t => t.status === 'gevraagd');
  const nee = D.taken.filter(t => t.status === 'nee' && t.door === D.wie && t.neeOp >= erbij(D.vandaag, -2) && (!t.op || t.op >= D.vandaag));
  const eind = erbij(D.vandaag, 7), straks = erbij(D.vandaag, 21);
  // brengen, halen en meegaan staan al achter de afspraak zelf
  const open = D.taken.filter(t => (t.status === 'open' || (t.status === 'gevraagd' && t.wie !== D.wie)) && !VRIJ.includes(t.soort)).sort(taakVolgorde);
  const taken = open.filter(t => !t.op || t.op < eind || !t.wie), rest = open.length - taken.length;
  const toon_ = D.afspraken.filter(a => a.soort !== 'taak' && a.eindOp >= D.vandaag), cadeaus = toon_.filter(a => a.op < straks && a.voorstel.includes('kopen'));
  const week = [0, 1, 2, 3, 4, 5, 6].map(n => erbij(D.vandaag, n)).flatMap(d => toon_.filter(a => a.op <= d && a.eindOp >= d).map(a => ({ a, d })));
  const later = toon_.filter(a => a.anders && a.op >= eind && a.op < straks).map(a => ({ a, d: a.op }));
  return `${!D.koppeling.agendas.some(a => !a.van) ? `<button class="let" data-a="tab" data-v="meer"><span><b>Google Agenda is nog niet gekoppeld</b><br>Taken geven en afvinken werkt al wel.</span><span class="pijl">›</span></button>` : ''}
    ${vragen.map(t => `<div class="dagk"><span>${esc(naamVan(t.door))} vraagt: kan jij?</span></div>${vraagKaart(t)}`).join('')}
    ${nee.map(t => `<div class="let"><span><b>${esc(naamVan(t.wie))} kan niet</b><br>${esc(t.wat)}, ${zeg(t.op || D.vandaag)}</span><button class="knopt" data-a="neegezien" data-v="${t.id}">Oké</button></div>`).join('')}
    ${taken.length || cadeaus.length || rest ? `<div class="dagk"><b>Te doen</b><button class="knopt" data-a="tab" data-v="taken">${rest ? `Nog ${rest} later` : 'Alle taken'}</button></div>${taken.length || cadeaus.length ? `<div class="kaart">${taken.map(taakKort).join('')}${cadeaus.map(cadeauRij).join('')}</div>` : ''}` : ''}
    ${week.length ? perDag(week) : '<p class="leeg">De komende week staat er niets in de agenda.</p>'}
    ${later.length ? `<div class="kop" style="margin:14px 0 0"><h1>Komt eraan</h1></div>${perDag(later)}` : ''}`;
};
ACTIE.ja = id => doe(async () => {
  Gezien.zet([id]);
  const t = taak(id), wie = naamVan(t.door);
  await stuur(`taak/${id}/antwoord`, { keuze: 'ja' });
  toast(`${wie} krijgt bericht.`, 'Vrij nemen?', () => taakBlad({ soort: 'vrij', wat: 'Vrij nemen van werk', op: t.op, wie: D.wie, afspraak: t.afspraak }));
});
ACTIE.nee = id => doe(async () => { const wie = naamVan(taak(id).door); await stuur(`taak/${id}/antwoord`, { keuze: 'nee' }); toast(`${wie} krijgt bericht dat het niet lukt.`); });
ACTIE.geef = id => {
  const t = taak(id), geef = wie => async () => { await stuur('taak', { ...t, wie, inAgenda: !!t.google }); toast(!wie ? 'Nog van niemand.' : wie === D.wie ? 'Staat bij jouw taken.' : `${naamVan(wie)} krijgt de vraag.`); };
  const f = toon(`${kop('Wie doet het?')}<h1 style="margin-bottom:12px">${esc(t.wat)}</h1><div class="kaart">${[...ikEerst().map(p => [p.id, p.id === D.wie ? 'Ik doe het' : `${p.naam}, kan jij?`]), ['', 'Kiezen we later']].map(([w, n]) => `<button type="button" class="rij" data-w="${esc(w)}"><span class="n">${esc(n)}</span>${(t.wie || '') === w ? '<b>✓</b>' : ''}</button>`).join('')}</div>`);
  f.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) { blad.close(); if (b.dataset.w !== (t.wie || '')) doe(geef(b.dataset.w)); } });
};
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
