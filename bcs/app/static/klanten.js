// Klanten: de lijst, één klant met zijn geschiedenis, en toevoegen, wijzigen, pauzeren en stoppen.
'use strict';
Object.assign(S, { zoek: '', groep: 'actief', klant: null });
const gedaanVan = k => D.beurten.filter(b => b.klant === k.id && b.status === 'gedaan').sort((a, b) => b.op.localeCompare(a.op));
const volgende = k => R.beurten({ ...D, klanten: [k], beurten: D.beurten.filter(b => b.klant === k.id) }, D.vandaag, R.plus(D.vandaag, 200)).find(b => b.status === 'gepland');
const statusTekst = k => k.status === 'gestopt' ? `Gestopt${k.reden ? `: ${esc(k.reden)}` : ''}` : k.status === 'hold' ? `Pauze${k.pauzeTot ? ` tot ${lang(k.pauzeTot)}` : ''}${k.reden ? `: ${esc(k.reden)}` : ''}` : '';
const groepVan = k => k.status === 'hold' && R.loopt(k, D.vandaag) ? 'actief' : k.status; // de pauze is voorbij

function klantLijst() {
  const z = S.zoek.trim().toLowerCase();
  const ks = D.klanten.filter(k => (z || groepVan(k) === S.groep) && (!z || [adres(k), adresVol(k), k.nr, k.notitie, ...Object.values(k.extra)].join(' ').toLowerCase().includes(z)))
    .sort((a, b) => adres(a).localeCompare(adres(b), 'nl', { numeric: true }));
  let vorig = null;
  const html = ks.map(k => {
    const laatste = gedaanVan(k)[0], s = straat(k.straat), eerste = k.straat !== vorig;
    const begin = eerste ? `${vorig === null ? '' : '</div>'}<div class="gkop"><span>${esc(s.straat || s.afk)}</span><span>${aantal(ks.filter(x => x.straat === k.straat).length, 'klant', 'klanten')}</span></div><div class="kaart">` : '';
    vorig = k.straat;
    return `${begin}<button class="rij" data-a="klant" data-v="${k.id}"><span class="n"><span class="adres">${esc(adres(k))}</span><small>Nr ${k.nr} · ${statusTekst(k) || `week ${k.week}, ${DAGEN[k.dag - 1].toLowerCase()}`} · ${laatste ? `laatst ${datum(laatste.op)}` : 'nog geen beurt'}</small></span><span class="bed">${euro(R.prijs(k))}</span><span class="pijl">›</span></button>`;
  }).join('');
  return html ? html + '</div>' : `<p class="leeg">${z ? 'Niets gevonden.' : S.groep === 'actief' ? 'Nog geen klanten. Tik op de plusknop om er een toe te voegen.' : S.groep === 'hold' ? 'Er staat niemand op pauze.' : 'Er zijn nog geen klanten gestopt.'}</p>`;
}
SCHERM.klanten = () => {
  const tel = g => D.klanten.filter(k => groepVan(k) === g).length;
  return `<div class="kop"><h1>Klanten</h1></div><div class="f"><input class="in" id="zoek" type="search" name="zoekterm-q" autocapitalize="none" enterkeyhint="search" ${GEENVUL} placeholder="Zoek op straat, nummer of opmerking" aria-label="Zoeken" value="${esc(S.zoek)}"></div>
  <div class="seg f">${[['actief', 'Actief'], ['hold', 'Pauze'], ['gestopt', 'Gestopt']].map(([v, n]) => `<button data-a="groep" data-v="${v}" ${S.groep === v ? 'aria-current="page"' : ''}>${n} (${tel(v)})</button>`).join('')}</div><button class="knop stil" data-a="tab" data-v="adressen" style="margin-bottom:14px">Leeg, kaartje of nieuwe bewoner (${D.adressen.length})</button><div id="lijst">${klantLijst()}</div>`;
};
ACTIE.groep = v => { S.groep = v; S.zoek = ''; teken(); };
ACTIE.klant = id => { if (blad.open) blad.close(); if (S.tab !== 'klant') S.terug = S.tab; S.klant = id; naar('klant'); };

