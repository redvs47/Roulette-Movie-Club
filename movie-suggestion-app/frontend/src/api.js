import axios from 'axios';
import { currentLanguage } from './lib/i18n';

// Empty in development: the CRA proxy forwards /api, /media and /calendar to :3001.
// Set REACT_APP_API_URL when the API lives on another host.
export const API_ORIGIN = (process.env.REACT_APP_API_URL || '').replace(/\/$/, '');

const api = axios.create({ baseURL: `${API_ORIGIN}/api` });

// The Privacy Policy and Terms pages the server shows (the dev server runs on :3001)
export function legalUrl(page, lang) {
  const origin = API_ORIGIN || (process.env.NODE_ENV === 'development' ? 'http://localhost:3001' : '');
  return `${origin}/${page}?lang=${lang}`;
}

export function setToken(token) {
  if (token) api.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete api.defaults.headers.common.Authorization;
}

// Movie details come back in Spanish where TMDB has them
api.interceptors.request.use(config => {
  config.headers['Accept-Language'] = currentLanguage();
  return config;
});

let unauthorizedHandler = null;
export function onUnauthorized(fn) {
  unauthorizedHandler = fn;
}

api.interceptors.response.use(
  res => res,
  err => {
    const isLogin = err.config && /\/auth\/(login|register)$/.test(err.config.url || '');
    if (err.response && err.response.status === 401 && !isLogin && unauthorizedHandler) unauthorizedHandler();
    return Promise.reject(err);
  }
);

export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err && err.response && err.response.data && err.response.data.error) return err.response.data.error;
  if (err && err.request && !err.response) return "Can't reach the server. Is the backend running?";
  return fallback;
}

// Signed video links come back as paths like /media/videos/x.mp4?t=...
export function mediaUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return `${API_ORIGIN}${path}`;
}

export function posterUrl(path, size = 'w342') {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
}

export default api;
