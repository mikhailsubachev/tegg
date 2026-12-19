// Slice GL, tags as nodes, L5 (WebKit + fake core): docs/acceptance/graph.md part six, sub-section "Tags as nodes
// (D-2981…D-2984)": FR-GRP-08 AC-8 (1)…(8), AC-9 (1)…(5), AC-10 (1)…(7), FR-GRP-01 AC-85 (3), (5), FR-LNK-12 AC-26,
// FR-TAG-05 AC-10 (axe, full view and panel), FR-UX-05 AC-39 (full view and panel). Interface docs/contracts/v1-graph.md
// §21.12.4 (a tag node's DOM: `g[data-graph-node][data-type="tag"][data-tag-key]` without `data-path`, `data-shape`
// `tile|dot`, `[data-node-mark]` a tile's `g` with `rect` and one `[data-icon]` or a dot's `circle`, one
// `[data-graph-label]` with `data-label-shown`, `data-label-rank` and a `<text data-user-content>`), §21.12.5 (rings),
// §21.12.8 (CP-5: a label-only update keeps positions), §21.12.9 (Dlouhý štítek, `setTagType`, `tagNode`, `tagMark`,
// `tagLabel`; colours compared with the theme's tokens), §21.12.10 (`layoutWithInfo` run in the page). Full view 1,440 ×
// 980, the panel at 288 px. D-1164's rule: `preview.mode = click` stored unless a test says otherwise. Written from the
// ACs and the contract only (D-61); every lookup goes through `must`/`seen` and node:assert (TS-I1).
//
// Readings (reported as RT points): "16 px" / "20 px" for an icon is its screen width over the canvas's scale; a label's
// "box top ≥ the mark's bottom + 4 px" is checked on screen with 4 px × the scale (± 0.5); the `#účty` (tag) graphs are
// checked in the full view only, the panel isn't shown on `tag/<key>` (D-127, D-1040); "focusing it with the arrows"
// moves the keyboard focus from the centre with the arrow keys towards `#účty`'s mark; the focus ring is the node's
// element stroked in `--focus` (FR-UX-08 AC-3), its offset the half-difference of its box and the mark's.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  DLOUHY_STITEK, LONG_TAG, P, axeKnown, canvas, click, clickNode, depthBtn, drawn, eventually, focused, graphLabels, graphVault, graphWrites,
  hoverRing, labelInvariants, labelOf, lastGraphResult, layoutInPage, layoutPoints, layoutSizeOf, markBoxes, must, nfc, nodeOf,
  openGraph, original, pauseClock, pillsIn, pointAt, ringAnimations, routeReady, screenBoxes, setTagType, sleep, swap, tagLabel, tagMark,
  tagNode, tokenColour, typeBox, waitDrawn, writeDlouhyStitek, zoomIn, zoomOf, zoomOut, boxesHit, type FakeCoreHandle, type Scope,
} from './graph-helpers';
import { graphPanel, openPanel } from './graph-panel-helpers';
import { r270Check } from './graph-labels-helpers';
import { dotOf } from './graph-clusters-helpers';
import { axeContrast, colourLeaks } from './read-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

const FX = { previewMode: 'click' as const };
const LIVE = 2000;
const TAGS6 = ['účty', 'finance', 'zdraví', 'archiv', 'cestování', 'nápad'];
const COLOUR: Record<string, string | null> = { 'účty': 'blue', finance: 'orange', 'zdraví': 'green', archiv: null, 'cestování': null, 'nápad': null };
const LABEL: Record<string, string> = { 'účty': '#Účty', finance: '#Finance', 'zdraví': '#Zdraví', archiv: '#Archiv', 'cestování': '#Cestování', 'nápad': '#nápad' };
const D1_TAGS = ['účty', 'nápad'];
const near = (a: number | null | undefined, b: number, tol: number) => typeof a === 'number' && Math.abs(a - b) <= tol;
type Theme = 'light' | 'dark';

/** Opens a graph in the full view (`at` undefined) or the panel at 288 px; waits for `n` drawn nodes. */
async function openAt(page: Page, where: 'full' | 'panel', centre: string, depth: 1 | 2 | 3, n: number, o: { theme?: Theme; edit?: (f: Record<string, string>) => void; sizeByLinks?: boolean; previewMode?: 'click' | 'hover'; install?: boolean; reducedMotion?: 'reduce' } = {}): Promise<{ core: FakeCoreHandle; at?: Scope }> {
  const vault = graphVault({ edit: o.edit });
  const graph = { depth, ...(o.sizeByLinks === false ? { sizeByLinks: false } : {}) };
  const common = { vault, theme: o.theme, previewMode: o.previewMode ?? 'click', install: o.install, reducedMotion: o.reducedMotion } as const;
  if (where === 'full') {
    const core = await openGraph(page, centre, { ...common, graph });
    await waitDrawn(page, n, 8000);
    await sleep(200);
    return { core };
  }
  const core = await openPanel(page, centre, { ...common, panel: graph, width: 288 });
  const at = graphPanel(page);
  await waitDrawn(page, n, 8000, at);
  await sleep(200);
  return { core, at };
}
/** The first thing only this change adds (D-1111): a tag node drawn as a tile or a dot with a label. */
async function mustBeTagNode(page: Page, key: string, shape: 'tile' | 'dot', what: string, at?: Scope) {
  const m = await tagMark(page, key, at);
  assert.equal(m?.shape, shape, `${what}: #${key} has data-shape="${shape}" (R260 Shape; got ${m?.shape})`);
  const l = await tagLabel(page, key, at);
  assert.ok(l, `${what}: #${key} holds a [data-graph-label] (R260 Label)`);
}
/** The tokens a tag of colour `c` (null: neutral) is painted with, resolved in the page's theme. */
async function wantPaint(page: Page, c: string | null) {
  return c
    ? { fill: await tokenColour(page, `type-${c}-bg`), stroke: await tokenColour(page, `type-${c}`), icon: await tokenColour(page, `type-${c}`), dot: await tokenColour(page, `type-${c}`), label: await tokenColour(page, `type-${c}`) }
    : { fill: await tokenColour(page, 'hover'), stroke: await tokenColour(page, 'muted'), icon: await tokenColour(page, 'muted'), dot: await tokenColour(page, 'muted'), label: await tokenColour(page, 'muted') };
}
/** Problems with a tag tile's paint (fill, 1.5 px border, icon, label) against colour `c`. */
async function tileProblems(page: Page, key: string, c: string | null, what: string, at?: Scope): Promise<string[]> {
  const m = await tagMark(page, key, at), l = await tagLabel(page, key, at), w = await wantPaint(page, c);
  if (!m || m.element !== 'rect') return [`${what}: #${key} a tile's rect (got ${m?.element} / ${m?.shape})`];
  const got = { fill: m.fill, stroke: m.stroke, width: m.strokeWidth, icon: m.icons[0]?.colour ?? null, label: l?.fill ?? null };
  const want = { fill: w.fill, stroke: w.stroke, width: 1.5, icon: w.icon, label: w.label };
  return JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: #${key} ${c ?? 'neutral'} tile ${JSON.stringify(want)} (got ${JSON.stringify(got)})`];
}
async function dotProblems(page: Page, key: string, c: string | null, what: string, at?: Scope): Promise<string[]> {
  const m = await tagMark(page, key, at), l = await tagLabel(page, key, at), w = await wantPaint(page, c);
  if (!m || m.element !== 'circle') return [`${what}: #${key} a dot's circle (got ${m?.element} / ${m?.shape})`];
  const got = { fill: m.fill, label: l?.fill ?? null, icons: m.icons.length };
  const want = { fill: w.dot, label: w.label, icons: 0 };
  return JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: #${key} ${c ?? 'neutral'} dot ${JSON.stringify(want)} (got ${JSON.stringify(got)})`];
}
/** Zooms the full view out to its limit, then in to its limit, calling `check` at the first paint and at each limit. */
async function atZooms(page: Page, check: (zoom: number) => Promise<void>): Promise<number[]> {
  const zs: number[] = [await zoomOf(page)];
  await check(zs[0]);
  for (let i = 0; i < 12; i++) { await click(zoomOut(page), 'Zoom out').catch(() => {}); await sleep(40); }
  await sleep(150);
  zs.push(await zoomOf(page));
  await check(zs[1]);
  for (let i = 0; i < 20; i++) { await click(zoomIn(page), 'Zoom in').catch(() => {}); await sleep(40); }
  await sleep(150);
  zs.push(await zoomOf(page));
  await check(zs[2]);
  return zs;
}

