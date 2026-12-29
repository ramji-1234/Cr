'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import PlanCards from '../../components/plan-cards';
import { Modal, api, isAdmin, rupees, useSession, useToast, useT } from '../../components/ui';
import { setupOf } from '@/lib/industries';
import { AUTOPAY_NOTICE_DAYS, PLANS, PLAN_DAYS, TRIAL_DAYS, quote } from '@/lib/plans';
import { dateLang } from '@/lib/i18n/languages';
import { isAbroad } from '@/lib/countries';

const RAZORPAY = 'https://checkout.razorpay.com/v1/checkout.js', CASHFREE = 'https://sdk.cashfree.com/js/v3/cashfree.js';
function loadScript(src, ready) {
  return new Promise((resolve, reject) => {
    if (ready()) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new Error('The payment window could not load. Check your connection and try again.')); };
    document.head.append(s);
  });
}

export default function Billing() {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(null);
  const [testOrder, setTestOrder] = useState(null);
  const [askPhone, setAskPhone] = useState(null); // { plan, seats, period, error }: Cashfree needs a mobile number
  const [checking, setChecking] = useState(false);
  const [setup, setSetup] = useState(null); // { kind: 'trial' | 'renew', plan, seats, needPhone, error }: the auto-pay window
  const [stopping, setStopping] = useState(false);
  const [sure, setSure] = useState(null); // the first purchase waits here until they agree which business it is for
  const [payNow, setPayNow] = useState(false); // skip the trial and pay by hand
  const [error, setError] = useState('');

  const [dateText, setDateText] = useState('');
  useEffect(() => { api('/api/billing').then(setInfo).catch(e => setError(e.message)); }, []);
  // Formatted in the browser so the date matches the viewer's language and time zone.
  const expiresAt = info?.access?.expiresAt ?? user.access.expiresAt;
  useEffect(() => { setDateText(new Date(expiresAt).toLocaleDateString(dateLang(), { day: 'numeric', month: 'long', year: 'numeric' })); }, [expiresAt]);

  // Cashfree sends people back to /billing?order=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search), order = params.get('order'), ref = params.get('autopay');
    if ((!order && !ref) || !isAdmin(user)) return;
    window.history.replaceState(null, '', '/billing');
    if (order) check(order); else checkAutopay(ref);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isAdmin(user)) {
    return <div className="card card-pad"><h2>{t('Plan & billing')}</h2><p className="hint" style={{ marginTop: 8 }}>{t('Only the account owner and admins can manage the plan.')}</p></div>;
  }

  const access = info?.access ?? user.access;

  async function confirm(body) {
    const r = await api('/api/billing/confirm', { method: 'POST', body });
    if (r.pending) return false;
    toast(t('Plan activated. Thank you!'));
    setTimeout(() => window.location.assign('/billing'), 900);
    return true;
  }

  // Back from Cashfree: ask whether it was paid.
  async function check(orderId) {
    setChecking(true);
    try { if (await confirm({ orderId })) return; } catch { /* settle() looks again */ }
    if (!await settle()) setError(t('No payment has reached us for this order. If money was taken, your plan starts by itself in a few minutes, so please don’t pay again. If not, you can choose a plan again.'));
    setChecking(false);
  }

  // Back from approving auto-pay (/billing?autopay=…).
  async function checkAutopay(ref) {
    setChecking(true);
    let state = 'pending';
    for (const wait of [0, 3000, 6000, 10000]) {
      await new Promise(r => setTimeout(r, wait));
      state = (await api('/api/billing/autopay/check', { method: 'POST', body: { ref } }).catch(() => null))?.state ?? 'pending';
      if (state !== 'pending') break;
    }
    setChecking(false);
    if (state === 'active') {
      toast(t('Auto-pay is on. You’re all set!'));
      setTimeout(() => window.location.assign('/billing'), 900);
    } else {
      setError(state === 'pending'
        ? t('Your bank hasn’t confirmed auto-pay yet. If you approved it, it starts by itself in a few minutes. If you closed the page, you can try again.')
        : t('Auto-pay was not approved, so nothing was started. You can try again, or use another UPI app or card.'));
    }
  }

  async function startAutopay(e) {
    e.preventDefault();
    const phone = new FormData(e.currentTarget).get('phone') || undefined;
    setBusy('autopay');
    try {
      const r = await api('/api/billing/autopay', { method: 'POST', body: { plan: setup.plan, seats: setup.seats, phone } });
      await loadScript(CASHFREE, () => window.Cashfree);
      const result = await window.Cashfree({ mode: r.mode }).subscriptionsCheckout({ subsSessionId: r.session, redirectTarget: '_self' });
      if (result?.error) throw new Error(result.error.message || 'The auto-pay page could not open. No money was taken.');
    } catch (x) {
      setSetup(s => s && { ...s, needPhone: s.needPhone || Boolean(x.data?.needPhone), error: x.data?.needPhone && !phone ? '' : x.message });
      setBusy(null);
    }
  }

  async function stopAutopay() {
    setBusy('stop'); setError('');
    try {
      const r = await api('/api/billing/autopay/cancel', { method: 'POST', body: {} });
      setInfo(await api('/api/billing'));
      if (r.late) setError(t('Auto-pay is cancelled. One payment was already with your bank and may still go through. If it does, you get the full plan for it.'));
      else toast(t('Auto-pay is cancelled. No more payments will be taken.'));
    } catch (x) { setError(x.message); }
    setStopping(false); setBusy(null);
  }

  // The payment window closed. If money was taken anyway (a UPI app, a lost connection), the server finds out from
  // Cashfree or Razorpay. Look a few times, as a payment can take a moment to settle.
  async function settle() {
    const before = access.expiresAt;
    for (const wait of [1500, 6000, 10000]) {
      await new Promise(r => setTimeout(r, wait));
      const next = await api('/api/billing').catch(() => null);
      if (!next) continue;
      setInfo(next);
      if (next.access.expiresAt !== before) {
        toast(t('Payment received. Your plan is active.'));
        setTimeout(() => window.location.reload(), 900);
        return true;
      }
    }
    return false;
  }

  async function choose(plan, seats, period, phone) {
    setError('');
    setBusy(plan);
    try {
      const order = await api('/api/billing/checkout', { method: 'POST', body: { plan, seats, period, phone } });
      setAskPhone(null);
      if (order.provider === 'test') { setTestOrder(order); return; }
      if (order.provider === 'cashfree') {
        await loadScript(CASHFREE, () => window.Cashfree);
        // The whole page goes to Cashfree and comes back to /billing?order=… (their pop-up mode opens the bank in a
        // second window, which browsers may block).
        const result = await window.Cashfree({ mode: order.mode }).checkout({ paymentSessionId: order.session, redirectTarget: '_self' });
        if (result?.error) throw new Error(result.error.message || 'The payment page could not open. No money was taken.');
        return;
      }
      await loadScript(RAZORPAY, () => window.Razorpay);
      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'TAG CRM',
        description: order.description,
        prefill: order.prefill,
        theme: { color: '#155baa' },
        handler: response => confirm({ orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature })
          .catch(e => { setError(t('{message} If money was taken, your plan will start by itself in a few minutes. Please don’t pay again.', { message: t.msg(e.message) })); settle(); }),
        modal: { ondismiss: () => { setBusy(null); settle(); } },
      });
      checkout.on('payment.failed', r => setError(r.error?.description || t('The payment did not go through.')));
      checkout.open();
    } catch (e) {
      if (e.data?.needPhone) setAskPhone({ plan, seats, period, error: phone ? e.message : '' });
      else { setAskPhone(null); setError(e.message); }
    } finally {
      setBusy(b => (b === plan ? null : b));
    }
  }

  const abroad = isAbroad(user.country);
  const business = t(setupOf(user).label);
  const ends = dateText, day = d => new Date(d + 'T00:00:00').toLocaleDateString(dateLang(), { day: 'numeric', month: 'long', year: 'numeric' });
  const auto = info?.autopay?.active, offer = info?.autopay?.offer, trial = (info ? offer === 'trial' : access.notStarted) && !payNow;
  const price = setup && quote(setup.plan, setup.seats, 'month');
  // The trial's first payment is the day after it ends.
  const firstDay = setup?.kind === 'trial' ? new Date(Date.now() + (TRIAL_DAYS + 1) * 864e5).toLocaleDateString(dateLang(), { day: 'numeric', month: 'long' }) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Plan & billing')}</div>
          <h1>{t('Pick the plan that fits your calling')}</h1>
          <p>{t('Start with {name} for one person. Move to {name2} when you add callers. Change any time.', { name: PLANS.calling.name, name2: PLANS.team.name })}</p>
        </div>
      </div>

      <div className="card card-pad current-plan" style={{ marginBottom: 22 }}>
        <span className="ico ico-brand" style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center' }}><Icon name={access.active ? 'shield' : 'lock'} size={26} /></span>
        <div className="grow">
          <span className={'badge ' + (access.active ? 'badge-brand' : 'badge-amber')}>{access.active ? t('Active') : access.notStarted ? t('Not started') : t('Ended')}</span>
          <h2>{t(access.planName)}</h2>
          <p className="hint">
            {access.forever ? t('Free for you, with no end date') : access.free ? t('Free for you until {ends}', { ends }) : access.active ? t(access.plan === 'trial' ? access.daysLeft === 1 ? 'Trial ends {ends} · {daysLeft} day left' : 'Trial ends {ends} · {daysLeft} days left' : access.daysLeft === 1 ? 'Paid until {ends} · {daysLeft} day left' : 'Paid until {ends} · {daysLeft} days left', { ends, daysLeft: access.daysLeft }) : access.notStarted ? t('Your {TRIALDAYS} free days begin when you set up auto-pay', { TRIALDAYS: TRIAL_DAYS }) : t('Ended on {ends}', { ends })}
            {info && ` · ${t(access.seats === 1 ? '{users} of {seats} user' : '{users} of {seats} users', { users: info.users, seats: access.seats })}`}
          </p>
        </div>
        {info?.testMode && !abroad && <span className="badge badge-amber"><Icon name="info" size={12} />{t('Test mode · no real charges')}</span>}
      </div>

      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}

      {checking && <div className="notice info" role="status" style={{ marginBottom: 18 }}><span className="spinner" /><div className="grow">{t('Checking your payment. This can take a few seconds. Please don’t pay again.')}</div></div>}

      {auto && (
        <div className="notice info" style={{ marginBottom: 18 }}>
          <Icon name="check" />
          <div className="grow"><strong>{t('Auto-pay is on.')}</strong> {t(auto.seats === 1 ? '{amount} for {name} ({seats} user) will be taken on {date}, then every {PLANDAYS} days. We’ll email you about {AUTOPAYNOTICEDAYS} days before each payment. Cancel anytime. To change your plan, cancel auto-pay first.' : '{amount} for {name} ({seats} users) will be taken on {date}, then every {PLANDAYS} days. We’ll email you about {AUTOPAYNOTICEDAYS} days before each payment. Cancel anytime. To change your plan, cancel auto-pay first.', { amount: rupees(auto.amountPaise / 100), name: PLANS[auto.plan].name, seats: auto.seats, date: day(auto.nextCharge), PLANDAYS: PLAN_DAYS, AUTOPAYNOTICEDAYS: AUTOPAY_NOTICE_DAYS })}</div>
          <button className="btn btn-sm" onClick={() => setStopping(true)}>{t('Cancel auto-pay')}</button>
        </div>
      )}
      {offer === 'renew' && (
        <div className="notice" style={{ marginBottom: 18 }}>
          <Icon name="clock" />
          <div className="grow"><strong>{t('Don’t want to renew by hand?')}</strong> {t('Turn on auto-pay. We’ll remind you before each payment, and you can cancel anytime.')}</div>
          <button className="btn btn-dark btn-sm" onClick={() => setSetup({ kind: 'renew', plan: access.plan, seats: access.seats })}>{t('Turn on auto-pay')}</button>
        </div>
      )}
      {trial && (
        <div className="notice info" style={{ marginBottom: 18 }}>
          <Icon name="shield" />
          <div className="grow">{t.rich('{TRIALDAYS} Choose a plan and set up auto-pay. You pay nothing today, you can cancel anytime, and we’ll email you before the trial ends.', { TRIALDAYS: <strong>{t('Try TAG CRM free for {TRIALDAYS} days.', { TRIALDAYS: TRIAL_DAYS })}</strong> })}</div>
          <button className="btn btn-sm" onClick={() => setPayNow(true)}>{t('Pay now instead')}</button>
        </div>
      )}

      <PlanCards country={user.country} trial={trial} onChoose={(...picked) => { const go = () => (trial ? (setError(''), setSetup({ kind: 'trial', plan: picked[0], seats: picked[1] })) : choose(...picked)); if (user.industryLocked) go(); else setSure({ plan: picked[0], go }); }} business={business} current={access} company={user.companyName} person={user} minSeats={Math.max(2, info?.users ?? 2)} busy={busy} />

      {info?.payments?.length > 0 && (
        <div className="card" style={{ marginTop: 26 }}>
          <div className="card-head"><h2>{t('Payment history')}</h2></div>
          <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="grid">
              <thead><tr><th>{t('Date')}</th><th>{t('Plan')}</th><th>{t('Users')}</th><th>{t('Period')}</th><th>{t('Amount')}</th></tr></thead>
              <tbody>
                {info.payments.map(p => (
                  <tr key={p.id}>
                    <td>{new Date(p.paidAt).toLocaleDateString()}</td>
                    <td>{PLANS[p.plan]?.name ?? p.plan}{/test/.test(p.provider) && <span className="hint"> {t('(test)')}</span>}</td>
                    <td>{p.seats}</td>
                    <td>{p.period === 'year' ? t('1 year') : t('{PLANDAYS} days', { PLANDAYS: PLAN_DAYS })}</td>
                    <td className="num">{rupees(p.amountPaise / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!abroad && <p className="hint" style={{ marginTop: 22, textAlign: 'center' }}>{t('Prices in Indian rupees.')} {info?.checkout === 'razorpay' ? t('Secure payments by Razorpay (UPI, cards, net banking).') : info?.checkout === 'cashfree' ? t('Secure payments by Cashfree (UPI, cards, net banking).') : ''}</p>}

      {sure && (
        <Modal title={t('{plan} for {business} only', { plan: PLANS[sure.plan].name, business })} onClose={() => setSure(null)}>
          <p style={{ marginTop: 0 }}>{t.rich('Each plan is for {one}. This plan will work for {business}, and you can’t change the type after you buy it.', { one: <b>{t('one type of business')}</b>, business: <b>{business}</b> })}</p>
          <p className="hint" style={{ marginTop: 10 }}>{t('Do you have another business too? It needs its own account and its own plan. Is {business} wrong? Change it first in Settings.', { business })}</p>
          <div className="row">
            <Link className="btn" href="/settings">{t('Change type')}</Link>
            <button className="btn btn-primary" onClick={() => { setSure(null); sure.go(); }}><Icon name="check" />{t('Yes, for {business}', { business })}</button>
          </div>
        </Modal>
      )}

      {askPhone && (
        <Modal title={t('Your mobile number')} onClose={() => setAskPhone(null)}>
          <form onSubmit={e => { e.preventDefault(); choose(askPhone.plan, askPhone.seats, askPhone.period, new FormData(e.currentTarget).get('phone')); }}>
            <p className="hint">{t('Cashfree needs it for the payment and its receipt.')}</p>
            <input className="input" name="phone" type="tel" inputMode="tel" autoComplete="tel" required autoFocus placeholder="98765 43210" aria-label={t('Your mobile number')} style={{ marginTop: 12 }} />
            {askPhone.error && <div className="notice danger" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><div className="grow">{t.msg(askPhone.error)}</div></div>}
            <div className="row">
              <button type="button" className="btn" onClick={() => setAskPhone(null)}>{t('Cancel')}</button>
              <button className="btn btn-primary" disabled={Boolean(busy)}>{busy ? <span className="spinner" /> : <Icon name="arrow" />}{t('Go to payment')}</button>
            </div>
          </form>
        </Modal>
      )}

      {setup && price && (
        <Modal title={setup.kind === 'trial' ? t('Start your {TRIALDAYS}-day free trial', { TRIALDAYS: TRIAL_DAYS }) : t('Turn on auto-pay')} onClose={() => { if (!busy) setSetup(null); }}>
          <form onSubmit={startAutopay}>
            <div className="summary" style={{ marginTop: 14 }}>
              <div style={{ flex: 1 }}><small>{t('To pay today')}</small><b>₹0</b></div>
              <div style={{ flex: 1 }}><small>{firstDay ? t('On {firstDay}', { firstDay }) : t('When your plan ends')}</small><b>{rupees(price.rupees)}</b></div>
            </div>
            <ul style={{ margin: '16px 0 0', paddingLeft: 20, display: 'grid', gap: 8, lineHeight: 1.5 }}>
              <li>{t(price.seats === 1 ? firstDay ? '{name}, {seats} user: {amount} after the trial, then every {PLANDAYS} days.' : '{name}, {seats} user: {amount}  every {PLANDAYS} days.' : firstDay ? '{name}, {seats} users: {amount} after the trial, then every {PLANDAYS} days.' : '{name}, {seats} users: {amount}  every {PLANDAYS} days.', { name: PLANS[setup.plan].name, seats: price.seats, amount: rupees(price.rupees), PLANDAYS: PLAN_DAYS })}</li>
              <li><strong>{t('Cancel anytime')}</strong> {t(firstDay ? 'on this page. Cancel before the trial ends and you pay nothing.' : 'on this page. Nothing more is taken after that.')}</li>
              <li><strong>{t('We’ll remind you')}</strong> {t(firstDay ? 'by email about {AUTOPAYNOTICEDAYS} days before the trial ends.' : 'by email about {AUTOPAYNOTICEDAYS} days before each payment.', { AUTOPAYNOTICEDAYS: AUTOPAY_NOTICE_DAYS })}</li>
              <li>{t('Your bank may take ₹1 to check your account. It is refunded.')}</li>
            </ul>
            {setup.needPhone && <input className="input" name="phone" type="tel" inputMode="tel" autoComplete="tel" required autoFocus placeholder={t('Your mobile number, e.g. 98765 43210')} aria-label={t('Your mobile number')} style={{ marginTop: 14 }} />}
            {setup.error && <div className="notice danger" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><div className="grow">{t.msg(setup.error)}</div></div>}
            <div className="row">
              <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setSetup(null)}>{t('Not now')}</button>
              <button className="btn btn-primary" disabled={Boolean(busy)}>{busy ? <span className="spinner" /> : <Icon name="arrow" />}{t('Set up auto-pay')}</button>
            </div>
          </form>
        </Modal>
      )}

      {stopping && (
        <Modal title={t('Cancel auto-pay?')} onClose={() => { if (!busy) setStopping(false); }}>
          <p className="hint">{t('No more payments will be taken. You can keep using TAG CRM until {ends}, and your leads are kept after that.', { ends })}</p>
          <div className="row">
            <button className="btn" disabled={Boolean(busy)} onClick={() => setStopping(false)}>{t('Keep auto-pay')}</button>
            <button className="btn btn-danger" disabled={Boolean(busy)} onClick={stopAutopay}>{busy === 'stop' && <span className="spinner" />}{t('Cancel auto-pay')}</button>
          </div>
        </Modal>
      )}

      {testOrder && (
        <Modal title={t('Test checkout')} onClose={() => { setTestOrder(null); setBusy(null); }}>
          <p className="hint">{t('Payments aren\'t connected yet, so this activates the plan without charging anything. Real customers will see the payment window here.')}</p>
          <div className="summary" style={{ marginTop: 16 }}>
            <div style={{ flex: 1 }}><small>{t.msg(testOrder.description)}</small><b>{rupees(testOrder.amountPaise / 100)}</b></div>
          </div>
          <div className="row">
            <button className="btn" onClick={() => { setTestOrder(null); setBusy(null); }}>{t('Cancel')}</button>
            <button className="btn btn-primary" onClick={() => confirm({ orderId: testOrder.orderId }).catch(e => { setError(e.message); setTestOrder(null); setBusy(null); })}>
              <Icon name="check" />{t('Activate (test)')}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
