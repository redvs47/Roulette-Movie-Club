import React, { useEffect, useRef, useState } from 'react';
import api, { errorMessage } from '../../api';
import { MAX_REVIEW_SECONDS, formatSeconds } from '../../lib/session';

// Reads a video file's length in the browser (Infinity for some recordings)
export function readDuration(file) {
  return new Promise(resolve => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(Number.isFinite(v.duration) ? v.duration : null);
    };
    v.onerror = () => resolve(null);
    v.src = URL.createObjectURL(file);
  });
}

function pickMimeType(voice = false) {
  if (typeof MediaRecorder === 'undefined') return null;
  // MP4/M4A first, so phones can play it back too
  const types = voice
    ? ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
    : ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  return types.find(t => MediaRecorder.isTypeSupported(t)) || '';
}

function ReviewPanel({ sessionId, onSubmitted, onError }) {
  const [mode, setMode] = useState('idle'); // idle | camera | recording | preview | uploading
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState(null); // { blob, url, duration, name, kind }
  const [kind, setKind] = useState('video'); // video | voice
  const [progress, setProgress] = useState(0);
  const liveRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const tickRef = useRef(null);
  const elapsed = useRef(0);
  const canRecord = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && pickMimeType() !== null);

  const stopStream = () => {
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  };

  useEffect(() => () => {
    stopStream();
    clearInterval(tickRef.current);
  }, []);

  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  const openCamera = async (voice = false) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(voice ? { audio: true } : { video: { facingMode: 'user' }, audio: true });
      streamRef.current = stream;
      setKind(voice ? 'voice' : 'video');
      setMode('camera');
      if (!voice) setTimeout(() => { if (liveRef.current) liveRef.current.srcObject = stream; }, 0);
    } catch {
      onError(voice ? 'Microphone access was blocked. You can choose a recording instead.' : 'Camera access was blocked. You can upload a video instead.');
    }
  };

  const startRecording = () => {
    const voice = kind === 'voice';
    const mimeType = pickMimeType(voice);
    const recorder = new MediaRecorder(streamRef.current, mimeType ? { mimeType } : undefined);
    const chunks = [];
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      clearInterval(tickRef.current);
      const type = recorder.mimeType || (voice ? 'audio/webm' : 'video/webm');
      const blob = new Blob(chunks, { type });
      const ext = type.includes('mp4') ? (voice ? 'm4a' : 'mp4') : type.includes('ogg') ? 'ogg' : 'webm';
      setClip({ blob, url: URL.createObjectURL(blob), duration: elapsed.current, name: `review.${ext}`, kind: voice ? 'voice' : 'video' });
      stopStream();
      setMode('preview');
    };
    const started = Date.now();
    elapsed.current = 0;
    setSeconds(0);
    tickRef.current = setInterval(() => {
      elapsed.current = (Date.now() - started) / 1000;
      setSeconds(elapsed.current);
      if (elapsed.current >= MAX_REVIEW_SECONDS) recorder.stop();
    }, 250);
    recorderRef.current = recorder;
    recorder.start(1000);
    setMode('recording');
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  };

  const chooseFile = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const voice = /^audio\//.test(file.type) || /\.(m4a|ogg|oga|opus)$/i.test(file.name);
    const duration = await readDuration(file);
    if (duration && duration > MAX_REVIEW_SECONDS + 1) {
      onError(`That ${voice ? 'recording' : 'video'} is ${formatSeconds(duration)} long. Reviews can be up to 3 minutes.`);
      return;
    }
    setClip({ blob: file, url: URL.createObjectURL(file), duration, name: file.name, kind: voice ? 'voice' : 'video' });
    setMode('preview');
  };

  const submit = async () => {
    const form = new FormData();
    form.append('video', clip.blob, clip.name);
    form.append('kind', clip.kind || 'video');
    if (clip.duration) form.append('durationSeconds', String(Math.round(clip.duration * 10) / 10));
    setMode('uploading');
    setProgress(0);
    try {
      await api.post(`/sessions/${sessionId}/reviews`, form, {
        onUploadProgress: e => e.total && setProgress(Math.round((e.loaded / e.total) * 100)),
      });
      setClip(null);
      setMode('idle');
      onSubmitted();
    } catch (err) {
      setMode('preview');
      onError(errorMessage(err, 'Could not upload your review'));
    }
  };

  const reset = () => {
    stopStream();
    setClip(null);
    setMode('idle');
  };

  return (
    <section className="card" aria-labelledby="review-title">
      <h2 id="review-title">Your Review</h2>
      <p className="muted">A video or your voice, up to 3 minutes. It's your first message in the chat.</p>

      {mode === 'idle' && (
        <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          {canRecord && <button type="button" className="btn btn-primary" onClick={() => openCamera(false)}>Record a Video</button>}
          {canRecord && <button type="button" className="btn btn-secondary" onClick={() => openCamera(true)}>Record Your Voice</button>}
          <label className="btn btn-ghost" style={{ margin: 0, color: 'var(--text)' }}>
            Choose a File
            <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*,audio/mp4,audio/x-m4a,audio/webm,audio/ogg,audio/*" onChange={chooseFile} className="visually-hidden" />
          </label>
        </div>
      )}

      {(mode === 'camera' || mode === 'recording') && (
        <div className="stack">
          {kind === 'voice'
            ? <div className="voice-live" aria-hidden="true">🎙️</div>
            : <div className="video-frame"><video ref={liveRef} autoPlay muted playsInline /></div>}
          {mode === 'recording' && (
            <>
              <div className="row between">
                <span className="row" style={{ gap: 8 }}><span className="rec-dot" /> Recording</span>
                <span>{formatSeconds(seconds)} / 3:00</span>
              </div>
              <div className="progress"><span style={{ width: `${(seconds / MAX_REVIEW_SECONDS) * 100}%` }} /></div>
            </>
          )}
          <div className="row">
            {mode === 'camera'
              ? <button type="button" className="btn btn-primary" onClick={startRecording}>Start Recording</button>
              : <button type="button" className="btn btn-primary" onClick={stopRecording}>Stop</button>}
            <button type="button" className="btn btn-ghost" onClick={reset}>Cancel</button>
          </div>
        </div>
      )}

      {(mode === 'preview' || mode === 'uploading') && clip && (
        <div className="stack">
          {clip.kind === 'voice'
            ? <audio src={clip.url} controls style={{ width: '100%' }} />
            : <div className="video-frame"><video src={clip.url} controls playsInline /></div>}
          {clip.duration ? <span className="subtle">Length {formatSeconds(clip.duration)}</span> : null}
          {mode === 'uploading' ? (
            <>
              <div className="progress"><span style={{ width: `${progress}%` }} /></div>
              <span className="subtle">Uploading… {progress}%</span>
            </>
          ) : (
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={submit}>Post My Review</button>
              <button type="button" className="btn btn-ghost" onClick={reset}>Start Over</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default ReviewPanel;