// ================================================================================================ FR-GRP-08 AC-8

test('fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const bad: string[] = [];
  // (1) Plán at depth 1 (10 drawn, tiles): `#účty`, `#nápad` small 28 px tiles with one 16 px `hash`.
  await openAt(page, 'full', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(1) Plán d1');
  const tile = async (p: Page, k: string, what: string, at?: Scope, step = 'small', px = 28, icon = 'hash', iconPx = 16) => {
    const m = await tagMark(p, k, at);
    if (!m) { bad.push(`${what}: #${k} drawn`); return; }
    const got = { shape: m.shape, step: m.step, w: m.w, h: m.h, icons: m.icons.map((i) => i.name), iconPx: m.icons[0]?.w };
    if (m.shape !== 'tile' || m.step !== step || !near(m.w, px, 0.5) || !near(m.h, px, 0.5) || m.icons.length !== 1 || m.icons[0].name !== icon || !near(m.icons[0].w, iconPx, 0.5)) bad.push(`${what}: #${k} a ${px} px ${step} tile with one ${iconPx} px ${icon} (got ${JSON.stringify(got)})`);
    if (m.type !== 'tag' || m.path !== null || m.pill) bad.push(`${what}: #${k} data-type="tag", no data-path, no pill (${m.type}, ${m.path}, pill ${m.pill})`);
  };
  for (const k of D1_TAGS) await tile(page, k, '(1) Plán d1');
  if ((await pillsIn(page)) !== 0) bad.push('(7) Plán d1: no .graph-pill, .graph-pill-text or data-shape="pill"');
  const p2 = await browser.newPage();
  await openAt(p2, 'full', P.rozpocet, 1, 7);
  for (const k of ['účty', 'finance']) await tile(p2, k, '(1) Rozpočet d1');
  if ((await pillsIn(p2)) !== 0) bad.push('(7) Rozpočet d1: no pill');
  await p2.close();
  // (3) `#účty` as the centre at depth 1 (4 nodes) and depth 2 (14): a 38 px tile, step centre, centre ring, 20 px hash.
  for (const [depth, n] of [[1, 4], [2, 14]] as const) {
    const p = await browser.newPage();
    await openAt(p, 'full', P.fUcty, depth, n);
    await tile(p, 'účty', `(3) #účty d${depth} (centre)`, undefined, 'centre', 38, 'hash', 20);
    if (!(await tagMark(p, 'účty'))?.centreRing) bad.push(`(3) #účty d${depth}: [data-centre-ring]`);
    const notTiles = (await markBoxes(p)).filter((b) => b.shape !== 'tile').map((b) => b.k);
    if (notTiles.length) bad.push(`(3) #účty d${depth}: its neighbours tiles (not: ${notTiles.join(', ')})`);
    if ((await pillsIn(p)) !== 0) bad.push(`(7) #účty d${depth}: no pill`);
    await p.close();
  }
  // (6) Hiding the Tags type hides every tag node.
  await click(typeBox(page, 'Tags'), 'the Tags type');
  const after = await eventually(() => drawn(page), (x) => x.length > 0 && x.every((y) => y.type !== 'tag'), 3000);
  if (after.some((x) => x.type === 'tag')) bad.push('(6) hiding the Tags type hides every tag node');
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-8 (1), (3), (6), (7): a tag\'s mark is an object\'s tile (R260; D-2981, D-2982)');
});

test('fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot_dots_and_zoom', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const bad: string[] = [];
  // (2), (6) Plán at depths 2 (21 drawn: 16 objects and 5 tags, dots) and 3 (23): every tag node a dot, no icon. Slice GC
  // (D-3434, R279; AC-Test-Change approved by the owner): its size follows its links, never under 4 px on screen.
  for (const [depth, n, keys] of [[2, 21, ['účty', 'nápad', 'finance', 'cestování', 'archiv']], [3, 23, TAGS6]] as const) {
    const p = depth === 2 ? page : await browser.newPage();
    await openAt(p, 'full', P.plan, depth, n);
    await mustBeTagNode(p, 'účty', 'dot', `(2) Plán d${depth}`);
    const zs = await atZooms(p, async (z) => {
      for (const k of keys) {
        const m = await tagMark(p, k);
        if (!m || m.shape !== 'dot' || m.element !== 'circle' || !near(m.w, Math.max(dotOf(`tag:${k}`), 4 / z), 0.1) || m.icons.length !== 0 || m.type !== 'tag' || m.path !== null) bad.push(`(2) Plán d${depth} at ${(z * 100).toFixed(0)} %: #${k} a ${Math.max(dotOf(`tag:${k}`), 4 / z).toFixed(1)} px dot without [data-icon] (got ${JSON.stringify(m && { shape: m.shape, el: m.element, w: m.w, icons: m.icons.length, path: m.path })})`);
      }
      if ((await pillsIn(p)) !== 0) bad.push(`(7) Plán d${depth}: no pill`);
    });
    if (!(Math.min(...zs) <= 0.26 && Math.max(...zs) >= 3.9)) bad.push(`(2) checked at 25 % and 400 % (zooms ${zs.map((z) => z.toFixed(2)).join(', ')})`);
    if (p !== page) await p.close();
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-8 (2), (6), (7): tag nodes are dots of their links\' size above 14 drawn nodes at every zoom');
});

test('fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot_size_off_and_icon', async ({ page, browser }) => {
  const bad: string[] = [];
  // (4) `Size nodes by links` unticked: every tag node `default`, 28 px tiles at depth 1, 10 px dots at depth 2.
  await openAt(page, 'full', P.plan, 1, 10, { sizeByLinks: false });
  await mustBeTagNode(page, 'účty', 'tile', '(4) off, Plán d1');
  for (const k of D1_TAGS) {
    const m = await tagMark(page, k);
    if (m?.step !== 'default' || !near(m?.w, 28, 0.5)) bad.push(`(4) off, d1: #${k} default 28 px (${m?.step}, ${m?.w})`);
  }
  await click(depthBtn(page, 2), 'Depth 2');
  await waitDrawn(page, 21, 4000);
  for (const k of ['účty', 'nápad', 'finance', 'cestování', 'archiv']) {
    const m = await eventually(() => tagMark(page, k), (x) => x?.shape === 'dot', 2000);
    if (m?.step !== 'default' || !near(m?.w, 10, 0.5) || m?.shape !== 'dot') bad.push(`(4) off, d2: #${k} a default 10 px dot (${m?.step}, ${m?.w}, ${m?.shape})`);
  }
  // (5) `icon: bookmark` in the copy's tag.yml: every tag tile holds `bookmark`.
  const p2 = await browser.newPage();
  await openAt(p2, 'full', P.plan, 1, 10, { edit: (f) => setTagType(f, { icon: 'bookmark' }) });
  for (const k of D1_TAGS) {
    const m = await tagMark(p2, k);
    if (JSON.stringify(m?.icons.map((i) => i.name)) !== JSON.stringify(['bookmark'])) bad.push(`(5) #${k} holds bookmark instead of hash (${JSON.stringify(m?.icons)})`);
  }
  await p2.close();
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-8 (4), (5): sizes without links; the Tag type\'s icon');
});

