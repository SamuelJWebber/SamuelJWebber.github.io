// node --test: the scoring rules of the plate benchmark (tools/bench/score.mjs). Invented TST plates only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../bench/score.mjs';

const read = (plate, score, zoomed = false) => ({ plate, score, zoomed });

test('bench: a photo read goes out in one tap only when it did not need the second look', () => {
  assert.deepEqual(S.photoRead(read('TST1234', 5.1)), { plate: 'TST1234', oneTap: true, zoomed: false, score: 5.1 });
  assert.equal(S.photoRead(read('TST1234', 5.1, true)).oneTap, false);
  assert.equal(S.photoRead(read('TST1234', 3.39)).plate, '', 'below 3.4 the app keeps no plate');
  assert.equal(S.photoRead(read('', 0)).oneTap, false);
});

test('bench: the live camera needs two agreeing frames, or one clear one', () => {
  assert.equal(S.liveRead([read('TST1234', 4.9)]).oneTap, true, 'one clear read');
  assert.equal(S.liveRead([read('TST1234', 4.0)]).oneTap, false, 'one unclear read');
  assert.equal(S.liveRead([read('TST1234', 4.0), read('TST1234', 4.0)]).oneTap, true, 'two that agree');
  assert.equal(S.liveRead([read('TST1234', 4.0, true), read('TST1234', 4.0, true)]).oneTap, true, 'two zoomed that agree');
  assert.equal(S.liveRead([read('TST1234', 5.5, true)]).oneTap, false, 'one zoomed read alone, however clear');
  const split = S.liveRead([read('TST1234', 4.0), read('TST1284', 4.0)]);
  assert.deepEqual([split.plate, split.oneTap], ['TST1284', false], 'two that disagree: the newest shows, unsure');
  assert.equal(S.liveRead([read('TST1234', 5.0), read('', 0)]).plate, 'TST1234', 'a frame with no read leaves the last one up');
  assert.equal(S.liveRead([read('', 0), read('', 0)]).plate, '');
});

test('bench: with the plate models, a read says itself whether it is sure, and the live camera wants it twice', () => {
  const pm = (plate, sure) => ({ plate, score: 5, sure, via: 'plate' });
  assert.equal(S.photoRead(pm('TST1234', true)).oneTap, true);
  assert.equal(S.photoRead(pm('TST1234', false)).oneTap, false, 'the two readers did not agree, or the format is unknown');
  assert.equal(S.liveRead([pm('TST1234', true)]).oneTap, false, 'one frame is not enough');
  assert.equal(S.liveRead([pm('TST1234', true), pm('TST1234', true)]).oneTap, true);
  assert.equal(S.liveRead([pm('TST1234', false), pm('TST1234', false), pm('TST1234', false)]).oneTap, false, 'repeating an unsure read does not make it sure');
  assert.equal(S.liveRead([pm('TST1234', true), pm('TST1284', true)]).oneTap, false, 'two frames that disagree');
});

test('bench: right, wrong and no read add up, and one-tap wrongs are counted apart', () => {
  const rows = [
    { truth: 'TST1111', photo: { plate: 'TST1111', oneTap: true } },
    { truth: 'TST2222', photo: { plate: 'TST2227', oneTap: true } },
    { truth: 'TST3333', photo: { plate: 'TST3338', oneTap: false } },
    { truth: 'TST4444', photo: { plate: '', oneTap: false } },
    { truth: '', photo: { plate: 'TST5555', oneTap: true } },
  ];
  const s = S.summarize(rows, 'photo');
  assert.deepEqual([s.n, s.right, s.wrong, s.noread, s.unlabelled], [4, 1, 2, 1, 1]);
  assert.deepEqual([s.oneTap, s.oneTapWrong], [2, 1]);
  assert.equal(s.oneTapWrongRate, 0.5);
  assert.equal(s.verdict, 'misses the target');
});

