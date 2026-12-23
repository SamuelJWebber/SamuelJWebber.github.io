// The offline block lookup (lib/geocode.js): ends the street map names CONNECTOR or leaves blank are not cross streets.
// A made-up tile for the rule, and the bundled city tiles for the places the browser tests use.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { locate, tileName, badName } = require('../../lib/geocode.js');

// one street running north in three pieces: B ST to a CONNECTOR, CONNECTOR to C ST, and a dead end past C ST
const lat0 = 40.80000, lon0 = -73.90000, step = 0.00090; // about 100 m a piece
const flat = (a, b) => [Math.round(a[0] * 1e5), Math.round(a[1] * 1e5), Math.round((b[0] - a[0]) * 1e5), Math.round((b[1] - a[1]) * 1e5)];
const P = i => [lat0 + i * step, lon0];
const n = ['TEST AVE', 'B ST', 'CONNECTOR', 'C ST', ''];
// [street, borough, from, to, left lo, left hi, right lo, right hi, zip left, zip right, bike lane, points]
const tile = { n, s: [
  [0, 2, 1, 2, 101, 199, 100, 198, '10451', '10451', 0, flat(P(0), P(1))],
  [0, 2, 2, 3, 201, 299, 200, 298, '10451', '10451', 0, flat(P(1), P(2))],
  [0, 2, 3, 4, 301, 399, 300, 398, '10451', '10451', 0, flat(P(2), P(3))],
] };

test('a block that ends at a CONNECTOR is named after the next real cross street, and is not a corner', () => {
  const r = locate(tile, lat0 + step * 0.97, lon0 + 0.00005); // 3 m from the connector end of the first piece
  assert.equal(r.street, 'TEST AVE');
  assert.equal(r.crossFrom, 'B ST'); assert.equal(r.crossTo, 'C ST', 'past the connector to the next real street');
  assert.equal(r.atIntersection, false, 'a connector end is not a corner'); assert.ok(r.houseNumber, 'a house number instead');
});
test('the piece that starts at a CONNECTOR takes the name from the piece before it', () => {
  const r = locate(tile, lat0 + step * 1.5, lon0 + 0.00005);
  assert.equal(r.crossFrom, 'B ST'); assert.equal(r.crossTo, 'C ST');
});
test('a blank end with nothing past it stays blank (a dead end), and a real end still makes a corner', () => {
  const r = locate(tile, lat0 + step * 2.98, lon0 + 0.00005);
  assert.equal(r.crossFrom, 'C ST'); assert.equal(r.crossTo, '');
  assert.equal(r.atIntersection, false);
  const c = locate(tile, lat0 + step * 2.02, lon0 + 0.00005);
  assert.equal(c.atIntersection, true); assert.equal(c.nearestCross, 'C ST');
  assert.ok(badName('CONNECTOR') && badName('') && badName('DEAD END') && !badName('E 183 ST'));
});
test('the bundled city tiles still give the places the browser tests use', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(APP, 'geo/index.json'), 'utf8'));
  const at = (lat, lon) => locate(JSON.parse(fs.readFileSync(path.join(APP, 'geo', tileName(lat, lon, idx.tile)), 'utf8')), lat, lon);
  const a = at(40.72260, -73.99820); assert.deepEqual([a.street, a.atIntersection, a.nearestCross], ['CROSBY ST', true, 'SPRING ST']);
  const b = at(40.72395, -73.99745); assert.deepEqual([b.street, b.houseNumber, b.crossFrom, b.crossTo], ['PRINCE ST', '76', 'CROSBY ST', 'BROADWAY']);
});
