import { useState } from 'react';
import api, { errorMessage } from '../../api';

// Report, block or remove a post. Others' posts can be reported or their author
// blocked; your own posts, or any post if you lead the club, can be removed.
export default function PostActions({ kind, id, authorId, authorName, user, isLeader, onRemove, onChanged, onError }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState('');
  const mine = authorId === user.id;
  const canRemove = Boolean(onRemove) && (mine || isLeader);
  if (mine && !canRemove) return null;

  const report = async () => {
    const reason = window.prompt('What is wrong with it? (optional)') ;
    if (reason === null) return;
    try {
      await api.post('/reports', { kind, id, reason });
      setDone('Reported. The club leader will take a look.');
    } catch (err) {
      onError(errorMessage(err, 'Could not send the report'));
    }
    setOpen(false);
  };
  const block = async () => {
    if (!window.confirm(`Block ${authorName}? You won't see their messages, reviews or ratings. You can unblock them from your Profile.`)) return;
    try {
      await api.post('/me/blocks', { userId: authorId });
      onChanged && onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not block them'));
    }
    setOpen(false);
  };
  const remove = async () => {
    if (!window.confirm(mine ? 'Remove your post?' : `Remove ${authorName}'s post for everyone?`)) return;
    try {
      await onRemove();
    } catch (err) {
      onError(errorMessage(err, 'Could not remove it'));
    }
    setOpen(false);
  };

  return (
    <span className="post-actions">
      <button type="button" className="icon-btn post-more" aria-label={`More options for ${mine ? 'your post' : `${authorName}'s post`}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>···</button>
      {open && (
        <span className="post-menu" role="menu">
          {!mine && <button type="button" role="menuitem" onClick={report}>Report</button>}
          {!mine && <button type="button" role="menuitem" onClick={block}>Block {authorName}</button>}
          {canRemove && <button type="button" role="menuitem" className="danger" onClick={remove}>Remove</button>}
        </span>
      )}
      {done && <span className="subtle" role="status"> {done}</span>}
    </span>
  );
}
