// Small helpers for the club page
import { dateLocale } from './i18n';

// SQLite times come back without a zone and are UTC
export function serverDate(v) {
  if (!v) return null;
  const s = String(v);
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function slotLabel(d) {
  return d.toLocaleString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function countdownParts(target, now = new Date()) {
  let ms = Math.max(0, target - now);
  const days = Math.floor(ms / 86400000); ms -= days * 86400000;
  const hrs = Math.floor(ms / 3600000); ms -= hrs * 3600000;
  const min = Math.floor(ms / 60000);
  const two = n => String(n).padStart(2, '0');
  return [[two(days), 'Days'], [two(hrs), 'Hrs'], [two(min), 'Min']];
}


// A theme runs to the end of this month unless the leader picks another day (as YYYY-MM-DD)
export function themeEndDefault(now = new Date()) {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const pad = n => String(n).padStart(2, '0');
  return `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`;
}
