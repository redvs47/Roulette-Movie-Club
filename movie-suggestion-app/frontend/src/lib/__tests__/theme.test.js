import { DEFAULT_THEME, THEMES, applyTheme, isTheme, savedTheme, themeById } from '../theme';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
}

test('offers Marquee in gold and blue and Program in light and dark', () => {
  expect(THEMES.map(t => t.id)).toEqual(['marquee-blue', 'marquee-gold', 'program-light', 'program-dark']);
  expect(DEFAULT_THEME).toBe('marquee-blue');
});

test('falls back to the default for missing or unknown themes', () => {
  expect(savedTheme(memoryStorage())).toBe('marquee-blue');
  expect(savedTheme(memoryStorage({ 'reel-theme': 'neon' }))).toBe('marquee-blue');
  expect(savedTheme(memoryStorage({ 'reel-theme': 'program-dark' }))).toBe('program-dark');
  expect(savedTheme({ getItem: () => { throw new Error('blocked'); } })).toBe('marquee-blue');
  expect(isTheme('program-light')).toBe(true);
  expect(themeById('nope').id).toBe('marquee-blue');
});

test('applying a theme sets data-theme and remembers it', () => {
  const storage = memoryStorage();
  const root = document.createElement('html');
  expect(applyTheme('program-light', { storage, root })).toBe('program-light');
  expect(root.dataset.theme).toBe('program-light');
  expect(storage.data['reel-theme']).toBe('program-light');
  expect(applyTheme('bogus', { storage, root })).toBe('marquee-blue');
  expect(root.dataset.theme).toBe('marquee-blue');
});
