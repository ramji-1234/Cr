'use client';
import { useState } from 'react';
import Icon from '../../../components/icons';
import { Modal, api, useToast } from '../../../components/ui';
import { PAID_BY } from '@/lib/admin-kinds';
import { PLANS, isForever, periodText, quote } from '@/lib/plans';
import { INDUSTRIES } from '@/lib/industries';
import { COUNTRIES } from '@/lib/countries';
import { Field, StateBadge, dayOf, dayShort, endsText, industryLabel, planLabel, rs, todayKey } from '../../parts';

// The windows that change a company's plan. The server checks everything again.
const plusDays = (day, by) => new Date(Date.parse(day) + by * 864e5).toISOString().slice(0, 10);
const Buttons = ({ onClose, busy, yes, danger, off }) => <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} disabled={busy || off}>{busy ? 'Please wait…' : yes}</button></div>;
const Pills = ({ value, onChange, options, label }) => <div className="segmented small adm-chips" role="group" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{text}</button>)}</div>;

// “Edit plan”: what happened decides which window opens. A payment that never became a plan comes first.
export function EditPlan({ c, onPick, onOrder, onClose }) {
  const stuck = c.payments.filter(p => p.onHold).slice(0, 2);
  const ways = [
    ['payment', 'card', 'They paid me', 'By UPI, bank, cash or cheque. The plan starts and they get a receipt.'],
    ['free', 'star', 'Give it free', 'For someone close to you. With an end date, or without one.'],
    ['plan', 'edit', 'Change the plan', 'Another plan, more or fewer users, or another last day.'],
    !isForever(c.ends) && ['extend', 'calendar', 'Add days', 'A few more days on the plan they have now.'],
  ].filter(Boolean);
  return (
    <Modal title="Edit plan" onClose={onClose}>
      <p className="hint adm-lead"><b>{c.name}</b> now: <StateBadge state={c.state} plan={c.plan} free={c.free} /> {c.state !== 'blocked' && endsText(c.ends, c.state)}</p>
      {c.autopay && <p className="hint adm-lead">Auto-pay is on, so their plan renews by itself. Cancel auto-pay first to change the plan by hand.</p>}
      <div className="adm-ways">
        {stuck.map(p => <button key={p.id} type="button" className="stuck" onClick={() => onOrder(p)}><Icon name="alert" /><span><strong>They tried to pay {rs(p.amount)} on {dayShort(p.createdAt)}</strong><small>{p.planName}, {periodText(p.period)}. The plan did not start. Did you get the money? Start it here.</small></span></button>)}
        {ways.map(([id, icon, title, text]) => <button key={id} type="button" onClick={() => onPick(id)}><Icon name={icon} /><span><strong>{title}</strong><small>{text}</small></span></button>)}
      </div>
    </Modal>
  );
}

export function FreePlan({ c, act, busy, onClose }) {
  const today = todayKey();
  const [f, setF] = useState({ plan: c.plan !== 'trial' ? c.plan : c.people > 1 ? 'team' : 'calling', seats: Math.max(c.seats, c.people), how: 'forever', until: plusDays(today, 28) });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const until = f.how === 'forever' ? null : f.how === 'day' ? f.until : plusDays(today, Number(f.how));
  return (
    <Modal title="Give a free plan" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'free', plan: f.plan, seats: f.seats, until })) onClose(); }}>
        <Field label="Plan"><select className="select" value={f.plan} onChange={e => set('plan', e.target.value)}>{Object.values(PLANS).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        {f.plan !== 'calling' && <Field label="Number of users"><input className="input" type="number" min={Math.max(1, c.people)} max={500} required value={f.seats} onChange={e => set('seats', e.target.value)} /></Field>}
        <Field label="Free for how long"><select className="select" value={f.how} onChange={e => set('how', e.target.value)}><option value="forever">Always, no end date</option><option value="28">28 days</option><option value="90">3 months (90 days)</option><option value="365">1 year</option><option value="day">Until a day I choose</option></select></Field>
        {f.how === 'day' && <Field label="Last free day"><input className="input" type="date" min={today} required value={f.until} onChange={e => set('until', e.target.value)} /></Field>}
        <p className="hint">{c.name} pays nothing{until ? <> until <b>{dayOf(until)}</b></> : ', until you change it here'}. It is not counted as money received. You can change or end it any time.</p>
        <Buttons onClose={onClose} busy={busy} yes="Give it free" />
      </form>
    </Modal>
  );
}

