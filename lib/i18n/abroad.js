import { countryOf } from '../countries.js';

// What companies outside India read in place of texts that are about India (GST, lakh, BHK, Pune…).
// The new texts are keys like any other, so each language needs them too (lib/i18n/source/check.mjs asks for them).
// {tax} and {taxId} become the country's own words (VAT, ABN…), and ₹ in any text becomes its money sign.
export const ABROAD = {
  'Add your GSTIN, address and bank details in {link} so they appear on quotations and invoices.': 'Add your address, tax number and bank details in {link} so they appear on quotations and invoices.',
  'GST is worked out for you. Open one to print it or save it as a PDF.': 'Tax is worked out for you. Open one to print it or save it as a PDF.',
  'Make a quotation with prices and GST, send it on WhatsApp, and turn it into an invoice when they agree.': 'Make a quotation with prices and tax, send it by email or WhatsApp, and turn it into an invoice when they agree.',
  'UTR, cheque no.': 'e.g. bank reference',
  'Cheque / UTR number': 'Payment reference',
  'KYC, agreement, payment proofs. PDF or photos, up to 10 MB.': 'ID, agreement, payment proofs. PDF or photos, up to 10 MB.',
  'Enter the value in rupees, like 250000 or 2.5 lakh.': 'Enter the value as a number, like 2500 or 45k.',
  'Enter the cost in rupees, like 50000 or 0.5 lakh.': 'Enter the cost as a number, like 500 or 5k.',
  'e.g. 250000 or 2.5 lakh': 'e.g. 2500 or 45k',
  'Use a number, like 250000, 2.5 lakh or 1.2 cr': 'Use a number, like 2500, 45k or 1.2m',
  'Use a number, like 50000 or 0.5 lakh': 'Use a number, like 500 or 5k',
  'Enter targets in rupees, like 500000 or 5 lakh.': 'Enter targets as numbers, like 50000 or 50k.',
  'e.g. 5 lakh': 'e.g. 50k',
  'Enter the amount in rupees, like 15000 or 1.5 lakh.': 'Enter the amount as a number, like 150 or 1.5k.',
  'e.g. 15000 or 1.5 lakh': 'e.g. 150 or 1.5k',
  'Use a number, like 15000': 'Use a number, like 150',
  'Type amounts like 85 lakh or 250000.': 'Type amounts like 450000 or 450k.',
  'Enter rupees, like 85 lakh.': 'Enter an amount, like 450k.',
  'Enter the {what} in rupees, like 85 lakh or 8500000.': 'Enter the {what} as a number, like 450000 or 450k.',
  'Enter prices in rupees, like 85 lakh or 8500000.': 'Enter prices as numbers, like 450000 or 450k.',
  'e.g. 85 lakh': 'e.g. 450k',
  'e.g. 92 lakh': 'e.g. 480k',
  'GST %': '{tax} %',
  'GST rate': '{tax} %',
  'GST is a % from 0 to 28.': '{tax} is a % from 0 to 28.',
  'If a broker brought this buyer. Commission is on the agreement value (before GST).': 'If a broker brought this buyer. Commission is on the agreement value (before tax).',
  'e.g. Prices valid for 15 days. 10% booking amount. Stamp duty and registration extra.': 'e.g. Prices valid for 15 days. 10% deposit to begin.',
  'e.g. Modular kitchen included. Possession by Dec 2028.': 'e.g. Kitchen included. Handover by Dec 2028.',
  'Every unit in every project, coloured by status. Tap a unit to hold it for a buyer, book it or work out the EMI.': 'Every unit in every project, coloured by status. Tap a unit to hold it for a buyer or book it.',
  'RERA number': 'Licence number',
  'RERA agent number': 'Agent licence number',
  'RERA {rera}': 'Licence {rera}',
  ' (RERA {rera})': ' (licence {rera})',
  'Carpet area': 'Floor area',
  'Carpet area (sq ft)': 'Floor area (sq ft)',
  '{carpet} sq ft carpet': '{carpet} sq ft',
  'Enter the carpet area in sq ft.': 'Enter the floor area in sq ft.',
  'Search name, location, BHK, price…': 'Search name, location, bedrooms, price…',
  'Add as many PDFs as you like. Ask TAG reads each one, fills in the BHK, price and highlights, and uses the first page as the cover.': 'Add as many PDFs as you like. Ask TAG reads each one, fills in the type, price and highlights, and uses the first page as the cover.',
  'Budget, location, BHK, who decides, what they asked for, next step…': 'Budget, location, bedrooms, who decides, what they asked for, next step…',
  '1 BHK': '1 bed', '2 BHK': '2 bed', '3 BHK': '3 bed', '4 BHK': '4 bed', '5 BHK': '5 bed', '4+ BHK': '4+ bed', '{n} BHK': '{n} bed',
  'Wants {n} BHK': 'Wants {n} bedrooms',
  'Confirm the configuration they want (1, 2 or 3 BHK).': 'Confirm how many bedrooms they want.',
  'Asked about possession or RERA': 'Asked about handover or documents',
  'On possession': 'On handover',
  '10 : 90 (rest on possession)': '10 : 90 (rest on handover)',
  'KYC collected (PAN, Aadhaar, photos)': 'ID checked',
  'KYC collected': 'ID checked',
  'Possession handed over': 'Keys handed over',
  'Registration done': 'Paperwork done',
  'e.g. Coming with parents, wants to see 3 BHK sample flat': 'e.g. Coming with family, wants to see the show home',
  'For example: please send my invoice with our GST number on it': 'For example: please send my invoice with our tax number on it',
  'Billing details (GSTIN, bank, invoice numbering)': 'Billing details (tax number, bank, invoice numbering)',
  // Samples: places, people and numbers they would recognise.
  'e.g. zetalabs.in': 'e.g. zetalabs.com',
  'e.g. sales@sunrisehomes.in': 'e.g. sales@maplehomes.com',
  'e.g. Priya at Sunrise Homes <priya@sunrisehomes.in>, on a domain verified in Resend': 'e.g. Sarah at Maple Homes <sarah@maplehomes.com>, on a domain verified in Resend',
  'Baner, Pune': 'Riverside, Austin',
  'Clubhouse and swimming pool\n5 min from Hinjewadi IT park\nRERA: P52100012345': 'Clubhouse and swimming pool\n5 min from the city centre\nParking for two cars',
  'e.g. Hot, NRI, Diwali offer': 'e.g. Hot, Investor, Spring offer',
  'e.g. Hot, Diwali offer': 'e.g. Hot, Spring offer',
  '99acres, MagicBricks, Housing…': 'Another website that sends you leads',
  'Any portal or CRM partner that can send leads to a web address': 'Any website or partner that can send leads to a web address',
  'Portals like 99acres, MagicBricks and Housing.com can send leads straight to a CRM. It’s usually switched on by your portal account manager.': 'Websites that list your business can often send leads straight to a CRM. Your account manager there usually switches it on.',
  'Connect your website, ads and portals once. New enquiries land in the call queue within seconds, go to the right person, and nobody types them in.': 'Connect your website and ads once. New enquiries land in the call queue within seconds, go to the right person, and nobody types them in.',
  'e.g. Facebook ad, Website, 99acres': 'e.g. Facebook ad, Website, Referral',
  'e.g. Diwali campaign, Pune': 'e.g. Spring campaign, Austin',
  'e.g. Pune': 'e.g. Austin',
  'e.g. Pune branch': 'e.g. London branch',
  'Name the team, e.g. Pune branch.': 'Name the team, e.g. London branch.',
  'For example “Pune branch” or “Inside sales”, each with its own manager.': 'For example “London branch” or “Inside sales”, each with its own manager.',
  'No reminders. Ask me: “Remind me to call Rahul at 5 pm”.': 'No reminders. Ask me: “Remind me to call James at 5 pm”.',
  'WhatsApp number, e.g. 98765 43210': 'WhatsApp number with the country code',
  'Optional, e.g. +91 98765 43210': 'Optional, with the country code',
  'Shown to your team, e.g. +91 98765 43210': 'Shown to your team, with the country code',
  'e.g. 2 & 3 BHK Apartments': 'e.g. 2 & 3 bedroom apartments',
  'e.g. 2 BHK full interior package': 'e.g. Full interior for a 2-bedroom home',
  'e.g. 5N/6D Kerala family tour': 'e.g. 6-day Italy family tour',
  'e.g. 3 kW on-grid rooftop system': 'e.g. 6 kW rooftop system',
  // Price samples (lib/industries.js).
  'e.g. Starting ₹1.25 Cr*': 'e.g. From ₹450,000',
  'e.g. ₹999 per user / month': 'e.g. ₹29 per user / month',
  'e.g. ₹45,000 (EMI available)': 'e.g. ₹1,200 (instalments available)',
  'e.g. From ₹1,200 / month': 'e.g. From ₹90 / month',
  'e.g. From ₹25,000 / month': 'e.g. From ₹1,500 / month',
  'e.g. From ₹1,500 per session': 'e.g. From ₹80 per session',
  'e.g. ₹30,000 / month': 'e.g. ₹900 / month',
  'e.g. From ₹1,50,000': 'e.g. From ₹3,500',
  'e.g. ₹2,500 / month': 'e.g. ₹45 / month',
  'e.g. ₹24,999 per person': 'e.g. ₹1,499 per person',
  'e.g. Ex-showroom from ₹8.99 lakh': 'e.g. From ₹24,900',
  'e.g. From ₹4.5 lakh': 'e.g. From ₹12,000',
  'e.g. ₹3–4.5 lakh a year': 'e.g. ₹45,000–60,000 a year',
  'e.g. From ₹1.6 lakh after subsidy': 'e.g. From ₹7,500 installed',
  'e.g. ₹4,999': 'e.g. ₹99',
};

