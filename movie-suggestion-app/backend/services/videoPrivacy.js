// Checks that an uploaded file really is a video, and wipes the place it was filmed.
// Phones write where a video was recorded into its header (the "moov" box) as an
// ISO 6709 string like "+40.7128-074.0060+010.000/". We overwrite every digit of
// it with 0 in place, so the file keeps its exact size and layout and still plays.
const fs = require('fs');

const MAX_HEADER = 64 * 1024 * 1024;
const QUICKTIME_TOP_BOXES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);
const LOCATION = /[+-]\d{1,2}(?:\.\d+)?[+-]\d{1,3}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?(?:CRS[A-Za-z0-9:_-]*)?\//g;

function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  const bytes = fs.readSync(fd, buf, 0, length, position);
  return buf.subarray(0, bytes);
}

// 'mp4' (MP4, MOV, M4V), 'webm' (WebM, MKV) or null
function videoKind(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = readAt(fd, 0, 12);
    if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
    if (head.length >= 8 && QUICKTIME_TOP_BOXES.has(head.toString('latin1', 4, 8))) return 'mp4';
    if (head.length >= 4 && head.toString('latin1', 0, 4) === 'OggS') return 'ogg';
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function topLevelBox(fd, size, type) {
  let pos = 0;
  while (pos + 8 <= size) {
    const h = readAt(fd, pos, 16);
    if (h.length < 8) return null;
    let boxSize = h.readUInt32BE(0);
    let headerSize = 8;
    if (boxSize === 1) {
      if (h.length < 16) return null;
      boxSize = Number(h.readBigUInt64BE(8));
      headerSize = 16;
    } else if (boxSize === 0) {
      boxSize = size - pos;
    }
    if (boxSize < headerSize) return null;
    if (h.toString('latin1', 4, 8) === type) return { start: pos, length: boxSize };
    pos += boxSize;
  }
  return null;
}

// Returns how many location strings were wiped
function stripVideoLocation(file) {
  if (videoKind(file) !== 'mp4') return 0;
  const fd = fs.openSync(file, 'r+');
  try {
    const { size } = fs.fstatSync(fd);
    const moov = topLevelBox(fd, size, 'moov');
    if (!moov || moov.length > MAX_HEADER) return 0;
    const buf = readAt(fd, moov.start, moov.length);
    const text = buf.toString('latin1');
    let count = 0;
    let m;
    LOCATION.lastIndex = 0;
    while ((m = LOCATION.exec(text))) {
      for (let i = 0; i < m[0].length; i++) {
        const c = m[0][i];
        if (c >= '0' && c <= '9') buf[m.index + i] = 0x30;
      }
      count++;
    }
    if (count) fs.writeSync(fd, buf, 0, buf.length, moov.start);
    return count;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { videoKind, stripVideoLocation };
