// Taken per persoon, en het formulier voor een taak.
'use strict';
const VRIJ = ['brengen', 'halen', 'erbij', 'doen']; // staat in de titel van de afspraak, daar wijzig je de tijd
const taakVolgorde = (a, b) => (a.op || '9').localeCompare(b.op || '9') || (a.tijd || '').localeCompare(b.tijd || '') || a.wat.localeCompare(b.wat, 'nl');
// Wat er nieuw is op de tab Taken. Vragen tellen tot je antwoordt, de rest tot je het op dit apparaat hebt gezien.
const Gezien = {
  lees() { try { return JSON.parse(localStorage.getItem('home-gezien')); } catch { return null; } },
  zet(ids) { try { localStorage.setItem('home-gezien', JSON.stringify([...new Set([...(Gezien.lees() || []), ...ids])].slice(-500))); } catch { /* dan blijft het cijfer staan */ } },
};
const zonderOefenen = () => D.afspraken.filter(a => !a.van && a.voorstel.includes('oefenen'));
const vanAnder = () => D.taken.filter(t => t.wie === D.wie && t.status === 'open' && t.door !== D.wie && !(t.afspraak && (afspraak(t.afspraak.join('\n')) || {}).reeks)); // een vaste rit is geen nieuws
function aantalNieuw() {
  if (!Gezien.lees()) Gezien.zet(vanAnder().map(t => t.id)); // de eerste keer is niet alles nieuw
  const gezien = new Set(Gezien.lees()), ids = [...vanAnder().map(t => t.id), ...zonderOefenen().map(ref)];
  return D.taken.filter(t => t.wie === D.wie && t.status === 'gevraagd').length + ids.filter(i => !gezien.has(i)).length;
}
function taakRij(t) {
  const klaar = t.status === 'klaar', laat = !klaar && t.op && t.op < D.vandaag;
  const sub = [t.op ? `${groot(zeg(t.op))}${t.tijd ? ` ${t.tijd}` : ''}` : '', t.notitie, t.status === 'gevraagd' ? `Wacht op ${naamVan(t.wie)}` : t.wie && t.wie !== D.wie ? naamVan(t.wie) : ''].filter(Boolean);
  return `<div class="taak ${klaar ? 'af' : ''}"><button class="tik" type="button" data-a="tik" data-v="${t.id}" aria-pressed="${klaar}" aria-label="${esc(t.wat)} ${klaar ? 'toch niet gedaan' : 'gedaan'}" ${t.status === 'gevraagd' ? 'style="visibility:hidden"' : ''}><span class="vink">${klaar ? '✓' : ''}</span></button>
    <button class="rij" type="button" data-a="taak" data-v="${t.id}"><span class="n">${esc(t.wat)}${sub.length ? `<small class="${laat ? 'laat' : ''}">${sub.map(esc).join(' · ')}</small>` : ''}</span>${!t.wie && !klaar ? '' : '<span class="pijl">›</span>'}</button>
    ${!t.wie && !klaar ? `<button class="knopt" type="button" data-a="pak" data-v="${t.id}">Ik doe dit</button>` : ''}</div>`;
}
SCHERM.taken = () => {
  if (S.van === null) S.van = D.wie;
  const van = id => D.taken.filter(t => (t.wie || '') === id && ['open', 'gevraagd'].includes(t.status)).sort(taakVolgorde);
  const lijst = van(S.van), klaar = D.taken.filter(t => (t.wie || '') === S.van && t.status === 'klaar' && t.klaarOp >= erbij(D.vandaag, -7)).sort((a, b) => b.klaarOp.localeCompare(a.klaarOp));
  const vragen = S.van === D.wie ? lijst.filter(t => t.status === 'gevraagd') : [], rest = lijst.filter(t => !vragen.includes(t));
  const deel = (titel, xs) => xs.length ? `<div class="dagk"><b>${titel}</b><span>${xs.length}</span></div><div class="kaart">${xs.map(taakRij).join('')}</div>` : '';
  const eind = erbij(D.vandaag, 7), toets = S.van === D.wie ? zonderOefenen() : [];
  if (S.van === D.wie) Gezien.zet([...vanAnder().map(t => t.id), ...toets.map(ref)]);
  return `<div class="kop"><h1>Taken</h1><button class="knopt" data-a="nieuwetaak">Nieuwe taak</button></div>
    <div class="seg">${[...ikEerst(), { id: '', naam: 'Wie kan' }].map(p => `<button data-a="van" data-v="${esc(p.id)}" aria-pressed="${S.van === p.id}">${esc(p.naam)} ${van(p.id).length || ''}</button>`).join('')}</div>
    ${vragen.map(t => `<div class="dagk"><span>${esc(naamVan(t.door))} vraagt: kan jij?</span></div>${vraagKaart(t)}`).join('')}
    ${toets.length ? `<div class="dagk"><b>Oefenen plannen</b></div><div class="kaart">${toets.map(a => `<div class="taak"><button class="rij" data-a="afspraak" data-v="${esc(ref(a))}">${bol(a)}<span class="n">${esc(kopVan(a.titel))}<small>${over(a.op)}</small></span></button><button class="knopt" data-a="oefen" data-v="${esc(ref(a))}">Plan</button></div>`).join('')}</div>` : ''}
    ${deel('Vandaag', rest.filter(t => t.op && t.op <= D.vandaag))}${deel('Deze week', rest.filter(t => t.op > D.vandaag && t.op < eind))}${deel('Later', rest.filter(t => t.op >= eind))}${deel('Geen datum', rest.filter(t => !t.op))}
    ${lijst.length || toets.length ? '' : `<p class="leeg">${S.van ? 'Niets te doen.' : 'Hier komen taken die nog van niemand zijn. Wie tijd heeft, pakt er een op.'}</p>`}${deel('Net gedaan', klaar)}`;
};
ACTIE.van = v => { S.van = v; teken(); };
ACTIE.pak = id => doe(() => { const t = taak(id); return stuur('taak', { ...t, wie: D.wie, inAgenda: !!t.google }); });
ACTIE.tik = id => {
  const t = taak(id), klaar = t.status !== 'klaar', oppas = klaar && t.soort === 'oppas' && t.afspraak;
  const af = extra => stuur(`taak/${id}/${klaar ? 'klaar' : 'open'}`, extra);
  const vink = k => stuur(`taak/${id}/${k ? 'klaar' : 'open'}`).catch(e => { if (e.code !== 0 || !WEB) throw e; return vinkLater(id, k); });
  const terug = () => toast(`${klaar ? 'Gedaan.' : 'Staat weer open.'}${zonder ? ' Wordt later bijgewerkt.' : ''}`, 'Terugzetten', () => doe(() => vink(!klaar)));
  if (!oppas) { const open = blad.open; if (open) blad.close(); doe(async () => { await vink(klaar); terug(); }); return; }
  const reeks = (afspraak(t.afspraak.join('\n')) || {}).reeks;
  const f = toon(`${kop('Oppas geregeld')}${invoer('oppas', 'Wie komt er oppassen?', '', 'maxlength="60"')}${reeks ? seg('alle', 'Voor welke keren?', [['ja', 'Alle keren'], ['nee', 'Alleen deze keer']], 'ja') : ''}<p class="uitleg">Dit komt achter de afspraak in Google Agenda.</p>${FOUT}<button class="knop">Gedaan</button>`, async () => { await af({ oppas: f.oppas.value, alle: !!reeks && f.alle.value === 'ja' }); terug(); });
};
function taakBlad(t) {
  const rij = VRIJ.includes(t.soort), wie = [...ikEerst().map(p => [p.id, esc(p.naam)]), ['', 'Wie kan']];
  if (rij) {
    const r = t.afspraak && t.afspraak.join('\n');
    const f = toon(`${kop('Taak', 'Sluit')}<h1>${esc(t.wat)}</h1><p class="uitleg">${groot(zeg(t.op))}${t.tijd ? ` ${t.tijd}` : ''} · ${esc(naamVan(t.wie))}<br>Deze taak hoort bij de afspraak. Verandert de tijd daar, dan verandert hij hier mee.</p>${FOUT}
      ${r && afspraak(r) ? `<button type="button" class="knop" data-a="afspraak" data-v="${esc(r)}">Naar de afspraak</button>` : ''}<button type="button" class="weg" id="t-weg">Toch niet</button>`);
    f.querySelector('#t-weg').onclick = () => { blad.close(); doe(async () => { await stuur(`taak/${t.id}/weg`); toast('Weggehaald, ook uit de agenda.'); }); };
    return;
  }
  const f = toon(`${kop(t.id ? 'Taak wijzigen' : 'Nieuwe taak')}${invoer('wat', 'Wat moet er gebeuren?', t.wat, 'maxlength="120"')}${seg('wie', 'Wie doet het?', wie, t.wie ?? '')}
    <div class="twee">${invoer('op', 'Klaar op', t.op || '', 'type="date"')}${invoer('tijd', 'Tijd', t.tijd || '', 'type="time"')}</div>${invoer('notitie', 'Hoort bij', t.notitie || '', 'maxlength="120" placeholder="Mag leeg blijven"')}
    ${D.personen.some(p => p.melding) ? schakelaar('herinner', 'Blijven herinneren tot het gedaan is', t.herinner !== false) : ''}${t.soort !== 'oefenen' && D.koppeling.agendas.some(a => !a.van) ? schakelaar('inAgenda', 'Ook in de gezinsagenda', !!t.google) : ''}${FOUT}<button class="knop">Opslaan</button>${t.id ? '<button type="button" class="weg" id="t-weg">Taak verwijderen</button>' : ''}`, async () => {
    const naar = f.wie.value, uit = await stuur('taak', { id: t.id, versie: t.versie, soort: t.soort, afspraak: t.afspraak, wat: f.wat.value, wie: naar, op: f.op.value, tijd: f.tijd.value, notitie: f.notitie.value, herinner: f.herinner ? f.herinner.checked : t.herinner, inAgenda: !!(f.inAgenda && f.inAgenda.checked) });
    toast(naar && naar !== D.wie && naar !== t.wie ? `${naamVan(naar)} krijgt de vraag.` : 'Opgeslagen.', ...(t.id ? [] : ['Terugzetten', () => doe(() => stuur(`taak/${uit.id}/weg`))]));
  });
  if (t.id) f.querySelector('#t-weg').onclick = () => { blad.close(); doe(async () => {
    await stuur(`taak/${t.id}/weg`);
    toast('Taak verwijderd.', 'Terugzetten', () => doe(() => stuur('taak', { ...t, id: null, inAgenda: !!t.google })));
  }); };
}
ACTIE.taak = id => taakBlad(taak(id));
ACTIE.nieuwetaak = () => taakBlad({ soort: 'taak', wat: '', wie: S.tab === 'taken' && S.van !== null ? S.van : D.wie });
