'use client';
import { useState } from 'react';
import Icon from '../../components/icons';
import { useT } from '@/app/components/ui';

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
}

// When the company asks for it: a 6-digit code emailed to the customer before the page opens.
export function CodeGate({ token, name, emailHint }) {
  const t = useT();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true); setMsg('');
    try { await post(`/api/portal/${token}/code`, { send: true }); setSent(true); } catch (e) { setMsg(e.message); }
    setBusy(false);
  }
  async function check(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    try { await post(`/api/portal/${token}/code`, { code }); window.location.reload(); } catch (err) { setMsg(err.message); setBusy(false); }
  }
  return (
    <div className="pp-card portal-gate">
      <span className="pp-file-ic"><Icon name="lock" /></span>
      <h1>{t('Hello')}{name ? `, ${name}` : ''}</h1>
      {!sent ? (
        <>
          <p>{t('To keep your details private, we’ll email a 6-digit code to {emailHint}.', { emailHint: emailHint || t('your email') })}</p>
          <button className="pp-btn gold" disabled={busy} onClick={send}>{busy ? t('Sending…') : t('Email me a code')}</button>
        </>
      ) : (
        <form method="post" onSubmit={check} className="portal-gate-form">
          <p>{t('We emailed a code to {emailHint}. It works for 15 minutes.', { emailHint })}</p>
          <input className="input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={9} placeholder="123 456" value={code} onChange={e => setCode(e.target.value)} aria-label={t('6-digit code')} autoFocus required />
          <button className="pp-btn gold" disabled={busy}>{busy ? t('Checking…') : t('Open my page')}</button>
          <button type="button" className="link-btn" onClick={send} disabled={busy}>{t('Send a new code')}</button>
        </form>
      )}
      {msg && <p className="error-text" role="alert">{t.msg(msg)}</p>}
    </div>
  );
}

const TOPICS = ['Payment or receipt', 'Documents', 'Change in my details', 'Service or complaint', 'Something else'];

// "Need help?": becomes a support ticket for the team.
export function SupportForm({ token }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState(TOPICS[0]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [msg, setMsg] = useState('');
  async function send(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    const first = text.trim().split('\n')[0].slice(0, 120);
    try {
      const r = await post(`/api/portal/${token}/support`, { subject: `${topic}${first ? `: ${first}` : ''}`, description: text });
      setDone(t('Request #{number} sent. We’ll get back to you soon.', { number: r.number })); setText(''); setOpen(false);
      setTimeout(() => window.location.reload(), 1500);
    } catch (err) { setMsg(err.message); }
    setBusy(false);
  }
  if (!open) return (
    <div className="row-gap">
      <button className="pp-btn gold" onClick={() => { setOpen(true); setDone(''); }}><Icon name="chat" />{t('Ask for help')}</button>
      {done && <span className="portal-ok" role="status">{done}</span>}
    </div>
  );
  return (
    <form method="post" className="portal-form" onSubmit={send}>
      <label className="label" htmlFor="pt-topic">{t('What is it about?')}</label>
      <select id="pt-topic" className="select" value={topic} onChange={e => setTopic(e.target.value)}>{TOPICS.map(x => <option key={x} value={x}>{t(x)}</option>)}</select>
      <label className="label" htmlFor="pt-text">{t('Tell us more')}</label>
      <textarea id="pt-text" className="textarea" rows={4} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder={t('For example: please send my invoice with our GST number on it')} required minLength={3} />
      {msg && <p className="error-text" role="alert">{t.msg(msg)}</p>}
      <div className="row-gap"><button className="pp-btn gold" disabled={busy}>{busy ? t('Sending…') : t('Send request')}</button><button type="button" className="pp-btn ghost" onClick={() => setOpen(false)}>{t('Cancel')}</button></div>
    </form>
  );
}
