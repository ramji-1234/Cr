import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { billingOf, scheduleFor } from '@/lib/after-sale';
import { findBooking } from '@/lib/realty';
import { BookingSheet } from '../../../components/booking-sheet';
import PrintBar from '../../../components/print-bar';
import { guestDict, pageLang, serverT, titleIn } from '@/lib/i18n/server';
import { I18nProvider } from '@/app/components/ui';

export const dynamic = 'force-dynamic';
export const generateMetadata = titleIn('Booking form', { robots: { index: false } });

export default async function PrintBooking({ params }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const lang = await pageLang(user), t = serverT(lang, user.country);
  const { id } = await params;
  const booking = await findBooking(user, id);
  if (!booking) notFound();
  const [billing, schedule, { rows: [p] }] = await Promise.all([
    billingOf(user.companyId), scheduleFor(user, booking.dealId),
    query('SELECT rera FROM projects WHERE id = $1', [booking.projectId]),
  ]);
  return (
    <main className="print-page">
      <I18nProvider lang={lang} country={user.country} dict={guestDict(lang, user.country)}><PrintBar back={`/deals/${booking.dealId}`}>{t('Booking form {number} · choose “Save as PDF” in the print window to get a PDF.', { number: booking.number })}</PrintBar></I18nProvider>
      <BookingSheet t={t} lang={lang} booking={booking} billing={billing} schedule={schedule} rera={p?.rera}
        logoUrl={billing.hasLogo ? `/api/company/logo?v=${new Date(billing.logoAt).getTime()}` : null} />
    </main>
  );
}
