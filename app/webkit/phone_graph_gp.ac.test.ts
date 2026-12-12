// Slice GP, L5p (WebKit at the phone's size + the Android fake core): the phone's graph without presets
// (docs/acceptance/graph.md part five R255, R256): FR-GRP-02 AC-47 (1)…(5: the fake core); FR-SYN-06 AC-67 (L5p);
// FR-UX-03 AC-68 (1) on the phone; NFR-OTH-02 AC-35 (the phone's kept keys). Interface docs/contracts/v1-graph.md §20.5,
// §20.9 and docs/contracts/android-phone.md (the sheets, `__TEGG_TEST__`). Fixtures tests/fixtures/vaults/graph and
// tests/fixtures/graph-presets/*.yml (inputs). Written from the ACs and the contract only (D-61). Every lookup goes
// through `must`/`seen` and node:assert, so a missing element is an AssertionError (TS-I1).
//
// RT: AC-47 (4) "`__TEGG_TEST__.run('graph.preset.apply')` reports an unknown command" is read as: the hook throws or its
// result (awaited) is `false` or a text matching /unknown/i; nothing changes (no write, no graph request, no sheet).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { appBar, fileStateOf, assertZeroWrites, systemBack } from './phone-helpers';
import { presetsText } from './graph-helpers';
import {
  GRAPH_VAULT_PATH, P, callCount, callIndex, eventually, filtersButton, filtersSheet, flat, must, nfc, openPhoneGraph, previewSheet, routeIs, rx, sheetDepth,
  sizeBox, sleep, startPhoneGraph, storedFull, subtitleIs, tapGraph, tapNode, typeBox, typesGroup, uiStateWrites, waitNodes, depthIn, sheetShows, type PresetsName,
} from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const ROWS_D1 = ['Pages 2', 'Tasks 1', 'Quick Notes 0', 'Daily Notes 1', 'Cesty 0', 'Osoby 0', 'Projekty 1', 'Schůzky 1', 'Images 1', 'PDFs 0', 'Tags 2', 'recept 1'];
const presetCmds = async (core: { calls(): Promise<{ cmd: string }[]> }) => (await core.calls()).map((c) => c.cmd).filter((c) => /^graph_presets_/.test(c));
async function sheetOrder(page: Page): Promise<string[]> {
  return filtersSheet(page).evaluate((d) => {
    const out: string[] = [];
    for (const e of d.querySelectorAll('[role="group"], fieldset, button, input[type="checkbox"], [role="checkbox"], [role="menu"]') as NodeListOf<HTMLElement>) {
      const name = (e.getAttribute('aria-label') ?? e.querySelector('legend')?.textContent ?? e.closest('label')?.textContent ?? e.innerText ?? '').replace(/\s+/g, ' ').trim();
      if (e.matches('[role="group"], fieldset') && /^⟦?(Depth|Types)⟧?$/.test(name)) out.push(name.replace(/[⟦⟧]/g, ''));
      else if (/^Preset/.test(name)) out.push('Preset');
      else if (e.matches('[role="menu"]')) out.push('menu');
      else if (/Size nodes by links/.test(name)) out.push('Size');
    }
    return [...new Set(out)];
  });
}
async function typeRowNames(page: Page): Promise<string[]> {
  return typesGroup(page).evaluate((g) => ([...g.querySelectorAll('input[type="checkbox"], [role="checkbox"]')] as HTMLElement[]).map((e) => {
    const id = e.getAttribute('id');
    return (e.getAttribute('aria-label') ?? (id ? document.querySelector(`label[for="${id}"]`)?.textContent : null) ?? e.closest('label')?.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
  })).catch(() => []);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-47

test('fr_grp_02_ac47_phone_sheet_without_presets', async ({ page }) => {
  // D-2937 BP-9: the graph is opened from Plán's note, so Back has a route to leave to (step (3)).
  const core = await startPhoneGraph(page, { route: `note/${P.plan}`, presets: 'valid' });
  await must(page.getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
  await tapGraph(page);
  await waitNodes(page, 10);
  const before = await fileStateOf(core);
  // D-2940 BP-a (AC-Test-Change, approved by the owner): Rozpočet's preview sheet opens before `Filters`, so it lies
  // under the modal sheet for (3) and no tap lands on the modal sheet's scrim (which closes it, §10.1).
  await tapNode(page, P.rozpocet);
  await sheetShows(page, 'Rozpočet 2027');
  // (1)
  await (await must(filtersButton(page), '`Filters`')).click();
  const sh = await must(filtersSheet(page), '(1) the dialog `Depth and filters`');
  assert.deepEqual(await sheetOrder(page), ['Depth', 'Types', 'Size'], '(1) Depth, Types, Size nodes by links; no preset row, no menu');
  for (const d of [1, 2, 3] as const) await must(depthIn(sheetDepth(page), d), `(1) depth ${d}`);
  await must(typesGroup(page).getByRole('button', { name: rx('All') }), 'All');
  await must(typesGroup(page).getByRole('button', { name: rx('None') }), 'None');
  assert.deepEqual(await typeRowNames(page), ROWS_D1, '(1) FR-GRP-02 AC-1\'s rows');
  await must(sh.getByRole('button', { name: rx('Close') }), '(1) Close in its head');
  assert.equal(await sh.getByRole('button', { name: /^⟦?Preset: / }).count(), 0, 'no `Preset: …` button');
  assert.equal(await page.getByRole('menu').count(), 0, 'no menu');
  assert.ok(!flat(await sh.innerText()).includes('· modified'), 'no `· modified`');
  void sizeBox;
  // (2)
  const from = await callIndex(core);
  await (await must(typeBox(page, 'Tags'), 'Tags')).click();
  assert.ok(await subtitleIs(page, 'Plán čtvrtletí · 8 objects · 2 hidden'), '(2) the subtitle');
  const w = await eventually(() => uiStateWrites(core, from), (x) => x.length > 0, 2000);
  assert.equal(w.length, 1, '(2) one ui_state_set');
  const full = w[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full;
  assert.deepEqual(full?.hiddenTypes, ['tag'], '(2) graph.full.hiddenTypes ["tag"]');
  assert.ok(full && !('preset' in full), '(2) no preset key');
  // (3) Back: the sheet, then the preview sheet, then the route
  await systemBack(page);
  assert.equal(await eventually(() => filtersSheet(page).count(), (n) => n === 0, 2000), 0, '(3) Back closes the filters sheet');
  if (!(await previewSheet(page).count())) { await tapNode(page, P.rozpocet); await sheetShows(page, 'Rozpočet 2027'); }
  await systemBack(page);
  assert.equal(await eventually(() => previewSheet(page).count(), (n) => n === 0, 2000), 0, '(3) then the preview sheet');
  await systemBack(page);
  assert.ok(await routeIs(page, core, `note/${nfc(P.plan)}`, 3000), '(3) then leaves the route');
  // (4) Back lands on Plán's Graph tab (D-3055), which asks for its graph once it is drawn: (4) counts from after that
  // request (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet and the app
  // bar's title on notes with note tabs (D-3040…D-3048); approved-by: owner)
  let n0 = -1;
  for (let i = 0; i < 20; i++) { const n = await callCount(core, 'graph_neighbourhood'); if (n === n0) break; n0 = n; await sleep(400); }
  const f4 = await callIndex(core);
  const r = await page.evaluate(async () => {
    try { const v = await (window as any).__TEGG_TEST__.run('graph.preset.apply'); return { threw: false, v: v === undefined ? 'undefined' : JSON.stringify(v) }; } catch (e) { return { threw: true, v: String((e as any)?.message ?? e) }; }
  });
  assert.ok(r.threw || r.v === 'false' || /unknown/i.test(r.v), `(4) an unknown command: ${JSON.stringify(r)}`);
  await sleep(300);
  assert.equal(await callCount(core, 'graph_neighbourhood', f4), 0, '(4) changes nothing');
  // (5)
  assert.deepEqual(await presetCmds(core), [], '(5) no graph_presets_get or graph_presets_apply');
  await assertZeroWrites(core, before, '(5) the vault');
  assert.equal((await core.files())['.tegg/graph.yml'], presetsText('valid'), '(5) .tegg/graph.yml as it was');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-67 (L5p)

for (const fx of ['valid', 'unknown-keys'] as PresetsName[]) {
  test(`fr_syn_06_ac67_phone_tour_without_presets_${fx.replace(/-/g, '_')}`, async ({ page }) => {
    const ui = { version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'click', hoverDelay: 1000 },
      vaults: { [nfc(GRAPH_VAULT_PATH)]: { graph: { full: { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag'] } } } } } as any;
    const core = await openPhoneGraph(page, P.plan, { presets: fx, uiState: ui });
    await waitNodes(page, 14);
    const before = await fileStateOf(core);
    assert.deepEqual(await uiStateWrites(core, 0), [], 'opening writes no ui-state.json');
    await (await must(filtersButton(page), '`Filters`')).click();
    for (const d of [1, 3, 2] as const) { await (await must(depthIn(sheetDepth(page), d), `depth ${d}`)).click(); await sleep(150); }
    for (const t of ['Pages', 'Projekty']) { await (await must(typeBox(page, t), t)).click(); await (await must(typeBox(page, t), t)).click(); }
    await (await must(sizeBox(page), 'Size')).click();
    await (await must(sizeBox(page), 'Size')).click();
    await systemBack(page);
    for (const k of [P.rozpocet, 'tag:nápad', P.den]) { await tapNode(page, k).catch(() => undefined); await sleep(200); }
    await assertZeroWrites(core, before, `${fx}: the tour`);
    assert.equal((await core.files())['.tegg/graph.yml'], presetsText(fx), `${fx}: graph.yml untouched`);
    assert.deepEqual(await presetCmds(core), [], `${fx}: no graph_presets_* in the IPC log`);
    const writes = await uiStateWrites(core, 0);
    assert.ok(writes.length > 0, `${fx}: ui-state.json written on a user change`);
    const first = writes[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full;
    assert.ok(first && !('preset' in first), `${fx}: its first write drops preset: ${JSON.stringify(first)}`);
    void storedFull;
  });
}

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-68 (1) on the phone

test('fr_ux_03_ac68_graph_commands_after_gp_phone', async ({ page }) => {
  await openPhoneGraph(page, P.plan);
  await waitNodes(page, 10);
  const ids = await page.evaluate(async () => {
    const cmd = await import('/src/shell/commands.ts' as string).catch(() => null);
    const pc = await import('/src/phone/commands.ts' as string).catch(() => null);
    return { graph: pc ? [...(pc.PHONE_GRAPH as string[])] : null, loaded: !!cmd };
  });
  assert.deepEqual(ids.graph, ['graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter'], '(1) PHONE_GRAPH has no graph.preset.apply');
  const menu = page.getByRole('button', { name: rx('Commands') }).or(page.getByRole('button', { name: rx('Search') }));
  void menu;
  assert.equal(await page.getByText(/preset/i).count(), 0, '(1) nothing on the phone\'s graph page mentions a preset');
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-35 (the phone's keys)

test('nfr_oth_02_ac35_gp_strings_phone', async ({ page }) => {
  await openPhoneGraph(page, P.plan, { prelude: pseudoLocale } as any);
  await waitNodes(page, 10);
  await (await must(filtersButton(page), '`Filters`')).click();
  await must(page.getByRole('dialog', { name: '⟦Depth and filters⟧' }), 'the sheet keeps `graph.panel.filters` (pseudo-localised)');
  assert.ok(!/preset/i.test(flat(await filtersSheet(page).innerText())), 'no preset text in the sheet');
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await must(page.getByRole('complementary', { name: '⟦Preview⟧' }), 'the preview sheet keeps `graph.preview.label`');
});
