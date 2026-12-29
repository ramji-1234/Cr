import { finishSignIn } from '@/lib/devices';
import { createGuest } from '@/lib/guest';
import { currentUser } from '@/lib/auth';
import { isCountry } from '@/lib/countries';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { route, json, fail, readBody } from '@/lib/api';

// POST { industry?, language?, country?, zone? }: “Continue without login”.
export const POST = route(async ({ request }) => {
  if (await currentUser()) return json({ ok: true }); // still looking around, or signed in already
  if (limited('guest-ip:' + clientIp(request), 6, 60)) return fail('Too many tries from here. Please create a free account.', 429);
  const body = await readBody(request) ?? {};
  const user = await createGuest({ industry: body.industry, language: body.language, country: isCountry(body.country) ? body.country : 'IN', zone: body.zone });
  if (!user) return fail('Many people are trying TAG CRM right now. Please create a free account.', 503);
  const done = await finishSignIn(user, request);
  return done?.ok ? json({ ok: true }, 201) : fail('Something went wrong. Please try again.', 500);
}, { auth: 'none' });
