'use strict';
// Potjes: een groep posten waar je samen voor spaart. Gekoppeld aan een spaarrekening loopt het saldo elke maand vanzelf op;
// het overmaken doe je in de app van je bank. De rekenregels staan in reken.js bij 'potjes met inleg'.

const bedragTekst = c => (c / 100).toFixed(2).replace('.', ',');
const inhoud = ({ id, versie, ...item }) => item;
const potRekening = pot => D.rekeningen.find(r => r.id === pot.rekening);
const opRekening = r => D.potjes.filter(p => R.gekoppeld(p) && p.rekening === r.id);
const inPotjes = r => opRekening(r).reduce((t, p) => t + R.potStand(p, D.vandaag), 0);
const vrijOp = r => R.rekStand(r, D.potjes, D.vandaag) - inPotjes(r);
const aantalPotjes = r => { const n = opRekening(r).length; return `${n} ${n === 1 ? 'potje' : 'potjes'}`; };
const alleenPotjes = r => Math.abs(vrijOp(r)) < 100; // er staat geen ander spaargeld op
// Dingen die bij elkaar horen gaan in één keer naar de server: alles of niets
const samen = async zet => api('samen', 'POST', { zet: await Promise.all(zet.map(async x => ({ ...x, item: x.item && await inpakken(x.soort, x.id, x.item) }))) });
const rekeningZet = (r, erbij = 0) => ({ soort: 'rekeningen', id: r.id, versie: r.versie, item: R.legVast(r, D.potjes, D.vandaag, erbij) });
const potZet = (pot, nieuw) => ({ soort: 'potjes', id: pot.id, versie: pot.versie, item: { ...inhoud(pot), ...nieuw } });
// Nieuw saldo voor een potje; 'erbij' is wat er daardoor op de rekening zelf bij komt of af gaat
const zetSaldo = (pot, saldo, erbij, nieuw = {}) => {
  const r = potRekening(pot);
  return [potZet(pot, { saldo, saldoOp: D.vandaag, ...nieuw }), ...(r ? [rekeningZet(r, erbij)] : [])];
};
const maandNaam = m => MND[Number(m.slice(5)) - 1];
const dagNaam = d => (d === 31 ? 'de laatste dag van de maand' : `de ${d}e`);
const openRekeningen = () => D.potjes.flatMap(pot => R.teBetalen(pot, D.posten, D.vandaag).map(x => ({ ...x, pot })));
const betaalMelding = ({ p, maand, pot }) => `<button class="let" data-a="betaald" data-v="${pot.id}/${p.id}/${maand}"><span><b>${esc(p.naam)} betaald?</b><span class="kl">${exact(p.bedrag)} in ${maandNaam(maand)}, uit potje ${esc(pot.naam)}</span></span><span class="pijl">›</span></button>`;

