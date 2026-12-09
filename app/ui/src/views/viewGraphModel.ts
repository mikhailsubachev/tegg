// Slice GR-2 (docs/contracts/v1-views.md part six §56.1, §57; views.md part seven R247…R251; D-2838…D-2845,
// D-2859…D-2879): the pure model of a Graph display on a type-page view: where Graph is offered and how `view: graph`
// is shown elsewhere, the paths a Graph asks for, the centreless graph model (every node at depth 1, no centre), the
// keyboard order, and the footer, banner and VoiceOver texts. L1-tested without the DOM.
import { t } from '../i18n/catalog';
import { fmt } from '../graph/viewState';
import { sizeStep, type GraphModel, type ModelNode, type NodeKey, type SizeStep } from '../graph/graphModel';
import { markMode, markSize } from '../graph/marks';
import type { GraphAmongNodeDto, GraphAmongResultDto, GraphNodeDto } from '../graph/types';
import type { QueryRowDto, QueryViewKind } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';
import { keepRow } from './tagFilter';

export type Display = QueryViewKind;
/** A view tab, `All <plural>`, a query block, `query/<name>`. */
export type Place = 'tab' | 'all' | 'block' | 'page';
export type AmongNodeDto = GraphAmongNodeDto;
export type AmongResultDto = GraphAmongResultDto;
/** D-2838: the most connected 150 are drawn; `Show all` asks for up to 1,000 (D-2864). */
export const GRAPH_CAP = 150;
export const SHOW_ALL_MAX = 1000;

