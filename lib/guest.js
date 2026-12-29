import 'server-only';
import { randomBytes } from 'node:crypto';
import { query } from './db';
import { hashPassword } from './auth';
import { createCompany } from './new-company';
import { INDUSTRIES } from './industries';

// “Continue without login”: a company of their own with a few sample leads, to look around in. It is deleted after a day.
const HOURS = 24, MOST = 200; // guests at the same time
export const GUEST_MAIL = '@guest.invalid'; // .invalid never exists, and lib/email.js sends nothing there

// What a guest may change (route() in lib/api.js asks this): their own leads, calls, tasks and notes. Nothing that reaches other
// people or other apps, costs money, or puts a page on the internet.
const ALLOWED = [/^\/api\/leads(\/(bulk|merge|export|import))?$/, /^\/api\/leads\/[^/]+(\/(calls|realty|privacy))?$/, /^\/api\/tasks(\/[^/]+)?$/, /^\/api\/deals(\/[^/]+)?$/,
  /^\/api\/visits(\/[^/]+)?$/, /^\/api\/reminders(\/[^/]+)?$/, /^\/api\/voice-notes(\/[^/]+)?$/, /^\/api\/auth\//];
export const guestMay = request => ['GET', 'HEAD'].includes(request.method) || ALLOWED.some(r => r.test(new URL(request.url).pathname));

// Numbers of zeros: nobody has them, so trying “Call” never rings a stranger.
const PEOPLE = ['Priya Sharma', 'Rahul Verma', 'Anita Nair', 'Imran Khan', 'Kavya Reddy', 'Sanjay Patel'];

// Returns the guest (as createCompany does), or null when there are too many right now.
export async function createGuest({ industry, language, country, zone }) {
  const { rows: [{ n }] } = await query('SELECT count(*)::int AS n FROM companies WHERE guest');
  if (n >= MOST) return null;
  const secret = randomBytes(24).toString('hex');
  const user = await createCompany({ company: 'Sample company', name: 'Guest', email: secret.slice(0, 16) + GUEST_MAIL, phone: null, industry, language, country, zone, passwordHash: await hashPassword(secret) });
  if (!user) return null;
  const { rows: [c] } = await query(`UPDATE companies SET guest = true, trial_started_at = now(), plan_expires_at = now() + make_interval(hours => $2) WHERE id = $1 RETURNING industry`, [user.companyId, HOURS]);
  const first = INDUSTRIES[c.industry].stages[0].name;
  await query(
    `INSERT INTO leads (company_id, assigned_to, name, phone, phone_key, status, source, tags, created_at)
     SELECT $1, $2, t.name, t.phone, t.phone, $5, 'Sample', '["Sample"]'::jsonb, now() - t.n * interval '1 minute' FROM unnest($3::text[], $4::text[]) WITH ORDINALITY AS t(name, phone, n)`,
    [user.companyId, user.id, PEOPLE, PEOPLE.map((_, i) => String(i + 1).padStart(10, '0')), first]);
  return user;
}

// From the scheduler: guests whose day is over.
export async function clearGuests() {
  return (await query('DELETE FROM companies WHERE id IN (SELECT id FROM companies WHERE guest AND plan_expires_at < now() LIMIT 50)')).rowCount;
}
