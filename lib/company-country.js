import 'server-only';
import { transaction } from './db';
import { INDUSTRY_LOCKED } from './company-setup';
import { countryOf, countryOfZone, isAbroad } from './countries';
import { fullNumber } from './phone';
import { phoneKey } from './api';

// Moves a company to another country (lib/countries.js). Like the business type, only during the free trial: after that only the
// admin panel can (byUs). Amounts already saved stay the same numbers with the new money sign.
// Saved phone numbers without a country code are read as numbers of the new country, because a change is nearly always someone
// correcting a wrong choice. One that can't be from there keeps its digits, or gets +91 if it is an Indian mobile.
// Returns { from } or { locked: true }.
export function saveCountry(companyId, country, { byUs = false } = {}) {
  return transaction(async q => {
    const { rows: [now] } = await q(`SELECT c.country, c.time_zone AS zone, ${INDUSTRY_LOCKED} AS locked FROM companies c WHERE c.id = $1 FOR UPDATE OF c`, [companyId]);
    if (now.country === country) return { from: country };
    if (now.locked && !byUs) return { locked: true };
    // The time zone moves along, unless they already chose one that fits.
    const zone = countryOfZone(now.zone) === country ? now.zone : countryOf(country).zone;
    await q('UPDATE companies SET country = $2, time_zone = $3 WHERE id = $1', [companyId, country, zone]);
    if (isAbroad(country)) {
      const full = phone => fullNumber(phone, country) ?? (/^[6-9]\d{9}$/.test(phone) ? '+91' + phone : null);
      const { rows: leads } = await q(`SELECT id, phone FROM leads WHERE company_id = $1 AND phone ~ '^[0-9]+$'`, [companyId]);
      const next = leads.map(l => ({ id: l.id, phone: full(l.phone) })).filter(l => l.phone);
      for (let i = 0; i < next.length; i += 2000) {
        const part = next.slice(i, i + 2000);
        // phone_key is unique in a company: a number that would clash with another lead keeps its old key.
        await q(
          `UPDATE leads l SET phone = n.phone, phone_key = CASE WHEN EXISTS (SELECT 1 FROM leads o WHERE o.company_id = $1 AND o.phone_key = n.key AND o.id <> l.id) THEN l.phone_key ELSE n.key END
             FROM unnest($2::uuid[], $3::text[], $4::text[]) AS n(id, phone, key) WHERE l.id = n.id AND l.company_id = $1`,
          [companyId, part.map(l => l.id), part.map(l => l.phone), part.map(l => phoneKey(l.phone))]);
      }
      const { rows: users } = await q(`SELECT id, phone FROM users WHERE company_id = $1 AND phone ~ '^[0-9]+$'`, [companyId]);
      for (const u of users) if (full(u.phone)) await q('UPDATE users SET phone = $2 WHERE id = $1', [u.id, full(u.phone)]);
    }
    return { from: now.country };
  });
}
