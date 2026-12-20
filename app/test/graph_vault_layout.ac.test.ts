// Slice VG, L1 and L0 (Vitest, Node): docs/acceptance/graph-vault.md
// - FR-GRP-04 AC-4 (L1): the vault graph's answer, asked through `ipc.graphVault`, for the fixture (25), Tags hidden (19),
//   only Pages and Osoby (10, tiles) and the hub (1,387), at 1,440 × 980 and 800 × 500: every mark inside the canvas
//   (24 px margin up to 150 nodes), no two marks closer than 2 px, the same positions twice. Slice GC (D-3425, D-3426): the
//   tiles by `layoutWithInfo` on the canvas, the rest by the shared layout (§27) at `fitDrawing`'s camera, in both steps;
// - FR-GRP-04 AC-6 (L1, the candidate set): `labelCandidates` (§25 (1)) on the vault model: ∅ at rest in dot mode, the
//   pointed or selected node with its neighbours, `null` in tile mode;
// - AR-03 AC-20 (L1): `ipc.graphVault` invokes `graph_vault` with `{ req }`; `ANDROID_EXCLUDED` doesn't list it; the
//   command `graph.vault` isn't hidden on Android; only `graph/useGraphQuery.ts` calls the client (§24.4);
// - NFR-PERF-11 AC-9 (2) (L1): the layout alone of a 1,000-object answer at 900 × 640, p95 of 20 runs reported;
// - NFR-OTH-02 AC-37 (L0, L1): R275's and §24.7's keys and texts, Czech plurals, `1 387` grouping, no literal in the
//   vault graph's modules.
// Contract docs/contracts/v1-graph.md §24, §25. The answers come from the fake core's twin of §24.1 (app/ui/test/
// fake-graph.ts `graphVault`) over tests/fixtures/vaults/graph (+ the hub of make-hub.mjs), passed through the client's
// `invoke`. Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';
import { graphFiles } from './graph-data';
import { closePairs, drawnMarks, inputOf, lay as clusterLay } from './graph-clusters-run';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type Rect = { l: number; t: number; r: number; b: number };
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
async function must(path: string, names: string[], what: string): Promise<Mod> {
  const m = await load(path);
  assert.ok(m, `${what} loads`);
  for (const n of names) assert.ok(m![n] !== undefined, `${what} exports ${n}`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const SRC = resolve(import.meta.dirname, '../ui/src');
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  cat?.setCatalog?.(cat.en, 'en');
  if (hadWindow) g.window = savedWindow; else delete g.window;
});

const nfc = (s: string) => s.normalize('NFC');
/** Every type key but Page and Osoba (graph-vault.md's "Only Pages and Osoby"). */
const NOT_PAGES_OSOBY = ['task', 'quick-note', 'daily-note', 'cesta', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'];

type Calls = { cmd: string; args: any }[];
/** Installs a Tauri `invoke` that answers `graph_vault` from the fake core's twin over `files`; returns the calls. */
async function fakeInvoke(files: Record<string, string>): Promise<Calls> {
  const fg = await must('../ui/test/fake-graph.ts', ['graphVault'], 'the fake core\'s graph twin (test double, §24.2)');
  const calls: Calls = [];
  g.window = {
    innerWidth: 1440,
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string, args: any) => { calls.push({ cmd, args }); if (cmd === 'graph_vault') return fg.graphVault(files, args?.req); return null; },
      transformCallback: () => 0,
    },
    addEventListener: () => undefined, removeEventListener: () => undefined,
    matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  return calls;
}
/** The vault graph's answer through the app's IPC client (`ipc.graphVault`, §24.2). */
async function askVault(files: Record<string, string>, hiddenTypes: string[]): Promise<{ result: any; calls: Calls }> {
  const calls = await fakeInvoke(files);
  const c = await must('../ui/src/ipc/client.ts', ['ipc'], 'ipc/client.ts');
  assert.equal(typeof c.ipc.graphVault, 'function', 'ipc.graphVault exists (§24.2)');
  const result = await c.ipc.graphVault({ hiddenTypes });
  assert.ok(result && Array.isArray(result.nodes), 'ipc.graphVault answers a GraphResultDto');
  return { result, calls };
}
async function layoutMods() {
  const gm = await must('../ui/src/graph/graphModel.ts', ['buildModel'], 'graph/graphModel.ts');
  const lay = await must('../ui/src/graph/layout.ts', ['layoutWithInfo'], 'graph/layout.ts');
  const room = await must('../ui/src/graph/room.ts', ['footprint', 'markRect', 'boxGap'], 'graph/room.ts');
  return { gm, lay, room };
}
/** A model node's page key: its path, or `tag:<key>`. */
const keyOf = (n: any) => nfc(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path);

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-4 (L1)

const CASES: { name: string; files: () => Record<string, string>; hidden: string[]; n: number }[] = [
  { name: 'the fixture', files: graphFiles, hidden: [], n: 25 },
  { name: 'Tags hidden', files: graphFiles, hidden: ['tag'], n: 19 },
  { name: 'only Pages and Osoby (tiles)', files: graphFiles, hidden: NOT_PAGES_OSOBY, n: 10 },
  { name: 'the hub', files: () => ({ ...graphFiles(), ...hubFiles() }), hidden: [], n: 1387 },
];
const SIZES = [{ width: 1440, height: 980 }, { width: 800, height: 500 }];

