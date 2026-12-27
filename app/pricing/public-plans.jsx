'use client';
import { useEffect, useState } from 'react';
import PlanCards from '../components/plan-cards';
import Icon from '../components/icons';
import { useT } from '../components/ui';
import { COUNTRIES, countryOfZone } from '@/lib/countries';

// The plans on the public page, in the visitor's own prices: from the address (?country=US), else from the device's time zone.
// They can change it.
export default function PublicPlans({ autopay, from = null }) {
  const t = useT();
  const [country, setCountry] = useState(from ?? 'IN');
  useEffect(() => { if (!from) try { setCountry(countryOfZone(Intl.DateTimeFormat().resolvedOptions().timeZone)); } catch { /* an old browser: India */ } }, [from]);
  return (
    <>
      <label className="price-country"><Icon name="globe" size={14} /><span>{t('Prices for')}</span>
        <select className="select" value={country} onChange={e => setCountry(e.target.value)}>{Object.entries(COUNTRIES).map(([code, c]) => <option key={code} value={code}>{t(c.name)}</option>)}</select>
      </label>
      <PlanCards autopay={autopay} country={country} />
    </>
  );
}
