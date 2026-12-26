// Reads the CSV files in a Letterboxd export (watched.csv, ratings.csv, watchlist.csv)

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v !== '')) rows.push(row);
  return rows;
}

// Which list a file is, from its name or its columns
export function listKind(fileName, header) {
  const name = String(fileName || '').toLowerCase();
  if (name.includes('watchlist')) return 'watchlist';
  if (name.includes('rating')) return 'ratings';
  if (name.includes('watched') || name.includes('diary')) return 'watched';
  if (header.includes('rating')) return 'ratings';
  return 'watched';
}

// { kind, rows: [{ name, year, date, rating }] }
export function letterboxdRows(fileName, text) {
  const [head, ...body] = parseCsv(text);
  if (!head) return { kind: null, rows: [] };
  const header = head.map(h => h.trim().toLowerCase());
  const col = n => header.indexOf(n);
  const iName = col('name');
  if (iName < 0) return { kind: null, rows: [] };
  const iYear = col('year');
  const iDate = col('watched date') >= 0 ? col('watched date') : col('date');
  const iRating = col('rating');
  const kind = listKind(fileName, header);
  const rows = body
    .map(r => ({
      name: (r[iName] || '').trim(),
      year: iYear >= 0 ? (r[iYear] || '').trim() : '',
      date: iDate >= 0 ? (r[iDate] || '').trim() : '',
      rating: iRating >= 0 ? (r[iRating] || '').trim() : '',
    }))
    .filter(r => r.name);
  return { kind, rows };
}
