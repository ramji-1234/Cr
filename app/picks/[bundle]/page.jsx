import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { bundleForToken, countListOpen } from '@/lib/properties';
import { setupOf } from '@/lib/industries';
import Icon from '../../components/icons';
import { guestLang } from '@/lib/i18n/server';
import GuestLang from '@/app/components/guest-lang';

// The page a buyer sees when several properties were sent in one link. Each card opens that property's own page (/p/<token>).
export const dynamic = 'force-dynamic';

async function origin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return `${h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https')}://${host}`;
}

const countText = (n, T, t) => `${n} ${t(n === 1 ? T.item : T.items)}`;

export async function generateMetadata({ params, searchParams }) {
  const found = await bundleForToken((await params).bundle);
  const { t } = await guestLang(found?.share.companyId, searchParams);
  if (!found) return { title: t('Not found') };
  const { share, items } = found;
  const live = items.filter(i => !i.property.expired);
  const title = t('{countText} for you · {companyName}', { countText: countText(live.length, setupOf({ industry: share.industry }).terms, t), companyName: share.companyName });
  const description = live.slice(0, 5).map(i => i.property.name).join(', ');
  const cover = live.find(i => i.property.coverId);
  return {
    title, description, robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: share.companyName, ...(cover ? { images: [{ url: `${await origin()}/p/${cover.token}/f/${cover.property.coverId}` }] } : {}) },
  };
}

const waNumber = phone => {
  const d = String(phone).replace(/\D/g, '');
  return d.length === 10 ? '91' + d : d;
};

export default async function PicksPage({ params, searchParams }) {
  const { bundle } = await params;
  const found = await bundleForToken(bundle);
  if (!found) notFound();
  const { share, items } = found;
  const { t, other } = await guestLang(share.companyId, searchParams);
  const T = setupOf({ industry: share.industry }).terms;

  const viewer = await currentUser().catch(() => null);
  if (viewer?.companyId !== share.companyId) await countListOpen(bundle, (await headers()).get('user-agent'));

  const agent = share.agentName ?? share.companyName;
  const first = share.leadName?.split(' ')[0];
  const starred = items.filter(i => i.recommended && !i.property.expired).length;
  const hello = `${t('Hi{n}, I saw the {items} you sent. I\'d like to know more about', { n: share.agentName ? ' ' + share.agentName.split(' ')[0] : '', items: t(T.items) })} `;

  return (
    <main className="pp">
      <header className="pp-top">
        <span className="pp-brand">{share.hasLogo && <img src={`/p/${items[0].token}/logo`} alt="" />}{share.companyName}</span>
        {share.agentPhone && <a className="pp-top-call" href={`tel:${share.agentPhone}`}><Icon name="phone" size={16} />{t('Call')}</a>}
      </header>

      <div className="pp-wrap picks">
        <div className="picks-head">
          <h1>{t('{countText} chosen for {first}', { countText: countText(items.length, T, t), first: first ?? t('you') })}</h1>
          <p>{starred ? `${t(starred === 1 ? '{agent} recommends the one with a star.' : '{agent} recommends the ones with a star.', { agent: agent.split(' ')[0] })} ` : ''}{t('Tap any to see its details.')}</p>
        </div>

        <ul className="picks-list">
          {items.map(({ token, recommended, property: p }) => {
            const inside = (
              <>
                <span className="picks-img">
                  {p.coverId && !p.expired ? <img src={`/p/${token}/f/${p.coverId}`} alt="" loading="lazy" /> : <Icon name={T.places ? 'building' : 'file'} />}
                </span>
                <span className="picks-text">
                  {recommended && !p.expired && <span className="pp-rec"><Icon name="star" size={14} />{t('Recommended')}</span>}
                  <strong>{p.name}</strong>
                  {p.kind && <span>{p.kind}</span>}
                  {p.location && <span className="picks-place"><Icon name="pin" size={14} />{p.location}</span>}
                  {p.expired ? <em>{t('No longer available')}</em> : p.price && <b>{p.price}</b>}
                </span>
                {!p.expired && <Icon name="arrow" size={18} />}
              </>
            );
            return <li key={token}>{p.expired ? <div className="picks-card off">{inside}</div> : <a className={'picks-card' + (recommended ? ' rec' : '')} href={`/p/${token}`}>{inside}</a>}</li>;
          })}
        </ul>

        <section className="pp-agent">
          <div className="pp-avatar">{agent.split(' ').map(w => w[0]).slice(0, 2).join('')}</div>
          <div className="grow"><small>{t('Your contact')}</small><strong>{agent}</strong><span>{share.companyName}</span></div>
        </section>
        <p className="pp-note">{t('Prices and details are as shared by {companyName} and may change. Please confirm before booking.', { companyName: share.companyName })}{other && <> · <GuestLang to={other} /></>}</p>
      </div>

      {share.agentPhone && (
        <nav className="pp-bar" aria-label={t('Contact')}>
          <a className="pp-btn ghost" href={`tel:${share.agentPhone}`}><Icon name="phone" />{t('Call')}</a>
          <a className="pp-btn wa" href={`https://wa.me/${waNumber(share.agentPhone)}?text=${encodeURIComponent(hello)}`}><Icon name="whatsapp" />WhatsApp {agent.split(' ')[0]}</a>
        </nav>
      )}
    </main>
  );
}
