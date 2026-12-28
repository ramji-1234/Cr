'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Avatar, Empty, Modal, api, isAdmin, leadsOthers, useSession, useToast, useT } from '../../components/ui';
import { Tile } from '../reports/reports';
import { money } from '@/lib/deals';
import { dateText } from '../deal-editor';
import { ReachButtons } from '../reach';

// Channel partners (brokers): who brought which leads, what sold, and the commission owed and paid.
export default function Partners() {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const [partners, setPartners] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [showOff, setShowOff] = useState(false);
  const load = useCallback(() => api('/api/partners').then(d => setPartners(d.partners)).catch(e => { toast(e.message, true); setPartners([]); }), [toast]);
  useEffect(() => { load(); }, [load]);

  if (!leadsOthers(user)) return <div className="card"><Empty icon="lock" title={t('For admins and managers')}>{t('Partner commission is visible to admins and managers. You can still tag a lead with its partner on the lead’s screen.')}</Empty></div>;
  if (!partners) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  const list = partners.filter(p => showOff || p.active);
  const sum = k => partners.reduce((a, p) => a + (p[k] ?? 0), 0);
  return (
    <>
      <div className="page-head">
        <div><div className="eyebrow">{t('Real estate')}</div><h1>{t('Channel partners')}</h1><p>{t('Brokers who bring you buyers. Tag a lead with its partner on the lead’s screen; commission is worked out when it’s booked.')}</p></div>
        {admin && <button className="btn btn-primary" onClick={() => setDialog({ type: 'edit' })}><Icon name="plus" />{t('Partner')}</button>}
      </div>
      {partners.length === 0 ? <div className="card"><Empty icon="briefcase" title={t('No channel partners yet')} action={admin && <button className="btn btn-primary" onClick={() => setDialog({ type: 'edit' })}><Icon name="plus" />{t('Add a partner')}</button>}>{t('Add the brokers you work with and their commission %. Then tag leads with the partner who brought them.')}</Empty></div> : (
        <div className="stack">
          <div className="stats report-stats">
            <Tile icon="users" tone="brand" value={sum('leads')} label={t('Leads from partners')} />
            <Tile icon="check" tone="green" value={sum('bookings')} label={t('Bookings · {amount}', { amount: money(sum('sales'), true) })} />
            <Tile icon="card" tone="amber" value={money(sum('commission') - sum('paid'), true)} label={t('Commission still to pay')} />
            <Tile icon="star" tone="blue" value={money(sum('paid'), true)} label={t('Commission paid')} />
          </div>
          <div className="card">
            <div className="card-head"><div className="head-ico"><Icon name="briefcase" /></div><div className="grow"><h2>{t('Partners')}</h2><span className="hint">{t('All time. Tap one for their bookings.')}</span></div>
              {partners.some(p => !p.active) && <label className="check-row small"><input type="checkbox" checked={showOff} onChange={e => setShowOff(e.target.checked)} /> {t('Show switched off')}</label>}</div>
            <div className="table-wrap flat"><table className="grid report-table">
              <thead><tr><th>{t('Partner')}</th><th className="num">{t('Commission')}</th><th className="num">{t('Leads')}</th><th className="num">{t('Visits')}</th><th className="num">{t('Bookings')}</th><th className="num">{t('Sales')}</th><th className="num">{t('Earned')}</th><th className="num">{t('To pay')}</th></tr></thead>
              <tbody>{list.map(p => (
                <tr key={p.id} onClick={() => setDialog({ type: 'view', partner: p })} className={p.active ? '' : 'muted-row'}>
                  <td><span className="person-cell"><Avatar name={p.name} size="xs" /><span><b>{p.name}</b>{p.firm && <small className="hint"> · {p.firm}</small>}{!p.active && <small className="hint"> · {t('off')}</small>}</span></span></td>
                  <td className="num">{p.commissionPct}%</td><td className="num">{p.leads}</td><td className="num">{p.visits}</td><td className="num">{p.bookings}</td>
                  <td className="num">{money(p.sales, true)}</td><td className="num">{money(p.commission, true)}</td><td className="num"><b>{money(p.commission - p.paid, true)}</b></td>
                </tr>
              ))}</tbody>
            </table></div>
          </div>
        </div>
      )}
      {dialog?.type === 'edit' && <PartnerForm partner={dialog.partner} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />}
      {dialog?.type === 'view' && <PartnerView partner={dialog.partner} admin={admin} onEdit={() => setDialog({ type: 'edit', partner: dialog.partner })} onClose={() => setDialog(null)} onChanged={load} />}
    </>
  );
}

