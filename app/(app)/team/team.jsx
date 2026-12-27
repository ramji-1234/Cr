'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Avatar, Empty, Modal, api, isAdmin, leadsOthers, relativeTime, startOfToday, useSession, useToast, useT } from '../../components/ui';
import { deviceName } from '@/lib/i18n/translate';
import { auditText } from '@/lib/audit-text';
import { PERMISSIONS, ROLES, roleLabel } from '@/lib/permissions';
import { PLAN_NAMES } from '@/lib/plans';
import { DeviceList } from '../settings/sessions';
import { dateLang } from '@/lib/i18n/languages';

export default function Team() {
  const t = useT();
  const user = useSession();
  const admin = isAdmin(user);
  const [tab, setTab] = useState('members');
  const [team, setTeam] = useState(null);
  const [seats, setSeats] = useState({ seats: user.access.seats, used: 0 });
  const [teams, setTeams] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api(`/api/team?all=1&since=${encodeURIComponent(startOfToday())}`).then(d => { setTeam(d.team); setSeats({ seats: d.seats, used: d.used }); }).catch(e => setError(e.message));
    if (admin) api('/api/teams').then(d => setTeams(d.teams)).catch(() => {});
  }, [admin]);
  useEffect(() => { if (user.access.features.team && leadsOthers(user)) load(); }, [load, user]);

  if (!leadsOthers(user)) return <div className="card card-pad"><p>{t('Only admins and team managers can see this page.')}</p></div>;
  if (!user.access.features.team) {
    return (
      <div className="card">
        <Empty icon="users" title={t('Bring your callers on board')} action={admin && <Link href="/billing" className="btn btn-primary btn-lg"><Icon name="bolt" />{t('Upgrade to {team}', { team: PLAN_NAMES.team })}</Link>}>
          {t('The {team} plan lets you add callers and managers, assign leads to each of them and see everyone’s calls in one place.', { team: PLAN_NAMES.team })}
        </Empty>
      </div>
    );
  }

  const tabs = [['members', 'Members'], ...(admin ? [['teams', 'Teams'], ['activity', 'Activity log']] : [])];
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Team')}</div>
          <h1>{admin ? t('Your team') : t('Your team')}</h1>
          <p>{admin ? t('Roles, teams, what each person may do, and who did what.') : t('The people in the teams you lead: their calls, leads and daily targets.')}</p>
        </div>
        <span className="badge badge-brand" style={{ fontSize: 13, padding: '7px 12px' }}><Icon name="users" size={14} />{t('{used} of {seats} seats used', { used: seats.used, seats: seats.seats })}</span>
      </div>
      {tabs.length > 1 && (
        <div className="report-tabs" role="tablist" aria-label={t('Team')}>
          {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{t(label)}</button>)}
        </div>
      )}
      {error && <div className="notice danger" style={{ marginBottom: 14 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}
      {tab === 'members' && <Members team={team} teams={teams} seats={seats} onChanged={load} />}
      {tab === 'teams' && <Teams teams={teams} team={team ?? []} onChanged={load} />}
      {tab === 'activity' && <Activity team={team ?? []} />}
    </>
  );
}

