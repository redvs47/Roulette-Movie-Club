// Reel Society themes. Each one is a set of CSS variables in index.css,
// switched with data-theme on <html>. The choice is kept on this device.

export const THEMES = [
  { id: 'marquee-blue', name: 'Marquee', variant: 'Ruber+ Blue', note: 'Cinema lights, tall lettering, dark',
    swatch: { bg: '#0b0e12', surface: '#141a21', text: '#eef3f8', highlight: '#5ab8f5', button: '#027ac3' } },
  { id: 'marquee-gold', name: 'Marquee', variant: 'Gold', note: 'Cinema lights, tall lettering, dark',
    swatch: { bg: '#100e0c', surface: '#1b1815', text: '#f4ede3', highlight: '#e6a94a', button: '#027ac3' } },
  { id: 'program-light', name: 'Program', variant: 'Light', note: 'Like a printed film program, on cream paper',
    swatch: { bg: '#f3eee5', surface: '#ebe4d8', text: '#1c1a17', highlight: '#b0443b', button: '#1c1a17' } },
  { id: 'program-dark', name: 'Program', variant: 'Dark', note: 'The printed program, in dark mode',
    swatch: { bg: '#16140f', surface: '#201d17', text: '#efe8dc', highlight: '#e8806f', button: '#efe8dc' } },
];

export const DEFAULT_THEME = 'marquee-blue';
const KEY = 'reel-theme';

export function isTheme(id) {
  return THEMES.some(t => t.id === id);
}

export function themeById(id) {
  return THEMES.find(t => t.id === id) || THEMES.find(t => t.id === DEFAULT_THEME);
}

export function savedTheme(storage = safeStorage()) {
  try {
    const id = storage && storage.getItem(KEY);
    return isTheme(id) ? id : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(id, { storage = safeStorage(), root = document.documentElement } = {}) {
  const theme = themeById(id);
  root.dataset.theme = theme.id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.swatch.bg);
  try {
    if (storage) storage.setItem(KEY, theme.id);
  } catch {
    // Private browsing can refuse storage; the theme still applies for this visit.
  }
  return theme.id;
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
