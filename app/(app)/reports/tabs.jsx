'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Avatar, Empty, api, relativeTime, useSession, useT } from '../../components/ui';
import { BarChart, SERIES } from '../../components/charts';
import { money } from '@/lib/deals';
import { Tile } from './reports';
import { useReach } from '../reach';
import { sourceText } from '../lead-tags';
import { dateLang } from '@/lib/i18n/languages';
import { countText, moneySign } from '@/lib/countries';

// ---------- shared: date range, loading, Excel ----------
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
export const PRESETS = [
  ['today', 'Today', () => [daysAgo(0), daysAgo(0)]],
  ['7d', 'Last 7 days', () => [daysAgo(6), daysAgo(0)]],
  ['30d', 'Last 30 days', () => [daysAgo(29), daysAgo(0)]],
  ['month', 'This month', () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), daysAgo(0)]; }],
  ['last', 'Last month', () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]; }],
  ['90d', 'Last 90 days', () => [daysAgo(89), daysAgo(0)]],
];
const dayLabel = key => new Date(key + 'T00:00').toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' });
const count = countText;
const pct = v => (v === null || v === undefined ? '–' : v + '%');
const talk = (s, t) => (!s ? t('{n} min', { n: 0 }) : s >= 3600 ? t('{h}h {m}m', { h: Math.floor(s / 3600), m: Math.round((s % 3600) / 60) }) : s >= 60 ? t('{n} min', { n: Math.round(s / 60) }) : t('{n}s', { n: s }));
// 7 am to 10 pm, and more only when somebody called earlier or later.
const workHours = all => { const on = all.filter(h => h.calls).map(h => h.hour); return all.filter(h => h.hour >= Math.min(7, ...on) && h.hour <= Math.max(22, ...on)); };
const hourLabel = h => (h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : h - 12 + 'p');

export function RangeBar({ range, setRange, onExcel, busy }) {
  const t = useT();
  const user = useSession();
  // Dates are written in the browser's language, so they're drawn only once the page is in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const custom = range.preset === 'custom';
  return (
    <div className="card card-pad report-bar range-bar">
      <div className="range-presets">
        <select className="select" value={range.preset} aria-label={t('Period')} onChange={e => {
          const p = PRESETS.find(x => x[0] === e.target.value);
          setRange(p ? { preset: p[0], from: p[2]()[0], to: p[2]()[1] } : { ...range, preset: 'custom' });
        }}>
          {PRESETS.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
          <option value="custom">{t('Choose dates…')}</option>
        </select>
        {custom && <>
          <input className="input" type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} aria-label={t('From')} />
          <span className="hint">{t('to')}</span>
          <input className="input" type="date" value={range.to} min={range.from} max={daysAgo(0)} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} aria-label={t('To')} />
        </>}
        {!custom && mounted && <span className="hint">{dayLabel(range.from)}{range.from !== range.to ? ` – ${dayLabel(range.to)}` : ''}</span>}
      </div>
      {user.perms?.export && <button className="btn btn-sm" onClick={onExcel} disabled={busy}><Icon name="download" />Excel</button>}
    </div>
  );
}

function useReport(kind, range, person) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    api(`/api/reports/${kind}?from=${range.from}&to=${range.to}&person=${person}`).then(d => live && setData(d)).catch(e => { if (live) { setError(e.message); setData(x => x ?? false); } });
    return () => { live = false; };
  }, [kind, range.from, range.to, person]);
  return { data, error };
}

export async function excel(name, sheets) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [title, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'Nothing in this period' }]), title.slice(0, 31));
  XLSX.writeFile(book, name);
}

function Loading({ data, error, children }) {
  const t = useT();
  if (error && !data) return <div className="notice danger"><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>;
  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Loading report…')}</div>;
  return children;
}

function Card({ icon, title, hint, right, children, pad = false }) {
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div className="grow"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>{right}</div>
      {pad ? <div className="card-pad">{children}</div> : children}
    </div>
  );
}

