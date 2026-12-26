// Spanish for the website. English stays the source text in the components;
// this swaps each piece of text on the page for its Spanish version as it appears,
// so every screen is covered without changing how the screens are built.
import ES from './es.json';
import { activeLanguage } from './prefs';

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
let lang = 'en';

// "You suggested {1}." becomes a pattern that matches the finished sentence.
// Longest fixed wording first, so the most specific sentence wins.
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function patternFor(template) {
  return new RegExp(`^${template.split(/\{\d+\}/).map(escape).join('(.+?)')}$`, 's');
}
const PATTERNS = Object.entries(ES.patterns)
  .filter(([k]) => /\{\d+\}/.test(k))
  .map(([k, v]) => [patternFor(k), v, k.replace(/\{\d+\}/g, '').length])
  .sort((a, b) => b[2] - a[2]);

// One piece of text in the active language
export function t(text) {
  if (lang !== 'es' || text == null) return text;
  const s = String(text);
  const core = s.trim();
  if (!core) return s;
  let out = ES.strings[core];
  if (out === undefined) {
    for (const [re, value] of PATTERNS) {
      const m = core.match(re);
      if (!m) continue;
      // Names and titles stay as they are; words we know, like a watch mode, are swapped too
      out = value.replace(/\{(\d+)\}/g, (_, i) => {
        const v = m[Number(i)] ?? '';
        return ES.strings[v.trim()] ?? v;
      });
      break;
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
  // Share cards are drawn on a canvas, outside the page text
  if (typeof CanvasRenderingContext2D !== 'undefined') {
    const proto = CanvasRenderingContext2D.prototype;
    for (const name of ['fillText', 'strokeText', 'measureText']) {
      const orig = proto[name];
      proto[name] = function (text, ...rest) { return orig.call(this, t(text), ...rest); };
    }
  }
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

// Locale for dates and times: Spanish when the app is in Spanish, otherwise the browser's own
export function dateLocale() {
  return lang === 'es' ? 'es' : undefined;
}

// Lets tests switch the language without a page
export function setLanguageForTest(next) {
  lang = next;
}
