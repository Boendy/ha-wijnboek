/* De Kurkentocht: schermen en veilig bewaren. Rekenregels en teksten staan in tocht.js.
   Bewaren gaat altijd zo: eerst in de telefoon, dan naar de server, en pas als de server ja zegt mag het uit de telefoon. */
(()=>{
'use strict';
const K=window.Kurk,{$,esc}=K,box=()=>$('#tochtBox');
let tochten=null,ui={s:'lijst'},fout='',bezig=false,sleutel='';
const t=()=>tochten.find(x=>x.id===ui.id);
const id=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const ster=v=>'★ '+String(v).replace('.',',');

/* ---------- veilig bewaren ---------- */
const lees=()=>{try{return JSON.parse(localStorage.getItem(sleutel))||[]}catch{return[]}};
const zet=l=>{try{l.length?localStorage.setItem(sleutel,JSON.stringify(l)):localStorage.removeItem(sleutel);return true}catch{return false}};
let geheugen=[]; // vangnet als de telefoon niets wil opslaan
const wachtrij=()=>[...lees(),...geheugen];
function erbij(p){teller++;if(!zet([...lees(),p]))geheugen.push(p);toepassen(p);stuur()}
function toepassen(p){if(p.tocht&&!tochten.some(x=>x.id===p.tocht.id))tochten.push({...p.tocht,log:[]});
  for(const r of p.regels){const x=tochten.find(y=>y.id===r.tocht);if(x&&!x.log.some(l=>l.cid===r.cid))x.log.push(r)}}
function opzij(p){try{const k=sleutel+':geweigerd';localStorage.setItem(k,JSON.stringify([...(JSON.parse(localStorage.getItem(k))||[]),p]))}catch{}}
const regel=(tocht,soort,stap,data)=>({cid:id(),tocht,t:Date.now(),soort,stap,data});
const voeg=(soort,stap,data)=>erbij({p:id(),regels:[regel(ui.id,soort,stap,data)]});
async function stuur(){
  if(bezig)return;bezig=true;
  try{let l;while((l=wachtrij()).length){const p=l[0];
      try{const j=await K.api('tocht',{method:'POST',body:{tocht:p.tocht,regels:p.regels}});
        if(!j||!p.regels.every(x=>(j.bewaard||[]).includes(x.cid)))throw{code:0}}
      catch(e){if(e.code!==400)throw e;opzij(p)} // geweigerd: apart bewaren, zodat de rest niet blijft wachten
      zet(lees().filter(x=>x.p!==p.p));geheugen=geheugen.filter(x=>x.p!==p.p)}fout=''}
  catch(e){fout=e&&e.code===401?'login':'net'}
  finally{bezig=false;toonStand()}}
function toonStand(){const e=$('#tochtStand');if(!e)return;const n=wachtrij().length;
  e.textContent=!n?'Alles is opgeslagen ✓':fout==='login'?'Nog niet opgeslagen: log opnieuw in. Je antwoorden staan veilig in deze telefoon.':fout?'Nog niet opgeslagen. Je antwoorden staan in deze telefoon, Kurk probeert het zo weer.':'Opslaan…';
  e.classList.toggle('let',!!n&&!!fout)}
addEventListener('online',()=>sleutel&&stuur());
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&sleutel)stuur()});
setInterval(()=>{if(sleutel&&wachtrij().length)stuur()},20000);

let geladen=0,teller=0;
async function laad(){
  sleutel='kurk-tocht-wacht:'+K.email;await stuur();const n=teller;
  const r=await K.api('tocht');if(!r||!Array.isArray(r.tochten))throw{code:0};
  if(tochten&&(n!==teller||bezig))return false; // intussen getikt: wat op het scherm staat is nieuwer
  tochten=r.tochten;wachtrij().forEach(toepassen);geladen=Date.now();return true}

