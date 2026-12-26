// Meer: eigen kolommen, straten, wijzigingen terugdraaien en de voorbeeldklanten.
'use strict';
const TYPE = { tekst: 'Tekst', janee: 'Ja of nee', datum: 'Datum', bedrag: 'Bedrag' };
SCHERM.meer = () => {
  const vb = D.klanten.some(k => k.voorbeeld);
  return `<div class="kop"><h1>Meer</h1></div>
  <div class="gkop"><span>Eigen kolommen bij een klant</span></div><div class="kaart">${D.velden.map(v => `<button class="rij" data-a="veld" data-v="${v.id}"><span class="n">${esc(v.titel)}<small>${TYPE[v.type]}</small></span><span class="pijl">›</span></button>`).join('')}<button class="rij knopt" data-a="veld">+ Kolom toevoegen</button></div>
  <div class="gkop"><span>Straten</span></div><div class="kaart">${D.straten.map(s => `<button class="rij" data-a="straat" data-v="${s.id}"><span class="n">${esc(s.afk)}<small>${esc([s.straat, s.plaats].filter(Boolean).join(', ') || 'Nog niet ingevuld')}</small></span><span class="lab">${aantal(D.klanten.filter(k => k.straat === s.id).length, 'klant', 'klanten')}</span><span class="pijl">›</span></button>`).join('')}<button class="rij knopt" data-a="straat">+ Straat toevoegen</button></div>
  <div class="gkop"><span>App</span></div><div class="kaart"><button class="rij" data-a="inlezen"><span class="n">Klanten inlezen uit een bestand</span><span class="pijl">›</span></button><button class="rij" data-a="geschiedenis"><span class="n">Wijzigingen terugdraaien</span><span class="pijl">›</span></button>
  <button class="rij" data-a="kopie"><span class="n">Back-up<small>${kopieTekst()}</small></span><span class="pijl">›</span></button>
  <button class="rij" data-a="thema"><span class="n">Donkere weergave</span><span class="lab">${Thema.nu() === 'dark' ? 'Aan' : 'Uit'}</span></button>
  ${vb ? '<button class="rij" data-a="wisvoorbeeld"><span class="n" style="color:var(--fout)">Voorbeeldklanten weghalen</span></button>' : ''}
  ${location.pathname.startsWith('/app/') ? '<a class="rij" href="/cdn-cgi/access/logout"><span class="n">Uitloggen</span></a>' : ''}</div>
  <p class="uitleg">Ingelogd als ${esc(D.wie)}.</p>`;
};
ACTIE.thema = () => { Thema.zet(Thema.nu() === 'dark' ? 'light' : 'dark'); teken(); };
function veldBlad(v) {
  const f = toon(`${kop(v ? 'Kolom wijzigen' : 'Nieuwe kolom')}<p class="uitleg">Deze kolom komt bij elke klant te staan. Je vult hem per klant in.</p>${invoer('titel', 'Hoe heet de kolom?', v ? v.titel : '', 'maxlength="40" placeholder="Bijvoorbeeld Hond in huis"')}
    ${v ? `<p class="uitleg">Soort: ${TYPE[v.type].toLowerCase()}</p>` : seg('type', 'Wat vul je in?', Object.entries(TYPE), 'tekst')}${FOUT}<button class="knop">Opslaan</button>${v ? '<button type="button" class="weg" id="v-weg">Kolom verwijderen</button>' : ''}`, async () => {
    await bewaar(zet('velden', v ? v.id : nieuwId(), { titel: f.titel.value, type: v ? v.type : f.type.value }));
    if (!v) toast('De kolom staat nu bij elke klant.');
  });
  if (v) f.querySelector('#v-weg').onclick = () => { blad.close(); doe(() => metTerug(`${v.titel} is verwijderd.`, zet('velden', v.id, null))); };
}
ACTIE.veld = id => veldBlad(id && D.velden.find(v => v.id === id));
ACTIE.straat = id => {
  const s = id && D.straten.find(x => x.id === id), gebruikt = s && (D.klanten.some(k => k.straat === s.id) || D.adressen.some(k => k.straat === s.id));
  const f = toon(`${kop(s ? 'Straat wijzigen' : 'Nieuwe straat')}<div class="twee">${invoer('afk', 'Afkorting', s ? s.afk : '', 'maxlength="8"')}${invoer('plaats', 'Plaats', s ? s.plaats : '', 'maxlength="60"')}</div>${invoer('vol', 'Hele straat', s ? s.straat : '', 'maxlength="80"')}
    ${FOUT}<button class="knop">Opslaan</button>${s && !gebruikt ? '<button type="button" class="weg" id="s-weg">Verwijderen</button>' : ''}`, () => {
    const afk = f.afk.value.trim().toUpperCase();
    if (D.straten.some(x => x.afk === afk && x !== s)) throw new Error(`${afk} bestaat al.`);
    return bewaar(zet('straten', s ? s.id : nieuwId(), { ...s, afk, straat: f.vol.value, plaats: f.plaats.value }));
  });
  if (s && !gebruikt) f.querySelector('#s-weg').onclick = () => { blad.close(); doe(() => metTerug(`${s.afk} is verwijderd.`, zet('straten', s.id, null))); };
};

