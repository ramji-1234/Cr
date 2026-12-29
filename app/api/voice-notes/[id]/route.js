import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { seesAll } from '@/lib/auth';
import { findVoiceNote } from '@/lib/voice-notes';

// GET: the sound itself. Safari asks for it in parts (Range) and plays nothing without them.
export const GET = route(async ({ request, user, params }) => {
  const v = await findVoiceNote(user, params.id, { data: true });
  if (!v) return fail('Not found.', 404);
  const all = Buffer.from(v.data), size = all.length;
  const headers = { 'content-type': v.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; media-src 'self'" };
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '') ?? [];
  if (!a && !b) return new Response(all, { headers: { ...headers, 'content-length': String(size) } });
  const from = a ? Number(a) : Math.max(0, size - Number(b)), to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  return new Response(all.subarray(from, to + 1), { status: 206, headers: { ...headers, 'content-length': String(to - from + 1), 'content-range': `bytes ${from}-${to}/${size}` } });
});

// The person who said it, or an admin.
export const DELETE = route(async ({ user, params }) => {
  const v = await findVoiceNote(user, params.id);
  if (!v) return fail('Not found.', 404);
  if (v.userId !== user.id && !seesAll(user)) return fail('Only the person who recorded this, or an admin, can delete it.', 403);
  await query('DELETE FROM voice_notes WHERE id = $1 AND company_id = $2', [v.id, user.companyId]);
  return json({ ok: true });
});