test('fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot_panel', async ({ page, browser }) => {
  const bad: string[] = [];
  // (8) The panel at 288 px: (1) and (2) with the same shapes, sizes and icons.
  const { at } = await openAt(page, 'panel', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(8) panel Plán d1', at);
  for (const k of D1_TAGS) {
    const m = await tagMark(page, k, at);
    if (m?.shape !== 'tile' || m.step !== 'small' || !near(m.w, 28, 0.5) || !near(m.h, 28, 0.5) || JSON.stringify(m.icons.map((i) => i.name)) !== '["hash"]' || !near(m.icons[0]?.w, 16, 0.5)) bad.push(`(8) panel d1: #${k} a 28 px tile with a 16 px hash (${JSON.stringify(m)})`);
  }
  if ((await pillsIn(page, at)) !== 0) bad.push('(8) panel d1: no pill');
  const p2 = await browser.newPage();
  const o2 = await openAt(p2, 'panel', P.plan, 2, 21);
  for (const k of ['účty', 'nápad', 'finance', 'cestování', 'archiv']) {
    const m = await tagMark(p2, k, o2.at);
    if (m?.shape !== 'dot' || !near(m.w, dotOf(`tag:${k}`), 0.1) || m.icons.length !== 0) bad.push(`(8) panel d2: #${k} a ${dotOf(`tag:${k}`).toFixed(1)} px dot (${JSON.stringify(m && { shape: m.shape, w: m.w, icons: m.icons.length })})`);
  }
  await p2.close();
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-8 (8): the panel draws the same tiles and dots (D-2851)');
});

// ================================================================================================ FR-GRP-08 AC-9

for (const theme of ['light', 'dark'] as const) {
  test(`fr_grp_08_ac9_tag_colour_or_grey_${theme}`, async ({ page, browser }) => {
    test.setTimeout(120_000);
    const bad: string[] = [];
    // (1) Tiles: each tag on a graph that draws it at depth 1.
    await openAt(page, 'full', P.plan, 1, 10, { theme });
    await mustBeTagNode(page, 'účty', 'tile', `${theme} (1) Plán d1`);
    bad.push(...(await tileProblems(page, 'účty', 'blue', `${theme} (1) Plán d1`)), ...(await tileProblems(page, 'nápad', null, `${theme} (1) Plán d1`)));
    for (const [centre, n, key] of [[P.rozpocet, 7, 'finance'], [P.petr, 4, 'zdraví'], [P.shrnuti, 5, 'archiv'], [P.zapis, 7, 'cestování']] as const) {
      const p = await browser.newPage();
      await openAt(p, 'full', centre, 1, n, { theme });
      bad.push(...(await tileProblems(p, key, COLOUR[key], `${theme} (1) ${centre} d1`)));
      await p.close();
    }
    // (2) Dots: Plán at depth 3.
    const p3 = await browser.newPage();
    await openAt(p3, 'full', P.plan, 3, 23, { theme });
    for (const k of TAGS6) bad.push(...(await dotProblems(p3, k, COLOUR[k], `${theme} (2) Plán d3`)));
    // (3) Never the Tag type's colour (the fixture's `color: green`): no neutral node, icon or label resolves to green.
    const greens = [await tokenColour(p3, 'type-green'), await tokenColour(p3, 'type-green-bg')];
    for (const k of TAGS6.filter((x) => COLOUR[x] === null)) {
      const m = await tagMark(p3, k), l = await tagLabel(p3, k);
      if ([m?.fill, m?.stroke, l?.fill].some((x) => x && greens.includes(x))) bad.push(`${theme} (3) #${k}: no --type-green / --type-green-bg`);
    }
    await p3.close();
    // (3) With `color: red` in the copy's tag.yml every tag node keeps the colours of (1) and (2).
    const p4 = await browser.newPage();
    await openAt(p4, 'full', P.plan, 1, 10, { theme, edit: (f) => setTagType(f, { color: 'red' }) });
    bad.push(...(await tileProblems(p4, 'účty', 'blue', `${theme} (3) Tag type red, Plán d1`)), ...(await tileProblems(p4, 'nápad', null, `${theme} (3) Tag type red, Plán d1`)));
    await p4.close();
    const p5 = await browser.newPage();
    await openAt(p5, 'full', P.plan, 3, 23, { theme, edit: (f) => setTagType(f, { color: 'red' }) });
    for (const k of TAGS6) bad.push(...(await dotProblems(p5, k, COLOUR[k], `${theme} (3) Tag type red, Plán d3`)));
    await p5.close();
    assert.deepEqual(bad, [] as string[], `FR-GRP-08 AC-9 (1)…(3), ${theme}: the tag's own colour, grey without one (R260; D-2983, D-2986)`);
  });
}

test('fr_grp_08_ac9_tag_colour_or_grey_live', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  // (4) Another program changes `color: blue` to `color: green` in Tags/Účty.md: tile, icon and label green within 2 s.
  const { core } = await openAt(page, 'full', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(4) Plán d1');
  await core.setFile(P.fUcty, swap(original(P.fUcty), 'color: blue', 'color: green'));
  const green = await eventually(() => tileProblems(page, 'účty', 'green', '(4) d1 green'), (x) => x.length === 0, LIVE);
  bad.push(...green);
  await core.setFile(P.fUcty, swap(original(P.fUcty), 'color: blue\n', ''));
  bad.push(...(await eventually(() => tileProblems(page, 'účty', null, '(4) d1 without color'), (x) => x.length === 0, LIVE)));
  if ((await graphWrites(core)).length) bad.push(`(4) the graph writes nothing (${(await graphWrites(core)).join(', ')})`);
  // Depth 2: the dot and its label.
  const p2 = await browser.newPage();
  const o2 = await openAt(p2, 'full', P.plan, 2, 21);
  await o2.core.setFile(P.fUcty, swap(original(P.fUcty), 'color: blue', 'color: green'));
  bad.push(...(await eventually(() => dotProblems(p2, 'účty', 'green', '(4) d2 green'), (x) => x.length === 0, LIVE)));
  await o2.core.setFile(P.fUcty, swap(original(P.fUcty), 'color: blue\n', ''));
  bad.push(...(await eventually(() => dotProblems(p2, 'účty', null, '(4) d2 without color'), (x) => x.length === 0, LIVE)));
  await p2.close();
  // Choosing `Green` on tag/účty and going Back shows them green.
  await core.setFile(P.fUcty, original(P.fUcty));
  await eventually(() => tileProblems(page, 'účty', 'blue', 'restored'), (x) => x.length === 0, LIVE);
  await clickNode(page, 'tag:účty', { double: true });
  assert.ok(await routeReady(core, `tag/${encodeURIComponent('účty')}`, 4000) || await routeReady(core, 'tag/účty', 100), 'on tag/účty');
  await (await must(page.getByRole('button', { name: 'Tag colour', exact: true }), 'Tag colour (FR-TAG-05 AC-1)')).click();
  await (await must(page.getByRole('menuitemradio', { name: 'Green', exact: true }).or(page.getByRole('option', { name: 'Green', exact: true })).or(page.getByRole('radio', { name: 'Green', exact: true })), 'Green')).click();
  await page.keyboard.press('Meta+BracketLeft');
  await must(canvas(page), 'back on the graph', 4000);
  bad.push(...(await eventually(() => tileProblems(page, 'účty', 'green', '(4) after Green on the tag page'), (x) => x.length === 0, LIVE)));
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-9 (4): tag colour changes are live on tiles, dots and labels');
});

test('fr_grp_08_ac9_tag_colour_or_grey_panel', async ({ page, browser }) => {
  const bad: string[] = [];
  // (5) The panel at 288 px at depths 1 and 3: the same colours.
  const { at } = await openAt(page, 'panel', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(5) panel Plán d1', at);
  bad.push(...(await tileProblems(page, 'účty', 'blue', '(5) panel d1', at)), ...(await tileProblems(page, 'nápad', null, '(5) panel d1', at)));
  const p2 = await browser.newPage();
  const o2 = await openAt(p2, 'panel', P.plan, 3, 23);
  for (const k of TAGS6) bad.push(...(await dotProblems(p2, k, COLOUR[k], '(5) panel d3', o2.at)));
  await p2.close();
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-9 (5): the same colours in the panel');
});

// ================================================================================================ FR-GRP-08 AC-10

/** Label problems of (1) and (2) for every tag node drawn: text, box below the mark, style. */
async function labelProblems(page: Page, keys: string[], what: string, at?: Scope): Promise<string[]> {
  const bad: string[] = [];
  const canvasC = await tokenColour(page, 'canvas');
  for (const k of keys) {
    const count = await tagNode(page, k, at).first().locator('[data-graph-label]').count();
    const text = await tagNode(page, k, at).first().locator('[data-graph-label] text[data-user-content]').count();
    if (count !== 1 || text !== 1) { bad.push(`${what}: #${k} holds exactly one [data-graph-label] with a <text data-user-content> (${count}, ${text})`); continue; }
    const l = await tagLabel(page, k, at), m = await tagMark(page, k, at);
    if (!l || !m) { bad.push(`${what}: #${k} label and mark`); continue; }
    if (l.text !== LABEL[k]) bad.push(`${what}: #${k} reads ${LABEL[k]} (got ${JSON.stringify(l.text)})`);
    if (l.box && m.screen && !(l.box.t >= m.screen.b + 4 * m.scale - 0.5)) bad.push(`${what}: #${k}'s label box top ≥ the mark's bottom + 4 px (${l.box.t.toFixed(1)} vs ${(m.screen.b + 4 * m.scale).toFixed(1)})`);
    const depth = m.depth ?? 0;
    const want = { weight: depth <= 1 ? '500' : '400', fill: (await wantPaint(page, COLOUR[k])).label, stroke: canvasC, width: 3.5, order: true };
    const got = { weight: l.weight, fill: l.fill, stroke: l.stroke, width: parseFloat(l.strokeWidth), order: l.paintOrder.startsWith('stroke') };
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: #${k} (depth ${depth}) style ${JSON.stringify(want)} (got ${JSON.stringify(got)})`);
  }
  return bad;
}

for (const theme of ['light', 'dark'] as const) {
  test(`fr_grp_08_ac10_tag_label_hash_name_below_${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    const bad: string[] = [];
    // (1), (2) Plán at depth 3: every tag node's `#name` below its mark; 11.5 px on screen at 50 %, 100 % and 250 %.
    await openAt(page, 'full', P.plan, 3, 23, { theme });
    await mustBeTagNode(page, 'účty', 'dot', `${theme} Plán d3`);
    bad.push(...(await labelProblems(page, TAGS6, `${theme} (1), (2) Plán d3`)));
    const names = Object.fromEntries((await drawn(page)).filter((n) => n.tag).map((n) => [n.tag, n.name]));
    for (const k of TAGS6) if (names[k] !== `${LABEL[k]}, Tag`) bad.push(`(1) #${k}'s accessible name ${LABEL[k]}, Tag (got ${names[k]})`);
    const zooms: number[] = [];
    for (const step of ['', 'out', 'out', 'out', 'in', 'in', 'in', 'in', 'in', 'in', 'in', 'in']) {
      if (step) await click(step === 'in' ? zoomIn(page) : zoomOut(page), `zoom ${step}`).catch(() => {});
      await sleep(80);
      const z = await zoomOf(page);
      zooms.push(z);
      for (const k of TAGS6) {
        const l = await tagLabel(page, k);
        if (l?.shown === 'true' && !near(l.screenPx, 11.5, 0.1)) bad.push(`(2) #${k} at ${(z * 100).toFixed(0)} %: 11.5 px on screen (got ${l.screenPx.toFixed(2)})`);
      }
    }
    if (!(zooms.some((z) => z <= 0.55) && zooms.some((z) => z >= 2.4))) bad.push(`(2) checked at ≤ 50 % and ≥ 250 % (${zooms.map((z) => z.toFixed(2)).join(', ')})`);
    assert.deepEqual(bad, [] as string[], `FR-GRP-08 AC-10 (1), (2), ${theme}: the label #name below the mark, in the tag's colour (AP-2336)`);
  });
}

test('fr_grp_08_ac10_tag_label_hash_name_below_cut', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  for (const nfd of [false, true]) {
    const what = nfd ? 'NFD' : 'NFC';
    // (3) Centred on Dlouhý štítek (depth 1): `#rozpočtové-plánování…`; from Plán at depth 2: `#rozpočtové-pláno…`.
    const p = nfd ? await browser.newPage() : page;
    await openAt(p, 'full', DLOUHY_STITEK, 1, 3, { edit: (f) => writeDlouhyStitek(f, { nfd }) });
    await mustBeTagNode(p, LONG_TAG, 'tile', `(3) ${what} Dlouhý štítek d1`);
    const l1 = await tagLabel(p, LONG_TAG);
    if (l1?.text !== '#rozpočtové-plánování…') bad.push(`(3) ${what} depth 1: #rozpočtové-plánování… (got ${JSON.stringify(l1?.text)})`);
    const name1 = (await drawn(p)).find((n) => n.tag === nfc(LONG_TAG))?.name;
    if (name1 !== `#${LONG_TAG}, Tag`) bad.push(`(3) ${what}: the accessible name keeps #${LONG_TAG}, Tag (got ${name1})`);
    const q = await browser.newPage();
    await openAt(q, 'full', P.plan, 2, 23, { edit: (f) => writeDlouhyStitek(f, { nfd }) });
    const l2 = await tagLabel(q, LONG_TAG);
    if (l2?.text !== '#rozpočtové-pláno…') bad.push(`(3) ${what} from Plán d2: #rozpočtové-pláno… (got ${JSON.stringify(l2?.text)})`);
    const name2 = (await drawn(q)).find((n) => n.tag === nfc(LONG_TAG))?.name;
    if (name2 !== `#${LONG_TAG}, Tag`) bad.push(`(3) ${what} d2: the accessible name keeps the whole name (got ${name2})`);
    await q.close();
    if (p !== page) await p.close();
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-10 (3): the label is cut with the # counted; the name keeps the whole tag (AP-2334)');
});

async function invariantsAtZooms(page: Page, what: string, bad: string[]) {
  for (const step of ['', 'out', 'out', 'in', 'in', 'in', 'in', 'in']) {
    if (step) await click(step === 'in' ? zoomIn(page) : zoomOut(page), `zoom ${step}`).catch(() => {});
    await sleep(120);
    const ls = await graphLabels(page);
    const centre = ls.find((l) => l.rank === 1);
    if (!centre || centre.shown !== 'true') { bad.push(`${what} ${step}: the centre's label shown with rank 1`); continue; }
    const missing = (await drawn(page)).filter((n) => n.tag && !ls.some((l) => l.k === n.key)).map((n) => n.key);
    if (missing.length) bad.push(`${what} ${step}: every tag node has a label in the plan (${missing.join(', ')})`);
    // D-3363 (graph-vault.md R270; AC-Test-Change approved by the owner): in dot mode (more than 14 drawn) R270's
    // invariants at rest, only the centre's label shown; tile mode unchanged.
    if (ls.length > 14) bad.push(...(await r270Check(page, { centre: centre.k })).map((x) => `${what} after zoom ${step || 'none'}: ${x}`));
    else bad.push(...labelInvariants(ls, [centre.k]).map((x) => `${what} after zoom ${step || 'none'}: ${x}`));
  }
}

test('fr_grp_08_ac10_tag_label_hash_name_below_ranks', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const bad: string[] = [];
  // (4) Rozpočet selected on Plán's graph: at depth 2 Zápis 3, `#účty` 4, Jana 5, Výdaje 6, `#finance` 7.
  await openAt(page, 'full', P.plan, 2, 21);
  await mustBeTagNode(page, 'účty', 'dot', '(4) Plán d2');
  await clickNode(page, P.rozpocet);
  const rank = (ls: Awaited<ReturnType<typeof graphLabels>>, k: string) => ls.find((l) => l.k === nfc(k))?.rank ?? null;
  const ls2 = await eventually(() => graphLabels(page), (x) => rank(x, P.rozpocet) === 2 && rank(x, 'tag:účty') !== null, 1500);
  const got2 = [P.plan, P.rozpocet, P.zapis, 'tag:účty', P.jana, P.vydaje, 'tag:finance'].map((k) => rank(ls2, k));
  if (JSON.stringify(got2) !== '[1,2,3,4,5,6,7]') bad.push(`(4) d2: Plán 1, Rozpočet 2, Zápis 3, #účty 4, Jana 5, Výdaje 6, #finance 7 (got ${JSON.stringify(got2)})`);
  // D-3363 (R270; AC-Test-Change approved by the owner): R270's invariants with Rozpočet selected (the pointer rests on it).
  void ls2;
  bad.push(...(await r270Check(page, { centre: P.plan, selected: P.rozpocet, pointed: P.rozpocet })).map((x) => `(4) d2 with a selection: ${x}`));
  // (6) Highlight: `#nápad`, `#cestování`, `#archiv` dimmed with their labels (0.25); `#účty`, `#finance` not.
  for (const k of ['nápad', 'cestování', 'archiv', 'účty', 'finance']) {
    const l = await tagLabel(page, k);
    const dim = ['nápad', 'cestování', 'archiv'].includes(k);
    if (!l || l.opacity !== (dim ? 0.25 : 1)) bad.push(`(6) #${k}'s label ${dim ? 'dimmed (0.25)' : 'undimmed (1)'} (got ${l?.opacity})`);
    const op = await nodeOf(page, `tag:${k}`).first().evaluate((g) => { let o = 1; for (let x: Element | null = g.querySelector('[data-node-mark]'); x && x.tagName.toLowerCase() !== 'svg'; x = x.parentElement) o *= Number(getComputedStyle(x).opacity || '1'); return Math.round(o * 100) / 100; }).catch(() => null);
    if (op !== (dim ? 0.25 : 1)) bad.push(`(6) #${k}'s mark ${dim ? 'dimmed' : 'undimmed'} (got ${op})`);
  }
  await click(depthBtn(page, 1), 'Depth 1');
  await waitDrawn(page, 10, 4000);
  await clickNode(page, P.rozpocet);
  const ls1 = await eventually(() => graphLabels(page), (x) => rank(x, P.zapis) === 3, 1500);
  if (JSON.stringify([rank(ls1, P.zapis), rank(ls1, 'tag:účty')]) !== '[3,4]') bad.push(`(4) d1: Zápis 3, #účty 4 (got ${rank(ls1, P.zapis)}, ${rank(ls1, 'tag:účty')})`);
  // FR-GRP-05 AC-10's invariants 1…3 with the tag labels, at its graphs and zooms.
  for (const [depth, n] of [[1, 10], [2, 21], [3, 23]] as const) {
    const p = await browser.newPage();
    await openAt(p, 'full', P.plan, depth, n);
    await invariantsAtZooms(p, `(4) Plán d${depth}`, bad);
    await p.close();
  }
  // On `#účty`'s graph its own label has rank 1 and is shown.
  const pu = await browser.newPage();
  await openAt(pu, 'full', P.fUcty, 1, 4);
  const own = await tagLabel(pu, 'účty');
  if (own?.rank !== 1 || own.shown !== 'true') bad.push(`(4) #účty's graph: its label rank 1 and shown (${own?.rank}, ${own?.shown})`);
  await pu.close();
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-10 (4), (6): tag labels take R243\'s ranks, invariants and the highlight');
});

