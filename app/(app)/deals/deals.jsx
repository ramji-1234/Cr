'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Icon from '../../components/icons';
import { Avatar, Empty, api, leadsOthers, useSession, useToast, useT } from '../../components/ui';
import { dealSetupOf, money, parseMoney } from '@/lib/deals';
import { DealEditor, DealStatus, WON, dateText, forgetPickers, todayISO } from '../deal-editor';
import Collections from './collections';
import { dateLang } from '@/lib/i18n/languages';

const DAY = 864e5;
const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthName = key => new Date(key + '-01T00:00').toLocaleDateString(dateLang(), { month: 'long', year: 'numeric' });
const shiftMonth = (key, n) => { const d = new Date(key + '-01T00:00'); d.setMonth(d.getMonth() + n); return monthKey(d); };

export default function Deals() {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const canWork = user.access.active;
  const { stages } = dealSetupOf(user);
  const [deals, setDeals] = useState(null);
  const [error, setError] = useState('');
  // /deals?view=collections opens that tab (used by links from Analytics).
  const asked = useSearchParams().get('view');
  const [view, setView] = useState(['board', 'list', 'forecast', 'collections'].includes(asked) ? asked : 'board');
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const [editing, setEditing] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);
  const [losing, setLosing] = useState(null); // deal dropped on Lost

  const load = useCallback(async () => {
    try { const d = await api('/api/deals'); setDeals(d.deals); setError(''); }
    catch (e) { setError(e.message); setDeals(x => x ?? []); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const owners = useMemo(() => {
    const m = new Map();
    for (const d of deals ?? []) if (d.ownerId) m.set(d.ownerId, d.ownerName);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [deals]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (deals ?? []).filter(d => {
      if (owner && (owner === '—' ? d.ownerId : d.ownerId !== owner)) return false;
      if (!t) return true;
      return [d.title, d.leadName, d.accountName, d.ownerName, d.stage, d.lostReason].some(x => (x ?? '').toLowerCase().includes(t));
    });
  }, [deals, q, owner]);

  const numbers = useMemo(() => {
    const open = shown.filter(d => d.status === 'open');
    const chance = Object.fromEntries(stages.map(s => [s.name, s.chance]));
    const thisMonth = monthKey(new Date());
    const won = shown.filter(d => d.status === 'won' && d.closedAt && monthKey(new Date(d.closedAt)) === thisMonth);
    const recent = shown.filter(d => d.status !== 'open' && d.closedAt && Date.now() - new Date(d.closedAt) < 90 * DAY);
    const wins = recent.filter(d => d.status === 'won').length;
    return {
      open: open.reduce((a, d) => a + d.value, 0), openCount: open.length,
      weighted: open.reduce((a, d) => a + d.value * (chance[d.stage] ?? 0) / 100, 0),
      won: won.reduce((a, d) => a + d.value, 0), wonCount: won.length,
      winRate: recent.length ? Math.round((wins / recent.length) * 100) : null, closed: recent.length,
    };
  }, [shown, stages]);

  // The board: open stages, then deals won or lost in the last 30 days.
  const columns = useMemo(() => {
    const known = new Set(stages.map(s => s.name));
    const cols = stages.map((s, i) => ({ id: s.name, title: s.name, chance: s.chance,
      deals: shown.filter(d => d.status === 'open' && (d.stage === s.name || (i === 0 && !known.has(d.stage)))) }));
    const recent = d => d.closedAt && Date.now() - new Date(d.closedAt) < 30 * DAY;
    cols.push({ id: '#won', title: t('Won'), closed: 'won', deals: shown.filter(d => d.status === 'won' && recent(d)) });
    cols.push({ id: '#lost', title: t('Lost'), closed: 'lost', deals: shown.filter(d => d.status === 'lost' && recent(d)) });
    return cols;
  }, [shown, stages]);

  async function move(deal, colId) {
    if (!canWork) { toast(t('Your plan has ended. Renew to update deals.'), true); return; }
    if (colId === '#lost') { if (deal.status !== 'lost') setLosing(deal); return; }
    const body = colId === '#won' ? { status: 'won' } : { stage: colId };
    if ((colId === '#won' && deal.status === 'won') || (deal.status === 'open' && deal.stage === colId)) return;
    const before = deals;
    setDeals(ds => ds.map(d => (d.id === deal.id ? { ...d, ...(colId === '#won' ? { status: 'won', closedAt: new Date().toISOString() } : { stage: colId, status: 'open', lostReason: null }) } : d)));
    try {
      const r = await api(`/api/deals/${deal.id}`, { method: 'PATCH', body });
      setDeals(ds => ds.map(d => (d.id === deal.id ? r.deal : d)));
      forgetPickers();
      toast(colId === '#won' ? t('{title} won 🎉{x}', { title: deal.title, x: r.leadMoved ? ` · ${t('{leadName} moved to {leadMoved}', { leadName: r.deal.leadName, leadMoved: r.leadMoved })}` : '' }) : t('Moved to {colId}', { colId }));
    } catch (e) { setDeals(before); toast(e.message, true); }
  }

  if (deals === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Loading deals…')}</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Sales')}</div>
          <h1>{t('Deals')}</h1>
          <p>{t(admin ? 'Track what each person is about to buy, its value and when it should close. You see everyone’s deals.' : 'Track what each of your leads is about to buy, its value and when it should close. You see your own deals.')}</p>
        </div>
        <div className="row-gap">
          <div className="segmented" role="tablist" aria-label={t('View')}>
            {[['board', 'Board'], ['list', 'List'], ['forecast', 'Forecast'], ['collections', 'Collections']].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>{t(label)}</button>
            ))}
          </div>
          {user.perms?.export && <a className="btn" href="/api/deals/export" download><Icon name="download" />Excel</a>}
          <button className="btn btn-primary" disabled={!canWork} onClick={() => setEditing({})}><Icon name="plus" />{t('Add deal')}</button>
        </div>
      </div>
      {error && <div className="notice danger" style={{ marginBottom: 14 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}

      {view !== 'forecast' && view !== 'collections' && <>
        <div className="stats deal-stats">
          <Stat icon="target" tone="brand" value={money(numbers.open, true)} label={t(numbers.openCount === 1 ? 'Open pipeline · {openCount} deal' : 'Open pipeline · {openCount} deals', { openCount: numbers.openCount })} />
          <Stat icon="spark" tone="violet" value={money(numbers.weighted, true)} label={t('Likely value (by stage chance)')} />
          <Stat icon="check" tone="green" value={money(numbers.won, true)} label={t('Won this month · {wonCount}', { wonCount: numbers.wonCount })} />
          <Stat icon="flame" tone="amber" value={numbers.winRate === null ? '–' : numbers.winRate + '%'} label={numbers.closed ? t('Win rate, last 90 days ({closed} closed)', { closed: numbers.closed }) : t('Win rate: no deals closed yet')} />
        </div>

        <div className="filter-bar deals-filter">
          <div className="search grow"><Icon name="search" /><input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search deal, lead, account…')} aria-label={t('Search deals')} /></div>
          {admin && owners.length > 1 && (
            <select className="select" value={owner} onChange={e => setOwner(e.target.value)} aria-label={t('Owner')}>
              <option value="">{t('Everyone')}</option>
              {owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              <option value="—">{t('No owner')}</option>
            </select>
          )}
        </div>
      </>}

      {view === 'collections' ? <Collections />
        : view === 'forecast' ? <Forecast admin={admin} canWork={canWork} onOpen={() => setView('list')} />
        : deals.length === 0 ? (
          <div className="card"><Empty icon="target" title={t('No deals yet')} action={canWork && <button className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" />{t('Add your first deal')}</button>}>
            {t('A deal is something a lead is about to buy, with its value in ₹. Add one here, or from a lead’s screen with “Add deal”.')}
          </Empty></div>
        ) : view === 'board' ? (
          <div className="board" role="list" aria-label={t('Pipeline')}>
            {columns.map(col => {
              const total = col.deals.reduce((a, d) => a + d.value, 0);
              return (
                <section key={col.id} role="listitem" aria-label={t(col.title)}
                  className={'board-col' + (col.closed ? ' closed ' + col.closed : '') + (over === col.id ? ' over' : '')}
                  onDragOver={e => { if (dragId) { e.preventDefault(); setOver(col.id); } }}
                  onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(o => (o === col.id ? null : o)); }}
                  onDrop={e => { e.preventDefault(); setOver(null); const d = deals.find(x => x.id === dragId); setDragId(null); if (d) move(d, col.id); }}>
                  <header>
                    <strong>{t(col.title)}</strong>{col.chance !== undefined && <span className="chance">{col.chance}%</span>}
                    <span className="grow" /><span className="col-count">{col.deals.length}</span>
                    <small>{money(total, true)}{col.closed ? ' ' + t('· last 30 days') : ''}</small>
                  </header>
                  <div className="board-cards">
                    {col.deals.map(d => (
                      <DealCard key={d.id} deal={d} dragging={dragId === d.id} draggable={canWork}
                        onDragStart={e => { e.dataTransfer.setData('text/plain', d.id); e.dataTransfer.effectAllowed = 'move'; setDragId(d.id); }} onDragEnd={() => { setDragId(null); setOver(null); }} onOpen={() => setEditing(d)} />
                    ))}
                    {col.deals.length === 0 && <p className="board-empty">{dragId ? t('Drop here') : col.closed ? t('Nothing {closed} lately', { closed: t(col.closed) }) : t('No deals')}</p>}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <DealList deals={shown} stages={stages} admin={admin} onOpen={setEditing} />
        )}

      {editing && <DealEditor deal={editing} onClose={() => setEditing(null)} onSaved={() => load()} onDeleted={() => load()} />}
      {losing && <DealEditor deal={losing} startLost onClose={() => setLosing(null)} onSaved={() => load()} />}
    </>
  );
}

function Stat({ icon, tone, value, label }) {
  return <div className="card stat"><span className={'ico ico-' + tone}><Icon name={icon} /></span><span><b>{value}</b><small>{label}</small></span></div>;
}

function DealCard({ deal, onOpen, dragging, ...drag }) {
  const t = useT();
  const late = deal.status === 'open' && deal.expectedClose && deal.expectedClose < todayISO();
  return (
    <button className={'deal-card' + (dragging ? ' dragging' : '')} onClick={onOpen} {...drag}>
      <span className="deal-top"><strong>{deal.title}</strong><b>{money(deal.value, true)}</b></span>
      {(deal.leadName || deal.accountName) && <small className="deal-who">{[deal.accountName, deal.leadName].filter(Boolean).join(' · ')}</small>}
      <span className="deal-foot">
        {deal.status === 'lost' ? <span className="deal-reason">{t(deal.lostReason)}</span>
          : deal.status === 'won' ? <span className="deal-when">{t('Won {date}', { date: dateText(deal.closedAt) })}</span>
          : <span className={'deal-when' + (late ? ' late' : '')}><Icon name="calendar" size={12} />{deal.expectedClose ? late ? t('Was due {date}', { date: dateText(deal.expectedClose) }) : dateText(deal.expectedClose) : t('No close date')}</span>}
        <span className="grow" />
        {deal.ownerName && <span title={deal.ownerName}><Avatar name={deal.ownerName} size="xs" /></span>}
      </span>
    </button>
  );
}

function DealList({ deals, stages, admin, onOpen }) {
  const t = useT();
  const [status, setStatus] = useState('open');
  const [sort, setSort] = useState('close');
  const rows = useMemo(() => {
    const list = deals.filter(d => status === 'all' || d.status === status);
    const by = { close: (a, b) => (a.expectedClose ?? '9999').localeCompare(b.expectedClose ?? '9999'), value: (a, b) => b.value - a.value,
      recent: (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt) }[sort];
    return [...list].sort(by);
  }, [deals, status, sort]);
  const total = rows.reduce((a, d) => a + d.value, 0);
  return (
    <div className="card leads-card">
      <div className="filter-bar">
        <div className="segmented small">
          {[['open', 'Open~status'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All']].map(([id, label]) => <button key={id} className={status === id ? 'on' : ''} onClick={() => setStatus(id)}>{t(label)}</button>)}
        </div>
        <span className="grow" />
        <select className="select" value={sort} onChange={e => setSort(e.target.value)} aria-label={t('Sort')}>
          <option value="close">{t('Closing soonest')}</option><option value="value">{t('Biggest first')}</option><option value="recent">{t('Recently changed')}</option>
        </select>
      </div>
      {rows.length === 0 ? <Empty icon="target" title={t('No deals here')}>{t('Try another tab or search.')}</Empty> : (
        <div className="table-wrap leads-table">
          <table className="grid">
            <thead><tr><th>{t('Deal')}</th><th className="num">{t('Value')}</th><th>{t('Stage')}</th><th className="hide-sm">{t('Lead')}</th><th className="hide-sm">{t('Account')}</th>{admin && <th className="hide-sm">{t('Owner')}</th>}<th>{t('Close~date')}</th></tr></thead>
            <tbody>
              {rows.map(d => (
                <tr key={d.id} className="click-row" onClick={() => onOpen(d)}>
                  <td><button className="link-btn plain" onClick={e => { e.stopPropagation(); onOpen(d); }}>{d.title}</button></td>
                  <td className="num">{money(d.value)}</td>
                  <td><DealStatus deal={d} stages={stages} /></td>
                  <td className="hide-sm">{d.leadId ? <Link href={`/?lead=${d.leadId}`} onClick={e => e.stopPropagation()}>{d.leadName}</Link> : <span className="hint">—</span>}</td>
                  <td className="hide-sm">{d.accountName || <span className="hint">—</span>}</td>
                  {admin && <td className="hide-sm">{d.ownerName || <span className="hint">—</span>}</td>}
                  <td>{d.status === 'open' ? (d.expectedClose ? <span className={d.expectedClose < todayISO() ? 'late-text' : ''}>{dateText(d.expectedClose)}</span> : <span className="hint">—</span>) : dateText(d.closedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="list-foot">{t(rows.length === 1 ? '{n} deal · {amount}' : '{n} deals · {amount}', { n: rows.length, amount: money(total) })}</div>
    </div>
  );
}

// Targets, what's won, and what's likely to close this month, per person.
function Forecast({ admin, canWork }) {
  const t = useT();
  const toast = useToast();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null); // { userId: text }
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setData(null); api(`/api/deals/forecast?month=${month}`).then(setData).catch(e => toast(e.message, true)); }, [month, toast]);
  useEffect(() => { load(); }, [load]);

  async function saveTargets() {
    for (const v of Object.values(edit)) if (parseMoney(v) === null) { toast(t('Enter targets in rupees, like 500000 or 5 lakh.'), true); return; }
    setBusy(true);
    try { await api('/api/targets', { method: 'PUT', body: { month, targets: edit } }); toast(t('Targets saved')); setEdit(null); load(); }
    catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  const item = data?.totals;
  const lostMax = Math.max(1, ...(data?.lost ?? []).map(l => l.count));
  return (
    <div className="forecast stack">
      <div className="card card-pad forecast-head">
        <div className="month-nav">
          <button className="icon-btn" onClick={() => setMonth(m => shiftMonth(m, -1))} aria-label={t('Previous month')}>‹</button>
          <strong>{monthName(month)}</strong>
          <button className="icon-btn" onClick={() => setMonth(m => shiftMonth(m, 1))} aria-label={t('Next month')}>›</button>
          {month !== monthKey(new Date()) && <button className="link-btn" onClick={() => setMonth(monthKey(new Date()))}>{t('This month')}</button>}
        </div>
        {item && (
          <div className="forecast-total">
            <Progress won={item.won} likely={item.weighted} target={item.target} />
            <p className="hint">
              {t.rich('{amount} won', { amount: <b className="won-text">{money(item.won)}</b> })}{item.weighted ? <> {t.rich('+ {amount} likely from {amount2} of open deals due this month', { amount: <b>{money(item.weighted)}</b>, amount2: money(item.openValue) })}</> : ''}
              {item.target ? <> · {t.rich('target {amount} ({round}% done)', { amount: <b>{money(item.target)}</b>, round: Math.round((item.won / item.target) * 100) })}</> : admin ? ' ' + t('· no target set') : ''}
            </p>
          </div>
        )}
      </div>

      {data === null ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div> : <>
        {(data.noDate.count > 0 || data.overdue.count > 0) && (
          <div className="notice warn">
            <Icon name="alert" />
            <div className="grow">
              {data.overdue.count > 0 && <div>{t(data.overdue.count === 1 ? '{count} open deal is past its close date ({amount}). Move the date or mark them won or lost.' : '{count} open deals are past their close date ({amount}). Move the date or mark them won or lost.', { count: data.overdue.count, amount: money(data.overdue.value, true) })}</div>}
              {data.noDate.count > 0 && <div>{t(data.noDate.count === 1 ? '{count} open deal has no close date ({amount}), so it isn’t in any month’s forecast.' : '{count} open deals have no close date ({amount}), so they aren’t in any month’s forecast.', { count: data.noDate.count, amount: money(data.noDate.value, true) })}</div>}
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="users" /></div><div className="grow"><h2>{admin ? t('By person') : t('Your month')}</h2>
            <span className="hint">{t('Likely = open deals due this month × their stage’s chance of closing.')}</span></div>
            {admin && canWork && (edit
              ? <div className="row-gap"><button className="btn btn-sm" onClick={() => setEdit(null)}>{t('Cancel')}</button><button className="btn btn-sm btn-primary" disabled={busy} onClick={saveTargets}>{t('Save targets')}</button></div>
              : <button className="btn btn-sm" onClick={() => setEdit(Object.fromEntries(data.people.map(p => [p.id, p.target ? String(p.target) : ''])))}><Icon name="edit" />{t('Set targets')}</button>)}
          </div>
          <div className="table-wrap flat">
            <table className="grid forecast-table">
              <thead><tr><th>{t('Name')}</th><th className="num">{t('Target')}</th><th className="num">{t('Won')}</th><th className="num hide-sm">{t('Likely')}</th><th className="progress-col">{t('Progress')}</th></tr></thead>
              <tbody>
                {data.people.map(p => (
                  <tr key={p.id}>
                    <td><span className="who-cell"><Avatar name={p.name} size="xs" />{p.name}</span></td>
                    <td className="num">{edit ? <input className="input target-input" inputMode="decimal" value={edit[p.id] ?? ''} onChange={e => setEdit(x => ({ ...x, [p.id]: e.target.value }))} placeholder={t('e.g. 5 lakh')} aria-label={t('Target for {name}', { name: p.name })} />
                      : p.target ? money(p.target, true) : <span className="hint">—</span>}</td>
                    <td className="num">{money(p.won, true)}{p.wonCount ? <small className="hint"> ({p.wonCount})</small> : ''}</td>
                    <td className="num hide-sm">{money(p.weighted, true)}{p.openCount ? <small className="hint"> {t('of {amount}', { amount: money(p.openValue, true) })}</small> : ''}</td>
                    <td className="progress-col"><Progress won={p.won} likely={p.weighted} target={p.target} small /></td>
                  </tr>
                ))}
                {data.unowned && <tr><td className="hint">{t('No owner')}</td><td /><td className="num">{money(data.unowned.won, true)}</td><td className="num hide-sm">{money(data.unowned.weighted, true)}</td><td /></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="x" /></div><div className="grow"><h2>{t('Why deals were lost')}</h2><span className="hint">{t('Deals marked lost in {monthName}.', { monthName: monthName(month) })}</span></div></div>
          <div className="card-pad">
            {data.lost.length === 0 ? <p className="hint" style={{ margin: 0 }}>{t('No deals lost this month.')}</p> : (
              <ul className="reason-bars">
                {data.lost.map(l => (
                  <li key={l.reason}><span className="name">{t(l.reason)}</span>
                    <span className="bar"><span style={{ width: (l.count / lostMax) * 100 + '%' }} /></span>
                    <span className="num">{l.count} · {money(l.value, true)}</span></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </>}
    </div>
  );
}

// Won (solid) and likely (striped) against the target.
function Progress({ won, likely, target, small }) {
  const t = useT();
  if (!target) return small ? <span className="hint">{won || likely ? t('No target') : ''}</span> : null;
  const w = Math.min(100, (won / target) * 100), l = Math.min(100 - w, (likely / target) * 100);
  return (
    <div className={'goal-bar' + (small ? ' small' : '')} title={t('{round}% won, {round2}% with likely deals', { round: Math.round((won / target) * 100), round2: Math.round(((won + likely) / target) * 100) })}>
      <span className="won" style={{ width: w + '%', background: WON }} /><span className="likely" style={{ width: l + '%' }} />
      {!small && <i style={{ left: '100%' }} />}
    </div>
  );
}

