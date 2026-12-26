// Reads a video's length from its container header without extra tools.
// Supports MP4/MOV (mvhd box) and WebM/Matroska (Segment Info Duration).
// Returns seconds, or null when the file doesn't record its length
// (browser MediaRecorder WebM files often don't).
const fs = require('fs');

function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  const bytes = fs.readSync(fd, buf, 0, length, position);
  return buf.subarray(0, bytes);
}

function mp4Duration(fd, fileSize) {
  // Walk boxes in [start, end); return the child box with the given type
  function findBox(start, end, type) {
    let pos = start;
    while (pos + 8 <= end) {
      const header = readAt(fd, pos, 16);
      if (header.length < 8) return null;
      let size = header.readUInt32BE(0);
      const boxType = header.toString('latin1', 4, 8);
      let headerSize = 8;
      if (size === 1) {
        if (header.length < 16) return null;
        size = Number(header.readBigUInt64BE(8));
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize) return null;
      if (boxType === type) return { start: pos + headerSize, end: pos + size };
      pos += size;
    }
    return null;
  }

  const moov = findBox(0, fileSize, 'moov');
  if (!moov) return null;
  const mvhd = findBox(moov.start, moov.end, 'mvhd');
  if (!mvhd) return null;
  const body = readAt(fd, mvhd.start, 32);
  const version = body[0];
  if (version === 1) {
    const timescale = body.readUInt32BE(20);
    const duration = Number(body.readBigUInt64BE(24));
    return timescale ? duration / timescale : null;
  }
  const timescale = body.readUInt32BE(12);
  const duration = body.readUInt32BE(16);
  return timescale ? duration / timescale : null;
}

function readVintSize(buf, pos) {
  const first = buf[pos];
  if (first === undefined) return null;
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && !(first & mask)) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || pos + length > buf.length) return null;
  let value = first & (mask - 1);
  for (let i = 1; i < length; i++) value = value * 256 + buf[pos + i];
  return { value, length };
}

function webmDuration(fd) {
  const buf = readAt(fd, 0, 256 * 1024);
  let scale = 1000000; // TimecodeScale default, in nanoseconds
  const scaleIdx = buf.indexOf(Buffer.from([0x2a, 0xd7, 0xb1]));
  if (scaleIdx >= 0) {
    const size = readVintSize(buf, scaleIdx + 3);
    if (size && size.value > 0 && size.value <= 8) {
      const start = scaleIdx + 3 + size.length;
      let v = 0;
      for (let i = 0; i < size.value; i++) v = v * 256 + buf[start + i];
      if (v > 0) scale = v;
    }
  }
  const durIdx = buf.indexOf(Buffer.from([0x44, 0x89]));
  if (durIdx < 0) return null;
  const size = readVintSize(buf, durIdx + 2);
  if (!size) return null;
  const start = durIdx + 2 + size.length;
  let ticks;
  if (size.value === 4) ticks = buf.readFloatBE(start);
  else if (size.value === 8) ticks = buf.readDoubleBE(start);
  else return null;
  if (!Number.isFinite(ticks) || ticks <= 0) return null;
  return (ticks * scale) / 1e9;
}

function getVideoDuration(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const { size } = fs.fstatSync(fd);
    const magic = readAt(fd, 0, 12);
    if (magic.length >= 4 && magic.readUInt32BE(0) === 0x1a45dfa3) {
      return webmDuration(fd);
    }
    if (magic.length >= 8 && ['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(magic.toString('latin1', 4, 8))) {
      return mp4Duration(fd, size);
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

module.exports = { getVideoDuration };
