import 'server-only';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';
import { googleReady } from '@/lib/google';
import { autopayOn } from '@/lib/cashfree';
import { INDUSTRIES } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';
import { isCountry } from '@/lib/countries';
import { lookAsked } from '@/lib/look';
import AuthSwitch from './auth-switch';

// Why "Continue with Google" sent them back here.
const GOOGLE = {
  cancelled: 'Google sign-in was cancelled.',
  failed: 'Google sign-in didn’t finish. Please try again.',
  busy: 'Too many requests. Please wait a minute.',
  other: 'This email is connected to a different Google account. Sign in with your password instead.',
};

// /login and /signup: both forms come along, so switching between them is instant. start: 'login' or 'signup'.
// The marketing website links to /signup?industry=real_estate&lang=hi, so the business type and language are already chosen.
// &country=US does the same for the country, which is never asked (visitorCountry in lib/countries.js).
// &look=night: the look of the website, kept from here on (lib/look.js).
// ?to=admin: go on to the admin panel after signing in.
export async function authPages(start, asked) {
  const after = asked?.to === 'admin' ? '/admin' : '/';
  const look = lookAsked(asked?.look);
  const already = await currentUser();
  if (already && !already.guest) redirect(after + (look ? '?look=' + look : ''));
  const reset = asked?.reset === '1';
  const lang = await pageLang(null, asked?.lang);
  const industry = Object.hasOwn(INDUSTRIES, asked?.industry ?? '') ? asked.industry : undefined;
  const t = serverT(lang);
  const google = extra => (googleReady() ? `/api/auth/google?lang=${lang}${extra}` : null);
  const pages = {
    login: {
      tab: 'Sign in · TAG CRM', title: t('Welcome back'),
      subtitle: t(reset ? 'Password changed. Sign in with your new password and your authenticator code.' : 'Sign in to your calling workspace.'),
      after, endpoint: '/api/auth/login', submit: t('Sign in'), google: google(''),
      notice: Object.hasOwn(GOOGLE, asked?.google ?? '') ? t(GOOGLE[asked.google]) : '',
      fields: [{ name: 'email', label: t('Email'), type: 'email', autoComplete: 'email' }, { name: 'password', label: t('Password'), type: 'password', autoComplete: 'current-password' }],
      guest: after === '/' && { language: lang, industry }, // “Continue without login” (lib/guest.js)
      aside: <a href="/forgot">{t('Forgot password?')}</a>,
      footer: <>{t('New to TAG CRM?')} <a href="/signup">{t('Create your company account')}</a></>,
    },
    signup: {
      tab: 'Create account · TAG CRM', title: t('Start your free trial'),
      subtitle: t(autopayOn() ? '5 days free. Set up auto-pay and pay nothing today. Cancel anytime, and we’ll remind you before the trial ends.' : '5 days free, all {plan} features. No card needed.', { plan: PLAN_NAMES.team }),
      after: autopayOn() ? '/billing' : '/', endpoint: '/api/auth/signup', submit: t('Create my account'), success: t('Your account is ready'),
      hidden: { language: lang }, google: google(industry ? `&industry=${industry}` : ''),
      // Auto-pay works only with Indian banks, so elsewhere the free trial begins straight away.
      abroad: { after: '/', subtitle: t('5 days free, all {plan} features. No card needed.', { plan: PLAN_NAMES.team }), company: t('e.g. Bright Smile Dental') },
      fields: [
        { name: 'company', label: t('Company name'), autoComplete: 'organization', placeholder: t('e.g. Sharma Dental Clinic') },
        { name: 'industry', label: t('What do you sell?'), value: industry, options: Object.entries(INDUSTRIES).map(([value, x]) => ({ value, label: `${t(x.label)} · ${t(x.blurb)}` })), why: t('One plan is for one type of business. A second business needs its own account and plan.') },
        { name: 'name', label: t('Your name'), autoComplete: 'name' },
        { name: 'phone', label: t('Mobile number'), type: 'tel', autoComplete: 'tel', placeholder: '98765 43210', why: t('Customers can call or WhatsApp you on this number from what you share.') },
        { name: 'email', label: t('Work email'), type: 'email', autoComplete: 'email' },
        { name: 'password', label: t('Password (8+ characters)'), type: 'password', autoComplete: 'new-password' },
      ],
      footer: <>{t('Already have an account?')} <a href="/login">{t('Sign in')}</a></>,
    },
  };
  return <AuthSwitch start={start} pages={pages} from={isCountry(asked?.country) ? asked.country : null} lang={lang} dict={dictFor(lang)} />;
}