/* ---------- hulp ---------- */
const van=k=>K.wines.filter(w=>!w.verwijderd&&w.kleur===k);
const set=()=>KT.SETS[t().kleur];
const sterren=w=>(+w.cijfer||0)/2;
const inHuis=w=>w.status==='kelder'&&(parseInt(w.flessen)||0)>0;
// Een fles die beter wordt van liggen, raadt de tocht niet aan. Zelf kiezen mag wel.
const wacht=w=>K.drinkAdvies(w).kleur==='geel';
function gebruikt(s){return new Set([...s.klaar.map(x=>x.proef.wijn),...s.extra.map(x=>x.wijn)])}
function stand(x=t()){const s=KT.staat(x),g=gebruikt(s);
  // Wijnen van deze kleur met sterren van buiten de tocht tellen (half) mee.
  const buiten=van(x.kleur).filter(w=>sterren(w)&&!g.has(w.id)).map(w=>proefVan(w,null,sterren(w),{}));
  return{s,sm:KT.smaak(s,x.plan.vooraf,buiten)}}
function proefVan(w,o,st,a,meer){const l=KT.les(w,o);
  return{kleur:w.kleur,wijn:w.id,naam:w.naam,jaargang:w.jaargang||'',sterren:st,a,stijl:KT.stijlVan(w).stijl,druif:l.druif,streek:l.streek||w.streek||'',land:w.land||'',
    kaart:KT.kaartVan(w,l.druif),p:Object.keys(w.profiel||{}).length?w.profiel:(o?o.p:{}),prijs:w.prijs||null,...meer}}
const pad=(s)=>{const n=Math.max(8,s.lijst.length);return`<div class="kpad" role="img" aria-label="${s.aantal} van ${n} wijnen geproefd">${Array.from({length:n},(_,i)=>{const x=s.lijst[i],d=x&&x.proef,nu=!d&&x&&s.open[0]===x;return`<i class="${d?'af':nu?'nu':''}">${d?'✓':i+1}</i>`}).join('')}</div>`};
const kaart=(kop,h)=>`<div class="card">${kop?`<h3 class="kk">${kop}</h3>`:''}${h}</div>`;
const terug=(tekst,naar)=>`<button type="button" class="terug" data-ga="${naar}">← ${tekst}</button>`;
const flesje=k=>`<svg viewBox="0 0 24 48" aria-hidden="true"><path d="M9 2h6v12c0 3 5 5 5 11v18a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V25c0-6 5-8 5-11z" fill="${k==='Rood'?'#8d3a4c':'#dfe3b8'}"/><path d="M4 28h16v10H4z" fill="#fff"/></svg>`;
/* Wijnglas dat met elke geproefde wijn voller raakt. */
const TINT={Wit:['#efe3a0','#d9c566'],Rood:['#9c3850','#6d1f33']};
let glasNr=0;
const glas=(k,deel)=>{const i='kg'+(++glasNr),y=48-(deel?8+Math.min(1,deel)*30:0),[a,b]=TINT[k]||TINT.Wit;
  return`<svg class="kglas" viewBox="0 0 48 92" fill="none" aria-hidden="true"><defs><clipPath id="${i}c"><path d="M11 6h26c3 18 0 40-13 42C11 46 8 24 11 6z"/></clipPath><linearGradient id="${i}v" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${deel?`<rect x="0" y="${y}" width="48" height="50" fill="url(#${i}v)" clip-path="url(#${i}c)"/>`:''}<path d="M11 6h26c3 18 0 40-13 42C11 46 8 24 11 6zM24 48v34M13 84c3-2 19-2 22 0" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`};
const foto=w=>w&&w.foto?`<img src="${esc(w.foto)}" alt="">`:flesje(w&&w.kleur);
const rij=(w,rechts,attr)=>`<button type="button" class="krij" ${attr}><span class="kf">${foto(w)}</span><span><b>${esc(w.naam)}${w.jaargang&&!String(w.naam).includes(w.jaargang)?' '+esc(w.jaargang):''}</b><small>${esc(K.herkomst(w))}</small></span><em>${rechts}</em></button>`;

