import React from 'react';

// Reel Society mark: a film reel in four colors, one per step of a movie night
// (suggest, spin, watch, review), with a pointer so it also reads as the wheel.
// Same drawing as public/logo.svg and the mobile BrandMark.
function Logo({ size = 30, title }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 512 512"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M256 256L256.0 56.0A200 200 0 0 1 456.0 256.0Z" fill="var(--warning)" />
      <path d="M256 256L456.0 256.0A200 200 0 0 1 256.0 456.0Z" fill="var(--accent)" />
      <path d="M256 256L256.0 456.0A200 200 0 0 1 56.0 256.0Z" fill="var(--danger)" />
      <path d="M256 256L56.0 256.0A200 200 0 0 1 256.0 56.0Z" fill="var(--success)" />
      <circle cx="256" cy="256" r="174" fill="none" stroke="var(--bg)" strokeWidth="9" />
      <path d="M256 56V456M56 256H456" stroke="var(--bg)" strokeWidth="9" />
      <circle cx="332.4" cy="179.6" r="38" fill="var(--bg)" />
      <circle cx="332.4" cy="332.4" r="38" fill="var(--bg)" />
      <circle cx="179.6" cy="332.4" r="38" fill="var(--bg)" />
      <circle cx="179.6" cy="179.6" r="38" fill="var(--bg)" />
      <circle cx="256" cy="256" r="34" fill="var(--bg)" />
      <circle cx="256" cy="256" r="13" fill="var(--text)" />
      <path d="M256 94L231 28H281Z" fill="var(--text)" stroke="var(--bg)" strokeWidth="9" strokeLinejoin="round" paintOrder="stroke" />
    </svg>
  );
}

export default Logo;
