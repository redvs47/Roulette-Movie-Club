import fs from 'fs';
import path from 'path';
import { t, setLanguageForTest, patternFor } from './i18n';

afterEach(() => setLanguageForTest('en'));

test('the website copy of the dictionary matches the shared one', () => {
  const here = fs.readFileSync(path.join(__dirname, 'es.json'), 'utf8');
  const shared = fs.readFileSync(path.join(__dirname, '../../../i18n/es.json'), 'utf8');
  expect(here).toBe(shared);
});

test('Spanish labels, sentences with names, and text it does not know', () => {
  setLanguageForTest('es');
  expect(t('Spin the Wheel')).toBe('Girar la ruleta');
  expect(t(' Profile ')).toBe(' Perfil ');
  expect(t('You suggested Heat. Waiting on the rest of the club.')).toBe('Sugeriste Heat. Esperando al resto del club.');
  expect(t('Heat')).toBe('Heat');
  setLanguageForTest('en');
  expect(t('Spin the Wheel')).toBe('Spin the Wheel');
});

test('templates become patterns that match the finished sentence', () => {
  expect(patternFor('Step {1} of {2}').exec('Step 2 of 4').slice(1)).toEqual(['2', '4']);
  expect(patternFor('Price (US) {1}?').test('Price (US) $3?')).toBe(true);
});
