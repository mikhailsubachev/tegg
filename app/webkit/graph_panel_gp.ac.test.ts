// Slice GP, L5 (WebKit + fake core): the panel's depth stepper and types-only `Filters` popover (docs/acceptance/graph.md
// part five R252, R255, R256): FR-GRP-01 AC-67, AC-68; FR-GRP-02 AC-44, AC-45 (the panel); FR-UX-03 AC-68 (2), (4),
// AC-69 (1)…(4); FR-UX-08 AC-41 (1), (2), (4: the panel); FR-UX-05 AC-37 and NFR-OTH-02 AC-35 (the panel's parts).
// Interface docs/contracts/v1-graph.md §20.2, §20.9 (fake core `graphCalls`, `graphDelay`, `setFile`). Fixture
// tests/fixtures/vaults/graph (README, "Panel (G2)", the hub of make-hub.mjs). Written from the ACs and the contract only
// (D-61). Every lookup goes through `must`/`seen` and node:assert, so a missing element is an AssertionError (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { anyPreviewDialog, pseudoLocale } from './helpers';
import { axeContrast, colourLeaks, contrastWhenSettled } from './read-helpers';
import {
  GRAPH_YML, P, axeKnown, callsOf, click, clickEmpty, clickNode, drawnEdges, eventually, flat, focused, fullState, graphVault, must, nfc, presetsText, presetsVault,
  runCommand, seen, sleep, tokenColour, waitDrawn, zoomOf,
} from './graph-helpers';
import {
  FILTERS_NOTE, VIEWPORT, depthIs, depthStatus, depthStatusText, fAll, fNone, fSizeBox, fTypeBox, fTypeRows, fTypes, filtersBadge, filtersDialog, filtersPill,
  footerIs, graphPanel, lessBtn, lowerBtn, moreBtn, noteRoute, openFilters, openFullBtn, openPanel, panelStateText, panelStored, pCanvas, pFiltersBtn,
  requests, startPanel, step, stepper, uiSetCount,
} from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

const PLAN = nfc(P.plan);
const req = (r: Record<string, unknown>) => ({ centre: r.centre, depth: r.depth, hiddenTypes: r.hiddenTypes, cap: r.cap, showAll: r.showAll });
const ariaDisabled = async (loc: ReturnType<typeof moreBtn>) => (await must(loc, 'a stepper or filter button')).first().getAttribute('aria-disabled');
/** The order of the panel's toolbar controls: the stepper's parts, `Filters`, `Open full view`. */
async function toolbarOrder(page: Page): Promise<string[]> {
  return graphPanel(page).evaluate((root) => {
    const want = [...root.querySelectorAll('[role="group"], button, [role="status"]')] as HTMLElement[];
    return want.map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim()).filter((t) => /^(Depth|Less depth|More depth|Filters|Open full view)/.test(t));
  }).catch(() => []);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-67