// ---------------------------------------------------------------- schermen
const potRij = (pot, bij = '') => {
  const b = R.potje(pot, D.posten, D.vandaag), vast_ = R.gekoppeld(pot), stand = vast_ ? R.potStand(pot, D.vandaag) : b.hoort;
  return `<button class="rij ${bij}" data-a="pot" data-v="${pot.id}"><span class="n">${esc(pot.naam)}<small>${vast_ ? exact(pot.inleg) : euro(b.nodig || b.inleg)} per maand</small></span>${stand === null ? '' : `<span class="bed">${euro(stand)}${vast_ ? '' : '<small>hoort erin</small>'}</span>`}<span class="pijl">›</span></button>`;
};
// Spaarrekening in Vermogen: met potjes klapt hij open, zonder potjes ga je er meteen heen
const openRek = new Set();
function rekeningRij(r) {
  const potjes = opRekening(r), open = openRek.has(r.id), vrij = vrijOp(r);
  const sub = potjes.length ? `${aantalPotjes(r)}${vrij >= 100 ? `, ${euro(vrij)} vrij` : ''}` : `bijgewerkt ${kortDag(r.standen[r.standen.length - 1].op)}`;
  return `<button class="rij" data-a="${potjes.length ? 'klap' : 'rekening'}" data-v="${r.id}" ${potjes.length ? `aria-expanded="${open}"` : ''}><span class="n">${esc(r.naam)}<small>${sub}</small></span><span class="bed">${euro(R.rekStand(r, D.potjes, D.vandaag))}</span><span class="pijl">›</span></button>`
    + (potjes.length && open ? `${potjes.map(p => potRij(p, 'onder')).join('')}<button class="rij onder" data-a="rekening" data-v="${r.id}"><span class="n nieuwrij">Rekening openen</span></button>` : '');
}
// Potjes waar nog geen rekening bij gekozen is
function lossePotjes() {
  const los = D.potjes.filter(p => !R.gekoppeld(p) || !potRekening(p));
  return los.length ? `<div class="gkop"><span>Potjes zonder spaarrekening</span></div><div class="kaart">${los.map(p => potRij(p)).join('')}</div>` : '';
}
const potKop = pot => `${rekId && pot.rekening === rekId ? `<button class="knopt" data-a="rekening" data-v="${rekId}">‹ ${esc(potRekening(pot).naam)}</button>` : potVan === 'posten' ? '<button class="knopt" data-a="kant" data-v="kosten">‹ Kosten</button>' : '<button class="knopt" data-a="tab" data-v="vermogen">‹ Vermogen</button>'}<div class="kop"><h1>${esc(pot.naam)}</h1><button class="knopt" data-a="potwijzig" data-v="${pot.id}">Wijzig</button></div>`;
const maandMelding = b => b.zonderMaand.length ? `<button class="let" data-a="post" data-v="${b.zonderMaand[0].id}"><span><b>Vul de betaalmaand in bij ${esc(b.zonderMaand[0].naam)}</b><span class="kl">${b.zonderMaand.length > 1 ? `Nog ${b.zonderMaand.length} posten tellen` : 'Deze post telt'} niet mee in wat er nu in hoort te zitten.</span></span><span class="pijl">›</span></button>` : '';
function potScherm(pot) {
  if (R.gekoppeld(pot)) return spaarpotScherm(pot);
  const b = R.potje(pot, D.posten, D.vandaag);
  const verschil = pot.saldo !== null && b.hoort !== null && !b.zonderMaand.length ? pot.saldo - b.hoort : null;
  return `${potKop(pot)}
  <div class="lab">${b.hoort === null ? 'Per maand' : 'Zou er nu in moeten zitten'}</div><div class="groot">${euro(b.hoort === null ? b.nodig || b.inleg : b.hoort)}</div>
  <p class="lab" style="margin:4px 0 18px">${b.nodig ? `Nodig is ${euro(b.nodig, 2)} per maand.` : ''}${b.heeftInleg ? ` Je spaart ${euro(b.inleg, 2)} per maand.` : ''}
  ${pot.saldo === null ? '' : `<br>Er zit ${euro(pot.saldo)} in${pot.saldoOp ? ` (${datum(pot.saldoOp)})` : ''}`}${verschil === null ? (pot.saldo === null ? '' : '.') : `, dat is ${Math.abs(verschil) < 100 ? 'precies genoeg' : euro(Math.abs(verschil)) + (verschil < 0 ? ' te weinig' : ' extra')}.`}</p>
  <button class="knop" data-a="koppel" data-v="${pot.id}" style="margin-bottom:14px">Geld opzij zetten</button>
  <p class="uitleg">Kies een spaarrekening en een bedrag per maand. Poen houdt dan bij wat er in dit potje zit.</p>
  ${maandMelding(b)}
  <div class="kaart">${b.posten.map(p => {
    const g = R.groep(p.categorie) === 'sparen' ? null : R.gespaard(p, D.vandaag);
    return `<button class="pp" data-a="post" data-v="${p.id}"><span class="tss"><span>${esc(p.naam)}</span><b class="bed">${euro(g ? g.bedrag : R.perMaand(p), g ? 0 : 2)}</b></span>${g ? `<span class="streep" style="display:block"><i style="background:var(--sparen);width:${g.bedrag / p.bedrag * 100}%"></i></span>` : ''}<span class="kl">${g ? `${exact(p.bedrag)} ${g.overMaanden ? 'in ' + MND[(Number(D.vandaag.slice(5, 7)) - 1 + g.overMaanden) % 12] : 'deze maand'}` : 'per maand'}</span></button>`;
  }).join('') || '<p class="leeg">Dit potje is leeg.</p>'}</div>
  <button class="knop stil" data-a="regel" data-v="${pot.id}">Regel toevoegen</button>`;
}
function spaarpotScherm(pot) {
  const b = R.potje(pot, D.posten, D.vandaag), r = potRekening(pot), open = R.teBetalen(pot, D.posten, D.vandaag);
  const tekort = open.length ? 0 : R.tekort(pot, D.posten, D.vandaag), wijkt = b.nodig - pot.inleg >= 100 || R.maandkosten(pot, D.posten) !== pot.maandelijks;
  const [volgende] = R.inlegDagen(D.vandaag, `${Number(D.vandaag.slice(0, 4)) + 1}-12-31`, pot.dag), nu = Number(D.vandaag.slice(5, 7));
  const melding = (actie, titel, sub) => `<button class="let" data-a="${actie}" data-v="${pot.id}"><span><b>${titel}</b><span class="kl">${sub}</span></span><span class="pijl">›</span></button>`;
  return `${potKop(pot)}<div class="lab">Zit er nu in</div><div class="groot">${euro(R.potStand(pot, D.vandaag))}</div>
  <p class="lab" style="margin:4px 0 18px">${r ? `Staat op ${esc(r.naam)}.` : 'De spaarrekening is verwijderd.'} Op ${lang(volgende).replace(/ \d+$/, '')} komt er ${exact(pot.inleg)} bij.</p>
  ${open.map(x => betaalMelding({ ...x, pot })).join('')}
  ${r ? '' : melding('koppel', 'Kies een andere spaarrekening', 'Dan telt dit potje weer mee in je vermogen.')}
  ${wijkt ? melding('koppel', 'Je inleg klopt niet meer', `Voor deze posten is ${euro(b.nodig, 2)} per maand nodig. Je legt ${exact(pot.inleg)} in.`)
    : tekort ? melding('stort', `Zet eenmalig ${euro(tekort)} extra opzij`, 'Dan heb je op tijd genoeg voor elke rekening. Tik hier als je het hebt gedaan.') : ''}
  ${maandMelding(b)}
  <div class="kaart">${b.posten.map(p => {
    const g = R.groep(p.categorie) === 'sparen' ? null : R.gespaard(p, D.vandaag), klaar = g && !open.some(x => x.p.id === p.id);
    const over = g && (g.overMaanden || (klaar ? { kwartaal: 3, jaar: 12 }[p.freq] : 0));
    return `<button class="rij" data-a="post" data-v="${p.id}"><span class="n">${esc(p.naam)}<small>${g ? `betalen ${over ? 'in ' + MND[(nu - 1 + over) % 12] : 'deze maand'}` : FREQ[p.freq]}</small></span><span class="bed">${exact(p.bedrag)}</span></button>`;
  }).join('')}${R.spaarInleg(pot, D.posten) ? `<div class="rij"><span class="n">Sparen<small>per maand</small></span><span class="bed">${exact(R.spaarInleg(pot, D.posten))}</span></div>` : b.posten.length ? '' : '<p class="leeg">Dit potje is leeg.</p>'}</div>
  <button class="knop" style="margin-bottom:12px" data-a="regel" data-v="${pot.id}">Regel toevoegen</button>
  <button class="knop stil" data-a="koppel" data-v="${pot.id}">Inleg of saldo aanpassen</button>`;
}