const veldTekst = (v, w) => v.type === 'janee' ? (w ? 'Ja' : 'Nee') : v.type === 'datum' ? datum(w) : v.type === 'bedrag' ? euro(w) : esc(w);
SCHERM.klant = () => {
  const k = klant(S.klant);
  if (!k) { S.tab = 'klanten'; return SCHERM.klanten(); }
  const bs = onthoud(gedaanVan(k).map(b => ({ ...b, k, vast: b }))), open = R.som(bs.filter(b => !b.betaald)), v = volgende(k);
  if (v) onthoud([v]);
  const rij = (n, w) => w === '' || w === null || w === undefined ? '' : `<div class="rij"><span class="n lab">${n}</span><span style="text-align:right">${w}</span></div>`;
  const jaren = [...new Set(bs.map(b => b.op.slice(0, 4)))];
  return `<button class="knopt" data-a="tab" data-v="${S.terug}">‹ Terug</button><div class="kop"><div><h1>${esc(adres(k))}</h1><span class="lab">Klantnummer ${k.nr}</span></div><button class="knopt" data-a="wijzig" data-v="${k.id}">Wijzig</button></div>
  ${k.status === 'actief' ? '' : `<div class="let"><span><b>${statusTekst(k)}</b></span><button class="knopt" data-a="hervat" data-v="${k.id}">Weer actief</button></div>`}
  ${k.vraag ? `<div class="let"><span><b>${esc(k.vraag)}</b></span><button class="knopt" data-a="vraagklaar" data-v="${k.id}">Klopt zo</button></div>` : ''}
  <div class="getallen"><div><b class="aantal">${bs.length}</b><span>${bs.length === 1 ? 'beurt' : 'beurten'}</span></div><div><b>${euro(R.som(bs))}</b><span>totaal</span></div><div><b>${euro(open)}</b><span>nog te betalen</span></div></div>
  <div class="kaart">${rij('Adres', esc(adresVol(k)))}${rij('Etage', esc(k.etage))}${rij('Tarief', k.tarief === null && k.binnen === 'altijd' ? '' : k.tarief === null ? '<span class="open_">nog invullen</span>' : euro(k.tarief))}${rij('Binnen', k.binnen === 'nooit' ? 'Nee' : `${k.binnen === 'altijd' ? 'Altijd' : 'Soms'}, ${k.binnenTarief === null ? (k.binnen === 'soms' ? 'bedrag per keer' : '<span class="open_">prijs nog invullen</span>') : `dan ${euro(k.binnenTarief)}`}`)}
  ${rij('Betaalt met', BETAAL[k.betaal])}${rij('Planning', `Week ${k.week}, ${DAGEN[k.dag - 1].toLowerCase()}${k.tijd ? ` rond ${k.tijd}` : ''}<br>${RITME[k.ritme]}`)}${v ? `<button class="rij" data-a="beurt" data-v="${v.id}"><span class="n lab">Volgende beurt</span><span>${metDag(v.op)}</span><span class="pijl">›</span></button>` : ''}
  ${rij('Opmerking', esc(k.notitie))}${k.prive ? `<div class="rij">${priveKnop(k)}</div>` : ''}${D.velden.map(x => k.extra[x.id] === undefined ? '' : rij(esc(x.titel), veldTekst(x, k.extra[x.id]))).join('')}</div>
  ${k.status === 'gestopt' ? '' : `<div class="acties"><button class="knop stil" data-a="afspraak" data-v="${k.id}">Extra beurt</button><button class="knop stil" data-a="pauze" data-v="${k.id}">Pauze of stoppen</button></div>`}
  <div class="gkop"><span>Geschiedenis</span></div>
  ${jaren.map(j => { const g = bs.filter(b => b.op.startsWith(j)); return `<div class="gkop"><span>${j}, ${aantal(g.length, 'beurt', 'beurten')}</span><span>${euro(R.som(g))}</span></div><div class="kaart">${g.map(b => `<button class="rij" data-a="beurt" data-v="${b.id}"><span class="n">${datum(b.op)}<small>${BETAAL[b.betaal]}${b.binnen ? ' · ook binnen' : ''} · ${b.betaald ? 'betaald' : '<span class="open_">nog betalen</span>'}${b.notitie ? ` · ${esc(b.notitie)}` : ''}</small></span><span class="bed">${euro(b.bedrag)}</span><span class="pijl">›</span></button>`).join('')}</div>`; }).join('') || '<p class="leeg">Nog geen beurten. Vink je er een af in het overzicht, dan staat hij hier.</p>'}`;
};
ACTIE.vraagklaar = id => doe(() => metTerug('De vraag is afgehandeld.', zet('klanten', id, { ...klant(id), vraag: '' })));
ACTIE.wijzig = id => klantBlad(klant(id));
ACTIE.nieuweklant = () => klantBlad();
ACTIE.afspraak = id => afspraakBlad(klant(id));
ACTIE.hervat = id => doe(() => metTerug(`${adres(klant(id))} is weer actief.`, zet('klanten', id, { ...klant(id), status: 'actief', pauzeTot: null, pauzeOk: false, reden: '' })));

