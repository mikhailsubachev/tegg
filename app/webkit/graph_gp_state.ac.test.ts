// Slice GP, L5 (WebKit + fake core): no presets, `.tegg/graph.yml` never read or written, each graph's latest setup
// (docs/acceptance/graph.md part five R255): FR-GRP-02 AC-45 (the full view), AC-46 (2), (3), AC-48 (1), (2), (4), (5);
// FR-SYN-03 AC-50 (the fake core's `vault:changed`); FR-SYN-06 AC-66 (L5: write commands to the fake core, 0); FR-STO-07
// AC-21 (1), (2); FR-FMT-07 AC-45 (L5: the fake core's write log). Interface docs/contracts/v1-graph.md §20.7, §20.8,
// §20.9. Fixtures tests/fixtures/vaults/graph, tests/fixtures/graph-presets/*.yml (inputs only; the expected outputs are
// never produced). Written from the ACs and the contract only (D-61). Every lookup goes through `must`/`seen` and
// node:assert, so a missing element is an AssertionError (TS-I1).
//
// RT: AC-48 (4) "a second vault opened in the same app" is read in L5 as the fake vault named `Druhý` (`/fake/Druhý`)
// started with the first vault's state stored under `/fake/Graf`; the relaunch half is L6.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  GRAPH_YML, P, VAULT_PATH, callsOf, click, clickNode, depthBtn, drawnKeys, eventually, closeFilters, filters, filtersBtn, flat, fullState, graphVault, layoutPoints, main, must, nfc,
  openGraph, presetsText, presetsVault, previewOf, seen, sizeBox, sleep, typeBox, typeRows, waitDrawn, allBtn, noneBtn, zoomIn, zoomOut, fitBtn, centerHereBtn, recenterBtn,
  writeTricitka, type FakeCoreHandle, type GraphState,
} from './graph-helpers';
import {
  VIEWPORT, fAll, fNone, fSizeBox, fTypeBox, filtersBadge, graphPanel, moreBtn, lessBtn, openFilters, openPanel, panelStored, panelUi, startPanel, step, depthIs,
} from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

const FIXTURES = ['valid', 'unknown-keys', 'entries', 'invalid-yaml', 'newer-version'] as const;
const PRESET_TEXT = /(^|\s)Preset\b|· modified|\bUpdate\b|\bRevert\b|Save as new preset…|Bez štítků|Jen vztahy|Lidé a schůzky/;
const presetCalls = async (core: FakeCoreHandle) => (await core.calls()).map((c) => c.cmd).filter((c) => /^graph_presets_/.test(c));
const vaultEntry = async (core: FakeCoreHandle, vault = VAULT_PATH) => ((await core.uiState()) as any)?.vaults?.[nfc(vault)]?.graph ?? null;

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-45 (the full view)

