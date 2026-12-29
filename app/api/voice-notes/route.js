import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { findLead } from '@/lib/leads';
import { MAX_BYTES, MAX_SECONDS, audioType, listVoiceNotes } from '@/lib/voice-notes';

const TOTAL = 500 * 1024 * 1024; // for one company

// GET ?lead=id: the voice notes of a lead. Without it: everything this person may hear, newest first.
export const GET = route(async ({ request, user }) => {
  const id = new URL(request.url).searchParams.get('lead');
  if (!id) return json({ notes: await listVoiceNotes(user) });
  const lead = await findLead(user, id);
  return lead ? json({ notes: await listVoiceNotes(user, lead.id) }) : fail('Lead not found.', 404);
});

// POST multipart { file, seconds, leadId? }: keeps a recording made in the browser, up to 5 minutes.
export const POST = route(async ({ request, user }) => {
  let form;
  try { form = await request.formData(); } catch { return fail('The upload did not arrive. Please try again.'); }
  const file = form.get('file'), leadId = form.get('leadId');
  if (!file || typeof file === 'string' || !file.size) return fail('Nothing was recorded. Please try again.');
  if (file.size > MAX_BYTES) return fail('This recording is too long. The limit is 5 minutes.');
  const lead = leadId ? await findLead(user, leadId) : null;
  if (leadId && !lead) return fail('Lead not found.', 404);
  const bytes = new Uint8Array(await file.arrayBuffer()), mime = audioType(bytes);
  if (!mime) return fail('This recording can’t be saved. Please try again.');
  const { rows: [used] } = await query('SELECT count(*)::int AS n, COALESCE(sum(size), 0)::bigint AS bytes FROM voice_notes WHERE company_id = $1', [user.companyId]);
  if (Number(used.bytes) + bytes.length > TOTAL || (user.guest && used.n >= 10)) return fail('There is no room for more voice notes. Delete some old ones first.');
  const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.round(Number(form.get('seconds')) || 1)));
  const { rows: [v] } = await query('INSERT INTO voice_notes (company_id, lead_id, user_id, mime, size, seconds, data) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [user.companyId, lead?.id ?? null, user.id, mime, bytes.length, seconds, bytes]);
  return json({ id: v.id }, 201);
}, { requires: 'active', upload: true });
