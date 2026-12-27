'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '../components/icons';
import { Modal, api, leadsOthers, useSession, useToast, useT } from '../components/ui';
import { dealSetupOf, money, parseMoney } from '@/lib/deals';
import { dateLang } from '@/lib/i18n/languages';

export const WON = '#15803d', LOST = '#be123c';
export const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const dateText = iso => (iso ? new Date(iso + (iso.length === 10 ? 'T00:00' : '')).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Loads things the deal form picks from, once per page.
let cache = {};
async function loadOnce(key, path, pick) {
  if (!cache[key]) cache[key] = api(path).then(pick).catch(e => { cache[key] = null; throw e; });
  return cache[key];
}
export const forgetPickers = () => { cache = {}; };

export function DealStatus({ deal, stages }) {
  const t = useT();
  if (deal.status === 'won') return <span className="pill tone" style={{ '--c': WON }}><Icon name="check" size={12} />{t('Won')}</span>;
  if (deal.status === 'lost') return <span className="pill tone" style={{ '--c': LOST }}>{t('Lost')}{deal.lostReason ? ' · ' + t(deal.lostReason) : ''}</span>;
  const chance = stages?.find(s => s.name === deal.stage)?.chance;
  return <span className="pill deal-stage-pill">{t(deal.stage)}{chance !== undefined ? ` · ${chance}%` : ''}</span>;
}

// Add or edit a deal. `deal` is an existing deal, or a draft like { leadId, leadName, accountName }.
export function DealEditor({ deal, onClose, onSaved, onDeleted, startLost = false }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const { stages, reasons } = dealSetupOf(user);
  const editing = Boolean(deal?.id);
  const [form, setForm] = useState(() => ({
    title: deal?.title ?? (deal?.accountName || deal?.leadName || ''),
    value: deal?.value ? String(deal.value) : '',
    cost: deal?.cost ? String(deal.cost) : '',
    stage: deal?.status === 'open' || !editing ? (stages.some(s => s.name === deal?.stage) ? deal.stage : stages[0].name) : deal.stage,
    expectedClose: deal?.expectedClose ?? '',
    accountName: deal?.accountName ?? '',
    ownerId: deal?.ownerId ?? '',
  }));
  const [lead, setLead] = useState(deal?.leadId ? { id: deal.leadId, name: deal.leadName, phone: deal.leadPhone } : null);
  const [accounts, setAccounts] = useState([]);
  const [team, setTeam] = useState([]);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(startLost ? 'lost' : null); // 'lost' while choosing a reason
  const [reason, setReason] = useState(deal?.lostReason ?? '');
  const [note, setNote] = useState(deal?.lostNote ?? '');
  const [askDelete, setAskDelete] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    loadOnce('accounts', '/api/accounts', d => d.accounts.map(a => a.name)).then(setAccounts).catch(() => {});
    if (admin && user.access.features.team) loadOnce('team', '/api/team', d => d.team).then(setTeam).catch(() => {});
  }, [admin, user.access.features.team]);

  const parsed = parseMoney(form.value);
  const parsedCost = parseMoney(form.cost);
  const canDelete = editing && (user.perms?.delete || deal.ownerId === user.id);

  async function send(extra = {}) {
    if (!form.title.trim()) { toast(t('Give the deal a name.'), true); return; }
    if (parsed === null) { toast(t('Enter the value in rupees, like 250000 or 2.5 lakh.'), true); return; }
    if (parsedCost === null) { toast(t('Enter the cost in rupees, like 50000 or 0.5 lakh.'), true); return; }
    setBusy(true);
    const body = {
      title: form.title, value: parsed, cost: parsedCost, expectedClose: form.expectedClose || null, accountName: form.accountName,
      leadId: lead?.id ?? null, ...(admin && team.length > 1 && form.ownerId !== (deal?.ownerId ?? '') ? { ownerId: form.ownerId || null } : {}),
      ...(!editing || deal.status === 'open' || extra.status === 'open' ? { stage: form.stage } : {}),
      ...extra,
    };
    try {
      const r = editing ? await api(`/api/deals/${deal.id}`, { method: 'PATCH', body }) : await api('/api/deals', { method: 'POST', body });
      forgetPickers();
      const word = extra.status === 'won' ? t('Deal won 🎉') : extra.status === 'lost' ? t('Marked as lost') : extra.status === 'open' ? t('Deal reopened') : editing ? t('Deal saved') : t('Deal added');
      toast(word + (r.leadMoved ? ` · ${t('{leadName} moved to {leadMoved}', { leadName: r.deal.leadName, leadMoved: t(r.leadMoved) })}` : ''));
      onSaved?.(r.deal);
      onClose();
    } catch (e) { toast(e.message, true); setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await api(`/api/deals/${deal.id}`, { method: 'DELETE' }); toast(t('Deal deleted')); onDeleted?.(deal); onClose(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }

  if (askDelete) {
    return (
      <Modal title={t('Delete “{title}”?', { title: deal.title })} onClose={() => setAskDelete(false)}>
        <p className="hint">{t('The deal is removed from the pipeline and from reports. Its lead and account stay. This can’t be undone.')}</p>
        <div className="row"><button className="btn" onClick={() => setAskDelete(false)}>{t('Cancel')}</button><button className="btn btn-danger" disabled={busy} onClick={remove}><Icon name="trash" />{t('Delete deal')}</button></div>
      </Modal>
    );
  }

  if (closing === 'lost') {
    return (
      <Modal title={startLost ? t('Why was “{title}” lost?', { title: deal.title }) : t('Why was it lost?')} onClose={() => (startLost ? onClose() : setClosing(null))}>
        <p className="hint" style={{ marginTop: 0 }}>{t('Reasons add up in the forecast, so you can see what loses deals most often.')}</p>
        <div className="reason-grid">
          {reasons.map(r => <button key={r} type="button" className={'reason' + (reason === r ? ' on' : '')} onClick={() => setReason(r)}>{t(r)}</button>)}
        </div>
        <label className="label" htmlFor="lost-note" style={{ marginTop: 14 }}>{t('Note')} <span className="opt">{t('optional')}</span></label>
        <textarea id="lost-note" className="textarea" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder={t('e.g. Went with a cheaper plan')} />
        <div className="row">
          <button className="btn" onClick={() => (startLost ? onClose() : setClosing(null))}>{startLost ? t('Cancel') : t('Back')}</button>
          <button className="btn btn-danger" disabled={!reason || busy} onClick={() => send({ status: 'lost', lostReason: reason, lostNote: note })}>{t('Mark as lost')}</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={editing ? deal.title : t('Add a deal')} onClose={busy ? undefined : onClose} wide>
      {editing && <Link className="deal-page-link" href={`/deals/${deal.id}`}><Icon name="file" size={14} />{t('Open deal page: quotes, invoices, payments, documents, support →')}</Link>}
      {editing && deal.status !== 'open' && (
        <div className={'notice ' + (deal.status === 'won' ? 'ok' : 'danger')} style={{ marginBottom: 14 }}>
          <Icon name={deal.status === 'won' ? 'check' : 'x'} />
          <div className="grow">{deal.status === 'won' ? t('Won') : t('Lost')}{deal.closedAt ? ` ${t('on {date}', { date: dateText(deal.closedAt) })}` : ''}{deal.lostReason ? `: ${t(deal.lostReason)}` : ''}{deal.lostNote ? `. ${deal.lostNote}` : ''}</div>
          <button className="btn btn-sm" disabled={busy} onClick={() => send({ status: 'open' })}>{t('Reopen')}</button>
        </div>
      )}
      <form method="post" onSubmit={e => { e.preventDefault(); send(); }}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="dl-title">{t('Deal name')}</label>
            <input id="dl-title" className="input" value={form.title} maxLength={140} onChange={e => set('title', e.target.value)} placeholder={t('e.g. Zeta Labs, 50 seats')} autoFocus={!editing} required /></div>
          <div className="field"><label className="label" htmlFor="dl-value">{t('Value (₹)')}</label>
            <input id="dl-value" className="input" value={form.value} inputMode="decimal" onChange={e => set('value', e.target.value)} placeholder={t('e.g. 250000 or 2.5 lakh')} />
            <small className={'hint' + (parsed === null ? ' bad' : '')}>{parsed === null ? t('Use a number, like 250000, 2.5 lakh or 1.2 cr') : form.value ? money(parsed) : ' '}</small></div>
          <div className="field"><label className="label" htmlFor="dl-cost">{t('Cost (₹)')} <span className="opt">{t('optional')}</span></label>
            <input id="dl-cost" className="input" value={form.cost} inputMode="decimal" onChange={e => set('cost', e.target.value)} placeholder={t('What this sale costs you')} />
            <small className={'hint' + (parsedCost === null ? ' bad' : '')}>{parsedCost === null ? t('Use a number, like 50000 or 0.5 lakh')
              : parsed !== null && (parsed || parsedCost) ? t(parsed - parsedCost < 0 ? 'Loss on this deal: {amount}' : 'Profit on this deal: {amount}', { amount: money(Math.abs(parsed - parsedCost)) }) : t('Purchase cost, commission paid out…')}</small></div>
          <div className="field"><label className="label" htmlFor="dl-close">{t('Expected to close')}</label>
            <input id="dl-close" className="input" type="date" value={form.expectedClose} onChange={e => set('expectedClose', e.target.value)} /></div>
          {(!editing || deal.status === 'open') && (
            <div className="full field"><span className="label">{t('Stage')}</span>
              <div className="stage-picker">
                {stages.map(s => <button key={s.name} type="button" className={form.stage === s.name ? 'on' : ''} onClick={() => set('stage', s.name)}>{t(s.name)}<small>{s.chance}%</small></button>)}
              </div></div>
          )}
          <div className="field"><span className="label">{t('Lead')}</span>
            <LeadPicker lead={lead} onPick={setLead} /></div>
          <div className="field"><label className="label" htmlFor="dl-acc">{t('Account')} <span className="opt">{t('company they buy for')}</span></label>
            <input id="dl-acc" className="input" list="dl-accounts" value={form.accountName} maxLength={120} onChange={e => set('accountName', e.target.value)} placeholder={t('Type to find or add')} />
            <datalist id="dl-accounts">{accounts.map(a => <option key={a} value={a} />)}</datalist></div>
          {admin && team.length > 1 && (
            <div className="field"><label className="label" htmlFor="dl-owner">{t('Owner')}</label>
              <select id="dl-owner" className="select" value={form.ownerId} onChange={e => set('ownerId', e.target.value)}>
                {!editing && <option value="">{t('Whoever works the lead')}</option>}
                {editing && <option value="">{t('No owner')}</option>}
                {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></div>
          )}
        </div>
        <div className="row deal-actions">
          {canDelete && <button type="button" className="icon-btn" onClick={() => setAskDelete(true)} aria-label={t('Delete deal')} title={t('Delete deal')}><Icon name="trash" /></button>}
          {editing && deal.status === 'open' && <>
            <button type="button" className="btn btn-won" disabled={busy} onClick={() => send({ status: 'won' })}><Icon name="check" />{t('Won')}</button>
            <button type="button" className="btn btn-lost" disabled={busy} onClick={() => setClosing('lost')}>{t('Lost')}</button>
          </>}
          {editing && deal.status === 'lost' && <button type="button" className="btn" onClick={() => setClosing('lost')}>{t('Change reason')}</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="check" />}{editing ? t('Save') : t('Add deal')}</button>
        </div>
      </form>
    </Modal>
  );
}

// Search the leads you can see and pick one.
export function LeadPicker({ lead, onPick }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [leads, setLeads] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open && !leads) loadOnce('leads', '/api/leads?scope=all', d => d.leads).then(setLeads).catch(() => setLeads([])); }, [open, leads]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase(), digits = t.replace(/\D/g, '');
    if (!leads || !t) return [];
    return leads.filter(l => l.name.toLowerCase().includes(t) || (digits.length >= 3 && l.phone.replace(/\D/g, '').includes(digits))
      || (l.accountName ?? '').toLowerCase().includes(t)).slice(0, 6);
  }, [leads, q]);
  if (lead) {
    return (
      <div className="picked-lead">
        <span className="grow"><Link href={`/?lead=${lead.id}`}>{lead.name}</Link>{lead.phone && <small>{lead.phone}</small>}</span>
        <button type="button" className="icon-btn" onClick={() => onPick(null)} aria-label={t('Remove lead')}><Icon name="x" /></button>
      </div>
    );
  }
  return (
    <div className="lead-search">
      <input className="input" value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true); }} placeholder={t('Search name or number')} aria-label={t('Find a lead')} />
      {open && q.trim() && (
        <div className="lead-hits">
          {leads === null ? <span className="hint">{t('Loading…')}</span> : hits.length === 0 ? <span className="hint">{t('No lead matches.')}</span>
            : hits.map(l => <button type="button" key={l.id} onClick={() => { onPick(l); setQ(''); setOpen(false); }}><strong>{l.name}</strong><small>{l.phone}{l.accountName ? ' · ' + l.accountName : ''}</small></button>)}
        </div>
      )}
    </div>
  );
}

