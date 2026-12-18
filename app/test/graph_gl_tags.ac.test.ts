// Slice GL, tags as nodes, L1 / L2 (docs/acceptance/graph.md part six, sub-section "Tags as nodes (D-2981…D-2984)":
// R260, FR-GRP-08 AC-8…AC-10, FR-GRP-01 AC-85, FR-LNK-12 AC-26, FR-TAG-05 AC-10; docs/contracts/v1-graph.md §21.12):
// `graph/marks.ts` (`shapeOf`, `markBox`, `markSize`, `collideRadius`, `hoverRing`, `HOVER_RING`, `TAG_COLOURS`,
// `tagColour`, `markPaint`), `graph/labels.ts` (`labelText`, `labelRanks`, `labelPlan`), `graph/graphModel.ts`
// (`buildModel`'s steps for tag nodes), `graph/room.ts` (`footprint` with the tag's label) and `graph/layout.ts`
// (`layoutWithInfo` with the real d3-force: R257 on ring and force graphs with tag nodes; CP-5's label-only update),
// `theme/tokens.ts` and `theme/contrast.ts` (the token check). Inputs: the graph fixture through the fake core's
// `graphNeighbourhood` (app/ui/test/fake-graph.ts), the runtime note Dlouhý štítek (§21.12.9), Tag type edits of the
// copy's `.tegg/types/tag.yml`, and hand-built results. Written from the ACs and the contract only (D-61). Modules load
// inside the tests and a thrown error is an assertion failure (TS-I1).
//
// Canvas sizes and the label measure follow graph_gl_model.ac.test.ts (R259; 0.55 em per UTF-16 unit in Node, D-2938
// BP-21): the full view 900 × 640, the tall panel 372 × 1,250, the panel at 240, 288 and 480 px 212 × 600, 260 × 600
// and 452 × 600, the phone 412 × 915 and 360 × 800 (the full view's options, D-2947). The R257 oracles are restated
// here from the ACs (not taken from the module), as in that file.
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases per property.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import type { GraphEdgeDto, GraphNodeDto, GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, DLOUHY_STITEK, LONG_TAG, PLAN, dlouhyStitekFiles, graphFiles, setTagType } from './graph-data';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type R = { l: number; t: number; r: number; b: number };
type Size = { width: number; height: number };
type F = { w: number; top: number; bottom: number; lw: number; lbelow: number };

async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §21.12)`);
  return m!;
}
function has(m: Mod, names: string[], what: string): Mod {
  for (const n of names) assert.ok(m[n] !== undefined, `${what} exports ${n} (v1-graph §21.12)`);
  return m;
}
/** Runs `f`; a thrown error is an assertion failure naming the call (TS-I1). */
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
function holds(seed: number, run: () => void) {
  try { run(); } catch (e) { assert.fail(`seed = ${seed}: ${(e as Error).message}`); }
}
const gmarks = async (n: string[] = []) => has(await load('../ui/src/graph/marks.ts', 'ui/src/graph/marks.ts'), n, 'graph/marks.ts');
const glabels = async (n: string[] = []) => has(await load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts'), n, 'graph/labels.ts');
const room = async (n: string[] = []) => has(await load('../ui/src/graph/room.ts', 'ui/src/graph/room.ts'), n, 'graph/room.ts');
const glayout = async (n: string[] = []) => has(await load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts'), n, 'graph/layout.ts');
const gmodel = async () => load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
const fakeGraph = async () => load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');

const FIXED_SEED = 20261212;
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const random = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31;
const SEEDS = [FIXED_SEED, random];
const RUNS = scale >= 100 ? 1000 : 40;
console.log(`graph GL tags property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);

// ------------------------------------------------------------------------------------------------ the vault

const nfc = (s: string) => s.normalize('NFC');
const P = {
  plan: PLAN, rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', shrnuti: 'Pages/Shrnutí.md', petr: 'Osoby/Petr Dvořák.md',
  den: 'Daily/2026-10-07.md', ucty: 'Tags/Účty.md', jana: 'Osoby/Jana Nováková.md', vydaje: 'Pages/Výdaje 2026.md', dlouhy: DLOUHY_STITEK,
};
const TAGS6 = ['účty', 'finance', 'zdraví', 'archiv', 'cestování', 'nápad'];
const nodeIdKey = (id: { path: string } | { tag: string }) => ('path' in id ? id.path.normalize('NFC') : `tag:${id.tag.normalize('NFC')}`);
const isTag = (n: GraphNodeDto) => n.typeKey === 'tag';

/** The graph fixture (+ `new-empty/.tegg`), with Dlouhý štítek and Tag type edits where a case names them. */
function files(o: { dlouhy?: boolean; nfd?: boolean; tagType?: { icon?: string; color?: string }; edit?: (f: Record<string, string>) => void } = {}): Record<string, string> {
  const f = graphFiles();
  if (o.dlouhy || o.nfd) Object.assign(f, dlouhyStitekFiles({ nfd: o.nfd }));
  if (o.tagType) setTagType(f, o.tagType);
  o.edit?.(f);
  return f;
}
let BASE: Record<string, string> | null = null;
const base = () => (BASE ??= files());
async function walk(centre: string, depth: 1 | 2 | 3, o: { cap?: number; hiddenTypes?: string[]; files?: Record<string, string> } = {}): Promise<GraphResultDto> {
  const fg = await fakeGraph();
  const req: GraphRequestDto = { centre: nfc(centre), depth, hiddenTypes: o.hiddenTypes ?? [], cap: o.cap ?? 150, showAll: false } as GraphRequestDto;
  return call(`graphNeighbourhood(${centre}, ${depth})`, () => fg.graphNeighbourhood(o.files ?? base(), req, BIN) as GraphResultDto);
}
async function model(r: GraphResultDto, sizeByLinks = true, sc: 'full' | 'panel' = 'full') {
  const gm = await gmodel();
  return call('buildModel', () => gm.buildModel(r, { sizeByLinks, scale: sc }));
}
const byId = (vm: any, k: string) => (vm.nodes as any[]).find((n) => nodeIdKey(n.node.id) === nfc(k));
const tagsOf = (vm: any) => (vm.nodes as any[]).filter((n) => isTag(n.node));

// ------------------------------------------------------------------------------------------------ hand-built results

let hbN = 0;
function page(title: string, depth: number, degree: number): GraphNodeDto {
  hbN++;
  const path = `Pages/Ručně/${title}.md`;
  return { id: { path }, objectId: `01JBGT0000000000000000H${String(hbN).padStart(3, '0')}`, path, title, typeKey: 'page', depth, degree, tagKey: null, color: null } as GraphNodeDto;
}
function tag(key: string, depth: number, degree: number, color: string | null = null, title = key): GraphNodeDto {
  return { id: { tag: key }, objectId: null, path: null, title, typeKey: 'tag', depth, degree, tagKey: key, color } as GraphNodeDto;
}
const link = (a: GraphNodeDto, b: GraphNodeDto): GraphEdgeDto => ({ a: a.id, b: b.id, style: 'link', ways: [{ kind: 'link', from: a.id, key: null }] } as GraphEdgeDto);
function result(nodes: GraphNodeDto[], edges: GraphEdgeDto[]): GraphResultDto {
  const n = nodes.length;
  return { nodes, edges, total: n, unfiltered: n, hidden: 0, truncated: false, typeCounts: [['page', n]] } as GraphResultDto;
}

// ================================================================================================ FR-GRP-08 AC-8

