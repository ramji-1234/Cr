// Which words does each language still need?   node lib/i18n/source/check.mjs            a count per language
//                                              node lib/i18n/source/check.mjs ta         the missing English texts of one language
//                                              node lib/i18n/source/check.mjs --all      every key, as JSON
// Keys come from three places: t('…'), t.rich, t.msg and titleIn in the screens; the messages the server sends
// (fail('…'), error: '…'); and more-keys.json: labels kept in lists (stages, fields, permissions…) that reach t() as a variable.
// It also checks that each translation keeps its {values}, and that guest-words.js has every word the customer pages need.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { abroadKeys } from '../abroad.js';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const { parse } = require(path.join(root, 'node_modules/next/dist/compiled/babel/parser'));
const loaded = require(path.join(root, 'node_modules/next/dist/compiled/babel/traverse'));
const traverse = loaded.default ?? loaded;

const files = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.jsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const json = f => JSON.parse(read('lib/i18n/' + f));

// The texts an expression can be: 'a', x ? 'a' : 'b', x || 'a', `Hello ${name}` (as 'Hello {name}').
function texts(n, src) {
  if (!n) return [];
  if (n.type === 'StringLiteral') return [n.value];
  if (n.type === 'ConditionalExpression') return [...texts(n.consequent, src), ...texts(n.alternate, src)];
  if (n.type === 'LogicalExpression') return [...texts(n.left, src), ...texts(n.right, src)];
  if (n.type === 'TemplateLiteral') {
    // "{n} lead" / "{n} leads": both words of a small choice inside the sentence become their own key.
    const i = n.expressions.findIndex(e => e.type === 'ConditionalExpression' && e.consequent.type === 'StringLiteral' && e.alternate.type === 'StringLiteral');
    if (i >= 0) return [n.expressions[i].consequent.value, n.expressions[i].alternate.value].flatMap(v => {
      const q = n.quasis.map(x => ({ value: { cooked: x.value.cooked } }));
      q.splice(i, 2, { value: { cooked: q[i].value.cooked + v + q[i + 1].value.cooked } });
      return texts({ ...n, quasis: q, expressions: n.expressions.filter((_, j) => j !== i) }, src);
    });
    const used = {};
    const name = e => { const m = /([A-Za-z]\w*)\)*$/.exec(src.slice(e.start, e.end))?.[1] ?? 'x'; used[m] = (used[m] ?? 0) + 1; return used[m] > 1 ? m + used[m] : m; };
    return [n.quasis.map((q, i) => q.value.cooked + (n.expressions[i] ? `{${name(n.expressions[i])}}` : '')).join('')];
  }
  return [];
}
const isText = s => /[A-Za-z]{2}/.test(s.replace(/\{\w+\}/g, ''));

// Sentences these files write for the screen besides their errors.
const TOLD = { 'lib/business.js': /^(title|text)$/, 'lib/automations.js': /^(error|message|detail)$/, 'lib/capture.js': /^(error|message|detail)$/ };
const QUIET = /^app\/api\/(admin|hooks|cron|health|ai\/chat)|^lib\/(i18n|admin|agent|ask-reports|cashfree|gemini)/; // not on a screen

export function allKeys() {
  const keys = new Map();
  const add = (k, f) => { if (isText(k) || (f.startsWith('more-keys') && /[A-Za-z]/.test(k))) keys.set(k, [...new Set([...(keys.get(k) ?? []), f])]); };
  const skip = new Set(json('source/more-keys.json').skip);
  for (const f of files('app').filter(x => !x.startsWith('app/admin') && !x.startsWith('app/api'))) {
    const src = read(f);
    traverse(parse(src, { sourceType: 'module', plugins: ['jsx'] }), {
      CallExpression(p) {
        const name = src.slice(p.node.callee.start, p.node.callee.end);
        if (/^(t|t\.rich|t\.msg|titleIn|serverT\(.*\))$/s.test(name)) texts(p.node.arguments[0], src).forEach(k => add(k, f));
        if (name === 'plural') p.node.arguments.slice(2).forEach(a => texts(a, src).forEach(k => add(k, f)));
      },
    });
  }
  for (const f of [...files('app/api'), ...files('lib')].filter(x => !QUIET.test(x))) {
    const src = read(f);
    traverse(parse(src, { sourceType: 'module', plugins: ['jsx'] }), {
      CallExpression(p) { if (/^(fail|no|bad)$/.test(p.node.callee.name ?? '')) texts(p.node.arguments.find(a => texts(a, src).length), src).forEach(k => !skip.has(k) && add(k, f));
        if (p.node.callee.name === 'audit') texts(p.node.arguments[2], src).forEach(k => / /.test(k) && add(k, f)); },
      ObjectProperty(p) { if ((TOLD[f] ?? /^(error|message)$/).test(p.node.key.name ?? '')) texts(p.node.value, src).forEach(k => / /.test(k) && !skip.has(k) && add(k, f)); },
    });
  }
  for (const k of abroadKeys()) add(k, 'lib/i18n/abroad.js');
  for (const [group, list] of Object.entries(json('source/more-keys.json').keys)) for (const k of list) add(k, 'more-keys: ' + group);
  return keys;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const keys = allKeys(), arg = process.argv[2];
  const values = s => [...s.matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join();
  if (arg === '--all') console.log(JSON.stringify(Object.fromEntries(keys), null, 1));
  else if (arg) { for (const [k, f] of keys) if (!json(`dicts/${arg}.json`)[k]) console.log(`${f[0]}\t${k}`); }
  else for (const f of fs.readdirSync(path.join(root, 'lib/i18n/dicts'))) {
    const d = json('dicts/' + f);
    const missing = [...keys.keys()].filter(k => !d[k]), broken = Object.keys(d).filter(k => values(k) !== values(d[k])), old = Object.keys(d).filter(k => !keys.has(k));
    console.log(`${f.slice(0, 2)}: ${keys.size - missing.length} of ${keys.size} done, ${missing.length} missing${broken.length ? `, ${broken.length} with wrong {values}: ${broken.slice(0, 5).join(' / ')}` : ''}${old.length ? `, ${old.length} no longer used` : ''}`);
  }
  const guest = ['app/d/[token]/decide.jsx', 'app/f/[token]/form-client.jsx', 'app/portal/[token]/portal-ui.jsx', 'app/components/print-bar.jsx'];
  const list = read('lib/i18n/guest-words.js');
  const lost = [...keys].filter(([k, f]) => f.some(x => guest.includes(x) || /^(lib\/portal|app\/api\/(portal|d)\/)/.test(x)) && !list.includes(JSON.stringify(k))).map(([k]) => k);
  if (lost.length && arg !== '--all') console.error('\nAdd to lib/i18n/guest-words.js:\n' + lost.map(k => '  ' + JSON.stringify(k) + ',').join('\n'));
}