// Horizontal bars with the number written on each, so no hover is needed.
export function HBars({ rows, max, color = SERIES.blue, format = count }) {
  const top = max ?? Math.max(1, ...rows.map(r => r.value));
  return (
    <ul className="hbars">
      {rows.map(r => (
        <li key={r.label}>
          <span className="hb-label">{r.dot && <i style={{ background: r.dot }} />}{r.label}</span>
          <span className="hb-track"><span className="hb-fill" style={{ width: `${Math.max(r.value ? 2 : 0, (r.value / top) * 100)}%`, background: r.color ?? color }} /></span>
          <span className="hb-value">{format(r.value)}{r.note && <small>{r.note}</small>}</span>
        </li>
      ))}
    </ul>
  );
}

const fileName = (kind, range, who) => `TAG ${kind} ${range.from} to ${range.to}${who ? ' ' + who : ''}.xlsx`;

// ---------- calls ----------
export function CallsTab({ range, setRange, person, who }) {
  const t = useT();
  const { data, error } = useReport('calls', range, person);
  const [view, setView] = useState('chart');
  const s = data?.summary;
  const download = () => excel(fileName('calls', range, who), {
    'By day': data.days.map(d => ({ Day: d.day, Calls: d.calls, Connected: d.connected })),
    'By person': data.people.map(p => ({ Name: p.name, Calls: p.calls, Connected: p.connected, 'Connect rate %': p.connectRate ?? '', 'Talk time (min)': Math.round(p.talkSeconds / 60),
      'Average call (sec)': p.averageSeconds ?? '', 'Days calling': p.activeDays, 'Calls per day': p.perDay, 'Leads called': p.leads })),
    'By hour': data.hours.map(h => ({ Hour: `${h.hour}:00`, Calls: h.calls, Connected: h.connected })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="phone" tone="brand" value={count(s.calls)} label={t('Calls · about {perDay} a day when calling', { perDay: s.perDay })} />
            <Tile icon="check" tone="green" value={pct(s.connectRate)} label={t('Connected · {count} calls', { count: count(s.connected) })} />
            <Tile icon="clock" tone="blue" value={talk(s.talkSeconds, t)} label={t('Talk time')} />
            <Tile icon="spark" tone="violet" value={s.averageSeconds === null ? '–' : talk(s.averageSeconds, t)} label={t('Average call')} />
          </div>
          <Card icon="chart" title={t('Calls per day')} hint={t('Tap a bar for the numbers.')}
            right={<div className="segmented small" role="tablist" aria-label={t('Chart or table')}>{[['chart', 'Chart'], ['table', 'Table']].map(([id, l]) => <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>{t(l)}</button>)}</div>}>
            {view === 'chart' ? (
              <div className="card-pad"><BarChart label={t('Calls and connected calls per day')} data={data.days} keyOf={d => d.day} labelOf={d => String(Number(d.day.slice(8)))} titleOf={d => dayLabel(d.day)}
                format={v => count(v)} series={[{ key: 'calls', label: t('Calls'), color: SERIES.blue }, { key: 'connected', label: t('Connected'), color: SERIES.orange }]} /></div>
            ) : (
              <div className="table-wrap flat"><table className="grid report-table static"><thead><tr><th>{t('Day')}</th><th className="num">{t('Calls')}</th><th className="num">{t('Connected')}</th></tr></thead>
                <tbody>{[...data.days].reverse().map(d => <tr key={d.day}><td>{dayLabel(d.day)}</td><td className="num">{d.calls}</td><td className="num">{d.connected}</td></tr>)}</tbody></table></div>
            )}
          </Card>
          <Card icon="users" title={t('Each person')} hint={t('Connect rate = calls that weren’t no-answer or wrong number.')}>
            <div className="table-wrap flat"><table className="grid report-table static">
              <thead><tr><th>{t('Person')}</th><th className="num">{t('Calls')}</th><th className="num">{t('Connected')}</th><th className="num">{t('Rate')}</th><th className="num">{t('Talk time')}</th><th className="num">{t('Avg call')}</th><th className="num">{t('Per day')}</th><th className="num">{t('Leads')}</th></tr></thead>
              <tbody>{data.people.map(p => (
                <tr key={p.id}><td><span className="person-cell"><Avatar name={p.name} size="xs" />{p.name}</span></td><td className="num">{p.calls}</td><td className="num">{p.connected}</td>
                  <td className="num">{pct(p.connectRate)}</td><td className="num">{talk(p.talkSeconds, t)}</td><td className="num">{p.averageSeconds === null ? '–' : talk(p.averageSeconds, t)}</td><td className="num">{p.perDay}</td><td className="num">{p.leads}</td></tr>
              ))}</tbody></table></div>
          </Card>
          <Card icon="clock" title={t('Best time to call')} hint={t('Calls and connected calls by hour of the day. Call when people pick up.')}>
            <div className="card-pad"><BarChart label={t('Calls by hour of day')} height={190} data={workHours(data.hours)} keyOf={d => String(d.hour)} labelOf={d => hourLabel(d.hour)}
              titleOf={d => `${hourLabel(d.hour)}m – ${hourLabel((d.hour + 1) % 24)}m`} format={v => count(v)}
              series={[{ key: 'calls', label: t('Calls'), color: SERIES.blue }, { key: 'connected', label: t('Connected'), color: SERIES.orange }]} /></div>
          </Card>
        </div>
      )}</Loading>
    </>
  );
}

