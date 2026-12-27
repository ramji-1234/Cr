'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Empty, api, leadsOthers, useSession, useT } from '../../components/ui';
import { BarChart, Donut, Heatmap, LineChart, SERIES } from '../../components/charts';
import { Change, Kpi, Panel, Pick } from '../../components/stat-cards';
import { sourceText } from '../lead-tags';
import { HBars, PRESETS, RangeBar, excel } from '../reports/tabs';
import { money } from '@/lib/deals';
import { dateLang } from '@/lib/i18n/languages';
import { countText } from '@/lib/countries';

// The whole business on one page: totals against the period before, what stands out, and a chart for each question an
// owner asks. Every chart can be switched to a table. Numbers come from the same queries as Reports (lib/business.js).
const count = v => countText(Math.round(Number(v ?? 0)));
const rupee = (v, short) => money(v ?? 0, short ?? true);
const pct = v => (v === null || v === undefined ? '–' : v + '%');
const dateOf = key => new Date(key + 'T00:00');
const dayShort = d => dateOf(d.day).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' });
const monthOf = key => new Date(key + '-01T00:00').toLocaleDateString(dateLang(), { month: 'long', year: 'numeric' });

export default function Analytics() {
  const t = useT();
  const user = useSession();
  const boss = leadsOthers(user);
  const [person, setPerson] = useState('all');
  const [team, setTeam] = useState([]);
  const [range, setRange] = useState(() => { const p = PRESETS[2]; const [from, to] = p[2](); return { preset: p[0], from, to }; });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (boss) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [boss]);
  const who = boss ? person : user.id;
  useEffect(() => {
    let live = true;
    setLoading(true); setError('');
    api(`/api/analytics?from=${range.from}&to=${range.to}&person=${who}`).then(d => live && setData(d)).catch(e => live && setError(e.message)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [range.from, range.to, who]);

  const save = () => excel(`analytics-${range.from}-to-${range.to}.xlsx`, sheets(data));
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Sales')}</div>
          <h1>{t.rich('Business {b}', { b: <em>{t('analytics')}</em> })}</h1>
          <p>{boss ? t('Leads, calls, sales and money in one place, and what to do about them.') : t('Your own numbers in one place. Only you and your admins can see them.')}</p>
        </div>
        {boss && team.length > 1 && (
          <div className="row-gap report-actions">
            <select className="select" value={person} onChange={e => setPerson(e.target.value)} aria-label={t('Whose numbers')}>
              <option value="all">{t('Whole team')}</option>
              {team.map(item => <option key={item.id} value={item.id}>{item.name}{item.id === user.id ? ' ' + t('(you)') : ''}</option>)}
            </select>
          </div>
        )}
      </div>
      <RangeBar range={range} setRange={setRange} onExcel={save} busy={!data || loading} />
      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}
      {!data ? !error && <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Adding up your numbers…')}</div>
        : <div className={loading ? 'an-loading' : ''} aria-busy={loading}><Board d={data} /></div>}
    </>
  );
}

