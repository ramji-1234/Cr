import { query } from '@/lib/db';
import { INDUSTRIES, cleanFields, cleanStages, newStage, setupOf } from '@/lib/industries';
import { route, json, fail, readBody } from '@/lib/api';
import { saveSetup, switched } from '@/lib/company-setup';
import { audit } from '@/lib/audit';

// GET: how many leads sit in each stage (so the editor can warn before a stage is removed).
export const GET = route(async ({ user }) => {
  const { rows } = await query('SELECT status, count(*)::int AS n FROM leads WHERE company_id = $1 GROUP BY status', [user.companyId]);
  return json({ setup: setupOf(user), counts: Object.fromEntries(rows.map(r => [r.status, r.n])) });
}, { anyPlan: true });

// PATCH, owners and admins:
//   { industry, template: { stages: bool, fields: bool } }  switch industry (only before a plan is bought); optionally take its stages
//                                                           (leads move to the stage of the same type) and add its fields
//   { stages: [{ name, type, color, was? }], moves?: { removedStage: newStage } }   edit stages; renames carry leads along
//   { fields: [{ label, type, options?, was? }] }            edit fields; renames carry saved values along
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request);
  const current = setupOf(user);
  let industry = current.industry, stages = current.stages, fields = current.fields;
  let statusMap = null;     // old stage name -> new stage name, for every old stage that changes
  let fieldRenames = [];    // [old label, new label]

  if (body?.industry !== undefined) {
    if (!Object.hasOwn(INDUSTRIES, body.industry)) return fail('Choose an industry.');
    ({ industry, stages, fields, statusMap } = switched(current, body.industry, body.template, user.country));
  }

  if (body?.stages !== undefined) {
    const checked = cleanStages(body.stages);
    if (checked.error) return fail(checked.error);
    const oldNames = current.stages.map(x => x.name);
    statusMap = {};
    body.stages.forEach((raw, i) => {
      const was = typeof raw?.was === 'string' && oldNames.includes(raw.was) ? raw.was : null;
      if (was && was !== checked.stages[i].name) statusMap[was] = checked.stages[i].name;
    });
    const kept = new Set(body.stages.map(x => x?.was).filter(Boolean));
    const newNames = checked.stages.map(x => x.name);
    for (const old of oldNames) {
      if (kept.has(old) || newNames.includes(old)) continue;
      const target = body.moves?.[old];
      statusMap[old] = newNames.includes(target) ? target : newStage(checked.stages);
    }
    stages = checked.stages;
  }

  if (body?.fields !== undefined) {
    const checked = cleanFields(body.fields);
    if (checked.error) return fail(checked.error);
    const oldLabels = current.fields.map(f => f.label);
    fieldRenames = body.fields.map((raw, i) => [raw?.was, checked.fields[i].label])
      .filter(([was, now]) => typeof was === 'string' && oldLabels.includes(was) && was !== now);
    fields = checked.fields;
  }

  const saved = await saveSetup(user, { industry, stages, fields, statusMap, fieldRenames });
  if (saved.locked) return fail(`Your plan is for ${current.label} only, so the business type can’t be changed. Another kind of business needs its own account and plan.`, 403);
  if (industry !== current.industry) audit(user, 'settings.change', `Business type: ${current.label} to ${INDUSTRIES[industry].label}`);
  return json({ setup: setupOf({ industry, stages, fields }), moved: saved.moved });
}, { auth: 'admin', anyPlan: true });
