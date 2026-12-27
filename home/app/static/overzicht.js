// Startscherm: vragen aan jou, waar je op moet letten, en daaronder alle afspraken van de komende week.
'use strict';
const WAT = { brengen: 'Brengen', halen: 'Halen', erbij: 'Meegaan', oefenen: 'Oefenen', kopen: 'Iets kopen', doen: 'Wie' };

function vraagKaart(t) {
  const druk = D.bezet[t.id] || [], a = t.afspraak && afspraak(t.afspraak.join('\n'));
  return `<div class="kaart"><div class="rij vraag"><b style="font-size:20px;color:var(--kopkleur)">${esc(t.wat)}</b><div class="lab">${groot(zeg(t.op || D.vandaag))}${t.tijd ? ` ${t.tijd}` : ''}${a ? ` · ${esc(a.titel)}` : ''}${t.notitie ? `<br>${esc(t.notitie)}` : ''}</div>
    ${t.op ? `<div class="wrk"><small>Jouw agenda ${dagen(t.op) === 0 ? 'vandaag' : `op ${dagVan(t.op)}`}</small>${druk.length ? druk.map(x => `<div class="tss"><span>${x.tijd ? `${x.tijd}${x.eind ? ` tot ${x.eind}` : ''}` : 'Hele dag'}</span><span>${esc(x.titel)}</span></div>`).join('') : '<div class="vrij">Niets gevonden</div>'}</div>` : '<div style="height:12px"></div>'}
    <div class="twee"><button class="knop" data-a="ja" data-v="${t.id}">Ja, doe ik</button><button class="knop stil" data-a="nee" data-v="${t.id}">Nee, lukt niet</button></div></div></div>`;
}
const LETOP = 14; // zoveel dagen vooruit
function letOp(a) { // wat er voor deze afspraak nog moet gebeuren, van wie dan ook: { tekst, knop } of niets
  const ts = takenBij(a).filter(t => t.status !== 'klaar'), oefen = ts.filter(t => t.soort === 'oefenen' && t.op >= D.vandaag).sort(taakVolgorde);
  const regel_ = ts.filter(t => !VRIJ.includes(t.soort) && t.soort !== 'oefenen'), vraag = ts.filter(t => VRIJ.includes(t.soort) && t.status === 'gevraagd');
  const uit = [];
  if (a.voorstel.includes('oefenen')) uit.push('nog geen oefenmoment gepland');
  else if (oefen.length) uit.push(`oefenen ${klein(zeg(oefen[0].op))}${oefen[0].tijd ? ` ${oefen[0].tijd}` : ''}${oefen.length > 1 ? `, daarna nog ${oefen.length - 1} keer` : ''}`);
  if (regel_.length) uit.push(`nog niet geregeld: ${regel_.map(t => klein(t.wat).replace(/ regelen$/, '')).join(', ')}`);
  if (a.voorstel.includes('kopen')) uit.push('cadeautje nodig?');
  if (vraag.length) uit.push(`nog geen antwoord wie ${vraag.map(t => ({ brengen: 'brengt', halen: 'haalt', erbij: 'meegaat', doen: 'het doet' })[t.soort]).join(' en ')}`);
  if (!uit.length) return null;
  const knop = a.voorstel.includes('oefenen') ? ['oefen', ref(a), 'Plan'] : regel_.length === 1 && regel_[0].status !== 'gevraagd' ? ['tik', regel_[0].id, 'Geregeld'] : a.voorstel.includes('kopen') && !regel_.length ? ['cadeau', ref(a), 'Ik doe dit'] : null;
  return { a, tekst: uit.join(' · '), knop };
}
const letOpRij = ({ a, tekst, knop }) => `<div class="taak"><button class="rij" data-a="afspraak" data-v="${esc(ref(a))}">${bol(a)}<span class="n">${esc(kopVan(a.titel))}<small><b class="${dagen(a.op) < 2 ? 'haast' : ''}">${groot(zeg(a.op))}</b> · ${esc(tekst)}</small></span>${knop ? '' : '<span class="pijl">›</span>'}</button>${knop ? `<button class="knopt" data-a="${knop[0]}" data-v="${esc(knop[1])}">${knop[2]}</button>` : ''}</div>`;
const extra = a => a.reden ? ` <em>${esc(klein(a.reden))}</em>` : '';
const perDag = xs => [...new Set(xs.map(x => x.d))].map(d => `<div class="dagk"><b>${groot(dagen(d) < 2 ? zeg(d) : metDag(d))}</b></div><div class="kaart lijst">${xs.filter(x => x.d === d).map(({ a }) => regel(a, d, extra(a))).join('')}</div>`).join('');

SCHERM.overzicht = () => {
  const mijn = D.taken.filter(t => t.wie === D.wie), vragen = mijn.filter(t => t.status === 'gevraagd');
  const nee = D.taken.filter(t => t.status === 'nee' && t.door === D.wie && t.neeOp >= erbij(D.vandaag, -2) && (!t.op || t.op >= D.vandaag));
  const eind = erbij(D.vandaag, 7), straks = erbij(D.vandaag, 21);
  const toon_ = D.afspraken.filter(a => a.soort !== 'taak' && a.eindOp >= D.vandaag), let_ = toon_.filter(a => !a.vervallen && a.op < erbij(D.vandaag, LETOP + 1)).map(letOp).filter(Boolean);
  const week = [0, 1, 2, 3, 4, 5, 6].map(n => erbij(D.vandaag, n)).flatMap(d => toon_.filter(a => a.op <= d && a.eindOp >= d).map(a => ({ a, d })));
  const later = toon_.filter(a => a.anders && a.op >= eind && a.op < straks).map(a => ({ a, d: a.op }));
  return `${!D.koppeling.agendas.some(a => !a.van) ? `<button class="let" data-a="tab" data-v="meer"><span><b>Google Agenda is nog niet gekoppeld</b><br>Taken geven en afvinken werkt al wel.</span><span class="pijl">›</span></button>` : ''}
    ${vragen.map(t => `<div class="dagk"><span>${esc(naamVan(t.door))} vraagt: kan jij?</span></div>${vraagKaart(t)}`).join('')}
    ${nee.map(t => `<div class="let"><span><b>${esc(naamVan(t.wie))} kan niet</b><br>${esc(t.wat)}, ${zeg(t.op || D.vandaag)}</span><button class="knopt" data-a="neegezien" data-v="${t.id}">Oké</button></div>`).join('')}
    <div class="dagk"><b>Let op</b></div><div class="kaart">${let_.length ? let_.map(letOpRij).join('') : '<div class="rij"><span class="n">Alles is geregeld<small>Voor de komende twee weken hoef je nergens aan te denken</small></span></div>'}</div>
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