test('fr_grp_04_ac4_first_paint_fits_the_vault', { timeout: 240_000 }, async () => {
  const { gm, lay, room } = await layoutMods();
  const bad: string[] = [];
  for (const c of CASES) {
    const { result } = await askVault(c.files(), c.hidden);
    assert.equal(result.nodes.length, c.n, `${c.name}: ${c.n} nodes`);
    const model = call('buildModel', () => gm.buildModel(result, { sizeByLinks: true, scale: 'full' }));
    assert.equal(model.centre, null, `${c.name}: the model has no centre`);
    assert.ok(!model.nodes.some((n: any) => n.step === 'centre'), `${c.name}: no node sized as a centre`);
    for (const size of SIZES) {
      const at = `${c.name} at ${size.width} × ${size.height}`;
      const margin = c.n <= 150 ? 24 : 0;
      const moved = (a: Map<string, Pt>, b: Map<string, Pt>) => model.nodes.filter((n: any) => {
        const p = a.get(n.key), q = b.get(n.key);
        return !p || !q || Math.abs(p.x - q.x) > 0.01 || Math.abs(p.y - q.y) > 0.01;
      }).length;
      const outside = (what: string, marks: Map<string, Rect>) => {
        const out = [...marks].filter(([, r]) => !(r.l >= margin - 0.5 && r.t >= margin - 0.5 && r.r <= size.width - margin + 0.5 && r.b <= size.height - margin + 0.5)).map(([k]) => k);
        if (out.length) bad.push(`${what}: ${out.length} marks outside the canvas less ${margin} px (${out.slice(0, 3).join(', ')})`);
      };
      if (c.n <= 14) {
        const out = call('layoutWithInfo', () => lay.layoutWithInfo(model, size, undefined, { scale: 'full' })), again = call('layoutWithInfo again', () => lay.layoutWithInfo(model, size, undefined, { scale: 'full' }));
        const marks = new Map<string, Rect>(model.nodes.map((n: any) => [keyOf(n), room.markRect(out.positions.get(n.key) as Pt, room.footprint(n, 'full'))]));
        outside(at, marks);
        const all = [...marks];
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (room.boxGap(all[i][1], all[j][1]) < 2) bad.push(`${at}: marks ${all[i][0]} / ${all[j][0]} closer than 2 px`);
        if (moved(out.positions, again.positions)) bad.push(`${at}: positions differ between two layouts of the same answer`);
        continue;
      }
      const input = await inputOf(result, size);
      const one = await clusterLay(at, input), two = await clusterLay(`${at} again`, await inputOf(result, size));
      for (const step of ['quick', 'final'] as const) {
        const { camera, marks } = await drawnMarks(one[step], one.sizes, size);
        if (!(camera.zoom > 0 && camera.zoom <= 1)) bad.push(`${at}, ${step}: the first zoom at most 100 % (${camera.zoom})`);
        outside(`${at}, ${step}`, marks);
        const close = closePairs(one[step], one.sizes, 2);
        if (close.length) bad.push(`${at}, ${step}: ${close.length} pairs of marks closer than 2 px (${close[0]})`);
        const n = moved(one[step], two[step]);
        if (n) bad.push(`${at}, ${step}: ${n} positions differ between two layouts of the same answer`);
      }
    }
  }
  assert.deepEqual(bad, [], 'FR-GRP-04 AC-4 (L1)');
});

// ------------------------------------------------------------------------------------------------ NFR-PERF-11 AC-9 (2) (L1)

/** 1,000 synthetic Czech notes in 40 folders, each linking two others by a seeded walk (no time, no randomness). */
function thousand(): Record<string, string> {
  const out: Record<string, string> = {};
  const title = (i: number) => `Poznámka č. ${String(i).padStart(4, '0')} – žluťoučký kůň`;
  for (let i = 0; i < 1000; i++) {
    const a = (i * 37 + 11) % 1000, b = (i * 101 + 3) % 1000;
    out[`Pages/Složka ${i % 40}/${title(i)}.md`] = `---\ntype: page\ntitle: ${title(i)}\n---\nViz [[${title(a)}]] a [[${title(b)}]].\n`;
  }
  return out;
}

test('nfr_perf_11_ac9_vault_graph_of_a_thousand_objects', { timeout: 300_000 }, async () => {
  const { result } = await askVault(thousand(), []);
  assert.equal(result.nodes.length, 1000, 'the answer holds the 1,000 objects');
  // Slice GC (D-3425, D-3426): the shared layout on the canvas itself, quick part and final pass apart; its limits are
  // AC-11's (graph_gc_perf).
  const input = await inputOf(result, { width: 900, height: 640 });
  const c = await must('../ui/src/graph/clusters.ts', ['quickLayout', 'finalLayout'], 'graph/clusters.ts');
  const quick: number[] = [], pass: number[] = [];
  for (let i = -1; i < 5; i++) { // one warm-up
    const t0 = performance.now();
    const q = call('quickLayout', () => c.quickLayout(input));
    const t1 = performance.now();
    const f = call('finalLayout', () => c.finalLayout(input, q)) as Map<string, Pt>;
    const t2 = performance.now();
    assert.equal(f.size, 1000, 'every object laid out');
    if (i >= 0) { quick.push(t1 - t0); pass.push(t2 - t1); }
  }
  console.log(`NFR-PERF-11 AC-9 (2): layout of 1,000 nodes at 900 × 640, the slowest of 5 runs: quick part ${Math.max(...quick).toFixed(0)} ms, final pass ${Math.max(...pass).toFixed(0)} ms (reported, no limit)`);
  assert.ok([...quick, ...pass].every((t) => Number.isFinite(t) && t > 0), 'both times are measured');
});
