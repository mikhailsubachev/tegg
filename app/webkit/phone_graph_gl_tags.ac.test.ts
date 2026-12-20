// Slice GL, tags as nodes, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/graph.md part six, sub-section
// "Tags as nodes (D-2981…D-2984)": FR-GRP-08 AC-11 (1)…(4) at 412 × 915 and 360 × 800, FR-UX-05 AC-39 (the phone at 412 ×
// 915 at depths 1 and 2). Interface docs/contracts/v1-graph.md §21.12.4 (the tag node's DOM, the same `GraphCanvas` on the
// phone), §21.12.9 (`tagMark`, `tagLabel`; colours against the theme's tokens), docs/contracts/android-graph.md §8.3
// (`translate(x y)` minus half the canvas), §14.1 (`graphCamera()`), §15.2 (taps). Positions are compared with the app's
// own `buildModel` + `layoutWithInfo` run in the page on the result the fake core answered (± 0.01). Written from the ACs
// and the contracts only (D-61); every lookup is asserted (TS-I1).
//
// Readings (reported as RT points): "a tap within 24 px of `#účty`'s tile" is a tap 12 px outside the tile's edge, away
// from the canvas's centre (where no other mark is nearer); the TalkBack name is the node's `aria-label`.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { colourLeaks } from './read-helpers';
import { r270Check } from './graph-labels-helpers';
import { dotOf, sharedLayout } from './graph-clusters-helpers';
import { FRAME, SMALL } from './phone-helpers';
import { graphLabels, lastGraphResult, layoutInPage, tagLabel, tagMark, tokenColour, type FakeCoreHandle } from './graph-helpers';
import {
  P, camera, canvasBox, centreOf, eventually, flat, layoutPositions, markRect, nfc, nodeNames, openPhoneGraph,
  previewSheet, selection, sleep, tapAt, tapNode, waitNodes, type GraphPhoneHandle,
} from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const COLOUR: Record<string, string | null> = { 'účty': 'blue', finance: 'orange', 'cestování': null, archiv: null, 'nápad': null };
const D2_TAGS = ['účty', 'nápad', 'finance', 'cestování', 'archiv'];
const near = (a: number | null | undefined, b: number, tol: number) => typeof a === 'number' && Math.abs(a - b) <= tol;
const line1 = async (page: Page) => {
  const l = previewSheet(page).locator('[data-sheet-line="1"]');
  return (await l.count()) ? flat(await l.first().innerText()).replace(/\s*·\s*/g, ' · ') : null;
};

async function openAt(page: Page, size: { width: number; height: number }, depth: 1 | 2, n: number, o: { theme?: 'light' | 'dark' } = {}): Promise<GraphPhoneHandle> {
  await page.setViewportSize(size);
  const core = await openPhoneGraph(page, P.plan, { viewport: size, graph: { depth } as never, theme: o.theme });
  await waitNodes(page, n, 8000);
  await sleep(300);
  return core;
}
async function want(page: Page, c: string | null) {
  return c
    ? { fill: await tokenColour(page, `type-${c}-bg`), stroke: await tokenColour(page, `type-${c}`), mark: await tokenColour(page, `type-${c}`) }
    : { fill: await tokenColour(page, 'hover'), stroke: await tokenColour(page, 'muted'), mark: await tokenColour(page, 'muted') };
}

