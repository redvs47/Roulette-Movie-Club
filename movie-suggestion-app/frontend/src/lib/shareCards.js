// Share cards, drawn on a canvas at Instagram story size (1080 x 1920).
// Colors and fonts come from the theme in use, so a card matches the app.
import { dateLocale } from './i18n';
import { posterUrl } from '../api';

export const CARD_W = 1080;
export const CARD_H = 1920;

function themeLook() {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const v = (name, fallback) => (css.getPropertyValue(name) || '').trim() || fallback;
  const marquee = (root.getAttribute('data-theme') || 'marquee-blue').startsWith('marquee');
  return {
    marquee,
    bg: v('--bg', '#0b0e12'),
    surface: v('--surface', '#141a21'),
    border: v('--border', '#2a3540'),
    text: v('--text', '#eef3f8'),
    text2: v('--text-2', '#9aa7b4'),
    hi: v('--highlight', v('--accent-text', '#5ab8f5')),
    display: marquee ? "900 X 'Big Shoulders Display', Impact, sans-serif" : "900 X 'Fraunces', Georgia, serif",
    body: marquee ? "X 'Instrument Sans', system-ui, sans-serif" : "X 'Public Sans', system-ui, sans-serif",
    radius: marquee ? 54 : 12,
  };
}

const FACE_COLORS = ['#c98b3a', '#4a7fa8', '#9a5a7a', '#5a8a6a', '#8a6a4a', '#6a6a9a'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function loadImage(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadFonts(look) {
  if (!document.fonts || !document.fonts.load) return;
  const fams = look.marquee ? ["900 40px 'Big Shoulders Display'", "700 20px 'Instrument Sans'", "400 20px 'Instrument Sans'"]
    : ["900 40px 'Fraunces'", "700 20px 'Public Sans'", "400 20px 'Public Sans'"];
  await Promise.all(fams.map(f => document.fonts.load(f).catch(() => null)));
}

function setup() {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  return { canvas, ctx: canvas.getContext('2d') };
}

const font = (spec, size, weight) => spec.replace('X', `${weight ? `${weight} ` : ''}${size}px`).replace(/^900 (\d+px)/, '900 $1');
const up = (look, s) => (look.marquee ? String(s).toUpperCase() : String(s));

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function cover(ctx, img, x, y, w, h, r = 0) {
  ctx.save();
  if (r) { roundRect(ctx, x, y, w, h, r); ctx.clip(); }
  if (img) {
    const s = Math.max(w / img.width, h / img.height);
    const iw = img.width * s;
    const ih = img.height * s;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  }
  ctx.restore();
}

// Wraps text into lines that fit, at most maxLines
function lines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth) cur = next;
    else { if (cur) out.push(cur); cur = w; }
    if (out.length === maxLines) break;
  }
  if (out.length < maxLines && cur) out.push(cur);
  if (out.length === maxLines && words.join(' ') !== out.join(' ')) {
    let last = out[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    out[maxLines - 1] = `${last}…`;
  }
  return out;
}

function stars(ctx, look, x, y, value, size) {
  const n = Math.round(value || 0);
  ctx.font = `${size}px sans-serif`;
  for (let i = 0; i < 5; i++) {
    ctx.globalAlpha = i < n ? 1 : 0.28;
    ctx.fillStyle = look.hi;
    ctx.fillText('★', x + i * size * 1.05, y);
  }
  ctx.globalAlpha = 1;
}

