// Development scoring for HIDING-SPEC.md, "Faces behind glass, fourth measurement": every combination of the four
// rules on the closed list, from boxes already recorded, and the choice by the spec's rule. Node only: no browser, no
// photo is opened. NEVER give it the held-out set: that one is scored once, with hiding-score.mjs, after the choice.
//
//   node tools/bench/hiding-glass.mjs --set <labels.jsonl>,<wide.jsonl>,<glass.jsonl>[,<glass.jsonl>...] [--set ...] [--json out.json]
//
//   wide.jsonl   a run of hiding-measure.mjs --tune wide on the set (every ordinary pass, faces from 0.05 up)
//   glass.jsonl  a run of hiding-measure.mjs on the same photos with a tune file that switches on every glass pass:
//                { "face": { "small": 0, "glass": { "floor": 0.05, "plateMin": 0.5, "wide": 7, "up": [1, 6], "passes": [
//                  { "tile": 320 }, { "tile": 320, "gamma": 0.5 }, { "tile": 320, "stretch": [2, 98] }, { "tile": 320, "gamma": 0.5, "stretch": [2, 98] },
//                  { "tile": 200 }, { "tile": 200, "gamma": 0.5 }, { "tile": 200, "stretch": [2, 98] }, { "tile": 200, "gamma": 0.5, "stretch": [2, 98] } ] } } }
//                Only its glass boxes are used; its plate boxes must equal the wide run's.
// The reader's own plate box is not in a recorded run: for rule 4 (the band) the detector's plate boxes scoring 0.5
// or more stand in for it, as in the first development scoring.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { middle, unionArea, median, passesOf, seconds } from './hiding-score.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = createRequire(import.meta.url)(path.join(APP, 'lib/redact.js'));
const clone = o => JSON.parse(JSON.stringify(o));
const REGION = { plateMin: 0.5, wide: 7, up: [1, 6] }; // Reading 1 of the spec

