'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Icon from './icons';
import { BULK, BULK_ABROAD, PLANS, PLAN_DAYS, TRIAL_DAYS, cash, linesFor, pricesIn, quote, quoteAbroad } from '@/lib/plans';
import { isAbroad } from '@/lib/countries';
import { rupees, useT } from './ui';
import ExpertServices, { ExpertForm } from './expert-services';

function Lines({ items }) {
  const t = useT();
  return <ul>{items.map(f => <li key={f}><Icon name="check" />{t.msg(f)}</li>)}</ul>;
}

const priceOf = (plan, t, country) => plan.price ? t('{price} / user / {days} days', { price: isAbroad(country) ? cash(pricesIn(country)[plan.id], country) : rupees(plan.price), days: PLAN_DAYS }) : t('Priced for what you need');

// Every feature of a plan in a small window, so the cards stay short. A laptop shows all groups side by side; a phone shows
// one group at a time (the buttons change it), so there is next to nothing to scroll. Closes with the cross, Esc or a tap outside.
function FeaturesWindow({ start, country, onClose }) {
  const t = useT(), abroad = isAbroad(country);
  const box = useRef(null);
  const [id, setId] = useState(start);
  const [open, setOpen] = useState(0);
  const plan = PLANS[id];
  const groups = [['Main features', 'spark', plan.features], ...plan.more].map(([title, icon, lines]) => [title, icon, linesFor(lines, abroad)]);
  const show = next => { setId(next); setOpen(0); };
  useEffect(() => { if (!box.current.open) box.current.showModal(); box.current.firstChild.focus({ preventScroll: true }); }, []); // the window itself, not the cross: no ring around it
  return createPortal(
    <dialog ref={box} className="feat" aria-labelledby="feat-title" onClose={onClose} onClick={e => e.target === box.current && box.current.close()}>
      <div className="feat-box" tabIndex={-1}>
        <button type="button" className="icon-btn feat-close" aria-label={t('Close')} onClick={() => box.current.close()}><Icon name="x" /></button>
        <header>
          <h2 id="feat-title">{t('All features')}</h2>
          <div className="feat-plans" role="group" aria-label={t('Plan')}>
            {Object.values(PLANS).map(p => <button type="button" key={p.id} className={'btn btn-sm' + (p.id === id ? ' btn-primary' : '')} aria-pressed={p.id === id} onClick={() => show(p.id)}>{p.name}</button>)}
          </div>
          <p><b>{plan.name}</b> · {priceOf(plan, t, country)}</p>
        </header>
        <div className="feat-tabs" role="group" aria-label={t('Kind of feature')}>
          {groups.map(([title, icon], i) => <button type="button" key={title} className={'btn btn-sm' + (i === open ? ' btn-primary' : '')} aria-pressed={i === open} onClick={() => setOpen(i)}><Icon name={icon} />{i ? t.msg(title) : t('Main')}</button>)}
        </div>
        <div className="feat-groups" key={id} style={{ '--cols': Math.min(3, groups.length) }}>
          {groups.map(([title, icon, items], i) => (
            <section key={title} className={'feat-group' + (i === open ? ' open' : '')}>
              <h3><span className="feat-orb"><Icon name={icon} /></span>{t.msg(title)}</h3>
              <ul>{items.map(line => {
                const inside = Object.values(PLANS).find(p => line === `Everything in ${p.name}`);
                return <li key={line}><Icon name="check" />{inside ? <button type="button" className="link-btn" onClick={() => show(inside.id)}>{t.msg(line)}</button> : t.msg(line)}</li>;
              })}</ul>
            </section>
          ))}
        </div>
      </div>
    </dialog>, document.body);
}