function PartnerView({ partner, admin, onEdit, onClose, onChanged }) {
  const t = useT();
  const toast = useToast();
  const [bookings, setBookings] = useState(null);
  const load = useCallback(() => api(`/api/partners/${partner.id}`).then(d => setBookings(d.bookings)).catch(e => toast(e.message, true)), [partner.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function paid(b, on) {
    try { await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { commissionPaid: on } }); toast(on ? t('Marked paid') : t('Marked unpaid')); load(); onChanged(); } catch (e) { toast(e.message, true); }
  }
  return (
    <Modal wide title={partner.name} onClose={onClose}>
      <div className="with-reach"><p className="hint">{[partner.firm, partner.phone, partner.email, partner.rera && t('RERA {rera}', { rera: partner.rera }), t('{commissionPct}% commission', { commissionPct: partner.commissionPct })].filter(Boolean).join(' · ')}</p>{partner.phone && <ReachButtons small lead={partner} />}</div>
      {partner.notes && <p>{partner.notes}</p>}
      {bookings === null ? <span className="spinner" style={{ color: 'var(--brand)' }} /> : bookings.length === 0 ? <p className="hint">{t('No bookings yet.')}</p> : (
        <ul className="doc-list">{bookings.map(b => (
          <li key={b.id}>
            <span className="grow"><strong>{b.project} {b.unitName} · {b.buyerName}</strong><small>{b.number} · {dateText(b.bookingDate)} · {money(b.total, true)} · {b.commissionPct}% = {money(b.commissionAmount)}</small></span>
            <span className={'pill doc-status' + (b.commissionPaidAt ? ' paid' : '')}>{b.commissionPaidAt ? t('Paid {date}', { date: dateText(b.commissionPaidAt.slice(0, 10)) }) : t('To pay')}</span>
            <span className="doc-actions"><Link className="btn btn-sm" href={`/deals/${b.dealId}`}>{t('Deal')}</Link>
              {admin && <button className="btn btn-sm" onClick={() => paid(b, !b.commissionPaidAt)}>{b.commissionPaidAt ? t('Undo') : t('Mark paid')}</button>}</span>
          </li>
        ))}</ul>
      )}
      <div className="row">{admin && <button className="btn" onClick={onEdit}><Icon name="edit" />{t('Edit')}</button>}<span className="grow" /><button className="btn" onClick={onClose}>{t('Close')}</button></div>
    </Modal>
  );
}

function PartnerForm({ partner, onClose, onSaved }) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState({ name: partner?.name ?? '', firm: partner?.firm ?? '', phone: partner?.phone ?? '', email: partner?.email ?? '', rera: partner?.rera ?? '',
    commissionPct: String(partner?.commissionPct ?? 2), notes: partner?.notes ?? '', active: partner?.active ?? true });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { partner ? await api(`/api/partners/${partner.id}`, { method: 'PATCH', body: form }) : await api('/api/partners', { method: 'POST', body: form }); toast(t('Saved')); onSaved(); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }
  async function remove() {
    if (!window.confirm(t('Delete {name}? Their leads keep their history but lose the partner tag.', { name: partner.name }))) return;
    try { await api(`/api/partners/${partner.id}`, { method: 'DELETE' }); toast(t('Deleted')); onSaved(); } catch (err) { toast(err.message, true); }
  }
  return (
    <Modal title={partner ? t('Edit {name}', { name: partner.name }) : t('Add a channel partner')} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="pt-name">{t('Name')}</label><input id="pt-name" className="input" value={form.name} maxLength={120} onChange={e => set('name', e.target.value)} autoFocus required /></div>
          <div className="field"><label className="label" htmlFor="pt-firm">{t('Firm')}</label><input id="pt-firm" className="input" value={form.firm} maxLength={120} onChange={e => set('firm', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="pt-phone">{t('Phone')}</label><input id="pt-phone" className="input" value={form.phone} maxLength={30} onChange={e => set('phone', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="pt-email">{t('Email')}</label><input id="pt-email" className="input" type="email" value={form.email} maxLength={160} onChange={e => set('email', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="pt-rera">{t('RERA agent number')}</label><input id="pt-rera" className="input" value={form.rera} maxLength={60} onChange={e => set('rera', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="pt-pct">{t('Commission %')}</label><input id="pt-pct" className="input" inputMode="decimal" value={form.commissionPct} onChange={e => set('commissionPct', e.target.value)} /></div>
          <div className="full field"><label className="label" htmlFor="pt-notes">{t('Notes')}</label><input id="pt-notes" className="input" value={form.notes} maxLength={1000} onChange={e => set('notes', e.target.value)} /></div>
          {partner && <div className="full field"><label className="check-row"><input type="checkbox" checked={form.active} onChange={e => set('active', e.target.checked)} /> {t('Active (shown when tagging leads)')}</label></div>}
        </div>
        <div className="row">{partner && <button type="button" className="btn btn-ghost danger-text" onClick={remove}>{t('Delete')}</button>}<span className="grow" />
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{busy ? t('Saving…') : t('Save')}</button></div>
      </form>
    </Modal>
  );
}
