import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { logPortal, portalByToken, portalData, portalEmailHint, portalUnlocked } from '@/lib/portal';
import { money } from '@/lib/deals';
import Icon from '../../components/icons';
import { CodeGate, SupportForm } from './portal-ui';
import { guestLang } from '@/lib/i18n/server';
import { localeOf } from '@/lib/i18n/languages';
import GuestLang from '@/app/components/guest-lang';
import { I18nProvider } from '@/app/components/ui';
import { intlNumber } from '@/lib/phone';
import { countryOf } from '@/lib/countries';

// The customer's own page for one deal: what they bought, payments, receipts, quotes and invoices, documents,
// appointments and support. No sign-in: the long random link is the key (optionally plus an emailed code).
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params, searchParams }) {
  const { token } = await params;
  const portal = await portalByToken(token);
  const { t } = await guestLang(portal?.companyId, searchParams);
  return { title: portal ? t('Your account · {companyName}', { companyName: portal.companyName }) : t('Link not found'), robots: { index: false, follow: false } };
}

const STATE = { paid: ['Paid', 'paid'], part: ['Part paid', 'part'], due: ['Upcoming', 'due'], overdue: ['Overdue', 'overdue'] };
const TICKET = { open: 'Received', in_progress: 'Being worked on', waiting: 'Waiting for you', closed: 'Done' };
const DOC = { sent: 'Waiting for your reply', accepted: 'Accepted', rejected: 'Declined', issued: 'Issued' };
const VISIT = { scheduled: 'Booked', done: 'Done', no_show: 'Missed' };

