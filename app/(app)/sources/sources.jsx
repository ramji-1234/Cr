'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '../../components/icons';
import { Empty, Modal, api, isAdmin, relativeTime, useSession, useToast, useT } from '../../components/ui';
import { FORM_BASICS, PORTALS, SOURCE_KINDS } from '@/lib/sources';
import { setupOf } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';
import { hereCode, isAbroad } from '@/lib/countries';

// Lead sources: everywhere leads come in from by themselves, plus who gets them and who is told.
export default function Sources() {
  const t = useT();
  const user = useSession();
  const admin = isAdmin(user);
  const router = useRouter();
  const search = useSearchParams();
  const openId = search.get('open');
  const app = search.get('app'); // from the menu, such as ?app=facebook
  const [sources, setSources] = useState(null);
  const [team, setTeam] = useState([]);
  const [adding, setAdding] = useState(false);
  const teamOn = user.access.features.team;

  const load = useCallback(() => api('/api/sources').then(d => setSources(d.sources)).catch(() => setSources(s => s ?? [])), []);
  useEffect(() => { if (admin) load(); }, [admin, load]);
  useEffect(() => { if (admin) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin]);
  const open = id => router.push(id ? `/sources?open=${id}` : '/sources', { scroll: false });

  // "Facebook & Instagram" in the menu: the connection they already have, or the list to pick it from.
  useEffect(() => {
    if (!app || !sources) return;
    const saved = sources.find(s => s.kind === app);
    if (saved) router.replace(`/sources?open=${saved.id}`, { scroll: false });
    else if (user.access.active) setAdding(true);
  }, [app, sources, router, user.access.active]);

  if (!admin) return <Empty icon="lock" title={t('Only for owners and admins')}>{t('Ask your account owner to connect lead sources.')}</Empty>;
  if (sources === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> {t('Loading lead sources…')}</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Leads in')}</div>
          <h1>{t('Lead sources')}</h1>
          <p>{t('Connect your website, ads and portals once. New enquiries land in the call queue within seconds, go to the right person, and nobody types them in.')}</p>
        </div>
        <button className="btn btn-primary" disabled={!user.access.active} onClick={() => setAdding(true)}><Icon name="plus" />{t('Connect a source')}</button>
      </div>

      {sources.length === 0 ? (
        <div className="card"><Empty icon="bolt" title={t('Nothing connected yet')} action={user.access.active && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />{t('Connect a source')}</button>}>
          {t('Start with a website form: you get a link you can share on WhatsApp or Instagram today, and code for your website.')}
        </Empty></div>
      ) : (
        <div className="source-grid">
          {sources.map(s => (
            <button key={s.id} className={'card source-card' + (s.enabled ? '' : ' off')} onClick={() => open(s.id)}>
              <span className="head-ico"><Icon name={SOURCE_KINDS[s.kind]?.icon ?? 'bolt'} /></span>
              <span className="grow">
                <strong>{t(s.name)}</strong>
                <span className="hint">{s.kind === 'portal' ? t('Portal · {source}', { source: s.source }) : t(SOURCE_KINDS[s.kind]?.label)}{s.assignName ? ` · ${t('to {assignName}', { assignName: s.assignName })}` : ''}</span>
              </span>
              <span className="source-stats">
                <b>{s.received}</b><span className="hint">{s.lastAt ? t('last {time}', { time: relativeTime(s.lastAt) }) : t('none yet')}</span>
                {!s.enabled ? <span className="badge">{t('Off')}</span> : s.errors > 0 && <span className="badge badge-red">{t(s.errors === 1 ? '{errors} problem' : '{errors} problems', { errors: s.errors })}</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      <AutoAssign team={team} teamOn={teamOn} fields={setupOf(user).fields} />
      <Webhooks canWork={user.access.active} />

      {adding && <AddSource first={app} onClose={() => { setAdding(false); if (app) open(null); }} onAdded={s => { setAdding(false); load(); open(s.id); }} />}
      {openId && <SourceView id={openId} team={team} teamOn={teamOn} onClose={() => open(null)} onChanged={load} />}
    </>
  );
}

function AddSource({ first, onClose, onAdded }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [portal, setPortal] = useState(null);
  const abroad = isAbroad(hereCode()); // the portals we name are Indian
  const groups = useMemo(() => Object.entries(SOURCE_KINDS).filter(([, k]) => !k.india || !abroad).reduce((g, [id, k]) => ((g[k.group] ??= []).push({ id, ...k }), g), {}), [abroad]);
  async function add(kind, extra = {}) {
    setBusy(kind);
    try { const { source } = await api('/api/sources', { method: 'POST', body: { kind, ...extra } }); onAdded(source); }
    catch (e) { toast(e.message, 'error'); setBusy(null); }
  }
  if (portal) return (
    <Modal title={t('Which portal?')} onClose={onClose}>
      <div className="kind-grid">{PORTALS.map(p => <button key={p} className="kind-btn" disabled={busy} onClick={() => add('portal', { portal: p })}><strong>{t(p)}</strong></button>)}</div>
      <div className="modal-actions"><button className="btn btn-ghost" onClick={() => setPortal(false)}>{t('Back')}</button></div>
    </Modal>
  );
  return (
    <Modal title={t('Connect a lead source')} onClose={onClose} wide>
      {Object.entries(groups).map(([group, kinds]) => (
        <div key={group} className="kind-group">
          <div className="nav-label">{t(group)}</div>
          <div className="kind-grid">
            {kinds.map(k => (
              <button key={k.id} className={'kind-btn' + (k.id === first ? ' first' : '')} disabled={Boolean(busy)} onClick={() => k.id === 'portal' && !abroad ? setPortal(true) : add(k.id)}>
                <span className="head-ico"><Icon name={k.icon} /></span>
                <span><strong>{t(k.label)}</strong><span className="hint">{t(k.blurb)}</span></span>
                {busy === k.id && <span className="spinner" />}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Modal>
  );
}

function Copy({ value, label, block }) {
  const t = useT();
  const toast = useToast();
  const copy = () => navigator.clipboard.writeText(value).then(() => toast(t('Copied')), () => toast(t('Select it and copy by hand'), 'error'));
  return block ? (
    <div className="copy-block"><pre>{value}</pre><button className="btn btn-sm" onClick={copy}><Icon name="copy" />{label ?? t('Copy')}</button></div>
  ) : (
    <div className="copy-line"><input className="input" readOnly value={value} onFocus={e => e.target.select()} /><button className="btn btn-sm" onClick={copy}><Icon name="copy" />{label ?? t('Copy')}</button></div>
  );
}

function SourceView({ id, team, teamOn, onClose, onChanged }) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('setup');
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => api(`/api/sources/${id}`).then(setData).catch(e => { toast(e.message, 'error'); onClose(); }), [id, toast, onClose]);
  useEffect(() => { load(); }, [load]);
  async function save(body, ok = 'Saved') {
    try { const { source } = await api(`/api/sources/${id}`, { method: 'PATCH', body }); setData(d => ({ ...d, source })); onChanged(); toast(t(ok)); return true; }
    catch (e) { toast(e.message, 'error'); return false; }
  }
  async function remove() {
    try { await api(`/api/sources/${id}`, { method: 'DELETE' }); toast(t('Lead source removed')); onChanged(); onClose(); }
    catch (e) { toast(e.message, 'error'); }
  }
  if (!data) return <Modal title={t('Lead source')} onClose={onClose}><span className="spinner" style={{ color: 'var(--brand)' }} /></Modal>;
  const s = data.source;
  return (
    <Modal title={t(s.name)} onClose={onClose} wide>
      <div className="segmented small" role="tablist">
        {[['setup', 'How to connect'], ['options', 'Options'], ['log', t('Recent ({n})', { n: data.log.length })]].map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(l)}</button>)}
      </div>
      <div className="source-body">
        {tab === 'setup' && <Guide s={s} save={save} />}
        {tab === 'options' && <Options s={s} team={team} teamOn={teamOn} save={save} />}
        {tab === 'log' && <Log log={data.log} reload={load} />}
      </div>
      <div className="modal-actions">
        {confirm ? (
          <><span className="hint grow">{t('Remove this source? Leads it already brought stay.')}</span><button className="btn btn-ghost" onClick={() => setConfirm(false)}>{t('Keep')}</button><button className="btn btn-danger" onClick={remove}>{t('Remove')}</button></>
        ) : (
          <><button className="btn btn-ghost danger-text" onClick={() => setConfirm(true)}><Icon name="trash" />{t('Remove')}</button><span className="grow" /><button className="btn" onClick={onClose}>{t('Done')}</button></>
        )}
      </div>
    </Modal>
  );
}

function Step({ n, children }) { return <div className="guide-step"><span>{n}</span><div>{children}</div></div>; }

function SecretInput({ s, name, label, save }) {
  const t = useT();
  const [value, setValue] = useState('');
  const saved = s.secrets[name];
  return (
    <div className="field">
      <label className="label">{label} {saved && <span className="badge badge-green">{t('Saved')}</span>}</label>
      <div className="copy-line">
        <input className="input" type="password" autoComplete="off" value={value} onChange={e => setValue(e.target.value)} placeholder={saved ? t('Saved. Paste a new one to replace it') : t('Paste it here')} />
        <button className="btn btn-sm" disabled={!value.trim()} onClick={async () => (await save({ secrets: { [name]: value.trim() } })) && setValue('')}>{t('Save')}</button>
      </div>
    </div>
  );
}

function sheetsScript(url) {
  return `// TAG CRM: sends new rows of this sheet to your call queue.
const TAG_URL = '${url}';

function sendNewRows() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const props = PropertiesService.getScriptProperties();
  const sent = Number(props.getProperty('sentUpTo') || 1);   // row 1 is the heading
  const last = Math.min(sheet.getLastRow(), sent + 500);
  if (last <= sent) return;
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const rows = sheet.getRange(sent + 1, 1, last - sent, head.length).getDisplayValues();
  const leads = rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  const res = UrlFetchApp.fetch(TAG_URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ leads }), muteHttpExceptions: true });
  if (res.getResponseCode() < 500) props.setProperty('sentUpTo', String(last));
}`;
}

function Guide({ s, save }) {
  const t = useT();
  const url = s.url;
  switch (s.kind) {
    case 'website': return <WebsiteGuide s={s} save={save} />;
    case 'facebook': return (
      <div className="stack">
        <p className="hint">{t('Facebook and Instagram lead ads send each new lead here the moment someone fills the form. This needs a free Meta developer app, which takes about 15 minutes once. If that sounds like too much, connect a “Zapier, Make or Pabbly” source instead and pick Facebook Lead Ads there.')}</p>
        <Step n="1">{t.rich('At {b}, create an app (type “Business”) and add the {b2} product. Choose {b3}, then {b4}:', { b: <b>{t('developers.facebook.com')}</b>, b2: <b>{t('Webhooks')}</b>, b3: <b>{t('Page')}</b>, b4: <b>{t('Subscribe to this object')}</b> })}
          <Copy value={url} label={t('Copy callback URL')} />
          <span className="hint">{t('Verify token:')}</span><Copy value={s.secrets.verifyToken} />
          {t.rich('Then subscribe to the {b} field.', { b: <b>leadgen</b> })}</Step>
        <Step n="2">{t.rich('In the Graph API Explorer, get a {b} for your page with the {b2} and {b3} permissions (make it long-lived), and paste it here. TAG CRM uses it only to read each new lead.', { b: <b>{t('Page access token')}</b>, b2: <b>leads_retrieval</b>, b3: <b>pages_manage_metadata</b> })}
          <SecretInput s={s} name="pageToken" label={t('Page access token')} save={save} /></Step>
        <Step n="3">{t('Paste your app secret (App settings → Basic) so TAG CRM can check deliveries really come from Facebook.')}
          <SecretInput s={s} name="appSecret" label={t('App secret')} save={save} /></Step>
        <Step n="4">{t.rich('Send a test lead with Meta’s {b}. It should show under {b2} within seconds.', { b: <b>{t('Lead Ads Testing Tool')}</b>, b2: <b>{t('Recent')}</b> })}</Step>
      </div>
    );
    case 'google': return (
      <div className="stack">
        <p className="hint">{t('Leads from Google Ads lead form assets arrive here as soon as they’re submitted.')}</p>
        <Step n="1">{t.rich('In Google Ads, open your lead form asset and go to {b}. Paste:', { b: <b>{t('Lead delivery → Webhook integration')}</b> })}
          <Copy value={url} label={t('Copy webhook URL')} />
          <span className="hint">{t('Key:')}</span><Copy value={s.secrets.googleKey} /></Step>
        <Step n="2">{t.rich('Click {b}. A lead tagged “Test” should show under {b2}. You can delete it.', { b: <b>{t('Send test data')}</b>, b2: <b>{t('Recent')}</b> })}</Step>
      </div>
    );
    case 'indiamart': return (
      <div className="stack">
        <p className="hint">{t('Two ways: IndiaMART pushes each enquiry to you (best), or TAG CRM fetches the last day’s enquiries when you click a button.')}</p>
        <Step n="1"><b>{t('Push:')}</b> {t.rich('in your IndiaMART seller panel, open {b} (or ask your IndiaMART account manager) and give this address:', { b: <b>{t('Lead Manager → CRM integration → Push API')}</b> })}
          <Copy value={url} /></Step>
        <Step n="2"><b>{t('Or fetch:')}</b> {t.rich('generate your {b} in the same place and paste it here.', { b: <b>{t('CRM key')}</b> })}
          <SecretInput s={s} name="crmKey" label={t('CRM key')} save={save} />
          {s.secrets.crmKey && <FetchNow id={s.id} />}</Step>
      </div>
    );
    case 'justdial': return (
      <div className="stack">
        <p className="hint">{t('JustDial pushes enquiries from your listing to a web address you give them.')}</p>
        <Step n="1">{t.rich('Send this address to your JustDial account manager and ask them to turn on {b} for your listing:', { b: <b>{t('lead push (API)')}</b> })}
          <Copy value={url} /></Step>
        <Step n="2">{t.rich('When they send a test lead, it shows under {b}.', { b: <b>{t('Recent')}</b> })}</Step>
      </div>
    );
    case 'portal': return (
      <div className="stack">
        <p className="hint">{t('Portals like 99acres, MagicBricks and Housing.com can send leads straight to a CRM. It’s usually switched on by your portal account manager.')}</p>
        <Step n="1">{t.rich('Email your {source} account manager: “Please push our leads to our CRM at this address, as JSON or form fields (name, phone, email, project, message).”', { source: <b>{s.source}</b> })}
          <Copy value={url} /></Step>
        <Step n="2">{t.rich('If they can only email you leads, set up a free Zapier {b} and send each parsed lead to this same address.', { b: <b>{t('Email Parser')}</b> })}</Step>
        <Step n="3">{t('Each lead gets the label “{source}”, so you can see which portal pays off in All leads.', { source: s.source })}</Step>
      </div>
    );
    case 'zapier': return (
      <div className="stack">
        <p className="hint">{t('Connect almost any app: Typeform, Wix, Shopify, Calendly, Facebook Lead Ads, Instagram, LinkedIn Lead Gen Forms, Tally, Jotform… Keep the API key private, like a password.')}</p>
        <span className="hint">URL:</span><Copy value={s.keyUrl} label={t('Copy URL')} />
        <span className="hint">{t('API key:')}</span><Copy value={s.apiKey} label={t('Copy key')} />
        <Step n="1"><b>{t('Make:')}</b> {t.rich('after your trigger (for example “Facebook Lead Ads → Watch leads”), add {b}. Create a keychain: paste the {b2}, placement {b3}, name {b4}. Then URL as above, method {b5}, body type {b6}, content type {b7}.', { b: <b>{t('HTTP → Make an API Key Auth request')}</b>, b2: <b>{t('API key')}</b>, b3: <b>{t('In the header')}</b>, b4: <code>{t('X-API-Key')}</code>, b5: <b>POST</b>, b6: <b>Raw</b>, b7: <b>JSON</b> })}</Step>
        <Step n="2"><b>{t('Zapier or Pabbly:')}</b> {t.rich('use {b} (Pabbly: {b2}) to the URL above, with a header {b3} set to the key. If a tool has no place for headers, use this address instead, which has the key built in:', { b: <b>{t('Webhooks → POST')}</b>, b2: <b>{t('API by Pabbly')}</b>, b3: <code>{t('X-API-Key')}</code> })}
          <Copy value={url} /></Step>
        <Step n="3">{t.rich('Send fields named {b}, {b2} and {b3}, for example {x}. Any other field you add (city, budget, course…) is kept on the lead, and fills your custom fields when the name matches.', { b: <code>name</code>, b2: <code>phone</code>, b3: <code>email</code>, x: <code>{t('{"name": "…", "phone": "…", "email": "…"}')}</code> })}</Step>
        <Step n="4">{t.rich('Run it once. The lead shows under {b} within seconds. If the key leaks, use {b2}: it makes a new key and the old one stops working.', { b: <b>{t('Recent')}</b>, b2: <b>{t('Options → New address and API key')}</b> })}</Step>
      </div>
    );
    case 'sheets': return (
      <div className="stack">
        <p className="hint">{t('Every new row in your Google Sheet (including answers from a Google Form linked to it) becomes a lead. Row 1 must be headings like Name, Phone, Email, City.')}</p>
        <Step n="1">{t.rich('In the sheet, open {b}, delete what’s there and paste this:', { b: <b>{t('Extensions → Apps Script')}</b> })}
          <Copy value={sheetsScript(url)} label={t('Copy script')} block /></Step>
        <Step n="2">{t.rich('Click {b}, then {b2} once and allow it. Rows already in the sheet are sent too.', { b: <b>{t('Save')}</b>, b2: <b>{t('Run')}</b> })}</Step>
        <Step n="3">{t.rich('Open {b} (the clock icon) → {b2} → function {b3}, {b4}, every {b5}. For a Google Form you can choose {b6} instead, for instant leads.', { b: <b>{t('Triggers')}</b>, b2: <b>{t('Add trigger')}</b>, b3: <code>sendNewRows</code>, b4: <b>{t('Time-driven')}</b>, b5: <b>{t('5 minutes')}</b>, b6: <b>{t('On form submit')}</b> })}</Step>
      </div>
    );
    default: return (
      <div className="stack">
        <p className="hint">{t.rich('For your developer. The address itself is the key: keep it private, and use {b} if it leaks. Or send to {keyUrl} with the key in an {b2} header (or {b3}).', { b: <b>{t('Options → New address and API key')}</b>, keyUrl: <code>{s.keyUrl}</code>, b2: <code>{t('X-API-Key')}</code>, b3: <code>{t('Authorization: Bearer')}</code> })}</p>
        <Copy value={url} />
        <span className="hint">{t('API key:')}</span><Copy value={s.apiKey} label={t('Copy key')} />
        <Copy block label={t('Copy example')} value={`curl -X POST '${url}' \\
  -H 'Content-Type: application/json' \\
  -d '${isAbroad(hereCode()) ? '{"name":"Sarah Miller","phone":"+1 415 555 0132","email":"sarah@example.com","City":"Austin","Budget":"450000"}' : '{"name":"Priya Sharma","phone":"+91 98765 43210","email":"priya@example.com","City":"Pune","Budget":"80 lakh"}'}'`} />
        <ul className="plain-list">
          <li>{t.rich('Send JSON or form fields. {b} and {b2} are needed; {b3}, {b4}, {b5} and anything else is kept on the lead.', { b: <code>name</code>, b2: <code>phone</code>, b3: <code>email</code>, b4: <code>company</code>, b5: <code>job_title</code> })}</li>
          <li>{t.rich('Send up to 500 at once as {x}.', { x: <code>{t('{"leads": [ … ]}')}</code> })}</li>
          <li>{t.rich('The answer is {x}. A phone number that’s already a lead is not added twice; that lead is moved up for a callback instead.', { x: <code>{t('{"ok":true,"added":1,"duplicates":0,"result":"added","leadId":"…"}')}</code> })}</li>
          <li>{t.rich('To have TAG CRM call {b} system when things happen, add a webhook below the sources list.', { b: <i>{t('your')}</i> })}</li>
        </ul>
      </div>
    );
  }
}

function FetchNow({ id }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return <button className="btn btn-sm" disabled={busy} onClick={async () => {
    setBusy(true);
    try { const r = await api(`/api/sources/${id}/fetch`, { method: 'POST' }); toast(r.message ?? t(r.added === 1 ? '{added} new lead{x}' : '{added} new leads{x}', { added: r.added, x: r.duplicates ? `, ${t('{duplicates} already there', { duplicates: r.duplicates })}` : '' })); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }}>{busy ? <span className="spinner" /> : <Icon name="download" />}{t('Fetch now')}</button>;
}

function WebsiteGuide({ s, save }) {
  const t = useT();
  const user = useSession();
  const custom = setupOf(user).fields.map(f => f.label);
  const [form, setForm] = useState({ title: '', intro: '', button: '', thanks: '', fields: [], emailRequired: false, ...s.settings });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const toggle = label => set('fields', form.fields.includes(label) ? form.fields.filter(x => x !== label) : [...form.fields, label]);
  const iframe = `<iframe src="${s.formUrl}?embed=1" style="width:100%;max-width:480px;height:${520 + form.fields.length * 70}px;border:0" title="${form.title}"></iframe>`;
  const html = `<form action="${s.url}" method="post">
  <input name="name" placeholder="Your name" required>
  <input name="phone" type="tel" placeholder="Phone number" required>
${form.fields.map(f => f === 'Message' ? `  <textarea name="Message" placeholder="Message"></textarea>` : `  <input name="${f === 'Email' ? 'email' : f}" placeholder="${f}">`).join('\n')}
  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off">
  <button>${form.button || 'Send'}</button>
</form>`;
  return (
    <div className="stack">
      <Step n="1">{t('Share this link anywhere: WhatsApp, Instagram bio, Google Business profile, a QR code at your site office.')}
        <Copy value={s.formUrl} />
        <a className="btn btn-sm" href={s.formUrl} target="_blank" rel="noreferrer"><Icon name="eye" />{t('Open the form')}</a></Step>
      <Step n="2">{t('Or put it on your website: paste this where the form should appear.')}
        <Copy value={iframe} label={t('Copy embed code')} block />
        <details className="hint"><summary>{t('Using your own form design instead?')}</summary><Copy value={html} label={t('Copy HTML')} block /></details></Step>
      <div className="form-editor">
        <div className="nav-label">{t('What the form says')}</div>
        <div className="form-grid">
          <label className="field"><span className="label">{t('Heading')}</span><input className="input" value={form.title} maxLength={80} onChange={e => set('title', e.target.value)} /></label>
          <label className="field"><span className="label">{t('Button')}</span><input className="input" value={form.button} maxLength={30} onChange={e => set('button', e.target.value)} /></label>
          <label className="field full"><span className="label">{t('Line under the heading')}</span><input className="input" value={form.intro} maxLength={300} onChange={e => set('intro', e.target.value)} /></label>
          <label className="field full"><span className="label">{t('Thank-you message')}</span><input className="input" value={form.thanks} maxLength={200} onChange={e => set('thanks', e.target.value)} /></label>
        </div>
        <div className="label">{t('Ask for (name and phone are always asked)')}</div>
        <div className="check-chips">
          {[...FORM_BASICS, ...custom.filter(c => !FORM_BASICS.includes(c))].map(f => (
            <label key={f} className={'check-chip' + (form.fields.includes(f) ? ' on' : '')}><input type="checkbox" checked={form.fields.includes(f)} onChange={() => toggle(f)} />{t(f)}</label>
          ))}
        </div>
        {form.fields.includes('Email') && <label className="check-line"><input type="checkbox" checked={form.emailRequired} onChange={e => set('emailRequired', e.target.checked)} />{t('Email must be filled')}</label>}
        <div className="row-gap"><span className="grow" /><button className="btn btn-primary btn-sm" onClick={() => save({ settings: form }, t('Form saved'))}>{t('Save form')}</button></div>
      </div>
    </div>
  );
}

function Options({ s, team, teamOn, save }) {
  const t = useT();
  const [form, setForm] = useState({ name: s.name, source: s.source ?? '', tags: (s.tags ?? []).join(', '), assignTo: s.assignTo ?? '' });
  const [rotate, setRotate] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  return (
    <div className="stack">
      <label className="check-line big"><input type="checkbox" checked={s.enabled} onChange={e => save({ enabled: e.target.checked }, e.target.checked ? t('Switched on') : t('Switched off'))} />
        <span><b>{t('Taking leads')}</b><span className="hint">{t('When off, leads sent here are refused, and the sender is told so.')}</span></span></label>
      <div className="form-grid">
        <label className="field"><span className="label">{t('Name in TAG CRM')}</span><input className="input" value={form.name} maxLength={80} onChange={e => set('name', e.target.value)} /></label>
        <label className="field"><span className="label">{t('Source label on each lead')}</span><input className="input" value={form.source} maxLength={60} onChange={e => set('source', e.target.value)} /></label>
        <label className="field"><span className="label">{t('Tags to add (comma between)')}</span><input className="input" value={form.tags} onChange={e => set('tags', e.target.value)} placeholder={t('e.g. Hot, Diwali offer')} /></label>
        <label className="field"><span className="label">{t('Give these leads to')}</span>
          <select className="select" value={form.assignTo} disabled={!teamOn} onChange={e => set('assignTo', e.target.value)}>
            <option value="">{t('Use the auto-assign rules')}</option>
            {team.map(m => <option key={m.id} value={m.id}>{t('Always {name}', { name: m.name })}</option>)}
          </select>
          {!teamOn && <span className="hint">{t('Sharing leads among a team is on the {team} plan. Until then they go to the account owner.', { team: PLAN_NAMES.team })}</span>}
        </label>
      </div>
      <div className="row-gap"><span className="grow" />
        <button className="btn btn-primary btn-sm" onClick={() => save({ name: form.name, source: form.source, tags: form.tags.split(',').map(t => t.trim()).filter(Boolean), ...(teamOn ? { assignTo: form.assignTo || null } : {}) })}>{t('Save')}</button></div>
      <div className="notice warn">
        <div className="grow"><b>{t('New address and API key')}</b><br /><span className="hint">{t('If the address or key got into the wrong hands, make new ones. The old ones stop working at once, so update them everywhere you pasted them.')}</span></div>
        {rotate ? <><button className="btn btn-sm btn-ghost" onClick={() => setRotate(false)}>{t('Cancel')}</button><button className="btn btn-sm btn-danger" onClick={async () => { await save({ newAddress: true }, t('New address made')); setRotate(false); }}>{t('Make new address')}</button></>
          : <button className="btn btn-sm" onClick={() => setRotate(true)}>{t('New address…')}</button>}
      </div>
    </div>
  );
}

const OUTCOMES = { added: ['New lead', 'badge-green'], duplicate: ['Already a lead', 'badge-amber'], invalid: ['Skipped', 'badge-red'], error: ['Problem', 'badge-red'] };
function Log({ log, reload }) {
  const t = useT();
  if (!log.length) return <Empty icon="clock" title={t('Nothing yet')}>{t('Leads that arrive here, and anything that went wrong, show up here.')} <button className="link-btn" onClick={reload}>{t('Check again')}</button></Empty>;
  return (
    <div className="stack">
      <div className="row-gap"><span className="hint grow">{t('Last {n}, newest first.', { n: log.length })}</span><button className="btn btn-sm btn-ghost" onClick={reload}>{t('Refresh')}</button></div>
      <ul className="capture-log">
        {log.map(c => (
          <li key={c.id}>
            <span className={'badge ' + OUTCOMES[c.outcome]?.[1]}>{t(OUTCOMES[c.outcome]?.[0] ?? c.outcome)}</span>
            <span className="grow">{c.leadId ? <Link href={`/?lead=${c.leadId}`}>{c.name}</Link> : c.name && <b>{c.name}</b>} {c.detail && <span className="hint">{c.name ? '· ' : ''}{t.msg(c.detail)}</span>}</span>
            <span className="hint nowrap">{relativeTime(c.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- auto-assign ----------
function AutoAssign({ team, teamOn, fields }) {
  const t = useT();
  const toast = useToast();
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/company/assign').then(c => setCfg({ ...c, pool: c.pool.length ? c.pool : [] })).catch(() => {}); }, []);
  if (!cfg) return null;
  const set = (k, v) => setCfg(c => ({ ...c, [k]: v }));
  const fieldOptions = [['source', 'Source'], ['any', 'Anything in the lead'], ['City', 'City'], ...fields.filter(f => f.label !== 'City').map(f => [f.label, f.label])];
  async function save() {
    setBusy(true);
    try { const c = await api('/api/company/assign', { method: 'PUT', body: cfg }); setCfg(c); toast(t('Auto-assign saved')); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <section className="card settings-card wide-card section-gap">
      <div className="card-head"><div className="head-ico"><Icon name="users" /></div><div className="grow"><h2>{t('Who gets new leads')}</h2>
        <span className="hint">{t('For leads from these sources, and for imports where you choose “Share out automatically”.')}</span></div></div>
      <div className="card-pad stack">
        {!teamOn ? <p className="hint" style={{ margin: 0 }}>{t('All new leads go to the account owner. With the {team} plan you can share them out in turns, or by city, project or source.', { team: PLAN_NAMES.team })} <Link href="/billing">{t('See plans')}</Link></p> : (<>
          <div className="segmented small">
            <button className={cfg.mode === 'owner' ? 'on' : ''} onClick={() => set('mode', 'owner')}>{t('All to the owner')}</button>
            <button className={cfg.mode === 'round_robin' ? 'on' : ''} onClick={() => set('mode', 'round_robin')}>{t('Take turns')}</button>
          </div>
          {cfg.mode === 'round_robin' && (
            <div><div className="label">{t('Share in turns between')}</div>
              <div className="check-chips">{team.map(m => (
                <label key={m.id} className={'check-chip' + (cfg.pool.includes(m.id) ? ' on' : '')}><input type="checkbox" checked={cfg.pool.includes(m.id)}
                  onChange={() => set('pool', cfg.pool.includes(m.id) ? cfg.pool.filter(x => x !== m.id) : [...cfg.pool, m.id])} />{m.name}</label>
              ))}</div></div>
          )}
          <div>
            <div className="label">{t('Rules first')} <span className="hint">{t('(the first rule that matches decides)')}</span></div>
            {cfg.rules.map((r, i) => (
              <div key={i} className="rule-row">
                <span className="hint">{t('If')}</span>
                <select className="select" value={r.field} onChange={e => set('rules', cfg.rules.map((x, j) => j === i ? { ...x, field: e.target.value } : x))}>
                  {fieldOptions.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>
                <span className="hint">{t('has')}</span>
                <input className="input" value={r.value} placeholder={t('e.g. Pune')} onChange={e => set('rules', cfg.rules.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
                <span className="hint">→</span>
                <select className="select" value={r.userId ?? ''} onChange={e => set('rules', cfg.rules.map((x, j) => j === i ? { ...x, userId: e.target.value } : x))}>
                  <option value="">{t('Choose person')}</option>{team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                <button className="icon-btn dark danger" aria-label={t('Remove rule')} onClick={() => set('rules', cfg.rules.filter((_, j) => j !== i))}><Icon name="x" /></button>
              </div>
            ))}
            <button className="btn btn-sm btn-ghost" onClick={() => set('rules', [...cfg.rules, { field: 'City', value: '', userId: '' }])}><Icon name="plus" />{t('Add a rule')}</button>
          </div>
          <div className="row-gap"><span className="grow" /><button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>{t('Save')}</button></div>
        </>)}
      </div>
    </section>
  );
}

// ---------- outgoing webhooks ----------
function Webhooks({ canWork }) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ url: '', events: ['lead.created'] });
  const [shown, setShown] = useState(null);
  const load = useCallback(() => api('/api/webhooks').then(setData).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;
  const label = id => data.events.find(e => e.id === id)?.label ?? id;
  async function add() {
    try { await api('/api/webhooks', { method: 'POST', body: form }); setAdding(false); setForm({ url: '', events: ['lead.created'] }); load(); toast(t('Webhook added')); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function test(id) {
    try { const r = await api(`/api/webhooks/${id}/test`, { method: 'POST' }); r.error ? toast(r.error, 'error') : toast(t('It answered {status}', { status: r.status })); load(); }
    catch (e) { toast(e.message, 'error'); }
  }
  const patch = (id, body) => api(`/api/webhooks/${id}`, { method: 'PATCH', body }).then(load).catch(e => toast(e.message, 'error'));
  const remove = id => api(`/api/webhooks/${id}`, { method: 'DELETE' }).then(load).catch(e => toast(e.message, 'error'));
  return (
    <section className="card settings-card wide-card section-gap">
      <div className="card-head"><div className="head-ico"><Icon name="share" /></div><div className="grow"><h2>{t('Tell other systems (webhooks)')}</h2>
        <span className="hint">{t('TAG CRM sends a message to an address you choose when something happens, e.g. to your own app, Zapier or Make.')}</span></div>
        {!adding && <button className="btn btn-sm" disabled={!canWork} onClick={() => setAdding(true)}><Icon name="plus" />{t('Add')}</button>}</div>
      <div className="card-pad stack">
        {adding && (
          <div className="form-editor">
            <label className="field"><span className="label">{t('Send to')}</span><input className="input" value={form.url} placeholder="https://hooks.zapier.com/…" onChange={e => setForm(f => ({ ...f, url: e.target.value }))} /></label>
            <div className="label">{t('When')}</div>
            {data.events.map(e => <label key={e.id} className="check-line"><input type="checkbox" checked={form.events.includes(e.id)}
              onChange={() => setForm(f => ({ ...f, events: f.events.includes(e.id) ? f.events.filter(x => x !== e.id) : [...f.events, e.id] }))} />{t(e.label)}</label>)}
            <div className="row-gap"><span className="grow" /><button className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>{t('Cancel')}</button><button className="btn btn-primary btn-sm" onClick={add}>{t('Add webhook')}</button></div>
          </div>
        )}
        {data.webhooks.length === 0 && !adding && <p className="hint" style={{ margin: 0 }}>{t('None yet.')}</p>}
        {data.webhooks.map(w => (
          <div key={w.id} className={'hook-row' + (w.enabled ? '' : ' off')}>
            <div className="grow">
              <code className="hook-url">{w.url}</code>
              <span className="hint">{w.events.map(label).join(' · ')}</span>
              <span className="hint">{w.lastAt ? (w.lastError ? <span className="danger-text">{t('Last try {time}: {lastError}', { time: relativeTime(w.lastAt), lastError: w.lastError })}</span> : t('Last sent {time} · answered {lastStatus}', { time: relativeTime(w.lastAt), lastStatus: w.lastStatus })) : t('Not sent yet')}</span>
              {shown === w.id && <Copy value={w.secret} label={t('Copy signing secret')} />}
            </div>
            <div className="hook-actions">
              <button className="btn btn-sm btn-ghost" onClick={() => setShown(shown === w.id ? null : w.id)}><Icon name="key" />{t('Secret')}</button>
              <button className="btn btn-sm btn-ghost" disabled={!canWork} onClick={() => test(w.id)}>{t('Test')}</button>
              <button className="btn btn-sm btn-ghost" onClick={() => patch(w.id, { enabled: !w.enabled })}>{w.enabled ? t('Pause') : t('Resume')}</button>
              <button className="icon-btn dark danger" aria-label={t('Remove webhook')} onClick={() => remove(w.id)}><Icon name="trash" /></button>
            </div>
          </div>
        ))}
        {data.webhooks.length > 0 && <p className="hint" style={{ margin: 0 }}>{t.rich('Each message is JSON with {b}, {b2} and {b3}, signed in the {b4} header (HMAC-SHA256 of the body with the secret).', { b: <code>event</code>, b2: <code>sentAt</code>, b3: <code>data</code>, b4: <code>{t('X-Tag-Signature')}</code> })}</p>}
      </div>
    </section>
  );
}
