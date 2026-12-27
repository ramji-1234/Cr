import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { currentUser } from '../auth';
import { query } from '../db';
import { GUEST_WORDS } from './guest-words';
import { FULL_LANGS, LANG_COOKIE, isLang } from './languages';
import { makeT } from './translate';
import { isAbroad } from '../countries';
import { wordsAbroad } from './abroad';
import hi from './dicts/hi.json';
import mr from './dicts/mr.json';
import gu from './dicts/gu.json';
import ta from './dicts/ta.json';
import te from './dicts/te.json';
import kn from './dicts/kn.json';
import bn from './dicts/bn.json';
import ml from './dicts/ml.json';
import pa from './dicts/pa.json';

const DICTS = { hi, mr, gu, ta, te, kn, bn, ml, pa };

// The words for one language (English needs none). Only this one is sent to the browser.
// country: a company outside India reads "Loan calculator" for "EMI calculator" and its own money sign for ₹ (lib/i18n/abroad.js).
export const dictFor = (code, country = 'IN') => (isAbroad(country) ? wordsAbroad(country, code, DICTS[code] ?? {}, RUPEE_KEYS, Object.keys(hi)) : DICTS[code] ?? {});
// Every text with a rupee sign in it, taken from Hindi, which has them all.
const RUPEE_KEYS = Object.keys(hi).filter(k => k.includes('₹'));

// The language for a page: the signed-in person's choice, else the one picked on the sign-in page (cookie), else English.
// asked: ?lang=hi in the address, when someone arrives from the marketing website.
export async function pageLang(user = null, asked = null) {
  if (user?.language && isLang(user.language)) return user.language;
  if (isLang(asked)) return asked;
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(c) ? c : 'en';
}
export const serverT = (code, country) => makeT(dictFor(code, country));

// Tab titles of the pages inside the CRM: export const generateMetadata = titleIn('Call queue');
// The person is read once per page load, shared with app/(app)/layout.jsx.
export const signedIn = cache(currentUser);
export const titleIn = (text, more) => async () => { const user = await signedIn(); return { title: `${serverT(await pageLang(user), user?.country)(text)} · TAG CRM`, ...more }; };

// ---------- pages a customer opens from a link (portal, website form, brochure page, quotation, receipt) ----------
// Their own choice first (?lang=hi in the address, then the cookie), else the language of the company's owner. Only
// languages that are finished (FULL_LANGS): a half-translated page looks broken to a customer.
// other: the language the small link at the bottom switches to, or null when there is nothing to switch.
const owner = cache(async companyId => {
  if (!companyId) return { theirs: 'en', country: 'IN' };
  const { rows: [c] } = await query(`SELECT country, (SELECT language FROM users WHERE company_id = $1 AND role = 'owner' ORDER BY created_at LIMIT 1) AS language FROM companies WHERE id = $1`, [companyId]);
  return { theirs: c?.language && FULL_LANGS.includes(c.language) ? c.language : 'en', country: c?.country ?? 'IN' };
});
export async function guestLang(companyId, searchParams) {
  const asked = (await searchParams)?.lang, chosen = (await cookies()).get(LANG_COOKIE)?.value;
  const { theirs, country } = await owner(companyId);
  const lang = [asked, chosen].find(c => FULL_LANGS.includes(c)) ?? theirs;
  return { lang, country, t: serverT(lang, country), dict: guestDict(lang, country), other: lang !== 'en' ? 'en' : theirs !== 'en' ? theirs : null };
}
// Only the words the buttons and forms on those pages need, so the page stays light on a phone.
export function guestDict(code, country) {
  const d = dictFor(code, country);
  return Object.fromEntries(GUEST_WORDS.filter(k => d[k]).map(k => [k, d[k]]));
}
