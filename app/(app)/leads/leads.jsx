'use client';
import { ChancePill } from '@/app/components/chance';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Avatar, Empty, Modal, StatusPill, useStages, api, leadsOthers, relativeTime, useSession, useToast, useT } from '../../components/ui';
import { sourcesHere, TagChip, showSource, sourceText } from '../lead-tags';
import { Duplicates, MergeDialog } from './merge';
import { useReach } from '../reach';
import EditLead from '../lead-edit';
import { setupOf } from '@/lib/industries';
import { dateLang } from '@/lib/i18n/languages';
import { intlNumber } from '@/lib/phone';

const PAGE = 100;
const CALLBACK = [
  { id: '', label: 'Any callback' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Due today' },
  { id: 'later', label: 'Upcoming' },
  { id: 'none', label: 'No callback set' },
];

const CHANCE = [
  { id: '', label: 'Any chance' },
  { id: 'high', label: 'High (70% or more)' },
  { id: 'mid', label: 'Medium (40–69%)' },
  { id: 'low', label: 'Low (under 40%)' },
  { id: 'none', label: 'Chance not set' },
];
const chanceBand = v => (v == null ? 'none' : v >= 70 ? 'high' : v >= 40 ? 'mid' : 'low');

// Saves a file the server sends back (used for "export selected").
async function download(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Export failed.');
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'leads';
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function Leads() {
  const t = useT();
  const STATUSES = useStages();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const teamOn = user.access.features.team;
  const canWork = user.access.active;
  const fieldCols = setupOf(user).fields.slice(0, 2);

  const [leads, setLeads] = useState(null);
  const [team, setTeam] = useState([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [tag, setTag] = useState('');
  const [owner, setOwner] = useState('');
  const [callback, setCallback] = useState('');
  const [chance, setChance] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [picked, setPicked] = useState(new Set());
  const [dialog, setDialog] = useState(null); // { kind }
  const [moreOpen, setMoreOpen] = useState(false); // phones: the rest of the buttons for the selected leads
  const [showDupes, setShowDupes] = useState(false);
  const reach = useReach();

  const load = useCallback(async () => {
    try { const d = await api('/api/leads?scope=all'); setLeads(d.leads); setError(''); }
    catch (e) { setError(e.message); setLeads(l => l ?? []); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (admin && teamOn) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin, teamOn]);

  const sources = useMemo(() => [...new Set((leads ?? []).map(l => showSource(l.source)).filter(Boolean))].sort(), [leads]);
  const tags = useMemo(() => [...new Set((leads ?? []).flatMap(l => l.tags ?? []))].sort((a, b) => a.localeCompare(b)), [leads]);

  const filtered = useMemo(() => {
    if (!leads) return [];
    const text = q.trim().toLowerCase();
    const digits = text.replace(/\D/g, '').replace(/^0+/, '');
    const now = Date.now();
    const dayEnd = new Date(); dayEnd.setHours(23, 59, 59, 999);
    return leads.filter(l => {
      if (status && l.status !== status) return false;
      if (source && (source === '—' ? showSource(l.source) : showSource(l.source) !== source)) return false;
      if (tag && !(tag === '—' ? !(l.tags?.length) : (l.tags ?? []).includes(tag))) return false;
      if (owner && (owner === '—' ? l.assignedTo : l.assignedTo !== owner)) return false;
      if (chance && chanceBand(l.chance) !== chance) return false;
      if (callback) {
        const t = l.nextCallAt ? new Date(l.nextCallAt).getTime() : null;
        if (callback === 'none' && t) return false;
        if (callback === 'overdue' && !(t && t < now)) return false;
        if (callback === 'today' && !(t && t <= dayEnd.getTime())) return false;
        if (callback === 'later' && !(t && t > now)) return false;
      }
      if (!text) return true;
      return l.name.toLowerCase().includes(text) || (digits.length >= 3 && l.phone.replace(/\D/g, '').includes(digits))
        || (l.email ?? '').toLowerCase().includes(text) || (l.tags ?? []).some(t => t.toLowerCase().includes(text))
        || (l.source ?? '').toLowerCase().includes(text)
        || Object.values(l.details ?? {}).some(v => String(v).toLowerCase().includes(text));
    });
  }, [leads, q, status, source, tag, owner, callback, chance]);

  useEffect(() => { setShown(PAGE); }, [q, status, source, tag, owner, callback, chance]);
  // Drop selections that no longer exist (after delete or merge).
  useEffect(() => { if (leads) setPicked(p => new Set([...p].filter(id => leads.some(l => l.id === id)))); }, [leads]);

  const filtersOn = Boolean(q || status || source || tag || owner || callback || chance);
  const clear = () => { setQ(''); setStatus(''); setSource(''); setTag(''); setOwner(''); setCallback(''); setChance(''); };
  const allPicked = filtered.length > 0 && filtered.every(l => picked.has(l.id));
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(filtered.map(l => l.id)));
  const toggle = id => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickedLeads = useMemo(() => (leads ?? []).filter(l => picked.has(l.id)), [leads, picked]);

  async function bulk(action, value, label) {
    try {
      const { changed } = await api('/api/leads/bulk', { method: 'POST', body: { ids: [...picked], action, value } });
      setDialog(null);
      toast(t(changed === 1 ? '{label}: {changed} lead' : '{label}: {changed} leads', { label, changed }));
      if (action === 'delete') setPicked(new Set());
      await load();
    } catch (e) { toast(e.message, true); }
  }
  async function exportPicked(format) {
    try { await download('/api/leads/export', { ids: [...picked], format }); } catch (e) { toast(e.message, true); }
  }

  if (leads === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Loading leads…')}</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Leads')}</div>
          <h1>{t('All leads')}</h1>
          <p>{t(admin ? 'Search, filter and change many leads at once. You see everyone’s leads.' : 'Search, filter and change many leads at once. You see the leads assigned to you.')}</p>
        </div>
        <div className="row-gap">
          <button className="btn" onClick={() => setShowDupes(true)}><Icon name="merge" />{t('Find duplicates')}</button>
          {user.perms?.export && <ExportMenu />}
          <Link className="btn btn-primary" href="/import"><Icon name="upload" />{t('Import')}</Link>
        </div>
      </div>
      {error && <div className="notice danger" style={{ marginBottom: 14 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}

      <div className="card leads-card">
        <div className="filter-bar">
          <div className="search grow">
            <Icon name="search" />
            <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search name, number, email, tag, city…')} aria-label={t('Search leads')} />
          </div>
          <select className="select" value={status} onChange={e => setStatus(e.target.value)} aria-label={t('Status')}>
            <option value="">{t('All stages')}</option>
            {STATUSES.map(s => <option key={s.id} value={s.id}>{t(s.id)}</option>)}
          </select>
          <select className="select" value={source} onChange={e => setSource(e.target.value)} aria-label={t('Source')}>
            <option value="">{t('All sources')}</option>
            {sources.map(s => <option key={s} value={s}>{sourceText(t, s)}</option>)}
            <option value="—">{t('No source')}</option>
          </select>
          <select className="select" value={tag} onChange={e => setTag(e.target.value)} aria-label={t('Tag')}>
            <option value="">{t('All tags')}</option>
            {tags.map(t => <option key={t} value={t}>{t}</option>)}
            <option value="—">{t('No tags')}</option>
          </select>
          {admin && teamOn && team.length > 1 && (
            <select className="select" value={owner} onChange={e => setOwner(e.target.value)} aria-label={t('Assigned to')}>
              <option value="">{t('Everyone')}</option>
              {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              <option value="—">{t('Unassigned')}</option>
            </select>
          )}
          <select className="select" value={callback} onChange={e => setCallback(e.target.value)} aria-label={t('Callback')}>
            {CALLBACK.map(c => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
          </select>
          <select className="select" value={chance} onChange={e => setChance(e.target.value)} aria-label={t('Chance of converting')}>
            {CHANCE.map(c => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
          </select>
          {filtersOn && <button className="btn btn-ghost btn-sm" onClick={clear}><Icon name="x" />{t('Clear')}</button>}
        </div>

        {picked.size === 0 && filtered.length > 0 && (
          <div className="select-bar">
            <button type="button" className="btn btn-sm" onClick={toggleAll}><Icon name="check" />{t('Select all {n}', { n: filtered.length.toLocaleString() })}</button>
            <span className="hint">{t('Tick the leads you want to edit or delete.')}</span>
          </div>
        )}
        {picked.size > 0 && (
          <div className={'bulk-bar rise' + (moreOpen ? ' open' : '')} role="toolbar" aria-label={t('Actions for selected leads')}>
            <strong>{t('{size} selected', { size: picked.size })}</strong>
            {!allPicked && filtered.length > picked.size && <button className="link-btn" onClick={toggleAll}>{t('Select all {n}', { n: filtered.length.toLocaleString() })}</button>}
            <span className="grow" />
            {picked.size === 1 && pickedLeads[0] && <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'edit', lead: pickedLeads[0] })}><Icon name="edit" />{t('Edit')}</button>}
            {user.perms?.delete && <button className="btn btn-sm btn-danger" onClick={() => setDialog({ kind: 'delete' })}><Icon name="trash" />{t('Delete')}</button>}
            <button className="btn btn-sm bulk-toggle" aria-expanded={moreOpen} onClick={() => setMoreOpen(o => !o)}>{t(moreOpen ? 'Fewer options' : 'More options')}</button>
            <span className="bulk-rest">
            <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'status' })}>{t('Change stage')}</button>
            <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'addTag' })}><Icon name="tag" />{t('Add tag')}</button>
            <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'removeTag' })}>{t('Remove tag')}</button>
            <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'source' })}><Icon name="globe" />{t('Source')}</button>
            {admin && teamOn && <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'assign' })}><Icon name="users" />{t('Assign')}</button>}
            <button className="btn btn-sm btn-wa" onClick={() => setDialog({ kind: 'whatsapp' })}><Icon name="whatsapp" />WhatsApp</button>
            {user.perms?.export && <button className="btn btn-sm" onClick={() => exportPicked('xlsx')}><Icon name="download" />{t('Export')}</button>}
            {picked.size >= 2 && picked.size <= 10 && <button className="btn btn-sm" disabled={!canWork} onClick={() => setDialog({ kind: 'merge' })}><Icon name="merge" />{t('Merge')}</button>}
            </span>
            <button className="icon-btn" onClick={() => setPicked(new Set())} aria-label={t('Clear selection')}><Icon name="x" /></button>
          </div>
        )}

        {leads.length === 0 ? (
          <Empty icon="upload" title={t('No leads yet')} action={<Link className="btn btn-primary" href="/import">{t('Import leads')}</Link>}>{t('Import an Excel sheet, PDF, photo or contacts to get started.')}</Empty>
        ) : (
          <div className="table-wrap leads-table">
            <table className="grid">
              <thead>
                <tr>
                  <th className="check"><input type="checkbox" checked={allPicked} onChange={toggleAll} aria-label={t('Select all shown leads')} /></th>
                  <th>{t('Name')}</th><th>{t('Phone')}</th><th>{t('Stage')}</th><th>{t('Chance')}</th><th className="hide-sm">{t('Source')}</th><th>{t('Tags')}</th>{fieldCols.map(f => <th key={f.label} className="hide-sm">{t(f.label)}</th>)}
                  {admin && <th className="hide-sm">{t('Assigned')}</th>}
                  <th>{t('Callback')}</th><th className="hide-sm num">{t('Calls')}</th><th className="hide-sm">{t('Added')}</th><th className="reach-cell">{t('Contact')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, shown).map(l => (
                  <tr key={l.id} className={picked.has(l.id) ? 'on' : ''}>
                    <td className="check"><input type="checkbox" checked={picked.has(l.id)} onChange={() => toggle(l.id)} aria-label={t('Select {name}', { name: l.name })} /></td>
                    <td><Link className="lead-cell" href={`/?lead=${l.id}`}><Avatar name={l.name} size="sm" /><span><strong>{l.name}</strong>{l.email && <small>{l.email}</small>}</span></Link></td>
                    <td className="num nowrap">{l.phone}{(l.dnd || l.consent === 'withdrawn') && <span className="dnd-tag" title={l.dnd ? t('On DND') : t('Asked not to be contacted')}>{l.dnd ? t('DND') : 'STOP'}</span>}</td>
                    <td><StatusPill status={l.status} /></td>
                    <td>{l.chance != null ? <ChancePill value={l.chance} /> : <span className="hint">—</span>}</td>
                    <td className="hide-sm">{sourceText(t, l.source) || <span className="hint">—</span>}</td>
                    <td><span className="cell-tags">{(l.tags ?? []).slice(0, 3).map(t => <TagChip key={t} tag={t} />)}{(l.tags?.length ?? 0) > 3 && <em>+{l.tags.length - 3}</em>}</span></td>
                    {fieldCols.map(f => <td key={f.label} className="hide-sm">{(f.type === 'select' ? t(l.details?.[f.label]) : l.details?.[f.label]) || <span className="hint">—</span>}</td>)}
                    {admin && <td className="hide-sm nowrap">{l.assignedName || <span className="hint">{t('Unassigned')}</span>}</td>}
                    <td className="nowrap">{l.nextCallAt ? <span className={new Date(l.nextCallAt) < new Date() ? 'due-late' : ''}>{relativeTime(l.nextCallAt)}</span> : <span className="hint">—</span>}</td>
                    <td className="hide-sm num">{l.calls || 0}</td>
                    <td className="hide-sm nowrap hint">{new Date(l.createdAt).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' })}</td>
                    <td className="reach-cell"><span className="reach-edit">{reach.buttons(l)}{canWork && <button type="button" className="reach-btn edit-btn" onClick={() => setDialog({ kind: 'edit', lead: l })} title={t('Edit')} aria-label={t('Edit {name}', { name: l.name })}><Icon name="edit" size={16} /></button>}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p className="hint" style={{ padding: 18 }}>{t('No leads match these filters.')} <button className="link-btn" onClick={clear}>{t('Clear filters')}</button></p>}
          </div>
        )}
        <div className="list-foot">
          {t('Showing {min} of {n}', { min: Math.min(shown, filtered.length).toLocaleString(), n: filtered.length.toLocaleString() })}{filtersOn ? ` ${t('matching ({n} total)', { n: leads.length.toLocaleString() })}` : ''}
          {filtered.length > shown && <button className="btn btn-sm" onClick={() => setShown(s => s + PAGE * 5)}>{t('Show more')}</button>}
        </div>
      </div>

      {reach.more}
      {dialog?.kind === 'status' && <StatusDialog count={picked.size} onClose={() => setDialog(null)} onPick={s => bulk('status', s, t('Moved to {s}', { s: t(s) }))} />}
      {dialog?.kind === 'addTag' && <TextDialog title={t('Add a tag to {size} leads', { size: picked.size })} label={t('Tag')} list={tags} placeholder={t('e.g. Hot, NRI, Diwali offer')} max={30}
        button={t('Add tag')} onClose={() => setDialog(null)} onSave={v => bulk('addTag', v, t('Tag “{v}” added', { v }))} />}
      {dialog?.kind === 'removeTag' && <PickDialog title={t('Remove a tag from {size} leads', { size: picked.size })} options={[...new Set(pickedLeads.flatMap(l => l.tags ?? []))]}
        empty={t('None of the selected leads have tags.')} button={t('Remove tag')} onClose={() => setDialog(null)} onSave={v => bulk('removeTag', v, t('Tag “{v}” removed', { v }))} />}
      {dialog?.kind === 'source' && <TextDialog title={t('Set the source of {size} leads', { size: picked.size })} label={t('Source')} list={[...new Set([...sourcesHere(), ...sources])]} placeholder={t('e.g. Facebook ad')}
        max={60} allowEmpty button={t('Save source')} onClose={() => setDialog(null)} onSave={v => bulk('source', v, v ? t('Source set to {v}', { v }) : t('Source cleared'))} />}
      {dialog?.kind === 'assign' && <PickDialog title={t('Assign {size} leads to', { size: picked.size })} options={team.map(m => ({ value: m.id, label: m.name }))} extra={{ value: null, label: t('Nobody (unassigned)') }}
        button={t('Assign')} onClose={() => setDialog(null)} onSave={(v, label) => bulk('assign', v, t('Assigned to {label}', { label }))} />}
      {dialog?.kind === 'delete' && (
        <Modal title={t(picked.size === 1 ? 'Delete {size} lead?' : 'Delete {size} leads?', { size: picked.size })} onClose={() => setDialog(null)}>
          <p>{t.rich('Their call history, reminders and brochure records go too. This can’t be undone. You may want to {button}.', { button: <button className="link-btn" onClick={() => exportPicked('xlsx')}>{t('export them first')}</button> })}</p>
          <div className="row"><button className="btn" onClick={() => setDialog(null)}>{t('Cancel')}</button><button className="btn btn-danger" onClick={() => bulk('delete', null, t('Deleted'))}><Icon name="trash" />{t('Delete')}</button></div>
        </Modal>
      )}
      {dialog?.kind === 'edit' && <EditLead lead={dialog.lead} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} onDeleted={() => { setDialog(null); load(); }} />}
      {dialog?.kind === 'whatsapp' && <WhatsAppQueue leads={pickedLeads} user={user} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'merge' && <MergeDialog leads={pickedLeads} onClose={() => setDialog(null)} onDone={async () => { setDialog(null); setPicked(new Set()); await load(); }} />}
      {showDupes && <Duplicates leads={leads} canWork={canWork} onClose={() => setShowDupes(false)} onMerged={load} />}
    </>
  );
}

function ExportMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="menu-wrap">
      <button className="btn" onClick={() => setOpen(o => !o)} aria-expanded={open}><Icon name="download" />{t('Export')}</button>
      {open && (
        <div className="menu rise" onMouseLeave={() => setOpen(false)}>
          <a href="/api/leads/export?format=xlsx" onClick={() => setOpen(false)}><Icon name="table" />{t('All leads as Excel')}</a>
          <a href="/api/leads/export?format=csv" onClick={() => setOpen(false)}><Icon name="file" />{t('All leads as CSV')}</a>
          <small>{t('To export some, select them first.')}</small>
        </div>
      )}
    </div>
  );
}

function StatusDialog({ count, onClose, onPick }) {
  const t = useT();
  const STATUSES = useStages();
  return (
    <Modal title={t(count === 1 ? 'Move {count} lead to a stage' : 'Move {count} leads to a stage', { count })} onClose={onClose}>
      <div className="outcomes compact">
        {STATUSES.map(s => <button key={s.id} className="outcome" onClick={() => onPick(s.id)}><span className="dot" style={{ background: s.color }} />{t(s.id)}</button>)}
      </div>
      <div className="row"><button className="btn" onClick={onClose}>{t('Cancel')}</button></div>
    </Modal>
  );
}

function TextDialog({ title, label, list, placeholder, max, button, allowEmpty, onClose, onSave }) {
  const t = useT();
  const [value, setValue] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <form method="post" onSubmit={e => { e.preventDefault(); if (value.trim() || allowEmpty) onSave(value.trim()); }}>
        <label className="label" htmlFor="bulk-text">{label}</label>
        <input id="bulk-text" className="input" list="bulk-list" value={value} onChange={e => setValue(e.target.value)} maxLength={max} placeholder={placeholder} autoFocus />
        <datalist id="bulk-list">{list.map(x => <option key={x} value={x}>{t(x) === x ? undefined : t(x)}</option>)}</datalist>
        <div className="row"><button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={!value.trim() && !allowEmpty}>{button}</button></div>
      </form>
    </Modal>
  );
}

