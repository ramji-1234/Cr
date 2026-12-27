import { Fragment, createElement } from 'react';
// Translation: the English text is the key. t('Call queue') gives the chosen language's words, or the English
// when there's no translation yet, so screens can be translated a batch at a time.
// Values go in with {name}: t('Hello, {name}', { name }). Counts use separate keys (e.g. '1 day left' / '{n} days left').
// t.rich: the same, when a value is an element: t.rich('Sent to {who}', { who: <b>{name}</b> }).
// t.msg: a finished sentence that came from the server ("3 leads moved to Ravi."). It finds the key '{n} leads moved to {name}.'
// and keeps the values. Only for the app's own messages, never for something a person typed.
// One English word, two meanings: t('Open') on a button and t('Open~status') for a deal that isn't closed. English shows both as "Open".
const plain = text => text.replace(/~[a-z]+$/, '');
export function makeT(dict) {
  const d = dict ?? {};
  function t(text, vars) {
    if (typeof text !== 'string') return text;
    let out = d[text] ?? plain(text);
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
    return out;
  }
  t.rich = (text, vars = {}) => (d[text] ?? plain(text)).split(/(\{\w+\})/).map((part, i) => {
    const k = /^\{(\w+)\}$/.exec(part)?.[1];
    return createElement(Fragment, { key: i }, k && k in vars ? vars[k] : part);
  });
  let patterns;
  t.msg = (text, letters = 6) => {
    if (typeof text !== 'string' || !text) return text;
    if (d[text]) return d[text];
    patterns ??= Object.keys(d).filter(k => /\{\w+\}/.test(k)).map(k => ({ k, solid: k.replace(/\{\w+\}/g, '').replace(/[^A-Za-z]/g, '').length }))
      .sort((a, b) => b.solid - a.solid);
    for (const p of patterns) {
      if (p.solid < letters) break; // too few words of its own: it would match almost anything
      if (!p.re) {
        p.names = [];
        p.re = new RegExp('^' + p.k.split(/(\{\w+\})/).map(x => {
          const name = /^\{(\w+)\}$/.exec(x)?.[1];
          if (!name) return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          p.names.push(name);
          return '(.+?)';
        }).join('') + '$', 's');
      }
      const m = p.re.exec(text);
      if (m) return t(p.k, Object.fromEntries(p.names.map((name, i) => [name, d[m[i + 1]] ?? m[i + 1]])));
    }
    return text;
  };
  return t;
}
// "1 day left" / "3 days left": picks the key by count, then fills in {n}.
export const plural = (t, n, one, many) => t(n === 1 ? one : many, { n });
// "Chrome on Mac" (lib/devices.js) in the person's language.
export const deviceName = (t, label) => { const [app, os] = String(label ?? '').split(' on '); return os ? t('{app} on {os}', { app, os }) : t(label); };