test('fr_grp_08_ac10_tag_label_hash_name_below_hover', async ({ page }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  // (4) Hovering a tag whose label is hidden shows it at once; leaving restores the set. Plán at depth 3, zoomed out.
  await openAt(page, 'full', P.plan, 3, 23);
  await mustBeTagNode(page, 'účty', 'dot', 'Plán d3');
  let hidden: string | null = null;
  for (let i = 0; i < 8 && !hidden; i++) {
    await click(zoomOut(page), 'Zoom out').catch(() => {});
    await sleep(120);
    hidden = (await graphLabels(page)).find((l) => l.k.startsWith('tag:') && l.shown === 'false')?.k ?? null;
  }
  assert.ok(hidden, 'setup: a hidden tag label on Plán d3 when zoomed out');
  const before = (await graphLabels(page)).filter((l) => l.shown === 'true').map((l) => l.k).sort();
  await pointAt(page, hidden!);
  const shown = await eventually(() => labelOf(page, hidden!), (l) => l?.shown === 'true', 50);
  if (shown?.shown !== 'true') bad.push(`(4) hovering ${hidden} shows its label at once (± 1 frame)`);
  await page.mouse.move(3, 3);
  const back = await eventually(async () => (await graphLabels(page)).filter((l) => l.shown === 'true').map((l) => l.k).sort(), (s) => JSON.stringify(s) === JSON.stringify(before), 1000);
  if (JSON.stringify(back) !== JSON.stringify(before)) bad.push('(4) leaving restores the earlier set');
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-10 (4): a hovered tag\'s label is always shown');
});

