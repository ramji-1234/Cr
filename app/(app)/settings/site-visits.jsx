'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useSession, useToast, useT } from '../../components/ui';
import { setupOf } from '@/lib/industries';
import { REMINDER_HOURS } from '@/lib/realty-kinds';

// Site visit messages (real estate): when the reminder goes out, and which templates to use.
export default function SiteVisitSettings() {
  const t = useT();
  const toast = useToast();
  const { terms } = setupOf(useSession());
  const homes = Boolean(terms.places);
  const [s, setS] = useState(null);
  const [templates, setTemplates] = useState([]);
  useEffect(() => {
    api('/api/company/realty').then(d => setS(d.settings)).catch(() => setS(false));
    api('/api/templates').then(d => setTemplates(d.templates.filter(t => t.channel !== 'sms'))).catch(() => {});
  }, []);
  if (!s) return null;
  async function save(change) {
    try { const d = await api('/api/company/realty', { method: 'PATCH', body: change }); setS(d.settings); toast(t('Saved')); } catch (e) { toast(e.message, true); }
  }
  const pick = (key, label) => (
    <div className="field"><label className="label" htmlFor={'rt-' + key}>{t(label)}</label>
      <select id={'rt-' + key} className="select" value={s[key] ?? ''} onChange={e => save({ [key]: e.target.value || null })}>
        <option value="">{t('TAG CRM’s standard message')}</option>
        {templates.map(x => <option key={x.id} value={x.id}>{x.channel === 'whatsapp' ? 'WhatsApp' : t('Email')}: {x.name}</option>)}
      </select></div>
  );
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div><h2>{t('{Meeting} messages', { Meeting: t(terms.Meeting) })}</h2>
        <span className="hint">{t('The {person}’s confirmation and reminder, and the reminder to whoever {x}.', { person: t(terms.person), x: homes ? t('shows the site') : t('takes the {meeting}', { meeting: t(terms.meeting) }) })}</span></div></div>
      <div className="card-pad stack">
        <div className="field"><label className="label" htmlFor="rt-hours">{t('Send the reminder')}</label>
          <select id="rt-hours" className="select" style={{ maxWidth: 240 }} value={s.reminderHours} onChange={e => save({ reminderHours: Number(e.target.value) })}>
            {REMINDER_HOURS.map(([h, l]) => <option key={h} value={h}>{t(l)}</option>)}
          </select></div>
        {pick('confirmTemplateId', 'Confirmation message')}
        {pick('reminderTemplateId', 'Reminder message')}
        <p className="hint" style={{ margin: 0 }}>{t.rich('In your own templates use {x}', { x: <code>{'{visit_time}'}</code> })}{homes && <>, {t.rich('{x} and {x2}', { x: <code>{'{visit_project}'}</code>, x2: <code>{'{visit_pickup}'}</code> })}</>} {t('as well as the usual ones. Reminders go out by themselves on WhatsApp only with WhatsApp Business connected and a Meta-approved template; otherwise by email if the {person} has one, and your team gets a phone notification to send it.', { person: t(terms.person) })}</p>
      </div>
    </section>
  );
}
