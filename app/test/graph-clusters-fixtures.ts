// Slice GC (docs/acceptance/graph-clusters.md R281 "Fixtures"): the fixture graphs' answers through the fake core's
// reference walk, and the recorder of AC-96 (2)'s numbers. Run-time imports of app modules are dynamic (TS-I1).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';
import { BIN, PLAN, REPO, graphFiles, hubsFiles, souhvezdiFiles } from './graph-data';
import { CANVAS, CANVASES, crossings, k8, k8g, k8i, toResult, type CanvasName, type Pair } from './graph-clusters-data';

type Mod = Record<string, any>;
export const FIXTURES = {
  'Plán d3': { centre: PLAN, depth: 3, nodes: 23 }, 'Třicítka d1': { centre: 'Pages/Třicítka/Třicítka.md', depth: 1, nodes: 30 },
  'Domácnost d2': { centre: 'Pages/Domácnost/Domácnost.md', depth: 2, nodes: 47 }, 'Souhvězdí d2': { centre: 'Pages/Souhvězdí/Souhvězdí.md', depth: 2, nodes: 150 },
  'Rozcestník d2': { centre: 'Pages/Hub/Rozcestník.md', depth: 2, nodes: 161 },
} as const;
export type FixtureName = keyof typeof FIXTURES;
export const FIXTURE_NAMES = Object.keys(FIXTURES) as FixtureName[];

/** Třicítka (graph.md part five "Fixtures"), as the older L1 tests write it. */
function tricitka(files: Record<string, string>) {
  const title = (n: number) => `Body porady o plánu ${String(n).padStart(2, '0')}`;
  files['Pages/Třicítka/Třicítka.md'.normalize('NFC')] = `---\ntype: page\ntitle: Třicítka\n---\nBody porady: ${Array.from({ length: 29 }, (_, i) => `[[${title(i + 1)}]]`).join(' ')}\n`;
  for (let n = 1; n <= 29; n++) files[`Pages/Třicítka/${title(n)}.md`.normalize('NFC')] = `---\ntype: page\ntitle: ${title(n)}\n---\nBod ${n}.\n`;
}
let VAULT: Record<string, string> | null = null;
export function fixtureVault(): Record<string, string> {
  if (!VAULT) { VAULT = { ...graphFiles(), ...hubFiles(), ...hubsFiles(), ...souhvezdiFiles() }; tricitka(VAULT); }
  return VAULT;
}
export async function walk(centre: string, depth: 1 | 2 | 3): Promise<GraphResultDto> {
  const fg = (await import('../ui/test/fake-graph')) as Mod;
  return fg.graphNeighbourhood(fixtureVault(), { centre: centre.normalize('NFC'), depth, hiddenTypes: [], cap: 1000, showAll: false } as GraphRequestDto, BIN) as GraphResultDto;
}
export async function fixture(name: FixtureName): Promise<GraphResultDto> {
  const f = FIXTURES[name];
  const r = await walk(f.centre, f.depth);
  assert.equal(r.nodes.length, f.nodes, `setup: ${name} has ${f.nodes} nodes (R281)`);
  return r;
}

/** The answer's links by the model's node keys (an object's ID, else its path, or `tag:<key>`: §27.1's `NodeKey`). */
export function linksOf(r: GraphResultDto): Pair[] {
  const sort = (id: { path: string } | { tag: string }) => ('path' in id ? id.path : `tag:${id.tag}`);
  const key = new Map(r.nodes.map((n) => [sort(n.id), n.objectId ?? sort(n.id)]));
  return r.edges.map((e) => [key.get(sort(e.a))!, key.get(sort(e.b))!] as Pair);
}

/** AC-96 (2): the crossings of the layout before GC, per `<graph> <canvas>`, recorded once. */
export const BEFORE_FILE = join(REPO, 'tests/fixtures/graph-clusters/crossings-before.json');
export type Before = { about: string; commit: string; total: number; crossings: Record<string, number> };
export const before = (): Before => JSON.parse(readFileSync(BEFORE_FILE, 'utf8')) as Before;
/** Recorded `BEFORE_FILE` from commit c2b1f2fc, when `layoutOnArea` was still the layout of every graph above 14 nodes,
 *  with each view's options of that time (the panel's distance 72 and charge −150; the full view's none, on the phone too).
 *  Not called by a test: GC removes that layout, so the numbers can't be made again from later code. */
export async function recordBefore(): Promise<Record<string, number>> {
  const gm = (await import('../ui/src/graph/graphModel')) as Mod;
  const lay = (await import('../ui/src/graph/layout')) as Mod;
  const results: [string, GraphResultDto][] = [['K8', toResult(k8())], ['K8i', toResult(k8i())], ['K8g', toResult(k8g())]];
  for (const n of ['Plán d3', 'Domácnost d2', 'Souhvězdí d2', 'Rozcestník d2'] as const) results.push([n, await fixture(n)]);
  const out: Record<string, number> = {};
  for (const [name, r] of results) for (const c of CANVASES as CanvasName[]) {
    const scale = c === 'panel' ? 'panel' : 'full';
    const vm = gm.buildModel(r, { sizeByLinks: true, scale });
    const { positions } = lay.layoutOnArea(vm, CANVAS[c], undefined, { scale, ...(c === 'panel' ? { distance: 72, charge: -150 } : {}) });
    out[`${name} ${c}`] = crossings(positions, linksOf(r));
  }
  return out;
}