const nfc = (s: string) => s.normalize('NFC');
const fold = (s: string) => nfc(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
const THREE: Display[] = ['list', 'table', 'wall'];

/** §57.1 (D-2839, D-2840, D-2875, D-2876): Graph is offered on a type page's view tabs and `All <plural>` on the
 *  desktop; blocks, `query/<name>` and the phone offer the three. */
export function offeredDisplays(place: Place, phone: boolean): Display[] {
  return !phone && (place === 'tab' || place === 'all') ? [...THREE, 'graph'] : [...THREE];
}

/** §52.1: the shown display: the effective one, except `graph` drawn as `table` where Graph isn't offered. */
export function shownDisplay(effective: Display, place: Place, phone: boolean): Display {
  return effective === 'graph' && !offeredDisplays(place, phone).includes('graph') ? 'table' : effective;
}

/** A row's tag keys (frontmatter and inline, §24.1), as the view's tag filter reads them. */
const rowTags = (r: QueryRowDto) => r.tags ?? (Array.isArray(r.values.tags) ? r.values.tags : []).map((x) => nfc(String(x)).replace(/^#/, '').toLowerCase());

/** D-2841, D-2861: the results a Graph draws: the rows after the view's text filter (folded title) and tag filter
 *  (all-of, D-518), in row order (the view's order); `limit` never applies (D-2860). */
export function graphPaths(rows: QueryRowDto[], filter: { text: string; tags: string[] }): string[] {
  const q = fold(filter.text.trim());
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (q && !fold(r.title).includes(q)) continue;
    if (!keepRow({ tags: rowTags(r) }, filter.tags)) continue;
    const p = nfc(r.path);
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out;
}

/** A node's key (v1-graph §4): the object id when present, else the path. */
const keyOf = (n: GraphAmongNodeDto): NodeKey => n.objectId ?? nfc(n.path);

/** The node as v1-graph's DTO: depth 1 (styled as depth 1, D-2868), no tag fields. */
function asGraphNode(n: GraphAmongNodeDto): GraphNodeDto {
  const path = nfc(n.path);
  return { id: { path }, objectId: n.objectId, path, title: n.title, typeKey: n.typeKey, depth: 1, degree: n.degree, tagKey: null, color: null };
}

/** §57.3: v1-graph's `GraphModel` without a centre: one node per kept result in the view's order, every node at depth
 *  1, sized by its vault-wide degree when `Size nodes by links` is on (D-2844), tiles up to 14 drawn nodes, dots
 *  above (no pills, D-2841). */
export function amongModel(result: GraphAmongResultDto, opts: { sizeByLinks: boolean }): GraphModel {
  const mode = markMode(result.nodes.length);
  const nodes = [...result.nodes].sort((a, b) => a.index - b.index).map((n): ModelNode => {
    const step: SizeStep = opts.sizeByLinks ? sizeStep(n.degree) : 'default';
    const node = asGraphNode(n);
    return { key: keyOf(n), sortKey: node.path!, node, centre: false, step, size: markSize(step, mode), shape: mode, mode };
  });
  return { centre: null, nodes, edges: result.edges };
}

/** D-2859: degree descending, then the view's order (`index`). */
const byDegree = (a: GraphAmongNodeDto, b: GraphAmongNodeDto) => b.degree - a.degree || a.index - b.index;

/** R121's position order of a Graph display (D-2859): degree descending, then the view's order. */
export function positionOrder(result: GraphAmongResultDto): NodeKey[] {
  return [...result.nodes].sort(byDegree).map(keyOf);
}

/** D-2842: Tab into the canvas lands on the most connected result, ties by the view's order. */
export function firstStop(result: GraphAmongResultDto): NodeKey | null {
  return positionOrder(result)[0] ?? null;
}

/** D-2867: the results with no edge among the drawn ones (paths, NFC, the view's order). */
export function unlinked(result: GraphAmongResultDto): string[] {
  const linked = new Set<string>();
  for (const e of result.edges) {
    if ('path' in e.a) linked.add(nfc(e.a.path));
    if ('path' in e.b) linked.add(nfc(e.b.path));
  }
  return [...result.nodes].sort((a, b) => a.index - b.index).map((n) => nfc(n.path)).filter((p) => !linked.has(p));
}

/** D-2863 (CP-9): `{count} {noun}` of the drawn nodes, ` · {n} not linked to another` when some are, ` · ` the hint of
 *  the Object preview mode. */
export function footerText(result: GraphAmongResultDto, noun: string, mode: 'click' | 'hover' | 'off'): string {
  const parts = [t('viewGraph.footer', { count: result.nodes.length, noun }, fmt)];
  const u = unlinked(result).length;
  if (u > 0) parts.push(t('viewGraph.unlinked', { count: u }, fmt));
  parts.push(t(`viewGraph.hint.${mode}`));
  return parts.join(t('separator.dot'));
}

/** D-2864, R251: the banner over a capped Graph: `tooMany` + `showing` with `Show all` when the total is at most
 *  SHOW_ALL_MAX, else `tooMany` + `tooManyOver`; after `Show all`, `shownAll`; null under the cap. The two sentences are
 *  joined by one space (RT-8). */
export function bannerText(state: { truncated: boolean; showAll: boolean; drawn: number }, total: number, noun: string): { text: string; showAll: boolean } | null {
  if (state.showAll && !state.truncated && total > GRAPH_CAP) return { text: t('viewGraph.shownAll', { count: total, noun }, fmt), showAll: false };
  if (!state.truncated) return null;
  const head = t('viewGraph.tooMany', { count: total, noun }, fmt);
  if (total <= SHOW_ALL_MAX && !state.showAll) return { text: `${head} ${t('viewGraph.showing', { shown: state.drawn }, fmt)}`, showAll: true };
  return { text: `${head} ${t('viewGraph.tooManyOver')}`, showAll: false };
}

/** D-2870: the canvas's accessible name, `Graph of {view}: {count} {noun}` (the drawn count, CP-9). */
export function canvasName(view: string, count: number, noun: string): string {
  return t('viewGraph.canvas', { view, count, noun }, fmt);
}

/** D-2870, FR-UX-08 AC-36: a node's description, `{connections}. {position}.` (`6 connections. 1 of 19.`). */
export function nodeDescription(node: GraphAmongNodeDto, result: GraphAmongResultDto): string {
  const at = positionsOf(result);
  return t('viewGraph.a11y.node', {
    connections: t('graph.connectionsCount', { count: node.degree }, fmt),
    position: t('graph.a11y.position', { index: (at.index.get(keyOf(node)) ?? -1) + 1, total: at.total }, fmt),
  });
}

/** QA review of slice GR, finding 3: one position index per result, so describing every node costs one sort, not one
 *  per node (the canvas describes each node on every render). */
const positions = new WeakMap<GraphAmongResultDto, { index: Map<string, number>; total: number }>();
function positionsOf(result: GraphAmongResultDto): { index: Map<string, number>; total: number } {
  let p = positions.get(result);
  if (!p) {
    const order = positionOrder(result);
    p = { index: new Map(order.map((k, i) => [k, i] as const)), total: order.length };
    positions.set(result, p);
  }
  return p;
}

/** D-2863: the type's name for `Intl.PluralRules('en')` `one`, else its plural, as written. */
export function nounOf(type: Pick<TypeDto, 'name' | 'plural'>, count: number): string {
  return new Intl.PluralRules('en').select(count) === 'one' ? type.name : (type.plural || type.name);
}
