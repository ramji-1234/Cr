'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../components/icons';
import { SwapText, pause, wantsStill } from '../components/soft-ring';

// The door of the admin panel: its password, then the OTP we email (lib/admin-door.js). Looks like the sign-in card.
// first: no password was chosen yet. sent: { to } when an OTP is already on its way, so opening the page again carries on
// there. helpers: someone may come in with their own TAG CRM login.
export default function Door({ first, sent, helpers }) {
  const router = useRouter();
  const [step, setStep] = useState(sent ? 'code' : first ? 'new' : 'password');
  const [to, setTo] = useState(sent?.to);
  const [phase, setPhase] = useState('idle'); // 'idle' · 'busy' · 'bad' (a short shake) · 'done'
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [test, setTest] = useState(''); // the OTP itself, on a computer without email (npm run dev only)
  const [seen, setSeen] = useState(false); // the password is readable
  const busy = phase === 'busy' || phase === 'done';
  const view = {
    password: { title: 'Admin panel', text: 'Type your admin password.', label: 'Admin password', button: 'Next' },
    new: { title: first ? 'Choose your admin password' : 'Choose a new password', label: 'Password (8+ characters)', button: 'Next',
      text: first ? 'One you don’t use anywhere else. You need it each time you open this panel.' : 'We’ll email you an OTP. The new password counts once you type it.' },
    code: { title: 'Enter the OTP', label: 'OTP', button: 'Open the panel',
      text: test ? `Email is not set up on this computer, so here is the OTP: ${test}` : `We emailed ${to ? `a 6-digit OTP to ${to}` : 'you a 6-digit OTP'}.` },
  }[step];

  function go(next) { setStep(next); setSeen(false); setPhase('idle'); setError(''); setNote(''); }

  async function ask(body) {
    const response = await fetch('/api/admin/door', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (!response) throw new Error('No internet. Please try again.');
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { setStep(first ? 'new' : 'password'); setNote(''); } // the OTP is no longer good
    if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    if (data.test) setTest(data.test);
    if ('to' in data) setTo(data.to ?? undefined);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const typed = Object.fromEntries(new FormData(event.target));
    setPhase('busy'); setError('');
    try {
      await ask(step === 'code' ? { code: typed.code } : { password: typed.password, fresh: step === 'new' });
      if (step !== 'code') { setStep('code'); setSeen(false); setPhase('idle'); return; }
      setPhase('done');
      await pause(wantsStill() ? 350 : 750); // a moment to see the tick
      document.documentElement.dataset.arrive = '';
      router.refresh();
    } catch (e) {
      setError(e.message); setPhase('bad');
      setTimeout(() => setPhase(p => (p === 'bad' ? 'idle' : p)), 520);
    }
  }

  async function resend() {
    setError(''); setNote('');
    try { await ask({ resend: true }); setNote('A new OTP is on its way. The last one no longer works.'); } catch (e) { setError(e.message); }
  }

  return (
    <main className="auth-page adm-door">
      <section className="auth-side">
        <div className="auth-wrap">
          <div className="auth-top">
            <img className="auth-logo" src="/brand/logo-full.png" alt="TAG · Taskaura Global" width={720} height={427} />
          </div>
          <form method="post" className="soft-card auth-form" data-state={phase} onSubmit={submit} aria-busy={phase === 'busy'}>
            <div role="status">
              <SwapText as="h2">{phase === 'done' ? 'You’re in' : view.title}</SwapText>
              {!error && <SwapText as="p">{phase === 'done' ? 'Opening the admin panel' : view.text}</SwapText>}
            </div>
            <p role="alert" className="error-text">{error}</p>
            <div className="sign-fields" key={step}>
              {/* A name of its own, so the browser doesn't fill in or replace the saved password of the CRM login. */}
              {step !== 'code' && <input className="door-name" name="username" autoComplete="username" defaultValue="TAG CRM admin panel" readOnly tabIndex={-1} aria-hidden="true" />}
              <div className="sign-field">
                <label htmlFor="door-field">{view.label}</label>
                {step === 'code'
                  ? <input id="door-field" className="input soft-code" name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" pattern="\s*(\d\s*){6}" title="The 6 digits from the email" maxLength={9} required autoFocus />
                  : <span className="sign-secret">
                    <input id="door-field" className="input" name="password" type={seen ? 'text' : 'password'} autoComplete={step === 'new' ? 'new-password' : 'current-password'} minLength={step === 'new' ? 8 : undefined} maxLength={200} required enterKeyHint="next" />
                    <button type="button" className="sign-show" onClick={() => setSeen(x => !x)} aria-label={`${seen ? 'Hide' : 'Show'}: ${view.label}`}>{seen ? 'Hide' : 'Show'}</button>
                  </span>}
              </div>
            </div>
            {step === 'code' && !test && phase !== 'done' && <p className="hint">Didn’t get it? Check spam, or <button type="button" className="link-btn" onClick={resend}>send a new OTP</button></p>}
            {note && phase !== 'done' && <p className="hint" role="status">{note}</p>}
            <button className="btn btn-primary btn-lg btn-block sign-go" aria-disabled={busy}>
              {phase === 'busy' ? <><span className="spinner" />Please wait…</> : phase === 'done' ? <Icon name="check" size={22} /> : view.button}
            </button>
            <div className="soft-links">
              {step === 'password' && !busy && <button type="button" className="link-btn" onClick={() => go('new')}>Forgot password?</button>}
              {step === 'password' && !busy && helpers && <a href="/login?to=admin">Helpers sign in here</a>}
              {!busy && step !== (first ? 'new' : 'password') && <button type="button" className="link-btn" onClick={() => go(first ? 'new' : 'password')}>Back</button>}
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
