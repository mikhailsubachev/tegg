// Slice VG, L1 and L0 (Vitest, Node): docs/acceptance/graph-vault.md
// - FR-GRP-04 AC-4 (L1 with the real d3-force): the vault graph's answer, asked through `ipc.graphVault`, laid out by
//   `layoutOnArea(buildModel(…), size, undefined, { scale: 'full' })` (§24.4) for the fixture (25), Tags hidden (19),
//   only Pages and Osoby (10, tiles) and the hub (1,387), at 1,440 × 980 and 800 × 500: every mark inside the drawing
//   (24 px margin up to 150 nodes), no two marks closer than 2 px, the same positions twice;
// - FR-GRP-04 AC-5 (L1): no placement rule for unlinked objects (D-3367): with Tags hidden, Osamělá and Faktury are not on
//   a common circle outside the linked nodes, and the positions are the force layout's of the same answer, no centre;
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

const P = {
  plan: 'Pages/Plán čtvrtletí.md', rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', jana: 'Osoby/Jana Nováková.md',
  beta: 'Projekty/Projekt Beta.md', shrnuti: 'Pages/Shrnutí.md', vydaje: 'Pages/Výdaje 2026.md', ukol: 'Tasks/Zaplatit fakturu.md',
  den: 'Daily/2026-10-07.md', nakup: 'Pages/Nákupní seznam.md', graf: 'Images/Graf výdajů.md', recept: 'Pages/Recept na koláč.md',
  osamela: 'Pages/Osamělá.md', faktury: 'Pages/Faktury.md',
} as const;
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
  const lay = await must('../ui/src/graph/layout.ts', ['layoutOnArea', 'layoutWithInfo'], 'graph/layout.ts');
  const room = await must('../ui/src/graph/room.ts', ['footprint', 'markRect', 'drawingArea', 'boxGap'], 'graph/room.ts');
  return { gm, lay, room };
}
/** A model node's page key: its path, or `tag:<key>`. */
const keyOf = (n: any) => nfc(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path);

// The three criteria here already hold before slice VG's build: the layout lays out a graph with no centre (D-3367)
// and the fake core answers graph_vault. Committed apart under Red-First-Exempt (D-3374).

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
      const out = call('layoutOnArea', () => lay.layoutOnArea(model, size, undefined, { scale: 'full' }));
      const again = call('layoutOnArea again', () => lay.layoutOnArea(model, size, undefined, { scale: 'full' }));
      const area = room.drawingArea(c.n, size);
      // The drawing area about the canvas's centre (the canvas itself up to 150 nodes, R263).
      const box: Rect = { l: (size.width - area.width) / 2, t: (size.height - area.height) / 2, r: (size.width + area.width) / 2, b: (size.height + area.height) / 2 };
      const margin = c.n <= 150 ? 24 : 0;
      const marks: { k: string; r: Rect }[] = model.nodes.map((n: any) => ({ k: keyOf(n), r: room.markRect(out.positions.get(n.key) as Pt, room.footprint(n, 'full')) }));
      const outside = marks.filter((m) => !(m.r.l >= box.l + margin - 0.5 && m.r.t >= box.t + margin - 0.5 && m.r.r <= box.r - margin + 0.5 && m.r.b <= box.b - margin + 0.5)).map((m) => m.k);
      if (outside.length) bad.push(`${c.name} at ${size.width} × ${size.height}: ${outside.length} marks outside the drawing less ${margin} px (${outside.slice(0, 3).join(', ')})`);
      let close = 0, first = '';
      for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
        if (room.boxGap(marks[i].r, marks[j].r) < 2) { close++; first ||= `${marks[i].k} / ${marks[j].k}`; }
      }
      if (close) bad.push(`${c.name} at ${size.width} × ${size.height}: ${close} pairs of marks closer than 2 px (${first})`);
      const moved = model.nodes.filter((n: any) => {
        const a = out.positions.get(n.key) as Pt, b = again.positions.get(n.key) as Pt;
        return !a || !b || Math.abs(a.x - b.x) > 0.01 || Math.abs(a.y - b.y) > 0.01;
      }).length;
      if (moved) bad.push(`${c.name} at ${size.width} × ${size.height}: ${moved} positions differ between two layouts of the same answer`);
    }
  }
  assert.deepEqual(bad, [], 'FR-GRP-04 AC-4 (L1)');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-5 (L1)

