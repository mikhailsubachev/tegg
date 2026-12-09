// Slice AND-5a (docs/contracts/android-graph.md §1, §8.6): GraphPage's request lifecycle (v1-graph §6), extracted
// without behaviour change so the phone's page uses it too: one request in flight (a newer one wins, a late answer is
// dropped), `Cancelled` ignored, `NotReady` keeps the loading state until `index:progress` `done` (D-990, D-1005), the
// 300 ms loading rule (D-912), R110's deleted and error states, an external rename followed by `objectId` (D-981), live
// updates debounced with an equal result not redrawn (D-980), the `graph-request` mark (D-986) and the presets file as
// read (v1-graph §16.2). The desktop asks with `cap: 150`, the phone with `cap: 60` (D-3015).
import { useCallback, useEffect, useRef, useState } from 'react';
import { events, ipc } from '../ipc/client';
import { displayTitle } from './graphModel';
import { DEBOUNCE, LOADING_AFTER, stemOf } from './viewState';
import type { GraphPresetsDto, GraphRequestDto, GraphResultDto } from './types';

const GRAPH_YML = '.tegg/graph.yml';

export type GraphFailure = { kind: 'trash' | 'gone'; title: string };

export type GraphQueryOptions = {
  /** The request; a new value (by identity) asks again. */
  req: GraphRequestDto;
  /** The centre's title once an answer names it. */
  onTitle?: (title: string) => void;
  /** An external rename of the centre: replaces the history entry (D-914). */
  onReplace: (path: string) => void;
  /** The centre was deleted (the page clears its selection). */
  onFailure?: () => void;
};

export type GraphQuery = {
  result: GraphResultDto | null;
  /** The type rows stay while the centre is deleted (its controls are disabled, R110). */
  lastCounts: [string, number][];
  failure: GraphFailure | null;
  loading: boolean;
  /** D-2903: any other error of `graph_neighbourhood`. */
  broken: boolean;
  presets: GraphPresetsDto | null;
  /** A state the preset control wrote (§16.2): it wins over an older read. */
  presetState: (s: GraphPresetsDto) => void;
  /** The drawn result's JSON and its layout key; the layout effect sets it, a live answer equal to it isn't redrawn. */
  shown: React.MutableRefObject<{ json: string; depth: number; sizeKey: string; mode: string } | null>;
};

export function useGraphQuery(o: GraphQueryOptions): GraphQuery {
  const [result, setResult] = useState<GraphResultDto | null>(null);
  const [lastCounts, setLastCounts] = useState<[string, number][]>([]);
  const [failure, setFailure] = useState<GraphFailure | null>(null);
  const [loading, setLoading] = useState(false);
  const [broken, setBroken] = useState(false);
  const [presets, setPresets] = useState<GraphPresetsDto | null>(null);
  const seq = useRef(0);
  const shown = useRef<{ json: string; depth: number; sizeKey: string; mode: string } | null>(null);
  const objectId = useRef<string | null>(null);
  const opts = useRef(o);
  opts.current = o;
  const reqRef = useRef(o.req);
  reqRef.current = o.req;

  const ask = useCallback(async (r: GraphRequestDto, live: boolean) => {
    const my = ++seq.current;
    const timer = window.setTimeout(() => { if (seq.current === my) setLoading(true); }, LOADING_AFTER);
    try {
      void ipc.perfMark('graph-request').catch(() => {}); // NFR-PERF-11 (D-986): the benchmark's start
      const res = await ipc.graphNeighbourhood(r);
      if (seq.current !== my) return;
      window.clearTimeout(timer);
      setLoading(false);
      setFailure(null);
      setBroken(false);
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
      if (err?.kind === 'NotReady') return; // the loading state stays until the index is ready (D-990)
      window.clearTimeout(timer);
      if (err?.kind === 'CentreNotFound' || err?.kind === 'CentreInTrash') {
        // An external rename is followed, never shown as deleted (D-981).
        if (err.kind === 'CentreNotFound' && objectId.current) {
          const moved = await ipc.indexPathById(objectId.current).catch(() => null);
          if (seq.current !== my) return;
          if (moved && moved.normalize('NFC') !== r.centre) { opts.current.onReplace(moved.normalize('NFC')); return; }
        }
        setLoading(false);
        setResult(null);
        shown.current = null;
        opts.current.onFailure?.();
        const title = err.kind === 'CentreInTrash' ? (err.title ?? err.name ?? stemOf(r.centre)) : (result?.nodes.find((n) => n.depth === 0)?.title ?? stemOf(r.centre));
        setFailure({ kind: err.kind === 'CentreInTrash' ? 'trash' : 'gone', title });
        return;
      }
      setLoading(false);
      setBroken(true); // D-2903
    }
  }, [result]);
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => { void askRef.current(o.req, false); }, [o.req]);

  // Presets (§16.2): read on open and on a change of the file.
  const presetSeq = useRef(0);
  const loadPresets = () => {
    const my = ++presetSeq.current;
    ipc.graphPresetsGet().then((s) => { if (presetSeq.current === my) setPresets(s); }, () => {});
  };
  useEffect(() => { loadPresets(); }, []);
  const presetState = (s: GraphPresetsDto) => { presetSeq.current++; setPresets(s); };

  // D-980: every vault change re-asks (debounced); D-990: the end of the first index build too.
  useEffect(() => {
    let timer = 0;
    const again = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { void askRef.current(reqRef.current, true); }, DEBOUNCE); };
    const offA = events.changed((c) => {
      const paths = (c?.paths ?? []).map((x) => x.normalize('NFC'));
      if (paths.includes(GRAPH_YML)) loadPresets();
      // A change to `.tegg/graph.yml` alone reloads the list, never the graph (FR-GRP-02 AC-23).
      if (paths.length && paths.every((x) => x === GRAPH_YML)) return;
      again();
    });
    const offB = events.progress((x) => { if (x.state === 'done') again(); });
    return () => { window.clearTimeout(timer); void offA.then((f) => f()).catch(() => {}); void offB.then((f) => f()).catch(() => {}); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { result, lastCounts, failure, loading, broken, presets, presetState, shown };
}
