import { formatInviteCode, groupInviteUrl, inviteMessage, normalizeInviteCode, shareLinks } from '../session';

const club = { name: 'Friday Night Picks', invite_code: 'A1B2C3D4', invite_url: 'https://api.example.com/join/A1B2C3D4' };

test('invite codes read as A1B2-C3D4 and accept dashes, spaces, lower case and whole links', () => {
  expect(formatInviteCode('a1b2c3d4')).toBe('A1B2-C3D4');
  expect(normalizeInviteCode(' a1b2-c3d4 ')).toBe('A1B2C3D4');
  expect(normalizeInviteCode('https://api.example.com/join/a1b2c3d4')).toBe('A1B2C3D4');
  expect(formatInviteCode('ABC')).toBe('ABC');
});

test('the shared message names the club, the link and the code', () => {
  expect(inviteMessage(club)).toBe(
    'Join my movie club Friday Night Picks on Reel Society! Tap https://api.example.com/join/A1B2C3D4 or enter code A1B2-C3D4.'
  );
  expect(groupInviteUrl({ invite_code: 'X' }, 'https://web')).toMatch(/\/join\/X$/);
});

test('one-tap links open Messages, WhatsApp and Messenger with the invite filled in', () => {
  const links = shareLinks(club);
  expect(links.text.startsWith('sms:?&body=')).toBe(true);
  expect(decodeURIComponent(links.text.slice('sms:?&body='.length))).toBe(inviteMessage(club));
  expect(links.whatsapp).toBe(`https://wa.me/?text=${encodeURIComponent(inviteMessage(club))}`);
  expect(links.messenger).toBe(`fb-messenger://share/?link=${encodeURIComponent(club.invite_url)}`);
});
