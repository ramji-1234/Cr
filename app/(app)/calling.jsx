'use client';
import { ChancePill, ChanceSlider } from '@/app/components/chance';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Icon from '../components/icons';
import ShareDialog from './share';
import EditLead from './lead-edit';
import { LeadVoice, VoiceRecorder } from './voice-notes';
import { LeadLabels, TagChip } from './lead-tags';
import LeadFields from './lead-fields';
import { LeadDeals } from './deal-editor';
import LeadMessages, { useMessaging } from './lead-messages';
import LeadTasks from './lead-tasks';
import ClashNotice from './clash';
import LeadRealty from './lead-realty';
import LeadMeetings from './lead-meetings';
import LeadPrivacy, { ContactBanner, ContactCheck } from './lead-privacy';
import { ReachButtons, reachable, whatsappLink } from './reach';
import { contactWarning } from '@/lib/security-rules';
import { setupOf, typeOf } from '@/lib/industries';
import { CallBar, DialFromPhone, PhoneLinkGuide, clock, forgetPendingCall, minutesText, pendingCall, useCallWatch, useDesktop } from './dialing';
import { useInstall } from '../components/pwa';
import { Avatar, Empty, Modal, StatusPill, useStages, api, leadsOthers, relativeTime, startOfToday, useSession, useToast, useT } from '../components/ui';
import { dateLang } from '@/lib/i18n/languages';

const OLD_PILOT_KEY = 'tag.crm.pilot.1';
const SAMPLE_PHONES = new Set(['+12025550100', '+12025550101', '+12025550102']);
const DRAFTS_KEY = 'tag.crm.drafts';