// the spec's closed list: floor (rule 1), zoom (rule 2), tone (rule 3), band (rule 4)
export const FLOORS = [null, 0.2, 0.15, 0.1], ZOOMS = [0, 320, 200], TONES = [null, { gamma: 0.5 }, { stretch: [2, 98] }, { gamma: 0.5, stretch: [2, 98] }], BANDS = [null, [2.5, 4.5, 5]];
export function tuneOf(v) {
  const t = clone(T.TUNE);
  if (v.floor || v.zoom || v.tone || v.band) t.face.glass = { ...REGION, ...(v.floor ? { floor: v.floor } : {}), ...(v.zoom ? { zoom: v.zoom } : {}), ...(v.tone ? { tone: v.tone } : {}), band: v.band || null };
  return t;
}
export const nameOf = v => [v.floor ? `floor ${v.floor}` : '', v.zoom ? `zoom ${v.zoom}` : '', v.tone ? `tone ${[v.tone.gamma ? 'gamma' : '', v.tone.stretch ? 'stretch' : ''].filter(Boolean).join('+')}` : '', v.band ? 'band' : ''].filter(Boolean).join(', ') || 'the covers as shipped';
// the glass reads a setting adds on one picture (the worker's own arithmetic), at a width (boxes scaled to it)
export function glassRuns(row, tune, width) {
  const gl = tune.face.glass, passes = T.glassPasses(gl, tune.face); if (!passes.length) return 0;
  const k = width ? width / row.W : 1, W = row.W * k, H = row.H * k;
  const makers = row.plates.map(b => ({ x1: b.x1 * k, y1: b.y1 * k, x2: b.x2 * k, y2: b.y2 * k, score: b.s })).filter(b => b.score >= gl.plateMin && T.crediblePlate(b, W, H, tune.plate));
  const regions = T.glassReadRegions(T.glassRegions(makers, W, H, gl));
  return passes.reduce((n, p) => n + T.glassTiles(regions, p, tune.face.overlap).length, 0);
}
export function scoreOne(label, row, tune) {
  const want = passesOf(tune.face);
  const faces = row.faces.filter(b => want.has(b.p || 'base')).map(b => ({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, score: b.s, pass: b.p || 'base' }));
  const plates = row.plates.map(b => ({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, score: b.s }));
  const readBoxes = tune.face.glass && tune.face.glass.band ? plates.filter(b => b.score >= 0.5).map(({ score, ...b }) => b) : [];
  const covers = T.planCovers({ plates, faces, readBoxes }, row.W, row.H, { tune }).filter(c => c.by === 'auto');
  return { faces: label.faces.map(f => ({ ...f, hidden: T.fullyCovered(middle(f), covers) })), area: unionArea(covers, row.W, row.H) / (row.W * row.H) };
}
export function scoreAll(sets, v, width = 1920) {
  const tune = tuneOf(v), out = { v, name: nameOf(v), glass: 0, glassLeft: [], other: 0, otherLeft: [], areas: [], over25: [], added: [], secs: [] };
  for (const set of sets) for (const row of set.rows) {
    const r = scoreOne(set.labels.get(row.file) || { faces: [] }, row, tune), id = `${set.name}/${row.file}`;
    r.faces.forEach((f, i) => { const gl = (f.marks || []).includes('behind-glass'); if (gl) { out.glass++; if (!f.hidden) out.glassLeft.push(`${id}#${i}`); } else { out.other++; if (!f.hidden) out.otherLeft.push(`${id}#${i}`); } });
    out.areas.push(r.area); if (r.area > 0.25) out.over25.push(id);
    const per = row.faceMs / row.faceRuns / 1000, runs = glassRuns(row, tune, width); // seconds per detector read, from the wide run
    out.added.push(runs * per); out.secs.push(seconds(row, tune, width) + runs * per);
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  Object.assign(out, { pictures: out.areas.length, over50: out.areas.filter(a => a > 0.5).length, medianArea: median(out.areas), meanArea: mean(out.areas), maxArea: Math.max(...out.areas), addedMedian: median(out.added), addedMean: mean(out.added), addedMax: Math.max(...out.added), secsMedian: median(out.secs), secsMax: Math.max(...out.secs) });
  return out;
}
// the spec's choice: most glass faces hidden among those that (a) leave no other face newly visible, (b) put no
// picture over 25% covered that is not so today, (c) keep a 1920 px photo under 10 s; ties: least mean share, fastest
export function choose(base, list, cap = 10) {
  const ok = list.filter(s => s.otherLeft.every(x => base.otherLeft.includes(x)) && s.over25.every(x => base.over25.includes(x)) && s.secsMedian < cap); // (c) read as the second measurement read its cap: the median photo
  const best = [...ok].sort((a, b) => a.glassLeft.length - b.glassLeft.length || a.meanArea - b.meanArea || a.addedMean - b.addedMean)[0];
  return best && best.glassLeft.length < base.glassLeft.length ? best : base;
}
export function loadSet(spec) {
  const read = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const [l, w, ...gs] = spec.split(',').map(p => path.resolve(p)), glass = new Map(gs.flatMap(read).map(r => [r.file, r]));
  const rows = read(w).map(r => {
    if (r.tune !== 'wide') throw new Error(`${w}: not a wide-open run`);
    const g = glass.get(r.file); if (!g || g.error) throw new Error(`${r.file}: no glass run for it`);
    if (g.W !== r.W || g.H !== r.H || JSON.stringify(g.plates) !== JSON.stringify(r.plates)) throw new Error(`${r.file}: the glass run saw other plates or another size than the wide run`);
    return { ...r, faces: [...r.faces, ...g.faces.filter(b => String(b.p || '').startsWith('glass'))], glassRuns: g.glassRuns || 0, glassMs: g.glassMs || 0 };
  });
  return { name: path.basename(path.dirname(l)), labels: new Map(read(l).map(r => [r.file, r])), rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), specs = [], jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
  args.forEach((a, i) => { if (a === '--set') specs.push(args[i + 1]); });
  if (!specs.length) { console.error('usage: node tools/bench/hiding-glass.mjs --set <labels>,<wide.jsonl>,<glass.jsonl> [--set ...] [--json out.json]'); process.exit(2); }
  const sets = specs.map(loadSet), list = [];
  for (const floor of FLOORS) for (const zoom of ZOOMS) for (const tone of TONES) list.push(scoreAll(sets, { floor, zoom, tone, band: null }));
  // rule 4 comes last on the list: alone, and with the best of the rules before it
  const before = choose(list[0], list); list.push(scoreAll(sets, { floor: null, zoom: 0, tone: null, band: BANDS[1] })); if (before !== list[0]) list.push(scoreAll(sets, { ...before.v, band: BANDS[1] }));
  const base = list[0], pct = x => (100 * x).toFixed(1) + '%', line = s => `${s.name.padEnd(46)} | glass left ${s.glassLeft.length} of ${s.glass} | other left ${s.otherLeft.length} of ${s.other} | over 25%: ${s.over25.length}, over 50%: ${s.over50} of ${s.pictures} | area median ${pct(s.medianArea)} mean ${pct(s.meanArea)} max ${pct(s.maxArea)} | added s at 1920: median ${s.addedMedian.toFixed(1)} mean ${s.addedMean.toFixed(1)} max ${s.addedMax.toFixed(1)} | whole detect step, slowest photo ${s.secsMax.toFixed(1)} s`;
  const gr = sets.flatMap(s => s.rows), runs = gr.reduce((a, r) => a + r.glassRuns, 0), ms = gr.reduce((a, r) => a + r.glassMs, 0);
  console.log(`${gr.length} pictures; the glass run made ${runs} extra reads in ${(ms / 1000).toFixed(0)} s (${runs ? (ms / runs).toFixed(0) : '-'} ms a read; an ordinary read took ${(gr.reduce((a, r) => a + r.faceMs, 0) / gr.reduce((a, r) => a + r.faceRuns, 0)).toFixed(0)} ms in the wide run)`);
  for (const s of list) console.log(line(s));
  const best = choose(base, list);
  console.log('\nstill visible with the shipped covers: ' + base.glassLeft.join(', '));
  console.log('the choice by the spec\'s rule: ' + best.name + (best === base ? ' (nothing allowed hides more glass faces than the shipped covers)' : `; still visible: ${best.glassLeft.join(', ') || 'none'}`));
  console.log('tune: ' + JSON.stringify(best === base ? {} : { face: { glass: tuneOf(best.v).face.glass } }));
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ base, best, list }, null, 1));
}