// Een pauze loopt bijna af: melding op het overzicht, tot er een afspraak is of de pauze langer duurt
const pauzeKaart = () => R.pauzeBijna(D.klanten, D.vandaag).map(k => `<button class="let" data-a="pauzeklaar" data-v="${k.id}"><span><b>${esc(adres(k))}: pauze ${k.pauzeTot > D.vandaag ? `tot ${lang(k.pauzeTot)}` : 'is voorbij'}</b><span class="kl">Tik om een nieuwe afspraak te maken</span></span><span class="pijl">›</span></button>`).join('');
ACTIE.pauzeklaar = id => {
  const k = klant(id), begin = k.pauzeTot > D.vandaag ? k.pauzeTot : D.vandaag, eerste = R.naPauze(k, begin);
  const f = toon(`${kop('Nieuwe afspraak', 'Later')}<div class="duim"><h1>${esc(adres(k))}</h1><p class="uitleg">${esc(adresVol(k))}<br>Pauze tot ${lang(k.pauzeTot)}${k.reden ? `, ${esc(k.reden)}` : ''}</p>
    ${invoer('op', 'Eerste beurt', eerste.op, `type="date" min="${D.vandaag}"`)}<p class="uitleg">Volgens de vaste ronde is dat ${metDag(eerste.op)}. Daarna gaat de ronde gewoon door.</p>
    ${FOUT}<button class="knop">Afspraak vastzetten</button><div class="acties"><button type="button" class="knop stil" id="p-langer">Langer pauze</button><button type="button" class="knop stil" id="p-stop">Klant stopt</button></div></div>`, () => {
    const op = f.op.value;
    if (!op || op < D.vandaag) throw new Error('Kies een datum vanaf vandaag.');
    const tot = op < begin ? op : begin, b = R.naPauze(k, tot), bid = R.beurtId(k, b.ronde), w = [zet('klanten', id, { ...k, pauzeTot: tot, pauzeOk: true })];
    if (op !== b.op) w.push(zet('beurten', bid, { klant: id, ronde: b.ronde, op, van: null, status: 'gepland', bedrag: null, binnen: k.binnen === 'altijd', betaal: k.betaal, betaald: null, notitie: '' }));
    return metTerug(`${adres(k)} staat op ${metDag(op)}.`, ...w);
  });
  f.querySelector('#p-langer').onclick = () => ACTIE.pauze(id);
  f.querySelector('#p-stop').onclick = () => { ACTIE.pauze(id); const s = blad.querySelector('[value=gestopt]'); s.checked = true; s.form.onchange(); };
};