// The same, where the other languages can keep their words: they say “DND”, which English speakers elsewhere call “do not call”.
const ENGLISH_ABROAD = {
  DND: 'Do not call', 'On DND': 'Do not call', 'on DND': 'marked do not call', 'DND list': 'Do-not-call list', 'On the DND list': 'On the do-not-call list',
  'Mark DND': 'Mark do not call', 'Marked DND': 'Marked do not call', 'Remove DND': 'Allow calls again', 'No longer DND': 'Can be called again',
  'put on DND': 'marked do not call', 'taken off DND': 'allowed to be called again',
  'Take this number off DND? Only do this if they asked to hear from you.': 'Allow calls to this number again? Only do this if they asked to hear from you.',
  'Only admins can take a number off DND.': 'Only admins can take a number off do not call.',
  'Privacy and DND': 'Privacy and do not call',
  'India’s data law (DPDP Act 2023) and the Do Not Disturb rules. Settings for your whole company.': 'Consent, do-not-call numbers and how long data is kept. Settings for your whole company.',
  'DND scrub list': 'Do-not-call list',
  'Empty the DND list? Leads marked DND only because of the list will no longer be DND. Leads marked by hand stay DND.': 'Empty the do-not-call list? Leads marked only because of the list can be called again. Leads marked by hand stay marked.',
  'Leads with these numbers are marked DND now and whenever they arrive later. Your team sees a warning before calling or messaging them, and automatic messages to them are not sent.': 'Leads with these numbers are marked do not call, now and whenever they arrive later. Your team sees a warning before calling or messaging them, and automatic messages to them are not sent.',
  'This number is on Do Not Disturb (DND). Don’t call or message them to sell. Only contact them if they asked you to.': 'This number is marked do not call. Don’t call or message them to sell. Only contact them if they asked you to.',
  'Not sent: the number is on DND': 'Not sent: the number is marked do not call',
  'Changed a person’s consent or DND': 'Changed a person’s consent or do not call',
  'Changed the DND scrub list': 'Changed the do-not-call list',
};
// Which register to check before sales calls, by country.
const REGISTER = 'Telecom rules say businesses must not make sales calls to numbers on the national DND register (NCPR). Telecom providers and some telemarketing services can check a list against it for you; upload the DND numbers they give back here.';
const REGISTERS = {
  US: 'In the US, sales calls to numbers on the National Do Not Call Registry are not allowed without permission, and calls are allowed only from 8 am to 9 pm in their time. Get the numbers for your area codes from the registry’s website for businesses and upload them here.',
  GB: 'In the UK, sales calls to numbers on the TPS (or CTPS for companies) are not allowed without permission. A TPS checking service can check your list; upload the numbers you must not call here.',
  AU: 'In Australia, sales calls to numbers on the Do Not Call Register are not allowed without permission. Check your list on the register’s website for businesses and upload the numbers you must not call here.',
  XX: 'Many countries keep a register of numbers that must not get sales calls. Check your list against it and upload the numbers you must not call here.',
};
const softened = key => key.replace(/\bmarked DND\b/g, 'marked do not call').replace(/\bno longer DND\b/g, 'can be called again');