test('fr_grp_02_ac45_no_presets_on_the_mac', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, { vault: presetsVault(presetsText('valid')) });
  await waitDrawn(page, 10);
  // (1) the filter column: exactly Types, then Size nodes by links
  const col = await must(filters(page), 'the Filters popover');
  const parts = await col.first().evaluate((c) => [...c.querySelectorAll('fieldset, [role="group"], [role="radiogroup"], input[type="checkbox"]:not(fieldset input), [role="checkbox"]')]
    .filter((e) => !e.closest('fieldset, [role="group"]') || e.matches('fieldset, [role="group"], [role="radiogroup"]'))
    .map((e) => (e.getAttribute('aria-label') ?? e.querySelector('legend')?.textContent ?? e.closest('label')?.textContent ?? '').replace(/\s+/g, ' ').trim()));
  assert.deepEqual(parts.filter((x) => x), ['Types', 'Size nodes by links'], `(1) the filter column holds Types and Size nodes by links: ${JSON.stringify(parts)}`);
  assert.equal(await main(page).getByRole('button', { name: /^Preset:/ }).count(), 0, '(1) no `Preset:` button');
  assert.equal(await page.getByRole('menu', { name: 'Presets' }).count(), 0, 'no menu `Presets`');
  assert.equal(await page.getByRole('menuitemradio').count(), 0, 'no menuitemradio');
  await closeFilters(page);
  // (2) hiding and showing types never shows `modified`
  for (const t of ['Tags', 'Projekty']) { await click(typeBox(page, t), `untick ${t}`); await click(typeBox(page, t), `tick ${t}`); }
  await clickNode(page, P.rozpocet);
  const text = flat(await page.locator('body').innerText());
  assert.ok(!PRESET_TEXT.test(text) && !/\bmodified\b/.test(text), `(1, 2) nothing on graph/<path> mentions a preset: ${text.match(PRESET_TEXT)?.[0] ?? text.match(/\bmodified\b/)?.[0]}`);
  // (3) the palette on graph/<path>
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+k');
  await page.getByRole('combobox', { name: 'Command query' }).fill('preset');
  await sleep(300);
  const opts = await page.getByRole('listbox', { name: 'Commands' }).getByRole('option').allInnerTexts().catch(() => []);
  assert.deepEqual(opts.filter((o) => /preset/i.test(o)), [], '(3) no command title contains `preset`');
  assert.deepEqual(await presetCalls(core), [], 'no graph_presets_* call');
  // (1) the Filters popover at 800 × 500
  const p2 = await browser.newPage({ viewport: { width: 800, height: 500 } });
  await openGraph(p2, P.plan, { vault: presetsVault(presetsText('valid')) });
  await click(filtersBtn(p2), '`Filters`');
  await must(typeBox(p2, 'Tags'), 'the popover');
  assert.ok(!PRESET_TEXT.test(flat(await p2.locator('body').innerText())), '(1) the Filters popover at 800 × 500 has no preset');
  assert.deepEqual(await typeRows(p2).then((r) => r.length), 12, 'its Types rows');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-46 (2), (3)

/** The session of AC-46 (3): full view and panel on Plán, depth and types in both, a preview. Returns the command names. */
async function session(browser: import('@playwright/test').Browser, text: string | null): Promise<{ cmds: string[]; core: FakeCoreHandle; files: Record<string, string> }> {
  const page = await browser.newPage({ viewport: VIEWPORT });
  const core = await openGraph(page, P.plan, { vault: presetsVault(text) });
  await waitDrawn(page, 10);
  await click(depthBtn(page, 2), 'depth 2');
  await waitDrawn(page, 21);
  await click(typeBox(page, 'Tags'), 'untick Tags');
  await clickNode(page, P.rozpocet);
  await must(previewOf(page, P.rozpocet), 'Rozpočet\'s popover');
  await page.keyboard.press('Escape');
  const before = (await core.calls()).map((c) => c.cmd);
  await page.close();
  const p2 = await browser.newPage({ viewport: VIEWPORT });
  const c2 = await openPanel(p2, P.plan, { vault: presetsVault(text) });
  await waitDrawn(p2, 10, 4000, graphPanel(p2));
  await step(p2, 'more');
  await openFilters(p2);
  await click(fTypeBox(p2, 'Tags'), 'untick Tags');
  await p2.keyboard.press('Escape');
  await clickNode(p2, P.rozpocet, {}, graphPanel(p2));
  await must(p2.getByRole('dialog', { name: 'Preview: Rozpočet 2027' }), 'the panel\'s popover');
  const cmds = [...before, ...(await c2.calls()).map((c) => c.cmd)];
  const files = await c2.files();
  await p2.close();
  return { cmds, core: c2, files };
}

