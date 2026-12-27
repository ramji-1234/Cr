'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { api, useToast, useT } from '../../components/ui';
import { playClip, stopSpeaking } from '../../components/voice';
import { dateLang } from '@/lib/i18n/languages';

// The robot's greeting: recordings the owner uploads or records here. Ask TAG plays the one for the time of day
// (or the "any time" one), then reads out the day's plan in its own voice.
const SLOTS = [
  ['morning', 'Good morning', 'Before 12 noon'],
  ['afternoon', 'Good afternoon', '12 noon to 5 PM'],
  ['evening', 'Good evening', 'After 5 PM'],
  ['any', 'Any time', 'Plays when a time of day has no greeting of its own'],
];
const MAX_SECONDS = 30;
const day = d => new Date(d).toLocaleDateString(dateLang('en-IN'), { day: 'numeric', month: 'short' });
const secs = (s, t) => (s ? t('{n} sec', { n: Math.round(s) }) : '');

// How long an audio file is, in seconds (0 if the browser can't tell).
function durationOf(blob) {
  return new Promise(resolve => {
    const a = new Audio();
    const url = URL.createObjectURL(blob);
    a.preload = 'metadata';
    a.onloadedmetadata = () => {
      // Some recordings report Infinity until played to the end; that's fine, the server checks size too.
      const d = Number.isFinite(a.duration) ? a.duration : 0;
      URL.revokeObjectURL(url); resolve(d);
    };
    a.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    a.src = url;
  });
}

