'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../components/icons';
import { Modal, api, useLang, useToast, useT } from '../../components/ui';
import { SUPPORT_EMAIL } from '@/lib/plans';
import { FIELD_TYPES, INDUSTRIES, STAGE_COLORS, STAGE_TYPES, TYPE_COLORS, mapStages, setupOf } from '@/lib/industries';

// Owners and admins shape the CRM to their business: industry, stages and lead fields.
export default function Pipeline({ user }) {
  const [data, setData] = useState(null);
  const load = () => api('/api/company/setup').then(setData).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!data) return null;
  return (
    <>
      {user.industryLocked ? <LockedIndustry setup={data.setup} /> : <Industry setup={data.setup} counts={data.counts} onSaved={load} />}
      <Stages setup={data.setup} counts={data.counts} onSaved={load} />
      <Fields setup={data.setup} onSaved={load} />
      <DealPipeline />
    </>
  );
}

function Card({ icon, title, hint, children, actions }) {
  return (
    <section className="card settings-card wide-card">
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div className="grow"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>{actions}</div>
      <div className="card-pad stack">{children}</div>
    </section>
  );
}

function useSave(onSaved) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function save(body, message) {
    setBusy(true);
    try {
      const r = await api('/api/company/setup', { method: 'PATCH', body });
      toast(message + (r.moved ? ` · ${t(r.moved === 1 ? '{moved} lead moved' : '{moved} leads moved', { moved: r.moved })}` : ''));
      await onSaved(); router.refresh();
      setBusy(false);
      return true;
    } catch (e) { toast(e.message, true); setBusy(false); return false; }
  }
  return [busy, save];
}

// After a plan is bought, the business type is fixed: one plan is for one type of business.
function LockedIndustry({ setup }) {
  const t = useT();
  const item = INDUSTRIES[setup.industry];
  return (
    <Card icon="target" title={t('Your industry')} hint={t('Your plan is for {business} only.', { business: t(item.label) })}>
      <div className="industry-grid"><div className="industry on"><Icon name={item.icon} /><span><strong>{t(item.label)}</strong><small>{t(item.blurb)}</small></span><span className="pill ok"><Icon name="lock" size={12} /> {t('Locked')}</span></div></div>
      <p className="hint">{t.rich('Each plan is for one type of business. For another business, create a new company account with a different email and choose a plan there. Chose the wrong type by mistake? Write to {email}.', { email: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> })}</p>
    </Card>
  );
}

function Industry({ setup, counts, onSaved }) {
  const t = useT();
  const lang = useLang();
  const [pick, setPick] = useState(null);
  const [busy, save] = useSave(onSaved);
  const [takeStages, setTakeStages] = useState(true);
  const [takeFields, setTakeFields] = useState(true);
  const target = pick && INDUSTRIES[pick];
  const plan = target ? mapStages(setup.stages, target.stages) : {};
  const moves = Object.entries(plan).filter(([a, b]) => a !== b && counts[a]);

  return (
    <Card icon="target" title={t('Your industry')} hint={t('Sets the wording across the CRM, and gives you ready-made stages and fields. When you buy a plan, it is locked to this type.')}>
      <div className="industry-grid">
        {Object.entries(INDUSTRIES).map(([id, item]) => (
          <button key={id} type="button" className={'industry' + (setup.industry === id ? ' on' : '')} onClick={() => setup.industry !== id && setPick(id)}>
            <Icon name={item.icon} />
            <span><strong>{t(item.label)}</strong><small>{t(item.blurb)}</small></span>
            {setup.industry === id && <span className="pill ok">{t('Current')}</span>}
          </button>
        ))}
      </div>
      {target && (
        <Modal title={t('Switch to {label}?', { label: t(target.label) })} onClose={() => setPick(null)} wide>
          <p style={{ marginTop: 0 }}>{t.rich('The CRM will say {meeting} for meetings and {catalog} for what you sell.', { meeting: <b>{t(target.terms.meeting)}</b>, catalog: <b>{t(target.terms.catalog)}</b> })}</p>
          <label className="toggle"><input type="checkbox" checked={takeStages} onChange={e => setTakeStages(e.target.checked)} /> {t('Use the {label} stages:', { label: lang === 'en' ? target.label.toLowerCase() : t(target.label) })} {target.stages.map(x => t(x.name)).join(', ')}</label>
          {takeStages && moves.length > 0 && (
            <div className="move-list">
              <span className="hint">{t('Leads will move like this:')}</span>
              {moves.map(([a, b]) => <div key={a}><b>{t(a)}</b> ({counts[a]}) <Icon name="arrow" size={12} /> <b>{t(b)}</b></div>)}
            </div>
          )}
          <label className="toggle" style={{ marginTop: 10 }}><input type="checkbox" checked={takeFields} onChange={e => setTakeFields(e.target.checked)} /> {t('Add its fields:')} {target.fields.map(f => t(f.label)).join(', ')} <span className="hint">{t('(your current fields stay)')}</span></label>
          <div className="row">
            <button className="btn" onClick={() => setPick(null)}>{t('Cancel')}</button>
            <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await save({ industry: pick, template: { stages: takeStages, fields: takeFields } }, t('Switched to {label}', { label: t(target.label) }))) setPick(null); }}>{t('Switch')}</button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// Same fields in a fixed key order (the database may store keys in another order).
const sameFields = (a, b) => JSON.stringify(a.map(f => [f.label, f.type, f.options ?? []])) === JSON.stringify(b.map(f => [f.label, f.type, f.options ?? []]));
const sameStages = (a, b) => JSON.stringify(a.map(x => [x.name, x.type, x.color])) === JSON.stringify(b.map(x => [x.name, x.type, x.color]));
const move = (list, i, d) => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return n; [n[i], n[j]] = [n[j], n[i]]; return n; };

