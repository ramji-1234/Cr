// A quotation, tax invoice or payment receipt laid out as an A4 page. Used by the in-app print view and
// by the customer's link; "Print / Save as PDF" in the browser turns it into a PDF.
import { amountInWords, computeTotals, inr as cash, stateName } from '@/lib/invoicing';
import { countryOf, isAbroad } from '@/lib/countries';
import { localeOf } from '@/lib/i18n/languages';
import { makeT } from '@/lib/i18n/translate';

const plain = makeT();
const day = (iso, lang, country) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString(localeOf(lang, countryOf(country).locale), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

function From({ billing, logoUrl, t }) {
  return (
    <div className="sheet-from">
      {logoUrl && <img src={logoUrl} alt="" className="sheet-logo" />}
      <div>
        <strong>{billing.legalName}</strong>
        {billing.address && <p>{billing.address}</p>}
        <p>{[billing.state && t(stateName(billing.state)), billing.phone, billing.email].filter(Boolean).join(' · ')}</p>
        {billing.gstin && <p>{t(countryOf(billing.country).taxId)} <b>{billing.gstin}</b>{billing.pan ? ` · ${t('PAN {pan}', { pan: billing.pan })}` : ''}</p>}
      </div>
    </div>
  );
}

function To({ customer, label, t, country }) {
  return (
    <div className="sheet-to">
      <small>{label}</small>
      <strong>{customer.name}</strong>
      {customer.address && <p>{customer.address}</p>}
      <p>{[customer.phone, customer.email].filter(Boolean).join(' · ')}</p>
      {customer.gstin && <p>{t(countryOf(country).taxId)} <b>{customer.gstin}</b></p>}
      {customer.state && <p>{t('Place of supply: {stateName} ({state})', { stateName: t(stateName(customer.state)), state: customer.state })}</p>}
    </div>
  );
}

export function DocSheet({ doc, billing, logoUrl, t = plain, lang = 'en' }) {
  // Outside India: one tax with the country's own name, no HSN codes, and the total keeps its cents.
  const { country } = billing, abroad = isAbroad(country), { tax, bankCode, locale } = countryOf(country);
  const inr = n => cash(n, country), num = n => (Number(n) || 0).toLocaleString(locale, { maximumFractionDigits: 2, minimumFractionDigits: abroad ? 2 : 0 });
  const x = computeTotals(doc.items, { intra: doc.totals?.intra !== false, cents: abroad });
  const invoice = doc.kind === 'invoice';
  const title = invoice ? (billing.gstin && (!abroad || country === 'AU') ? t('Tax Invoice') : t('Invoice')) : t('Quotation');
  return (
    <article className="sheet">
      {doc.status === 'cancelled' && <div className="sheet-stamp">{t('Cancelled')}</div>}
      {invoice && doc.status === 'draft' && <div className="sheet-stamp draft">{t('Draft')}</div>}
      <header className="sheet-head">
        <From t={t} billing={billing} logoUrl={logoUrl} />
        <div className="sheet-title">
          <h1>{title}</h1>
          <p><span>{t('No.')}</span> <b>{doc.number ?? t('Not issued yet')}</b></p>
          <p><span>{t('Date')}</span> {day(doc.issueDate, lang, country)}</p>
          {doc.dueDate && <p><span>{invoice ? t('Due by') : t('Valid until')}</span> {day(doc.dueDate, lang, country)}</p>}
        </div>
      </header>
      <To t={t} country={country} customer={doc.customer} label={invoice ? t('Bill to') : t('Prepared for')} />
      <table className="sheet-items doc-items">
        <thead><tr><th>#</th><th>{t('Item')}</th>{!abroad && <th>HSN/SAC</th>}<th className="r">{t('Qty')}</th><th className="r">{t('Rate')}</th><th className="r">{t('Disc.')}</th><th className="r">{t('Taxable')}</th><th className="r">{abroad ? t(tax) : 'GST'}</th><th className="r">{t('Amount')}</th></tr></thead>
        <tbody>
          {x.lines.map((l, i) => (
            <tr key={i}><td>{i + 1}</td><td>{l.name}{(l.hsn || l.discount > 0) && <small className="doc-more">{[l.hsn && t('HSN/SAC {hsn}', { hsn: l.hsn }), l.discount > 0 && t('{discount}% off', { discount: l.discount })].filter(Boolean).join(' · ')}</small>}</td>{!abroad && <td>{l.hsn}</td>}<td className="r">{abroad ? Number(l.qty) || 0 : num(l.qty)}{l.unit ? ` ${l.unit}` : ''}</td><td className="r">{num(l.rate)}</td>
              <td className="r">{l.discount ? `${l.discount}%` : '–'}</td><td className="r">{num(l.taxable)}</td><td className="r">{l.gst}%</td><td className="r">{num(l.amount)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="sheet-bottom">
        <div className="sheet-tax">
          {!abroad && x.tax > 0 && (
            <table>
              <thead><tr><th>GST</th><th className="r">{t('Taxable')}</th>{x.intra ? <><th className="r">CGST</th><th className="r">SGST</th></> : <th className="r">IGST</th>}</tr></thead>
              <tbody>{x.byRate.filter(r => r.rate).map(r => (
                <tr key={r.rate}><td>{r.rate}%</td><td className="r">{num(r.taxable)}</td>{x.intra ? <><td className="r">{num(r.cgst)}</td><td className="r">{num(r.sgst)}</td></> : <td className="r">{num(r.igst)}</td>}</tr>
              ))}</tbody>
            </table>
          )}
          {!abroad && <p className="sheet-words"><small>{t('Amount in words')}</small>{amountInWords(x.total, lang)}</p>}
        </div>
        <dl className="sheet-totals">
          <div><dt>{t('Total before tax')}</dt><dd>{inr(x.taxable)}</dd></div>
          {x.discount > 0 && <div><dt>{t('Discount given')}</dt><dd>{inr(x.discount)}</dd></div>}
          {abroad ? (x.tax > 0 && <div><dt>{t(tax)}</dt><dd>{inr(x.tax)}</dd></div>) : x.intra ? <><div><dt>CGST</dt><dd>{inr(x.cgst)}</dd></div><div><dt>SGST</dt><dd>{inr(x.sgst)}</dd></div></> : <div><dt>IGST</dt><dd>{inr(x.igst)}</dd></div>}
          {x.roundOff !== 0 && <div><dt>{t('Round off')}</dt><dd>{inr(x.roundOff)}</dd></div>}
          <div className="grand"><dt>{t('Total')}</dt><dd>{inr(x.total)}</dd></div>
          {invoice && doc.paid > 0 && <><div><dt>{t('Received')}</dt><dd>{inr(doc.paid)}</dd></div><div className="grand"><dt>{t('Balance due')}</dt><dd>{inr(Math.max(0, x.total - doc.paid))}</dd></div></>}
        </dl>
      </div>
      {(doc.notes || doc.terms) && (
        <div className="sheet-notes">
          {doc.notes && <div><small>{t('Notes')}</small><p>{doc.notes}</p></div>}
          {doc.terms && <div><small>{t('Terms')}</small><p>{doc.terms}</p></div>}
        </div>
      )}
      <footer className="sheet-foot">
        {(billing.accountNumber || billing.upi) && (
          <div className="sheet-bank"><small>{t('Pay to')}</small>
            {billing.accountNumber && <p>{t(abroad ? '{accountName} · Account {accountNumber} · {bankCode} {ifsc}' : '{accountName} · A/c {accountNumber} · IFSC {ifsc}', { bankCode: t(bankCode), accountName: billing.accountName || billing.legalName, accountNumber: billing.accountNumber, ifsc: billing.ifsc })}{billing.bankName ? ` · ${billing.bankName}` : ''}{billing.branch ? `, ${billing.branch}` : ''}</p>}
            {billing.upi && <p>{t.rich('UPI: {upi}', { upi: <b>{billing.upi}</b> })}</p>}
          </div>
        )}
        <div className="sheet-sign"><span>{t('For {legalName}', { legalName: billing.legalName })}</span><span className="line">{t('Authorised signatory')}</span></div>
      </footer>
      <p className="sheet-made">{t(!abroad && invoice && !billing.gstin ? 'Not registered under GST. Made with TAG CRM' : 'Made with TAG CRM')}</p>
    </article>
  );
}

export function ReceiptSheet({ payment, deal, billing, logoUrl, t = plain, lang = 'en' }) {
  const { country } = billing, abroad = isAbroad(country), inr = n => cash(n, country);
  return (
    <article className="sheet receipt">
      <header className="sheet-head">
        <From t={t} billing={billing} logoUrl={logoUrl} />
        <div className="sheet-title"><h1>{t('Payment Receipt')}</h1><p><span>{t('No.')}</span> <b>{payment.receiptNumber}</b></p><p><span>{t('Date')}</span> {day(payment.paidOn, lang, country)}</p></div>
      </header>
      <div className="receipt-body">
        <p>{t.rich(abroad ? 'Received with thanks from {customerName} the sum of {amount} by {mode}' : 'Received with thanks from {customerName} the sum of {amount} ({x}) by {mode}', { customerName: <b>{payment.customerName}</b>, amount: <b>{inr(payment.amount)}</b>, x: amountInWords(payment.amount, lang), mode: <b>{t(payment.mode)}</b> })}{payment.reference ? <> {t.rich('(ref. {reference})', { reference: <b>{payment.reference}</b> })}</> : null}
          {payment.instalmentName ? <> {t.rich('towards {instalmentName}', { instalmentName: <b>{t.msg(payment.instalmentName)}</b> })}</> : null}{payment.invoiceNumber ? <> {t.rich('against invoice {invoiceNumber}', { invoiceNumber: <b>{payment.invoiceNumber}</b> })}</> : null} {t.rich('for {title}.', { title: <b>{deal.title}</b> })}</p>
        {payment.note && <p className="hint">{payment.note}</p>}
      </div>
      <footer className="sheet-foot"><div /><div className="sheet-sign"><span>{t('For {legalName}', { legalName: billing.legalName })}</span><span className="line">{t('Authorised signatory')}</span></div></footer>
      <p className="sheet-made">{t('Made with TAG CRM')}</p>
    </article>
  );
}
