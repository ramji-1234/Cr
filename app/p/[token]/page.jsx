import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { countOpen, mapLink, propertyForToken } from '@/lib/properties';
import { setupOf } from '@/lib/industries';
import Icon from '../../components/icons';
import { guestLang } from '@/lib/i18n/server';
import GuestLang from '@/app/components/guest-lang';

// The page a buyer sees when they open a property link from WhatsApp.
export const dynamic = 'force-dynamic';

async function origin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return `${h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https')}://${host}`;
}

export async function generateMetadata({ params, searchParams }) {
  const { token } = await params;
  const found = await propertyForToken(token);
  const { t } = await guestLang(found?.share.companyId, searchParams);
  if (!found) return { title: t('Property not found') };
  const { property: p, share } = found;
  const title = `${p.name}${p.location ? ' · ' + p.location : ''}`;
  const description = [p.kind, p.price, t('Shared by {agentName}, {companyName}', { agentName: share.agentName ?? share.companyName, companyName: share.companyName })].filter(Boolean).join(' · ');
  const image = p.coverId && !p.expired ? `${await origin()}/p/${token}/f/${p.coverId}` : undefined;
  return {
    title, description, robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: share.companyName, ...(image ? { images: [{ url: image }] } : {}) },
  };
}

const waNumber = phone => {
  let d = String(phone).replace(/\D/g, '');
  if (d.length === 10) d = '91' + d;
  return d;
};

export default async function PropertyPage({ params, searchParams }) {
  const { token } = await params;
  const found = await propertyForToken(token);
  if (!found) notFound();
  const { property: p, share } = found;
  const { t, other } = await guestLang(share.companyId, searchParams);

  const viewer = await currentUser().catch(() => null);
  if (viewer?.companyId !== share.companyId) await countOpen(share.shareId, (await headers()).get('user-agent'));

  const agent = share.agentName ?? share.companyName;
  const first = share.leadName?.split(' ')[0];
  const file = id => `/p/${token}/f/${id}`;
  const map = mapLink(p);
  const hello = t('Hi{n}, I saw {name} and I\'m interested. Please share more details.', { n: share.agentName ? ' ' + share.agentName.split(' ')[0] : '', name: p.name });

  if (p.expired) {
    return (
      <main className="pp pp-ended">
        <div className="pp-card">
          <div className="pp-brand">{share.companyName}</div>
          <h1>{p.name}</h1>
          <p>{t('This listing is no longer available. {agent} can tell you about similar {items}.', { agent, items: t(setupOf({ industry: share.industry }).terms.items) })}</p>
          {share.agentPhone && <a className="pp-btn wa" href={`https://wa.me/${waNumber(share.agentPhone)}`}><Icon name="whatsapp" />{t('Message {agent}', { agent: agent.split(' ')[0] })}</a>}
        </div>
      </main>
    );
  }

  const [hero, ...rest] = p.images.slice().sort((a, b) => (a.id === p.coverId ? -1 : b.id === p.coverId ? 1 : 0));

  return (
    <main className="pp">
      <header className="pp-top">
        <span className="pp-brand">{share.hasLogo && <img src={`/p/${token}/logo`} alt="" />}{share.companyName}</span>
        {share.agentPhone && <a className="pp-top-call" href={`tel:${share.agentPhone}`}><Icon name="phone" size={16} />{t('Call')}</a>}
      </header>

      {share.bundle && <a className="pp-back" href={`/picks/${share.bundle}`}><Icon name="arrow" size={16} />{t('See all {items} shared with you', { items: t(setupOf({ industry: share.industry }).terms.items) })}</a>}

      <section className="pp-hero">
        {hero ? <img src={file(hero.id)} alt={p.name} /> : <div className="pp-hero-ph"><Icon name="building" /></div>}
        <div className="pp-hero-text">
          {share.recommended && <span className="pp-rec"><Icon name="star" size={14} />{t('Recommended for you')}</span>}
          {first && <span className="pp-for">{t('Specially shared for {first}', { first })}</span>}
          <h1>{p.name}</h1>
          {p.kind && <p>{p.kind}</p>}
        </div>
      </section>

      <div className="pp-wrap">
        <section className="pp-facts">
          {p.price && <div><small>{t('Price')}</small><strong>{p.price}</strong></div>}
          {p.location && <div><small>{t('Location')}</small><strong>{p.location}</strong></div>}
          {p.kind && <div><small>{t('Type')}</small><strong>{p.kind}</strong></div>}
        </section>

        {p.brochures.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Brochure')}</h2>
            <div className="pp-files">
              {p.brochures.map(b => (
                <div key={b.id} className="pp-file">
                  <span className="pp-file-ic"><Icon name="file" /></span>
                  <span className="grow"><strong>{b.name.replace(/\.pdf$/i, '')}</strong><small>{t('PDF ·')} {b.size < 1024 * 1024 ? t('{max} KB', { max: Math.max(1, Math.round(b.size / 1024)) }) : t('{n} MB', { n: (b.size / 1024 / 1024).toFixed(1) })}</small></span>
                  <a className="pp-btn ghost" href={file(b.id)} target="_blank" rel="noopener noreferrer"><Icon name="eye" />{t('View')}</a>
                  <a className="pp-btn gold" href={file(b.id) + '?download=1'}><Icon name="download" />{t('Download')}</a>
                </div>
              ))}
            </div>
          </section>
        )}

        {p.features.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Highlights')}</h2>
            <ul className="pp-feats">{p.features.map(f => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
          </section>
        )}

        {p.description && <section className="pp-sec"><h2>{t('About {name}', { name: p.name })}</h2><p className="pp-desc">{p.description}</p></section>}

        {rest.length > 0 && (
          <section className="pp-sec">
            <h2>{t('Photos')}</h2>
            <div className="pp-gallery">{rest.map(img => <a key={img.id} href={file(img.id)} target="_blank" rel="noopener noreferrer"><img src={file(img.id)} alt={t('{name} photo', { name: p.name })} loading="lazy" /></a>)}</div>
          </section>
        )}

        {map && (
          <section className="pp-sec">
            <h2>{t('Location')}</h2>
            <a className="pp-map" href={map} target="_blank" rel="noopener noreferrer">
              <span className="pp-file-ic"><Icon name="pin" /></span>
              <span className="grow"><strong>{p.location || t('See on map')}</strong><small>{t('Open in Google Maps for directions')}</small></span>
              <Icon name="arrow" />
            </a>
          </section>
        )}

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
