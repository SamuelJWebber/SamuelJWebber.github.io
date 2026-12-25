// Try this copy of TattleTale on a real phone WITHOUT publishing it.
//
//   node tools/phone-preview.mjs            (from the repository's root; Ctrl+C stops it)
//
// It serves this folder at http://localhost:8377/tattletale/ on this computer only (127.0.0.1: nothing on the network
// can reach it). An Android phone on a USB cable, with USB debugging on, can be given the same address:
//
//   adb reverse tcp:8377 tcp:8377           (this script runs it for you when adb is installed)
//
// Then open http://localhost:8377/tattletale/ in Chrome on the phone. "localhost" counts as a secure address, so the
// camera, the location and the offline cache all work as they do on the real site. What the phone stores there
// belongs to localhost:8377, apart from the live site's: trying a preview cannot touch reports saved in the live app,
// and reports made in the preview stay in the preview (About > "Save a copy of everything" moves them).
// Nothing is sent to 311 unless you press Send in Messages yourself.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
export const PREFIX = '/tattletale/';

// a server for `root` under /tattletale/ (the path the live site uses, so the service worker's scope is the same)
export function createServer(root) {
  const ROOT = path.resolve(root);
  return http.createServer((req, res) => {
    let name;
    try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end(); return; }
    if (name === '/' || name === PREFIX.slice(0, -1)) { res.writeHead(302, { location: PREFIX }); res.end(); return; }
    if (!name.startsWith(PREFIX)) { res.writeHead(404); res.end(); return; }
    const rel = name.slice(PREFIX.length) || 'index.html';
    const file = path.resolve(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end(); return; }
      // no-store: an edited file is seen on the next reload; the Date header is what the app's clock check reads
      res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store' });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).pipe(res);
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = +(process.argv[2] || 8377), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const server = createServer(root);
  server.on('error', e => { console.error(`Could not start on port ${PORT}: ${e.message}`); process.exit(1); });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`TattleTale preview: http://localhost:${PORT}${PREFIX}  (this computer only)`);
    const adb = spawnSync('adb', ['reverse', `tcp:${PORT}`, `tcp:${PORT}`], { encoding: 'utf8' });
    if (adb.error) console.log(`adb was not found. Install Android platform-tools, plug the phone in with USB debugging on, then run:\n  adb reverse tcp:${PORT} tcp:${PORT}`);
    else if (adb.status !== 0) console.log(`adb is installed but no phone answered (${(adb.stderr || adb.stdout || '').trim().split('\n')[0]}). Plug the phone in, allow USB debugging, then run:\n  adb reverse tcp:${PORT} tcp:${PORT}`);
    else console.log(`The phone on the cable now has the same address: open http://localhost:${PORT}${PREFIX} in Chrome on the phone.`);
    console.log('Ctrl+C stops the preview.');
  });
}