test('fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot', async () => {
  const mk = await gmarks(['shapeOf', 'markBox', 'markSize', 'markMode', 'collideRadius']);
  const bad: string[] = [];
  const box = (n: any, sc: 'full' | 'panel') => call(`markBox(${n.key}, ${sc})`, () => mk.markBox(n, sc) as { w: number; h: number });

  // R260 Shape: every node follows the mode, tag nodes included (shapeOf = mode).
  const d1 = await walk(P.plan, 1);
  for (const n of d1.nodes.filter(isTag)) for (const mode of ['tile', 'dot'] as const) {
    const got = call('shapeOf', () => mk.shapeOf(n, mode));
    if (got !== mode) bad.push(`shapeOf(${nodeIdKey(n.id)}, ${mode}) = ${mode} (got ${got})`);
  }
  assert.deepEqual(bad, [] as string[], 'R260 Shape: shapeOf gives a tag node the mode itself, never pill (D-2981)');

  // (1) Plán and Rozpočet at depth 1: tiles, `small` (degree 3 and 2), a 28 px square; both scales (no panel size, D-2851).
  for (const [centre, keys] of [[P.plan, ['účty', 'nápad']], [P.rozpocet, ['účty', 'finance']]] as const) {
    for (const sc of ['full', 'panel'] as const) {
      const vm = await model(await walk(centre, 1), true, sc);
      for (const k of keys) {
        const n = byId(vm, `tag:${k}`);
        if (!n) { bad.push(`(1) ${centre} d1 (${sc}): #${k} drawn`); continue; }
        const b = box(n, sc);
        if (n.shape !== 'tile' || n.mode !== 'tile' || n.step !== 'small' || n.size !== 28 || b.w !== 28 || b.h !== 28) bad.push(`(1) ${centre} d1 (${sc}): #${k} a small 28 px tile (shape ${n.shape}, mode ${n.mode}, step ${n.step}, size ${n.size}, box ${b.w} × ${b.h})`);
      }
    }
  }
  // (2) Plán at depths 2 (21 drawn) and 3 (23): every tag node a 10 px dot.
  for (const [depth, count, keys] of [[2, 21, ['účty', 'nápad', 'finance', 'cestování', 'archiv']], [3, 23, TAGS6]] as const) {
    for (const sc of ['full', 'panel'] as const) {
      const vm = await model(await walk(P.plan, depth), true, sc);
      if (vm.nodes.length !== count) bad.push(`(2) Plán d${depth}: ${count} drawn (got ${vm.nodes.length})`);
      const got = tagsOf(vm).map((n: any) => n.node.tagKey).sort();
      if (JSON.stringify(got) !== JSON.stringify([...keys].sort())) bad.push(`(2) Plán d${depth}: the tag nodes ${keys.join(', ')} (got ${got.join(', ')})`);
      for (const n of tagsOf(vm)) {
        const b = box(n, sc);
        if (n.shape !== 'dot' || n.mode !== 'dot' || n.size !== 10 || b.w !== 10 || b.h !== 10) bad.push(`(2) Plán d${depth} (${sc}): #${n.node.tagKey} a 10 px dot (shape ${n.shape}, size ${n.size}, box ${b.w} × ${b.h})`);
      }
    }
  }
  // (3) `#účty` as the centre at depth 1 (4 nodes) and depth 2 (14): a 38 px tile, step `centre`; its neighbours tiles.
  for (const [depth, count] of [[1, 4], [2, 14]] as const) {
    const vm = await model(await walk(P.ucty, depth));
    if (vm.nodes.length !== count) bad.push(`(3) #účty d${depth}: ${count} nodes (got ${vm.nodes.length})`);
    const c = byId(vm, 'tag:účty');
    if (!c || c.key !== vm.centre || c.step !== 'centre' || c.shape !== 'tile' || c.size !== 38 || box(c, 'full').w !== 38) bad.push(`(3) #účty d${depth}: the centre a 38 px tile, step centre (${JSON.stringify(c && { step: c.step, shape: c.shape, size: c.size, centre: c.key === vm.centre })})`);
    const notTiles = (vm.nodes as any[]).filter((n) => n.shape !== 'tile').map((n) => nodeIdKey(n.node.id));
    if (notTiles.length) bad.push(`(3) #účty d${depth}: every node a tile (not: ${notTiles.join(', ')})`);
  }
  // (4) `Size nodes by links` off: every tag node `default`, 28 px tiles at depth 1, 10 px dots at depth 2.
  for (const [depth, size] of [[1, 28], [2, 10]] as const) {
    const vm = await model(await walk(P.plan, depth), false);
    for (const n of tagsOf(vm)) if (n.step !== 'default' || n.size !== size) bad.push(`(4) off, Plán d${depth}: #${n.node.tagKey} default ${size} px (step ${n.step}, size ${n.size})`);
  }
  // (4) L1, hand-built: a tag of vault-wide degree 5 is `medium` and of degree 20 `large`, as an object of that degree.
  for (const fillers of [0, 12]) {
    const c = page('Střed', 0, 4 + fillers);
    const t5 = tag('pětka', 1, 5), t20 = tag('dvacítka', 1, 20), o5 = page('Pět vazeb', 1, 5), o20 = page('Dvacet vazeb', 1, 20);
    const extra = Array.from({ length: fillers }, (_, i) => page(`Výplň ${String(i + 1).padStart(2, '0')}`, 1, 1));
    const rest = [t20, o20, t5, o5, ...extra];
    const vm = await model(result([c, ...rest], rest.map((x) => link(c, x))));
    const mode = fillers ? 'dot' : 'tile';
    const want = { medium: fillers ? 14 : 32, large: fillers ? 18 : 36 };
    for (const [t, o, step] of [[t5, o5, 'medium'], [t20, o20, 'large']] as const) {
      const tn = byId(vm, nodeIdKey(t.id)), on = byId(vm, nodeIdKey(o.id));
      const got = { step: tn?.step, size: tn?.size, shape: tn?.shape };
      if (tn?.step !== step || tn?.size !== want[step] || tn?.shape !== mode) bad.push(`(4) ${mode} mode: #${t.tagKey} (degree ${t.degree}) ${step} ${want[step]} px (${JSON.stringify(got)})`);
      if (on && tn && (on.step !== tn.step || on.size !== tn.size || on.shape !== tn.shape)) bad.push(`(4) ${mode} mode: #${t.tagKey} sized as ${o.title} (${JSON.stringify(got)} vs ${JSON.stringify({ step: on.step, size: on.size, shape: on.shape })})`);
      if (on && tn) {
        const rt = call('collideRadius', () => mk.collideRadius(tn, 'full')), ro = call('collideRadius', () => mk.collideRadius(on, 'full'));
        if (Math.abs(rt - ro) > 1e-9) bad.push(`(4) ${mode} mode: collideRadius(#${t.tagKey}) = an object's of the same mark (${rt} vs ${ro})`);
      }
    }
  }
  // (6) Tags still count toward the 14 (D-2850's count): Plán d2 (16 objects, 5 tags) dots; `#účty` d2 (14) tiles.
  {
    const vm = await model(await walk(P.plan, 2));
    const objs = (vm.nodes as any[]).filter((n) => !isTag(n.node)).length;
    if (objs !== 16 || tagsOf(vm).length !== 5 || call('markMode', () => mk.markMode(21)) !== 'dot' || (vm.nodes as any[]).some((n) => n.mode !== 'dot')) bad.push(`(6) Plán d2: 16 objects and 5 tag nodes, all dots (${objs}, ${tagsOf(vm).length})`);
    const hidden = await walk(P.plan, 2, { hiddenTypes: ['tag'] });
    if (hidden.nodes.some(isTag)) bad.push('(6) hiding the Tags type hides every tag node');
  }
  // (7) No pill: every tag node keeps `tagKey`, has no shape `pill`, and a mark box of its R242 size at both scales.
  for (const [centre, depth] of [[P.plan, 1], [P.plan, 2], [P.plan, 3], [P.ucty, 1], [P.ucty, 2], [P.rozpocet, 1]] as const) {
    for (const sc of ['full', 'panel'] as const) {
      const vm = await model(await walk(centre, depth), true, sc);
      for (const n of tagsOf(vm)) {
        const b = box(n, sc);
        if (n.shape === 'pill' || b.w !== n.size || b.h !== n.size || !n.node.tagKey) bad.push(`(7) ${centre} d${depth} (${sc}): #${n.node.tagKey} no pill, box ${n.size} × ${n.size} (shape ${n.shape}, box ${b.w} × ${b.h})`);
      }
    }
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-8 (L1): a tag node\'s mark is an object\'s tile or dot (R260; D-2981, D-2982)');
});