/* ---------- schermen ---------- */
const S={};
S.lijst=()=>{
  const l=tochten.map(x=>({x,...stand(x)})),aan=l.filter(y=>!y.s.gestopt),uit=l.filter(y=>y.s.gestopt);
  const kt=y=>{const n=Math.max(8,y.s.lijst.length),o=y.s.open[0];return`<button type="button" class="card ktocht" data-open="${esc(y.x.id)}">${glas(y.x.kleur,y.s.aantal/n)}<span><b>${esc(y.x.kleur)}</b><small>${y.s.verslag&&!o?'Klaar, bekijk je verslag':`${y.s.aantal} van ${n} geproefd`}</small><span class="kstap ${esc(y.x.kleur)}">${Array.from({length:n},(_,i)=>`<i${i<y.s.aantal?' class="af"':''}></i>`).join('')}</span></span><em aria-hidden="true">›</em></button>`};
  const nieuw=Object.keys(KT.SETS).filter(k=>!aan.some(y=>y.x.kleur===k&&(!y.s.verslag||y.s.open.length)));
  return`<a class="terug" href="#smaak">← Smaak</a><h2>De Kurkentocht</h2><p class="ksub">Ontdek fles voor fles wat jij lekker vindt, zodat je straks zelf kiest van een wijnkaart.</p>
  ${aan.map(kt).join('')}
  ${nieuw.length?`<h3 class="kk">Nieuwe tocht</h3>${nieuw.map(k=>`<button type="button" class="card ktocht" data-nieuw="${k}">${glas(k,0)}<span><b>${k}</b><small>Ongeveer 8 wijnen, in je eigen tempo</small></span><em aria-hidden="true">›</em></button>`).join('')}`:''}
  <p class="hint">Je kunt tochten naast elkaar doen. Testversie: alleen jij ziet dit. Rosé en Bubbels komen later.</p>
  ${uit.length?`<details><summary>Gestopte tochten</summary>${uit.map(y=>`<div class="kregel"><span>${esc(y.x.kleur)}, ${y.s.aantal} wijnen</span><button type="button" class="sec" data-hervat="${esc(y.x.id)}">Verder gaan</button></div>`).join('')}</details>`:''}`};

S.vooraf=()=>{
  return`${terug('Tochten','lijst')}<h2>${esc(ui.kleur)}: waar hou je van?</h2><p class="ksub">Een eerste gok. Wat je proeft telt daarna zwaarder. Overslaan mag.</p>
  ${KT.SETS[ui.kleur].vooraf.map(q=>`<h3 class="kq">${q.t}</h3><div class="kch">${q.o.map(([v,x])=>`<button type="button" data-vk="${q.k}" data-vv="${v}" aria-pressed="${ui.v[q.k]===v}">${x}</button>`).join('')}</div>`).join('')}
  <button type="button" class="wide" data-start="1" style="margin-top:18px">Maak mijn plan</button>`};

S.tocht=()=>{const{s,sm}=stand(),x=t(),open=s.open[0],z=KT.zin(sm),sp=KT.spiek(sm);
  const regelS=y=>y.proef?`<button type="button" class="kregel" data-uit="${y.n}"><span><small>${esc(KT.STIJL[y.proef.stijl]||'')}</small><b>${esc(y.proef.naam)}</b></span><em>${ster(y.proef.sterren)}</em></button>`
    :`<button type="button" class="kregel open" data-stap="${y.n}"><span><small>Wijn ${y.n} · ${esc(KT.STIJL[y.o.stijl])}</small><b>${esc(y.o.titel)}</b></span><em>${y===open?'Nu':'›'}</em></button>`;
  const oef=[4,8].find(n=>s.aantal>=n&&!s.oefen[n]);
  const klaarK=KT.magKlaar(s)&&!open;
  return`${terug('Tochten','lijst')}<h2>${esc(x.kleur)}</h2>${pad(s)}
  ${klaarK?kaart('Je bent er',`<p>${KT.helder(sm)||s.aantal>=12?'Jouw smaak is duidelijk genoeg voor een verslag.':'Er is al een beeld, maar een paar extra wijnen maken het scherper.'}</p><button type="button" class="wide" data-ga="verslag">Bekijk mijn verslag</button>${s.aantal<12?'<button type="button" class="sec wide" data-meer="1" style="margin-top:8px">Nog een wijn</button>':''}`):''}
  ${s.aantal<4?'<p class="ksub">De eerste vier zijn zo verschillend mogelijk. De volgorde kies je zelf.</p>':''}
  <div class="card kl">${s.lijst.map(regelS).join('')}</div>
  ${oef?`<button type="button" class="card ktocht" data-oefen="${oef}"><span class="kbol kaartje">?</span><span><b>Oefen met een wijnkaart</b><small>Welke zou jij kiezen?</small></span><em aria-hidden="true">›</em></button>`:''}
  ${sm.alle.length?`<details class="kd"${s.aantal?' open':''}><summary>Jouw spiekbriefje</summary><p><b>${esc(z.kop)}.</b> ${esc(z.tekst)}</p>${spiekH(sp)}</details>`:''}
  <p class="hint">Iets anders gedronken? Beoordeel het gewoon in Kurk, het telt mee.</p>
  <button type="button" class="klink" data-stop="1">Tocht stoppen</button>`};
