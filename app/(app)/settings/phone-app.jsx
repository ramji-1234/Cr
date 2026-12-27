'use client';
import { useState } from 'react';
import Icon from '../../components/icons';
import { useToast, useT } from '../../components/ui';
import { useInstall, usePush } from '../../components/pwa';

// Settings → Phone app: install TAG CRM on the home screen, and turn on notifications on this device.
export default function PhoneApp() {
  const t = useT();
  const toast = useToast();
  const app = useInstall();
  const push = usePush();
  const [testing, setTesting] = useState(false);

  async function turnOn() {
    try { await push.enable(); toast(t('Notifications are on for this device')); } catch (e) { toast(e.message, true); }
  }
  async function test() {
    setTesting(true);
    try { const r = await push.test(); toast(r.sent ? t('Sent. It should pop up in a moment.') : t('No device has notifications on yet.'), !r.sent); } catch (e) { toast(e.message, true); }
    setTesting(false);
  }

  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="phone" /></div><div><h2>{t('Phone app & notifications')}</h2>
        <span className="hint">{t('Put TAG CRM on your home screen and get alerts for callbacks, tasks and new leads, even when it’s closed.')}</span></div></div>
      <div className="card-pad stack">
        <div className="pwa-row">
          <div className="grow"><strong>{t('Home screen app')}</strong>
            <small>{app.installed ? t('You’re using the app. Nice.') : app.canInstall ? t('Opens full screen like any other app.') : app.ios ? t('On iPhone: tap Share, then “Add to Home Screen”.') : t('In Chrome on Android: menu ⋮, then “Install app” or “Add to Home screen”.')}</small></div>
          {app.installed ? <span className="badge ok">{t('Installed')}</span> : app.canInstall && <button className="btn btn-primary btn-sm" onClick={() => app.install()}><Icon name="download" />{t('Install app')}</button>}
        </div>
        <div className="pwa-row">
          <div className="grow"><strong>{t('Notifications on this device')}</strong>
            <small>{!push.supported ? (app.ios && !app.installed ? t('On iPhone, add TAG CRM to your Home Screen first, then open it from there and turn these on.') : t('This browser can’t show notifications.'))
              : push.permission === 'denied' ? t('Blocked in this browser’s site settings. Allow notifications for TAG CRM there, then come back.')
                : push.on ? t('On. Callbacks, tasks, reminders and new leads will pop up here.') : t('Off for this device.')}</small></div>
          {push.supported && push.permission !== 'denied' && (push.on
            ? <div className="row-gap"><button className="btn btn-sm" disabled={testing} onClick={test}>{t('Send a test')}</button><button className="btn btn-sm btn-ghost" disabled={push.busy} onClick={() => push.disable()}>{t('Turn off')}</button></div>
            : <button className="btn btn-primary btn-sm" disabled={push.busy} onClick={turnOn}><Icon name="bell" />{t('Turn on')}</button>)}
        </div>
        <p className="hint" style={{ margin: 0 }}>{t('Notifications need TAG CRM on a secure (https) address, which it will have once hosted. On this computer’s test copy they work in Chrome and Edge.')}</p>
      </div>
    </section>
  );
}
