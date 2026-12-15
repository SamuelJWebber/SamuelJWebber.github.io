// tools/phone-preview.mjs: the server that lets a phone on a cable try this copy without publishing it.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, PREFIX } from '../phone-preview.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const start = async () => { const s = createServer(APP); await new Promise(r => s.listen(0, '127.0.0.1', r)); return { s, base: `http://127.0.0.1:${s.address().port}` }; };

test('preview: serves the app under /tattletale/, as the live site does, and never caches', async () => {
  const { s, base } = await start();
  try {
    const page = await fetch(base + PREFIX);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.match(await page.text(), /TattleTale NYC/);
    const sw = await fetch(base + PREFIX + 'sw.js');
    assert.equal(sw.status, 200);
    assert.match(sw.headers.get('content-type'), /javascript/);
    const manifest = await fetch(base + PREFIX + 'manifest.webmanifest');
    assert.match(manifest.headers.get('content-type'), /manifest\+json/);
    const root = await fetch(base + '/', { redirect: 'manual' });
    assert.equal(root.status, 302);
    assert.equal(root.headers.get('location'), PREFIX);
  } finally { s.close(); }
});

test('preview: a HEAD request has a Date header and no body (the clock check of a second look uses it)', async () => {
  const { s, base } = await start();
  try {
    const r = await fetch(base + PREFIX, { method: 'HEAD' });
    assert.equal(r.status, 200);
    assert.ok(Number.isFinite(Date.parse(r.headers.get('date'))));
    assert.equal(await r.text(), '');
  } finally { s.close(); }
});

test('preview: nothing outside the app folder can be read, and nothing can be written', async () => {
  const { s, base } = await start();
  try {
    for (const p of ['%2e%2e/README.md', '..%2f..%2fCLAUDE.md', '%2e%2e%5c%2e%2e%5cindex.html', 'tools/../../HANDOFF.md']) {
      const r = await fetch(base + PREFIX + p);
      assert.ok(r.status === 403 || r.status === 404, `${p} answered ${r.status}`);
      assert.doesNotMatch(await r.text(), /GitHub Pages|PUBLIC/);
    }
    assert.equal((await fetch(base + '/README.md')).status, 404);
    assert.equal((await fetch(base + PREFIX + 'index.html', { method: 'POST', body: 'x' })).status, 405);
    assert.equal((await fetch(base + PREFIX + 'no-such-file.js')).status, 404);
  } finally { s.close(); }
});