const spiekH=sp=>[['Zoek naar',sp.goed],['Leuk om te proberen',sp.leuk],['Minder voor jou',sp.minder]].filter(x=>x[1].length).map(([k,l])=>`<p><small>${k}</small><br>${l.map(esc).join('<br>')}</p>`).join('')+(sp.ober&&sp.goed.length?`<p><small>Zeg tegen de ober</small><br>“${esc(sp.ober)}”</p>`:'');

S.stap=()=>{const{s}=stand(),y=s.lijst.find(q=>q.n===ui.n),o=y.o,g=gebruikt(s),alle=van(t().kleur).filter(w=>!g.has(w.id));
  const pas=alle.filter(w=>KT.past(o,w,y.n)),huis=pas.filter(inHuis).filter(w=>!sterren(w)).sort((a,b)=>wacht(a)-wacht(b)),ken=pas.filter(w=>sterren(w)),rest=alle.filter(w=>!pas.includes(w)&&(inHuis(w)||sterren(w)));
  const tip=o.tip?`<p class="hint" style="margin:10px 0 0">Tip: ${esc(o.tip[0])}, ${esc(o.tip[1])}, ${esc(o.tip[2])}</p>`:'';
  return`${terug(esc(t().kleur),'tocht')}<h2>${esc(o.titel)}</h2><p class="ksub">Wijn ${y.n} · ${esc(KT.STIJL[o.stijl])}${o.waarom?'. '+esc(o.waarom):''}</p>
  ${huis.length?kaart('Staat al in huis',huis.map(w=>rij(w,wacht(w)?'<span class="kwacht">Laten liggen</span>':'Proef',`data-fles="${esc(w.id)}"`)).join('')):''}
  ${ken.length?kaart('Ken je al',ken.map(w=>rij(w,ster(sterren(w)),`data-fles="${esc(w.id)}"`)).join('')):''}
  ${kaart('Let op het etiket',o.etiket.map(e=>`<p>${e}</p>`).join('')+tip)}
  <p class="hint">Waar je hem koopt, maakt niet uit. Rond de € 10 is ruim genoeg. Een glas telt ook.</p>
  <button type="button" class="wide" data-scan="1">Ik heb er een, scan hem</button>
  <button type="button" class="sec wide" data-niet="1" style="margin-top:8px">Ik kan hem niet vinden</button>
  ${rest.length?`<details class="kd"><summary>Een andere ${set().bijv} wijn</summary>${rest.map(w=>rij(w,sterren(w)?ster(sterren(w)):'Proef',`data-anders="${esc(w.id)}"`)).join('')}</details>`:''}`};

const proefuitleg='<ol class="kol"><li><b>Ruik eerst.</b> Draai het glas rond en ruik rustig.</li><li><b>Neem een slok.</b> Laat hem even door je mond gaan.</li><li><b>Let op één ding.</b> Kurk zegt steeds waarop.</li></ol><p class="hint" style="margin-bottom:0">Er is geen fout antwoord.</p>';
S.les=()=>{const w=wijn(),{s}=stand(),y=s.lijst.find(q=>q.n===ui.n),l=KT.les(w,y.o),eerst=!s.klaar.some(q=>!q.proef.bekend);
  return`${terug('Terug','stap')}<div class="card kles"><div class="kw"><span class="kf">${foto(w)}</span><div><h3 class="kk">${esc(w.naam)}</h3><p>${esc(K.herkomst(w))}</p><p>${esc((w.druiven||[]).join(', '))}</p></div></div>
  ${l.stukjes.map(([k,x])=>`<div class="kst"><b>${esc(k)}</b><p>${esc(x)}</p></div>`).join('')}
  <div class="kop"><b>Let hier op</b><p>${esc(l.letop)}</p></div><p class="hint" style="margin:10px 0 0">Schenk op ${esc(l.schenk)}.</p></div>
  ${eerst?kaart('Zo proef je',proefuitleg):`<details class="kd"><summary>Zo proef je</summary>${proefuitleg}</details>`}
  <button type="button" class="wide" data-ga="vragen">Proeven maar</button>`};

