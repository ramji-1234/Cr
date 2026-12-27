'use client';
import { useState } from 'react';
import { useT } from '@/app/components/ui';

// Accept or decline a quotation from its link.
export default function Decide({ token }) {
  const t = useT();
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  async function decide(decision) {
    setBusy(true);
    const r = await fetch(`/api/d/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) }).catch(() => null);
    const d = await r?.json().catch(() => ({})) ?? { error: 'No internet connection. Please try again.' };
    setState(r?.ok ? (decision === 'accepted' ? t('Thank you! We’ve let the team know you accepted.') : t('Thanks for letting us know.')) : t.msg(d.error) || t('Something went wrong.'));
    setBusy(false);
  }
  if (state) return <div className="decide-done">{state}</div>;
  return (
    <div className="decide">
      <span>{t('Happy with this quotation?')}</span>
      <button className="btn" disabled={busy} onClick={() => decide('rejected')}>{t('Decline')}</button>
      <button className="btn btn-primary" disabled={busy} onClick={() => decide('accepted')}>{t('Accept quotation')}</button>
    </div>
  );
}
