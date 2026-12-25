// node --test: the files the app keeps for offline use, checked against what is on disk.
// These are the slips that only show on a phone with no signal: a script missing from the kept list, a model whose
// size on the progress bar is not its real size, two files naming the reader's cache differently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const text = f => fs.readFileSync(path.join(APP, f), 'utf8');
const sw = text('sw.js'), worker = text('ocr-worker.js'), html = text('index.html'), app = text('app.js');
const shell = JSON.parse(sw.match(/const SHELL = (\[[^\]]*\]);/)[1].replace(/'/g, '"'));

test('offline: every file the service worker keeps exists, and every script the page loads is kept', () => {
  for (const f of shell) if (f !== './') assert.ok(fs.existsSync(path.join(APP, f)), `${f} is in SHELL but not on disk`);
  const scripts = [...html.matchAll(/<script src="([^"?]+)/g)].map(m => m[1]);
  assert.ok(scripts.length >= 8, 'the page loads its scripts');
  for (const s of scripts) assert.ok(shell.includes(s), `${s} is loaded by index.html but not kept for offline use`);
  for (const f of ['ocr-worker.js', 'vendor/ort.wasm.min.js', 'vendor/ort-wasm-simd-threaded.mjs', 'models/keys.txt']) assert.ok(shell.includes(f), `${f}: the reader cannot start offline without it`);
});

test('offline: the reader\'s big files have one cache, named the same in the service worker and in the reader', () => {
  const a = sw.match(/const MODELS = '([^']+)'/)[1], b = worker.match(/const MODEL_CACHE = '([^']+)'/)[1];
  assert.equal(a, b);
  assert.match(a, /^tt-models-\d+$/);
  assert.ok(sw.includes("![VERSION, MODELS, 'tt-share'].includes(k)"), 'a new release keeps the model cache');
});

test('download: the sizes behind the progress bar are the files\' own sizes, and the service worker knows each as a big file', () => {
  const table = name => Object.fromEntries([...worker.match(new RegExp('const ' + name + ' = \\{([^}]*)\\}'))[1].matchAll(/(?:\[WASM\]|'(models\/[\w.-]+)'): (\d+)/g)].map(m => [m[1] || worker.match(/const WASM = '([^']+)'/)[1], +m[2]]));
  const bytes = table('BYTES'), sent = table('SENT');
  assert.equal(Object.keys(bytes).length, 5, JSON.stringify(bytes));
  assert.deepEqual(Object.keys(sent).sort(), Object.keys(bytes).sort(), 'every big file has a size as sent');
  for (const [f, n] of Object.entries(sent)) assert.ok(n > 0 && n <= bytes[f], `${f}: gzip does not make a file bigger`);
  const mb = [0, 1].map(part => Object.entries(sent).filter(([f]) => (part === 0) === /wasm|plate-/.test(f)).reduce((s, [, n]) => s + n, 0) / 1e6);
  assert.ok(Math.abs(mb[0] - 14) < 0.6 && Math.abs(mb[1] - 14) < 0.6, `the app says "about 14 MB" for each part; they are ${mb.map(x => x.toFixed(1))}`);
  const big = new RegExp(sw.match(/const BIG = \/(.+)\/;/)[1]);
  for (const [f, n] of Object.entries(bytes)) {
    assert.equal(fs.statSync(path.join(APP, f)).size, n, `${f} is not the size the progress bar counts`);
    assert.ok(big.test('/tattletale/' + f), `${f} would not be served from the model cache`);
    assert.ok(!shell.includes(f), `${f} is big: it is fetched when needed, not with the page`);
  }
  assert.ok(!big.test('/tattletale/vendor/ort.wasm.min.js') && !big.test('/tattletale/models/keys.txt'));
});

test('release: every version the app writes down (a bad read\'s stamp, a record\'s appVersion) is the service worker\'s', () => {
  const v = sw.match(/const VERSION = '([^']+)'/)[1];
  assert.match(v, /^tt-v\d+$/);
  assert.ok(app.includes(`app: '${v}'`), `app.js does not stamp ${v}`);
  const stamped = [...app.matchAll(/\b(?:app|appVersion): '(tt-v\d+)'/g)].map(m => m[1]);
  assert.ok(stamped.length >= 2, `app.js stamps a version ${stamped.length} times`);
  for (const x of stamped) assert.equal(x, v, `app.js writes ${x} where the service worker is ${v}`);
  // the page asks for its scripts by release, or a phone could run this page with the last release's scripts for ten minutes
  const asked = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(asked.filter(s => !s.endsWith(`.js?v=${v}`)), [], `index.html loads these without ?v=${v}`);
});

// Every script the page loads, every worker it starts and every script those workers import is kept for offline use.
// A file left out works online (the worker's fetch goes to the network) and fails only on a phone with no signal.
const libs = fs.readdirSync(path.join(APP, 'lib')).filter(f => f.endsWith('.js')).map(f => 'lib/' + f);
const workers = () => {
  const out = new Set();
  for (const f of ['app.js', ...libs]) for (const m of text(f).matchAll(/new Worker\(([^)]*)\)/g)) {
    const names = [...m[1].matchAll(/'([^']+\.js)'/g)].map(x => x[1]);
    assert.ok(names.length, `${f}: a worker started from a name this test cannot read: new Worker(${m[1]})`);
    names.forEach(n => out.add(n));
  }
  return [...out];
};