// ---------- leads, stages, sources ----------
export function LeadsTab({ range, setRange, person, who }) {
  const t = useT();
  const { data, error } = useReport('leads', range, person);
  const reach = useReach();
  const s = data?.summary;
  const download = () => excel(fileName('leads', range, who), {
    Funnel: [...data.funnel.map(f => ({ Stage: f.name, 'Leads that got this far': f.reached, '% of leads': f.ofAll, '% of the step before': f.fromPrevious ?? '' })),
      ...data.outcomes.map(o => ({ Stage: o.name, 'Leads that got this far': o.reached, '% of leads': '', '% of the step before': 'outcome' }))],
    'Stage now': data.stages.map(x => ({ Stage: x.name, Leads: x.leads })),
    Sources: data.sources.map(x => ({ Source: x.source, Leads: x.leads, Called: x.contacted, 'Called %': x.contactRate, Won: x.converted, 'Won %': x.conversionRate, 'Deals won': x.dealsWon, [`Sales (${moneySign()})`]: x.revenue })),
    'Stage moves': data.moves.map(m => ({ From: m.from, To: m.to, Leads: m.leads })),
    'Lead age': data.ages.map(a => ({ Age: a.label, 'Open leads': a.leads })),
    'Never called': data.untouched.map(l => ({ Name: l.name, Phone: l.phone, Source: l.source ?? '', 'Assigned to': l.assignedName ?? '', 'Added on': l.createdAt?.slice(0, 10) })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="plus" tone="brand" value={count(s.leads)} label={t('New leads in this period')} />
            <Tile icon="check" tone="green" value={count(s.converted)} label={t('Won so far{x}', { x: s.leads ? ` · ${Math.round((s.converted / s.leads) * 100)}%` : '' })} />
            <Tile icon="alert" tone="rose" value={count(s.untouched)} label={t('Open leads never called')} />
            <Tile icon="clock" tone="amber" value={t('{n} d', { n: s.averageAgeDays })} label={t('Average age of open leads')} />
          </div>
          <div className="report-two">
            <Card icon="filter" title={t('Funnel')} hint={t('Of the leads that came in, how many got at least this far.')} pad>
              {s.leads === 0 ? <p className="hint" style={{ margin: 0 }}>{t('No new leads in this period.')}</p> : (
<>
                <HBars max={Math.max(1, s.leads)} rows={data.funnel.map(f => ({ label: t(f.name), value: f.reached, color: f.color,
                  note: f.fromPrevious === null ? t('{ofAll}% of leads', { ofAll: f.ofAll }) : t('{fromPrevious}% of the step before', { fromPrevious: f.fromPrevious }) }))} />
                {data.outcomes.some(o => o.reached) && <p className="hint funnel-out">{t('Along the way:')} {data.outcomes.filter(o => o.reached).map(o => `${t(o.name)} ${o.reached}`).join(' · ')}</p>}
                </>
              )}
            </Card>
            <Card icon="list" title={t('Where they are now')} hint={t('Current stage of the leads that came in.')} pad>
              {s.leads === 0 ? <p className="hint" style={{ margin: 0 }}>{t('No new leads in this period.')}</p> : <HBars rows={data.stages.filter(x => x.leads).map(x => ({ label: t(x.name), value: x.leads, color: x.color }))} />}
            </Card>
          </div>
          <Card icon="globe" title={t('Lead sources')} hint={t('Leads from each source in this period, how many were called and won, and the sales from them.')}>
            {data.sources.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>{t('No new leads in this period.')}</p> : (
              <div className="table-wrap flat"><table className="grid report-table static">
                <thead><tr><th>{t('Source')}</th><th className="num">{t('Leads')}</th><th className="num">{t('Called')}</th><th className="num">{t('Won')}</th><th className="num">{t('Won %')}</th><th className="num">{t('Deals')}</th><th className="num">{t('Sales')}</th></tr></thead>
                <tbody>{data.sources.map(x => (
                  <tr key={x.source}><td>{sourceText(t, x.source)}</td><td className="num">{x.leads}</td><td className="num">{x.contacted} <span className="hint">({x.contactRate}%)</span></td><td className="num">{x.converted}</td>
                    <td className="num">{x.conversionRate}%</td><td className="num">{x.dealsWon}</td><td className="num">{money(x.revenue, true)}</td></tr>
                ))}</tbody></table></div>
            )}
          </Card>
          <div className="report-two">
            <Card icon="arrow" title={t('Stage to stage')} hint={t('Leads that moved between stages in this period.')}>
              {data.moves.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>{t('No stage changes recorded in this period. (History is kept from now on.)')}</p> : (
                <div className="table-wrap flat"><table className="grid report-table static"><thead><tr><th>{t('From')}</th><th>{t('To')}</th><th className="num">{t('Leads')}</th></tr></thead>
                  <tbody>{data.moves.map(m => <tr key={m.from + m.to}><td>{t(m.from)}</td><td>{t(m.to)}</td><td className="num">{m.leads}</td></tr>)}</tbody></table></div>
              )}
            </Card>
            <Card icon="clock" title={t('Age of open leads')} hint={t('Today, for all open leads (not only this period).')} pad>
              <HBars rows={data.ages.map(a => ({ label: t(a.label), value: a.leads }))} color={SERIES.orange} />
            </Card>
          </div>
          <Card icon="alert" title={t('Never called')} hint={t('Oldest open leads nobody has called yet. Tap to open.')}>
            {data.untouched.length === 0 ? <Empty icon="check" title={t('Every open lead has been called')}>{t('Nice work.')}</Empty> : (
              <ul className="report-list">{data.untouched.map(l => (
                <li key={l.id}><Link className="grow untouched-link" href={`/?lead=${l.id}`}><strong>{l.name}</strong><small>{[l.phone, l.source && sourceText(t, l.source), l.assignedName ?? t('Unassigned'), t('added {time}', { time: relativeTime(l.createdAt) })].filter(Boolean).join(' · ')}</small></Link>{reach.buttons(l)}<Icon name="arrow" size={16} /></li>
              ))}</ul>
            )}
            {reach.more}
          </Card>
        </div>
      )}</Loading>
    </>
  );
}

