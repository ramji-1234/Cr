// The booking form as an A4 page: company, buyers, unit, price breakdown, payment plan, partner and signatures.
import { amountInWords, inr as cash } from '@/lib/invoicing';
import { countryOf, isAbroad } from '@/lib/countries';
import { bookingTotals } from '@/lib/realty-kinds';
import { localeOf } from '@/lib/i18n/languages';
import { makeT } from '@/lib/i18n/translate';

const plain = makeT();
const dayIn = (iso, lang, country) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString(localeOf(lang, countryOf(country).locale), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export function BookingSheet({ booking: b, billing, logoUrl, schedule, rera, t = plain, lang = 'en' }) {
  const item = bookingTotals(b.price);
  const { country } = billing, abroad = isAbroad(country), tax = abroad ? t(countryOf(country).tax) : 'GST';
  const inr = n => cash(n, country), day = iso => dayIn(iso, lang, country);
  const u = b.unit ?? {};
  return (
    <article className="sheet booking-sheet">
      {b.status === 'cancelled' && <div className="sheet-stamp">{t('Cancelled')}</div>}
      <header className="sheet-head">
        <div className="sheet-from">
          {logoUrl && <img src={logoUrl} alt="" className="sheet-logo" />}
          <div><strong>{billing.legalName}</strong>{billing.address && <p>{billing.address}</p>}
            <p>{[billing.phone, billing.email].filter(Boolean).join(' · ')}</p>{billing.gstin && <p>{t(countryOf(country).taxId)} <b>{billing.gstin}</b></p>}</div>
        </div>
        <div className="sheet-title"><h1>{t('Booking Form')}</h1><p><span>{t('No.')}</span> <b>{b.number}</b></p><p><span>{t('Date')}</span> {day(b.bookingDate)}</p></div>
      </header>

      <h3 className="sheet-h">{t('Unit')}</h3>
      <table className="sheet-kv"><tbody>
        <tr><th>{t('Project')}</th><td>{u.project}{rera ? t(' (RERA {rera})', { rera }) : ''}</td><th>{t('Unit')}</th><td><b>{u.name}</b></td></tr>
        <tr><th>{t('Type')}</th><td>{u.kind || '–'}</td><th>{t('Floor')}</th><td>{u.floor === 0 ? t('Ground') : u.floor ?? '–'}</td></tr>
        <tr><th>{t('Carpet area')}</th><td>{u.carpet ? t('{carpet} sq ft', { carpet: Number(u.carpet).toLocaleString(countryOf(country).locale) }) : '–'}</td><th>{t('Facing')}</th><td>{t(u.facing) || '–'}</td></tr>
      </tbody></table>

      <h3 className="sheet-h">{b.buyers.length > 1 ? t('Buyers') : t('Buyer')}</h3>
      <table className="sheet-items"><thead><tr><th>#</th><th>{t('Name')}</th><th>{t('Phone / email')}</th>{!abroad && <th>PAN</th>}<th>{t('Address')}</th></tr></thead>
        <tbody>{b.buyers.map((x, i) => <tr key={i}><td>{i + 1}</td><td><b>{x.name}</b>{x.relation ? <small> ({x.relation})</small> : null}</td><td>{[x.phone, x.email].filter(Boolean).join(' · ')}</td>{!abroad && <td>{x.pan}</td>}<td>{x.address}</td></tr>)}</tbody></table>

      <div className="sheet-bottom">
        <div className="sheet-tax">
          <h3 className="sheet-h">{t('Price')}</h3>
          <table><tbody>
            {item.parts.map(p => <tr key={p.key}><td>{t(p.label)}</td><td className="r">{inr(p.amount)}</td></tr>)}
            <tr><td><b>{t('Agreement value')}</b></td><td className="r"><b>{inr(item.agreement)}</b></td></tr>
            <tr><td>{tax} {item.gstPct}%</td><td className="r">{inr(item.gst)}</td></tr>
          </tbody></table>
          {!abroad && <p className="sheet-words"><small>{t('Total in words')}</small>{amountInWords(item.total, lang)}</p>}
          {item.government > 0 && <p className="sheet-words"><small>{t('Paid by the buyer to the government (estimate, not included above)')}</small>{[item.stamp > 0 && t('Stamp duty {amount}', { amount: inr(item.stamp) }), item.registration > 0 && t('Registration {amount}', { amount: inr(item.registration) })].filter(Boolean).join(' · ')}</p>}
        </div>
        <dl className="sheet-totals">
          <div><dt>{t('Agreement value')}</dt><dd>{inr(item.agreement)}</dd></div>
          <div><dt>{tax}</dt><dd>{inr(item.gst)}</dd></div>
          <div className="grand"><dt>{t('Total')}</dt><dd>{inr(item.total)}</dd></div>
          {schedule?.received > 0 && <><div><dt>{t('Received so far')}</dt><dd>{inr(schedule.received)}</dd></div><div className="grand"><dt>{t('Balance')}</dt><dd>{inr(Math.max(0, item.total - schedule.received))}</dd></div></>}
        </dl>
      </div>

      {schedule?.instalments?.length > 0 && <>
        <h3 className="sheet-h">{t('Payment plan')}</h3>
        <table className="sheet-items"><thead><tr><th>#</th><th>{t('Payment')}</th><th>{t('Due')}</th><th className="r">%</th><th className="r">{t('Amount')}</th><th className="r">{t('Received')}</th></tr></thead>
          <tbody>{schedule.instalments.map((i, n) => <tr key={i.id}><td>{n + 1}</td><td>{t.msg(i.name)}</td><td>{day(i.dueDate)}</td><td className="r">{item.total ? Math.round((i.amount / item.total) * 1000) / 10 : 0}%</td><td className="r">{inr(i.amount)}</td><td className="r">{i.paid ? inr(i.paid) : '–'}</td></tr>)}</tbody></table>
      </>}

      {(b.partnerName || b.notes) && (
        <div className="sheet-notes">
          {b.partnerName && <div><small>{t('Channel partner')}</small><p>{b.partnerName}{b.partnerFirm ? `, ${b.partnerFirm}` : ''}</p></div>}
          {b.notes && <div><small>{t('Special terms')}</small><p>{b.notes}</p></div>}
        </div>
      )}
      {billing.terms && <div className="sheet-notes"><div><small>{t('Terms')}</small><p>{billing.terms}</p></div></div>}
      <footer className="sheet-foot booking-signs">
        {b.buyers.map((x, i) => <div key={i} className="sheet-sign"><span>{x.name}</span><span className="line">{i === 0 ? t('Buyer') : t('Co-applicant')}</span></div>)}
        <div className="sheet-sign"><span>{t('For {legalName}', { legalName: billing.legalName })}</span><span className="line">{t('Authorised signatory')}</span></div>
      </footer>
      <p className="sheet-made">{t('Made with TAG CRM')}</p>
    </article>
  );
}
