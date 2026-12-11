// Slice AND-6, L1 and L0 (Vitest, Node): docs/acceptance/android-note-tabs.md
// - FR-UX-04 AC-15, AC-18 (L1): `noteTabsFor(route, hasFile)`, `NOTE_TABS` (contract §2, §3.1, §3.2);
// - FR-UX-04 AC-16 (L1): the selected tab's fit rule `selectedNameFits` over measured widths (§3.3, D-3049);
// - FR-EDT-07 AC-30 (L1 for the catalog): `phone.moreProperties` is gone (§10);
// - FR-EDT-11 AC-21 (L1 for the rows): `outlinePageRows(outlineHeadings(…))` over the outline fixture (§3.5, D-3056);
// - FR-LNK-01 AC-28 (L1 for the badge text): `badgeText` (§3.4, D-3060);
// - FR-GRP-01 AC-81 (L1 for the layout comparison): the Graph tab's module exists and the shared layout is a pure,
//   deterministic function of the result and the tab canvas's size (the comparison with the page is L5p,
//   app/webkit/phone_tabs_graph.ac.test.ts; no position or ring shape is fixed here, the layout is changing elsewhere);
// - FR-UX-03 AC-70 (L1 for the phone command list): `NOTE_TAB_COMMANDS`, `noteTabCommandsOffered`, no `phone.graph`
//   (§3.6, §8);
// - AR-03 AC-19 (L1): `index_related` leaves `ANDROID_EXCLUDED`, the last note's client calls are gone (§9);
// - FR-UX-05 AC-38 (L1 tokens): the tab rules in `phone.css` draw colours from tokens only;
// - NFR-OTH-02 AC-36 (L0, L1): RA34's / §10's keys and texts, the removed keys, pseudo-locale forms, Czech plurals of the
//   Links description, no literal in `app/ui/src/phone/`.
// Contract docs/contracts/android-note-tabs.md. Written from the ACs and the contract only (D-61). Modules load inside
// the tests, so a missing module or export is an AssertionError (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { graphFiles } from './graph-data';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
async function must(path: string, names: string[], what: string): Promise<Mod> {
  const m = await load(path);
  assert.ok(m, `${what} loads (contract §1)`);
  for (const n of names) assert.ok(m![n] !== undefined, `${what} exports ${n}`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const REPO = resolve(import.meta.dirname, '../..');
const SRC = resolve(import.meta.dirname, '../ui/src');
const NOTE_TABS = 'app/ui/src/phone/noteTabs.ts';
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(() => { if (hadWindow) g.window = savedWindow; else delete g.window; });
const nfc = (s: string) => s.normalize('NFC');

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-15 (L1)

test('fr_ux_04_ac15_five_note_tabs_in_the_app_bar', async () => {
  const nt = await must('../ui/src/phone/noteTabs.ts', ['noteTabsFor', 'NOTE_TABS', 'TAB_TARGET', 'NAME_PAD'], NOTE_TABS);
  assert.deepEqual([...nt.NOTE_TABS], ['note', 'properties', 'outline', 'links', 'graph'], 'NOTE_TABS: Note, Properties, Outline, Links, Graph in this order (RA31)');
  assert.equal(nt.TAB_TARGET, 48, 'TAB_TARGET is 48 px (FR-UX-04 AC-5)');
  assert.equal(nt.NAME_PAD, 12, 'NAME_PAD is 12 px');
  const on = (route: string, hasFile: boolean) => call(`noteTabsFor(${route}, ${hasFile})`, () => nt.noteTabsFor(nfc(route), hasFile));
  assert.equal(on('note/Pages/Cíl.md', true), true, 'Cíl (a note with a file) has tabs');
  assert.equal(on('note/Pages/Osamělá.md', true), true, 'Osamělá has tabs');
  assert.equal(on('note/Pages/Cíl.md', false), false, 'a note route without a file has none');
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-16 (L1)

test('fr_ux_04_ac16_tab_targets_and_the_name_fit_rule', async () => {
  const nt = await must('../ui/src/phone/noteTabs.ts', ['selectedNameFits', 'TAB_TARGET', 'NAME_PAD'], NOTE_TABS);
  const fits = (a: number, w: number) => call(`selectedNameFits(${a}, ${w})`, () => nt.selectedNameFits(a, w));
  // §3.3: 4 × 48 + 48 + name + 12 ≤ available
  assert.equal(fits(252 + 40, 40), true, 'exactly enough room: the name fits (≤)');
  assert.equal(fits(252 + 40 - 0.5, 40), false, 'half a pixel short: it doesn\'t');
  // 360 px with Back and More actions (48 px each): 264 px left, so only a name ≤ 12 px would fit
  assert.equal(fits(264, 12), true, '360 px: a 12 px name fits');
  assert.equal(fits(264, 26), false, '360 px: `Note` (≈ 26 px) doesn\'t fit');
  // 412 px: 316 px left, a name ≤ 64 px fits (Note, Links, Graph yes; Properties no)
  assert.equal(fits(316, 30), true, '412 px: a 30 px name fits');
  assert.equal(fits(316, 64), true, '412 px: a 64 px name fits');
  assert.equal(fits(316, 70), false, '412 px: a 70 px name (Properties) doesn\'t');
  // landscape 915 px: 819 px left, every name fits
  assert.equal(fits(819, 120), true, '915 px: a 120 px name fits');
  // without Back the tablist is wider
  assert.equal(fits(316 + 48, 70), true, '412 px without Back (364 px): the 70 px name fits');
  assert.equal(fits(0, 0), false, 'no room: never');
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-18 (L1)

test('fr_ux_04_ac18_tabs_only_on_notes', async () => {
  const nt = await must('../ui/src/phone/noteTabs.ts', ['noteTabsFor'], NOTE_TABS);
  const on = (route: string, hasFile: boolean) => call(`noteTabsFor(${route}, ${hasFile})`, () => nt.noteTabsFor(nfc(route), hasFile));
  const yes: [string, boolean][] = [
    ['note/Pages/Cíl.md', true], ['note/Pages/Osamělá.md', true], ['daily/2026-10-07', true], ['note/Images/Graf výdajů.md', true],
    ['note/PDFs/Smlouva.md', true], ['note/Pages/Chyba uvozovky.md', true], ['note/Pages/Poznámka.md', true],
    ['note/_templates/Page/Šablona.md', true], ['note/.trash/Pages/Smazaná.md', true], ['note/Pages/Výlet.md', true],
  ];
  for (const [r, f] of yes) assert.equal(on(r, f), true, `${r} with a file: tabs (§2)`);
  const no: [string, boolean][] = [
    ['inbox', false], ['today', false], ['daily/2026-11-13', false], ['type/page', false], ['queries', false], ['query/Rozečtené', false], ['tags', false],
    ['tag/účty', false], ['tag/účty', true], ['search', false], ['conflicts', false], ['settings', false], ['settings/appearance', false],
    ['graph/Pages/Plán čtvrtletí.md', false], ['graph/Pages/Plán čtvrtletí.md', true], ['new/page', false], ['new/page', true], ['graph', false],
    ['type/page', true], ['inbox', true], ['search', true], ['query/Rozečtené', true], ['note/Pages/Výlet.md', false], ['daily/2026-11-13', false],
  ];
  for (const [r, f] of no) assert.equal(on(r, f), false, `${r} (hasFile ${f}): no tabs (§2, D-3048, AP-2449)`);
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-30 (L1)

test('fr_edt_07_ac30_note_tab_shows_only_the_type_chip', async () => {
  const cat = await must('../ui/src/i18n/catalog.ts', ['en'], 'the catalog');
  const en = cat.en as Record<string, unknown>;
  assert.equal(en['phone.moreProperties'], undefined, 'the catalog has no phone.moreProperties (D-3043)');
  assert.equal(en['phone.properties'], 'Properties', 'phone.properties stays (the Properties tab\'s name)');
  assert.equal(en['phone.properties.list'], 'Properties', 'phone.properties.list is the Properties list\'s name (§10)');
  // §1: NotePage drops PhoneProperties and PropertiesStrip loses PhonePropertiesView (the file PhoneProperties.tsx may
  // stay for AND-3's editors, which the Properties tab reuses).
  const page = existsSync(join(SRC, 'pages/NotePage.tsx')) ? readFileSync(join(SRC, 'pages/NotePage.tsx'), 'utf8') : '';
  assert.ok(page.length > 0, 'app/ui/src/pages/NotePage.tsx exists');
  assert.ok(!/\bPhoneProperties\b/.test(page), 'NotePage no longer renders PhoneProperties (§1, §5.1)');
  const strip = existsSync(join(SRC, 'read/PropertiesStrip.tsx')) ? readFileSync(join(SRC, 'read/PropertiesStrip.tsx'), 'utf8') : '';
  assert.ok(!/\bPhonePropertiesView\b/.test(strip), 'PropertiesStrip no longer has PhonePropertiesView (§1)');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-21 (L1)

const OUTLINE = resolve(REPO, 'tests/fixtures/vaults/outline/Pages');
/** README "Expected outlines" as [text, depth] (depth 1 = a top row). */
const PLAN_ROWS: [string, number][] = [
  ['Cíle', 1], ['Co od toho chceme', 2], ['Kdo jede', 2], ['Program', 1], ['Den 1', 2], ['Ráno: strategie', 3], ['Odpoledne: plán', 3], ['Den 2', 2],
  ['Logistika', 1], ['Cesta', 2], ['Rozpočet', 2],
];
const OKRAJE_ROWS: [string, number][] = [
  ['Nadpis podtržený', 1], ['Podnadpis podtržený', 2], ['Tučný začátek, odkaz a kód', 2], ['Oddíl s blokem', 2], ['Nadpis v calloutu', 2], ['Skrytý nadpis', 3],
  ['Nadpis v citaci', 2], ['Nadpis v seznamu', 2], ['Poznámky', 2], ['Poznámky', 3], ['Poznámky', 2],
];

test('fr_edt_11_ac21_outline_tab_lists_every_heading', async () => {
  const nt = await must('../ui/src/phone/noteTabs.ts', ['outlinePageRows'], NOTE_TABS);
  const doc = await must('@tegg/doc', ['outlineHeadings'], '@tegg/doc');
  const om = await must('../ui/src/outline/model.ts', ['INDENT'], 'outline/model.ts');
  assert.equal(om.INDENT, 14, 'INDENT is 14 px (R170)');
  const rowsOf = (file: string) => {
    const text = readFileSync(join(OUTLINE, file), 'utf8');
    const hs = doc.outlineHeadings(text);
    return call(`outlinePageRows(${file})`, () => nt.outlinePageRows(hs) as { index: number; depth: number; text: string }[]);
  };
  const plan = rowsOf('Plán offsitu 2026.md');
  assert.deepEqual(plan.map((r) => [nfc(r.text), r.depth + 1]), PLAN_ROWS.map(([t, d]) => [nfc(t), d]), 'Plán: the README\'s 11 rows in order, depth 0 for a top node (§3.5)');
  assert.deepEqual(plan.map((r) => r.index), plan.map((_, i) => i), 'Plán: one row per heading, index = the heading\'s index');
  const okraje = rowsOf('Okraje.md');
  assert.deepEqual(okraje.map((r) => [nfc(r.text), r.depth + 1]), OKRAJE_ROWS.map(([t, d]) => [nfc(t), d]), 'Okraje: exactly its 11 rows (a folded callout\'s heading included), none of the "Not listed" lines');
  const cten = rowsOf('Čtenářské poznámky.md');
  assert.equal(cten.length, 51, 'Čtenářské: all 51 rows, no folding');
  assert.deepEqual(rowsOf('Bez nadpisů.md'), [], 'Bez nadpisů: no rows');
  assert.deepEqual(call('outlinePageRows([])', () => nt.outlinePageRows([])), [], 'no headings: no rows');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-01 AC-28 (L1)

test('fr_lnk_01_ac28_links_badge_counts_backlinks', async () => {
  const nt = await must('../ui/src/phone/noteTabs.ts', ['badgeText'], NOTE_TABS);
  const cat = await must('../ui/src/i18n/catalog.ts', ['en'], 'the catalog');
  assert.equal((cat.en as Record<string, unknown>)['phone.badge.overflow'], '{count}+', 'phone.badge.overflow is `{count}+`');
  const b = (n: number, l = 'en-US') => call(`badgeText(${n}, ${l})`, () => nt.badgeText(n, l));
  assert.equal(b(0), null, '0: no badge');
  assert.equal(b(-3), null, 'a negative count: no badge');
  assert.equal(b(1), '1', '1');
  assert.equal(b(9), '9', '9 (Cíl)');
  assert.equal(b(10), '10', '10');
  assert.equal(b(99), '99', '99 is shown whole');
  assert.equal(b(100), '99+', '100: 99+ (AP-2450)');
  assert.equal(b(1250), '99+', '1,250: 99+');
  assert.equal(b(1250, 'cs'), '99+', 'cs: 99+');
  assert.equal(b(42, 'cs'), '42', 'cs: 42');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-81 (L1)

const REQ = (centre: string, depth: 1 | 2) => ({ centre, depth, hiddenTypes: [], cap: 60, showAll: false });

test('fr_grp_01_ac81_graph_tab_fills_the_page', async () => {
  assert.ok(existsSync(join(SRC, 'phone/GraphTab.tsx')), 'app/ui/src/phone/GraphTab.tsx exists (contract §1, §5.5)');
  const fg = await must('../ui/test/fake-graph.ts', ['graphNeighbourhood'], 'the fake core\'s reference walk');
  const gm = await must('../ui/src/graph/graphModel.ts', ['buildModel'], 'graph/graphModel.ts');
  const lay = await must('../ui/src/graph/layout.ts', ['layout'], 'graph/layout.ts');
  const files = graphFiles();
  const res = call('graphNeighbourhood Plán d1', () => fg.graphNeighbourhood(files, REQ('Pages/Plán čtvrtletí.md', 1)));
  assert.equal(res.nodes.length, 10, 'Plán čtvrtletí at depth 1 has 10 nodes');
  // the tab's canvas sizes at 412 × 915 and 360 × 800 lie between the control row and the bottom bar: the layout is
  // a function of (result, size) only, so the page can be compared with a call in Node (L5p)
  for (const size of [{ width: 412, height: 560 }, { width: 360, height: 450 }]) {
    const a = call('layout', () => lay.layout(gm.buildModel(res, { sizeByLinks: true, scale: 'full' }), size) as Map<string, Pt>);
    const b = call('layout', () => lay.layout(gm.buildModel(res, { sizeByLinks: true, scale: 'full' }), size) as Map<string, Pt>);
    assert.equal(a.size, 10, `${size.width} × ${size.height}: every node has a position`);
    assert.deepEqual([...b.entries()], [...a.entries()], `${size.width} × ${size.height}: the layout is deterministic`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-70 (L1)

const TAB_COMMANDS = ['phone.tab.note', 'phone.tab.properties', 'phone.tab.outline', 'phone.tab.links', 'phone.tab.graph', 'phone.links.backlinks', 'phone.links.related', 'phone.graph.fullScreen'];
const VAULT = { name: 'Odkazy', path: '/storage/emulated/0/Documents/Odkazy', placeholders: 0 };
const TYPES = [
  ['page', 'Page', 'Pages', true], ['task', 'Task', 'Tasks', true], ['quick-note', 'Quick Note', 'Quick Notes', true], ['daily-note', 'Daily Note', 'Daily Notes', true],
  ['tag', 'Tag', 'Tags', true], ['image', 'Image', 'Images', true], ['pdf', 'PDF', 'PDFs', true],
].map(([key, name, plural, system]) => ({ key, name, plural, folder: plural, icon: 'file-text', color: 'gray', system, invalid: false }));

test('fr_ux_03_ac70_tab_controls_are_commands', async () => {
  const nt = await must('../ui/src/phone/noteTabs.ts', ['NOTE_TAB_COMMANDS', 'noteTabCommandsOffered'], NOTE_TABS);
  assert.deepEqual([...nt.NOTE_TAB_COMMANDS], TAB_COMMANDS, 'NOTE_TAB_COMMANDS lists §8.1\'s ids in order');
  const offered = (r: string, f: boolean) => [...call(`noteTabCommandsOffered(${r})`, () => nt.noteTabCommandsOffered(nfc(r), f) as string[])];
  assert.deepEqual(offered('note/Pages/Cíl.md', true), TAB_COMMANDS, 'on a note with a file: all eight');
  assert.deepEqual(offered('daily/2026-10-07', true), TAB_COMMANDS, 'on a Daily Note with a file: all eight');
  for (const [r, f] of [['inbox', false], ['search', false], ['daily/2026-11-13', false], ['tag/účty', true], ['graph/Pages/Plán čtvrtletí.md', true], ['new/page', false], ['type/page', false]] as const) {
    assert.deepEqual(offered(r, f), [], `${r}: none (not offered on routes without tabs)`);
  }
  const pc = await must('../ui/src/phone/commands.ts', ['PHONE_FRAME_COMMANDS', 'phoneHidden'], 'app/ui/src/phone/commands.ts');
  assert.ok(!(pc.PHONE_FRAME_COMMANDS as string[]).includes('phone.graph'), 'PHONE_FRAME_COMMANDS no longer contains phone.graph (§3.6, D-3041)');
  for (const id of [...TAB_COMMANDS, 'related.toggleLinked', 'graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter']) {
    assert.equal(pc.phoneHidden(id), false, `phoneHidden(${id}) is false (§8.1: phoneHidden false)`);
  }
  // commands(ctx) on Android: phone.graph never; the tab commands on a note, not on inbox
  g.window = {
    __TEGG_PLATFORM__: 'android', innerWidth: 412,
    __TAURI_INTERNALS__: { invoke: async () => null, transformCallback: () => 0 },
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const cmd = await must('../ui/src/shell/commands.ts', ['commands'], 'shell/commands.ts');
  const rt = await must('../ui/src/shell/routes.ts', ['parseRoute'], 'shell/routes.ts');
  const actions = new Proxy({}, { get: () => () => undefined });
  const ids = (route: string, path: string | null) => {
    const r = rt.parseRoute(nfc(route));
    assert.ok(r, `setup: parseRoute(${route})`);
    return new Set((call(`commands(${route})`, () => cmd.commands({ vault: VAULT, types: TYPES, counts: { page: 9 }, actions, route: { ...r, ...(path ? { path: nfc(path), type: 'page' } : {}) } })) as { id: string }[]).map((c) => c.id));
  };
  const onNote = ids('note/Pages/Cíl.md', 'Pages/Cíl.md');
  assert.deepEqual(TAB_COMMANDS.filter((c) => !onNote.has(c)), [], 'note/Pages/Cíl.md lists the eight tab commands');
  assert.ok(!onNote.has('phone.graph'), 'note/Pages/Cíl.md: phone.graph is not registered');
  for (const r of ['inbox', 'search', 'tag/účty', 'graph/Pages/Plán čtvrtletí.md']) {
    const here = ids(r, r.startsWith('graph/') ? 'Pages/Plán čtvrtletí.md' : null);
    assert.ok(!here.has('phone.graph'), `${r}: phone.graph is not registered`);
    assert.deepEqual(TAB_COMMANDS.filter((c) => here.has(c)), [], `${r}: no phone.tab.* or phone.links.* command`);
  }
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-19 (L1)

test('ar_03_ac19_related_on_android_and_no_last_note', async () => {
  const a = await must('../ui/src/ipc/android.ts', ['ANDROID_EXCLUDED'], 'app/ui/src/ipc/android.ts');
  const ex = a.ANDROID_EXCLUDED as string[];
  assert.ok(!ex.includes('index_related'), 'ANDROID_EXCLUDED no longer lists index_related (§9, D-3040)');
  for (const c of ['graph_among', 'trash_delete', 'trash_empty']) assert.ok(ex.includes(c), `ANDROID_EXCLUDED keeps ${c} (group O)`);
  for (const c of ['android_last_note_get', 'android_last_note_set']) assert.ok(!ex.includes(c), `${c} is not in the refusal list (it is in no command set at all)`);
  const calls: string[] = [];
  g.window = {
    __TEGG_PLATFORM__: 'android', innerWidth: 412,
    __TAURI_INTERNALS__: { invoke: async (cmd: string) => { calls.push(cmd); return null; }, transformCallback: () => 0 },
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const c = await must('../ui/src/ipc/client.ts', ['ipc'], 'ipc/client.ts');
  assert.equal(c.ipc.androidLastNoteSet, undefined, 'ipc.androidLastNoteSet is gone (D-3061)');
  assert.equal(c.ipc.androidLastNoteGet, undefined, 'ipc.androidLastNoteGet is gone (D-3061)');
  assert.ok(!existsSync(join(SRC, 'phone/lastNote.ts')), 'app/ui/src/phone/lastNote.ts is removed (§1)');
  const app = existsSync(join(SRC, 'App.tsx')) ? readFileSync(join(SRC, 'App.tsx'), 'utf8') : '';
  assert.ok(!/android_last_note_|androidLastNote/.test(app), 'App.tsx no longer calls android_last_note_*');
  assert.deepEqual(calls.filter((x) => x.startsWith('android_last_note')), [], 'nothing invoked a last-note command');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-38 (L1 tokens)

const COLOUR_PROPS = /^(color|background|background-color|border|border-(top|right|bottom|left)(-color)?|border-color|outline|outline-color|fill|stroke|box-shadow|caret-color|text-decoration-color)$/;

test('fr_ux_05_ac38_tabs_in_both_themes', async () => {
  const tk = await must('../ui/src/theme/tokens.ts', ['light', 'dark'], 'theme/tokens.ts');
  const ct = await must('../ui/src/theme/contrast.ts', ['ratio'], 'theme/contrast.ts');
  const css = existsSync(join(SRC, 'phone/phone.css')) ? readFileSync(join(SRC, 'phone/phone.css'), 'utf8') : '';
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }))
    .filter((r) => /phone-note-tab|phone-tab-badge|phone-properties|note-panel|phone-title-row|data-note-tab|data-note-panel|data-links-tab/.test(r.sel));
  assert.ok(rules.length >= 4, `phone.css has the tab bar's, the badge's, the tab pages' and the Properties rows' rules (§1: ${rules.length})`);
  const raw: string[] = [];
  for (const r of rules) for (const d of r.body.split(';')) {
    const [p, ...vs] = d.split(':');
    const prop = (p ?? '').trim(), val = vs.join(':').trim();
    if (!COLOUR_PROPS.test(prop) || !val) continue;
    if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(white|black|red|green|blue|gray|grey)\b/i.test(val.replace(/var\([^)]*\)/g, ''))) raw.push(`${r.sel} { ${prop}: ${val} }`);
  }
  assert.deepEqual(raw, [], 'the tab rules draw colours from tokens only (FR-UX-05 AC-5)');
  // the selected tab is told apart by more than colour: a background rule on the selected tab
  assert.ok(rules.some((r) => /aria-selected="?true"?|\[data-selected/.test(r.sel) && /background/.test(r.body)), 'the selected tab has a filled background (AP-2439)');
  for (const [name, t] of [['light', tk.light], ['dark', tk.dark]] as const) {
    const pairs: [string, string, number][] = [['text', 'bg', 4.5], ['muted', 'bg', 4.5], ['accent', 'bg', 3]];
    const low = pairs.filter(([f, b, min]) => !(t[f] && t[b]) || ct.ratio(t[f], t[b]) < min).map(([f, b, min]) => `${f} on ${b}: ${t[f] && t[b] ? ct.ratio(t[f], t[b]).toFixed(2) : 'missing'} < ${min}`);
    assert.deepEqual(low, [], `${name}: the tabs' token pairs keep their ratios`);
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-36 (L0, L1)

/** RA34 / §10: key → English text. */
const STRINGS: Record<string, string> = {
  'phone.tabs': 'Note views', 'phone.tab.note': 'Note', 'phone.tab.outline': 'Outline', 'phone.tab.links': 'Links', 'phone.links.backlinks': 'Backlinks',
  'phone.badge.overflow': '{count}+', 'phone.graph.fullScreen': 'Full screen', 'phone.graph.fullScreenName': 'Open graph full screen', 'phone.properties.list': 'Properties',
  'phone.properties': 'Properties', 'phone.graph': 'Graph', 'related.tab': 'Related', 'outline.empty': 'No headings yet', 'phone.title.fixed': 'Rename this note on the Mac.',
};
const REUSED = ['outline.tree', 'backlinks.count', 'backlinks.empty', 'backlinks.emptyHint', 'related.tab'];
const ATTRS = new Set(['aria-label', 'aria-description', 'title', 'placeholder', 'alt', 'label']);
function literals(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const shown = (s: string) => /\p{L}/u.test(s);
  const visit = (n: ts.Node) => {
    if (ts.isJsxText(n) && shown(n.getText().trim())) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.getText().trim()}`);
    if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText()) && n.initializer) {
      const i = n.initializer;
      const lit = ts.isStringLiteral(i) ? i.text : ts.isJsxExpression(i) && i.expression && (ts.isStringLiteral(i.expression) || ts.isNoSubstitutionTemplateLiteral(i.expression)) ? i.expression.text : null;
      if (lit && shown(lit)) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.name.getText()}="${lit}"`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });
}

test('nfr_oth_02_ac36_note_tab_strings', async () => {
  const cat = await must('../ui/src/i18n/catalog.ts', ['en', 'setCatalog', 't', 'pseudo'], 'the catalog');
  const en = cat.en as Record<string, unknown>;
  const wrong = Object.entries(STRINGS).filter(([k, v]) => en[k] !== v).map(([k, v]) => `${k}: ${JSON.stringify(en[k])} ≠ ${JSON.stringify(v)}`);
  assert.deepEqual(wrong, [], 'RA34\'s and §10\'s keys are in the catalog with their English text');
  assert.deepEqual(REUSED.filter((k) => en[k] === undefined), [], 'the reused keys exist');
  for (const k of ['phone.moreProperties', 'phone.graph.empty']) assert.equal(en[k], undefined, `${k} is removed (§10)`);
  // every new key has its pseudo-locale form
  const ps = cat.pseudo(en) as Record<string, unknown>;
  const NEW = ['phone.tabs', 'phone.tab.note', 'phone.tab.outline', 'phone.tab.links', 'phone.links.backlinks', 'phone.graph.fullScreen', 'phone.graph.fullScreenName', 'phone.properties.list'];
  const notWrapped = NEW.filter((k) => typeof ps[k] !== 'string' || !/^⟦[\s\S]*⟧$/.test(String(ps[k])));
  assert.deepEqual(notWrapped, [], 'each new key shows inside ⟦ ⟧ with the pseudo-locale');
  // the Links tab's description is R15's `backlinks.count` with plural forms: three Czech forms for 1, 3, 5
  cat.setCatalog({ ...en, 'backlinks.count': { one: '{count} objekt sem odkazuje', few: '{count} objekty sem odkazují', other: '{count} objektů sem odkazuje' } }, 'cs');
  const forms = [1, 3, 5].map((n) => cat.t('backlinks.count', { count: n }));
  cat.setCatalog(en, 'en');
  assert.deepEqual(forms, ['1 objekt sem odkazuje', '3 objekty sem odkazují', '5 objektů sem odkazuje'], 'the Links description picks three Czech forms');
  assert.equal(cat.t('backlinks.count', { count: 9 }), '9 objects link here', 'English: 9 objects link here');
  // L0: the AND-6 modules exist and no UI literal is in app/ui/src/phone/
  const missing = ['phone/noteTabs.ts', 'phone/NoteTabs.tsx', 'phone/PropertiesTab.tsx', 'phone/OutlineTab.tsx', 'phone/LinksTab.tsx', 'phone/GraphTab.tsx'].filter((f) => !existsSync(join(SRC, f)));
  assert.deepEqual(missing, [], 'the note tabs\' modules exist (contract §1)');
  const found = files(join(SRC, 'phone')).flatMap((f) => literals(f.slice(SRC.length + 1), readFileSync(f, 'utf8')));
  assert.deepEqual(found, [], 'no UI string literal in app/ui/src/phone/ (NFR-OTH-02 AC-1\'s rule)');
});
