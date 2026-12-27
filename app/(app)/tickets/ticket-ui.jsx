'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Modal, api, leadsOthers, relativeTime, useSession, useToast, useT } from '../../components/ui';
import { TICKET_PRIORITY, TICKET_STATUS } from '@/lib/invoicing';

export const statusLabel = s => TICKET_STATUS.find(([id]) => id === s)?.[1] ?? s;
export const priorityLabel = p => TICKET_PRIORITY.find(([id]) => id === p)?.[1] ?? p;

export function TicketRow({ item, onOpen }) {
  const t = useT();
  return (
    <li className={item.status === 'closed' ? 'off' : ''}>
      <span className={'prio prio-' + item.priority} title={t('{x} priority', { x: t(priorityLabel(item.priority)) })}>{t(priorityLabel(item.priority))}</span>
      <button className="rule-main" onClick={onOpen}>
        <strong>#{item.number} {item.subject}</strong>
        <small>{[item.dealTitle ?? item.leadName, item.assignedName && t('with {assignedName}', { assignedName: item.assignedName }), t('updated {time}', { time: relativeTime(item.updatedAt) })].filter(Boolean).join(' · ')}</small>
      </button>
      <span className={'pill ticket-' + item.status}>{t(statusLabel(item.status))}</span>
    </li>
  );
}

// New ticket. draft: { dealId } or { leadId }.
export function TicketForm({ draft, onClose, onSaved }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [f, setF] = useState({ subject: '', description: '', priority: 'normal', assignedTo: user.id });
  const [team, setTeam] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (leadsOthers(user)) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [user]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api('/api/tickets', { method: 'POST', body: { ...draft, ...f } }); toast(t('Ticket #{number} raised', { number: r.ticket.number })); onSaved(r.ticket); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }
  return (
    <Modal title={t('New support ticket')} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="tk-sub">{t('What’s the problem?')}</label><input id="tk-sub" className="input" value={f.subject} maxLength={200} onChange={e => set('subject', e.target.value)} placeholder={t('e.g. Seepage in the bathroom wall')} autoFocus required /></div>
          <div className="full field"><label className="label" htmlFor="tk-desc">{t('Details')} <span className="opt">{t('optional')}</span></label><textarea id="tk-desc" className="textarea" rows={3} value={f.description} onChange={e => set('description', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="tk-pri">{t('Priority')}</label><select id="tk-pri" className="select" value={f.priority} onChange={e => set('priority', e.target.value)}>{TICKET_PRIORITY.map(([id, l]) => <option key={id} value={id}>{t(l)}</option>)}</select></div>
          {team.length > 1 && <div className="field"><label className="label" htmlFor="tk-who">{t('Who handles it')}</label><select id="tk-who" className="select" value={f.assignedTo} onChange={e => set('assignedTo', e.target.value)}>{team.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === user.id ? ' ' + t('(you)') : ''}</option>)}</select></div>}
        </div>
        <div className="row"><button type="button" className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{busy ? t('Saving…') : t('Raise ticket')}</button></div>
      </form>
    </Modal>
  );
}

// A ticket: status, priority, who handles it, and its notes.
export function TicketDialog({ id, onClose, onChanged }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [note, setNote] = useState('');
  const [team, setTeam] = useState([]);
  const load = useCallback(() => api(`/api/tickets/${id}`).then(setData).catch(e => { toast(e.message, true); onClose(); }), [id, toast, onClose]);
  useEffect(() => { load(); if (leadsOthers(user)) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [load, user]);
  async function change(body) {
    try { await api(`/api/tickets/${id}`, { method: 'PATCH', body }); load(); onChanged?.(); } catch (e) { toast(e.message, true); }
  }
  async function addNote(e) {
    e.preventDefault();
    if (!note.trim()) return;
    try { await api(`/api/tickets/${id}/notes`, { method: 'POST', body: { body: note } }); setNote(''); load(); onChanged?.(); } catch (err) { toast(err.message, true); }
  }
  if (!data) return null;
  const item = data.ticket;
  return (
    <Modal title={`#${item.number} ${item.subject}`} onClose={onClose} wide>
      <p className="hint" style={{ marginTop: 0 }}>
        {item.dealId ? <Link href={`/deals/${item.dealId}?tab=support`}>{item.dealTitle}</Link> : item.leadName}{item.leadName && item.dealId ? ` · ${item.leadName}` : ''} · {t('raised {time}', { time: relativeTime(item.createdAt) })}{item.createdByName ? ` ${t('by {createdByName}', { createdByName: item.createdByName })}` : ''}
      </p>
      {item.description && <p className="ticket-desc">{item.description}</p>}
      <div className="form-grid">
        <div className="field"><label className="label" htmlFor="td-st">{t('Status')}</label><select id="td-st" className="select" value={item.status} disabled={!user.access.active} onChange={e => change({ status: e.target.value })}>{TICKET_STATUS.map(([s, l]) => <option key={s} value={s}>{t(l)}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="td-pr">{t('Priority')}</label><select id="td-pr" className="select" value={item.priority} disabled={!user.access.active} onChange={e => change({ priority: e.target.value })}>{TICKET_PRIORITY.map(([p, l]) => <option key={p} value={p}>{t(l)}</option>)}</select></div>
        {team.length > 1 && <div className="field"><label className="label" htmlFor="td-who">{t('Handled by')}</label><select id="td-who" className="select" value={item.assignedTo ?? ''} disabled={!user.access.active} onChange={e => change({ assignedTo: e.target.value })}>{team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>}
      </div>
      <div className="section-title" style={{ marginTop: 18 }}>{t('Notes')}</div>
      {data.notes.length === 0 ? <p className="hint">{t('No notes yet. Write what was done or what the customer said.')}</p> : (
        <ul className="ticket-notes">{data.notes.map(n => <li key={n.id}><small>{n.byName ?? t('Someone')} · {relativeTime(n.createdAt)}</small><p>{n.body}</p></li>)}</ul>
      )}
      {user.access.active && <form method="post" onSubmit={addNote} className="ticket-add"><textarea className="textarea" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={t('Add a note')} aria-label={t('New note')} /><button className="btn btn-primary btn-sm">{t('Add note')}</button></form>}
    </Modal>
  );
}