/** Moves the keyboard focus from the centre towards node `k` with the arrow keys (greedy by direction). */
async function arrowTo(page: Page, k: string, from: string): Promise<boolean> {
  const el = await must(nodeOf(page, from), `node ${from}`);
  await el.evaluate((e) => { const t = (e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as HTMLElement | SVGElement | null; (t ?? (e as SVGElement)).focus(); });
  for (let i = 0; i < 24; i++) {
    const f = (await focused(page)).key;
    if (f === nfc(k)) return true;
    const boxes = await markBoxes(page);
    const a = boxes.find((b) => b.k === f), b = boxes.find((x) => x.k === nfc(k));
    if (!a || !b) return false;
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    await page.keyboard.press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'));
    await sleep(60);
  }
  return (await focused(page)).key === nfc(k);
}

test('fr_grp_08_ac10_tag_label_hash_name_below_dot_icon', async ({ page }) => {
  const bad: string[] = [];
  // (5) Dot mode (Plán at depth 2): hovering `#účty` shows the `hash` icon before `#Účty`, in --type-blue.
  await openAt(page, 'full', P.plan, 2, 21);
  await mustBeTagNode(page, 'účty', 'dot', '(5) Plán d2');
  const blue = await tokenColour(page, 'type-blue');
  await pointAt(page, 'tag:účty');
  const l = await eventually(() => tagLabel(page, 'účty'), (x) => x?.icon === 'hash', 1500);
  if (l?.icon !== 'hash' || l.iconColour !== blue || l.text !== '#Účty' || l.shown !== 'true') bad.push(`(5) hovering #účty: hash in --type-blue before #Účty (${JSON.stringify(l && { icon: l.icon, colour: l.iconColour, text: l.text, shown: l.shown })})`);
  const order = await tagNode(page, 'účty').first().evaluate((g) => {
    const lab = g.querySelector('[data-graph-label]');
    const i = lab?.querySelector('[data-icon]')?.getBoundingClientRect(), t = lab?.querySelector('text')?.getBoundingClientRect();
    return i && t ? i.right <= t.left + 1 : null;
  }).catch(() => null);
  if (order !== true) bad.push('(5) the icon before the text');
  await page.mouse.move(3, 3);
  const left = await eventually(() => tagLabel(page, 'účty'), (x) => x?.icon === null, 1500);
  if (left?.icon !== null) bad.push('(5) leaving removes the icon');
  // Focusing it with the arrows does the same.
  if (!(await arrowTo(page, 'tag:účty', P.plan))) bad.push('(5) setup: the arrows reach #účty');
  else {
    const f = await eventually(() => tagLabel(page, 'účty'), (x) => x?.icon === 'hash', 1500);
    if (f?.icon !== 'hash' || f.iconColour !== blue) bad.push(`(5) focusing #účty with the arrows: the hash icon in --type-blue (${f?.icon}, ${f?.iconColour})`);
  }
  // Tile mode: no tag label holds an icon.
  await click(depthBtn(page, 1), 'Depth 1');
  await waitDrawn(page, 10, 4000);
  await pointAt(page, 'tag:účty');
  await sleep(300);
  const withIcon = (await graphLabels(page)).filter((x) => x.k.startsWith('tag:') && x.icon !== null).map((x) => x.k);
  if (withIcon.length) bad.push(`(5) tile mode: no tag label holds an icon (${withIcon.join(', ')})`);
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-10 (5): in dot mode the hovered or focused tag\'s label holds the Tag type\'s icon (AP-2337)');
});

