import { countdownParts, serverDate } from '../club';
import { CLUB_LAYOUTS } from '../../components/LayoutOptions';

test('server times without a zone are read as UTC', () => {
  expect(serverDate('2026-12-19 03:00:00').toISOString()).toBe('2026-12-19T03:00:00.000Z');
  expect(serverDate(null)).toBeNull();
});

test('the countdown splits into days, hours and minutes and stops at zero', () => {
  const now = new Date('2026-12-26T00:00:00Z');
  expect(countdownParts(new Date('2027-01-01T04:22:00Z'), now)).toEqual([['06', 'Days'], ['04', 'Hrs'], ['22', 'Min']]);
  expect(countdownParts(new Date('2026-12-25T00:00:00Z'), now)).toEqual([['00', 'Days'], ['00', 'Hrs'], ['00', 'Min']]);
});

test('there are two club page designs with Title Case names', () => {
  expect(CLUB_LAYOUTS.map(l => l.name)).toEqual(['Poster Header', 'Ticket Stubs']);
});

test('a theme ends on the last day of the month by default', () => {
  const { themeEndDefault } = require('../club');
  expect(themeEndDefault(new Date(2026, 11, 26))).toBe('2026-12-31');
  expect(themeEndDefault(new Date(2027, 1, 3))).toBe('2027-02-28');
});
