// Shared data of the slice G1 L1 tests (docs/acceptance/graph.md; docs/contracts/v1-graph.md §1, §2): the graph
// fixture as an in-memory vault (tests/fixtures/vaults/graph without README.md and make-hub.*, plus new-empty/.tegg;
// the two runtime attachments as binary paths), and the hand-made golden (tests/fixtures/vaults/graph-golden/
// expected.json) expanded to GraphResultDto. No assertions about the criteria here.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { GraphEdgeDto, GraphNodeDto, GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';

export const REPO = resolve(import.meta.dirname, '../..');
const FX = resolve(REPO, 'tests/fixtures/vaults');

export function graphFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (root: string, d: string, prefix: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) { walk(root, p, prefix); continue; }
      const rel = (prefix + relative(root, p)).normalize('NFC');
      if (rel === 'README.md' || rel.startsWith('make-hub.')) continue;
      files[rel] = readFileSync(p, 'utf8');
    }
  };
  walk(join(FX, 'graph'), join(FX, 'graph'), '');
  walk(join(FX, 'new-empty/.tegg'), join(FX, 'new-empty/.tegg'), '.tegg/');
  return files;
}
/** The README's runtime attachments (binary vault files). */
export const BIN = ['_attachments/graf.png', '_attachments/Smlouva.pdf'];

type Scenario = { name: string; req: GraphRequestDto; nodes: [string, number][]; edges: string[]; styles: Record<string, string>; total: number; unfiltered: number; hidden: number; truncated: boolean; typeCounts: number[] };
export type Golden = { typeOrder: string[]; nodes: Record<string, Omit<GraphNodeDto, 'depth'>>; edges: Record<string, GraphEdgeDto>; edgeOrder: string[]; scenarios: Scenario[] };

export function golden(): Golden {
  return JSON.parse(readFileSync(join(FX, 'graph-golden/expected.json'), 'utf8')) as Golden;
}
/** A scenario as the GraphResultDto it stands for (graph-golden/README.md). */
export function expand(g: Golden, s: Scenario): GraphResultDto {
  return {
    nodes: s.nodes.map(([k, depth]) => ({ ...g.nodes[k], depth }) as GraphNodeDto),
    edges: s.edges.map((id) => ({ ...g.edges[id], ...(s.styles[id] ? { style: s.styles[id] as GraphEdgeDto['style'] } : {}) })),
    total: s.total, unfiltered: s.unfiltered, hidden: s.hidden, truncated: s.truncated,
    typeCounts: g.typeOrder.map((k, i) => [k, s.typeCounts[i]] as [string, number]),
  };
}
export function scenario(name: string): GraphResultDto {
  const g = golden();
  const s = g.scenarios.find((x) => x.name === name);
  if (!s) throw new Error(`setup: golden scenario ${name}`);
  return expand(g, s);
}

/** The type definitions of the fixture that name relations (D-971): projekt and schůzka. */
export const RELATION_NAMES = [
  { key: 'projekt', attributes: [{ key: 'vlastník', name: 'Vlastník' }, { key: 'podklady', name: 'Podklady' }, { key: 'termín', name: 'Termín' }, { key: 'poznámka', name: 'Poznámka' }] },
  { key: 'schůzka', attributes: [{ key: 'datum', name: 'Datum' }, { key: 'účastníci', name: 'Účastníci' }, { key: 'projekt', name: 'Projekt' }] },
  { key: 'osoba', attributes: [{ key: 'firma', name: 'Firma' }] },
  { key: 'task', attributes: [] },
  { key: 'page', attributes: [] },
];

export const PLAN = 'Pages/Plán čtvrtletí.md';
export const node = (r: GraphResultDto, key: string) =>
  r.nodes.find((n) => ('path' in n.id ? n.id.path : `tag:${n.id.tag}`) === key.normalize('NFC'));

/** A synthetic result shaped like the hub's Rozcestník at depth 2 (150 kept nodes, 149 edges; fixture README). */
export function hubLike(): GraphResultDto {
  const two = (n: number) => String(n).padStart(2, '0');
  const mk = (title: string, depth: number, degree: number, n: number): GraphNodeDto => ({
    id: { path: `Pages/Hub/${title}.md` }, objectId: `01JBGR000000000000000H${String(n).padStart(4, '0')}`, path: `Pages/Hub/${title}.md`,
    title, typeKey: 'page', depth, degree, tagKey: null, color: null,
  });
  const nodes: GraphNodeDto[] = [mk('Rozcestník', 0, 40, 1)];
  const edges: GraphEdgeDto[] = [];
  const link = (a: GraphNodeDto, b: GraphNodeDto) => edges.push({ a: a.id, b: b.id, style: 'link', ways: [{ kind: 'link', from: a.id, key: null }] });
  const spokes: GraphNodeDto[] = [];
  for (let n = 1; n <= 40; n++) { const s = mk(`Paprsek ${two(n)}`, 1, 4, 1 + n); spokes.push(s); nodes.push(s); link(nodes[0], s); }
  for (let n = 1; n <= 40; n++) for (const [i, x] of ['a', 'b', 'c'].entries()) {
    if (x === 'c' && n > 29) continue;
    const u = mk(`Uzel ${two(n)}-${x}`, 2, x === 'c' ? 1 : 16, 41 + 3 * (n - 1) + i + 1);
    nodes.push(u); link(spokes[n - 1], u);
  }
  return { nodes, edges, total: 161, unfiltered: 161, hidden: 0, truncated: true, typeCounts: [['page', 161]] };
}