function PickDialog({ title, options, extra, empty, button, onClose, onSave }) {
  const t = useT();
  const items = [...options.map(o => (typeof o === 'string' ? { value: o, label: o } : o)), ...(extra ? [extra] : [])];
  const [value, setValue] = useState(items[0]?.value);
  return (
    <Modal title={title} onClose={onClose}>
      {items.length === 0 ? <p className="hint">{empty}</p> : (
        <div className="pick-options">
          {items.map(o => (
            <label key={String(o.value)} className={'pick-option' + (value === o.value ? ' on' : '')}>
              <input type="radio" name="pick" checked={value === o.value} onChange={() => setValue(o.value)} />{o.label}
            </label>
          ))}
        </div>
      )}
      <div className="row"><button className="btn" onClick={onClose}>{t('Cancel')}</button>
        {items.length > 0 && <button className="btn btn-primary" onClick={() => onSave(value, items.find(o => o.value === value)?.label)}>{button}</button>}</div>
    </Modal>
  );
}

// WhatsApp doesn't allow sending to many people automatically without the paid Business API,
// so this opens each chat in turn with the message filled in; you press send in WhatsApp.
function WhatsAppQueue({ leads, user, onClose }) {
  const t = useT();
  const [text, setText] = useState(`Hi {name} 🙏\n\nThis is ${user.name.split(' ')[0]} from ${user.companyName}. `);
  const [index, setIndex] = useState(-1);
  const current = leads[index];
  const message = lead => text.replaceAll('{name}', lead.name.split(' ')[0]);
  function next() {
    const i = index + 1;
    if (i >= leads.length) { setIndex(leads.length); return; }
    setIndex(i);
    window.open(`https://wa.me/${intlNumber(leads[i].phone)}?text=${encodeURIComponent(message(leads[i]))}`, '_blank', 'noopener');
  }
  return (
    <Modal title={t(leads.length === 1 ? 'WhatsApp {n} lead' : 'WhatsApp {n} leads', { n: leads.length })} onClose={onClose} wide>
      {index < 0 ? (
        <>
          <label className="label" htmlFor="wa-text">{t.rich('Message {x}', { x: <span className="hint">{t('({name} becomes each person’s first name)')}</span> })}</label>
          <textarea id="wa-text" className="textarea" rows={6} value={text} onChange={e => setText(e.target.value)} maxLength={1500} />
          <p className="hint" style={{ marginTop: 8 }}><Icon name="info" size={13} /> {t.rich('WhatsApp opens one chat at a time with this message typed in. Press send there, come back and click {b}. Sending automatically to many people needs the WhatsApp Business API (coming later).', { b: <b>{t('Next')}</b> })}</p>
          <div className="row"><button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-wa" disabled={!text.trim()} onClick={next}><Icon name="whatsapp" />{t('Start with {name}', { name: leads[0].name.split(' ')[0] })}</button></div>
        </>
      ) : index < leads.length ? (
        <>
          <div className="wa-progress"><span style={{ width: `${((index + 1) / leads.length) * 100}%` }} /></div>
          <p>{t.rich('{b} WhatsApp opened for {name} ({phone}). Send it there, then come back.', { b: <b>{t('{n} of {n2}:', { n: index + 1, n2: leads.length })}</b>, name: <b>{current.name}</b>, phone: current.phone })}</p>
          <div className="row">
            <button className="btn" onClick={onClose}>{t('Stop here')}</button>
            <button className="btn" onClick={() => window.open(`https://wa.me/${intlNumber(current.phone)}?text=${encodeURIComponent(message(current))}`, '_blank', 'noopener')}>{t('Open again')}</button>
            <button className="btn btn-wa" onClick={next}><Icon name="arrow" />{index + 1 < leads.length ? t('Next: {name}', { name: leads[index + 1].name.split(' ')[0] }) : t('Finish')}</button>
          </div>
        </>
      ) : (
        <>
          <p><Icon name="check" size={16} /> {t('Done. You went through all {n} chats.', { n: leads.length })}</p>
          <div className="row"><button className="btn btn-primary" onClick={onClose}>{t('Close')}</button></div>
        </>
      )}
    </Modal>
  );
}