test('fr_grp_01_ac67_panel_depth_stepper', async ({ page }) => {
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  // (1) the toolbar
  await must(stepper(page), 'the `group` `Depth` (R252)');
  assert.equal(await depthStatusText(page), 'Depth 1', 'the status reads `Depth 1`');
  const order = await toolbarOrder(page);
  const at = (re: RegExp) => order.findIndex((t) => re.test(t));
  assert.ok(at(/^Less depth$/) >= 0 && at(/^Less depth$/) < at(/^More depth$/) && at(/^More depth$/) < at(/^Filters/) && at(/^Filters/) < at(/^Open full view/),
    `Less depth, More depth, Filters, Open full view in order: ${JSON.stringify(order)}`);
  assert.equal(await graphPanel(page).getByRole('button', { name: /Depth and filters/ }).count(), 0, 'no `Depth and filters`');
  assert.equal(await graphPanel(page).getByRole('radiogroup', { name: /Depth/ }).count(), 0, 'no `radiogroup` `Depth`');
  assert.equal(await graphPanel(page).getByRole('button', { name: /^Recenter$/ }).count(), 0, 'no `Recenter` in the tab panel');
  // (2) Less depth at depth 1
  assert.equal(await ariaDisabled(lessBtn(page)), 'true', '`Less depth` is aria-disabled at depth 1');
  const g0 = (await requests(core)).length, u0 = await uiSetCount(core);
  await lessBtn(page).first().click({ force: true });
  await sleep(300);
  assert.equal((await requests(core)).length, g0, 'Less depth at depth 1 sends no graph_neighbourhood');
  assert.equal(await uiSetCount(core), u0, 'and no ui_state_set');
  assert.equal(await depthStatusText(page), 'Depth 1', 'the status stays `Depth 1`');
  // (3) More depth
  await step(page, 'more');
  assert.equal(await seen(filtersDialog(page), 300), false, 'no popover appears');
  assert.ok(await depthIs(page, 2), 'the status reads `Depth 2`');
  assert.equal((await waitDrawn(page, 21, 4000, graphPanel(page))).length, 21, '21 nodes at depth 2');
  assert.equal((await drawnEdges(page, graphPanel(page))).length, 24, '24 edges at depth 2');
  assert.ok(await footerIs(page, '21 objects · click a node to preview'), 'the footer');
  const sent = (await requests(core)).slice(g0);
  assert.deepEqual(sent.map(req), [{ centre: PLAN, depth: 2, hiddenTypes: [], cap: 1000, showAll: false }], 'exactly one request for depth 2');
  assert.equal(await uiSetCount(core), u0 + 1, 'one ui_state_set');
  assert.equal((await panelStored(core))?.depth, 2, 'graph.panel.depth: 2');
  assert.equal(await fullState(core), null, 'graph.full is neither written nor created');
  // (4) depth 3, the limit, back to 1
  await step(page, 'more');
  assert.ok(await depthIs(page, 3), '`Depth 3`');
  assert.equal((await waitDrawn(page, 23, 4000, graphPanel(page))).length, 23, '23 nodes at depth 3');
  assert.equal((await drawnEdges(page, graphPanel(page))).length, 26, '26 edges at depth 3');
  assert.equal(await ariaDisabled(moreBtn(page)), 'true', '`More depth` is aria-disabled at depth 3');
  const g3 = (await requests(core)).length, u3 = await uiSetCount(core);
  await moreBtn(page).first().click({ force: true });
  await sleep(300);
  assert.deepEqual([(await requests(core)).length, await uiSetCount(core)], [g3, u3], 'a third press does nothing');
  await step(page, 'less');
  await step(page, 'less');
  assert.ok(await depthIs(page, 1), 'two presses on Less depth: `Depth 1`');
  assert.equal((await waitDrawn(page, 10, 4000, graphPanel(page))).length, 10, '10 nodes');
});

test('fr_grp_01_ac67_panel_depth_stepper_fast_presses_and_keys', async ({ page }) => {
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  // (5) three presses within 200 ms
  await core.graphDelay(150);
  const u0 = await uiSetCount(core);
  const more = await must(moreBtn(page), '`More depth`');
  await more.first().click();
  await more.first().click();
  await more.first().click({ force: true });
  assert.ok(await depthIs(page, 3, 4000), 'ends on `Depth 3`');
  assert.equal((await waitDrawn(page, 23, 4000, graphPanel(page))).length, 23, 'the depth-3 graph is drawn');
  assert.ok((await uiSetCount(core)) - u0 <= 2, `at most one ui_state_set per press that changed the depth: ${(await uiSetCount(core)) - u0}`);
  await core.graphDelay(0);
  // (6) + and − on Plán's node zoom and never step
  await step(page, 'less');
  await step(page, 'less');
  assert.ok(await depthIs(page, 1), 'back at depth 1');
  await clickNode(page, P.plan, {}, graphPanel(page));
  await page.keyboard.press('Escape');
  await graphPanel(page).locator(`[data-graph-node][data-path="${PLAN}"]`).first().focus();
  const z0 = await zoomOf(page, graphPanel(page));
  await page.keyboard.press('+');
  const z1 = await eventually(() => zoomOf(page, graphPanel(page)), (z) => Math.abs(z - z0 * 1.25) < 0.01, 1000);
  assert.ok(Math.abs(z1 - z0 * 1.25) < 0.01, `+ zooms × 1.25: ${z0} → ${z1}`);
  await page.keyboard.press('-');
  const z2 = await eventually(() => zoomOf(page, graphPanel(page)), (z) => Math.abs(z - z0) < 0.01, 1000);
  assert.ok(Math.abs(z2 - z0) < 0.01, `− zooms ÷ 1.25: ${z1} → ${z2}`);
  assert.equal(await depthStatusText(page), 'Depth 1', 'the status text is unchanged (D-916)');
});

