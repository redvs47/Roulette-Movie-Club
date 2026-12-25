import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import api, { errorMessage } from '../api';
import { formatInviteCode, groupInviteUrl, inviteMessage, shareLinks } from '../lib/session';
import ClubArt from './ClubArt';
import Icon from './Icons';

const isTouch = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

// Invite friends: the code, a QR code to scan in person, and one-tap sharing to
// Messages (iPhone), Google Messages (Android), WhatsApp, Messenger or anything else.
function InviteSheet({ group, onClose, onChanged }) {
  const [club, setClub] = useState(group);
  const [view, setView] = useState('share');
  const [qr, setQr] = useState('');
  const [note, setNote] = useState('');
  const [confirmNew, setConfirmNew] = useState(false);
  const panel = useRef(null);
  const isLeader = Number(club.is_leader) === 1;
  const url = groupInviteUrl(club);
  const links = shareLinks(club);

  useEffect(() => {
    let live = true;
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0b0e', light: '#ffffff' } })
      .then(svg => { if (live) setQr(svg); })
      .catch(() => { if (live) setQr(''); });
    return () => { live = false; };
  }, [url]);

  useEffect(() => {
    panel.current?.focus();
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const say = msg => { setNote(msg); setTimeout(() => setNote(''), 3000); };

  const copy = async (text, done) => {
    try {
      await navigator.clipboard.writeText(text);
      say(done);
    } catch {
      say(`Copy this: ${text}`);
    }
  };

  const more = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${club.name} on Reel Society`, text: inviteMessage(club), url });
      } catch { /* closed the share menu */ }
    } else {
      copy(inviteMessage(club), 'Invite message copied. Paste it anywhere.');
    }
  };

  const newCode = async () => {
    try {
      const r = await api.post(`/groups/${club.id}/invite-code`);
      const next = { ...club, invite_code: r.data.invite_code, invite_url: r.data.invite_url };
      setClub(next);
      setConfirmNew(false);
      say('New code ready. The old code and link no longer work.');
      onChanged && onChanged(next);
    } catch (err) {
      say(errorMessage(err, 'Could not make a new code'));
    }
  };

  return (
    <div className="sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="invite-title" tabIndex={-1} ref={panel}>
        <span className="sheet-grip" aria-hidden="true" />
        <header className="row" style={{ flexWrap: 'nowrap' }}>
          <ClubArt name={club.name} size={44} />
          <div className="grow">
            <h2 id="invite-title" style={{ margin: 0 }}>Invite to {club.name}</h2>
            <p className="subtle" style={{ margin: 0 }}>{isLeader ? 'You approve each person who asks to join' : 'The leader approves each person who asks to join'}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="x" size={22} /></button>
        </header>

        <div className="segmented" role="group" aria-label="Invite view">
          <button type="button" aria-pressed={view === 'share'} onClick={() => setView('share')}>Share</button>
          <button type="button" aria-pressed={view === 'scan'} onClick={() => setView('scan')}>Scan</button>
        </div>

        {view === 'scan' ? (
          <div className="invite-qr">
            {qr ? <div className="qr" role="img" aria-label={`QR code for the ${club.name} invite link`} dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="qr qr-empty">QR code unavailable</div>}
            <p className="subtle">Friends point their phone camera here to open the invite.</p>
          </div>
        ) : (
          <button type="button" className="invite-code" onClick={() => copy(formatInviteCode(club.invite_code), 'Code copied.')} aria-label={`Invite code ${formatInviteCode(club.invite_code)}. Copy`}>
            {formatInviteCode(club.invite_code)}
          </button>
        )}

        <div className="share-row">
          <a className="share-app" href={links.text}><span style={{ background: '#34c759' }}><Icon name="message" size={22} /></span>Text</a>
          <a className="share-app" href={links.whatsapp} target="_blank" rel="noreferrer"><span style={{ background: '#25d366' }}><Icon name="message" size={22} /></span>WhatsApp</a>
          {isTouch() && <a className="share-app" href={links.messenger}><span style={{ background: '#0a7cff' }}><Icon name="message" size={22} /></span>Messenger</a>}
          <button type="button" className="share-app" onClick={() => copy(url, 'Invite link copied.')}><span><Icon name="copy" size={22} /></span>Copy link</button>
          <button type="button" className="share-app" onClick={more}><span><Icon name="share" size={22} /></span>More</button>
        </div>

        <p className="invite-preview"><span className="subtle">Message that gets shared</span>{inviteMessage(club)}</p>

        {isLeader && (confirmNew ? (
          <div className="row" style={{ justifyContent: 'center' }}>
            <span className="subtle">The old code and link stop working.</span>
            <button type="button" className="btn btn-secondary" onClick={newCode}>Make new code</button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmNew(false)}>Keep this one</button>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost" style={{ alignSelf: 'center' }} onClick={() => setConfirmNew(true)}>
            <Icon name="refresh" size={16} /> Make a new code
          </button>
        ))}
        <p className="sheet-note" role="status" aria-live="polite">{note}</p>
      </section>
    </div>
  );
}

export default InviteSheet;
