// Scores the record's automatic covers against faces labelled by hand, by the rules in HIDING-SPEC.md (second face
// measurement, 2026-12-15): a face is hidden when the middle of its box (the central 60% of its width, the rows from
// 20% to 85% of its height) lies fully inside the union of the automatic covers. Anything less is "left visible".
//
//   node tools/bench/hiding-score.mjs --labels <labels.jsonl> --boxes <boxes.jsonl> [--tune today|<file.json>]
//        [--grid] [--width 1920] [--json <out.json>]
//
//   --labels  one JSON line per photo: { file, W, H, faces: [{ x1, y1, x2, y2, marks: [...] }] }
//   --boxes   the output of hiding-measure.mjs. From a run with --tune wide, any setting the spec lists can be scored
//             (the faces of the passes the setting reads, over its floor); from a run with one tune, that tune.
//   --tune    the setting to score (default: TTRedact.TUNE as the app has it now)
//   --grid    every setting the spec lists (40), then the choice by its rule and caps (needs --boxes from --tune wide)
//   --width   the photo width the time cap is stated for (default 1920): seconds are estimated for that size from
//             the run's own time per detector read, unless the boxes come from a run at that width
// Prints k of n left visible with a 95% Wilson interval, by mark, every face left visible with the share of its
// middle covered, the median share of a picture covered, and the median seconds per photo.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = createRequire(import.meta.url)(path.join(APP, 'lib/redact.js'));

// ---------- the pieces, exported for the tests ----------
export const middle = f => { const w = f.x2 - f.x1, h = f.y2 - f.y1; return { x1: f.x1 + 0.2 * w, x2: f.x1 + 0.8 * w, y1: f.y1 + 0.2 * h, y2: f.y1 + 0.85 * h }; };
export function wilson(k, n) { if (!n) return [0, 1]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)]; }
export function unionArea(boxes, W, H) { // exact area of the union of boxes clipped to the picture
  const bs = boxes.map(b => ({ x1: Math.max(0, b.x1), y1: Math.max(0, b.y1), x2: Math.min(W, b.x2), y2: Math.min(H, b.y2) })).filter(b => b.x2 > b.x1 && b.y2 > b.y1);
  const xs = [...new Set(bs.flatMap(b => [b.x1, b.x2]))].sort((a, b) => a - b); let a = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, ys = bs.filter(b => b.x1 <= cx && b.x2 >= cx).map(b => [b.y1, b.y2]).sort((p, q) => p[0] - q[0]);
    let len = 0, s = null, e = null; for (const [y1, y2] of ys) { if (s === null || y1 > e) { if (s !== null) len += e - s; s = y1; e = y2; } else e = Math.max(e, y2); } if (s !== null) len += e - s;
    a += len * (xs[i + 1] - xs[i]);
  }
  return a;
}
export const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
// the passes a setting reads (the names hiding-measure.mjs gives each face box)
export const passesOf = f => { const p = ['base', ...(f.small > 0 ? ['small'] : [])]; return new Set([...(f.mirror ? [...p, ...p.map(x => x + '-m')] : p), ...T.glassPasses(f.glass, f).map(x => x.name)]); };
const clone = o => JSON.parse(JSON.stringify(o));
const LOW = { below: 0.5, grow: { x: 0.45, top: 0.7, bottom: 0.35, px: 8 } };
export function setting({ min, small, mirror, low }) {
  const t = clone(T.TUNE); Object.assign(t.face, { min, small: small ? 320 : 0, smallOverlap: 0.25, mirror: !!mirror, low: low ? clone(LOW) : null }); return t;
}
export const SPEC_GRID = (() => { const g = []; for (const min of [0.3, 0.2, 0.15, 0.1, 0.05]) for (const [small, mirror] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const low of [0, 1]) g.push({ min, small, mirror, low }); return g; })();

