// Slice GC: loading and running the layout (docs/contracts/v1-graph.md §27.1) for the L1 tests. A missing module, a
// missing export and a thrown error are assertion failures (TS-I1). Layouts are kept per input within a test file.
import assert from 'node:assert/strict';
import type { ClusterInput } from '../ui/src/graph/clusters';
import type { GraphResultDto } from '../ui/src/graph/types';
import { CANVAS, k56, k8, k8g, k8i, sizesOf, toInput, type CanvasName, type Pair, type Pos, type Sizes, type Synth } from './graph-clusters-data';
import { fixture, linksOf, type FixtureName } from './graph-clusters-fixtures';

export type Mod = Record<string, any>;
export async function load(file: 'clusters' | 'planar' | 'layoutJob' | 'marks' | 'graphModel' | 'room', names: string[] = []): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ `../ui/src/graph/${file}.ts`)) as Mod; } catch { m = null; }
  assert.ok(m, `ui/src/graph/${file}.ts loads (v1-graph §27)`);
  for (const n of names) assert.ok(m![n] !== undefined, `graph/${file}.ts exports ${n} (v1-graph §27)`);
  return m!;
}
/** Runs `f`; a thrown error is an assertion failure naming the call. */
export function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw: ${String((e as Error)?.message ?? e)}`); }
}
export type Laid = { input: ClusterInput; sizes: Sizes; links: Pair[]; quick: Pos; final: Pos };
export async function lay(what: string, input: ClusterInput): Promise<Laid> {
  const c = await load('clusters', ['quickLayout', 'finalLayout']);
  const quick = call(`quickLayout(${what})`, () => c.quickLayout(input) as Pos);
  positionsOf(`quickLayout(${what})`, input, quick);
  const final = call(`finalLayout(${what})`, () => c.finalLayout(input, quick) as Pos);
  positionsOf(`finalLayout(${what})`, input, final);
  return { input, sizes: sizesOf(input), links: input.edges as Pair[], quick, final };
}
/** One finite position per node of the input and no other. */
export function positionsOf(what: string, input: ClusterInput, pos: Pos) {
  assert.ok(pos instanceof Map, `${what} returns a Map`);
  assert.deepEqual([...pos.keys()].sort(), input.nodes.map((n) => n.key).sort(), `${what}: a position for every node and no other`);
  assert.deepEqual([...pos].filter(([, p]) => !Number.isFinite(p.x) || !Number.isFinite(p.y)).map(([k]) => k), [], `${what}: every position is finite`);
}
/** The app's `clusterInput(buildModel(result, …), canvas)`. */
export async function inputOf(r: GraphResultDto, canvas: { width: number; height: number }, scale: 'full' | 'panel' = 'full', sizeByLinks = true): Promise<ClusterInput> {
  const gm = await load('graphModel', ['buildModel']), c = await load('clusters', ['clusterInput']);
  const model = call('buildModel', () => gm.buildModel(r, { sizeByLinks, scale }));
  return call('clusterInput', () => c.clusterInput(model, { ...canvas }) as ClusterInput);
}
const SYNTH: Record<string, () => Synth> = { K8: k8, K8i: k8i, K8g: k8g, K56: k56 };
export type GraphName = 'K8' | 'K8i' | 'K8g' | 'K56' | FixtureName;
export const synth = (name: string): Synth => SYNTH[name]();
const KEPT = new Map<string, Promise<Laid>>();
/** A graph of R281 laid out on a canvas, once per test file. */
export function laid(name: GraphName, canvas: CanvasName): Promise<Laid> {
  const id = `${name} ${canvas}`;
  let p = KEPT.get(id);
  if (!p) {
    p = (async () => {
      if (SYNTH[name]) return lay(id, toInput(synth(name), CANVAS[canvas]));
      const r = await fixture(name as FixtureName);
      const input = await inputOf(r, CANVAS[canvas]);
      const unordered = (e: readonly Pair[]) => e.map(([a, b]) => [a, b].sort().join('|')).sort();
      assert.deepEqual(unordered(input.edges as Pair[]), unordered(linksOf(r)), `${id}: clusterInput carries the answer's links, one per pair`);
      return lay(id, input);
    })();
    p.catch(() => {});
    KEPT.set(id, p);
  }
  return p;
}
/** The marks as drawn (R278, R279): `fitDrawing`'s camera, a dot max(size · zoom, 4) px wide, in canvas coordinates. */
export async function drawnMarks(pos: Pos, sizes: Sizes, canvas: { width: number; height: number }) {
  const c = await load('clusters', ['fitDrawing']);
  const camera = call('fitDrawing', () => c.fitDrawing(pos, sizes, { ...canvas }) as { zoom: number; panX: number; panY: number; min?: number });
  const marks = new Map([...pos].map(([k, p]) => {
    const x = canvas.width / 2 + camera.panX + p.x * camera.zoom, y = canvas.height / 2 + camera.panY + p.y * camera.zoom, h = Math.max(sizes.get(k)! * camera.zoom, 4) / 2;
    return [k, { l: x - h, t: y - h, r: x + h, b: y + h }] as const;
  }));
  return { camera, marks };
}
/** Pairs of mark boxes (layout units at 100 %, as FR-GRP-01 AC-54 measures them) closer than `least` px. */
export function closePairs(pos: Pos, sizes: Sizes, least: number): string[] {
  const at = [...pos].map(([k, p]) => ({ k, ...p, h: sizes.get(k)! / 2 }));
  const out: string[] = [];
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const a = at[i], b = at[j], gap = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) - a.h - b.h;
    if (gap < least - 1e-6) out.push(`${a.k} / ${b.k} ${gap.toFixed(2)} px`);
  }
  return out;
}
export const samePositions = (what: string, a: Pos, b: Pos) => {
  const list = (p: Pos) => [...p].map(([k, q]) => [k, q.x, q.y] as const).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  assert.deepEqual(list(a), list(b), `${what}: identical positions`);
};
