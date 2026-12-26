import { dateLocale } from '../../lib/i18n';
import React, { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import { groupSlotsByDay, leadingSlotIds, toLocalInputValue, fromLocalInputValue, formatDateTime } from '../../lib/session';

// Party Mode: anyone adds times, everyone votes, the leader locks in the winner
function VotingCalendar({ session, view, onChanged, onError }) {
  const [slots, setSlots] = useState(null);
  const [chosen, setChosen] = useState(new Set());
  const [newTimes, setNewTimes] = useState(['']);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/sessions/${session.id}/vote-slots`);
      setSlots(r.data);
      setChosen(new Set(r.data.filter(s => s.my_vote).map(s => s.id)));
    } catch (err) {
      onError(errorMessage(err, 'Could not load the time slots'));
      setSlots([]);
    }
  }, [session.id, onError]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const toggle = id => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id); else next.add(id);
    setChosen(next);
  };

  const saveVotes = async () => {
    setSaving(true);
    try {
      const r = await api.post(`/sessions/${session.id}/vote`, { slotIds: [...chosen] });
      setSlots(r.data.slots);
    } catch (err) {
      onError(errorMessage(err, 'Could not save your votes'));
    } finally {
      setSaving(false);
    }
  };

  const addSlots = async () => {
    const proposedTimes = newTimes.map(fromLocalInputValue).filter(Boolean);
    if (!proposedTimes.length) return;
    try {
      const r = await api.post(`/sessions/${session.id}/vote-slots`, { proposedTimes });
      setSlots(r.data.slots);
      setNewTimes(['']);
    } catch (err) {
      onError(errorMessage(err, 'Could not add those times'));
    }
  };

  const finalize = async () => {
    try {
      await api.post(`/sessions/${session.id}/finalize-vote`);
      onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not lock in the time'));
    }
  };

  if (slots === null) return <div className="card"><div className="spinner" /></div>;

  const days = groupSlotsByDay(slots);
  const leading = new Set(leadingSlotIds(slots));
  const savedVotes = new Set(slots.filter(s => s.my_vote).map(s => s.id));
  const changed = chosen.size !== savedVotes.size || [...chosen].some(id => !savedVotes.has(id));
  const minValue = toLocalInputValue(new Date(Date.now() + 3600000));

  return (
    <section className="card" aria-labelledby="vote-title">
      <h2 id="vote-title">When should we watch?</h2>
      <p className="muted">Tap every time that works for you. The leader locks in the time with the most votes.</p>

      {days.length === 0 ? (
        <div className="empty">No times yet. Add a few below to open the vote.</div>
      ) : (
        <div className="week">
          {days.map(day => (
            <div className="day" key={day.key}>
              <h4>{day.label}</h4>
              {day.slots.map(slot => (
                <button
                  type="button"
                  key={slot.id}
                  className={`slot ${leading.has(slot.id) ? 'leading' : ''}`}
                  aria-pressed={chosen.has(slot.id)}
                  onClick={() => toggle(slot.id)}
                  title={slot.voters.length ? `Votes: ${slot.voters.join(', ')}` : 'No votes yet'}
                >
                  <span>{new Date(slot.proposed_time).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' })}</span>
                  <span className="count">{slot.vote_count} vote{Number(slot.vote_count) === 1 ? '' : 's'}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {slots.length > 0 && (
        <div className="row" style={{ marginTop: 'var(--sp-4)' }}>
          <button type="button" className="btn btn-primary" disabled={!changed || chosen.size === 0 || saving} onClick={saveVotes}>
            {saving ? 'Saving…' : savedVotes.size ? 'Update My Votes' : 'Save My Votes'}
          </button>
          {leading.size > 0 && (
            <span className="subtle">Leading: {slots.filter(s => leading.has(s.id)).map(s => formatDateTime(s.proposed_time)).join(' or ')}</span>
          )}
        </div>
      )}

      <div style={{ marginTop: 'var(--sp-5)', paddingTop: 'var(--sp-4)', borderTop: '1px solid var(--border)' }}>
          <h3>Add Times That Work for You</h3>
          {newTimes.map((value, i) => (
            <div className="row" key={i} style={{ marginBottom: 8 }}>
              <label className="visually-hidden" htmlFor={`slot-${i}`}>Time Option {i + 1}</label>
              <input id={`slot-${i}`} type="datetime-local" min={minValue} value={value} className="grow"
                onChange={e => setNewTimes(list => list.map((v, j) => (j === i ? e.target.value : v)))} />
            </div>
          ))}
          <div className="row">
            <button type="button" className="btn btn-ghost" onClick={() => setNewTimes(list => [...list, ''])}>+ Another time</button>
            <button type="button" className="btn btn-secondary" onClick={addSlots} disabled={!newTimes.some(Boolean)}>Add to the Vote</button>
            {view.isLeader && (
              <button type="button" className="btn btn-primary" onClick={finalize} disabled={leading.size === 0}>Lock in the Winning Time</button>
            )}
          </div>
      </div>
    </section>
  );
}

export default VotingCalendar;