// one photo: the automatic covers a setting draws, from the boxes of a run, and each labelled face hidden or not
export function scorePhoto(label, row, tune) {
  const want = passesOf(tune.face);
  if (row.tune === 'wide' && tune.face.min < 0.05) throw new Error('the wide run kept faces from 0.05 up: a lower floor cannot be scored from it');
  const faces = row.faces.filter(b => row.tune !== 'wide' || want.has(b.p || 'base')).map(b => ({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, score: b.s, pass: b.p || 'base' }));
  const plates = row.plates.map(b => ({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, score: b.s }));
  const covers = T.planCovers({ plates, faces }, row.W, row.H, { tune }).filter(c => c.by === 'auto');
  const res = label.faces.map(f => { const m = middle(f); return { ...f, hidden: T.fullyCovered(m, covers), share: T.coveredShare(m, covers) }; });
  return { covers, faces: res, area: unionArea(covers, row.W, row.H) / (row.W * row.H) };
}
// seconds for one photo at `width` px wide with this setting, from the run's own time per detector read
export function seconds(row, tune, width) {
  if (!row.faceRuns || !row.faceMs) return null;
  const k = width && row.W !== width ? width / row.W : 1, W = Math.round(row.W * k), H = Math.round(row.H * k);
  const perFace = row.faceMs / row.faceRuns, plateRuns = T.tiles(row.W, row.H, tune.plate.tile, tune.plate.overlap).length, perPlate = row.plateMs / plateRuns;
  return (perPlate * T.tiles(W, H, tune.plate.tile, tune.plate.overlap).length + perFace * T.faceRegions(W, H, tune.face).length) / 1000;
}
export function score(labels, rows, tune, width = 1920) {
  const byFile = new Map(rows.map(r => [r.file, r])), out = { n: 0, hidden: 0, byMark: {}, misses: [], areas: [], secs: [] };
  for (const l of labels) {
    const r = byFile.get(l.file); if (!r || r.error || !r.W) throw new Error(`${l.file}: no boxes for it (${r && r.error || 'missing'})`);
    if (r.W !== l.W || r.H !== l.H) throw new Error(`${l.file}: labelled at ${l.W}x${l.H}, boxes made at ${r.W}x${r.H}`);
    const s = scorePhoto(l, r, tune); out.areas.push(s.area); const sec = seconds(r, tune, width); if (sec != null) out.secs.push(sec);
    for (const f of s.faces) {
      out.n++; if (f.hidden) out.hidden++; else out.misses.push({ file: l.file, box: [f.x1, f.y1, f.x2, f.y2], h: f.y2 - f.y1, marks: f.marks, share: +f.share.toFixed(2) });
      for (const m of f.marks.length ? f.marks : ['(none)']) { const b = out.byMark[m] ||= { n: 0, left: 0 }; b.n++; if (!f.hidden) b.left++; }
    }
  }
  out.left = out.n - out.hidden; out.ci = wilson(out.left, out.n); out.medianArea = median(out.areas); out.medianSec = out.secs.length ? median(out.secs) : null;
  return out;
}
const pct = x => (100 * x).toFixed(1) + '%';
export const describe = s => `${s.left} of ${s.n} labelled faces left visible (${pct(s.left / s.n)}, 95% ${pct(s.ci[0])} to ${pct(s.ci[1])}); median picture covered ${pct(s.medianArea)}; median ${s.medianSec == null ? '?' : s.medianSec.toFixed(1)} s per photo`;
export const name = v => `floor ${v.min}${v.small ? ' +enlarged' : ''}${v.mirror ? ' +mirrored' : ''}${v.low ? ' +wider-low' : ''}`;
// the spec's choice: most hidden, then least area, then fastest; within the caps; today's values unless beaten
export function choose(results, base, caps = { area: 0.08, sec: 8 }) {
  const ok = results.filter(r => r.s.medianArea <= caps.area && (r.s.medianSec == null || r.s.medianSec <= caps.sec));
  ok.sort((a, b) => b.s.hidden - a.s.hidden || a.s.medianArea - b.s.medianArea || (a.s.medianSec ?? 0) - (b.s.medianSec ?? 0));
  return ok.length && ok[0].s.hidden > base.hidden ? ok[0] : null;
}

// ---------- the command ----------
const main = () => {
  const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; }, has = k => args.includes(k);
  const L = opt('--labels'), B = opt('--boxes'); if (!L || !B) { console.error('usage: node tools/bench/hiding-score.mjs --labels L.jsonl --boxes B.jsonl [--tune today|file.json] [--grid] [--width 1920] [--json out.json]'); process.exit(2); }
  const read = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const labels = read(L), rows = read(B), width = +opt('--width', 1920);
  const tuneArg = opt('--tune', 'today');
  const tuneOf = a => { if (a === 'today' || a === 'final') return clone(T.TUNE); const j = JSON.parse(fs.readFileSync(a, 'utf8')), t = clone(T.TUNE); if (j.plate) Object.assign(t.plate, j.plate); if (j.face) Object.assign(t.face, j.face); return t; };
  const report = (title, s) => {
    console.log(`${title}: ${describe(s)}`);
    console.log('  by mark: ' + Object.entries(s.byMark).map(([m, b]) => `${m} ${b.left} of ${b.n}`).join('; '));
    for (const m of s.misses) console.log(`  left visible: ${m.file} [${m.box.join(', ')}] ${m.h} px high${m.marks.length ? ' (' + m.marks.join(', ') + ')' : ''}, ${Math.round(100 * m.share)}% of its middle covered`);
  };
  const out = {};
  if (has('--grid')) {
    if (rows.some(r => r.tune !== 'wide')) { console.error('--grid needs boxes from hiding-measure.mjs --tune wide'); process.exit(2); }
    const base = score(labels, rows, T.TUNE, width);
    const results = SPEC_GRID.map(v => ({ v, s: score(labels, rows, setting(v), width) }));
    console.log(`photos ${labels.length}, labelled faces ${base.n}; seconds are estimated for a ${width} px wide photo from the run's time per detector read`);
    console.log('setting | hidden | left visible | median area | median s');
    for (const r of results) console.log(`${name(r.v)} | ${r.s.hidden} | ${r.s.left} | ${pct(r.s.medianArea)} | ${r.s.medianSec == null ? '?' : r.s.medianSec.toFixed(1)}`);
    const pick = choose(results, base);
    report('TODAY (TUNE as committed)', base);
    if (pick) { report(`CHOICE ${name(pick.v)}`, pick.s); console.log('  face values: ' + JSON.stringify(setting(pick.v).face)); }
    else console.log('CHOICE: no setting within the caps hides more labelled faces than today\'s values: keep them');
    Object.assign(out, { base, grid: results.map(r => ({ setting: name(r.v), ...r.v, hidden: r.s.hidden, left: r.s.left, medianArea: r.s.medianArea, medianSec: r.s.medianSec })), choice: pick && { setting: name(pick.v), face: setting(pick.v).face, ...pick.s } });
  } else {
    const s = score(labels, rows, tuneOf(tuneArg), width); report(`tune ${tuneArg}`, s); Object.assign(out, s);
  }
  if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out, null, 1));
};
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