// ---------- deals ----------
export function PipelineTab({ range, setRange, person, who }) {
  const t = useT();
  const { data, error } = useReport('pipeline', range, person);
  const s = data?.summary;
  const download = () => excel(fileName('pipeline', range, who), {
    'Open by stage': data.byStage.map(x => ({ Stage: x.stage, 'Chance %': x.chance, Deals: x.deals, [`Value (${moneySign()})`]: x.value, [`Likely (${moneySign()})`]: Math.round(x.weighted) })),
    'Won and lost by month': data.months.map(m => ({ Month: m.month, Won: m.won, [`Won (${moneySign()})`]: m.wonValue, Lost: m.lost, [`Lost (${moneySign()})`]: m.lostValue })),
    'By person': data.people.map(p => ({ Name: p.name, Won: p.won, [`Won (${moneySign()})`]: p.wonValue, Lost: p.lost, 'Win rate %': p.winRate ?? '', [`Average deal (${moneySign()})`]: p.averageDeal ? Math.round(p.averageDeal) : '',
      'Sales cycle (days)': p.cycleDays ?? '', 'Open deals': p.openDeals, [`Open (${moneySign()})`]: p.openValue })),
    'Lost reasons': data.reasons.map(r => ({ Reason: r.reason, Deals: r.deals, [`Value (${moneySign()})`]: r.value })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="target" tone="brand" value={money(s.openValue, true)} label={t(s.openDeals === 1 ? 'Open pipeline · {openDeals} deal' : 'Open pipeline · {openDeals} deals', { openDeals: s.openDeals })} />
            <Tile icon="spark" tone="violet" value={money(s.weighted, true)} label={t('Likely, by stage chance')} />
            <Tile icon="check" tone="green" value={money(s.wonValue, true)} label={t(s.won === 1 ? 'Won in this period · {won} deal' : 'Won in this period · {won} deals', { won: s.won })} />
            <Tile icon="flame" tone="amber" value={pct(s.winRate)} label={t('Win rate · {won} won, {lost} lost', { won: s.won, lost: s.lost })} />
            <Tile icon="star" tone="blue" value={s.averageDeal ? money(s.averageDeal, true) : '–'} label={t('Average deal won')} />
            <Tile icon="clock" tone="rose" value={s.cycleDays === null ? '–' : t('{n} d', { n: s.cycleDays })} label={t('Sales cycle (added → won)')} />
          </div>
          <div className="report-two">
            <Card icon="pipeline" title={t('Open deals by stage')} hint={t('All open deals today, by value.')} pad>
              {s.openDeals === 0 ? <p className="hint" style={{ margin: 0 }}>{t('No open deals.')}</p>
                : <HBars rows={data.byStage.map(x => ({ label: `${t(x.stage)}${x.chance ? ` · ${x.chance}%` : ''}`, value: x.value, note: t(x.deals === 1 ? '{deals} deal' : '{deals} deals', { deals: x.deals }) }))} format={v => money(v, true)} />}
            </Card>
            <Card icon="x" title={t('Why deals were lost')} hint={t('Deals lost in this period.')} pad>
              {data.reasons.length === 0 ? <p className="hint" style={{ margin: 0 }}>{t('No deals lost in this period.')}</p>
                : <HBars rows={data.reasons.map(r => ({ label: t(r.reason), value: r.deals, note: money(r.value, true) }))} color={SERIES.orange} />}
            </Card>
          </div>
          <Card icon="chart" title={t('Won and lost, month by month')} hint={t('12 months up to {date}, by value.', { date: new Date(range.to + 'T00:00').toLocaleDateString(dateLang(), { month: 'long', year: 'numeric' }) })}>
            <div className="card-pad"><BarChart label={t('Value of deals won and lost by month')} data={data.months} format={(v, short) => money(v, short)}
              series={[{ key: 'wonValue', label: t('Won'), color: SERIES.blue }, { key: 'lostValue', label: t('Lost'), color: SERIES.orange }]} /></div>
          </Card>
          <Card icon="users" title={t('Each person')} hint={t('Won, lost and cycle are for this period; open deals are today.')}>
            <div className="table-wrap flat"><table className="grid report-table static">
              <thead><tr><th>{t('Person')}</th><th className="num">{t('Won')}</th><th className="num">{t('Won ₹')}</th><th className="num">{t('Lost')}</th><th className="num">{t('Win rate')}</th><th className="num">{t('Avg deal')}</th><th className="num">{t('Cycle')}</th><th className="num">{t('Open ₹')}</th></tr></thead>
              <tbody>{data.people.map(p => (
                <tr key={p.id}><td><span className="person-cell"><Avatar name={p.name} size="xs" />{p.name}</span></td><td className="num">{p.won}</td><td className="num">{money(p.wonValue, true)}</td><td className="num">{p.lost}</td>
                  <td className="num">{pct(p.winRate)}</td><td className="num">{p.averageDeal ? money(p.averageDeal, true) : '–'}</td><td className="num">{p.cycleDays === null ? '–' : t('{n} d', { n: p.cycleDays })}</td><td className="num">{money(p.openValue, true)}</td></tr>
              ))}</tbody></table></div>
          </Card>
        </div>
      )}</Loading>
    </>
  );
}

