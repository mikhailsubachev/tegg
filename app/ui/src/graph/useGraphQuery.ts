// Slice AND-5a (docs/contracts/android-graph.md §1, §8.6): GraphPage's request lifecycle (v1-graph §6), extracted
// without behaviour change so the phone's page uses it too: one request in flight (a newer one wins, a late answer is
// dropped), `Cancelled` ignored, `NotReady` keeps the loading state until `index:progress` `done` (D-990, D-1005), the
// 300 ms loading rule (D-912; an update of the graph on screen keeps the graph instead, D-3594), R110's deleted and error states, an external rename followed by `objectId` (D-981), live
// updates debounced with an equal result not redrawn (D-980) and the `graph-request` mark (D-986). Slice GP (v1-graph
// §20.7, D-2913): no presets; a change re-asks unless every path is portable config outside `.tegg/types/`
// (`graphRelevant`). Every view asks with `cap: GRAPH_DRAWN_MAX` (D-3141).
import { useCallback, useEffect, useRef, useState } from 'react';
import { events, ipc } from '../ipc/client';
import { displayTitle } from './graphModel';
import { DEBOUNCE, LOADING_AFTER, graphRelevant, stemOf } from './viewState';
import type { GraphRequestDto, GraphResultDto, GraphVaultRequestDto } from './types';

/** Slice VG (v1-graph §24.4): the local graph's request, or the vault graph's (no centre). */
export type AnyGraphRequest = GraphRequestDto | GraphVaultRequestDto;
export const isVaultRequest = (r: AnyGraphRequest): r is GraphVaultRequestDto => !('centre' in r);

export type GraphFailure = { kind: 'trash' | 'gone'; title: string };

export type GraphQueryOptions = {
  /** The request; a new value (by identity) asks again. */
  req: AnyGraphRequest;
  /** The centre's title once an answer names it. */
  onTitle?: (title: string) => void;
  /** An external rename of the centre: replaces the history entry (D-914). */
  onReplace: (path: string) => void;
  /** The centre was deleted (the page clears its selection). */
  onFailure?: () => void;
  /** Slice VG (FR-NAV-03 AC-24): an answer kept for Back; given, the first request isn't sent. */
  initial?: GraphResultDto | null;
};

export type GraphQuery = {
  result: GraphResultDto | null;
  /** The type rows stay while the centre is deleted (its controls are disabled, R110). */
  lastCounts: [string, number][];
  failure: GraphFailure | null;
  loading: boolean;
  /** D-2903: any other error of `graph_neighbourhood`. */
  broken: boolean;
  /** The drawn result's JSON and its layout key; the layout effect sets it, a live answer equal to it isn't redrawn. */
  shown: React.MutableRefObject<{ json: string; depth: number; sizeKey: string; mode: string } | null>;
};