// ---------------------------------------------------------------- klanten inlezen
ACTIE.inlezen = () => {
  const f = toon(`${kop('Klanten inlezen')}<p class="uitleg">Kies het bestand. Je ziet eerst wat erin staat; er verandert nog niets.</p>
    <label class="knop bestand"><span>Bestand kiezen</span><input type="file" accept=".json,application/json"></label>${FOUT}`);
  f.querySelector('input').onchange = async e => {
    try { inleesBlad(R.leesBestand({ ...D, straten: D.straten.filter(s => !s.voorbeeld), klanten: D.klanten.filter(k => !k.voorbeeld) }, await e.target.files[0].text(), nieuwId, D.vandaag)); } catch (err) { f.querySelector('.fout').textContent = err.message; }
    e.target.value = '';
  };
};
function inleesBlad({ straten, klanten, al, werk }) {
  const afk = new Map([...D.straten, ...straten].map(s => [s.id, s.afk])), voorbeeld_ = D.klanten.some(k => k.voorbeeld);
  const rij = k => `<div class="rij"><span class="n"><span class="adres">${esc(afk.get(k.straat))} ${esc(k.huisnr)}</span><small>${DAGEN[k.dag - 1]}${k.tijd ? ` ${k.tijd}` : ''} · ${RITME[k.ritme]} · ${BETAAL[k.betaal]}${k.vraag ? `<br><span class="open_">${esc(k.vraag)}</span>` : ''}</small></span><span class="bed">${euro(R.prijs(k))}</span></div>`;
  const deel_ = (t, xs) => xs.length ? `<div class="gkop"><span>${t}</span><span>${xs.length}</span></div><div class="kaart">${xs.map(rij).join('')}</div>` : '';
  toon(`${kop('Klanten inlezen')}<p class="uitleg">${aantal(klanten.length, 'nieuwe klant', 'nieuwe klanten')}.${al.length ? ` ${aantal(al.length, 'klant staat', 'klanten staan')} er al in en ${al.length === 1 ? 'blijft' : 'blijven'} zoals ${al.length === 1 ? 'die is' : 'ze zijn'}.` : ''}${voorbeeld_ ? ' De voorbeeldklanten gaan weg.' : ''}${werk.length ? ` Ook ${aantal(werk.length, 'dag', 'dagen')} ander werk.` : ''}</p>
    ${FOUT}<button class="knop" ${klanten.length || werk.length ? '' : 'disabled'}>Inlezen</button>${deel_('Met een vraag', klanten.filter(k => k.vraag))}${deel_('Overige klanten', klanten.filter(k => !k.vraag))}`, async () => {
    if (voorbeeld_) { await api('voorbeeld', 'DELETE'); await laad(); }
    await bewaar(...straten.map(s => zet('straten', s.id, s)), ...klanten.map(k => zet('klanten', k.id, k)), ...werk.map(w => zet('werk', w.id, w)));
    naarNu();
    S.tab = 'overzicht';
    toast(`${aantal(klanten.length, 'klant', 'klanten')} ingelezen.`);
  });
}

// ---------------------------------------------------------------- geschiedenis
let logboek = [];
function logTekst(l) {
  const x = l.erna || l.ervoor || {}, k = l.soort === 'beurten' && klant(x.klant);
  if (l.soort === 'klanten') return `Klant ${straat(x.straat).afk} ${x.huisnr}`;
  if (l.soort === 'beurten') return `Beurt ${k ? adres(k) : ''} op ${x.op ? kort(x.op) : ''}${x.status === 'gedaan' ? ', gedaan' : x.status === 'vervallen' ? ', overgeslagen' : ''}`;
  return { straten: `Straat ${x.afk}`, velden: `Kolom ${x.titel}`, antwoorden: 'Antwoord op een vraag', ideeen: 'Idee', werk: `Ander werk ${x.titel}`, vragen: 'Vraag', adressen: `Adres ${straat(x.straat).afk} ${x.huisnr}` }[l.soort];
}
SCHERM.geschiedenis = () => `<button class="knopt" data-a="tab" data-v="meer">‹ Meer</button><div class="kop"><h1>Wijzigingen</h1></div><p class="uitleg">De laatste 200. Terug zet dit onderdeel zoals het vóór die wijziging was.</p>
  ${logboek.length ? `<div class="kaart">${logboek.map(l => `<div class="rij"><span class="n">${esc(logTekst(l))}<small>${esc(l.actie)}, ${new Date(l.t * 1000).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' })}, ${esc(l.wie)}</small></span><button class="knopt" data-a="terugzetten" data-v="${l.id}">Terug</button></div>`).join('')}</div>` : '<p class="leeg">Er is nog niets gewijzigd.</p>'}`;
