import { notFound } from 'next/navigation';
import { query } from '@/lib/db';
import { billingOf, scheduleFor } from '@/lib/after-sale';
import { BOOKING_COLUMNS } from '@/lib/realty';
import { logPortal, portalByToken, portalUnlocked } from '@/lib/portal';
import { BookingSheet } from '../../../components/booking-sheet';
import PrintBar from '../../../components/print-bar';
import { guestLang } from '@/lib/i18n/server';
import { I18nProvider } from '@/app/components/ui';

// The booking form (real estate) from the customer's portal.
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params, searchParams }) {
  const portal = await portalByToken((await params).token);
  const { t } = await guestLang(portal?.companyId, searchParams);
  return { title: t('Booking form'), robots: { index: false, follow: false } };
}

export default async function PortalBooking({ params, searchParams }) {
  const { token } = await params;
  const portal = await portalByToken(token);
  if (!portal || !(await portalUnlocked(portal))) notFound();
  const { rows: [booking] } = await query(
    `SELECT ${BOOKING_COLUMNS} FROM bookings b LEFT JOIN partners pt ON pt.id = b.partner_id LEFT JOIN users u ON u.id = b.created_by
      WHERE b.deal_id = $1 AND b.company_id = $2 AND b.status = 'active' ORDER BY b.created_at DESC LIMIT 1`, [portal.dealId, portal.companyId]);
  if (!booking) notFound();
  await logPortal(portal, 'booking', booking.number);
  const [billing, schedule, { rows: [p] }] = await Promise.all([
    billingOf(portal.companyId), scheduleFor({ companyId: portal.companyId, timeZone: portal.zone }, portal.dealId),
    query('SELECT rera FROM projects WHERE id = $1 AND company_id = $2', [booking.projectId, portal.companyId]),
  ]);
  const { t, lang, dict, other, country } = await guestLang(portal.companyId, searchParams);
  return (
    <main className="print-page public">
      <I18nProvider lang={lang} country={country} dict={dict}><PrintBar other={other} back={`/portal/${token}`}>{t('Booking form {number} · choose “Save as PDF” in the print window to keep a copy.', { number: booking.number })}</PrintBar></I18nProvider>
      <BookingSheet t={t} lang={lang} booking={booking} billing={billing} schedule={schedule} rera={p?.rera} logoUrl={billing.hasLogo ? `/portal/${token}/logo` : null} />
    </main>
  );
}