for (const size of [FRAME, SMALL]) {
  const tag = `${size.width}x${size.height}`;

  test(`fr_grp_08_ac11_tags_as_nodes_on_the_phone_${tag}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const bad: string[] = [];
    // (1) Plán at depth 1: `#účty` a 28 px tile in blue with `hash`, its label `#Účty` shown below; `#nápad` neutral.
    let page = await browser.newPage();
    let core = await openAt(page, size, 1, 10);
    const at = canvasBox(page);
    const u = await tagMark(page, 'účty', at);
    assert.equal(u?.shape, 'tile', `${tag} (1) Plán d1: #účty has data-shape="tile" (R260; got ${u?.shape})`);
    for (const [k, c, text] of [['účty', 'blue', '#Účty'], ['nápad', null, '#nápad']] as const) {
      const m = await tagMark(page, k, at), l = await tagLabel(page, k, at), w = await want(page, c);
      const got = { el: m?.element, w: m?.w, fill: m?.fill, stroke: m?.stroke, icons: m?.icons.map((i) => i.name), icon: m?.icons[0]?.colour, text: l?.text, shown: l?.shown, label: l?.fill };
      const exp = { el: 'rect', w: 28, fill: w.fill, stroke: w.stroke, icons: ['hash'], icon: w.mark, text, shown: 'true', label: w.mark };
      if (JSON.stringify({ ...got, w: near(got.w, 28, 0.5) ? 28 : got.w }) !== JSON.stringify(exp)) bad.push(`(1) d1 #${k}: ${JSON.stringify(exp)} (got ${JSON.stringify(got)})`);
      if (l?.box && m?.screen && !(l.box.t >= m.screen.b + 4 * m.scale - 0.5)) bad.push(`(1) d1 #${k}: its label below the mark`);
    }
    // (3) A tap within 24 px of `#účty`'s tile selects it and shows its sheet; its TalkBack name.
    const names = Object.fromEntries((await nodeNames(page)).map((n) => [n.key, n.name]));
    if (names['tag:účty'] !== '#Účty, Tag, 3 connections, 1 step from the centre') bad.push(`(3) #účty's TalkBack name (got ${names['tag:účty']})`);
    const r = await markRect(page, 'tag:účty');
    const box = (await canvasBox(page).first().boundingBox())!;
    const c = centreOf(r), mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const len = Math.hypot(c.x - mid.x, c.y - mid.y) || 1;
    const out = 14 + 12;
    // D-2999 (BP-6): towards the canvas's centre; on the outer side `Zoom in` covers the point at 360 × 800.
    await tapAt(page, c.x - ((c.x - mid.x) / len) * out, c.y - ((c.y - mid.y) / len) * out);
    const sel = await eventually(() => selection(page), (s) => s.selected.length > 0, 2000);
    if (JSON.stringify(sel.selected) !== JSON.stringify(['tag:účty'])) bad.push(`(3) a tap 12 px outside the tile selects #účty (got ${JSON.stringify(sel.selected)})`);
    const l1 = await eventually(() => line1(page), (t) => t === 'Tag · 3 connections', 3000);
    if (l1 !== 'Tag · 3 connections') bad.push(`(3) its sheet: Tag · 3 connections (got ${l1})`);
    // (4) No pill; positions equal `layout()` with the tag footprints (± 0.01).
    bad.push(...(await layoutProblems(page, core, `${tag} d1`)));
    await page.close();

    // (1) Depth 2: dots in the colours of AC-9 (2), no icon; slice GC (D-3434; AC-Test-Change approved by the owner):
    // their sizes follow their links.
    page = await browser.newPage();
    core = await openAt(page, size, 2, 21);
    for (const k of D2_TAGS) {
      const m = await tagMark(page, k, canvasBox(page)), w = await want(page, COLOUR[k]);
      if (m?.element !== 'circle' || !near(m.w, dotOf(`tag:${k}`), 0.1) || m.fill !== w.mark || m.icons.length !== 0) bad.push(`(1) d2 #${k}: a ${dotOf(`tag:${k}`).toFixed(1)} px dot in ${COLOUR[k] ?? 'neutral'} without an icon (${JSON.stringify(m && { el: m.element, w: m.w, fill: m.fill, icons: m.icons.length })})`);
    }
    // (2) Ranks: Rozpočet selected at depth 2: Zápis 3, `#účty` 4, Jana 5, Výdaje 6, `#finance` 7; invariants hold.
    await tapNode(page, P.rozpocet);
    await sleep(300);
    const ls = await graphLabels(page, canvasBox(page));
    const rank = (k: string) => ls.find((l) => l.k === nfc(k))?.rank ?? null;
    const got = [P.zapis, 'tag:účty', P.jana, P.vydaje, 'tag:finance'].map(rank);
    if (JSON.stringify(got) !== '[3,4,5,6,7]') bad.push(`(2) d2, Rozpočet selected: Zápis 3, #účty 4, Jana 5, Výdaje 6, #finance 7 (got ${JSON.stringify(got)})`);
    if (ls.filter((l) => l.k.startsWith('tag:')).length !== 5) bad.push('(2) every tag node has a label');
    // D-3363 (graph-vault.md R270; AC-Test-Change approved by the owner): R270's invariants with Rozpočet selected.
    bad.push(...(await r270Check(page, { centre: P.plan, selected: P.rozpocet }, canvasBox(page))).filter((x) => !/always-shown/.test(x)).map((x) => `(2) ${x}`));
    bad.push(...(await layoutProblems(page, core, `${tag} d2`)));
    await page.close();
    assert.deepEqual(bad, [] as string[], `FR-GRP-08 AC-11 at ${tag}: tags as tiles and dots with a coloured #name on the phone (R260; D-2981)`);
  });
}

