// Slice GP, L5 (WebKit + fake core): the full view's canvas takes the Preview column's width and a node's preview is slice
// P's popover beside its node (docs/acceptance/graph.md part five R253): FR-GRP-01 AC-73; FR-GRP-03 AC-14; FR-GRP-06
// AC-17…AC-19; FR-LNK-12 AC-24, AC-25; FR-UX-03 AC-69 (5); FR-UX-08 AC-41 (3), (4: the full view); FR-UX-05 AC-37 and
// NFR-OTH-02 AC-35 (the full view's parts). Interface docs/contracts/v1-graph.md §20.3, §20.4, §20.9 and
// docs/contracts/v1-previews.md §3 (the popover, `data-preview-path` on the dialog). Fixture tests/fixtures/vaults/graph.
// Written from the ACs and the contract only (D-61). Every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { colourLeaks, contrastWhenSettled } from './read-helpers';
import {
  axeKnown, closeCovering, P, TRICITKA, callsOf, canvasRect, centerHereBtn, click, clickEmpty, clickNode, depthBtn, drawn, eventually, filters, filtersBtn, flat, focused, graphHeading,
  graphVault, headingIs, hiddenStatus, hint, hoverRing, main, must, nfc, nodeOf, openGraph, pauseClock, pointAt, previewColumn, previewDialogs, previewOf,
  recenterBtn, ringAnimations, routeReady, seen, sleep, tokenColour, typeBox, waitDrawn, writeTricitka, zoomIn, zoomOut, fitBtn, type FakeCoreHandle,
} from './graph-helpers';
import { graphPanel, openPanel } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

