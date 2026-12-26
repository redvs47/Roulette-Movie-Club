// The two ways a club can watch, with the line shown under each name
export const WATCH_MODES = [
  {
    id: 'solo',
    name: 'Solo Mode',
    description: 'Everyone watches on their own time before the deadline, which suits busy schedules and friends who live far apart.',
  },
  {
    id: 'party',
    name: 'Party Mode',
    description: 'The club votes on one time and watches together, in person or online, like a real movie night.',
  },
];

export function watchModeInfo(id) {
  return WATCH_MODES.find(m => m.id === id) || WATCH_MODES[0];
}
