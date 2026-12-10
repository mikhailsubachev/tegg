// Slice G3, L1: the strings and the palette commands of presets, keyboard and List (docs/acceptance/graph.md R123,
// R124; NFR-OTH-02 AC-14, FR-UX-03 AC-28; app-shell R4; docs/contracts/v1-graph.md §16.3): every R124 key with its
// English text and plural forms (D-133; the Czech test catalog for 1, 3 and 5), and R123's commands in the registry
// with their ids, titles, section, `needsVault`, no shortcut, listed only on `graph/<path>`. Written from the ACs and
// the contract only (D-61). Modules load inside the tests (TS-I1). Slice GR-1 (R246, v1-graph §19.11): the List's keys
// and `Show as list` / `Show as graph` are gone; the save note and the canvas description have R246's texts.
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
async function load(path: string): Promise<Mod | null> {
  try {
    return (await import(/* @vite-ignore */ path)) as Mod;
  } catch {
    return null;
  }
}
async function mods() {
  const reg = await load('../ui/src/shell/registry.ts');
  const cat = await load('../ui/src/i18n/catalog.ts');
  const cmd = await load('../ui/src/shell/commands.ts');
  assert.ok(reg && cat && cmd, 'registry, catalog and commands modules load');
  return { reg: reg!, cat: cat!, cmd: cmd! };
}
afterEach(async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  cat?.setCatalog?.(cat.en, 'en');
});

/** R124: key → English text (variables in braces). `graph.connectionsCount` is checked with numbers below. */
// Slice GP (R256; D-2913, D-2915; AC-Test-Change approved by the owner): the preset keys, `cmd.graph.*Preset` and the
// empty-column keys are removed; the rest of R124 stays.
const R124: [string, string][] = [
  
  
  
  
  
  
  ['graph.a11y.node', '{connections}. {relation}. {position}.'], ['graph.a11y.centre', '{connections}. Centre of the graph. {position}.'],
  ['graph.a11y.position', '{index} of {total}'], ['graph.canvas.help', 'Use the arrow keys to move between nodes.'],
  ['graph.hint.hover', 'Hover to preview · click to open'], ['graph.hint.off', 'Click to open'], 
  
  
];
const fill = (text: string, vars: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]));

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-14

test('nfr_oth_02_ac14_g3_strings_in_the_catalog', async () => {
  const { cat } = await mods();
  const en = cat.en as Record<string, unknown>;
  const bad: string[] = [];
  for (const [key, text] of R124) {
    if (!(key in en)) { bad.push(`${key}: missing`); continue; }
    const vars: Record<string, string | number> = {};
    for (const m of text.matchAll(/\{(\w+)\}/g)) vars[m[1]] = ['line', 'index', 'total'].includes(m[1]) ? 7 : `«${m[1]}»`;
    const got = cat.t(key, vars);
    if (got !== fill(text, vars)) bad.push(`${key}: want ${JSON.stringify(fill(text, vars))}, got ${JSON.stringify(got)}`);
  }
  for (const [n, want] of [[1, '1 connection'], [3, '3 connections'], [5, '5 connections']] as const) {
    const got = 'graph.connectionsCount' in en ? cat.t('graph.connectionsCount', { count: n }) : 'missing';
    if (got !== want) bad.push(`graph.connectionsCount ${n}: want ${want}, got ${got}`);
  }
  assert.deepEqual(bad, [], 'every R124 key with its English text (plural forms per D-133)');
  const glued: string[] = [];
  for (const [key, text] of R124) {
    const v = en[key];
    if (key !== 'graph.preset.err.long' && typeof v === 'string' && /\d/.test(v.replace(/\{\w+\}/g, ''))) glued.push(`${key}: a number in the text (${text})`);
  }
  assert.deepEqual(glued, [], 'numbers come only through variables (D-133), `100 characters` aside');
});

test('nfr_oth_02_ac14_g3_strings_in_the_catalog_czech_plurals', async () => {
  const { cat } = await mods();
  const en = cat.en as Record<string, unknown>;
  assert.ok('graph.connectionsCount' in en, 'catalog key graph.connectionsCount');
  cat.setCatalog({ ...en, 'graph.connectionsCount': { one: '{count} spojení', few: '{count} spojení', other: '{count} spojení' } }, 'cs');
  assert.deepEqual([1, 3, 5].map((n) => cat.t('graph.connectionsCount', { count: n })), ['1 spojení', '3 spojení', '5 spojení'], 'Intl.PluralRules forms for 1, 3, 5');
  cat.setCatalog({ ...en, 'graph.connectionsCount': { one: '{count} vazba', few: '{count} vazby', other: '{count} vazeb' } }, 'cs');
  assert.deepEqual([1, 3, 5].map((n) => cat.t('graph.connectionsCount', { count: n })), ['1 vazba', '3 vazby', '5 vazeb'], 'one, few, other');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-28 (registry)

const VAULT = { name: 'Graf', path: '/tmp/Graf', placeholders: 0 };
const ctx = (route: Record<string, unknown> | null) => ({ vault: VAULT, types: [], counts: { page: 10 }, ...(route ? { route } : {}) });
const NOTE = { id: 'note/<path>', param: 'Pages/Plán čtvrtletí.md', path: 'Pages/Plán čtvrtletí.md', type: 'page' };
const GRAPH = { id: 'graph/<path>', param: 'Pages/Plán čtvrtletí.md', path: 'Pages/Plán čtvrtletí.md' };
const R123: [string, string][] = [
  ['graph.preset.apply', 'Graph: Apply preset…'], ['graph.preset.save', 'Graph: Save as new preset…'], ['graph.preset.update', 'Graph: Update preset'],
  ['graph.preset.revert', 'Graph: Revert preset'], ['graph.preset.rename', 'Graph: Rename preset…'], ['graph.preset.delete', 'Graph: Delete preset…'],
];
const VIEWS: [string, string][] = [['graph.view.list', 'Graph: Show as list'], ['graph.view.graph', 'Graph: Show as graph']];

test('fr_ux_03_ac28_graph_preset_and_view_commands', async () => {
  const { reg, cat, cmd } = await mods();
  const onGraph = cmd.commands(ctx(GRAPH)) as any[];
  // Slice GP (FR-UX-03 AC-28 changed, R255; D-2913; AC-Test-Change approved by the owner): R123's preset commands go.
  assert.deepEqual(R123.filter(([id]) => onGraph.some((x) => x.id === id)).map(([id]) => id), [], 'no graph.preset.* command on graph/<path>');
  void cat;
  // Slice GR-1 (FR-UX-03 AC-64): neither view command is listed.
  assert.deepEqual(VIEWS.filter(([id]) => onGraph.some((x) => x.id === id)), [], 'no Show as list / Show as graph (R246)');
  const onNote = cmd.commands(ctx(NOTE)) as any[];
  for (const [id] of [...R123, ...VIEWS]) assert.ok(!onNote.some((x) => x.id === id), `${id} isn't listed on a note`);
  const sc = reg.SHORTCUTS as { keys: string; command: string }[];
  assert.deepEqual(sc.filter((s) => [...R123, ...VIEWS].some(([id]) => id === s.command)), [], 'none of R123 has a shortcut (FR-UX-03 AC-7)');
});