test('offline: every worker the app starts, and every script a worker imports, is in SHELL', () => {
  const ws = workers();
  assert.ok(ws.includes('ocr-worker.js') && ws.includes('redact-worker.js'), `workers found: ${ws}`);
  for (const w of ws) {
    assert.ok(shell.includes(w), `${w} is started as a worker but not kept for offline use`);
    for (const m of text(w).matchAll(/importScripts\(([^)]*)\)/g)) for (const [, f] of m[1].matchAll(/'([^']+)'/g)) assert.ok(shell.includes(f), `${w} imports ${f}, which is not kept for offline use`);
  }
});

test('offline: every file of the app the page can ask for is kept: SHELL holds every lib/ script and every top-level script', () => {
  const top = fs.readdirSync(APP).filter(f => /\.js$/.test(f) && !['lab.js', 'sw.js'].includes(f)); // lab.html is a bench page, not the app; sw.js is the worker itself
  for (const f of [...libs, ...top]) assert.ok(shell.includes(f), `${f} is part of the app but not in SHELL`);
  assert.equal(new Set(shell).size, shell.length, 'SHELL lists a file twice');
});

test('privacy: every outside address in the app is either a link the rider taps or named in About > Privacy', () => {
  const said = { 'fonts.googleapis.com': /Google Fonts/, 'fonts.gstatic.com': /Google Fonts/, 'data.cityofnewyork.us': /NYC Open Data/, 'api.github.com': /GitHub/, 'openrouter.ai': /OpenRouter/ };
  const links = ['portal.311.nyc.gov', 'nycidling.azurewebsites.net', 'a820-ecbticketfinder.nyc.gov', 'www.nyc.gov']; // opened by a tap, never asked by the app
  const words = ['your-tunnel.trycloudflare.com', 'ns.adobe.com', 'github.com']; // an example in a field, a name inside the photo-data library, that library's own address
  const privacy = html.slice(html.indexOf('<h3>Privacy</h3>'), html.indexOf('<h3>Where your reports are kept</h3>'));
  for (const f of ['index.html', 'app.js', 'lab.js', 'sw.js', ...workers(), ...libs]) for (const [, host] of text(f).matchAll(/https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) {
    if (links.includes(host) || words.includes(host)) continue;
    assert.ok(said[host], `${f} names ${host}, and Privacy does not say what goes there`); assert.match(privacy, said[host], `${host} (${f})`);
  }
  assert.doesNotMatch(privacy, /never leaves? your phone/, 'what leaves in a text, a saved photo or a file is said');
});

// WCAG 2.1 AA: text at least 4.5 to 1 against what it stands on. The colours are the tokens in index.html, light and dark.
test('the words on the buttons, tabs and labels can be read, in the light and the dark colours', () => {
  const blocks = [...html.matchAll(/:root \{([^}]*)\}/g)].map(m => Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(x => [x[1], x[2]])));
  assert.equal(blocks.length, 2);
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (fg, bg, alpha = 1) => { const b = rgb(bg), f = rgb(fg).map((v, i) => v * alpha + b[i] * (1 - alpha)), [hi, lo] = [lum(f), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const tab = +html.match(/nav a \{[^}]*opacity: ([.\d]+)/)[1], mainText = html.match(/\.vbtn\.main \{[^}]*color: (#[0-9a-f]{3,6})/)[1].replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3'), mainBg = html.match(/\.vbtn\.main \{[^}]*background: var\(--([\w-]+)\)/)[1];
  for (const [name, t] of [['light', blocks[0]], ['dark', { ...blocks[0], ...blocks[1] }]]) {
    const pairs = { 'the main button': [mainText, t[mainBg], 1, 3], 'a green button': [t['sign-ink'], t.sign], 'a tab': [t['sign-ink'], t.sign, tab], 'an amber label': [t.warn, t['warn-bg']], 'a green label': [t.ok, t['ok-bg']], 'a red label': [t.bad, t['bad-bg']], 'small grey text': [t.muted, t.paper], 'a link on a card': [t.link || t.sign, t.card] };
    for (const [what, [fg, bg, alpha = 1, least = 4.5]] of Object.entries(pairs)) { const r = ratio(fg, bg, alpha); assert.ok(r >= least, `${name}: ${what} is ${r.toFixed(2)} to 1, under ${least}`); }
  }
});

// GitHub Pages lets a browser keep every file for ten minutes. A phone that had the app open just before a release would
// put the old app.js in the new release's kept copy, beside the new page, and keep that pair for days with no signal.
test('offline: a new release is kept as the server has it, not as the browser remembers it, and the kept copy follows', async () => {
  const kept = new Map(), asked = [], on = {}; let body = 'as first kept';
  const url = r => new URL(typeof r === 'string' ? r : r.url, 'https://x/tattletale/').href;
  let down = ''; // down: 'one' file answers with an error, or there is 'no signal'
  const get = async (r, o = {}) => { asked.push([url(r), o.cache || r.cache]); if (down === 'no signal') throw new TypeError('offline'); return down && url(r).includes(down) ? new Response('error', { status: 500 }) : new Response(body); };
  const cache = { match: async r => kept.get(url(r))?.clone(), put: async (r, a) => { kept.set(url(r), a); }, add: async r => { kept.set(url(r), await get(r)); }, addAll: async l => { for (const r of l) await cache.add(r); } };
  const self = { addEventListener: (k, f) => { on[k] = f; }, location: new URL('https://x/tattletale/sw.js'), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const Req = function (u, o = {}) { this.url = url(u); this.cache = o.cache; };
  new Function('self', 'caches', 'fetch', 'Request', sw)(self, { open: async () => cache, match: cache.match, keys: async () => [] }, get, Req);
  const run = async (kind, e) => { const w = []; on[kind]({ ...e, waitUntil: p => w.push(p), respondWith: p => { e.answer = p; } }); const a = e.answer && await (await e.answer).text(); for (let n = -1; n < w.length;) { n = w.length; await Promise.all(w); } await new Promise(r => setTimeout(r, 5)); return a; };
  down = 'lib/report.js'; await assert.rejects(run('install', {}), 'one file missing: the install fails'); assert.equal(kept.size, 0, 'and nothing of it is kept'); down = ''; asked.length = 0;
  await run('install', {});
  // scripts are asked for by release, as index.html does, so a script the browser remembers from another release never answers
  const v = sw.match(/const VERSION = '([^']+)'/)[1]; assert.deepEqual(asked.map(x => x[0]).filter(u => /\.js(\?|$)/.test(u) && !u.endsWith(`.js?v=${v}`)), []);
  assert.deepEqual([...kept.keys()].filter(u => u.includes('?')), [], 'each file is kept once, under its plain name');
  const stale = asked.filter(([u, how]) => how !== 'no-cache' && !/face-det/.test(u)).map(([u]) => u);
  assert.deepEqual(stale, [], 'asked for in a way the browser may answer from its own copy');
  body = 'as now'; asked.length = 0;
  assert.equal(await run('fetch', { request: { url: `https://x/tattletale/app.js?v=${v}`, method: 'GET' } }), 'as now');
  assert.equal(asked[0][1], 'no-cache', 'app.js on opening');
  assert.equal(await kept.get('https://x/tattletale/app.js').clone().text(), 'as now', 'the kept copy of app.js is still the old one');
  down = 'no signal'; assert.equal(await run('fetch', { request: { url: `https://x/tattletale/app.js?v=${v}`, method: 'GET' } }), 'as now', 'no signal: the kept copy answers, whatever the ?v=');
});

test('the words say what is not known: whether 311 takes such a text, and whether police came', () => {
  const noText = /Whether 311 takes a parking complaint by text is not known/;
  assert.match(app, noText, 'beside the button that opens the text');
  assert.match(html, noText, 'in How it works');
  assert.match(html, /The app cannot see whether police came: it shows what the city wrote about the complaint\./);
});

// Nobody has timed the 311 website. The 25% is the city's law (Administrative Code 24-182(d), as Local Law 58 of 2018 wrote it).
test('the words claim no time for the 311 website, and name the law behind the 25%', () => {
  for (const [f, t] of [['app.js', app], ['index.html', html]]) assert.doesNotMatch(t, /about a minute/i, `${f} says how long 311's website takes, and nobody measured it`);
  const lines = app.split('\n').filter(l => /25% of/.test(l));
  assert.ok(lines.length >= 2, 'the idling screens say what the reward is');
  for (const l of lines) assert.match(l, /Administrative Code 24-182/, `the reward without its source: ${l.trim().slice(0, 120)}`);
});