// They opened the payment page and no plan started. First we ask the payment company; only if it doesn't know, the admin decides.
export function StartOrder({ companyId, name, p, done, onClose }) {
  const toast = useToast();
  const [ask, setAsk] = useState(null), [busy, setBusy] = useState(false);
  const go = async sure => {
    setBusy(true);
    try {
      const r = await api('/api/admin/companies/' + companyId, { method: 'POST', body: { action: 'order', order: p.id, sure } });
      if (r.ask) { setAsk(r.ask); setBusy(false); return; }
      toast(r.message); onClose(); await done?.();
    } catch (e) { toast(e.message, true); setBusy(false); }
  };
  return (
    <Modal title="Start this plan?" onClose={onClose}>
      <form className="adm-form" onSubmit={e => { e.preventDefault(); go(Boolean(ask)); }}>
        <div className="adm-sure">
          <p><b>{name}</b> opened the payment page on {dayOf(p.createdAt)}: <b>{rs(p.amount)}</b> for {p.planName}, {p.seats} {p.seats === 1 ? 'user' : 'users'}, {periodText(p.period)}.</p>
          {!ask ? <p>We ask the payment company first. If the money was paid, the plan starts at once.</p>
            : <p><b>{ask === 'unpaid' ? 'The payment company says this was not paid.' : 'We could not ask the payment company.'}</b> Go on only if you see {rs(p.amount)} in your own account. It is then counted as money received, and they get a receipt.</p>}
        </div>
        <Buttons onClose={onClose} busy={busy} yes={ask ? 'I got the money, start the plan' : 'Check and start'} />
      </form>
    </Modal>
  );
}

export function AddDays({ c, act, busy, onClose }) {
  const [days, setDays] = useState(7);
  const from = Math.max(Date.now(), new Date(c.ends).getTime());
  return (
    <Modal title="Add days" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'extend', days })) onClose(); }}>
        <Pills label="Days" value={Number(days)} onChange={setDays} options={[[3, '3 days'], [7, '7 days'], [14, '14 days'], [28, '28 days']]} />
        <Field label="Or type the number of days"><input className="input" type="number" min={1} max={366} required value={days} onChange={e => setDays(e.target.value)} /></Field>
        <p className="hint">{planLabel(c.plan)} for {c.name} then runs until <b>{days >= 1 ? dayOf(from + days * 864e5) : '…'}</b>. No payment is noted.</p>
        <Buttons onClose={onClose} busy={busy} yes="Add the days" />
      </form>
    </Modal>
  );
}

export function ChangePlan({ c, act, busy, onClose }) {
  const today = todayKey(), left = new Date(c.ends) > new Date() && !isForever(c.ends) ? new Date(c.ends).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : plusDays(today, 28);
  const [f, setF] = useState({ plan: c.plan, seats: Math.max(c.seats, c.people), until: left });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  return (
    <Modal title="Change plan" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'plan', ...f })) onClose(); }}>
        <Field label="Plan"><select className="select" value={f.plan} onChange={e => set('plan', e.target.value)}><option value="trial">Free trial</option>{Object.values(PLANS).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        {f.plan !== 'calling' && <Field label="Number of users"><input className="input" type="number" min={Math.max(1, c.people)} max={500} required value={f.seats} onChange={e => set('seats', e.target.value)} /></Field>}
        <Field label="Last day of the plan"><input className="input" type="date" min={today} required value={f.until} onChange={e => set('until', e.target.value)} /></Field>
        <p className="hint">This changes what they can use, without noting a payment. If they paid you, use “They paid me” instead.{c.free && ' Their plan is then no longer marked as free.'}</p>
        <Buttons onClose={onClose} busy={busy} yes="Save the plan" />
      </form>
    </Modal>
  );
}

