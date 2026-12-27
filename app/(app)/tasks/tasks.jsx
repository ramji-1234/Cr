'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Empty, api, leadsOthers, useSession, useToast, useT } from '../../components/ui';
import { TaskForm, TaskRow } from '../lead-tasks';

const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };

export default function Tasks() {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const canWork = user.access.active;
  const [scope, setScope] = useState('mine');
  const [status, setStatus] = useState('open');
  const [tasks, setTasks] = useState(null);
  const [team, setTeam] = useState([]);
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    api(`/api/tasks?scope=${admin ? scope : 'mine'}&status=${status}`).then(d => setTasks(d.tasks)).catch(e => { toast(e.message, true); setTasks([]); });
  }, [admin, scope, status, toast]);
  useEffect(() => { setTasks(null); load(); }, [load]);
  useEffect(() => { if (admin && user.access.features.team) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin, user.access.features.team]);

  const groups = useMemo(() => {
    if (!tasks) return [];
    if (status === 'done') return [['Done in the last 30 days', tasks]];
    const now = new Date(), end = endOfToday();
    return [
      ['Overdue', tasks.filter(t => new Date(t.dueAt) < now)],
      ['Today', tasks.filter(t => new Date(t.dueAt) >= now && new Date(t.dueAt) <= end)],
      ['Coming up', tasks.filter(t => new Date(t.dueAt) > end)],
    ].filter(([, list]) => list.length);
  }, [tasks, status]);

  async function toggle(x) {
    try { await api(`/api/tasks/${x.id}`, { method: 'PATCH', body: { done: !x.doneAt } }); toast(x.doneAt ? t('Task reopened') : t('Task done')); load(); }
    catch (e) { toast(e.message, true); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Calling')}</div>
          <h1>{t('Tasks')}</h1>
          <p>{t(admin && scope === 'all' ? 'Calls, meetings and quotes to do, with alerts when they’re due. You see everyone’s tasks.' : 'Calls, meetings and quotes to do, with alerts when they’re due. Your own tasks.')}</p>
        </div>
        <div className="row-gap">
          {admin && user.access.features.team && (
            <div className="segmented" role="tablist" aria-label={t('Whose tasks')}>
              {[['mine', 'Mine'], ['all', 'Everyone']].map(([id, l]) => <button key={id} role="tab" aria-selected={scope === id} className={scope === id ? 'on' : ''} onClick={() => setScope(id)}>{t(l)}</button>)}
            </div>
          )}
          <div className="segmented" role="tablist" aria-label={t('Open or done')}>
            {[['open', 'To do'], ['done', 'Done']].map(([id, l]) => <button key={id} role="tab" aria-selected={status === id} className={status === id ? 'on' : ''} onClick={() => setStatus(id)}>{t(l)}</button>)}
          </div>
          <button className="btn btn-primary" disabled={!canWork} onClick={() => setEditing({})}><Icon name="plus" />{t('Add task')}</button>
        </div>
      </div>
      {tasks === null ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>
        : tasks.length === 0 ? (
          <div className="card"><Empty icon="check" title={status === 'done' ? t('Nothing done yet') : t('Nothing to do')}>
            {status === 'done' ? t('Tasks you finish show up here for 30 days.') : <>{t.rich('Add a task here, from a lead’s screen, or let an {link} make them for you.', { link: <Link href="/automations">{t('automation')}</Link> })}</>}
          </Empty></div>
        ) : groups.map(([title, list]) => (
          <div className="card task-group" key={title}>
            <div className="card-head"><h2>{t(title)} <span className="hint">({list.length})</span></h2></div>
            <ul className="task-list">
              {list.map(t => (
                <TaskRow key={t.id} task={t} showWho={admin && scope === 'all'} onToggle={canWork ? toggle : () => {}} onOpen={t.leadId ? () => window.location.assign(`/?lead=${t.leadId}`) : canWork ? setEditing : undefined} />
              ))}
            </ul>
          </div>
        ))}
      {editing && <TaskForm task={editing} team={team} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}
