// <tekst-vak>: een tekstveld waarbij de iPhone geen "Vul contact automatisch in" aanbiedt. iOS doet dat bij elk <input> en
// negeert autocomplete="off"; een bewerkbaar tekstvak is voor iOS geen invulveld. Dit bestand is in alle apps hetzelfde.
// Verder gedraagt het zich als een <input>: f.titel.value, focus(), select(), oninput, onchange, required, maxlength en Enter.
'use strict';
class Tekstvak extends HTMLElement {
  static formAssociated = true;
  #binnen = this.attachInternals();
  #klaar = false;
  #eerst = '';
  connectedCallback() {
    if (this.#klaar) return;
    this.#klaar = true;
    this.contentEditable = 'true';
    try { this.contentEditable = 'plaintext-only'; } catch { /* oude browser: dan gewoon bewerkbaar */ }
    this.tabIndex = 0;
    this.setAttribute('role', 'textbox');
    this.setAttribute('autocorrect', 'off');
    this.spellcheck = false;
    if (this.placeholder) this.setAttribute('aria-placeholder', this.placeholder);
    const label = this.#binnen.labels[0];
    if (label && !this.hasAttribute('aria-label')) this.setAttribute('aria-label', label.textContent.trim());
    this.addEventListener('click', e => { if (e.target === this && document.activeElement !== this) this.focus(); }); // tik op het label
    this.addEventListener('focus', () => { this.#eerst = this.value; });
    this.addEventListener('blur', () => {
      this.scrollLeft = 0;
      if (this.value !== this.#eerst) this.dispatchEvent(new Event('change', { bubbles: true }));
    });
    this.addEventListener('input', e => { if (!e.isComposing) this.#netjes(); });
    this.addEventListener('compositionend', () => this.#netjes());
    this.addEventListener('paste', e => { // alleen platte tekst, op één regel
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain').trim().replace(/\s*[\r\n]+\s*/g, ' '));
    });
    this.addEventListener('drop', e => e.preventDefault());
    this.value = this.textContent || this.getAttribute('value');
  }
  formResetCallback() { this.value = this.getAttribute('value'); }
  get value() { return this.textContent.replace(/\u00a0/g, ' ').replace(/[\r\n]+/g, ' ').replace(/^ $/, '').slice(0, this.#max); }
  set value(v) {
    this.textContent = v ?? '';
    this.#stand();
    if (document.activeElement === this) this.#achteraan();
  }
  get name() { return this.getAttribute('name') || ''; }
  get type() { return 'text'; }
  get form() { return this.#binnen.form; }
  get placeholder() { return this.getAttribute('placeholder') || ''; }
  set placeholder(v) { this.setAttribute('placeholder', v); this.setAttribute('aria-placeholder', v); }
  select() { this.focus(); getSelection().selectAllChildren(this); }
  get #max() { return +this.getAttribute('maxlength') || Infinity; }
  #achteraan() { getSelection().selectAllChildren(this); getSelection().collapseToEnd(); }
  #stand() {
    const leeg = !this.textContent;
    this.classList.toggle('leeg', leeg);
    this.#binnen.setFormValue(this.value);
    if (leeg && this.hasAttribute('required')) this.#binnen.setValidity({ valueMissing: true }, 'Vul dit veld in.', this);
    else this.#binnen.setValidity({});
  }
  #netjes() {
    const t = this.textContent;
    if (this.children.length || /[\r\n]/.test(t) || t.length > this.#max) { // opmaak, een nieuwe regel of te lang
      this.textContent = this.value;
      this.#achteraan();
    }
    this.#stand();
  }
}
customElements.define('tekst-vak', Tekstvak);
// Enter doet wat het in een <input> doet: het formulier versturen, tenzij het scherm zelf iets met Enter doet.
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof Tekstvak)) return;
  const zelf = e.defaultPrevented, f = e.target.form;
  e.preventDefault();
  if (zelf) return;
  const knop = f && [...f.elements].find(k => k.type === 'submit');
  if (knop) knop.click();
  else e.target.blur();
});