function Stages({ setup, counts, onSaved }) {
  const t = useT();
  const fresh = () => setup.stages.map(x => ({ ...x, was: x.name, key: x.name }));
  const [rows, setRows] = useState(fresh);
  const [busy, save] = useSave(onSaved);
  const [confirm, setConfirm] = useState(null);
  useEffect(() => { setRows(fresh()); }, [setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i, patch) => setRows(r => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const changed = !sameStages(rows, setup.stages);
  const removed = setup.stages.filter(s => !rows.some(r => r.was === s.name) && counts[s.name]);

  function add() {
    if (rows.length >= 15) return;
    setRows(r => [...r, { name: '', type: 'positive', color: STAGE_COLORS[r.length % STAGE_COLORS.length], key: 'n' + Date.now() }]);
  }
  async function submit(moves = {}) {
    const ok = await save({ stages: rows.map(({ name, type, color, was }) => ({ name, type, color, was })), moves }, t('Stages saved'));
    if (ok) setConfirm(null);
  }

  return (
    <Card icon="list" title={t('Stages')} hint={t('The steps a lead moves through. Each has a type so Ask TAG knows what it means (for example, “Meeting booked” stages get a reminder before).')}>
      <div className="stage-rows">
        {rows.map((s, i) => (
          <div className="stage-row" key={s.key}>
            <div className="order-btns">
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => setRows(r => move(r, i, -1))} aria-label={t('Move up')}>▲</button>
              <button type="button" className="icon-btn" disabled={i === rows.length - 1} onClick={() => setRows(r => move(r, i, 1))} aria-label={t('Move down')}>▼</button>
            </div>
            <label className="color-dot" style={{ background: s.color }} title={t('Colour')}>
              <select value={s.color} onChange={e => set(i, { color: e.target.value })} aria-label={t('Colour of {name}', { name: s.name ? t(s.name) : t('stage') })}>
                {[...new Set([s.color, ...STAGE_COLORS])].map(c => <option key={c} value={c} style={{ background: c, color: '#fff' }}>{c}</option>)}
              </select>
            </label>
            <input className="input" value={s.name} maxLength={30} placeholder={t('Stage name')} onChange={e => set(i, { name: e.target.value })} aria-label={t('Stage name')} />
            <select className="select" value={s.type} onChange={e => set(i, { type: e.target.value, color: s.color === TYPE_COLORS[s.type] ? TYPE_COLORS[e.target.value] : s.color })} aria-label={t('Stage type')}>
              {STAGE_TYPES.map(item => <option key={item.id} value={item.id}>{t(item.label)}</option>)}
            </select>
            <span className="stage-count">{s.was && counts[s.was] ? t(counts[s.was] === 1 ? '{counts} lead' : '{counts} leads', { counts: counts[s.was] }) : ''}</span>
            <button type="button" className="icon-btn" onClick={() => setRows(r => r.filter((_, j) => j !== i))} aria-label={t('Remove {name}', { name: s.name ? t(s.name) : t('stage') })} disabled={rows.length <= 1}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t('Leads in Won, Lost and Wrong number stages drop to the bottom of the call queue and get no callback reminders. Removing a stage asks where its leads should go.')}</p>
      <div className="row-gap">
        <button type="button" className="btn btn-sm" onClick={add} disabled={rows.length >= 15}><Icon name="plus" />{t('Add stage')}</button>
        <span className="grow" />
        {changed && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows(fresh())}>{t('Undo changes')}</button>}
        <button type="button" className="btn btn-primary" disabled={!changed || busy} onClick={() => (removed.length ? setConfirm(removed) : submit())}>{busy ? t('Saving…') : t('Save stages')}</button>
      </div>
      {confirm && <MoveDialog removed={confirm} counts={counts} rows={rows} onClose={() => setConfirm(null)} onSave={submit} busy={busy} />}
    </Card>
  );
}

function MoveDialog({ removed, counts, rows, onClose, onSave, busy, what = 'leads' }) {
  const t = useT();
  const names = rows.map(r => r.name.trim()).filter(Boolean);
  const [moves, setMoves] = useState(() => Object.fromEntries(removed.map(s => [s.name, (s.type && rows.find(r => r.type === s.type)?.name) || names[0]])));
  return (
    <Modal title={t('Where should their {what} go?', { what: t(what) })} onClose={onClose}>
      <p className="hint" style={{ marginTop: 0 }}>{t(what === 'leads' ? 'You removed stages that still have {what}. Pick a new stage for them. Their call history stays.' : 'You removed stages that still have {what}. Pick a new stage for them.', { what: t(what) })}</p>
      {removed.map(s => (
        <div className="move-row" key={s.name}>
          <span><b>{t(s.name)}</b> · {counts[s.name]} {t(counts[s.name] === 1 ? what.slice(0, -1) : what)}</span>
          <Icon name="arrow" size={14} />
          <select className="select" value={moves[s.name]} onChange={e => setMoves(m => ({ ...m, [s.name]: e.target.value }))}>
            {names.map(n => <option key={n} value={n}>{t(n)}</option>)}
          </select>
        </div>
      ))}
      <div className="row"><button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy} onClick={() => onSave(moves)}>{t('Move and save')}</button></div>
    </Modal>
  );
}

function Fields({ setup, onSaved }) {
  const t = useT();
  const fresh = () => setup.fields.map(f => ({ ...f, options: (f.options ?? []).join(', '), was: f.label, key: f.label }));
  const [rows, setRows] = useState(fresh);
  const [busy, save] = useSave(onSaved);
  useEffect(() => { setRows(fresh()); }, [setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i, patch) => setRows(r => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const out = rows.map(({ label, type, options, was }) => ({ label, type, ...(type === 'select' ? { options: options.split(',').map(o => o.trim()).filter(Boolean) } : {}), was }));
  const changed = !sameFields(out, setup.fields);

  return (
    <Card icon="table" title={t('Lead fields')} hint={t('The details you keep for every lead: budget, company size, course… They show on the lead screen, in All leads and in exports, and import columns with the same name fill them.')}>
      {rows.length === 0 && <p className="hint" style={{ margin: 0 }}>{t('No fields yet. Columns from your imported files still show on each lead.')}</p>}
      <div className="stage-rows">
        {rows.map((f, i) => (
          <div className="stage-row field-row" key={f.key}>
            <div className="order-btns">
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => setRows(r => move(r, i, -1))} aria-label={t('Move up')}>▲</button>
              <button type="button" className="icon-btn" disabled={i === rows.length - 1} onClick={() => setRows(r => move(r, i, 1))} aria-label={t('Move down')}>▼</button>
            </div>
            <input className="input" value={f.label} maxLength={40} placeholder={t('Field name, e.g. Budget')} onChange={e => set(i, { label: e.target.value })} aria-label={t('Field name')} />
            <select className="select" value={f.type} onChange={e => set(i, { type: e.target.value })} aria-label={t('Field type')}>
              {FIELD_TYPES.map(item => <option key={item.id} value={item.id}>{t(item.label)}</option>)}
            </select>
            {f.type === 'select'
              ? <input className="input" value={f.options} placeholder={t('Choices, separated by commas')} onChange={e => set(i, { options: e.target.value })} aria-label={t('Choices')} />
              : <span />}
            <button type="button" className="icon-btn" onClick={() => setRows(r => r.filter((_, j) => j !== i))} aria-label={t('Remove {label}', { label: f.label ? t(f.label) : t('field') })}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t('Removing a field doesn’t erase what’s saved: those values still show on the lead as extra details.')}</p>
      <div className="row-gap">
        <button type="button" className="btn btn-sm" onClick={() => setRows(r => [...r, { label: '', type: 'text', options: '', key: 'n' + Date.now() }])} disabled={rows.length >= 25}><Icon name="plus" />{t('Add field')}</button>
        <span className="grow" />
        {changed && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows(fresh())}>{t('Undo changes')}</button>}
        <button type="button" className="btn btn-primary" disabled={!changed || busy} onClick={() => save({ fields: out }, t('Fields saved'))}>{busy ? t('Saving…') : t('Save fields')}</button>
      </div>
    </Card>
  );
}


// Deal stages (each with a chance of closing) and the reasons a deal can be lost.
function DealPipeline() {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [reasons, setReasons] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const fill = d => { setData(d); setRows(d.setup.stages.map(x => ({ ...x, chance: String(x.chance), was: x.name, key: x.name }))); setReasons(d.setup.reasons.join('\n')); };
  const load = () => api('/api/deals/setup').then(fill).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!data) return null;
  const set = (i, patch) => setRows(r => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const reasonList = reasons.split('\n').map(x => x.trim()).filter(Boolean);
  const changed = JSON.stringify(rows.map(r => [r.name, Number(r.chance)])) !== JSON.stringify(data.setup.stages.map(s => [s.name, s.chance]))
    || JSON.stringify(reasonList) !== JSON.stringify(data.setup.reasons);
  const removed = data.setup.stages.filter(s => !rows.some(r => r.was === s.name) && data.counts[s.name]);

  async function submit(moves = {}) {
    setBusy(true);
    try {
      const r = await api('/api/deals/setup', { method: 'PATCH', body: { stages: rows.map(({ name, chance, was }) => ({ name, chance: Number(chance), was })), moves, reasons: reasonList } });
      toast(t('Deal pipeline saved{x}', { x: r.moved ? ` · ${t(r.moved === 1 ? '{moved} deal moved' : '{moved} deals moved', { moved: r.moved })}` : '' }));
      setConfirm(null); await load(); router.refresh();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  return (
    <Card icon="pipeline" title={t('Deal pipeline')} hint={t('The steps a deal goes through before it’s won or lost. The chance is how likely a deal at that step is to close; it drives the forecast.')}>
      <div className="stage-rows">
        {rows.map((s, i) => (
          <div className="stage-row deal-stage-row" key={s.key}>
            <div className="order-btns">
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => setRows(r => move(r, i, -1))} aria-label={t('Move up')}>▲</button>
              <button type="button" className="icon-btn" disabled={i === rows.length - 1} onClick={() => setRows(r => move(r, i, 1))} aria-label={t('Move down')}>▼</button>
            </div>
            <input className="input" value={s.name} maxLength={30} placeholder={t('Stage name')} onChange={e => set(i, { name: e.target.value })} aria-label={t('Deal stage name')} />
            <label className="chance-input"><input className="input" inputMode="numeric" value={s.chance} onChange={e => set(i, { chance: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })} aria-label={t('Chance of closing for {name}', { name: s.name ? t(s.name) : t('stage') })} /><span>%</span></label>
            <span className="stage-count">{s.was && data.counts[s.was] ? t('{counts} open', { counts: data.counts[s.was] }) : ''}</span>
            <button type="button" className="icon-btn" disabled={rows.length <= 1} onClick={() => setRows(r => r.filter((_, j) => j !== i))} aria-label={t('Remove {name}', { name: s.name ? t(s.name) : t('stage') })}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t('Won and Lost come after these and are always there.')}</p>
      <button type="button" className="btn btn-sm" style={{ justifySelf: 'start' }} disabled={rows.length >= 10} onClick={() => setRows(r => [...r, { name: '', chance: '50', key: 'n' + Date.now() }])}><Icon name="plus" />{t('Add deal stage')}</button>
      <div>
        <label className="label" htmlFor="lost-reasons">{t('Reasons a deal is lost')} <span className="opt">{t('one per line')}</span></label>
        <textarea id="lost-reasons" className="textarea" rows={5} value={reasons} onChange={e => setReasons(e.target.value)} />
      </div>
      <div className="row-gap">
        <span className="grow" />
        {changed && <button type="button" className="btn btn-sm btn-ghost" onClick={() => fill(data)}>{t('Undo changes')}</button>}
        <button type="button" className="btn btn-primary" disabled={!changed || busy} onClick={() => (removed.length ? setConfirm(removed) : submit())}>{busy ? t('Saving…') : t('Save deal pipeline')}</button>
      </div>
      {confirm && <MoveDialog removed={confirm} counts={data.counts} rows={rows} onClose={() => setConfirm(null)} onSave={submit} busy={busy} what="deals" />}
    </Card>
  );
}