function Board({ d }) {
  const t = useT();
  const { totals: item, previous: p } = d;
  const [heatBy, setHeatBy] = useState('rate');
  const [teamBy, setTeamBy] = useState('sales');
  const quiet = !item.leads && !item.calls && !item.won && !d.pipeline.openDeals && d.months.every(m => !m.sales && !m.costs);
  if (quiet) return <div className="card"><Empty icon="chart" title={t('Nothing to chart yet')}>{t('Add leads, make calls and record deals, and your charts fill in by themselves.')} <Link href="/import">{t('Import leads')}</Link></Empty></div>;

  const per = { day: 'day', week: 'week', month: 'month' }[d.step];
  const weekOf = day => (d.step === 'week' ? t('Week of {day}', { day }) : day);
  const trendTitle = x => (d.step === 'month' ? dateOf(x.day).toLocaleDateString(dateLang(), { month: 'long', year: 'numeric' }) : `${weekOf(dateOf(x.day).toLocaleDateString(dateLang(), { weekday: d.step === 'day' ? 'short' : undefined, day: 'numeric', month: 'short' }))}`);
  const trendLabel = x => (d.step === 'month' ? dateOf(x.day).toLocaleDateString(dateLang(), { month: 'short' }) : dayShort(x));
  const most = Math.max(1, ...d.heat.map(h => h.calls));
  const people = d.people.filter(x => x.calls || x.won || x.sales);
  const metric = { sales: ['Sales', rupee], won: ['Deals won', count], calls: ['Calls', count], connectRate: ['Connect rate', pct] }[teamBy];
  const reach = d.target.amount ? Math.round((d.target.reached / d.target.amount) * 100) : null;
  const top = d.funnel[0]?.reached || 0;

  return (
    <>
      <div className="kpis">
        <Kpi icon="users" tone="brand" value={count(item.leads)} label={t('New leads')} spark={d.trend.map(x => x.leads)}><Change now={item.leads} then={p.leads} /></Kpi>
        <Kpi icon="phone" tone="blue" value={count(item.calls)} label={t('Calls made')} spark={d.trend.map(x => x.calls)}><Change now={item.calls} then={p.calls} /></Kpi>
        <Kpi icon="check" tone="violet" value={pct(item.connectRate)} label={t('Calls that connected')}><Change now={item.connectRate} then={p.connectRate} points /></Kpi>
        <Kpi icon="pipeline" tone="green" value={count(item.won)} label={t('Deals won{x}', { x: item.winRate === null ? '' : ` · ${t('{winRate}% win rate', { winRate: item.winRate })}` })}><Change now={item.won} then={p.won} /></Kpi>
        <Kpi icon="chart" tone="brand" value={rupee(item.sales)} label={t('Sales')}><Change now={item.sales} then={p.sales} /></Kpi>
        <Kpi icon="card" tone="green" value={rupee(item.collected)} label={t('Money received')}><Change now={item.collected} then={p.collected} /></Kpi>
        <Kpi icon="briefcase" tone={item.profit < 0 ? 'rose' : 'blue'} bad={item.profit < 0} value={(item.profit < 0 ? '−' : '') + rupee(Math.abs(item.profit))} label={item.profit < 0 ? t('Loss after costs') : t('Profit after costs')}><Change now={item.profit} then={p.profit} /></Kpi>
        <Kpi icon="target" tone="amber" value={reach === null ? t('Not set') : reach + '%'} label={t('Target, {monthOf}', { monthOf: monthOf(d.target.month) })}>
          {reach === null ? <Link className="growth" href="/deals?view=forecast">{t('Set targets in Deals → Forecast')}</Link>
            : <><span className="an-meter"><i style={{ width: Math.min(100, reach) + '%' }} /></span><span className="growth">{t('{rupee} of {rupee2}', { rupee: rupee(d.target.reached), rupee2: rupee(d.target.amount) })}</span></>}
        </Kpi>
      </div>

      {d.findings.length > 0 && (
        <section className="card an-finds">
          <div className="card-head"><div className="head-ico"><Icon name="spark" /></div><div className="grow"><h2>{t('What stands out')}</h2><span className="hint">{t('Worked out from your own numbers.')}</span></div></div>
          <ul>{d.findings.map(f => (
            <li key={f.title} className={f.tone}><span className="an-dot"><Icon name={f.icon} size={16} /></span><span className="grow"><strong>{t.msg(f.title)}</strong><small>{t.msg(f.text)}</small></span>{f.href && <Link className="btn btn-sm" href={f.href}>{t('Open')}</Link>}</li>
          ))}</ul>
        </section>
      )}

      <div className="an-grid">
        <Panel wide icon="chart" title={t('Leads and calls')} hint={t('Each point is a {per}.', { per: t(per) })} empty={!item.leads && !item.calls && t('No leads or calls in this period.')}
          table={{ head: ['From', 'Calls', 'Connected', 'New leads'], rows: d.trend.map(x => [trendTitle(x), count(x.calls), count(x.connected), count(x.leads)]) }}>
          <LineChart data={d.trend} format={count} labelOf={trendLabel} titleOf={trendTitle} label={t('Calls, connected calls and new leads over time')}
            series={[{ key: 'calls', label: t('Calls'), color: SERIES.blue }, { key: 'connected', label: t('Connected'), color: SERIES.orange }, { key: 'leads', label: t('New leads'), color: SERIES.teal }]} />
        </Panel>

        <Panel icon="briefcase" title={t('Sales and costs')} hint={t('Last 12 months. Sales count when a deal is won.')} empty={d.months.every(m => !m.sales && !m.costs) && t('No sales or costs in the last 12 months.')}
          table={{ head: ['Month', 'Sales', 'Costs', 'Profit'], rows: d.months.map(m => [monthOf(m.month), rupee(m.sales, false), rupee(m.costs, false), (m.profit < 0 ? '−' : '') + rupee(Math.abs(m.profit), false)]) }}>
          <BarChart data={d.months} format={rupee} label={t('Sales and costs by month')} series={[{ key: 'sales', label: t('Sales'), color: SERIES.blue }, { key: 'costs', label: t('Costs'), color: SERIES.orange }]} />
        </Panel>

        <Panel icon="card" title={t('Money in and money due')} hint={t('Received each month, and instalments still owed by due date.')} empty={d.cash.every(m => !m.collected && !m.due) && t('No payments or instalments yet. Add them on a deal’s Payments tab.')}
          table={{ head: ['Month', 'Received', 'Still owed'], rows: d.cash.map(m => [monthOf(m.month), rupee(m.collected, false), rupee(m.due, false)]) }}>
          <BarChart data={d.cash} format={rupee} label={t('Money received and still owed by month')} selected={d.cash[5]?.month} series={[{ key: 'collected', label: t('Received'), color: SERIES.blue }, { key: 'due', label: t('Still owed'), color: SERIES.orange }]} />
        </Panel>

        <Panel icon="filter" title={t('From lead to sale')} hint={t('How far this period’s new leads have got.')} empty={!top && t('No new leads in this period.')}
          table={{ head: ['Stage', 'Leads', 'Of all', 'Of the step before'], rows: d.funnel.map(s => [t(s.name), count(s.reached), s.ofAll + '%', pct(s.fromPrevious)]) }}>
          <ol className="funnel-bars">{d.funnel.map((s, i) => (
            <li key={s.name}><span className="fb-label">{t(s.name)}</span><span className="fb-track"><i style={{ width: Math.max(s.reached ? 3 : 0, (s.reached / top) * 100) + '%' }} /></span>
              <b>{count(s.reached)}</b><small>{i ? t('{pct} of the step before', { pct: pct(s.fromPrevious) }) : t('all new leads')}</small></li>
          ))}</ol>
        </Panel>

        <Panel icon="bolt" title={t('Where leads come from')} hint={t('Share of this period’s new leads.')} empty={!d.sources.length && t('No new leads in this period.')}
          table={{ head: ['Source', 'Leads', 'Called', 'Won', 'Win rate', 'Sales'], rows: d.sources.map(s => [sourceText(t, s.source), count(s.leads), s.contactRate + '%', count(s.converted), s.conversionRate + '%', rupee(s.revenue)]) }}>
          <Donut rows={d.sources.map(s => ({ label: sourceText(t, s.source), value: s.leads }))} format={count} centre={t('leads')} label={t('Leads by source')} />
        </Panel>

        <Panel wide icon="clock" title={t('Best time to call')} hint={heatBy === 'rate' ? t('Darker means more calls connected. Hours with fewer than 3 calls are left blank.') : t('Darker means more calls were made.')} empty={!d.heat.length && t('No calls in this period.')}
          tools={<Pick label={t('Show')} value={heatBy} onChange={setHeatBy} options={[['rate', 'Connect rate'], ['calls', 'Number of calls']]} />}
          table={{ head: ['Day and hour', 'Calls', 'Connected', 'Connect rate'], rows: [...d.heat].sort((a, b) => a.day - b.day || a.hour - b.hour).map(h => [t(h.hour < 12 ? '{x} {n} AM' : '{x} {n} PM', { x: t(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][h.day - 1]), n: h.hour % 12 || 12 }), count(h.calls), count(h.connected), Math.round((h.connected / h.calls) * 100) + '%']) }}>
          <Heatmap cells={d.heat} label={t('Calls by weekday and hour')} low={heatBy === 'rate' ? '0%' : t('Few')} high={heatBy === 'rate' ? '100%' : t('Many')}
            value={h => (heatBy === 'rate' ? (h.calls < 3 ? null : h.connected / h.calls) : h.calls / most)} text={h => t(h.calls === 1 ? '{n} call, {pct}% connected' : '{n} calls, {pct}% connected', { n: h.calls, pct: Math.round((h.connected / h.calls) * 100) })} />
        </Panel>

        <Panel icon="pipeline" title={t('Open deals by stage')} hint={t('{count} open, worth {rupee}. Likely to close: {rupee2}.', { count: count(d.pipeline.openDeals), rupee: rupee(d.pipeline.openValue), rupee2: rupee(d.pipeline.weighted) })} empty={!d.pipeline.openDeals && t('No open deals.')}
          table={{ head: ['Stage', 'Deals', 'Value', 'Chance'], rows: d.pipeline.stages.map(s => [t(s.stage), count(s.deals), rupee(s.value), s.chance + '%']) }}>
          <HBars rows={d.pipeline.stages.map(s => ({ label: t(s.stage), value: s.value, note: t(s.deals === 1 ? '{deals} deal' : '{deals} deals', { deals: s.deals }) }))} format={rupee} />
        </Panel>

        <Panel icon="target" title={t('Deals won and lost')} hint={t('Last 12 months.')} empty={d.months.every(m => !m.won && !m.lost) && t('No deals closed in the last 12 months.')}
          table={{ head: ['Month', 'Won', 'Lost'], rows: d.months.map(m => [monthOf(m.month), count(m.won), count(m.lost)]) }}>
          <BarChart data={d.months} format={count} label={t('Deals won and lost by month')} series={[{ key: 'won', label: t('Won'), color: SERIES.blue }, { key: 'lost', label: t('Lost'), color: SERIES.orange }]} />
        </Panel>

        {d.people.length > 1 && (
          <Panel icon="users" title={t('Team comparison')} hint={t('In this period.')} empty={!people.length && t('No activity from the team in this period.')}
            tools={<Pick label={t('Compare by')} value={teamBy} onChange={setTeamBy} options={[['sales', 'Sales'], ['won', 'Won'], ['calls', 'Calls'], ['connectRate', 'Connect rate']]} />}
            table={{ head: ['Person', 'Calls', 'Connect rate', 'Deals won', 'Win rate', 'Sales'], rows: d.people.map(x => [x.name, count(x.calls), pct(x.connectRate), count(x.won), pct(x.winRate), rupee(x.sales)]) }}>
            <HBars rows={[...people].sort((a, b) => (b[teamBy] ?? -1) - (a[teamBy] ?? -1)).slice(0, 12).map(x => ({ label: x.name, value: x[teamBy] ?? 0 }))} format={metric[1]} max={teamBy === 'connectRate' ? 100 : undefined} />
          </Panel>
        )}

        <Panel icon="info" title={t('Why deals are lost')} hint={t('In this period.')} empty={!d.reasons.length && t('No deals lost in this period.')}
          table={{ head: ['Reason', 'Deals', 'Value'], rows: d.reasons.map(r => [t(r.reason), count(r.deals), rupee(r.value)]) }}>
          <HBars rows={d.reasons.slice(0, 8).map(r => ({ label: t(r.reason), value: r.deals, note: rupee(r.value) }))} color={SERIES.orange} />
        </Panel>

        <Panel icon="clock" title={t('How old your open leads are')} hint={t('Today. Older leads are harder to win.')} empty={d.ages.every(a => !a.leads) && t('No open leads.')}
          table={{ head: ['Age', 'Leads'], rows: d.ages.map(a => [t(a.label), count(a.leads)]) }}>
          <HBars rows={d.ages.map(a => ({ label: t(a.label), value: a.leads }))} color={SERIES.teal} />
        </Panel>
      </div>
    </>
  );
}

