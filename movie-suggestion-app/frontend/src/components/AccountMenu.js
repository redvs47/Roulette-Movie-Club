import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar from './Avatar';
import { myName } from '../lib/session';

// The profile circle in the top bar. Clicking it opens Account, Settings,
// More (Send Feedback and About) and Log Out.
export default function AccountMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = e => {
      if (e.key === 'Escape') { setOpen(false); button.current && button.current.focus(); }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  useEffect(() => { if (!open) setMore(false); }, [open]);

  const go = to => { setOpen(false); navigate(to); };
  const logOut = () => {
    setOpen(false);
    if (window.confirm('Log out of Reel Society?')) onLogout();
  };

  const name = myName(user);
  return (
    <div className="account-menu" ref={box}>
      <button ref={button} type="button" className="account-link" aria-haspopup="menu" aria-expanded={open}
        aria-label={`Account menu for ${name}`} onClick={() => setOpen(o => !o)}>
        <Avatar avatar={user.avatar} name={name} size={34} />
        <span className="subtle topnav-name">{name}</span>
      </button>
      {open && (
        <div className="menu-pop" role="menu" aria-label="Account">
          <button type="button" role="menuitem" onClick={() => go('/profile')}>Account</button>
          <button type="button" role="menuitem" onClick={() => go('/settings')}>Settings</button>
          <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={more} onClick={() => setMore(m => !m)}>
            More <span aria-hidden="true">{more ? '▴' : '▾'}</span>
          </button>
          {more && (
            <div className="menu-sub" role="menu" aria-label="More">
              <button type="button" role="menuitem" onClick={() => go('/settings#feedback')}>Send Feedback</button>
              <button type="button" role="menuitem" onClick={() => go('/about')}>About</button>
            </div>
          )}
          <hr />
          <button type="button" role="menuitem" onClick={logOut}>Log Out</button>
        </div>
      )}
    </div>
  );
}
