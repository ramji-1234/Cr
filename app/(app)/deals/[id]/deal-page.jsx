'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '../../../components/icons';
import { Empty, Modal, api, isAdmin, relativeTime, useSession, useToast, useT } from '../../../components/ui';
import { dealSetupOf, money } from '@/lib/deals';
import { setupOf } from '@/lib/industries';
import { DEFAULT_GST, FILE_KINDS, GST_RATES, GST_STATES, INVOICE_STATUS, QUOTE_STATUS, computeTotals, inr } from '@/lib/invoicing';
import { DealEditor, DealStatus, dateText, todayISO } from '../../deal-editor';
import { TicketDialog, TicketForm, TicketRow } from '../../tickets/ticket-ui';
import PortalDialog from './portal-card';
import { countryOf, isAbroad } from '@/lib/countries';

export default function DealPage({ id }) {
  const t = useT();
  const user = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const [deal, setDeal] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const load = useCallback(() => api(`/api/deals/${id}`).then(d => setDeal(d.deal)).catch(e => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const tabs = [['billing', 'Quotes & invoices'], ['payments', 'Payments'], ['after', 'After sale'], ['support', 'Support']];
  const tab = tabs.some(([t]) => t === params.get('tab')) ? params.get('tab') : 'billing';

  if (error) return <div className="card"><Empty icon="alert" title={t('Deal not found')}>{t.msg(error)} <Link href="/deals">{t('Back to deals')}</Link></Empty></div>;
  if (!deal) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  const { stages } = dealSetupOf(user);
  const canWork = user.access.active;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow"><Link href="/deals">{t('Deals')}</Link></div>
          <h1>{deal.title}</h1>
          <p className="deal-sub"><DealStatus deal={deal} stages={stages} /> <b>{money(deal.value)}</b>
            {[deal.leadName && `· ${deal.leadName}`, deal.accountName && `· ${deal.accountName}`, deal.ownerName && `· ${deal.ownerName}`].filter(Boolean).join(' ')}</p>
        </div>
        <div className="row-gap">
          {deal.leadId && <Link className="btn" href={`/?lead=${deal.leadId}`}><Icon name="phone" />{t('Open lead')}</Link>}
          <button className="btn" onClick={() => setSharing(true)}><Icon name="share" />{t('Customer page')}</button>
          {canWork && <button className="btn" onClick={() => setEditing(true)}><Icon name="edit" />{t('Edit deal')}</button>}
        </div>
      </div>
      {deal.bookingId && <BookingStrip id={deal.bookingId} onChanged={load} />}
      <div className="report-tabs" role="tablist" aria-label={t('Deal')}>
        {tabs.map(([x, l]) => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? 'on' : ''} onClick={() => router.replace(`/deals/${id}${x === 'billing' ? '' : `?tab=${x}`}`, { scroll: false })}>{t(l)}</button>)}
      </div>
      {tab === 'billing' && <Documents deal={deal} canWork={canWork} />}
      {tab === 'payments' && <Payments deal={deal} canWork={canWork} />}
      {tab === 'after' && <AfterSale deal={deal} canWork={canWork} onChanged={load} />}
      {tab === 'support' && <Support deal={deal} canWork={canWork} />}
      {sharing && <PortalDialog deal={deal} canWork={canWork} onClose={() => setSharing(false)} />}
      {editing && <DealEditor deal={deal} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} onDeleted={() => router.push('/deals')} />}
    </>
  );
}

// The booking behind this deal (real estate): unit, number, form, and cancelling it (admins).
function BookingStrip({ id, onChanged }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [b, setB] = useState(null);
  useEffect(() => { api(`/api/bookings/${id}`).then(d => setB(d.booking)).catch(() => {}); }, [id]);
  async function cancel() {
    const reason = window.prompt(t('Cancel booking {number}? {name} goes back on sale. Payments already recorded stay on this deal.\n\nWhy is it being cancelled?', { number: b.number, name: b.unit.name }));
    if (!reason) return;
    try { await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { cancel: true, reason } }); toast(t('Booking cancelled; the unit is available again')); onChanged(); }
    catch (e) { toast(e.message, true); }
  }
  if (!b) return null;
  return (
    <div className="notice info booking-strip"><Icon name="building" />
      <div className="grow">{t.rich('{b} · booking {number} on {date}', { b: <b>{b.unit.project} {b.unit.name}</b>, number: b.number, date: dateText(b.bookingDate) })}{b.partnerName ? ` · ${t('via {partnerName}', { partnerName: b.partnerName })}` : ''}</div>
      <a className="btn btn-sm" href={`/print/booking/${b.id}`} target="_blank" rel="noopener noreferrer"><Icon name="file" />{t('Booking form')}</a>
      {isAdmin(user) && <button className="btn btn-sm btn-ghost danger-text" onClick={cancel}>{t('Cancel booking')}</button>}
    </div>
  );
}

