// Slice GL, the LA harness for FR-GRP-01 AC-80 (docs/acceptance/graph.md part six "Real-app tests"; contract
// docs/contracts/v1-graph.md §21.7): `layout()` run in the test runner. Node can't import app/ui's modules directly
// (extensionless imports), so a small entry is bundled with esbuild into a temporary folder one level under app/ (so
// `d3-force` resolves from app/node_modules and app/test/graph-data.ts finds the repo).
// The entry walks the same files the device holds (the graph fixture + new-empty/.tegg, the overlay graph-hubs,
// Přístav) with the fake core's `graphNeighbourhood` (the contract-tested reference of `graph_neighbourhood`) and lays
// the result out with `buildModel(result, { sizeByLinks: true, scale: 'full' })` and `layoutWithInfo(model, size)` and
// no phone-only option (D-2947); above 14 nodes with slice GC's shared layout, `finalLayout(quickLayout(clusterInput(model,
// size)))` (§27, D-3430). Labels are measured at 0.55 em in Node (no DOM): D-2937 BP-18's tolerance applies.
// Synthetic data only (D-62). No assertions about AC outcomes here.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { adb, type WebView } from './device.ts';

const APP = resolve(import.meta.dirname, '../..');

export type RunnerLayout = {
  error: string | null;
  /** Positions by page key (NFC path or `tag:<key>`), relative to the canvas's centre (the DOM's `translate(x y)`). */
  positions: Record<string, { x: number; y: number }>;
  depth: Record<string, number>;
  /** Above 14 nodes: the shared layout's final picture (§27), which has no `info`. */
  clusters: boolean;
  info: { fill: string; hubMode: boolean; ring: { r: number; rx: number; ry: number; slots: string[] } | null } | null;
};
type Lib = { overlay(): Record<string, string>; lay(centre: string, depth: number, size: { width: number; height: number }): RunnerLayout };
let LIB: Lib | null = null;

const ENTRY = (app: string) => String.raw`
import { buildModel } from ${JSON.stringify(join(app, 'ui/src/graph/graphModel.ts'))};
import * as L from ${JSON.stringify(join(app, 'ui/src/graph/layout.ts'))};
import * as C from ${JSON.stringify(join(app, 'ui/src/graph/clusters.ts'))};
import { graphNeighbourhood } from ${JSON.stringify(join(app, 'ui/test/fake-graph.ts'))};
import { BIN, graphFiles, hubsFiles, pristavFiles } from ${JSON.stringify(join(app, 'test/graph-data.ts'))};
export function overlay() { return { ...hubsFiles(), ...pristavFiles() }; }
export function lay(centre, depth, size) {
  try {
    const files = { ...graphFiles(), ...overlay() };
    const result = graphNeighbourhood(files, { centre: centre.normalize('NFC'), depth, hiddenTypes: [], cap: 60, showAll: false }, BIN);
    const vm = buildModel(result, { sizeByLinks: true, scale: 'full' });
    const clusters = vm.nodes.length > 14;
    if (!clusters && typeof L.layoutWithInfo !== 'function') return { error: 'layout.ts has no layoutWithInfo', positions: {}, depth: {}, clusters, info: null };
    let out;
    if (clusters) {
      const input = C.clusterInput(vm, size);
      out = { positions: new Map([...C.finalLayout(input, C.quickLayout(input))].map(([k, p]) => [k, { x: p.x + size.width / 2, y: p.y + size.height / 2 }])), info: null };
    } else out = L.layoutWithInfo(vm, size, undefined, {});
    const keyOf = new Map(vm.nodes.map((n) => [n.key, (n.node.tagKey ? 'tag:' + n.node.tagKey : n.node.path).normalize('NFC')]));
    const positions = {}, depthOf = {};
    for (const [k, p] of out.positions) positions[keyOf.get(k)] = { x: p.x - size.width / 2, y: p.y - size.height / 2 };
    for (const n of vm.nodes) depthOf[keyOf.get(n.key)] = n.node.depth ?? 0;
    const r = out.info && out.info.ring;
    return { error: null, positions, depth: depthOf, clusters, info: out.info ? { fill: out.info.fill, hubMode: out.info.hubMode, ring: r ? { r: r.r, rx: r.rx, ry: r.ry, slots: r.slots.map((k) => keyOf.get(k)) } : null } : null };
  } catch (e) {
    return { error: String((e && e.message) || e), positions: {}, depth: {}, clusters: false, info: null };
  }
}
`;

/** Bundles and loads the runner's layout library once. */
export async function runnerLib(): Promise<Lib> {
  if (LIB) return LIB;
  const { build } = await import('esbuild');
  const dir = mkdtempSync(join(APP, '.gl-la-'));
  try {
    writeFileSync(join(dir, 'entry.mjs'), ENTRY(APP));
    const out = join(dir, 'lib.mjs');
    await build({
      entryPoints: [join(dir, 'entry.mjs')], outfile: out, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent',
      nodePaths: [join(APP, 'node_modules')], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    });
    LIB = (await import(pathToFileURL(out).href)) as Lib;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return LIB!;
}
/** Pushes the overlay graph-hubs and Přístav into the vault `root` in shared storage. */
export async function pushHubs(root: string) {
  const files = (await runnerLib()).overlay();
  const local = mkdtempSync(join(tmpdir(), 'tegg-la-gl-'));
  try {
    for (const [rel, text] of Object.entries(files)) {
      const p = join(local, rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, text);
    }
    const r = adb(['push', `${local}/.`, root]);
    assert.equal(r.status, 0, `adb push the overlay: ${r.stderr}`);
  } finally {
    rmSync(local, { recursive: true, force: true });
  }
}
/** The drawn nodes' `translate(x y)` (layout units, relative to the canvas's centre) over CDP. */
export const drawnPositions = (v: WebView) => v.eval<Record<string, { x: number; y: number }>>(`(() => {
  const out = {};
  for (const g of document.querySelectorAll('[data-graph-node]')) {
    const m = /translate\\(\\s*(-?[\\d.e+-]+)[\\s,]+(-?[\\d.e+-]+)\\s*\\)/.exec(g.getAttribute('transform') || '');
    if (m) out[(g.getAttribute('data-path') ?? 'tag:' + (g.getAttribute('data-tag-key') ?? '')).normalize('NFC')] = { x: Number(m[1]), y: Number(m[2]) };
  }
  return out;
})()`);
/** The graph svg's `data-layout-fill` and `data-hub-mode` (§21.6). */
export const layoutAttrs = (v: WebView) => v.eval<{ fill: string | null; hubMode: string | null }>(`(() => {
  const s = document.querySelector('[data-graph-canvas] svg[data-layout-size]') || document.querySelector('[data-graph-canvas] svg');
  return { fill: s ? s.getAttribute('data-layout-fill') : null, hubMode: s ? s.getAttribute('data-hub-mode') : null };
})()`);
