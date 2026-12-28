'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Icon from '../components/icons';
import { api, useToast, useT } from '../components/ui';
import { contactWarning } from '@/lib/security-rules';
import { intlNumber } from '@/lib/phone';
import { ContactCheck } from './lead-privacy';
import { CallBar, keepCall, useCallWatch } from './dialing';

export const whatsappLink = phone => `https://wa.me/${intlNumber(phone)}`;

// The number can be used straight away: it isn't hidden from this person, and nobody asked us not to use it.
export const reachable = (lead, kind) => !lead.phoneMasked && !contactWarning(lead, kind);

// Call and WhatsApp, always next to each other, on the right of a contact in a list.
// onCall and onWhatsApp get the click; they stop it (preventDefault) when something has to be asked first.
export function ReachButtons({ lead, onCall, onWhatsApp, small = false }) {
  const t = useT();
  const phone = lead.phoneMasked ? null : lead.phone;
  return (
    <span className={'reach' + (small ? ' small' : '')}>
      <a className="reach-btn reach-call" href={phone ? 'tel:' + phone : '#'} onClick={onCall} title={t('Call')} aria-label={`${t('Call')}: ${lead.name}`}><Icon name="phone" /></a>
      <a className="reach-btn reach-wa" href={phone ? whatsappLink(phone) : '#'} target="_blank" rel="noopener noreferrer" onClick={onWhatsApp} title="WhatsApp" aria-label={`WhatsApp: ${lead.name}`}><Icon name="whatsapp" /></a>
    </span>
  );
}

// For lists outside the call queue (All leads, a company's people, reports). The same steps as on the lead's own screen:
// ask first for DND or "asked us to stop", fetch a hidden number only when it is used, time the call,
// and when they come back open the lead, where TAG CRM asks how it went.
// const reach = useReach(); then {reach.buttons(lead)} on each row and {reach.more} once.
export function useReach() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [asking, setAsking] = useState(null); // { lead, kind }
  const [called, setCalled] = useState(null);
  const watch = useCallWatch(seconds => {
    if (!called) return;
    keepCall({ leadId: called.id, name: called.name, start: Date.now() - seconds * 1000, seconds });
    router.push('/?lead=' + called.id);
  });
  const started = lead => { setCalled(lead); watch.start({ leadId: lead.id, name: lead.name }); };
  const numberOf = async lead => (lead.phoneMasked ? (await api(`/api/leads/${lead.id}/reveal`, { method: 'POST', body: {} })).phone : lead.phone);

  async function go(lead, kind) {
    const win = kind === 'whatsapp' ? window.open('', '_blank') : null;
    try {
      const phone = await numberOf(lead);
      if (kind === 'whatsapp') { if (win) win.location = whatsappLink(phone); else window.location.href = whatsappLink(phone); return; }
      started(lead);
      window.location.href = 'tel:' + phone;
    } catch (e) { win?.close(); toast(e.message, true); }
  }
  function press(e, lead, kind) {
    e.stopPropagation(); // the row under the button may open something of its own
    if (reachable(lead, kind)) { if (kind === 'call') started(lead); return; }
    e.preventDefault();
    if (contactWarning(lead, kind)) setAsking({ lead, kind });
    else go(lead, kind);
  }
  return {
    buttons: lead => (lead.phone ? <ReachButtons small lead={lead} onCall={e => press(e, lead, 'call')} onWhatsApp={e => press(e, lead, 'whatsapp')} /> : null),
    // The question before the call, and the running call with its “Call ended” button.
    more: <>{watch.call && called && createPortal(<div className="reach-bar"><CallBar name={called.name.split(' ')[0]} seconds={watch.seconds} onEnd={watch.end} onCancel={watch.cancel} /></div>, document.body)}
      {asking && <ContactCheck lead={asking.lead} what={asking.kind === 'whatsapp' ? 'WhatsApp' : t('Call')} onClose={() => setAsking(null)}
      onGo={() => { const { lead, kind } = asking; setAsking(null); go(lead, kind); }} />}</>,
  };
}