export default async function Portal({ params, searchParams }) {
  const { token } = await params;
  const portal = await portalByToken(token);
  const { t, lang, dict, other, country } = await guestLang(portal?.companyId, searchParams);
  if (!portal) {
    return (
      <main className="pp pp-ended"><div className="pp-card"><h1>{t('This link isn’t active')}</h1>
        <p>{t('It may have been switched off or replaced. Please ask your contact for a new link.')}</p></div></main>
    );
  }
  const brand = <span className="pp-brand">{portal.companyName}</span>;
  if (!(await portalUnlocked(portal))) {
    return (
      <main className="pp">
        <header className="pp-top">{brand}</header>
        <div className="pp-wrap"><I18nProvider lang={lang} country={country} dict={dict}><CodeGate token={token} name={portal.leadName?.split(' ')[0]} emailHint={portalEmailHint(portal)} /></I18nProvider><p className="portal-foot"><GuestLang to={other} /></p></div>
      </main>
    );
  }
  // The company's own team opening the link isn't counted as the customer.
  const viewer = await currentUser().catch(() => null);
  if (viewer?.companyId !== portal.companyId) await logPortal(portal, 'open');
  const data = await portalData(portal);
  const zone = portal.zone || 'Asia/Kolkata';
  const cash = n => money(n, false, country);
  const day = iso => new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString(localeOf(lang, countryOf(country).locale), { day: 'numeric', month: 'short', year: 'numeric', ...(iso.length === 10 ? {} : { timeZone: zone }) });
  const when = iso => new Date(iso).toLocaleString(localeOf(lang, countryOf(country).locale), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone });
  const { schedule: s, terms } = data;
  const balance = Math.max(0, (s.planned || data.booking?.total || 0) - s.received);
  const first = data.customer.name?.split(' ')[0];
  const contact = data.contact;
  const upcoming = data.visits.filter(v => v.status === 'scheduled' && new Date(v.scheduledAt) > new Date());
  const past = data.visits.filter(v => !upcoming.includes(v)).slice(0, 3);

  return (
    <main className="pp portal">
      <header className="pp-top">
        <span className="pp-brand">{data.company.hasLogo && <img src={`/portal/${token}/logo`} alt="" />}{data.company.name}</span>
        {contact?.phone && <a className="pp-top-call" href={`tel:${contact.phone}`}><Icon name="phone" size={16} />{t('Call')}</a>}
      </header>
      <div className="pp-wrap">
        <section className="portal-hello">
          <span className="pp-for">{t('Your account')}</span>
          <h1>{t('Hello')}{first ? `, ${first}` : ''}</h1>
          <p>{data.booking ? `${data.booking.projectName ?? ''} ${data.booking.unit?.name ?? ''}`.trim() || data.deal.title : data.deal.title}</p>
        </section>

        <div className="pp-facts">
          <div><small>{data.booking ? t('Booking value') : t('Total')}</small><strong>{cash(data.booking?.total || s.planned || data.deal.value)}</strong></div>
          <div><small>{t('Paid so far')}</small><strong>{cash(s.received)}</strong></div>
          <div><small>{s.overdue > 0 ? t('Overdue now') : t('Balance')}</small><strong className={s.overdue > 0 ? 'portal-red' : ''}>{cash(s.overdue > 0 ? s.overdue : balance)}</strong></div>
        </div>

        {data.booking && (
          <section className="pp-sec">
            <h2>{t('Your booking')}</h2>
            <div className="pp-file">
              <span className="pp-file-ic"><Icon name="building" /></span>
              <span className="grow"><strong>{[data.booking.projectName, data.booking.unit?.name].filter(Boolean).join(' · ')}</strong>
                <small>{[data.booking.unit?.kind, data.booking.unit?.carpet && t('{carpet} sq ft carpet', { carpet: data.booking.unit.carpet }), t('Booking {number}', { number: data.booking.number }), t('booked {date}', { date: day(data.booking.bookingDate) })].filter(Boolean).join(' · ')}</small></span>
              <a className="pp-btn ghost" href={`/portal/${token}/booking`}><Icon name="file" />{t('Booking form')}</a>
            </div>
          </section>
        )}

        {s.instalments.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Payment schedule')}</h2>
            <ul className="portal-list">
              {s.instalments.map(i => (
                <li key={i.id}>
                  <span className="grow"><strong>{t.msg(i.name)}</strong><small>{t('Due {date}', { date: day(i.dueDate) })}{i.paid > 0 && i.state !== 'paid' ? ` · ${t('{amount} paid', { amount: cash(i.paid) })}` : ''}</small></span>
                  <span className="portal-amt">{cash(i.amount)}</span>
                  <span className={'portal-pill ' + STATE[i.state][1]}>{t(STATE[i.state][0])}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {s.payments.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Payments and receipts')}</h2>
            <ul className="portal-list">
              {s.payments.map(p => (
                <li key={p.id}>
                  <span className="grow"><strong>{cash(p.amount)}</strong><small>{[day(p.paidOn), t(p.mode), p.instalmentName && t.msg(p.instalmentName)].filter(Boolean).join(' · ')}</small></span>
                  <a className="pp-btn ghost" href={`/portal/${token}/receipt/${p.id}`}><Icon name="download" />{t('Receipt')}{p.receiptNumber ? ` ${p.receiptNumber.split('/').pop()}` : ''}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.documents.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Quotations and invoices')}</h2>
            <ul className="portal-list">
              {data.documents.map(d => (
                <li key={d.id}>
                  <span className="grow"><strong>{d.kind === 'quote' ? t('Quotation') : t('Invoice')} {d.number}</strong>
                    <small>{[day(d.issueDate), cash(d.total), d.dueDate && d.kind === 'invoice' && t('due {date}', { date: day(d.dueDate) })].filter(Boolean).join(' · ')}</small></span>
                  <span className={'portal-pill ' + (d.status === 'sent' ? 'due' : d.status === 'rejected' ? 'overdue' : 'paid')}>{t(DOC[d.status] ?? d.status)}</span>
                  <a className="pp-btn ghost" href={`/d/${d.token}`}>{d.kind === 'quote' && d.status === 'sent' ? t('Review') : t('Open')}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.files.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Documents')}</h2>
            <div className="pp-files">
              {data.files.map(f => (
                <div key={f.id} className="pp-file">
                  <span className="pp-file-ic"><Icon name={f.mime?.startsWith('image/') ? 'image' : 'file'} /></span>
                  <span className="grow"><strong>{f.name}</strong><small>{t('{kind} · {ceil} KB', { kind: t(f.kind), ceil: Math.ceil(f.size / 1024) })}</small></span>
                  <a className="pp-btn ghost" href={`/portal/${token}/file/${f.id}`} target="_blank" rel="noopener noreferrer">{t('Open')}</a>
                </div>
              ))}
            </div>
          </section>
        )}

        {(upcoming.length > 0 || past.length > 0) && (
          <section className="pp-sec">
            <h2>{t(terms.Meetings)}</h2>
            <ul className="portal-list">
              {[...upcoming, ...past].map(v => (
                <li key={v.id}>
                  <span className="grow"><strong>{when(v.scheduledAt)}</strong>
                    <small>{[v.projectName, v.hostName && t('with {hostName}', { hostName: v.hostName }), v.pickup && v.status === 'scheduled' && t('pickup from {pickupAddress}', { pickupAddress: v.pickupAddress })].filter(Boolean).join(' · ')}</small></span>
                  <span className={'portal-pill ' + (v.status === 'done' ? 'paid' : v.status === 'no_show' ? 'overdue' : 'due')}>{t(VISIT[v.status] ?? v.status)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="pp-sec">
          <h2>{t('Need help?')}</h2>
          {data.tickets.length > 0 && (
            <ul className="portal-list" style={{ marginBottom: 12 }}>
              {data.tickets.map(x => (
                <li key={x.id}>
                  <span className="grow"><strong>#{x.number} {x.subject}</strong><small>{t('Sent {date}', { date: day(x.createdAt) })}{x.closedAt ? ` · ${t('done {date}', { date: day(x.closedAt) })}` : ''}</small></span>
                  <span className={'portal-pill ' + (x.status === 'closed' ? 'paid' : x.status === 'waiting' ? 'overdue' : 'due')}>{t(TICKET[x.status] ?? x.status)}</span>
                </li>
              ))}
            </ul>
          )}
          <I18nProvider lang={lang} country={country} dict={dict}><SupportForm token={token} /></I18nProvider>
        </section>

        {contact && (
          <section className="pp-sec">
            <div className="pp-agent portal-contact">
              <div><small>{t('Your contact')}</small><strong>{contact.name}</strong><span>{data.company.name}</span></div>
              <div className="row-gap">
                {contact.phone && <a className="pp-btn wa" href={`https://wa.me/${intlNumber(contact.phone, country)}?text=${encodeURIComponent(t('Hi {name}, this is {me}.', { name: contact.name.split(' ')[0], me: data.customer.name }))}`}><Icon name="whatsapp" />WhatsApp</a>}
                {contact.phone && <a className="pp-btn ghost" href={`tel:${contact.phone}`}><Icon name="phone" />{t('Call')}</a>}
              </div>
            </div>
          </section>
        )}
        <p className="portal-foot">{t('This page is private to you. Don’t forward the link. · {name}', { name: data.company.name })}{other && <> · <GuestLang to={other} /></>}</p>
      </div>
    </main>
  );
}
