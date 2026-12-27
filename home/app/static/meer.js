// Eigen instellingen en de koppeling met Google Agenda.
'use strict';
const aantalIn = id => { const n = D.afspraken.filter(a => a.agenda === id).length; return n ? aantal(n, 'afspraak', 'afspraken') : 'geen afspraken gevonden, is dit de goede agenda?'; };
SCHERM.meer = () => {
  const k = D.koppeling, fouten = (k.sync || {}).fouten || {}, donker = Thema.nu() === 'dark';
  return `<h1 style="margin-bottom:12px">Meer</h1><div class="kaart">${ik().melding ? `<button class="rij" data-a="voorkeur"><span class="n">Herinneringen<small>'s Avonds om ${D.voorkeur.avond}, stil van ${D.voorkeur.stilVan} tot ${D.voorkeur.stilTot}</small></span><span class="pijl">›</span></button>
      <button class="rij" data-a="proef"><span class="n">Melding proberen<small>Komt binnen via de Home Assistant-app</small></span><span class="pijl">›</span></button>` : ''}
      <button class="rij" data-a="start"><span class="n">Begint met ${D.start === 'agenda' ? 'de weekagenda' : 'het overzicht'}<small>Tik voor ${D.start === 'agenda' ? 'het overzicht' : 'de weekagenda'}</small></span><span class="pijl">›</span></button>
      <button class="rij" data-a="thema"><span class="n">${donker ? 'Licht' : 'Donker'} scherm</span><span class="pijl">›</span></button></div>
    <div class="dagk"><b>Brengen en halen</b></div><div class="kaart"><button class="rij" data-a="helpers"><span class="n">Iemand anders<small>${(D.helpers || []).length ? D.helpers.map(esc).join(', ') : 'Zet hier wie er ook wel eens brengt of haalt'}</small></span><span class="pijl">›</span></button></div>
    <div class="dagk"><b>Kleuren</b></div><div class="kaart"><div class="legenda">${[...D.personen, ...D.kinderen, { naam: 'Samen', kleur: SAMEN }].map(x => `<span><i class="bol" style="background:${esc(x.kleur || GRIJS)}"></i>${esc(x.naam)}</span>`).join('')}<span><i class="bol" style="background:${GRIJS}"></i>Algemeen</span></div></div>
    <div class="dagk"><b>Google Agenda</b></div>
    ${!k.email ? `<div class="kaart" style="padding:14px 16px 16px"><p class="uitleg">home krijgt een eigen adres bij Google. Daarmee deel je alleen de agenda's die home mag gebruiken. Kies het sleutelbestand (JSON) dat je bij Google hebt gemaakt.</p><label class="knop" style="display:grid;place-items:center;position:relative">Sleutelbestand kiezen<input type="file" id="g-bestand" accept=".json,application/json" style="position:absolute;inset:0;opacity:0"></label><div class="fout" id="g-fout" role="alert"></div></div>`
    : `<div class="kaart">${k.agendas.map(a => `<div class="rij"><span class="n">${esc(a.naam)}<small class="${fouten[a.id] ? 'rood' : ''}">${fouten[a.id] ? esc(fouten[a.id]) : `${a.van ? 'Privé, alleen jij ziet deze' : 'Van het gezin'} · ${aantalIn(a.id)}`}</small></span><button class="knopt" data-a="agendaweg" data-v="${esc(a.id)}">Ontkoppel</button></div>`).join('')}
      <button class="rij" data-a="agendaerbij"><span class="n" style="color:var(--link);font-weight:600">Agenda toevoegen</span><span class="pijl">›</span></button>
      ${k.agendas.length ? `<button class="rij" data-a="sync"><span class="n">Nu bijwerken<small>${k.sync ? `Laatst om ${new Date(k.sync.t * 1000).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}, gaat elke 3 minuten vanzelf` : 'Nog niet opgehaald'}</small></span><span class="pijl">›</span></button>` : ''}</div>${k.agendas.length ? '<p class="uitleg" style="margin:12px 4px 0">Een seintje voor een afspraak krijg je van Google Agenda. Zet het één keer aan op een computer: Instellingen, de gezinsagenda, Afspraakmeldingen, 15 minuten. Ieder doet dit in het eigen account.</p>' : ''}`}`;
};
ACTIE.start = () => doe(() => stuur('start', { scherm: D.start === 'agenda' ? 'overzicht' : 'agenda' }));
ACTIE.helpers = () => {
  const f = toon(`${kop('Iemand anders', 'Klaar')}<p class="uitleg">Deze namen kun je kiezen bij brengen en halen. Ze krijgen zelf geen bericht.</p>
    ${D.helpers.length ? `<div class="kaart">${D.helpers.map(n => `<div class="rij"><span class="n">${esc(n)}</span><button type="button" class="knopt" data-weg="${esc(n)}">Weghalen</button></div>`).join('')}</div>` : ''}
    <div class="erbij"><tekst-vak class="in" id="f-helper" maxlength="30" enterkeyhint="done" aria-label="Naam erbij" placeholder="Bijvoorbeeld oma"></tekst-vak><button class="knop">Voeg toe</button></div>${FOUT}`,
  async () => { await stuur('helper', { naam: f.querySelector('#f-helper').value }); ACTIE.helpers(); return 'open'; });
  f.addEventListener('click', e => {
    const naam = (e.target.dataset || {}).weg;
    if (naam) stuur('helper/weg', { naam }).then(() => { ACTIE.helpers(); teken(); }).catch(x => { f.querySelector('.fout').textContent = x.message; });
  });
  f.querySelector('#f-helper').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); f.requestSubmit(); } };
};
ACTIE.thema = () => { Thema.zet(Thema.nu() === 'dark' ? 'light' : 'dark'); teken(); };
ACTIE.proef = () => doe(async () => { await api('proef', {}); toast('Verstuurd. Kijk op je telefoon.'); });
ACTIE.sync = () => doe(async () => { await stuur('sync'); toast('Bijgewerkt.'); });
ACTIE.agendaweg = id => doe(async () => {
  const a = D.koppeling.agendas.find(x => x.id === id);
  await stuur('google/agenda/weg', { id });
  toast('Ontkoppeld. In Google verandert er niets.', 'Terugzetten', () => doe(() => stuur('google/agenda', { id, gezin: !a.van })));
});
ACTIE.voorkeur = () => {
  const v = D.voorkeur;
  const f = toon(`${kop('Herinneringen')}${invoer('avond', "Vast moment 's avonds", v.avond, 'type="time"')}<div class="twee">${invoer('stilVan', 'Stil vanaf', v.stilVan, 'type="time"')}${invoer('stilTot', 'Tot', v.stilTot, 'type="time"')}</div>
    ${schakelaar('anders', 'Morgen anders dan normaal', v.anders)}${schakelaar('toets', 'Toets zonder oefenmoment', v.toets)}${schakelaar('huiswerk', 'Huiswerk voor morgen', v.huiswerk)}
    <p class="uitleg">Taken en vragen aan jou hoor je altijd. Een uur voor je iemand brengt of haalt krijg je ook in de stille uren een seintje.</p>${FOUT}<button class="knop">Opslaan</button>`,
  () => stuur('voorkeur', { avond: f.avond.value, stilVan: f.stilVan.value, stilTot: f.stilTot.value, anders: f.anders.checked, toets: f.toets.checked, huiswerk: f.huiswerk.checked }));
};
ACTIE.agendaerbij = () => {
  const f = toon(`${kop('Agenda toevoegen')}<p class="uitleg">Doe dit op een computer, in Google Agenda bij de instellingen van de agenda die je wilt toevoegen.</p>
    <ol class="stap"><li>Kies <b>Delen met specifieke personen</b> en voeg dit adres toe, met het recht <b>Afspraken wijzigen</b>:</li></ol><p class="adresje">${esc(D.koppeling.email)}</p>
    <ol class="stap" start="2"><li>Kopieer onder <b>Agenda integreren</b> de <b>Agenda-ID</b> en plak die hier.</li></ol>
    ${invoer('cal', 'Agenda-ID', '', 'maxlength="200" autocapitalize="off"')}${seg('gezin', 'Van wie is deze agenda?', [['ja', 'Van het gezin'], ['nee', 'Privé van mij']], 'ja')}${FOUT}<button class="knop">Koppel</button>`,
  async () => { await stuur('google/agenda', { id: f.cal.value, gezin: f.gezin.value === 'ja' }); toast('Gekoppeld.'); });
};
document.addEventListener('change', async e => {
  if (e.target.id !== 'g-bestand' || !e.target.files[0]) return;
  const fout = $('#g-fout');
  fout.textContent = '';
  try {
    let s;
    try { s = JSON.parse(await e.target.files[0].text()); } catch { throw new Error('Dit is geen sleutelbestand van Google.'); }
    await stuur('google/sleutel', { client_email: s.client_email, private_key: s.private_key });
    teken();
    toast('Google kent home nu.');
    ACTIE.agendaerbij();
  } catch (f) { fout.textContent = f.message; }
});
