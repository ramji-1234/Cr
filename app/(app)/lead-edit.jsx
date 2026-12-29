'use client';
import { useState } from 'react';
import Icon from '../components/icons';
import { Modal, api, useSession, useToast, useT } from '../components/ui';

// Edit one lead: name, number, email and address, or delete it. Used in All leads and beside the lead in the call queue.
export default function EditLead({ lead, onClose, onSaved, onDeleted, deleting = false }) {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const [sure, setSure] = useState(deleting); // asked before deleting
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), get = k => String(f.get(k) ?? '').trim();
    if (!get('name')) { setError(t('Type a name.')); return; }
    setBusy(true); setError('');
    try {
      const body = { name: get('name'), details: { Address: get('address') } };
      if (!lead.phoneMasked) Object.assign(body, { phone: get('phone'), email: get('email') });
      const { lead: updated } = await api(`/api/leads/${lead.id}`, { method: 'PATCH', body });
      toast(t('Lead saved'));
      onSaved(updated);
    } catch (err) { setError(t.msg(err.message)); setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try {
      await api(`/api/leads/${lead.id}`, { method: 'DELETE' });
      toast(t('{name} deleted', { name: lead.name }));
      onDeleted(lead);
    } catch (err) { setError(t.msg(err.message)); setBusy(false); }
  }

  if (sure) return (
    <Modal title={t('Delete {name}?', { name: lead.name })} onClose={onClose}>
      <p>{t('Their call history, voice notes and reminders go too. This can’t be undone.')}</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="row"><button className="btn" onClick={() => (deleting ? onClose() : setSure(false))}>{t('Cancel')}</button>
        <button className="btn btn-danger" disabled={busy} onClick={remove}>{busy ? <span className="spinner" /> : <Icon name="trash" />}{t('Delete')}</button></div>
    </Modal>
  );
  return (
    <Modal title={t('Edit lead')} onClose={onClose}>
      <form method="post" onSubmit={save} className="edit-lead">
        <div className="field"><label className="label" htmlFor="el-name">{t('Name')}</label><input id="el-name" name="name" className="input" defaultValue={lead.name} maxLength={160} required /></div>
        {!lead.phoneMasked && <>
          <div className="field"><label className="label" htmlFor="el-phone">{t('Phone number')}</label><input id="el-phone" name="phone" type="tel" className="input" defaultValue={lead.phone} maxLength={24} required /></div>
          <div className="field"><label className="label" htmlFor="el-email">{t('Email')}</label><input id="el-email" name="email" type="email" className="input" defaultValue={lead.email ?? ''} maxLength={254} /></div>
        </>}
        <div className="field"><label className="label" htmlFor="el-address">{t('Address')}</label><input id="el-address" name="address" className="input" defaultValue={lead.details?.Address ?? ''} maxLength={500} /></div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="row">
          {user.perms?.delete && <button type="button" className="btn btn-danger" onClick={() => { setError(''); setSure(true); }}><Icon name="trash" />{t('Delete')}</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="check" />}{t('Save')}</button>
        </div>
      </form>
    </Modal>
  );
}
