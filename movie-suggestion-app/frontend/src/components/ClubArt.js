import React from 'react';
import { clubArt } from '../lib/session';

function ClubArt({ name, size = 48, radius = 6 }) {
  const art = clubArt(name);
  return (
    <span
      className="club-art"
      aria-hidden="true"
      style={{
        width: size, height: size, borderRadius: radius, fontSize: Math.max(11, Math.round(size / 3.2)),
        background: `linear-gradient(135deg, ${art.from}, ${art.to})`,
      }}
    >
      {art.letters}
    </span>
  );
}

export default ClubArt;