// Eén spaarrekening met de potjes die erop staan
function rekeningScherm(r) {
  const potjes = opRekening(r), vrij = vrijOp(r), dagen = [...new Set(potjes.map(p => p.dag))].sort((a, b) => a - b);
  const inleg = dagen.map(d => `${exact(potjes.filter(p => p.dag === d).reduce((t, p) => t + p.inleg, 0))} op ${dagNaam(d)}`);
  return `<button class="knopt" data-a="tab" data-v="vermogen">‹ Vermogen</button><div class="kop"><h1>${esc(r.naam)}</h1><button class="knopt" data-a="rekwijzig" data-v="${r.id}">Wijzig</button></div>
  <div class="lab">Staat er nu op</div><div class="groot">${euro(R.rekStand(r, D.potjes, D.vandaag))}</div>
  <p class="lab" style="margin:4px 0 18px">${potjes.length ? `Elke maand leg je in: ${inleg.join(' en ')}.` : 'Verdeel dit geld in potjes, bijvoorbeeld voor je auto of vakantie.'}</p>
  ${vrij <= -100 ? `<button class="let" data-a="rekwijzig" data-v="${r.id}"><span><b>Er staat te weinig op deze rekening</b><span class="kl">In je potjes zit samen ${euro(-vrij)} meer. Klopt het saldo nog?</span></span><span class="pijl">›</span></button>` : ''}
  ${potjes.length ? `<div class="kaart">${potjes.map(p => `<button class="rij" data-a="pot" data-v="${p.id}"><span class="n">${esc(p.naam)}<small>${exact(p.inleg)} per maand</small></span><span class="bed">${euro(R.potStand(p, D.vandaag))}</span><span class="pijl">›</span></button>`).join('')}
  ${vrij >= 100 ? `<div class="rij"><span class="n">Niet in een potje</span><span class="bed">${euro(vrij)}</span></div>` : ''}</div>` : ''}
  <button class="knop" data-a="potbij" data-v="${r.id}">Potje toevoegen</button>
  ${losSparen().length ? `<button class="knop stil" style="margin-top:12px" data-a="omzet" data-v="${r.id}">Spaarposten omzetten in potjes</button>` : ''}
  <button class="knop stil" style="margin-top:12px" data-a="rekwijzig" data-v="${r.id}">Saldo bijwerken</button>`;
}

