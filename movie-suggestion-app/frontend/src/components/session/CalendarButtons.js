import React, { useState } from 'react';
import api, { errorMessage } from '../../api';

function CalendarButtons({ sessionId, onError }) {
  const [busy, setBusy] = useState('');

  const google = async () => {
    setBusy('google');
    // Open the tab first so pop-up blockers allow it
    const win = window.open('', '_blank');
    try {
      const r = await api.get(`/sessions/${sessionId}/calendar/google-url`);
      if (win) win.location.href = r.data.url; else window.location.href = r.data.url;
    } catch (err) {
      if (win) win.close();
      onError(errorMessage(err, 'Could not build the Google Calendar link'));
    } finally {
      setBusy('');
    }
  };

  const apple = async () => {
    setBusy('apple');
    try {
      const r = await api.get(`/sessions/${sessionId}/calendar/apple-url`);
      window.location.href = r.data.url;
    } catch (err) {
      onError(errorMessage(err, 'Could not build the Apple Calendar link'));
    } finally {
      setBusy('');
    }
  };

  const ics = async () => {
    setBusy('ics');
    try {
      const r = await api.get(`/sessions/${sessionId}/calendar.ics`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `movie-night-${sessionId}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onError('Could not download the calendar file. Set a watch date first.');
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="card" aria-labelledby="cal-title">
      <h2 id="cal-title">Add to Calendar</h2>
      <p className="subtle">Includes the runtime, where to stream it and a link back here.</p>
      <div className="stack">
        <button type="button" className="btn btn-secondary btn-block" onClick={google} disabled={Boolean(busy)}>Google Calendar</button>
        <button type="button" className="btn btn-secondary btn-block" onClick={apple} disabled={Boolean(busy)}>Apple Calendar</button>
        <button type="button" className="btn btn-ghost btn-block" onClick={ics} disabled={Boolean(busy)}>Download .ics File</button>
      </div>
    </section>
  );
}

export default CalendarButtons;