const toInput = iso => { if (!iso) return ''; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const fromInput = value => (value ? new Date(value).toISOString() : null);
const fullTime = iso => new Date(iso).toLocaleString(dateLang(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function at(daysAhead, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, minute, 0, 0);
  return d;
}
const PRESETS = [
  { label: 'In 1 hour', make: () => new Date(Date.now() + 36e5) },
  { label: 'This evening', make: () => (at(0, 18) > new Date() ? at(0, 18) : at(1, 18)) },
  { label: 'Tomorrow 11 AM', make: () => at(1, 11) },
  { label: 'In 3 days', make: () => at(3, 11) },
  { label: 'Next week', make: () => at(7, 11) },
];

// Not picked up: remind this evening (6 PM) and tomorrow at this same time. After 5 PM, only tomorrow.
// If a second try from an earlier call is still to come, that one is kept instead of adding another day.
function retryPlan(lead) {
  const now = new Date();
  const evening = at(0, 18) - now >= 36e5 ? at(0, 18) : null;
  let later = lead.retryAt ? new Date(lead.retryAt) : null;
  if (!later || later - now < 18e5 || (evening && Math.abs(later - evening) < 36e5)) later = at(1, now.getHours(), now.getMinutes());
  const [first, second] = [evening, later].filter(Boolean).sort((a, b) => a - b);
  return { when: toInput(first.toISOString()), retry: second?.toISOString() ?? null };
}

const drafts = {
  all() { try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}'); } catch { return {}; } },
  get(id) { return this.all()[id] || null; },
  set(id, draft) { const all = this.all(); if (draft) all[id] = draft; else delete all[id]; localStorage.setItem(DRAFTS_KEY, JSON.stringify(all)); },
};

function FirstLeads() {
  const t = useT();
  return (
    <Empty icon="upload" title={t('Add your first leads')} action={<Link href="/import" className="btn btn-primary btn-lg"><Icon name="upload" />{t('Import leads')}</Link>}>
      {t('Upload an Excel sheet, a PDF, a photo of a register, or paste numbers. Your call queue is ready in seconds.')}
    </Empty>
  );
}

// begun: this person has leads, or had calls before. Until then the page shows only how to add the first leads: no numbers, no switches.
export default function Calling({ view, begun = true }) {
  const t = useT();
  const STATUSES = useStages();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const canWork = user.access.active;

  const [scope, setScope] = useState('all');
  const [leads, setLeads] = useState(null);
  const [dueCount, setDueCount] = useState(0);
  const [stats, setStats] = useState(null);
  const [started, setStarted] = useState(begun);
  const [team, setTeam] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState('');
  const [order, setOrder] = useState('ai');
  const wanted = useSearchParams().get('lead');
  const panel = useRef(null);
  const [go, setGo] = useState(null); // Call or WhatsApp pressed on a row: { id, kind }, carried out by that lead's panel

  useEffect(() => { const saved = localStorage.getItem('tag.crm.order'); if (saved) setOrder(saved); }, []);
  function changeOrder(value) { setOrder(value); localStorage.setItem('tag.crm.order', value); }
  useEffect(() => { if (wanted) { setSearch(''); setFilter('all'); setSelectedId(wanted); } }, [wanted]);
  // A call started before the app was closed: open that lead and ask how it went.
  const [resume, setResume] = useState(null);
  useEffect(() => { const p = pendingCall(); if (p) { setResume(p); setSearch(''); setFilter('all'); setSelectedId(p.leadId); } }, []);
  useEffect(() => { if (resume && leads && !leads.some(l => l.id === resume.leadId)) { forgetPendingCall(); setResume(null); } }, [resume, leads]);

  useEffect(() => { if (admin) setScope(localStorage.getItem('tag.crm.scope') || 'all'); }, [admin]);
  const effectiveScope = admin ? scope : 'mine';

  const load = useCallback(async () => {
    try {
      const [list, due, numbers] = await Promise.all([
        api(`/api/leads?view=${view}&scope=${effectiveScope}`),
        view === 'due' ? null : api(`/api/leads?view=due&scope=${effectiveScope}`),
        api(`/api/stats?scope=${effectiveScope}&since=${encodeURIComponent(startOfToday())}`),
      ]);
      setLeads(list.leads);
      setDueCount(due ? due.leads.length : list.leads.length);
      setStats(numbers);
      setStarted(numbers.started || list.leads.length > 0);
      setError('');
      return list.leads;
    } catch (e) { setError(e.message); setLeads(l => l ?? []); return []; }
  }, [view, effectiveScope]);

  useEffect(() => { load(); }, [load]);
  // Ask TAG changed a lead (callback, visit): refresh the list.
  useEffect(() => { const on = () => load(); window.addEventListener('tag:changed', on); return () => window.removeEventListener('tag:changed', on); }, [load]);
  useEffect(() => { if (admin && user.access.features.team) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin, user.access.features.team]);

  const visible = useMemo(() => {
    if (!leads) return [];
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, '').replace(/^0+/, '');
    const list = leads.filter(l =>
      (filter === 'all' || l.status === filter) &&
      (!q || l.name.toLowerCase().includes(q) || (digits && l.phone.replace(/\D/g, '').includes(digits))
        || (l.tags ?? []).some(t => t.toLowerCase().includes(q)) || (l.source ?? '').toLowerCase().includes(q)));
    // The due view keeps the promised callback order; the queue can follow Ask TAG's score.
    return order === 'ai' && view !== 'due' ? [...list].sort((a, b) => (b.ai?.score ?? 0) - (a.ai?.score ?? 0)) : list;
  }, [leads, search, filter, order, view]);

  useEffect(() => {
    if (visible.length && !visible.some(l => l.id === selectedId)) setSelectedId(visible[0].id);
  }, [visible, selectedId]);

  const selected = leads?.find(l => l.id === selectedId) ?? null;
  const knownTags = useMemo(() => [...new Set((leads ?? []).flatMap(l => l.tags ?? []))].sort((a, b) => a.localeCompare(b)), [leads]);
  const counts = useMemo(() => {
    const c = {};
    for (const l of leads ?? []) c[l.status] = (c[l.status] || 0) + 1;
    return c;
  }, [leads]);

  // On a phone the lead opens under the list: go there. On a wide screen: back to its top, if that is out of view.
  function openLead(id) {
    setSelectedId(id);
    setTimeout(() => {
      const el = panel.current, top = el?.getBoundingClientRect().top, under = el?.previousElementSibling?.getBoundingClientRect().bottom;
      if (el && (top < 0 || top >= under)) el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 60);
  }
  function reachRow(e, lead, kind) {
    const direct = reachable(lead, kind); // the link itself dials, or opens WhatsApp
    if (!direct) e.preventDefault();
    if (direct && kind === 'whatsapp') return;
    setSelectedId(lead.id);
    setGo({ id: lead.id, kind: direct ? 'started' : kind });
  }

  function changeScope(value) {
    setScope(value);
    localStorage.setItem('tag.crm.scope', value);
    setLeads(null);
  }

  async function afterSave(lead, advance) {
    const index = visible.findIndex(l => l.id === lead.id);
    const nextId = visible[index + 1]?.id;
    const fresh = await load();
    window.dispatchEvent(new Event('tag:saved'));
    if (advance && nextId) openLead(nextId);
    else if (!fresh.some(l => l.id === lead.id)) setSelectedId(nextId ?? fresh[0]?.id ?? null);
    toast(advance && !nextId ? t('Saved. That was the last lead in this list.') : t('Call saved'));
  }

  const heading = view === 'due' ? t('Follow-ups due') : t('Call queue');
  // Date and greeting depend on the browser's clock and language, so they are set after the page loads.
  const [today, setToday] = useState('');
  const [hello, setHello] = useState(t('Hello'));
  useEffect(() => {
    setToday(new Date().toLocaleDateString(dateLang(), { weekday: 'long', day: 'numeric', month: 'long' }));
    setHello(t(greeting()));
  }, [t]);

  if (!started) return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{today || '\u00a0'}</div>
          <h1>{`${hello}, ${user.name.split(' ')[0]}`}</h1>
        </div>
      </div>
      <PilotMigration onMoved={load} />
      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}
      <div className="card"><FirstLeads /></div>
    </>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{today || '\u00a0'}</div>
          <h1>{view === 'due' ? t('Follow-ups due') : `${hello}, ${user.name.split(' ')[0]}`}</h1>
          <p>{view === 'due' ? t('People you promised to call back. Start at the top.') : t('Your leads in order. Call, note, next.')}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {admin && user.access.features.team && (
            <div className="segmented" role="tablist" aria-label={t('Whose leads')}>
              <button className={effectiveScope === 'all' ? 'on' : ''} onClick={() => changeScope('all')}>{t('Everyone')}</button>
              <button className={effectiveScope === 'mine' ? 'on' : ''} onClick={() => changeScope('mine')}>{t('Mine')}</button>
            </div>
          )}
          <div className="segmented">
            <Link href="/" className={view === 'queue' ? 'on' : ''}><Icon name="list" size={15} />{t('Queue')}</Link>
            <Link href="/?view=due" className={view === 'due' ? 'on' : ''}><Icon name="clock" size={15} />{t('Due~now')}{dueCount > 0 && <span className="count">{dueCount}</span>}</Link>
          </div>
        </div>
      </div>

      <PilotMigration onMoved={load} />
      <InstallTip />

      <div className="stats">
        <Stat icon="phone" tone="brand" value={stats ? (stats.callTarget ? `${stats.callsToday} / ${stats.callTarget}` : stats.callsToday) : null} label={stats?.callTarget ? t('Calls today · target {callTarget}', { callTarget: stats.callTarget }) : t('Calls today')} />
        <Stat icon="target" tone="blue" value={stats ? (stats.callsToday ? Math.round((stats.connectedToday / stats.callsToday) * 100) + '%' : '–') : null} label={t('Connected today')} />
        <Stat icon="clock" tone="amber" value={stats?.due} label={t('Follow-ups due')} />
        <Stat icon="flame" tone="violet" value={stats?.hot} label={t('Interested & {meetings}', { meetings: t(setupOf(user).terms.meetings) })} />
      </div>

      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}

      {leads === null ? (
        <div className="card card-pad" style={{ display: 'grid', placeItems: 'center', minHeight: 300 }}><span className="spinner" style={{ color: 'var(--brand)' }} /></div>
      ) : leads.length === 0 ? (
        <div className="card">
          {view === 'due'
            ? <Empty icon="check" title={t('You\'re all caught up')}>{t('No callbacks are due right now. Scheduled follow-ups show up here when it\'s time.')}</Empty>
            : <FirstLeads />}
        </div>
      ) : (
        <div className="work">
          <section className="card list-card" aria-label={heading}>
            <div className="list-tools">
              <div className="search">
                <Icon name="search" />
                <input className="input" placeholder={t('Search name or number')} value={search} onChange={e => setSearch(e.target.value)} aria-label={t('Search leads')} />
              </div>
              {view !== 'due' && (
                <div className="order-row">
                  <span className="hint">{t('Order')}</span>
                  <div className="segmented small">
                    <button className={order === 'ai' ? 'on' : ''} onClick={() => changeOrder('ai')}><Icon name="spark" size={13} />{t('AI priority')}</button>
                    <button className={order === 'list' ? 'on' : ''} onClick={() => changeOrder('list')}>{t('As imported')}</button>
                  </div>
                </div>
              )}
              <div className="filters">
                <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>{t('All {n}', { n: leads.length })}</button>
                {STATUSES.filter(s => counts[s.id]).map(s => (
                  <button key={s.id} className={'chip' + (filter === s.id ? ' on' : '')} onClick={() => setFilter(s.id)}>
                    <span className="dot" style={{ color: s.color }} />{t(s.id)} {counts[s.id]}
                  </button>
                ))}
              </div>
            </div>
            <div className="lead-list">
              {visible.map(l => (
                <div key={l.id} className={'lead-row' + (l.id === selectedId ? ' on' : '')}>
                  <button className="lead-open" aria-current={l.id === selectedId || undefined} onClick={() => openLead(l.id)}>
                  <Avatar name={l.name} />
                  <span className="txt"><strong>{l.name}</strong><small>{(l.dnd || l.consent === 'withdrawn') && <span className="dnd-tag first" title={l.dnd ? t('On DND') : t('Asked not to be contacted')}>{l.dnd ? t('DND') : 'STOP'}</span>}{l.phone}{admin && effectiveScope === 'all' ? ' · ' + (l.assignedName || t('Unassigned')) : ''}</small>
                    {l.tags?.length > 0 && <span className="row-tags">{l.tags.slice(0, 2).map(t => <TagChip key={t} tag={t} />)}{l.tags.length > 2 && <em>+{l.tags.length - 2}</em>}</span>}
                    <span className="lead-more">
                      {l.ai && <Score value={l.ai.score} title={t.msg(l.ai.reason)} />}<StatusPill status={l.status} />
                      {l.chance != null && <ChancePill value={l.chance} />}
                      {l.nextCallAt && <span className="when">{relativeTime(l.nextCallAt)}</span>}
                    </span></span>
                  </button>
                  <ReachButtons lead={l} onCall={e => reachRow(e, l, 'call')} onWhatsApp={e => reachRow(e, l, 'whatsapp')} />
                </div>
              ))}
              {!visible.length && <p className="hint" style={{ padding: 16 }}>{t('No leads match this search.')}</p>}
            </div>
            <div className="list-foot">{t('{n} of {n2} {heading}', { n: visible.length, n2: leads.length, heading: heading.toLowerCase() })}<Link href="/leads">{t('Select, edit or delete leads')}</Link></div>
          </section>

          {selected
            ? <LeadPanel key={selected.id} lead={selected} team={team} canWork={canWork} onSaved={afterSave} knownTags={knownTags} resume={resume?.leadId === selected.id ? resume : null} onResumed={() => setResume(null)} at={panel}
                go={go?.id === selected.id ? go : null} onGone={() => setGo(null)} onDeleted={() => { setSelectedId(null); load(); }}
                onReassigned={lead => setLeads(ls => ls.map(x => (x.id === lead.id ? { ...x, ...lead } : x)))} />
            : <div className="card"><Empty icon="search" title={t('Pick a lead')}>{t('Choose someone from the list to start calling.')}</Empty></div>}
        </div>
      )}
    </>
  );
}

