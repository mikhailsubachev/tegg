// Slice GP, L1: the catalog, the command registry, the phone's command list and the theme tokens of graph polish
// (docs/acceptance/graph.md part five R255, R256; docs/contracts/v1-graph.md §20.5, §20.8, §20.10): NFR-OTH-02 AC-35
// (R256's new keys with their texts and plurals, the Czech test catalog, none of the removed keys, the phone's kept
// keys), FR-UX-03 AC-68 (1)…(3) and FR-GRP-02 AC-45 (3) (no `graph.preset.*` id, no `preset` title; `Graph: Depth 1…3`
// on the route and with the panel on Graph, `Graph: Recenter` on the route only; the phone's list without
// `graph.preset.apply`, `phone.graph.preset` and `phone.graph.preset:<n>`), FR-UX-05 AC-37 (L1 tokens: the pill's
// `--muted` on `--hover` readable in both themes, and GP's rules draw from the named tokens).
// Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
//
// Red-test reading (RT): FR-UX-05 AC-37's "L1 tokens" is read as (a) the token pairs GP's parts use keep their
// contrast and (b) a stylesheet under app/ui/src has rules for `[data-graph-filter-count]` (`--muted`, `--hover`), for
// the open `Filters` button (`aria-expanded`, `--link`) and for a disabled stepper button (`aria-disabled`, `--faint`),
// selected by the attributes the contract names (§20.2.1); the computed colours are checked in L5.
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

type Mod = Record<string, any>;
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
async function mods() {
  const reg = await load('../ui/src/shell/registry.ts');
  const cat = await load('../ui/src/i18n/catalog.ts');
  const cmd = await load('../ui/src/shell/commands.ts');
  assert.ok(reg && cat && cmd, 'registry, catalog and commands modules load');
  return { reg: reg!, cat: cat!, cmd: cmd! };
}
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  cat?.setCatalog?.(cat.en, 'en');
  if (hadWindow) g.window = savedWindow; else delete g.window;
});
const SRC = resolve(import.meta.dirname, '../ui/src');

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-35 (L1)

const NEW: [string, Record<string, string | number>, string][] = [
  ['graph.panel.lessDepth', {}, 'Less depth'], ['graph.panel.moreDepth', {}, 'More depth'], ['graph.panel.depthValue', { depth: 2 }, 'Depth 2'],
  ['graph.panel.typesHidden', { count: 1 }, '1 type hidden'], ['graph.panel.typesHidden', { count: 2 }, '2 types hidden'], ['graph.panel.typesHidden', { count: 12 }, '12 types hidden'],
];
const REMOVED_EXACT = [
  'cmd.graph.applyPreset', 'cmd.graph.savePreset', 'cmd.graph.updatePreset', 'cmd.graph.revertPreset', 'cmd.graph.renamePreset', 'cmd.graph.deletePreset',
  'graph.panel.trigger', 'graph.panel.triggerHidden', 'graph.preview.empty', 'graph.preview.emptyNote', 'graph.preview.emptyHover', 'graph.preview.emptyHoverNote',
  'graph.preview.emptyOff', 'graph.preview.emptyOffNote', 'cmd.phone.graph.preset',
];
const KEPT: [string, string][] = [
  ['graph.depth', 'Depth'], ['graph.filtersButton', 'Filters'], ['graph.panel.filtersNote', 'Remembered for the panel; the full view keeps its own.'],
  ['graph.sizeByLinks', 'Size nodes by links'], ['graph.centerHere', 'Center graph here'], ['graph.panel.filters', 'Depth and filters'], ['graph.preview.label', 'Preview'],
];

