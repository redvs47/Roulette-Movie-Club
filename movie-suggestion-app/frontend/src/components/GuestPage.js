import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';

// Opening a guest pass: see whose movie night it is, then join just that night
export default function GuestPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [pass, setPass] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/guest/${encodeURIComponent(code)}`)
      .then(r => {
        if (r.data.status === 'joined') navigate(`/session/${r.data.session_id}`, { replace: true });
        else setPass(r.data);
      })
      .catch(err => setError(errorMessage(err, 'This guest pass is not valid')));
  }, [code, navigate]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/guest/${encodeURIComponent(code)}`);
      navigate(`/session/${r.data.session_id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not use this guest pass'));
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <div className="card stack center">
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {!pass && !error && <p className="muted">Loading…</p>}
        {pass && (
          <>
            <span className="eyebrow">Guest Pass</span>
            {pass.poster_path && <img src={posterUrl(pass.poster_path, 'w185')} alt="" width={120} height={180} style={{ borderRadius: 'var(--r-sm)', margin: '0 auto' }} />}
            <h1 style={{ margin: 0 }}>{pass.club}'s Movie Night</h1>
            <p className="muted" style={{ margin: 0 }}>
              {pass.invited_by ? `${pass.invited_by} invited you` : 'You were invited'}
              {pass.movie_title ? ` to watch ${pass.movie_title}` : ' to their next movie night'}.
              You can watch, review and join the discussion for this one night, without joining the club.
            </p>
            {pass.status === 'expired'
              ? <p className="alert alert-error">This guest pass has been used or has expired. Ask for a new one.</p>
              : <button type="button" className="btn btn-primary btn-lg" onClick={join} disabled={busy}>Join This Movie Night</button>}
          </>
        )}
      </div>
    </div>
  );
}