test('fr_grp_08_ac10_tag_label_hash_name_below_panel', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  // (7) The panel at 288 px: (1), (2) and (4)'s ranks the same.
  const { at } = await openAt(page, 'panel', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(7) panel Plán d1', at);
  bad.push(...(await labelProblems(page, D1_TAGS, '(7) panel d1', at)));
  for (const k of D1_TAGS) { const l = await tagLabel(page, k, at); if (!near(l?.screenPx, 11.5, 0.1)) bad.push(`(7) panel #${k}: 11.5 px on screen (${l?.screenPx})`); }
  const p2 = await browser.newPage();
  const o2 = await openAt(p2, 'panel', P.plan, 2, 21);
  bad.push(...(await labelProblems(p2, ['účty', 'nápad', 'finance', 'cestování', 'archiv'], '(7) panel d2', o2.at)));
  await clickNode(p2, P.rozpocet, {}, o2.at);
  const rank = (ls: Awaited<ReturnType<typeof graphLabels>>, k: string) => ls.find((l) => l.k === nfc(k))?.rank ?? null;
  const ls = await eventually(() => graphLabels(p2, o2.at), (x) => rank(x, P.rozpocet) === 2, 1500);
  const got = [P.zapis, 'tag:účty', P.jana, P.vydaje, 'tag:finance'].map((k) => rank(ls, k));
  if (JSON.stringify(got) !== '[3,4,5,6,7]') bad.push(`(7) panel d2: Zápis 3, #účty 4, Jana 5, Výdaje 6, #finance 7 (got ${JSON.stringify(got)})`);
  await p2.close();
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-10 (7): the panel\'s tag labels and ranks');
});

// ================================================================================================ FR-GRP-01 AC-85

/** (3) At the first paint: no shown tag label meets another node's mark or another shown label; tag labels at depth 1 shown. */
async function roomProblems(page: Page, what: string, at?: Scope, noRoom: string[] = []): Promise<string[]> {
  const bad: string[] = [];
  const bs = await screenBoxes(page, at);
  const tags = bs.filter((b) => b.k.startsWith('tag:'));
  if (!tags.length) return [`${what}: setup, tag nodes drawn`];
  for (const t of tags) {
    if ((t.depth ?? 9) <= 1 && !t.shown && !noRoom.map(nfc).includes(t.k)) bad.push(`${what}: ${t.k}'s label at depth ${t.depth} shown (AP-2339)`);
    if (!t.shown || !t.label) continue;
    for (const o of bs) {
      if (o.k === t.k) continue;
      if (o.mark && boxesHit(t.label, o.mark)) bad.push(`${what}: ${t.k}'s label meets ${o.k}'s mark`);
      if (o.shown && o.label && boxesHit(t.label, o.label)) bad.push(`${what}: ${t.k}'s label meets ${o.k}'s label`);
    }
  }
  return bad;
}

test('fr_grp_01_ac85_layout_counts_the_tag_label', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  // (3) The full view at 1,440 × 980: Plán at depth 1 and `#účty` at depth 1; the panel at 288 px: Plán at depth 1.
  await openAt(page, 'full', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(3) Plán d1');
  bad.push(...(await roomProblems(page, '(3) full Plán d1')));
  for (const [where, centre, n] of [['full', P.fUcty, 4], ['panel', P.plan, 10]] as const) {
    const p = await browser.newPage();
    const o = await openAt(p, where, centre, 1, n);
    // D-2998 (BP-1): in the 288 px panel `#nápad`'s label has no room beside Den's on Plán.
    bad.push(...(await roomProblems(p, `(3) ${where} ${centre} d1`, o.at, where === 'panel' ? ['tag:nápad'] : [])));
    await p.close();
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-01 AC-85 (3): tag labels have room at the first paint (R254 Label room; AP-2339)');
});

test('fr_grp_01_ac85_layout_counts_the_tag_label_rename', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  // (5) Another program renames `title: Účty` to `title: ÚČTY`: the label changes within 2 s, positions kept.
  const { core } = await openAt(page, 'full', P.plan, 1, 10);
  await mustBeTagNode(page, 'účty', 'tile', '(5) Plán d1');
  const before = await layoutPoints(page);
  const renamed = swap(original(P.fUcty), 'title: Účty\n', 'title: ÚČTY\n');
  await core.setFile(P.fUcty, renamed);
  const l = await eventually(() => tagLabel(page, 'účty'), (x) => x?.text === '#ÚČTY', LIVE);
  if (l?.text !== '#ÚČTY') bad.push(`(5) the label reads #ÚČTY within 2 s (got ${l?.text})`);
  await sleep(400);
  const after = await layoutPoints(page);
  const moved = Object.keys(before).filter((k) => !after[k] || Math.abs(after[k].x - before[k].x) > 0.5 || Math.abs(after[k].y - before[k].y) > 0.5);
  if (moved.length) bad.push(`(5) every position kept (± 0.5 px; moved ${moved.join(', ')})`);
  // A reload of the route draws positions equal to `layout()` of the new result (± 0.01 px).
  const p2 = await browser.newPage();
  const o2 = await openAt(p2, 'full', P.plan, 1, 10, { edit: (f) => { f[nfc(P.fUcty)] = renamed; } });
  const size = await layoutSizeOf(p2);
  assert.ok(size, '(5) svg[data-layout-size]');
  const fresh = await layoutInPage(p2, await lastGraphResult(o2.core), size!, 'full');
  if (fresh.error) bad.push(`(5) layoutWithInfo in the page (${fresh.error})`);
  const drawnNow = await layoutPoints(p2);
  const off = Object.keys(fresh.positions).filter((k) => !drawnNow[k] || Math.abs(drawnNow[k].x - fresh.positions[k].x) > 0.01 || Math.abs(drawnNow[k].y - fresh.positions[k].y) > 0.01);
  if (off.length) bad.push(`(5) after a reload the positions equal layout() of the new result (± 0.01; off ${off.join(', ')})`);
  await p2.close();
  assert.deepEqual(bad, [] as string[], 'FR-GRP-01 AC-85 (5): a tag rename changes the label and keeps positions (CP-5)');
});

