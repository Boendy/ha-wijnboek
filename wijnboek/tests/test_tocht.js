/* Verzonnen proevers lopen de hele Kurkentocht. Draaien: node wijnboek/tests/test_tocht.js */
require('../app/static/tocht.js');
const KT=globalThis.KT,assert=require('assert');
let zaad=7;const rnd=()=>(zaad=(zaad*16807)%2147483647)/2147483647,ruis=()=>(rnd()+rnd()+rnd()-1.5)*.8;
const wijnBij=o=>({id:'w'+o.id,naam:o.titel.replace(/^Zoek een (droge |witte )?/,''),kleur:o.kleur||'Wit',druiven:[o.druif],land:o.land||'Frankrijk',streek:'',appellatie:'',profiel:{...o.p}});
const TYPES={fris:{body:2,zuur:4.5,zoet:1,eik:1},aromatisch:{body:3,zuur:3.8,zoet:2.2,eik:1},zacht:{body:2,zuur:2.7,zoet:1,eik:1},vol:{body:4.3,zuur:2.7,zoet:1.3,eik:3}};
const ROOD={licht:{body:2,zuur:4,tannine:1.8,eik:1},zacht:{body:3.6,zuur:2,tannine:2,eik:1.5},kruidig:{body:3.4,zuur:3,tannine:3,eik:1.5},stevig:{body:4,zuur:3,tannine:4,eik:3.4}};
const wens=(k,t)=>(k==='Rood'?ROOD:TYPES)[t];
const half=x=>Math.max(.5,Math.min(5,Math.round(x*2)/2));
function proef(o,w,type,metRuis){const wens_=wens(w.kleur,type),p=w.profiel;
  let af=0;const a={};for(const k of ['body','zuur','zoet','tannine'].filter(k=>k in wens_))a[k]=p[k]-wens_[k]>1?'plus':wens_[k]-p[k]>1?'min':'goed';
  for(const k in wens_)af+=Math.abs(p[k]-wens_[k]);
  const st=KT.stijlVan(w).stijl;a.lekker=wens_.eik>=3&&p.eik>=3?['hout']:['fruit'];a.niet=wens_.eik<2&&p.eik>=3?['hout']:['niets'];
  return{kleur:w.kleur,sterren:half((st===type?4.6:3.4)-af*.25+(metRuis?ruis():0)),stijl:st,druif:KT.les(w,o).druif,land:w.land,streek:'',kaart:o.kaart,p,a,naam:w.naam,wijn:w.id}}
function loop(type,metRuis,hooks={}){
  let nr=0;const t={plan:KT.nieuwPlan(hooks.vooraf||null,hooks.kleur||'Wit'),log:[]},voeg=(soort,stap,data)=>t.log.push({cid:'c'+(++nr),soort,stap,data:JSON.parse(JSON.stringify(data))});
  for(let i=0;i<40;i++){
    let s=KT.staat(t),sm=KT.smaak(s,t.plan.vooraf);
    if((KT.magKlaar(s)&&KT.helder(sm)&&!s.open.length)||s.aantal>=12)break;
    if(!s.open.length){const n=s.lijst.length+1;voeg('opdracht',n,{o:KT.kies(s,sm,n)});s=KT.staat(t)}
    const h=s.open[0];if(hooks.nietTeVinden&&rnd()<.3){voeg('opdracht',h.n,{o:KT.anders(s,sm,h.n)});continue}
    const w=wijnBij(h.o);assert(KT.past(h.o,w,h.n),`${h.o.id} past niet op zijn eigen opdracht (stap ${h.n})`);
    voeg('proef',h.n,proef(h.o,w,type,metRuis))}
  const s=KT.staat(t);return{t,s,sm:KT.smaak(s,t.plan.vooraf)}}

