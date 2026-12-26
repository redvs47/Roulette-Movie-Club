// Voice reviews recorded in some browsers come out as WebM or Ogg, which iPhones
// can't play. When ffmpeg is installed (it is in the captions server image), turn
// them into M4A so everyone can hear them. Without ffmpeg the file stays as it is.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');

let hasFfmpeg = null;
function ffmpegAvailable() {
  if (hasFfmpeg === null) {
    try {
      hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 5000 }).status === 0;
    } catch {
      hasFfmpeg = false;
    }
  }
  return hasFfmpeg;
}

// Returns the path of the new .m4a file, or null when it was left alone
function voiceToM4a(file) {
  if (!ffmpegAvailable()) return null;
  const out = file.replace(/\.[^./]+$/, '') + '.m4a';
  if (out === file) return null;
  try {
    execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', '-i', file, '-vn', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out], { timeout: 120000 });
    fs.unlinkSync(file);
    return out;
  } catch {
    try { fs.unlinkSync(out); } catch { /* nothing to clean up */ }
    return null;
  }
}

module.exports = { voiceToM4a, ffmpegAvailable };
