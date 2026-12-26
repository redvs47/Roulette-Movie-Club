// How a member appears to other people. Everyone shows as their username, exactly
// as typed, unless they chose on their Profile to show their own name instead.
function displayName(name) {
  return String(name || '').trim();
}

// SQL for the name others see, for a users table with the given alias
function nameSql(alias = 'u') {
  return `(CASE WHEN ${alias}.show_real_name = 1 AND LENGTH(${alias}.real_name) > 0 THEN ${alias}.real_name ELSE ${alias}.username END)`;
}

// A real name: letters, spaces and simple punctuation, up to 40 characters
function cleanRealName(value) {
  const s = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.length > 40) return null;
  if (/[\u0000-\u001f\u007f<>]/.test(s)) return null;
  return s;
}

module.exports = { displayName, nameSql, cleanRealName };
