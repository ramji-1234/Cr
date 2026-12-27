'use client';
import ExpertServices from '../../components/expert-services';
import { useSession, useT } from '../../components/ui';

export default function Services() {
  const t = useT();
  const user = useSession();
  return (
    <>
      <div className="page-head"><div>
        <div className="eyebrow">{t('Expert services')}</div>
        <h1>{t('What you need, we will create')}</h1>
        <p>{t('Automation, apps, websites, software and Meta ads, made by our team for your business.')}</p>
      </div></div>
      <ExpertServices company={user.companyName} person={user} country={user.country} />
    </>
  );
}