// ================================================================================================ FR-GRP-08 AC-9

const norm = (s: unknown) => String(s).replace(/\s+/g, '');
const paintOf = (c: string | null, label?: string) => (c
  ? { tileFill: `var(--type-${c}-bg)`, tileStroke: `var(--type-${c})`, icon: `var(--type-${c})`, dot: `var(--type-${c})`, label: label ?? `var(--type-${c})` }
  : { tileFill: 'var(--hover)', tileStroke: 'var(--muted)', icon: 'var(--muted)', dot: 'var(--muted)', label: label ?? 'var(--muted)' });
const normPaint = (p: Record<string, unknown>) => Object.fromEntries(['tileFill', 'tileStroke', 'icon', 'dot', 'label'].map((k) => [k, norm(p?.[k])]));

test('fr_grp_08_ac9_tag_colour_or_grey', async () => {
  const mk = await gmarks(['TAG_COLOURS', 'tagColour', 'markPaint']);
  assert.deepEqual([...mk.TAG_COLOURS], ['gray', 'blue', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'], 'TAG_COLOURS: the eight colour keys (D-707)');
  const bad: string[] = [];
  const colourOf = (n: GraphNodeDto) => call(`tagColour(${nodeIdKey(n.id)})`, () => mk.tagColour(n));
  const paint = (n: GraphNodeDto, typeKey: string) => normPaint(call(`markPaint(${nodeIdKey(n.id)}, ${typeKey})`, () => mk.markPaint(n, typeKey)));

  // (1), (2) The fixture's tags: blue, orange, green; Archiv (no colour), Cestování (`magenta`) and nápad (virtual) neutral.
  const want: Record<string, string | null> = { 'účty': 'blue', finance: 'orange', 'zdraví': 'green', archiv: null, 'cestování': null, 'nápad': null };
  const d3 = await walk(P.plan, 3);
  for (const n of d3.nodes.filter(isTag)) {
    const k = nfc(n.tagKey ?? '');
    if (!(k in want)) { bad.push(`setup: #${k} is a fixture tag`); continue; }
    if (colourOf(n) !== want[k]) bad.push(`tagColour(#${k}) = ${want[k]} (got ${colourOf(n)})`);
    // (3) never the Tag type's colour: the same paint whatever the type colour key (the fixture's `green`, `red`, …).
    for (const typeKey of ['green', 'red', 'gray', 'blue']) {
      const got = paint(n, typeKey), exp = normPaint(paintOf(want[k]));
      if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`markPaint(#${k} at depth ${n.depth}, Tag type ${typeKey}) = ${JSON.stringify(exp)} (got ${JSON.stringify(got)})`);
    }
  }
  // tagColour: null for an object; an explicit `gray` is one of the eight (§21.12.2); an unknown value is null.
  const zapis = d3.nodes.find((n) => nodeIdKey(n.id) === nfc(P.zapis));
  assert.ok(zapis, 'setup: Zápis in Plán d3');
  if (colourOf(zapis!) !== null) bad.push(`tagColour(Zápis) = null for an object (got ${colourOf(zapis!)})`);
  for (const [c, w] of [['gray', 'gray'], ['magenta', null], ['', null], ['Blue', null]] as const) {
    const got = colourOf(tag('ručně', 1, 1, c));
    if (got !== w) bad.push(`tagColour(color ${JSON.stringify(c)}) = ${w} (got ${got})`);
  }
  // Every colour of the eight and the neutral case at depth 1 and 2 (the label in the tag's colour at every depth, D-2987).
  for (const c of [...mk.TAG_COLOURS, null] as (string | null)[]) for (const depth of [1, 2, 3]) {
    const n = tag(`barva-${c ?? 'žádná'}`, depth, 1, c);
    const got = paint(n, 'green'), exp = normPaint(paintOf(c));
    if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`markPaint(tag ${c ?? 'neutral'} at depth ${depth}) = ${JSON.stringify(exp)} (got ${JSON.stringify(got)})`);
  }
  // An object: its type's colour; the label `--text` at depth 0–1 and `--muted` deeper (R243).
  for (const [depth, label] of [[0, 'var(--text)'], [1, 'var(--text)'], [2, 'var(--muted)'], [3, 'var(--muted)']] as const) {
    const got = paint({ ...zapis!, depth }, 'teal'), exp = normPaint(paintOf('teal', label));
    if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`markPaint(Zápis at depth ${depth}, teal) = ${JSON.stringify(exp)} (got ${JSON.stringify(got)})`);
  }
  // (3) With `color: red` in the copy's tag.yml the result's colours are the tags' own (unchanged).
  const red = await walk(P.plan, 3, { files: files({ tagType: { color: 'red' } }) });
  for (const n of red.nodes.filter(isTag)) {
    const k = nfc(n.tagKey ?? '');
    if (colourOf(n) !== want[k]) bad.push(`(3) Tag type red: tagColour(#${k}) = ${want[k]} (got ${colourOf(n)})`);
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-9 (L1): the tag\'s own colour, grey without one, never the Tag type\'s (R260; D-2983, D-2986, D-2987)');
});

// ================================================================================================ FR-GRP-08 AC-10

