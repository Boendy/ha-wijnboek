// Als er even geen verbinding is: de laatste gegevens op dit apparaat, en afgevinkte taken die nog verstuurd moeten worden.
'use strict';
const WEB = location.pathname.startsWith('/app/') && 'caches' in window; // binnen Home Assistant niet
const Lokaal = {
  async lees(wat) { try { return WEB ? await (await (await caches.open('gegevens')).match(`/${wat}`)).json() : null; } catch { return null; } },
  async zet(wat, data) { try { if (WEB) await (await caches.open('gegevens')).put(`/${wat}`, new Response(JSON.stringify(data))); } catch { /* vol of geweigerd: dan alleen nu */ } },
  async wis() { try { await caches.delete('gegevens'); } catch { /* was er niet */ } },
};
let wachtrij = [];   // [{ id, klaar }]
let stand = 0;       // wanneer D van de server kwam
let zonder = false;  // de laatste keer ophalen lukte niet

const bewaarStand = () => Lokaal.zet('stand', { stand, wachtrij, D });
async function vorigeStand() {
  const s = await Lokaal.lees('stand');
  if (!s || D) return;
  ({ stand, wachtrij, D } = s);
  const nu = new Date(), dag = `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`;
  if (dag > D.vandaag) D.vandaag = dag;
}
function vinkLater(id, klaar) { // zonder verbinding: hier meteen, bij de server zodra het kan
  const t = taak(id);
  Object.assign(t, { status: klaar ? 'klaar' : 'open', klaarOp: klaar ? D.vandaag : null, wie: t.wie || D.wie });
  wachtrij = [...wachtrij.filter(x => x.id !== id), { id, klaar }];
  zonder = true;
  return bewaarStand();
}
async function verstuurWachtrij() {
  while (wachtrij.length) {
    const x = wachtrij[0];
    try { await api(`taak/${x.id}/${x.klaar ? 'klaar' : 'open'}`, {}); } catch (e) {
      if (!e.code || e.code === 401) throw e; // straks opnieuw; bij een andere fout bestaat de taak niet meer
    }
    wachtrij = wachtrij.filter(y => y !== x);
    await bewaarStand();
  }
}
function opnieuwInloggen() { if (WEB && !blad.open) location.replace('/app/?inloggen'); }
const zonderTekst = () => {
  const d = new Date(stand), uur = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  return `Geen verbinding · stand van ${d.toDateString() === new Date().toDateString() ? '' : `${d.getDate()} ${MND[d.getMonth()].slice(0, 3)} `}${uur}`;
};
if (WEB && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
if (location.search === '?inloggen') history.replaceState(null, '', location.pathname + location.hash);