// ---------- members ----------
function Members({ team, teams, seats, onChanged }) {
  const t = useT();
  const user = useSession();
  const admin = isAdmin(user);
  const [editing, setEditing] = useState(null);
  if (team === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  const active = team.filter(m => m.active), off = team.filter(m => !m.active);
  return (
    <div className="stack">
      <div className={admin ? 'grid-2 team-grid' : ''}>
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="users" /></div><div className="grow"><h2>{t('Members')}</h2><span className="hint">{admin ? t('Tap someone to change their role, team, switches or targets.') : t('Tap someone to set their daily call target or move their work.')}</span></div></div>
          {active.map(m => <MemberRow key={m.id} m={m} me={user.id} onOpen={() => (admin || m.id !== user.id) && setEditing(m)} />)}
          {off.length > 0 && <>
            <div className="member-sub">{t('Switched off')}</div>
            {off.map(m => <MemberRow key={m.id} m={m} me={user.id} onOpen={() => admin && setEditing(m)} />)}
          </>}
        </div>
        {admin && <div className="stack"><AddMember teams={teams} full={seats.used >= seats.seats} onAdded={onChanged} /><ResponseTime /></div>}
      </div>
      {editing && <MemberEditor m={editing} team={team} teams={teams} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </div>
  );
}

function MemberRow({ m, me, onOpen }) {
  const t = useT();
  const target = m.dailyCallTarget;
  return (
    <button className={'member member-btn' + (m.active ? '' : ' off')} onClick={onOpen}>
      <Avatar name={m.name} />
      <div className="grow">
        <strong>{m.name}{m.id === me && <span className="hint"> {t('(you)')}</span>}</strong>
        <small>{[m.email, m.teamName, m.active ? (m.lastSeenAt ? t('active {time}', { time: relativeTime(m.lastSeenAt) }) : t('not signed in yet')) : t('switched off {time}', { time: m.deactivatedAt ? relativeTime(m.deactivatedAt) : '' })].filter(Boolean).join(' · ')}</small>
      </div>
      {m.twoFactor && <span className="badge badge-green" title={t('Uses two-step sign-in')}><Icon name="key" size={11} />{t('2-step')}</span>}
      <span className={'badge ' + (m.role === 'agent' ? 'badge-brand' : m.role === 'manager' ? 'badge-amber' : 'badge-dark')}>{t(roleLabel(m.role))}</span>
      <div className="nums">
        <div><b>{m.leads}</b><small>{t('leads')}</small></div>
        <div><b>{m.callsToday}{target ? <span className="of">/{target}</span> : ''}</b><small>{t('calls today')}</small></div>
      </div>
    </button>
  );
}

function AddMember({ teams, full, onAdded }) {
  const t = useT();
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState('agent');
  async function add(event) {
    event.preventDefault();
    setError(''); setBusy(true);
    const form = event.currentTarget;
    try {
      const body = Object.fromEntries(new FormData(form));
      if (!body.teamId) delete body.teamId;
      const { member, emailed } = await api('/api/team', { method: 'POST', body });
      form.reset(); setRole('agent');
      toast(emailed ? t('{name} added, and we emailed them. Share the starting password with them yourself.', { name: member.name }) : t('{name} added. Share their email and starting password with them.', { name: member.name }));
      onAdded();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="plus" /></div><div className="grow"><h2>{t('Add a teammate')}</h2></div></div>
      <form method="post" className="card-pad" onSubmit={add}>
        {full && <div className="notice" style={{ marginBottom: 16 }}><Icon name="info" /><div className="grow">{t.rich('All seats are in use. {link}, or switch someone off.', { link: <Link href="/billing">{t('Add seats')}</Link> })}</div></div>}
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="m-name">{t('Name')}</label><input id="m-name" className="input" name="name" required maxLength={120} /></div>
          <div className="field"><label className="label" htmlFor="m-email">{t('Email')}</label><input id="m-email" className="input" name="email" type="email" required /></div>
          <div className="field"><label className="label" htmlFor="m-pass">{t('Starting password')}</label><input id="m-pass" className="input" name="password" minLength={8} required autoComplete="off" /></div>
          <div className="field"><label className="label" htmlFor="m-role">{t('Role')}</label>
            <select id="m-role" className="select" name="role" value={role} onChange={e => setRole(e.target.value)}>{ROLES.filter(r => r.id !== 'owner').map(r => <option key={r.id} value={r.id}>{t(r.label)}</option>)}</select></div>
          {teams.length > 0 && <div className="full field"><label className="label" htmlFor="m-team">{t('Team')}</label>
            <select id="m-team" className="select" name="teamId" defaultValue=""><option value="">{t('No team')}</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
        </div>
        <p className="hint" style={{ marginBottom: 14 }}>{t(ROLES.find(r => r.id === role)?.hint)}</p>
        <p className="error-text" role="alert">{t.msg(error)}</p>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy || full}>{busy ? <span className="spinner" /> : <Icon name="plus" />}{t('Add teammate')}</button>
      </form>
    </div>
  );
}

function ResponseTime() {
  const t = useT();
  const toast = useToast();
  const [minutes, setMinutes] = useState(undefined);
  useEffect(() => { api('/api/company/sla').then(d => setMinutes(d.minutes)).catch(() => setMinutes(null)); }, []);
  if (minutes === undefined) return null;
  async function save(v) {
    try { await api('/api/company/sla', { method: 'PUT', body: { minutes: v } }); setMinutes(v); toast(v ? t('Alert after {v} minutes', { v }) : t('Response-time alert off')); }
    catch (e) { toast(e.message, true); }
  }
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="clock" /></div><div className="grow"><h2>{t('Response-time alert')}</h2>
        <span className="hint">{t('If a new lead isn’t called in time, its team’s manager and the admins get an alert.')}</span></div></div>
      <div className="card-pad">
        <select className="select" value={minutes ?? ''} onChange={e => save(e.target.value ? Number(e.target.value) : null)} aria-label={t('Alert after')}>
          <option value="">{t('Off')}</option>
          {[5, 10, 15, 30, 60, 120, 240].map(m => <option key={m} value={m}>{t('After')} {m < 60 ? t('{m} minutes', { m }) : t(m === 60 ? '{n} hour' : '{n} hours', { n: m / 60 })}</option>)}
        </select>
      </div>
    </div>
  );
}

function MemberEditor({ m, team, teams, onClose, onSaved }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const me = m.id === user.id;
  const [form, setForm] = useState({ role: m.role, teamId: m.teamId ?? '', target: m.dailyCallTarget ?? '', custom: { ...(m.custom ?? {}) } });
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(null); // 'off' | 'move'
  const [to, setTo] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const others = team.filter(x => x.active && x.id !== m.id);
  // Their phone and computer (one of each per login), for admins.
  const [devices, setDevices] = useState(null);
  const loadDevices = useCallback(() => { if (admin && m.active) api(`/api/team/${m.id}/devices`).then(setDevices).catch(() => {}); }, [admin, m.active, m.id]);
  useEffect(() => { loadDevices(); }, [loadDevices]);
  async function removeDevice(d) {
    if (!window.confirm(t('Remove {name}’s {kind} ({label})? It’s signed out now. To use it again they need a code from their email.', { name: m.name, kind: t(d.kind), label: deviceName(t, d.label) }))) return;
    setBusy(true);
    try { await api(`/api/team/${m.id}/devices?device=${d.id}`, { method: 'DELETE' }); toast(t('Removed {label}', { label: deviceName(t, d.label) })); loadDevices(); } catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  async function save() {
    setBusy(true);
    const body = admin
      ? { role: m.role === 'owner' || me ? undefined : form.role, teamId: form.teamId || null, dailyCallTarget: form.target === '' ? null : Number(form.target),
          permissions: m.role === 'owner' || m.role === 'admin' ? undefined : Object.fromEntries(PERMISSIONS.map(p => [p.key, p.key in form.custom ? form.custom[p.key] : null])) }
      : { dailyCallTarget: form.target === '' ? null : Number(form.target) };
    try { await api(`/api/team/${m.id}`, { method: 'PATCH', body }); toast(t('Saved')); onSaved(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }
  async function act(path, body, done) {
    setBusy(true);
    try { const r = await api(`/api/team/${m.id}/${path}`, { method: 'POST', body: body ?? {} }); toast(done(r)); onSaved(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }
  const movedText = r => (r.moved ? t('{leads} leads, {deals} deals and {tasks} tasks moved', r.moved) : '');

  if (mode === 'off' || mode === 'move') {
    const off = mode === 'off';
    return (
      <Modal title={off ? t('Switch {name} off?', { name: m.name }) : t('Move {name}’s work', { name: m.name })} onClose={() => setMode(null)}>
        <p className="hint" style={{ marginTop: 0 }}>{off ? t('They’re signed out everywhere and can’t sign in. Their calls, notes and deals stay, and they free up a seat. You can switch them back on later.') : t('Their open leads (with callbacks), open deals and open tasks go to the person you choose. Closed leads and won or lost deals stay with them.')}</p>
        <label className="label" htmlFor="mv-to">{off ? t('Give their open work to') : t('Move to')}</label>
        <select id="mv-to" className="select" value={to} onChange={e => setTo(e.target.value)}>
          {off && <option value="">{t('Nobody, leave it with them')}</option>}
          {!off && <option value="">{t('Choose…')}</option>}
          {others.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <div className="row">
          <button className="btn" onClick={() => setMode(null)}>{t('Back')}</button>
          {off ? <button className="btn btn-danger" disabled={busy} onClick={() => act('deactivate', to ? { reassignTo: to } : {}, r => t('{name} switched off', { name: m.name }) + (r.moved ? '. ' + movedText(r) : ''))}>{t('Switch off')}</button>
            : <button className="btn btn-primary" disabled={busy || !to} onClick={() => act('reassign', { to }, movedText)}>{t('Move work')}</button>}
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={m.name} onClose={busy ? undefined : onClose} wide>
      {!m.active ? (
        <>
          <p className="hint">{t('Switched off{x}. Their history stays in TAG CRM.', { x: m.deactivatedAt ? ` ${relativeTime(m.deactivatedAt)}` : '' })}</p>
          <div className="row"><button className="btn" onClick={onClose}>{t('Close')}</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => act('reactivate', {}, () => t('{name} is back on', { name: m.name }))}>{t('Switch back on')}</button></div>
        </>
      ) : (
        <>
          <div className="form-grid">
            {admin && <div className="field"><label className="label" htmlFor="me-role">{t('Role')}</label>
              <select id="me-role" className="select" value={form.role} disabled={m.role === 'owner' || me} onChange={e => set('role', e.target.value)}>
                {ROLES.filter(r => r.id !== 'owner' || m.role === 'owner').map(r => <option key={r.id} value={r.id}>{t(r.label)}</option>)}
              </select><small className="hint">{m.role === 'owner' ? t('The owner’s role can’t change.') : me ? t('You can’t change your own role.') : t(ROLES.find(r => r.id === form.role)?.hint)}</small></div>}
            {admin && <div className="field"><label className="label" htmlFor="me-team">{t('Team')}</label>
              <select id="me-team" className="select" value={form.teamId} onChange={e => set('teamId', e.target.value)}>
                <option value="">{t('No team')}</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>{teams.length === 0 && <small className="hint">{t('Make teams on the Teams tab.')}</small>}</div>}
            <div className="field"><label className="label" htmlFor="me-target">{t('Daily call target')}</label>
              <input id="me-target" className="input" type="number" min={1} max={1000} value={form.target} onChange={e => set('target', e.target.value)} placeholder="e.g. 60" />
              <small className="hint">{t('Shown on their call queue and in Team now.')}</small></div>
          </div>
          {admin && (m.role === 'owner' || m.role === 'admin' ? <p className="hint">{t('Owners and admins can do everything.')}</p> : (
            <div className="perm-list">
              <span className="label">{t('What they can do')}</span>
              {PERMISSIONS.map(p => {
                const on = p.key in form.custom ? form.custom[p.key] : m.perms?.[p.key];
                return (
                  <label key={p.key} className="perm-row">
                    <span className="switch-mini"><input type="checkbox" checked={Boolean(on)} onChange={e => set('custom', { ...form.custom, [p.key]: e.target.checked })} /><span /></span>
                    <span className="grow"><strong>{t(p.label)}</strong><small>{t(p.hint)}</small></span>
                  </label>
                );
              })}
            </div>
          ))}
          {devices && (
            <div className="perm-list">
              <span className="label">{t('Phone and computer')}</span>
              <small className="hint">{t('Each login works on one phone and one computer. A new one needs a code from their email, and they can change each {limit} times in {windowDays} days. You’re emailed when they change.', { limit: devices.limit, windowDays: devices.windowDays })}</small>
              <DeviceList data={devices} busy={busy} onRemove={removeDevice} canRemove={d => !d.current && (m.role !== 'owner' || user.role === 'owner')} />
            </div>
          )}
          <div className="member-actions">
            {others.length > 0 && <button className="btn btn-sm" onClick={() => setMode('move')}><Icon name="arrow" />{t('Move their work')}</button>}
            {admin && !me && m.twoFactor && (m.role !== 'owner' || user.role === 'owner') && <button className="btn btn-sm" disabled={busy} title={t('For when they lost their phone. They sign in with just their password, then set it up again if your company requires it.')}
              onClick={() => window.confirm(t('Reset {name}’s two-step sign-in? They’ll be signed out and can sign in with just their password.', { name: m.name })) && act('two-factor', {}, () => t('{name}’s two-step sign-in was reset', { name: m.name }))}><Icon name="key" />{t('Reset two-step sign-in')}</button>}
            {admin && !me && <button className="btn btn-sm" disabled={busy} onClick={() => act('signout', {}, r => t(r.ended === 1 ? 'Signed out of {n} device' : 'Signed out of {n} devices', { n: r.ended }))}><Icon name="logout" />{t('Sign out everywhere')}</button>}
            {admin && !me && m.role !== 'owner' && <button className="btn btn-sm btn-ghost danger-text" onClick={() => setMode('off')}><Icon name="x" />{t('Switch off')}</button>}
          </div>
          <div className="row"><button className="btn" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t('Saving…') : t('Save')}</button></div>
        </>
      )}
    </Modal>
  );
}

// ---------- teams ----------
function Teams({ teams, team, onChanged }) {
  const t = useT();
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const leaders = team.filter(m => m.active && m.role !== 'agent');
  async function save(e) {
    e.preventDefault();
    const body = { name: editing.name, managerId: editing.managerId || null };
    try {
      if (editing.id) await api(`/api/teams/${editing.id}`, { method: 'PATCH', body }); else await api('/api/teams', { method: 'POST', body });
      toast(editing.id ? t('Team saved') : t('Team added')); setEditing(null); onChanged();
    } catch (err) { toast(err.message, true); }
  }
  async function remove(item) {
    try { await api(`/api/teams/${item.id}`, { method: 'DELETE' }); toast(t('Deleted {name}. Its members are now without a team.', { name: item.name })); setEditing(null); onChanged(); }
    catch (err) { toast(err.message, true); }
  }
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="briefcase" /></div><div className="grow"><h2>{t('Teams and branches')}</h2>
        <span className="hint">{t('A manager sees and assigns the leads of the people in the teams they lead. Put people in a team from the Members tab.')}</span></div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing({ name: '', managerId: '' })}><Icon name="plus" />{t('Add team')}</button></div>
      {teams.length === 0 ? <Empty icon="users" title={t('No teams yet')}>{t('For example “Pune branch” or “Inside sales”, each with its own manager.')}</Empty> : (
        <ul className="rule-list">
          {teams.map(item => (
            <li key={item.id}><button className="rule-main" onClick={() => setEditing({ id: item.id, name: item.name, managerId: item.managerId ?? '' })}>
              <strong>{item.name}</strong><small>{item.managerName ? t('Manager: {managerName}', { managerName: item.managerName }) : t('No manager yet')} · {t(item.members === 1 ? '{members} member' : '{members} members', { members: item.members })}</small></button></li>
          ))}
        </ul>
      )}
      {editing && (
        <Modal title={editing.id ? t('Edit team') : t('Add a team')} onClose={() => setEditing(null)}>
          <form method="post" onSubmit={save}>
            <div className="field"><label className="label" htmlFor="tm-name">{t('Name')}</label><input id="tm-name" className="input" value={editing.name} maxLength={60} autoFocus required onChange={e => setEditing(x => ({ ...x, name: e.target.value }))} placeholder={t('e.g. Pune branch')} /></div>
            <div className="field" style={{ marginTop: 12 }}><label className="label" htmlFor="tm-mgr">{t('Manager')}</label>
              <select id="tm-mgr" className="select" value={editing.managerId} onChange={e => setEditing(x => ({ ...x, managerId: e.target.value }))}>
                <option value="">{t('No manager')}</option>{leaders.map(m => <option key={m.id} value={m.id}>{m.name} ({roleLabel(m.role)})</option>)}
              </select><small className="hint">{t('To pick a caller, first make them a Manager on the Members tab.')}</small></div>
            <div className="row">
              {editing.id && <button type="button" className="btn btn-ghost" style={{ marginRight: 'auto' }} onClick={() => remove(editing)}><Icon name="trash" />{t('Delete')}</button>}
              <button type="button" className="btn" onClick={() => setEditing(null)}>{t('Cancel')}</button><button className="btn btn-primary">{t('Save')}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ---------- activity log ----------
const GROUPS = [['', 'Everything'], ['auth', 'Sign-ins'], ['export', 'Downloads'], ['delete', 'Deletes'], ['assign', 'Reassignments'], ['team', 'Team changes'], ['settings', 'Settings'], ['security', 'Sign-in rules'], ['privacy', 'Privacy requests'], ['dnd', 'DND list'], ['lead.reveal_phone', 'Hidden numbers seen']];

function Activity({ team }) {
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [more, setMore] = useState(false);
  const [filter, setFilter] = useState({ action: '', user: '', from: '', to: '' });
  const query = f => `action=${encodeURIComponent(f.action)}&user=${f.user}&from=${f.from}&to=${f.to}`;
  useEffect(() => {
    setItems(null);
    api(`/api/audit?${query(filter)}`).then(d => { setItems(d.items); setMore(d.more); }).catch(e => { toast(e.message, true); setItems([]); });
  }, [filter, toast]);
  async function loadMore() {
    const last = items.at(-1);
    const d = await api(`/api/audit?${query(filter)}&before=${last.id}`).catch(() => null);
    if (d) { setItems(x => [...x, ...d.items]); setMore(d.more); }
  }
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div className="grow"><h2>{t('Activity log')}</h2>
        <span className="hint">{t('Sign-ins, downloads, deletes, reassignments, team and settings changes. Only owners and admins see this.')}</span></div>
        <a className="btn btn-sm" href={`/api/audit?${query(filter)}&format=csv`} download title={t('Everything that matches the filters, not just what’s on screen')}><Icon name="download" />{t('Download all (CSV)')}</a></div>
      <div className="card-pad filter-row">
        <select className="select" value={filter.action} onChange={e => setFilter(f => ({ ...f, action: e.target.value }))} aria-label={t('What')}>{GROUPS.map(([id, l]) => <option key={id} value={id}>{t(l)}</option>)}</select>
        <select className="select" value={filter.user} onChange={e => setFilter(f => ({ ...f, user: e.target.value }))} aria-label={t('Who')}><option value="">{t('Everyone')}</option>{team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <label className="date-filter"><span className="hint">{t('From')}</span><input type="date" className="input" value={filter.from} max={filter.to || undefined} onChange={e => setFilter(f => ({ ...f, from: e.target.value }))} aria-label={t('From date')} /></label>
        <label className="date-filter"><span className="hint">{t('To')}</span><input type="date" className="input" value={filter.to} min={filter.from || undefined} onChange={e => setFilter(f => ({ ...f, to: e.target.value }))} aria-label={t('To date')} /></label>
      </div>
      {items === null ? <div className="card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div> : items.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>{t('Nothing here yet.')}</p> : (
        <ul className="run-list audit-list">
          {items.map(a => (
            <li key={a.id}><Icon name={a.action.startsWith('auth') ? 'key' : a.action.includes('delete') ? 'trash' : a.action.startsWith('export') ? 'download' : a.action.includes('reveal') ? 'eye' : 'edit'} size={14} />
              <span className="grow"><strong>{a.userName ?? t('Someone')}</strong> · {t.msg(a.label)}<small>{auditText(t, a.detail)}{a.ip ? ` · ${a.ip}` : ''}</small></span>
              <span className="hint" title={new Date(a.createdAt).toLocaleString(dateLang())}>{relativeTime(a.createdAt)}</span></li>
          ))}
        </ul>
      )}
      {more && <div className="card-pad"><button className="btn btn-sm" onClick={loadMore}>{t('Show older')}</button></div>}
    </div>
  );
}
