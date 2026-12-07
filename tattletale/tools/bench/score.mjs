// Scoring for the plate benchmark: pure functions, no browser, no files. Tested in tools/tests/bench.test.mjs.
// The rules that decide "would this plate go out in one tap" are copied from app.js and named after it;
// if app.js changes them, change them here and in the tests.

export const MIN_SCORE = 3.4;        // app.js: a read counts only at score >= 3.4
export const CLEAR_SCORE = 4.8;      // app.js scanLoop: one live read alone is trusted at >= 4.8 and not zoomed
export const TARGET_WRONG = 0.02;    // the goal: under 2% wrong among plates that would send in one tap

export const normPlate = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// what the app keeps from one read: the plate, or nothing
export const accepted = res => (res && res.plate && res.score >= MIN_SCORE ? res.plate : '');

// A chosen or shared photo (app.js readShot + solidDraft): the plate goes out in one tap only when the read
// did not need the closer second look ("zoomed").
export function photoRead(res) {
  const plate = accepted(res);
  return { plate, oneTap: !!plate && !res.zoomed, zoomed: !!(plate && res.zoomed), score: res?.score ?? 0 };
}

// The live camera (app.js scanLoop): each frame that reads a plate adds a vote; the chip shows the newest read.
// It is "unsure" when it needed the second look and no other frame agrees, or when it is alone and not clear.
// frames: worker results in time order. Returns what cam.live would hold after the last one.
export function liveRead(frames) {
  const votes = []; let live = null;
  for (const res of frames) {
    const plate = accepted(res); if (!plate) continue;
    votes.push(plate);
    const agree = votes.filter(v => v === plate).length;
    live = { plate, agree, unsure: (!!res.zoomed && agree < 2) || (agree < 2 && res.score < CLEAR_SCORE), score: res.score };
  }
  return live ? { plate: live.plate, oneTap: !live.unsure, agree: live.agree, score: live.score } : { plate: '', oneTap: false, agree: 0, score: 0 };
}

export const outcome = (plate, truth) => (!plate ? 'noread' : plate === truth ? 'right' : 'wrong');

// Wilson score interval for a share k of n (95% by default). With k = 0 the upper end is about 3.8 / n.
export function wilson(k, n, z = 1.96) {
  if (!n) return { lo: 0, hi: 1 };
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return { lo: Math.max(0, (c - h) / d), hi: Math.min(1, (c + h) / d) };
}
// smallest number of one-tap plates, all read right, that puts the 95% upper end under the target
export function needForTarget(target = TARGET_WRONG) { let n = 1; while (wilson(0, n).hi >= target) n++; return n; }

// rows: [{ truth, state, <mode>: { plate, oneTap } }]. Only rows with a truth are scored.
export function summarize(rows, mode) {
  const scored = rows.filter(r => r.truth && r[mode]);
  const s = { mode, n: scored.length, right: 0, wrong: 0, noread: 0, oneTap: 0, oneTapWrong: 0, unlabelled: rows.filter(r => !r.truth).length };
  for (const r of scored) {
    const o = outcome(r[mode].plate, r.truth); s[o]++;
    if (r[mode].oneTap) { s.oneTap++; if (o === 'wrong') s.oneTapWrong++; }
  }
  const share = (a, b) => (b ? a / b : null);
  s.rightRate = share(s.right, s.n); s.wrongRate = share(s.wrong, s.n); s.noreadRate = share(s.noread, s.n);
  s.oneTapShare = share(s.oneTap, s.n); s.oneTapWrongRate = share(s.oneTapWrong, s.oneTap);
  s.oneTapWrongCI = s.oneTap ? wilson(s.oneTapWrong, s.oneTap) : null;
  // "meets" needs the whole interval under the target, not just the point estimate
  s.verdict = !s.oneTap ? 'no one-tap plates' : s.oneTapWrongCI.hi < TARGET_WRONG ? 'meets the target' : s.oneTapWrongRate >= TARGET_WRONG ? 'misses the target' : 'too few photos to say';
  return s;
}
export function byState(rows, mode) {
  const groups = {};
  for (const r of rows) if (r.truth) (groups[r.state || '(no state)'] ||= []).push(r);
  return Object.fromEntries(Object.entries(groups).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => [k, summarize(v, mode)]));
}