for(const kleur of ['Wit','Rood']){const SOORTEN=Object.keys(kleur==='Rood'?ROOD:TYPES);
let ok=0,tot=0;const uit={};
for(const type of SOORTEN){
  const {s,sm}=loop(type,false,{kleur});assert.equal(sm.rang[0],type,`zonder ruis: ${type} werd ${sm.rang[0]}`);
  assert(s.aantal>=8&&s.aantal<=12);const ids=s.lijst.map(x=>x.o.id);assert.equal(new Set(ids).size,ids.length,'geen dubbele opdracht: '+ids);
  uit[type]=0;for(let i=0;i<250;i++){const r=loop(type,true,{kleur});tot++;assert(r.s.aantal>=8);if(r.sm.rang[0]===type){ok++;uit[type]++}}}
console.log(kleur,'juiste stijl bij twijfelende proevers:',Object.entries(uit).map(([k,v])=>k+' '+Math.round(v/2.5)+'%').join(', '));
assert(ok/tot>.85,'te vaak de verkeerde stijl: '+ok/tot);
for(let i=0;i<200;i++){const type=SOORTEN[i%4];const r=loop(type,true,{nietTeVinden:true,kleur});assert(r.s.aantal>=8,'loopt vast bij niet te vinden: '+r.s.aantal);
  assert(r.s.lijst.every(x=>(x.o.kleur||'Wit')===kleur),'opdracht van een andere kleur');
  const v=KT.maakVerslag(r.s,r.sm);assert(v.kop&&v.stijl&&v.land);assert(!/undefined|NaN/.test(JSON.stringify(v)),JSON.stringify(v))}
// elke opdracht heeft een volledig lesje, en geen stukje is te lang
for(const x of KT.SETS[kleur].lijst){const o=KT.opdracht(x.id,kleur),w=wijnBij(o),l=KT.les(w,o);assert(l.stukjes.length===3&&l.raad,`lesje onvolledig: ${o.id} ${l.druif}`);assert.equal(l.druif,o.druif);assert.equal(KT.stijlVan(w).stijl,o.stijl,o.id);assert(l.raad[1][l.raad[2]]);l.stukjes.forEach(x=>assert(x[1].split(' ').length<=26,`te lang (${x[1].split(' ').length}): ${x[1]}`))}
}
// de voorafvragen mogen een duidelijke smaak niet overstemmen
assert.equal(loop('fris',false,{vooraf:{citroen:'nee',eten:'stevig',wijn:'vol',koffie:'melk'}}).sm.rang[0],'fris');
// Boendy's eigen wijnen
const B=(naam,druiven,streek,land,appellatie='')=>({naam,druiven,streek,land,appellatie,kleur:'Wit',profiel:{body:3,zuur:3,zoet:2,eik:1}});
const mar=B('Marillier Père & Fils Bourgogne Chardonnay',['Chardonnay'],'Bourgogne','Frankrijk','Bourgogne AOC'),blanco=B('Mucho Más Blanco',['Verdejo','Sauvignon Blanc'],'','Spanje'),sil=B('Divino Franken Silvaner',['Silvaner'],'Franken','Duitsland');
assert.equal(KT.stijlVan(mar).stijl,'vol');assert.equal(KT.stijlVan(blanco).stijl,'fris');assert.equal(KT.stijlVan(sil).stijl,'zacht');
assert.equal(KT.stijlVan(B('Mucho Más Gold',[],'','Spanje')).zeker,false);
assert.equal(KT.les(mar).streek,'Bourgogne');assert.equal(KT.les(mar).stukjes.length,3);
// zijn rode wijnen, zoals ze echt in Kurk staan
const R=(naam,druiven,streek,app,land)=>({naam,druiven,streek,appellatie:app,land,kleur:'Rood',profiel:{}});
const eigen=[['licht','Pinot Noir','Bourgogne',R('Marillier Bourgogne Pinot Noir',['Pinot Noir'],'Bourgogne','Bourgogne AOC','Frankrijk')],['zacht','Primitivo','Puglia',R('Passitivo Appassimento Primitivo Puglia',['Primitivo'],'Puglia','Puglia IGP','Italië')],
 ['stevig','Tempranillo','Rioja',R('Marqués de Riscal Reserva',['Tempranillo','Graciano'],'Rioja','Rioja DOCa','Spanje')],['kruidig','Syrah','Languedoc',R('Château Tapie Languedoc Rouge',['Syrah','Grenache','Carignan'],'Languedoc','Languedoc AOP','Frankrijk')],
 ['kruidig','Carignan','Languedoc',R('Château Coulon',['Carignan','Syrah','Grenache'],'Languedoc (Aude)','Corbières','Frankrijk')],['stevig','Nebbiolo','Piemonte',R('Nebbiolo d\'Alba Vigna Valmaggiore',['Nebbiolo'],'Piemonte','Nebbiolo d\'Alba DOC','Italië')],['licht','Corvina','Veneto',R('Le Preare Bardolino',['Corvina','Rondinella'],'Veneto','Bardolino DOC','Italië')]];
for(const [st,dr,sk,w] of eigen){const l=KT.les(w);assert.deepEqual([KT.stijlVan(w).stijl,l.druif,l.streek,l.stukjes.length],[st,dr,sk,3],w.naam)}
assert(!KT.past(KT.opdracht('chardonnay'),eigen[0][3],1));assert.equal(KT.les(R('Nero d\'Avola Sicilia',["Nero d'Avola"],'','','Italië')).druif,'Nero d’Avola');
// een fles die al klaarligt gaat voor
{const {t}=loop('stevig',false,{kleur:'Rood'});t.log=t.log.filter(r=>r.stap<5);const s=KT.staat(t);assert.equal(KT.kies(s,KT.smaak(s,{}),5,null,[eigen[5][3]]).id,'nebbiolo')}
// ongeldig maken opent de stap weer, en de oude regel blijft staan
{const {t}=loop('vol',false);const n=t.log.length;t.log.push({cid:'x',soort:'ongeldig',stap:2,data:{}});const s=KT.staat(t);assert(s.open.some(x=>x.n===2));assert.equal(t.log.length,n+1)}
const v=loop('vol',false);console.log(v.s.lijst.map(x=>x.n+' '+x.o.id+' '+x.proef.sterren).join(' | '));console.log(JSON.stringify(KT.maakVerslag(v.s,v.sm),null,1));
for(const k of ['licht','stevig']){const x=loop(k,false,{kleur:'Rood'});console.log(x.s.lijst.map(x=>x.n+' '+x.o.id+' '+x.proef.sterren).join(' | '));console.log(JSON.stringify(KT.maakVerslag(x.s,x.sm)))}
console.log('alles goed');
