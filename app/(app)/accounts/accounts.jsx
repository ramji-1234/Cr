'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '../../components/icons';
import { Avatar, Empty, Modal, StatusPill, api, isAdmin, useSession, useToast, useT } from '../../components/ui';
import { dealSetupOf, money } from '@/lib/deals';
import { ReachButtons, useReach } from '../reach';
import { DealEditor, DealStatus, dateText, forgetPickers } from '../deal-editor';

// The companies you sell to. Each has its contact people (leads) and its deals.
export default function Accounts() {
  const t = useT();
  const user = useSession();
  const canWork = user.access.active;
  const router = useRouter();
  const openId = useSearchParams().get('open');
  const [accounts, setAccounts] = useState(null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => api('/api/accounts').then(d => setAccounts(d.accounts)).catch(() => setAccounts(a => a ?? [])), []);
  useEffect(() => { load(); }, [load]);
  const open = id => router.push(id ? `/accounts?open=${id}` : '/accounts', { scroll: false });

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (accounts ?? []).filter(a => !t || [a.name, a.city, a.website].some(x => (x ?? '').toLowerCase().includes(t)));
  }, [accounts, q]);

  if (accounts === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Loading accounts…')}</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Sales')}</div>
          <h1>{t('Accounts')}</h1>
          <p>{t('The companies you sell to. Link the people you call to their company, and see every contact and deal there in one place.')}</p>
        </div>
        <button className="btn btn-primary" disabled={!canWork} onClick={() => setAdding(true)}><Icon name="plus" />{t('Add account')}</button>
      </div>

      <div className="card leads-card">
        <div className="filter-bar">
          <div className="search grow"><Icon name="search" /><input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search company, city, website…')} aria-label={t('Search accounts')} /></div>
        </div>
        {accounts.length === 0 ? (
          <Empty icon="briefcase" title={t('No accounts yet')} action={canWork && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />{t('Add account')}</button>}>
            {t('Accounts are made for you when you import a file with a Company column, or when you add a company on a lead or a deal.')}
          </Empty>
        ) : shown.length === 0 ? <Empty icon="search" title={t('Nothing matches')}>{t('Try another word.')}</Empty> : (
          <div className="table-wrap leads-table">
            <table className="grid">
              <thead><tr><th>{t('Company')}</th><th className="hide-sm">{t('City')}</th><th className="num">{t('Contacts')}</th><th className="num">{t('Open deals')}</th><th className="num hide-sm">{t('Won')}</th></tr></thead>
              <tbody>
                {shown.map(a => (
                  <tr key={a.id} className="click-row" onClick={() => open(a.id)}>
                    <td><span className="who-cell"><Avatar name={a.name} size="xs" /><button className="link-btn plain" onClick={e => { e.stopPropagation(); open(a.id); }}>{a.name}</button></span></td>
                    <td className="hide-sm">{a.city || <span className="hint">—</span>}</td>
                    <td className="num">{a.contacts}</td>
                    <td className="num">{a.openDeals ? `${money(a.openValue, true)} (${a.openDeals})` : <span className="hint">—</span>}</td>
                    <td className="num hide-sm">{a.wonValue ? money(a.wonValue, true) : <span className="hint">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="list-foot">{t(shown.length === 1 ? '{n} account' : '{n} accounts', { n: shown.length })}</div>
      </div>

      {adding && <AccountForm onClose={() => setAdding(false)} onSaved={a => { setAdding(false); forgetPickers(); load(); open(a.id); }} />}
      {openId && <AccountView id={openId} onClose={() => open(null)} onChanged={load} />}
    </>
  );
}

function AccountForm({ account, onClose, onSaved }) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState({ name: account?.name ?? '', city: account?.city ?? '', website: account?.website ?? '', phone: account?.phone ?? '', notes: account?.notes ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = account ? await api(`/api/accounts/${account.id}`, { method: 'PATCH', body: form }) : await api('/api/accounts', { method: 'POST', body: form });
      toast(account ? t('Account saved') : t('{name} added', { name: r.account.name }));
      onSaved(r.account);
    } catch (err) { toast(err.message, true); setBusy(false); }
  }
  return (
    <Modal title={account ? t('Edit {name}', { name: account.name }) : t('Add an account')} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="ac-name">{t('Company name')}</label><input id="ac-name" className="input" value={form.name} onChange={e => set('name', e.target.value)} maxLength={120} required autoFocus /></div>
          <div className="field"><label className="label" htmlFor="ac-city">{t('City')}</label><input id="ac-city" className="input" value={form.city} onChange={e => set('city', e.target.value)} maxLength={80} /></div>
          <div className="field"><label className="label" htmlFor="ac-phone">{t('Phone')}</label><input id="ac-phone" className="input" value={form.phone} onChange={e => set('phone', e.target.value)} maxLength={30} inputMode="tel" /></div>
          <div className="full field"><label className="label" htmlFor="ac-web">{t('Website')}</label><input id="ac-web" className="input" value={form.website} onChange={e => set('website', e.target.value)} maxLength={200} placeholder={t('e.g. zetalabs.in')} /></div>
          <div className="full field"><label className="label" htmlFor="ac-notes">{t('Notes')}</label><textarea id="ac-notes" className="textarea" rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} maxLength={4000} placeholder={t('Who decides, how they buy, anything worth remembering')} /></div>
        </div>
        <div className="row"><button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{account ? t('Save') : t('Add account')}</button></div>
      </form>
    </Modal>
  );
}

const siteUrl = w => (/^https?:\/\//i.test(w) ? w : 'https://' + w);

function AccountView({ id, onClose, onChanged }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const canWork = user.access.active;
  const { stages } = dealSetupOf(user);
  const [data, setData] = useState(null);
  const [mode, setMode] = useState(null); // 'edit' | 'delete' | deal object
  const load = useCallback(() => api(`/api/accounts/${id}`).then(setData).catch(e => { toast(e.message, true); onClose(); }), [id, toast]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const reach = useReach();
  if (!data) return null;
  const { account: a, contacts, deals } = data;
  const open = deals.filter(d => d.status === 'open'), won = deals.filter(d => d.status === 'won');

  if (mode === 'edit') return <AccountForm account={a} onClose={() => setMode(null)} onSaved={() => { setMode(null); forgetPickers(); load(); onChanged(); }} />;
  if (mode === 'delete') {
    return (
      <Modal title={t('Delete {name}?', { name: a.name })} onClose={() => setMode(null)}>
        <p className="hint">{t(contacts.length === 1 ? deals.length === 1 ? 'Its {n} contact and {n2} deal stay; they just won’t be linked to this company any more.' : 'Its {n} contact and {n2} deals stay; they just won’t be linked to this company any more.' : deals.length === 1 ? 'Its {n} contacts and {n2} deal stay; they just won’t be linked to this company any more.' : 'Its {n} contacts and {n2} deals stay; they just won’t be linked to this company any more.', { n: contacts.length, n2: deals.length })}</p>
        <div className="row"><button className="btn" onClick={() => setMode(null)}>{t('Cancel')}</button>
          <button className="btn btn-danger" onClick={async () => { try { await api(`/api/accounts/${a.id}`, { method: 'DELETE' }); toast(t('Account deleted')); forgetPickers(); onChanged(); onClose(); } catch (e) { toast(e.message, true); } }}><Icon name="trash" />{t('Delete account')}</button></div>
      </Modal>
    );
  }
  if (mode && typeof mode === 'object') return <DealEditor deal={mode} onClose={() => setMode(null)} onSaved={() => { load(); onChanged(); }} onDeleted={() => { load(); onChanged(); }} />;

  return (
    <Modal title={a.name} onClose={onClose} wide>
      <div className="account-meta">
        {a.city && <span><Icon name="pin" size={13} />{a.city}</span>}
        {a.phone && <span className="phone-cell"><a href={`tel:${a.phone}`}><Icon name="phone" size={13} />{a.phone}</a><ReachButtons small lead={a} /></span>}
        {a.website && <a href={siteUrl(a.website)} target="_blank" rel="noreferrer noopener"><Icon name="globe" size={13} />{a.website}</a>}
        <span className="grow" />
        {canWork && <button className="btn btn-sm" onClick={() => setMode('edit')}><Icon name="edit" />{t('Edit')}</button>}
        {admin && <button className="icon-btn" onClick={() => setMode('delete')} aria-label={t('Delete account')}><Icon name="trash" /></button>}
      </div>
      {a.notes && <p className="account-notes">{a.notes}</p>}
      <div className="account-numbers">
        <div><small>{t('Open deals')}</small><b>{money(open.reduce((s, d) => s + d.value, 0), true)}</b></div>
        <div><small>{t('Won')}</small><b className="won-text">{money(won.reduce((s, d) => s + d.value, 0), true)}</b></div>
        <div><small>{t('Contacts')}</small><b>{contacts.length}</b></div>
      </div>

      <div className="section-title"><Icon name="users" size={14} />{t('People here')}</div>
      {contacts.length === 0 ? <p className="hint">{t('No contacts linked yet. On a lead’s screen, use “Works at” to link them to {name}.', { name: a.name })}</p> : (
        <ul className="contact-list">
          {contacts.map(c => (
            <li key={c.id}>
              <Avatar name={c.name} size="sm" />
              <span className="grow"><Link href={`/?lead=${c.id}`}>{c.name}</Link><small>{[c.jobTitle, c.phone, admin && c.assignedName].filter(Boolean).join(' · ')}</small></span>
              <StatusPill status={c.status} />
              {reach.buttons(c)}
            </li>
          ))}
        </ul>
      )}

      <div className="section-title" style={{ marginTop: 18 }}><Icon name="target" size={14} />{t('Deals')}
        {canWork && <button className="link-btn title-action" onClick={() => setMode({ accountName: a.name })}><Icon name="plus" size={12} />{t('Add deal')}</button>}
      </div>
      {deals.length === 0 ? <p className="hint">{t('No deals with {name} yet.', { name: a.name })}</p> : (
        <ul className="deal-mini">
          {deals.map(d => (
            <li key={d.id}><button onClick={() => setMode(d)}>
              <span className="grow"><strong>{d.title}</strong><small>{[d.leadName, d.status === 'open' ? (d.expectedClose ? t('close by {date}', { date: dateText(d.expectedClose) }) : t('no close date')) : t('closed {date}', { date: dateText(d.closedAt) })].filter(Boolean).join(' · ')}</small></span>
              <b>{money(d.value, true)}</b><DealStatus deal={d} stages={stages} />
            </button></li>
          ))}
        </ul>
      )}
      {reach.more}
      <div className="row"><button className="btn" onClick={onClose}>{t('Close')}</button></div>
    </Modal>
  );
}
