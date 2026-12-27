'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useToast, useT } from '../../components/ui';
import { dateLang } from '@/lib/i18n/languages';

const hourText = h => new Date(2000, 0, 1, h).toLocaleTimeString(dateLang(), { hour: 'numeric' });

// Daily or weekly email to owners and admins with yesterday's (or last week's) numbers.
export default function EmailSummary() {
  const t = useT();
  const toast = useToast();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { api('/api/company/summary').then(setS).catch(() => setS(false)); }, []);
  if (!s) return null;

  async function save(next) {
    setBusy('save');
    try { await api('/api/company/summary', { method: 'PUT', body: next }); setS(x => ({ ...x, ...next })); toast(next.mode === 'off' ? t('Email summary off') : t('Saved')); }
    catch (e) { toast(e.message, true); }
    setBusy('');
  }
  async function sendNow() {
    setBusy('send');
    try { const r = await api('/api/company/summary/send', { method: 'POST', body: { mode: s.mode === 'weekly' ? 'weekly' : 'daily' } }); toast(r.sent ? t('Sent to {to}', { to: r.to }) : t('Email isn’t set up, so it was written to the server log')); }
    catch (e) { toast(e.message, true); }
    setBusy('');
  }

  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="mail" /></div><div><h2>{t('Email summary')}</h2>
        <span className="hint">{t('Owners and admins get calls, new leads, deals won and what’s overdue, by email.')}</span></div></div>
      <div className="card-pad stack">
        <div className="segmented" role="radiogroup" aria-label={t('How often')}>
          {[['off', 'Off'], ['daily', 'Every morning'], ['weekly', 'Mondays']].map(([id, l]) => (
            <button key={id} role="radio" aria-checked={s.mode === id} className={s.mode === id ? 'on' : ''} disabled={!!busy} onClick={() => save({ mode: id, hour: s.hour })}>{t(l)}</button>
          ))}
        </div>
        {s.mode !== 'off' && (
          <div className="field"><label className="label" htmlFor="sum-hour">{t('Send at')}</label>
            <select id="sum-hour" className="select" style={{ maxWidth: 200 }} value={s.hour} disabled={!!busy} onChange={e => save({ mode: s.mode, hour: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourText(h)}</option>)}
            </select>
            <small className="hint">{t(s.mode === 'daily' ? 'In your company’s time zone. Covers yesterday.' : 'In your company’s time zone. Covers the last 7 days.')}</small></div>
        )}
        <div><button className="btn" disabled={!!busy} onClick={sendNow}><Icon name="mail" />{busy === 'send' ? t('Sending…') : t('Send me one now')}</button></div>
      </div>
    </section>
  );
}
