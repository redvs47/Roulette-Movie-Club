// The two club page designs, each with a small drawing of its layout
export const CLUB_LAYOUTS = [
  { id: 'poster', name: 'Poster Header', note: "Past posters across the top, a countdown, and the club's stats." },
  { id: 'stubs', name: 'Ticket Stubs', note: 'A Now Showing ticket, a letter board, and a stub for every movie.' },
];

export function LayoutPreview({ kind }) {
  return (
    <span className={`layout-preview layout-preview-${kind}`} aria-hidden="true">
      {kind === 'stubs' ? (
        <>
          <i className="lp-ticket" /><i className="lp-board" /><i className="lp-stub" /><i className="lp-stub" /><i className="lp-stub" />
        </>
      ) : (
        <>
          <i className="lp-posters"><b /><b /><b /><b /></i><i className="lp-title" /><i className="lp-count"><b /><b /><b /></i><i className="lp-btn" /><i className="lp-row"><b /><b /><b /></i>
        </>
      )}
    </span>
  );
}

export default function LayoutOptions({ value, onChange, label = 'Club Page Design' }) {
  return (
    <div className="layout-options" role="radiogroup" aria-label={label}>
      {CLUB_LAYOUTS.map(l => (
        <button key={l.id} type="button" role="radio" aria-checked={value === l.id} className="layout-option" onClick={() => onChange(l.id)}>
          <LayoutPreview kind={l.id} />
          <span className="layout-option-name">{l.name}</span>
          <span className="layout-option-note">{l.note}</span>
        </button>
      ))}
    </div>
  );
}
