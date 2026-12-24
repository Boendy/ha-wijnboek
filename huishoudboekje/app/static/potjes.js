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
const zonderLeeg = ({ doel, eind, laag, ...pot }) => ({ ...pot, ...(doel ? { doel } : {}), ...(eind ? { eind } : {}), ...(laag ? { laag } : {}) });
const potZet = (pot, nieuw) => ({ soort: 'potjes', id: pot.id, versie: pot.versie, item: zonderLeeg({ ...inhoud(pot), ...nieuw }) });
// Nieuw saldo voor een potje; 'erbij' is wat er daardoor op de rekening zelf bij komt of af gaat
const begin_ = pot => pot.vanaf || { op: pot.saldoOp, bedrag: pot.saldo }; // begin van de lijn in de grafiek
const zetSaldo = (pot, saldo, erbij, nieuw = {}) => {
  const r = potRekening(pot);
  return [potZet(pot, { vanaf: begin_(pot), saldo, saldoOp: D.vandaag, ...nieuw }), ...(r ? [rekeningZet(r, erbij)] : [])];
};
// 'laag' op een potje: iemand weet dat de inleg te laag is en laat dat zo, zolang er niet meer nodig is dan dat bedrag
const laagBij = (nodig, inleg) => (nodig - inleg >= 10 ? Math.round(nodig) : null);
const akkoord = (pot, nodig) => pot.laag >= Math.round(nodig);
const tekortTekst = t => `${euro(t.jaar)} per jaar tekort`;
const eersteTekst = t => (t.eerst ? ` In ${maandNaam(t.eerst.maand)} mis je voor het eerst geld: ${euro(t.eerst.bedrag)}.` : '');
// Een post erbij in een potje met inleg: wat de inleg dan zou worden, en wat er gebeurt als je hem laat staan
function erbijIn(pot, p, posten) {
  const b = R.potje(pot, posten, D.vandaag), nodig = b.nodig + b.inleg, marge = pot.inleg - nodig, pm = R.perMaand(p), omhoog = c => Math.ceil(c / 100 - 1e-6) * 100;
  const naar = Math.max(pot.inleg, marge >= 0 && marge < 100 ? omhoog(nodig + pm) : pot.inleg + omhoog(pm));
  const met = { ...pot, posten: [...pot.posten, p.id] }, alle = posten.includes(p) ? posten : [...posten, p];
  const t = R.tekortKomt({ ...met, maandelijks: R.maandkosten(met, alle) }, alle, D.vandaag, 10);
  return { naar, blijft: t ? `Je komt dan ${tekortTekst(t)}.${eersteTekst(t)}` : marge >= 100 ? 'Er blijft dan minder over om te sparen.' : 'Dat is nog genoeg.' };
}
const maandNaam = m => MND[Number(m.slice(5)) - 1];
const dagNaam = d => (d === 31 ? 'de laatste dag van de maand' : `de ${d}e`);
const openRekeningen = () => D.potjes.flatMap(pot => R.teBetalen(pot, D.posten, D.vandaag).map(x => ({ ...x, pot })));
const betaalMelding = ({ p, maand, pot }) => `<button class="let" data-a="betaald" data-v="${pot.id}/${p.id}/${maand}"><span><b>${esc(p.naam)} betaald?</b><span class="kl">${exact(p.bedrag)} in ${maandNaam(maand)}, uit potje ${esc(pot.naam)}</span></span><span class="pijl">›</span></button>`;