// Deals section on the lead screen.
export function LeadDeals({ lead, canWork, onLeadChanged }) {
  const t = useT();
  const user = useSession();
  const { stages } = dealSetupOf(user);
  const [deals, setDeals] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = () => api(`/api/deals?leadId=${lead.id}`).then(d => setDeals(d.deals)).catch(() => setDeals([]));
  useEffect(() => { load(); }, [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (deals ?? []).filter(d => d.status === 'open');
  return (
    <div className="section">
      <div className="section-title"><Icon name="target" size={14} />{t('Deals')} {deals?.length ? `(${deals.length})` : ''}
        {canWork && <button className="link-btn title-action" onClick={() => setEditing({ leadId: lead.id, leadName: lead.name, leadPhone: lead.phone, accountName: lead.accountName ?? '' })}><Icon name="plus" size={12} />{t('Add deal')}</button>}
      </div>
      {deals === null ? <span className="spinner" style={{ color: 'var(--muted)' }} /> : deals.length === 0 ? (
        <p className="hint">{t('No deal yet. When they’re ready to buy, add one with its value to track it on the pipeline.')}</p>
      ) : (
        <ul className="deal-mini">
          {deals.map(d => (
            <li key={d.id}><button onClick={() => setEditing(d)}>
              <span className="grow"><strong>{d.title}</strong><small>{d.expectedClose && d.status === 'open' ? t('Close by {date}', { date: dateText(d.expectedClose) }) : d.closedAt ? t('Closed {date}', { date: dateText(d.closedAt) }) : t('No close date')}</small></span>
              <b>{money(d.value, true)}</b><DealStatus deal={d} stages={stages} />
            </button></li>
          ))}
          {open.length > 1 && <li className="deal-sum">{t.rich('Open: {amount}', { amount: <b>{money(open.reduce((a, d) => a + d.value, 0))}</b> })}</li>}
        </ul>
      )}
      {editing && <DealEditor deal={editing} onClose={() => setEditing(null)} onSaved={d => { load(); if (d.status === 'won') onLeadChanged?.(); }} onDeleted={load} />}
    </div>
  );
}
