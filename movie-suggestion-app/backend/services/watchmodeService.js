const axios = require('axios');
const config = require('../config');
const db = require('../database');

// Streaming availability from Watchmode (https://api.watchmode.com).
// The key stays on the server. Answers are cached in the database so the free
// plan's monthly credits last: a movie's Watchmode id for 30 days (the longest
// the free plan allows) and its list of services for a day.
// Watchmode's logos are not licensed to us, so only names and links are passed on.

const BASE = 'https://api.watchmode.com/v1';
const ID_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SOURCES_TTL_MS = 24 * 60 * 60 * 1000;
const TYPE_TO_GROUP = { sub: 'flatrate', free: 'free', tve: 'flatrate', rent: 'rent', buy: 'buy', purchase: 'buy' };

function isConfigured() {
  return Boolean(config.watchmode.apiKey);
}

async function cached(key, ttlMs, load) {
  const row = await db.getAsync('SELECT body, fetched_at FROM watchmode_cache WHERE cache_key = ?', [key]);
  if (row && Date.now() - row.fetched_at < ttlMs) return JSON.parse(row.body);
  const value = await load();
  await db.runAsync(
    `INSERT INTO watchmode_cache (cache_key, body, fetched_at) VALUES (?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`,
    [key, JSON.stringify(value), Date.now()]
  );
  return value;
}

// Removes anything older than the free plan's 30-day limit
async function prune() {
  await db.runAsync('DELETE FROM watchmode_cache WHERE fetched_at < ?', [Date.now() - ID_TTL_MS]);
}

function get(pathname, params) {
  return axios.get(`${BASE}${pathname}`, {
    headers: { 'X-API-Key': config.watchmode.apiKey, accept: 'application/json' },
    params,
    timeout: 8000,
  });
}

function safeWebUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

// One entry per service and kind (Watchmode lists SD, HD and 4K separately)
function groupSources(list) {
  const out = { flatrate: [], free: [], rent: [], buy: [] };
  const seen = new Map();
  for (const s of Array.isArray(list) ? list : []) {
    const group = TYPE_TO_GROUP[s.type];
    if (!group || !s.name) continue;
    const key = `${group}:${s.source_id || s.name}`;
    const price = Number.isFinite(Number(s.price)) && s.price !== null ? Number(s.price) : null;
    const existing = seen.get(key);
    if (existing) {
      if (s.format && !existing.formats.includes(s.format)) existing.formats.push(s.format);
      if (price !== null && (existing.price === null || price < existing.price)) existing.price = price;
      if (!existing.web_url) existing.web_url = safeWebUrl(s.web_url);
      continue;
    }
    const item = { name: String(s.name), web_url: safeWebUrl(s.web_url), formats: s.format ? [s.format] : [], price };
    seen.set(key, item);
    out[group].push(item);
  }
  return out;
}

async function watchmodeId(tmdbId) {
  return cached(`id:movie:${tmdbId}`, ID_TTL_MS, async () => {
    const res = await get('/search/', { search_field: 'tmdb_movie_id', search_value: tmdbId });
    const hit = (res.data && Array.isArray(res.data.title_results) ? res.data.title_results : [])
      .find(t => t && t.id && (!t.type || t.type === 'movie')) || null;
    return hit ? hit.id : null;
  });
}

// Same shape as the TMDB list the apps already show, plus where it came from
async function getStreaming(tmdbId, region = config.watchmode.region) {
  const id = await watchmodeId(tmdbId);
  if (!id) return { source: 'watchmode', region, flatrate: [], free: [], rent: [], buy: [] };
  const sources = await cached(`sources:${id}:${region}`, SOURCES_TTL_MS, async () => {
    const res = await get(`/title/${encodeURIComponent(id)}/sources/`, { regions: region });
    return Array.isArray(res.data) ? res.data : [];
  });
  return { source: 'watchmode', region, ...groupSources(sources) };
}

module.exports = { isConfigured, getStreaming, groupSources, prune, safeWebUrl };
