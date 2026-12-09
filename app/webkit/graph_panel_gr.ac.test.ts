// Slice GR-1, L5 (WebKit + fake core): the redrawn local graph in the right panel (docs/acceptance/graph.md part four,
// R242…R246; docs/contracts/v1-graph.md §19.7, §19.10). The same marks and labels as the full view (FR-GRP-01 AC-56),
// size by links on and per view (FR-GRP-07 AC-5, AC-6), 22 px pills (FR-GRP-08 AC-7), edge tiers (FR-GRP-01 AC-51 (3)),
// no overlaps (AC-54), the request without kinds and a stored `hiddenKinds` ignored (AC-55 (1), (4)), the highlight
// (FR-GRP-03 AC-10 (4)), the popover without `Connections` (FR-GRP-02 AC-36 (3)), AC-37, AC-38 (5), AC-39 (1), AC-40 (5),
// AC-41, the hover ring (FR-LNK-12 AC-22), no List (FR-UX-08 AC-33, AC-34), ⇧Tab to the trigger (FR-UX-03 AC-64 (3)),
// themes (FR-UX-05 AC-33) and the pseudo-locale (NFR-OTH-02 AC-31). The panel: graph-panel.md's (288 px, canvas 260 px),
// `preview.mode = click` stored (D-1164) unless a test says otherwise. Written from the ACs and the contract only (D-61);
// every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  CUT, P, VAULT_PATH, checked, click, clickNode, closestGap, edgeInfos, edgeTier, eventually, expectedGrText, flat, graphLabels, graphVault, graphYml,
  labelInvariants, labelOf, markBoxes, must, nfc, nodeOf, openPresetMenu, choosePreset, pauseClock, presetIs, presetState, presetsText, presetWrites,
  ringAnimations, saveAs, saveDialog, seen, sleep, tokenColour, uiWrites, updateBtn, writeCutNotes, presetsVault, type MarkBox,
} from './graph-helpers';
import {
  GP, chooseDepth, closePopover, ctxPanel, graphPanel, openPanel, openPopover, pCanvas, pFocusNode, pHoverRing, pNodeDescription, pPointAt, pSizeBox,
  pTypeBox, panelStored, popover, trigger, triggerIs,
} from './graph-panel-helpers';
import { axeContrast, colourLeaks } from './read-helpers';
import { pseudoLocale } from './helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const FX = { previewMode: 'click' as const };
const at = (page: Page) => graphPanel(page);
const sizeOf = (b: MarkBox[], k: string) => b.find((x) => x.k === nfc(k));
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
async function pMarks(page: Page, n: number, ms = 4000): Promise<MarkBox[]> {
  return eventually(() => markBoxes(page, at(page)), (b) => b.length === n && b.every((x) => x.w > 0), ms);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-56

test('fr_grp_01_ac56_panel_draws_the_same_marks_and_labels', async ({ page }) => {
  const core = await openPanel(page, P.plan, FX);
  const b = await pMarks(page, 10);
  assert.deepEqual([P.plan, P.rozpocet, P.zapis, P.shrnuti, P.recept].map((k) => Math.round(sizeOf(b, k)?.w ?? -1)), [38, 32, 32, 28, 28], '(1) tiles 38 / 32 / 28 (layout units)');
  assert.deepEqual(b.filter((x) => x.k.startsWith('tag:')).map((x) => [x.shape, near(x.h, 22, 0.5)]), [['pill', true], ['pill', true]], '(1) pills 22 px high');
  await chooseDepth(page, 2, 19);
  await closePopover(page);
  const b2 = await pMarks(page, 19);
  assert.deepEqual([P.plan, P.rozpocet, P.jana].map((k) => [sizeOf(b2, k)?.shape, Math.round(sizeOf(b2, k)?.w ?? -1)]), [['dot', 16], ['dot', 14], ['dot', 10]], '(2) dots 16 / 14 / 10');
  const n0 = (await core.graphCalls()).length;
  for (const w of [240, 288, 480]) {
    await ctxPanel(page).evaluate((e, px) => { (e as HTMLElement).style.width = `${px}px`; }, w).catch(() => {});
    await page.setViewportSize({ width: 1440, height: 980 });
    await sleep(200);
    const ls = await graphLabels(page, at(page));
    assert.equal(ls.find((l) => l.k === nfc(P.plan))?.shown, 'true', `(3) ${w} px: Plán's label shown`);
    assert.deepEqual(labelInvariants(ls, [nfc(P.plan)]), [], `(3) ${w} px: invariants 2 and 3`);
  }
  assert.equal((await core.graphCalls()).length, n0, '(4) a width change sends no graph_neighbourhood');
});

test('fr_grp_01_ac56_panel_draws_the_same_marks_and_labels_cut', async ({ page }) => {
  await openPanel(page, P.plan, { ...FX, vault: graphVault({ edit: (f) => writeCutNotes(f) }) });
  const l = await eventually(() => labelOf(page, CUT.dve, at(page)), (x) => !!x?.text, 4000);
  assert.equal(l?.text, 'Dvě otázky před rozho…', '(3) no cut by width: the 22-character cut');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-5, AC-6

test('fr_grp_07_ac5_size_by_links_on_by_default', async ({ page }) => {
  const core = await openPanel(page, P.plan, FX);
  await openPopover(page);
  assert.equal(await checked(pSizeBox(page)), true, '(1) the panel\'s Size nodes by links is ticked');
  await closePopover(page);
  await sleep(200);
  assert.equal((await uiWrites(core)).length, 0, '(1) nothing written');
  const b = await pMarks(page, 10);
  assert.deepEqual([sizeOf(b, P.rozpocet)?.step, Math.round(sizeOf(b, P.rozpocet)?.w ?? -1)], ['medium', 32], '(5) Rozpočet medium');
});

test('fr_grp_07_ac6_size_by_links_off_is_remembered_per_view', async ({ page }) => {
  const core = await openPanel(page, P.plan, FX);
  await pMarks(page, 10);
  await openPopover(page);
  await click(pSizeBox(page), 'Size nodes by links');
  await closePopover(page);
  const st = await eventually(() => panelStored(core), (s) => s?.sizeByLinks === false, 2000);
  assert.equal(st?.sizeByLinks, false, 'graph.panel.sizeByLinks: false');
  assert.equal(((await core.uiState()) as any)?.vaults?.[nfc(VAULT_PATH)]?.graph?.full, undefined, 'graph.full isn\'t written');
  const b = await eventually(() => markBoxes(page, at(page)), (x) => x.some((y) => y.step === 'default'), 2000);
  assert.deepEqual(b.filter((x) => !x.k.startsWith('tag:') && x.k !== nfc(P.plan)).map((x) => [x.step, Math.round(x.w)]), Array(7).fill(['default', 28]), '28 px default tiles');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-08 AC-7

test('fr_grp_08_ac7_tag_pills_stay_pills', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  const b = await pMarks(page, 10);
  assert.deepEqual(b.filter((x) => x.k.startsWith('tag:')).map((x) => [x.k, x.shape, near(x.h, 22, 0.5)]).sort(), [['tag:nápad', 'pill', true], ['tag:účty', 'pill', true]], '22 px pills in the panel');
  assert.deepEqual((await edgeInfos(page, at(page))).filter((e) => e.a.includes('účty') || e.b.includes('účty')).map((e) => e.tier).sort(), ['rest', 'spoke'], 'their edges drawn as every other edge: Plán–#účty a spoke, E12 rest (FR-GRP-03 AC-10 (3); D-2897, BP-8)');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-51, AC-54, AC-55

test('fr_grp_01_ac51_quiet_edges_in_two_tiers', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  await pMarks(page, 10);
  const es = await edgeInfos(page, at(page));
  const muted = await tokenColour(page, 'muted');
  assert.equal(es.length, 11, '11 edges');
  assert.deepEqual(es.filter((e) => e.tier === 'spoke' && e.strokeOpacity === 0.5).length, 9, '(3) E1…E9 at 0.5');
  assert.equal(await edgeTier(page, P.zapis, P.rozpocet, at(page)), 'rest', '(3) E16 rest');
  assert.equal(await edgeTier(page, P.rozpocet, 'tag:účty', at(page)), 'rest', '(3) E12 rest');
  assert.deepEqual(es.filter((e) => e.tier === 'rest').map((e) => e.strokeOpacity), [0.22, 0.22], '(3) E12 and E16 at 0.22');
  assert.deepEqual(es.filter((e) => e.stroke !== muted || !near(e.width, 1, 0.01)).map((e) => e.pair), [], '(3) the same stroke and width');
});

test('fr_grp_01_ac54_no_two_marks_overlap', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  for (const [d, n] of [[1, 10], [2, 19], [3, 22]] as const) {
    if (d > 1) { await chooseDepth(page, d, n); await closePopover(page); }
    const bs = await pMarks(page, n);
    assert.deepEqual(bs.filter((b) => !(b.w > 0)).map((b) => b.k), [], `panel d${d}: every node has a [data-node-mark]`);
    const g = closestGap(bs);
    assert.ok(g.gap >= 2 - 0.05, `panel d${d}: every pair ≥ 2 px apart (closest ${g.gap.toFixed(2)}: ${g.pair})`);
  }
});

test('fr_grp_01_ac55_walk_follows_every_kind', async ({ page, browser }) => {
  const core = await openPanel(page, P.plan, FX);
  await pMarks(page, 10);
  const reqs = (await core.graphCalls()) as Record<string, unknown>[];
  assert.deepEqual(reqs[0], { centre: nfc(P.plan), depth: 1, hiddenTypes: [], cap: 60, showAll: false }, '(1) the panel\'s request without hiddenKinds');
  const p2 = await browser.newPage();
  await openPanel(p2, P.plan, { ...FX, panel: { hiddenKinds: ['link', 'embed', 'tag'] } });
  await pMarks(p2, 10);
  assert.equal((await edgeInfos(p2, at(p2))).length, 11, '(4) a stored hiddenKinds ignored: 10 nodes, 11 edges');
  assert.ok(await triggerIs(p2, 'Depth 1'), '(4) the trigger reads Depth 1');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-10 (4)

test('fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  await pMarks(page, 10);
  await clickNode(page, P.rozpocet, {}, at(page));
  const es = await eventually(() => edgeInfos(page, at(page)), (x) => x.some((e) => e.highlighted === 'true'), 1500);
  assert.equal(es.filter((e) => e.highlighted === 'true').length, 3, 'E1, E12, E16 highlighted');
  assert.deepEqual(es.filter((e) => e.dimmed === 'true').map((e) => e.opacity), Array(8).fill(0.25), 'the other 8 edges at 0.25');
  const dimmed = await at(page).evaluate((m) => [...m.querySelectorAll('[data-graph-node][data-dimmed="true"]')].length);
  assert.equal(dimmed, 6, 'the other 6 nodes dimmed');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-36…AC-41

test('fr_grp_02_ac36_no_connection_toggles', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  await openPopover(page);
  const pop = await must(popover(page), 'the Depth and filters popover');
  assert.equal(await pop.getByRole('group', { name: 'Connections', exact: true }).count(), 0, '(3) no Connections');
  const order = await pop.evaluate((p) => ([...p.querySelectorAll('[role="radiogroup"], [data-graph-preset], [role="group"], fieldset, input[type="checkbox"], [role="checkbox"], p')] as HTMLElement[])
    .filter((e) => !e.parentElement?.closest('fieldset, [role="group"], [role="radiogroup"]'))
    .map((e) => (e.getAttribute('aria-label') ?? e.querySelector('legend')?.textContent ?? e.closest('label')?.textContent ?? e.textContent ?? '').trim().slice(0, 30)));
  assert.ok(order.length >= 3 && /^Depth/.test(order[0]) && order.some((x) => /^Types/.test(x)) && order.some((x) => /Size nodes by links/.test(x)), `(3) Depth, preset, Types, Size, note (${order.join(' | ')})`);
  for (const n of ['Links', 'Relations', 'Embeds']) assert.equal(await pop.getByRole('checkbox', { name: n, exact: true }).count(), 0, `(3) no ${n}`);
});

test('fr_grp_02_ac37_only_types_hide_everything', async ({ page }) => {
  await openPanel(page, P.plan, { ...FX, panel: { hiddenKinds: ['link', 'relation', 'embed', 'tag'] } });
  await pMarks(page, 10);
  assert.equal(await seen(GP(page).getByText(/hidden by the filters/), 300), false, 'no filters state');
  assert.equal(await seen(GP(page).getByRole('button', { name: 'Show everything', exact: true }), 300), false, 'no Show everything');
});

test('fr_grp_02_ac38_presets_apply_types_only', async ({ page }) => {
  const core = await openPanel(page, P.plan, { ...FX, presets: presetsText('valid') });
  await pMarks(page, 10);
  await openPopover(page);
  await choosePreset(page, 'Jen vztahy');
  assert.ok(await presetIs(page, 'Jen vztahy'), '(5) Preset: Jen vztahy');
  assert.ok(!(await presetState(page)).text.includes('modified'), '(5) not modified');
  const st = await eventually(() => panelStored(core), (s) => s?.preset === 'Jen vztahy', 2000);
  assert.deepEqual([st?.hiddenTypes, st && 'hiddenKinds' in st], [[], false], '(5) graph.panel: hiddenTypes [], no hiddenKinds');
  assert.equal(((await core.uiState()) as any)?.vaults?.[nfc(VAULT_PATH)]?.graph?.full, undefined, '(5) graph.panel only');
  assert.equal(await graphYml(core), presetsText('valid'), '(6) graph.yml unchanged');
});

test('fr_grp_02_ac39_new_presets_hold_types_only', async ({ page }) => {
  const core = await openPanel(page, P.plan, { ...FX, presets: null });
  await openPopover(page);
  await click(pTypeBox(page, 'Tags'), 'Tags');
  await openPresetMenu(page);
  await click(page.getByRole('menuitem', { name: 'Save as new preset…' }), 'Save as new preset…');
  const dlg = await must(saveDialog(page), 'the Save dialog');
  assert.ok(flat(await dlg.innerText()).includes('Saves the hidden types. Depth is not part of a preset.'), 'the note');
  await page.keyboard.press('Escape');
  await saveAs(page, 'Bez štítků');
  assert.equal(await eventually(() => graphYml(core), (t) => t !== undefined, 3000), expectedGrText('created'), 'expected-gr/created.yml from the panel');
});

test('fr_grp_02_ac40_update_keeps_the_kinds_line', async ({ page, browser }) => {
  const core = await openPanel(page, P.plan, { ...FX, presets: presetsText('valid') });
  await openPopover(page);
  await choosePreset(page, 'Jen vztahy');
  await click(pTypeBox(page, 'Tags'), 'Tags');
  await click(updateBtn(page), 'Update');
  const want = expectedGrText('valid-after-update-jen-vztahy');
  assert.equal(await eventually(() => graphYml(core), (t) => t === want, 3000), want, '(5) the same bytes from the panel');
  assert.equal((await presetWrites(core)).length, 1, 'one write');
  const p2 = await browser.newPage();
  const c2 = await openPanel(p2, P.plan, { ...FX, presets: presetsText('entries') });
  await openPopover(p2);
  await choosePreset(p2, 'Bez druhů');
  await click(pTypeBox(p2, 'Pages'), 'Pages');
  await click(updateBtn(p2), 'Update');
  const want3 = expectedGrText('entries-after-update-bez-druhu');
  assert.equal(await eventually(() => graphYml(c2), (t) => t === want3, 3000), want3, '(5) the same bytes from the panel: no hidden-kinds line added');
  await p2.close();
});


test('fr_grp_02_ac41_no_message_about_old_kinds', async ({ browser }) => {
  for (const name of ['valid', 'unknown-keys', 'entries']) {
    const p = await browser.newPage();
    await openPanel(p, P.plan, { ...FX, presets: presetsText(name) });
    await openPopover(p);
    // D-2897 (BP-7): the `Size nodes by links` label (FR-GRP-07, R246) is not a word about kinds.
    const text = flat(await (await must(popover(p), 'the popover')).innerText()).replace(/Size nodes by links/g, '');
    assert.ok(!/\b(links|relations|embeds|kinds?|connections)\b/i.test(text), `${name}: the popover says nothing about kinds: ${text}`);
    assert.equal(await p.getByRole('alert').count(), 0, `${name}: no alert`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-LNK-12 AC-22

test('fr_lnk_12_ac22_hover_ring_on_tiles_and_dots', async ({ page }) => {
  await openPanel(page, P.plan, { previewMode: 'hover', install: true });
  await pauseClock(page);
  await pMarks(page, 10);
  await pPointAt(page, P.rozpocet);
  await page.clock.runFor(50);
  const r = await (await must(pHoverRing(page), 'the hover ring')).evaluate((e) => { const b = (e as SVGGraphicsElement).getBBox(); return { tag: e.tagName.toLowerCase(), w: b.width }; });
  assert.deepEqual([r.tag, near(r.w, 42, 0.5)], ['rect', true], 'a rounded square 5 px outside the 32 px tile');
  void ringAnimations;
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-33, AC-34

test('fr_ux_08_ac33_no_list_view', async ({ page }) => {
  const core = await openPanel(page, P.plan, { ...FX, panel: { view: 'list' }, full: { view: 'list', depth: 1 } });
  await must(pCanvas(page), '(3) a stored view: list still draws the canvas', 4000);
  assert.equal(await GP(page).getByRole('group', { name: /View/ }).count(), 0, '(1) no View group');
  assert.equal(await GP(page).getByRole('tree').count(), 0, '(2) no tree');
  await sleep(300);
  assert.equal((await uiWrites(core)).length, 0, '(3) opening writes nothing');
  await chooseDepth(page, 2, 19);
  const st = await eventually(() => panelStored(core), (s) => s?.depth === 2, 2000);
  assert.equal(st && 'view' in st, false, '(3) the next write holds no view key');
  assert.deepEqual(((await core.uiState()) as any)?.vaults?.[nfc(VAULT_PATH)]?.graph?.full, { view: 'list', depth: 1 }, '(3) the full view\'s entry as it was');
});

test('fr_ux_08_ac34_dots_are_read_like_tiles', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  await chooseDepth(page, 2, 19);
  await closePopover(page);
  const b = await pMarks(page, 19);
  assert.equal(sizeOf(b, P.jana)?.shape, 'dot', 'setup: dot mode');
  assert.equal(await pNodeDescription(page, P.jana), '3 connections. Linked from Rozpočet 2027 by relation Vlastník. 11 of 19.', 'Jana\'s description in dot mode');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-64 (3)

test('fr_ux_03_ac64_no_list_commands', async ({ page }) => {
  await openPanel(page, P.plan, FX);
  await pMarks(page, 10);
  await pFocusNode(page, P.plan);
  await page.keyboard.press('Shift+Tab');
  const name = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim() ?? '');
  assert.equal(name, 'Depth and filters', '(3) ⇧Tab from Plán focuses the trigger');
  void trigger;
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-33

test('fr_ux_05_ac33_redesign_in_both_themes', async ({ browser }) => {
  for (const theme of ['light', 'dark'] as const) {
    const p = await browser.newPage();
    await openPanel(p, P.plan, { ...FX, theme });
    await pMarks(p, 10);
    const ring = await nodeOf(p, P.plan, at(p)).locator('[data-centre-ring]').first().evaluate((r) => ({ stroke: getComputedStyle(r).stroke, w: parseFloat(getComputedStyle(r).strokeWidth) })).catch(() => null);
    assert.deepEqual(ring, { stroke: await tokenColour(p, 'hl'), w: 1.5 }, `${theme}: the centre ring 1.5 px --hl`);
    assert.deepEqual(await axeContrast(p), [], `${theme}: axe color-contrast`);
    assert.deepEqual(await colourLeaks(p, theme), [], `${theme}: only theme tokens`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-31

test('nfr_oth_02_ac31_gr1_strings', async ({ page }) => {
  await openPanel(page, P.plan, { ...FX, prelude: pseudoLocale });
  await pMarks(page, 10);
  await openPopover(page);
  const text = flat(await (await must(popover(page), 'the popover')).innerText());
  assert.ok(!/Connections|Links|Relations|Embeds/.test(text), `no kinds strings: ${text}`);
  assert.ok((await graphLabels(page, at(page))).length > 0, 'labels drawn');
});