const wijn=()=>K.wines.find(w=>w.id===ui.w);
function antwoorden(){const{s}=stand(),y=s.lijst.find(q=>q.n===ui.n);return y.concept.wijn===ui.w&&!ui.extra?y.concept:(ui.los=ui.los||{})}
S.vragen=()=>{const w=wijn(),{s}=stand(),a=antwoorden(),st=a.sterren??(sterren(w)||0),nr=s.aantal+1;
  const qs=t().plan.vragen.filter(q=>!q.vanaf||nr>=q.vanaf);
  return`${terug('Terug','les')}<h2>Hoe was hij?</h2><p class="ksub">${esc(w.naam)}</p>
  <div class="kster" role="group" aria-label="Sterren">${[1,2,3,4,5].map(i=>`<button type="button" data-ster="${i}" aria-label="${i} ster${i===1?'':'ren'}"><span style="--v:${Math.max(0,Math.min(1,st-i+1))*100}%">★</span></button>`).join('')}<b>${st?String(st).replace('.',','):''}</b></div>
  <p class="hint" style="margin-top:0">Tik links op een ster voor een halve.</p>
  ${qs.map(q=>`<h3 class="kq">${q.t}${q.term?` <small>(${q.term})</small>`:''}</h3><div class="kch">${q.o.map(([v,x])=>{const aan=q.meer?(a[q.k]||[]).includes(v):a[q.k]===v;return`<button type="button" data-ak="${q.k}" data-av="${v}" aria-pressed="${aan}">${x}</button>`}).join('')}</div>`).join('')}
  <h3 class="kq">Eigen opmerking <small>(mag leeg, alleen voor jou)</small></h3><textarea id="kOpm" rows="2" maxlength="500">${esc(a.opm||'')}</textarea>
  <button type="button" class="wide" data-klaar="1" style="margin-top:14px"${st?'':' disabled'}>Klaar</button>
  <button type="button" class="klink" data-telniet="1">Fles niet goed? Telt niet mee</button>`};

S.uit=()=>{const{s,sm}=stand(),y=s.lijst.find(q=>q.n===ui.n),p=ui.extraP||y.proef,w=K.wines.find(q=>q.id===p.wijn),l=w?KT.les(w,y&&y.o):{raad:null},r=ui.extraP?null:l.raad,ra=s.raad[ui.n],z=KT.zin(sm),v=s.open[0];
  const as=set().balk;
  return`${terug(esc(t().kleur),'tocht')}<h2>${esc(p.naam)}</h2>${pad(s)}
  ${kaart('Wat zegt dit over jou?',`<p>${esc(KT.overJou(p))}</p>${p.a&&p.a.opm?`<p class="hint">Jij schreef: ${esc(p.a.opm)}</p>`:''}`)}
  ${ui.extraP?`<div class="kop" style="margin-bottom:12px"><p>Deze telt mee voor je smaak. Wijn ${ui.n} staat nog open.</p></div>`:''}
  ${kaart(esc(z.kop),`<p>${esc(z.tekst)}</p>${as.map(([k,a,b])=>`<div class="kas"><span>${a}</span><i><u style="left:${(sm.as[k]-1)/4*100}%"></u></i><span>${b}</span></div>`).join('')}`)}
  ${r?`<div class="card"><h3 class="kk">Even raden</h3><p>${esc(r[0])}</p><div class="kraad">${r[1].map((x,i)=>`<button type="button" class="sec${ra?(i===r[2]?' goed':i===ra.keuze?' mis':''):''}" data-raad="${i}"${ra?' disabled':''}>${esc(x)}${ra&&i===r[2]?' ✓':''}</button>`).join('')}</div>${ra?`<div class="kop"><b>${ra.keuze===r[2]?'Goed!':'Net niet.'}</b><p>${esc(r[3])}</p></div>`:''}</div>`:''}
  ${[p.druif,p.streek].filter(Boolean).length?`<p class="hint">In je wijnpaspoort: ${[p.druif,p.streek].filter(Boolean).map(esc).join(' en ')}</p>`:''}
  ${w&&inHuis(w)&&ui.vers?`<p class="hint">Fles leeg? <button type="button" class="klink in" data-wijn="${esc(w.id)}">Werk hem bij onder In huis</button></p>`:''}
  <button type="button" class="wide" data-ga="tocht">${v?`Naar wijn ${v.n}`:'Verder'}</button>
  ${p.bekend&&w?`<button type="button" class="sec wide" data-alsnog="${ui.n}" style="margin-top:8px">Vragen alsnog beantwoorden</button>`:''}
  ${ui.extraP?'':`<button type="button" class="klink" data-ongeldig="${ui.n}">Deze telt niet mee</button>`}`};

