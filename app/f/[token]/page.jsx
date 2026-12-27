import { notFound } from 'next/navigation';
import { formForToken } from '@/lib/form-source';
import FormClient from './form-client';
import { guestLang } from '@/lib/i18n/server';
import GuestLang from '@/app/components/guest-lang';
import { I18nProvider } from '@/app/components/ui';

// The enquiry form a company links to or puts on its website.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params, searchParams }) {
  const { token } = await params;
  const form = await formForToken(token);
  const { t } = await guestLang(form?.companyId, searchParams);
  return form ? { title: t.msg(form.title), description: t.msg(form.intro) || t('Leave your number and {companyName} will call you.', { companyName: form.companyName }), robots: { index: false } } : { title: t('Form not found') };
}

export default async function EnquiryForm({ params, searchParams }) {
  const { token } = await params;
  const form = await formForToken(token);
  if (!form) notFound();
  const { t, lang, dict, other, country } = await guestLang(form.companyId, searchParams);
  const embed = (await searchParams)?.embed === '1';
  return (
    <main className={'ef-page' + (embed ? ' embed' : '')}>
      <div className="ef-card">
        <div className="ef-head">
          {form.hasLogo ? <img className="ef-logo" src={`/f/${token}/logo`} alt="" /> : <span className="ef-mark">{form.companyName.slice(0, 1)}</span>}
          <span className="ef-company">{form.companyName}</span>
        </div>
        <h1>{t.msg(form.title)}</h1>
        {form.intro && <p className="ef-intro">{t.msg(form.intro)}</p>}
        {form.enabled
          ? <I18nProvider lang={lang} country={country} dict={dict}><FormClient token={token} fields={form.fields.map(f => ({ ...f, label: t(f.label), choices: f.options?.map(o => [o, t(o)]) }))} button={t(form.button)} notice={t.msg(form.notice)} /></I18nProvider>
          : <p className="ef-closed">{t('This form is not taking enquiries right now. Please contact {companyName} directly.', { companyName: form.companyName })}</p>}
        {!embed && <p className="ef-foot">{t('Your details go only to {companyName}.', { companyName: form.companyName })}{other && <> · <GuestLang to={other} /></>}</p>}
      </div>
    </main>
  );
}
