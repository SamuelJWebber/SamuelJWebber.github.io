// Scores the "boxes of impossible size" rules of HIDING-SPEC.md (third measurement, 2026-12-15) from boxes already
// recorded, and makes the choice by the spec's rule. Node only: no browser, no photo is opened.
//
//   node tools/bench/hiding-limits.mjs --faces <labels.jsonl>,<boxes.jsonl> [--faces <labels>,<boxes> ...]
//        --plates <plate boxes.jsonl>,<folder with one NAME.txt per photo: "file x y w h plate"> [--json <out.json>]
//
//   --faces   a labelled set and the boxes of a run of hiding-measure.mjs on it (give it once per development set)
//   --plates  the plate boxes of a run on the plate photos and the folder holding their labels
// Prints, for today's values (no rule), each rule alone and the chosen setting: faces left visible on each set,
// plates fully hidden by the plate covers alone, pictures more than 25% and 50% covered, median and mean share.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { scorePhoto, median } from './hiding-score.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = createRequire(import.meta.url)(path.join(APP, 'lib/redact.js'));
const clone = o => JSON.parse(JSON.stringify(o));
const NEVER = 2; // a score no box reaches: "never kept"

// the spec's grid: s (enlarged-pass share), g and q (large boxes), a and t (plates), m (merge overlap)
export const GRID = (() => {
  const g = [];
  for (const s of [0.4, 0.5, 0.6, 0.75]) for (const big of [0.25, 0.35, 0.5]) for (const q of [0.6, 0.8, NEVER])
    for (const a of [0.03, 0.06]) for (const t of [0.8, 0.9]) for (const m of [0, 0.3]) g.push({ s, g: big, q, a, t, m });
  return g;
})();
// a setting -> a tune (null rules = today's values); base: the TUNE to start from, without limits
export function tuneOf(base, v) {
  const t = clone(base); delete t.face.limit; delete t.plate.limit; t.mergeIoU = 0;
  if (!v) return t;
  if (v.s || v.g) t.face.limit = { smallShare: v.s || 0, bigShare: v.g || 0, bigScore: v.q ?? NEVER };
  if (v.a) t.plate.limit = { area: v.a, tall: v.t };
  t.mergeIoU = v.m || 0;
  return t;
}
const read = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

// one face set under a tune: which labelled faces are left visible, and each picture's covered share
export function scoreFaces(set, tune) {
  const left = [], areas = [];
  for (const row of set.rows) {
    const r = scorePhoto(set.labels.get(row.file) || { faces: [] }, row, tune);
    r.faces.forEach((f, i) => { if (!f.hidden) left.push(`${row.file}#${i}`); });
    areas.push(r.area);
  }
  return { left, areas, n: set.n };
}
// the plates: is each labelled plate fully inside the plate covers alone?
export function scorePlates(pl, tune) {
  let hidden = 0; const missed = [];
  for (const r of pl.rows) {
    const plates = r.plates.map(b => ({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, score: b.s }));
    const covers = T.planCovers({ plates }, r.W, r.H, { tune });
    if (T.fullyCovered(r.label, covers)) hidden++; else missed.push(r.file);
  }
  return { hidden, n: pl.rows.length, missed };
}
export function summary(faces, plates) {
  const areas = faces.flatMap(f => f.areas), over = x => areas.filter(a => a > x).length;
  return { left: faces.map(f => `${f.left.length} of ${f.n}`), leftIds: faces.map(f => f.left), plates: plates ? `${plates.hidden} of ${plates.n}` : 'not scored', platesAll: plates ? plates.hidden === plates.n : true,
    over25: over(0.25), over50: over(0.5), median: median(areas), mean: areas.reduce((a, b) => a + b, 0) / (areas.length || 1), pictures: areas.length };
}
const pct = x => (100 * x).toFixed(1) + '%';
const line = (name, s) => `${name.padEnd(34)} faces left ${s.left.join(' and ')}; plates ${s.plates}; over 25%: ${s.over25}, over 50%: ${s.over50} of ${s.pictures}; median ${pct(s.median)}, mean ${pct(s.mean)}`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), all = k => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
  const sets = all('--faces').map(x => { const [l, b] = x.split(',').map(p => path.resolve(p)); const labels = new Map(read(l).map(r => [r.file, r])); return { name: path.basename(path.dirname(l)), labels, rows: read(b), n: [...labels.values()].reduce((a, r) => a + r.faces.length, 0) }; });
  let plates = null;
  if (all('--plates').length) {
    const [b, dir] = all('--plates')[0].split(',').map(p => path.resolve(p));
    const rows = read(b).filter(r => r.W).map(r => { const t = fs.readFileSync(path.join(dir, r.file.replace(/\.\w+$/, '.txt')), 'utf8').trim().split(/\s+/), [x, y, w, h] = t.slice(1, 5).map(Number); return { ...r, label: { x1: x, y1: y, x2: x + w, y2: y + h } }; });
    plates = { rows };
  }
  const base = clone(T.TUNE), score = v => { const t = tuneOf(base, v); return summary(sets.map(s => scoreFaces(s, t)), plates && scorePlates(plates, t)); };
  const today = score(null);
  console.log(`sets: ${sets.map(s => `${s.name} (${s.rows.length} photos, ${s.n} faces)`).join(', ')}; plates: ${plates ? plates.rows.length : 0} photos`);
  console.log(line("today's values (no rule)", today));
  console.log(line('(a) alone, s = 0.5', score({ s: 0.5 })));
  console.log(line('(b) alone, g = 0.35, q = 0.8', score({ g: 0.35, q: 0.8 })));
  console.log(line('(c) alone, a = 0.03, t = 0.8', score({ a: 0.03, t: 0.8 })));
  console.log(line('(d) alone, merge above 0.3', score({ m: 0.3 })));
  // the choice: no face newly left visible, every plate hidden; fewest pictures over 25%; lowest mean; fewest drops
  const hid = today.leftIds.map(l => new Set(l));
  const ok = s => s.platesAll && s.leftIds.every((l, i) => l.every(id => hid[i].has(id)));
  const scored = GRID.map(v => ({ v, s: score(v) })), pass = scored.filter(x => ok(x.s));
  const loose = v => [v.s, v.g, v.a, v.t, -v.q, -v.m]; // larger = drops fewer boxes; merge as today first
  pass.sort((x, y) => x.s.over25 - y.s.over25 || (Math.abs(x.s.mean - y.s.mean) > 1e-9 ? x.s.mean - y.s.mean : 0) || (() => { const a = loose(x.v), b = loose(y.v); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; })());
  console.log(`settings scored: ${scored.length}; passing (no face newly visible, every plate hidden): ${pass.length}`);
  if (!pass.length) console.log('no setting passes: nothing changes');
  else {
    const c = pass[0];
    console.log(`chosen: s ${c.v.s}, g ${c.v.g}, q ${c.v.q === NEVER ? 'never kept' : c.v.q}, a ${c.v.a}, t ${c.v.t}, merge above ${c.v.m}`);
    console.log(line('chosen', c.s));
    console.log('next best:', pass.slice(1, 4).map(x => `[s ${x.v.s} g ${x.v.g} q ${x.v.q} a ${x.v.a} t ${x.v.t} m ${x.v.m}: over25 ${x.s.over25}, mean ${pct(x.s.mean)}]`).join(' '));
    const out = args.indexOf('--json'); if (out >= 0) fs.writeFileSync(path.resolve(args[out + 1]), JSON.stringify({ today, chosen: c, tune: tuneOf(base, c.v), passing: pass.length, scored: scored.length }, null, 1));
  }
}