test('fr_grp_08_ac10_tag_label_hash_name_below', async () => {
  const lb = await glabels(['labelText', 'labelRanks', 'labelPlan', 'tieOrder', 'cutTitle']);
  const gm = await gmodel();
  const rm = await room(['textWidth']);
  const bad: string[] = [];
  const text = (n: GraphNodeDto) => call(`labelText(${nodeIdKey(n.id)})`, () => lb.labelText(n) as string);

  // (1) `#` and the display name (D-711), NFC; an object's label is its cut title.
  const want: Record<string, string> = { 'účty': '#Účty', finance: '#Finance', 'zdraví': '#Zdraví', archiv: '#Archiv', 'cestování': '#Cestování', 'nápad': '#nápad' };
  const d3 = await walk(P.plan, 3);
  for (const n of d3.nodes) {
    const got = text(n);
    if (isTag(n)) { if (got !== want[nfc(n.tagKey ?? '')]) bad.push(`(1) labelText(#${n.tagKey}) = ${want[nfc(n.tagKey ?? '')]} (got ${JSON.stringify(got)})`); }
    else {
      const exp = lb.cutTitle(gm.displayTitle(n), n.depth);
      if (got !== exp) bad.push(`(1) labelText(${n.path}) = the cut title ${JSON.stringify(exp)} (got ${JSON.stringify(got)})`);
    }
  }
  if (text(tag('účty', 1, 3, 'blue', 'Účty'.normalize('NFD'))) !== '#Účty') bad.push('(1) an NFD display name gives the NFC label #Účty');
  if (text(tag('účty'.normalize('NFD'), 2, 3, 'blue', 'Účty'.normalize('NFD'))) !== '#Účty') bad.push('(1) an NFD key and name at depth 2 give the NFC label #Účty');

  // (3) The cut, the `#` counted (AP-2334): Dlouhý štítek's tag at depth 1 and from Plán at depth 2; the NFD variant.
  for (const nfd of [false, true]) {
    const f = files({ dlouhy: true, nfd });
    const own = await walk(P.dlouhy, 1, { files: f });
    const t1 = own.nodes.find(isTag);
    if (own.nodes.length !== 3 || !t1) bad.push(`(3) Dlouhý štítek d1: 3 nodes with the tag (${own.nodes.length})`);
    else if (text(t1) !== '#rozpočtové-plánování…') bad.push(`(3)${nfd ? ' NFD' : ''} depth 1: #rozpočtové-plánování… (22 characters; got ${JSON.stringify(text(t1))})`);
    const fromPlan = await walk(P.plan, 2, { files: f });
    const t2 = fromPlan.nodes.find((n) => isTag(n) && nfc(n.tagKey ?? '') === LONG_TAG);
    if (!t2 || t2.depth !== 2) bad.push(`(3) Plán d2: the long tag at depth 2 (${t2?.depth})`);
    else if (text(t2) !== '#rozpočtové-pláno…') bad.push(`(3)${nfd ? ' NFD' : ''} depth 2: #rozpočtové-pláno… (18 characters; got ${JSON.stringify(text(t2))})`);
  }
  // (3) L1: a `#` and name of exactly 22 (depth 1) or 18 (depth 2) characters isn't cut; one more is.
  const name21 = 'příliš-žluťoučký-kůň'; // 20
  const k21 = `${name21}x`; // 21 → `#` + 21 = 22
  const k17 = 'žluťoučký-kůň-úp'; // 16
  const k17b = `${k17}ě`; // 17 → 18
  assert.deepEqual([[...k21].length, [...k17b].length], [21, 17], 'setup: 21 and 17 characters');
  if (text(tag(k21, 1, 1)) !== `#${k21}`) bad.push(`(3) 22 characters at depth 1 aren't cut (got ${text(tag(k21, 1, 1))})`);
  if (text(tag(`${k21}y`, 1, 1)) !== `#${k21.slice(0, 20)}…`) bad.push(`(3) 23 characters at depth 1: the first 21 and … (got ${text(tag(`${k21}y`, 1, 1))})`);
  if (text(tag(k17b, 2, 1)) !== `#${k17b}`) bad.push(`(3) 18 characters at depth 2 aren't cut (got ${text(tag(k17b, 2, 1))})`);
  if (text(tag(`${k17b}l`, 2, 1)) !== `#${[...k17b].slice(0, 16).join('')}…`) bad.push(`(3) 19 characters at depth 2: the first 17 and … (got ${text(tag(`${k17b}l`, 2, 1))})`);
  if (text(tag(k21, 0, 1)) !== `#${k21}`) bad.push('(3) depth 0 cuts as depth 1');

  // (4) Ranks of every node, tag nodes included; Rozpočet selected on Plán's graph.
  const order = lb.tieOrder;
  const ranksOf = (vm: any, selected: string | null, hovered: string | null = null) =>
    call('labelRanks', () => lb.labelRanks({ model: vm, centre: vm.centre, selected, hovered, order }) as Map<string, number>);
  const vm2 = await model(await walk(P.plan, 2));
  const none = ranksOf(vm2, null);
  if (none.size !== vm2.nodes.length) bad.push(`(4) labelRanks ranks every node, tag nodes included (${none.size} of ${vm2.nodes.length})`);
  if (JSON.stringify([...none.values()].sort((a, b) => a - b)) !== JSON.stringify(vm2.nodes.map((_: unknown, i: number) => i + 1))) bad.push('(4) ranks are 1…N');
  if (none.get(vm2.centre) !== 1) bad.push('(4) the centre has rank 1');
  const sel = ranksOf(vm2, byId(vm2, P.rozpocet)?.key ?? null);
  const at = (m: Map<string, number>, vm: any, k: string) => m.get(byId(vm, k)?.key);
  const got2 = [P.plan, P.rozpocet, P.zapis, 'tag:účty', P.jana, P.vydaje, 'tag:finance'].map((k) => at(sel, vm2, k));
  if (JSON.stringify(got2) !== JSON.stringify([1, 2, 3, 4, 5, 6, 7])) bad.push(`(4) d2, Rozpočet selected: Plán 1, Rozpočet 2, Zápis 3, #účty 4, Jana 5, Výdaje 6, #finance 7 (got ${JSON.stringify(got2)})`);
  const vm1 = await model(await walk(P.plan, 1));
  const sel1 = ranksOf(vm1, byId(vm1, P.rozpocet)?.key ?? null);
  const got1 = [P.zapis, 'tag:účty'].map((k) => at(sel1, vm1, k));
  if (JSON.stringify(got1) !== JSON.stringify([3, 4])) bad.push(`(4) d1, Rozpočet selected: Zápis 3, #účty 4 (got ${JSON.stringify(got1)})`);
  const vmU = await model(await walk(P.ucty, 1));
  if (ranksOf(vmU, null).get(vmU.centre) !== 1 || byId(vmU, 'tag:účty')?.key !== vmU.centre) bad.push('(4) on #účty\'s graph its own label has rank 1');
  assert.deepEqual(bad, [] as string[], 'FR-GRP-08 AC-10 (L1): the label #name, the cut with the # counted, ranks with tag nodes (R260, R243; AP-2334)');

  // (4) L2: FR-GRP-05 AC-10's invariants 1…3 on random models with tag nodes (boxes from `labelText`'s width).
  const nodeArb = fc.record({ tag: fc.boolean(), depth: fc.integer({ min: 1, max: 3 }), degree: fc.integer({ min: 1, max: 30 }), len: fc.integer({ min: 1, max: 30 }), x: fc.integer({ min: -300, max: 300 }), y: fc.integer({ min: -200, max: 200 }) });
  const caseArb = fc.record({ nodes: fc.array(nodeArb, { minLength: 1, maxLength: 30 }), sel: fc.integer({ min: -1, max: 29 }), hov: fc.integer({ min: -1, max: 29 }) });
  const hit = (a: any, b: any) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const word = 'žluťoučkýkůňúpělďábelskéódy';
  for (const seed of SEEDS) {
    holds(seed, () => fc.assert(fc.property(caseArb, (c) => {
      const centre = page(`Střed ${seed}`, 0, c.nodes.length);
      const rest = c.nodes.map((x, i) => (x.tag ? tag(`${word.slice(0, Math.min(x.len, word.length))}-${i}`, x.depth, x.degree, i % 3 ? 'blue' : null) : page(`${word.slice(0, Math.min(x.len, word.length))} ${i}`, x.depth, x.degree)));
      const r = result([centre, ...rest], rest.map((x) => link(centre, x)));
      const vm = gm.buildModel(r, { sizeByLinks: true, scale: 'full' });
      const key = (i: number) => (i >= 0 && i < rest.length ? vm.nodes.find((n: any) => nodeIdKey(n.node.id) === nodeIdKey(rest[i].id))?.key ?? null : null);
      const ranks = lb.labelRanks({ model: vm, centre: vm.centre, selected: key(c.sel), hovered: key(c.hov), order }) as Map<string, number>;
      if (ranks.size !== vm.nodes.length) return false; // every node ranked, tag nodes included
      if (ranks.get(vm.centre) !== 1) return false;
      const pos = new Map<string, Pt>([[vm.centre, { x: 0, y: 0 }], ...rest.map((x, i) => [key(i)!, { x: c.nodes[i].x, y: c.nodes[i].y }] as [string, Pt])]);
      const items = (vm.nodes as any[]).map((n) => {
        const t = lb.labelText(n.node) as string;
        const w = rm.textWidth(t, 11.5, n.node.depth <= 1 ? 500 : 400) as number;
        const p = pos.get(n.key)!;
        return { key: n.key, rank: ranks.get(n.key)!, box: { left: p.x - w / 2, top: p.y + n.size / 2 + 4, right: p.x + w / 2 + 0.5, bottom: p.y + n.size / 2 + 4 + 16.1 } };
      });
      const always = [vm.centre, key(c.hov)].filter((x): x is string => !!x);
      const plan = lb.labelPlan(items, always) as Set<string>;
      for (const a of always) if (!plan.has(a)) return false; // (1)
      const shown = items.filter((x) => plan.has(x.key));
      for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
        if (always.includes(shown[i].key) && always.includes(shown[j].key)) continue;
        if (hit(shown[i].box, shown[j].box)) return false; // (2)
      }
      for (const x of items.filter((y) => !plan.has(y.key))) if (!shown.some((s) => hit(s.box, x.box) && (s.rank < x.rank || always.includes(s.key)))) return false; // (3)
      return true;
    }), { seed, numRuns: RUNS, endOnFailure: true }));
  }
});

