// Slices G1 and G2 (docs/contracts/v1-graph.md §5, §6, §15): what the full view (GraphPage) and the right panel
// (GraphPanel) share: request timing (§6), zoom limits (D-985), lenient reading of the stored view state (§5: missing or
// invalid values read as defaults), the preview target of a node and the relation names of a phrase (D-982).
import { region } from '../i18n/collate';
import type { PreviewTarget } from '../preview/types';
import type { RelationNames } from './graphModel';
import type { GraphNodeDto, GraphViewStateDto } from './types';

/** D-912: Loading shows only when no answer came this long after the request. */
export const LOADING_AFTER = 300;
/** D-980: vault changes are re-asked after this quiet time. */
export const DEBOUNCE = 300;
/** D-985: ⌘-scroll / pinch zoom limits and step. */
export const ZOOM_MIN = 0.25, ZOOM_MAX = 4, ZOOM_STEP = 1.25;

export const validDepth = (d: unknown): 1 | 2 | 3 => (d === 1 || d === 2 || d === 3 ? d : 1);
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** D-2832: `Size nodes by links` is on unless the stored value is `false`. */
export const sizeOn = (v: GraphViewStateDto | undefined): boolean => v?.sizeByLinks !== false;
export const stemOf = (p: string) => (p.split('/').pop() ?? p).replace(/\.md$/, '');
export const fmt = (n: number) => new Intl.NumberFormat(region() ?? 'en-US').format(n);
/** `f` called once per object (slice GT: a pan redraws 1,000 nodes without building their descriptions again). */
export function once<K extends object, V>(f: (k: K) => V): (k: K) => V {
  const seen = new Map<K, V>();
  return (k) => { let v = seen.get(k); if (v === undefined) { v = f(k); seen.set(k, v); } return v; };
}
export const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `All` / `None` (FR-GRP-02 AC-3): every type of the walk shown or hidden; hidden keys the walk doesn't know are kept
 *  (§5: an unknown stored key is ignored and kept). */
export function typesAfterAll(hidden: string[], known: string[], visible: boolean): string[] {
  const unknown = hidden.filter((k) => !known.includes(k));
  return visible ? unknown : [...unknown, ...known];
}
/** `Show all types`: every known type shown, unknown keys kept. */
export const unknownHidden = (hidden: string[], known: string[]) => hidden.filter((k) => !known.includes(k));

/** The relation Names a phrase uses, from the type definitions (D-971, D-998). */
export function relationNames(types: { key: string }[]): RelationNames {
  return types.map((x) => ({ key: x.key, attributes: ((x as { attributes?: { key: string; name: string }[] }).attributes ?? []).map((a) => ({ key: a.key, name: a.name })) }));
}
/** The slice P preview target of a node (a tag node previews its tag, D-909). */
export const targetOf = (n: GraphNodeDto): PreviewTarget => (n.typeKey === 'tag'
  ? { kind: 'tag', key: n.tagKey ?? n.title, path: n.path ?? '', fragment: null }
  : { kind: 'note', path: n.path ?? '', fragment: null });

/** Slice GR-1 (v1-graph §19.5, D-2855) and slice GP (§20.6, D-2930): the next stored state of one view: `prev` without
 *  `view`, `hiddenKinds` and `preset` (other unknown keys kept, §5), then `patch` (a `preset` in it isn't stored). */
export function nextGraphState(prev: Record<string, unknown> | undefined, patch: Partial<Pick<GraphViewStateDto, 'depth' | 'hiddenTypes' | 'sizeByLinks'>>): GraphViewStateDto {
  const out: Record<string, unknown> = {};
  const dropped = new Set(['view', 'hiddenKinds', 'preset']);
  for (const [k, v] of Object.entries(prev ?? {})) if (!dropped.has(k)) out[k] = v;
  for (const [k, v] of Object.entries(patch)) {
    if (dropped.has(k)) continue;
    if (v === undefined) delete out[k]; else out[k] = v;
  }
  return out as GraphViewStateDto;
}

/** Slice GP (§20.4.6): false when every path is under `.tegg/` and none under `.tegg/types/` (a live change that doesn't
 *  concern the graph re-asks nothing; FR-SYN-03 AC-50). */
export function graphRelevant(paths: string[]): boolean {
  if (!paths.length) return true;
  return paths.some((p) => { const n = p.normalize('NFC'); return !n.startsWith('.tegg/') || n.startsWith('.tegg/types/'); });
}
