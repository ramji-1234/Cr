'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from './components/icons';
import Robot from './components/robot';
import { unlock } from './components/voice';
import { deviceName, makeT } from '@/lib/i18n/translate';
import { LANGUAGES, LANG_COOKIE } from '@/lib/i18n/languages';
import { SIGN_IN_ROBOT } from '@/lib/features';
import { mobileNumber } from '@/lib/phone';
import { countryOf, isAbroad, keepCountry, visitorCountry } from '@/lib/countries';
import { SwapText, pause, wantsStill } from './components/soft-ring';

// The language picker on the sign-in pages: remembered in a cookie (and saved to the profile once signed in).
export function LanguagePick({ lang, label = 'Language' }) {
  function pick(code) {
    document.cookie = `${LANG_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
    // A ?lang= in the address (from the marketing website) would win over this choice, so drop it.
    const url = new URL(window.location.href);
    if (url.searchParams.has('lang')) { url.searchParams.delete('lang'); window.location.replace(url); } else window.location.reload();
  }
  // Arrived with ?lang=: remember it, so the sign-in and reset pages open in the same language.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('lang')) document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  }, [lang]);
  return (
    <label className="lang-pick"><Icon name="globe" size={14} />
      <select value={lang} onChange={e => pick(e.target.value)} aria-label={label}>{LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.native}</option>)}</select>
    </label>
  );
}

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };

// Google's own four-colour mark (their branding rules ask for it unchanged).
const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
);

// Shared sign-in / sign-up page. fields: [{ name, label, type?, autoComplete?, placeholder?, options?, value? (the option chosen at first),
//   why? (shown under this field while someone fills it in), hint? (always shown under it) }]
// Kept simple on purpose: every field is on the card at once, with its name above it, and one button.
// hidden: extra values to send. message: show the server's message instead of redirecting (e.g. "check your email").
// aside: shown under the fields (e.g. a "Forgot password?" link).
// google: address of the "Continue with Google" button. notice: an error to show at first. note: a hint above the fields.
// guest: what to send with “Continue without login”, or nothing for no such button.
// auto: send the form by itself on arrival. success: the line under “You’re in”.
// at: 'login' or 'signup': the link under the card then changes to the other one with onSwitch(to), without loading a page (app/auth-switch.jsx).
// from: the country in the address (?country=US). Otherwise the choice on the website or the device's time zone decides. It is not asked.
// abroad: { subtitle, after, company } used instead when they are not from India. company: the sample company name.
// title, subtitle, labels, submit and footer come already translated from the page (lib/i18n/server.js); dict translates the rest.
export default function AuthForm({ title, subtitle: said, endpoint, fields, submit, footer, hidden, message = false, aside, after: next = '/', lang = 'en', dict, google, guest = null, notice = '', note, auto = false, success, at = null, onSwitch, from = null, abroad = {} }) {
  const t = useMemo(() => makeT(dict), [dict]);
  const [country, setCountry] = useState(from ?? 'IN');
  useEffect(() => { if (from) keepCountry(from); else setCountry(visitorCountry()); }, [from]);
  const far = isAbroad(country), subtitle = (far && abroad.subtitle) || said, after = (far && abroad.after) || next;
  const router = useRouter();
  const form = useRef(null);
  const [error, setError] = useState(notice);
  const [done, setDone] = useState('');
  const [phase, setPhase] = useState(auto ? 'busy' : 'idle'); // 'idle' · 'busy' · 'bad' (a short shake) · 'done'
  const [open, setOpen] = useState(''); // the field someone is filling in
  const [seen, setSeen] = useState(false); // the password is readable
  const [ticket, setTicket] = useState(null); // two-step sign-in: the password was right, now the authenticator code
  const [device, setDevice] = useState(null); // a new phone or computer: the code emailed to them (lib/devices.js)
  const [sent, setSent] = useState('');
  const [move, setMove] = useState(null); // after Google, on a new phone or computer: confirm moving to it
  const busy = phase === 'busy' || phase === 'done';

  // Switched between sign in and sign up: start that one fresh.
  const [shown, setShown] = useState(at);
  if (shown !== at) { setShown(at); setOpen(''); setSeen(false); setError(''); setDone(''); setPhase('idle'); setTicket(null); setDevice(null); setMove(null); }

  const kind = (device ?? move)?.kind === 'phone' ? 'phone' : 'computer';
  const codeField = (label, maxLength) => ({ name: 'code', label, code: true, maxLength });
  // What the card asks for right now.
  const view = move ? { id: 'move', icon: kind === 'phone' ? 'mobile' : 'globe', fields: [], title: t(kind === 'phone' ? 'Use this phone?' : 'Use this computer?'), subtitle: t('Each login works on one phone and one computer.'), submit: t(kind === 'phone' ? 'Use this phone' : 'Use this computer') }
    : device ? { id: 'device', icon: kind === 'phone' ? 'mobile' : 'globe', fields: [codeField(t('6-digit code from your email'), 9)], title: t(kind === 'phone' ? 'New phone? Enter the code' : 'New computer? Enter the code'),
      subtitle: t('Each login works on one phone and one computer. We emailed a 6-digit code to {email}.', { email: device.emailHint }), submit: t(kind === 'phone' ? 'Use this phone' : 'Use this computer') }
    : ticket ? { id: 'ticket', icon: 'shield', fields: [codeField(t('6-digit code'), 14)], title: t('Enter your code'), subtitle: t('Open your authenticator app and type the 6-digit code for TAG CRM.'), submit: t('Verify and sign in') }
    : { id: at ?? 'form', fields, title, subtitle, submit };
  const first = view.id === (at ?? 'form'); // not one of the extra steps after the password

  function onSubmit(event) {
    event.preventDefault();
    if (busy) return;
    unlock();
    const inputs = view.fields.map(f => event.target.elements.namedItem(f.name));
    // Browsers check an email address by themselves, but not a phone number.
    view.fields.forEach((f, i) => { if (f.type === 'tel') inputs[i].setCustomValidity(!inputs[i].value || mobileNumber(inputs[i].value, country) ? '' : t('That phone number is not valid.')); });
    setError('');
    // Straight to the first field that isn't right, with the browser's own message at it.
    const wrong = inputs.find(x => !x.checkValidity());
    if (wrong) { wrong.focus(); wrong.reportValidity(); return; }
    return send(Object.fromEntries(new FormData(event.target)));
  }

  // On a computer the first field is ready to type in. Not on a phone: the keyboard would cover the card.
  useEffect(() => { if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) form.current?.querySelector('.sign-field [name]')?.focus({ preventScroll: true }); }, [at]);

  const sentOnce = useRef(false);
  useEffect(() => { if (auto && !sentOnce.current) { sentOnce.current = true; send({}); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(values) {
    setPhase('busy'); setError('');
    const next = change => { change(); setSeen(false); setPhase('idle'); };
    try {
      const response = await fetch(move ? '/api/auth/google/finish' : device ? '/api/auth/login/device' : ticket ? '/api/auth/login/code' : endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(move ? { confirm: true } : device ? { ticket: device.ticket, code: values.code } : ticket ? { ticket, code: values.code } : { ...values, ...hidden, ...(values.company && { country, zone: deviceZone() }) }),
      });
      const data = await response.json().catch(() => ({}));
      if ((ticket || device) && response.status === 401) { setTicket(null); setDevice(null); throw new Error(t(data.error || 'Please sign in again.')); }
      if (!response.ok) {
        // To the field the message is about (sign-up has several).
        const about = first && fields.length > 2 && fields.find(f => new RegExp(`\\b${f.name}\\b`, 'i').test(data.error || ''));
        if (about) form.current?.elements.namedItem(about.name)?.focus();
        throw new Error(t(data.error || 'Something went wrong.'));
      }
      if (data.twoFactor) return next(() => setTicket(data.ticket));
      if (data.deviceSwitch) return next(() => { setTicket(null); setMove(data); });
      if (data.deviceCode) return next(() => { setTicket(null); setDevice(data); setSent(''); });
      if (data.signIn) { window.location.assign('/login?reset=1'); return; }
      setPhase('done');
      if (message) { setDone(t(data.message || 'Done.')); return; }
      // A moment to see the tick before the CRM opens.
      await pause(wantsStill() ? 350 : 750);
      document.documentElement.dataset.arrive = '';
      // Without loading a new page: the browser then lets Ask TAG speak by itself, because they just pressed the button.
      router.replace(after);
      router.refresh();
    } catch (err) {
      setError(err.message); setPhase('bad');
      setTimeout(() => setPhase(p => (p === 'bad' ? 'idle' : p)), 520);
    }
  }

  // Straight in, with sample leads, for a day.
  async function lookAround() {
    if (busy) return;
    unlock(); setPhase('busy'); setError('');
    try {
      const response = await fetch('/api/auth/guest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...guest, country, zone: deviceZone() }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(t(data.error || 'Something went wrong.'));
      router.replace('/'); router.refresh();
    } catch (err) { setError(err.message); setPhase('idle'); }
  }

  async function resend() {
    setError(''); setSent('');
    try {
      const response = await fetch('/api/auth/login/device', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: device.ticket, resend: true }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(t(data.error || 'Something went wrong.'));
      setSent(t('A new code is on its way.'));
    } catch (err) { setError(err.message); }
  }
  const back = () => { setTicket(null); setDevice(null); setError(''); };
  // The links under the card go there without loading a new page.
  function follow(event) {
    const link = event.target.closest('a');
    const to = link?.pathname.slice(1);
    if (!onSwitch || !['login', 'signup'].includes(to) || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    if (to !== at && !busy) onSwitch(to);
  }
  const moved = move ?? device;
  const switches = moved && t(kind === 'phone' ? 'Phone changes left in 30 days: {n}' : 'Computer changes left in 30 days: {n}', { n: moved.left });

  return (
    <div className="auth-page" lang={lang}>
      <section className="auth-art" aria-label={t('About TAG CRM')}>
        {/* Ask TAG, the 3D robot. */}
        {SIGN_IN_ROBOT && <div className="aa-robot" aria-hidden="true">
          <div className="aa-robot-glow" />
          <Robot className="aa-robot-3d" label="" />
          <div className="aa-bubble"><span className="ai-dot" /><span>Ask TAG<b>{t(far ? '“Call Sarah first!”' : '“Call Priya first!”')}</b></span></div>
        </div>}
        <div className="aa-main"><h1>{t('Every lead called.')}<br /><em>{t('Every deal followed up.')}</em></h1></div>
      </section>
      <section className="auth-side">
        <LanguagePick lang={lang} label={t('Language')} />
        <div className={'auth-wrap' + (view.fields.length > 3 ? ' wide' : '')} onClick={follow}>
          <div className="auth-top">
            <Link href="/pricing"><img className="auth-logo" src="/brand/logo-full.png" alt="TAG · Taskaura Global" width={720} height={427} /></Link>
          </div>
          <form method="post" ref={form} className="soft-card auth-form" data-view={view.id} data-state={phase} onSubmit={onSubmit} noValidate aria-busy={phase === 'busy'}>
            <div role="status">
              <SwapText as="h2">{phase === 'done' && !done ? t('You’re in') : view.title}</SwapText>
              {!error && <SwapText as="p">{phase === 'done' && !done ? success ?? t('Signed in securely') : view.subtitle}</SwapText>}
            </div>
            <p role="alert" className="error-text">{error}</p>
            {note && first && <div className="notice"><Icon name="users" /><span>{note}</span></div>}
            {moved && <div className="notice"><Icon name={view.icon} />
              <span>{moved.other && t(kind === 'phone' ? 'This signs out your other phone ({device}).' : 'This signs out your other computer ({device}).', { device: deviceName(t, moved.other.label) })} {switches}</span></div>}
            {done ? <div className="notice success" role="status"><Icon name="check" />{done}</div> : view.fields.length > 0 && <>
              <div className="sign-fields" key={view.id}>
                {view.fields.map((f, i) => (
                  <div className="sign-field" key={f.name} onFocus={() => setOpen(f.name)}>
                    <label htmlFor={'sign-' + f.name}>{f.label}</label>
                    {f.options ? (
                      <select className="select" id={'sign-' + f.name} name={f.name} defaultValue={f.value ?? f.options[0].value} required>
                        {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    ) : f.code ? (
                      <input className="input soft-code" id={'sign-' + f.name} name={f.name} inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" required autoFocus maxLength={f.maxLength} />
                    ) : (
                      <span className={f.type === 'password' ? 'sign-secret' : undefined}>
                        <input className="input" id={'sign-' + f.name} name={f.name} type={f.type === 'password' && seen ? 'text' : f.type || 'text'} autoComplete={f.autoComplete} placeholder={f.type === 'tel' ? countryOf(country).phone : (far && abroad[f.name]) || f.placeholder} defaultValue={f.value} required={!f.optional} enterKeyHint={i < view.fields.length - 1 ? 'next' : 'go'}
                          minLength={f.autoComplete === 'new-password' ? 8 : undefined} />
                        {f.type === 'password' && <button type="button" className="sign-show" onClick={() => setSeen(x => !x)} aria-label={`${t(seen ? 'Hide' : 'Show')}: ${f.label}`}>{t(seen ? 'Hide' : 'Show')}</button>}
                      </span>
                    )}
                    {(f.hint || (f.why && open === f.name)) && <small>{f.hint ?? f.why}</small>}
                  </div>
                ))}
              </div>
              {device && <p className="hint">
                {t('Didn’t get it? Check spam, or')} <button type="button" className="link-btn" onClick={resend}>{t('send a new code')}</button>.
                {kind === 'phone' && /iPhone|iPad/.test(navigator.userAgent) && ' ' + t('On iPhone, use either the home-screen app or Safari, not both: each counts as a phone.')}
              </p>}
              {device && sent && <p className="hint" role="status">{sent}</p>}
              {ticket && !device && <p className="hint">{t('Lost your phone? Type one of your recovery codes instead (like abcde-fghij).')}</p>}
            </>}
            {!done && <button className="btn btn-primary btn-lg btn-block sign-go" aria-disabled={busy}>
              {phase === 'busy' ? <><span className="spinner" />{t('Please wait…')}</> : phase === 'done' ? <Icon name="check" size={22} /> : view.submit}
            </button>}
            <div className="soft-links">
              {!done && first && aside}
              {!busy && (ticket || device) && <button type="button" className="link-btn" onClick={back}>{t('Back')}</button>}
            </div>
            {google && first && !done && <>
              <div className="or-line"><span>{t('or')}</span></div>
              <a className="btn btn-lg btn-block google-btn" href={google}><GoogleMark />{t('Continue with Google')}</a>
            </>}
            {guest && first && !done && <button type="button" className="btn btn-lg btn-block guest-btn" disabled={busy} onClick={lookAround}>{t('Continue without login')}</button>}
            {(first || move) && <p className="foot">{footer}</p>}
          </form>
        </div>
      </section>
    </div>
  );
}