// ---------------------------------------------------------------- schermen
const maandJaar = d => `${MND[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const spaart = pot => R.gekoppeld(pot) && !R.potje(pot, D.posten, D.vandaag).nodig; // een spaardoel, dus geen potje voor rekeningen
const doelBalk = (deel, dik = '') => `<span class="doelbalk ${dik}"><i style="width:${deel}%"></i></span>`;
function potRij(pot, bij = '') {
  const b = R.potje(pot, D.posten, D.vandaag), vast_ = R.gekoppeld(pot), stand = vast_ ? R.potStand(pot, D.vandaag) : b.hoort;
  const maand = `${vast_ ? exact(pot.inleg) : euro(b.nodig || b.inleg)} per maand`;
  let van = 0, sub = maand;
  if (vast_ && spaart(pot)) {
    const s = R.spaardoel(pot, D.vandaag);
    van = s.doel;
    sub = s.doel ? `${s.deel}%, ${s.klaar ? 'doel gehaald' : `klaar in ${maandJaar(s.eind)}`}` : s.tien ? maand : `${maand}, tot ${maandJaar(s.eind)}`;
  } else if (vast_ && b.posten.length === 1 && b.eerst) { // potje voor één jaar- of kwartaalrekening
    van = b.posten[0].bedrag;
    sub = `${maand}, betalen ${b.eerst.g.overMaanden ? 'in ' + MND[(Number(D.vandaag.slice(5, 7)) - 1 + b.eerst.g.overMaanden) % 12] : 'deze maand'}`;
  }
  const mis = R.tekortKomt(pot, D.posten, D.vandaag);
  if (mis) sub += `<br>${tekortTekst(mis)}`;
  return `<button class="rij ${bij}" data-a="pot" data-v="${pot.id}"><span class="n"><span class="tss"><span>${esc(pot.naam)}</span>${stand === null ? '' : `<span class="bed">${euro(stand)}${van ? ` van ${euro(van)}` : ''}</span>`}</span>${van ? doelBalk(Math.min(100, stand / van * 100)) : ''}<small>${sub}${vast_ || stand === null ? '' : ', hoort erin'}</small></span><span class="pijl">›</span></button>`;
}
function potRijen(potjes, bij = '') {
  const doelen = potjes.filter(spaart), rest = potjes.filter(p => !spaart(p)), rijen = ps => ps.map(p => potRij(p, bij)).join('');
  return doelen.length && rest.length ? `<div class="gkop ${bij}"><span>Spaardoelen</span></div>${rijen(doelen)}<div class="gkop ${bij}"><span>Voor vaste rekeningen</span></div>${rijen(rest)}` : rijen(potjes);
}
// Spaarrekening in Vermogen: met potjes klapt hij open, zonder potjes ga je er meteen heen
const openRek = new Set();
function rekeningRij(r) {
  const potjes = opRekening(r), open = openRek.has(r.id), vrij = vrijOp(r);
  const sub = potjes.length ? `${aantalPotjes(r)}${vrij >= 100 ? `, ${euro(vrij)} vrij` : ''}` : `bijgewerkt ${kortDag(r.standen[r.standen.length - 1].op)}`;
  return `<button class="rij" data-a="${potjes.length ? 'klap' : 'rekening'}" data-v="${r.id}" ${potjes.length ? `aria-expanded="${open}"` : ''}><span class="n">${esc(r.naam)}<small>${sub}</small></span><span class="bed">${euro(R.rekStand(r, D.potjes, D.vandaag))}</span><span class="pijl">›</span></button>`
    + (potjes.length && open ? `${potRijen(potjes, 'onder')}<button class="rij onder" data-a="rekening" data-v="${r.id}"><span class="n nieuwrij">Rekening openen</span></button>` : '');
}
// Potjes waar nog geen rekening bij gekozen is
function lossePotjes() {
  const los = D.potjes.filter(p => !R.gekoppeld(p) || !potRekening(p));
  return los.length ? `<div class="gkop"><span>Potjes zonder spaarrekening</span></div><div class="kaart">${los.map(p => potRij(p)).join('')}</div>` : '';
}
const potKop = pot => `${rekId && pot.rekening === rekId ? `<button class="knopt" data-a="rekening" data-v="${rekId}">‹ ${esc(potRekening(pot).naam)}</button>` : potVan === 'posten' ? '<button class="knopt" data-a="kant" data-v="kosten">‹ Kosten</button>' : '<button class="knopt" data-a="tab" data-v="vermogen">‹ Vermogen</button>'}<div class="kop"><h1>${esc(pot.naam)}</h1><button class="knopt" data-a="potwijzig" data-v="${pot.id}">Wijzig</button></div>`;
const maandMelding = b => b.zonderMaand.length ? `<button class="let" data-a="post" data-v="${b.zonderMaand[0].id}"><span><b>Vul de betaalmaand in bij ${esc(b.zonderMaand[0].naam)}</b><span class="kl">${b.zonderMaand.length > 1 ? `Nog ${b.zonderMaand.length} posten tellen` : 'Deze post telt'} niet mee in wat er nu in hoort te zitten.</span></span><span class="pijl">›</span></button>` : '';
function potScherm(pot) {
  if (R.gekoppeld(pot)) return spaart(pot) ? spaardoelScherm(pot) : spaarpotScherm(pot);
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
// Van het begin tot nu een volle lijn, en gestippeld waar je uitkomt
function doelGrafiek(s) {
  const t0 = Date.parse(s.vanaf.op), t1 = Date.parse(s.eind), nu = Date.parse(D.vandaag), hoog = Math.max(s.doel, s.straks, s.stand, 1);
  const x = t => 8 + (t - t0) / (t1 - t0) * 324, y = c => 128 - c / hoog * 108, xn = x(nu), yn = y(s.stand);
  const verleden = nu > t0 ? `<path class="vlak" d="M8 ${y(s.vanaf.bedrag)}L${xn} ${yn}V128H8Z"/><path class="lijn" d="M8 ${y(s.vanaf.bedrag)}L${xn} ${yn}"/>` : '';
  return `<svg class="doelgraf" viewBox="0 0 340 150" role="img" aria-label="Verloop tot ${maandJaar(s.eind)}: dan ${euro(s.straks)}"><path class="as" d="M8 128H332"/>${s.doel ? `<path class="as doel" d="M8 ${y(s.doel)}H332"/>` : ''}
  ${verleden}<path class="lijn straks" d="M${xn} ${yn}L332 ${y(s.straks)}"/><circle cx="${xn}" cy="${yn}" r="5"/><circle class="open" cx="332" cy="${y(s.straks)}" r="5"/></svg>
  <div class="tss kl"><span>${verleden ? `${maandJaar(s.vanaf.op)}, ${euro(s.vanaf.bedrag)}` : `nu, ${euro(s.stand)}`}</span><span>${maandJaar(s.eind)}, ${euro(s.straks)}</span></div>`;
}
function spaardoelScherm(pot) {
  const s = R.spaardoel(pot, D.vandaag), r = potRekening(pot), nog = Math.max(0, s.doel - s.stand);
  const melding = (titel, sub) => `<button class="let" style="margin-top:14px" data-a="koppel" data-v="${pot.id}"><span><b>${titel}</b><span class="kl">${sub}</span></span><span class="pijl">›</span></button>`;
  const rij = (n, sub, b) => `<div class="rij"><span class="n">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="bed">${b}</span></div>`;
  return `${potKop(pot)}<div class="lab">Gespaard</div><div class="groot">${euro(s.stand)}</div>
  ${s.doel ? `<p class="lab" style="margin:2px 0 0">van ${euro(s.doel)}${s.klaar || s.voorbij ? '' : `, klaar in ${maandJaar(s.eind)}`}</p>${doelBalk(s.deel, 'dik')}<div class="tss kl"><span>${s.deel}%</span><span>${s.klaar ? 'doel gehaald' : `nog ${euro(nog)}${s.voorbij ? '' : `, ${s.keer} keer inleggen`}`}</span></div>`
    : `<p class="lab" style="margin:2px 0 0">${s.tien ? `Over 10 jaar is dit ${euro(s.straks)}, zonder rente.` : `Op ${lang(s.eind)} is dit ${euro(s.straks)}.`}</p>`}
  ${r ? '' : melding('Kies een andere spaarrekening', 'Dan telt dit potje weer mee in je vermogen.')}
  ${s.klaar ? melding('Doel gehaald!', 'Stop de overboeking in de app van je bank, of kies een nieuw doel.')
    : s.voorbij ? melding('De einddatum is voorbij', 'Kies een nieuwe datum, of haal de datum weg.')
    : s.teWeinig ? melding(`Je komt ${euro(s.teWeinig)} tekort`, `Leg ${exact(R.doelInleg(s.doel, s.stand, pot.eind, pot.dag, D.vandaag))} per maand in om het op tijd te halen.`) : ''}
  ${s.klaar ? '' : doelGrafiek(s)}
  <div class="kaart" style="margin-top:16px">${rij('Inleg', `elke maand op ${dagNaam(pot.dag)}`, exact(pot.inleg))}${r ? rij('Staat op', '', esc(r.naam)) : ''}${s.doel && pot.eind && !s.klaar && !s.voorbij && !s.teWeinig ? rij('Je ligt op schema', '', '<span class="plus">✓</span>') : ''}</div>
  <button class="knop" data-a="koppel" data-v="${pot.id}">${s.doel || pot.eind ? 'Doel of inleg aanpassen' : 'Doel of einddatum instellen'}</button>
  <button class="knop stil" style="margin-top:12px" data-a="regel" data-v="${pot.id}">Regel toevoegen</button>`;
}
function spaarpotScherm(pot) {
  const b = R.potje(pot, D.posten, D.vandaag), r = potRekening(pot), open = R.teBetalen(pot, D.posten, D.vandaag);
  const tekort = open.length ? 0 : R.tekort(pot, D.posten, D.vandaag), mis = R.tekortKomt(pot, D.posten, D.vandaag), vraag = mis && !akkoord(pot, b.nodig), wijkt = R.maandkosten(pot, D.posten) !== pot.maandelijks;
  const [volgende] = R.inlegDagen(D.vandaag, `${Number(D.vandaag.slice(0, 4)) + 1}-12-31`, pot.dag), nu = Number(D.vandaag.slice(5, 7));
  const melding = (actie, titel, sub) => `<button class="let" data-a="${actie}" data-v="${pot.id}"><span><b>${titel}</b><span class="kl">${sub}</span></span><span class="pijl">›</span></button>`;
  return `${potKop(pot)}<div class="lab">Zit er nu in</div><div class="groot">${euro(R.potStand(pot, D.vandaag))}</div>
  <p class="lab" style="margin:4px 0 18px">${r ? `Staat op ${esc(r.naam)}.` : 'De spaarrekening is verwijderd.'} Op ${lang(volgende).replace(/ \d+$/, '')} komt er ${exact(pot.inleg)} bij.</p>
  ${open.map(x => betaalMelding({ ...x, pot })).join('')}
  ${r ? '' : melding('koppel', 'Kies een andere spaarrekening', 'Dan telt dit potje weer mee in je vermogen.')}
  ${vraag ? melding('inleg', 'Je inleg klopt niet meer', `Voor deze posten is ${euro(b.nodig, 2)} per maand nodig. Je legt ${exact(pot.inleg)} in, dus je komt ${tekortTekst(mis)}.`)
    : wijkt ? melding('koppel', 'Je inleg klopt niet meer', `Voor deze posten is ${euro(b.nodig, 2)} per maand nodig. Je legt ${exact(pot.inleg)} in.`)
    : tekort && !mis ? melding('stort', `Zet eenmalig ${euro(tekort)} extra opzij`, 'Dan heb je op tijd genoeg voor elke rekening. Tik hier als je het hebt gedaan.') : ''}
  ${mis && !vraag ? `<div class="kaart"><button class="rij" data-a="inleg" data-v="${pot.id}"><span class="n">Tekort per jaar<small>${mis.eerst ? `voor het eerst in ${maandNaam(mis.eerst.maand)}: ${euro(mis.eerst.bedrag)}` : `je inleg blijft ${exact(pot.inleg)}`}</small></span><span class="bed min">${euro(mis.jaar)}</span><span class="pijl">›</span></button></div>` : ''}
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
  <p class="lab" style="margin:4px 0 18px">${potjes.length ? `Samen leg je elke maand in: ${inleg.join(' en ')}.` : 'Verdeel dit geld in potjes, bijvoorbeeld voor je auto of vakantie.'}</p>
  ${vrij <= -100 ? `<button class="let" data-a="rekwijzig" data-v="${r.id}"><span><b>Er staat te weinig op deze rekening</b><span class="kl">In je potjes zit samen ${euro(-vrij)} meer. Klopt het saldo nog?</span></span><span class="pijl">›</span></button>` : ''}
  ${potjes.length ? `<div class="kaart">${potRijen(potjes)}
  ${vrij >= 100 ? `<div class="rij"><span class="n">Niet in een potje</span><span class="bed">${euro(vrij)}</span></div>` : ''}</div>` : ''}
  <button class="knop" data-a="potbij" data-v="${r.id}">Potje toevoegen</button>
  ${losSparen().length ? `<button class="knop stil" style="margin-top:12px" data-a="omzet" data-v="${r.id}">Spaarposten omzetten in potjes</button>` : ''}
  <button class="knop stil" style="margin-top:12px" data-a="rekwijzig" data-v="${r.id}">Saldo bijwerken</button>`;
}

// ---------------------------------------------------------------- formulieren
// Nieuwe regel in een potje: hij komt ook bij je kosten te staan. De inleg gaat alleen omhoog als daar ja op gezegd is.
async function regelInPot(pot, item, meer_) {
  if (item.categorie === 'Inkomen') throw new Error('Kies een andere categorie: inkomen hoort niet in een potje.');
  const p = { id: nieuwId(), ...item }, meer = { ...pot, posten: [...pot.posten, p.id] };
  const zet = { soort: 'posten', id: p.id, versie: null, item };
  if (!R.gekoppeld(pot)) { await samen([zet, potZet(pot, { posten: meer.posten })]); return; }
  const { naar } = erbijIn(pot, p, D.posten), alle = [...D.posten, p];
  if (naar > pot.inleg && !meer_) throw new Error('Kies of de inleg omhoog gaat.');
  const inleg = meer_ === 'ja' ? naar : pot.inleg;
  await samen([zet, ...zetSaldo(pot, R.potStand(pot, D.vandaag), 0,
    { posten: meer.posten, inleg, laag: laagBij(R.potje(meer, alle, D.vandaag).nodig, inleg), maandelijks: R.maandkosten(meer, alle), betaald: R.metBetaald(meer, D.vandaag) })]);
  if (inleg > pot.inleg) toast(`Je inleg gaat ${exact(inleg - pot.inleg)} per maand omhoog. Verhoog ook de overboeking voor dit potje in de app van je bank.`);
}
// De inleg is lager dan nodig: ophogen gebeurt alleen als iemand daar ja op zegt
function inlegBlad(pot) {
  const b = R.potje(pot, D.posten, D.vandaag), mis = R.tekortKomt(pot, D.posten, D.vandaag), naar = Math.max(b.inleg, Math.ceil(b.nodig / 100 - 1e-6) * 100);
  if (!mis) { koppelBlad(pot); return; }
  const zet = nieuw => samen(zetSaldo(pot, R.potStand(pot, D.vandaag), 0, { maandelijks: R.maandkosten(pot, D.posten), betaald: R.metBetaald(pot, D.vandaag), ...nieuw }));
  const rij = (n, c) => `<div class="rij"><span class="n">${n}</span><span class="bed">${c}</span></div>`;
  const f = toon(`${kop('Inleg verhogen?')}<div class="kaart">${rij('Nodig per maand', euro(b.nodig, 2))}${rij('Je legt nu in', exact(pot.inleg))}${rij('Tekort per jaar', euro(mis.jaar))}</div>
  <p class="uitleg">Kun je niet meer sparen? Laat de inleg dan staan. Poen laat zien wat je tekortkomt.${eersteTekst(mis)}</p>
  <div class="fout" role="alert"></div><button class="knop">Verhoog naar ${exact(naar)}</button><button type="button" class="knop stil" id="i-laat" style="margin-top:12px">Laat op ${exact(pot.inleg)}</button>
  <button type="button" class="knopt" id="i-ander" style="display:block;margin:10px auto 0">Ander bedrag</button>`, async () => {
    await zet({ inleg: naar, laag: null });
    toast(`Je inleg wordt ${exact(naar)} per maand. Verhoog ook de overboeking voor dit potje in de app van je bank.`);
  });
  f.querySelector('#i-laat').onclick = () => { blad.close(); doe(async () => { await zet({ laag: laagBij(b.nodig, pot.inleg) }); await laad(); }); };
  f.querySelector('#i-ander').onclick = () => koppelBlad(pot);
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
const enigeSpaarpost = b => (b.posten.length === 1 && b.posten[0].categorie === 'Sparen' && b.posten[0].freq === 'maand' ? b.posten[0] : null);
function doelTekst(pot) {
  const s = R.spaardoel(pot, D.vandaag);
  if (s.klaar) return 'Je hebt dit doel al gehaald.';
  if (s.tien) return `Over 10 jaar heb je ${euro(s.straks)}, zonder rente.`;
  if (!pot.eind) return `Met ${exact(pot.inleg)} per maand ben je klaar in ${maandJaar(s.eind)}.`;
  return `Op ${lang(s.eind)} heb je ${euro(s.straks)}.${s.teWeinig ? ` Dat is ${euro(s.teWeinig)} te weinig.` : ''}`;
}
// Ander bedrag bij een spaarpost die het enige in zijn potje is: dan gaat de inleg van het potje mee
async function postMetPot(p, item) {
  const pot = D.potjes.find(x => R.gekoppeld(x) && x.posten.includes(p.id)), enige = pot && enigeSpaarpost(R.potje(pot, D.posten, D.vandaag));
  if (!enige || pot.inleg !== p.bedrag || item.bedrag === p.bedrag || !item.bedrag || item.categorie !== 'Sparen' || item.freq !== 'maand') return false;
  await samen([{ soort: 'posten', id: p.id, versie: p.versie, item }, ...zetSaldo(pot, R.potStand(pot, D.vandaag), 0, { inleg: item.bedrag })]);
  return true;
}
// Spaarrekening, inleg en dag kiezen, of later aanpassen. Een potje zonder id is nieuw en krijgt hier ook zijn omschrijving en kosten.
function koppelBlad(pot) {
  const was = R.gekoppeld(pot), nieuwPot = !pot.id;
  const rekId_ = nieuwId(); // post voor een nieuwe jaarrekening, als die hier wordt ingevuld
  let b = R.potje(pot, D.posten, D.vandaag), inlegZelf = false, rekening_ = null;
  const alle = () => (rekening_ ? [...D.posten, rekening_] : D.posten);
  const sparen = () => (nieuwPot ? f.soort.value === 'sparen' : !b.nodig);
  const stand = was ? R.potStand(pot, D.vandaag) : pot.saldo || 0;
  const voorstel = () => { const c = Math.max(b.inleg, Math.ceil(b.nodig / 100) * 100); return c ? bedragTekst(c) : ''; }, NIEUWE = '+nieuw';
  const oud = was && potRekening(pot), vast_ = pot.rekening || (D.rekeningen.slice().sort((a, c) => opRekening(c).length - opRekening(a).length)[0] || {}).id;
  const anderen = id => D.potjes.filter(p => R.gekoppeld(p) && p.rekening === id && p.id !== pot.id);
  const eersteDag = id => (anderen(id)[0] || {}).dag || 1; // meestal dezelfde dag als de andere potjes
  const inPot = new Set(D.potjes.flatMap(p => p.posten));
  const kosten = nieuwPot ? D.posten.filter(p => p.categorie !== 'Inkomen' && !inPot.has(p.id)).sort((a, c) => (a.freq === 'maand') - (c.freq === 'maand') || a.naam.localeCompare(c.naam, 'nl')) : [];
  const f = toon(`${kop(nieuwPot ? 'Nieuw potje' : was ? (b.nodig ? 'Inleg en saldo' : 'Doel en inleg') : 'Geld opzij zetten')}
  ${nieuwPot ? `<div class="f seg" role="radiogroup" aria-label="Soort potje">${[['sparen', 'Sparen voor iets'], ['rekening', 'Vaste rekening']].map(([v, n], i) => `<label><input type="radio" name="soort" value="${v}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</div>
  <p class="uitleg" id="k-soort"></p><div class="f"><label for="k-wat">Waar is het potje voor?</label><input class="in" id="k-wat" name="wat" ${GEENVUL} maxlength="80" placeholder="Bijvoorbeeld Vakantie"></div>
  <div class="twee" id="k-rekvak"><div class="f"><label for="k-rbedrag">Rekening per jaar</label><input class="in" id="k-rbedrag" name="rbedrag" ${cijfers} ${GEENVUL} placeholder="0,00"></div>
  <div class="f"><label for="k-rmaand">Betalen in</label><select class="in" id="k-rmaand" name="rmaand">${opties([['', 'Weet ik niet'], ...MND.map((m, i) => [i + 1, m])], '')}</select></div></div>` : ''}
  ${nieuwPot || !b.nodig ? `<div class="twee" id="k-doelvak"><div class="f"><label for="k-doel">Doelbedrag (mag leeg)</label><input class="in" id="k-doel" name="doel" ${cijfers} ${GEENVUL} value="${pot.doel ? bedragTekst(pot.doel) : ''}"></div>
  <div class="f"><label for="k-eind">Klaar op (mag leeg)</label><input class="in" type="date" id="k-eind" name="eind" min="${D.vandaag}" value="${pot.eind || ''}"></div></div>` : ''}
  ${kosten.length ? `<details class="f" id="k-kosten"><summary></summary><div class="kaart">${kosten.map(p => `<label class="schak" data-soort="${p.categorie === 'Sparen' ? 'sparen' : 'rekening'}" style="font-weight:400;margin:0"><span>${esc(p.naam)}<small class="kl" style="display:block">${exact(p.bedrag)} ${FREQ[p.freq]}</small></span><input type="checkbox" name="in" value="${p.id}"></label>`).join('')}</div></details>` : ''}
  <div class="f"><label for="k-rek">Op welke spaarrekening staat het geld?</label><select class="in" id="k-rek" name="rek">${opties([...D.rekeningen.map(r => [r.id, r.naam]), [NIEUWE, 'Nieuwe spaarrekening…']], vast_)}</select></div>
  <div class="f" id="k-nieuwvak"><label for="k-nieuw">Nieuwe spaarrekening</label><input class="in" id="k-nieuw" name="nieuw" ${GEENVUL} maxlength="80" value="Spaarrekening"></div>
  <div class="twee"><div class="f"><label for="k-inleg">Inleg per maand</label><input class="in" id="k-inleg" name="inleg" ${cijfers} ${GEENVUL} value="${was && (pot.inleg >= b.nodig || akkoord(pot, b.nodig)) ? bedragTekst(pot.inleg) : voorstel()}"></div>
  <div class="f"><label for="k-dag">Elke maand op</label><select class="in" id="k-dag" name="dag">${opties([...Array.from({ length: 28 }, (_, i) => [i + 1, `dag ${i + 1}`]), [31, 'laatste dag']], pot.dag || eersteDag(vast_))}</select></div></div>
  <div class="f"><label for="k-saldo">Wat zit er nu al in dit potje?</label><input class="in" id="k-saldo" name="saldo" ${cijfers} ${GEENVUL} value="${bedragTekst(stand)}"></div>
  <div class="f" id="k-alvak"><span class="l" id="k-altekst"></span><div class="seg">${[['ja', 'Ja, telt al mee'], ['nee', 'Nee, komt erbij']].map(([v, n], i) => `<label><input type="radio" name="al" value="${v}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</div></div>
  <p class="uitleg sterk" id="k-straks" aria-live="polite"></p>
  <p class="uitleg" id="k-uit" aria-live="polite"></p>
  <div class="fout" role="alert"></div><button class="knop">Opslaan</button>${was ? '<button type="button" class="weg">Stoppen met inleggen</button>' : ''}`, async () => {
    const nieuw = lees();
    if (nieuwPot && !f.wat.value.trim()) throw new Error('Vul in waar het potje voor is.');
    if (!nieuw) throw new Error('Vul geldige bedragen in, bijvoorbeeld 50 of 50,00.');
    if (sparen() && f.doel.value.trim() && !nieuw.doel) throw new Error('Vul een geldig doelbedrag in, of laat het leeg.');
    if (nieuw.eind && !R.inlegDagen(D.vandaag, nieuw.eind, nieuw.dag).length) throw new Error('Kies een einddatum verder weg, na de eerstvolgende inleg.');
    if (nieuwPot && !sparen() && !b.posten.length) throw new Error('Vul de rekening per jaar in, of kies er een uit je kosten.');
    if (nieuwPot) Object.assign(nieuw, { naam: f.wat.value.trim(), posten: pot.posten });
    const zet = [], enige = enigeSpaarpost(b);
    if (rekening_) { const { id, ...item } = rekening_; zet.push({ soort: 'posten', id, versie: null, item: R.controleer({ ...item, naam: nieuw.naam }, D.categorieen) }); }
    if (enige && enige.bedrag !== nieuw.inleg) zet.push({ soort: 'posten', id: enige.id, versie: enige.versie, item: { ...inhoud(enige), bedrag: nieuw.inleg } });
    const naar = f.rek.value, verhuist = oud && naar !== oud.id;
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
    return { inleg, saldo, saldoOp: D.vandaag, dag: Number(f.dag.value), maandelijks: R.maandkosten(pot, alle()), betaald: R.metBetaald(pot, D.vandaag), laag: laagBij(b.nodig, inleg), vanaf: was ? begin_(pot) : { op: D.vandaag, bedrag: saldo },
      doel: (sparen() && R.leesBedrag(f.doel.value)) || null, eind: (sparen() && f.eind.value) || null };
  };
  const bij = e => {
    const naar = f.rek.value, r = D.rekeningen.find(x => x.id === naar);
    if (e && e.target === f.inleg) inlegZelf = true;
    if (nieuwPot) {
      const s = sparen(), lijst_ = $('#k-kosten');
      $('#k-rekvak').hidden = s; $('#k-doelvak').hidden = !s;
      $('#k-soort').textContent = s ? 'Iets waar je naartoe spaart, zoals een vakantie. Je ziet het bij Sparen.' : 'Iets wat je elk jaar op een vast moment betaalt. Je ziet het bij Jaarlasten.';
      f.wat.placeholder = s ? 'Bijvoorbeeld Vakantie' : 'Bijvoorbeeld Gemeentebelasting';
      if (lijst_) {
        const hier = [...lijst_.querySelectorAll('label')].filter(l => { l.hidden = l.dataset.soort !== f.soort.value; if (l.hidden) l.querySelector('input').checked = false; return !l.hidden; });
        lijst_.hidden = !hier.length;
        lijst_.querySelector('summary').textContent = s ? 'Staat dit al bij Sparen? Kies het hier' : 'Of kies uit je kosten';
      }
      const c = s ? null : R.leesBedrag(f.rbedrag.value);
      rekening_ = c ? { id: rekId_, naam: 'Rekening', bedrag: c, freq: 'jaar', categorie: 'Jaarlasten', maand: Number(f.rmaand.value) || null, contract: null } : null;
      pot.posten = [...[...f.querySelectorAll('[name=in]:checked')].map(i => i.value), ...(c ? [rekId_] : [])];
      b = R.potje(pot, alle(), D.vandaag);
      if (e && ['in', 'rbedrag', 'soort'].includes(e.target.name)) { if (e.target.name === 'soort') inlegZelf = false; if (!inlegZelf) f.inleg.value = voorstel(); }
    }
    // Doel en datum bekend: dan volgt de inleg vanzelf, tenzij je die zelf hebt getypt
    if (e && sparen() && f.eind.value && (['doel', 'eind', 'soort'].includes(e.target.name) || (['saldo', 'dag'].includes(e.target.name) && !inlegZelf))) {
      const doel = R.leesBedrag(f.doel.value), c = doel && R.doelInleg(doel, R.leesBedrag(f.saldo.value) || 0, f.eind.value, Number(f.dag.value), D.vandaag);
      if (c) { f.inleg.value = bedragTekst(c); inlegZelf = false; }
    }
    if (e && e.target === f.rek && !was) f.dag.value = eersteDag(naar);
    $('#k-nieuwvak').hidden = f.rek.value !== NIEUWE;
    f.querySelector('.fout').textContent = '';
    const n = lees();
    $('#k-alvak').hidden = !vraagt(n);
    if (r && n) $('#k-altekst').textContent = `Zit deze ${euro(n.saldo)} al in het saldo van ${r.naam}?`;
    $('#k-straks').textContent = n && sparen() ? doelTekst({ ...pot, ...n }) : '';
    if (!n) { $('#k-uit').textContent = ''; return; }
    const tekort = b.nodig - n.inleg >= 100 ? 0 : R.tekort({ ...pot, ...n }, alle(), D.vandaag);
    const mis = R.tekortKomt({ ...pot, ...n }, alle(), D.vandaag);
    const spaar = enigeSpaarpost(b) ? 0 : R.spaarInleg({ ...pot, ...n }, alle()); // een eigen spaarpost gaat gewoon mee
    $('#k-uit').textContent = (b.nodig - n.inleg >= 100 ? `Let op: voor deze posten is ${euro(b.nodig, 2)} per maand nodig.${mis ? ` Met deze inleg kom je ${tekortTekst(mis)}.` : ''} ` : '')
      + `Zet in de app van je bank een automatische overboeking klaar voor dit potje: elke maand ${exact(n.inleg)} op ${dagNaam(n.dag)}.`
      + (tekort ? ` Maak nu ook eenmalig ${euro(tekort)} extra over, dan heb je op tijd genoeg.` : '')
      + (oud && naar !== oud.id && alleenDit() ? ` Rekening ${oud.naam} verdwijnt uit Poen, want daar staat verder niets op.` : '')
      + (spaar ? ` Bij je kosten zie je ${exact(spaar)} per maand onder Sparen.${nieuwPot && kosten.some(p => p.categorie === 'Sparen' && !pot.posten.includes(p.id)) ? ' Staat dit sparen al bij je kosten? Zet die post dan hierboven aan, anders telt het dubbel.' : ''}` : '');
  };
  f.oninput = bij;
  bij();
  if (nieuwPot) begin(f.wat);
  if (was) f.querySelector('.weg').onclick = () => { blad.close(); doe(async () => {
    const { inleg, maandelijks, dag, rekening, betaald, doel, eind, vanaf, laag, ...los } = inhoud(pot), r = potRekening(pot);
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
    $('#o-uit').textContent = `Zet in de app van je bank voor elk potje een automatische overboeking klaar op ${dagNaam(Number(f.dag.value))}. Samen is dat ${exact(gekozen().reduce((t, p) => t + Math.round(R.perMaand(p)), 0))} per maand.`;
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

// Kwartaal- en jaarkosten waar niemand voor spaart: melding bij Vermogen, en per rekening kiezen wat je ermee doet
const zonderPot = () => R.zonderPotje(D.posten, D.potjes);
const perJaar = ps => ps.reduce((t, p) => t + Math.round(R.perMaand(p) * 12), 0);
const inlegVoor = ps => Math.ceil(R.som(ps) / 100 - 1e-6) * 100;
function zonderMelding() {
  const ps = zonderPot();
  return ps.length ? `<button class="let" data-a="zonder"><span><b>Voor ${euro(perJaar(ps))} aan kosten per jaar heb je nog geen potje</b><span class="kl">${ps.length === 1 ? esc(ps[0].naam) : `${ps.length} rekeningen`}. Zet ${euro(inlegVoor(ps))} per maand opzij.</span></span><span class="pijl">›</span></button>` : '';
}
// Eén rekening per scherm: kiezen en door naar de volgende. Pas na het overzicht aan het eind wordt alles in één keer opgeslagen.
function zonderBlad() {
  const alle = zonderPot(), ps = alle.slice(0, 15), NIEUWE = '+nieuw', keuzes = new Map();
  const eersteDag = id => (D.potjes.find(p => R.gekoppeld(p) && p.rekening === id) || {}).dag || 1;
  // Een spaardoel met een bedrag of datum blijft een spaardoel, daar horen geen rekeningen bij
  const bestaand = D.potjes.filter(p => !p.doel && !p.eind).sort((a, b) => spaart(a) - spaart(b) || a.naam.localeCompare(b.naam, 'nl'));
  let laatste = 0; // het scherm waar 'Vorige' in het overzicht naar teruggaat
  let nieuweRek = null; // hier gemaakt, ook te kiezen bij de volgende rekeningen
  let rek = (D.rekeningen.slice().sort((a, c) => opRekening(c).length - opRekening(a).length)[0] || {}).id || NIEUWE, dag = eersteDag(rek);
  const hierGemaakt = tot => ps.slice(0, tot).map(p => keuzes.get(p.id)).filter(k => k && k.wat === 'nieuw');
  const knopRij = (v, n, sub, aan) => `<button type="button" class="rij" data-k="${v}"><span class="n">${n}<small>${sub}</small></span><span class="pijl">${aan ? '✓' : '›'}</span></button>`;
  const onder = (terug, rest) => `<div class="tss" style="margin-top:6px"><button type="button" class="knopt" id="z-terug" ${terug ? '' : 'hidden'}>‹ ${terug}</button><span></span><button type="button" class="knopt" id="z-rest" ${rest ? '' : 'hidden'}>De rest later</button></div>`;
  const scherm = (html, verder) => {
    const f = toon(html, async () => {});
    f.onsubmit = e => { e.preventDefault(); try { verder(f); } catch (err) { f.querySelector('.fout').textContent = err.message; } };
    blad.scrollTop = 0; blad.focus();
    return f;
  };
  const hoofd = (i, vraag) => `${kop('Kosten zonder potje')}${ps.length > 1 ? `<div class="stap" aria-hidden="true">${ps.map((_, j) => `<i class="${j <= i ? 'aan' : ''}"></i>`).join('')}</div>` : ''}
  <div class="lab">Rekening ${i + 1} van ${ps.length}</div><div class="tss" style="font-size:20px;font-weight:700;margin:2px 0"><span>${esc(ps[i].naam)}</span><span class="bed">${euro(R.perMaand(ps[i]), 2)} p/m</span></div>
  <p class="uitleg">${termijn(ps[i])}</p><div class="gkop"><span>${vraag}</span></div>`;
  const kiesEn = (i, k) => { keuzes.set(ps[i].id, k); i + 1 < ps.length ? stap(i + 1) : overzicht(); };

  function stap(i) {
    laatste = i;
    const p = ps[i], k = keuzes.get(p.id) || {}, potten = bestaand.length + hierGemaakt(i).length;
    const f = scherm(`${hoofd(i, 'Wat wil je hiermee?')}<div class="kaart">${knopRij('nieuw', 'Nieuw potje', `Zet ${euro(inlegVoor([p]))} per maand opzij`, k.wat === 'nieuw')}
    ${potten ? knopRij('pot', 'Bestaand potje', 'Doe het erbij in een potje dat je al hebt', k.wat === 'pot') : ''}
    ${knopRij('zo', 'Betaal ik zo', 'Geen potje, Poen vraagt het niet meer', k.wat === 'zo')}${knopRij('later', 'Later', 'Poen vraagt het een volgende keer weer', k.wat === 'later')}</div>${onder(i ? 'Vorige' : '', i + 1 < ps.length)}`, () => {});
    f.querySelectorAll('[data-k]').forEach(b => { const v = b.dataset.k; b.onclick = () => (v === 'nieuw' ? nieuwPotje(i) : v === 'pot' ? kiesPotje(i) : kiesEn(i, { wat: v })); });
    f.querySelector('#z-terug').onclick = () => stap(i - 1);
    f.querySelector('#z-rest').onclick = () => { ps.slice(i).forEach(x => keuzes.set(x.id, { wat: 'later' })); overzicht(); };
  }
  function kiesPotje(i) {
    const k = keuzes.get(ps[i].id) || {};
    const f = scherm(`${hoofd(i, 'In welk potje?')}<div class="kaart">${hierGemaakt(i).map(x => knopRij(x.id, esc(x.naam), 'net gemaakt', k.pot === x.id)).join('')}
    ${bestaand.map(x => knopRij(x.id, esc(x.naam), R.gekoppeld(x) ? `nu ${exact(x.inleg)} per maand` : 'nog geen spaarrekening gekozen', k.pot === x.id)).join('')}</div>${onder('Andere keuze')}`, () => {});
    f.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => verhogen(i, b.dataset.k); });
    f.querySelector('#z-terug').onclick = () => stap(i);
  }
  // De inleg gaat nooit vanzelf omhoog: per rekening ja of nee
  function verhogen(i, id) {
    const p = ps[i], { pot } = plan(i).potten.find(x => x.id === id) || { pot: bestaand.find(x => x.id === id) };
    if (!R.gekoppeld(pot)) { kiesEn(i, { wat: 'pot', pot: id, erbij: 0 }); return; }
    const { naar, blijft } = erbijIn(pot, p, D.posten), erbij = naar - pot.inleg, k = keuzes.get(p.id) || {}, zelfde = k.wat === 'pot' && k.pot === id;
    if (!erbij) { kiesEn(i, { wat: 'pot', pot: id, erbij }); return; }
    const f = scherm(`${hoofd(i, `Inleg van potje ${esc(pot.naam)} verhogen?`)}<div class="kaart">${knopRij('ja', `Ja, naar ${exact(naar)} per maand`, `Nu is dat ${exact(pot.inleg)}.${bestaand.some(x => x.id === id) ? ' Pas ook je overboeking aan.' : ''}`, zelfde && k.erbij)}
    ${knopRij('nee', `Nee, laat op ${exact(pot.inleg)}`, blijft, zelfde && !k.erbij)}</div>${onder('Ander potje')}`, () => {});
    f.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => kiesEn(i, { wat: 'pot', pot: id, erbij: b.dataset.k === 'ja' ? erbij : 0 }); });
    f.querySelector('#z-terug').onclick = () => kiesPotje(i);
  }
  function nieuwPotje(i) {
    const oud = keuzes.get(ps[i].id), k = oud && oud.wat === 'nieuw' ? oud : { naam: ps[i].naam, inleg: inlegVoor([ps[i]]), rek, dag };
    const f = scherm(`${hoofd(i, 'Nieuw potje')}<div class="f"><label for="z-wat">Waar is het potje voor?</label><input class="in" id="z-wat" name="wat" ${GEENVUL} maxlength="80" value="${esc(k.naam)}"></div>
    <div class="f"><label for="z-rek">Op welke spaarrekening komt het geld?</label><select class="in" id="z-rek" name="rek">${opties([...D.rekeningen, ...(nieuweRek ? [nieuweRek] : [])].map(r => [r.id, r.naam]).concat(nieuweRek ? [] : [[NIEUWE, 'Nieuwe spaarrekening…']]), k.rek)}</select></div>
    <div class="f" id="z-nieuwvak"><label for="z-nieuw">Nieuwe spaarrekening</label><input class="in" id="z-nieuw" name="nieuw" ${GEENVUL} maxlength="80" value="Spaarrekening"></div>
    <div class="twee"><div class="f"><label for="z-inleg">Inleg per maand</label><input class="in" id="z-inleg" name="inleg" ${cijfers} ${GEENVUL} value="${bedragTekst(k.inleg)}"></div><div class="f"><label for="z-dag">Elke maand op</label><select class="in" id="z-dag" name="dag">${opties([...Array.from({ length: 28 }, (_, d) => [d + 1, `dag ${d + 1}`]), [31, 'laatste dag']], k.dag)}</select></div></div><p class="uitleg" id="z-mis" aria-live="polite"></p>
    <div class="fout" role="alert"></div><button class="knop">${i + 1 < ps.length ? 'Volgende' : 'Naar het overzicht'}</button>${onder('Andere keuze')}`, () => {
      const naam = f.wat.value.trim(), nieuw = f.nieuw.value.trim();
      if (!naam) throw new Error('Vul in waar het potje voor is.');
      if (!goed()) throw new Error('Vul een geldige inleg in, bijvoorbeeld 15.');
      if (f.rek.value === NIEUWE && !nieuw) throw new Error('Vul in hoe de spaarrekening heet.');
      if (f.rek.value === NIEUWE) nieuweRek = { id: nieuwId(), naam: nieuw };
      rek = f.rek.value === NIEUWE ? nieuweRek.id : f.rek.value; dag = Number(f.dag.value);
      kiesEn(i, { wat: 'nieuw', id: k.id || nieuwId(), naam, inleg: goed(), rek, dag });
    });
    const goed = () => { const c = R.leesBedrag(f.inleg.value); return c && c <= 1e8 ? c : null; };
    const toonMis = () => {
      const t = goed() && R.tekortKomt(nieuwPot({ naam: '', inleg: goed(), rek: '', dag: Number(f.dag.value) }, [ps[i]]), D.posten, D.vandaag, 10);
      $('#z-mis').textContent = t ? `Je komt dan ${tekortTekst(t)}.${eersteTekst(t)}` : '';
    };
    const bij = e => { f.querySelector('.fout').textContent = ''; $('#z-nieuwvak').hidden = f.rek.value !== NIEUWE; if (e && e.target === f.rek) f.dag.value = eersteDag(f.rek.value); };
    f.oninput = e => { bij(e); toonMis(); }; bij(); toonMis();
    f.querySelector('#z-terug').onclick = () => stap(i);
  }
  // Alle keuzes bij elkaar: per potje de rekeningen die erin komen en de nieuwe inleg
  const nieuwPot = (k, xs) => ({ naam: k.naam, posten: xs.map(p => p.id), saldo: 0, saldoOp: D.vandaag, inleg: k.inleg, maandelijks: 0, dag: k.dag, vanaf: { op: D.vandaag, bedrag: 0 }, rekening: k.rek });
  function plan(tot = ps.length) {
    const uit = { zo: [], later: [], potten: [] }, per = new Map(), gemaakt = new Map(hierGemaakt(tot).map(k => [k.id, k]));
    for (const p of ps.slice(0, tot)) {
      const k = keuzes.get(p.id) || {}, id = k.wat === 'nieuw' ? k.id : k.pot;
      if (k.wat === 'zo') uit.zo.push(p);
      else if (gemaakt.has(id) || bestaand.some(x => x.id === id)) per.set(id, [...(per.get(id) || []), p]);
      else uit.later.push(p); // ook als het gekozen potje na 'Vorige' toch niet is gemaakt
    }
    for (const [id, erbij] of per) {
      const k = gemaakt.get(id), oud = bestaand.find(x => x.id === id), pot = k ? nieuwPot(k, erbij) : { ...oud, posten: [...oud.posten, ...erbij.map(p => p.id)] };
      let mis = null;
      if (R.gekoppeld(pot)) {
        pot.inleg += erbij.reduce((t, p) => t + (keuzes.get(p.id).erbij || 0), 0);
        const { nodig } = R.potje(pot, D.posten, D.vandaag);
        Object.assign(pot, { betaald: R.metBetaald(pot, D.vandaag), maandelijks: R.maandkosten(pot, D.posten), laag: laagBij(nodig, pot.inleg) });
        mis = R.tekortKomt(pot, D.posten, D.vandaag, 10);
      }
      uit.potten.push({ id, oud, pot: zonderLeeg(pot), erbij, mis });
    }
    return uit;
  }
  function overzicht() {
    const { zo, later, potten } = plan(), anders = x => R.gekoppeld(x.pot) && !(x.oud && x.oud.inleg === x.pot.inleg), bank = potten.filter(anders), los = potten.filter(x => !anders(x));
    if (!zo.length && !potten.length) { blad.close(); return; }
    const tekort = potten.filter(x => R.gekoppeld(x.pot) && !x.mis).reduce((t, x) => t + R.tekort(x.pot, D.posten, D.vandaag), 0), namen = xs => xs.map(x => esc(x.naam)).join(', ');
    const misRegel = x => (x.mis ? `<small>${tekortTekst(x.mis)}</small>` : '');
    const f = toon(`${kop('Klopt dit zo?')}
    ${bank.length ? `<p class="uitleg">Zet deze overboekingen klaar in de app van je bank. Elk potje heeft een eigen overboeking.</p><div class="kaart">${bank.map(({ pot, oud, erbij, mis }) => `<div class="rij"><span class="n">${esc(pot.naam)}<small>${oud ? `verhogen, was ${exact(oud.inleg)}` : 'nieuw'}, elke maand op ${dagNaam(pot.dag)}</small>${oud || erbij.length > 1 || erbij[0].naam !== pot.naam ? `<small>${oud ? 'erbij' : 'voor'}: ${namen(erbij)}</small>` : ''}${misRegel({ mis })}</span><span class="bed">${exact(pot.inleg)}</span></div>`).join('')}</div>` : ''}
    ${tekort ? `<p class="uitleg">Om op tijd genoeg te hebben, is nu eenmalig ${euro(tekort)} extra nodig. Bij het potje zie je daarna hoeveel.</p>` : ''}
    ${los.length || zo.length || later.length ? `<div class="kaart">${los.map(x => `<div class="rij"><span class="n">In potje ${esc(x.pot.naam)}<small>${namen(x.erbij)}</small>${R.gekoppeld(x.pot) ? `<small>inleg blijft ${exact(x.pot.inleg)}</small>` : ''}${misRegel(x)}</span></div>`).join('')}${[['Betaal ik zo', zo], ['Later', later]].filter(([, xs]) => xs.length).map(([n, xs]) => `<div class="rij"><span class="n">${n}<small>${namen(xs)}</small></span></div>`).join('')}</div>` : ''}
    <div class="fout" role="alert"></div><button class="knop">Opslaan</button>${onder('Vorige')}`, async () => {
      const zet = zo.map(p => ({ soort: 'posten', id: p.id, versie: p.versie, item: { ...inhoud(p), zelf: true } })), rekeningen = new Map();
      if (nieuweRek && bank.some(x => x.pot.rekening === nieuweRek.id)) zet.push({ soort: 'rekeningen', id: nieuweRek.id, versie: null, item: { naam: nieuweRek.naam, standen: [{ op: D.vandaag, bedrag: 0 }] } });
      for (const { id, oud, pot } of potten) {
        if (!oud) zet.push({ soort: 'potjes', id, versie: null, item: pot });
        else if (!R.gekoppeld(oud)) zet.push(potZet(oud, { posten: pot.posten }));
        else {
          const [potje_, rekening] = zetSaldo(oud, R.potStand(oud, D.vandaag), 0, { posten: pot.posten, inleg: pot.inleg, maandelijks: pot.maandelijks, laag: pot.laag, betaald: pot.betaald });
          zet.push(potje_);
          if (rekening) rekeningen.set(rekening.id, rekening); // twee potjes op dezelfde rekening: één keer opslaan
        }
      }
      await samen([...zet, ...rekeningen.values()]);
      potten.filter(x => R.gekoppeld(x.pot)).forEach(x => openRek.add(x.pot.rekening));
    });
    blad.scrollTop = 0; blad.focus();
    f.querySelector('#z-terug').onclick = () => stap(laatste);
  }
  stap(0);
}

const potje = id => D.potjes.find(p => p.id === id);
Object.assign(TIK, {
  koppel: v => koppelBlad(potje(v)),
  inleg: v => inlegBlad(potje(v)),
  omzet: v => omzetBlad(D.rekeningen.find(r => r.id === v)),
  zonder: zonderBlad,
  klap: v => { openRek.has(v) ? openRek.delete(v) : openRek.add(v); teken(); },
  regel: v => postBlad(null, potje(v)),
  potbij: v => koppelBlad({ posten: [], saldo: null, saldoOp: null, rekening: v }),
  stort: v => stortBlad(potje(v)),
  betaald: v => { const [pot, p, maand] = v.split('/'); betaalBlad(potje(pot), post(p), maand); },
});