const NIEUWESTRAAT = '+nieuw';
// verder: na het bewaren door naar het volgende punt van 'Nog in te vullen'; de vraag is dan afgehandeld
// begin: velden die al ingevuld zijn bij een nieuwe klant; adres: het punt uit de adressenlijst dat daarmee klaar is
function klantBlad(k, verder, begin, adresId) {
  const n = k || { straat: D.straten.length ? D.straten[0].id : NIEUWESTRAAT, huisnr: '', etage: '', tarief: null, binnen: 'nooit', binnenTarief: null, betaal: '', ritme: 4, week: S.week || 1, dag: Math.min(5, R.plaats(D.vandaag).dag), tijd: '', notitie: '', extra: {}, plek: 0, start: 0, status: 'actief', pauzeTot: null, reden: '', prive: '', ...begin };
  const f = toon(`${kop(k ? 'Klant wijzigen' : 'Nieuwe klant')}
    ${verder && n.vraag ? `<div class="let"><span><b>${esc(n.vraag)}</b></span></div>` : ''}${keuzelijst('straat', 'Straat', [...D.straten.map(s => [s.id, s.straat ? `${s.afk}, ${s.straat}` : s.afk]), [NIEUWESTRAAT, 'Nieuwe straat…']], n.straat)}
    <div id="k-straat"><div class="twee">${invoer('afk', 'Afkorting', '', 'maxlength="8" placeholder="Bijvoorbeeld KER"')}${invoer('plaats', 'Plaats', D.straten.length ? D.straten[0].plaats : '', 'maxlength="60"')}</div>${invoer('vol', 'Hele straat', '', 'maxlength="80" placeholder="Bijvoorbeeld Kerkstraat"')}</div>
    <div class="twee">${invoer('huisnr', 'Huisnummer', n.huisnr, 'maxlength="12"')}${invoer('etage', 'Etage (mag leeg)', n.etage, 'maxlength="12"')}</div>
    ${invoer('tarief', 'Tarief (mag later)', veldEuro(n.tarief), 'inputmode="decimal" placeholder="Bijvoorbeeld 7 of 12,50"')}
    ${seg('betaal', 'Betaalt met', [['contant', 'Contant'], ['tikkie', 'Tikkie'], ['bank', 'Bank']], n.betaal)}
    ${seg('binnen', 'Ook binnen zemen', [['nooit', 'Nee'], ['soms', 'Soms'], ['altijd', 'Altijd']], n.binnen)}
    <div id="k-binnen">${invoer('binnenTarief', 'Tarief met binnen erbij', veldEuro(n.binnenTarief), 'inputmode="decimal" placeholder="Mag leeg"')}</div>
    ${seg('ritme', 'Hoe vaak', [[4, '4 weken'], [8, '8 weken'], [12, '12 weken']], n.ritme)}
    ${seg('week', 'Week in de ronde', [1, 2, 3, 4].map(w => [w, w]), n.week)}
    <div class="twee">${keuzelijst('dag', 'Dag', DAGEN.map((d, i) => [i + 1, d]), n.dag)}${invoer('tijd', 'Tijd (mag leeg)', n.tijd, 'type="time"')}</div>
    ${keuzelijst('eerste', k ? 'Volgende beurt' : 'Eerste beurt', [], '')}
    ${invoer('notitie', 'Opmerking', n.notitie, 'maxlength="1000"')}
    ${n.prive ? '<button type="button" class="knopt" id="k-privetoon">Privé-opmerking tonen</button>' : ''}<div id="k-prive" ${n.prive ? 'hidden' : ''}>${invoer('prive', 'Privé-opmerking, pas zichtbaar na een extra tik', n.prive || '', 'maxlength="500" placeholder="Bijvoorbeeld waar de sleutel ligt"')}</div>
    ${D.velden.map(v => { const w = n.extra[v.id], id = `x-${v.id}`; return v.type === 'janee' ? schakelaar(id, esc(v.titel), w) : invoer(id, esc(v.titel), v.type === 'bedrag' ? veldEuro(w) : w, v.type === 'datum' ? 'type="date"' : v.type === 'bedrag' ? 'inputmode="decimal"' : 'maxlength="300"'); }).join('')}
    <p class="uitleg">Iets extra's bijhouden? Maak een eigen kolom bij Meer, rechtsboven.</p>
    ${FOUT}<button class="knop">Opslaan</button>${k && !gedaanVan(k).length ? '<button type="button" class="weg" id="k-weg">Verwijderen</button>' : ''}`, async () => {
    const wijzigingen = [];
    let sid = f.straat.value;
    if (sid === NIEUWESTRAAT) {
      const afk = f.afk.value.trim().toUpperCase();
      if (!afk) throw new Error('Vul een afkorting in voor de straat.');
      if (D.straten.some(s => s.afk === afk)) throw new Error(`${afk} bestaat al. Kies die straat uit de lijst.`);
      sid = nieuwId();
      wijzigingen.push(zet('straten', sid, { afk, straat: f.vol.value, plaats: f.plaats.value }));
    }
    const ritme = Number(f.ritme.value), week = Number(f.week.value), dag = Number(f.dag.value), eerste = Number(f.eerste.value);
    if (!f.huisnr.value.trim()) throw new Error('Vul een huisnummer in.');
    const extra = { ...n.extra };
    for (const v of D.velden) {
      const el = f[`x-${v.id}`];
      extra[v.id] = v.type === 'janee' ? el.checked || null : v.type === 'bedrag' ? leesBedrag(el.value, true) : el.value;
    }
    // Zelfde schema als eerst? Dan blijft de start staan, zodat oude beurten kloppen
    const zelfde = k && ritme === k.ritme && k.start <= eerste && (eerste - k.start) % (ritme / 4) === 0;
    const anderBlok = !k || k.week !== week || k.dag !== dag || k.tijd !== f.tijd.value || k.straat !== sid;
    const item = { ...n, straat: sid, huisnr: f.huisnr.value, etage: f.etage.value, tarief: leesBedrag(f.tarief.value, true), binnen: f.binnen.value, binnenTarief: f.binnen.value === 'nooit' ? null : leesBedrag(f.binnenTarief.value, true),
      betaal: f.betaal.value, ritme, week, dag, tijd: f.tijd.value, start: zelfde ? k.start : eerste, notitie: f.notitie.value, prive: f.prive.value, extra,
      vraag: verder ? '' : n.vraag, plek: anderBlok ? Math.max(0, ...D.klanten.filter(x => x.week === week && x.dag === dag && x.tijd === f.tijd.value).map(x => x.plek)) + 10 : n.plek };
    const id = k ? k.id : nieuwId();
    const dubbel = D.klanten.find(x => x.id !== id && x.status !== 'gestopt' && x.straat === sid && x.huisnr.toLowerCase() === item.huisnr.trim().toLowerCase() && x.etage === item.etage);
    if (dubbel && f.dataset.dubbel !== dubbel.id) { f.dataset.dubbel = dubbel.id; throw new Error(`${adres(dubbel)} staat er al als klant ${dubbel.nr}. Tik nog een keer op Opslaan als dit toch een andere klant is.`); }
    if (adresId) wijzigingen.push(zet('adressen', adresId, null));
    await bewaar(...wijzigingen, zet('klanten', id, item));
    if (verder) return verder();
    if (!k) toast(`${adres(klant(id))} is klant ${klant(id).nr}.`);
  });
  const pas = () => {
    f.querySelector('#k-straat').hidden = f.straat.value !== NIEUWESTRAAT;
    f.querySelector('#k-binnen').hidden = f.binnen.value === 'nooit';
    const week = Number(f.week.value), dag = Number(f.dag.value), ritme = Number(f.ritme.value), r0 = R.eersteRonde(week, dag, D.vandaag);
    const rondes = Array.from({ length: Math.max(3, ritme / 4) }, (_, i) => r0 + i), nu = f.eerste.value;
    const past = k && rondes.find(r => ritme === k.ritme && R.aanDeBeurt(k, r));
    f.eerste.innerHTML = opties(rondes.map(r => { const d = R.datumVan(r, week, dag); return [r, `${dagVan(d)} ${lang(d)}`]; }), rondes.includes(Number(nu)) && nu !== '' ? nu : past ?? r0);
  };
  f.onchange = pas;
  pas();
  if (f.querySelector('#k-privetoon')) f.querySelector('#k-privetoon').onclick = e => { e.target.remove(); f.querySelector('#k-prive').hidden = false; };
  if (f.querySelector('#k-weg')) f.querySelector('#k-weg').onclick = () => { blad.close(); S.tab = 'klanten'; doe(() => metTerug(`${adres(k)} is verwijderd.`, zet('klanten', k.id, null))); };
}
// Privé-opmerking, zoals over een sleutel: pas te lezen na een extra tik
const priveKnop = k => k.prive ? `<button type="button" class="knopt" data-a="toonprive" data-v="${k.id}">Privé-opmerking tonen</button>` : '';
ACTIE.toonprive = (id, knop) => { knop.outerHTML = `<p class="uitleg"><b>${esc(klant(id).prive)}</b></p>`; };

