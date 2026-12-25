// lib/phonecheck.js ("Check this phone"): the arithmetic, the verdicts by the app's own limits, and the copied summary,
// which must hold figures only: no place, no plate but the invented test plate, nothing from a report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const P = require('../../lib/phonecheck.js');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const text = f => fs.readFileSync(path.join(APP, f), 'utf8');

test('median, fastest and slowest: odd and even counts, unsorted input, junk dropped, nothing', () => {
  assert.deepEqual(P.stats([500, 100, 300]), { n: 3, median: 300, fastest: 100, slowest: 500, p90: 500 });
  assert.deepEqual(P.stats([400, 100, 300, 200]), { n: 4, median: 250, fastest: 100, slowest: 400, p90: 400 });
  assert.deepEqual(P.stats([700, NaN, null, undefined, '900', Infinity, 650.6]), { n: 2, median: 675, fastest: 651, slowest: 700, p90: 700 });
  assert.deepEqual(P.stats([]), { n: 0, median: null, fastest: null, slowest: null, p90: null });
  assert.deepEqual(P.stats(undefined), { n: 0, median: null, fastest: null, slowest: null, p90: null });
  const ten = [910, 620, 640, 600, 655, 700, 630, 610, 680, 645];
  assert.equal(P.stats(ten).median, 643, '(640 + 645) / 2 = 642.5, rounded');
  assert.equal(P.stats(ten).slowest, 910);
  assert.equal(P.stats(ten).p90, 700, 'of 10, the 90th percentile is the second slowest');
});