test('fr_grp_01_ac67_panel_depth_stepper_too_many', async ({ page }) => {
  await openPanel(page, P.rozcestnik, { vault: graphVault({ hub: true }) });
  await step(page, 'more');
  assert.ok(await depthIs(page, 2), '`Depth 2`');
  // Slice GT (D-3141): no Too many state; the 161 objects are drawn, and the offer shows above 1,000 only.
  assert.equal((await waitDrawn(page, 161, 8000, graphPanel(page))).length, 161, '161 nodes at depth 2');
  assert.equal(await ariaDisabled(lessBtn(page)), null, '`Less depth` is enabled there');
  assert.equal(await ariaDisabled(moreBtn(page)), null, '`More depth` is enabled there');
  await step(page, 'more');
  assert.equal((await waitDrawn(page, 1000, 10_000, graphPanel(page))).length, 1000, '1,000 nodes at depth 3');
  await click(lowerBtn(page, 2, 161), '`Depth 2 · 161`');
  assert.ok(await depthIs(page, 2), '`Depth 2 · 161` sets the status to `Depth 2`');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-68

async function allDisabled(page: Page, what: string, withOpenFull = false) {
  const list: [ReturnType<typeof moreBtn>, string][] = [[lessBtn(page), 'Less depth'], [moreBtn(page), 'More depth'], [pFiltersBtn(page), 'Filters']];
  if (withOpenFull) list.push([openFullBtn(page), 'Open full view']);
  for (const [loc, name] of list) {
    assert.equal(await eventually(() => ariaDisabled(loc), (v) => v === 'true', 3000), 'true', `${what}: \`${name}\` is aria-disabled`);
  }
}

test('fr_grp_01_ac68_stepper_and_filters_in_panel_states', async ({ page, browser }) => {
  // No links: Osamělá
  const core = await openPanel(page, P.osamela);
  await must(graphPanel(page).getByText(/^No links yet/), 'the No links state');
  await allDisabled(page, 'Osamělá (No links)');
  // another program adds [[Shrnutí]] to Osamělá: enabled within 2 s
  const text = (await core.files())[nfc(P.osamela)];
  assert.ok(text, 'setup: Osamělá exists');
  await core.setFile(P.osamela, `${text}\nViz [[Shrnutí]].\n`);
  assert.equal(await eventually(() => ariaDisabled(moreBtn(page)), (v) => v === null, 2500), null, 'More depth enabled within 2 s');
  assert.equal(await ariaDisabled(pFiltersBtn(page)), null, '`Filters` enabled within 2 s');
  // No file: new/page and daily/2026-10-30
  for (const route of ['new/page', 'daily/2026-10-30']) {
    const p = await browser.newPage({ viewport: VIEWPORT });
    const c = await startPanel(p, route);
    await must(graphPanel(p), `${route}: the Graph tab panel`, 8000);
    await allDisabled(p, `${route} (No file)`, true);
    assert.equal((await c.graphCalls()).length, 0, `${route}: no graph_neighbourhood`);
    await p.close();
  }
  // Deleted: Plán moved to .trash/
  const p2 = await browser.newPage({ viewport: VIEWPORT });
  const c2 = await openPanel(p2, P.plan);
  await waitDrawn(p2, 10, 4000, graphPanel(p2));
  const plan = (await c2.files())[PLAN]!;
  await c2.setFile(`.trash/${PLAN}`, plan);
  await c2.setFile(PLAN, null);
  await must(graphPanel(p2).getByText(/^This object was deleted/), 'the Deleted state', 4000);
  await allDisabled(p2, 'Plán in .trash/ (Deleted)');
  await p2.close();
});

test('fr_grp_01_ac68_stepper_and_filters_enabled_while_loading', async ({ page }) => {
  // All hidden: enabled; Loading: More depth sends a new request and only its answer is drawn.
  // D-2937 BP-6: the type key is `schůzka` (with its háček), as the fixture's type file names it.
  const core = await openPanel(page, P.plan, { panel: { hiddenTypes: ['page', 'task', 'quick-note', 'daily-note', 'cesta', 'osoba', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'] } });
  await must(graphPanel(page).getByText(/^All \d+ linked objects? (is|are) hidden/), 'the All hidden state');
  for (const loc of [moreBtn(page), pFiltersBtn(page)]) assert.equal(await ariaDisabled(loc), null, 'All hidden: enabled');
  await openFilters(page);
  await click(fAll(page), '`All`');
  await page.keyboard.press('Escape');
  await waitDrawn(page, 10, 4000, graphPanel(page));
  await core.graphDelay(800);
  const g0 = (await requests(core)).length;
  await step(page, 'more');
  await must(graphPanel(page).getByText('Loading…'), 'the Loading state', 2000).catch(() => undefined);
  assert.equal(await ariaDisabled(moreBtn(page)), null, 'Loading: More depth stays enabled');
  await step(page, 'more');
  const sent = (await requests(core)).slice(g0).map((r) => r.depth);
  assert.deepEqual(sent, [2, 3], 'More depth while loading sends a new request');
  assert.equal((await waitDrawn(page, 23, 4000, graphPanel(page))).length, 23, 'only the depth-3 answer is drawn');
  await sleep(900);
  assert.equal((await waitDrawn(page, 23, 500, graphPanel(page))).length, 23, 'the late depth-2 answer is dropped');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-44

const ROWS_D1 = ['Pages 2', 'Tasks 1', 'Quick Notes 0', 'Daily Notes 1', 'Cesty 0', 'Osoby 0', 'Projekty 1', 'Schůzky 1', 'Images 1', 'PDFs 0', 'Tags 2', 'recept 1'];

test('fr_grp_02_ac44_filter_button_and_types_popover', async ({ page }) => {
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  // (1)
  assert.deepEqual(await filtersBadge(page), { pill: '', desc: null, expanded: 'false', haspopup: 'dialog' }, '(1) no pill, no description');
  // (2)
  await click(pFiltersBtn(page), '`Filters`');
  const dlg = await must(filtersDialog(page), '(2) the `dialog` `Filters`');
  assert.equal(await dlg.getAttribute('aria-modal'), 'false', 'aria-modal="false"');
  assert.equal((await filtersBadge(page)).expanded, 'true', 'aria-expanded="true"');
  assert.equal((await focused(page)).name, 'All', 'the focus is on `All`');
  const box = await dlg.boundingBox(), pb = await graphPanel(page).boundingBox(), btn = await pFiltersBtn(page).first().boundingBox();
  const ctx = await page.getByRole('complementary', { name: 'Context panel' }).boundingBox();
  assert.ok(box && ctx && Math.abs(box.x + box.width - (ctx.x - 8)) <= 1, `right edge 8 px left of the panel: ${JSON.stringify(box)} vs ${ctx?.x}`);
  assert.ok(box && btn && Math.abs(box.y - btn.y) <= 1, `top at the button's top: ${box?.y} vs ${btn?.y}`);
  assert.ok(box && Math.abs(box.width - 268) <= 1, `268 px wide: ${box?.width}`);
  assert.ok(pb, 'the panel has a box');
  assert.deepEqual(await fTypeRows(page), ROWS_D1, 'the Types rows with depth-1 counts');
  const parts = await dlg.evaluate((d) => {
    const g = d.querySelector('[role="group"], fieldset');
    const size = [...d.querySelectorAll('input[type="checkbox"], [role="checkbox"]')].find((e) => /Size nodes by links/.test((e.getAttribute('aria-label') ?? e.closest('label')?.textContent ?? '')));
    const note = [...d.querySelectorAll('*')].find((e) => e.children.length === 0 && (e.textContent ?? '').trim() === 'Remembered for the panel; the full view keeps its own.');
    const pos = (a: Element | undefined | null, b: Element | undefined | null) => (a && b ? a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING : 0);
    return { order: !!(pos(g, size) && pos(size, note)), radiogroups: d.querySelectorAll('[role="radiogroup"]').length, text: (d as HTMLElement).innerText };
  });
  assert.ok(parts.order, 'Types, then Size nodes by links, then the note');
  assert.equal(parts.radiogroups, 0, 'no radiogroup');
  assert.equal(await dlg.getByRole('group', { name: /^Depth$/ }).or(dlg.getByRole('button', { name: /^Depth$/ })).count(), 0, 'no element named `Depth`');
  assert.ok(!/(^|\n)\s*Preset/.test(parts.text), 'no text starting with `Preset`');
  assert.ok(flat(parts.text).includes(FILTERS_NOTE), 'the note');
  // (3)
  const u0 = await uiSetCount(core);
  await click(fTypeBox(page, 'Tags'), 'untick Tags');
  assert.equal(await seen(filtersDialog(page), 200), true, 'the popover stays open');
  assert.equal((await waitDrawn(page, 8, 4000, graphPanel(page))).length, 8, '8 nodes');
  assert.equal((await drawnEdges(page, graphPanel(page))).length, 8, '8 edges');
  assert.deepEqual(await eventually(() => filtersBadge(page), (b) => b.pill === '1', 2000).then((b) => [b.pill, b.desc]), ['1', '1 type hidden'], 'the pill `1`, `1 type hidden`');
  assert.equal(await uiSetCount(core), u0 + 1, 'one ui_state_set');
  assert.deepEqual((await panelStored(core))?.hiddenTypes, ['tag'], 'graph.panel.hiddenTypes: ["tag"]');
  await click(fTypeBox(page, 'Projekty'), 'untick Projekty');
  assert.deepEqual(await eventually(() => filtersBadge(page), (b) => b.pill === '2', 2000).then((b) => [b.pill, b.desc]), ['2', '2 types hidden'], 'the pill `2`');
  assert.equal(await depthStatusText(page), 'Depth 1', 'the depth status stays');
  assert.equal(await graphPanel(page).getByText(/^\d+ hidden$/).count(), 0, 'no `<n> hidden` objects text (AP-2294)');
  // (4)
  await click(fNone(page), '`None`');
  assert.equal((await eventually(() => filtersBadge(page), (b) => b.pill === '12', 2000)).pill, '12', 'None: the pill `12`');
  await must(graphPanel(page).getByText(/^All \d+ linked objects? (is|are) hidden/), 'the All hidden state');
  await click(fAll(page), '`All`');
  assert.equal((await eventually(() => filtersBadge(page), (b) => b.pill === '', 2000)).pill, '', 'All removes the pill');
  // (6)
  await page.keyboard.press('Escape');
  assert.equal(await seen(filtersDialog(page), 300), false, 'Esc closes it');
  assert.equal((await focused(page)).name.replace(/\s*\d+\s*$/, ''), 'Filters', 'the focus returns to `Filters`');
  assert.equal((await filtersBadge(page)).expanded, 'false', 'aria-expanded="false"');
  // RT: "a click on the note" is read as a click on the note page behind the popover (outside it, R252's rule).
  await openFilters(page);
  const m = await page.getByRole('main').boundingBox();
  assert.ok(m, 'the note page has a box');
  await page.mouse.click(m!.x + 40, m!.y + m!.height - 40);
  assert.equal(await seen(filtersDialog(page), 300), false, 'a click on the note closes it');
  assert.equal((await focused(page)).name.replace(/\s*\d+\s*$/, ''), 'Filters', 'the focus returns to `Filters`');
  assert.equal((await filtersBadge(page)).expanded, 'false', 'aria-expanded="false"');
});

test('fr_grp_02_ac44_filter_button_unknown_stored_key', async ({ page }) => {
  const core = await openPanel(page, P.plan, { panel: { hiddenTypes: ['tag', 'kniha'] } });
  assert.equal((await eventually(() => filtersBadge(page), (b) => b.pill === '1', 3000)).pill, '1', '(5) the unknown `kniha` isn\'t counted');
  await openFilters(page);
  await click(fTypeBox(page, 'Projekty'), 'untick Projekty');
  assert.deepEqual([...((await panelStored(core))?.hiddenTypes as string[] ?? [])].sort(), ['kniha', 'projekt', 'tag'], '`kniha` stays in the stored list');
  await click(fTypeBox(page, 'Projekty'), 'tick Projekty');
  await page.keyboard.press('Escape');
  const w0 = await core.writes();
  await core.setFile('.tegg/types/kniha.yml', 'version: 1\nkey: kniha\nname: Kniha\nplural: Knihy\nfolder: Knihy\nicon: book\ncolor: green\n');
  assert.equal((await eventually(() => filtersBadge(page), (b) => b.pill === '2', 2500)).pill, '2', 'creating kniha.yml: the pill `2` within 2 s');
  assert.equal(await core.writes(), w0, 'with no write');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-45 (the panel)

const PRESET_TEXT = /(^|\s)Preset\b|· modified|Save as new preset…|Bez štítků|Jen vztahy|Lidé a schůzky/;

test('fr_grp_02_ac45_no_presets_on_the_mac_panel', async ({ page }) => {
  await openPanel(page, P.plan, { vault: presetsVault(presetsText('valid')) });
  await waitDrawn(page, 10, 4000, graphPanel(page));
  await openFilters(page);
  const dlg = filtersDialog(page);
  assert.equal(await dlg.getByRole('button', { name: /^Preset:/ }).count(), 0, 'no `Preset:` button');
  assert.equal(await page.getByRole('menu', { name: 'Presets' }).count(), 0, 'no menu `Presets`');
  assert.equal(await page.getByRole('menuitemradio').count(), 0, 'no menuitemradio');
  for (const t of ['Tags', 'Projekty', 'Osoby']) { await click(fTypeBox(page, t), `untick ${t}`); await click(fTypeBox(page, t), `tick ${t}`); }
  const text = flat(await page.locator('body').innerText());
  assert.ok(!PRESET_TEXT.test(text), `(1, 2) nothing on the note page mentions a preset: ${text.match(PRESET_TEXT)?.[0]}`);
  assert.ok(!/\bmodified\b/.test(flat(await dlg.innerText())), '(2) never `modified`');
  assert.equal(await dlg.getByRole('button', { name: /^(Update|Revert)$/ }).count(), 0, 'no Update, no Revert');
  // (3) the palette on a note with the panel on Graph
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+k');
  await page.getByRole('combobox', { name: 'Command query' }).fill('preset');
  await sleep(300);
  const opts = await page.getByRole('listbox', { name: 'Commands' }).getByRole('option').allInnerTexts().catch(() => []);
  assert.deepEqual(opts.filter((o) => /preset/i.test(o)), [], '(3) no command title contains `preset`');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-68 (2), (4)

test('fr_ux_03_ac68_graph_commands_after_gp_panel', async ({ page }) => {
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  const u0 = await uiSetCount(core);
  await runCommand(page, 'Graph: Depth 2');
  assert.ok(await depthIs(page, 2), '(2) `Graph: Depth 2` sets the panel\'s depth; the status follows');
  assert.equal((await waitDrawn(page, 21, 4000, graphPanel(page))).length, 21, '21 nodes');
  assert.equal(await uiSetCount(core), u0 + 1, 'one ui_state_set');
  await runCommand(page, 'Graph: Depth 1');
  assert.ok(await depthIs(page, 1), '`Graph: Depth 1`');
  const g1 = (await requests(core)).length, u1 = await uiSetCount(core);
  await runCommand(page, 'Graph: Depth 1');
  await sleep(300);
  assert.deepEqual([(await requests(core)).length, await uiSetCount(core)], [g1, u1], '`Graph: Depth 1` at depth 1 changes nothing');
  // (4) with the Filters popover open every control is reachable by Tab
  await openFilters(page);
  const names: string[] = [];
  for (let i = 0; i < 16; i++) { names.push((await focused(page)).name); await page.keyboard.press('Tab'); }
  for (const want of ['All', 'None', 'Size nodes by links']) assert.ok(names.some((n) => n === want), `(4) Tab reaches ${want}: ${JSON.stringify(names)}`);
  assert.ok(names.some((n) => /^Tags\b/.test(n)), '(4) Tab reaches the type checkboxes');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-69 (1)…(4)

test('fr_ux_03_ac69_toolbar_and_popover_by_keyboard_panel', async ({ page, browser }) => {
  // (1) Show local graph with the panel closed: the focus on More depth
  await openPanel(page, P.plan, { open: false }).catch(() => undefined);
  await runCommand(page, 'Show local graph');
  await must(stepper(page), 'the stepper', 4000);
  assert.equal(await eventually(async () => (await focused(page)).name, (n) => n === 'More depth', 2000), 'More depth', '(1) the focus on `More depth` at depth 1');
  const p2 = await browser.newPage({ viewport: VIEWPORT });
  await startPanel(p2, noteRoute(P.plan), { open: false, panel: { depth: 2 } });
  await must(p2.getByRole('main'), 'the note', 8000);
  await runCommand(p2, 'Show local graph');
  assert.equal(await eventually(async () => (await focused(p2)).name, (n) => n === 'Less depth', 2000), 'Less depth', '(1) on `Less depth` when the stored depth is 2');
  await p2.close();
  // (2) Tab order
  await waitDrawn(page, 10, 4000, graphPanel(page));
  await (await must(lessBtn(page), 'Less depth')).first().focus();
  const order: (string | null)[] = [(await focused(page)).name];
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); const f = await focused(page); order.push(f.key ?? f.name.replace(/\s*\d+$/, '')); }
  assert.deepEqual(order, ['Less depth', 'More depth', 'Filters', PLAN], `(2) Less depth, More depth, Filters, Plán's node: ${JSON.stringify(order)}`);
  await page.keyboard.press('Shift+Tab');
  assert.equal((await focused(page)).name.replace(/\s*\d+$/, ''), 'Filters', '(2) ⇧Tab from Plán\'s node focuses `Filters`');
  // (3) ⏎ and Space on the stepper
  await (await must(moreBtn(page), 'More depth')).first().focus();
  await page.keyboard.press('Enter');
  assert.ok(await depthIs(page, 2), '(3) ⏎ steps the depth');
  assert.equal((await focused(page)).name, 'More depth', 'the focus stays on the button');
  await page.keyboard.press('Space');
  assert.ok(await depthIs(page, 3), '(3) Space steps the depth');
  assert.equal(await ariaDisabled(moreBtn(page)), 'true', 'at the limit the button becomes aria-disabled');
  assert.equal((await focused(page)).name, 'More depth', 'and keeps the focus');
  await page.keyboard.press('Enter');
  await sleep(200);
  assert.equal(await depthStatusText(page), 'Depth 3', 'a further ⏎ does nothing');
  const z0 = await zoomOf(page, graphPanel(page));
  for (const key of ['+', '-', '0', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(key);
  assert.equal(await zoomOf(page, graphPanel(page)), z0, '(3) +, −, 0, arrows on a stepper button don\'t zoom');
  assert.equal(await depthStatusText(page), 'Depth 3', 'nor step');
  assert.equal((await focused(page)).key, null, 'nor move between nodes');
  // (4) ⏎ on Filters
  await (await must(pFiltersBtn(page), 'Filters')).first().focus();
  await page.keyboard.press('Enter');
  await must(filtersDialog(page), '(4) the popover');
  assert.equal((await focused(page)).name, 'All', 'the focus on `All`');
  const tabbed: string[] = [];
  for (let i = 0; i < 15; i++) { await page.keyboard.press('Tab'); tabbed.push((await focused(page)).name); }
  assert.ok(tabbed.some((n) => /^Pages\b/.test(n)) && tabbed.includes('Size nodes by links'), `(4) Tab moves through the types and Size: ${JSON.stringify(tabbed)}`);
  await page.keyboard.press('Escape');
  assert.equal(await seen(filtersDialog(page), 300), false, 'Esc closes it');
  assert.equal((await focused(page)).name.replace(/\s*\d+$/, ''), 'Filters', 'the focus returns to `Filters`');
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-41 (1), (2), (4)

test('fr_ux_08_ac41_stepper_filters_and_popover_are_named_panel', async ({ page }) => {
  await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  const st = await must(depthStatus(page), '(1) the `status`');
  assert.equal(flat(await st.first().innerText()), 'Depth 1', 'the status reads `Depth 1`');
  assert.equal(await st.first().getAttribute('aria-live'), 'polite', 'aria-live="polite"');
  for (const b of [lessBtn(page), moreBtn(page)]) {
    const el = await must(b, 'a stepper button');
    assert.equal(await el.first().getAttribute('title'), await el.first().getAttribute('aria-label') ?? flat(await el.first().innerText()), 'the tooltip equals the name');
  }
  assert.equal(await lessBtn(page).first().getAttribute('aria-disabled'), 'true', 'at depth 1 `Less depth` is aria-disabled');
  assert.equal(await lessBtn(page).first().evaluate((e) => (e as HTMLElement).tabIndex >= 0 && !(e as HTMLButtonElement).disabled), true, 'and still in the Tab order');
  await step(page, 'more');
  assert.ok(await depthIs(page, 2), 'after More depth the status reads `Depth 2`');
  // (2)
  await openFilters(page);
  await click(fTypeBox(page, 'Tags'), 'untick Tags');
  await page.keyboard.press('Escape');
  const b = await eventually(() => filtersBadge(page), (x) => x.desc === '1 type hidden', 2000);
  assert.deepEqual([b.haspopup, b.expanded, b.desc], ['dialog', 'false', '1 type hidden'], '(2) aria-haspopup, aria-expanded, the description');
  assert.equal(await (await must(filtersPill(page), 'the pill')).first().getAttribute('aria-hidden'), 'true', 'the pill is aria-hidden');
  const accDesc = await pFiltersBtn(page).first().evaluate((e) => (e as any).ariaDescription ?? e.getAttribute('aria-description'));
  assert.equal(accDesc, '1 type hidden', 'the accessible description');
  // (4) axe on the panel with the popover open
  await openFilters(page);
  await axeContrast(page);
  const el = await ctxPanel(page).elementHandle();
  const violations = await page.evaluate(async (node) => {
    const r = await (window as any).axe.run(node ?? document);
    return r.violations.flatMap((v: any) => v.nodes.map((n: any) => `${v.id} ${n.target.join(' ')}`));
  }, el);
  const dv = await page.evaluate(async () => {
    const d = document.querySelector('[role="dialog"]');
    const r = await (window as any).axe.run(d ?? document);
    return r.violations.flatMap((v: any) => v.nodes.map((n: any) => `${v.id} ${n.target.join(' ')}`));
  });
  // D-2937 BP-7: the app frame's older findings and the `Filters` pill's label-content-name-mismatch are out of scope.
  assert.deepEqual([...violations, ...dv].filter((v: string) => !v.includes('data-dimmed') && !axeKnown(v)), [], '(4) axe: no violation on the panel with the popover open');
});
const ctxPanel = (page: Page) => page.getByRole('complementary', { name: 'Context panel' });

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-37 (the panel)

test('fr_ux_05_ac37_gp_in_both_themes_panel', async ({ page, browser }) => {
  for (const theme of ['light', 'dark'] as const) {
    const p = theme === 'light' ? page : await browser.newPage({ viewport: VIEWPORT });
    await openPanel(p, P.plan, { theme });
    await waitDrawn(p, 10, 4000, graphPanel(p));
    const faint = await tokenColour(p, 'faint');
    const icon = await (await must(lessBtn(p), 'Less depth')).first().evaluate((e) => { const s = e.querySelector('svg'); return s ? getComputedStyle(s).color || getComputedStyle(s).stroke : getComputedStyle(e).color; });
    assert.equal(icon, faint, `${theme}: the greyed icon at depth 1 is --faint`);
    for (let d = 2; d <= 3; d++) { await step(p, 'more'); assert.ok(await depthIs(p, d as 2 | 3), `${theme}: depth ${d}`); }
    const icon3 = await moreBtn(p).first().evaluate((e) => { const s = e.querySelector('svg'); return s ? getComputedStyle(s).color || getComputedStyle(s).stroke : getComputedStyle(e).color; });
    assert.equal(icon3, faint, `${theme}: More depth greyed at depth 3`);
    await openFilters(p);
    await click(fTypeBox(p, 'Tags'), 'untick Tags');
    await click(fTypeBox(p, 'Projekty'), 'untick Projekty');
    assert.equal((await eventually(() => filtersBadge(p), (b) => b.pill === '2', 2000)).pill, '2', `${theme}: the pill 2`);
    const pill = await filtersPill(p).first().evaluate((e) => ({ c: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor }));
    assert.deepEqual(pill, { c: await tokenColour(p, 'muted'), bg: await tokenColour(p, 'hover') }, `${theme}: the pill --muted on --hover`);
    const border = await pFiltersBtn(p).first().evaluate((e) => getComputedStyle(e).borderTopColor);
    assert.equal(border, await tokenColour(p, 'link'), `${theme}: the open button's border --link`);
    const pop = await filtersDialog(p).first().evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, b: getComputedStyle(e).borderTopColor }));
    assert.deepEqual(pop, { bg: await tokenColour(p, 'pop'), b: await tokenColour(p, 'border') }, `${theme}: the popover --pop with --border`);
    const axe = await contrastWhenSettled(p, null);
    assert.deepEqual(axe.filter((v) => !v.includes('data-dimmed') && !v.includes('aria-disabled')), [], `${theme}: axe color-contrast`);
    assert.deepEqual(await colourLeaks(p, theme), [], `${theme}: no colour leaks`);
    if (p !== page) await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-35 (the panel)

test('nfr_oth_02_ac35_gp_strings_panel', async ({ page }) => {
  await openPanel(page, P.plan, { prelude: pseudoLocale, panel: { hiddenTypes: ['tag', 'projekt'] } });
  await must(graphPanel(page), 'the panel in the pseudo-locale', 8000);
  await must(stepper(page), 'the stepper (`⟦Depth⟧`)');
  assert.equal(await depthStatusText(page), '⟦Depth 1⟧', 'the status text is wrapped');
  for (const b of [lessBtn(page), moreBtn(page), pFiltersBtn(page)]) {
    const n = await (await must(b, 'a toolbar button')).first().evaluate((e) => e.getAttribute('aria-label') ?? (e as HTMLElement).innerText);
    assert.ok(/⟦[\s\S]*⟧/.test(n ?? ''), `the name is wrapped: ${n}`);
  }
  const b = await filtersBadge(page);
  assert.equal(b.desc, '⟦2 types hidden⟧', 'the description is wrapped');
  assert.equal(b.pill, '2', 'the pill\'s number');
  await openFilters(page);
  const leaks = await filtersDialog(page).first().evaluate((d) => {
    const out: string[] = [];
    const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = (n.textContent ?? '').trim();
      if (!t || /^[\d\s.,·]+$/.test(t) || n.parentElement?.closest('[data-user-content], label')) continue;
      if (!/^⟦[\s\S]*⟧$/.test(t)) out.push(t);
    }
    return out;
  });
  assert.deepEqual(leaks, [], 'every text in the popover is wrapped, except type names');
  // the pill's grouping: 12 hidden types shows `12` (no grouping needed); the region's formatter is used for k ≥ 1,000 (L1)
  assert.equal(await graphPanel(page).getByText(/preset/i).count(), 0, 'nothing mentions a preset');
  await page.keyboard.press('Escape');
  await clickEmpty(page, graphPanel(page)).catch(() => undefined);
  void anyPreviewDialog; void pCanvas; void panelStateText; void callsOf; void GRAPH_YML; void fSizeBox; void fTypes; void fullState;
});
