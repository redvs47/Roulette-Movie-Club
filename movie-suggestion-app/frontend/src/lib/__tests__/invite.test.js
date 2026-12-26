import { groupInviteUrl, inviteMessage, normalizeInviteCode, shareLinks, shortLink } from '../session';

const club = { name: 'Friday Night Picks', invite_code: 'aB3dE5gH7k', invite_url: 'https://api.example.com/join/aB3dE5gH7k' };

test('a pasted invite link gives back its token, keeping upper and lower case', () => {
  expect(normalizeInviteCode('https://api.example.com/join/aB3dE5gH7k')).toBe('aB3dE5gH7k');
  expect(normalizeInviteCode('reelsociety://join/aB3dE5gH7k ')).toBe('aB3dE5gH7k');
  expect(normalizeInviteCode('aB3dE5gH7k')).toBe('aB3dE5gH7k');
  expect(shortLink(club.invite_url)).toBe('api.example.com/join/aB3dE5gH7k');
});

test('the shared message is the club and the link, with no code to type', () => {
  expect(inviteMessage(club)).toBe('Join my movie club Friday Night Picks on Reel Society! https://api.example.com/join/aB3dE5gH7k');
  expect(groupInviteUrl({ invite_code: 'X' })).toMatch(/\/join\/X$/);
});

test('one-tap links open Messages, WhatsApp and Messenger with the invite filled in', () => {
  const links = shareLinks(club);
  expect(decodeURIComponent(links.text.slice('sms:?&body='.length))).toBe(inviteMessage(club));
  expect(links.whatsapp).toBe(`https://wa.me/?text=${encodeURIComponent(inviteMessage(club))}`);
  expect(links.messenger).toBe(`fb-messenger://share/?link=${encodeURIComponent(club.invite_url)}`);
});

test('people show as their username exactly as typed, or the name they chose', () => {
  const { displayName, myName } = require('../session');
  expect(displayName(' movie_fan99 ')).toBe('movie_fan99');
  expect(displayName('DeVon')).toBe('DeVon');
  expect(displayName(null)).toBe('');
  expect(myName({ username: 'rube47' })).toBe('rube47');
  expect(myName({ username: 'rube47', name: 'Ruben G' })).toBe('Ruben G');
});