test('the limits are the app\'s own: TAP_WAIT_MS and PHOTO_SIDE in app.js, the test plate is invented (TST)', () => {
  const app = text('app.js');
  assert.equal(P.TAP_WAIT_MS, +app.match(/const TAP_WAIT_MS = (\d+);/)[1], 'the check waits what a tap waits');
  assert.equal(P.PHOTO_SIDE, +app.match(/const PHOTO_SIDE = (\d+),/)[1], 'a kept photo\'s size');
  assert.match(P.TEST_PLATE, /^TST\d{4}$/);
  assert.ok(fs.existsSync(path.join(APP, P.TEST_IMAGE)), `${P.TEST_IMAGE} is shipped`);
  const worker = text('ocr-worker.js'), files = Object.keys(Object.fromEntries([...worker.match(/const BYTES = \{([^}]*)\}/)[1].matchAll(/(?:\[WASM\]|'(models\/[\w.-]+)'): (\d+)/g)].map(m => [m[1] || worker.match(/const WASM = '([^']+)'/)[1], 1])));
  assert.deepEqual([...P.MODEL_FILES].sort(), files.sort(), 'the check counts the reader\'s own five files');
});

const reads = (ms, good = ms.length) => ms.map((x, i) => ({ ms: x, sure: i < good, correct: true }));
test('reader verdict: two reads inside the 1.8 s a tap waits -> works; one read inside -> often stops; longer -> usually stops', () => {
  const v = r => P.readerVerdict({ loaded: true, full: true, reads: r });
  assert.equal(v(reads(Array(10).fill(600))).level, 'ok');
  assert.match(v(reads(Array(10).fill(600))).text, /^One tap will usually work on the test plate/);
  assert.ok(v(reads(Array(10).fill(600))).text.endsWith(P.BEST_CASE), 'the verdict says the test plate is the best case');
  assert.match(P.BEST_CASE, /best case.*camera off.*slower by an amount not measured/);
  // judged on a high read, not twice the median: 6 quick reads and 4 slow ones stop often (red team T4 finding 1)
  const mixed = v(reads([...Array(6).fill(400), ...Array(4).fill(1700)]));
  assert.equal(mixed.level, 'warn'); assert.match(mixed.text, /^One tap will often stop/);
  assert.equal(v(reads([...Array(9).fill(400), 901])).level, 'ok', 'one slow read in 10 (under the wait) is the 1 in 10 above p90');
  assert.equal(v(reads([...Array(8).fill(400), 901, 901])).level, 'warn', 'two slow reads in 10: p90 is slow');
  assert.equal(v(reads(Array(10).fill(900))).level, 'ok', 'exactly two reads in 1800 ms');
  assert.equal(v(reads(Array(10).fill(901))).level, 'warn');
  assert.match(v(reads(Array(10).fill(1200))).text, /^One tap will often stop on the check screen/);
  assert.equal(v(reads([...Array(9).fill(500), 1900])).level, 'warn', 'one read slower than the whole wait');
  assert.equal(v(reads(Array(10).fill(1800))).level, 'warn');
  assert.equal(v(reads(Array(10).fill(1801))).level, 'bad');
  assert.match(v(reads(Array(10).fill(2500))).text, /^One tap will usually stop on the check screen/);
});

test('reader verdict: unsure or wrong reads, the second reader missing, not loaded, failed', () => {
  const fast = Array(10).fill(500);
  const some = P.readerVerdict({ loaded: true, full: true, reads: reads(fast, 7) });
  assert.equal(some.level, 'warn'); assert.match(some.text, /read right every time but sure in only 7 of 10 \(the laptop: 10 of 10\)/);
  assert.match(some.text, /does not show what real plates do/, 'a drawn plate\'s sureness is not claimed for real plates');
  const most = P.readerVerdict({ loaded: true, full: true, reads: fast.map((ms, i) => ({ ms, sure: true, correct: i < 4 })) });
  assert.equal(most.level, 'bad', '6 of 10 misread'); assert.ok(!/One tap will usually work/.test(most.text), 'no timing lead when most reads are wrong');
  const wrong = P.readerVerdict({ loaded: true, full: true, reads: fast.map(ms => ({ ms, sure: true, correct: false })) });
  assert.equal(wrong.level, 'bad'); assert.match(wrong.text, /misread in 10 of 10/);
  const twoWrong = P.readerVerdict({ loaded: true, full: true, reads: fast.map((ms, i) => ({ ms, sure: true, correct: i > 1 })) });
  assert.equal(twoWrong.level, 'warn'); assert.match(twoWrong.text, /misread in 2 of 10/);
  const half = P.readerVerdict({ loaded: true, full: false, reads: reads(fast) });
  assert.equal(half.level, 'warn'); assert.match(half.text, /second reader is not in yet/);
  assert.equal(P.readerVerdict({ loaded: false, full: false, reads: [] }).level, 'bad');
  assert.match(P.readerVerdict({ failed: true }).text, /could not start/);
  // a reader that stopped (it failed twice) is named as such, never as "not loaded yet", and the wait ends at once
  const stopped = P.readerVerdict({ stopped: true, loaded: false, reads: [] });
  assert.equal(stopped.level, 'bad'); assert.match(stopped.text, /stopped/); assert.ok(!/had not loaded/.test(stopped.text));
  assert.equal(P.keepWaiting({ stopped: true }, 0), false, 'a stopped reader ends the wait');
  assert.equal(P.keepWaiting({ failed: true }, 0), false); assert.equal(P.keepWaiting({ done: true }, 0), false);
  assert.equal(P.keepWaiting({}, 1000), true); assert.equal(P.keepWaiting({}, 240000), false);
  // a read not back within 10 s is kept and counted, never dropped: fast reads around it do not make it "usually work"
  const lost = P.readerVerdict({ loaded: true, full: true, reads: [...reads(Array(9).fill(500)), { ms: 10000, failed: true, sure: false, correct: false }] });
  assert.equal(lost.level, 'warn'); assert.match(lost.text, /1 of 10 reads did not come back within 10 s/);
  assert.equal(P.READ_LIVE_MS, +text('app.js').match(/const READ_TIMEOUT_MS = \{ live: (\d+)/)[1], 'the app\'s live read limit');
  assert.match(P.summaryText({ reader: { loaded: true, full: true, reads: [{ ms: 10000, failed: true }] } }), /not back within 10 s 1/);
  assert.equal(P.readerVerdict({ loaded: true, full: true, reads: [] }).text, 'No read finished.');
  // the wait is the app's, passed in: a raised TAP_WAIT_MS moves the verdict
  assert.equal(P.readerVerdict({ loaded: true, full: true, reads: reads(Array(10).fill(1200)), tapWaitMs: 2600 }).level, 'ok');
});

test('camera verdict: 4K, 1080p, low, front camera, refused, none', () => {
  assert.equal(P.cameraVerdict({ width: 3840, height: 2160, rear: true }).level, 'ok');
  assert.equal(P.cameraVerdict({ width: 2160, height: 3840, rear: true }).level, 'ok', 'upright frames count the same');
  assert.equal(P.cameraVerdict({ width: 3840, height: 2160, rear: false }).level, 'warn');
  assert.match(P.cameraVerdict({ width: 1920, height: 1080, rear: true }).text, /^1080p/);
  assert.equal(P.cameraVerdict({ width: 640, height: 480, rear: true }).level, 'bad');
  assert.match(P.cameraVerdict({ error: 'NotAllowedError' }).text, /not allowed/);
  assert.match(P.cameraVerdict({ error: 'NotFoundError' }).text, /No camera/);
  // left half-way (the permission prompt, or the first frame): not finished, never judged "low resolution" or "bad"
  for (const c of [{ unfinished: true }, { openMs: 40 }, { openMs: 40, unfinished: true, rear: false }]) {
    const v = P.cameraVerdict(c); assert.equal(v.level, 'warn'); assert.match(v.text, /^Not finished/); assert.ok(!/Low resolution|rear/.test(v.text));
  }
  assert.match(P.summaryText({ camera: { openMs: 40, unfinished: true } }), /Camera: not finished\./);
});

test('the frame the reader is timed on, and the photo covering is timed on, are the sizes the app would use', () => {
  assert.deepEqual(P.regionSize(2160, 3840), { w: 2160, h: 2880 }, 'an upright 4K frame in the 3:4 viewfinder');
  assert.deepEqual(P.regionSize(3840, 2160), { w: 1620, h: 2160 });
  assert.deepEqual(P.regionSize(1080, 1440), { w: 1080, h: 1440 });
  assert.equal(P.regionSize(0, 100), null);
  assert.deepEqual(P.photoSize(3840, 2160), { w: 1920, h: 1080 });
  assert.deepEqual(P.photoSize(2160, 3840), { w: 1080, h: 1920 });
  assert.deepEqual(P.photoSize(1280, 720), { w: 1280, h: 720 }, 'never enlarged');
});

test('covering verdict: two photos and one load against the laptop\'s 11 to 14 s and the record\'s own limits', () => {
  const c = o => ({ loadMs: 2000, readMs: 2000, detectMs: 3000, coverMs: 200, ...o });
  assert.equal(P.coverTwo(c()), 2000 + 2 * 5200);
  assert.equal(P.coverVerdict(c()).level, 'ok');
  assert.match(P.coverVerdict(c()).text, /about 12 s \(the laptop: 11 to 14 s\)/);
  assert.equal(P.coverVerdict(c({ detectMs: 20000 })).level, 'warn');
  assert.equal(P.coverVerdict(c({ detectMs: 70000 })).level, 'bad');
  assert.match(P.coverVerdict(c({ loadMs: 61000 })).text, /gives up after a minute/);
  assert.match(P.coverVerdict(c({ readMs: 46000 })).text, /stops waiting at 45 s/);
  assert.equal(P.coverVerdict({ error: true }).level, 'bad');
  assert.equal(P.coverTwo({ loadMs: 1 }), null);
});

test('storage, Messages and browser verdicts', () => {
  assert.equal(P.storageVerdict({ quota: 2e9, usage: 1e7, persisted: true }).level, 'ok');
  assert.match(P.storageVerdict({ quota: 2e9, usage: 1e7, persisted: false }).text, /may clear them/);
  assert.equal(P.storageVerdict({ quota: 5e7, usage: 1e6, persisted: true }).level, 'bad');
  assert.equal(P.storageVerdict({ quota: null }).level, 'warn');
  assert.equal(P.messagesVerdict({ tried: true, hid: true, filled: 'yes' }).level, 'ok');
  const yes = P.messagesVerdict({ tried: true, hid: true, filled: 'yes' }).text; // only what was tested, as the rider saw it
  assert.ok(!/works on this phone|one-tap text works/.test(yes), yes); assert.match(yes, /test text filled in and no number/); assert.match(yes, /Not tested: a text to 311/);
  assert.equal(P.messagesVerdict({ tried: true, hid: true, filled: 'no' }).level, 'bad');
  assert.equal(P.messagesVerdict({ tried: true, hid: false, filled: null }).level, 'bad');
  assert.equal(P.messagesVerdict({ tried: true, hid: true, filled: null }).level, 'warn');
  assert.equal(P.messagesVerdict(null).text, 'Not tried.');
  assert.match(P.browserVerdict({ standalone: true, online: false, isolated: false, cores: 8 }).text, /installed.*Offline.*one core/);
});

test('the test text goes to nobody: no number in the link, the body says not to send it, iOS and Android forms', () => {
  assert.equal(P.testSmsHref(false), 'sms:?body=' + encodeURIComponent('TattleTale test, do not send'));
  assert.equal(P.testSmsHref(true), 'sms:&body=' + encodeURIComponent('TattleTale test, do not send'));
  for (const ios of [false, true]) assert.ok(!/\d/.test(P.testSmsHref(ios).split('body=')[0]), 'no number before the body');
});

// a full set of results, with things that must never reach the copy hidden where a careless builder would pick them up
const LEAKY = {
  reader: { loaded: true, full: true, keptFiles: 5, keptBytes: 39.8e6, waitedMs: 0, firstMs: 2310, frameW: 540, frameH: 720, tapWaitMs: 1800,
    reads: [640, 610, 655, 700, 630, 620, 680, 645, 600, 910].map((ms, i) => ({ ms, sure: true, correct: i !== 3, plate: i === 3 ? 'TST9001' : 'TST4567' })), lastPlate: 'TST9002' },
  camera: { width: 3840, height: 2160, regionW: 1620, regionH: 2160, fps: 30, measuredFps: 29, rear: true, lenses: 3, openMs: 410, firstFrameMs: 120, asked: false, label: 'camera2 0, facing back', lat: 40.71234, lon: -73.99876 },
  cover: { w: 1920, h: 1080, loadMs: 2100, readMs: 1900, detectMs: 3200, coverMs: 140, plates: 1, faces: 0, error: false, message: 'plate ABC1234 at 40.7,-73.9' },
  storage: { usage: 3.2e6, quota: 2.1e9, persisted: false, reports: 4, photos: 5, misses: 1, lastReport: { plate: 'XYZ9876', lat: 40.7301, lon: -73.9902, street: 'BROADWAY' } },
  messages: { tried: true, hid: true, filled: 'yes', body: 'Blocked bike lane at 520 BROADWAY, plate TST9003' },
  browser: { ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', memory: 8, cores: 8, standalone: false, online: true, isolated: false, dpr: 2.625, screenW: 412, screenH: 915, here: { lat: 40.72, lon: -73.99 } },
};
test('the copied summary: every check\'s figures and verdict, in plain lines', () => {
  const s = P.summaryText(LEAKY, { version: 'tt-v16', date: '2026-12-22' });
  const lines = s.split('\n');
  assert.equal(lines.length, 7);
  assert.match(lines[0], /^TattleTale phone check, tt-v16, 2026-12-22\. Figures only; nothing was sent\.$/);
  assert.match(lines[1], /^Reader: loaded; second reader in: yes; files kept on the phone 5 of 5 \(40 MB\); first read 2310 ms; 10 reads of the test plate TST4567 \(frame 540x720\): median 643 ms, 1 in 10 over 700 ms, slowest 910 ms, not back within 10 s 0, sure and right 9 of 10; a tap waits 1800 ms\. One tap will usually work.*misread in 1 of 10/);
  assert.match(lines[2], /^Camera: allowed; 3840x2160, 30 fps reported, 29 frames counted in a second; the reader would be given 1620x2160 of each; rear camera: yes; 3 rear lenses listed; opened in 410 ms, first frame 120 ms after that\. 4K/);
  assert.match(lines[3], /^Covering one drawn test picture of 1920x1080 \(speed only, not accuracy\): detectors loaded in 2\.1 s; .* two photos about 13 s\./);
  assert.match(lines[4], /^Storage: 3\.2 MB used of 2100 MB allowed; kept for good: no\. Room for about/);
  assert.match(lines[5], /^Messages: test link \(no number\) opened something: yes; text filled in: yes\./);
  assert.match(lines[6], /^Browser: memory 8 GB; 8 cores; installed: no; online: yes; cross-origin isolated: no; screen 412x915 at 2\.63x\. Browser: Chrome 131 on Android 14\.$/);
});

test('the copied summary holds no place, no plate but the test plate, no report text, no error text', () => {
  const s = P.summaryText(LEAKY, { version: 'tt-v16', date: '2026-12-22T09:15:00.000Z' });
  const plates = s.match(/\b[A-Z]{2,4}\d{3,5}\b/g) || [];
  assert.deepEqual([...new Set(plates)], ['TST4567'], `plates in the copy: ${plates}`);
  for (const bad of ['Pixel 7', 'Linux;', 'Mozilla', '4 reports', '5 photos', 'bad reads', 'TST9001', 'TST9002', 'ABC1234', 'XYZ9876', 'TST9003', 'BROADWAY', '520', 'camera2', 'facing back']) assert.ok(!s.includes(bad), `the copy holds ${bad}`);
  assert.ok(!/-?\d{1,3}\.\d{3,}/.test(s), 'no coordinate-like number');
  assert.ok(!/40\.7|73\.9/.test(s), 'no New York coordinates');
  assert.ok(!s.includes('09:15'), 'the date only, not the time');
  // an error is named from a fixed list, never quoted
  const e = P.summaryText({ camera: { error: 'Error: plate TST9004 at 40.7' }, cover: { error: true, message: 'TST9004' } });
  assert.ok(!e.includes('TST9004') && !e.includes('40.7'), e);
  assert.match(e, /Camera: an error\./);
  assert.match(P.summaryText({ camera: { error: 'NotSupportedError' } }), /Camera: NotSupportedError\./, 'a known error is named (Chromium with no camera says this)');
  // nothing run: every line says so
  assert.equal(P.summaryText({}).split('\n').filter(l => / not (run|tried)\.$/.test(l)).length, 6);
});

test('the screen is wired: #check is a view, About links to it, the script loads before app.js and is kept offline', () => {
  const app = text('app.js'), html = text('index.html'), sw = text('sw.js');
  assert.match(app, /const VIEWS = \[[^\]]*'check'[^\]]*\]/);
  assert.ok(html.includes('<section id="view-check" hidden></section>'));
  assert.ok(html.includes('href="#check"'), 'About links to the check');
  assert.deepEqual([...html.matchAll(/<script src="([^"?]+)/g)].map(m => m[1]).filter(f => ['lib/phonecheck.js', 'app.js'].includes(f)), ['lib/phonecheck.js', 'app.js']);
  for (const f of ['lib/phonecheck.js', P.TEST_IMAGE]) assert.ok(sw.includes(`'${f}'`), `${f} is kept for offline use`);
  // the check makes no request of its own: the only fetch is the shipped test picture
  const src = text('lib/phonecheck.js');
  assert.deepEqual([...src.matchAll(/fetch\(([^)]*)\)/g)].map(m => m[1]), ['TEST_IMAGE']);
  assert.ok(!/https?:\/\//.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'no web address in the code');
  assert.ok(!/sendBeacon|XMLHttpRequest|WebSocket|navigator\.share/.test(src));
});

test('the copy names the browser and system by family and major version only: no model, build, locale or carrier', () => {
  const cases = [
    ['Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36', 'Samsung Internet 23 on Android 14', ['SM-S918B', 'SAMSUNG']],
    ['Mozilla/5.0 (Linux; Android 13; SM-A536U Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36', 'Chrome 119 on Android 13, inside another app', ['SM-A536U', 'TP1A', 'Build']],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5;FBCR/Verizon]', 'an unknown browser on iOS 17, inside another app', ['iPhone15,2', 'en_US', 'Verizon']],
    ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 'Chrome 131 on Android 10', ['131.0']],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', 'Safari 17 on iOS 17', ['17_4', '604']],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1', 'Chrome 122 on iOS 17', ['6261']],
    ['', 'an unknown browser on an unknown system', []],
  ];
  for (const [ua, want, never] of cases) {
    assert.equal(P.uaShort(ua), want, ua);
    const s = P.summaryText({ browser: { ua, cores: 8, online: true } });
    for (const x of never) assert.ok(!s.includes(x), `the copy holds ${x}`);
    assert.ok(s.includes(want));
  }
});
