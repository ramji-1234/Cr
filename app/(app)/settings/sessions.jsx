'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, relativeTime, useToast, useT } from '../../components/ui';
import { deviceName } from '@/lib/i18n/translate';
import { dateLang } from '@/lib/i18n/languages';

const KINDS = [['phone', 'Phone', 'phone'], ['computer', 'Computer', 'globe']];

// One person's phone and computer (lib/devices.js). Used in Settings (yourself) and on the Team page (admins).
// onRemove(device) removes one; canRemove(device) says whether its button shows.
export function DeviceList({ data, onRemove, canRemove, busy }) {
  const t = useT();
  return (
    <ul className="session-list">
      {KINDS.map(([kind, word, icon]) => {
        const d = data.devices.find(x => x.kind === kind);
        const a = data.allowance[kind];
        const changes = a.left > 0 ? t(a.left === 1 ? '{left} change left in {windowDays} days' : '{left} changes left in {windowDays} days', { left: a.left, windowDays: data.windowDays })
          : t('no changes left until {date}', { date: new Date(a.nextAt).toLocaleDateString(dateLang('en-IN'), { day: 'numeric', month: 'short' }) });
        return (
          <li key={kind}><Icon name={icon} size={16} />
            <span className="grow"><strong>{t(word)}: {d ? deviceName(t, d.label) : t('none yet')}{d?.current && <span className="badge ok" style={{ marginLeft: 8 }}>{t('This device')}</span>}</strong>
              <small>{[d && (d.signedIn ? t('last active {time}', { time: relativeTime(d.lastSeenAt) }) : t('signed out')), changes].filter(Boolean).join(' · ')}</small></span>
            {d && canRemove(d) && <button className="btn btn-sm" disabled={busy} onClick={() => onRemove(d)}>{t('Remove')}</button>}</li>
        );
      })}
    </ul>
  );
}

// Your phone and computer, with sign out of the other one.
export default function Sessions() {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/devices').then(setData).catch(() => setData(null));
  useEffect(() => { load(); }, []);
  async function remove(d) {
    if (!window.confirm(t('Remove {label}? It’s signed out now. Using it again needs a code from your email and counts as a change.', { label: deviceName(t, d.label) }))) return;
    setBusy(true);
    try { await api(`/api/devices/${d.id}`, { method: 'DELETE' }); toast(t('Removed {label}', { label: deviceName(t, d.label) })); load(); } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  if (!data) return null;
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div><h2>{t('Your phone and computer')}</h2>
        <span className="hint">{t('Your login works on one phone and one computer. A new one needs a code from your email, and you can change each {limit} times in {windowDays} days.', { limit: data.limit, windowDays: data.windowDays })}</span></div></div>
      <div className="card-pad stack">
        <DeviceList data={data} busy={busy} onRemove={remove} canRemove={d => !d.current} />
        <p className="hint" style={{ margin: 0 }}>{t('Lost your phone? Remove it here. Use a normal browser window, not a private or incognito one, or each visit counts as a new device. On iPhone, use either the home-screen app or Safari, not both.')}</p>
      </div>
    </section>
  );
}
