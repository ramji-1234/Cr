import Link from 'next/link';
import PublicPlans from './public-plans';
import { isCountry } from '@/lib/countries';
import { BrandMark, CrmWord } from '../components/brand';
import { TRIAL_DAYS } from '@/lib/plans';
import { autopayOn } from '@/lib/cashfree';
import Robot from '../components/robot';
import BlueBall from '../components/blue-ball';
import { I18nProvider } from '../components/ui';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';
export async function generateMetadata({ searchParams }) {
  return { title: `${serverT(await pageLang(null, (await searchParams)?.lang))('Pricing')} · TAG CRM` };
}

export default async function Pricing({ searchParams }) {
  const { lang: asked, country } = (await searchParams) ?? {};
  const lang = await pageLang(null, asked), t = serverT(lang);
  return (
    <I18nProvider lang={lang} dict={dictFor(lang)}>
      <header className="site-nav">
        <Link href="/pricing" className="brand"><BrandMark /><span><CrmWord /><small>{t('by Taskaura Global')}</small></span></Link>
        <nav>
          <Link href="/login" className="btn btn-ghost">{t('Sign in')}</Link>
          <Link href="/signup" className="btn btn-primary">{t('Start free trial')}</Link>
        </nav>
      </header>
      <section className="hero hero-ai">
        <div className="hero-copy">
          <div className="eyebrow"><span className="ai-dot" />{t('AI calling CRM · Simple pricing')}</div>
          <h1>{t.rich('Turn any lead list into {b} in seconds', { b: <em>{t('calls')}</em> })}</h1>
          <p>{t('Upload Excel, PDF or a photo, or paste a list. Ask TAG, your AI robot, ranks who to call first, briefs you before each call and writes the follow-up. Every plan starts with {TRIALDAYS} days free.', { TRIALDAYS: TRIAL_DAYS })}</p>
        </div>
        <div className="hero-robot"><BlueBall className="ball-hero" points={5000} /><Robot /></div>
      </section>
      <div className="pricing-wrap"><PublicPlans autopay={autopayOn()} from={isCountry(country) ? country : null} /></div>
    </I18nProvider>
  );
}
