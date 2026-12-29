import 'server-only';
import { query } from './db';
import { seesAll, visibleIds } from './auth';
import { isId } from './sales';

export const MAX_SECONDS = 300, MAX_BYTES = 6 * 1024 * 1024;

// What the recording really is, from its first bytes: phones and browsers record WebM, MP4 or Ogg.
export function audioType(b) {
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (String.fromCharCode(...b.slice(4, 8)) === 'ftyp') return 'audio/mp4';
  if (String.fromCharCode(...b.slice(0, 4)) === 'OggS') return 'audio/ogg';
  return null;
}

// Notes about a lead: for whoever sees that lead. Notes without a lead: only for the person who said them.
const MINE = `v.company_id = $1 AND ((v.lead_id IS NULL AND v.user_id = $2) OR (v.lead_id IS NOT NULL AND ($3 OR l.assigned_to = ANY($4::uuid[]))))`;
const who = user => [user.companyId, user.id, seesAll(user), visibleIds(user)];

export async function listVoiceNotes(user, leadId = null) {
  const { rows } = await query(
    `SELECT v.id, v.seconds, v.created_at AS "createdAt", v.lead_id AS "leadId", l.name AS "leadName", u.name AS "by", (v.user_id = $2) AS mine
       FROM voice_notes v LEFT JOIN leads l ON l.id = v.lead_id LEFT JOIN users u ON u.id = v.user_id
      WHERE ${MINE} AND ($5::uuid IS NULL OR v.lead_id = $5::uuid) ORDER BY v.created_at DESC LIMIT 300`, [...who(user), leadId]);
  return rows.map(r => ({ ...r, canDelete: Boolean(r.mine || seesAll(user)) }));
}

export async function findVoiceNote(user, id, { data = false } = {}) {
  if (!isId(id)) return null;
  const { rows: [v] } = await query(
    `SELECT v.id, v.mime, v.size, v.user_id AS "userId", v.lead_id AS "leadId"${data ? ', v.data' : ''} FROM voice_notes v LEFT JOIN leads l ON l.id = v.lead_id WHERE ${MINE} AND v.id = $5`,
    [...who(user), id]);
  return v ?? null;
}
