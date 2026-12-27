'use client';
import Icon from '../components/icons';
import { useT } from '@/app/components/ui';
import { useSession } from '@/app/components/ui';
import { dateLang } from '@/lib/i18n/languages';
import { setupOf } from '@/lib/industries';

// Who is busy, with whom and until when, in the person's own language. English keeps the server's sentence.
function clashText(t, user, error, free) {
  const c = error.data.clash;
  if (!dateLang()) return error.message;
  const name = c.name, meeting = t(setupOf(user).terms.meeting);
  const what = c.kind === 'visit' ? t('a {meeting} with {name}', { meeting, name }) : c.kind === 'callback' || (c.kind === 'call' && c.lead) ? t('a call with {name}', { name })
    : c.kind === 'meeting' && c.lead ? t('a meeting with {name}', { name }) : name;
  const day = new Date(c.at).toLocaleString(dateLang(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return c.person ? t('{person} already has {what} at this time ({day}). Next free time: {free}.', { person: c.person, what, day, free }) : t('You already have {what} at this time ({day}). Next free time: {free}.', { what, day, free });
}

// Shown in a form when the person is already busy at the chosen time. clash: the error from api() ({ message, data: { clash } }).
export default function ClashNotice({ error, onUse, onAnyway, anywayLabel }) {
  const t = useT();
  const user = useSession();
  const clash = error?.data?.clash;
  if (!clash) return null;
  const free = new Date(clash.nextFree);
  const sameDay = free.toDateString() === new Date(clash.at).toDateString();
  const label = free.toLocaleString(dateLang(), { ...(sameDay ? {} : { day: 'numeric', month: 'short' }), hour: 'numeric', minute: '2-digit' });
  return (
    <div className="notice warn clash" role="alert">
      <Icon name="alert" />
      <div className="grow">
        <div>{clashText(t, user, error, label)}</div>
        <div className="row-gap">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onUse(clash.nextFree)}>{t('Use {label}', { label })}</button>
          {onAnyway && <button type="button" className="btn btn-sm" onClick={onAnyway}>{t(anywayLabel)}</button>}
        </div>
      </div>
    </div>
  );
}