// trial: the buttons start the free trial with auto-pay (28-day plans only). autopay: the public page says the trial needs it.
// business: what the plan is for, e.g. “Real estate” (in the app).
// country: outside India the prices are in their money (ABROAD in lib/plans.js), and the buttons in the app send us a request instead of opening checkout.
// Plan picker. In the app, onChoose(plan, seats, period) starts checkout; on the public page, buttons link to sign-up.
export default function PlanCards({ onChoose, current, minSeats = 2, busy, company, person, business, trial = false, autopay = false, country = 'IN' }) {
  const t = useT();
  const abroad = isAbroad(country);
  const [ask, setAsk] = useState(null); // the plan they want from outside India
  const [picked, setPeriod] = useState('month');
  const period = trial || abroad ? 'month' : picked;
  const [expert, setExpert] = useState(false);
  const [features, setFeatures] = useState(null); // the plan whose features window is open
  const [seats, setSeats] = useState(Math.max(minSeats, 3));
  useEffect(() => { setSeats(s => Math.max(s, minSeats)); }, [minSeats]); // never offer fewer seats than current users
  const team = PLANS.team;
  const setSeatCount = n => setSeats(Math.min(team.maxSeats, Math.max(Math.max(team.minSeats, minSeats), Math.round(Number(n) || 0))));

  const allFeatures = plan => <button type="button" className="btn btn-ghost btn-block plan-all" aria-haspopup="dialog" onClick={() => setFeatures(plan.id)}><Icon name="list" />{t('See all features')}</button>;
  const button = (plan, count) => {
    const isCurrent = current?.plan === plan.id && current?.active;
    const label = trial ? t('Start {TRIALDAYS}-day free trial', { TRIALDAYS: TRIAL_DAYS }) : isCurrent ? t('Renew / change') : t('Choose {name}', { name: plan.name });
    const look = 'btn btn-lg btn-block ' + (plan.popular ? 'btn-primary' : 'btn-dark');
    if (!onChoose) return <Link href="/signup" className={look}>{t('Start {TRIALDAYS}-day free trial', { TRIALDAYS: TRIAL_DAYS })}</Link>;
    return (
      <button className={look} disabled={busy} onClick={() => (abroad ? setAsk({ value: `${plan.name} plan, ${count} user${count === 1 ? '' : 's'} (${cash(quoteAbroad(plan.id, count, country).total, country)} every ${PLAN_DAYS} days)`, label: t(count === 1 ? '{name} plan, 1 user' : '{name} plan, {count} users', { name: plan.name, count }) }) : onChoose(plan.id, count, period))}>
        {busy === plan.id ? <span className="spinner" /> : <Icon name="bolt" />}{label}
      </button>
    );
  };

  const ribbons = plan => <>
    {plan.popular && <span className="badge badge-dark ribbon"><Icon name="spark" size={12} />{t('Most popular')}</span>}
    {current?.plan === plan.id && current?.active && <span className="badge badge-brand ribbon" style={plan.popular ? { left: 'auto', right: 26 } : undefined}>{t('Your plan')}</span>}
  </>;
  const seatPicker = (on, note) => (
    <div className="seats">
      <span className="hint">{t('Users')}</span>
      <div className="stepper">
        <button aria-label={t('Fewer users')} onClick={() => setSeatCount(seats - 1)}>−</button>
        <input aria-label={t('Number of users')} inputMode="numeric" value={seats} onChange={e => setSeatCount(e.target.value)} />
        <button aria-label={t('More users')} onClick={() => setSeatCount(seats + 1)}>+</button>
      </div>
      <span className={'deal-note' + (on ? ' on' : '')}>{note}</span>
    </div>
  );
  // Outside India: the same price for the first 6 users and 10% off for each one after them.
  const abroadCard = (plan, count) => {
    const q = quoteAbroad(plan.id, count, country);
    return (
      <div key={plan.id} className={'plan' + (plan.popular ? ' popular' : '')}>
        {ribbons(plan)}
        <h3>{plan.name}</h3>
        <p className="tagline">{t.msg(plan.tagline)}</p>
        <div className="price"><b>{cash(q.each, country)}</b><small>{t('/ user / {PLANDAYS} days', { PLANDAYS: PLAN_DAYS })}</small></div>
        <div className="sub">{plan.perUser ? t('{amount} every {PLANDAYS} days for {count} users', { amount: cash(q.total, country), PLANDAYS: PLAN_DAYS, count }) : t('1 user · {PLANDAYS} days', { PLANDAYS: PLAN_DAYS })}</div>
        {plan.perUser && seatPicker(q.more > 0, q.more > 0
          ? t('Users after the {after}th pay {amount} each · you save {saved}', { after: BULK_ABROAD.after, amount: cash(q.eachMore, country), saved: cash(q.saved, country) })
          : t('From the {n}th user: {percent}% off each one', { n: BULK_ABROAD.after + 1, percent: BULK_ABROAD.percent }))}
        <Lines items={linesFor(plan.features, true)} />
        {button(plan, count)}
        {allFeatures(plan)}
      </div>
    );
  };

  return (
    <>
      {!trial && !abroad && <div className="billing-toggle">
        <div className="segmented">
          <button className={period === 'month' ? 'on' : ''} onClick={() => setPeriod('month')}>{t('{PLANDAYS} days', { PLANDAYS: PLAN_DAYS })}</button>
          <button className={period === 'year' ? 'on' : ''} onClick={() => setPeriod('year')}>{t('Yearly')} <span className="save-tag">{t('Save up to 20%')}</span></button>
        </div>
      </div>}
      <div className="plans">
        {[PLANS.calling, PLANS.team].map(plan => {
          const count = plan.perUser ? seats : 1;
          if (abroad) return abroadCard(plan, count);
          const q = quote(plan.id, count, period);
          const perUserMonth = plan.perUser && q.discountPercent ? Math.round(q.perMonth * (1 - q.discountPercent / 100)) : q.perMonth;
          return (
            <div key={plan.id} className={'plan' + (plan.popular ? ' popular' : '')}>
              {ribbons(plan)}
              <h3>{plan.name}</h3>
              <p className="tagline">{t.msg(plan.tagline)}</p>
              <div className="price">
                {perUserMonth !== plan.price && <s className="was">{rupees(plan.price)}</s>}
                <b>{rupees(perUserMonth)}</b><small>{period === 'year' ? t('/ user / month') : t('/ user / {PLANDAYS} days', { PLANDAYS: PLAN_DAYS })}</small>
              </div>
              <div className="sub">
                {period === 'year' ? t('{amount} billed once a year', { amount: rupees(q.rupees) }) : plan.perUser ? t('{amount} every {PLANDAYS} days for {count} users', { amount: rupees(q.rupees), PLANDAYS: PLAN_DAYS, count }) : t('1 user · {PLANDAYS} days', { PLANDAYS: PLAN_DAYS })}
              </div>
              {plan.perUser && seatPicker(q.discountPercent, q.discountPercent
                ? t('{discountPercent}% off · you save {amount}', { discountPercent: q.discountPercent, amount: rupees(q.discountRupees) })
                : t('Add {n} more for {percent}% off', { n: BULK.minSeats - count, percent: BULK.percent }))}
              <Lines items={plan.features} />
              {button(plan, count)}
              {(trial || (autopay && !onChoose)) && <p className="hint" style={{ marginTop: 10, textAlign: 'center' }}>{t('Set up auto-pay, pay nothing today. Cancel anytime. We’ll remind you before the trial ends.')}</p>}
              {allFeatures(plan)}
            </div>
          );
        })}
        <div className="plan dark">
          <span className="badge badge-dark ribbon"><Icon name="spark" size={12} />{t('Made for you')}</span>
          <h3>{PLANS.business.name}</h3>
          <p className="tagline">{t(PLANS.business.tagline)}</p>
          <div className="price"><b>{t('Custom')}</b></div>
          <div className="sub">{t(abroad ? 'Built on request. We agree the price in a meeting first.' : 'Built on request, priced for what you need')}</div>
          <Lines items={linesFor(PLANS.business.features, abroad)} />
          <button className="btn btn-lg btn-block btn-dark" onClick={() => setExpert(true)}><Icon name="calendar" />{t('Schedule an appointment')}</button>
          <p className="hint" style={{ marginTop: 10, textAlign: 'center' }}>{t('Talk to our expert. We’ll call to confirm the time.')}</p>
          {allFeatures(PLANS.business)}
        </div>
      </div>
      {abroad && <p className="hint one-business">{t(pricesIn(country).note, { TRIALDAYS: TRIAL_DAYS })}</p>}
      <p className="hint one-business"><Icon name="lock" size={13} /> {business ? t.rich('Each plan is for one type of business. Yours is for {business}.', { business: <b>{business}</b> }) : t('Each plan is for one type of business, for example only real estate.')} {t('A second business needs its own plan.')}</p>
      <ExpertServices company={company} person={person} country={country} />
      {features && <FeaturesWindow start={features} country={country} onClose={() => setFeatures(null)} />}
      {expert && <ExpertForm service={`${PLANS.business.name} plan`} company={company} person={person} country={country} onClose={() => setExpert(false)} />}
      {ask && <ExpertForm ask={ask} company={company} person={person} country={country} onClose={() => setAsk(null)} />}
    </>
  );
}
