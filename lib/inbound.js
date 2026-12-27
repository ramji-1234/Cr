import 'server-only';
import { query } from './db';
import { phoneKey } from './api';
import { companyContext, pickAssignee } from './assign';
import { newStage, setupOf } from './industries';
import { fireAutomations, stopOnReply } from './automations';
import { fireWebhooks, leadPayload } from './webhooks';
import { pushLater } from './push';
import { optOut } from './messaging';

const STATUS = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed' };

function textOf(m) {
  if (m.type === 'text') return m.text?.body ?? '';
  if (m.type === 'button') return m.button?.text ?? '';
  if (m.type === 'interactive') return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '';
  if (m.type === 'location') return `[Location] ${m.location?.name ?? ''} ${m.location?.latitude ?? ''},${m.location?.longitude ?? ''}`.trim();
  const caption = m[m.type]?.caption;
  return `[${m.type ?? 'message'}]${caption ? ' ' + caption : ''}`;
}

// The lead with this number, or a new one (a stranger messaged the business number).
async function leadFor(companyId, phone, profileName, by = 'WhatsApp') {
  const key = phoneKey(phone);
  const { rows: [found] } = await query('SELECT id FROM leads WHERE company_id = $1 AND (phone_key = $2 OR $2 = ANY(alt_keys)) LIMIT 1', [companyId, key]);
  if (found) return { id: found.id, created: false };
  const ctx = await companyContext(companyId);
  if (!ctx) return null;
  const draft = { name: profileName || `${by} enquiry`, source: by, details: {} };
  const owner = await pickAssignee(ctx, draft);
  const { rows: [made] } = await query(
    `INSERT INTO leads (company_id, assigned_to, name, phone, phone_key, status, source, details, tags, next_call_at, callback_pushed_for)
     VALUES ($1, $2, $3, $4, $5, $6, $7, '{}'::jsonb, '[]'::jsonb, now(), now())
     ON CONFLICT (company_id, phone_key) DO UPDATE SET updated_at = leads.updated_at
     RETURNING id, name, phone, email, status, source, tags, details, created_at AS "createdAt", (SELECT name FROM users WHERE id = $2) AS "assignedName"`,
    [companyId, owner, draft.name.slice(0, 160), '+' + String(phone).replace(/\D/g, ''), key, newStage(setupOf(ctx).stages), by]);
  fireWebhooks(companyId, 'lead.created', { ...leadPayload(made), via: by });
  fireAutomations(companyId, 'lead_created', { leadId: made.id });
  if (owner) pushLater([owner], { title: by === 'SMS' ? 'New lead by SMS' : 'New lead on WhatsApp', body: made.name, url: `/?lead=${made.id}`, tag: 'l' + made.id });
  return { id: made.id, created: true };
}

// One reply from a lead: kept on their timeline, drips stop, and STOP withdraws consent.
async function received(companyId, { by, from, id, text: full, name }) {
  const channel = by.toLowerCase(), providerId = String(id).slice(0, 200), text = full.slice(0, 4000);
  const { rows: seen } = await query('SELECT 1 FROM messages WHERE company_id = $1 AND provider_id = $2', [companyId, providerId]);
  if (seen.length) return; // the same message is sometimes delivered twice
  const lead = await leadFor(companyId, from, name, by);
  if (!lead) return;
  await query(
    `INSERT INTO messages (company_id, lead_id, channel, direction, body, to_address, status, provider_id) VALUES ($1, $2, $3, 'in', $4, $5, 'received', $6)`,
    [companyId, lead.id, channel, text, from, providerId]);
  // Only a WhatsApp reply opens the 24 hours in which a typed WhatsApp may be sent.
  await query(`UPDATE leads SET ${by === 'WhatsApp' ? 'last_reply_at = now(), ' : ''}updated_at = now() WHERE id = $1 AND company_id = $2`, [lead.id, companyId]);
  await stopOnReply(lead.id);
  // "STOP" (or "unsubscribe") on its own. By SMS, Twilio also treats these as STOP: cancel, end, quit.
  if (/^\s*(stop|stop ?all|unsubscribe|opt ?out|band karo|mat bhejo)\s*[.!]?\s*$/i.test(text) || (by === 'SMS' && /^\s*(cancel|end|quit|revoke)\s*[.!]?\s*$/i.test(text))) await optOut(companyId, lead.id, by);
  fireWebhooks(companyId, 'message.received', { leadId: lead.id, channel, from, body: text, newLead: lead.created });
  fireAutomations(companyId, 'replied', { leadId: lead.id });
}

// From Twilio: an SMS from a lead, and whether one of ours arrived.
export async function receiveSms(companyId, p) {
  if (!p.From || !p.MessageSid || !/^\+\d{8,15}$/.test(p.From)) return; // short codes and names are not leads
  await received(companyId, { by: 'SMS', from: p.From, id: p.MessageSid, text: p.Body || '[message]' });
}
export async function smsStatus(companyId, p) {
  const status = { delivered: 'delivered', undelivered: 'failed', failed: 'failed' }[p.MessageStatus];
  if (!status || !p.MessageSid) return;
  await query(`UPDATE messages SET status = $3, error = $4 WHERE company_id = $1 AND provider_id = $2 AND direction = 'out'`,
    [companyId, String(p.MessageSid).slice(0, 200), status, status === 'failed' ? `Not delivered${p.ErrorCode ? ` (Twilio error ${String(p.ErrorCode).slice(0, 10)})` : ''}` : null]);
}

// One delivery from Meta: replies from leads, and delivery/read updates for what we sent.
export async function receiveWhatsApp(companyId, body) {
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      for (const s of v.statuses ?? []) {
        if (!s?.id || !STATUS[s.status]) continue;
        await query(`UPDATE messages SET status = $3, error = $4 WHERE company_id = $1 AND provider_id = $2 AND direction = 'out'
                       AND NOT (status = 'read' AND $3 <> 'failed')`,
          [companyId, String(s.id).slice(0, 200), STATUS[s.status], s.errors?.[0]?.title ?? s.errors?.[0]?.message ?? null]);
      }
      const names = Object.fromEntries((v.contacts ?? []).map(c => [c.wa_id, c.profile?.name]));
      for (const m of (v.messages ?? []).slice(0, 50)) {
        if (!m?.from || !m.id) continue;
        await received(companyId, { by: 'WhatsApp', from: m.from, id: m.id, text: textOf(m), name: names[m.from] });
      }
    }
  }
}