test('fr_grp_04_ac5_unlinked_objects_get_no_special_treatment', async () => {
  const { gm, lay, room } = await layoutMods();
  const { result } = await askVault(graphFiles(), ['tag']);
  assert.equal(result.nodes.length, 19, 'Tags hidden: 19 nodes');
  const degreeHere = new Map<string, number>();
  const sk = (id: any) => nfc('path' in id ? id.path : `tag:${id.tag}`);
  for (const e of result.edges) for (const k of [sk(e.a), sk(e.b)]) degreeHere.set(k, (degreeHere.get(k) ?? 0) + 1);
  const unlinked = result.nodes.map((n: any) => sk(n.id)).filter((k: string) => !degreeHere.has(k)).sort();
  assert.deepEqual(unlinked, [nfc(P.faktury), nfc(P.osamela)], 'Osamělá and Faktury are the unlinked nodes with Tags hidden');
  const model = gm.buildModel(result, { sizeByLinks: true, scale: 'full' });
  for (const size of SIZES) {
    const out = call('layoutOnArea', () => lay.layoutOnArea(model, size, undefined, { scale: 'full' }));
    const force = call('layoutWithInfo', () => lay.layoutWithInfo(model, room.drawingArea(19, size), undefined, { scale: 'full' }));
    const byKey = new Map<string, Pt>(model.nodes.map((n: any) => [keyOf(n), out.positions.get(n.key) as Pt]));
    const off = model.nodes.filter((n: any) => {
      const a = out.positions.get(n.key) as Pt, b = force.positions.get(n.key) as Pt;
      return !a || !b || Math.abs(a.x - b.x) > 0.01 || Math.abs(a.y - b.y) > 0.01;
    }).map(keyOf);
    assert.deepEqual(off, [], `${size.width} × ${size.height}: the positions are the force layout's of the same answer without a centre (no extra rule, not layoutAmong)`);
    const c = { x: size.width / 2, y: size.height / 2 };
    const dist = (k: string) => Math.hypot(byKey.get(k)!.x - c.x, byKey.get(k)!.y - c.y);
    const dO = dist(nfc(P.osamela)), dF = dist(nfc(P.faktury));
    const linkedMax = Math.max(...[...byKey.keys()].filter((k) => degreeHere.has(k)).map(dist));
    const onCircle = Math.abs(dO - dF) <= 2 && Math.min(dO, dF) > linkedMax;
    assert.ok(!onCircle, `${size.width} × ${size.height}: Osamělá (${dO.toFixed(1)}) and Faktury (${dF.toFixed(1)}) are not on a common circle around the linked nodes (max ${linkedMax.toFixed(1)}; D-3367)`);
  }
  const osamela = model.nodes.find((n: any) => keyOf(n) === nfc(P.osamela));
  const other = model.nodes.find((n: any) => keyOf(n) === nfc(P.vydaje));
  assert.deepEqual([osamela?.shape, osamela?.size, osamela?.mode], [other?.shape, other?.size, other?.mode], 'Osamělá is drawn like any small Page (no badge, no other mark)');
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
  const { gm, lay } = await layoutMods();
  const { result } = await askVault(thousand(), []);
  assert.equal(result.nodes.length, 1000, 'the answer holds the 1,000 objects');
  const model = gm.buildModel(result, { sizeByLinks: true, scale: 'full' });
  const size = { width: 900, height: 640 };
  call('layoutOnArea', () => lay.layoutOnArea(model, size, undefined, { scale: 'full' })); // warm-up
  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    call('layoutOnArea', () => lay.layoutOnArea(model, size, undefined, { scale: 'full' }));
    times.push(performance.now() - t0);
  }
  const s = [...times].sort((a, b) => a - b);
  const p95 = s[Math.ceil(0.95 * s.length) - 1];
  console.log(`NFR-PERF-11 AC-9 (2): layout of 1,000 nodes at 900 × 640, p95 ${p95.toFixed(0)} ms of 20 runs (reported, no limit)`);
  assert.ok(Number.isFinite(p95), 'the time is measured');
});