export function useGraphQuery(o: GraphQueryOptions): GraphQuery {
  const [result, setResult] = useState<GraphResultDto | null>(o.initial ?? null);
  const [lastCounts, setLastCounts] = useState<[string, number][]>(o.initial?.typeCounts ?? []);
  const [failure, setFailure] = useState<GraphFailure | null>(null);
  const [loading, setLoading] = useState(false);
  const [broken, setBroken] = useState(false);
  const seq = useRef(0);
  const shown = useRef<{ json: string; depth: number; sizeKey: string; mode: string } | null>(null);
  const objectId = useRef<string | null>(null);
  /** The request whose answer `result` holds. */
  const answered = useRef<string | null>(o.initial ? JSON.stringify(o.req) : null);
  const opts = useRef(o);
  opts.current = o;
  const reqRef = useRef(o.req);
  reqRef.current = o.req;

  const ask = useCallback(async (r: AnyGraphRequest, live: boolean) => {
    const my = ++seq.current;
    // D-3594: an update of the picture on screen keeps it, however long the answer takes.
    const key = JSON.stringify(r), keep = live && answered.current === key;
    const timer = keep ? 0 : window.setTimeout(() => { if (seq.current === my) setLoading(true); }, LOADING_AFTER);
    try {
      void ipc.perfMark('graph-request').catch(() => {}); // NFR-PERF-11 (D-986): the benchmark's start
      const res = isVaultRequest(r) ? await ipc.graphVault(r) : await ipc.graphNeighbourhood(r);
      if (seq.current !== my) return;
      window.clearTimeout(timer);
      setLoading(false);
      setFailure(null);
      setBroken(false);
      answered.current = key;
      const centre = res.nodes.find((n) => n.depth === 0);
      if (centre) { objectId.current = centre.objectId; opts.current.onTitle?.(displayTitle(centre)); }
      const json = JSON.stringify(res);
      if (live && shown.current?.json === json) return; // an equal result: no redraw (D-980)
      setResult(res);
      setLastCounts(res.typeCounts);
    } catch (e) {
      if (seq.current !== my) return;
      const err = e as { kind?: string; title?: string; name?: string };
      if (err?.kind === 'Cancelled') return;
      if (err?.kind === 'NotReady') {
        if (keep) setLoading(false);
        return; // the loading state, or the picture (D-3594), stays until the index is ready (D-990)
      }
      window.clearTimeout(timer);
      // A local graph's request (every local request is also a vault one structurally, so the predicate can't narrow it).
      const local = isVaultRequest(r) ? null : (r as GraphRequestDto);
      if (local && (err?.kind === 'CentreNotFound' || err?.kind === 'CentreInTrash')) {
        // An external rename is followed, never shown as deleted (D-981).
        if (err.kind === 'CentreNotFound' && objectId.current) {
          const moved = await ipc.indexPathById(objectId.current).catch(() => null);
          if (seq.current !== my) return;
          if (moved && moved.normalize('NFC') !== local.centre) { opts.current.onReplace(moved.normalize('NFC')); return; }
        }
        setLoading(false);
        setResult(null);
        answered.current = null;
        shown.current = null;
        opts.current.onFailure?.();
        const title = err.kind === 'CentreInTrash' ? (err.title ?? err.name ?? stemOf(local.centre)) : (result?.nodes.find((n) => n.depth === 0)?.title ?? stemOf(local.centre));
        setFailure({ kind: err.kind === 'CentreInTrash' ? 'trash' : 'gone', title });
        return;
      }
      setLoading(false);
      answered.current = null; // the error takes the picture's place
      setBroken(true); // D-2903
    }
  }, [result]);
  const askRef = useRef(ask);
  askRef.current = ask;

  // One request per request object: React's StrictMode (the dev server, D-1882) runs this effect twice on mount, which
  // sent two identical `graph_neighbourhood` calls (phone FR-GRP-01 AC-57: exactly one). A ref survives that re-run.
  const askedFor = useRef<AnyGraphRequest | null>(o.initial ? o.req : null);
  useEffect(() => {
    if (askedFor.current === o.req) return;
    askedFor.current = o.req;
    void askRef.current(o.req, false);
  }, [o.req]);

  // D-980: every vault change re-asks (debounced); D-990: the end of the first index build too.
  useEffect(() => {
    let timer = 0;
    const again = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { void askRef.current(reqRef.current, true); }, DEBOUNCE); };
    const offA = events.changed((c) => {
      const paths = (c?.paths ?? []).map((x) => x.normalize('NFC'));
      // Slice GP (§20.6, D-2914): portable config outside `.tegg/types/` alone never re-asks.
      if (!graphRelevant(paths)) return;
      again();
    });
    const offB = events.progress((x) => { if (x.state === 'done') again(); });
    return () => { window.clearTimeout(timer); void offA.then((f) => f()).catch(() => {}); void offB.then((f) => f()).catch(() => {}); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { result, lastCounts, failure, loading, broken, shown };
}