// ---------- team right now ----------
const STATE = { on_call: ['On a call', 'live'], calling: ['Calling', 'live'], recent: ['Called within the hour', 'recent'], idle: ['Not calling', 'idle'] };

export function LiveTab() {
  const t = useT();
  const user = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/api/reports/live').then(d => { setData(d); setError(''); }).catch(e => setError(e.message)), []);
  useEffect(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]);
  if (error && !data) return <div className="notice danger"><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>;
  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Loading…')}</div>;
  const s = data.summary;
  return (
    <div className="stack report">
      <div className="card card-pad report-bar"><span className="live-dot" aria-hidden="true" /><span className="grow">{t('Live. Updates every 30 seconds{x}.', { x: data.at ? ` · ${t('last at {date}', { date: new Date(data.at).toLocaleTimeString(dateLang(), { hour: 'numeric', minute: '2-digit' }) })}` : '' })}</span>
        <button className="btn btn-sm" onClick={load}>{t('Refresh')}</button></div>
      <div className="stats report-stats">
        <Tile icon="phone" tone="green" value={t('{active} of {people}', { active: s.active, people: s.people })} label={t('Calling right now')} />
        <Tile icon="target" tone="brand" value={count(s.calls)} label={t('Calls today · {connected} connected', { connected: s.connected })} />
        <Tile icon="alert" tone="rose" value={count(s.missed)} label={t('Missed callbacks')} />
        <Tile icon="check" tone="amber" value={count(s.lateTasks)} label={t('Overdue tasks')} />
      </div>
      <div className="live-grid">
        {data.people.map(p => {
          const [label, tone] = STATE[p.state];
          return (
            <div key={p.id} className={'card live-card ' + tone}>
              <div className="live-top"><Avatar name={p.name} /><span className="grow"><strong>{p.name}{p.id === user.id ? ' ' + t('(you)') : ''}</strong>
                <small className={'live-state ' + tone}><i />{t(label)}{p.lastCallAt ? ` · ${t('last call {time}{x}', { time: relativeTime(p.lastCallAt), x: p.lastLead ? ` ${t('with {lastLead}', { lastLead: p.lastLead })}` : '' })}` : ' ' + t('· no calls yet')}</small></span></div>
              <div className="live-nums">
                <span><b>{p.calls}{p.target ? <span className="of">/{p.target}</span> : ''}</b><small>{p.target ? t('calls · {round}% of target', { round: Math.round((p.calls / p.target) * 100) }) : t('calls today')}</small></span>
                <span><b>{p.connected}</b><small>{t('connected')}</small></span>
                <span><b>{talk(p.talkSeconds, t)}</b><small>{t('talk time')}</small></span>
              </div>
              <div className="live-flags">
                {p.missed > 0 && <span className="flag bad"><Icon name="alert" size={12} />{t(p.missed === 1 ? '{missed} missed callback' : '{missed} missed callbacks', { missed: p.missed })}</span>}
                {p.lateTasks > 0 && <span className="flag bad"><Icon name="check" size={12} />{t(p.lateTasks === 1 ? '{lateTasks} overdue task' : '{lateTasks} overdue tasks', { lateTasks: p.lateTasks })}</span>}
                {p.dueLater > 0 && <span className="flag"><Icon name="clock" size={12} />{t('{dueLater} more due today', { dueLater: p.dueLater })}</span>}
                {p.untouched > 0 && <span className="flag"><Icon name="phone" size={12} />{t('{untouched} never called', { untouched: p.untouched })}</span>}
                {!p.missed && !p.lateTasks && !p.dueLater && !p.untouched && <span className="flag ok"><Icon name="check" size={12} />{t('All caught up')}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- projects and channel partners (real estate) ----------
export function ProjectsTab({ range, setRange, person, who }) {
  const t = useT();
  const { data, error } = useReport('projects', range, person);
  const s = data?.summary;
  const download = () => excel(fileName('projects', range, who), {
    Projects: data.projects.map(p => ({ Project: p.name, 'New leads': p.leads, 'Site visits': p.visits, 'Visits done': p.visitsDone, Bookings: p.bookings, [`Booked (${moneySign()})`]: p.value,
      'Units available': p.units.available ?? 0, 'On hold': p.units.hold ?? 0, 'Booked units': p.units.booked ?? 0, Sold: p.units.sold ?? 0 })),
    'Channel partners': data.partners.map(p => ({ Partner: p.name, Firm: p.firm, 'New leads': p.leads, 'Visits done': p.visitsDone, Bookings: p.bookings, [`Booked (${moneySign()})`]: p.value, [`Commission (${moneySign()})`]: p.commission })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="users" tone="brand" value={count(s.leads)} label={t('New leads for a project')} />
            <Tile icon="calendar" tone="violet" value={count(s.visitsDone)} label={t('Site visits done · {count} booked', { count: count(s.visits) })} />
            <Tile icon="check" tone="green" value={count(s.bookings)} label={t('Bookings · {amount}', { amount: money(s.value, true) })} />
            <Tile icon="flame" tone="amber" value={s.visitsDone ? pct(Math.round((s.bookings / s.visitsDone) * 100)) : '–'} label={t('Visits that turned into bookings')} />
            <Tile icon="building" tone="blue" value={count(s.available)} label={t('Units available today')} />
          </div>
          {data.projects.length === 0 ? <div className="card"><Empty icon="building" title={t('No projects yet')}>{t.rich('Add projects in {link} and tag leads with the project they want.', { link: <Link href="/inventory">{t('Inventory')}</Link> })}</Empty></div> : <>
            <Card icon="chart" title={t('Bookings by project')} hint={t('Value booked in this period.')} pad>
              <HBars rows={data.projects.map(p => ({ label: p.name, value: p.value, note: t(p.bookings === 1 ? '{bookings} booking' : '{bookings} bookings', { bookings: p.bookings }) }))} format={v => money(v, true)} />
            </Card>
            <Card icon="building" title={t('Each project')} hint={t('Leads, visits and bookings are for this period; units are as of today.')}>
              <div className="table-wrap flat"><table className="grid report-table static">
                <thead><tr><th>{t('Project')}</th><th className="num">{t('Leads')}</th><th className="num">{t('Visits')}</th><th className="num">{t('Done')}</th><th className="num">{t('Bookings')}</th><th className="num">{t('Booked ₹')}</th><th className="num">{t('Available')}</th><th className="num">{t('Hold~status')}</th><th className="num">{t('Booked')}</th><th className="num">{t('Sold')}</th></tr></thead>
                <tbody>{data.projects.map(p => (
                  <tr key={p.id}><td>{p.name}</td><td className="num">{p.leads}</td><td className="num">{p.visits}</td><td className="num">{p.visitsDone}</td><td className="num">{p.bookings}</td><td className="num">{money(p.value, true)}</td>
                    <td className="num">{p.units.available ?? 0}</td><td className="num">{p.units.hold ?? 0}</td><td className="num">{p.units.booked ?? 0}</td><td className="num">{p.units.sold ?? 0}</td></tr>
                ))}</tbody></table></div>
            </Card>
          </>}
          <Card icon="briefcase" title={t('Channel partners')} hint={t('Partners with leads, visits or bookings in this period.')}>
            {data.partners.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>{t('No partner activity in this period.')}</p> : (
              <div className="table-wrap flat"><table className="grid report-table static">
                <thead><tr><th>{t('Partner')}</th><th className="num">{t('Leads')}</th><th className="num">{t('Visits done')}</th><th className="num">{t('Bookings')}</th><th className="num">{t('Booked ₹')}</th><th className="num">{t('Commission')}</th></tr></thead>
                <tbody>{data.partners.map(p => <tr key={p.id}><td>{p.name}{p.firm ? <small className="hint"> · {p.firm}</small> : null}</td><td className="num">{p.leads}</td><td className="num">{p.visitsDone}</td><td className="num">{p.bookings}</td><td className="num">{money(p.value, true)}</td><td className="num">{money(p.commission, true)}</td></tr>)}</tbody>
              </table></div>
            )}
          </Card>
        </div>
      )}</Loading>
    </>
  );
}