test('fr_grp_02_ac46_graph_yml_never_read_or_written', async ({ page, browser }) => {
  // (2) invoking either command from the main webview: an unknown-command error, no effect
  const core = await openGraph(page, P.plan, { vault: presetsVault(presetsText('valid')) });
  await waitDrawn(page, 10);
  for (const [cmd, args] of [['graph_presets_get', {}], ['graph_presets_apply', { op: { kind: 'save', name: 'Nová', hiddenTypes: [] }, base: null }]] as const) {
    const r = await page.evaluate(async ([c, a]) => {
      try { const v = await (window as any).__TAURI_INTERNALS__.invoke(c, a); return { ok: true, v: JSON.stringify(v) }; } catch (e) { return { ok: false, v: String((e as any)?.message ?? e) }; }
    }, [cmd, args] as const);
    assert.equal(r.ok, false, `(2) ${cmd} returns an error: ${r.v}`);
    assert.match(r.v, /unknown|not found|not allowed|no such command/i, `(2) ${cmd}: an unknown-command error`);
  }
  assert.equal((await core.files())[GRAPH_YML], presetsText('valid'), '(2) no effect on .tegg/graph.yml');
  assert.equal(await core.writes(), 0, '(2) no write');
  // (3) the call log with each fixture equals the session without the file
  const base = await session(browser, null);
  const allowedNew = new Set(['graph_neighbourhood', 'embed_load', 'ui_state_get', 'ui_state_set']);
  const baseSet = new Set(base.cmds);
  assert.equal(base.files[GRAPH_YML], undefined, 'no file: none created');
  for (const fx of FIXTURES) {
    const s = await session(browser, presetsText(fx));
    assert.deepEqual(s.cmds.filter((c) => /^graph_presets_/.test(c)), [], `(3) ${fx}: no graph_presets_* call`);
    const odd = [...new Set(s.cmds)].filter((c) => !baseSet.has(c) && !allowedNew.has(c));
    assert.deepEqual(odd, [], `(3) ${fx}: the call log is the same session's`);
    assert.deepEqual([...new Set(s.cmds)].sort(), [...baseSet].sort(), `(3) ${fx}: the same commands as without the file`);
    assert.equal(s.files[GRAPH_YML], presetsText(fx), `${fx}: the file is as it was`);
  }
  assert.deepEqual(base.cmds.filter((c) => /^graph_presets_/.test(c)), [], '(3) no file: no graph_presets_* call');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-48 (1), (2), (4), (5)

test('fr_grp_02_ac48_latest_setup_per_graph_across_restarts', async ({ page }) => {
  // (1) the panel
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  await step(page, 'more');
  assert.ok(await depthIs(page, 2), 'depth 2');
  await openFilters(page);
  await click(fTypeBox(page, 'Tags'), 'untick Tags');
  await click(fSizeBox(page), 'untick Size nodes by links');
  await page.keyboard.press('Escape');
  assert.deepEqual(await eventually(() => panelStored(core), (s) => (s as any)?.sizeByLinks === false, 2000), { depth: 2, hiddenTypes: ['tag'], sizeByLinks: false }, '(1) graph.panel');
  assert.equal(await fullState(core), null, '(1) no graph.full');
  // (2) the full view, with the panel closed
  await page.keyboard.press('Meta+Backslash');
  await page.keyboard.press('Meta+Shift+g');
  await waitDrawn(page, 10, 4000);
  assert.equal(await (await must(depthBtn(page, 1), 'depth 1')).first().getAttribute('aria-pressed'), 'true', '(2) the full view at depth 1');
  assert.ok((await drawnKeys(page)).some((k) => k.startsWith('tag:')), '(2) every type shown');
  await click(depthBtn(page, 3), 'depth 3');
  await waitDrawn(page, 23);
  await click(typeBox(page, 'Projekty'), 'untick Projekty');
  const full = await eventually(() => fullState(core), (s) => Array.isArray((s as any)?.hiddenTypes) && (s as any).hiddenTypes.length === 1, 2000);
  assert.equal(full?.depth, 3, '(2) graph.full.depth 3');
  assert.deepEqual(full?.hiddenTypes, ['projekt'], '(2) graph.full.hiddenTypes ["projekt"]');
  assert.deepEqual(await panelStored(core), { depth: 2, hiddenTypes: ['tag'], sizeByLinks: false }, '(2) graph.panel unchanged');
});

test('fr_grp_02_ac48_latest_setup_second_vault', async ({ page }) => {
  const stored = panelUi({ panel: { depth: 2, hiddenTypes: ['tag'], sizeByLinks: false }, full: { depth: 3, hiddenTypes: ['projekt'] } });
  await startPanel(page, `note/${nfc(P.plan)}`, { vault: { ...graphVault(), name: 'Druhý' }, uiState: stored });
  await must(graphPanel(page), 'the panel in the second vault', 8000);
  assert.ok(await depthIs(page, 1), '(4) the panel starts at depth 1');
  assert.equal((await filtersBadge(page)).pill, '', '(4) no hidden type');
});

test('fr_grp_02_ac48_stored_preset_key_is_ignored', async ({ page, browser }) => {
  // (5)
  const st = panelUi({ full: { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag', 'kniha'] }, panel: { preset: 'Jen vztahy' } });
  const core = await startPanel(page, `graph/${nfc(P.plan)}`, { vault: presetsVault(presetsText('valid')), uiState: { ...st, rightPanel: { open: false, tab: 'graph', width: 288 } } as any });
  await waitDrawn(page, 14, 6000);
  assert.ok(!(await drawnKeys(page)).some((k) => k.startsWith('tag:')), '(5) the full view: depth 2 with Tags hidden');
  assert.equal((await callsOf(core, 'ui_state_set')).length, 0, '(5) opening writes nothing');
  await click(typeBox(page, 'Projekty'), 'untick Projekty');
  const e = await eventually(() => vaultEntry(core), (g) => Array.isArray(g?.full?.hiddenTypes) && g.full.hiddenTypes.includes('projekt'), 2000);
  assert.ok(e?.full && !('preset' in e.full), `(5) the full view's first change drops preset: ${JSON.stringify(e?.full)}`);
  assert.deepEqual([...(e?.full?.hiddenTypes ?? [])].sort(), ['kniha', 'projekt', 'tag'], 'its stored types, kept');
  assert.deepEqual(e?.panel, { preset: 'Jen vztahy' }, '(5) the panel\'s entry as it was');
  const p2 = await browser.newPage({ viewport: VIEWPORT });
  const c2 = await openPanel(p2, P.plan, { vault: presetsVault(presetsText('valid')), uiState: st });
  await waitDrawn(p2, 10, 4000, graphPanel(p2));
  assert.ok(await depthIs(p2, 1), '(5) the panel at depth 1');
  assert.equal((await filtersBadge(p2)).pill, '', '(5) with nothing hidden');
  assert.equal((await callsOf(c2, 'ui_state_set')).length, 0, '(5) opening writes nothing');
  await step(p2, 'more');
  const e2 = await eventually(() => vaultEntry(c2), (g) => g?.panel?.depth === 2, 2000);
  assert.deepEqual(e2?.panel, { depth: 2 }, `(5) the panel's first change drops preset: ${JSON.stringify(e2?.panel)}`);
  assert.deepEqual(e2?.full, { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag', 'kniha'] }, '(5) the full view\'s entry as it was');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-SYN-03 AC-50 (L5)

const STEPS: [string, string, string | null][] = [
  ['create valid', GRAPH_YML, presetsText('valid')], ['replace with unknown-keys', GRAPH_YML, presetsText('unknown-keys')], ['write invalid-yaml', GRAPH_YML, presetsText('invalid-yaml')],
  ['create graph 2.yml', '.tegg/graph 2.yml', presetsText('valid')], ['delete graph.yml', GRAPH_YML, null],
];
async function noReaction(page: Page, core: FakeCoreHandle, at: ReturnType<typeof graphPanel> | undefined, what: string) {
  const g0 = (await core.graphCalls()).length, w0 = await core.writes();
  const pos0 = await layoutPoints(page, at);
  const keys0 = (await drawnKeys(page, at)).join();
  const alerts0 = await page.getByRole('alert').count();
  for (const [step, path, text] of STEPS) {
    await core.setFile(path, text);
    await sleep(3000);
    assert.equal((await core.graphCalls()).length, g0, `${what}, ${step}: no graph_neighbourhood`);
    const pos = await layoutPoints(page, at);
    assert.deepEqual(Object.keys(pos0).filter((k) => !pos[k] || Math.abs(pos[k].x - pos0[k].x) > 0.01 || Math.abs(pos[k].y - pos0[k].y) > 0.01), [], `${what}, ${step}: no node moves`);
    assert.equal((await drawnKeys(page, at)).join(), keys0, `${what}, ${step}: the hidden types stay`);
    assert.equal(await page.getByRole('alert').count(), alerts0, `${what}, ${step}: no alert`);
    assert.equal(await core.writes(), w0, `${what}, ${step}: Tegg writes nothing`);
  }
  const f = await core.files();
  assert.equal(f[GRAPH_YML], undefined, `${what}: the deleted file stays deleted`);
  assert.equal(f['.tegg/graph 2.yml'], presetsText('valid'), `${what}: graph 2.yml holds the helper's last bytes`);
  assert.deepEqual(await presetCalls(core), [], `${what}: no graph_presets_* call`);
}

test('fr_syn_03_ac50_graph_yml_changes_from_outside_do_nothing', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const core = await openGraph(page, P.plan, { graph: { depth: 2, hiddenTypes: ['tag'] } });
  await waitDrawn(page, 14, 6000);
  await noReaction(page, core, undefined, 'the full view');
  const p2 = await browser.newPage({ viewport: VIEWPORT });
  const c2 = await openPanel(p2, P.plan, { panel: { depth: 2, hiddenTypes: ['tag'] } });
  await waitDrawn(p2, 14, 6000, graphPanel(p2));
  await noReaction(p2, c2, graphPanel(p2), 'the panel');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-66, FR-FMT-07 AC-45 (L5)

async function tour(page: Page, core: FakeCoreHandle) {
  // the panel on Plán: step 1→2→3→2→1, Filters, every type, All, None, Size
  await waitDrawn(page, 10, 6000, graphPanel(page)).catch(() => []);
  for (const d of ['more', 'more', 'less', 'less'] as const) await step(page, d);
  await openFilters(page);
  for (const t of ['Pages', 'Tasks', 'Projekty', 'Tags']) { await click(fTypeBox(page, t), `${t} off`); await click(fTypeBox(page, t), `${t} on`); }
  await click(fNone(page), 'None'); await click(fAll(page), 'All'); await click(fSizeBox(page), 'Size'); await click(fSizeBox(page), 'Size');
  await page.keyboard.press('Escape');
  // hand over with ⌘⇧G and back
  await clickNode(page, P.rozpocet, {}, graphPanel(page));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+Shift+g');
  await waitDrawn(page, 1, 6000).catch(() => []);
  for (const d of [2, 3, 1] as const) await click(depthBtn(page, d), `depth ${d}`);
  await click(typeBox(page, 'Tags'), 'Tags off'); await click(typeBox(page, 'Tags'), 'Tags on');
  await click(noneBtn(page), 'None'); await click(allBtn(page), 'All'); await click(sizeBox(page), 'Size'); await click(sizeBox(page), 'Size');
  // GL (BP-3): the ring is smaller, so a node's popover may cover the next node; Esc closes it before each click.
  for (const k of [P.rozpocet, 'tag:účty', 'tag:nápad', P.den, P.graf]) { await page.keyboard.press('Escape'); await clickNode(page, k); await sleep(100); }
  await click(zoomIn(page), 'Zoom in'); await click(zoomOut(page), 'Zoom out'); await click(fitBtn(page), 'Fit');
  await clickNode(page, P.rozpocet);
  await click(centerHereBtn(page), 'Center graph here');
  await click(recenterBtn(page), 'Recenter').catch(() => undefined);
  await page.keyboard.press('Meta+BracketLeft');
  await page.setViewportSize({ width: 800, height: 500 });
  await sleep(300);
  await page.setViewportSize(VIEWPORT);
  void core;
}

test('fr_syn_06_ac66_gp_tour_writes_nothing', async ({ page }) => {
  test.setTimeout(120_000);
  const st = panelUi({ full: { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag', 'kniha'] }, panel: { preset: 'Jen vztahy' } });
  const core = await openPanel(page, P.plan, { vault: graphVault({ hub: true, edit: (f) => { writeTricitka(f); f[GRAPH_YML] = presetsText('unknown-keys'); } }), uiState: st });
  const before = JSON.stringify(await core.files());
  await tour(page, core);
  assert.equal(await core.writes(), 0, 'zero write commands to the fake core');
  assert.equal(JSON.stringify(await core.files()), before, 'every vault file as before (graph.yml included)');
  assert.deepEqual(await presetCalls(core), [], 'no graph_presets_* call');
  const sets = (await callsOf(core, 'ui_state_set')).map((c) => (c.args as any)?.state?.vaults?.[nfc(VAULT_PATH)]?.graph ?? {});
  assert.ok(sets.length > 0, 'ui_state_set on a change of depth, types or size');
  const stored = JSON.stringify({ depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag', 'kniha'] });
  assert.ok(sets.every((g: any) => !g.panel || !('preset' in g.panel)), 'the panel\'s first write drops its preset');
  assert.ok(sets.filter((g: any) => g.full && JSON.stringify(g.full) !== stored).every((g: any) => !('preset' in g.full)), 'the full view\'s first write drops its preset');
});

test('fr_fmt_07_ac45_graph_yml_survives_byte_for_byte', async ({ browser }) => {
  test.setTimeout(240_000);
  const valid = presetsText('valid');
  const variants: [string, string][] = [
    ...FIXTURES.map((f) => [f, presetsText(f)] as [string, string]),
    ['crlf', valid.replace(/\r?\n/g, '\r\n')], ['nfd', valid.normalize('NFD')], ['no final newline', valid.replace(/\n+$/, '')], ['empty', ''],
  ];
  for (const [name, text] of variants) {
    const page = await browser.newPage({ viewport: VIEWPORT });
    const core = await openPanel(page, P.plan, { vault: presetsVault(text) });
    await tour(page, core);
    assert.equal((await core.files())[GRAPH_YML], text, `${name}: .tegg/graph.yml unchanged`);
    assert.equal(await core.writes(), 0, `${name}: the fake core's write log is empty`);
    assert.deepEqual((await core.writesTo()).filter((p) => p.includes('graph')), [], `${name}: nothing written to a graph file`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-21 (1), (2)

test('fr_sto_07_ac21_latest_setup_is_machine_local', async ({ page }) => {
  const core = await openPanel(page, P.plan);
  await waitDrawn(page, 10, 4000, graphPanel(page));
  const vaultYml = (await core.files())['.tegg/vault.yml'];
  await step(page, 'more');
  await openFilters(page);
  await click(fTypeBox(page, 'Tags'), 'untick Tags');
  await page.keyboard.press('Escape');
  await clickNode(page, P.rozpocet, {}, graphPanel(page));
  await page.keyboard.press('Meta+Shift+g');
  await waitDrawn(page, 1, 6000).catch(() => []);
  await click(depthBtn(page, 3), 'depth 3');
  await click(typeBox(page, 'Projekty'), 'untick Projekty');
  await clickNode(page, P.plan);
  await sleep(300);
  const g = await vaultEntry(core);
  assert.deepEqual(Object.keys(g ?? {}).sort(), ['full', 'panel'], '(1) exactly the entries full and panel');
  for (const v of ['full', 'panel'] as const) {
    const extra = Object.keys(g?.[v] ?? {}).filter((k) => !['depth', 'hiddenTypes', 'sizeByLinks'].includes(k));
    assert.deepEqual(extra, [], `(1) ${v}: only depth, hiddenTypes, sizeByLinks`);
  }
  assert.equal((await core.files())['.tegg/vault.yml'], vaultYml, '(2) .tegg/vault.yml is unchanged');
  assert.equal((await core.files())[GRAPH_YML], undefined, '(2) no .tegg/graph.yml');
  assert.equal(await core.writes(), 0, '(2) no vault write');
  void lessBtn; void moreBtn; void seen; void ({} as GraphState);
});