// ---------- ground truth ----------
// labels.csv: file,plate[,state]  (a header row is optional; the plate is what a person read off the photo)
export function parseLabelsCsv(text) {
  const out = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const cells = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    if (cells.length < 2 || !cells[0]) continue;
    if (/^file(name)?$/i.test(cells[0]) && /^plate/i.test(cells[1])) continue;
    const plate = normPlate(cells[1]); if (!plate) continue;
    out.set(cells[0].toLowerCase(), { plate, state: (cells[2] || '').toUpperCase() });
  }
  return out;
}
// a .txt next to the photo: OpenALPR's end-to-end format (tab-separated, the plate is the sixth field),
// or just the plate, or "PLATE ST"
export function parseSidecar(text) {
  const line = String(text).trim().split(/\r?\n/)[0] || '';
  const tabs = line.split('\t');
  if (tabs.length >= 6) return { plate: normPlate(tabs[5]), state: '' };
  const parts = line.trim().split(/\s+/);
  return { plate: normPlate(parts[0]), state: parts[1] && /^[A-Za-z]{2}$/.test(parts[1]) ? parts[1].toUpperCase() : '' };
}
// The app names a saved photo tattletale-<PLATE>-<yyyymmddhhmm>.jpg. That plate is whatever the report held,
// which is the reader's own answer unless you corrected it: a suggestion for a label, never the truth.
export function plateFromAppName(name) {
  const m = String(name).match(/^tattletale-([A-Z0-9]{4,8})-\d{8,14}/i);
  return m && m[1].toLowerCase() !== 'car' ? normPlate(m[1]) : '';
}
export const isAppPhoto = name => /^tattletale-/i.test(String(name));
// A photo saved by the app has a caption strip under the picture with the plate printed in it.
// app.js captioned(): strip = max(28, round(pictureHeight * 0.045)). Returns the picture's own height.
export function pictureHeight(total) {
  const guess = Math.round(total / 1.045);
  for (let d = 0; d <= 6; d++) for (const h of [guess - d, guess + d]) if (h > 0 && h + Math.max(28, Math.round(h * 0.045)) === total) return h;
  return Math.max(1, total - Math.max(28, Math.round(total * 0.045 / 1.045)));
}

export const pct = x => (x == null ? 'n/a' : (100 * x).toFixed(1) + '%');
export function report(rows, modes, label = '') {
  const lines = [];
  for (const mode of modes) {
    const s = summarize(rows, mode);
    lines.push(`${label}${mode === 'photo' ? 'Chosen or shared photo (first read plus the closer second look)' : 'Live camera (two frames: the photo and a slightly shifted copy)'}`);
    lines.push(`  photos with a typed plate: ${s.n}${s.unlabelled ? `   (no label, not scored: ${s.unlabelled})` : ''}`);
    if (!s.n) continue;
    lines.push(`  exactly right: ${s.right} (${pct(s.rightRate)})   wrong: ${s.wrong} (${pct(s.wrongRate)})   no read: ${s.noread} (${pct(s.noreadRate)})`);
    lines.push(`  would send in one tap: ${s.oneTap} (${pct(s.oneTapShare)})   of those wrong: ${s.oneTapWrong} (${pct(s.oneTapWrongRate)})` + (s.oneTapWrongCI ? `, 95% range ${pct(s.oneTapWrongCI.lo)} to ${pct(s.oneTapWrongCI.hi)}` : ''));
    lines.push(`  against the 2% target: ${s.verdict}`);
  }
  return lines.join('\n');
}