// ---------------------------------------------------------------- adressen zonder klant: leeg, kaartje gebracht, nieuwe bewoner
const ADRES = { nieuw: ['Nieuwe bewoner', 'Langsgaan bij de nieuwe bewoner'], kaartje: ['Kaartje', 'Kaartje gebracht'], leeg: ['Leeg', 'Woning staat leeg'] };
SCHERM.adressen = () => {
  const xs = [...D.adressen].sort((a, b) => adres(a).localeCompare(adres(b), 'nl', { numeric: true }));
  return `<button class="knopt" data-a="tab" data-v="klanten">‹ Klanten</button><div class="kop"><h1>Adressen zonder klant</h1></div><button class="knop" data-a="adres">Adres toevoegen</button>
  ${Object.keys(ADRES).map(s => { const g = xs.filter(x => x.soort === s); return g.length ? `<div class="gkop"><span>${ADRES[s][1]}</span><span>${g.length}</span></div><div class="kaart">${g.map(x => `<button class="rij" data-a="adres" data-v="${x.id}"><span class="n"><span class="adres">${esc(adres(x))}</span><small>${[x.op && datum(x.op), esc(x.notitie)].filter(Boolean).join(' · ')}</small></span><span class="pijl">›</span></button>`).join('')}</div>` : ''; }).join('') || '<p class="leeg">Hier bewaar je lege woningen, waar je een kaartje bracht en nieuwe bewoners.</p>'}`;
};
ACTIE.adres = id => {
  const x = D.adressen.find(a => a.id === id);
  if (!D.straten.length) { toast('Voeg eerst een straat toe bij Meer.'); return; }
  const n = x || { straat: D.straten[0].id, huisnr: '', soort: 'kaartje', op: D.vandaag, notitie: '' };
  const f = toon(`${kop(x ? 'Adres' : 'Nieuw adres')}${keuzelijst('straat', 'Straat', D.straten.map(s => [s.id, s.straat ? `${s.afk}, ${s.straat}` : s.afk]), n.straat)}
    <div class="twee">${invoer('huisnr', 'Huisnummer', n.huisnr, 'maxlength="12"')}${invoer('op', 'Datum (mag leeg)', n.op, 'type="date"')}</div>
    ${seg('soort', 'Wat is er', Object.entries(ADRES).map(([v, t]) => [v, t[0]]), n.soort)}${invoer('notitie', 'Opmerking', n.notitie, 'maxlength="300"')}
    ${FOUT}<button class="knop">Opslaan</button>${x ? '<div class="acties"><button type="button" class="knop stil" id="a-klant">Is klant geworden</button><button type="button" class="knop stil" id="a-weg">Verwijderen</button></div>' : ''}`, () =>
    bewaar(zet('adressen', x ? x.id : nieuwId(), { straat: f.straat.value, huisnr: f.huisnr.value, soort: f.soort.value, op: f.op.value || null, notitie: f.notitie.value })));
  if (!x) return;
  f.querySelector('#a-klant').onclick = () => klantBlad(null, null, { straat: x.straat, huisnr: x.huisnr, notitie: x.notitie }, x.id);
  f.querySelector('#a-weg').onclick = () => { blad.close(); doe(() => metTerug(`${adres(x)} is verwijderd.`, zet('adressen', x.id, null))); };
};

