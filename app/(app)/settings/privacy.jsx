'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { api, useSession, useToast, useT } from '../../components/ui';
import { isAbroad } from '@/lib/countries';
import { RETENTION_ACTIONS, RETENTION_MONTHS } from '@/lib/security-rules';
import { countText } from '@/lib/countries';

// Privacy and DND (India's DPDP Act 2023 and TRAI's Do Not Disturb rules). Owners and admins.
export default function PrivacySettings() {
  const t = useT();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/company/privacy').then(x => { setD(x); setNotice(x.privacy.notice); }).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  if (!d) return null;
  const p = d.privacy;
  async function save(change) {
    try { await api('/api/company/privacy', { method: 'PATCH', body: change }); toast(t('Saved')); load(); } catch (e) { toast(e.message, true); }
  }
  async function runNow() {
    if (!window.confirm(t(p.retentionAction === 'delete' ? d.due === 1 ? 'Delete {due} old lost lead now? This can’t be undone.' : 'Delete {due} old lost leads now? This can’t be undone.' : d.due === 1 ? 'Remove the personal details of {due} old lost lead now? This can’t be undone.' : 'Remove the personal details of {due} old lost leads now? This can’t be undone.', { due: d.due }))) return;
    setBusy(true);
    try { const r = await api('/api/company/privacy', { method: 'POST', body: { action: 'retention' } }); toast(t(r.done === 1 ? '{done} lead done' : '{done} leads done', { done: r.done })); load(); }
    catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  const c = d.counts;
  return (
    <section className="card settings-card wide-card">
      <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div><h2>{t('Privacy and DND')}</h2>
        <span className="hint">{t('India’s data law (DPDP Act 2023) and the Do Not Disturb rules. Settings for your whole company.')}</span></div></div>
      <div className="card-pad stack">
        <div className="privacy-stats">
          <div><b>{c.given}</b><small>{t('agreed to be contacted')}</small></div>
          <div><b>{c.unknown}</b><small>{t('consent not recorded')}</small></div>
          <div><b>{c.withdrawn}</b><small>{t('asked us to stop')}</small></div>
          <div><b>{c.dnd}</b><small>{t('on DND')}</small></div>
        </div>

        <h3 className="sub-head">{t('Consent notice on your enquiry form')}</h3>
        <div className="field">
          <textarea className="textarea" rows={3} maxLength={600} value={notice} onChange={e => setNotice(e.target.value)} aria-label={t('Consent notice')} />
          <small className="hint">{t.rich('People must tick this before they can send your website form. {x} becomes your company name. Leads who tick it are saved as “agreed”, with the date. Facebook and Google lead forms have their own notice, so those leads are saved as agreed too.', { x: <code>{'{company}'}</code> })}</small>
        </div>
        <div className="row-gap">
          <button className="btn btn-sm btn-primary" disabled={notice.trim() === p.notice} onClick={() => save({ notice })}>{t('Save notice')}</button>
          <button className="btn btn-sm btn-ghost" onClick={() => { setNotice(p.defaultNotice); save({ notice: '' }); }}>{t('Use the standard notice')}</button>
        </div>

        <h3 className="sub-head">{t('Old lost leads')}</h3>
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="pv-act">{t('What to do with them')}</label>
            <select id="pv-act" className="select" value={p.retentionAction} onChange={e => save({ retentionAction: e.target.value })}>
              {RETENTION_ACTIONS.map(a => <option key={a.id} value={a.id}>{t(a.label)}</option>)}
            </select></div>
          <div className="field"><label className="label" htmlFor="pv-mo">{t('After no activity for')}</label>
            <select id="pv-mo" className="select" value={p.retentionMonths} disabled={p.retentionAction === 'off'} onChange={e => save({ retentionMonths: Number(e.target.value) })}>
              {RETENTION_MONTHS.map(m => <option key={m} value={m}>{t('{m} months', { m: t(m) })}</option>)}
            </select></div>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          {t('Only leads in a “lost” or “wrong number” stage, with no deal or booking, are touched. Runs every night.')}
          {p.retentionAction === 'anonymise' && ' ' + t('Name, number, email, details and call notes are removed; the lead still counts in reports.')}
          {p.retentionAction !== 'off' && <> {t.rich(d.due === 1 ? '{due} lead is due now.' : '{due} leads are due now.', { due: <b>{d.due}</b> })}</>}
          {c.removed > 0 && <> {t('{removed} removed so far.', { removed: c.removed })}</>}
        </p>
        {p.retentionAction !== 'off' && d.due > 0 && <div><button className="btn btn-sm" disabled={busy} onClick={runNow}><Icon name="trash" />{t('Do it now')}</button></div>}

        <h3 className="sub-head">{t('DND scrub list')}</h3>
        <DndList onChange={load} />

        <h3 className="sub-head">{t('When someone asks about their data')}</h3>
        <p className="hint" style={{ margin: 0 }}>
          {t.rich('Open their lead and use {b}: {b2} gives you a file to send them; {b3} deletes them. Deals, bookings and receipts are kept because tax law requires it. Every download, erase and consent change is in the activity log (Team → Activity).', { b: <b>{t('Consent and privacy')}</b>, b2: <b>{t('Download their data')}</b>, b3: <b>{t('Erase')}</b> })}
        </p>
      </div>
    </section>
  );
}

// Upload numbers registered on the national Do Not Call list (NCPR) or people who asked not to be called.
function DndList({ onChange }) {
  const t = useT();
  const toast = useToast();
  const [d, setD] = useState(null);
  const user = useSession();
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef();
  const load = () => api('/api/company/dnd').then(setD).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  if (!d) return null;

  async function send(text, replace = false) {
    // Any run of 10+ digits (with spaces, dashes or +91) is a number.
    // Several numbers run together on one line ("9876543210 9123456789") are split back into 10-digit numbers.
    // Outside India: "(415) 555-0132" too, and "415,5550132" as the US register writes it. The server reads them by country.
    const numbers = isAbroad(user.country) ? String(text).replace(/^(\d{3}),(\d{7})\b/gm, '$1$2').match(/\+?\(?\d[\d ().\t-]{7,}\d/g) ?? [] : (String(text).match(/\+?\d[\d \t-]{8,}\d/g) ?? []).map(n => n.replace(/\D/g, ''))
      .flatMap(n => (n.length > 15 && n.length % 10 === 0 ? n.match(/\d{10}/g) : [n])).filter(n => n.length >= 10);
    if (!numbers.length) { toast(t('No phone numbers found. Each needs at least 10 digits.'), true); return; }
    setBusy(true);
    try {
      const r = await api('/api/company/dnd', { method: 'POST', body: { numbers, replace } });
      toast(t(r.added === 1 ? r.marked === 1 ? '{added} number on the list. {marked} lead marked DND.' : '{added} number on the list. {marked} leads marked DND.' : r.marked === 1 ? '{added} numbers on the list. {marked} lead marked DND.' : '{added} numbers on the list. {marked} leads marked DND.', { added: r.added, marked: r.marked }));
      setPaste(''); load(); onChange();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 20e6) { toast(t('That file is too big (20 MB at most).'), true); return; }
    if (!/\.(csv|txt)$/i.test(f.name)) { toast(t('Use a .csv or .txt file. In Excel: File → Save As → CSV.'), true); return; }
    send(await f.text());
  }
  async function clear() {
    if (!window.confirm(t('Empty the DND list? Leads marked DND only because of the list will no longer be DND. Leads marked by hand stay DND.'))) return;
    try { const r = await api('/api/company/dnd', { method: 'DELETE' }); toast(t(r.freed === 1 ? 'List emptied. {freed} lead no longer DND.' : 'List emptied. {freed} leads no longer DND.', { freed: r.freed })); load(); onChange(); }
    catch (e) { toast(e.message, true); }
  }
  return (
    <>
      <p className="hint" style={{ margin: 0 }}>
        {d.numbers ? <>{t.rich(d.numbers === 1 ? '{numbers} number on your list.' : '{numbers} numbers on your list.', { numbers: <b>{countText(d.numbers)}</b> })} </> : t('Your list is empty.') + ' '}
        {t('Leads with these numbers are marked DND now and whenever they arrive later. Your team sees a warning before calling or messaging them, and automatic messages to them are not sent.')}
      </p>
      <textarea className="textarea" rows={2} value={paste} onChange={e => setPaste(e.target.value)} placeholder={t('Paste numbers here, any format, one or many per line')} aria-label={t('Numbers to add')} />
      <div className="row-gap">
        <button className="btn btn-sm btn-primary" disabled={busy || !paste.trim()} onClick={() => send(paste)}><Icon name="plus" />{t('Add these')}</button>
        <button className="btn btn-sm" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" />{t('Upload a file (.csv or .txt)')}</button>
        <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={pick} />
        {d.numbers > 0 && <button className="btn btn-sm btn-ghost danger-text" disabled={busy} onClick={clear}>{t('Empty the list')}</button>}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t('Telecom rules say businesses must not make sales calls to numbers on the national DND register (NCPR). Telecom providers and some telemarketing services can check a list against it for you; upload the DND numbers they give back here.')}</p>
    </>
  );
}