// ================================================================================================ FR-GRP-01 AC-85

type View = { name: string; scale: 'full' | 'panel'; size: Size; opts: Record<string, unknown>; margin: number; cap: number; distance: number };
const PANEL_OPTS = { distance: 72, charge: -150, scale: 'panel' as const };
const full = (w: number, h: number, name = `full ${w}×${h}`): View => ({ name, scale: 'full', size: { width: w, height: h }, opts: {}, margin: 24, cap: 150, distance: 140 });
const panel = (w: number, h: number, name: string): View => ({ name, scale: 'panel', size: { width: w, height: h }, opts: PANEL_OPTS, margin: 12, cap: 60, distance: 72 });
const phone = (w: number, h: number): View => ({ name: `phone ${w}×${h}`, scale: 'full', size: { width: w, height: h }, opts: {}, margin: 24, cap: 60, distance: 140 });
const V = {
  full: full(900, 640, 'full view 900×640'), tall: panel(372, 1250, 'tall panel 372×1250'), p288: panel(260, 600, 'panel 288 (260×600)'),
  p480: panel(452, 600, 'panel 480 (452×600)'), p240: panel(212, 600, 'panel 240 (212×600)'), ph412: phone(412, 915), ph360: phone(360, 800),
};
type Info = { fill: string; hubMode: boolean; heavy: string[]; ring: null | { r: number; capX: number; capY: number; rx: number; ry: number; slots: string[] } };
/** `fp`: `room.footprint` (mark and label). `lf`: the layout's footprint since slice GS (R276, D-3401; v1-graph.md §26.1;
 *  AC-Test-Change approved by the owner): in dot mode a node other than the centre, a tag dot included, has its mark box
 *  alone (lw = lbelow = 0); in tile mode, and for the centre, `fp`. */
