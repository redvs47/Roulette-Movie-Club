import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import TastesEditor from './TastesEditor';
import LetterboxdImport from './LetterboxdImport';
import { BrandMark } from './Layout';

// Right after sign-up: a few quick, skippable questions. Everything here can be
// changed later on the Profile.
export default function Welcome({ user, onUserChange }) {
  const navigate = useNavigate();
  const location = useLocation();
  const next = (location.state && location.state.from) || '/dashboard';
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [summary, setSummary] = useState(null);

  // The quick tour comes next, then wherever they were headed
  const done = () => navigate('/tour', { replace: true, state: { from: next } });

  return (
    <div className="page welcome">
      <div className="card stack">
        <div className="brand"><BrandMark /> Reel Society</div>
        <h1 style={{ margin: 0 }}>A Few Quick Questions</h1>
        <p className="muted" style={{ margin: 0 }}>Answer any you like, or skip them all. You can change these anytime on your Profile.</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {note && <p className="sheet-note" role="status">{note}</p>}
        <TastesEditor account={user} onChange={u => { setError(''); onUserChange(u); }} onError={setError} compact />
        <section className="tastes-block" aria-labelledby="lb-welcome">
          <h3 id="lb-welcome">Import From Letterboxd</h3>
          <LetterboxdImport
            summary={summary}
            showList={false}
            onChanged={() => {}}
            onNote={msg => { setNote(msg); setSummary({ watched: 1 }); }}
            onError={setError}
          />
        </section>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="link-btn subtle" onClick={done}>Skip for Now</button>
          <button type="button" className="btn btn-primary" onClick={done}>Continue</button>
        </div>
      </div>
    </div>
  );
}