function face(ctx, x, y, size, name, i, ring) {
  ctx.fillStyle = FACE_COLORS[i % FACE_COLORS.length];
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  if (ring) { ctx.strokeStyle = ring; ctx.lineWidth = 6; ctx.stroke(); }
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${Math.round(size * 0.45)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((name || '?')[0].toUpperCase(), x + size / 2, y + size / 2 + 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function footer(ctx, look) {
  ctx.fillStyle = look.text;
  ctx.font = font(look.display, 44);
  ctx.textAlign = 'center';
  ctx.fillText(up(look, 'Reel Society'), CARD_W / 2, CARD_H - 70);
  ctx.textAlign = 'left';
}

function eyebrow(ctx, look, text, x, y, color) {
  ctx.fillStyle = color || look.hi;
  ctx.font = font(look.body, 30, 800);
  ctx.fillText(String(text).toUpperCase().split('').join('\u200A'), x, y);
}

/**
 * Club card after a movie night: Ticket Stubs or Poster, following the club's design.
 * night: { club, title, posterPath, date, pickedBy, average, ratings: [{ username, stars, review }] }
 * Names on cards are what each member chose to show: their username (the default) or their own name.
 */
export async function drawClubCard(layout, night) {
  const look = themeLook();
  await loadFonts(look);
  const { canvas, ctx } = setup();
  const poster = await loadImage(posterUrl(night.posterPath, 'w780'));
  const d = night.date ? new Date(night.date) : null;
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const ratings = (night.ratings || []).slice(0, 6);
  const avg = night.average != null ? String(night.average) : '–';

  if (layout === 'stubs') {
    eyebrow(ctx, look, `${night.club} · Movie Night`, 66, 120);
    ctx.fillStyle = look.text;
    ctx.font = font(look.display, 96);
    ctx.fillText(up(look, 'We Watched'), 62, 220);
    const x = 54; const y = 290; const w = CARD_W - 108;
    const rowsH = ratings.length * 128 + 40;
    const h = 470 + rowsH;
    roundRect(ctx, x, y, w, h, look.radius);
    ctx.fillStyle = look.surface; ctx.fill();
    ctx.strokeStyle = look.border; ctx.lineWidth = 3; ctx.stroke();
    // Stub with the date
    ctx.setLineDash([16, 14]);
    ctx.beginPath(); ctx.moveTo(x + 210, y + 20); ctx.lineTo(x + 210, y + 450); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 20, y + 470); ctx.lineTo(x + w - 20, y + 470); ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.fillStyle = look.text2; ctx.font = font(look.body, 30, 800);
    if (d) ctx.fillText(MONTHS[d.getMonth()], x + 105, y + 190);
    ctx.fillStyle = look.text; ctx.font = font(look.display, 110);
    ctx.fillText(d ? String(d.getDate()).padStart(2, '0') : '–', x + 105, y + 290);
    ctx.fillStyle = look.text2; ctx.font = font(look.body, 30, 700);
    if (d) ctx.fillText(String(d.getFullYear()), x + 105, y + 335);
    ctx.textAlign = 'left';
    cover(ctx, poster, x + 250, y + 50, 230, 345, 12);
    const tx = x + 520; const tw = w - 560;
    eyebrow(ctx, look, ratings.length ? `Admit ${['One', 'Two', 'Three', 'Four', 'Five', 'Six'][ratings.length - 1] || ratings.length}` : 'Admit One', tx, y + 90, look.text2);
    ctx.fillStyle = look.text; ctx.font = font(look.display, 76);
    const tl = lines(ctx, up(look, night.title), tw, 2);
    tl.forEach((l, i) => ctx.fillText(l, tx, y + 170 + i * 74));
    ctx.fillStyle = look.text2; ctx.font = font(look.body, 30);
    lines(ctx, night.pickedBy ? `Picked by the wheel · ${night.pickedBy}'s suggestion` : 'Picked by the wheel', tw, 2)
      .forEach((l, i) => ctx.fillText(l, tx, y + 170 + tl.length * 74 + i * 38));
    ctx.fillStyle = look.hi; ctx.font = font(look.display, 100);
    ctx.fillText(avg, tx, y + 420);
    stars(ctx, look, tx + ctx.measureText(avg).width + 20, y + 410, night.average, 40);
    ratings.forEach((r, i) => {
      const ry = y + 500 + i * 128;
      if (i) { ctx.setLineDash([10, 10]); ctx.strokeStyle = look.border; ctx.beginPath(); ctx.moveTo(x + 40, ry); ctx.lineTo(x + w - 40, ry); ctx.stroke(); ctx.setLineDash([]); }
      face(ctx, x + 40, ry + 24, 66, r.username, i);
      ctx.fillStyle = look.text; ctx.font = font(look.body, 36, 700);
      ctx.fillText(r.username, x + 130, ry + 66);
      stars(ctx, look, x + w - 260, ry + 66, r.stars, 40);
      if (r.review) {
        ctx.fillStyle = look.text2; ctx.font = font(look.body, 30, 'italic 400');
        ctx.fillText(lines(ctx, `“${r.review}”`, w - 200, 1)[0], x + 130, ry + 106);
      }
    });
  } else {
    cover(ctx, poster, 0, -120, CARD_W, 1500);
    const g = ctx.createLinearGradient(0, 0, 0, 1320);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.45, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, 1320);
    const fade = ctx.createLinearGradient(0, 520, 0, 1320);
    fade.addColorStop(0, `${look.bg}00`);
    fade.addColorStop(0.55, `${look.bg}e0`);
    fade.addColorStop(1, look.bg);
    ctx.fillStyle = fade; ctx.fillRect(0, 520, CARD_W, 800);
    ctx.fillStyle = look.bg; ctx.fillRect(0, 1320, CARD_W, CARD_H - 1320);
    eyebrow(ctx, look, night.club, 66, 96, '#ffffff');
    eyebrow(ctx, look, `We Watched${d ? ` · ${d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}`, 66, 880);
    ctx.fillStyle = look.text; ctx.font = font(look.display, 140);
    const tl = lines(ctx, up(look, night.title), CARD_W - 132, 2);
    tl.forEach((l, i) => ctx.fillText(l, 62, 1010 + i * 130));
    let y = 1010 + (tl.length - 1) * 130 + 180;
    ctx.fillStyle = look.hi; ctx.font = font(look.display, 130);
    ctx.fillText(avg, 62, y);
    stars(ctx, look, 62 + ctx.measureText(avg).width + 24, y - 14, night.average, 50);
    y += 60;
    const step = (CARD_W - 132) / Math.max(ratings.length, 1);
    ratings.forEach((r, i) => {
      const cx = 66 + step * i + step / 2;
      face(ctx, cx - 42, y, 84, r.username, i);
      ctx.textAlign = 'center';
      ctx.fillStyle = look.text; ctx.font = font(look.body, 28, 700);
      ctx.fillText(r.username, cx, y + 124);
      ctx.fillStyle = look.hi; ctx.font = font(look.body, 30, 800);
      ctx.fillText(`${r.stars} ★`, cx, y + 162);
      ctx.textAlign = 'left';
    });
    const best = ratings.filter(r => r.review).sort((a, b) => b.stars - a.stars)[0];
    if (best) {
      ctx.fillStyle = look.text; ctx.font = font(look.body, 40, 'italic 400');
      lines(ctx, `“${best.review}”`, CARD_W - 132, 2).forEach((l, i) => ctx.fillText(l, 66, y + 250 + i * 50));
      ctx.fillStyle = look.text2; ctx.font = font(look.body, 30);
      ctx.fillText(best.username, 66, y + 350);
    }
  }
  footer(ctx, look);
  return canvas;
}

/**
 * Year in Review card, in the member's own theme.
 * year: { name, year, watched, average, picks, top: [{ title, posterPath, stars }], genre, director,
 *         favorite: { title, posterPath, releaseYear } } (favorite is the member's all-time #1, left off if unset)
 */
export async function drawYearCard(year) {
  const look = themeLook();
  await loadFonts(look);
  const { canvas, ctx } = setup();
  const posters = await Promise.all((year.top || []).slice(0, 3).map(t => loadImage(posterUrl(t.posterPath, 'w342'))));
  const favPoster = year.favorite && year.favorite.posterPath ? await loadImage(posterUrl(year.favorite.posterPath, 'w185')) : null;
  ctx.fillStyle = look.bg; ctx.fillRect(0, 0, CARD_W, CARD_H);
  eyebrow(ctx, look, `${year.name}'s Year in Review`, 66, 130);
  ctx.fillStyle = look.text; ctx.font = font(look.display, look.marquee ? 250 : 220);
  ctx.fillText(String(year.year), 56, 360);
  const tiles = [[year.watched, 'Movies watched'], [year.average ?? '–', 'Average rating'], [year.picks, 'Picks on the wheel']];
  const tw = (CARD_W - 132 - 48) / 3;
  tiles.forEach(([n, l], i) => {
    const x = 66 + i * (tw + 24); const y = 420;
    if (look.marquee) {
      roundRect(ctx, x, y, tw, 210, look.radius);
      ctx.fillStyle = look.surface; ctx.fill(); ctx.strokeStyle = look.border; ctx.lineWidth = 3; ctx.stroke();
    } else {
      ctx.fillStyle = look.text; ctx.fillRect(x, y, tw, 3);
    }
    ctx.fillStyle = look.text; ctx.font = font(look.display, 100);
    ctx.fillText(String(n), x + 30, y + 120);
    ctx.fillStyle = look.text2; ctx.font = font(look.body, 30);
    ctx.fillText(l, x + 30, y + 175);
  });
  eyebrow(ctx, look, 'Top Rated', 66, 730, look.text2);
  const pw = 290;
  (year.top || []).slice(0, 3).forEach((t, i) => {
    const x = 66 + i * (pw + 30); const y = 770;
    cover(ctx, posters[i], x, y, pw, pw * 1.5, 18);
    if (!posters[i]) { roundRect(ctx, x, y, pw, pw * 1.5, 18); ctx.fillStyle = look.surface; ctx.fill(); }
    ctx.fillStyle = look.text; ctx.font = font(look.body, 32, 700);
    ctx.fillText(lines(ctx, t.title, pw, 1)[0], x, y + pw * 1.5 + 50);
    ctx.fillStyle = look.hi; ctx.font = font(look.body, 32, 800);
    ctx.fillText(`★ ${t.stars}`, x, y + pw * 1.5 + 92);
  });
  let y = 1430;
  [['Favorite Genre', year.genre], ['Top Director', year.director]].forEach(([label, value], i) => {
    if (!value) return;
    const x = 66 + i * 480;
    eyebrow(ctx, look, label, x, y, look.text2);
    ctx.fillStyle = look.text; ctx.font = font(look.display, 70);
    ctx.fillText(up(look, lines(ctx, value, 440, 1)[0]), x, y + 80);
  });
  if (year.favorite && year.favorite.title) {
    const fy = y + 150; const fw = 96; const fh = 144;
    if (favPoster) cover(ctx, favPoster, 66, fy, fw, fh, 10);
    else { roundRect(ctx, 66, fy, fw, fh, 10); ctx.fillStyle = look.surface; ctx.fill(); }
    eyebrow(ctx, look, 'Favorite Movie of All Time', 66 + fw + 34, fy + 40, look.text2);
    ctx.fillStyle = look.text; ctx.font = font(look.display, 60);
    const t = year.favorite.releaseYear ? `${year.favorite.title} (${year.favorite.releaseYear})` : year.favorite.title;
    ctx.fillText(up(look, lines(ctx, t, CARD_W - 132 - fw - 34, 1)[0]), 66 + fw + 34, fy + 115);
  }
  footer(ctx, look);
  return canvas;
}

// Opens the share sheet where the browser has one, otherwise downloads the picture
export async function shareCanvas(canvas, fileName, title) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not make the picture');
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

// Year in Review cards can be shared in December, and in January for the year before
export function yearCardYear(now = new Date()) {
  const m = now.getMonth();
  if (m === 11) return now.getFullYear();
  if (m === 0) return now.getFullYear() - 1;
  return null;
}