test('nfr_oth_02_ac35_gp_strings', async () => {
  const { cat } = await mods();
  const en = cat.en as Record<string, unknown>;
  const bad: string[] = [];
  for (const [key, vars, want] of NEW) {
    if (!(key in en)) { bad.push(`${key}: missing`); continue; }
    const got = cat.t(key, vars);
    if (got !== want) bad.push(`${key} ${JSON.stringify(vars)}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  assert.deepEqual(bad, [], 'R256\'s new keys with their English texts (plural forms per D-133)');
  assert.deepEqual(REMOVED_EXACT.filter((k) => k in en), [], 'none of R256\'s removed keys');
  assert.deepEqual(Object.keys(en).filter((k) => k.startsWith('graph.preset.') || /^cmd\.graph\.\w*Preset$/.test(k)), [], 'no graph.preset.* key, no cmd.graph.*Preset key');
  const kept = KEPT.filter(([k, v]) => !(k in en) || cat.t(k, {}) !== v).map(([k]) => k);
  assert.deepEqual(kept, [], 'the reused keys and the phone\'s kept `graph.panel.filters`, `graph.preview.label` keep their texts');
  assert.deepEqual(Object.entries(en).filter(([k, v]) => k.startsWith('graph.') && /\bpreset/i.test(JSON.stringify(v))).map(([k]) => k), [], 'no graph text mentions a preset');

  // The Czech test catalog: graph.panel.typesHidden through Intl.PluralRules for 1, 3 and 5.
  cat.setCatalog({
    ...en,
    'graph.panel.typesHidden': { one: '{count} typ skrytý', few: '{count} typy skryté', other: '{count} typů skrytých' },
  }, 'cs');
  assert.deepEqual([1, 3, 5].map((n) => cat.t('graph.panel.typesHidden', { count: n })), ['1 typ skrytý', '3 typy skryté', '5 typů skrytých'],
    'graph.panel.typesHidden: one, few, other in the Czech test catalog');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-68 (1)…(3), FR-GRP-02 AC-45 (3) (L1)

const VAULT = { name: 'Graf', path: '/tmp/Graf', placeholders: 0 };
const GRAPH = { id: 'graph/<path>', param: 'Pages/Plán čtvrtletí.md', path: 'Pages/Plán čtvrtletí.md' };
const NOTE = { id: 'note/<path>', param: 'Pages/Plán čtvrtletí.md', path: 'Pages/Plán čtvrtletí.md', type: 'page' };
const panelActions = { graphStatus: () => ({ state: 'ready' }), graphCommand: () => {} };
const ctx = (route: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ vault: VAULT, types: [], counts: { page: 10 }, route, actions: panelActions, ...extra });

test('fr_ux_03_ac68_graph_commands_after_gp', async () => {
  const { reg, cat, cmd } = await mods();
  const all = JSON.stringify(reg.COMMAND_IDS ?? reg.COMMANDS ?? '') + JSON.stringify(reg.SHORTCUTS ?? []);
  assert.ok(!/graph\.preset\./.test(all), '(1) the registry has no graph.preset.* id');
  const title = (c: any) => String(cat.t(c.title, c.vars ?? {}));
  const onRoute = cmd.commands(ctx(GRAPH)) as any[];
  const onPanel = cmd.commands(ctx(NOTE, { panel: { open: true, tab: 'graph' } })) as any[];
  for (const [where, list] of [['graph/<path>', onRoute], ['a note with the panel on Graph', onPanel]] as const) {
    assert.deepEqual(list.filter((c) => /^graph\.preset\./.test(c.id)).map((c) => c.id), [], `(1) ${where}: no graph.preset.* command`);
    assert.deepEqual(list.filter((c) => /preset/i.test(title(c))).map((c) => title(c)), [], `FR-GRP-02 AC-45 (3) ${where}: no title contains "preset"`);
    for (const [id, t] of [['graph.depth1', 'Graph: Depth 1'], ['graph.depth2', 'Graph: Depth 2'], ['graph.depth3', 'Graph: Depth 3']] as const) {
      const c = list.find((x) => x.id === id);
      assert.ok(c && title(c) === t, `(2) ${where}: ${t} is listed`);
    }
  }
  assert.ok(onRoute.some((c) => c.id === 'graph.recenter'), '(3) `Graph: Recenter` on graph/<path>');
  assert.ok(!onPanel.some((c) => c.id === 'graph.recenter'), '(3) `Graph: Recenter` not on a note with the panel on Graph');
  // (2) in the panel a depth command runs the panel's depth (the actions' graph command).
  const ran: string[] = [];
  const d2 = (cmd.commands(ctx(NOTE, { panel: { open: true, tab: 'graph' }, actions: { ...panelActions, graphCommand: (id: string) => ran.push(id) } })) as any[]).find((c) => c.id === 'graph.depth2');
  await d2?.run({ ...ctx(NOTE, { panel: { open: true, tab: 'graph' } }), actions: { ...panelActions, graphCommand: (id: string) => ran.push(id) } } as any);
  assert.deepEqual(ran, ['depth2'], '(2) `Graph: Depth 2` runs the graph command `depth2`');

  // (1) The phone (§20.5): PHONE_GRAPH without graph.preset.apply; no phone.graph.preset, no phone.graph.preset:<n>.
  const pc = await load('../ui/src/phone/commands.ts');
  assert.ok(pc, 'phone/commands.ts loads');
  assert.deepEqual([...(pc!.PHONE_GRAPH as string[])], ['graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter'], 'PHONE_GRAPH is the depth and Recenter commands only');
  g.window = {
    __TEGG_PLATFORM__: 'android', innerWidth: 412,
    __TAURI_INTERNALS__: { invoke: async () => null, transformCallback: () => 0 },
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const actions = new Proxy({}, { get: (_t, name) => (name === 'phoneGraphStatus' ? () => ({ types: [] }) : () => undefined) });
  const phoneList = cmd.commands({ vault: { ...VAULT, path: '/storage/emulated/0/Documents/Graf' }, types: [], counts: { page: 9 }, actions, route: { id: 'graph', param: GRAPH.path, path: GRAPH.path } }) as any[];
  const presetIds = phoneList.map((c) => String(c.id)).filter((id) => /preset/i.test(id));
  assert.deepEqual(presetIds, [], 'the phone\'s graph page lists no graph.preset.*, phone.graph.preset or phone.graph.preset:<n> (AF-1)');
  assert.ok(phoneList.some((c) => c.id === 'graph.depth2') && phoneList.some((c) => c.id === 'graph.recenter'), 'the phone keeps Graph: Depth and Recenter');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-37 (L1 tokens)

function css(dir: string): { file: string; sel: string; body: string }[] {
  if (!existsSync(dir)) return [];
  const out: { file: string; sel: string; body: string }[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { out.push(...css(p)); continue; }
    if (!name.endsWith('.css')) continue;
    const text = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push({ file: name, sel: m[1].trim(), body: m[2] });
  }
  return out;
}

test('fr_ux_05_ac37_gp_in_both_themes', async () => {
  const tk = await load('../ui/src/theme/tokens.ts');
  const ct = await load('../ui/src/theme/contrast.ts');
  assert.ok(tk && ct, 'theme tokens and contrast load');
  for (const [name, t] of [['light', tk!.light as Record<string, string>], ['dark', tk!.dark as Record<string, string>]] as const) {
    const missing = ['faint', 'muted', 'hover', 'link', 'pop', 'border', 'text'].filter((k) => !t[k]);
    assert.deepEqual(missing, [], `${name}: the tokens GP's parts use exist`);
    const pairs: [string, string, number][] = [['muted', 'hover', 4.5], ['text', 'pop', 4.5], ['muted', 'pop', 4.5]];
    const ratio = (f: string, b: string): number => Number(ct!.ratio(t[f], t[b]));
    const low: string[] = pairs.filter(([f, b, min]) => ratio(f, b) < min).map(([f, b, min]) => `${f} on ${b}: ${ratio(f, b).toFixed(2)} < ${min}`);
    assert.deepEqual(low, [], `${name}: the pill (--muted on --hover) and the popover's text (--pop) are readable`);
  }
  const rules = css(SRC);
  const uses = (selRe: RegExp, ...vars: string[]) => rules.filter((r) => selRe.test(r.sel)).some((r) => vars.every((v) => r.body.includes(`var(--${v})`)))
    || vars.every((v) => rules.filter((r) => selRe.test(r.sel)).some((r) => r.body.includes(`var(--${v})`)));
  const missing: string[] = [];
  if (!uses(/data-graph-filter-count/, 'muted', 'hover')) missing.push('[data-graph-filter-count]: --muted on --hover');
  if (!uses(/(data-graph-filters-button|graph\.filters).*aria-expanded|aria-expanded.*(data-graph-filters-button|graph\.filters)/, 'link')) missing.push('the open Filters button: --link border');
  if (!uses(/data-graph-stepper.*aria-disabled|aria-disabled.*data-graph-stepper/, 'faint')) missing.push('a disabled stepper button: --faint');
  assert.deepEqual(missing, [], 'GP\'s rules draw from the tokens of board GraphPanel A, B (§20.2.1)');
});
