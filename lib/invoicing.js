import { COUNTRIES, countryOf, hereCode } from './countries';

// Quotes, invoices, payments and after-sale lists, shared by the server and the browser,
// so the totals people see while typing are exactly what gets saved.

// GST state codes (place of supply).
export const GST_STATES = [
  ['01', 'Jammu & Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'],
  ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'],
  ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'],
  ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'], ['26', 'Dadra & Nagar Haveli and Daman & Diu'],
  ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'],
  ['35', 'Andaman & Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other territory'],
];
export const stateName = code => GST_STATES.find(([c]) => c === code)?.[1] ?? '';
export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
// A GSTIN: 2-digit state, PAN, entity number, Z, check character. Its first two digits are the state.
export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const PAYMENT_MODES = [...new Set(Object.values(COUNTRIES).flatMap(c => c.modes))]; // what the server accepts; screens offer the country's own
export const FILE_KINDS = ['KYC', 'Agreement', 'Payment proof', 'Photo', 'Other'];
export const TICKET_STATUS = [['open', 'Open~status'], ['in_progress', 'In progress'], ['waiting', 'Waiting on customer'], ['closed', 'Closed']];
export const TICKET_PRIORITY = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['urgent', 'Urgent']];
export const QUOTE_STATUS = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected' };
export const INVOICE_STATUS = { draft: 'Draft', issued: 'Issued', cancelled: 'Cancelled' };

// A starting onboarding checklist for a won deal, by industry.
export const CHECKLISTS = {
  real_estate: ['Booking form signed', 'KYC collected (PAN, Aadhaar, photos)', 'Booking amount received', 'Agreement for sale signed', 'Home loan sanctioned', 'Agreement registered', 'Possession handed over'],
  saas: ['Kick-off call done', 'Account created', 'Data imported', 'Team trained', 'First invoice paid', 'Check-in after 30 days'],
  education: ['Application form complete', 'Documents verified', 'Fee paid', 'Enrolment confirmed', 'Welcome kit sent'],
  insurance: ['Proposal form signed', 'KYC collected', 'Medical done (if needed)', 'Premium received', 'Policy issued', 'Policy copy delivered'],
  finance: ['Application logged', 'Documents collected', 'Sanction letter issued', 'Agreement signed', 'Amount disbursed'],
  agency: ['Agreement signed', 'Advance received', 'Kick-off call done', 'Work started', 'First report sent', 'Feedback taken'],
  healthcare: ['Consent form signed', 'ID and medical history collected', 'Advance paid', 'Treatment scheduled', 'Follow-up visit booked', 'Feedback taken'],
  social_media: ['Contract signed', 'Advance received', 'Brand kit and logins received', 'Content calendar approved', 'First posts live', 'Monthly report sent'],
  tech_agency: ['Contract / scope signed', 'Advance received', 'Kick-off meeting done', 'Design approved', 'Development done', 'Go-live', 'Final payment received'],
  fitness: ['Form and ID collected', 'Fees paid', 'Fitness assessment done', 'Trainer assigned', 'Welcome kit given', '30-day check-in'],
  travel: ['Advance received', 'Traveller documents collected', 'Flights booked', 'Hotels confirmed', 'Vouchers and itinerary sent', 'Full payment received', 'Feedback after the trip'],
  automobile: ['Booking amount received', 'KYC collected', 'Finance approved', 'Insurance done', 'Registration done', 'Vehicle delivered', 'First service reminder set'],
  interiors: ['Agreement signed', 'Advance received', 'Final design approved', 'Material ordered', 'Work started', 'Handover done', 'Final payment received'],
  recruitment: ['Offer letter received', 'Documents verified', 'Candidate joined', '30-day check', 'Invoice raised to employer', 'Payment received'],
  solar: ['Advance received', 'Subsidy documents collected', 'Net-meter application filed', 'Installation done', 'Net meter installed', 'Subsidy received', 'Final payment received'],
  other: ['Order confirmed', 'Payment received', 'Delivered / started', 'Customer trained', 'Feedback taken'],
};
// The GST rate a new quote line starts with (it can be changed on each line). Healthcare services are mostly exempt.
export const DEFAULT_GST = { real_estate: 5, healthcare: 0 };
export const checklistFor = industry => CHECKLISTS[industry] ?? CHECKLISTS.other;

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

