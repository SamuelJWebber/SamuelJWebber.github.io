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
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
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

test('release: the version the app stamps on a bad read is the service worker\'s', () => {
  const v = sw.match(/const VERSION = '([^']+)'/)[1];
  assert.match(v, /^tt-v\d+$/);
  assert.ok(app.includes(`app: '${v}'`), `app.js does not stamp ${v}`);
});
