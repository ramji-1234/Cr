'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '../components/icons';
import { Empty, api, useSession, useToast, useT } from '../components/ui';
import { dateLang } from '@/lib/i18n/languages';

// Say it instead of typing it: a note in your own voice, on a lead or just for yourself, to listen to at any time.
// This records only the person who presses the button. It is not a recording of the phone call.

const MAX_SECONDS = 300; // as in lib/voice-notes.js
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const when = iso => new Date(iso).toLocaleString(dateLang(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const CHANGED = 'tag:voice';

async function keep(blob, seconds, leadId) {
  const form = new FormData();
  form.append('file', blob, 'note');
  form.append('seconds', String(seconds));
  if (leadId) form.append('leadId', leadId);
  const r = await fetch('/api/voice-notes', { method: 'POST', body: form });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'This recording can’t be saved. Please try again.');
  window.dispatchEvent(new Event(CHANGED));
}

export function VoiceRecorder({ leadId = null, disabled = false, big = false }) {
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState('idle'); // 'idle' · 'asking' · 'on' · 'saving' · 'failed' (kept here, to try again)
  const [seconds, setSeconds] = useState(0);
  const now = useRef(null); // { recorder, stream, start, drop }
  const failed = useRef(null);
  const here = useRef(true);

  async function save(blob, length) {
    if (here.current) setState('saving');
    try {
      await keep(blob, length, leadId);
      failed.current = null;
      toast(t('Voice note saved. You can listen to it any time.'));
      if (here.current) setState('idle');
    } catch (e) {
      toast(t.msg(e.message), true);
      failed.current = [blob, length];
      if (here.current) setState('failed');
    }
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast(t('This browser can’t record. Try Chrome or Safari.'), true); return; }
    setState('asking');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) {
      setState('idle');
      toast(t(e?.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone is blocked. Allow it for this site in your browser settings, then try again.'), true);
      return;
    }
    const free = () => stream.getTracks().forEach(x => x.stop());
    if (!here.current) { free(); return; }
    // MP4 first: it plays on every phone. Chrome on some devices only makes WebM.
    const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m));
    let recorder;
    try { recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48000 }); }
    catch { free(); setState('idle'); toast(t('This browser can’t record. Try Chrome or Safari.'), true); return; }
    const parts = [], run = { recorder, start: Date.now(), drop: false };
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    // Also when the phone itself stops it, for example because a call comes in: what was said until then is kept.
    recorder.onstop = () => {
      free(); now.current = null;
      const length = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - run.start) / 1000)));
      if (run.drop || !parts.length) { if (here.current) setState('idle'); return; }
      save(new Blob(parts, { type: recorder.mimeType }), length);
    };
    now.current = run;
    recorder.start();
    setSeconds(0); setState('on');
  }
  const stop = drop => { const r = now.current; if (r) { r.drop = drop; if (r.recorder.state !== 'inactive') r.recorder.stop(); } };

  useEffect(() => {
    if (state !== 'on') return;
    const timer = setInterval(() => { const s = (Date.now() - now.current?.start) / 1000 || 0; setSeconds(s); if (s >= MAX_SECONDS) stop(false); }, 250);
    return () => clearInterval(timer);
  }, [state]);
  // Closing the window or going to the next lead ends the recording and keeps it.
  useEffect(() => { here.current = true; return () => { here.current = false; stop(false); }; }, []);

  if (state === 'on') return (
    <div className="voice-rec on" role="status">
      <span className="rec-dot" aria-hidden="true" /><strong>{t('Recording…')}</strong><span className="num">{clock(seconds)}</span><span className="grow" />
      <button type="button" className="btn" onClick={() => stop(true)}>{t('Cancel')}</button>
      <button type="button" className="btn btn-primary" onClick={() => stop(false)}><Icon name="check" />{t('Stop and save')}</button>
    </div>
  );
  if (state === 'failed') return (
    <div className="voice-rec"><span className="grow">{t('Your voice note is not saved yet.')}</span>
      <button type="button" className="btn" onClick={() => { failed.current = null; setState('idle'); }}>{t('Delete')}</button>
      <button type="button" className="btn btn-primary" onClick={() => save(...failed.current)}>{t('Try again')}</button></div>
  );
  return (
    <button type="button" className={'btn voice-btn' + (big ? ' btn-lg btn-primary' : '')} disabled={disabled || state !== 'idle'} onClick={start}>
      {state === 'idle' ? <Icon name="mic" /> : <span className="spinner" />}{state === 'saving' ? t('Saving…') : t('Record voice note')}
    </button>
  );
}

let playing = null; // one at a time

