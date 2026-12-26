import { activeLanguage } from '../prefs';

test('the language follows the device unless one is picked', () => {
  expect(activeLanguage('auto', { languages: ['es-MX', 'en-US'] })).toBe('es');
  expect(activeLanguage('auto', { languages: ['en-US', 'es'] })).toBe('en');
  expect(activeLanguage('auto', { language: 'es' })).toBe('es');
  expect(activeLanguage('es', { languages: ['en-US'] })).toBe('es');
  expect(activeLanguage('en', { languages: ['es-ES'] })).toBe('en');
});