/** (4) No `.graph-pill`; AC-80's positions (± 0.01): `layoutWithInfo`'s for the canvas size up to 14 nodes, the shared
 *  layout's above (slice GC, D-3430, as AC-80; AC-Test-Change approved by the owner). */
async function layoutProblems(page: Page, core: GraphPhoneHandle, what: string): Promise<string[]> {
  const bad: string[] = [];
  const pills = await canvasBox(page).locator('.graph-pill, .graph-pill-text, [data-shape="pill"]').count();
  if (pills) bad.push(`(4) ${what}: no canvas element has the class graph-pill (${pills})`);
  const cam = await camera(page);
  if (!cam?.width || !cam?.height) return [...bad, `(4) ${what}: graphCamera() gives the canvas size`];
  const result = await lastGraphResult(core as unknown as FakeCoreHandle), size = { width: cam.width, height: cam.height };
  const pos = await layoutPositions(page);
  const lay = Object.keys(pos).length <= 14 ? await layoutInPage(page, result, size, 'full') : await sharedLayout(page, result, size).then((s) => ({ positions: s.final, error: s.error }));
  if (lay.error || !Object.keys(lay.positions).length) return [...bad, `(4) ${what}: the layout in the page (${lay.error})`];
  const off = Object.keys(lay.positions).filter((k) => !pos[k] || Math.abs(pos[k].x - lay.positions[k].x) > 0.01 || Math.abs(pos[k].y - lay.positions[k].y) > 0.01);
  if (off.length) bad.push(`(4) ${what}: positions equal layout() (± 0.01; off ${off.slice(0, 3).join(', ')})`);
  return bad;
}

// ================================================================================================ FR-UX-05 AC-39 (phone)

for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac39_tag_nodes_in_both_themes_phone_${theme}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const bad: string[] = [];
    for (const [depth, n] of [[1, 10], [2, 21]] as const) {
      const page = await browser.newPage();
      await openAt(page, FRAME, depth, n, { theme });
      const at = canvasBox(page);
      const m = await tagMark(page, 'účty', at);
      assert.equal(m?.shape, depth === 1 ? 'tile' : 'dot', `${theme} d${depth}: #účty a ${depth === 1 ? 'tile' : 'dot'} (R260; got ${m?.shape})`);
      const canvasC = await tokenColour(page, 'canvas');
      const labels = (await graphLabels(page, at)).filter((l) => l.k.startsWith('tag:'));
      if (labels.length !== (depth === 1 ? 2 : 5)) bad.push(`${theme} d${depth}: every tag node has a label (${labels.length})`);
      for (const l of labels) if (l.stroke !== canvasC) bad.push(`${theme} d${depth}: ${l.k}'s halo is --canvas (${l.stroke})`);
      bad.push(...(await colourLeaks(page, theme)).map((x) => `${theme} d${depth}: ${x}`));
      // android-graph.md FR-UX-05 AC-36 with tag dots: every undimmed dot against --canvas ≥ 3:1.
      const low = await at.evaluate((root, bg) => {
        const lum = (c: string) => { const [r, g, b] = (c.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']).slice(0, 3).map(Number).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const cr = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        return ([...root.querySelectorAll('[data-graph-node][data-mode="dot"] [data-node-mark]')] as Element[]).filter((e) => !e.closest('[data-dimmed="true"]')).map((e) => getComputedStyle(e).fill).filter((f) => f && f !== 'none' && cr(f, bg) < 3);
      }, canvasC);
      for (const f of low) bad.push(`${theme} d${depth}: dot ${f} on --canvas under 3:1`);
      await page.close();
    }
    assert.deepEqual(bad, [] as string[], `FR-UX-05 AC-39 on the phone, ${theme}: tag nodes take only this theme's tokens, the halo is --canvas`);
  });
}