// Lines and totals. intra = same state as the company: CGST + SGST; otherwise IGST.
// cents: outside India the total keeps its cents; in India it is rounded to the rupee.
export function computeTotals(items, { intra = true, cents = false } = {}) {
  const lines = (items ?? []).map(it => {
    const qty = Number(it.qty) || 0, rate = Number(it.rate) || 0, discount = Math.min(100, Math.max(0, Number(it.discount) || 0)), gst = Number(it.gst) || 0;
    const gross = r2(qty * rate);
    const off = r2(gross * discount / 100);
    const taxable = r2(gross - off);
    const tax = r2(taxable * gst / 100);
    return { ...it, gross, off, taxable, tax, cgst: intra ? r2(tax / 2) : 0, sgst: intra ? r2(tax / 2) : 0, igst: intra ? 0 : tax, amount: r2(taxable + tax) };
  });
  const sum = k => r2(lines.reduce((a, l) => a + l[k], 0));
  const exact = r2(sum('taxable') + sum('tax'));
  const total = cents ? exact : Math.round(exact);
  // GST summary by rate, as invoices show it.
  const byRate = {};
  for (const l of lines) {
    const k = String(Number(l.gst) || 0);
    byRate[k] ??= { rate: Number(k), taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    for (const f of ['taxable', 'cgst', 'sgst', 'igst']) byRate[k][f] = r2(byRate[k][f] + l[f]);
  }
  return { lines, gross: sum('gross'), discount: sum('off'), taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'),
    tax: sum('tax'), roundOff: r2(total - exact), total, intra, byRate: Object.values(byRate).sort((a, b) => a.rate - b.rate) };
}

// 1,25,50,000 → "One Crore Twenty-Five Lakh Fifty Thousand Rupees Only"
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function below100(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''); }
function below1000(n) { return n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + below100(n % 100) : '') : below100(n); }
// In Hindi, Marathi and Gujarati every number up to 99 has its own word. The other languages get English.
const NUMBER_WORDS = {
  hi: { crore: 'करोड़', lakh: 'लाख', thousand: 'हज़ार', hundred: n => HI_MR_GU.hi[n] + ' सौ', end: 'रुपये मात्र' },
  mr: { crore: 'कोटी', lakh: 'लाख', thousand: 'हजार', hundred: (n, alone) => (n === 1 && alone ? 'शंभर' : HI_MR_GU.mr[n] + 'शे'), end: 'रुपये फक्त' },
  gu: { crore: 'કરોડ', lakh: 'લાખ', thousand: 'હજાર', hundred: n => (n === 2 ? 'બસો' : HI_MR_GU.gu[n] + 'સો'), end: 'રૂપિયા પૂરા' },
};
const HI_MR_GU = {
  hi: ('शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस '
  + 'तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास '
  + 'पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर '
  + 'सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी '
  + 'नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' '),
  mr: ('शून्य एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस '
    + 'तीस एकतीस बत्तीस तेहतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस चाळीस एकेचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस पंचेचाळीस सेहेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास '
    + 'पन्नास एक्कावन्न बावन्न त्रेपन्न चोपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ साठ एकसष्ट बासष्ट त्रेसष्ट चौसष्ट पासष्ट सहासष्ट सदुसष्ट अडुसष्ट एकोणसत्तर '
    + 'सत्तर एकाहत्तर बाहत्तर त्र्याहत्तर चौऱ्याहत्तर पंच्याहत्तर शहात्तर सत्त्याहत्तर अठ्ठ्याहत्तर एकोणऐंशी ऐंशी एक्याऐंशी ब्याऐंशी त्र्याऐंशी चौऱ्याऐंशी पंच्याऐंशी शहाऐंशी सत्त्याऐंशी अठ्ठ्याऐंशी एकोणनव्वद '
    + 'नव्वद एक्याण्णव ब्याण्णव त्र्याण्णव चौऱ्याण्णव पंच्याण्णव शहाण्णव सत्त्याण्णव अठ्ठ्याण्णव नव्व्याण्णव').split(' '),
  gu: ('શૂન્ય એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ એકવીસ બાવીસ તેવીસ ચોવીસ પચ્ચીસ છવ્વીસ સત્તાવીસ અઠ્ઠાવીસ ઓગણત્રીસ '
    + 'ત્રીસ એકત્રીસ બત્રીસ તેત્રીસ ચોત્રીસ પાંત્રીસ છત્રીસ સાડત્રીસ આડત્રીસ ઓગણચાલીસ ચાલીસ એકતાલીસ બેતાલીસ ત્રેતાલીસ ચુંમાલીસ પિસ્તાલીસ છેતાલીસ સુડતાલીસ અડતાલીસ ઓગણપચાસ '
    + 'પચાસ એકાવન બાવન ત્રેપન ચોપન પંચાવન છપ્પન સત્તાવન અઠ્ઠાવન ઓગણસાઠ સાઠ એકસઠ બાસઠ ત્રેસઠ ચોસઠ પાંસઠ છાસઠ સડસઠ અડસઠ ઓગણોસિત્તેર '
    + 'સિત્તેર એકોતેર બોતેર તોતેર ચુંમોતેર પંચોતેર છોતેર સિત્યોતેર ઇઠ્યોતેર ઓગણએંસી એંસી એક્યાસી બ્યાસી ત્ર્યાસી ચોર્યાસી પંચાસી છ્યાસી સત્યાસી ઇઠ્યાસી નેવ્યાસી '
    + 'નેવું એકાણું બાણું ત્રાણું ચોરાણું પંચાણું છન્નું સત્તાણું અઠ્ઠાણું નવ્વાણું').split(' '),
};
function indianWords(n, lang) {
  const w = NUMBER_WORDS[lang], ones = HI_MR_GU[lang], out = [];
  for (const [size, word] of [[1e7, w.crore], [1e5, w.lakh], [1e3, w.thousand]]) {
    const count = Math.floor(n / size); n %= size;
    if (count) out.push(count > 99 ? indianWords(count, lang) : ones[count], word);
  }
  const rest = n % 100;
  if (n >= 100) out.push(w.hundred(Math.floor(n / 100), !rest));
  if (rest) out.push(ones[rest]);
  return out.join(' ');
}
// lang: 'hi', 'mr' or 'gu'; anything else is English.
export function amountInWords(amount, lang) {
  if (NUMBER_WORDS[lang]) return (indianWords(Math.round(Math.abs(Number(amount) || 0)), lang) || HI_MR_GU[lang][0]) + ' ' + NUMBER_WORDS[lang].end;
  let n = Math.round(Math.abs(Number(amount) || 0));
  if (!n) return 'Zero Rupees Only';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push((crore >= 1000 ? amountInWords(crore).replace(' Rupees Only', '') : below1000(crore)) + ' Crore');
  if (lakh) parts.push(below100(lakh) + ' Lakh');
  if (thousand) parts.push(below100(thousand) + ' Thousand');
  if (n) parts.push(below1000(n));
  return parts.join(' ') + ' Rupees Only';
}

// Financial year of a date (April to March): 2026-12-14 → "2026-27".
export function financialYear(iso) {
  const [y, m] = iso.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

// "₹1,25,000.00", or "$1,250.00" for a company elsewhere. On the server give the company's country.
export const inr = (n, country = hereCode()) => countryOf(country).symbol + (Number(n) || 0).toLocaleString(countryOf(country).locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
