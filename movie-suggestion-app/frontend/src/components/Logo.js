import React from 'react';

// Reel Society mark: a classic spoked film reel in four colors, one per step of a
// movie night (suggest, spin, watch, review), with film wound inside the windows and a pointer on top, so it also reads as the wheel.
// Same drawing as public/logo.svg and the mobile BrandMark.
function Logo({ size = 30, title }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="18 0 476 476"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M256 256L107.5 107.5A210 210 0 0 1 404.5 107.5Z" fill="#b8862f" />
      <path d="M256 256L404.5 107.5A210 210 0 0 1 404.5 404.5Z" fill="#1f5f8b" />
      <path d="M256 256L404.5 404.5A210 210 0 0 1 107.5 404.5Z" fill="#b5524f" />
      <path d="M256 256L107.5 404.5A210 210 0 0 1 107.5 107.5Z" fill="#3f8f68" />
      <circle cx="256" cy="256" r="209" fill="none" stroke="#ffffff" strokeWidth="3" strokeOpacity="0.24" />
      <clipPath id="rs-windows"><path d="M180.8 96.4A176.4 176.4 0 0 1 331.2 96.4Q344.2 103.2 336.9 116.0L294.9 188.7Q287.5 201.4 274.0 195.6A63.0 63.0 0 0 0 238.0 195.6Q224.5 201.4 217.2 188.7L175.2 116.0Q167.8 103.2 180.8 96.4Z" /><path d="M415.6 180.8A176.4 176.4 0 0 1 415.6 331.2Q408.8 344.2 396.0 336.9L323.3 294.9Q310.6 287.5 316.4 274.0A63.0 63.0 0 0 0 316.4 238.0Q310.6 224.5 323.3 217.2L396.0 175.2Q408.8 167.8 415.6 180.8Z" /><path d="M331.2 415.6A176.4 176.4 0 0 1 180.8 415.6Q167.8 408.8 175.2 396.0L217.2 323.3Q224.5 310.6 238.0 316.4A63.0 63.0 0 0 0 274.0 316.4Q287.5 310.6 294.9 323.3L336.9 396.0Q344.2 408.8 331.2 415.6Z" /><path d="M96.4 331.2A176.4 176.4 0 0 1 96.4 180.8Q103.2 167.8 116.0 175.1L188.7 217.1Q201.4 224.5 195.6 238.0A63.0 63.0 0 0 0 195.6 274.0Q201.4 287.5 188.7 294.9L116.0 336.9Q103.2 344.2 96.4 331.2Z" /></clipPath>
      <g clipPath="url(#rs-windows)"><rect x="0" y="0" width="512" height="512" fill="#0b0b0e" /><circle cx="256" cy="256" r="153.3" fill="none" stroke="#3a3a44" strokeWidth="29.4" /><circle cx="256" cy="256" r="147.0" fill="none" stroke="#2e2e36" strokeWidth="2" /><circle cx="256" cy="256" r="155.4" fill="none" stroke="#2e2e36" strokeWidth="2" /><circle cx="256" cy="256" r="161.7" fill="none" stroke="#2e2e36" strokeWidth="2" /></g>
      <circle cx="256" cy="256" r="193.2" fill="none" stroke="#0b0b0e" strokeWidth="5" />
      <circle cx="256.0" cy="256.0" r="50.4" fill="#0b0b0e" />
      <circle cx="256.0" cy="256.0" r="35.7" fill="#d9d9df" />
      <circle cx="256.0" cy="256.0" r="15.8" fill="#0b0b0e" />
      <circle cx="256.0" cy="233.9" r="6.3" fill="#0b0b0e" />
      <circle cx="275.1" cy="267.0" r="6.3" fill="#0b0b0e" />
      <circle cx="236.9" cy="267.0" r="6.3" fill="#0b0b0e" />
      <path d="M256 93L221 6L291 6Z" fill="#f5f5f7" stroke="#0b0b0e" strokeWidth="9" strokeLinejoin="round" paintOrder="stroke" />
    </svg>
  );
}

export default Logo;