ACTIE.pauze = id => {
  const k = klant(id);
  const f = toon(`${kop('Pauze of stoppen')}<p class="uitleg">${esc(adres(k))}. De geschiedenis blijft altijd bewaard.</p>
    ${seg('soort', 'Wat gebeurt er', [['hold', 'Even pauze'], ['gestopt', 'Klant stopt']], 'hold')}
    <div id="p-tot">${invoer('tot', 'Pauze tot (mag leeg)', k.pauzeTot > D.vandaag ? k.pauzeTot : '', `type="date" min="${D.vandaag}"`)}<p class="uitleg">Twee weken van tevoren zie je een melding op het overzicht. De klant komt pas terug als je zelf een nieuwe afspraak maakt. Zonder datum krijg je geen melding.</p></div>
    <div id="p-bewoner" hidden>${schakelaar('bewoner', 'Later langsgaan bij de nieuwe bewoner', false)}</div>
    ${invoer('reden', 'Reden (mag leeg)', '', 'maxlength="200" placeholder="Bijvoorbeeld verhuisd"')}${FOUT}<button class="knop">Opslaan</button>`, () => {
    const hold = f.soort.value === 'hold';
    const later = !hold && f.bewoner.checked ? [zet('adressen', nieuwId(), { straat: k.straat, huisnr: k.huisnr, soort: 'nieuw', op: D.vandaag, notitie: f.reden.value })] : [];
    return metTerug(`${adres(k)} is ${hold ? 'op pauze gezet' : 'gestopt'}.`, ...later, zet('klanten', id, { ...k, status: f.soort.value, pauzeTot: hold ? f.tot.value || null : null, pauzeOk: false, reden: f.reden.value }));
  });
  f.onchange = () => { f.querySelector('#p-tot').hidden = f.soort.value !== 'hold'; f.querySelector('#p-bewoner').hidden = f.soort.value === 'hold'; };
};