// ------------------------------------------------------------------------------------------------ slice GL
// Slice GL (docs/acceptance/graph.md part six; docs/contracts/v1-graph.md §21.7): the overlay
// tests/fixtures/vaults/graph-hubs (without its README and its `expected/` folder, which holds the golden file, not a
// vault file) and the README's runtime sets Souhvězdí and Přístav, byte for byte. Never committed as files.

/** The overlay `graph-hubs/` as NFC paths → text (the README and `expected/` left out). */
export function hubsFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  const root = join(FX, 'graph-hubs');
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const rel = relative(root, p).normalize('NFC');
      if (rel === 'README.md' || rel === 'expected' || rel.startsWith('expected/')) continue;
      if (statSync(p).isDirectory()) { walk(p); continue; }
      files[rel] = readFileSync(p, 'utf8');
    }
  };
  walk(root);
  return files;
}
const glFile = (id: string, title: string, body: string) =>
  `---\nid: 01JBGL0000000000000000${id}\ntype: page\ntitle: ${title}\ncreated: 2026-10-01T10:00:00+02:00\nmodified: 2026-10-01T10:00:00+02:00\n---\n${body}\n`;
const two = (n: number) => String(n).padStart(2, '0');
const three = (n: number) => String(n).padStart(3, '0');
/** Souhvězdí (graph-hubs README): a centre, 10 hubs `Hvězda 01`…`10` with 13 leaves each, 9 `Mlhovina NN`. */
export function souhvezdiFiles(): Record<string, string> {
  const f: Record<string, string> = {};
  const put = (name: string, id: number, body: string) => { f[`Pages/Souhvězdí/${name}.md`.normalize('NFC')] = glFile(`S${three(id)}`, name, body); };
  put('Souhvězdí', 0, Array.from({ length: 10 }, (_, i) => `[[Hvězda ${two(i + 1)}]]`).join(' '));
  for (let nn = 1; nn <= 10; nn++) {
    put(`Hvězda ${two(nn)}`, nn, Array.from({ length: 13 }, (_, i) => `[[Hvězda ${two(nn)}-${two(i + 1)}]]`).join(' '));
    for (let mm = 1; mm <= 13; mm++) put(`Hvězda ${two(nn)}-${two(mm)}`, 10 + 13 * (nn - 1) + mm, 'Konec.');
  }
  for (let nn = 1; nn <= 9; nn++) put(`Mlhovina ${two(nn)}`, 140 + nn, `[[Hvězda ${two(nn)}]] [[Hvězda ${two(nn + 1)}]]`);
  return f;
}
/** Přístav (graph-hubs README; D-2961): a ring of 11 depth-1 nodes, Kotva and Maják heavy. */
export function pristavFiles(): Record<string, string> {
  const f: Record<string, string> = {};
  const put = (name: string, id: number, body: string) => { f[`Pages/Přístav/${name}.md`.normalize('NFC')] = glFile(`P${three(id)}`, name, body); };
  const boje = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `[[Bóje ${from + i}]]`).join(' ');
  put('Přístav', 0, `[[Kotva]] [[Maják]] ${boje(1, 9)}`);
  put('Kotva', 1, `${boje(1, 5)} [[Maják]]`);
  put('Maják', 2, boje(6, 9));
  for (let n = 1; n <= 9; n++) put(`Bóje ${n}`, 2 + n, 'Konec.');
  return f;
}

// ------------------------------------------------------------------------------------------------ slice GL tags as nodes
// docs/acceptance/graph.md part six "Tags as nodes", "Fixtures"; docs/contracts/v1-graph.md §21.12.9: the runtime note
// Dlouhý štítek (never committed) and the Tag type edits of the copy's `.tegg/types/tag.yml`.

export const DLOUHY_STITEK = 'Pages/Dlouhý štítek.md';
export const LONG_TAG = 'rozpočtové-plánování-na-rok-2027';
/** Dlouhý štítek, byte for byte (LF, one final newline); `nfd` writes the `tags:` line's value in NFD bytes. */
export function dlouhyStitekFiles(o: { nfd?: boolean } = {}): Record<string, string> {
  const tag = o.nfd ? LONG_TAG.normalize('NFD') : LONG_TAG;
  return { [DLOUHY_STITEK.normalize('NFC')]: `---\ntype: page\ntags: [${tag}]\n---\nSouvisí s [[Plán čtvrtletí]].\n` };
}
export const TAG_TYPE_FILE = '.tegg/types/tag.yml';
/** Rewrites the `icon:` / `color:` line of the copy's `.tegg/types/tag.yml` (the fixture's file from `new-empty`). */
export function setTagType(files: Record<string, string>, o: { icon?: string; color?: string }) {
  const text = files[TAG_TYPE_FILE];
  if (text === undefined) throw new Error(`setup: ${TAG_TYPE_FILE} in the vault`);
  let out = text;
  for (const [key, value] of [['icon', o.icon], ['color', o.color]] as const) {
    if (value === undefined) continue;
    const re = new RegExp(`^${key}: .*$`, 'm');
    if (!re.test(out)) throw new Error(`setup: ${TAG_TYPE_FILE} has a ${key}: line`);
    out = out.replace(re, `${key}: ${value}`);
  }
  files[TAG_TYPE_FILE] = out;
}
