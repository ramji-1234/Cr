import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { audit } from '@/lib/audit';
import { COUNTRIES, isCountry } from '@/lib/countries';
import { saveCountry } from '@/lib/company-country';

const validZone = zone => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } };

// PATCH { name?, timeZone?, country? }: owners and admins change company details. The country only until they buy a plan.
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request);
  const name = body?.name !== undefined ? text(body.name, 120) : null;
  if (body?.name !== undefined && !name) return fail('Enter the company name.');
  const zone = body?.timeZone !== undefined ? text(body.timeZone, 64) : null;
  if (zone !== null && !validZone(zone)) return fail('Choose a valid time zone.');
  if (body?.country !== undefined && body.country !== user.country) {
    if (!isCountry(body.country)) return fail('Choose your country.');
    const r = await saveCountry(user.companyId, body.country);
    if (r.locked) return fail('Your plan is for one country, so it can’t be changed here. Write to us and we’ll help.', 409);
    audit(user, 'settings.change', `Country: ${COUNTRIES[r.from].name} to ${COUNTRIES[body.country].name}`);
  }
  const { rows: [c] } = await query(
    `UPDATE companies SET name = COALESCE($2, name), time_zone = COALESCE($3, time_zone) WHERE id = $1
     RETURNING name, time_zone AS "timeZone", country`, [user.companyId, name, zone]);
  return json({ company: c });
}, { auth: 'admin', anyPlan: true });
