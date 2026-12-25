// node --test: the general reader's character list, models/keys.txt. One stray character per line and the two plate
// readers never agree, so no plate is ever sure. A Windows checkout can turn the file's line ends into CRLF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const keysFile = fs.readFileSync(path.join(APP, 'models/keys.txt'), 'utf8').replace(/\r\n/g, '\n');

// the worker's own code (ocr-worker.js), run with a stand-in runtime; only the character list is looked at
async function charsFrom(keysText) {
  const files = async url => String(url).endsWith('keys.txt') ? new Response(keysText) : new Response(new Uint8Array(4));
  const ctx = vm.createContext({ URL, Response, Uint8Array, navigator: {}, console, setTimeout, clearTimeout, fetch: files, importScripts() {}, postMessage() {},
    ort: { env: { wasm: {} }, InferenceSession: { create: async () => ({}) } }, location: new URL('http://localhost/ocr-worker.js') });
  ctx.self = ctx;
  vm.runInContext(fs.readFileSync(path.join(APP, 'ocr-worker.js'), 'utf8'), ctx);
  await vm.runInContext('initText()', ctx);
  return JSON.parse(vm.runInContext('JSON.stringify({ chars: CHARS, allowed: ALLOWED })', ctx));
}

test('keys.txt with Windows line ends gives the reader the same characters as with plain ones', async () => {
  const plain = await charsFrom(keysFile), windows = await charsFrom(keysFile.replace(/\n/g, '\r\n'));
  assert.ok(plain.chars.length > 6000 && plain.allowed.length === 37, 'the 36 letters and digits, and the blank');
  assert.deepEqual(windows.allowed, plain.allowed, 'letters and digits a plate may hold');
  assert.deepEqual(windows.chars, plain.chars);
});

test('git changes no line end in this repository, on any computer', t => {
  const r = spawnSync('git', ['-c', 'core.autocrlf=true', 'check-attr', 'text', '--', 'models/keys.txt', 'app.js', 'ocr-worker.js'], { cwd: APP, encoding: 'utf8' });
  if (r.status !== 0) { t.skip('not a git working folder (a published copy)'); return; }
  assert.deepEqual(r.stdout.trim().split('\n').map(l => l.split(': ').pop()), ['unset', 'unset', 'unset']);
});
