// Plans are defined in code so prices and limits live in one place.
// Prices are in rupees per user per month. `yearly` is the per-month price when paying for a year up front.

export const TRIAL_DAYS = 5;

// A 'month' plan lasts this many days. Yearly plans last a year.
export const PLAN_DAYS = 28;
export const periodText = period => (period === 'year' ? '1 year' : `${PLAN_DAYS} days`);

// A free plan with no end date is saved with this last day.
export const FOREVER = '2099-12-31';
export const isForever = ends => new Date(ends).getTime() >= Date.UTC(2099, 0, 1);

// Auto-pay: we email this many days before the money is taken at the latest. Banks allow auto-pay below ₹15,000 without a PIN.
export const AUTOPAY_NOTICE_DAYS = 2;
export const AUTOPAY_MAX_RUPEES = 14999;

// Discount: buying this many users or more takes this much off the whole bill.
export const BULK = { minSeats: 6, percent: 10 };

// Customers outside India pay per user for PLAN_DAYS days, in US dollars, or in their own money in the UK and Australia (ABROAD).
// Everyone up to user 6 pays the full price; every user after that gets the discount, so a 7th teammate adds $63.90.
export const BULK_ABROAD = { after: 6, percent: 10 };
const IN_DOLLARS = { sign: '$', name: 'US dollars', note: 'Prices in US dollars. Every plan starts with {TRIALDAYS} days free, no card needed.', calling: 51, team: 71, whatsapp: 701, instagram: 701, website: 1501 };
// By country code (lib/countries.js): the two plans and the starting prices of SERVICES. Keep in step with pricing.mjs in the website.
export const ABROAD = {
  US: IN_DOLLARS,
  XX: IN_DOLLARS,
  GB: { sign: '£', name: 'British pounds', note: 'Prices in British pounds. Every plan starts with {TRIALDAYS} days free, no card needed.', calling: 39, team: 55, whatsapp: 549, instagram: 549, website: 1149 },
  AU: { sign: 'A$', name: 'Australian dollars', note: 'Prices in Australian dollars. Every plan starts with {TRIALDAYS} days free, no card needed.', calling: 79, team: 109, whatsapp: 1099, instagram: 1099, website: 2299 },
};
export const pricesIn = country => ABROAD[country] ?? IN_DOLLARS;
// "$71", "£379.50", "A$2,299"
export const cash = (n, country) => pricesIn(country).sign + Number(n).toLocaleString('en-US', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Where quote requests go. Set NEXT_PUBLIC_SUPPORT_EMAIL before building to change it.
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'rohitsingh@taskauraglobal.com';

// Work our team does for customers. It is sold separately; no plan includes it, nor does the trial. `from` is the starting
// price in rupees (none = quoted) and ABROAD has the ones outside India, paid once, or every month when `monthly`. Keep in step with pricing.mjs in the website.
// Automation is then switched on per company: admin panel → Companies → the company.
export const SERVICES = [
  { id: 'whatsapp', icon: 'whatsapp', name: 'WhatsApp automation', from: 35000, blurb: 'Welcome messages, follow-ups and reminders that go out by themselves on WhatsApp.' },
  { id: 'instagram', icon: 'instagram', name: 'Instagram automation', from: 35000, blurb: 'Automatic replies on Instagram, with new enquiries sent into your CRM.' },
  { id: 'custom', icon: 'bolt', name: 'Any other automation', from: null, blurb: 'Email, SMS, tasks, alerts or something of your own. Tell us what you want and we’ll build it.' },
  { id: 'website', icon: 'globe', name: 'Website development', from: 41000, blurb: 'A website for your business that works on phones and brings enquiries into your CRM.' },
  { id: 'app', icon: 'mobile', name: 'App development', from: null, blurb: 'A mobile app for your customers or your team, planned and built with you.' },
  { id: 'software', icon: 'code', name: 'Software development', from: null, blurb: 'Your own software for the way your business works.' },
  { id: 'meta-ads', icon: 'meta', name: 'Meta ads', from: 21000, monthly: true, blurb: 'We run your Facebook and Instagram ads and send the leads into your CRM.' },
];
// Appointments with our expert (app/api/expert). We call to fix the exact time.
export const EXPERT_TIMES = ['Morning', 'Afternoon', 'Evening'];

// What customers read on every screen, message and email. The website keeps its own copy in pricing.mjs (planNames): change both.
export const PLAN_NAMES = { calling: 'Solitaire', team: 'Imperial', business: 'Premium' };

// `features`: the four lines on the card. `more`: [heading, icon, lines] for the "See all features" window. List only what works today.
export const PLANS = {
  calling: {
    id: 'calling',
    name: PLAN_NAMES.calling,
    tagline: 'For one person who makes calls.',
    price: 999,
    yearly: 799,
    perUser: false,
    maxSeats: 1,
    features: [
      'Tap-to-call queue using your own phone and SIM',
      'Import Excel, CSV, PDF, photos and contacts',
      'Lead scores, so you know who to call first',
      'Follow-up reminders on laptop and phone',
    ],
    more: [
      ['Calling', 'phone', [
        'Call from your laptop with Phone Link, or scan to dial',
        'Quick “How did it go?” after every call, with call time',
        'Brief before each call, and tidy notes after it',
        'Call-again reminder when nobody picks up',
        'Spoken reminders when a call is due',
        'Warning before you book two calls at the same time',
      ]],
      ['Leads', 'users', [
        'Paste thousands of leads at once',
        'Leads from your website form, Facebook, Instagram and Google ads',
        'Leads from IndiaMART and JustDial',
        'Duplicate numbers found and merged',
        'Tags, filters and changes to many leads at once',
        'Your own lead stages and fields',
        'Full call history on every lead',
        'Export to Excel any time',
      ]],
      ['Selling', 'card', [
        'Deals board with sales forecast',
        'Quotations, invoices and receipts',
        'Brochure links that show when the customer opened them',
        'Calendar for visits, demos and meetings',
        'Message templates for WhatsApp, email and SMS',
        'Customer page to see documents and ask for help',
        'EMI calculator',
      ]],
      ['Reports and safety', 'chart', [
        'Call, lead and sales reports',
        'The whole CRM in English and 9 Indian languages',
        'Two-step sign-in',
        'Connect other apps with Zapier, Make or our API',
      ]],
    ],
  },
  team: {
    id: 'team',
    name: PLAN_NAMES.team,
    tagline: 'For sales teams and their managers.',
    price: 1199,
    yearly: 999,
    perUser: true,
    minSeats: 2,
    maxSeats: 200,
    popular: true,
    features: [
      `Everything in ${PLAN_NAMES.calling}`,
      'Add callers, managers and admins',
      'Give leads to each caller, or share them automatically',
      'See who is calling right now',
    ],
    more: [
      ['Your people', 'users', [
        'Make teams, each with its own manager',
        'Callers see only their own leads',
        'Move all leads to someone else when a person leaves',
        'Give tasks to anyone in the team',
      ]],
      ['Sharing leads', 'share', [
        'New leads shared in turns (round-robin)',
        'Rules, such as “City is Pune goes to Amit”',
        'Give one lead source to one person',
      ]],
      ['For managers', 'chart', [
        'Every lead and call in one place',
        'Reports for each person',
        'Monthly sales targets',
        'Location check-in when someone reaches a visit',
        'Record of important changes and who made them',
      ]],
      ['Saving', 'tag', [`${BULK.percent}% off for ${BULK.minSeats} or more users`]],
    ],
  },
  // Not bought online: built and priced for each customer after a call with our expert.
  business: {
    id: 'business',
    name: PLAN_NAMES.business,
    tagline: 'What you need, we will create.',
    price: null,
    features: [
      `Everything in ${PLAN_NAMES.team}`,
      'Additional features made for your business',
      'Dialer inside the CRM, on laptop and phone',
      'One expert to plan it with you',
    ],
    more: [
      ['What we can build for you', 'bolt', [
        'Call recording and AI call summary in Hindi and English',
        'Your company number shown to every lead',
        'Direct connection to 99acres, MagicBricks and Housing',
        'WhatsApp, Instagram and other automations',
        'Connection to the other software you use',
      ]],
    ],
  },
};

export const PAID_PLANS = ['calling', 'team'];

// Price for a plan, number of users and billing period. Used by the pricing cards and by checkout.
export function quote(planId, seats, period) {
  const plan = PLANS[planId];
  if (!plan || !PAID_PLANS.includes(planId)) return null;
  const count = plan.perUser ? Math.round(Number(seats)) : 1;
  if (!Number.isFinite(count) || count < (plan.minSeats ?? 1) || count > plan.maxSeats) return null;
  if (period !== 'month' && period !== 'year') return null;
  const months = period === 'year' ? 12 : 1;
  const perMonth = period === 'year' ? plan.yearly : plan.price;
  const listRupees = perMonth * count * months;
  const discountPercent = plan.perUser && count >= BULK.minSeats ? BULK.percent : 0;
  const discountRupees = Math.round((listRupees * discountPercent) / 100);
  const rupees = listRupees - discountRupees;
  return { plan: planId, seats: count, period, perMonth, listRupees, discountPercent, discountRupees, rupees, paise: rupees * 100 };
}

// The same outside India, in their money. Not sold by our checkout yet: they ask, and we set up the payment with them.
export function quoteAbroad(planId, seats, country) {
  const plan = PLANS[planId];
  if (!plan || !PAID_PLANS.includes(planId)) return null;
  const count = plan.perUser ? Math.round(Number(seats)) : 1;
  if (!Number.isFinite(count) || count < (plan.minSeats ?? 1) || count > plan.maxSeats) return null;
  const more = plan.perUser ? Math.max(0, count - BULK_ABROAD.after) : 0; // teammates with the discount
  const each = pricesIn(country)[planId], cents = each * 100 * count, discount = Math.round((each * 100 * more * BULK_ABROAD.percent) / 100);
  return { plan: planId, seats: count, each, more, eachMore: (each * (100 - BULK_ABROAD.percent)) / 100, saved: discount / 100, total: (cents - discount) / 100 };
}

// Lines on the plans that are about India, as companies elsewhere read them (null: left out).
const LINES_ABROAD = {
  'Leads from IndiaMART and JustDial': null,
  'EMI calculator': null,
  'The whole CRM in English and 9 Indian languages': null,
  'Rules, such as “City is Pune goes to Amit”': 'Rules, such as “City is Austin goes to James”',
  [`${BULK.percent}% off for ${BULK.minSeats} or more users`]: `${BULK_ABROAD.percent}% off every user after the first ${BULK_ABROAD.after}`,
  'Call recording and AI call summary in Hindi and English': 'Call recording and AI call summary',
  'Direct connection to 99acres, MagicBricks and Housing': 'Direct connection to the websites that send you leads',
};
export const linesFor = (lines, abroad) => (abroad ? lines.map(l => (l in LINES_ABROAD ? LINES_ABROAD[l] : l)).filter(Boolean) : lines);

// What a company may do right now. `company` has plan, seats, planExpiresAt and automationsOn, and
// where it matters planFree (we gave it), trialStartedAt (null = the free trial hasn't begun) and graceUntil (an auto-pay payment is on its way).
export function accessFor(company) {
  const expires = new Date(company.planExpiresAt);
  const active = expires > new Date() || (company.graceUntil != null && new Date(company.graceUntil) > new Date());
  const plan = company.plan;
  const team = active && plan !== 'calling'; // the trial, Imperial and Premium
  return {
    plan,
    planName: plan === 'trial' ? 'Free trial' : PLANS[plan]?.name ?? plan,
    active,
    notStarted: plan === 'trial' && company.trialStartedAt === null,
    free: active && plan !== 'trial' && Boolean(company.planFree),
    forever: active && isForever(expires),
    expiresAt: expires.toISOString(),
    daysLeft: Math.max(0, Math.ceil((expires - Date.now()) / 864e5)),
    seats: plan === 'calling' ? 1 : company.seats,
    features: { calling: active, team, automation: active && Boolean(company.automationsOn) },
  };
}
