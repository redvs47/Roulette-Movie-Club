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

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
}

function ReviewPanel({ sessionId, onSubmitted, onError }) {
  const [mode, setMode] = useState('idle'); // idle | camera | recording | preview | uploading
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState(null); // { blob, url, duration, name }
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

  const openCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      streamRef.current = stream;
      setMode('camera');
      setTimeout(() => { if (liveRef.current) liveRef.current.srcObject = stream; }, 0);
    } catch {
      onError('Camera access was blocked. You can upload a video instead.');
    }
  };

  const startRecording = () => {
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(streamRef.current, mimeType ? { mimeType } : undefined);
    const chunks = [];
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      clearInterval(tickRef.current);
      const type = recorder.mimeType || 'video/webm';
      const blob = new Blob(chunks, { type });
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      setClip({ blob, url: URL.createObjectURL(blob), duration: elapsed.current, name: `review.${ext}` });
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
    const duration = await readDuration(file);
    if (duration && duration > MAX_REVIEW_SECONDS + 1) {
      onError(`That video is ${formatSeconds(duration)} long. Reviews can be up to 3 minutes.`);
      return;
    }
    setClip({ blob: file, url: URL.createObjectURL(file), duration, name: file.name });
    setMode('preview');
  };

  const submit = async () => {
    const form = new FormData();
    form.append('video', clip.blob, clip.name);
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
      <h2 id="review-title">Your Video Review</h2>
      <p className="muted">Up to 3 minutes. Posting it unlocks the chat and everyone else's reviews.</p>

      {mode === 'idle' && (
        <div className="row">
          {canRecord && <button type="button" className="btn btn-primary" onClick={openCamera}>Record a Review</button>}
          <label className="btn btn-secondary" style={{ margin: 0, color: 'var(--text)' }}>
            Upload a video
            <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" onChange={chooseFile} className="visually-hidden" />
          </label>
        </div>
      )}

      {(mode === 'camera' || mode === 'recording') && (
        <div className="stack">
          <div className="video-frame"><video ref={liveRef} autoPlay muted playsInline /></div>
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
          <div className="video-frame"><video src={clip.url} controls playsInline /></div>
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
