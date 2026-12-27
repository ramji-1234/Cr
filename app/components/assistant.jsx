'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './icons';
import Robot from './robot';
import { api, leadsOthers, useSession, useT } from './ui';
import { setupOf } from '@/lib/industries';
import { CHAT_BOT } from '@/lib/features';
import { VOICE_STYLES, englishVoices, hasCustomVoice, hasTagVoice, listen, maySpeakNow, playClip, saveVoiceSettings, speak, stopSpeaking, voiceSettings } from './voice';

const CHAT_KEY = 'tag.crm.tagi';
const BRIEFED_KEY = 'tag.crm.briefed'; // + user id: people sharing a computer each get their own plan
const ALERTED_KEY = 'tag.crm.alerted';
const MORNING_KEY = 'tag.crm.morning';
const suggestions = meeting => ['Who do I call today?', 'Who did I miss?', 'Is anyone calling?', 'Remind me to call Rahul at 5 pm', `Book a ${meeting} with Aarav tomorrow 11 am`];

const zoneParams = () => `tzOffset=${new Date().getTimezoneOffset()}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
const todayKey = () => new Date().toLocaleDateString('en-CA');
const alerted = {
  all() { try { return JSON.parse(localStorage.getItem(ALERTED_KEY) || '{}'); } catch { return {}; } },
  has(id) { return Boolean(this.all()[id]); },
  add(id) { const all = this.all(); all[id] = Date.now(); for (const [k, t] of Object.entries(all)) if (Date.now() - t > 2 * 864e5) delete all[k]; localStorage.setItem(ALERTED_KEY, JSON.stringify(all)); },
};

// Ask TAG: the robot assistant on every page. Today view, chat with actions, voice, morning briefing and alerts.
export default function Assistant() {
  const t = useT();
  const user = useSession();
  const { terms } = setupOf(user);
  const router = useRouter();
  const admin = leadsOthers(user);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('today');
  const [plan, setPlan] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [talking, setTalking] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [morning, setMorning] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const scroller = useRef(null);
  const field = useRef(null);
  const stopListening = useRef(null);

  const loadPlan = useCallback(async () => !CHAT_BOT ? null : api('/api/ai/agenda?' + zoneParams()).then(p => { setPlan(p); return p; }).catch(() => null), []);
  const changed = useCallback(() => { loadPlan(); window.dispatchEvent(new Event('tag:changed')); }, [loadPlan]);

  const playBriefing = useCallback(p => {
    if (!p) return;
    localStorage.setItem(`${BRIEFED_KEY}.${user.id}`, todayKey());
    setMorning(false);
    // The company's recorded greeting first (if there is one), then the plan in the robot's voice.
    (async () => {
      if (p.greetingClip && await playClip(p.greetingClip.url, { onState: setTalking }) === 'stopped') return;
      await speak(p.briefing, { onState: setTalking, force: true });
    })();
  }, [user.id]);

  // Daily plan: the first time they open the CRM each day, Today opens and the plan is read out, once. It starts
  // by itself where the browser allows that; otherwise at the first tap or key press.
  useEffect(() => {
    try { setMessages(JSON.parse(sessionStorage.getItem(CHAT_KEY) || '[]')); } catch { /* fresh */ }
    if (!CHAT_BOT) return () => stopSpeaking();
    let cleanup = () => {}, gone = false;
    const begin = () => loadPlan().then(p => {
      if (!p || gone) return;
      cleanup();
      if (localStorage.getItem(`${BRIEFED_KEY}.${user.id}`) === todayKey() || localStorage.getItem(MORNING_KEY) === 'off') return;
      setOpen(true); setTab('today'); setMorning(true);
      let started = false;
      const go = () => { if (started) return; started = true; cleanup(); playBriefing(p); };
      window.addEventListener('pointerdown', go, { once: true });
      window.addEventListener('keydown', go, { once: true });
      cleanup = () => { window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
      maySpeakNow().then(ok => { if (ok && !gone) go(); });
    });
    begin();
    // Left open overnight: the new day's plan is read when they come back to it.
    let day = todayKey();
    const back = () => { if (document.visibilityState === 'visible' && todayKey() !== day) { day = todayKey(); begin(); } };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { gone = true; cleanup(); stopSpeaking(); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [loadPlan, playBriefing, user.id]);

  // Alerts: every minute, anything that just became due pops up and is spoken.
  useEffect(() => {
    let stopped = false;
    async function check() {
      const due = await api('/api/ai/alerts').catch(() => null);
      if (!due || stopped) return;
      const fresh = [
        ...due.reminders.filter(r => !alerted.has('r' + r.id)).map(r => ({ key: 'r' + r.id, kind: 'reminder', id: r.id, leadId: r.leadId, title: t('Reminder'), text: r.text, say: `Reminder. ${r.text}.` })),
        ...(due.tasks ?? []).filter(t => !alerted.has('t' + t.id)).map(item => ({ key: 't' + item.id, kind: 'task', id: item.id, leadId: item.leadId, title: t('Task due'),
          text: item.title + (item.leadName ? ' · ' + item.leadName : ''), say: `Task due. ${item.title}.` })),
        ...due.callbacks.filter(c => !alerted.has('c' + c.id + c.nextCallAt)).map(c => ({
          key: 'c' + c.id + c.nextCallAt, kind: c.meeting ? 'visit' : 'callback', leadId: c.id,
          title: c.meeting ? t('{Meeting} now', { Meeting: t(terms.Meeting) }) : t('Time to call'), text: c.name + ' · ' + c.phone,
          say: c.meeting ? `Your ${terms.meeting} with ${c.name} is now.` : `It's time to call ${c.name}.`,
        })),
      ];
      if (!fresh.length) return;
      fresh.forEach(a => alerted.add(a.key));
      setAlerts(list => [...list, ...fresh].slice(-4));
      speak(fresh.map(a => a.say).join(' '), { onState: setTalking });
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        fresh.forEach(a => new Notification(`TAG CRM · ${a.title}`, { body: a.text, icon: '/icon.png', tag: a.key }));
      }
      loadPlan();
    }
    const first = setTimeout(check, 4000);
    const timer = setInterval(check, 60000);
    return () => { stopped = true; clearTimeout(first); clearInterval(timer); };
  }, [loadPlan]);

  useEffect(() => {
    sessionStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-30)));
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);
  useEffect(() => { if (open && tab === 'chat') setTimeout(() => field.current?.focus(), 150); }, [open, tab]);
  useEffect(() => { if (open) loadPlan(); }, [open, loadPlan]);
  useEffect(() => {
    const onChange = () => loadPlan();
    window.addEventListener('tag:saved', onChange);
    const key = e => {
      if (CHAT_BOT && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); }
      if (e.key === 'Escape') { setOpen(false); stopSpeaking(); }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('tag:saved', onChange); };
  }, [loadPlan]);

  async function send(textValue, spoken = false) {
    const question = (textValue ?? input).trim();
    if (!question || busy) return;
    setTab('chat');
    const next = [...messages, { role: 'user', content: question }];
    setMessages(next); setInput(''); setBusy(true);
    try {
      const data = await api('/api/ai/chat', { method: 'POST', body: {
        messages: next.map(({ role, content }) => ({ role, content })),
        tzOffset: new Date().getTimezoneOffset(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      } });
      setMessages(m => [...m, { role: 'assistant', content: data.reply, leads: data.leads, done: data.actions?.length > 0 }]);
      if (data.actions?.length) changed();
      if (spoken || voiceSettings().replies) speak(data.reply, { onState: setTalking });
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', content: e.message, error: true }]);
    } finally { setBusy(false); }
  }

  function mic() {
    if (hearing) { stopListening.current?.(); return; }
    stopSpeaking();
    let last = '';
    const stop = listen({
      onText: (t, final) => { last = t; setInput(t); if (final) stopListening.current?.(); },
      onEnd: () => { setHearing(false); if (last.trim()) send(last, true); },
    });
    if (!stop) { setMessages(m => [...m, { role: 'assistant', content: t('Voice input works in Chrome, Edge and Safari. Please type instead.'), error: true }]); return; }
    stopListening.current = stop;
    setHearing(true);
  }

  function openLead(id) {
    router.push('/?lead=' + id);
    if (window.matchMedia('(max-width: 700px)').matches) setOpen(false);
  }

  async function finishReminder(id, key) {
    await api('/api/reminders/' + id, { method: 'PATCH', body: {} }).catch(() => {});
    if (key) setAlerts(a => a.filter(x => x.key !== key));
    changed();
  }

  async function finishTask(id) {
    await api(`/api/tasks/${id}`, { method: 'PATCH', body: { done: true } }).catch(() => {});
    changed();
  }

  const mood = busy || hearing ? 'thinking' : talking || open ? 'happy' : 'idle';
  const first = user.name.split(' ')[0];
  const urgent = plan ? plan.missed.length + plan.tasks.filter(t => t.late).length + plan.reminders.filter(r => r.late).length : 0;

  return (
    <>
      {alerts.length > 0 && (
        <div className="tag-alerts" role="status" aria-live="polite">
          {alerts.map(a => (
            <div key={a.key} className={'tag-alert rise ' + a.kind}>
              <span className="ic"><Icon name={a.kind === 'reminder' ? 'clock' : a.kind === 'task' ? 'check' : a.kind === 'visit' ? 'calendar' : 'phone'} /></span>
              <div className="grow"><strong>{a.title}</strong><small>{a.text}</small></div>
              {a.leadId && <button className="btn btn-primary btn-sm" onClick={() => { openLead(a.leadId); setAlerts(x => x.filter(y => y.key !== a.key)); }}>{t('Open')}</button>}
              {a.kind === 'reminder' && <button className="btn btn-sm" onClick={() => finishReminder(a.id, a.key)}>{t('Done')}</button>}
              {a.kind === 'task' && <button className="btn btn-sm" onClick={() => api(`/api/tasks/${a.id}`, { method: 'PATCH', body: { done: true } }).then(() => setAlerts(x => x.filter(y => y.key !== a.key))).catch(() => {})}>{t('Done')}</button>}
              <button className="icon-btn dark" onClick={() => setAlerts(x => x.filter(y => y.key !== a.key))} aria-label={t('Dismiss')}><Icon name="x" /></button>
            </div>
          ))}
        </div>
      )}

      {CHAT_BOT && <button className={'tagi-fab' + (open ? ' on' : '') + (talking ? ' talking' : '')} onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={open ? t('Close Ask TAG') : t('Ask TAG, your AI assistant')}>
        {open ? <Icon name="x" /> : <Robot className="fab-robot" mood={mood} showRing={false} label="" />}
        {!open && <span className="fab-tip">{t('Ask TAG')} <kbd>⌘K</kbd></span>}
        {!open && urgent > 0 && <span className="fab-count" aria-label={t('{urgent} need attention', { urgent })}>{urgent}</span>}
      </button>}

      {!open && talking && <button className="btn btn-sm voice-stop" onClick={stopSpeaking}><Icon name="stop" size={14} />{t('Stop voice')}</button>}

      {CHAT_BOT && open && (
        <section className="tagi-panel" role="dialog" aria-label={t('Ask TAG, AI assistant')}>
          <header>
            <span className={'tagi-face' + (talking ? ' talking' : '')}><Robot mood={mood} showRing={false} wave={false} label="" /></span>
            <div className="grow">
              <strong>{t('Ask TAG')} <span className="ai-badge">{t('AI')}</span></strong>
              <small>{hearing ? t('Listening…') : busy ? t('Thinking…') : talking ? t('Speaking…') : t('Your calling assistant')}</small>
            </div>
            <button className={'icon-btn' + (settingsOpen ? ' on' : '')} onClick={() => setSettingsOpen(s => !s)} title={t('Voice and alerts')} aria-label={t('Voice and alert settings')}><Icon name="settings" /></button>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label={t('Close')}><Icon name="x" /></button>
          </header>

          <div className="tagi-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'today'} className={tab === 'today' ? 'on' : ''} onClick={() => setTab('today')}><Icon name="calendar" size={15} />{t('Today')}</button>
            <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}><Icon name="chat" size={15} />{t('Ask')}</button>
          </div>

          <div className={'voice-bar' + (talking ? ' on' : '')}>
            <span>{talking ? t('Speaking…') : morning ? t('{greeting}, {first}! Press Start to hear today’s plan.', { greeting: t(greeting()), first }) : t('Hear today’s plan')}</span>
            {talking
              ? <button className="btn btn-sm stop" onClick={stopSpeaking}><Icon name="stop" size={14} />{t('Stop voice')}</button>
              : <button className="btn btn-primary btn-sm" disabled={!plan} onClick={() => playBriefing(plan)}><Icon name="play" size={14} />{t('Start voice')}</button>}
          </div>

          {settingsOpen && <VoiceSettings onClose={() => setSettingsOpen(false)} />}

          {tab === 'today' ? (
            <div className="tagi-body today">
              {!plan ? <span className="spinner" style={{ color: 'var(--brand)', margin: '30px auto' }} /> : <Today plan={plan} admin={admin} openLead={openLead} finishReminder={finishReminder} finishTask={finishTask} ask={send} />}
            </div>
          ) : (
            <>
              <div className="tagi-body" ref={scroller}>
                <div className="msg bot"><p>{t('Hi {first}! I’m Ask TAG. I can plan your calls, set reminders and callbacks, book {meetings} and tell you who’s calling. Type or tap the mic.', { first, meetings: t(terms.meetings) })}</p></div>
                {messages.map((m, i) => (
                  <div key={i} className={'msg ' + (m.role === 'user' ? 'me' : 'bot') + (m.error ? ' err' : '') + (m.done ? ' done' : '')}>
                    {m.done && <span className="done-tag"><Icon name="check" size={12} />{t('Done')}</span>}
                    <p>{m.role === 'user' ? m.content : t.msg(m.content)}</p>
                    {m.leads?.length > 0 && (
                      <div className="msg-leads">
                        {m.leads.map(l => (
                          <button key={l.id} onClick={() => openLead(l.id)}>
                            {l.score != null && <span className="sc">{l.score}</span>}<span className="nm">{l.name}{l.why && <small>{t.msg(l.why)}</small>}</span><Icon name="arrow" size={14} />
                          </button>
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' && !m.error && <button className="say-again" onClick={() => speak(m.content, { onState: setTalking, force: true })} aria-label={t('Read this aloud')} title={t('Read aloud')}><Icon name="speaker" size={13} /></button>}
                  </div>
                ))}
                {busy && <div className="msg bot typing"><span /><span /><span /></div>}
              </div>
              {messages.length === 0 && (
                <div className="tagi-suggest">{suggestions(terms.meeting).map(s => <button key={s} className="chip" onClick={() => send(s)}>{t.msg(s)}</button>)}</div>
              )}
              <form method="post" className="tagi-input" onSubmit={e => { e.preventDefault(); send(); }}>
                <button type="button" className={'btn mic' + (hearing ? ' on' : '')} onClick={mic} aria-label={hearing ? t('Stop listening') : t('Speak to Ask TAG')} title={t('Speak')}><Icon name="mic" /></button>
                <input ref={field} className="input" value={input} onChange={e => setInput(e.target.value)} placeholder={hearing ? t('Listening…') : t('Ask or tell me what to do…')} aria-label={t('Message Ask TAG')} maxLength={2000} />
                <button className="btn btn-primary" disabled={busy || !input.trim()} aria-label={t('Send')}><Icon name="arrow" /></button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

// "today at 5 pm" shows as "5 pm"; yesterday and other days keep their word.
const whenText = (t, when) => { const s = when.replace(/^today at /, ''), y = s.replace(/^yesterday at /, ''); return y === s ? t.msg(s) : t('Yest. {time}', { time: y }); };

function LeadLine({ l, openLead, tone }) {
  const t = useT();
  return (
    <button className={'day-row ' + (tone || '')} onClick={() => openLead(l.id)}>
      <span className="t">{l.when ? whenText(t, l.when) : l.score}</span>
      <span className="nm">{l.name}<small>{t(l.status)}{l.lastNote ? ' · ' + l.lastNote : ''}</small></span>
      <Icon name="arrow" size={14} />
    </button>
  );
}

function Today({ plan, admin, openLead, finishReminder, finishTask, ask }) {
  const t = useT();
  const calls = plan.today.filter(l => !l.meeting);
  return (
    <>
      <div className="day-stats">
        <div><b>{calls.length}</b><small>{t('To call')}</small></div>
        <div className={plan.missed.length ? 'bad' : ''}><b>{plan.missed.length}</b><small>{t('Missed')}</small></div>
        <div><b>{plan.visits.length}</b><small>{t('Visits')}</small></div>
        <div className={plan.tasks.some(t => t.late) ? 'bad' : ''}><b>{plan.tasks.length}</b><small>{t('Tasks')}</small></div>
        <div><b>{plan.callsDoneToday}</b><small>{t('Done')}</small></div>
      </div>

      {plan.focus.length > 0 && <Section title={t('Start here')} hint={t('Picked by Ask TAG')} icon="spark">{plan.focus.map((l, i) => (
        <button key={l.id} className="day-row" onClick={() => openLead(l.id)}>
          <span className="t">{i + 1}</span><span className="nm">{l.name}<small>{t.msg(l.reason.charAt(0).toUpperCase() + l.reason.slice(1))}</small></span><Icon name="arrow" size={14} />
        </button>
      ))}</Section>}
      {plan.missed.length > 0 && <Section title={t('Missed callbacks')} hint={t('Call these first')} icon="alert" tone="bad">{plan.missed.slice(0, 8).map(l => <LeadLine key={l.id} l={l} openLead={openLead} tone="bad" />)}</Section>}
      <Section title={t('To call today')} icon="phone" empty={t('No callbacks scheduled for the rest of today.')}>{calls.slice(0, 12).map(l => <LeadLine key={l.id} l={l} openLead={openLead} />)}</Section>
      {plan.visits.length > 0 && <Section title={t(plan.meetingsWord ? plan.meetingsWord.charAt(0).toUpperCase() + plan.meetingsWord.slice(1) : 'Site visits')} icon="calendar">{plan.visits.map(l => <LeadLine key={l.id} l={l} openLead={openLead} tone="visit" />)}</Section>}
      {plan.tasks.length > 0 && <Section title={t('Tasks today')} icon="check">{plan.tasks.slice(0, 12).map(item => (
        <div key={item.id} className={'day-row rem' + (item.late ? ' bad' : '')}>
          <span className="t">{item.late ? t('Overdue') : whenText(t, item.when)}</span>
          <span className="nm">{item.title}{item.leadName && <small>{item.leadName}</small>}</span>
          <button className="tick" onClick={() => finishTask(item.id)} aria-label={t('Mark done: {title}', { title: item.title })} title={t('Done')}><Icon name="check" size={14} /></button>
        </div>
      ))}</Section>}
      <Section title={t('Reminders')} icon="clock" empty={t('No reminders. Ask me: “Remind me to call Rahul at 5 pm”.')}>
        {plan.reminders.map(r => (
          <div key={r.id} className={'day-row rem' + (r.late ? ' bad' : '')}>
            <span className="t">{whenText(t, r.when)}</span>
            <span className="nm">{r.text}{r.leadName && <small>{r.leadName}</small>}</span>
            <button className="tick" onClick={() => finishReminder(r.id)} aria-label={t('Mark done: {text}', { text: r.text })} title={t('Done')}><Icon name="check" size={14} /></button>
          </div>
        ))}
      </Section>
      {plan.freshCount > 0 && <Section title={t('New leads ({freshCount})', { freshCount: plan.freshCount })} hint={t('Best first')} icon="spark">{plan.fresh.slice(0, 5).map(l => <LeadLine key={l.id} l={{ ...l, when: null }} openLead={openLead} />)}</Section>}
      {admin && plan.team && (
        <Section title={t('Team today')} icon="users">
          {plan.team.map(m => (
            <div key={m.id} className="day-row member">
              <span className={'live ' + (m.active ? 'on' : m.calls ? 'idle' : 'off')} title={m.active ? t('Calling now') : t('Not calling')} />
              <span className="nm">{m.name}<small>{m.active ? t('Calling now') : m.idleMinutes === null ? t('No calls yet') : t('Last call {n} ago', { n: m.idleMinutes < 60 ? t('{idleMinutes} min', { idleMinutes: m.idleMinutes }) : t('{n} h', { n: Math.round(m.idleMinutes / 60) }) })}{m.missed ? ` · ${t('{missed} missed', { missed: m.missed })}` : ''}</small></span>
              <span className="n">{t.rich('{calls} calls', { calls: <b>{m.calls}</b> })}</span>
            </div>
          ))}
        </Section>
      )}
      <div className="day-ask">
        {['Who did I miss?', 'Is anyone calling?', 'Remind me to call back in 1 hour'].map(s => <button key={s} className="chip" onClick={() => ask(s)}>{t(s)}</button>)}
      </div>
      {plan.tickets?.open > 0 && <Section title={t('Support')} icon="chat">{[<a key="tickets" className="day-row" href="/tickets"><span className="t">{plan.tickets.open}</span><span className="nm">{t(plan.tickets.open === 1 ? 'Ticket waiting for you' : 'Tickets waiting for you')}{plan.tickets.urgent ? <small>{t('{urgent} urgent', { urgent: plan.tickets.urgent })}</small> : null}</span><Icon name="arrow" size={14} /></a>]}</Section>}
    </>
  );
}

function Section({ title, hint, icon, tone, empty, children }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className={'day-sec ' + (tone || '')}>
      <div className="day-head"><Icon name={icon} size={14} /><strong>{title}</strong>{hint && <span>{hint}</span>}</div>
      {has ? children : <p className="hint">{empty}</p>}
    </div>
  );
}

function VoiceSettings({ onClose }) {
  const t = useT();
  const [s, setS] = useState(voiceSettings);
  const [voices, setVoices] = useState([]);
  const [custom, setCustom] = useState(false);
  const [tag, setTag] = useState(false);
  const [perm, setPerm] = useState('unsupported');
  const [morningOn, setMorningOn] = useState(true);
  useEffect(() => {
    const load = () => setVoices(englishVoices());
    load();
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.onvoiceschanged = load;
    hasCustomVoice().then(setCustom);
    hasTagVoice().then(setTag);
    setMorningOn(localStorage.getItem(MORNING_KEY) !== 'off');
    if (typeof Notification !== 'undefined') setPerm(Notification.permission);
  }, []);
  const update = next => { const all = { ...s, ...next }; setS(all); saveVoiceSettings(all); };

  return (
    <div className="voice-settings rise">
      <div className="row"><strong>{t('Voice and alerts')}</strong><button className="icon-btn dark" onClick={onClose} aria-label={t('Close settings')}><Icon name="x" /></button></div>
      <label className="switch"><input type="checkbox" checked={s.on} onChange={e => update({ on: e.target.checked })} /> {t('Speak reminders and alerts')}</label>
      <label className="switch"><input type="checkbox" checked={Boolean(s.replies)} onChange={e => update({ replies: e.target.checked })} /> {t('Read every answer aloud')}</label>
      <label className="switch"><input type="checkbox" checked={morningOn} onChange={e => { setMorningOn(e.target.checked); localStorage.setItem(MORNING_KEY, e.target.checked ? 'on' : 'off'); }} /> {t('Read out my plan once a day, when I first open the CRM')}</label>
      {custom ? (
        <p className="hint">{t('Using your own custom voice.')}</p>
      ) : (
        <>
          <label className="label" htmlFor="voice-pick">{t('Voice')}</label>
          <select id="voice-pick" className="select" value={s.picked ? s.voice : ''} onChange={e => update({ voice: e.target.value, picked: true })}>
            <option value="">{tag ? t('TAG’s own voice') : t('Best available ({name})', { name: voices[0]?.name ?? t('browser default') })}</option>
            {voices.map(v => <option key={v.voiceURI} value={v.name}>{v.name} · {v.lang}</option>)}
          </select>
        </>
      )}
      <span className="label">{t('Voice style')}</span>
      <div className="segmented small voice-style" role="radiogroup" aria-label={t('Voice style')}>
        {VOICE_STYLES.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={(s.style ?? 'normal') === id} className={(s.style ?? 'normal') === id ? 'on' : ''}
            onClick={() => { update({ style: id }); speak(id === 'robot' ? 'Deep robot voice on. I am Ask TAG.' : 'Natural voice on.', { force: true }); }}>
            {id === 'robot' && <Icon name="bolt" size={13} />}{t(label)}
          </button>
        ))}
      </div>
      {s.style === 'robot' && <p className="hint" style={{ margin: 0 }}>{custom || (tag && !(s.picked && s.voice)) ? t('This voice and recorded greetings get the full robot effect.') : t('Recorded greetings get the full robot effect (deep, metallic, echo). The built-in voice speaks deeper and slower.')}</p>}
      <label className="label" htmlFor="voice-rate">{t('Speed')}</label>
      <input id="voice-rate" type="range" min="0.8" max="1.3" step="0.05" style={{ '--at': ((s.rate - 0.8) / 0.5) * 100 + '%' }} value={s.rate} onChange={e => update({ rate: Number(e.target.value) })} />
      <div className="row">
        <button className="btn btn-sm" onClick={() => speak('Hello! I am Ask TAG. Your first call today is at eleven.', { force: true })}><Icon name="speaker" />{t('Test voice')}</button>
        {perm === 'default' && <button className="btn btn-sm" onClick={() => Notification.requestPermission().then(setPerm)}><Icon name="bell" />{t('Allow desktop alerts')}</button>}
        {perm === 'granted' && <span className="hint">{t('Desktop alerts on')}</span>}
      </div>
    </div>
  );
}
