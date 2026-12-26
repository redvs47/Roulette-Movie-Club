import { useRef, useState } from 'react';
import api, { errorMessage } from '../api';
import { APP_VERSION as version } from '../lib/version';

// Send Feedback: a bug or an idea, with an optional screenshot. The app version
// and browser are attached so problems are easier to track down.
export default function Feedback() {
  const [kind, setKind] = useState('bug');
  const [message, setMessage] = useState('');
  const [shot, setShot] = useState(null);
  const [state, setState] = useState({ busy: false, note: '', error: '' });
  const file = useRef(null);

  const send = async e => {
    e.preventDefault();
    setState({ busy: true, note: '', error: '' });
    try {
      const form = new FormData();
      form.append('kind', kind);
      form.append('message', message);
      form.append('appVersion', `${version} (web)`);
      form.append('device', navigator.userAgent.slice(0, 120));
      if (shot) form.append('screenshot', shot);
      await api.post('/feedback', form);
      setMessage('');
      setShot(null);
      setState({ busy: false, note: 'Thanks! Your feedback was sent.', error: '' });
    } catch (err) {
      setState({ busy: false, note: '', error: errorMessage(err, 'Could not send your feedback') });
    }
  };

  return (
    <form className="stack" onSubmit={send}>
      <div className="segmented" role="group" aria-label="Kind of feedback">
        <button type="button" aria-pressed={kind === 'bug'} onClick={() => setKind('bug')}>Something's Wrong</button>
        <button type="button" aria-pressed={kind === 'idea'} onClick={() => setKind('idea')}>I Have an Idea</button>
      </div>
      <div className="field">
        <label htmlFor="fb-message">{kind === 'bug' ? 'What happened?' : "What's your idea?"}</label>
        <textarea id="fb-message" rows={4} maxLength={4000} value={message} onChange={e => setMessage(e.target.value)} />
      </div>
      <div className="row">
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => setShot((e.target.files && e.target.files[0]) || null)} />
        <button type="button" className="btn btn-sm" onClick={() => file.current && file.current.click()}>{shot ? 'Change Screenshot' : 'Add a Screenshot'}</button>
        {shot && <span className="subtle">{shot.name}</span>}
      </div>
      <p className="subtle" style={{ margin: 0 }}>The app version and your browser are sent along with it.</p>
      {state.error && <div className="alert alert-error" role="alert">{state.error}</div>}
      {state.note && <p className="sheet-note" role="status">{state.note}</p>}
      <div><button type="submit" className="btn btn-primary" disabled={state.busy || message.trim().length < 3}>Send Feedback</button></div>
    </form>
  );
}