// ================================================================================================ FR-LNK-12 AC-26

/** A ring element's box in layout units and its paint. */
async function ringGeo(page: Page, sel: string, k: string, at?: Scope) {
  return nodeOf(page, k, at).first().evaluate((g, s) => {
    const root = g.closest('svg') ?? document;
    const r = (g.querySelector(s) ?? root.querySelector(s)) as SVGGraphicsElement | null;
    const mark = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    if (!r || !mark) return null;
    const mb = mark.getBBox(), mr = mark.getBoundingClientRect();
    const scale = mb.width > 0 ? mr.width / mb.width : 1;
    const shape = (r.matches('rect, circle') ? r : r.querySelector('rect, circle')) as SVGGraphicsElement | null;
    const el = shape ?? r;
    const rb = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { tag: el.tagName.toLowerCase(), w: rb.width / scale, h: rb.height / scale, markW: mb.width, stroke: cs.stroke, sw: parseFloat(cs.strokeWidth) };
  }, sel).catch(() => null);
}
/** The focus ring: an element of node `k` stroked in --focus; its offset outside the mark (layout units). */
async function focusOffset(page: Page, k: string, focus: string, at?: Scope): Promise<{ offset: number; tag: string } | null> {
  return nodeOf(page, k, at).first().evaluate((g, f) => {
    const mark = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    if (!mark) return null;
    const mb = mark.getBBox(), mr = mark.getBoundingClientRect();
    const scale = mb.width > 0 ? mr.width / mb.width : 1;
    for (const r of [...g.querySelectorAll('*')] as SVGGraphicsElement[]) {
      const s = getComputedStyle(r);
      if (s.stroke !== f || s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0 || s.strokeOpacity === '0') continue;
      const rb = r.getBoundingClientRect();
      return { offset: Math.round(((rb.width - mr.width) / 2 / scale) * 10) / 10, tag: r.tagName.toLowerCase() };
    }
    return null;
  }, focus).catch(() => null);
}

test('fr_lnk_12_ac26_rings_on_tag_nodes', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const bad: string[] = [];
  // Hover mode with nothing stored (1,000 ms): resting on `#účty` at Plán's depth 1, a rounded square 38 px.
  await openAt(page, 'full', P.plan, 1, 10, { previewMode: 'hover', install: true });
  await mustBeTagNode(page, 'účty', 'tile', 'Plán d1');
  await pauseClock(page);
  await pointAt(page, 'tag:účty');
  await page.clock.runFor(50);
  const hl = await tokenColour(page, 'hl');
  const ring = await must(hoverRing(page), 'the hover ring on #účty');
  const g = await ring.evaluate((r) => { const e = (r.matches('rect, circle') ? r : r.querySelector('rect, circle') ?? r) as SVGGraphicsElement; const b = e.getBBox(); return { tag: e.tagName.toLowerCase(), w: b.width, h: b.height, stroke: getComputedStyle(e).stroke, sw: parseFloat(getComputedStyle(e).strokeWidth) }; });
  if (g.tag !== 'rect' || !near(g.w, 38, 0.5) || !near(g.h, 38, 0.5) || g.stroke !== hl || g.sw !== 2.5) bad.push(`hover d1: a rounded square 5 px outside the 28 px tile, --hl 2.5 px (${JSON.stringify(g)})`);
  const anims = await ringAnimations(page);
  if (JSON.stringify(anims) !== '[1000]') bad.push(`hover d1: one running 1,000 ms animation (${JSON.stringify(anims)})`);
  // Depth 2: a circle 5 px outside #účty's dot, whose size follows its links (slice GC, D-3434; AC-Test-Change approved by
  // the owner).
  const p2 = await browser.newPage();
  await openAt(p2, 'full', P.plan, 2, 21, { previewMode: 'hover', install: true });
  await pauseClock(p2);
  await pointAt(p2, 'tag:účty');
  await p2.clock.runFor(50);
  const d = await (await must(hoverRing(p2), 'the hover ring at depth 2')).evaluate((r) => { const e = (r.matches('rect, circle') ? r : r.querySelector('rect, circle') ?? r) as SVGGraphicsElement; const b = e.getBBox(); return { tag: e.tagName.toLowerCase(), w: b.width }; });
  if (d.tag !== 'circle' || !near(d.w, dotOf('tag:účty') + 10, 0.1)) bad.push(`hover d2: a circle 5 px outside the ${dotOf('tag:účty').toFixed(1)} px dot (${JSON.stringify(d)})`);
  await p2.close();
  // Under Reduce motion the hover ring is drawn full at once.
  const p3 = await browser.newPage();
  await openAt(p3, 'full', P.plan, 1, 10, { previewMode: 'hover', reducedMotion: 'reduce' });
  await pointAt(p3, 'tag:účty');
  const r3 = await must(hoverRing(p3), 'the hover ring under Reduce motion', 1000);
  const paint = await r3.evaluate((e) => { const s = getComputedStyle(e.matches('circle, rect, path') ? e : (e.querySelector('circle, rect, path') ?? e)); return { dash: s.strokeDasharray, offset: s.strokeDashoffset }; });
  if ((await ringAnimations(p3)).length !== 0 || !(paint.dash === 'none' || parseFloat(paint.offset || '0') === 0)) bad.push(`Reduce motion: drawn full at once (${JSON.stringify(paint)})`);
  await p3.close();
  // Click mode: a click gives `[data-selection-ring]` 3 px outside the mark, as on Rozpočet; the focus ring 5.5 px outside.
  for (const [depth, n, shape, obj] of [[1, 10, 'rect', P.shrnuti], [2, 21, 'circle', P.jana]] as const) {
    for (const where of ['full', 'panel'] as const) {
      const p = await browser.newPage();
      const o = await openAt(p, where, P.plan, depth, n);
      const what = `${where} d${depth}`;
      await clickNode(p, 'tag:účty', {}, o.at);
      const sr = await eventually(() => ringGeo(p, '[data-selection-ring]', 'tag:účty', o.at), (x) => !!x, 1500);
      const hlP = await tokenColour(p, 'hl');
      if (!sr || sr.tag !== shape || !near((sr.w - sr.markW) / 2, 3, 0.5) || sr.stroke !== hlP || sr.sw !== 1.5) bad.push(`${what}: [data-selection-ring] a ${shape} 3 px outside #účty's mark, --hl 1.5 px (${JSON.stringify(sr)})`);
      await clickNode(p, obj, {}, o.at);
      const so = await eventually(() => ringGeo(p, '[data-selection-ring]', obj, o.at), (x) => !!x, 1500);
      if (sr && so && Math.abs((sr.w - sr.markW) - (so.w - so.markW)) > 0.5) bad.push(`${what}: the selection ring's offset as on ${obj} (${sr.w - sr.markW} vs ${so.w - so.markW})`);
      // The keyboard focus ring (Tab and the arrows).
      const focus = await tokenColour(p, 'focus');
      if (where === 'full' && !(await arrowTo(p, 'tag:účty', P.plan))) bad.push(`${what}: setup, the arrows reach #účty`);
      if (where === 'panel') await nodeOf(p, 'tag:účty', o.at).first().evaluate((e) => { const t = (e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as HTMLElement | null; t?.focus(); });
      await p.keyboard.press(depth === 1 ? 'ArrowRight' : 'ArrowLeft');
      await p.keyboard.press(depth === 1 ? 'ArrowLeft' : 'ArrowRight');
      if (where === 'full') await arrowTo(p, 'tag:účty', (await focused(p)).key ?? P.plan);
      else await nodeOf(p, 'tag:účty', o.at).first().evaluate((e) => (e as unknown as HTMLElement).focus()); // D-2999 (BP-4)
      const fr = await eventually(() => focusOffset(p, 'tag:účty', focus, o.at), (x) => !!x, 1000);
      if (!fr || !near(fr.offset, 5.5, 0.6)) bad.push(`${what}: the keyboard focus ring 5.5 px outside #účty's mark (${JSON.stringify(fr)})`);
      await p.close();
    }
  }
  assert.deepEqual(bad, [] as string[], 'FR-LNK-12 AC-26: hover, selection and focus rings on tag nodes as on objects (D-2854, D-917, D-1164)');
});