type Placed = { r: GraphResultDto; vm: any; pos: Map<string, Pt>; info: Info; view: View; path: (key: string) => string; fp: (key: string) => F; lf: (key: string) => F };
async function place(r: GraphResultDto, view: View, previous?: Map<string, Pt>): Promise<Placed> {
  const vm = await model(r, true, view.scale);
  const lay = await glayout(['layoutWithInfo']);
  const rm = await room(['footprint']);
  const out = call(`layoutWithInfo (${view.name})`, () => lay.layoutWithInfo(vm, view.size, previous, { ...view.opts }) as { positions: Map<string, Pt>; info: Info });
  assert.ok(out && out.positions instanceof Map && out.info, `${view.name}: layoutWithInfo returns { positions, info } (§21.4.1)`);
  const byKey = new Map<string, any>(vm.nodes.map((n: any) => [n.key as string, n]));
  return {
    r, vm, pos: out.positions, info: out.info, view,
    path: (k) => nodeIdKey(byKey.get(k)?.node.id ?? { path: k }),
    fp: (k) => call(`footprint(${k})`, () => rm.footprint(byKey.get(k), view.scale) as F),
    lf: (k) => {
      const n = byKey.get(k);
      const f = call(`footprint(${k})`, () => rm.footprint(n, view.scale) as F);
      return n && n.mode === 'dot' && !n.centre ? { ...f, lw: 0, lbelow: 0 } : f;
    },
  };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ringMinOf = (s: Size) => clamp(0.25 * Math.min(s.width, s.height), 90, 140);
const roomR = (v: View): R => ({ l: v.margin, t: v.margin, r: v.size.width - v.margin, b: v.size.height - v.margin });
function cappedR(v: View): R {
  const rr = roomR(v);
  const W = rr.r - rr.l, H = rr.b - rr.t, cx = (rr.l + rr.r) / 2, cy = (rr.t + rr.b) / 2;
  let w = W, h = H;
  if (v.size.width < 260) { h = H; w = H / 1.4; } else if (W > 1.4 * H) w = 1.4 * H; else if (H > 1.4 * W) h = 1.4 * W;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}
const gapOf = (a: R, b: R) => Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
const hitR = (a: R, b: R) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const emptyR = (x: R) => x.r - x.l <= 0 || x.b - x.t <= 0;
const inside = (x: R, c: R, tol = 0.5) => x.l >= c.l - tol && x.t >= c.t - tol && x.r <= c.r + tol && x.b <= c.b + tol;
const union = (bs: R[]): R => ({ l: Math.min(...bs.map((b) => b.l)), t: Math.min(...bs.map((b) => b.t)), r: Math.max(...bs.map((b) => b.r)), b: Math.max(...bs.map((b) => b.b)) });
const theta = (k: number, n: number) => ((-90 + (k * 360) / n) * Math.PI) / 180;
const near = (a: Pt | undefined, b: Pt | undefined, tol: number) => !!a && !!b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

/** Drawn degrees (edges with both ends drawn, one per pair, D-902). */
function degreesOf(vm: any): Map<string, number> {
  const keyOfId = new Map<string, string>(vm.nodes.map((n: any) => [nodeIdKey(n.node.id), n.key as string]));
  const d = new Map<string, number>(vm.nodes.map((n: any) => [n.key as string, 0]));
  const seen = new Set<string>();
  for (const e of vm.edges as GraphEdgeDto[]) {
    const a = keyOfId.get(nodeIdKey(e.a)), b = keyOfId.get(nodeIdKey(e.b));
    if (!a || !b || a === b) continue;
    const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    d.set(a, d.get(a)! + 1); d.set(b, d.get(b)! + 1);
  }
  return d;
}
/** R258 Heavy (D-2951) on the drawn model. */
function heavyOracle(vm: any): string[] {
  const N = vm.nodes.length;
  if (N <= 1) return [];
  const d = degreesOf(vm);
  const order = (vm.nodes as any[]).map((n, i) => ({ k: n.key as string, i })).filter((x) => x.k !== vm.centre);
  order.sort((a, b) => d.get(b.k)! - d.get(a.k)! || a.i - b.i);
  const q = Math.max(1, Math.ceil(0.1 * (N - 1)));
  return order.slice(0, q).filter((x) => d.get(x.k)! >= 6).map((x) => x.k);
}
/** R257 Order: R121's order, heavy ones (h ≥ 2) in slots ⌊j·n/h⌋. */
function slotsOracle(vm: any): string[] {
  const ones = (vm.nodes as any[]).filter((n) => n.node.depth === 1).map((n) => n.key as string);
  const heavy = new Set(heavyOracle(vm));
  const hv = ones.filter((k) => heavy.has(k));
  if (hv.length < 2) return ones;
  const n = ones.length, h = hv.length;
  const slots: (string | null)[] = Array(n).fill(null);
  hv.forEach((k, j) => { slots[Math.floor((j * n) / h)] = k; });
  const rest = ones.filter((k) => !heavy.has(k));
  for (let i = 0; i < n; i++) if (slots[i] === null) slots[i] = rest.shift()!;
  return slots as string[];
}
/** R257 Caps from the room and the ring's footprints (× 0.75 with deeper nodes); none across below 260 px. */
function capsOracle(v: View, ring: F[], deeper: boolean): { capX: number; capY: number } {
  const rr = roomR(v);
  const s = deeper ? 0.75 : 1;
  const capX = v.size.width < 260 ? Infinity : Math.max(0, ((rr.r - rr.l) / 2 - Math.max(...ring.map((f) => Math.max(f.w, f.lw))) / 2) * s);
  const capY = Math.max(0, ((rr.b - rr.t) / 2 - Math.max(...ring.map((f) => Math.max(f.top, f.bottom + f.lbelow)))) * s);
  return { capX, capY };
}
async function ringGaps(ring: F[], centre: F, rx: number, ry: number): Promise<{ adjacent: number; centre: number }> {
  const rm = await room(['footRect']);
  const n = ring.length;
  const at = (k: number): R => rm.footRect({ x: rx * Math.cos(theta(k, n)), y: ry * Math.sin(theta(k, n)) }, ring[k]);
  let adjacent = Infinity, toCentre = Infinity;
  const c = rm.footRect({ x: 0, y: 0 }, centre) as R;
  for (let k = 0; k < n; k++) {
    if (n >= 2 && !(n === 2 && k === 1)) adjacent = Math.min(adjacent, gapOf(at(k), at((k + 1) % n)));
    toCentre = Math.min(toCentre, gapOf(at(k), c));
  }
  return { adjacent, centre: toCentre };
}
/** Slice GS (R276, D-3401; AC-Test-Change approved by the owner): `foot` is the layout's footprint (`lf`), and only
 *  R270's candidates at rest (`labelCandidates`: in dot mode the centre alone) go to `labelPlan` (v1-graph.md §25.2). */
async function shownBoxes(p: Placed): Promise<{ marks: Map<string, R>; labels: Map<string, R>; shown: Set<string>; foot: Map<string, R> }> {
  const rm = await room(['markRect', 'labelRect', 'footRect']);
  const lb = await glabels(['labelRanks', 'labelPlan', 'tieOrder', 'labelCandidates']);
  const marks = new Map<string, R>(), labels = new Map<string, R>(), foot = new Map<string, R>();
  for (const n of p.vm.nodes) {
    const at = p.pos.get(n.key);
    assert.ok(at, `${p.view.name}: ${n.key} has a position`);
    const f = p.fp(n.key);
    marks.set(n.key, rm.markRect(at, f) as R);
    labels.set(n.key, rm.labelRect(at, f) as R);
    foot.set(n.key, rm.footRect(at, p.lf(n.key)) as R);
  }
  const ranks = call('labelRanks', () => lb.labelRanks({ model: p.vm, centre: p.vm.centre, selected: null, hovered: null, order: lb.tieOrder }) as Map<string, number>);
  const cand = call('labelCandidates', () => lb.labelCandidates(p.vm, { centre: p.vm.centre, selected: null, pointed: null }) as Set<string> | null);
  const items = [...ranks.entries()].filter(([k]) => !emptyR(labels.get(k)!) && (cand === null || cand.has(k))).map(([key, rank]) => ({ key, rank, box: { left: labels.get(key)!.l, top: labels.get(key)!.t, right: labels.get(key)!.r, bottom: labels.get(key)!.b } }));
  const shown = call('labelPlan', () => lb.labelPlan(items, p.vm.centre ? [p.vm.centre] : []) as Set<string>);
  return { marks, labels, shown, foot };
}
const centreOf = (p: Placed): Pt => p.pos.get(p.vm.centre) ?? { x: NaN, y: NaN };
const canvasCentre = (v: View): Pt => ({ x: v.size.width / 2, y: v.size.height / 2 });

/** R257's ring checks (AC-74 (3)'s natural radius, AC-75 (1)'s caps and aspect) for a ring graph; returns problems. */
async function ringProblems(name: string, p: Placed): Promise<string[]> {
  const bad: string[] = [];
  const v = p.view;
  const c = centreOf(p);
  if (!near(c, canvasCentre(v), 0.5)) bad.push(`${name}: the centre at the canvas's centre (${JSON.stringify(c)})`);
  const ring = p.info.ring;
  if (!ring) return [...bad, `${name}: info.ring is reported for a ring graph`];
  const slots = slotsOracle(p.vm);
  if (JSON.stringify(ring.slots) !== JSON.stringify(slots)) bad.push(`${name}: slots in R257's order (${JSON.stringify(ring.slots.map(p.path))} vs ${JSON.stringify(slots.map(p.path))})`);
  const n = slots.length;
  for (const [k, key] of slots.entries()) {
    const e = { x: c.x + ring.rx * Math.cos(theta(k, n)), y: c.y + ring.ry * Math.sin(theta(k, n)) };
    if (!near(p.pos.get(key), e, 1)) bad.push(`${name}: ${p.path(key)} in slot ${k} on the reported ellipse (± 1)`);
  }
  const fps = slots.map((k) => p.fp(k));
  const deeper = p.r.nodes.some((x) => x.depth >= 2);
  const caps = capsOracle(v, fps, deeper);
  const capOk = (a: number, b: number) => (a === Infinity && b === Infinity) || Math.abs(a - b) <= 0.5;
  if (!capOk(ring.capX, caps.capX) || !capOk(ring.capY, caps.capY)) bad.push(`${name}: caps from the footprints with tag labels ${caps.capX.toFixed(1)}, ${caps.capY.toFixed(1)} (got ${ring.capX}, ${ring.capY})`);
  const hv = heavyOracle(p.vm).filter((k) => slots.includes(k)).length;
  const lower = Math.max(ringMinOf(v.size), hv >= 2 ? (hv * 2.2 * v.distance) / (2 * Math.PI) : 0);
  const fc0 = p.fp(p.vm.centre);
  const g = await ringGaps(fps, fc0, ring.r, ring.r);
  if (ring.r < lower - 0.5) bad.push(`${name}: r ${ring.r.toFixed(2)} at least ${lower.toFixed(2)}`);
  if (g.adjacent < 8 - 0.5 || g.centre < 8 - 0.5) bad.push(`${name}: at r ${ring.r.toFixed(2)} every footprint gap (tag labels included) ≥ 8 (adjacent ${g.adjacent.toFixed(2)}, centre ${g.centre.toFixed(2)})`);
  if (ring.r > lower + 0.5) {
    const g1 = await ringGaps(fps, fc0, ring.r - 1, ring.r - 1);
    if (!(g1.adjacent < 8 || g1.centre < 8)) bad.push(`${name}: r ${ring.r.toFixed(2)} is the smallest: at r − 1 some gap below 8`);
  }
  if (v.size.width >= 260 && ring.rx > caps.capX + 1) bad.push(`${name}: rx ${ring.rx.toFixed(1)} ≤ capX ${caps.capX.toFixed(1)}`);
  if (ring.ry > caps.capY + 1) bad.push(`${name}: ry ${ring.ry.toFixed(1)} ≤ capY ${caps.capY.toFixed(1)}`);
  if (ring.r <= caps.capX + 0.01 && ring.r <= caps.capY + 0.01) {
    if (Math.abs(ring.rx - ring.r) > 1 || Math.abs(ring.ry - ring.r) > 1) bad.push(`${name}: no cap binds, so rx = ry = r`);
  } else {
    const lo = Math.min(ring.rx, ring.ry), hi = Math.max(ring.rx, ring.ry);
    if (hi > 1.4 * lo + 1) {
      const shortIsX = ring.rx <= ring.ry;
      const shortCap = shortIsX ? caps.capX : caps.capY, longCap = shortIsX ? caps.capY : caps.capX;
      const ga = await ringGaps(fps, fc0, ring.rx, ring.ry);
      const ga1 = await ringGaps(fps, fc0, shortIsX ? ring.rx : ring.rx - 1, shortIsX ? ring.ry - 1 : ring.ry);
      const shortCapped = Math.abs(lo - shortCap) <= 1;
      const longSmallest = (ga.adjacent >= 8 - 0.5 && ga1.adjacent < 8) || Math.abs(hi - longCap) <= 1;
      if (!(shortCapped && longSmallest)) bad.push(`${name}: past 1.4 only with the shorter radius at its cap and the longer the smallest that keeps footprints 8 px apart`);
    }
  }
  if (p.info.fill !== 'none') bad.push(`${name}: info.fill 'none' for a ring (got ${p.info.fill})`);
  return bad;
}
async function footprintsInRoom(name: string, p: Placed): Promise<string[]> {
  const { foot } = await shownBoxes(p);
  const rr = roomR(p.view);
  return [...foot].filter(([, f]) => !inside(f, rr)).map(([k]) => `${name}: ${p.path(k)}'s layout footprint (R276) leaves the room`);
}
/** R257 Fill on a force layout (AP-2331, AP-2332); returns problems. */
async function fillProblems(name: string, p: Placed): Promise<string[]> {
  const v = p.view;
  const { marks, labels, shown } = await shownBoxes(p);
  const u = union([...marks.values(), ...[...shown].map((k) => labels.get(k)!).filter((x) => x && !emptyR(x))]);
  const cap = cappedR(v);
  if (p.info.fill === 'capped') {
    const w = (u.r - u.l) / (cap.r - cap.l), h = (u.b - u.t) / (cap.b - cap.t);
    if (!(w >= 0.8 && h >= 0.8 && inside(u, cap))) return [`${name}: inside the capped room, ≥ 80 % both ways (${w.toFixed(3)} × ${h.toFixed(3)})`];
  } else if (p.info.fill === 'room') {
    const w = (u.r - u.l) / v.size.width, h = (u.b - u.t) / v.size.height;
    if (!(w >= 0.8 && h >= 0.8 && inside(u, roomR(v)))) return [`${name}: after the fallback ≥ 80 % of the canvas inside the margin (${w.toFixed(3)} × ${h.toFixed(3)})`];
  } else return [`${name}: info.fill 'capped' or 'room' (got ${p.info.fill})`];
  return [];
}

test('fr_grp_01_ac85_layout_counts_the_tag_label', async () => {
  const rm = await room(['footprint', 'markRect', 'labelRect', 'footRect', 'textWidth', 'LABEL_BELOW']);
  const lb = await glabels(['labelText', 'LABEL']);
  const mk = await gmarks(['markBox']);
  const bad: string[] = [];

  // (1) A tag's footprint is an object's with the same mark, depth and label text, at both scales.
  const cases: [string, 1 | 2 | 3][] = [[P.plan, 1], [P.plan, 2], [P.plan, 3], [P.ucty, 1], [P.ucty, 2], [P.rozpocet, 1], [P.zapis, 1]];
  for (const [centre, depth] of cases) for (const sc of ['full', 'panel'] as const) {
    const vm = await model(await walk(centre, depth), true, sc);
    for (const n of tagsOf(vm)) {
      const what = `(1) ${centre} d${depth} (${sc}) #${n.node.tagKey}`;
      const t = call('labelText', () => lb.labelText(n.node) as string);
      const f = call(`footprint(#${n.node.tagKey})`, () => rm.footprint(n, sc) as F);
      const twinNode = { ...n.node, id: { path: 'Pages/Dvojče.md' }, objectId: '01JBGT0000000000000000TWIN', path: 'Pages/Dvojče.md', typeKey: 'page', tagKey: null, color: null, title: t };
      const twin = { ...n, key: 'twin', node: twinNode };
      if (call('labelText(twin)', () => lb.labelText(twinNode)) !== t) { bad.push(`${what}: setup, the twin's label is ${t}`); continue; }
      const ft = call('footprint(twin)', () => rm.footprint(twin, sc) as F);
      if (JSON.stringify(f) !== JSON.stringify(ft)) bad.push(`${what}: footprint equals an object's with the label ${JSON.stringify(t)} (${JSON.stringify(f)} vs ${JSON.stringify(ft)})`);
      const lw = rm.textWidth(t, lb.LABEL.font, n.node.depth <= 1 ? 500 : 400) + 2 * 3.5;
      if (!(f.lw > 0) || Math.abs(f.lw - lw) > 1e-6) bad.push(`${what}: lw = the label's width + 2 × 3.5 > 0 (${lw.toFixed(2)}; got ${f.lw})`);
      if (f.lbelow !== rm.LABEL_BELOW) bad.push(`${what}: lbelow = LABEL_BELOW (${rm.LABEL_BELOW}; got ${f.lbelow})`);
      const lr = rm.labelRect({ x: 0, y: 0 }, f) as R, mr = rm.markRect({ x: 0, y: 0 }, f) as R;
      if (emptyR(lr) || lr.t < mr.b - 1e-9) bad.push(`${what}: labelRect not empty and below the mark (${JSON.stringify(lr)}, mark ${JSON.stringify(mr)})`);
      const b = mk.markBox(n, sc);
      const ring = n.key === vm.centre ? 3 + 1.5 : 0;
      if (Math.abs(f.w - (b.w + 2 * ring)) > 1e-9 || Math.abs(f.top - (b.h / 2 + ring)) > 1e-9 || Math.abs(f.bottom - (b.h / 2 + ring)) > 1e-9) bad.push(`${what}: w, top, bottom from the mark${ring ? ' with the centre ring (3 + 1.5)' : ''} (${JSON.stringify(f)})`);
    }
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-01 AC-85 (1): tag footprints carry their label (R257, R260; D-2982)');

  // (2) R257 with those footprints: the ring graphs with a tag node at every view; the force layouts Plán d2, d3. Slice GS
  // (R276, D-3401; AC-Test-Change approved by the owner): in the force layouts (dot mode) a tag dot other than the centre
  // carries no label in its layout footprint (`lf`), and the fill counts the labels shown at rest.
  const withLong = files({ dlouhy: true });
  const rings: [string, (v: View) => Promise<GraphResultDto>][] = [
    ['Plán d1', (v) => walk(P.plan, 1, { cap: v.cap })], ['Rozpočet d1', (v) => walk(P.rozpocet, 1, { cap: v.cap })], ['Zápis d1', (v) => walk(P.zapis, 1, { cap: v.cap })],
    ['Shrnutí d1', (v) => walk(P.shrnuti, 1, { cap: v.cap })], ['Petr d1', (v) => walk(P.petr, 1, { cap: v.cap })],
    ['Dlouhý štítek d1', (v) => walk(P.dlouhy, 1, { cap: v.cap, files: withLong })], ['#účty d1', (v) => walk(P.ucty, 1, { cap: v.cap })],
    ['#účty d2', (v) => walk(P.ucty, 2, { cap: v.cap })], ['Den d2', (v) => walk(P.den, 2, { cap: v.cap })],
  ];
  for (const view of [V.tall, V.p288, V.p480, V.p240, V.full, V.ph412, V.ph360]) for (const [name, get] of rings) {
    const r = await get(view);
    if (!r.nodes.some(isTag)) { bad.push(`(2) ${name}: setup, a tag node is drawn`); continue; }
    const p = await place(r, view);
    bad.push(...(await ringProblems(`(2) ${name} (${view.name})`, p)));
    if (view !== V.p240) bad.push(...(await footprintsInRoom(`(2) ${name} (${view.name})`, p)));
  }
  for (const view of [V.full, V.tall, V.p288, V.p480, V.ph412]) for (const depth of [2, 3] as const) {
    const r = await walk(P.plan, depth, { cap: view.cap });
    const p = await place(r, view);
    bad.push(...(await fillProblems(`(2) Plán d${depth} (${view.name})`, p)));
    bad.push(...(await footprintsInRoom(`(2) Plán d${depth} (${view.name})`, p)));
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-01 AC-85 (2): R257 holds with tag labels in the footprints (AC-74 (3), AC-75 (1), (6), the Fill row)');

  // (5) L1 part (CP-5): `#Účty` renamed to `ÚČTY` (the same tag key, D-2999) keeps every position of Plán d1 (± 0.01).
  const renamed = files({ edit: (f) => { const k = nfc(P.ucty); assert.ok(f[k]?.includes('title: Účty\n'), 'setup: Tags/Účty.md has title: Účty'); f[k] = f[k].replace('title: Účty\n', 'title: ÚČTY\n'); } });
  for (const view of [V.full, V.p288]) {
    const before = await place(await walk(P.plan, 1, { cap: view.cap }), view);
    const r2 = await walk(P.plan, 1, { cap: view.cap, files: renamed });
    const t = r2.nodes.find((n) => isTag(n) && nfc(n.tagKey ?? '') === 'účty');
    assert.equal(t && lb.labelText(t), '#ÚČTY', '(5) the renamed tag\'s label');
    const live = await place(r2, view, before.pos);
    const moved = [...before.pos.keys()].filter((k) => !near(live.pos.get(k), before.pos.get(k), 0.01));
    if (moved.length) bad.push(`(5) ${view.name}: a label-only update keeps every position (± 0.01; moved ${moved.map(live.path).join(', ')})`);
  }
  assert.deepEqual(bad, [] as string[], 'FR-GRP-01 AC-85 (5) L1: a label-only live update keeps every position (CP-5, §21.12.8)');
}, 240_000);

// ================================================================================================ FR-LNK-12 AC-26

test('fr_lnk_12_ac26_rings_on_tag_nodes', async () => {
  const mk = await gmarks(['HOVER_RING', 'hoverRing', 'markBox', 'TILE_RADIUS']);
  assert.deepEqual({ ...mk.HOVER_RING }, { tile: 5, dot: 5, width: 2.5 }, 'HOVER_RING without the pill (D-2854\'s tile and dot rows; §21.12.2)');
  const ring = (shape: string, box: { w: number; h: number }) => call(`hoverRing(${shape})`, () => mk.hoverRing(shape, box));
  assert.deepEqual(ring('tile', { w: 28, h: 28 }), { kind: 'rect', w: 38, h: 38, rx: mk.TILE_RADIUS + 5 }, 'a rounded square 5 px outside a 28 px tile (38 px, rx 12)');
  assert.deepEqual(ring('tile', { w: 38, h: 38 }), { kind: 'rect', w: 48, h: 48, rx: mk.TILE_RADIUS + 5 }, 'around a 38 px centre tile: 48 px');
  const dot = ring('dot', { w: 10, h: 10 });
  assert.deepEqual([dot.kind, dot.w, dot.h], ['circle', 20, 20], 'a circle 5 px outside a 10 px dot (20 px)');
  let thrown: unknown = null;
  try { mk.hoverRing('pill', { w: 60, h: 26 }); } catch (e) { thrown = e; }
  assert.ok(thrown instanceof RangeError, `hoverRing takes tile or dot only: a pill throws a RangeError (got ${String(thrown)})`);
  // Every tag node's ring is an object's of the same shape and box (Plán d1 tiles, d2 dots).
  for (const depth of [1, 2] as const) {
    const vm = await model(await walk(P.plan, depth));
    for (const n of tagsOf(vm)) {
      const b = mk.markBox(n, 'full');
      const want = { kind: depth === 1 ? 'rect' : 'circle', w: n.size + 10, h: n.size + 10 };
      const got = ring(n.shape, b);
      assert.deepEqual([got.kind, got.w, got.h], [want.kind, want.w, want.h], `Plán d${depth}: #${n.node.tagKey}'s hover ring 5 px outside its ${n.shape} (${n.size} px)`);
    }
  }
});

// ================================================================================================ FR-TAG-05 AC-10

test('fr_tag_05_ac10_tag_nodes_contrast', async () => {
  const mk = await gmarks(['TAG_COLOURS', 'markPaint']);
  const tok = await load('../ui/src/theme/tokens.ts', 'ui/src/theme/tokens.ts');
  const con = await load('../ui/src/theme/contrast.ts', 'ui/src/theme/contrast.ts');
  const name = (v: string) => /^var\(--([\w-]+)\)$/.exec(String(v).trim())?.[1] ?? null;
  const bad: string[] = [];
  for (const theme of ['light', 'dark'] as const) {
    const t = tok.themes[theme] as Record<string, string>;
    for (const c of [...mk.TAG_COLOURS, null] as (string | null)[]) {
      const p = call(`markPaint(${c ?? 'neutral'})`, () => mk.markPaint(tag(`barva-${c ?? 'žádná'}`, 1, 1, c), 'green'));
      const [label, icon, fill, dot] = [name(p.label), name(p.icon), name(p.tileFill), name(p.dot)];
      const what = `${theme} ${c ?? 'neutral'}`;
      if (!label || !icon || !fill || !dot || !t[label] || !t[icon] || !t[fill] || !t[dot] || !t.canvas) { bad.push(`${what}: tokens of the theme (${JSON.stringify(p)})`); continue; }
      const r1 = con.ratio(t[label], t.canvas), r2 = con.ratio(t[icon], t[fill]), r3 = con.ratio(t[dot], t.canvas);
      if (r1 < 4.5) bad.push(`${what}: the label ${label} on --canvas ${r1.toFixed(2)} < 4.5`);
      if (r2 < 3) bad.push(`${what}: the icon ${icon} on the tile ${fill} ${r2.toFixed(2)} < 3`);
      if (r3 < 3) bad.push(`${what}: the dot ${dot} on --canvas ${r3.toFixed(2)} < 3`);
    }
  }
  assert.deepEqual(bad, [] as string[], 'FR-TAG-05 AC-10 (L1 tokens): tag labels ≥ 4.5:1 on --canvas, icons ≥ 3:1 on their tile, dots ≥ 3:1 on --canvas, light and dark (D-709, D-129, D-2983)');
});
