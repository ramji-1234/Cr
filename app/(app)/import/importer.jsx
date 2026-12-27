'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { api, isAdmin, leadsOthers, useSession, useToast, useT } from '../../components/ui';
import { ACCEPT, FORMATS, analyseText, finalise, leadsFromTable, readFile } from '../../components/lead-parser';
import { isAbroad } from '@/lib/countries';
import { sourcesHere } from '../lead-tags';

const BATCH = 2000;
const PREVIEW_ROWS = 200;
const SAMPLE = `Name\tPhone\tBudget\tLocation
Rajesh Kumar\t+91 98765 43210\t80L\tWakad
Priya Sharma\t99887 76655\t1.2Cr\tBaner`;
const SAMPLE_ABROAD = `Name\tPhone\tBudget\tLocation
Sarah Miller\t+1 415 555 0132\t45k\tAustin
James Wilson\t+44 7700 900123\t1.2m\tLondon`;

export default function Importer() {
  const t = useT();
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const fullAdmin = isAdmin(user);
  const teamOn = user.access.features.team;

  const [tab, setTab] = useState('file');
  const [source, setSource] = useState(null);       // { label, result: { kind, sheets | leads } }
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState(null);
  const [keepDetails, setKeepDetails] = useState(true);
  const [removed, setRemoved] = useState(new Set());
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [over, setOver] = useState(false);
  const [team, setTeam] = useState([]);
  const [assignTo, setAssignTo] = useState(user.id);
  const [leadSource, setLeadSource] = useState('');
  const [leadTags, setLeadTags] = useState('');
  const [progress, setProgress] = useState(null);
  const [done, setDone] = useState(null);
  const fileInput = useRef();

  useEffect(() => { if (admin && teamOn) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin, teamOn]);

  const sheet = source?.result.kind === 'table' ? source.result.sheets[sheetIndex] : null;

  useEffect(() => { if (sheet) setMapping({ ...sheet.table.mapping }); }, [sheet]);

  const parsed = useMemo(() => {
    if (!source) return null;
    const raw = source.result.kind === 'table'
      ? (mapping && mapping.phone >= 0 ? leadsFromTable(sheet.table, mapping, keepDetails) : [])
      : source.result.leads;
    return finalise(raw);
  }, [source, sheet, mapping, keepDetails]);

  const ready = useMemo(() => (parsed ? parsed.ready.filter((_, i) => !removed.has(i)) : []), [parsed, removed]);
  const detailColumns = useMemo(() => [...new Set(ready.slice(0, PREVIEW_ROWS).flatMap(l => Object.keys(l.details || {})))].slice(0, 4), [ready]);

  function reset() {
    setSource(null); setSheetIndex(0); setMapping(null); setRemoved(new Set()); setError(''); setStatus(''); setDone(null); setProgress(null);
  }

  async function openFile(file) {
    if (!file) return;
    reset();
    setStatus(t('Reading {name}…', { name: file.name }));
    try {
      const result = await readFile(file, setStatus);
      if (!result || (result.kind === 'lines' && !result.leads.length)) throw new Error('No phone numbers were found in this file. Try a clearer copy, or paste the numbers instead.');
      setSource({ label: file.name, result });
      setStatus('');
    } catch (e) {
      setStatus('');
      setError(e.message || t('This file could not be read.'));
    }
  }

  async function readPaste(text = paste) {
    reset();
    if (!text.trim()) { setError(t('Paste some leads first.')); return; }
    const result = await analyseText(text);
    if (!result || (result.kind === 'lines' && !result.leads.length)) { setError(t('No phone numbers found in the pasted text.')); return; }
    setSource({ label: t('Pasted text'), result });
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      setPaste(text);
      if (text.trim()) readPaste(text);
    } catch { setError(t('Your browser blocked clipboard access. Click in the box and press Ctrl+V (⌘V on Mac).')); }
  }

  async function addLeads() {
    setError('');
    const total = ready.length;
    let added = 0, duplicates = 0, invalid = 0;
    setProgress(0);
    try {
      for (let i = 0; i < total; i += BATCH) {
        const body = { leads: ready.slice(i, i + BATCH), source: (leadSource.trim() || source.label).slice(0, 60), tags: leadTags.split(',').map(t => t.trim()).filter(Boolean) };
        if (admin && teamOn) body.assignTo = assignTo || null;
        const r = await api('/api/leads/import', { method: 'POST', body });
        added += r.added; duplicates += r.duplicates; invalid += r.invalid;
        setProgress(Math.min(total, i + BATCH) / total);
      }
      setDone({ added, duplicates, invalid });
      setSource(null); setPaste('');
      toast(t(added === 1 ? '{added} lead added to your queue' : '{added} leads added to your queue', { added: added.toLocaleString() }));
    } catch (e) {
      setError((added ? `${t('{added} leads were added before an error.', { added })} ` : '') + e.message);
    } finally {
      setProgress(null);
    }
  }

  const columnSelect = (key, label, optional) => (
    <div>
      <label className="label" htmlFor={'map-' + key}>{label}</label>
      <select id={'map-' + key} className="select" value={mapping?.[key] ?? -1}
        onChange={e => { setRemoved(new Set()); setMapping(m => ({ ...m, [key]: Number(e.target.value) })); }}>
        {optional && <option value={-1}>{t('— None —')}</option>}
        {!optional && (mapping?.[key] ?? -1) < 0 && <option value={-1}>{t('Choose a column')}</option>}
        {sheet.table.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </select>
    </div>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Import leads')}</div>
          <h1>{t('Bring in leads from anywhere')}</h1>
          <p>{t('Excel, CSV, PDF, a photo of your register, phone contacts or a Word file. Or just paste them.')}</p>
        </div>
        <div className="segmented">
          <button className={tab === 'file' ? 'on' : ''} onClick={() => setTab('file')}><Icon name="upload" size={15} />{t('Upload a file')}</button>
          <button className={tab === 'paste' ? 'on' : ''} onClick={() => setTab('paste')}><Icon name="clipboard" size={15} />{t('Paste leads')}</button>
        </div>
      </div>

      {!user.access.active && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="lock" /><div className="grow">{t('Importing is paused until a plan is active.')}</div></div>}

      {done && (
        <div className="card card-pad rise" style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="ico ico-brand" style={{ width: 52, height: 52, borderRadius: 16, display: 'grid', placeItems: 'center' }}><Icon name="check" size={26} /></span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <h2 style={{ fontSize: 20 }}>{t(done.added === 1 ? '{added} new lead added' : '{added} new leads added', { added: done.added.toLocaleString() })}</h2>
              <p className="hint">{done.duplicates ? `${t('{duplicates} were already in your account and skipped.', { duplicates: done.duplicates.toLocaleString() })} ` : ''}{done.invalid ? t('{invalid} had invalid numbers.', { invalid: done.invalid }) : ''}</p>
            </div>
            <Link href="/" className="btn btn-primary btn-lg"><Icon name="phone" />{t('Start calling')}</Link>
            <button className="btn btn-lg" onClick={() => setDone(null)}>{t('Import more')}</button>
          </div>
        </div>
      )}

      {!source && !done && tab === 'file' && (
        <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0}
          onClick={() => fileInput.current?.click()}
          onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
          onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); openFile(e.dataTransfer.files[0]); }}>
          <div className="big">{status ? <span className="spinner" /> : <Icon name="upload" />}</div>
          <h3>{t.msg(status) || t('Drop a file here, or click to choose')}</h3>
          <p>{status ? t('Large scanned PDFs can take a minute. Files are read on this device.') : t('We find names, numbers and emails, skip duplicates and keep extra columns as lead details.')}</p>
          {!status && <span className="btn btn-primary btn-lg"><Icon name="file" />{t('Choose file')}</span>}
          <div className="formats">{FORMATS.map(f => <span key={f}>{t(f)}</span>)}</div>
          <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={e => { openFile(e.target.files[0]); e.target.value = ''; }} />
        </div>
      )}

      {!source && !done && tab === 'paste' && (
        <div className="card card-pad paste-box">
          <label className="label" htmlFor="paste">{t('Paste your leads')}</label>
          <p className="hint" style={{ marginBottom: 10 }}>{t('Copy rows straight from Excel or Google Sheets (headers welcome), a WhatsApp chat, notes, or a plain list of numbers. Thousands at once is fine.')}</p>
          <textarea id="paste" className="textarea" value={paste} onChange={e => setPaste(e.target.value)} placeholder={isAbroad(user.country) ? SAMPLE_ABROAD : SAMPLE} spellCheck={false} />
          <div className="paste-tools">
            <span className="hint">{paste ? t('{n} lines', { n: paste.split(/\r?\n/).filter(l => l.trim()).length.toLocaleString() }) : t('Tip: in Excel select the Name and Phone columns, copy, then paste here.')}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn" onClick={pasteFromClipboard}><Icon name="clipboard" />{t('Paste from clipboard')}</button>
              <button className="btn btn-primary" onClick={() => readPaste()} disabled={!paste.trim()}><Icon name="arrow" />{t('Review leads')}</button>
            </div>
          </div>
        </div>
      )}

      {error && <div className="notice danger" style={{ marginTop: 18 }}><Icon name="alert" /><div className="grow">{t.msg(error)}</div></div>}

      {source && parsed && (
        <div className="stack rise" style={{ marginTop: 4 }}>
          <div className="card">
            <div className="card-head">
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                <span className="ico ico-brand" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', flex: 'none' }}><Icon name={source.result.kind === 'table' ? 'table' : 'file'} size={19} /></span>
                <div style={{ minWidth: 0 }}><h2 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{source.label === 'Pasted text' ? t('Pasted text') : source.label}</h2><span className="hint">{t('Check the leads below, then add them to your queue.')}</span></div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={reset}><Icon name="x" />{t('Start over')}</button>
            </div>
            <div className="card-pad stack">
              <div className="summary">
                <div className="ok"><b>{ready.length.toLocaleString()}</b><small>{t('ready to add')}</small></div>
                <div><b>{parsed.repeats.toLocaleString()}</b><small>{t(source.label === 'Pasted text' ? 'repeated in this paste' : 'repeated in this file')}</small></div>
                <div><b>{parsed.invalid.toLocaleString()}</b><small>{t('rows without a valid number')}</small></div>
                {removed.size > 0 && <div><b>{removed.size}</b><small>{t('removed by you')}</small></div>}
              </div>

              {sheet && mapping && (
                <div>
                  {source.result.sheets.length > 1 && (
                    <div className="field" style={{ maxWidth: 280 }}>
                      <label className="label" htmlFor="sheet">{t('Sheet')}</label>
                      <select id="sheet" className="select" value={sheetIndex} onChange={e => { setRemoved(new Set()); setSheetIndex(Number(e.target.value)); }}>
                        {source.result.sheets.map((s, i) => <option key={i} value={i}>{t('{name} ({n} rows)', { name: s.name, n: s.table.data.length })}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="section-title" style={{ marginBottom: 10 }}>{t('Match your columns')}</div>
                  <div className="mapping">
                    {columnSelect('phone', t('Phone number'))}
                    {columnSelect('name', t('Name'), true)}
                    {columnSelect('last', t('Last name'), true)}
                    {columnSelect('email', t('Email'), true)}
                  </div>
                  <label className="toggle" style={{ marginTop: 14 }}>
                    <input type="checkbox" checked={keepDetails} onChange={e => setKeepDetails(e.target.checked)} />
                    {t('Keep the other columns (budget, location, project…) as lead details')}
                  </label>
                  {mapping.phone < 0 && <p className="error-text" style={{ marginTop: 8 }}>{t('Choose which column has the phone numbers.')}</p>}
                </div>
              )}

              <div className="import-labels">
                <div className="field">
                  <label className="label" htmlFor="imp-source">{t('Where did these leads come from?')}</label>
                  <input id="imp-source" className="input" list="imp-sources" value={leadSource} onChange={e => setLeadSource(e.target.value)} maxLength={60} placeholder={t('e.g. Facebook ad, Website, 99acres')} />
                  <datalist id="imp-sources">{sourcesHere().map(x => <option key={x} value={x} />)}</datalist>
                  <span className="hint">{t('A “Source” column in your file wins for its rows.')}</span>
                </div>
                <div className="field">
                  <label className="label" htmlFor="imp-tags">{t('Tags for all of them (optional)')}</label>
                  <input id="imp-tags" className="input" value={leadTags} onChange={e => setLeadTags(e.target.value)} maxLength={200} placeholder={t('e.g. Diwali campaign, Pune')} />
                  <span className="hint">{t('Separate with commas. A “Tags” column is read too.')}</span>
                </div>
              </div>

              {ready.length > 0 && (
                <div className="table-wrap">
                  <table className="grid">
                    <thead><tr><th>#</th><th>{t('Name')}</th><th>{t('Phone')}</th><th>{t('Email')}</th>{detailColumns.map(c => <th key={c}>{c}</th>)}<th aria-label={t('Remove')} /></tr></thead>
                    <tbody>
                      {parsed.ready.slice(0, PREVIEW_ROWS).map((l, i) => removed.has(i) ? null : (
                        <tr key={i}>
                          <td className="num hint">{i + 1}</td>
                          <td>{l.name}</td>
                          <td className="num">{l.phone}</td>
                          <td>{l.email}</td>
                          {detailColumns.map(c => <td key={c}>{l.details?.[c]}</td>)}
                          <td><button className="btn btn-ghost btn-sm" aria-label={t('Remove {name}', { name: l.name })} onClick={() => setRemoved(r => new Set(r).add(i))}><Icon name="x" /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {parsed.ready.length > PREVIEW_ROWS && <p className="hint">{t('Showing the first {PREVIEWROWS} of {n} leads. All of them will be added.', { PREVIEWROWS: PREVIEW_ROWS, n: parsed.ready.length.toLocaleString() })}</p>}
            </div>

            <div className="save-bar">
              {admin && teamOn && team.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <label className="label" htmlFor="assign" style={{ margin: 0 }}>{t('Assign to')}</label>
                  <select id="assign" className="select" style={{ width: 200 }} value={assignTo ?? ''} onChange={e => setAssignTo(e.target.value)}>
                    {team.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === user.id ? ' ' + t('(me)') : ''}</option>)}
                    {fullAdmin && <option value="auto">{t('Share out automatically')}</option>}
                    {fullAdmin && <option value="">{t('Unassigned')}</option>}
                  </select>
                </div>
              )}
              <span className="grow" />
              {progress !== null && <div className="progress" style={{ width: 160 }}><span style={{ width: progress * 100 + '%' }} /></div>}
              <button className="btn btn-primary btn-lg" disabled={!ready.length || progress !== null || !user.access.active} onClick={addLeads}>
                {progress !== null ? <span className="spinner" /> : <Icon name="plus" />}
                {t(ready.length === 1 ? 'Add {n} lead to queue' : 'Add {n} leads to queue', { n: ready.length.toLocaleString() })}
              </button>
            </div>
          </div>
        </div>
      )}

      {!source && !done && (
        <div className="stats" style={{ marginTop: 18 }}>
          <Tip icon="table" title={t('Excel & CSV')} text={t('Any layout. We spot the name and phone columns.')} />
          <Tip icon="file" title={t('PDF')} text={t('Typed or scanned. Scans are read with OCR.')} />
          <Tip icon="image" title={t('Photos')} text={t('Snap a register or a list of visiting cards.')} />
          <Tip icon="users" title={t('Contacts & Word')} text={t('.vcf exports from your phone and .docx files.')} />
        </div>
      )}
    </>
  );
}

function Tip({ icon, title, text }) {
  return (
    <div className="card stat">
      <span className="ico ico-brand"><Icon name={icon} /></span>
      <span><strong style={{ display: 'block' }}>{title}</strong><small>{text}</small></span>
    </div>
  );
}