// ================================================================================================ FR-TAG-05 AC-10

const TAG_COLOURS = ['gray', 'blue', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'];
/** axe `color-contrast` targets outside `[data-dimmed="true"]` and outside D-2937 BP-7's known findings. */
async function contrastProblems(page: Page): Promise<string[]> {
  const targets = await axeContrast(page);
  const out: string[] = [];
  for (const t of targets) {
    const dimmed = await page.evaluate((s) => { try { return !!document.querySelector(s)?.closest('[data-dimmed="true"]'); } catch { return false; } }, t);
    if (!dimmed && !axeKnown(`color-contrast ${t}`)) out.push(t);
  }
  return out;
}

for (const theme of ['light', 'dark'] as const) {
  test(`fr_tag_05_ac10_tag_nodes_contrast_${theme}`, async ({ browser }) => {
    test.setTimeout(400_000);
    const bad: string[] = [];
    for (const where of ['full', 'panel'] as const) for (const [depth, n] of [[1, 10], [3, 23]] as const) {
      const page = await browser.newPage();
      const { core, at } = await openAt(page, where, P.plan, depth, n, { theme });
      const what = `${theme} ${where} Plán d${depth}`;
      await mustBeTagNode(page, 'účty', depth === 1 ? 'tile' : 'dot', what, at);
      for (const c of TAG_COLOURS) {
        await core.setFile(P.fUcty, swap(original(P.fUcty), 'color: blue', `color: ${c}`));
        const want = await tokenColour(page, depth === 1 ? `type-${c}-bg` : `type-${c}`);
        const ok = await eventually(async () => (await tagMark(page, 'účty', at))?.fill, (f) => f === want, LIVE);
        if (ok !== want) { bad.push(`${what}: #účty drawn in ${c} (${ok})`); continue; }
        await sleep(100);
        bad.push(...(await contrastProblems(page)).map((t) => `${what}, účty ${c}: ${t}`));
      }
      await page.close();
    }
    assert.deepEqual(bad, [] as string[], `FR-TAG-05 AC-10, ${theme}: axe color-contrast outside dimmed nodes with účty in each colour (D-709, D-2983)`);
  });
}

// ================================================================================================ FR-UX-05 AC-39

/** Each tag label's halo is the theme's --canvas; no colour from the other theme; the dots' 3:1 with tag colours. */
async function themeProblems(page: Page, theme: Theme, what: string, at?: Scope): Promise<string[]> {
  const bad: string[] = [];
  const canvasC = await tokenColour(page, 'canvas');
  const labels = (await graphLabels(page, at)).filter((l) => l.k.startsWith('tag:'));
  if (!labels.length) bad.push(`${what}: tag labels drawn`);
  for (const l of labels) if (l.stroke !== canvasC) bad.push(`${what}: ${l.k}'s halo --canvas (${l.stroke} vs ${canvasC})`);
  bad.push(...(await colourLeaks(page, theme)).map((x) => `${what}: ${x}`));
  const dots = await page.evaluate(async (th) => {
    const tok = (await import('/src/theme/tokens.ts' as string))[th] as Record<string, string>;
    const { ratio } = await import('/src/theme/contrast.ts' as string);
    const { markPaint, TAG_COLOURS: cs } = await import('/src/graph/marks.ts' as string);
    const out: string[] = [];
    for (const c of [...(cs as string[]), null]) {
      let p: Record<string, string>;
      try { p = markPaint({ id: { tag: 'x' }, objectId: null, path: null, title: 'x', typeKey: 'tag', depth: 2, degree: 1, tagKey: 'x', color: c }, 'green'); } catch (e) { out.push(`markPaint threw ${String((e as Error).message)}`); break; }
      const name = /^var\(--([\w-]+)\)$/.exec(String(p.dot).trim())?.[1];
      if (!name || !tok[name]) { out.push(`${c ?? 'neutral'}: the dot's token ${p.dot}`); continue; }
      const r = ratio(tok[name], tok.canvas);
      if (r < 3) out.push(`${c ?? 'neutral'}: dot ${name} on --canvas ${r.toFixed(2)} < 3`);
    }
    return out;
  }, theme);
  bad.push(...dots.map((x) => `${what}: ${x}`));
  return bad;
}

for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac39_tag_nodes_in_both_themes_${theme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const bad: string[] = [];
    // Plán at depths 1 and 3 with `#účty` selected and with `#účty` hovered.
    for (const [depth, n] of [[1, 10], [3, 23]] as const) {
      const page = await browser.newPage();
      await openAt(page, 'full', P.plan, depth, n, { theme });
      await mustBeTagNode(page, 'účty', depth === 1 ? 'tile' : 'dot', `${theme} Plán d${depth}`);
      await clickNode(page, 'tag:účty');
      await sleep(200);
      bad.push(...(await themeProblems(page, theme, `${theme} Plán d${depth}, #účty selected`)));
      await page.keyboard.press('Escape');
      await pointAt(page, 'tag:účty');
      await sleep(300);
      bad.push(...(await themeProblems(page, theme, `${theme} Plán d${depth}, #účty hovered`)));
      await page.close();
    }
    // `#účty`'s own graph at depth 1, and the panel at depth 1.
    const pu = await browser.newPage();
    await openAt(pu, 'full', P.fUcty, 1, 4, { theme });
    bad.push(...(await themeProblems(pu, theme, `${theme} #účty d1`)));
    await pu.close();
    const pp = await browser.newPage();
    const o = await openAt(pp, 'panel', P.plan, 1, 10, { theme });
    bad.push(...(await themeProblems(pp, theme, `${theme} panel d1`, o.at)));
    await pp.close();
    assert.deepEqual(bad, [] as string[], `FR-UX-05 AC-39, ${theme}: tag nodes take only this theme's tokens, the halo is --canvas, the dots keep 3:1`);
  });
}
