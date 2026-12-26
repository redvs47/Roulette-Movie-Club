import React, { useState } from 'react';
import api, { errorMessage } from '../../api';
import { formatDateTime } from '../../lib/session';

function LeaderControls({ session, canRespin, onRespin, onChanged, onError }) {
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmRespin, setConfirmRespin] = useState(false);
  const canExtend = ['voting', 'watching'].includes(session.status);

  const extend = async days => {
    try {
      await api.post(`/sessions/${session.id}/extend-deadline`, { days });
      onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not extend the deadline'));
    }
  };

  const close = async () => {
    try {
      await api.post(`/sessions/${session.id}/close`);
      setConfirmClose(false);
      onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not close the movie night'));
    }
  };

  return (
    <section className="card" aria-labelledby="leader-title">
      <h2 id="leader-title">Leader Controls</h2>
      {canExtend && (
        <>
          <p className="subtle">
            {session.deadline_date ? `Deadline: ${formatDateTime(session.deadline_date)}` : 'No deadline set yet.'}
          </p>
          <div className="row" style={{ marginBottom: 'var(--sp-4)' }}>
            {[1, 3, 7].map(d => (
              <button key={d} type="button" className="btn btn-secondary" onClick={() => extend(d)}>+{d} day{d === 1 ? '' : 's'}</button>
            ))}
          </div>
        </>
      )}
      {canRespin && (
        <div style={{ marginBottom: 'var(--sp-4)' }}>
          {confirmRespin ? (
            <div className="stack">
              <p style={{ margin: 0 }}>Spin again for a different movie? Everyone's watch dates and "watched" marks reset.</p>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => { setConfirmRespin(false); onRespin(); }}>Re-spin</button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmRespin(false)}>Keep This Movie</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-secondary btn-block" onClick={() => setConfirmRespin(true)}>Re-spin the Movie</button>
          )}
          <p className="subtle" style={{ marginTop: 6, marginBottom: 0 }}>Available until someone posts a review.</p>
        </div>
      )}
      {confirmClose ? (
        <div className="stack">
          <p style={{ margin: 0 }}>Close this movie night for everyone? Members can still read the chat.</p>
          <div className="row">
            <button type="button" className="btn btn-danger" onClick={close}>Close It</button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmClose(false)}>Keep It Open</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-danger btn-block" onClick={() => setConfirmClose(true)}>Close Movie Night</button>
      )}
    </section>
  );
}

export default LeaderControls;
