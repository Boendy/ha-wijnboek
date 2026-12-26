// Vroeg geladen, zodat het scherm niet eerst in de verkeerde kleur oplicht. Licht is standaard, net als bij Kurk.
'use strict';
window.Thema = {
  nu: () => { try { return localStorage.getItem('home-thema') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } },
  zet(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('home-thema', t); } catch { /* privévenster: geldt dan alleen nu */ }
  },
};
document.documentElement.dataset.theme = window.Thema.nu();