S.oefen=()=>{const{s,sm}=stand(),k=t().plan.oefen[ui.n],o=s.oefen[ui.n],u=o&&KT.oefenUit(k,sm,o.keuze);
  return`${terug(esc(t().kleur),'tocht')}<h2>Welke kies jij?</h2><p class="ksub">Kijk eerst naar het land, dan naar de streek of druif. De naam van de maker hoef je niet te kennen.</p>
  <div class="card kmenu"><h3>${set().bijv==='rode'?'Rode':'Witte'} wijnen</h3>${k.map((x,i)=>`<button type="button" class="${o?(i===o.keuze?'gek':''):''}" data-kies="${i}"${o?' disabled':''}><b>${esc(x[0])}</b><small>${esc(x[1])}</small></button>`).join('')}</div>
  ${o?`<div class="kop"><b>${o.goed?'Goede keus!':'Bijna.'}</b><p>${esc(o.uitleg||u.uitleg)}</p></div><button type="button" class="wide" data-ga="tocht" style="margin-top:12px">Verder</button>`:''}`};

S.verslag=()=>{const{s,sm}=stand(),v=KT.maakVerslag(s,sm),r=(k,x)=>x?`<div class="kregel"><span><small>${k}</small><b>${esc(x.naam)}</b></span><em>${esc(x.zeker)}</em></div>`:'';
  return`${terug(esc(t().kleur),'tocht')}<h2>Jouw reisverslag</h2><p class="ksub">${esc(t().kleur)}, ${s.aantal} wijnen</p>
  ${kaart(esc(v.kop),`<p>${esc(v.tekst)}</p>`)}<div class="card kl">${r('Stijl',v.stijl)}${r('Druif',v.druif)}${r('Streek',v.streek)}${r('Land',v.land)}</div>${kaart('Jouw spiekbriefje',spiekH(v.spiek))}`};

function teken(boven){if(!tochten)return;
  try{box().innerHTML=S[ui.s]()+'<p id="tochtStand" class="kstand" role="status"></p>'}
  catch(e){console.error(e);ui={s:'lijst'};box().innerHTML='<h2>De Kurkentocht</h2><p>Dit scherm kon niet worden getoond. Je voortgang is veilig bewaard. Open de tocht opnieuw.</p><button type="button" class="wide" data-ga="lijst">Naar mijn tochten</button>'}
  toonStand();if(boven!==false)scrollTo(0,0)}
const ga=(s,m={})=>{ui={...ui,...m,s};teken()};

/* Zorgt dat er na de eerste vier altijd een volgende opdracht klaarligt. Rekent zonder AI, dus loopt nooit vast. */
const klaarliggend=s=>{const g=gebruikt(s);return van(s.kleur).filter(w=>inHuis(w)&&!sterren(w)&&!g.has(w.id)&&!wacht(w))};
function volgende(){const{s,sm}=stand();if(s.open.length||s.aantal>=8)return;const n=s.lijst.length+1;voeg('opdracht',n,{o:KT.kies(s,sm,n,null,klaarliggend(s))})}
function kiesFles(wid,extra){const w=K.wines.find(q=>q.id===wid);if(!w)return;ga('les',{w:wid,extra:!!extra,extraP:null,los:null,vers:false})}

