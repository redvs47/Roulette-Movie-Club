import React from 'react';

// Reel Society mark: a film reel in four colors, one per step of a movie night
// (suggest, spin, watch, review), with a strip of film running off it.
// Generated from the same drawing as public/logo.svg and the mobile BrandMark.
function Logo({ size = 30, title }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 512 512"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect x="172" y="330" width="312" height="58" rx="10" fill="#9a9aa4" />
      <rect x="316" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="316" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="338" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="338" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="360" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="360" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="382" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="382" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="404" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="404" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="426" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="426" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="448" y="337" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="448" y="371" width="11" height="10" rx="3" fill="#0b0b0e" />
      <rect x="318" y="352" width="46" height="14" rx="4" fill="#3a3a44" />
      <rect x="372" y="352" width="46" height="14" rx="4" fill="#3a3a44" />
      <rect x="426" y="352" width="46" height="14" rx="4" fill="#3a3a44" />
      <circle cx="172" cy="248" r="149" fill="#0b0b0e" />
      <path d="M172 248L172.0 108.0A140 140 0 0 1 312.0 248.0Z" fill="#b8862f" />
      <path d="M172 248L312.0 248.0A140 140 0 0 1 172.0 388.0Z" fill="#1f5f8b" />
      <path d="M172 248L172.0 388.0A140 140 0 0 1 32.0 248.0Z" fill="#b5524f" />
      <path d="M172 248L32.0 248.0A140 140 0 0 1 172.0 108.0Z" fill="#3f8f68" />
      <circle cx="172" cy="248" r="121" fill="none" stroke="#0b0b0e" strokeWidth="8" />
      <path d="M172 108V388M32 248H312" stroke="#0b0b0e" strokeWidth="9" />
      <circle cx="225.7" cy="194.3" r="27" fill="#0b0b0e" />
      <circle cx="225.7" cy="301.7" r="27" fill="#0b0b0e" />
      <circle cx="118.3" cy="301.7" r="27" fill="#0b0b0e" />
      <circle cx="118.3" cy="194.3" r="27" fill="#0b0b0e" />
      <circle cx="172.0" cy="248.0" r="26" fill="#0b0b0e" />
      <circle cx="172.0" cy="248.0" r="10" fill="#f5f5f7" />
    </svg>
  );
}

export default Logo;
