// Display preferences kept on this device: an easy-to-read font, and the language

const FONT_KEY = 'reel-easy-font';
const LANG_KEY = 'reel-language';
export const LANGUAGES = [
  { id: 'auto', label: 'Same as This Device' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
];

function store() {
  try { return window.localStorage; } catch { return null; }
}

export function easyFontOn() {
  const s = store();
  return Boolean(s && s.getItem(FONT_KEY) === '1');
}

export function setEasyFont(on, root = document.documentElement) {
  const s = store();
  try { if (s) s.setItem(FONT_KEY, on ? '1' : '0'); } catch { /* still applies for this visit */ }
  if (on) root.dataset.easyFont = '1';
  else delete root.dataset.easyFont;
}

export function savedLanguage() {
  const s = store();
  const v = s && s.getItem(LANG_KEY);
  return LANGUAGES.some(l => l.id === v) ? v : 'auto';
}

export function setLanguage(id) {
  const s = store();
  try { if (s) s.setItem(LANG_KEY, id); } catch { /* ignore */ }
}

// The language to show: the saved choice, or the device's language when it's Spanish
export function activeLanguage(choice = savedLanguage(), nav = typeof navigator !== 'undefined' ? navigator : {}) {
  if (choice === 'en' || choice === 'es') return choice;
  const langs = (nav.languages && nav.languages.length ? nav.languages : [nav.language || 'en']).map(l => String(l).toLowerCase());
  return langs[0] && langs[0].startsWith('es') ? 'es' : 'en';
}