async function klaar(){const w=wijn(),{s}=stand(),y=s.lijst.find(q=>q.n===ui.n),a={...antwoorden()},st=a.sterren??sterren(w);
  const opm=$('#kOpm').value.trim();if(!st)return;delete a.wijn;delete a.sterren;if(opm)a.opm=opm;
  const p=proefVan(w,y.o,st,a,ui.extra?{extra:true}:{});
  voeg('proef',ui.n,p);if(!ui.extra)volgende();
  ga('uit',{extraP:ui.extra?p:null,extra:false,los:null,vers:true});
  // Sterren ook bij de gewone wijn. De opmerking blijft in de tocht, want notities zijn zichtbaar voor vrienden.
  if(w.cijfer!==st*2||!K.tasted(w)){const u={...w,cijfer:st*2,geproefd:true,geproefdOp:K.today()};if(u.status==='wens')u.status='gedronken';if(!await K.save(u,'beoordeeld in Kurkentocht'))K.toast('Je tocht is bewaard, maar de sterren bij de wijn nog niet.')}}

document.addEventListener('input',e=>{if(e.target.id==='kOpm'){clearTimeout(teken.o);teken.o=setTimeout(()=>{if(ui.s==='vragen')zetAntwoord('opm',e.target.value.trim(),false)},900)}});
function zetAntwoord(k,v,her=true){if(ui.extra){ui.los={...(ui.los||{}),[k]:v}}else voeg('antwoord',ui.n,{wijn:ui.w,k,v});
  if(her){const o=$('#kOpm').value,y=scrollY;teken(false);$('#kOpm').value=o;scrollTo(0,y)}}