// ---------------------------------------------------------------- formulieren
// Nieuwe regel in een potje: hij komt ook bij je kosten te staan, en de inleg gaat evenveel omhoog
async function regelInPot(pot, item) {
  if (item.categorie === 'Inkomen') throw new Error('Kies een andere categorie: inkomen hoort niet in een potje.');
  const p = { id: nieuwId(), ...item }, meer = { ...pot, posten: [...pot.posten, p.id] };
  const zet = { soort: 'posten', id: p.id, versie: null, item };
  if (!R.gekoppeld(pot)) { await samen([zet, potZet(pot, { posten: meer.posten })]); return; }
  const inleg = pot.inleg + Math.round(R.perMaand(p));
  await samen([zet, ...zetSaldo(pot, R.potStand(pot, D.vandaag), 0,
    { posten: meer.posten, inleg, maandelijks: R.maandkosten(meer, [...D.posten, p]), betaald: R.metBetaald(meer, D.vandaag) })]);
  toast(`Je inleg gaat ${exact(inleg - pot.inleg)} per maand omhoog. Verhoog ook de overboeking in de app van je bank.`);
}
function potBlad(pot, ids) {
  const f = toon(`${kop(pot ? 'Potje wijzigen' : 'Potje maken')}
  ${!pot && D.potjes.length ? `<div class="f"><label for="p-doel">Waar moeten deze posten in?</label><select class="in" id="p-doel" name="doel">${opties([['', 'Nieuw potje'], ...D.potjes.map(x => [x.id, x.naam])], '')}</select></div>` : ''}
  <div class="f" id="p-naam"><label for="potwat">Waar is het potje voor?</label><input class="in" id="potwat" name="pot" ${GEENVUL} maxlength="80" placeholder="Bijvoorbeeld Huis en auto" value="${pot ? esc(pot.naam) : ''}"></div>
  ${pot && !R.gekoppeld(pot) ? `<div class="f"><label for="potsaldo">Wat zit er nu echt in? (mag leeg blijven)</label><input class="in" id="potsaldo" name="saldo" inputmode="decimal" ${GEENVUL} value="${pot.saldo === null ? '' : bedragTekst(pot.saldo)}"></div>` : ''}
  ${pot ? `<div class="f"><span class="l">Posten in dit potje</span><div class="kaart">${pot.posten.map(post).filter(Boolean).map(p => `<label class="schak" style="font-weight:400;margin:0">${esc(p.naam)}<input type="checkbox" name="in" value="${p.id}" checked></label>`).join('') || '<p class="leeg">Geen</p>'}</div></div>` : ''}
  <div class="fout" role="alert"></div><button class="knop">Opslaan</button>${pot ? '<button type="button" class="weg">Potje verwijderen</button>' : ''}`, async () => {
    const doel = pot || (f.doel && D.potjes.find(x => x.id === f.doel.value));
    const id = doel ? doel.id : nieuwId();
    const item = doel ? { ...inhoud(doel), posten: [...doel.posten, ...(ids || []).filter(i => !doel.posten.includes(i))] } : { naam: f.pot.value, posten: ids, saldo: null, saldoOp: null };
    if (pot) {
      item.naam = f.pot.value;
      const uit = new Set([...f.querySelectorAll('[name=in]')].filter(i => !i.checked).map(i => i.value));
      item.posten = pot.posten.filter(i => !uit.has(i));
    }
    if (pot && f.saldo) {
      const s = f.saldo.value.trim() ? R.leesBedrag(f.saldo.value) : null;
      if (f.saldo.value.trim() && s === null) throw new Error('Vul een geldig bedrag in, of laat het leeg.');
      if (s !== pot.saldo) Object.assign(item, { saldo: s, saldoOp: s === null ? null : D.vandaag });
    }
    item.naam = item.naam.trim();
    if (!item.naam) throw new Error('Vul in waar het potje voor is.');
    if (R.gekoppeld(item)) item.betaald = R.metBetaald(item, D.vandaag);
    await bewaar('potjes', id, doel ? doel.versie : null, item);
    if (kies) potVan = 'posten';
    kies = null; tab = 'potje'; potId = id; naarBoven();
  });
  if (f.doel) f.doel.onchange = () => { $('#p-naam').hidden = !!f.doel.value; };
  if (pot) f.querySelector('.weg').onclick = () => { blad.close(); potId = null; doe(async () => {
    const r = R.gekoppeld(pot) && potRekening(pot);
    if (r) { await samen([rekeningZet(r)]); await laad(); } // het geld blijft op de rekening staan
    await verwijder('potjes', pot);
  }); };
  else if (!f.doel) begin(f.pot);
}
// Spaarrekening, inleg en dag kiezen, of later aanpassen. Een potje zonder id is nieuw en krijgt hier ook zijn omschrijving en kosten.
function koppelBlad(pot) {
  const was = R.gekoppeld(pot), nieuwPot = !pot.id;
  let b = R.potje(pot, D.posten, D.vandaag), inlegZelf = false;
  const stand = was ? R.potStand(pot, D.vandaag) : pot.saldo || 0;
  const voorstel = () => { const c = Math.max(b.inleg, Math.ceil(b.nodig / 100) * 100); return c ? bedragTekst(c) : ''; }, NIEUWE = '+nieuw';
  const oud = was && potRekening(pot), vast_ = pot.rekening || (D.rekeningen.slice().sort((a, c) => opRekening(c).length - opRekening(a).length)[0] || {}).id;
  const anderen = id => D.potjes.filter(p => R.gekoppeld(p) && p.rekening === id && p.id !== pot.id);
  const eersteDag = id => (anderen(id)[0] || {}).dag || 1; // zelfde dag als de andere potjes: dan is één overboeking genoeg
  const inPot = new Set(D.potjes.flatMap(p => p.posten));
  const kosten = nieuwPot ? D.posten.filter(p => p.categorie !== 'Inkomen' && !inPot.has(p.id)).sort((a, c) => (a.freq === 'maand') - (c.freq === 'maand') || a.naam.localeCompare(c.naam, 'nl')) : [];
  const f = toon(`${kop(nieuwPot ? 'Nieuw potje' : was ? 'Inleg en saldo' : 'Geld opzij zetten')}
  ${nieuwPot ? `<div class="f"><label for="k-wat">Waar is het potje voor?</label><input class="in" id="k-wat" name="wat" ${GEENVUL} maxlength="80" placeholder="Bijvoorbeeld Vakantie"></div>` : ''}
  ${kosten.length ? `<details class="f"><summary>Kosten die je hieruit betaalt (hoeft niet)</summary><div class="kaart">${kosten.map(p => `<label class="schak" style="font-weight:400;margin:0"><span>${esc(p.naam)}<small class="kl" style="display:block">${exact(p.bedrag)} ${FREQ[p.freq]}</small></span><input type="checkbox" name="in" value="${p.id}"></label>`).join('')}</div></details>` : ''}
  <div class="f"><label for="k-rek">Op welke spaarrekening staat het geld?</label><select class="in" id="k-rek" name="rek">${opties([...D.rekeningen.map(r => [r.id, r.naam]), [NIEUWE, 'Nieuwe spaarrekening…']], vast_)}</select></div>
  <div class="f" id="k-nieuwvak"><label for="k-nieuw">Nieuwe spaarrekening</label><input class="in" id="k-nieuw" name="nieuw" ${GEENVUL} maxlength="80" value="Spaarrekening"></div>
  <div class="twee"><div class="f"><label for="k-inleg">Inleg per maand</label><input class="in" id="k-inleg" name="inleg" ${cijfers} ${GEENVUL} value="${was && pot.inleg >= b.nodig ? bedragTekst(pot.inleg) : voorstel()}"></div>
  <div class="f"><label for="k-dag">Elke maand op</label><select class="in" id="k-dag" name="dag">${opties([...Array.from({ length: 28 }, (_, i) => [i + 1, `dag ${i + 1}`]), [31, 'laatste dag']], pot.dag || eersteDag(vast_))}</select></div></div>
  <div class="f"><label for="k-saldo">Wat zit er nu al in dit potje?</label><input class="in" id="k-saldo" name="saldo" ${cijfers} ${GEENVUL} value="${bedragTekst(stand)}"></div>
  <div class="f" id="k-alvak"><span class="l" id="k-altekst"></span><div class="seg">${[['ja', 'Ja, telt al mee'], ['nee', 'Nee, komt erbij']].map(([v, n], i) => `<label><input type="radio" name="al" value="${v}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</div></div>
  <p class="uitleg" id="k-uit" aria-live="polite"></p>
  <div class="fout" role="alert"></div><button class="knop">Opslaan</button>${was ? '<button type="button" class="weg">Stoppen met inleggen</button>' : ''}`, async () => {
    const nieuw = lees();
    if (nieuwPot && !f.wat.value.trim()) throw new Error('Vul in waar het potje voor is.');
    if (!nieuw) throw new Error('Vul geldige bedragen in, bijvoorbeeld 50 of 50,00.');
    if (nieuwPot) Object.assign(nieuw, { naam: f.wat.value.trim(), posten: pot.posten });
    const zet = [], naar = f.rek.value, verhuist = oud && naar !== oud.id;
    if (naar === NIEUWE) {
      const naam = f.nieuw.value.trim();
      if (!naam) throw new Error('Vul in hoe de spaarrekening heet.');
      nieuw.rekening = nieuwId();
      zet.push({ soort: 'rekeningen', id: nieuw.rekening, versie: null, item: { naam, standen: [{ op: D.vandaag, bedrag: nieuw.saldo }] } });
    } else nieuw.rekening = naar;
    if (vraagt(nieuw)) {
      const r = D.rekeningen.find(x => x.id === naar);
      if (f.al.value === 'nee') zet.push(rekeningZet(r, nieuw.saldo));
      else if (nieuw.saldo > vrijOp(r) + 99) throw new Error(`Op ${r.naam} staat ${euro(Math.max(0, vrijOp(r)))} die nog niet in een potje zit.`);
    }
    // Staan er alleen potjes op de rekening, dan gaat een verbeterd saldo daar meteen mee
    if (verhuist && alleenDit()) zet.push({ soort: 'rekeningen', id: oud.id, versie: oud.versie, item: null });
    else if (oud) zet.push(rekeningZet(oud, !alleenPotjes(oud) ? 0 : verhuist ? -stand : nieuw.saldo - stand));
    await samen([nieuwPot ? { ...potZet(pot, nieuw), id: nieuwId(), versie: null } : potZet(pot, nieuw), ...zet]);
    if (nieuwPot) { tab = 'vermogen'; rekId = nieuw.rekening; }
  });
  const alleenDit = () => alleenPotjes(oud) && !anderen(oud.id).length;
  const vraagt = n => f.rek.value !== NIEUWE && !(oud && f.rek.value === oud.id) && n && n.saldo > 0; // is dit geld al meegeteld in het saldo?
  const lees = () => {
    const inleg = R.leesBedrag(f.inleg.value), saldo = f.saldo.value.trim() ? R.leesBedrag(f.saldo.value) : 0;
    if (!inleg || inleg > 1e8 || saldo === null || saldo > 1e8) return null;
    return { inleg, saldo, saldoOp: D.vandaag, dag: Number(f.dag.value), maandelijks: R.maandkosten(pot, D.posten), betaald: R.metBetaald(pot, D.vandaag) };
  };
  const bij = e => {
    const naar = f.rek.value, r = D.rekeningen.find(x => x.id === naar);
    if (e && e.target === f.inleg) inlegZelf = true;
    if (e && e.target.name === 'in') {
      pot.posten = [...f.querySelectorAll('[name=in]:checked')].map(i => i.value);
      b = R.potje(pot, D.posten, D.vandaag);
      if (!inlegZelf) f.inleg.value = voorstel();
    }
    if (e && e.target === f.rek && !was) f.dag.value = eersteDag(naar);
    $('#k-nieuwvak').hidden = f.rek.value !== NIEUWE;
    f.querySelector('.fout').textContent = '';
    const n = lees();
    $('#k-alvak').hidden = !vraagt(n);
    if (r && n) $('#k-altekst').textContent = `Zit deze ${euro(n.saldo)} al in het saldo van ${r.naam}?`;
    if (!n) { $('#k-uit').textContent = ''; return; }
    const samen_ = anderen(naar).filter(p => p.dag === n.dag);
    const tekort = b.nodig - n.inleg >= 100 ? 0 : R.tekort({ ...pot, ...n }, D.posten, D.vandaag);
    const spaar = R.spaarInleg({ ...pot, ...n }, D.posten);
    $('#k-uit').textContent = (b.nodig - n.inleg >= 100 ? `Let op: voor deze posten is ${euro(b.nodig, 2)} per maand nodig. ` : '')
      + (samen_.length ? `Zet in de app van je bank één automatische overboeking klaar: elke maand ${exact(n.inleg + samen_.reduce((t, p) => t + p.inleg, 0))} op ${dagNaam(n.dag)}. Dat is samen met ${samen_.map(p => p.naam).join(', ')}.`
        : `Zet in de app van je bank een automatische overboeking klaar: elke maand ${exact(n.inleg)} op ${dagNaam(n.dag)}.`)
      + (tekort ? ` Maak nu ook eenmalig ${euro(tekort)} extra over, dan heb je op tijd genoeg.` : '')
      + (oud && naar !== oud.id && alleenDit() ? ` Rekening ${oud.naam} verdwijnt uit Poen, want daar staat verder niets op.` : '')
      + (spaar ? ` Bij je kosten zie je ${exact(spaar)} per maand onder Sparen.${nieuwPot && kosten.some(p => p.categorie === 'Sparen' && !pot.posten.includes(p.id)) ? ' Staat dit sparen al bij je kosten? Zet die post dan hierboven aan, anders telt het dubbel.' : ''}` : '');
  };
  f.oninput = bij;
  bij();
  if (nieuwPot) begin(f.wat);
  if (was) f.querySelector('.weg').onclick = () => { blad.close(); doe(async () => {
    const { inleg, maandelijks, dag, rekening, betaald, ...los } = inhoud(pot), r = potRekening(pot);
    await samen([{ soort: 'potjes', id: pot.id, versie: pot.versie, item: { ...los, saldo: stand, saldoOp: D.vandaag } }, ...(r ? [rekeningZet(r)] : [])]);
    await laad();
    toast('Er komt niets meer bij. Stop ook de overboeking in de app van je bank.');
  }); };
}
// Spaarposten die nog nergens bij horen, elk in één keer omzetten in een eigen potje. De post zelf blijft bij Kosten staan.
const losSparen = () => { const inPot = new Set(D.potjes.flatMap(p => p.posten)); return D.posten.filter(p => p.categorie === 'Sparen' && !inPot.has(p.id) && Math.round(R.perMaand(p)) > 0); };
const potNaam = naam => { const s = naam.replace(/^sparen\s+(voor\s+)?/i, '').trim() || naam; return s[0].toUpperCase() + s.slice(1); };
function omzetBlad(r) {
  const ps = losSparen().slice(0, 20), dag = (opRekening(r)[0] || {}).dag || 1;
  const f = toon(`${kop('Sparen in potjes')}
  <p class="uitleg">Elke post die aan staat wordt een potje op ${esc(r.naam)}. Hij blijft ook gewoon bij Kosten staan. Zet uit wat niet naar deze rekening gaat.</p>
  <div class="kaart">${ps.map(p => `<div class="irij2"><label class="schak" style="margin:0"><span>${esc(potNaam(p.naam))}<small class="kl">${euro(R.perMaand(p), 2)} per maand</small></span><input type="checkbox" name="in" value="${p.id}" checked></label>
  <label class="tss kl" style="align-items:center;margin:0"><span>Zit er nu al in</span><input class="in" style="width:112px;text-align:right" name="s-${p.id}" ${cijfers} ${GEENVUL} placeholder="0,00"></label></div>`).join('')}</div>
  <div class="f"><label for="o-dag">Elke maand op</label><select class="in" id="o-dag" name="dag">${opties([...Array.from({ length: 28 }, (_, i) => [i + 1, `dag ${i + 1}`]), [31, 'laatste dag']], dag)}</select></div>
  <p class="uitleg" id="o-uit" aria-live="polite"></p><div class="fout" role="alert"></div><button class="knop">Maak potjes</button>`, async () => {
    const aan = gekozen();
    if (!aan.length) throw new Error('Zet minstens één post aan.');
    const potten = aan.map(p => {
      const veld_ = f.elements[`s-${p.id}`].value.trim(), saldo = veld_ ? R.leesBedrag(veld_) : 0;
      if (saldo === null || saldo > 1e8) throw new Error(`Vul een geldig bedrag in bij ${potNaam(p.naam)}.`);
      const pot = { naam: potNaam(p.naam), posten: [p.id], saldo, saldoOp: D.vandaag, inleg: Math.round(R.perMaand(p)), maandelijks: 0, dag: Number(f.dag.value), rekening: r.id };
      return { ...pot, betaald: R.metBetaald(pot, D.vandaag) };
    });
    if (potten.some(p => p.saldo) && potten.reduce((t, p) => t + p.saldo, 0) > vrijOp(r) + 99) throw new Error(`Samen is dit meer dan de ${euro(Math.max(0, vrijOp(r)))} die op ${r.naam} nog niet in een potje zit.`);
    await samen(potten.map(item => ({ soort: 'potjes', id: nieuwId(), versie: null, item })));
  });
  const gekozen = () => ps.filter(p => f.querySelector(`[name=in][value="${p.id}"]`).checked);
  const bij = () => {
    ps.forEach(p => { f.elements[`s-${p.id}`].closest('label').hidden = !f.querySelector(`[name=in][value="${p.id}"]`).checked; });
    const nu = opRekening(r).filter(p => p.dag === Number(f.dag.value)).reduce((t, p) => t + p.inleg, 0);
    $('#o-uit').textContent = `Eén overboeking in de app van je bank is genoeg: elke maand ${exact(nu + gekozen().reduce((t, p) => t + Math.round(R.perMaand(p)), 0))} op ${dagNaam(Number(f.dag.value))}.`;
    f.querySelector('.fout').textContent = '';
  };
  f.oninput = bij;
  bij();
}
// Eenmalig geld in het potje, bijvoorbeeld omdat je halverwege het jaar begint
function stortBlad(pot) {
  const r = potRekening(pot), vrij = r ? vrijOp(r) : 0, stand = R.potStand(pot, D.vandaag);
  const f = toon(`${kop('Eenmalig opzij gezet')}<div class="bedrag"><span>€</span><input name="bedrag" ${cijfers} ${GEENVUL} aria-label="Bedrag" value="${bedragTekst(R.tekort(pot, D.posten, D.vandaag))}"></div>
  ${vrij >= 100 ? `<div class="f"><span class="l">Waar komt het vandaan?</span><div class="seg">${[['over', 'Net overgemaakt'], ['vrij', 'Stond er al op']].map(([v, n], i) => `<label><input type="radio" name="van" value="${v}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</div></div>
  <p class="uitleg">Op ${esc(r.naam)} staat ${euro(vrij)} dat nog niet in een potje zit.</p>` : `<p class="uitleg">Maak dit bedrag eerst over in de app van je bank${r ? `, naar ${esc(r.naam)}` : ''}.</p>`}
  <div class="fout" role="alert"></div><button class="knop">Zet in het potje</button>`, async () => {
    const n = R.leesBedrag(f.bedrag.value);
    if (!n || n > 1e8) throw new Error('Vul een bedrag in, bijvoorbeeld 450.');
    const alOp = f.van && f.van.value === 'vrij';
    if (alOp && n > vrij + 99) throw new Error('Zoveel staat er niet vrij op deze rekening.');
    await samen(zetSaldo(pot, stand + n, alOp ? 0 : n));
  });
}
// Eén tik als een kwartaal- of jaarrekening betaald is
function betaalBlad(pot, p, maand) {
  const stand = R.potStand(pot, D.vandaag), klaar = { betaald: { ...R.metBetaald(pot, D.vandaag), [p.id]: maand } };
  const f = toon(`${kop(`${esc(p.naam)} betaald?`)}<div class="bedrag"><span>€</span><input name="bedrag" ${cijfers} ${GEENVUL} aria-label="Betaald bedrag" value="${bedragTekst(p.bedrag)}"></div>
  <p class="uitleg" id="b-na" aria-live="polite"></p>
  <label class="schak" id="b-ook" hidden><span>Dit bedrag geldt ook voor de volgende keer</span><input type="checkbox" name="ook" checked></label>
  <div class="fout" role="alert"></div><button class="knop">Ja, betaald</button><button type="button" class="knop stil" id="b-niet" style="margin-top:12px">Niet uit dit potje betaald</button>`, async () => {
    const n = R.leesBedrag(f.bedrag.value);
    if (n === null || n > 1e8) throw new Error('Vul het bedrag van de rekening in.');
    const af = Math.min(n, stand), zet = zetSaldo(pot, stand - af, -af, klaar);
    if (n !== p.bedrag && f.ook.checked) zet.push({ soort: 'posten', id: p.id, versie: p.versie, item: { ...inhoud(p), bedrag: n } });
    await samen(zet);
  });
  const bij = () => {
    const n = R.leesBedrag(f.bedrag.value);
    $('#b-ook').hidden = n === null || n === p.bedrag;
    $('#b-na').textContent = n === null ? '' : n > stand ? `Er zit ${euro(stand)} in het potje. De andere ${euro(n - stand)} betaal je ergens anders van.` : `Daarna zit er nog ${euro(stand - n)} in het potje.`;
  };
  f.oninput = bij;
  bij();
  f.querySelector('#b-niet').onclick = () => { blad.close(); doe(async () => { await samen([potZet(pot, klaar)]); await laad(); }); };
}

const potje = id => D.potjes.find(p => p.id === id);
Object.assign(TIK, {
  koppel: v => koppelBlad(potje(v)),
  omzet: v => omzetBlad(D.rekeningen.find(r => r.id === v)),
  klap: v => { openRek.has(v) ? openRek.delete(v) : openRek.add(v); teken(); },
  regel: v => postBlad(null, potje(v)),
  potbij: v => koppelBlad({ posten: [], saldo: null, saldoOp: null, rekening: v }),
  stort: v => stortBlad(potje(v)),
  betaald: v => { const [pot, p, maand] = v.split('/'); betaalBlad(potje(pot), post(p), maand); },
});