const sheets = d => ({
  Totals: [['New leads', 'leads'], ['Calls', 'calls'], ['Connected', 'connected'], ['Connect rate %', 'connectRate'], ['Deals won', 'won'], ['Deals lost', 'lost'], ['Win rate %', 'winRate'], ['Sales', 'sales'], ['Money received', 'collected'], ['Profit', 'profit']]
    .map(([label, k]) => ({ '': label, 'This period': d.totals[k], 'Period before': d.previous[k] })),
  'Leads and calls': d.trend.map(x => ({ From: x.day, Calls: x.calls, Connected: x.connected, 'New leads': x.leads })),
  'Sales by month': d.months.map(m => ({ Month: m.month, Sales: m.sales, Costs: m.costs, Profit: m.profit, Won: m.won, Lost: m.lost })),
  'Money by month': d.cash.map(m => ({ Month: m.month, Received: m.collected, 'Still owed': m.due })),
  Funnel: d.funnel.map(s => ({ Stage: s.name, Leads: s.reached, 'Of all %': s.ofAll })),
  Sources: d.sources.map(s => ({ Source: s.source, Leads: s.leads, 'Called %': s.contactRate, Won: s.converted, 'Win rate %': s.conversionRate, Sales: s.revenue })),
  'Call times': d.heat.map(h => ({ 'Day (1 = Monday)': h.day, Hour: h.hour, Calls: h.calls, Connected: h.connected })),
  Pipeline: d.pipeline.stages.map(s => ({ Stage: s.stage, Deals: s.deals, Value: s.value, 'Chance %': s.chance })),
  Team: d.people.map(x => ({ Person: x.name, Calls: x.calls, 'Connect rate %': x.connectRate, Won: x.won, Sales: x.sales })),
  'Lost reasons': d.reasons.map(r => ({ Reason: r.reason, Deals: r.deals, Value: r.value })),
});
