import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { currentUser } from '../auth';
import { query } from '../db';
import { GUEST_WORDS } from './guest-words';
import { FULL_LANGS, LANG_COOKIE, isLang } from './languages';
import { makeT } from './translate';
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
export const dictFor = code => DICTS[code] ?? {};

// The language for a page: the signed-in person's choice, else the one picked on the sign-in page (cookie), else English.
// asked: ?lang=hi in the address, when someone arrives from the marketing website.
export async function pageLang(user = null, asked = null) {
  if (user?.language && isLang(user.language)) return user.language;
  if (isLang(asked)) return asked;
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(c) ? c : 'en';
}
export const serverT = code => makeT(dictFor(code));

// Tab titles of the pages inside the CRM: export const generateMetadata = titleIn('Call queue');
// The person is read once per page load, shared with app/(app)/layout.jsx.
export const signedIn = cache(currentUser);
export const titleIn = (text, more) => async () => ({ title: `${serverT(await pageLang(await signedIn()))(text)} · TAG CRM`, ...more });

// ---------- pages a customer opens from a link (portal, website form, brochure page, quotation, receipt) ----------
// Their own choice first (?lang=hi in the address, then the cookie), else the language of the company's owner. Only
// languages that are finished (FULL_LANGS): a half-translated page looks broken to a customer.
// other: the language the small link at the bottom switches to, or null when there is nothing to switch.
const ownerLang = cache(async companyId => {
  if (!companyId) return 'en';
  const { rows: [u] } = await query(`SELECT language FROM users WHERE company_id = $1 AND role = 'owner' ORDER BY created_at LIMIT 1`, [companyId]);
  return u?.language && FULL_LANGS.includes(u.language) ? u.language : 'en';
});
export async function guestLang(companyId, searchParams) {
  const asked = (await searchParams)?.lang, chosen = (await cookies()).get(LANG_COOKIE)?.value;
  const theirs = await ownerLang(companyId);
  const lang = [asked, chosen].find(c => FULL_LANGS.includes(c)) ?? theirs;
  return { lang, t: serverT(lang), dict: guestDict(lang), other: lang !== 'en' ? 'en' : theirs !== 'en' ? theirs : null };
}
// Only the words the buttons and forms on those pages need, so the page stays light on a phone.
export function guestDict(code) {
  const d = dictFor(code);
  return Object.fromEntries(GUEST_WORDS.filter(k => d[k]).map(k => [k, d[k]]));
}
