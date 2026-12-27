import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { billingOf, findDoc } from '@/lib/after-sale';
import { DocSheet } from '../../../components/doc-sheet';
import PrintBar from '../../../components/print-bar';
import { guestDict, pageLang, serverT, titleIn } from '@/lib/i18n/server';
import { I18nProvider } from '@/app/components/ui';

export const dynamic = 'force-dynamic';
export const generateMetadata = titleIn('Print', { robots: { index: false } });

export default async function PrintDoc({ params }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const lang = await pageLang(user), t = serverT(lang, user.country);
  const { id } = await params;
  const doc = await findDoc(user, id);
  if (!doc) notFound();
  const billing = await billingOf(user.companyId);
  return (
    <main className="print-page">
      <I18nProvider lang={lang} country={user.country} dict={guestDict(lang, user.country)}><PrintBar back={`/deals/${doc.dealId}`}>{t(doc.kind === 'quote' ? 'Quotation {number} · choose “Save as PDF” in the print window to get a PDF.' : 'Invoice {number} · choose “Save as PDF” in the print window to get a PDF.', { number: doc.number ?? t('(draft)') })}</PrintBar></I18nProvider>
      <DocSheet t={t} lang={lang} doc={doc} billing={billing} logoUrl={billing.hasLogo ? `/api/company/logo?v=${new Date(billing.logoAt).getTime()}` : null} />
    </main>
  );
}
