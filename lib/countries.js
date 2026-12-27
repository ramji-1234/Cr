// The countries a company can be in: shared by the server and the browser. A company's country (companies.country) decides how
// its phone numbers are read, its money, dates and tax words, and how it pays for TAG CRM (abroad: ABROAD in lib/plans.js).
// dial: the country code. zone: the time zone a new company starts with. tax: what invoices call it. taxId: the seller's number.
// bankCode: what the bank branch code is called. modes: how customers pay, the usual one first.
const MODES = ['Card', 'Bank transfer', 'Cheque', 'Cash', 'Other'];
export const COUNTRIES = {
  IN: { name: 'India', dial: '91', symbol: '₹', currency: 'Indian rupees', locale: 'en-IN', speech: 'en-IN', zone: 'Asia/Kolkata', tax: 'GST', taxId: 'GSTIN', bankCode: 'IFSC', phone: '98765 43210',
    modes: ['UPI', 'Bank transfer', 'Cheque', 'Cash', 'Card', 'Home loan disbursal', 'Other'] },
  US: { name: 'United States', dial: '1', symbol: '$', currency: 'US dollars', locale: 'en-US', speech: 'en-US', zone: 'America/New_York', tax: 'Sales tax', taxId: 'Tax ID (EIN)', bankCode: 'Routing number', phone: '(415) 555-0132',
    modes: ['Card', 'Bank transfer', 'Check', 'Cash', 'Other'] },
  GB: { name: 'United Kingdom', dial: '44', symbol: '£', currency: 'pounds', locale: 'en-GB', speech: 'en-GB', zone: 'Europe/London', tax: 'VAT', taxId: 'VAT number', bankCode: 'Sort code', phone: '07700 900123', usualTax: 20, modes: MODES },
  AU: { name: 'Australia', dial: '61', symbol: '$', currency: 'Australian dollars', locale: 'en-AU', speech: 'en-AU', zone: 'Australia/Sydney', tax: 'GST', taxId: 'ABN', bankCode: 'BSB', phone: '0491 570 156', usualTax: 10, modes: MODES },
  // Anywhere else: dollars, and phone numbers need their country code.
  XX: { name: 'Another country', dial: '', symbol: '$', currency: 'US dollars', locale: 'en-GB', speech: 'en-GB', zone: 'UTC', tax: 'Tax', taxId: 'Tax number', bankCode: 'Bank code (SWIFT)', phone: '+971 50 123 4567', modes: MODES },
};
// An amount as it is, with the cents it has: for the log and for messages. India: ₹1,25,000.5.
export const amountText = (n, code) => countryOf(code).symbol + Number(n).toLocaleString(countryOf(code).locale);
export const inCountry = code => (code === 'XX' ? '' : ` in ${code === 'US' || code === 'GB' ? 'the ' : ''}${countryOf(code).name}`);
export const COUNTRY_CODES = Object.keys(COUNTRIES);
export const isCountry = code => typeof code === 'string' && Object.hasOwn(COUNTRIES, code);
export const countryOf = code => COUNTRIES[isCountry(code) ? code : 'IN'];
export const isAbroad = code => isCountry(code) && code !== 'IN';

// The country of the company on screen. Set by I18nProvider (app/components/ui.jsx) in the browser and while it draws a page on the
// server. API routes and customer pages drawn on the server never set it: they pass the company's country themselves.
let here = 'IN';
export const setHere = code => { here = isCountry(code) ? code : 'IN'; };
export const hereCode = () => here;
// Its money sign, and a count the way it is written there: "1,25,000" in India, "125,000" elsewhere.
export const moneySign = () => countryOf(here).symbol;
export const countText = n => Number(n ?? 0).toLocaleString(countryOf(here).locale);

// America/* also holds Mexico and South America; only these are the United States.
const US_ZONES = /^(US\/|Pacific\/Honolulu$|America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Adak|Metlakatla|Yakutat|Menominee|Indianapolis|Louisville|Indiana\/|Kentucky\/|North_Dakota\/))/;
// The country of a time zone.
export function countryOfZone(zone) {
  const z = String(zone ?? '');
  if (US_ZONES.test(z)) return 'US';
  if (z === 'Europe/London' || z === 'Europe/Belfast' || z === 'GB') return 'GB';
  if (z.startsWith('Australia/')) return 'AU';
  return !z || z === 'UTC' || z === 'Asia/Kolkata' || z === 'Asia/Calcutta' ? 'IN' : 'XX';
}

// The visitor's own country, in the browser: what they chose on the website (it keeps it under the same name, components/country.js
// there), else the device's time zone. Sign-up never asks for it; Settings can change it during the trial.
const CHOSEN = 'tag-country';
export function visitorCountry() {
  try {
    const chosen = sessionStorage.getItem(CHOSEN) ?? localStorage.getItem(CHOSEN);
    if (isCountry(chosen)) return chosen;
  } catch { /* storage switched off */ }
  try { return countryOfZone(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return 'IN'; }
}
// From a link: for this tab only. picked: they chose it themselves, so the device remembers it.
export function keepCountry(code, picked = false) {
  try { sessionStorage.setItem(CHOSEN, code); if (picked) localStorage.setItem(CHOSEN, code); } catch { /* storage switched off */ }
}
