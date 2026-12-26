// Star rating: read-only, or buttons when onChange is given
export default function Stars({ value = 0, onChange, size = 16, label = 'Rating' }) {
  const n = Math.round(Number(value) || 0);
  if (!onChange) {
    return (
      <span className="stars" style={{ fontSize: size }} role="img" aria-label={`${n} out of 5 stars`}>
        {'★'.repeat(n)}<span className="stars-off">{'★'.repeat(5 - n)}</span>
      </span>
    );
  }
  return (
    <span className="stars stars-input" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} type="button" role="radio" aria-checked={n === i} aria-label={`${i} star${i > 1 ? 's' : ''}`}
          className={i <= n ? 'on' : ''} style={{ fontSize: size }} onClick={() => onChange(i)}>★</button>
      ))}
    </span>
  );
}
