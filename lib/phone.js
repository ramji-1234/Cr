import { countryOf, hereCode } from './countries';

// A mobile number someone can be called on, as +<country code><number>. India: "98765 43210" and "098765 43210" both become
// +919876543210; numbers from elsewhere need their country code. Null when it can't be a mobile number.
export function mobileNumber(value, country = 'IN') {
  if (country !== 'IN') return fullNumber(value, country);
  const raw = String(value ?? '').trim(), digits = raw.replace(/\D/g, '');
  const indian = digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(indian)) return '+91' + indian;
  return raw.startsWith('+') && !digits.startsWith('91') && digits.length >= 8 && digits.length <= 15 ? '+' + digits : null;
}

// How people type numbers in each country without the country code → the number after it. Null when it isn't one.
const LOCAL = {
  US: d => { const n = d.replace(/^1(?=\d{10}$)/, ''); return /^[2-9]\d{9}$/.test(n) ? n : null; },
  // Spreadsheets drop the first 0, so "7700 900123" is a number too.
  GB: d => { const n = d.replace(/^44(?=\d{9,10}$)/, '').replace(/^0/, ''); return /^[1-9]\d{8,9}$/.test(n) ? n : null; },
  AU: d => { const n = d.replace(/^61(?=\d{9}$)/, '').replace(/^0/, ''); return /^[2-478]\d{8}$/.test(n) || /^1[38]00\d{6}$/.test(n) ? n : null; },
};
// Companies outside India keep every number in full, "+14155550132", so nobody has to guess the country later.
// Null when it can't be a phone number.
export function fullNumber(value, country) {
  // "+44 (0)7700 900123" is +447700900123, and "415 555 0132 ext. 12" is the number before the extension.
  const raw = String(value ?? '').trim().replace(/\(0\)/g, '').replace(/\s*(?:,|;|#|x|ext\.?|extn\.?|extension)\s*\d{1,6}$/i, '');
  let digits = raw.replace(/\D/g, '');
  // 00, 011 (US) and 0011 (Australia) are how people dial a "+".
  const out = country === 'US' ? /^011(?=\d{8})/ : country === 'AU' ? /^0011(?=\d{8})/ : /^00(?=[1-9]\d{7})/;
  const whole = /^[^\d+]*\+/.test(raw) || out.test(digits);
  if (whole) {
    digits = digits.replace(out, '');
    const { dial } = countryOf(country);
    // "+44 07700 900123": the 0 doesn't belong after a country code.
    if (dial && dial !== '1' && digits.startsWith(dial + '0')) digits = dial + digits.slice(dial.length + 1);
    return digits.length >= 8 && digits.length <= 15 && !digits.startsWith('0') ? '+' + digits : null;
  }
  const local = LOCAL[country]?.(digits);
  return local ? '+' + countryOf(country).dial + local : null;
}

// The number in international form, without "+", for WhatsApp and SMS links: "9876543210" → "919876543210".
// A number that already has its "+" is left as it is.
export function intlNumber(phone, country = hereCode()) {
  const raw = String(phone ?? '').trim();
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return digits;
  if (country !== 'IN') return fullNumber(raw, country)?.slice(1) ?? digits;
  if (digits.length === 10) digits = '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) digits = '91' + digits.slice(1);
  return digits;
}
