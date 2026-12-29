'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { Empty, Modal, api, isAdmin, useSession, useToast, useT } from '../../components/ui';
import { nameFromFile, readBrochure, shrinkImage, sizeText, uploadFile } from '../../components/media';
import ShareDialog, { MAX_TOGETHER } from '../share';
import { setupOf } from '@/lib/industries';
import { dateLang } from '@/lib/i18n/languages';

const dateText = iso => new Date(iso).toLocaleDateString(dateLang('en-IN'), { day: 'numeric', month: 'short', year: 'numeric' });
const toDate = iso => (iso ? new Date(iso).toLocaleDateString('en-CA') : '');
const endOfDay = value => (value ? new Date(value + 'T23:59:59').toISOString() : null);
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name);

// Reads a brochure and asks Ask TAG to fill in the details. Returns { cover, details }.
async function understand(file) {
  const { cover, text } = await readBrochure(file);
  let details = null;
  if (text.length > 40) details = await api('/api/ai/property', { method: 'POST', body: { text, fileName: file.name } }).catch(() => null);
  return { cover, details };
}

export default function Brochures() {
  const t = useT();
  const user = useSession();
  const T = setupOf(user).terms;
  const toast = useToast();
  const admin = isAdmin(user);
  const canWork = user.access.active;
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // property, or {} for a new one
  const [sharing, setSharing] = useState(null);
  const [sending, setSending] = useState(false); // “Send properties”: choose them in the window
  const [chosen, setChosen] = useState([]); // ids ticked to send together
  const [together, setTogether] = useState(false);
  const [linking, setLinking] = useState(null);
  const [adding, setAdding] = useState(false); // the "Add brochure" dialog
  const [removing, setRemoving] = useState(null);
  const [queue, setQueue] = useState([]); // bulk upload progress
  const [dragging, setDragging] = useState(false);
  const bulkInput = useRef(null);

  const load = useCallback(() => api('/api/properties').then(d => { setItems(d.properties); return d.properties; }).catch(e => { toast(e.message, true); setItems([]); }), [toast]);
  useEffect(() => { load(); }, [load]);

  const picked = chosen.map(id => items?.find(p => p.id === id)).filter(p => p && !p.expired);
  function tick(p) {
    if (chosen.includes(p.id)) setChosen(chosen.filter(id => id !== p.id));
    else if (picked.length >= MAX_TOGETHER) toast(t('You can send up to {MAXTOGETHER} together.', { MAXTOGETHER: MAX_TOGETHER }), true);
    else setChosen([...picked.map(x => x.id), p.id]);
  }

  const mine = p => admin || p.createdBy === user.id;
  const counts = useMemo(() => ({ active: items?.filter(p => !p.expired).length ?? 0, expired: items?.filter(p => p.expired).length ?? 0 }), [items]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (items ?? []).filter(p => (filter === 'all' || (filter === 'expired') === p.expired)
      && (!q || [p.name, p.kind, p.location, p.price, ...p.features].join(' ').toLowerCase().includes(q)));
  }, [items, filter, search]);

  // Many brochures at once: one property per PDF, details read from the brochure, first page as cover.
  async function bulk(files) {
    const pdfs = [...files].filter(isPdf);
    if (!pdfs.length) { toast(t('Choose PDF brochures. Add photos inside a {item}.', { item: t(T.item) }), true); return; }
    if (!canWork) { toast(t('Your plan has ended. Renew to add brochures.'), true); return; }
    const jobs = pdfs.map((f, i) => ({ key: Date.now() + '-' + i, name: nameFromFile(f.name), file: f, state: 'waiting', progress: 0 }));
    setQueue(q => [...q.filter(j => j.state !== 'done'), ...jobs]);
    const set = (key, patch) => setQueue(q => q.map(j => (j.key === key ? { ...j, ...patch } : j)));
    for (const job of jobs) {
      try {
        set(job.key, { state: 'reading' });
        const { cover, details } = await understand(job.file);
        const name = details?.name?.trim() || job.name;
        set(job.key, { state: 'uploading', name });
        const { property } = await api('/api/properties', { method: 'POST', body: {
          name, kind: details?.kind ?? '', price: details?.price ?? '', location: details?.location ?? '',
          features: details?.features ?? [], description: details?.description ?? '',
        } });
        await uploadFile(property.id, job.file, 'brochure', p => set(job.key, { progress: p * 0.9 }));
        if (cover) await uploadFile(property.id, cover, 'image').catch(() => {});
        set(job.key, { state: 'done', progress: 1 });
      } catch (e) {
        set(job.key, { state: 'error', error: e.message });
      }
      load();
    }
    setTimeout(() => setQueue(q => q.filter(j => j.state !== 'done')), 4000);
  }

  // Brochures for a property that's already in the library.
  async function attach(property, files) {
    const pdfs = [...files].filter(isPdf);
    if (!pdfs.length) { toast(t('Brochures must be PDF files.'), true); return false; }
    let done = 0;
    for (const f of pdfs) {
      try {
        await uploadFile(property.id, f, 'brochure');
        done++;
        if (!property.images.length && done === 1) { const { cover } = await readBrochure(f).catch(() => ({})); if (cover) await uploadFile(property.id, cover, 'image').catch(() => {}); }
      } catch (e) { toast(e.message, true); }
    }
    await load();
    if (done) toast(t(done === 1 ? '{done} brochure added to {name}' : '{done} brochures added to {name}', { done, name: property.name }));
    return done > 0;
  }

  async function remove(p) {
    try {
      await api(`/api/properties/${p.id}`, { method: 'DELETE' });
      setItems(list => list.filter(x => x.id !== p.id));
      toast(t('{name} deleted', { name: p.name }));
    } catch (e) { toast(e.message, true); }
    setRemoving(null);
  }

  return (
    <div className="page brochures-page"
      onDragOver={e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={e => { if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); if (!editing) bulk(e.dataTransfer.files); }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('{Item} library', { Item: t(T.Item) })}</div>
          <h1>{t(T.catalog)}</h1>
          <p className="sub">{t(T.places ? 'Keep every {item}’s brochures, photos, highlights and location in one place, and send it all in one link.' : 'Keep every {item}’s brochures, photos, highlights and price in one place, and send it all in one link.', { item: t(T.item) })}</p>
        </div>
        <div className="head-actions">
          {T.places && counts.active > 0 && <button className="btn btn-lg" disabled={!canWork} onClick={() => setSending(true)}><Icon name="whatsapp" />{t('Send properties')}</button>}
          <button className="btn btn-lg" disabled={!canWork || items === null} onClick={() => setAdding(true)}><Icon name="file" />{t('Add brochure')}</button>
          <button className="btn btn-primary btn-lg" disabled={!canWork} onClick={() => setEditing({})}><Icon name="plus" />{t('Add {item}', { item: t(T.item) })}</button>
          <input ref={bulkInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { bulk(e.target.files); e.target.value = ''; }} />
        </div>
      </div>

      {queue.length > 0 && (
        <div className="card upload-queue" role="status" aria-live="polite">
          <div className="section-title"><Icon name="upload" size={14} />{t(queue.length === 1 ? 'Adding {n} brochure' : 'Adding {n} brochures', { n: queue.length })}</div>
          {queue.map(j => (
            <div key={j.key} className={'q-row ' + j.state}>
              <Icon name={j.state === 'done' ? 'check' : j.state === 'error' ? 'alert' : 'file'} size={16} />
              <span className="grow"><strong>{j.name}</strong><small>{j.state === 'waiting' ? t('Waiting…') : j.state === 'reading' ? t('Ask TAG is reading the brochure…') : j.state === 'uploading' ? t('Uploading {round}%', { round: Math.round(j.progress * 100) }) : j.state === 'done' ? t('Added') : t.msg(j.error)}</small></span>
              {(j.state === 'uploading' || j.state === 'reading') && <span className="bar"><span style={{ width: `${Math.max(6, j.progress * 100)}%` }} /></span>}
            </div>
          ))}
        </div>
      )}

      <div className="lib-tools">
        <div className="segmented">
          <button className={filter === 'active' ? 'on' : ''} onClick={() => setFilter('active')}>{t.rich('Available {active}', { active: <span className="count">{counts.active}</span> })}</button>
          <button className={filter === 'expired' ? 'on' : ''} onClick={() => setFilter('expired')}>{t.rich('Ended {expired}', { expired: <span className="count">{counts.expired}</span> })}</button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>{t('All')}</button>
        </div>
        <div className="search lib-search"><Icon name="search" size={16} /><input className="input" value={search} onChange={e => setSearch(e.target.value)} placeholder={T.places ? t('Search name, location, BHK, price…') : t('Search name, type, price, highlights…')} aria-label={t('Search {items}', { items: t(T.items) })} /></div>
      </div>

      {picked.length > 0 ? (
        <div className="bulk-bar send-bar">
          <strong aria-live="polite">{t('{n} {item} chosen', { n: picked.length, item: t(picked.length === 1 ? T.item : T.items) })}</strong>
          <span className="grow" />
          <button className="btn btn-wa" onClick={() => setTogether(true)}><Icon name="whatsapp" />{picked.length === 1 ? t('Send it') : t('Send together')}</button>
          <button className="btn" onClick={() => setChosen([])}>{t('Clear')}</button>
        </div>
      ) : canWork && counts.active > 1 && <p className="hint send-tip">{t('Tick two or more {items} to send them together in one link.', { items: t(T.items) })}</p>}

      {items === null ? <div className="lib-grid">{[0, 1, 2].map(i => <div key={i} className="card prop-card skeleton" />)}</div>
        : shown.length === 0 ? (
          items.length === 0 ? (
            <button className={'card drop-big' + (dragging ? ' over' : '')} onClick={() => canWork && bulkInput.current?.click()}>
              <span className="drop-ic"><Icon name={T.places ? 'building' : 'file'} /></span>
              <strong>{t('Drop your {item} brochures here', { item: t(T.places) ? 'project' : T.item })}</strong>
              <span>{t(T.places ? 'Add as many PDFs as you like. Ask TAG reads each one, fills in the BHK, price and highlights, and uses the first page as the cover.' : 'Add as many PDFs as you like. Ask TAG reads each one, fills in the type, price and highlights, and uses the first page as the cover.')}</span>
              <span className="btn btn-primary">{t('Choose brochures')}</span>
            </button>
          ) : <Empty icon="search" title={t('Nothing matches')}>{t(filter === 'active' ? 'Try another word, or look under Ended.' : 'Try another word, or look under Available.')}</Empty>
        ) : (
          <div className="lib-grid">
            {shown.map(p => (
              <article key={p.id} className={'card prop-card rise' + (p.expired ? ' ended' : '') + (chosen.includes(p.id) ? ' chosen-card' : '')}>
                <div className="prop-cover">
                  {p.coverId ? <img src={`/api/files/${p.coverId}`} alt={t('Cover of {name}', { name: p.name })} loading="lazy" /> : <span className="ph"><Icon name="building" /></span>}
                  <span className={'keep-tag' + (p.expired ? ' ended' : '')}>{p.expired ? t('Ended') : p.keepUntil ? t('Until {date}', { date: dateText(p.keepUntil) }) : t('Long term')}</span>
                </div>
                {!p.expired && canWork && (
                  <button type="button" className="tick-card" role="checkbox" aria-checked={chosen.includes(p.id)} aria-label={t('Choose {name} to send', { name: p.name })} onClick={() => tick(p)}>
                    {t.rich('{includes}Select', { includes: <span className="tick">{chosen.includes(p.id) && <Icon name="check" size={16} />}</span> })}
                  </button>
                )}
                <div className="prop-body">
                  <h3>{p.name}</h3>
                  {p.kind && <div className="prop-kind">{p.kind}</div>}
                  <div className="prop-meta">
                    {p.location && <span><Icon name="pin" size={14} />{p.location}</span>}
                    {p.price && <span className="price">{p.price}</span>}
                  </div>
                  {p.features.length > 0 && <div className="prop-tags">{p.features.slice(0, 3).map(f => <span key={f}>{f}</span>)}{p.features.length > 3 && <span>+{p.features.length - 3}</span>}</div>}
                  <div className="prop-stats">
                    <span><Icon name="file" size={13} />{t(p.brochures.length === 1 ? '{n} brochure' : '{n} brochures', { n: p.brochures.length })}</span>
                    <span><Icon name="image" size={13} />{t(p.images.length === 1 ? '{n} photo' : '{n} photos', { n: p.images.length })}</span>
                    <span title={t('Times sent on WhatsApp, and times customers opened the page')}><Icon name="share" size={13} />{t('Sent {shares} · Opened {opens}', { shares: p.shares, opens: p.opens })}</span>
                  </div>
                </div>
                <div className="prop-actions">
                  <button className="btn btn-wa" disabled={p.expired || !canWork} onClick={() => setSharing(p)} title={p.expired ? t('This listing has ended. Edit it to extend the date.') : ''}><Icon name="whatsapp" />{t('Share')}</button>
                  <button className="btn" disabled={p.expired || !canWork} onClick={() => setLinking(p)} title={p.expired ? t('This listing has ended. Edit it to extend the date.') : t('A link you can send to anyone')}><Icon name="share" />{t('Get link')}</button>
                  {p.brochures[0] && <a className="icon-btn dark" href={`/api/files/${p.brochures[0].id}`} target="_blank" rel="noopener noreferrer" aria-label={t('Open the brochure of {name}', { name: p.name })} title={t('Open brochure')}><Icon name="eye" /></a>}
                  <span className="grow" />
                  {mine(p) && <button className="icon-btn dark" onClick={() => setEditing(p)} aria-label={t('Edit {name}', { name: p.name })} title={t('Edit')}><Icon name="edit" /></button>}
                  {mine(p) && <button className="icon-btn dark danger" onClick={() => setRemoving(p)} aria-label={t('Delete {name}', { name: p.name })} title={t('Delete')}><Icon name="trash" /></button>}
                </div>
              </article>
            ))}
          </div>
        )}

      {dragging && !editing && <div className="drop-overlay"><div><Icon name="upload" /><strong>{t('Drop brochures to add them')}</strong><span>{t('One {item} per PDF', { item: t(T.item) })}</span></div></div>}

      {editing && <Editor property={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => load()} />}
      {linking && <LinkDialog property={linking} onClose={() => setLinking(null)} />}
      {adding && <AddBrochure items={items.filter(mine)} onClose={() => setAdding(false)} onNew={files => { setAdding(false); bulk(files); }} onAttach={attach} />}
      {sending && <ShareDialog onClose={() => setSending(false)} onSent={() => load()} />}
      {sharing && <ShareDialog property={sharing} onClose={() => setSharing(null)} onSent={() => load()} />}
      {together && picked.length > 0 && <ShareDialog chosen={picked} onClose={() => setTogether(false)} onSent={() => { setChosen([]); load(); }} />}
      {removing && (
        <Modal title={t('Delete {name}?', { name: removing.name })} onClose={() => setRemoving(null)}>
          <p className="hint">{t('Its brochures and photos are deleted, and links already sent on WhatsApp will stop working. This can’t be undone.')}</p>
          <div className="row">
            <button className="btn" onClick={() => setRemoving(null)}>{t('Cancel')}</button>
            <button className="btn btn-danger" onClick={() => remove(removing)}><Icon name="trash" />{t('Delete')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Add brochure: to a property already in the library, or a new one made from each PDF.
function AddBrochure({ items, onClose, onNew, onAttach }) {
  const t = useT();
  const T = setupOf(useSession()).terms;
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  async function chosen(list) {
    const files = [...list];
    if (!files.length) return;
    const property = items.find(p => p.id === target);
    if (!property) { onNew(files); return; }
    setBusy(true);
    if (await onAttach(property, files)) onClose(); else setBusy(false);
  }
  return (
    <Modal title={t('Add brochure')} onClose={busy ? undefined : onClose}>
      <label className="label" htmlFor="ab-target">{t('Which {item} is it for?', { item: t(T.item) })}</label>
      <select id="ab-target" className="select" value={target} disabled={busy} onChange={e => setTarget(e.target.value)}>
        <option value="">{t('New {item} (read from the brochure)', { item: t(T.item) })}</option>
        {items.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <p className="hint" style={{ marginTop: 8 }}>{target ? t('The brochure goes with this {item}, so one link shows both.', { item: t(T.item) }) : t('Choose one or more PDFs. Ask TAG reads each one and makes a {item} from it.', { item: t(T.item) })}</p>
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { chosen(e.target.files); e.target.value = ''; }} />
      <div className="row">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => input.current?.click()}>{busy ? <span className="spinner" /> : <Icon name="upload" />}{busy ? t('Uploading…') : t('Choose PDF')}</button>
      </div>
    </Modal>
  );
}

// Links to send anywhere: the page with everything, or only the PDF. Not tied to a lead.
function LinkDialog({ property, onClose }) {
  const t = useT();
  const toast = useToast();
  const T = setupOf(useSession()).terms;
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true;
    api(`/api/properties/${property.id}/share`, { method: 'POST', body: {} }).then(d => live && setUrl(d.share.url)).catch(e => { if (live) { toast(e.message, true); onClose(); } });
    return () => { live = false; };
  }, [property.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const has = property.brochures.length > 0;
  const links = [
    { key: 'page', title: has ? t('{Item} and brochure together', { Item: t(T.Item) }) : t('{Item} page', { Item: t(T.Item) }), hint: t(has ? property.location || property.mapUrl ? 'Details, photos, brochure and map on one page.' : 'Details, photos, brochure on one page.' : property.location || property.mapUrl ? 'Details, photos and map on one page.' : 'Details, photos on one page.'), url },
    ...property.brochures.map(b => ({ key: b.id, title: t('Only the brochure'), hint: b.name, url: url && `${url}/f/${b.id}` })),
  ];
  const copy = link => {
    const failed = () => toast(t('This browser didn’t allow copying. Press and hold the link to copy it.'), true);
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => toast(t('Link copied')), failed); else failed();
  };
  return (
    <Modal title={t('Link for {name}', { name: property.name })} onClose={onClose}>
      <p className="hint" style={{ margin: 0 }}>{t('Anyone with the link can open it. No sign-in needed.')}</p>
      <ul className="link-list">
        {links.map(l => (
          <li key={l.key}>
            <strong>{l.title}</strong><small>{l.hint}</small>
            <div className="link-line">
              <input className="input" readOnly value={l.url || t('Making the link…')} onFocus={e => e.target.select()} aria-label={l.title} />
              <button type="button" className="btn btn-primary" disabled={!l.url} onClick={() => copy(l.url)}><Icon name="copy" />{t('Copy')}</button>
            </div>
          </li>
        ))}
      </ul>
      {!has && <p className="hint">{t('No brochure on this {item} yet. Use “Add brochure” to put one with it.', { item: t(T.item) })}</p>}
      <div className="row"><button type="button" className="btn" onClick={onClose}>{t('Done')}</button></div>
    </Modal>
  );
}

function Editor({ property, onClose, onSaved }) {
  const t = useT();
  const toast = useToast();
  const T = setupOf(useSession()).terms;
  const [form, setForm] = useState(() => ({
    name: property?.name ?? '', kind: property?.kind ?? '', price: property?.price ?? '', location: property?.location ?? '',
    mapUrl: property?.mapUrl ?? '', features: (property?.features ?? []).join('\n'), description: property?.description ?? '',
    term: property?.keepUntil ? 'short' : 'long', keepUntil: toDate(property?.keepUntil),
  }));
  const [files, setFiles] = useState({ brochures: property?.brochures ?? [], images: property?.images ?? [] });
  const [coverId, setCoverId] = useState(property?.coverId ?? null);
  const [staged, setStaged] = useState([]); // { key, file, kind, url }
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const brochureInput = useRef(null);
  const imageInput = useRef(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const stagedRef = useRef(staged);
  stagedRef.current = staged;
  useEffect(() => () => stagedRef.current.forEach(s => s.url && URL.revokeObjectURL(s.url)), []);

  async function addBrochures(list) {
    const pdfs = [...list].filter(isPdf);
    if (!pdfs.length) { toast(t('Brochures must be PDF files.'), true); return; }
    setStaged(s => [...s, ...pdfs.map((file, i) => ({ key: `b${Date.now()}${i}`, file, kind: 'brochure' }))]);
    // Fill empty fields from the first brochure, and use its first page as a cover if there are no photos.
    const empty = !form.kind && !form.price && !form.location && !form.features.trim();
    const needCover = !files.images.length && !staged.some(s => s.kind === 'image');
    if (!empty && !needCover) return;
    setBusy('reading');
    const { cover, details } = await understand(pdfs[0]);
    if (cover && needCover) setStaged(s => [...s, { key: 'c' + Date.now(), file: cover, kind: 'image', url: URL.createObjectURL(cover) }]);
    if (details && empty) {
      setForm(f => ({
        ...f, name: f.name || details.name || nameFromFile(pdfs[0].name), kind: details.kind || f.kind, price: details.price || f.price,
        location: details.location || f.location, features: details.features?.length ? details.features.join('\n') : f.features,
        description: f.description || details.description || '',
      }));
      setNote(t('Ask TAG filled in the details from the brochure. Please check them.'));
    } else if (!form.name) set('name', nameFromFile(pdfs[0].name));
    setBusy('');
  }

  async function addImages(list) {
    const pics = [...list].filter(isImage);
    if (!pics.length) { toast(t('Choose JPG, PNG or WebP photos.'), true); return; }
    setBusy('photos');
    const small = await Promise.all(pics.map(f => shrinkImage(f)));
    setStaged(s => [...s, ...small.map((file, i) => ({ key: `i${Date.now()}${i}`, file, kind: 'image', url: URL.createObjectURL(file) }))]);
    setBusy('');
  }

  async function removeFile(f) {
    if (!property) return;
    try {
      await api(`/api/properties/${property.id}/files/${f.id}`, { method: 'DELETE' });
      setFiles(x => ({ brochures: x.brochures.filter(b => b.id !== f.id), images: x.images.filter(b => b.id !== f.id) }));
      if (coverId === f.id) setCoverId(null);
      onSaved();
    } catch (e) { toast(e.message, true); }
  }

  async function save(e) {
    e.preventDefault();
    if (!form.name.trim()) { toast(t('Give the {item} a name.', { item: t(T.item) }), true); return; }
    if (form.term === 'short' && !form.keepUntil) { toast(t('Choose the date to keep it until.'), true); return; }
    setBusy('saving');
    try {
      const body = {
        name: form.name, kind: form.kind, price: form.price, location: form.location, mapUrl: form.mapUrl,
        features: form.features.split('\n'), description: form.description,
        keepUntil: form.term === 'short' ? endOfDay(form.keepUntil) : null,
      };
      if (property && coverId !== property.coverFileId) body.coverFileId = coverId;
      const { property: saved } = property
        ? await api(`/api/properties/${property.id}`, { method: 'PATCH', body })
        : await api('/api/properties', { method: 'POST', body });
      let failed = 0;
      for (let i = 0; i < staged.length; i++) {
        setBusy(t('Uploading {n} of {n2}…', { n: i + 1, n2: staged.length }));
        await uploadFile(saved.id, staged[i].file, staged[i].kind).catch(err => { failed++; toast(err.message, true); });
      }
      onSaved();
      if (!failed) { toast(property ? t('Saved') : t('{name} added', { name: saved.name })); onClose(); }
      else setBusy('');
    } catch (err) { toast(err.message, true); setBusy(''); }
  }

  const stagedBrochures = staged.filter(s => s.kind === 'brochure');
  const stagedImages = staged.filter(s => s.kind === 'image');
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <Modal title={property ? t('Edit {name}', { name: property.name }) : t('Add a {item}', { item: t(T.item) })} onClose={busy ? undefined : onClose} wide>
      <form method="post" className="prop-form" onSubmit={save}>
        {note && <p className="ai-note"><Icon name="spark" size={14} />{t.msg(note)}</p>}
        <div className="form-grid">
          <div className="full"><label className="label" htmlFor="pf-name">{t('{Item} name', { Item: t(T.Item) })}</label><input id="pf-name" className="input" value={form.name} onChange={e => set('name', e.target.value)} placeholder={T.places ? t('e.g. Skyline Residency') : t('The name customers know it by')} required maxLength={140} /></div>
          <div><label className="label" htmlFor="pf-kind">{t('Type')}</label><input id="pf-kind" className="input" value={form.kind} onChange={e => set('kind', e.target.value)} placeholder={t(T.kindHint)} maxLength={140} /></div>
          <div><label className="label" htmlFor="pf-price">{t('Price')}</label><input id="pf-price" className="input" value={form.price} onChange={e => set('price', e.target.value)} placeholder={t(T.priceHint)} maxLength={100} /></div>
          {(T.places || form.location || form.mapUrl) && <>
          <div><label className="label" htmlFor="pf-loc">{t('Location')}</label><input id="pf-loc" className="input" value={form.location} onChange={e => set('location', e.target.value)} placeholder={t('Baner, Pune')} maxLength={300} /></div>
          <div><label className="label" htmlFor="pf-map">{t('Google Maps link')} <span className="opt">{t('optional')}</span></label><input id="pf-map" className="input" value={form.mapUrl} onChange={e => set('mapUrl', e.target.value)} placeholder="https://maps.app.goo.gl/…" inputMode="url" /></div>
          </>}
          <div className="full"><label className="label" htmlFor="pf-feat">{t('Highlights')} <span className="opt">{t('one per line')}</span></label><textarea id="pf-feat" className="textarea" rows={4} value={form.features} onChange={e => set('features', e.target.value)} placeholder={T.places ? t('Clubhouse and swimming pool\n5 min from Hinjewadi IT park\nRERA: P52100012345') : t('What makes it worth buying\nWhat’s included\nOffer or discount')} /></div>
          <div className="full"><label className="label" htmlFor="pf-desc">{t('About the {item}', { item: t(T.places ? 'project' : T.item) })} <span className="opt">{t('optional')}</span></label><textarea id="pf-desc" className="textarea" rows={2} value={form.description} onChange={e => set('description', e.target.value)} maxLength={4000} /></div>
          <div className="full keep-row">
            <span className="label" style={{ margin: 0 }}>{t('Keep it')}</span>
            <label className="radio"><input type="radio" name="term" checked={form.term === 'long'} onChange={() => set('term', 'long')} /> {t('Long term')}</label>
            <label className="radio"><input type="radio" name="term" checked={form.term === 'short'} onChange={() => set('term', 'short')} /> {t('Short term, until')}</label>
            <input type="date" className="input" value={form.keepUntil} min={today} onChange={e => { set('keepUntil', e.target.value); set('term', 'short'); }} aria-label={t('Keep until date')} />
          </div>
        </div>

        <div className="file-block">
          <div className="fb-head"><strong><Icon name="file" size={15} />{t('Brochures')}</strong><button type="button" className="btn btn-sm" onClick={() => brochureInput.current?.click()}><Icon name="plus" />{t('Add PDFs')}</button></div>
          <input ref={brochureInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { addBrochures(e.target.files); e.target.value = ''; }} />
          {files.brochures.length + stagedBrochures.length === 0 ? <p className="hint">{t('No brochure yet. Add one or more PDFs.')}</p> : (
            <ul className="file-list">
              {files.brochures.map(f => (
                <li key={f.id}><Icon name="file" size={16} /><a href={`/api/files/${f.id}`} target="_blank" rel="noopener noreferrer" className="grow">{f.name}</a><small>{sizeText(f.size)}</small>
                  <button type="button" className="icon-btn dark danger" onClick={() => removeFile(f)} aria-label={t('Remove {name}', { name: f.name })}><Icon name="trash" /></button></li>
              ))}
              {stagedBrochures.map(s => (
                <li key={s.key} className="new"><Icon name="file" size={16} /><span className="grow">{s.file.name}</span><small>{t('{sizeText} · new', { sizeText: sizeText(s.file.size) })}</small>
                  <button type="button" className="icon-btn dark" onClick={() => setStaged(x => x.filter(y => y.key !== s.key))} aria-label={t('Remove {name}', { name: s.file.name })}><Icon name="x" /></button></li>
              ))}
            </ul>
          )}
        </div>

        <div className="file-block">
          <div className="fb-head"><strong><Icon name="image" size={15} />{t('Photos')}</strong><button type="button" className="btn btn-sm" onClick={() => imageInput.current?.click()}><Icon name="plus" />{t('Add photos')}</button></div>
          <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => { addImages(e.target.files); e.target.value = ''; }} />
          {files.images.length + stagedImages.length === 0 ? <p className="hint">{t('No photos yet. The first photo is the cover.')}</p> : (
            <div className="thumbs">
              {files.images.map(f => (
                <figure key={f.id} className={(coverId ?? files.images[0]?.id) === f.id ? 'cover' : ''}>
                  <img src={`/api/files/${f.id}`} alt={f.name} />
                  <button type="button" className="t-cover" onClick={() => setCoverId(f.id)} title={t('Use as cover')} aria-label={t('Use as cover')}><Icon name="star" size={14} /></button>
                  <button type="button" className="t-del" onClick={() => removeFile(f)} title={t('Remove')} aria-label={t('Remove {name}', { name: f.name })}><Icon name="trash" size={14} /></button>
                </figure>
              ))}
              {stagedImages.map(s => (
                <figure key={s.key} className="new">
                  <img src={s.url} alt={s.file.name} />
                  <span className="t-new">{t('New')}</span>
                  <button type="button" className="t-del" onClick={() => setStaged(x => x.filter(y => y.key !== s.key))} aria-label={t('Remove {name}', { name: s.file.name })}><Icon name="x" size={14} /></button>
                </figure>
              ))}
            </div>
          )}
        </div>

        <div className="row">
          {busy && busy !== 'saving' && <span className="hint grow">{busy === 'reading' ? t('Ask TAG is reading the brochure…') : busy === 'photos' ? t('Preparing photos…') : t.msg(busy)}</span>}
          <button type="button" className="btn" onClick={onClose} disabled={Boolean(busy)}>{t('Cancel')}</button>
          <button className="btn btn-primary" disabled={Boolean(busy)}>{busy ? <span className="spinner" /> : <Icon name="check" />}{property ? t('Save changes') : t('Add {item}', { item: t(T.item) })}</button>
        </div>
      </form>
    </Modal>
  );
}