export default function GreetingClips() {
  const t = useT();
  const toast = useToast();
  const [clips, setClips] = useState(null);
  const [busy, setBusy] = useState(null); // slot being saved
  const [rec, setRec] = useState(null); // { slot, seconds } while recording
  const [take, setTake] = useState(null); // { slot, blob, url, seconds } a recording waiting to be saved
  const [playing, setPlaying] = useState(null);
  const recorder = useRef(null);
  const timer = useRef(null);
  const elapsed = useRef(0);
  const fileFor = useRef(null);
  const input = useRef(null);

  useEffect(() => { api('/api/company/greetings').then(d => setClips(d.clips)).catch(() => setClips(false)); }, []);
  useEffect(() => () => { clearInterval(timer.current); recorder.current?.stream?.getTracks().forEach(t => t.stop()); stopSpeaking(); }, []);
  if (clips === false) return null;
  const have = slot => clips?.find(c => c.slot === slot);

  async function upload(slot, blob, seconds, name = 'greeting') {
    if (blob.size > 3 * 1024 * 1024) { toast(t('Keep the greeting under 3 MB (about 30 seconds).'), true); return; }
    if (seconds > 60) { toast(t('Keep the greeting under 60 seconds.'), true); return; }
    setBusy(slot);
    try {
      const form = new FormData();
      form.append('slot', slot);
      form.append('file', blob, name);
      if (seconds) form.append('seconds', String(seconds));
      const r = await fetch('/api/company/greetings', { method: 'POST', body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not save the greeting.');
      setClips(d.clips); setTake(null);
      toast(t('Greeting saved. The robot will play it before the day’s plan.'));
    } catch (e) { toast(e.message, true); }
    setBusy(null);
  }

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !fileFor.current) return;
    upload(fileFor.current, file, await durationOf(file), file.name);
  }

  async function startRecording(slot) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast(t('This browser can’t record. Upload an audio file instead.'), true); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { toast(t('Allow the microphone for this site, then try again.'), true); return; }
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) ?? '';
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts = [];
    r.ondataavailable = ev => ev.data.size && parts.push(ev.data);
    r.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      clearInterval(timer.current);
      const blob = new Blob(parts, { type: r.mimeType || type || 'audio/webm' });
      setRec(null);
      setTake({ slot, blob, url: URL.createObjectURL(blob), seconds: elapsed.current });
    };
    recorder.current = r;
    r.start();
    setTake(null);
    setRec({ slot, seconds: 0 });
    const started = Date.now();
    elapsed.current = 0;
    timer.current = setInterval(() => {
      const s = (Date.now() - started) / 1000;
      elapsed.current = s;
      setRec(cur => (cur ? { ...cur, seconds: s } : cur));
      if (s >= MAX_SECONDS) recorder.current?.state === 'recording' && recorder.current.stop();
    }, 200);
  }
  const stopRecording = () => recorder.current?.state === 'recording' && recorder.current.stop();

  async function play(slot, url) {
    setPlaying(slot);
    await playClip(url);
    setPlaying(null);
  }
  async function remove(slot) {
    if (!window.confirm(t('Remove this greeting? The robot will say the greeting in its own voice instead.'))) return;
    setBusy(slot);
    try { const d = await api(`/api/company/greetings?slot=${slot}`, { method: 'DELETE' }); setClips(d.clips); toast(t('Greeting removed')); }
    catch (e) { toast(e.message, true); }
    setBusy(null);
  }

  return (
    <section className="card settings-card wide-card">
      <div className="card-head"><div className="head-ico"><Icon name="mic" /></div><div className="grow"><h2>{t('Robot greeting')}</h2>
        <span className="hint">{t('Record or upload your own “Good morning” and the robot plays it to your team before reading out their day’s plan.')}</span></div></div>
      <div className="card-pad stack">
        {clips === null ? <span className="spinner" style={{ color: 'var(--brand)' }} /> : (
          <ul className="greet-list">
            {SLOTS.map(([slot, title, when]) => {
              const c = have(slot);
              const recording = rec?.slot === slot;
              const pending = take?.slot === slot;
              return (
                <li key={slot} className={'greet-row' + (c ? ' has' : '') + (recording ? ' rec' : '')}>
                  <span className="greet-ico"><Icon name={recording ? 'mic' : c ? 'speaker' : 'mute'} /></span>
                  <span className="grow">
                    <strong>{t(title)}</strong>
                    <small>{recording ? t('Recording… {floor} / {MAXSECONDS} sec', { floor: Math.floor(rec.seconds), MAXSECONDS: MAX_SECONDS })
                      : pending ? t('New recording · {secs} · listen, then save', { secs: secs(take.seconds, t) || t('ready') })
                        : c ? (c.seconds ? secs(c.seconds, t) + ' · ' : '') + t('added {date}', { date: day(c.updatedAt) }) : t(when)}</small>
                  </span>
                  <span className="greet-actions">
                    {recording ? (
                      <button className="btn btn-danger btn-sm" onClick={stopRecording}><span className="rec-dot" />{t('Stop')}</button>
                    ) : pending ? (
                      <>
                        <button className="btn btn-sm" onClick={() => play(slot, take.url)} disabled={playing === slot}><Icon name="speaker" />{t('Listen')}</button>
                        <button className="btn btn-primary btn-sm" disabled={busy === slot} onClick={() => upload(slot, take.blob, take.seconds, 'recording')}>{busy === slot ? t('Saving…') : t('Save')}</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => { URL.revokeObjectURL(take.url); setTake(null); }}>{t('Discard')}</button>
                      </>
                    ) : (
                      <>
                        {c && <button className="btn btn-sm" onClick={() => play(slot, `/api/company/greetings/${slot}?v=${new Date(c.updatedAt).getTime()}`)} disabled={playing === slot}><Icon name="speaker" />{playing === slot ? t('Playing…') : t('Play')}</button>}
                        <button className="btn btn-sm" disabled={Boolean(rec) || busy === slot} onClick={() => startRecording(slot)}><Icon name="mic" />{c ? t('Re-record') : t('Record')}</button>
                        <button className="btn btn-sm" disabled={Boolean(rec) || busy === slot} onClick={() => { fileFor.current = slot; input.current?.click(); }}><Icon name="upload" />{t('Upload')}</button>
                        {c && <button className="icon-btn small" onClick={() => remove(slot)} aria-label={t('Remove the {title} greeting', { title: title.toLowerCase() })} title={t('Remove')}><Icon name="trash" size={14} /></button>}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <input ref={input} type="file" accept="audio/*,.mp3,.m4a,.wav,.webm,.ogg" hidden onChange={pick} />
        <p className="hint" style={{ margin: 0 }}>
          {t.rich('Keep it short, up to {MAXSECONDS} seconds: for example “Good morning team! Let’s make today count.” Then the robot continues with “Rohit, here is your plan for today…” in its voice. Files: MP3, M4A, WAV, WebM or OGG, up to 3 MB. Everyone in your company hears the same greeting. Only use a voice you have the right to use. Want it to sound like a robot? Choose {b} in the robot’s voice settings (its gear icon): greetings then play deep and metallic.', { MAXSECONDS: MAX_SECONDS, b: <b>{t('Deep robot')}</b> })}
        </p>
      </div>
    </section>
  );
}
