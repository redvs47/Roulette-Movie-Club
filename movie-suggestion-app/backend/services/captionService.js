// Captions for video reviews, made on your own server with whisper.cpp.
// Nothing is sent to an outside service. Turned on by setting both:
//   WHISPER_CMD   path to whisper.cpp's whisper-cli program
//   WHISPER_MODEL path to a model file, for example ggml-base.en.bin (small and quick on a CPU)
// ffmpeg must be installed to pull the sound out of the video.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_VTT = 20000;

function isConfigured() {
  return Boolean(process.env.WHISPER_CMD && process.env.WHISPER_MODEL && fs.existsSync(process.env.WHISPER_MODEL));
}

function run(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, err => (err ? reject(err) : resolve()));
  });
}

const stamp = sec => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000); const m = Math.floor(ms / 60000) % 60; const s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};

// Captions as WebVTT: keeps cue timings and text, drops markup, caps the size.
// Plain text from the reviewer is split into short lines spread across the video.
function cleanVtt(text, durationSeconds = 60) {
  let s = String(text || '').replace(/\r\n?/g, '\n').replace(/<[^>]*>/g, '').trim();
  if (!s) return null;
  if (!s.startsWith('WEBVTT')) {
    const words = s.split(/\s+/).filter(Boolean);
    const lines = [];
    for (let i = 0; i < words.length; i += 8) lines.push(words.slice(i, i + 8).join(' '));
    const total = Math.max(5, Math.min(180, Number(durationSeconds) || 60));
    const each = total / lines.length;
    s = `WEBVTT\n\n${lines.map((l, i) => `${stamp(i * each)} --> ${stamp((i + 1) * each)}\n${l}`).join('\n\n')}`;
  }
  return s.slice(0, MAX_VTT);
}

// One video at a time, so a small home server stays responsive
let queue = Promise.resolve();
function transcribe(videoFile) {
  const job = queue.then(async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'reel-captions-'));
    try {
      const wav = path.join(dir, 'audio.wav');
      await run('ffmpeg', ['-nostdin', '-loglevel', 'error', '-i', videoFile, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], 120000);
      const out = path.join(dir, 'captions');
      await run(process.env.WHISPER_CMD, ['-m', process.env.WHISPER_MODEL, '-f', wav, '-ovtt', '-of', out, '-np'], 600000);
      return cleanVtt(await fs.promises.readFile(`${out}.vtt`, 'utf8'));
    } finally {
      fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
  queue = job.catch(() => {});
  return job;
}

module.exports = { isConfigured, transcribe, cleanVtt };