type Box = { x: number; y: number; width: number; height: number };
const markBox = async (page: Page, k: string): Promise<Box> => {
  const b = await (await must(nodeOf(page, k).locator('[data-node-mark]'), `${k}'s mark`)).first().boundingBox();
  assert.ok(b, `${k}'s mark has a box`);
  return b!;
};
const popBox = async (page: Page, path: string): Promise<Box> => {
  const b = await (await must(previewOf(page, path), `the preview popover of ${path}`, 3000)).first().boundingBox();
  assert.ok(b, 'the popover has a box');
  return b!;
};
const hit = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** R253's placement: no overlap, 8 px (± 1) on the side it opens, inside the window by 8 px. */
async function besideNode(page: Page, path: string, side?: 'right' | 'left'): Promise<'right' | 'left'> {
  const m = await markBox(page, path), p = await popBox(page, path);
  assert.ok(!hit(m, p), `the popover doesn't cover ${path}'s mark: ${JSON.stringify({ m, p })}`);
  const right = Math.abs(p.x - (m.x + m.width) - 8) <= 1, left = Math.abs(m.x - (p.x + p.width) - 8) <= 1;
  assert.ok(right || left, `8 px (± 1) between the mark and the popover: mark ${m.x}…${m.x + m.width}, popover ${p.x}…${p.x + p.width}`);
  const vp = page.viewportSize()!;
  assert.ok(p.x >= 8 - 1 && p.y >= 8 - 1 && p.x + p.width <= vp.width - 8 + 1 && p.y + p.height <= vp.height - 8 + 1, `8 px inside the window: ${JSON.stringify(p)}`);
  const got = right ? 'right' : 'left';
  if (side) assert.equal(got, side, `it opens on the ${side}`);
  return got;
}
const selectedKeys = async (page: Page) => (await drawn(page)).filter((n) => n.selected).map((n) => n.key);
const embedLoads = async (core: FakeCoreHandle) => (await callsOf(core, 'embed_load')).length;
async function tick(page: Page, ms: number) {
  await page.clock.runFor(ms);
  await sleep(120);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-73

/** D-2937 BP-8: the graph page's content box (inside its padding). */
async function pageContent(page: Page) {
  const box = await page.locator('.graph-page').first().evaluate((m) => {
    const r = m.getBoundingClientRect(), s = getComputedStyle(m);
    return { l: r.left + parseFloat(s.paddingLeft), r: r.right - parseFloat(s.paddingRight), b: r.bottom - parseFloat(s.paddingBottom), pl: parseFloat(s.paddingLeft) };
  });
  assert.equal(box.pl, 20, 'the page keeps its 20 px side padding');
  return box;
}

test('fr_grp_01_ac73_canvas_takes_the_column_width', async ({ page }) => {
  await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  // (1)
  assert.equal(await previewColumn(page).count(), 0, 'no complementary `Preview` before a selection');
  const c = await canvasRect(page);
  assert.ok(c, 'the canvas has a box');
  // D-2937 BP-8: the canvas keeps the page's 20 px side padding and fills the window's height (contract §20.3.1).
  const pane = await pageContent(page);
  // D-3155: no filter column; the canvas takes the whole content width.
  assert.ok(Math.abs(c!.r - pane.r) <= 1, `the canvas's right edge is the page's content edge (20 px side padding): ${c!.r} vs ${pane.r}`);
  assert.ok(Math.abs(c!.l - pane.l) <= 1, `the canvas's left edge is the page's content edge: ${c!.l} vs ${pane.l}`);
  assert.ok(Math.abs(c!.b - pane.b) <= 1, `the canvas fills the window's height down to the page's bottom padding: ${c!.b} vs ${pane.b}`);
  await clickNode(page, P.rozpocet);
  await must(previewOf(page, P.rozpocet), 'the popover');
  assert.equal(await previewColumn(page).count(), 0, 'no complementary `Preview` after a selection');
  // (2)
  await must(depthBtn(page, 1), 'the Depth group with 1, 2, 3');
  await must(depthBtn(page, 3), 'depth 3');
  await must(recenterBtn(page), 'Recenter');
  const zi = await (await must(zoomIn(page), 'Zoom in')).boundingBox();
  assert.ok(zi && zi.x + zi.width > c!.r - 80 && zi.y + zi.height > c!.b - 80, 'the zoom buttons at the canvas\'s bottom right');
  const h = await (await must(hint(page, 'Click to preview · double-click to open'), 'the hint')).boundingBox();
  assert.ok(h && h.x < c!.l + 80 && h.y + h.height > c!.b - 80, 'the hint at its bottom left');
  void hiddenStatus;
});

test('fr_grp_01_ac73_canvas_takes_the_column_width_narrow', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  assert.equal(await seen(filters(page), 300), false, '(3) the filters are closed');
  await click(filtersBtn(page), 'the `Filters` button');
  await must(typeBox(page, 'Tags'), 'its popover');
  await page.keyboard.press('Escape');
  const c = await canvasRect(page);
  const pane = await pageContent(page); // D-2937 BP-8: the page keeps its 20 px side padding
  assert.ok(c && Math.abs((c.r - c.l) - (pane.r - pane.l)) <= 1, `the canvas takes the full content width: ${c && c.r - c.l} vs ${pane.r - pane.l}`);
  await clickNode(page, P.rozpocet);
  await besideNode(page, P.rozpocet);
  assert.equal(await previewColumn(page).count(), 0, 'nothing slides in from the right');
  assert.deepEqual(await canvasRect(page), c, 'the canvas keeps its size');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-14

test('fr_grp_03_ac14_full_view_click_selects_and_opens_the_popover', async ({ page }) => {
  const core = await openGraph(page, P.plan, { graph: { depth: 2 } });
  await waitDrawn(page, 21);
  const n0 = (await core.calls()).length;
  await clickNode(page, P.rozpocet);
  assert.deepEqual(await selectedKeys(page), [nfc(P.rozpocet)], '(1) data-selected on Rozpočet');
  await must(page.getByRole('dialog', { name: 'Preview: Rozpočet 2027' }), '(1) `Preview: Rozpočet 2027`');
  await besideNode(page, P.rozpocet);
  await clickNode(page, P.jana);
  assert.deepEqual(await selectedKeys(page), [nfc(P.jana)], '(2) the selection moves');
  await must(page.getByRole('dialog', { name: 'Preview: Jana Nováková' }), '(2) Jana\'s popover');
  assert.equal(await previewDialogs(page).count(), 1, '(2) exactly one preview dialog');
  await besideNode(page, P.jana);
  await clickEmpty(page);
  assert.equal(await previewDialogs(page).count(), 0, '(3) a click on empty canvas closes it');
  assert.equal(await main(page).locator('[data-selected], [data-dimmed="true"], [data-highlighted="true"]').count(), 0, '(3) no data-selected, data-dimmed, data-highlighted');
  const calls = (await core.calls()).slice(n0).map((c) => c.cmd);
  assert.ok(!calls.includes('nav_opened'), 'no nav_opened');
  assert.equal(await core.writes(), 0, 'no write');
  // (4)
  await clickNode(page, P.rozpocet, { double: true });
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), '(4) a double-click opens Rozpočet');
  assert.equal((await callsOf(core, 'nav_opened')).length, 1, 'one nav_opened');
  await page.keyboard.press('Meta+BracketLeft');
  await must(graphHeading(page), 'Back shows the full view', 4000);
  await waitDrawn(page, 21);
  assert.deepEqual([await selectedKeys(page), await previewDialogs(page).count()], [[], 0], '(4) nothing selected, no popover');
  // (5)
  await clickNode(page, P.plan);
  await must(previewOf(page, P.plan), '(5) the centre\'s popover');
  assert.equal(await (await must(centerHereBtn(page), 'Center graph here')).first().getAttribute('aria-disabled'), 'true', '`Center graph here` aria-disabled');
  await clickNode(page, P.plan, { double: true });
  assert.ok(await routeReady(core, `note/${P.plan}`, 4000), '(5) a double-click opens Plán');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-17

test('fr_grp_06_ac17_full_view_popover_beside_the_node', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  const n0 = (await core.calls()).length;
  await clickNode(page, P.rozpocet);
  const d = await must(previewOf(page, P.rozpocet), '(1) the popover with data-preview-path');
  assert.equal(await d.first().getAttribute('aria-label') ?? '', 'Preview: Rozpočet 2027', 'named `Preview: Rozpočet 2027`');
  assert.notEqual(await d.first().getAttribute('aria-modal'), 'true', 'not aria-modal');
  const text = flat(await d.first().innerText());
  for (const part of ['Rozpočet 2027', 'Projekt · 6 connections', 'Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí', 'Rozpočet na příští rok.']) {
    assert.ok(text.includes(part), `(1) the popover shows ${JSON.stringify(part)}: ${text}`);
  }
  const btns = (await d.getByRole('button').allInnerTexts()).map((t) => t.trim());
  const ci = btns.findIndex((b) => b.includes('Center graph here')), oi = btns.findIndex((b) => /^Open\b/.test(b));
  assert.ok(ci >= 0 && oi > ci, `Center graph here, then Open: ${JSON.stringify(btns)}`);
  assert.ok(!btns.some((b) => b.includes('In full graph')), 'no `In full graph`');
  const cmds = (await core.calls()).slice(n0).map((c) => c.cmd);
  assert.ok(cmds.includes('embed_load') && !cmds.includes('note_read') && !cmds.includes('nav_opened'), `content from embed_load: ${cmds.join(', ')}`);
  // (2)
  await besideNode(page, P.rozpocet);
  assert.ok(Math.abs((await popBox(page, P.rozpocet)).width - 380) <= 1, '380 px wide');
  // (3) pan so Rozpočet's mark is 100 px from the canvas's right edge: it opens on the left
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const c = (await canvasRect(page))!;
  const m = await markBox(page, P.rozpocet);
  const dx = (c.r - 100) - (m.x + m.width / 2);
  const from = { x: c.l + 30, y: c.b - 30 };
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + dx, from.y, { steps: 6 }); await page.mouse.up();
  await clickNode(page, P.rozpocet);
  await besideNode(page, P.rozpocet, 'left');
  // (4)
  for (const [k, part] of [['tag:účty', '#Účty'], ['tag:nápad', '#nápad'], [P.den, 'Daily Note · 2 connections'], [P.graf, 'Image · 1 connection']] as const) {
    await clickEmpty(page);
    await click(fitBtn(page), 'Fit');
    await clickNode(page, k);
    const t = await eventually(async () => flat(await previewDialogs(page).first().innerText().catch(() => '')), (x) => x.includes(part), 3000);
    assert.ok(t.includes(part), `(4) ${k}: ${part}`);
  }
  assert.equal(await core.writes(), 0, '#nápad writes nothing');
  // (5)
  await clickNode(page, P.rozpocet);
  await click(centerHereBtn(page), 'Center graph here');
  assert.ok(await headingIs(page, 'Local graph of Rozpočet 2027 · 7 objects', 4000), '(5) centres as FR-GRP-01 AC-12');
  assert.deepEqual([await selectedKeys(page), await previewDialogs(page).count()], [[], 0], 'nothing selected, no popover');
  await clickNode(page, P.plan);
  const plan = (await must(previewOf(page, P.plan), 'Plán\'s popover')).first();
  // As in (1) and (4), the content first: until it has come from `embed_load` the popover has nothing to open.
  const body = await eventually(async () => flat(await plan.innerText().catch(() => '')), (x) => x.includes('Cíle na čtvrtletí'), 3000);
  assert.ok(body.includes('Cíle na čtvrtletí'), `(5) Plán's content is shown: ${body}`);
  await plan.focus();
  await page.keyboard.press('Enter');
  assert.ok(await routeReady(core, `note/${P.plan}`, 4000), '(5) ⏎ in the popover opens it');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-18

test('fr_grp_06_ac18_full_view_popover_closes_and_follows_its_node', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  // (1)
  await clickNode(page, P.rozpocet);
  await must(previewOf(page, P.rozpocet), 'the popover');
  await page.keyboard.press('Escape');
  assert.equal(await previewDialogs(page).count(), 0, '(1) Esc closes it');
  assert.deepEqual(await selectedKeys(page), [], 'and clears the selection');
  assert.equal((await focused(page)).key, nfc(P.rozpocet), 'the focus on Rozpočet\'s node');
  await clickNode(page, P.rozpocet);
  await click(previewOf(page, P.rozpocet).getByRole('button', { name: 'Close preview' }), '`Close preview`');
  assert.equal(await previewDialogs(page).count(), 0, '(1) Close preview closes it');
  for (const [what, loc] of [['the toolbar', page.locator('.graph-toolbar')], ['the heading', graphHeading(page)]] as const) {
    await clickNode(page, P.rozpocet);
    await must(previewOf(page, P.rozpocet), 'the popover');
    const b = (await (await must(loc, what)).first().boundingBox())!;
    // D-2937 BP-11: on the toolbar, a spot that is no control (a press on a control acts, slice P AC-11).
    const spot = what === 'the toolbar' ? await page.evaluate((r) => {
      for (let x = r.x + 1; x < r.x + r.width - 1; x += 2) {
        const y = r.y + r.height / 2;
        const el = document.elementFromPoint(x, y);
        if (el && !el.closest('button, input, label, select, a, [role="button"], [role="status"], [tabindex]')) return { x, y };
      }
      return null;
    }, b) : { x: b.x + b.width - 4, y: b.y + b.height - 4 };
    assert.ok(spot, `${what}: a spot that is no control`);
    await page.mouse.click(spot!.x, spot!.y);
    assert.equal(await eventually(() => previewDialogs(page).count(), (n) => n === 0, 1000), 0, `(1) a click on ${what} closes it`);
    assert.deepEqual(await selectedKeys(page), [], `${what}: the selection clears`);
  }
  // (2)
  await clickNode(page, P.rozpocet);
  await click(typeBox(page, 'Projekty'), 'untick Projekty');
  assert.equal(await eventually(() => previewDialogs(page).count(), (n) => n === 0, 2000), 0, '(2) unticking Projekty closes it');
  await click(typeBox(page, 'Projekty'), 'tick Projekty');
  await waitDrawn(page, 10);
  await clickNode(page, P.rozpocet);
  await click(depthBtn(page, 2), 'depth 2');
  await waitDrawn(page, 21);
  await must(previewOf(page, P.rozpocet), '(2) a depth change that keeps Rozpočet keeps it open');
  await sleep(400);
  await besideNode(page, P.rozpocet);
  // (3)
  const c = (await canvasRect(page))!;
  const off = async () => { const m = await markBox(page, P.rozpocet), p = await popBox(page, P.rozpocet); return { x: p.x - m.x, y: p.y - m.y }; };
  const o0 = await off();
  await page.mouse.move(c.l + 40, c.b - 40);
  await page.mouse.wheel(0, 120);
  await sleep(100);
  const o1 = await off();
  assert.ok(Math.abs(o1.x - o0.x) <= 1 && Math.abs(o1.y - o0.y) <= 1, `(3) the popover moves with Rozpočet on a wheel: ${JSON.stringify([o0, o1])}`);
  await page.keyboard.down('Meta'); await page.mouse.wheel(0, -60); await page.keyboard.up('Meta');
  await sleep(150);
  await besideNode(page, P.rozpocet);
  for (let i = 0; i < 30 && (await previewDialogs(page).count()) > 0; i++) { await page.mouse.wheel(0, 200); await sleep(30); }
  assert.equal(await previewDialogs(page).count(), 0, '(3) panning Rozpočet out of view closes it');
  assert.deepEqual(await selectedKeys(page), [], 'and clears the selection');
  // (4)
  await click(fitBtn(page), 'Fit');
  await clickNode(page, P.rozpocet);
  const text = (await core.files())[nfc(P.rozpocet)]!;
  await core.setFile(P.rozpocet, text.replace('Rozpočet na příští rok.', 'Rozpočet na rok 2027.'));
  const t = await eventually(async () => flat(await previewOf(page, P.rozpocet).first().innerText().catch(() => '')), (x) => x.includes('Rozpočet na rok 2027.'), 2500);
  assert.ok(t.includes('Rozpočet na rok 2027.'), '(4) the popover updates within 2 s');
  await core.setFile(`.trash/${nfc(P.rozpocet)}`, text);
  await core.setFile(P.rozpocet, null);
  assert.equal(await eventually(() => previewDialogs(page).count(), (n) => n === 0, 2500), 0, '(4) moving it to .trash/ closes it within 2 s');
  assert.deepEqual(await selectedKeys(page), [], 'and clears the selection');
});

test('fr_grp_06_ac18_full_view_popover_closes_on_a_route_change', async ({ page }) => {
  await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  await clickNode(page, P.rozpocet);
  await must(previewOf(page, P.rozpocet), 'the popover');
  await click(recenterBtn(page), 'Recenter');
  assert.equal(await eventually(() => previewDialogs(page).count(), (n) => n === 0, 2000), 0, '(5) `Recenter` closes it');
  await waitDrawn(page, 7);
  await clickNode(page, P.plan);
  await must(previewOf(page, P.plan), 'the popover');
  await page.keyboard.press('Meta+BracketLeft');
  assert.equal(await eventually(() => previewDialogs(page).count(), (n) => n === 0, 2000), 0, '(5) Back closes it');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-19

test('fr_grp_06_ac19_hand_over_lands_with_the_popover', async ({ page, browser }) => {
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  const w0 = await core.writes(), u0 = (await callsOf(core, 'ui_state_set')).length;
  await clickNode(page, P.rozpocet, {}, graphPanel(page));
  await click(page.getByRole('dialog', { name: 'Preview: Rozpočet 2027' }).getByRole('button', { name: 'In full graph', exact: true }), '`In full graph`');
  await must(graphHeading(page), '(1) the full view', 4000);
  assert.deepEqual(await eventually(() => selectedKeys(page), (k) => k.length === 1, 3000), [nfc(P.rozpocet)], '(1) Rozpočet data-selected');
  await must(previewOf(page, P.rozpocet), '(1) its popover opens after the first paint', 3000);
  await besideNode(page, P.rozpocet);
  // (5) Back and Forward
  await page.keyboard.press('Meta+BracketLeft');
  await must(graphPanel(page), '(5) Back returns to the note with the panel', 4000);
  assert.equal(await graphPanel(page).locator('[data-selected]').count(), 0, 'nothing selected in the panel');
  await page.keyboard.press('Meta+BracketRight');
  await must(previewOf(page, P.rozpocet), '(5) Forward shows Rozpočet\'s popover again', 4000);
  assert.equal(await core.writes(), w0, 'no hand-over writes the vault');
  assert.equal((await callsOf(core, 'ui_state_set')).length, u0, 'no hand-over writes ui-state.json (D-1037)');
  // (3) #nápad, by ⌘⇧G
  const p3 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const c3 = await openPanel(p3, P.plan);
  await waitDrawn(p3, 10, 4000, graphPanel(p3));
  await clickNode(p3, 'tag:nápad', {}, graphPanel(p3));
  await p3.keyboard.press('Meta+Shift+g');
  await must(graphHeading(p3), '(3) the full view', 4000);
  await must(p3.locator('[role="dialog"][data-preview-path]').or(p3.getByRole('dialog', { name: /^Preview: #nápad/ })), '(3) the #nápad tag node\'s popover', 3000);
  assert.deepEqual(await eventually(() => selectedKeys(p3), (k) => k.length === 1, 2000), ['tag:nápad'], 'the tag node is selected');
  assert.equal(await c3.writes(), 0, 'nothing is written');
  await p3.close();
  // (4) Projekty hidden in the full view: nothing selected, no popover
  const p4 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await openPanel(p4, P.plan, { full: { hiddenTypes: ['projekt'] } });
  await waitDrawn(p4, 10, 4000, graphPanel(p4));
  await clickNode(p4, P.rozpocet, {}, graphPanel(p4));
  await p4.keyboard.press('Meta+Shift+g');
  await must(graphHeading(p4), '(4) the full view', 4000);
  await sleep(600);
  assert.deepEqual([await selectedKeys(p4), await previewDialogs(p4).count()], [[], 0], '(4) selects nothing, opens no popover');
  await p4.close();
});

test('fr_grp_06_ac19_hand_over_lands_with_the_popover_hover_mode', async ({ page }) => {
  await openPanel(page, P.plan, { previewMode: 'hover', hoverDelay: 400, realTime: true });
  await waitDrawn(page, 10, 4000, graphPanel(page));
  await pointAt(page, P.rozpocet).catch(() => undefined);
  const node = await must(nodeOf(page, P.rozpocet, graphPanel(page)).locator('[data-node-mark]'), 'Rozpočet in the panel');
  const b = (await node.first().boundingBox())!;
  await page.mouse.move(b.x + b.width / 2 - 2, b.y + b.height / 2);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  const d = await must(page.getByRole('dialog', { name: 'Preview: Rozpočet 2027' }), 'the hover popover', 2000);
  await click(d.getByRole('button', { name: 'In full graph', exact: true }), '`In full graph` in the hover popover');
  await must(graphHeading(page), '(2) the full view', 4000);
  await must(previewOf(page, P.rozpocet), '(2) Rozpočet\'s popover in the full view (in hover mode too)', 3000);
  assert.deepEqual(await selectedKeys(page), [nfc(P.rozpocet)], 'Rozpočet selected');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-12 AC-24

test('fr_lnk_12_ac24_full_view_hover_popover_with_the_panels_grace', async ({ page }) => {
  const core = await openGraph(page, P.plan, { previewMode: 'hover', install: true });
  await waitDrawn(page, 10);
  await must(hint(page, 'Hover to preview · click to open'), '(1) the hint');
  await pauseClock(page);
  const e0 = await embedLoads(core);
  await pointAt(page, P.rozpocet);
  await must(hoverRing(page), '(1) the hover ring', 1000);
  assert.deepEqual(await ringAnimations(page), [1000], '(1) one running animation of 1,000 ms');
  await tick(page, 950);
  assert.equal(await previewDialogs(page).count(), 0, '(1) not at 950 ms');
  assert.equal(await embedLoads(core), e0, 'no embed_load before then');
  await tick(page, 100);
  await must(previewOf(page, P.rozpocet), '(1) the popover at 1,000 ms');
  await besideNode(page, P.rozpocet);
  assert.deepEqual(await selectedKeys(page), [], 'no data-selected');
  assert.notEqual((await focused(page)).name.startsWith('Preview'), true, 'the focus doesn\'t move');
  // (2) node → popover within 300 ms keeps it; a click on its body opens the object
  const p = await popBox(page, P.rozpocet);
  await page.mouse.move(p.x + p.width / 2, p.y + 60, { steps: 6 });
  await tick(page, 400);
  await must(previewOf(page, P.rozpocet), '(2) moving onto the popover keeps it');
  // (3) onto empty canvas: hides 300 ms after leaving the node
  const c = (await canvasRect(page))!;
  await pointAt(page, P.rozpocet);
  await tick(page, 50);
  await page.mouse.move(c.l + 20, c.b - 20);
  await tick(page, 250);
  assert.equal(await previewDialogs(page).count(), 1, '(3) still shown at 250 ms');
  await tick(page, 100);
  assert.equal(await previewDialogs(page).count(), 0, '(3) hidden 300 ms after leaving');
  // (4) resting on Zápis replaces it
  await pointAt(page, P.rozpocet);
  await tick(page, 1050);
  await closeCovering(page, P.zapis); // D-2937 BP-12: Rozpočet's popover may cover Zápis
  await pointAt(page, P.zapis);
  await tick(page, 1050);
  await must(previewOf(page, P.zapis), '(4) Zápis\'s popover');
  assert.equal(await previewDialogs(page).count(), 1, 'one popover');
  await besideNode(page, P.zapis);
  // (5) Esc, a click on empty canvas, a key press, a wheel, a ⌘-wheel, a drag pan each hide it at once
  const reopen = async () => { await pointAt(page, P.rozpocet); await tick(page, 1050); await must(previewOf(page, P.rozpocet), 'reopened'); };
  const hides: [string, () => Promise<void>][] = [
    ['Esc', () => page.keyboard.press('Escape')],
    ['a plain wheel', async () => { await page.mouse.wheel(0, 60); }],
    ['a ⌘-wheel', async () => { await page.keyboard.down('Meta'); await page.mouse.wheel(0, -60); await page.keyboard.up('Meta'); }],
    ['a drag pan', async () => { await page.mouse.move(c.l + 20, c.b - 20); await page.mouse.down(); await page.mouse.move(c.l + 60, c.b - 40, { steps: 4 }); await page.mouse.up(); }],
  ];
  for (const [what, act] of hides) {
    await reopen();
    await act();
    await sleep(60);
    assert.equal(await previewDialogs(page).count(), 0, `(5) ${what} hides it at once`);
  }
  // (7) a click opens its object
  // D-2938 BP-25: (5)'s wheel and drag pan can leave Rozpočet off the canvas; `Fit to screen` brings it back first.
  await click(fitBtn(page), 'Fit to screen');
  await tick(page, 300);
  await clickNode(page, P.rozpocet);
  await tick(page, 300); // D-2939 BP-29: the paused clock moves on after the click, so the open can run
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), '(7) a click on Rozpočet opens it');
  assert.equal((await callsOf(core, 'nav_opened')).length, 1, 'one nav_opened');
});

test('fr_lnk_12_ac24_full_view_hover_delay_400', async ({ page }) => {
  await openGraph(page, P.plan, { previewMode: 'hover', hoverDelay: 400, install: true });
  await waitDrawn(page, 10);
  await pauseClock(page);
  await pointAt(page, P.rozpocet);
  await tick(page, 340);
  assert.equal(await previewDialogs(page).count(), 0, '(6) not at 350 ms');
  await tick(page, 100);
  await must(previewOf(page, P.rozpocet), '(6) the popover at 400 ms (± 50)');
  await besideNode(page, P.rozpocet);
});

// ------------------------------------------------------------------------------------------------ FR-LNK-12 AC-25

test('fr_lnk_12_ac25_full_view_off_and_option_space', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, { previewMode: 'off' });
  await waitDrawn(page, 10);
  await must(hint(page, 'Click to open'), 'the hint `Click to open`');
  assert.equal(await main(page).getByText('Previews are off').count(), 0, 'no `Previews are off`');
  const e0 = await embedLoads(core);
  await pointAt(page, P.rozpocet);
  await sleep(1300);
  assert.deepEqual([await hoverRing(page).count(), await previewDialogs(page).count(), await embedLoads(core)], [0, 0, e0], 'resting: no ring, no popover, no embed_load');
  for (const mode of ['off', 'click', 'hover'] as const) {
    const p = mode === 'off' ? page : await browser.newPage({ viewport: { width: 1440, height: 980 } });
    if (mode !== 'off') { await openGraph(p, P.plan, { previewMode: mode }); await waitDrawn(p, 10); }
    await nodeOf(p, P.rozpocet).first().focus();
    await p.keyboard.press('Alt+Space');
    const d = await must(previewOf(p, P.rozpocet), `${mode}: ⌥Space opens the popover`);
    await besideNode(p, P.rozpocet);
    assert.ok(flat(await d.first().innerText()).includes('⌘↩ to open'), `${mode}: the footer \`⌘↩ to open\``);
    await p.keyboard.press('Escape');
    assert.equal(await previewDialogs(p).count(), 0, `${mode}: Esc closes it`);
    assert.equal((await focused(p)).key, nfc(P.rozpocet), `${mode}: the focus returns to the node`);
    if (p !== page) await p.close();
  }
  await clickNode(page, P.rozpocet);
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), 'Off: a click opens Rozpočet');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-69 (5)

test('fr_ux_03_ac69_toolbar_and_popover_by_keyboard_full_view', async ({ page }) => {
  await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  await nodeOf(page, P.rozpocet).first().focus();
  await page.keyboard.press('Enter');
  await must(previewOf(page, P.rozpocet), '(5) ⏎ opens the popover');
  assert.deepEqual(await selectedKeys(page), [nfc(P.rozpocet)], 'and selects Rozpočet');
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"][data-preview-path]')), true, 'the focus is inside the popover');
  const names: string[] = [];
  // D-2937 BP-13: Tab only until both names are seen, so the focus stays inside the popover for the Esc below.
  const both = () => names.some((n) => n.includes('Center graph here')) && names.some((n) => /^Open\b/.test(n));
  for (let i = 0; i < 12 && !both(); i++) { await page.keyboard.press('Tab'); names.push((await focused(page)).name); }
  assert.ok(names.some((n) => n.includes('Center graph here')) && names.some((n) => /^Open\b/.test(n)), `Tab reaches Center graph here and Open: ${JSON.stringify(names)}`);
  await page.keyboard.press('Escape');
  assert.equal(await previewDialogs(page).count(), 0, 'Esc closes it');
  assert.deepEqual(await selectedKeys(page), [], 'clears the selection');
  assert.equal((await focused(page)).key, nfc(P.rozpocet), 'the focus returns to Rozpočet');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement?.tagName.toLowerCase()), 'h1', 'a second Esc moves the focus to the h1 (D-1096)');
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-41 (3), (4)

test('fr_ux_08_ac41_stepper_filters_and_popover_are_named_full_view', async ({ page }) => {
  await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  await clickNode(page, P.rozpocet);
  const d = await must(page.getByRole('dialog', { name: 'Preview: Rozpočet 2027' }), '(3) the dialog `Preview: Rozpočet 2027`');
  assert.notEqual(await d.first().getAttribute('aria-modal'), 'true', 'without aria-modal');
  assert.equal(await page.locator('[inert]').count(), 0, 'nothing behind it is inert');
  await contrastWhenSettled(page, null);
  const v = await page.evaluate(async () => {
    const r = await (window as any).axe.run(document);
    return r.violations.flatMap((x: any) => x.nodes.map((n: any) => `${x.id} ${n.target.join(' ')}`));
  });
  // D-2937 BP-7: the app frame's older findings are out of scope.
  assert.deepEqual(v.filter((x: string) => !x.includes('data-dimmed') && !axeKnown(x)), [], '(4) axe: no violation on the full view with a node popover open');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-37 (the full view)

test('fr_ux_05_ac37_gp_in_both_themes_full_view', async ({ page, browser }) => {
  for (const theme of ['light', 'dark'] as const) {
    for (const mode of ['click', 'hover'] as const) {
      const p = theme === 'light' && mode === 'click' ? page : await browser.newPage({ viewport: { width: 1440, height: 980 } });
      await openGraph(p, P.plan, { theme, previewMode: mode, ...(mode === 'hover' ? { hoverDelay: 400, realTime: true } : {}) });
      await waitDrawn(p, 10);
      if (mode === 'click') await clickNode(p, P.rozpocet);
      else { await pointAt(p, P.rozpocet); await must(hoverRing(p), `${theme}: the ring`, 1000); }
      const d = await must(previewOf(p, P.rozpocet), `${theme} ${mode}: the popover`, 3000);
      const st = await d.first().evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, b: getComputedStyle(e).borderTopColor }));
      assert.deepEqual(st, { bg: await tokenColour(p, 'pop'), b: await tokenColour(p, 'border') }, `${theme} ${mode}: the popover --pop with --border`);
      const axe = await contrastWhenSettled(p, null);
      assert.deepEqual(axe.filter((v) => !v.includes('data-dimmed')), [], `${theme} ${mode}: axe color-contrast`);
      assert.deepEqual(await colourLeaks(p, theme), [], `${theme} ${mode}: no colour leaks`);
      if (p !== page) await p.close();
    }
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await openGraph(p, TRICITKA.centre, { theme, vault: graphVault({ edit: writeTricitka }) });
    await waitDrawn(p, 30);
    assert.deepEqual((await contrastWhenSettled(p, null)).filter((v) => !v.includes('data-dimmed')), [], `${theme}: Třicítka, axe color-contrast`);
    assert.deepEqual(await colourLeaks(p, theme), [], `${theme}: Třicítka, no colour leaks`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-35 (the full view)

test('nfr_oth_02_ac35_gp_strings_full_view', async ({ page }) => {
  await openGraph(page, P.plan, { prelude: pseudoLocale });
  await waitDrawn(page, 10);
  await clickNode(page, P.rozpocet);
  const d = await must(page.getByRole('dialog', { name: /^⟦Preview: Rozpočet 2027⟧$/ }), 'the popover\'s name, wrapped');
  const leaks = await d.first().evaluate((el) => {
    const out: string[] = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = (n.textContent ?? '').trim();
      if (!t || /^[\d\s.,·:#%×]+$/.test(t) || n.parentElement?.closest('[data-user-content]')) continue;
      if (!/^⟦[\s\S]*⟧$/.test(t)) out.push(t);
    }
    for (const b of el.querySelectorAll('button')) { const n = b.getAttribute('aria-label'); if (n && !/^⟦[\s\S]*⟧$/.test(n)) out.push(`button ${n}`); }
    return out;
  });
  assert.deepEqual(leaks, [], 'every text and button name in the full view\'s popover is wrapped except user content');
  void zoomOut;
});
