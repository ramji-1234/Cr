import { countryOf, isAbroad } from '../countries';

// The languages TAG CRM speaks: shared by the server and the browser.
// speech: the voice language for Ask TAG's spoken plan and reminders (browser text-to-speech).
// dates: only when browsers cannot write dates in the language. Chrome has no Punjabi months ("2026 M12 27"), so they stay English.
export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', speech: 'en-IN' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', speech: 'hi-IN' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', speech: 'mr-IN' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', speech: 'gu-IN' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', speech: 'ta-IN' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', speech: 'te-IN' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', speech: 'kn-IN' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', speech: 'bn-IN' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', speech: 'ml-IN' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speech: 'pa-IN', dates: 'en-IN' },
];
export const LANG_CODES = LANGUAGES.map(l => l.code);
export const isLang = code => LANG_CODES.includes(code);
export const langInfo = code => LANGUAGES.find(l => l.code === code) ?? LANGUAGES[0];
// Dates and times in the chosen language, on this device. English keeps the browser's own format (undefined).
// -u-nu-latn: 1, 2, 3 in every language, as in the rest of the CRM.
export const localeOf = (code, fallback = undefined) => (code && code !== 'en' ? (langInfo(code).dates ?? langInfo(code).speech) + '-u-nu-latn' : fallback);
// country: a company outside India sees dates the way its country writes them ("Dec 27, 2026").
let chosen, chosenCode;
export const setDateLanguage = (code, country) => { chosenCode = code; chosen = localeOf(code, isAbroad(country) ? countryOf(country).locale : undefined); };
export const dateLang = (fallback = undefined) => chosen ?? fallback;
// "5 minutes ago", "in 2 hours", "yesterday". unit: 'minute', 'hour' or 'day'. Punjabi by hand, as browsers don't know it.
export function agoText(n, unit) {
  if (chosenCode !== 'pa') return new Intl.RelativeTimeFormat(dateLang(), { numeric: 'auto' }).format(n, unit);
  if (n === 0) return unit === 'day' ? 'ਅੱਜ' : 'ਹੁਣੇ';
  if (unit === 'day' && Math.abs(n) === 1) return n < 0 ? 'ਬੀਤੇ ਕੱਲ੍ਹ' : 'ਭਲਕੇ';
  const c = Math.abs(n), [one, many, within] = { minute: ['ਮਿੰਟ', 'ਮਿੰਟ', 'ਮਿੰਟਾਂ'], hour: ['ਘੰਟਾ', 'ਘੰਟੇ', 'ਘੰਟਿਆਂ'], day: ['ਦਿਨ', 'ਦਿਨ', 'ਦਿਨਾਂ'] }[unit];
  return n < 0 ? `${c} ${c === 1 ? one : many} ਪਹਿਲਾਂ` : `${c} ${c === 1 ? many : within} ਵਿੱਚ`;
}
// Languages with every word translated (node lib/i18n/source/check.mjs). Customer pages use only these; else English.
export const FULL_LANGS = ['en', 'hi', 'mr', 'gu', 'ta', 'te', 'kn', 'bn', 'ml', 'pa'];
export const LANG_COOKIE = 'tag_lang';

// For Claude: "Reply in Hindi …" so Ask TAG answers in the person's language. Nothing for English.
export function replyLanguageRule(code) {
  const l = langInfo(code);
  if (l.code === 'en') return '';
  return `\n- Language: always reply in ${l.name} (${l.native}), written in its own script, in simple everyday words a salesperson uses. Keep names of people, companies and places, phone numbers, amounts and times as they are. Common English sales words (lead, callback, site visit, follow-up) may stay in English if that is how people say them.`;
}