ACTIE.geschiedenis = () => doe(async () => { logboek = await api('log'); S.tab = 'geschiedenis'; });
ACTIE.terugzetten = id => doe(async () => { await api(`log/${id}/terug`, 'POST', {}); await laad(); logboek = await api('log'); toast('Teruggezet.'); });

// ---------------------------------------------------------------- voorbeeldklanten, allemaal verzonnen
function voorbeeld() {
  const nu = Math.max(3, R.plaats(D.vandaag).ronde), start = nu - 3, ks = [], bs = [];
  const str = [['VBL', 'Voorbeeldlaan'], ['TES', 'Testplein'], ['PRO', 'Proefstraat']].map(([afk, s]) => ({ id: nieuwId(), afk, straat: s, plaats: 'Voorbeeldstad', voorbeeld: true }));
  const tarieven = [700, 1400, 750, 1000, 1250, 700, 1500], betaal = ['contant', 'tikkie', 'contant', 'bank'];
  // week, dag, tijd, straat, huisnummers
  const plan = [[1, 2, '08:15', 0, [12, 18, 24, 30]], [1, 2, '09:00', 0, [48, 56, 62]], [1, 2, '10:00', 1, [3, 5, 11]], [1, 3, '08:30', 1, [21, 27, 33, 39]], [1, 4, '08:15', 2, [101, 107, 115]],
    [2, 2, '08:30', 2, [140, 144, 152]], [2, 4, '09:00', 0, [71, 75]], [3, 2, '08:15', 1, [60, 64, 70]], [3, 3, '09:00', 2, [8, 14]], [4, 2, '08:30', 0, [90, 94, 98]], [4, 4, '09:30', 2, [200, 210]]];
  let n = 0;
  for (const [week, dag, tijd, s, nummers] of plan) nummers.forEach((h, i) => {
    const ritme = n % 5 === 3 ? 8 : 4, binnen = n % 6 === 2 ? 'soms' : n % 11 === 7 ? 'altijd' : 'nooit', tarief = tarieven[n % 7];
    ks.push({ id: nieuwId(), straat: str[s].id, huisnr: String(h), etage: n % 7 === 4 ? '3e' : '', tarief, binnen, binnenTarief: binnen === 'nooit' ? null : tarief + 500, betaal: betaal[n % 4], ritme, week, dag, tijd, plek: (i + 1) * 10,
      start: start + (ritme === 8 ? n % 2 : 0), status: n === 13 ? 'hold' : n === 21 ? 'gestopt' : 'actief', pauzeTot: null, reden: n === 13 ? 'Verbouwing' : n === 21 ? 'Verhuisd' : '', notitie: n === 5 ? 'Liever na 09.30' : n === 9 ? 'Eerst even bellen' : '', extra: {}, voorbeeld: true });
    n++;
  });
  const proef = { klanten: ks.map(k => ({ ...k, status: 'actief' })), beurten: [] };
  const maandag = R.datumVan(R.plaats(D.vandaag).ronde, R.plaats(D.vandaag).week);
  R.beurten(proef, R.datumVan(start, 1), R.plus(D.vandaag, -1)).forEach((b, i) => {
    const g = R.alsGedaan(b, D.vandaag);
    if (g.betaal !== 'contant' && (b.op < R.plus(maandag, -7) || i % 3 === 0)) g.betaald = R.plus(b.op, 2) > D.vandaag ? D.vandaag : R.plus(b.op, 2);
    bs.push({ id: b.id, ...g });
  });
  const z = (soort, xs) => xs.map(({ id, ...item }) => ({ soort, id, versie: null, item }));
  return [...z('straten', str), ...z('klanten', ks), ...z('beurten', bs)];
}
ACTIE.voorbeeld = () => doe(async () => { await bewaar(...voorbeeld()); toast('De voorbeeldklanten staan erin.'); });
ACTIE.wisvoorbeeld = () => {
  toon(`${kop('Voorbeeld weghalen')}<p class="uitleg">Alle verzonnen klanten en hun beurten gaan weg. Je eigen klanten en je antwoorden bij Vragen blijven staan. Dit kun je niet terugdraaien.</p>${FOUT}<button class="knop">Weghalen</button>`, async () => { await api('voorbeeld', 'DELETE'); await laad(); S.tab = 'overzicht'; toast('De voorbeeldklanten zijn weg.'); });
};