function RetryBox({ on, when, retry, onPlan, onDrop, disabled }) {
  const t = useT();
  if (!on) return (
    <div className="retry-box off"><Icon name="clock" size={16} /><span className="grow">{t('Call not picked up?')}</span>
      <button type="button" className="link-btn" disabled={disabled} onClick={onPlan}>{t('Remind me to try again')}</button></div>
  );
  return (
    <div className="retry-box" role="status"><Icon name="clock" size={16} />
      <span className="grow"><strong>{t('Call not picked up. We’ll remind you:')}</strong>
        <span>1. {fullTime(fromInput(when))}</span>{retry && <span>{t('2. {time}, if you haven’t called by then', { time: fullTime(retry) })}</span>}</span>
      <button type="button" className="link-btn" disabled={disabled} onClick={onDrop}>{t('Don’t remind')}</button></div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function Score({ value, title, big = false }) {
  const t = useT();
  const tone = value >= 75 ? 'hot' : value >= 50 ? 'warm' : value >= 25 ? 'cool' : 'cold';
  return <span className={'score-badge ' + tone + (big ? ' big' : '')} title={title ? t('AI score {value}: {title}', { value, title }) : t('AI score {value}', { value })}>{value}</span>;
}

function Stat({ icon, tone, value, label }) {
  return (
    <div className="card stat">
      <span className={'ico ico-' + tone}><Icon name={icon} /></span>
      <span><b>{value ?? '–'}</b><small>{label}</small></span>
    </div>
  );
}

function LeadPanel({ onDeleted, lead, team, canWork, onSaved, onReassigned, knownTags, resume, onResumed, go, onGone, at: here }) {
  const t = useT();
  const STATUSES = useStages();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const saved = drafts.get(lead.id);
  const [status, setStatus] = useState(saved?.status ?? lead.status);
  // The stage changed somewhere else (a deal was won, Ask TAG booked a meeting): follow it.
  const firstStatus = useRef(lead.status);
  useEffect(() => { if (lead.status !== firstStatus.current) { firstStatus.current = lead.status; setStatus(lead.status); } }, [lead.status]);
  const [notes, setNotes] = useState(saved?.notes ?? '');
  const [when, setWhen] = useState(saved?.when ?? toInput(lead.nextCallAt));
  const [chance, setChance] = useState(saved?.chance !== undefined ? saved.chance : lead.chance ?? null);
  const [retry, setRetry] = useState(saved?.retry !== undefined ? saved.retry : lead.retryAt ?? null); // second reminder
  const [clash, setClash] = useState(null); // already busy at the chosen callback time
  const planned = useRef(retry ? when : null); // the callback time the plan filled in
  const missed = typeOf(STATUSES, status) === 'noanswer';
  const planOn = missed && planned.current !== null && planned.current === when;
  function planRetry() { const p = retryPlan(lead); planned.current = p.when; setWhen(p.when); setRetry(p.retry); }
  function dropRetry() { if (planned.current !== null && planned.current === when) setWhen(''); planned.current = null; setRetry(null); }
  function pickWhen(value) { setClash(null); planned.current = null; setRetry(null); setWhen(value); }
  function pickStatus(name) {
    setStatus(name);
    if (typeOf(STATUSES, name) === 'noanswer') planRetry(); else dropRetry();
  }
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);
  const [afterCall, setAfterCall] = useState(null); // seconds, while the "How did it go?" form is open
  const [duration, setDuration] = useState(null);
  const [qr, setQr] = useState(false);
  const [guide, setGuide] = useState(false);
  const [sending, setSending] = useState(null); // 'all' | 'brochures'
  const [editing, setEditing] = useState(null); // 'edit' | 'delete'
  const [sent, setSent] = useState(null);
  const notesRef = useRef();
  const desktop = useDesktop();
  const watch = useCallWatch(seconds => { setDuration(seconds); if (canWork) setAfterCall(seconds); });
  const callMeta = { leadId: lead.id, name: lead.name };
  // Back after the app was closed during a call: ask how it went. The time away isn't the call length, so none is saved.
  const [resumedMinutes, setResumedMinutes] = useState(null);
  useEffect(() => {
    if (!resume) return;
    forgetPendingCall(); onResumed?.();
    if (resume.seconds) { setDuration(resume.seconds); if (canWork) setAfterCall(resume.seconds); return; } // timed on another screen
    if (canWork) { setResumedMinutes(Math.max(1, Math.round((Date.now() - resume.start) / 6e4))); setAfterCall(0); }
  }, [resume]); // eslint-disable-line react-hooks/exhaustive-deps
  const messaging = useMessaging();
  // Hidden numbers: fetch the real one only when calling, messaging or copying (the server logs each reveal).
  const [realPhone, setRealPhone] = useState(lead.phoneMasked ? null : lead.phone);
  const getPhone = useCallback(async () => {
    if (realPhone) return realPhone;
    const r = await api(`/api/leads/${lead.id}/reveal`, { method: 'POST', body: {} });
    setRealPhone(r.phone);
    return r.phone;
  }, [realPhone, lead.id]);
  // DND or "asked us to stop": ask once per lead before calling or messaging.
  const [check, setCheck] = useState(null); // 'call' | 'whatsapp' | 'cloud'
  const [checkedFor, setCheckedFor] = useState(null);
  const needsCheck = kind => Boolean(contactWarning(lead, kind === 'whatsapp' ? 'whatsapp' : 'call')) && checkedFor !== lead.id;
  async function callNow(e) {
    if (needsCheck('call')) { e.preventDefault(); setCheck('call'); return; }
    if (realPhone) { watch.start(callMeta); return; }
    e.preventDefault();
    try { const p = await getPhone(); watch.start(callMeta); window.location.href = 'tel:' + p; } catch (err) { toast(err.message, true); }
  }
  async function whatsappNow(e) {
    if (needsCheck('whatsapp')) { e.preventDefault(); setCheck('whatsapp'); return; }
    if (realPhone) return;
    e.preventDefault();
    const win = window.open('', '_blank');
    try { const p = await getPhone(); win.location = whatsappLink(p); } catch (err) { win?.close(); toast(err.message, true); }
  }
  function reachNow(kind) {
    if (kind === 'call') getPhone().then(p => { watch.start(callMeta); window.location.href = 'tel:' + p; }).catch(err => toast(err.message, true));
    else if (kind === 'whatsapp') { const win = window.open('', '_blank'); getPhone().then(p => { win.location = whatsappLink(p); }).catch(err => { win?.close(); toast(err.message, true); }); }
    else if (kind === 'cloud') cloudCall(true);
  }
  function checkedGo() {
    const kind = check;
    setCheckedFor(lead.id); setCheck(null);
    reachNow(kind);
  }
  // Call or WhatsApp was pressed on this lead's row in the list: the same steps as with the buttons here.
  const gone = useRef(null);
  useEffect(() => {
    if (!go || gone.current === go) return;
    gone.current = go;
    onGone();
    if (go.kind === 'started') watch.start(callMeta); // the row's own link is dialling
    else if (needsCheck(go.kind)) setCheck(go.kind);
    else reachNow(go.kind);
  }, [go]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cloudBusy, setCloudBusy] = useState(false);
  async function cloudCall(checked = false) {
    if (checked !== true && needsCheck('call')) { setCheck('cloud'); return; }
    setCloudBusy(true);
    try { const r = await api(`/api/leads/${lead.id}/call`, { method: 'POST', body: {} }); toast(r.message); }
    catch (e) { toast(e.message, true); }
    setCloudBusy(false);
  }

  const loadHistory = useCallback(() => api(`/api/leads/${lead.id}/calls`).then(d => setHistory(d.calls)).catch(() => setHistory([])), [lead.id]);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  const loadSent = useCallback(() => api(`/api/leads/${lead.id}/shares`).then(d => setSent(d.shares)).catch(() => setSent([])), [lead.id]);
  useEffect(() => { loadSent(); }, [loadSent]);

  useEffect(() => {
    const changed = status !== lead.status || notes || when !== toInput(lead.nextCallAt) || chance !== (lead.chance ?? null) || retry !== (lead.retryAt ?? null);
    drafts.set(lead.id, changed ? { status, notes, when, chance, retry } : null);
  }, [status, notes, when, chance, retry, lead]);

  const save = useCallback(async advance => {
    if (busy || !canWork) return;
    setBusy(true); setClash(null);
    try {
      await api(`/api/leads/${lead.id}/calls`, { method: 'POST', body: { status, notes, nextCallAt: fromInput(when), retryAt: retry, chance, durationSec: duration ?? undefined } });
      drafts.set(lead.id, null);
      setAfterCall(null);
      setDuration(null);
      await onSaved(lead, advance);
      // If this lead is still on screen (last in the list, or "Save"), clear the form for the next call.
      setNotes('');
      setBusy(false);
      loadHistory();
    } catch (e) {
      if (e.data?.clash) { setClash(e); toast(t('This time is already taken. Choose another time.'), true); }
      else toast(e.message, true);
      setBusy(false);
    }
  }, [busy, canWork, lead, status, notes, when, chance, retry, duration, onSaved, toast, loadHistory]);

  useEffect(() => {
    const key = e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(true); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [save]);

  async function reassign(value) {
    try {
      const { lead: updated } = await api(`/api/leads/${lead.id}`, { method: 'PATCH', body: { assignTo: value || null } });
      onReassigned(updated);
      toast(t('Assigned to {assignedName}', { assignedName: updated.assignedName || t('nobody') }));
    } catch (e) { toast(e.message, true); }
  }

  // The box opened after a call with "No answer" already chosen (they didn't pick up last time either): plan it straight away.
  const askedFor = useRef(false);
  useEffect(() => {
    if (afterCall == null) { askedFor.current = false; return; }
    if (!askedFor.current && missed) planRetry();
    askedFor.current = true;
  }, [afterCall]); // eslint-disable-line react-hooks/exhaustive-deps

  const firstName = lead.name.split(' ')[0];

  return (
    <section className="card rise lead-panel" ref={here} aria-label={t('Lead {name}', { name: lead.name })}>
      <div className="lead-hero">
        <Avatar name={lead.name} size="lg" />
        <div className="grow">
          <div className="lead-name"><h2>{lead.name}</h2>
            {canWork && <button type="button" className="icon-btn dark" onClick={() => setEditing('edit')} title={t('Edit lead')} aria-label={t('Edit lead')}><Icon name="edit" size={16} /></button>}
            {user.perms?.delete && <button type="button" className="icon-btn dark" onClick={() => setEditing('delete')} title={t('Delete lead')} aria-label={t('Delete lead')}><Icon name="trash" size={16} /></button>}</div>
          <div className="phone">{lead.phone}</div>
          <div className="meta">
            <StatusPill status={lead.status} />
            {lead.chance != null && <><ChancePill value={lead.chance} /><span>{t('chance')}</span></>}
            {lead.email && <span>{lead.email}</span>}
            {lead.nextCallAt && <span>· {t('Callback {time}', { time: fullTime(lead.nextCallAt) })}{lead.retryAt ? `, ${t('then {time}', { time: fullTime(lead.retryAt) })}` : ''}</span>}
            {lead.assignedName && <span>· {lead.assignedName}</span>}
          </div>
        </div>
        {lead.ai && (
          <div className="ai-score" title={t('Ask TAG\'s AI priority score')}>
            <Score value={lead.ai.score} big />
            <small>{t.msg(lead.ai.reason)}</small>
          </div>
        )}
      </div>

      <ContactBanner lead={lead} />
      {check && <ContactCheck lead={lead} what={check === 'whatsapp' ? 'WhatsApp' : t('Call')} onGo={checkedGo} onClose={() => setCheck(null)} />}

      <div className="call-row">
        <a className="btn btn-call btn-lg" href={'tel:' + (realPhone ?? '')} onClick={callNow}>
          <Icon name="phone" />{t('Call {firstName}', { firstName })}
        </a>
        <a className="btn btn-wa btn-lg" href={realPhone ? whatsappLink(realPhone) : '#'} target="_blank" rel="noopener noreferrer" onClick={whatsappNow}><Icon name="whatsapp" />WhatsApp</a>
        {messaging?.status?.telephony && <button className="btn btn-lg" disabled={!canWork || cloudBusy} onClick={() => cloudCall()} title={t('Rings your phone, then connects the lead. Recorded.')}><Icon name="phone" />{cloudBusy ? t('Calling…') : t(messaging.status.telephony === 'twilio' ? 'Call via Twilio' : 'Call via Exotel')}</button>}
        {setupOf(user).terms.places && <button className="btn btn-lg" disabled={!canWork} onClick={() => setSending('all')}><Icon name="building" />{t('Send properties')}</button>}
        <button className="btn btn-lg" disabled={!canWork} onClick={() => setSending(setupOf(user).terms.places ? 'brochures' : 'all')}><Icon name="file" />{setupOf(user).terms.places ? t('Send brochure') : t('Send {item}', { item: t(setupOf(user).terms.item) })}</button>
        {desktop && <button className="btn btn-lg" onClick={() => getPhone().then(() => { setQr(true); watch.start(callMeta); }).catch(err => toast(err.message, true))}><Icon name="qr" />{t('Scan to dial')}</button>}
        <button className="btn btn-lg" onClick={() => getPhone().then(p => navigator.clipboard?.writeText(p).then(() => toast(t('Number copied')), () => toast(t('This browser didn’t allow copying. Use Call or WhatsApp instead.'), true))).catch(err => toast(err.message, true))}><Icon name="copy" />{t('Copy')}</button>
      </div>
      {desktop && !watch.call && <p className="laptop-tip"><Icon name="info" size={14} />{t('On a laptop? Call goes through your phone with Phone Link.')} <button className="link-btn" onClick={() => setGuide(true)}>{t('Set it up once')}</button></p>}
      {watch.call && <CallBar name={firstName} seconds={watch.seconds} onEnd={() => { setQr(false); watch.end(); }} onCancel={watch.cancel} />}
      {duration != null && !afterCall && <p className="laptop-tip"><Icon name="clock" size={14} />{t('Call time {minutesText} will be saved with this call.', { minutesText: minutesText(duration, t) })}</p>}
      {qr && <DialFromPhone lead={{ ...lead, phone: realPhone ?? lead.phone }} onClose={() => setQr(false)} onGuide={() => { setQr(false); watch.cancel(); setGuide(true); }} />}
      {guide && <PhoneLinkGuide onClose={() => setGuide(false)} />}
      {sending && <ShareDialog lead={lead} brochures={sending === 'brochures'} onClose={() => setSending(null)} onSent={loadSent} />}
      {editing && <EditLead lead={lead} deleting={editing === 'delete'} onClose={() => setEditing(null)} onDeleted={onDeleted}
        onSaved={updated => { setEditing(null); setRealPhone(updated.phoneMasked ? null : updated.phone); onReassigned(updated); }} />}
      {afterCall != null && (
        <Modal title={t('How did it go with {firstName}?', { firstName })} onClose={() => setAfterCall(null)}>
          <p className="hint" style={{ margin: '0 0 12px' }}><Icon name="clock" size={13} /> {resumedMinutes ? t('You called {firstName} {resumedMinutes} min ago, then TAG CRM was closed.', { firstName, resumedMinutes }) : <>{t('Call time {clock} ({minutesText})', { clock: clock(afterCall), minutesText: minutesText(afterCall, t) })}</>}</p>
          <div className="outcomes compact" role="radiogroup" aria-label={t('Call outcome')}>
            {STATUSES.map(s => (
              <button key={s.id} role="radio" aria-checked={status === s.id} className={'outcome' + (status === s.id ? ' on' : '')}
                style={{ '--c': s.color }} onClick={() => pickStatus(s.id)}>
                <span className="dot" style={{ background: s.color }} />{t(s.id)}
              </button>
            ))}
          </div>
          {missed && <RetryBox on={planOn} when={when} retry={retry} onPlan={planRetry} onDrop={dropRetry} disabled={!canWork} />}
          <ChanceSlider value={chance} onChange={setChance} disabled={!canWork} />
          <textarea className="textarea" rows={3} value={notes} onChange={e => setNotes(e.target.value)} aria-label={t('Conversation notes')}
            placeholder={t('What did they say? Budget, location, next step…')} style={{ marginTop: 12 }} autoFocus />
          <div style={{ marginTop: 10 }}><VoiceRecorder leadId={lead.id} disabled={!canWork} /></div>
          <div className="presets" style={{ marginTop: 10 }}>
            <span className="hint">{t('Call back:')}</span>
            {PRESETS.map(p => {
              const v = toInput(p.make().toISOString());
              return <button key={p.label} className={'chip' + (when === v ? ' on' : '')} onClick={() => pickWhen(v)}>{t(p.label)}</button>;
            })}
          </div>
          {when && !planOn && <p className="hint" style={{ margin: '6px 0 0' }}>{t('Callback set for {time}.', { time: fullTime(fromInput(when)) })} <button className="link-btn" onClick={() => pickWhen('')}>{t('Clear')}</button></p>}
          <ClashNotice error={clash} onUse={iso => pickWhen(toInput(iso))} />
          <div className="row">
            <button className="btn" onClick={() => { setAfterCall(null); setTimeout(() => notesRef.current?.focus(), 100); }}>{t('More details')}</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => save(true)}>{busy ? <span className="spinner" /> : <Icon name="arrow" />}{t('Save & next lead')}</button>
          </div>
        </Modal>
      )}

      {/* What is needed on every call comes first: how it went, what they said, when to call again, save. The rest follows. */}
      <div className="section">
        <div className="section-title">{t('How did the call go?')}</div>
        <div className="outcomes" role="radiogroup" aria-label={t('Call outcome')}>
          {STATUSES.map(s => (
            <button key={s.id} role="radio" aria-checked={status === s.id} className={'outcome' + (status === s.id ? ' on' : '')}
              style={{ '--c': s.color }} onClick={() => pickStatus(s.id)}>
              <span className="dot" style={{ background: s.color }} />{t(s.id)}
            </button>
          ))}
        </div>
        {missed && <RetryBox on={planOn} when={when} retry={retry} onPlan={planRetry} onDrop={dropRetry} disabled={!canWork} />}
        <ChanceSlider value={chance} onChange={setChance} disabled={!canWork} />
      </div>

      <div className="section">
        <label className="section-title" htmlFor="notes">{t('Conversation notes')}</label>
        <textarea id="notes" ref={notesRef} className="textarea" rows={4} value={notes} onChange={e => setNotes(e.target.value)}
          placeholder={setupOf(user).terms.places ? t('Budget, location, BHK, who decides, what they asked for, next step…') : t('What they need, budget, who decides, what they asked for, next step…')} />
      </div>

      <LeadVoice lead={lead} canWork={canWork} />

      <div className="section">
        <div className="section-title"><Icon name="calendar" size={14} />{t('Next callback')}</div>
        <div className="presets">
          {PRESETS.map(p => <button key={p.label} className="chip" onClick={() => pickWhen(toInput(p.make().toISOString()))}>{t(p.label)}</button>)}
        </div>
        <div className="when-row">
          <input type="datetime-local" className="input" value={when} onChange={e => pickWhen(e.target.value)} aria-label={t('Next callback date and time')} />
          {when && <button className="btn btn-ghost btn-sm" onClick={() => pickWhen('')}>{t('Clear')}</button>}
        </div>
        <ClashNotice error={clash} onUse={iso => pickWhen(toInput(iso))} />
        {admin && team.length > 0 && (
          <div style={{ marginTop: 16, maxWidth: 260 }}>
            <label className="label" htmlFor="owner">{t('Assigned to')}</label>
            <select id="owner" className="select" value={lead.assignedTo ?? ''} onChange={e => reassign(e.target.value)}>
              {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              <option value="">{t('Unassigned')}</option>
            </select>
          </div>
        )}
      </div>

      <div className="save-bar">
        <button className="btn btn-primary btn-lg" disabled={busy || !canWork} onClick={() => save(true)}>
          {busy ? <span className="spinner" /> : <Icon name="arrow" />}{t('Save & next lead')}
        </button>
        <button className="btn btn-lg" disabled={busy || !canWork} onClick={() => save(false)}>{t('Save')}</button>
        <span className="grow" />
        <span className="hint"><kbd>Ctrl</kbd> {t.rich('+ {b} saves & moves on', { b: <kbd>Enter</kbd> })}</span>
      </div>

      <LeadLabels lead={lead} known={knownTags} canEdit={canWork} onChange={onReassigned} />

      <Copilot lead={lead} canWork={canWork} notes={notes} getPhone={getPhone}
        onTidy={r => { setNotes(r.summary); if (r.status) setStatus(r.status); if (r.nextCallAt) pickWhen(toInput(r.nextCallAt)); }} />

      <LeadFields lead={lead} canEdit={canWork} onChange={onReassigned} />
      <LeadDeals lead={lead} canWork={canWork} onLeadChanged={() => window.dispatchEvent(new Event('tag:changed'))} />
      <LeadTasks lead={lead} canWork={canWork} team={team} />
      {setupOf(user).industry === 'real_estate' ? <LeadRealty lead={lead} canWork={canWork} team={team} /> : <LeadMeetings lead={lead} canWork={canWork} team={team} />}
      <LeadPrivacy lead={lead} canWork={canWork} onChange={onReassigned} />

      <LeadMessages lead={lead} canWork={canWork} />

      {sent?.length > 0 && (
        <div className="section">
          <div className="section-title"><Icon name={setupOf(user).terms.places ? 'building' : 'file'} size={14} />{setupOf(user).terms.places ? t('Brochures') : t(setupOf(user).terms.Items)} {t('sent')} ({sent.length})</div>
          <ul className="sent-list">
            {sent.map(x => (
              <li key={x.id}>
                <span className="grow"><strong>{x.propertyName}{x.recommended && <span className="rec-tag"><Icon name="star" size={12} />{t('Recommended')}</span>}</strong><small>{t('Sent {time}', { time: fullTime(x.sentAt) })}{x.by ? ` ${t('by {by}', { by: x.by })}` : ''}</small></span>
                <span className={'opened' + (x.opens ? ' yes' : '')}>{x.opens ? <><Icon name="eye" size={13} />{t('Opened {opens}×', { opens: x.opens })}{x.lastOpenedAt ? `, ${t('last {time}', { time: relativeTime(x.lastOpenedAt) })}` : ''}</> : x.listOpens ? t('List opened, not this one yet') : t('Not opened yet')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="section">
        <div className="section-title"><Icon name="clock" size={14} />{t('Call history')} {history ? `(${history.length})` : ''}</div>
        {history === null ? <span className="spinner" style={{ color: 'var(--muted)' }} /> : history.length === 0 ? (
          <p className="hint">{t('No calls logged yet. Your notes will show up here.')}</p>
        ) : (
          <ul className="timeline">
            {history.map(h => (
              <li key={h.id}>
                <div className="top"><StatusPill status={h.status} /><ChancePill value={h.chance} /><span>{fullTime(h.createdAt)}</span>{h.by && <span>· {h.by}</span>}</div>
                {h.durationSec ? <p className="hint">{t('Call time {minutesText}', { minutesText: minutesText(h.durationSec, t) })}</p> : null}
                {h.notes && <p>{noteText(t, h.notes)}</p>}
                {h.nextCallAt && <p className="hint">{t('Callback set for {time}', { time: fullTime(h.nextCallAt) })}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// Ask TAG's co-pilot for one lead: brief before the call, tidy notes after it, write the WhatsApp follow-up.
// Notes TAG CRM writes itself when a unit is held or a visit is done. What a person typed stays as it is.
function noteText(t, text) {
  const held = /^Held (.+) for (1 day|(\d+) days)\.$/.exec(text);
  if (held) return held[3] ? t('Held {unit} for {n} days.', { unit: held[1], n: held[3] }) : t('Held {unit} for 1 day.', { unit: held[1] });
  const visit = /^Site visit done(?: at ([^:.]+))?(?:: ([^.]+))?\.( .*)?$/s.exec(text);
  if (!visit) return text;
  const said = visit[2] ? ': ' + t(visit[2]) : '';
  return (visit[1] ? t('Site visit done at {project}', { project: visit[1] }) : t('Site visit done')) + said + t('.') + (visit[3] ?? '');
}

function Copilot({ lead, canWork, notes, onTidy, getPhone }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [brief, setBrief] = useState(null);
  const [message, setMessage] = useState('');

  async function run(action) {
    if (busy) return;
    setBusy(action);
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const data = await api('/api/ai/lead', { method: 'POST', body: { leadId: lead.id, action, notes, timeZone, tzOffset: new Date().getTimezoneOffset() } });
      if (action === 'brief') setBrief(data);
      if (action === 'message') setMessage(data.message);
      if (action === 'tidy') { onTidy(data); toast(t('Ask TAG tidied your notes and set the outcome')); }
    } catch (e) { toast(e.message, true); }
    setBusy('');
  }

  const waText = message && !lead.phoneMasked ? whatsappLink(lead.phone) + '?text=' + encodeURIComponent(message) : '#';
  async function sendMasked(e) {
    if (!lead.phoneMasked) return;
    e.preventDefault();
    const win = window.open('', '_blank');
    try { const p = await getPhone(); win.location = whatsappLink(p) + '?text=' + encodeURIComponent(message); } catch (err) { win?.close(); toast(err.message, true); }
  }
  return (
    <div className="copilot">
      <div className="copilot-head">
        <span className="ai-orb" aria-hidden="true" />
        <strong>{t('AI co-pilot')}</strong>
        <span className="hint">{t('Ask TAG reads this lead and its history')}</span>
      </div>
      <div className="copilot-actions">
        <button className="ai-btn" disabled={!canWork || !!busy} onClick={() => run('brief')}>{busy === 'brief' ? <span className="spinner" /> : <Icon name="spark" />}{t('Brief me')}</button>
        <button className="ai-btn" disabled={!canWork || !!busy || !notes.trim()} onClick={() => run('tidy')} title={notes.trim() ? '' : t('Write rough notes first')}>{busy === 'tidy' ? <span className="spinner" /> : <Icon name="bolt" />}{t('Tidy my notes')}</button>
        <button className="ai-btn" disabled={!canWork || !!busy} onClick={() => run('message')}>{busy === 'message' ? <span className="spinner" /> : <Icon name="whatsapp" />}{t('Write WhatsApp')}</button>
      </div>
      {brief && (
        <div className="copilot-out rise">
          <p>{t.msg(brief.summary)}</p>
          <div className="say"><small>{t('Open with')}</small>“{brief.opener}”</div>
          {brief.tips?.length > 0 && <ul>{brief.tips.map(t => <li key={t}>{t}</li>)}</ul>}
        </div>
      )}
      {message && (
        <div className="copilot-out rise">
          <textarea className="textarea" rows={3} value={message} onChange={e => setMessage(e.target.value)} aria-label={t('WhatsApp message')} />
          <div className="row">
            <a className="btn btn-wa btn-sm" href={waText} target="_blank" rel="noopener noreferrer" onClick={sendMasked}><Icon name="whatsapp" />{t('Send on WhatsApp')}</a>
            <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(message).then(() => toast(t('Message copied')))}><Icon name="copy" />{t('Copy')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// One-time move of leads saved by the old browser-only pilot.
function PilotMigration({ onMoved }) {
  const t = useT();
  const [old, setOld] = useState([]);
  const [state, setState] = useState('');
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(OLD_PILOT_KEY) || 'null');
      setOld(Array.isArray(data) ? data.filter(l => l?.phone && !SAMPLE_PHONES.has(l.phone)) : []);
    } catch { setOld([]); }
  }, []);
  if (!old.length && !state) return null;

  async function move() {
    setState('busy');
    try {
      const leads = old.map(l => ({
        name: l.name, phone: l.phone, status: l.status, nextCallAt: l.when ? fromInput(l.when) : null,
        history: (l.history || []).map(h => ({ time: new Date(h.time).toISOString(), status: h.status, notes: h.notes, when: h.when ? fromInput(h.when) : null })),
      }));
      const result = await api('/api/leads/import', { method: 'POST', body: { leads, source: 'pilot' } });
      localStorage.setItem(OLD_PILOT_KEY + '.moved', localStorage.getItem(OLD_PILOT_KEY));
      localStorage.removeItem(OLD_PILOT_KEY);
      setOld([]);
      setState(t(result.added === 1 ? '{added} lead moved into your account.' : '{added} leads moved into your account.', { added: result.added }));
      onMoved();
    } catch (e) { setState(t.msg(e.message)); }
  }

  return (
    <div className="notice info" style={{ marginBottom: 18 }}>
      <Icon name="info" />
      <div className="grow">{state && state !== 'busy' ? state : t(old.length === 1 ? '{n} lead from the earlier pilot is saved only in this browser.' : '{n} leads from the earlier pilot are saved only in this browser.', { n: old.length })}</div>
      {old.length > 0 && <button className="btn btn-primary btn-sm" disabled={state === 'busy'} onClick={move}>{t('Move into my account')}</button>}
    </div>
  );
}

// On a phone, once: suggest adding TAG CRM to the home screen.
function InstallTip() {
  const t = useT();
  const app = useInstall();
  const desktop = useDesktop();
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(localStorage.getItem('tag.crm.installTip') === 'off'); }, []);
  if (hidden || desktop || app.installed || (!app.canInstall && !app.ios)) return null;
  const close = () => { localStorage.setItem('tag.crm.installTip', 'off'); setHidden(true); };
  return (
    <div className="notice info install-tip" style={{ marginBottom: 18 }}>
      <Icon name="phone" />
      <div className="grow"><strong>{t('Get the TAG CRM app.')}</strong> {app.canInstall ? t('Add it to your home screen: it opens full screen and can alert you for callbacks.') : t('Tap Share, then “Add to Home Screen”. Then open it from there to turn on alerts.')}</div>
      {app.canInstall && <button className="btn btn-dark btn-sm" onClick={async () => { if (await app.install()) close(); }}>{t('Install')}</button>}
      <button className="icon-btn" onClick={close} aria-label={t('Hide')}><Icon name="x" /></button>
    </div>
  );
}
