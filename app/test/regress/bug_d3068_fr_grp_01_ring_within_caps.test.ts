// D-3068 (slice GL QA finding 2; FR-GRP-01 AC-75 (1), (6); R257 Caps, D-2960; docs/contracts/v1-graph.md §21.2 step 5):
// a radius that grows so adjacent labels don't touch stops at its cap. The search's first step (twice the start) wasn't
// held to the cap, so on a canvas about 400 px high the ring of a 288 px panel ran off the bottom.
// The ring invariants on random footprints and canvases (graph.md part six, L2) are here too.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ASPECT_MAX, ringClear, ringMin, ringRadii, roomOf, type Footprint } from '../../ui/src/graph/room';

const CENTRE: Footprint = { w: 47, top: 23.5, bottom: 23.5, lw: 87, lbelow: 18 };
const tile = (lw: number): Footprint => ({ w: 28, top: 14, bottom: 14, lw, lbelow: 18 });

function radii(ring: Footprint[], size: { width: number; height: number }, margin: number, deeper = false) {
  return ringRadii(roomOf(size, margin), ring, deeper, { centre: CENTRE, lower: ringMin(size), size });
}

test('bug_d3068_fr_grp_01_ring_grown_for_labels_stops_at_its_cap', () => {
  const size = { width: 260, height: 400 };
  const r = radii(Array.from({ length: 8 }, () => tile(87)), size, 12);
  assert.ok(r.ry > ASPECT_MAX * r.rx, `setup: the labels make ry grow (rx ${r.rx}, ry ${r.ry})`);
  assert.ok(r.ry <= r.capY + 0.01, `ry ${r.ry} is at most capY ${r.capY}`);
  assert.ok(r.rx <= r.capX + 0.01, `rx ${r.rx} is at most capX ${r.capX}`);
});

test('fr_grp_01_ring_invariants_on_random_rings', () => {
  const foot = fc.record({ w: fc.constantFrom(28, 32), lw: fc.integer({ min: 0, max: 150 }) })
    .map(({ w, lw }): Footprint => ({ w, top: w / 2, bottom: w / 2, lw, lbelow: lw ? 18 : 0 }));
  const arb = fc.record({
    ring: fc.array(foot, { minLength: 1, maxLength: 13 }), deeper: fc.boolean(), margin: fc.constantFrom(12, 24),
    width: fc.integer({ min: 200, max: 1400 }), height: fc.integer({ min: 250, max: 1000 }),
  });
  for (const seed of [1, 2, 3]) fc.assert(fc.property(arb, (c) => {
    const size = { width: c.width, height: c.height };
    const r = radii(c.ring, size, c.margin, c.deeper);
    assert.ok([r.r, r.rx, r.ry].every(Number.isFinite), 'finite radii');
    assert.ok(r.rx >= 0 && r.ry >= 0 && r.rx <= r.capX + 0.01 && r.ry <= r.capY + 0.01, `inside the caps: ${JSON.stringify(r)}`);
    if (r.r <= r.capX && r.r <= r.capY) assert.ok(r.rx === r.r && r.ry === r.r, `no cap binds: a circle of the natural radius: ${JSON.stringify(r)}`);
    // Longer than 1.4 only where the labels asked for it (D-2960): at 0.1 px less, two of them are closer than 8 px.
    const tall = r.ry > ASPECT_MAX * r.rx + 0.02, wide = r.rx > ASPECT_MAX * r.ry + 0.02;
    if (tall) assert.ok(!ringClear(c.ring, r.rx, r.ry - 0.1), `taller than 1.4 only for labels: ${JSON.stringify(r)}`);
    if (wide) assert.ok(!ringClear(c.ring, r.rx - 0.1, r.ry), `wider than 1.4 only for labels: ${JSON.stringify(r)}`);
  }), { seed, numRuns: 2000 });
});
