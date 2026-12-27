import 'server-only';
import { transaction } from './db';
import { INDUSTRIES, fieldsFor } from './industries';
import { autopayOn } from './cashfree';
import { isLang } from './i18n/languages';
import { countryOf, countryOfZone, isAbroad, isCountry } from './countries';

const realZone = zone => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } };
// The time zone a new company starts with: the device's own (New York or Los Angeles) when it is in their country.
const zoneFor = (country, zone) => (isAbroad(country) && typeof zone === 'string' && zone && countryOfZone(zone) === country && realZone(zone) ? zone : countryOf(country).zone);

// Creates a company and its owner. Returns the owner, or null when the email already has an account.
// googleSub: they came through Google, so their email is confirmed and they have no password of their own yet.
// country: from lib/countries.js (India when none is given). zone: the device's time zone.
// phone: from mobileNumber(). Every new owner gives one; it is not checked with a code.
export function createCompany({ company, name, email, phone, industry, language, passwordHash, googleSub = null, country: from, zone }) {
  const country = isCountry(from) ? from : 'IN';
  const kind = Object.hasOwn(INDUSTRIES, industry ?? '') ? industry : 'real_estate';
  const t = INDUSTRIES[kind];
  return transaction(async q => {
    const taken = await q('SELECT 1 FROM users WHERE email = $1 OR google_sub = $2', [email, googleSub]);
    if (taken.rows.length) return null;
    const { rows: [c] } = await q('INSERT INTO companies (name, industry, stages, fields, country, time_zone) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6) RETURNING id',
      [company, kind, JSON.stringify(t.stages), JSON.stringify(fieldsFor(kind, country)), country, zoneFor(country, zone)]);
    // With auto-pay, the free trial begins when they set it up (lib/autopay.js). Only Indian banks have it.
    if (autopayOn() && !isAbroad(country)) await q('UPDATE companies SET trial_started_at = NULL, plan_expires_at = now() WHERE id = $1', [c.id]);
    const { rows: [u] } = await q(
      `INSERT INTO users (company_id, name, email, password_hash, role, language, google_sub, password_set, email_verified_at, phone)
       VALUES ($1, $2, $3, $4, 'owner', $5, $6, $7, CASE WHEN $7 THEN NULL ELSE now() END, $8) RETURNING id, name, email, company_id AS "companyId"`,
      [c.id, name, email, passwordHash, isLang(language) ? language : null, googleSub, !googleSub, phone]);
    return u;
  });
}
