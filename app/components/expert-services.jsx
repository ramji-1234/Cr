'use client';
import { useState } from 'react';
import Icon from './icons';
import { Modal, api, useT } from './ui';
import { EXPERT_TIMES, PLAN_NAMES, SERVICES, SUPPORT_EMAIL, cash, pricesIn } from '@/lib/plans';
import { countryOf, isAbroad } from '@/lib/countries';

const rupees = n => '₹' + n.toLocaleString('en-IN');
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };

// Books a call with our expert (POST /api/expert, which emails us). `service`: what they pressed. `person`: signed-in details.
// country: where they are. ask: { value, label } a plan they want to buy from outside India, where we set up the payment with them.
export function ExpertForm({ service, company = '', person, country = 'IN', ask, onClose }) {
  const abroad = isAbroad(country);
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const from = new Date(Date.now() + 864e5), to = new Date(Date.now() + 60 * 864e5);

  async function send(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setError('');
    try { await api('/api/expert', { method: 'POST', body: { ...f, company, ...(abroad && { country, zone: deviceZone() }) } }); setDone(true); }
    catch (x) { setError(x.message); }
    setBusy(false);
  }

  if (done) return (
    <Modal title={t('Request sent')} onClose={onClose}>
      <p className="hint">{t(ask ? 'Thank you. We’ll contact you to set up your payment and start your plan.' : 'Thank you. Our expert will call you to confirm the time.')}</p>
      <div className="row"><button className="btn btn-primary" onClick={onClose}>{t('Done')}</button></div>
    </Modal>
  );
  return (
    <Modal title={ask ? ask.label : t('Schedule an appointment')} onClose={() => { if (!busy) onClose(); }}>
      <p className="hint">{t(ask ? 'We set up payments outside India together with you. Tell us when to call, and nothing is charged now.' : 'Tell our expert what you need. We’ll call you to confirm the time and price.')}</p>
      <form onSubmit={send} style={{ marginTop: 14 }}>
        <div className="field-grid">
          <div className="field" style={{ gridColumn: '1 / -1' }}><label className="label" htmlFor="ex-service">{t('What do you need?')}</label>
            <select id="ex-service" className="select" name="service" defaultValue={ask?.value ?? service}>
              {ask && <option value={ask.value}>{ask.label}</option>}
              {[`${PLAN_NAMES.business} plan`, ...SERVICES.map(s => s.name)].map(s => <option key={s} value={s}>{s === `${PLAN_NAMES.business} plan` ? t('{name} plan', { name: PLAN_NAMES.business }) : t(s)}</option>)}
            </select></div>
          <div className="field"><label className="label" htmlFor="ex-name">{t('Your name')}</label><input id="ex-name" className="input" name="name" autoComplete="name" maxLength={90} required defaultValue={person?.name} /></div>
          <div className="field"><label className="label" htmlFor="ex-phone">{t('Mobile number')}</label><input id="ex-phone" className="input" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} required defaultValue={person?.phone ?? ''} placeholder={countryOf(country).phone} /></div>
          {abroad && <div className="field" style={{ gridColumn: '1 / -1' }}><label className="label" htmlFor="ex-email">{t('Email')}</label><input id="ex-email" className="input" name="email" type="email" autoComplete="email" maxLength={120} required defaultValue={person?.email ?? ''} /></div>}
          <div className="field"><label className="label" htmlFor="ex-day">{t('Day')}</label><input id="ex-day" className="input" name="day" type="date" min={isoDay(from)} max={isoDay(to)} required /></div>
          <div className="field"><label className="label" htmlFor="ex-time">{t('Time')}</label><select id="ex-time" className="select" name="time">{EXPERT_TIMES.map(x => <option key={x} value={x}>{t(x)}</option>)}</select></div>
          <div className="field" style={{ gridColumn: '1 / -1' }}><label className="label" htmlFor="ex-msg">{t(ask ? 'Anything we should know? (optional)' : 'What should we build? (optional)')}</label><textarea id="ex-msg" className="textarea" name="message" rows={3} maxLength={1500} /></div>
        </div>
        {!abroad && <input type="hidden" name="email" value={person?.email ?? ''} />}
        <input name="_hp" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} />
        {error && <div className="notice danger" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>{t('Not now')}</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="calendar" />}{t('Schedule appointment')}</button>
        </div>
      </form>
    </Modal>
  );
}

// What our team builds for customers, each priced separately from the plans. Shown on Pricing, Plan & billing, Expert services,
// and in place of the Automations page until automation is switched on for the company (companies.automations_on, a switch in the admin panel).
export default function ExpertServices({ company = '', person, country = 'IN' }) {
  const abroad = isAbroad(country);
  const t = useT();
  const [service, setService] = useState(null);
  return (
    <section className="card addon" aria-labelledby="addon-title">
      <div className="card-head"><div className="head-ico"><Icon name="bolt" /></div>
        <div className="grow"><h2 id="addon-title">{t('Built for you by our experts')}</h2><span className="hint">{t('Paid separately. Not included in any plan or the free trial.')}</span></div></div>
      <div className="addon-grid">
        {SERVICES.map(s => (
          <div key={s.id} className="addon-item">
            <h3><span className={`svc-ico ${s.id}`}><Icon name={s.icon} size={20} /></span>{t(s.name)}</h3>
            <div className="addon-price">{(abroad ? pricesIn(country)[s.id] : s.from) ? <><small>{t('Starts from')}</small><b>{abroad ? cash(pricesIn(country)[s.id], country) : rupees(s.from)}</b> <small className="once">{s.monthly ? t('per month') : t('one-time')}</small></> : <><small>{t('Depends on what you want')}</small><b>{t('Custom quote')}</b></>}</div>
            <p>{t(s.blurb)}</p>
            <button type="button" className="btn btn-block" onClick={() => setService(s.name)}><Icon name="calendar" />{t('Talk to an expert')}</button>
          </div>
        ))}
      </div>
      <p className="hint addon-note">{t.rich('These are starting prices. Your final price depends on what you need. Or write to {link}.', { link: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> })}</p>
      {service && <ExpertForm service={service} company={company} person={person} country={country} onClose={() => setService(null)} />}
    </section>
  );
}