// One plan is for one type of business. This is for someone who chose wrong; a second business needs its own account and plan.
export function ChangeType({ c, act, busy, onClose }) {
  const [industry, setIndustry] = useState(c.industry ?? 'real_estate'), [stages, setStages] = useState(true);
  return (
    <Modal title="Change business type" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'industry', industry, stages })) onClose(); }}>
        <p className="hint adm-lead">Only when they chose the wrong type. A second business needs its own account and its own plan.</p>
        <Field label="Their plan is for"><select className="select" value={industry} onChange={e => setIndustry(e.target.value)}>{Object.entries(INDUSTRIES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}</select></Field>
        <label className="toggle"><input type="checkbox" checked={stages} onChange={e => setStages(e.target.checked)} /> Also use its lead stages. Their leads move to the matching stage.</label>
        <Buttons onClose={onClose} busy={busy} yes={`Change to ${industryLabel(industry)}`} off={industry === c.industry} />
      </form>
    </Modal>
  );
}

// Where they are from: their phone numbers, money, tax words and TAG CRM prices follow it.
export function ChangeCountry({ c, act, busy, onClose }) {
  const [country, setCountry] = useState(c.country);
  return (
    <Modal title="Change country" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'country', country })) onClose(); }}>
        <p className="hint adm-lead">Their phone numbers, money sign, tax words and TAG CRM prices follow the country. Saved amounts keep their numbers and are not converted.</p>
        <Field label="Country"><select className="select" value={country} onChange={e => setCountry(e.target.value)}>{Object.entries(COUNTRIES).map(([code, x]) => <option key={code} value={code}>{x.name}</option>)}</select></Field>
        <Buttons onClose={onClose} busy={busy} yes={`Change to ${COUNTRIES[country].name}`} off={country === c.country} />
      </form>
    </Modal>
  );
}

// Money that came by bank transfer, UPI, cash or cheque. key: made when the window opens, so a double tap counts once.
export function SavePayment({ c, act, busy, onClose }) {
  const [key] = useState(() => crypto.randomUUID());
  const [f, setF] = useState(() => ({ plan: c.plan !== 'trial' ? c.plan : c.people > 1 ? 'team' : 'calling', seats: Math.max(2, c.seats, c.people), period: 'month', how: PAID_BY[0], reference: '', day: todayKey() }));
  const [typed, setTyped] = useState(null); // the amount, once someone changes it by hand
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const price = quote(f.plan, f.seats, f.period)?.rupees ?? '', amount = typed ?? price;
  return (
    <Modal title="Save a payment" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'payment', ...f, amount, key })) onClose(); }}>
        <p className="hint adm-lead">For money that reached you by UPI, bank, cash or cheque. The plan starts at once, and we email them a receipt.</p>
        <div className="field-grid">
          <Field label="Plan"><select className="select" value={f.plan} onChange={e => set('plan', e.target.value)}>{Object.values(PLANS).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="For how long"><select className="select" value={f.period} onChange={e => set('period', e.target.value)}><option value="month">{periodText('month')}</option><option value="year">{periodText('year')}</option></select></Field>
          {f.plan !== 'calling' && <Field label="Number of users"><input className="input" type="number" min={Math.max(1, c.people)} max={500} required value={f.seats} onChange={e => set('seats', e.target.value)} /></Field>}
          <Field label="Amount received (₹)"><input className="input" type="number" min={1} max={5000000} step="any" required value={amount} onChange={e => setTyped(e.target.value)} /></Field>
          <Field label="How they paid"><select className="select" value={f.how} onChange={e => set('how', e.target.value)}>{PAID_BY.map(p => <option key={p}>{p}</option>)}</select></Field>
          <Field label="Day you received it"><input className="input" type="date" max={todayKey()} required value={f.day} onChange={e => set('day', e.target.value)} /></Field>
        </div>
        <Field label="Reference (if you have one)"><input className="input" maxLength={80} value={f.reference} onChange={e => set('reference', e.target.value)} placeholder="UPI or bank number" /></Field>
        {price !== '' && Number(amount) !== price && <p className="hint">The usual price is ₹{price.toLocaleString('en-IN')}.</p>}
        <Buttons onClose={onClose} busy={busy} yes="Save the payment" />
      </form>
    </Modal>
  );
}

export function Block({ c, act, busy, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title="Block this company?" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'block', reason })) onClose(); }}>
        <div className="adm-sure"><p>Everyone at <b>{c.name}</b> is signed out now and can’t sign in. Their customer pages close and nothing is sent for them. Nothing is deleted, and you can open it again.{c.autopay && ' Auto-pay is cancelled too, so no more money is taken.'}</p></div>
        <Field label="Why? (only you see this)"><input className="input" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
        <Buttons onClose={onClose} busy={busy} yes="Block" danger />
      </form>
    </Modal>
  );
}