test('bench: the 2% target needs the whole 95% range under it', () => {
  const clean = n => S.summarize(Array.from({ length: n }, () => ({ truth: 'TST1111', photo: { plate: 'TST1111', oneTap: true } })), 'photo');
  assert.equal(clean(50).verdict, 'too few photos to say');
  const need = S.needForTarget();
  assert.ok(need > 150 && need < 200, `needs ${need}`);
  assert.equal(clean(need).verdict, 'meets the target');
  assert.equal(clean(need - 1).verdict, 'too few photos to say');
  const w = S.wilson(1, 100);
  assert.ok(w.lo > 0.001 && w.lo < 0.01 && w.hi > 0.05 && w.hi < 0.06, JSON.stringify(w));
  assert.deepEqual(S.wilson(0, 0), { lo: 0, hi: 1 });
});

test('bench: labels.csv, a .txt beside the photo, and the app\'s own file names', () => {
  const m = S.parseLabelsCsv('file,plate,state\nIMG_0001.jpg,tst-1234,ny\n"IMG_0002.jpg","TST 2345",NJ\nIMG_0003.jpg,,\n');
  assert.deepEqual(m.get('img_0001.jpg'), { plate: 'TST1234', state: 'NY' });
  assert.deepEqual(m.get('img_0002.jpg'), { plate: 'TST2345', state: 'NJ' });
  assert.equal(m.has('img_0003.jpg'), false, 'a row with no plate is not a label');
  assert.deepEqual(S.parseSidecar('car1.jpg\t10\t20\t100\t50\tTST3456\n'), { plate: 'TST3456', state: '' });
  assert.deepEqual(S.parseSidecar('tst4567 nj\n'), { plate: 'TST4567', state: 'NJ' });
  assert.equal(S.plateFromAppName('tattletale-TST5678-202612071754.jpg'), 'TST5678');
  assert.equal(S.plateFromAppName('tattletale-car-202612071754.jpg'), '');
  assert.equal(S.plateFromAppName('IMG_1234.jpg'), '');
  assert.ok(S.isAppPhoto('tattletale-TST5678-202612071754.jpg') && !S.isAppPhoto('IMG_1234.jpg'));
});

test('bench: the caption strip of a saved photo is cut off before reading', () => {
  // app.js captioned(): strip = max(28, round(h * 0.045)) under a picture of height h
  for (const h of [300, 622, 1080, 1440, 1920]) assert.equal(S.pictureHeight(h + Math.max(28, Math.round(h * 0.045))), h, `picture ${h}`);
});

test('bench: by state', () => {
  const rows = [
    { truth: 'TST1111', state: 'NY', photo: { plate: 'TST1111', oneTap: true } },
    { truth: 'TST2222', state: 'NY', photo: { plate: '', oneTap: false } },
    { truth: 'T12STT', state: 'NJ', photo: { plate: 'T12STT', oneTap: true } },
  ];
  const st = S.byState(rows, 'photo');
  assert.deepEqual(Object.keys(st), ['NY', 'NJ']);
  assert.deepEqual([st.NY.n, st.NY.right, st.NJ.right], [2, 1, 1]);
});

test('bench: the plate box beside a photo, for the synthetic sets', () => {
  assert.deepEqual(S.sidecarBox('photo.jpg\t935\t362\t99\t49\tTST1234\n'), [935, 362, 99, 49]);
  assert.equal(S.sidecarBox('TST1234 NY'), null, 'a plain label has no box');
  assert.equal(S.sidecarBox('photo.jpg\t935\t362\t0\t49\tTST1234'), null, 'a box with no width is no box');
  assert.equal(S.sidecarBox(''), null);
});

test('bench: synthetic plates are invented, start TST, and follow the state\'s pattern', () => {
  const ny = Array.from({ length: 222 }, (_, i) => S.synthPlate('NY', i)), nj = Array.from({ length: 222 }, (_, i) => S.synthPlate('nj', i));
  for (const p of ny) assert.match(p, /^TST\d{4}$/);
  for (const p of nj) assert.match(p, /^TST\d{2}[A-HJ-NPR-Z]$/, 'the older New Jersey pattern, with no I, O or Q');
  assert.ok(new Set(ny).size > 200, 'the digits vary from photo to photo');
  assert.ok(new Set(nj.map(p => p[5])).size >= 20, 'the last letter runs through the alphabet');
  assert.equal(S.synthPlate('NY', 7), S.synthPlate('NY', 7), 'the same photo always gets the same plate');
});
