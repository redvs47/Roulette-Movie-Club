import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../api';

// Opened from an invite link: /join/ABCD1234
function JoinPage() {
  const { inviteCode } = useParams();
  const [state, setState] = useState({ status: 'working' });
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    api.post(`/groups/join/${encodeURIComponent(inviteCode)}`)
      .then(r => setState({ status: 'sent', group: r.data.groupName }))
      .catch(err => setState({ status: 'error', message: errorMessage(err, 'That invite link did not work') }));
  }, [inviteCode]);

  return (
    <div className="page narrow">
      <div className="card center">
        {state.status === 'working' && <div className="loading-screen" style={{ minHeight: 160 }}><div className="spinner" />Sending your request…</div>}
        {state.status === 'sent' && (
          <>
            <h1>Request sent</h1>
            <p className="muted">The leader of {state.group} will approve you. You'll get a notification.</p>
          </>
        )}
        {state.status === 'error' && (
          <>
            <h1>Couldn't join</h1>
            <p className="muted">{state.message}</p>
          </>
        )}
        <Link to="/dashboard" className="btn btn-secondary">Go to your clubs</Link>
      </div>
    </div>
  );
}

export default JoinPage;
