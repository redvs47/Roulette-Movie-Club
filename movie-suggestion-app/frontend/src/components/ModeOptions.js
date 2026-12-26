import { WATCH_MODES } from '../lib/watchModes';

// Watch mode choices, each with its name and what it means
export default function ModeOptions({ value, onChange, label = 'Watch Mode' }) {
  return (
    <div className="mode-options" role="radiogroup" aria-label={label}>
      {WATCH_MODES.map(m => (
        <button key={m.id} type="button" role="radio" aria-checked={value === m.id} className="mode-option" onClick={() => onChange(m.id)}>
          <span className="mode-option-name">{m.name}</span>
          <span className="mode-option-desc">{m.description}</span>
        </button>
      ))}
    </div>
  );
}
