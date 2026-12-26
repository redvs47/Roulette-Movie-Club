// Errors are logged without secrets. An error from a web request (TMDB, Watchmode)
// carries the whole request, keys included, so only the message, a status and a
// short stack are kept, and anything that looks like a key or token is hidden.
function redact(text) {
  return String(text)
    .replace(/([?&](?:api_key|apikey|apiKey|key|token|t|access_token|code))=([^&\s"']+)/g, '$1=[hidden]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/g, 'Bearer [hidden]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, '[token hidden]');
}

function describeError(err) {
  if (err == null) return String(err);
  if (typeof err !== 'object') return redact(err);
  const parts = [err.message || String(err)];
  if (err.code) parts.push(`code ${err.code}`);
  if (err.response && err.response.status) parts.push(`status ${err.response.status}`);
  const stack = err.stack ? String(err.stack).split('\n').slice(1, 6).join('\n') : '';
  return redact(parts.join(', ') + (stack ? `\n${stack}` : ''));
}

function logError(label, err) {
  console.error(`${label}: ${describeError(err)}`);
}

module.exports = { redact, describeError, logError };
