import { channelByToken } from '@/lib/channels';
import { receiveSms, smsStatus } from '@/lib/inbound';
import { twilioSignatureOk } from '@/lib/telephony';
import { tooMany } from '@/lib/tokens';

// Twilio calls this address when a lead replies by SMS (set on the number: "A message comes in"), and with ?kind=status to say
// whether an SMS of ours was delivered. Only deliveries signed with the account's auth token are accepted.
const answer = (status = 200) => new Response('<?xml version="1.0" encoding="UTF-8"?><Response/>', { status, headers: { 'content-type': 'text/xml' } }); // no automatic reply

export async function POST(request, { params }) {
  if (tooMany(request, 'hook-sms', 300)) return answer(429);
  const { token } = await params;
  const ch = await channelByToken('sms', token).catch(() => null);
  if (!ch || ch.settings.provider !== 'twilio') return answer(404);
  const raw = await request.text();
  if (raw.length > 100_000) return answer(413);
  const p = Object.fromEntries(new URLSearchParams(raw)), url = new URL(request.url);
  // Twilio signs the public address it called, which behind a proxy may differ from request.url.
  const publicUrl = process.env.APP_URL ? process.env.APP_URL.replace(/\/+$/, '') + url.pathname + url.search : url.href;
  if (!twilioSignatureOk(ch.secrets.smsToken, publicUrl, p, request.headers.get('x-twilio-signature'))) return answer(401);
  try { await (url.searchParams.get('kind') === 'status' ? smsStatus : receiveSms)(ch.companyId, p); }
  catch (e) { console.error('sms hook', e); return answer(500); }
  return answer();
}