function VoiceNote({ note, showLead, onDelete }) {
  const t = useT();
  const toast = useToast();
  const audio = useRef(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [sure, setSure] = useState(false);
  useEffect(() => () => { audio.current?.pause(); }, []);
  function toggle() {
    const a = audio.current;
    if (!a.paused) { a.pause(); return; }
    if (playing && playing !== a) playing.pause();
    playing = a;
    a.play().catch(e => { if (e?.name !== 'AbortError') toast(t('This phone can’t play this recording. Try another browser.'), true); });
  }
  return (
    <li className="voice-note">
      <button type="button" className="reach-btn reach-call" onClick={toggle} aria-label={on ? t('Stop') : t('Listen')}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{on ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}</svg>
      </button>
      <span className="grow">
        <strong>{showLead ? (note.leadId ? <Link href={`/?lead=${note.leadId}`}>{note.leadName}</Link> : t('My own note')) : when(note.createdAt)}</strong>
        <span className="voice-line" aria-hidden="true"><i style={{ width: `${Math.min(100, (at / note.seconds) * 100)}%` }} /></span>
        <small>{clock(on || at ? Math.min(at, note.seconds) : note.seconds)}{on || at ? ` / ${clock(note.seconds)}` : ''}{showLead ? ` · ${when(note.createdAt)}` : ''}{note.by && !note.mine ? ` · ${note.by}` : ''}</small>
      </span>
      {note.canDelete && (sure
        ? <span className="row-gap"><button type="button" className="btn btn-sm" onClick={() => setSure(false)}>{t('Cancel')}</button><button type="button" className="btn btn-sm btn-danger" onClick={() => onDelete(note)}>{t('Delete')}</button></span>
        : <button type="button" className="icon-btn dark" onClick={() => setSure(true)} aria-label={t('Delete voice note')} title={t('Delete voice note')}><Icon name="trash" size={16} /></button>)}
      <audio ref={audio} src={`/api/voice-notes/${note.id}`} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onTimeUpdate={e => setAt(e.currentTarget.currentTime)} onEnded={() => { setOn(false); setAt(0); }} />
    </li>
  );
}

function useNotes(leadId) {
  const toast = useToast();
  const t = useT();
  const [notes, setNotes] = useState(null);
  const load = useCallback(() => api('/api/voice-notes' + (leadId ? `?lead=${leadId}` : '')).then(d => setNotes(d.notes)).catch(() => setNotes(n => n ?? [])), [leadId]);
  useEffect(() => { load(); window.addEventListener(CHANGED, load); return () => window.removeEventListener(CHANGED, load); }, [load]);
  const remove = useCallback(async note => {
    try { await api(`/api/voice-notes/${note.id}`, { method: 'DELETE' }); setNotes(ns => ns.filter(n => n.id !== note.id)); toast(t('Voice note deleted')); }
    catch (e) { toast(t.msg(e.message), true); }
  }, [toast, t]);
  return [notes, remove];
}

// On a lead, under the typed notes.
export function LeadVoice({ lead, canWork }) {
  const t = useT();
  const [notes, remove] = useNotes(lead.id);
  return (
    <div className="section">
      <div className="section-title"><Icon name="mic" size={14} />{t('Voice notes')}{notes?.length > 0 && ` (${notes.length})`}</div>
      <VoiceRecorder leadId={lead.id} disabled={!canWork} />
      {notes?.length > 0 ? <ul className="voice-list">{notes.map(n => <VoiceNote key={n.id} note={n} onDelete={remove} />)}</ul>
        : <p className="hint">{t('Say what happened on the call instead of typing it. Listen to it any time.')}</p>}
    </div>
  );
}

// The page: everything you can listen to, and a place for notes that belong to no lead.
export default function VoicePage() {
  const t = useT();
  const user = useSession();
  const [notes, remove] = useNotes(null);
  return (
    <>
      <div className="page-head">
        <div><div className="eyebrow">{t('Calling')}</div><h1>{t('Voice notes')}</h1><p>{t('Record a thought or a reminder in your own voice. Notes you record here are only for you.')}</p></div>
        <VoiceRecorder big disabled={!user.access.active} />
      </div>
      <div className="card card-pad">
        {notes === null ? <span className="spinner" style={{ color: 'var(--brand)' }} />
          : notes.length === 0 ? <Empty icon="mic" title={t('No voice notes yet')}>{t('Press “Record voice note” here, or after a call.')}</Empty>
            : <ul className="voice-list">{notes.map(n => <VoiceNote key={n.id} note={n} showLead onDelete={remove} />)}</ul>}
      </div>
    </>
  );
}
