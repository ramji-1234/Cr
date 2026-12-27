import 'server-only';
import { transaction } from './db';
import { INDUSTRIES, fieldsFor, mapStages, setupOf } from './industries';
import { dealSetupOf } from './deals';

// One plan is for one type of business. Once a company has bought a plan (or we gave it one), its business type is fixed:
// a second kind of business needs its own company and its own plan. During the free trial they can still correct a wrong choice.
// Only the admin panel can change it later. c: the companies table in the query around it.
export const INDUSTRY_LOCKED = `(c.industry IS NOT NULL AND (c.plan <> 'trial' OR EXISTS (SELECT 1 FROM payments paid WHERE paid.company_id = c.id AND paid.status = 'paid')
  OR EXISTS (SELECT 1 FROM mandates auto WHERE auto.company_id = c.id AND auto.status = 'active')))`;

// What a company's setup becomes when it switches to another industry. take: { stages, fields } from the new industry's template.
export function switched(current, industry, take = {}, country = 'IN') {
  const t = INDUSTRIES[industry];
  return {
    industry,
    stages: take.stages ? t.stages : current.stages,
    statusMap: take.stages ? mapStages(current.stages, t.stages) : null, // leads move to the stage of the same type
    fields: take.fields ? [...current.fields, ...fieldsFor(industry, country).filter(f => !current.fields.some(x => x.label.toLowerCase() === f.label.toLowerCase()))].slice(0, 25) : current.fields,
  };
}

// Saves a company's industry, stages and fields, and carries its leads along. company: { companyId, industry, stages, fields, dealStages, lostReasons }.
// statusMap: { old stage: new stage }. fieldRenames: [[old label, new label]]. byUs: from the admin panel, so the lock doesn't count.
// Returns { moved } or { locked: true }.
export function saveSetup(company, { industry, stages, fields, statusMap = null, fieldRenames = [], byUs = false }) {
  const id = company.companyId;
  return transaction(async q => {
    const { rows: [now] } = await q(`SELECT c.industry, ${INDUSTRY_LOCKED} AS locked FROM companies c WHERE c.id = $1 FOR UPDATE OF c`, [id]);
    const changes = industry !== setupOf(now).industry;
    if (changes && now.locked && !byUs) return { locked: true };
    await q('UPDATE companies SET industry = $2, stages = $3::jsonb, fields = $4::jsonb WHERE id = $1', [id, industry, JSON.stringify(stages), JSON.stringify(fields)]);
    // Deal stages that came from the old industry stay as they are, so open deals keep their stage.
    if (changes) {
      const deals = dealSetupOf(company);
      await q(`UPDATE companies SET deal_stages = COALESCE(deal_stages, $2::jsonb), lost_reasons = COALESCE(lost_reasons, $3::jsonb) WHERE id = $1`,
        [id, JSON.stringify(deals.stages), JSON.stringify(deals.reasons)]);
    }
    let moved = 0;
    const pairs = Object.entries(statusMap ?? {}).filter(([a, b]) => a !== b);
    if (pairs.length) {
      const args = [id, pairs.map(p => p[0]), pairs.map(p => p[1])];
      // One statement each, so swapping two names (A↔B) works.
      const r = await q(`UPDATE leads l SET status = m.new, updated_at = now() FROM unnest($2::text[], $3::text[]) AS m(old, new)
                          WHERE l.company_id = $1 AND l.status = m.old`, args);
      await q(`UPDATE call_logs c SET status = m.new FROM unnest($2::text[], $3::text[]) AS m(old, new)
                WHERE c.company_id = $1 AND c.status = m.old`, args);
      moved = r.rowCount ?? 0;
    }
    for (const [was, to] of fieldRenames) {
      await q(`UPDATE leads SET details = (details - $2) || jsonb_build_object($3::text, details -> $2)
                WHERE company_id = $1 AND details ? $2 AND NOT details ? $3`, [id, was, to]);
    }
    return { moved };
  });
}
