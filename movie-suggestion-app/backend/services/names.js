// People's names start with a capital letter in alerts and messages.
// Stored usernames, and logins, stay exactly as typed.
function displayName(name) {
  const s = String(name || '').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

module.exports = { displayName };
