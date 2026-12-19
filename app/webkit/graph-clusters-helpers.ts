// Slice GC (docs/acceptance/graph-clusters.md R277…R281; docs/contracts/v1-graph.md §27.5, §27.8): probes of the two-step
// drawing for the L5 and L5p tests: `[data-graph-state]`, holding the final result back
// (`window.__TEGG_TEST_HOLD_FINAL__`), a recorder of every frame of the canvas, the app's own layout run in the page, and
// the camera read from the screen. Built on graph-helpers.ts. No AC assertions here except lookups (TS-I1).
import type { Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { degrees, toFiles, wantedDot, type Pair, type Synth } from '../test/graph-clusters-data';
import { golden } from '../test/graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';
import {
  canvasRect, eventually, fitBtn, graphVault, layoutPoints, layoutSizeOf, main, nfc, positions, screenBoxes, seen, withHubs, writeSouhvezdi, writeTricitka, zoomOf,
  type FakeVault, type Scope, type ScreenBox,
} from './graph-helpers';

export type Pts = Record<string, { x: number; y: number }>;
/** The graph fixture with its hub, the overlay graph-hubs, Třicítka and Souhvězdí (R281 "Fixtures"). */
export const localVault = (edit?: (f: Record<string, string>) => void): FakeVault =>
  graphVault({ hub: true, edit: (f) => { withHubs(f); writeTricitka(f); writeSouhvezdi(f); edit?.(f); } });
/** A vault that holds one synthetic graph only. */
export function synthVault(g: Synth): FakeVault {
  const files = Object.fromEntries(Object.entries(graphVault().files).filter(([k]) => k.startsWith('.tegg/')));
  return { name: 'Graf', files: { ...files, ...toFiles(g) } };
}
const scope = (page: Page, at?: Scope) => at ?? main(page);

// ------------------------------------------------------------------------------------------------ state and hold

export async function stateOf(page: Page, at?: Scope): Promise<string | null> {
  return scope(page, at).evaluate((m) => m.querySelector('svg[data-graph-state]')?.getAttribute('data-graph-state') ?? null).catch(() => null);
}
/** Waits until the canvas `svg` says `want`; a canvas without the attribute fails after 6 s. */
export async function waitState(page: Page, want: 'quick' | 'settled', at?: Scope, ms = 30_000): Promise<void> {
  const first = await eventually(() => stateOf(page, at), (s) => s !== null, 6000);
  assert.ok(first !== null, 'the canvas svg has data-graph-state (v1-graph §27.5)');
  const s = first === want ? first : await eventually(() => stateOf(page, at), (x) => x === want, ms);
  assert.equal(s, want, `the canvas reaches data-graph-state="${want}"`);
}
/** `svg[data-graph-pass]` once settled: `run`, or `skipped` for a graph too large for the final pass (§27.5). */
export async function passOf(page: Page, at?: Scope): Promise<string | null> {
  return scope(page, at).evaluate((m) => m.querySelector('svg[data-graph-state="settled"]')?.getAttribute('data-graph-pass') ?? null).catch(() => null);
}
/** Before the app starts: the final result waits for `releaseFinal` (§27.8). */
export const holdFinal = (page: Page) => page.addInitScript(() => { const w = window as any; w.__TEGG_TEST_HOLD_FINAL__ = new Promise<void>((r) => { w.__gcRelease = r; }); });
export const releaseFinal = (page: Page) => page.evaluate(() => { (window as any).__gcRelease(); });

// ------------------------------------------------------------------------------------------------ frames

/** One drawn frame that differs from the one before: node keys → the marks' centres on screen (px). */
export type Frame = { t: number; state: string | null; zoom: number; edges: number; anims: number; pts: Pts };
/** Before the app starts: keeps every frame of the canvas in which something changed. */
export const recordFrames = (page: Page) => page.addInitScript(() => {
  const w = window as any;
  w.__gcFrames = [];
  let last = '';
  const tick = (t: number) => {
    requestAnimationFrame(tick);
    const svg = document.querySelector('[data-graph-canvas] svg[role="group"]');
    if (!svg || w.__gcFrames.length > 4000) return;
    const pts: Record<string, { x: number; y: number }> = {};
    for (const g of svg.querySelectorAll('[data-graph-node]')) {
      const m = g.querySelector('[data-node-mark]');
      if (!m) continue;
      const r = m.getBoundingClientRect();
      pts[(g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC')] = { x: Math.round((r.left + r.width / 2) * 20) / 20, y: Math.round((r.top + r.height / 2) * 20) / 20 };
    }
    const f = { state: svg.getAttribute('data-graph-state'), zoom: Number(svg.getAttribute('data-zoom')), edges: svg.querySelectorAll('[data-graph-edge]').length, anims: (svg as any).getAnimations({ subtree: true }).length, pts };
    const sig = JSON.stringify(f);
    if (sig !== last) { last = sig; w.__gcFrames.push({ t, ...f }); }
  };
  requestAnimationFrame(tick);
});
export const framesOf = (page: Page): Promise<Frame[]> => page.evaluate(() => (window as any).__gcFrames as Frame[]);
/** Nodes whose place differs by more than `tol` px (or that only one side has). */
export const movedNodes = (a: Pts, b: Pts, tol: number) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !a[k] || !b[k] || Math.abs(a[k].x - b[k].x) > tol || Math.abs(a[k].y - b[k].y) > tol);
/** The frames from the first quick picture with `n` nodes on. */
export function fromQuick(frames: Frame[], n: number): Frame[] {
  const i = frames.findIndex((f) => f.state === 'quick' && Object.keys(f.pts).length === n);
  return i < 0 ? [] : frames.slice(i);
}
/** The times of the frames in which nodes or the camera moved (more than 0.1 px on screen). */
export const moves = (frames: Frame[]) => frames.filter((f, i) => i > 0 && movedNodes(frames[i - 1].pts, f.pts, 0.1).length > 0).map((f) => f.t);

// ------------------------------------------------------------------------------------------------ the shared layout

export type Shared = { quick: Pts; final: Pts; camera: { quick: Camera; final: Camera }; linkMax: number | null; error: string | null };
export type Camera = { zoom: number; panX: number; panY: number };
/** §27.1 in the page: `clusterInput(buildModel(result), size)`, `quickLayout`, `finalLayout`, `fitDrawing`, by page key. */
export async function sharedLayout(page: Page, result: unknown, size: { width: number; height: number }, sizeByLinks = true): Promise<Shared> {
  return page.evaluate(async ({ result, size, sizeByLinks }) => {
    const none = { zoom: NaN, panX: NaN, panY: NaN };
    try {
      const gm = await import('/src/graph/graphModel.ts' as string);
      const c = await import('/src/graph/clusters.ts' as string);
      const vm = gm.buildModel(result, { sizeByLinks, scale: 'full' });
      const input = c.clusterInput(vm, size);
      const q = c.quickLayout(input), f = c.finalLayout(input, q);
      const sizes = new Map(input.nodes.map((n: any) => [n.key, n.size]));
      const by = (pos: Map<string, { x: number; y: number }>) => Object.fromEntries(vm.nodes.map((n: any) => {
        const p = pos.get(n.key)!;
        return [(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path).normalize('NFC'), { x: p.x, y: p.y }];
      }));
      return { quick: by(q), final: by(f), camera: { quick: c.fitDrawing(q, sizes, size), final: c.fitDrawing(f, sizes, size) }, linkMax: c.LINK_MAX ?? null, error: null };
    } catch (e) { return { quick: {}, final: {}, camera: { quick: none, final: none }, linkMax: null, error: String((e as Error)?.message ?? e) }; }
  }, { result, size, sizeByLinks });
}
/** The canvas's size the drawing was laid out for (`data-layout-size`, else the canvas's box). */
export async function canvasSize(page: Page, at?: Scope): Promise<{ width: number; height: number }> {
  const s = await layoutSizeOf(page, at);
  if (s) return s;
  const r = await canvasRect(page, at);
  assert.ok(r, 'the canvas has a box');
  return { width: r!.r - r!.l, height: r!.b - r!.t };
}

/** The drawn nodes whose place is not the one `want` gives (± `tol` px, drawing units), and the keys only one side has. */
export async function offPlaces(page: Page, want: Pts, tol = 0.01, at?: Scope): Promise<string[]> {
  return movedNodes(want, await layoutPoints(page, at), tol);
}

// ------------------------------------------------------------------------------------------------ dot sizes

const fileLinks = (files: Record<string, string>): Pair[] => Object.entries(files).flatMap(([k, text]) => [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => [nfc(k), nfc(`Pages/Hub/${m[1]}.md`)] as Pair));
/** Vault-wide links per node of the graph fixture (its 27 pairs, graph-golden) and of the generated hub (its links). */
const LINKS = new Map([
  ...degrees(Object.values(golden().edges).map((e) => [e.a, e.b].map((x) => nfc('tag' in x ? `tag:${x.tag}` : x.path)) as Pair)),
  ...degrees(fileLinks(hubFiles())),
]);
/** The wanted width (px at 100 %) of a dot that is not the centre: D-3434's formula on the fixture's own link count. */
export const dotOf = (k: string): number => wantedDot(LINKS.get(nfc(k)) ?? 0);

// ------------------------------------------------------------------------------------------------ camera and marks

/** The camera from the screen: `data-zoom`, and the pan from a node's place on screen and in drawing units (§20.9). */
export async function cameraOf(page: Page, at?: Scope): Promise<Camera> {
  const zoom = await zoomOf(page, at), pts = await layoutPoints(page, at), on = await positions(page, at), c = await canvasRect(page, at);
  const k = Object.keys(pts).sort()[0];
  assert.ok(k && on[k] && c, 'a drawn node and the canvas');
  return { zoom, panX: on[k].x - (c!.l + c!.r) / 2 - zoom * pts[k].x, panY: on[k].y - (c!.t + c!.b) / 2 - zoom * pts[k].y };
}
export const sameCamera = (a: Camera, b: Camera, pan = 0.5, zoom = 0.001) => Math.abs(a.zoom - b.zoom) <= zoom && Math.abs(a.panX - b.panX) <= pan && Math.abs(a.panY - b.panY) <= pan;
export type Mark = { k: string; box: ScreenBox };
export async function marksOf(page: Page, at?: Scope): Promise<Mark[]> {
  return (await screenBoxes(page, at)).flatMap((b) => (b.mark ? [{ k: b.k, box: b.mark }] : []));
}
export const unionOf = (ms: Mark[]): ScreenBox => ({ l: Math.min(...ms.map((m) => m.box.l)), t: Math.min(...ms.map((m) => m.box.t)), r: Math.max(...ms.map((m) => m.box.r)), b: Math.max(...ms.map((m) => m.box.b)) });
/** The marks outside the canvas (± 0.5 px), or a text when nothing is drawn. */
export async function outsideCanvas(page: Page, n: number, at?: Scope): Promise<string[]> {
  const ms = await marksOf(page, at), c = await canvasRect(page, at);
  if (!c || ms.length !== n) return [`${ms.length} of ${n} marks drawn`];
  return ms.filter(({ box: b }) => b.l < c.l - 0.5 || b.t < c.t - 0.5 || b.r > c.r + 0.5 || b.b > c.b + 0.5).map((m) => m.k);
}
/** Whether the box round all marks is centred on the canvas (D-3432), as a problem text or null. */
export async function offCentre(page: Page, at?: Scope, tol = 2): Promise<string | null> {
  const u = unionOf(await marksOf(page, at)), c = await canvasRect(page, at);
  const dx = (u.l + u.r - c!.l - c!.r) / 2, dy = (u.t + u.b - c!.t - c!.b) / 2;
  return Math.abs(dx) <= tol && Math.abs(dy) <= tol ? null : `the box round all marks is off the canvas's middle by ${dx.toFixed(1)}, ${dy.toFixed(1)} px`;
}
/** A spot of the canvas at least 12 px from every mark. */
export async function emptySpot(page: Page, at?: Scope): Promise<{ x: number; y: number }> {
  const ms = await marksOf(page, at), c = await canvasRect(page, at);
  assert.ok(c, 'the canvas has a box');
  for (let y = c!.t + 30; y < c!.b - 30; y += 10) for (let x = c!.l + 20; x < c!.r - 20; x += 10) {
    if (ms.every(({ box: b }) => x < b.l - 12 || x > b.r + 12 || y < b.t - 12 || y > b.b + 12)) return { x, y };
  }
  return assert.fail('an empty spot on the canvas');
}
/** ⌘-wheel over an empty spot: `notches` × 1.25 steps in (positive) or out (§18.2). */
export async function wheelZoom(page: Page, notches: number, at?: Scope) {
  const p = await emptySpot(page, at);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.down('Meta');
  for (let i = 0; i < Math.abs(notches); i++) await page.mouse.wheel(0, notches > 0 ? -120 : 120);
  await page.keyboard.up('Meta');
}
export async function wheelPan(page: Page, dx: number, dy: number, at?: Scope) {
  const p = await emptySpot(page, at);
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(-dx, -dy);
}
/** *Fit to screen*: the full view's button, or `0` on a focused node (the panel has no button). */
export async function fitToScreen(page: Page, node: string, at?: Scope) {
  if (!at && (await seen(fitBtn(page), 500))) { await fitBtn(page).first().click(); return; }
  await scope(page, at).evaluate((m, k) => {
    const g = [...m.querySelectorAll('[data-graph-node]')].find((e) => (e.getAttribute('data-path') ?? '').normalize('NFC') === k);
    const t = (g?.hasAttribute('tabindex') ? g : g?.querySelector('[tabindex]')) as SVGElement | null | undefined;
    t?.focus();
  }, nfc(node));
  await page.keyboard.press('0');
}
export async function focusNode(page: Page, node: string, at?: Scope) {
  await scope(page, at).evaluate((m, k) => {
    const g = [...m.querySelectorAll('[data-graph-node]')].find((e) => (e.getAttribute('data-path') ?? '').normalize('NFC') === k);
    ((g?.hasAttribute('tabindex') ? g : g?.querySelector('[tabindex]')) as SVGElement | null | undefined)?.focus();
  }, nfc(node));
}
/** Problems of R280's two steps on the frames from the quick picture on: one glide, ending settled. */
export function glideProblems(frames: Frame[], what: string): string[] {
  const bad: string[] = [];
  if (!frames.length) return [`${what}: a frame with data-graph-state="quick" and every node`];
  const t = moves(frames);
  if (t.length < 2) bad.push(`${what}: the nodes glide over several frames (${t.length} frames with a move)`);
  const breaks = t.filter((x, i) => i > 0 && x - t[i - 1] > 150).length;
  if (breaks) bad.push(`${what}: they move once, in one run of frames (${breaks + 1} runs)`);
  if (frames[frames.length - 1].state !== 'settled') bad.push(`${what}: the last frame is settled`);
  if (new Set(frames.map((f) => f.edges)).size !== 1) bad.push(`${what}: every link is drawn from the quick picture on (${[...new Set(frames.map((f) => f.edges))].join(', ')})`);
  if (t.length) console.log(`[GC figure] ${what}: the glide took ${(t[t.length - 1] - t[0]).toFixed(0)} ms in ${t.length} frames`);
  return bad;
}
/** FR-UX-08 AC-50 on the same frames: at most one change, no animation. */
export function reducedProblems(frames: Frame[], what: string): string[] {
  if (!frames.length) return [`${what}: a frame with data-graph-state="quick" and every node`];
  const bad: string[] = [], t = moves(frames);
  if (t.length !== 1) bad.push(`${what}: the picture changes once, from quick to final (${t.length} frames with a move)`);
  if (frames.some((f) => f.anims > 0)) bad.push(`${what}: getAnimations() is empty`);
  if (frames[frames.length - 1].state !== 'settled') bad.push(`${what}: the last frame is settled`);
  return bad;
}
