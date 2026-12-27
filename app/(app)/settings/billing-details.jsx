'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useSession, useToast, useT } from '../../components/ui';
import { countryOf, isAbroad } from '@/lib/countries';
import { GST_STATES } from '@/lib/invoicing';

const FIELDS = [
  ['legalName', 'Legal name', 'As on your GST registration'], ['gstin', 'GSTIN', 'Leave empty if not registered'], ['pan', 'PAN', ''],
  ['phone', 'Phone', ''], ['email', 'Email', ''], ['bankName', 'Bank', ''], ['accountName', 'Account name', ''], ['accountNumber', 'Account number', ''],
  ['ifsc', 'IFSC', ''], ['branch', 'Branch', ''], ['upi', 'UPI ID', 'e.g. sunrisehomes@hdfcbank'],
  ['quotePrefix', 'Quotation numbers start with', 'QT'], ['invoicePrefix', 'Invoice numbers start with', 'INV'], ['receiptPrefix', 'Receipt numbers start with', 'RC'],
];

// Outside India: the country's own tax number and bank code, and no PAN, state, UPI or GST rules.
const FIELDS_ABROAD = ({ taxId, bankCode }) => [
  ['legalName', 'Legal name', 'As on your business registration'], ['gstin', taxId, 'Leave empty if not registered'], ['phone', 'Phone', ''], ['email', 'Email', ''],
  ['bankName', 'Bank', ''], ['accountName', 'Account name', ''], ['accountNumber', 'Account number', ''], ['ifsc', bankCode, ''], ...FIELDS.slice(-3),
];

// The company details printed on quotations, invoices and receipts. Owners and admins.
export default function BillingDetails() {
  const t = useT();
  const { country } = useSession();
  const abroad = isAbroad(country), fields = abroad ? FIELDS_ABROAD(countryOf(country)) : FIELDS, top = abroad ? 4 : 5;
  const toast = useToast();
  const [b, setB] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/company/billing').then(d => setB(d.billing)).catch(() => setB(false)); }, []);
  if (!b) return null;
  const set = (k, v) => setB(x => ({ ...x, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api('/api/company/billing', { method: 'PUT', body: b }); setB(r.billing); toast(t('Billing details saved')); } catch (err) { toast(err.message, true); }
    setBusy(false);
  }
  return (
    <section className="card settings-card channels-card">
      <div className="card-head"><div className="head-ico"><Icon name="file" /></div><div><h2>{t('Billing details')}</h2>
        <span className="hint">{t('Printed on quotations, invoices and receipts. Your logo comes from Company above.')}</span></div></div>
      <form method="post" className="card-pad" onSubmit={save}>
        <div className="form-grid billing-grid">
          {fields.slice(0, top).map(([k, l, h]) => <Field key={k} k={k} label={t(l)} hint={t(h)} value={b[k] ?? ''} set={set} />)}
          {!abroad && <div className="field"><label className="label" htmlFor="bd-state">{t('State')}</label>
            <select id="bd-state" className="select" value={b.state ?? ''} onChange={e => set('state', e.target.value)}><option value="">{t('Choose…')}</option>{GST_STATES.map(([c, n]) => <option key={c} value={c}>{t(n)} ({c})</option>)}</select>
            <small className="hint">{t('Decides CGST + SGST or IGST.')}</small></div>}
          <div className="full field"><label className="label" htmlFor="bd-address">{t('Address')}</label><textarea id="bd-address" className="textarea" rows={2} value={b.address ?? ''} onChange={e => set('address', e.target.value)} /></div>
          {fields.slice(top).map(([k, l, h]) => <Field key={k} k={k} label={t(l)} hint={t(h)} value={b[k] ?? ''} set={set} />)}
          <div className="full field"><label className="label" htmlFor="bd-terms">{t('Standard terms')}</label><textarea id="bd-terms" className="textarea" rows={3} value={b.terms ?? ''} onChange={e => set('terms', e.target.value)} placeholder={t('e.g. Prices valid for 15 days. 10% booking amount. Stamp duty and registration extra.')} /></div>
        </div>
        <button className="btn btn-primary" disabled={busy} style={{ marginTop: 14 }}>{busy ? t('Saving…') : t('Save billing details')}</button>
      </form>
    </section>
  );
}

function Field({ k, label, hint, value, set }) {
  return (
    <div className="field"><label className="label" htmlFor={'bd-' + k}>{label}</label>
      <input id={'bd-' + k} className="input" value={value} onChange={e => set(k, e.target.value)} placeholder={hint && /^[A-Z]+$/.test(hint) ? hint : ''} />
      {hint && !/^[A-Z]+$/.test(hint) && <small className="hint">{hint}</small>}</div>
  );
}
