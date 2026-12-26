import { mediaUrl } from '../api';
import { AVATARS } from '../lib/profile';

// Simple movie drawings for the avatar choices, on a 48-unit square
const DRAWINGS = {
  popcorn: (
    <>
      <path d="M14 20h20l-3 20H17z" fill="#fff" />
      <path d="M18 20l1 20M24 20v20M30 20l-1 20" stroke="#E05A47" strokeWidth="2.4" />
      <circle cx="17" cy="17" r="4.5" fill="#FFF4D6" /><circle cx="24" cy="14" r="5" fill="#FFF4D6" /><circle cx="31" cy="17" r="4.5" fill="#FFF4D6" />
    </>
  ),
  clapper: (
    <>
      <rect x="11" y="21" width="26" height="17" rx="2" fill="#fff" />
      <path d="M11 15l25-5 1.5 6-25 5z" fill="#fff" />
      <path d="M17 14l3 5M24 12.5l3 5M31 11l3 5" stroke="#5B7CFA" strokeWidth="2.4" />
    </>
  ),
  reel: (
    <>
      <circle cx="24" cy="24" r="13" fill="#fff" />
      {[0, 72, 144, 216, 288].map(a => (
        <circle key={a} cx={24 + 7 * Math.cos((a - 90) * Math.PI / 180)} cy={24 + 7 * Math.sin((a - 90) * Math.PI / 180)} r="3" fill="#E05A47" />
      ))}
      <circle cx="24" cy="24" r="2" fill="#E05A47" />
    </>
  ),
  ticket: (
    <>
      <path d="M10 17h28v4a3 3 0 000 6v4H10v-4a3 3 0 000-6z" fill="#fff" />
      <path d="M30 17v14" stroke="#3FB68B" strokeWidth="2" strokeDasharray="2 2" />
    </>
  ),
  camera: (
    <>
      <rect x="10" y="19" width="20" height="14" rx="2" fill="#fff" />
      <path d="M30 23l8-4v14l-8-4z" fill="#fff" />
      <circle cx="15" cy="15" r="4" fill="#fff" /><circle cx="24" cy="15" r="4" fill="#fff" />
    </>
  ),
  glasses: (
    <>
      <path d="M8 19h32v5c0 5-3 7-7 7h-2c-3 0-5-3-7-3s-4 3-7 3h-2c-4 0-7-2-7-7z" fill="#fff" />
      <rect x="11" y="21" width="10" height="7" rx="2" fill="#E05A47" />
      <rect x="27" y="21" width="10" height="7" rx="2" fill="#4BA3C7" />
    </>
  ),
  star: <path d="M24 9l4.4 9.2 10.1 1.3-7.4 7 1.9 10L24 31.6l-9 4.9 1.9-10-7.4-7 10.1-1.3z" fill="#fff" />,
  chair: (
    <>
      <rect x="13" y="12" width="22" height="8" rx="1.5" fill="#fff" />
      <rect x="13" y="25" width="22" height="4" rx="1" fill="#fff" />
      <path d="M15 20v19M33 20v19M16 29l16 10M32 29L16 39" stroke="#fff" strokeWidth="2.4" />
    </>
  ),
};

// A member's picture: their photo, their movie avatar, or the first letter of their name
export default function Avatar({ avatar, name, size = 34, className = '' }) {
  const label = name ? `${name}'s picture` : 'Profile picture';
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  if (avatar && avatar.kind === 'photo' && avatar.url) {
    return <img className={`avatar ${className}`} src={mediaUrl(avatar.url)} alt={label} style={style} />;
  }
  const preset = avatar && avatar.kind === 'preset' && AVATARS.find(a => a.id === avatar.id);
  if (preset) {
    return (
      <svg className={`avatar ${className}`} viewBox="0 0 48 48" width={size} height={size} role="img" aria-label={label}>
        <circle cx="24" cy="24" r="24" fill={preset.color} />
        {DRAWINGS[preset.id]}
      </svg>
    );
  }
  return (
    <span className={`avatar avatar-letter ${className}`} style={style} aria-hidden="true">
      {(String(name || '?').trim()[0] || '?').toUpperCase()}
    </span>
  );
}

// The eight movie avatars as a pickable row
export function AvatarChoices({ value, onPick, size = 52 }) {
  return (
    <div className="avatar-choices" role="radiogroup" aria-label="Movie avatars">
      {AVATARS.map(a => (
        <button
          key={a.id}
          type="button"
          role="radio"
          aria-checked={value === a.id}
          className={`avatar-choice${value === a.id ? ' picked' : ''}`}
          onClick={() => onPick(a.id)}
          title={a.name}
        >
          <Avatar avatar={{ kind: 'preset', id: a.id }} name={a.name} size={size} />
          <span className="visually-hidden">{a.name}</span>
        </button>
      ))}
    </div>
  );
}