// ---------- quotes and invoices ----------
function Documents({ deal, canWork }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const [billing, setBilling] = useState(null);
  const load = useCallback(() => api(`/api/deals/${deal.id}/documents`).then(setData).catch(e => toast(e.message, true)), [deal.id, toast]);
  useEffect(() => { load(); api('/api/company/billing').then(d => setBilling(d.billing)).catch(() => {}); }, [load]);

  async function act(doc, action) {
    try { await api(`/api/documents/${doc.id}/status`, { method: 'POST', body: { action } }); toast(action === 'issue' ? t('Invoice issued and numbered') : t('Updated')); load(); }
    catch (e) { toast(e.message, true); }
  }
  async function share(doc, channel) {
    const win = channel === 'whatsapp' ? window.open('', '_blank') : null;
    try {
      const r = await api(`/api/documents/${doc.id}/share`, { method: 'POST', body: { channel } });
      if (win && r.link) win.location = r.link; else win?.close();
      toast(channel === 'whatsapp' ? t('Opening WhatsApp…') : r.status === 'logged' ? t('Email isn’t connected yet, so it was only written to the log') : t('Emailed'));
      load();
    } catch (e) { win?.close(); toast(e.message, true); }
  }
  async function convert(doc) {
    try { await api(`/api/deals/${deal.id}/documents`, { method: 'POST', body: { kind: 'invoice', fromQuoteId: doc.id } }); toast(t('Draft invoice made from the quotation')); load(); }
    catch (e) { toast(e.message, true); }
  }
  async function remove(doc) {
    try { await api(`/api/documents/${doc.id}`, { method: 'DELETE' }); toast(t('Deleted')); load(); } catch (e) { toast(e.message, true); }
  }

  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  const noBilling = billing && !billing.gstin && !billing.address && isAdmin(user);
  return (
    <div className="stack">
      {noBilling && <div className="notice info"><Icon name="info" /><div className="grow">{t.rich('Add your GSTIN, address and bank details in {link} so they appear on quotations and invoices.', { link: <Link href="/settings">{t('Settings → Billing details')}</Link> })}</div></div>}
      <div className="card">
        <div className="card-head"><div className="head-ico"><Icon name="file" /></div><div className="grow"><h2>{t('Quotations and invoices')}</h2>
          <span className="hint">{t('GST is worked out for you. Open one to print it or save it as a PDF.')}</span></div>
          {canWork && <div className="row-gap">
            <button className="btn btn-sm" onClick={() => setEditing({ kind: 'quote', customer: data.customer })}><Icon name="plus" />{t('Quotation')}</button>
            <button className="btn btn-sm btn-primary" onClick={() => setEditing({ kind: 'invoice', customer: data.customer })}><Icon name="plus" />{t('Invoice')}</button>
          </div>}
        </div>
        {data.documents.length === 0 ? <Empty icon="file" title={t('Nothing yet')}>{t('Make a quotation with prices and GST, send it on WhatsApp, and turn it into an invoice when they agree.')}</Empty> : (
          <ul className="doc-list">
            {data.documents.map(d => {
              const label = d.kind === 'quote' ? QUOTE_STATUS[d.status] : d.status === 'issued' && d.paid >= d.totals.total ? 'Paid' : d.status === 'issued' && d.paid > 0 ? 'Part paid' : INVOICE_STATUS[d.status];
              const editable = (d.kind === 'quote' && !['accepted', 'rejected'].includes(d.status)) || (d.kind === 'invoice' && d.status === 'draft');
              return (
                <li key={d.id}>
                  <span className={'doc-kind ' + d.kind}>{d.kind === 'quote' ? t('Quote') : t('Invoice')}</span>
                  <span className="grow"><strong>{d.number ?? t('Draft')} · {inr(d.totals.total)}</strong>
                    <small>{[d.customer.name, dateText(d.issueDate), d.kind === 'invoice' && d.paid > 0 && t('received {amount}', { amount: inr(d.paid) }), d.sentAt && t('sent {time}', { time: relativeTime(d.sentAt) })].filter(Boolean).join(' · ')}</small></span>
                  <span className={'pill doc-status ' + d.status + (label === 'Paid' ? ' paid' : '')}>{t(label)}</span>
                  <span className="doc-actions">
                    <a className="btn btn-sm" href={`/print/doc/${d.id}`} target="_blank" rel="noopener noreferrer"><Icon name="eye" />{t('Open')}</a>
                    {canWork && editable && <button className="btn btn-sm" onClick={() => setEditing(d)}><Icon name="edit" />{t('Edit')}</button>}
                    {canWork && d.kind === 'invoice' && d.status === 'draft' && <button className="btn btn-sm btn-primary" onClick={() => act(d, 'issue')}>{t('Issue')}</button>}
                    {canWork && (d.kind === 'quote' || d.status === 'issued') && d.status !== 'cancelled' && <>
                      <button className="btn btn-sm btn-wa" onClick={() => share(d, 'whatsapp')}><Icon name="whatsapp" />WhatsApp</button>
                      <button className="btn btn-sm" onClick={() => share(d, 'email')}><Icon name="mail" />{t('Email')}</button>
                    </>}
                    {canWork && d.kind === 'quote' && d.status === 'sent' && <><button className="btn btn-sm" onClick={() => act(d, 'accepted')}>{t('Accepted')}</button><button className="btn btn-sm" onClick={() => act(d, 'rejected')}>{t('Rejected')}</button></>}
                    {canWork && d.kind === 'quote' && d.status === 'accepted' && <button className="btn btn-sm btn-primary" onClick={() => convert(d)}>{t('Make invoice')}</button>}
                    {canWork && isAdmin(user) && d.kind === 'invoice' && d.status === 'issued' && <button className="btn btn-sm btn-ghost danger-text" onClick={() => act(d, 'cancel')}>{t('Cancel')}</button>}
                    {canWork && (d.kind === 'quote' || d.status === 'draft') && <button className="icon-btn small" onClick={() => remove(d)} aria-label={t('Delete')}><Icon name="trash" size={14} /></button>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {editing && <DocEditor deal={deal} doc={editing} billing={billing ?? {}} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

// New lines start at the usual GST for the business: 5% for a flat under construction, 18% for most services.
// Outside India: the usual VAT or GST once the company has saved its tax number, otherwise no tax.
const blankItem = (industry, country, billing) => ({ name: '', hsn: '', qty: 1, unit: '', rate: '', discount: 0, gst: isAbroad(country) ? (billing.gstin && countryOf(country).usualTax) || 0 : DEFAULT_GST[industry] ?? 18 });

function DocEditor({ deal, doc, billing, onClose, onSaved }) {
  const t = useT();
  const itemHint = setupOf(useSession()).terms.kindHint; // "e.g. 2 & 3 BHK Apartments", "e.g. Monthly plan"…
  const toast = useToast();
  const { industry, country } = useSession();
  const abroad = isAbroad(country), { tax, taxId } = countryOf(country);
  const editing = Boolean(doc.id);
  const [customer, setCustomer] = useState({ name: '', phone: '', email: '', address: '', gstin: '', state: '', ...(doc.customer ?? {}) });
  const [items, setItems] = useState(doc.items?.length ? doc.items : [{ ...blankItem(industry, country, billing), name: deal.title, rate: deal.value || '' }]);
  const [dates, setDates] = useState({ issueDate: doc.issueDate ?? todayISO(), dueDate: doc.dueDate ?? '' });
  const [notes, setNotes] = useState(doc.notes ?? '');
  const [terms, setTerms] = useState(doc.terms ?? billing.terms ?? '');
  const [catalog, setCatalog] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/properties').then(d => setCatalog(d.properties ?? [])).catch(() => {}); }, []);
  const setC = (k, v) => setCustomer(c => ({ ...c, [k]: v }));
  const setI = (i, k, v) => setItems(l => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const intra = !customer.state || !billing.state || customer.state === billing.state;
  const totals = useMemo(() => computeTotals(items.map(i => ({ ...i, qty: Number(i.qty) || 0, rate: Number(i.rate) || 0 })), { intra, cents: abroad }), [items, intra, abroad]);
  const priceOf = p => { const m = String(p.price ?? '').toLowerCase().replace(/[₹$£,\s]|rs\.?/g, '').match(/^(\d+(?:\.\d+)?)(cr|crore|l|lac|lakh|k|m)?/); if (!m) return ''; return Number(m[1]) * ({ cr: 1e7, crore: 1e7, l: 1e5, lac: 1e5, lakh: 1e5, k: 1e3, m: 1e6 }[m[2]] ?? 1); };

  async function save() {
    setBusy(true);
    const body = { kind: doc.kind, customer, items: items.map(i => ({ ...i, qty: Number(i.qty), rate: Number(i.rate), discount: Number(i.discount) || 0, gst: Number(i.gst) })), ...dates, dueDate: dates.dueDate || null, notes, terms };
    try {
      if (editing) await api(`/api/documents/${doc.id}`, { method: 'PATCH', body }); else await api(`/api/deals/${deal.id}/documents`, { method: 'POST', body });
      toast(editing ? t('Saved') : doc.kind === 'quote' ? t('Quotation made') : t('Draft invoice made. Issue it to give it a number.'));
      onSaved();
    } catch (e) { toast(e.message, true); setBusy(false); }
  }

  return (
    <Modal title={t(editing ? doc.kind === 'quote' ? 'Edit quotation{x}' : 'Edit invoice{x}' : doc.kind === 'quote' ? 'New quotation{x}' : 'New invoice{x}', { x: doc.number ? ` ${doc.number}` : '' })} onClose={busy ? undefined : onClose} wide>
      <div className="stack doc-editor">
        <fieldset className="doc-fieldset"><legend>{t('Customer')}</legend>
          <div className="form-grid">
            <div className="field"><label className="label" htmlFor="dc-name">{t('Name')}</label><input id="dc-name" className="input" value={customer.name} onChange={e => setC('name', e.target.value)} /></div>
            <div className="field"><label className="label" htmlFor="dc-gst">{t(taxId)} <span className="opt">{t('for businesses')}</span></label><input id="dc-gst" className="input" value={customer.gstin} onChange={e => setC('gstin', e.target.value.toUpperCase())} placeholder={abroad ? '' : '27ABCDE1234F1Z5'} /></div>
            <div className="field"><label className="label" htmlFor="dc-phone">{t('Phone')}</label><input id="dc-phone" className="input" value={customer.phone} onChange={e => setC('phone', e.target.value)} /></div>
            <div className="field"><label className="label" htmlFor="dc-email">{t('Email')}</label><input id="dc-email" className="input" value={customer.email} onChange={e => setC('email', e.target.value)} /></div>
            {!abroad && <div className="field"><label className="label" htmlFor="dc-state">{t('State (place of supply)')}</label>
              <select id="dc-state" className="select" value={customer.state} onChange={e => setC('state', e.target.value)}><option value="">{t('Same as ours')}</option>{GST_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>}
            <div className="field"><label className="label" htmlFor="dc-addr">{t('Address')}</label><input id="dc-addr" className="input" value={customer.address} onChange={e => setC('address', e.target.value)} /></div>
          </div>
        </fieldset>
        <fieldset className="doc-fieldset"><legend>{t('Items')}</legend>
          <div className={'items-grid' + (abroad ? ' no-hsn' : '')}>
            <div className="items-head"><span>{t('Item')}</span>{!abroad && <span>HSN/SAC</span>}<span>{t('Qty')}</span><span>{t('Rate ₹')}</span><span>{t('Disc %')}</span><span>{abroad ? `${t(tax)} %` : 'GST'}</span><span className="r">{t('Amount')}</span><span /></div>
            {items.map((it, i) => (
              <div className="items-row" key={i}>
                <input className="input" value={it.name} onChange={e => setI(i, 'name', e.target.value)} placeholder={t(itemHint)} aria-label={t('Item')} />
                {!abroad && <input className="input" value={it.hsn} onChange={e => setI(i, 'hsn', e.target.value)} placeholder="9954" aria-label={t('HSN or SAC')} />}
                <input className="input" type="number" min="0" step="any" value={it.qty} onChange={e => setI(i, 'qty', e.target.value)} aria-label={t('Quantity')} />
                <input className="input" type="number" min="0" step="any" value={it.rate} onChange={e => setI(i, 'rate', e.target.value)} aria-label={t('Rate')} />
                <input className="input" type="number" min="0" max="100" step="any" value={it.discount} onChange={e => setI(i, 'discount', e.target.value)} aria-label={t('Discount %')} />
                {abroad ? <input className="input" type="number" min="0" max="50" step="any" value={it.gst} onChange={e => setI(i, 'gst', e.target.value)} aria-label={`${t(tax)} %`} />
                  : <select className="select" value={it.gst} onChange={e => setI(i, 'gst', Number(e.target.value))} aria-label={t('GST rate')}>{GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}</select>}
                <span className="r amount">{inr(totals.lines[i]?.amount)}</span>
                <button className="icon-btn small" disabled={items.length === 1} onClick={() => setItems(l => l.filter((_, j) => j !== i))} aria-label={t('Remove item')}><Icon name="x" size={14} /></button>
              </div>
            ))}
          </div>
          <div className="row-gap" style={{ marginTop: 10 }}>
            <button className="btn btn-sm" onClick={() => setItems(l => [...l, blankItem(industry, country, billing)])}><Icon name="plus" />{t('Add item')}</button>
            {catalog.length > 0 && <select className="select" style={{ width: 'auto' }} value="" onChange={e => { const p = catalog.find(x => x.id === e.target.value); if (p) setItems(l => [...l, { ...blankItem(industry, country, billing), name: [p.name, p.kind].filter(Boolean).join(' · '), rate: priceOf(p) }]); }} aria-label={t('Add from catalog')}>
              <option value="">{t('Add from catalog…')}</option>{catalog.map(p => <option key={p.id} value={p.id}>{p.name}{p.price ? ` · ${p.price}` : ''}</option>)}
            </select>}
          </div>
        </fieldset>
        <div className="doc-summary">
          <div className="form-grid">
            <div className="field"><label className="label" htmlFor="dc-date">{t('Date')}</label><input id="dc-date" className="input" type="date" value={dates.issueDate} onChange={e => setDates(d => ({ ...d, issueDate: e.target.value }))} /></div>
            <div className="field"><label className="label" htmlFor="dc-due">{doc.kind === 'quote' ? t('Valid until') : t('Due by')} <span className="opt">{t('optional')}</span></label><input id="dc-due" className="input" type="date" value={dates.dueDate} onChange={e => setDates(d => ({ ...d, dueDate: e.target.value }))} /></div>
            <div className="full field"><label className="label" htmlFor="dc-notes">{t('Notes')} <span className="opt">{t('optional')}</span></label><input id="dc-notes" className="input" value={notes} onChange={e => setNotes(e.target.value)} placeholder={t('e.g. Price includes parking')} /></div>
            <div className="full field"><label className="label" htmlFor="dc-terms">{t('Terms')}</label><textarea id="dc-terms" className="textarea" rows={2} value={terms} onChange={e => setTerms(e.target.value)} /></div>
          </div>
          <dl className="doc-totals">
            <div><dt>{t('Before tax')}</dt><dd>{inr(totals.taxable)}</dd></div>
            {totals.discount > 0 && <div><dt>{t('Discount')}</dt><dd>{inr(totals.discount)}</dd></div>}
            {abroad ? <div><dt>{t(tax)}</dt><dd>{inr(totals.tax)}</dd></div> : intra ? <><div><dt>CGST</dt><dd>{inr(totals.cgst)}</dd></div><div><dt>SGST</dt><dd>{inr(totals.sgst)}</dd></div></> : <div><dt>IGST</dt><dd>{inr(totals.igst)}</dd></div>}
            {totals.roundOff !== 0 && <div><dt>{t('Round off')}</dt><dd>{inr(totals.roundOff)}</dd></div>}
            <div className="grand"><dt>{t('Total')}</dt><dd>{inr(totals.total)}</dd></div>
            {!abroad && <small className="hint">{intra ? t('Same state: CGST + SGST.') : t('Different state: IGST.')}</small>}
          </dl>
        </div>
      </div>
      <div className="row"><button className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t('Saving…') : t('Save')}</button></div>
    </Modal>
  );
}

// ---------- payments ----------
function Payments({ deal, canWork }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [paying, setPaying] = useState(null);
  const [planning, setPlanning] = useState(null);
  const load = useCallback(() => {
    api(`/api/deals/${deal.id}/instalments`).then(setData).catch(e => toast(e.message, true));
    api(`/api/deals/${deal.id}/documents`).then(d => setInvoices(d.documents.filter(x => x.kind === 'invoice' && x.status === 'issued'))).catch(() => {});
  }, [deal.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function removeInst(i) { try { setData(await api(`/api/instalments/${i.id}`, { method: 'DELETE' })); toast(t('Removed')); } catch (e) { toast(e.message, true); } }
  async function removePay(p) { try { setData(await api(`/api/payments/${p.id}`, { method: 'DELETE' })); toast(t('Payment removed')); } catch (e) { toast(e.message, true); } }
  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  const balance = Math.max(0, (data.planned || deal.value) - data.received);
  const STATE = { paid: ['Paid', 'paid'], part: ['Part paid', 'part'], due: ['Due~unpaid', 'due'], overdue: ['Overdue', 'overdue'] };
  return (
    <div className="stack">
      <div className="stats report-stats">
        <div className="card stat"><span className="ico ico-brand"><Icon name="target" /></span><span><b>{money(data.planned || deal.value, true)}</b><small>{data.planned ? t('In the payment plan') : t('Deal value')}</small></span></div>
        <div className="card stat"><span className="ico ico-green"><Icon name="check" /></span><span><b>{money(data.received, true)}</b><small>{t('Received')}</small></span></div>
        <div className="card stat"><span className="ico ico-amber"><Icon name="clock" /></span><span><b>{money(balance, true)}</b><small>{t('Still to collect')}</small></span></div>
        <div className="card stat"><span className="ico ico-rose"><Icon name="alert" /></span><span><b className={data.overdue ? 'loss-text' : ''}>{money(data.overdue, true)}</b><small>{t('Overdue')}</small></span></div>
      </div>
      <div className="card">
        <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div className="grow"><h2>{t('Payment plan')}</h2><span className="hint">{t('What’s due when. The owner is reminded 3 days before; overdue ones alert admins too.')}</span></div>
          {canWork && <button className="btn btn-sm" onClick={() => setPlanning({ mode: 'one' })}><Icon name="plus" />{t('Add')}</button>}</div>
        {data.instalments.length === 0 ? <Empty icon="calendar" title={t('No payment plan yet')} action={canWork && <button className="btn btn-primary" onClick={() => setPlanning({ mode: 'split' })}>{t('Split into instalments')}</button>}>{t('For example a booking amount, then monthly or construction-linked instalments.')}</Empty> : (
          <ul className="doc-list">
            {data.instalments.map(i => (
              <li key={i.id}>
                <span className="grow"><strong>{t.msg(i.name)} · {inr(i.amount)}</strong><small>{t('Due {date}', { date: dateText(i.dueDate) })}{i.paid > 0 && i.state !== 'paid' ? ` · ${t('received {amount}, {amount2} left', { amount: inr(i.paid), amount2: inr(i.due) })}` : ''}</small></span>
                <span className={'pill inst-' + STATE[i.state][1]}>{t(STATE[i.state][0])}</span>
                <span className="doc-actions">
                  {canWork && i.state !== 'paid' && <button className="btn btn-sm btn-primary" onClick={() => setPaying({ instalmentId: i.id, amount: i.due, label: t.msg(i.name) })}>{t('Record payment')}</button>}
                  {canWork && <button className="icon-btn small" onClick={() => removeInst(i)} aria-label={t('Remove {name}', { name: t.msg(i.name) })}><Icon name="trash" size={14} /></button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="card">
        <div className="card-head"><div className="head-ico"><Icon name="card" /></div><div className="grow"><h2>{t('Payments received')}</h2><span className="hint">{t('Each gets a numbered receipt you can print or save as PDF.')}</span></div>
          {canWork && <button className="btn btn-sm btn-primary" onClick={() => setPaying({ amount: '' })}><Icon name="plus" />{t('Record payment')}</button>}</div>
        {data.payments.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>{t('Nothing received yet.')}</p> : (
          <ul className="doc-list">
            {data.payments.map(p => (
              <li key={p.id}>
                <span className="grow"><strong>{inr(p.amount)} · {t(p.mode)}</strong><small>{[dateText(p.paidOn), p.receiptNumber, p.instalmentName && t.msg(p.instalmentName), p.invoiceNumber && t('invoice {invoiceNumber}', { invoiceNumber: p.invoiceNumber }), p.reference && t('ref {reference}', { reference: p.reference }), p.byName].filter(Boolean).join(' · ')}</small></span>
                <span className="doc-actions">
                  <a className="btn btn-sm" href={`/print/receipt/${p.id}`} target="_blank" rel="noopener noreferrer"><Icon name="file" />{t('Receipt')}</a>
                  {isAdmin(user) && canWork && <button className="icon-btn small" onClick={() => removePay(p)} aria-label={t('Remove payment')}><Icon name="trash" size={14} /></button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {paying && <PaymentForm deal={deal} draft={paying} instalments={data.instalments.filter(i => i.state !== 'paid')} invoices={invoices} onClose={() => setPaying(null)} onSaved={d => { setPaying(null); setData(d); }} />}
      {planning && <PlanForm deal={deal} mode={planning.mode} balance={balance} onClose={() => setPlanning(null)} onSaved={d => { setPlanning(null); setData(d); }} />}
    </div>
  );
}

function PaymentForm({ deal, draft, instalments, invoices, onClose, onSaved }) {
  const t = useT();
  const toast = useToast();
  const { modes } = countryOf(useSession().country);
  const [f, setF] = useState({ amount: draft.amount ? String(Math.round(draft.amount * 100) / 100) : '', paidOn: todayISO(), mode: modes[0], reference: '', note: '', instalmentId: draft.instalmentId ?? '', invoiceId: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api(`/api/deals/${deal.id}/payments`, { method: 'POST', body: { ...f, amount: Number(f.amount), instalmentId: f.instalmentId || null, invoiceId: f.invoiceId || null } }); toast(t('Recorded. Receipt {receiptNumber}', { receiptNumber: r.payment.receiptNumber })); onSaved(r); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }
  return (
    <Modal title={draft.label ? t('Payment for {label}', { label: t.msg(draft.label) }) : t('Record a payment')} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="pf-amt">{t('Amount ₹')}</label><input id="pf-amt" className="input" type="number" min="0" step="any" value={f.amount} onChange={e => set('amount', e.target.value)} autoFocus required /></div>
          <div className="field"><label className="label" htmlFor="pf-date">{t('Received on')}</label><input id="pf-date" className="input" type="date" value={f.paidOn} max={todayISO()} onChange={e => set('paidOn', e.target.value)} required /></div>
          <div className="field"><label className="label" htmlFor="pf-mode">{t('How')}</label><select id="pf-mode" className="select" value={f.mode} onChange={e => set('mode', e.target.value)}>{modes.map(m => <option key={m} value={m}>{t(m)}</option>)}</select></div>
          <div className="field"><label className="label" htmlFor="pf-ref">{t('Reference')} <span className="opt">{t('UTR, cheque no.')}</span></label><input id="pf-ref" className="input" value={f.reference} onChange={e => set('reference', e.target.value)} /></div>
          {instalments.length > 0 && <div className="field"><label className="label" htmlFor="pf-inst">{t('Towards instalment')}</label><select id="pf-inst" className="select" value={f.instalmentId} onChange={e => set('instalmentId', e.target.value)}><option value="">{t('None')}</option>{instalments.map(i => <option key={i.id} value={i.id}>{t('{name} ({amount} left)', { name: t.msg(i.name), amount: inr(i.due) })}</option>)}</select></div>}
          {invoices.length > 0 && <div className="field"><label className="label" htmlFor="pf-inv">{t('Against invoice')}</label><select id="pf-inv" className="select" value={f.invoiceId} onChange={e => set('invoiceId', e.target.value)}><option value="">{t('None')}</option>{invoices.map(i => <option key={i.id} value={i.id}>{t('{number} ({amount} left)', { number: i.number, amount: inr(i.totals.total - i.paid) })}</option>)}</select></div>}
          <div className="full field"><label className="label" htmlFor="pf-note">{t('Note')} <span className="opt">{t('optional')}</span></label><input id="pf-note" className="input" value={f.note} onChange={e => set('note', e.target.value)} /></div>
        </div>
        <div className="row"><button type="button" className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{busy ? t('Saving…') : t('Record payment')}</button></div>
      </form>
    </Modal>
  );
}

function PlanForm({ deal, mode: start, balance, onClose, onSaved }) {
  const t = useT();
  const toast = useToast();
  const [mode, setMode] = useState(start);
  const [one, setOne] = useState({ name: t('Booking amount'), dueDate: todayISO(), amount: '' });
  const [split, setSplit] = useState({ total: String(Math.round(balance || deal.value || 0)), count: 6, firstDate: todayISO(), everyMonths: 1 });
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault(); setBusy(true);
    const body = mode === 'one' ? { ...one, amount: Number(one.amount) } : { split: { ...split, total: Number(split.total), count: Number(split.count), everyMonths: Number(split.everyMonths) } };
    try { onSaved(await api(`/api/deals/${deal.id}/instalments`, { method: 'POST', body })); toast(t('Payment plan updated')); } catch (err) { toast(err.message, true); setBusy(false); }
  }
  return (
    <Modal title={t('Payment plan')} onClose={busy ? undefined : onClose}>
      <div className="segmented" role="tablist" style={{ marginBottom: 14 }}>
        {[['one', 'One instalment'], ['split', 'Split into equal parts']].map(([m, l]) => <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{t(l)}</button>)}
      </div>
      <form method="post" onSubmit={save}>
        {mode === 'one' ? (
          <div className="form-grid">
            <div className="full field"><label className="label" htmlFor="pl-name">{t('Name')}</label><input id="pl-name" className="input" value={one.name} onChange={e => setOne(x => ({ ...x, name: e.target.value }))} placeholder={t('e.g. On slab completion')} required /></div>
            <div className="field"><label className="label" htmlFor="pl-amt">{t('Amount ₹')}</label><input id="pl-amt" className="input" type="number" min="0" step="any" value={one.amount} onChange={e => setOne(x => ({ ...x, amount: e.target.value }))} required /></div>
            <div className="field"><label className="label" htmlFor="pl-date">{t('Due on')}</label><input id="pl-date" className="input" type="date" value={one.dueDate} onChange={e => setOne(x => ({ ...x, dueDate: e.target.value }))} required /></div>
          </div>
        ) : (
          <div className="form-grid">
            <div className="field"><label className="label" htmlFor="sp-total">{t('Total to collect ₹')}</label><input id="sp-total" className="input" type="number" min="0" step="any" value={split.total} onChange={e => setSplit(x => ({ ...x, total: e.target.value }))} required /></div>
            <div className="field"><label className="label" htmlFor="sp-count">{t('Number of instalments')}</label><input id="sp-count" className="input" type="number" min="1" max="120" value={split.count} onChange={e => setSplit(x => ({ ...x, count: e.target.value }))} required /></div>
            <div className="field"><label className="label" htmlFor="sp-first">{t('First due on')}</label><input id="sp-first" className="input" type="date" value={split.firstDate} onChange={e => setSplit(x => ({ ...x, firstDate: e.target.value }))} required /></div>
            <div className="field"><label className="label" htmlFor="sp-every">{t('Every')}</label><select id="sp-every" className="select" value={split.everyMonths} onChange={e => setSplit(x => ({ ...x, everyMonths: e.target.value }))}>{[1, 2, 3, 6, 12].map(n => <option key={n} value={n}>{n === 1 ? t('month') : t('{n} months', { n })}</option>)}</select></div>
            {Number(split.count) > 0 && Number(split.total) > 0 && <p className="full hint" style={{ margin: 0 }}>{t('{count} × about {amount}', { count: split.count, amount: inr(Number(split.total) / Number(split.count)) })}</p>}
          </div>
        )}
        <div className="row"><button type="button" className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{busy ? t('Saving…') : t('Add to plan')}</button></div>
      </form>
    </Modal>
  );
}

// ---------- after sale: checklist, documents, renewal ----------
function AfterSale({ deal, canWork, onChanged }) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState(null);
  const [files, setFiles] = useState(null);
  const [newStep, setNewStep] = useState('');
  const [kind, setKind] = useState('KYC');
  const [uploading, setUploading] = useState(false);
  const [renewal, setRenewal] = useState(deal.renewalDate ?? '');
  const loadList = useCallback(() => api(`/api/deals/${deal.id}/checklist`).then(setList).catch(() => setList({ items: [], suggested: [] })), [deal.id]);
  const loadFiles = useCallback(() => api(`/api/deals/${deal.id}/files`).then(d => setFiles(d.files)).catch(() => setFiles([])), [deal.id]);
  useEffect(() => { loadList(); loadFiles(); }, [loadList, loadFiles]);

  async function step(path, method, body) { try { const r = await api(path, { method, body }); setList(l => ({ ...l, items: r.items })); } catch (e) { toast(e.message, true); } }
  async function add(e) { e.preventDefault(); if (!newStep.trim()) return; await step(`/api/deals/${deal.id}/checklist`, 'POST', { text: newStep }); setNewStep(''); }
  async function upload(file) {
    if (!file) return;
    setUploading(true);
    const form = new FormData(); form.append('file', file); form.append('kind', kind);
    const r = await fetch(`/api/deals/${deal.id}/files`, { method: 'POST', body: form });
    const d = await r.json().catch(() => ({}));
    setUploading(false);
    if (!r.ok) { toast(d.error || t('Upload failed.'), true); return; }
    toast(t('Uploaded')); loadFiles();
  }
  async function toggleFile(f) {
    try { await api(`/api/deal-files/${f.id}`, { method: 'PATCH', body: { inPortal: !f.inPortal } }); toast(f.inPortal ? t('Hidden from the customer page') : t('Shown on the customer page')); loadFiles(); }
    catch (e) { toast(e.message, true); }
  }
  async function removeFile(f) { try { await api(`/api/deal-files/${f.id}`, { method: 'DELETE' }); toast(t('Deleted')); loadFiles(); } catch (e) { toast(e.message, true); } }
  async function saveRenewal() {
    try { await api(`/api/deals/${deal.id}`, { method: 'PATCH', body: { renewalDate: renewal || null } }); toast(renewal ? t('Renewal set for {date}', { date: dateText(renewal) }) : t('Renewal removed')); onChanged(); }
    catch (e) { toast(e.message, true); }
  }
  const done = list?.items.filter(i => i.doneAt).length ?? 0;
  return (
    <div className="report-two">
      <div className="card">
        <div className="card-head"><div className="head-ico"><Icon name="check" /></div><div className="grow"><h2>{t('Onboarding checklist')}</h2><span className="hint">{list?.items.length ? t('{done} of {n} done', { done, n: list.items.length }) : t('Steps to finish after the sale.')}</span></div></div>
        {list === null ? null : list.items.length === 0 ? (
          <div className="card-pad"><p className="hint" style={{ marginTop: 0 }}>{t('Start with the usual steps for your business, then add or remove any.')}</p>
            {canWork && <button className="btn btn-primary btn-sm" onClick={() => step(`/api/deals/${deal.id}/checklist`, 'POST', { template: true })}>{t('Add the usual steps')}</button>}
            <ul className="hint" style={{ margin: '10px 0 0', paddingLeft: 18 }}>{list.suggested.map(s => <li key={s}>{t(s)}</li>)}</ul></div>
        ) : (
          <ul className="task-list">
            {list.items.map(i => (
              <li key={i.id} className={'task-row' + (i.doneAt ? ' done' : '')}>
                <button className={'task-check' + (i.doneAt ? ' on' : '')} disabled={!canWork} onClick={() => step(`/api/checklist/${i.id}`, 'PATCH', { done: !i.doneAt })} aria-label={i.doneAt ? t('Mark “{text}” not done', { text: i.text }) : t('Mark “{text}” done', { text: i.text })}><Icon name="check" size={14} /></button>
                <span className="task-main"><strong>{t(i.text)}</strong>{i.doneAt && <small>{t('Done {time}', { time: relativeTime(i.doneAt) })}{i.doneBy ? ` ${t('by {doneBy}', { doneBy: i.doneBy })}` : ''}</small>}</span>
                {canWork && <button className="icon-btn small" onClick={() => step(`/api/checklist/${i.id}`, 'DELETE')} aria-label={t('Remove {text}', { text: i.text })}><Icon name="x" size={14} /></button>}
              </li>
            ))}
          </ul>
        )}
        {canWork && list?.items.length > 0 && <form method="post" className="card-pad row-gap" onSubmit={add} style={{ borderTop: '1px solid var(--line)' }}><input className="input grow" value={newStep} onChange={e => setNewStep(e.target.value)} placeholder={t('Add a step')} aria-label={t('New step')} style={{ flex: 1 }} /><button className="btn btn-sm">{t('Add')}</button></form>}
      </div>
      <div className="stack">
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="file" /></div><div className="grow"><h2>{t('Documents')}</h2><span className="hint">{t('KYC, agreement, payment proofs. PDF or photos, up to 10 MB.')}</span></div></div>
          {canWork && <div className="card-pad row-gap upload-row">
            <select className="select" value={kind} onChange={e => setKind(e.target.value)} aria-label={t('Kind of document')}>{FILE_KINDS.map(k => <option key={k} value={k}>{t(k)}</option>)}</select>
            <label className="btn btn-sm btn-primary">{uploading ? <span className="spinner" /> : <Icon name="upload" />}{t('Upload')}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={e => { upload(e.target.files[0]); e.target.value = ''; }} /></label>
          </div>}
          {files === null ? null : files.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>{t('No documents yet.')}</p> : (
            <ul className="report-list">
              {files.map(f => (
                <li key={f.id}><span className="grow"><a href={`/api/deal-files/${f.id}`} target="_blank" rel="noopener noreferrer"><strong>{f.name}</strong></a><small>{t('{kind} · {ceil} KB · {time}', { kind: t(f.kind), ceil: Math.ceil(f.size / 1024), time: relativeTime(f.createdAt) })}{f.byName ? ` · ${f.byName}` : ''}</small></span>
                  {canWork && <label className="check-row portal-tick" title={t('Show this document on the customer’s page')}><input type="checkbox" checked={Boolean(f.inPortal)} onChange={() => toggleFile(f)} /> {t('On customer page')}</label>}
                  {canWork && <button className="icon-btn small" onClick={() => removeFile(f)} aria-label={t('Delete {name}', { name: f.name })}><Icon name="trash" size={14} /></button>}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div className="grow"><h2>{t('Renewal')}</h2><span className="hint">{t('For policies, subscriptions and AMCs. The owner is reminded 30, 7 and 1 days before.')}</span></div></div>
          <div className="card-pad row-gap">
            <input className="input" type="date" value={renewal} onChange={e => setRenewal(e.target.value)} disabled={!canWork || deal.status !== 'won'} aria-label={t('Renewal date')} style={{ maxWidth: 200 }} />
            {canWork && deal.status === 'won' && <button className="btn btn-sm" onClick={saveRenewal}>{t('Save')}</button>}
            {deal.status !== 'won' && <span className="hint">{t('Available once the deal is won.')}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- support ----------
function Support({ deal, canWork }) {
  const t = useT();
  const [tickets, setTickets] = useState(null);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => api(`/api/tickets?status=all&dealId=${deal.id}`).then(d => setTickets(d.tickets)).catch(() => setTickets([])), [deal.id]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="chat" /></div><div className="grow"><h2>{t('Support tickets')}</h2><span className="hint">{t('Complaints and service requests from this customer.')}</span></div>
        {canWork && <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />{t('New ticket')}</button>}</div>
      {tickets === null ? null : tickets.length === 0 ? <Empty icon="chat" title={t('No tickets')}>{t('When this customer reports a problem or asks for a service, log it here so nothing is forgotten.')}</Empty> : (
        <ul className="rule-list">{tickets.map(x => <TicketRow key={x.id} item={x} onOpen={() => setOpen(x.id)} />)}</ul>
      )}
      {adding && <TicketForm draft={{ dealId: deal.id }} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
      {open && <TicketDialog id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}