async function tik(e){const b=e.target.closest('button');if(!b||!box().contains(b))return;const d=b.dataset;
  if(d.ga){if(d.ga==='verslag'){const{s,sm}=stand();if(!s.verslag||s.verslag.aantal!==s.aantal)voeg('verslag',0,KT.maakVerslag(s,sm))}ga(d.ga);return}
  if(d.open)return ga('tocht',{id:d.open});
  if(d.nieuw){ // antwoorden uit een andere tocht staan al klaar, behalve de wijnvraag
    const v={...((tochten.at(-1)||{plan:{}}).plan.vooraf)};delete v.wijn;return ga('vooraf',{kleur:d.nieuw,v})}
  if(d.vk){ui.v[d.vk]=ui.v[d.vk]===d.vv?undefined:d.vv;const y=scrollY;teken(false);return scrollTo(0,y)}
  if(d.start){const k=ui.kleur,n={id:'t'+id(),kleur:k,versie:KT.VERSIE,plan:KT.nieuwPlan(JSON.parse(JSON.stringify(ui.v)),k)},rg=[],vrij=van(k).filter(w=>sterren(w)).sort((a,c)=>c.cijfer-a.cijfer);
    n.plan.stappen.forEach((o,i)=>{const w=vrij.find(q=>KT.past(o,q,i+1));if(w)rg.push(regel(n.id,'proef',i+1,proefVan(w,o,sterren(w),{},{bekend:true})))});
    erbij({p:id(),tocht:n,regels:rg});ui={s:'tocht',id:n.id};volgende();return teken()}
  if(d.hervat){ui.id=d.hervat;voeg('hervat',0,{});return ga('tocht')}
  if(d.stop){if(await K.ask('Tocht stoppen? Alles blijft bewaard en je kunt later verdergaan.','Stoppen','Nee')){voeg('gestopt',0,{});ga('lijst')}return}
  if(d.stap)return ga('stap',{n:+d.stap});
  if(d.uit)return ga('uit',{n:+d.uit,extraP:null,vers:false});
  if(d.fles)return kiesFles(d.fles);
  if(d.anders){if(await K.ask('Deze past niet bij de opdracht. Hij telt wel mee voor je smaak, maar deze stap blijft open. Toch proeven?','Ja, proeven','Nee'))kiesFles(d.anders,true);return}
  if(d.scan){try{sessionStorage.setItem('kurk-tocht-terug',JSON.stringify({id:ui.id,n:ui.n,k:t().kleur,t:Date.now()}))}catch{}location.hash='#toevoegen';return}
  if(d.niet){const{s,sm}=stand();voeg('opdracht',ui.n,{o:KT.anders(s,sm,ui.n)});K.toast('Een andere wijn in dezelfde stijl');return teken()}
  if(d.ster){const r=b.getBoundingClientRect();return zetAntwoord('sterren',+d.ster-(e.detail&&e.clientX-r.left<r.width*.45?.5:0))}
  if(d.ak){const a=antwoorden(),q=t().plan.vragen.find(x=>x.k===d.ak);let v=d.av;
    if(q.meer){const los=['weet','niets'],l=a[d.ak]||[];v=l.includes(v)?l.filter(x=>x!==v):los.includes(v)?[v]:[...l.filter(x=>!los.includes(x)),v]}else if(a[d.ak]===v)v=null;
    return zetAntwoord(d.ak,v)}
  if(d.klaar){b.disabled=true;clearTimeout(teken.o);return klaar()}
  if(d.telniet){if(await K.ask('Deze fles telt niet mee. De stap blijft open voor een andere fles.','Goed','Terug')){voeg('ongeldig',ui.n,{wijn:ui.w,reden:'fles niet goed'});ga('stap')}return}
  if(d.ongeldig){if(await K.ask('Deze wijn telt dan niet mee en de stap gaat weer open. Je sterren in Kurk blijven staan.','Telt niet mee','Terug')){voeg('ongeldig',+d.ongeldig,{});ga('tocht')}return}
  if(d.alsnog){const{s}=stand(),y=s.lijst.find(q=>q.n===+d.alsnog);return kiesFles(y.proef.wijn)}
  if(d.raad){voeg('raad',ui.n,{keuze:+d.raad});const y=scrollY;teken(false);return scrollTo(0,y)}
  if(d.oefen)return ga('oefen',{n:+d.oefen});
  if(d.kies){const{sm}=stand(),u=KT.oefenUit(t().plan.oefen[ui.n],sm,+d.kies);voeg('oefen',ui.n,{keuze:+d.kies,goed:u.goed,uitleg:u.uitleg});return teken(false)}
  if(d.meer){const{s,sm}=stand(),n=s.lijst.length+1;voeg('opdracht',n,{o:KT.kies(s,sm,n,null,klaarliggend(s))});return ga('stap',{n})}
  if(d.wijn){const w=K.wines.find(q=>q.id===d.wijn);if(w)K.openLive(w)}}
$('#v-tocht').addEventListener('click',tik);

window.KurkTocht={
  async toon(){if(ui.s==='vragen'||ui.s==='vooraf'){if(tochten&&box().innerHTML)return}
    if(!tochten){box().innerHTML='<p>De tocht wordt geladen…</p>';try{await laad()}catch(e){tochten=null;box().innerHTML='<a class="terug" href="#smaak">← Smaak</a><p>De tocht kon niet worden geladen. Heb je internet? Probeer het zo opnieuw.</p>';return}}
    teken(false);
    // Ook op een ander apparaat bezig geweest? Dan stil verversen.
    if((ui.s==='lijst'||ui.s==='tocht')&&Date.now()-geladen>30000){geladen=Date.now();const s=ui.s;laad().then(ok=>{if(ok&&ui.s===s)teken(false)}).catch(()=>{})}},
  /* Na het scannen van een fles voor de tocht: terug naar de stap. */
  terug(w){let m=null;try{m=JSON.parse(sessionStorage.getItem('kurk-tocht-terug'));sessionStorage.removeItem('kurk-tocht-terug')}catch{}
    if(!m||Date.now()-m.t>18e5||!w||w.kleur!==m.k||w.status==='wens')return false;ui={s:'stap',id:m.id,n:m.n};location.hash='#tocht';return true},
  vergeet(){try{sessionStorage.removeItem('kurk-tocht-terug')}catch{}}};
})();
