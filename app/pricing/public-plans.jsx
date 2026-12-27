'use client';
import { useEffect, useState } from 'react';
import PlanCards from '../components/plan-cards';
import Icon from '../components/icons';
import { useT } from '../components/ui';
import { COUNTRIES, keepCountry, visitorCountry } from '@/lib/countries';

// The plans on the public page, in the visitor's own prices: from the address (?country=US), else what they chose before or the device's time zone.
// They can change it.
export default function PublicPlans({ autopay, from = null }) {
  const t = useT();
  const [country, setCountry] = useState(from ?? 'IN');
  useEffect(() => { if (from) keepCountry(from); else setCountry(visitorCountry()); }, [from]);
  return (
    <>
      <label className="price-country"><Icon name="globe" size={14} /><span>{t('Prices for')}</span>
        <select className="select" value={country} onChange={e => { setCountry(e.target.value); keepCountry(e.target.value, true); }}>{Object.entries(COUNTRIES).map(([code, c]) => <option key={code} value={code}>{t(c.name)}</option>)}</select>
      </label>
      <PlanCards autopay={autopay} country={country} />
    </>
  );
}