const made = new Map();
// dict: the language's own words ({} for English). rupeeKeys: every text with ₹ in it.
export function wordsAbroad(country, lang, dict, rupeeKeys, allKeys = []) {
  const id = country + lang;
  if (made.has(id)) return made.get(id);
  const { symbol, tax, taxId } = countryOf(country), changed = {};
  for (const key of rupeeKeys) changed[key] = dict[key] ?? key;
  for (const [key, next] of Object.entries(ABROAD)) changed[key] = dict[next] ?? next;
  if (lang === 'en') {
    for (const key of allKeys) if (/\b(marked|no longer) DND\b/.test(key)) changed[key] = softened(key);
    Object.assign(changed, ENGLISH_ABROAD);
  }
  changed[REGISTER] = lang === 'en' ? REGISTERS[country] : dict[REGISTERS[country]] ?? REGISTERS[country];
  const words = { ...dict };
  for (const [key, said] of Object.entries(changed)) words[key] = said.replaceAll('{tax}', dict[tax] ?? tax).replaceAll('{taxId}', dict[taxId] ?? taxId).replaceAll('₹', symbol);
  made.set(id, words);
  return words;
}
// Every new text, for the check of the translations.
export const abroadKeys = () => [...new Set([...Object.values(ABROAD), ...Object.values(REGISTERS)])];
