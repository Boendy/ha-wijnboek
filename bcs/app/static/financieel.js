// Financieel: terugkijken per kalendermaand, vooruitkijken per ronde van vier weken, en wie er nog moet betalen.
'use strict';
Object.assign(S, { kant: 'maand', maand: null, vooruit: 0 });
const finTabs = () => `<div class="seg f">${[['maand', 'Per maand'], ['vooruit', 'Vooruit']].map(([v, n]) => `<button data-a="kant" data-v="${v}" ${S.kant === v ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</div>`;
const pijlen = (actie, midden, terug, verder) => `<div class="blader"><button data-a="${actie}" data-v="-1" aria-label="Vorige" ${terug ? '' : 'disabled'}>${ICOON.links}</button><span>${midden}</span><button data-a="${actie}" data-v="1" aria-label="Volgende" ${verder ? '' : 'disabled'}>${ICOON.rechts}</button></div>`;
const maandTekst = m => `${MND[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const groot = s => s[0].toUpperCase() + s.slice(1);

function openKaart() {
  const xs = R.openstaand(D);
  return xs.length ? `<button class="let" data-a="tab" data-v="open"><span><b>Nog te ontvangen: ${euro(R.som(xs))}</b><span class="kl">${aantal(xs.length, 'beurt', 'beurten')} nog niet betaald</span></span><span class="pijl">›</span></button>` : '';
}
function gemistKaart() {
  const xs = R.beurten(D, R.plus(D.vandaag, -28), R.plus(D.vandaag, -1)).filter(b => b.status === 'gepland');
  return xs.length ? `<button class="let" data-a="tab" data-v="gemist"><span><b>${aantal(xs.length, 'beurt', 'beurten')} niet afgevinkt</b><span class="kl">Gedaan of overgeslagen? Pas dan kloppen je inkomsten.</span></span><span class="pijl">›</span></button>` : '';
}
function perMaand() {
  S.maand ||= D.vandaag.slice(0, 7);
  const m = S.maand, bs = R.maand(D, m), t = R.totaal(bs, D.vandaag), nu = D.vandaag.slice(0, 7);
  const weken = [...new Set(t.gedaan.map(b => { const p = R.plaats(b.op); return R.datumVan(p.ronde, p.week); }))].sort();
  const weekRij = w => { const g = t.gedaan.filter(b => b.op >= w && b.op <= R.plus(w, 6)); return [w, R.som(g), g.length]; };
  const rijen = weken.map(weekRij), hoogst = Math.max(1, ...rijen.map(r => r[1]));
  const wijze = ['contant', 'tikkie', 'bank', ''].map(v => [v, t.gedaan.filter(b => b.betaal === v)]).filter(x => x[1].length);
  return `${pijlen('maand', `<h1>${groot(maandTekst(m))}</h1>`, true, m < nu)}
  <div class="lab mid">Verdiend</div><div class="groot mid">${euro(t.verdiend)}</div><p class="lab mid">${aantal(t.gedaan.length, 'beurt', 'beurten')}${m === nu && t.straks.length ? `, nog ${euro(R.som(t.straks))} gepland deze maand` : ''}</p>
  <div class="acties"><div class="getal kaart mid" style="margin:0"><b>${euro(t.betaald)}</b><br><span class="lab">betaald</span></div><div class="getal kaart mid" style="margin:0"><b>${euro(t.open)}</b><br><span class="lab">nog te ontvangen</span></div></div>
  ${rijen.length ? `<div class="gkop"><span>Per week</span></div><div class="kaart">${rijen.map(([w, s, n]) => `<div class="rij"><span class="n">Week ${R.plaats(w).week}<small>${kort(w)} t/m ${kort(R.plus(w, 6))} · ${aantal(n, 'beurt', 'beurten')}</small></span><span class="streep"><i style="width:${s / hoogst * 100}%"></i></span><span class="bed" style="min-width:64px">${euro(s)}</span></div>`).join('')}</div>
  <div class="gkop"><span>Per betaalwijze</span></div><div class="kaart">${wijze.map(([v, g]) => `<div class="rij"><span class="n">${BETAAL[v]}<small>${aantal(g.length, 'beurt', 'beurten')}</small></span><span class="bed">${euro(R.som(g))}</span></div>`).join('')}</div>
  <button class="knop stil" data-a="tab" data-v="rapport">Rapport van ${MND[Number(m.slice(5)) - 1]}</button>` : '<p class="leeg mid">In deze maand is er nog niets afgevinkt.</p>'}`;
}
function vooruit() {
  const nu = Math.max(0, R.plaats(D.vandaag).ronde), r = nu + S.vooruit, bs = R.ronde(D, r), t = R.totaal(bs, D.vandaag);
  const weken = [1, 2, 3, 4].map(w => { const van = R.datumVan(r, w), g = R.totaal(bs.filter(b => b.op >= van && b.op <= R.plus(van, 6)), D.vandaag); return [w, van, g]; });
  const hoogst = Math.max(1, ...weken.map(x => x[2].verwacht));
  return `${pijlen('ronde', `<h1>${S.vooruit === 0 ? 'Deze ronde' : S.vooruit === 1 ? 'Volgende ronde' : `Over ${S.vooruit} rondes`}</h1><small>${lang(R.datumVan(r, 1))} t/m ${lang(R.datumVan(r, 4, 7))}</small>`, S.vooruit > 0, S.vooruit < 12)}
  <div class="lab mid">Verwacht in deze 4 weken</div><div class="groot mid">${euro(t.verwacht)}</div>
  <p class="lab mid" style="margin-bottom:14px">${t.gedaan.length ? `${euro(t.verdiend)} al verdiend, ${euro(R.som(t.straks))} nog gepland` : 'als je geen extra afspraken maakt'}</p>
  ${bs.some(b => b.status === 'gepland' && b.bedrag === null) ? '<p class="lab mid open_" style="margin-bottom:14px">Er ontbreken nog tarieven, dus het wordt meer.</p>' : ''}<div class="kaart">${weken.map(([w, van, g]) => `<button class="rij" data-a="naarweek" data-v="${r}-${w}"><span class="n">Week ${w}<small>${kort(van)} t/m ${kort(R.plus(van, 6))} · ${aantal(g.gedaan.length + g.straks.length, 'klant', 'klanten')}</small></span><span class="streep"><i style="width:${g.verwacht / hoogst * 100}%"></i></span><span class="bed" style="min-width:64px">${euro(g.verwacht)}</span><span class="pijl">›</span></button>`).join('')}</div>
  <p class="uitleg">Klanten van 1x per 8 of 12 weken tellen alleen mee in de ronde waarin ze aan de beurt zijn. Wie op pauze staat telt niet mee.</p>`;
}
SCHERM.financieel = () => `${finTabs()}${openKaart()}${gemistKaart()}${S.kant === 'maand' ? `${perMaand()}<button class="knop stil" data-a="tab" data-v="jaar" style="margin-top:10px">Jaaroverzicht</button>` : vooruit()}`;
ACTIE.kant = v => { S.kant = v; teken(); };
ACTIE.maand = v => { S.maand = R.maandPlus(S.maand, Number(v)); teken(); };
ACTIE.ronde = v => { S.vooruit += Number(v); teken(); };
ACTIE.naarweek = v => { [S.ronde, S.week] = v.split('-').map(Number); S.open = {}; naar('overzicht'); };

const terugFin = '<button class="knopt" data-a="tab" data-v="financieel">‹ Financieel</button>';
SCHERM.open = () => {
  const xs = onthoud(R.openstaand(D).map(b => ({ ...b, vast: b })));
  return `${terugFin}<div class="kop"><h1>Nog te ontvangen</h1><b>${euro(R.som(xs))}</b></div>${xs.length ? `<p class="uitleg">Tik op het rondje als er betaald is.</p>` : '<p class="leeg">Iedereen heeft betaald.</p>'}
  ${['tikkie', 'bank', 'contant', ''].map(v => { const g = xs.filter(b => b.betaal === v); return g.length ? `<div class="gkop"><span>${BETAAL[v]}</span><span>${euro(R.som(g))}</span></div><div class="kaart">${g.map(b => `<div class="beurt"><button class="tik" data-a="betaald" data-v="${b.id}" aria-label="${esc(adres(b.k))} heeft betaald"><span class="vink"></span></button><button class="rij" data-a="beurt" data-v="${b.id}"><span class="n"><span class="adres">${esc(adres(b.k))}</span><small>Gedaan op ${datum(b.op)}, ${aantal(R.verschil(b.op, D.vandaag), 'dag', 'dagen')} geleden</small></span><span class="bed">${euro(b.bedrag)}</span></button></div>`).join('')}</div>` : ''; }).join('')}`;
};
ACTIE.betaald = id => { const b = zoekBeurt(id); if (b) doe(() => metTerug(`${adres(b.k)} heeft betaald.`, beurtZet(b, R.kaal(b, { betaald: D.vandaag })))); };
SCHERM.gemist = () => {
  const xs = onthoud(R.beurten(D, R.plus(D.vandaag, -28), R.plus(D.vandaag, -1)).filter(b => b.status === 'gepland')), dagen = [...new Set(xs.map(b => b.op))];
  return `${terugFin}<div class="kop"><h1>Niet afgevinkt</h1></div>${xs.length ? '<p class="uitleg">Tik op het rondje als je geweest bent. Tik op het adres om over te slaan of te verplaatsen.</p>' : '<p class="leeg">Alles van de afgelopen vier weken is afgevinkt.</p>'}
  ${dagen.map(d => { const g = xs.filter(b => b.op === d); return `<div class="gkop"><span>${dagVan(d)} ${lang(d)}</span><span>${euro(R.som(g))}</span></div><div class="kaart">${g.map(beurtRij).join('')}</div><button class="knopt" data-a="allegedaan" data-v="${d}">Alles van deze dag is gedaan</button>`; }).join('')}`;
};
ACTIE.allegedaan = d => { const g = beurtenNu.filter(b => b.op === d && b.status === 'gepland'); doe(() => metTerug(`${aantal(g.length, 'beurt', 'beurten')} afgevinkt.`, ...g.map(vink))); };

// Rapport: alles wat er in een maand gedaan is, ook als tekst te delen
const rapportBeurten = () => R.maand(D, S.maand).filter(b => b.status === 'gedaan');
SCHERM.rapport = () => {
  S.maand ||= D.vandaag.slice(0, 7);
  const bs = onthoud(rapportBeurten()), dagen = [...new Set(bs.map(b => b.op))];
  return `${terugFin}<div class="kop"><h1>Rapport ${maandTekst(S.maand)}</h1></div><p class="uitleg">${aantal(bs.length, 'beurt', 'beurten')}, samen ${euro(R.som(bs))}.</p>
  <button class="knop stil" data-a="deel">Rapport delen</button>
  ${dagen.map(d => { const g = bs.filter(b => b.op === d); return `<div class="gkop"><span>${dagVan(d)} ${lang(d)}</span><span>${euro(R.som(g))}</span></div><div class="kaart">${g.map(b => `<button class="rij" data-a="klant" data-v="${b.klant}"><span class="n"><span class="adres">${esc(adres(b.k))}</span><small>${BETAAL[b.betaal]}${b.binnen ? ' · ook binnen' : ''} · ${b.betaald ? 'betaald' : '<span class="open_">nog betalen</span>'}</small></span><span class="bed">${euro(b.bedrag)}</span><span class="pijl">›</span></button>`).join('')}</div>`; }).join('')}`;
};
ACTIE.deel = () => {
  const bs = rapportBeurten();
  deelTekst( [`BCS, ${maandTekst(S.maand)}`, `${aantal(bs.length, 'beurt', 'beurten')}, samen ${euro(R.som(bs))}`, '', ...bs.map(b => `${datum(b.op)}  ${adres(b.k)}  ${euro(b.bedrag)}  ${BETAAL[b.betaal]}${b.betaald ? '' : ' (nog betalen)'}`)].join('\n'));
};
const deelTekst = tekst => doe(async () => {
  if (navigator.share) { try { await navigator.share({ text: tekst }); } catch (e) { if (e.name !== 'AbortError') throw new Error('Delen lukt hier niet.'); } return; }
  try { await navigator.clipboard.writeText(tekst); } catch { throw new Error('Kopiëren lukt hier niet.'); }
  toast('Het rapport is gekopieerd.');
});

// Jaaroverzicht, voor de belasting: wat er in een kalenderjaar gedaan en betaald is
const jaarCijfers = () => {
  const bs = R.jaar(D, S.jaar), deel_ = v => bs.filter(b => b.betaal === v);
  return { bs, maanden: MND.map((m, i) => [m, bs.filter(b => Number(b.op.slice(5, 7)) === i + 1)]).filter(x => x[1].length), wijze: ['contant', 'tikkie', 'bank', ''].map(v => [v, deel_(v)]).filter(x => x[1].length), open: bs.filter(b => !b.betaald) };
};
SCHERM.jaar = () => {
  S.jaar ||= D.vandaag.slice(0, 4);
  const c = jaarCijfers(), rij = (n, g) => `<div class="rij"><span class="n">${n}<small>${aantal(g.length, 'beurt', 'beurten')}</small></span><span class="bed">${euro(R.som(g))}</span></div>`;
  return `${terugFin}${pijlen('jaar', `<h1>${S.jaar}</h1>`, true, S.jaar < D.vandaag.slice(0, 4))}<div class="lab mid">Verdiend in ${S.jaar}</div><div class="groot mid">${euro(R.som(c.bs))}</div><p class="lab mid" style="margin-bottom:14px">${aantal(c.bs.length, 'beurt', 'beurten')}${c.open.length ? `, waarvan ${euro(R.som(c.open))} nog niet betaald` : ''}</p>
  ${c.bs.length ? `<button class="knop stil" data-a="deeljaar">Jaaroverzicht delen</button><div class="gkop"><span>Per maand</span></div><div class="kaart">${c.maanden.map(([m, g]) => rij(groot(m), g)).join('')}</div><div class="gkop"><span>Per betaalwijze</span></div><div class="kaart">${c.wijze.map(([v, g]) => rij(BETAAL[v], g)).join('')}</div>` : ''}
  <p class="uitleg">Telt alleen beurten die in BCS zijn afgevinkt, op de dag dat je er was.</p>`;
};
ACTIE.jaar = v => { S.jaar = String(Number(S.jaar) + Number(v)); teken(); };
ACTIE.deeljaar = () => {
  const c = jaarCijfers(), regel = (n, g) => `${n}: ${euro(R.som(g))} (${aantal(g.length, 'beurt', 'beurten')})`;
  deelTekst([`BCS, jaaroverzicht ${S.jaar}`, regel('Verdiend', c.bs), `Nog niet betaald: ${euro(R.som(c.open))}`, '', ...c.maanden.map(([m, g]) => regel(groot(m), g)), '', ...c.wijze.map(([v, g]) => regel(BETAAL[v], g))].join('\n'));
};
