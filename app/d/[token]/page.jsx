import { notFound } from 'next/navigation';
import { billingOf, docByToken } from '@/lib/after-sale';
import { DocSheet } from '../../components/doc-sheet';
import PrintBar from '../../components/print-bar';
import Decide from './decide';
import { guestLang } from '@/lib/i18n/server';
import { I18nProvider } from '@/app/components/ui';

// The page a customer opens from a quotation or invoice link (no sign-in; the long random link is the key).
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params, searchParams }) {
  const { token } = await params;
  const doc = await docByToken(token);
  const { t } = await guestLang(doc?.companyId, searchParams);
  if (!doc) return { title: t('Not found') };
  const billing = await billingOf(doc.companyId);
  return { title: t(doc.kind === 'quote' ? 'Quotation {number} · {legalName}' : 'Invoice {number} · {legalName}', { number: doc.number ?? '', legalName: billing.legalName }), robots: { index: false, follow: false } };
}

export default async function SharedDoc({ params, searchParams }) {
  const { token } = await params;
  const doc = await docByToken(token);
  if (!doc) notFound();
  const [billing, { t, lang, dict, other, country }] = await Promise.all([billingOf(doc.companyId), guestLang(doc.companyId, searchParams)]);
  const answered = doc.kind === 'quote' && ['accepted', 'rejected'].includes(doc.status);
  return (
    <main className="print-page public">
      <I18nProvider lang={lang} country={country} dict={dict}>
        <PrintBar other={other}>{billing.legalName}</PrintBar>
        {doc.kind === 'quote' && doc.status === 'sent' && <Decide token={token} />}
      </I18nProvider>
      {answered && <div className="decide-done">{t(doc.status === 'accepted' ? 'You accepted this quotation. Thank you.' : 'You declined this quotation. Thank you.')}</div>}
      <DocSheet t={t} lang={lang} doc={doc} billing={billing} logoUrl={billing.hasLogo ? `/d/${token}/logo` : null} />
    </main>
  );
}
