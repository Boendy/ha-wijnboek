// Bedragen verbergen als iemand meekijkt. Wat je wazig ziet is een vast nepbedrag, dus ook de lengte verraadt niets.
// Werkt op de getekende pagina zelf: een nieuw scherm met bedragen doet vanzelf mee, vóór het in beeld komt.
'use strict';
window.Prive = (() => {
  const BEDRAG = /(?:[−+] ?)?€ ?\d[\d.,]*/g;
  let aan = false;
  try { aan = localStorage.getItem('bcs-prive') === '1'; } catch { /* privévenster: geldt dan alleen nu */ }

  const wazig = (echt, nep) => {
    const e = document.createElement('em');
    e.className = 'geheim';
    e.echt = echt;
    e.textContent = nep;
    e.setAttribute('role', 'img');
    e.setAttribute('aria-label', 'verborgen');
    return e;
  };
  function verberg(wortel) {
    const w = document.createTreeWalker(wortel, NodeFilter.SHOW_TEXT), teksten = [];
    while (w.nextNode()) teksten.push(w.currentNode);
    for (const t of teksten) {
      const ouder = t.parentElement, s = t.data;
      if (!ouder || ouder.closest('.geheim,option,textarea,script,style')) continue;
      if (ouder.closest('.aantal')) { if (s.trim()) t.replaceWith(wazig(s, '00')); continue; }
      const delen = [];
      let af = 0;
      for (const m of s.matchAll(BEDRAG)) {
        delen.push(s.slice(af, m.index), wazig(m[0], '€ 0.000'));
        af = m.index + m[0].length;
      }
      if (delen.length) t.replaceWith(...delen, s.slice(af));
    }
  }
  function toon() {
    for (const e of document.querySelectorAll('.geheim')) {
      const ouder = e.parentNode;
      e.replaceWith(e.echt);
      ouder.normalize();
    }
  }
  function zet(v) {
    aan = v;
    document.documentElement.toggleAttribute('data-prive', aan);
    try { localStorage.setItem('bcs-prive', aan ? '1' : '0'); } catch { /* geldt dan alleen nu */ }
    if (aan) verberg(document.body); else toon();
  }
  new MutationObserver(ms => {
    if (aan) for (const m of ms) for (const n of m.addedNodes) if (n.isConnected) verberg(n.nodeType === 3 ? n.parentNode : n);
  }).observe(document.body, { childList: true, subtree: true });
  if (aan) zet(true);
  return { aan: () => aan, zet };
})();
