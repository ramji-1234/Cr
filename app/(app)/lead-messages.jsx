'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../components/icons';
import { Modal, api, relativeTime, useSession, useToast, useT } from '../components/ui';
import { CHANNELS, fillTemplate } from '@/lib/placeholders';
import { contactWarning } from '@/lib/security-rules';
import { dateLang } from '@/lib/i18n/languages';
import { isAbroad } from '@/lib/countries';

const fullTime = iso => new Date(iso).toLocaleString(dateLang(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STATUS_TEXT = { sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed', logged: 'Test only (not sent)', manual: 'Sent from your WhatsApp', received: 'Received' };

// Loaded once per page: which channels work, the templates and the drips.
let cache = null;
export function forgetMessaging() { cache = null; }
export function useMessaging() {
  const [data, setData] = useState(null);
  useEffect(() => {
    cache ??= Promise.all([api('/api/channels'), api('/api/templates'), api('/api/sequences')])
      .then(([c, t, s]) => ({ status: c.status, templates: t.templates, sequences: s.sequences }))
      .catch(e => { cache = null; throw e; });
    cache.then(setData).catch(() => setData({ status: {}, templates: [], sequences: [] }));
  }, []);
  return data;
}

// The lead screen's messages: send by WhatsApp / email / SMS, the conversation both ways, cloud calls and drips.
export default function LeadMessages({ lead, canWork }) {
  const t = useT();
  const toast = useToast();
  const m = useMessaging();
  const [timeline, setTimeline] = useState(null);
  const [compose, setCompose] = useState(null); // channel
  const [dripPick, setDripPick] = useState(false);

  const load = useCallback(() => api(`/api/leads/${lead.id}/messages`).then(setTimeline).catch(() => setTimeline({ messages: [], calls: [], drips: [] })), [lead.id]);
  useEffect(() => { load(); }, [load]);

  const items = useMemo(() => {
    if (!timeline) return [];
    return [...timeline.messages.map(x => ({ ...x, type: 'message' })), ...timeline.calls.map(x => ({ ...x, type: 'call' }))]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [timeline]);
  const running = timeline?.drips.filter(d => d.status === 'active') ?? [];

  async function stopDrip(d) {
    try { await api(`/api/leads/${lead.id}/sequences?sequenceId=${d.sequenceId}`, { method: 'DELETE' }); toast(t('Stopped “{name}”', { name: d.name })); load(); }
    catch (e) { toast(e.message, true); }
  }

  return (
    <div className="section">
      <div className="section-title"><Icon name="chat" size={14} />{t('Messages')}</div>
      <div className="msg-actions">
        {Object.entries(CHANNELS).map(([id, c]) => (
          <button key={id} className="btn btn-sm" disabled={!canWork || (id === 'email' && !lead.email)} title={id === 'email' && !lead.email ? t('This lead has no email address') : ''}
            onClick={() => setCompose(id)}><Icon name={c.icon} />{t(c.label)}</button>
        ))}
        {m?.sequences?.some(s => s.enabled) && <button className="btn btn-sm" disabled={!canWork} onClick={() => setDripPick(true)}><Icon name="bolt" />{t('Start drip')}</button>}
      </div>
      {running.length > 0 && (
        <ul className="drip-list">
          {running.map(d => (
            <li key={d.sequenceId}><Icon name="bolt" size={14} /><span className="grow">{t.rich('{name} · message {min} of {steps}', { name: <strong>{d.name}</strong>, min: Math.min(d.step + 1, d.steps), steps: d.steps })}{d.nextAt ? `, ${t('next {time}', { time: relativeTime(d.nextAt) })}` : ''}</span>
              {canWork && <button className="link-btn" onClick={() => stopDrip(d)}>{t('Stop')}</button>}</li>
          ))}
        </ul>
      )}
      {timeline === null ? <span className="spinner" style={{ color: 'var(--muted)' }} /> : items.length === 0
        ? <p className="hint">{t('No messages yet. Send a WhatsApp, email or SMS from a template above.')}</p>
        : (
          <ul className="msg-thread">
            {items.slice(0, 40).map(x => x.type === 'call' ? (
              <li key={'c' + x.id} className="msg call">
                <div className="msg-meta"><Icon name="phone" size={12} />{t('Cloud call · {status}{x} · {time}', { status: t(x.status), x: x.durationSec ? ` · ${Math.floor(x.durationSec / 60)}m ${x.durationSec % 60}s` : '', time: fullTime(x.createdAt) })}{x.by ? ` · ${x.by}` : ''}</div>
                {x.hasRecording && <audio controls preload="none" src={`/api/calls/${x.id}/recording`} />}
              </li>
            ) : (
              <li key={x.id} className={'msg ' + x.direction + (x.status === 'failed' ? ' failed' : '')}>
                <div className="msg-meta">
                  <Icon name={CHANNELS[x.channel]?.icon ?? 'chat'} size={12} />{t(CHANNELS[x.channel]?.label)}
                  {' · '}{fullTime(x.createdAt)}
                  {x.direction === 'out' && <> · {x.automation ? t('Automation: {automation}', { automation: x.automation }) : x.by ?? t('Drip')}</>}
                </div>
                {x.subject && <strong className="msg-subject">{x.subject}</strong>}
                <p>{x.body}</p>
                {x.direction === 'out' && <small className={'msg-status ' + x.status}>{t(STATUS_TEXT[x.status] ?? x.status)}{x.error ? `: ${t.msg(x.error)}` : ''}</small>}
              </li>
            ))}
          </ul>
        )}
      {compose && m && <Composer lead={lead} channel={compose} m={m} onClose={() => setCompose(null)} onSent={() => { setCompose(null); load(); }} />}
      {dripPick && m && <DripPicker lead={lead} sequences={m.sequences.filter(s => s.enabled)} onClose={() => setDripPick(false)} onStarted={() => { setDripPick(false); load(); }} />}
    </div>
  );
}

function Composer({ lead, channel, m, onClose, onSent }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const templates = m.templates.filter(t => t.channel === channel);
  const abroad = isAbroad(user.country); // no DLT there: an SMS can be typed like an email
  const connected = channel === 'whatsapp' ? m.status.whatsapp : channel === 'email' ? m.status.email : m.status.sms;
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const template = templates.find(t => t.id === templateId) ?? null;
  const [body, setBody] = useState(template?.body ?? '');
  const [subject, setSubject] = useState(template?.subject ?? '');
  const [busy, setBusy] = useState(false);
  const warning = contactWarning(lead, channel);
  const [asked, setAsked] = useState(false); // DND or opted out: they asked for this message
  const blocked = Boolean(warning) && !asked;
  const vars = { lead, agent: { name: user.name, phone: user.phone }, company: user.companyName };
  // An approved WhatsApp template or a DLT SMS must go exactly as approved; only its placeholders change.
  const locked = Boolean(template && ((channel === 'whatsapp' && template.waName && connected) || (channel === 'sms' && !abroad)));

  function pick(id) {
    setTemplateId(id);
    const t = templates.find(x => x.id === id);
    setBody(t?.body ?? ''); setSubject(t?.subject ?? '');
  }

  async function send(manual = false) {
    setBusy(true);
    // Open the WhatsApp window right away (before awaiting), or the browser may block it as a pop-up.
    const win = manual ? window.open('', '_blank') : null;
    try {
      const r = await api(`/api/leads/${lead.id}/messages`, { method: 'POST', body: {
        channel, templateId: templateId || undefined, manual, confirmed: asked || undefined,
        ...(locked ? {} : { body, ...(channel === 'email' ? { subject } : {}) }),
      } });
      if (manual && r.link) { if (win) win.location = r.link; else window.open(r.link, '_blank'); }
      toast(r.message.status === 'logged' ? t('Not connected yet, so it was only written to the server log') : manual ? t('Opening WhatsApp…') : t('Sent'));
      onSent();
    } catch (e) { win?.close(); toast(e.message, true); setBusy(false); }
  }

  const preview = fillTemplate(body, vars);
  return (
    <Modal title={t('{label} to {name}', { label: t(CHANNELS[channel].label), name: lead.name })} onClose={busy ? undefined : onClose} wide>
      {warning && <div className="notice danger" style={{ marginBottom: 12 }}><Icon name="alert" /><div className="grow">{t.msg(warning)}
        <label className="check-row" style={{ marginTop: 8 }}><input type="checkbox" checked={asked} onChange={e => setAsked(e.target.checked)} /><span>{t('They asked me to send this')}</span></label></div></div>}
      {channel === 'whatsapp' && !connected && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">{t.rich('WhatsApp Business isn’t connected, so this opens {b} with the message ready. Tap send there. It’s recorded here either way.', { b: <b>{t('your own WhatsApp')}</b> })}</div></div>}
      {channel === 'sms' && !connected && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">{t('SMS isn’t connected yet. On this test server the message is only written to the log.')}</div></div>}
      {channel === 'email' && m.status.emailTest && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">{t('Email isn’t connected yet. On this test server the email is only written to the log.')}</div></div>}
      <div className="form-grid">
        <div className="full field"><label className="label" htmlFor="cm-t">{t('Template')}</label>
          <select id="cm-t" className="select" value={templateId} onChange={e => pick(e.target.value)}>
            {(channel !== 'sms' || abroad) && <option value="">{t('Write my own')}</option>}
            {templates.map(item => <option key={item.id} value={item.id}>{item.name}{item.waName ? ' ' + t('(approved by Meta)') : ''}</option>)}
          </select>
          {channel === 'sms' && !abroad && !templates.length && <small className="hint bad">{t('SMS in India needs a DLT-approved template. Ask an admin to add one under Templates.')}</small>}</div>
        {channel === 'email' && <div className="full field"><label className="label" htmlFor="cm-s">{t('Subject')}</label>
          <input id="cm-s" className="input" value={subject} maxLength={200} disabled={locked} onChange={e => setSubject(e.target.value)} /></div>}
        <div className="full field"><label className="label" htmlFor="cm-b">{t('Message')}</label>
          <textarea id="cm-b" className="textarea" rows={5} value={body} maxLength={4000} disabled={locked} onChange={e => setBody(e.target.value)} placeholder={t('Hi {first_name}, …')} />
          {locked && <small className="hint">{t('Approved templates go exactly as approved. Placeholders are filled in for this lead.')}</small>}</div>
        {body && <div className="full field"><span className="label">{t('What {name} will see', { name: lead.name.split(' ')[0] })}</span><div className="msg-preview">{channel === 'email' && <strong>{fillTemplate(subject, vars)}</strong>}{preview}</div></div>}
        {channel === 'whatsapp' && connected && !template?.waName && <p className="full hint" style={{ margin: 0 }}>{t('WhatsApp allows typed messages only within 24 hours of the lead’s last reply. Otherwise use a template approved by Meta.')}</p>}
      </div>
      <div className="row">
        <button className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
        {channel === 'whatsapp' && <button className={connected ? 'btn' : 'btn btn-wa'} disabled={busy || blocked || !body.trim()} onClick={() => send(true)}><Icon name="whatsapp" />{connected ? t('Send from my WhatsApp') : t('Open WhatsApp')}</button>}
        {(channel !== 'whatsapp' || connected) && <button className="btn btn-primary" disabled={busy || blocked || (!body.trim() && !template) || (channel === 'sms' && !abroad && !template)} onClick={() => send(false)}>{busy ? <span className="spinner" /> : <Icon name="arrow" />}{t('Send now')}</button>}
      </div>
    </Modal>
  );
}

function DripPicker({ lead, sequences, onClose, onStarted }) {
  const t = useT();
  const toast = useToast();
  const [id, setId] = useState(sequences[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try { const r = await api(`/api/leads/${lead.id}/sequences`, { method: 'POST', body: { sequenceId: id } }); toast(t('Started “{name}”', { name: r.name })); onStarted(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }
  const seq = sequences.find(s => s.id === id);
  return (
    <Modal title={t('Start a drip for {name}', { name: lead.name })} onClose={onClose}>
      <label className="label" htmlFor="dp">{t('Sequence')}</label>
      <select id="dp" className="select" value={id} onChange={e => setId(e.target.value)}>{sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {seq && <p className="hint">{t(seq.steps.length === 1 ? '{n} message, on day {days}. It stops by itself if the lead replies or changes stage.' : '{n} messages, on days {days}. It stops by itself if the lead replies or changes stage.', { n: seq.steps.length, days: seq.steps.map(s => s.day).join(', ') })}</p>}
      <div className="row"><button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy || !id} onClick={start}><Icon name="bolt" />{t('Start drip')}</button></div>
    </Modal>
  );
}
