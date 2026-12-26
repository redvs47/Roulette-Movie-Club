// Spanish for the website. English stays the source text in the components;
// this swaps each piece of text on the page for its Spanish version as it appears,
// so every screen is covered without changing how the screens are built.
import ES from './es.json';
import { ES_PATTERNS } from './esPatterns';
import { activeLanguage } from './prefs';

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
let lang = 'en';

// One piece of text in the active language
export function t(text) {
  if (lang !== 'es' || text == null) return text;
  const s = String(text);
  const core = s.trim();
  if (!core) return s;
  let out = ES[core];
  if (out === undefined) {
    for (const [re, fn] of ES_PATTERNS) {
      const m = core.match(re);
      if (m) { out = fn(m, t); break; }
    }
  }
  if (out === undefined) return s;
  return s.replace(core, out);
}

function translateTree(node) {
  if (node.nodeType === 3) {
    const v = node.nodeValue;
    const next = t(v);
    if (next !== v) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== 1) return;
  const tag = node.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'TEXTAREA' || node.isContentEditable) return;
  if (node.hasAttribute && node.hasAttribute('data-no-translate')) return;
  for (const a of ATTRS) {
    if (node.hasAttribute(a)) {
      const v = node.getAttribute(a);
      const next = t(v);
      if (next !== v) node.setAttribute(a, next);
    }
  }
  if (tag === 'INPUT' && (node.type === 'button' || node.type === 'submit') && node.value) node.value = t(node.value);
  for (const child of node.childNodes) translateTree(child);
}

export function startTranslation() {
  lang = activeLanguage();
  document.documentElement.lang = lang;
  if (lang !== 'es') return;
  // Pop-up questions and alerts too
  const wrap = name => {
    const orig = window[name].bind(window);
    window[name] = (msg, ...rest) => orig(t(msg), ...rest);
  };
  ['confirm', 'alert', 'prompt'].forEach(wrap);
  const run = () => {
    translateTree(document.body);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData') translateTree(m.target);
        else if (m.type === 'attributes') translateTree(m.target);
        else m.addedNodes.forEach(translateTree);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.body) run();
  else document.addEventListener('DOMContentLoaded', run);
}

export function currentLanguage() {
  return lang;
}
