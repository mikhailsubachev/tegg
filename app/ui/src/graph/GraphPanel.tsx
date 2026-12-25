// Slice G2 (docs/contracts/v1-graph.md §15; graph-panel.md R114…R117): the right panel's `tabpanel` `Graph` — request
// lifecycle (300 ms loading, latest request wins, debounced live re-query; §6, §15.7), the R115 states, the selection
// and its preview popover beside the panel (§15.4, D-1041), the `Depth and filters` popover (R114) and the way to the
// full view (§15.5). It reuses G1's canvas, filters, model and layout with their panel variants. Its state goes to
// `ui-state.json` (`graph.panel`) through `onState`. Slice "G3 in the panel" (§17; graph-panel-g3.md R125…R128): the
// keyboard map (R126), the hover controller with the popover grace, the descriptions (R121), the footer per Object preview setting
// and R123's commands on the panel (R127). Slice GR-1 (v1-graph §19.4.5): no `View` switch, no List and no connection
// kinds (R246, D-2831); the full view's marks and labels (D-2851); `Size nodes by links` on unless stored `false`
// (D-2832); writes through `nextGraphState` (D-2855); a fresh layout when the mark mode changes (CP-3). Slice GP (§20.2,
// §20.4, §20.7; R252, R254, R255): the toolbar's depth stepper and `Filters` with its count pill, a types-only popover,
// no presets (D-2913); the room layout, the first-paint camera with a 12 px margin and the relayout after a resize.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { events, ipc } from '../ipc/client';
import type { TypeDefDto } from '../ipc/types';
import { typeNameOf } from '../links/icons';
import { usePreview } from '../preview/PreviewProvider';
import { close as closePreview, getCurrent as currentPreview, showsOwnTarget } from '../preview/store';
import type { PreviewTarget } from '../preview/types';
import type { GraphCommandId, GraphStatus } from '../shell/commands';
import { Icon } from '../shell/Icon';
import { SHORTCUTS } from '../shell/registry';
import { GraphCanvas, nodeBox, shapeHalf, type View } from './GraphCanvas';
import { FilterButton } from './FilterButton';
import { GraphFilters } from './GraphFilters';
import { GRAPH_DRAWN_MAX, buildModel, connectionPhrase, displayTitle, layoutMode, nodeDescription, positionOrder, type ModelNode, type NodeKey } from './graphModel';
import { graphHover } from './hover';
import { cancelHoverGrace } from '../preview/hover';
import { ARROWS, graphKeyAction, nearestInDirection } from './keyboard';
import { drawnOf, layoutAttrs, fitBoxes, layoutWithInfo, sameDrawing, type Drawn, type LayoutInfo, type Point } from './layout';
import { PANEL_NARROW_CANVAS, footerText, hiddenTypeCount, panelFit, panelState, stepDepth, type PanelState } from './panelModel';
import { GLIDE_MS, RELAYOUT_DELAY, ROOM_MARGIN, glide } from './room';
import { clusterCamera, clustered, useClusterDrawing } from './useClusterDrawing';
import type { GraphNodeDto, GraphRequestDto, GraphResultDto, GraphViewStateDto, NodeIdDto } from './types';
import { fitted, installCanvasInput, zoomCentre } from './canvasInput';
import { DEBOUNCE, LOADING_AFTER, ZOOM_STEP, fmt, graphRelevant, nextGraphState, once, reduceMotion, sizeOn, relationNames, stemOf, strings, targetOf, typesAfterAll, unknownHidden, validDepth } from './viewState';

/** §15.5: what the panel hands to the full view, on the new history entry. */
export type GraphHandover = { depth: 1 | 2 | 3; select: NodeIdDto | null };

/** What the shell asks of a shown panel graph: `Graph: Depth n` (D-1035) and ⌘⇧G / `Open graph` (R116 rule 3); slice GP:
 *  no preset commands (§20.5). */
export type GraphPanelCommands = {
  depth: (d: 1 | 2 | 3) => void;
  openFull: () => void;
  command: (id: GraphCommandId) => void;
  /** §20.5: no preset state; the shell adds `state` (D-1145). */
  status: () => GraphStatus;
  /** The R115 state shown (AP-972 = D-1142); null before any answer or while a day is pending. */
  state: () => PanelState | null;
};

export type GraphPanelProps = {
  /** The page's object; null path = no file (new/<type>, a virtual day) → R115 No file. */
  centre: { path: string | null; title: string; objectId: string | null };
  vaultPath: string;
  state: GraphViewStateDto;
  onState(next: GraphViewStateDto): void;
  /** Opens a node's object in the centre pane; `byKey` (⌘⏎, ⏎ in hover and Off): the focus goes to its heading. */
  onOpen(node: GraphNodeDto, o?: { byKey?: boolean }): void;
  onOpenFull(handover: GraphHandover): void;
  refresh: number;
  width: number;
  types: TypeDefDto[];
  /** The day's file isn't known yet: nothing is drawn and nothing is asked. */
  pending?: boolean;
  /** `Show local graph` (FR-NAV-05 AC-2): each change focuses the stepper's first enabled button (D-2919). */
  focusTrigger?: number;
  /** The page's own saves (the watcher doesn't report them): subscribe, get the unsubscribe (§15.7). */
  onOwnSave?: (f: () => void) => () => void;
  /** Set while mounted: the shell's commands for the shown panel graph. */
  commandRef?: React.MutableRefObject<GraphPanelCommands | null>;
  /** AP-960 (D-1130): the second Esc puts the focus on the Context panel's `tab` `Graph`. */
  onFocusTab(): void;
};

/** D-1054: a centre change or a live update waits at most this long for a running rename job. */
const JOB_WAIT = 5000;
/** D-1054: the job kinds that move a file and rewrite its links in steps (4C). */
const RENAME_JOBS = new Set(['note-rename']);
/** D-1031: the panel's tighter forces (above 14 nodes; slice GR-1's ring and collision rules are the full view's). */
const PANEL_FORCES = { distance: 72, charge: -150 };
const POPOVER_W = 268;
const GAP = 8;
/** R126 (as R120): the margin a focused node keeps from the canvas's edges after an arrow. */
const PAN_MARGIN = 24;


type Failure = { kind: 'trash' | 'gone'; title: string };
/** The last `Show local graph` that put the focus on the trigger: a later mount of the tab doesn't take it again. */
let focusSeen = 0;
type Shown = { centre: string; objectId: string | null; depth: number; filters: string; json: string; mode: string };

const sameTarget = (a: PreviewTarget, n: GraphNodeDto) => {
  const b = targetOf(n);
  return a.kind === b.kind && (a.kind === 'tag' ? (a.key ?? '').normalize('NFC') === (b.key ?? '').normalize('NFC') : a.path.normalize('NFC') === b.path.normalize('NFC'));
};

export function GraphPanel(p: GraphPanelProps) {
  const centrePath = p.pending ? null : (p.centre.path?.normalize('NFC') ?? null);
  const depth = validDepth(p.state?.depth);
  const depthRef = useRef(depth);
  depthRef.current = depth;
  const hiddenTypes = strings(p.state?.hiddenTypes);
  const sizeByLinks = sizeOn(p.state);
  const filterKey = JSON.stringify([hiddenTypes, sizeByLinks]);

  const [result, setResult] = useState<{ res: GraphResultDto; req: GraphRequestDto } | null>(null);
  const [lastCounts, setLastCounts] = useState<[string, number][]>([]);
  const [error, setError] = useState<'NotReady' | null>(null);
  // D-2903: any other error of `graph_neighbourhood` shows `graph.error` in place of the canvas until an answer comes.
  const [broken, setBroken] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [positions, setPositions] = useState<Map<NodeKey, Point>>(new Map());
  const [entering, setEntering] = useState<Set<NodeKey>>(new Set());
  const [selected, setSelectedState] = useState<NodeKey | null>(null);
  const selRef = useRef<NodeKey | null>(null);
  const setSelected = (k: NodeKey | null) => { selRef.current = k; setSelectedState(k); };
  const [hovered, setHovered] = useState<NodeKey | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, panX: 0, panY: 0 });
  const [height, setHeight] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ left: number; top: number } | null>(null);
  const canvasBox = useRef<HTMLDivElement>(null);
  const content = useRef<SVGGElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const lessRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const allRef = useRef<HTMLButtonElement>(null);
  const seq = useRef(0);
  const shown = useRef<Shown | null>(null);
  /** The last answered centre: its object id (to follow a rename, D-914) and title (the Deleted line). Used only for
   *  that same centre, and reset when the page's centre changes, so a failure never follows the previous centre. */
  const known = useRef<{ centre: string; objectId: string | null; title: string } | null>(null);
  /** The path a rename of the page's centre was followed to (§15.1), until the page's centre changes. */
  const followed = useRef<string | null>(null);
  const centreTitle = useRef(p.centre.title);
  centreTitle.current = p.centre.title;
  const preview = usePreview();
  const mode = preview.mode;
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const types = p.types;
  // G3 in the panel (§17.1): the node with the tab stop (AP-935), the hover ring (AP-942).
  const [focusKey, setFocusKey] = useState<NodeKey | null>(null);
  const [ring, setRing] = useState<{ key: NodeKey; ms: number; seq: number } | null>(null);
  const hadFocus = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const filtersOpenRef = useRef(false);
  filtersOpenRef.current = filtersOpen;

  const canvasW = Math.max(0, Math.round(p.width) - 28);
  const size = height !== null && canvasW > 0 ? { width: canvasW, height } : null;

  const req: GraphRequestDto | null = useMemo(() => (centrePath
    ? { centre: centrePath, depth, hiddenTypes, cap: GRAPH_DRAWN_MAX, showAll: false }
    : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [centrePath, depth, JSON.stringify(hiddenTypes)]);
  const reqRef = useRef(req);
  reqRef.current = req;

  // ------------------------------------------------------------------ the canvas's height (R114: the rest of the tab)
  useLayoutEffect(() => {
    const b = canvasBox.current;
    if (!b) return;
    const measure = () => { if (b.clientHeight > 0) setHeight((h) => (h === b.clientHeight ? h : b.clientHeight)); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);

  // ------------------------------------------------------------------ requests (§6, §15.1)
  /** The request whose answer `result` holds. */
  const answered = useRef<string | null>(null);
  const ask = useCallback(async (r: GraphRequestDto, live: boolean) => {
    const my = ++seq.current;
    // D-3594: an update of the picture on screen keeps it, however long the answer takes.
    const key = JSON.stringify(r), keep = live && answered.current === key;
    const timer = keep ? 0 : window.setTimeout(() => { if (seq.current === my) setWaiting(true); }, LOADING_AFTER);
    try {
      void ipc.perfMark('graph-request').catch(() => {}); // NFR-PERF-11 AC-3 (D-1043)
      const res = await ipc.graphNeighbourhood(r);
      if (seq.current !== my) return;
      window.clearTimeout(timer);
      setWaiting(false);
      setError(null);
      setFailure(null);
      setBroken(false);
      answered.current = key;
      const centre = res.nodes.find((n) => n.depth === 0);
      if (centre) known.current = { centre: r.centre, objectId: centre.objectId ?? (known.current?.centre === r.centre ? known.current.objectId : null), title: displayTitle(centre) };
      setLastCounts(res.typeCounts);
      // An equal result redraws nothing (D-980).
      if (live && shown.current?.json === JSON.stringify(res) && shown.current.centre === r.centre) return;
      setResult({ res, req: r });
    } catch (e) {
      if (seq.current !== my) return;
      const err = e as { kind?: string; title?: string; name?: string };
      if (err?.kind === 'Cancelled') return; // a newer request runs
      window.clearTimeout(timer);
      if (err?.kind === 'NotReady') { setWaiting(false); setError(keep ? null : 'NotReady'); return; } // D-990: Loading until done; D-3594: or the picture
      if (err?.kind === 'CentreNotFound' || err?.kind === 'CentreInTrash') {
        // A rename is followed, never shown as deleted (D-914, D-1039).
        const mine = known.current?.centre === r.centre ? known.current : null;
        if (err.kind === 'CentreNotFound' && mine?.objectId) {
          const moved = await ipc.indexPathById(mine.objectId).catch(() => null);
          if (seq.current !== my) return;
          if (moved && moved.normalize('NFC') !== r.centre) {
            followed.current = moved.normalize('NFC');
            void askRef.current({ ...r, centre: followed.current }, true);
            return;
          }
        }
        setWaiting(false);
        setError(null);
        setBroken(false);
        setResult(null);
        answered.current = null;
        shown.current = null;
        dropSelection();
        const fallback = mine?.title ?? (centreTitle.current || stemOf(r.centre));
        const title = err.kind === 'CentreInTrash' ? (err.title ?? err.name ?? fallback) : fallback;
        setFailure({ kind: err.kind === 'CentreInTrash' ? 'trash' : 'gone', title });
        return;
      }
      setWaiting(false);
      setError(null);
      answered.current = null; // the error takes the picture's place
      setBroken(true); // D-2903
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const askRef = useRef(ask);
  askRef.current = ask;

  // A running job (a rename, FR-GRP-01 AC-41) moves files and rewrites links in steps: a centre change or a live
  // re-ask while it runs waits for its end, so no half-renamed neighbourhood is drawn (at most JOB_WAIT).
  const jobs = useRef(new Set<number>());
  const deferred = useRef<null | { live: boolean; timer: number }>(null);
  const flushDeferred = () => {
    const d = deferred.current;
    if (!d) return;
    deferred.current = null;
    window.clearTimeout(d.timer);
    const r = reqRef.current;
    if (r) void askRef.current(r, d.live);
  };
  const deferIfJob = (live: boolean): boolean => {
    if (jobs.current.size === 0) return false;
    // A centre change waits in the Loading state, never beside the previous centre's graph (D-1054).
    if (!live) { seq.current++; setWaiting(true); }
    const d = deferred.current;
    if (d) { d.live = d.live && live; return true; }
    deferred.current = { live, timer: window.setTimeout(() => { jobs.current.clear(); flushDeferred(); }, JOB_WAIT) };
    return true;
  };
  useEffect(() => {
    const off = events.jobProgress((x) => {
      if (!RENAME_JOBS.has(x.kind)) return;
      if (x.phase === 'done' || x.phase === 'cancelled' || x.phase === 'failed') {
        jobs.current.delete(x.jobId);
        if (jobs.current.size === 0) flushDeferred();
      } else jobs.current.add(x.jobId);
    });
    return () => { void off.then((f) => f()).catch(() => {}); if (deferred.current) window.clearTimeout(deferred.current.timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // One request per change (StrictMode's second run of the effect sends none, FR-GRP-01 AC-40).
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!req) { asked.current = null; seq.current++; setWaiting(false); setError(null); setBroken(false); setFailure(null); setResult(null); answered.current = null; shown.current = null; return; }
    const key = JSON.stringify(req);
    if (asked.current === key) return;
    const prevCentre = asked.current ? (JSON.parse(asked.current) as GraphRequestDto).centre : null;
    asked.current = key;
    if (prevCentre !== null && prevCentre !== req.centre && deferIfJob(false)) return;
    void askRef.current(req, false);
  }, [req]);
  // A centre change (navigation): nothing selected (AC-30); what was known of the previous centre is forgotten.
  const lastCentre = useRef(centrePath);
  useEffect(() => {
    if (lastCentre.current === centrePath) return;
    // A rename of the shown centre (followed already, or the same object) keeps what is known of it (FR-GRP-01 AC-41).
    if (centrePath !== followed.current) known.current = null;
    followed.current = null;
    lastCentre.current = centrePath;
    dropSelection();
    setFiltersOpen(false);
    // A navigation moves the tab stop back to the new centre (FR-UX-03 AC-31).
    setFocusKey(null);
    hadFocus.current = false;
  }, [centrePath]);
  useEffect(() => {
    if (p.centre.objectId && centrePath) known.current = { centre: centrePath, objectId: p.centre.objectId, title: known.current?.title ?? p.centre.title };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.centre.objectId]);
  // D-980: every vault change re-asks (debounced); the shell's refresh tick (own saves) and D-990's `done` too.
  const again = useRef<() => void>(() => {});
  /** The last vault change concerned no graph (§20.4.6): the shell's refresh tick that follows it is skipped too. */
  const irrelevant = useRef(false);
  useEffect(() => {
    let timer = 0;
    again.current = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { const r = reqRef.current; if (r && !deferIfJob(true)) void askRef.current(r, true); }, DEBOUNCE); };
    const offA = events.changed((c) => {
      const paths = (c?.paths ?? []).map((x) => x.normalize('NFC'));
      // Slice GP (§20.4.6, D-2914): portable config outside `.tegg/types/` alone never re-asks.
      if (!graphRelevant(paths)) { irrelevant.current = true; return; }
      irrelevant.current = false;
      again.current();
    });
    const offB = events.progress((x) => { if (x.state === 'done') again.current(); });
    return () => { window.clearTimeout(timer); again.current = () => {}; void offA.then((f) => f()).catch(() => {}); void offB.then((f) => f()).catch(() => {}); };
  }, []);
  useEffect(() => p.onOwnSave?.(() => again.current()), [p.onOwnSave]);
  const lastRefresh = useRef(p.refresh);
  useEffect(() => {
    if (lastRefresh.current === p.refresh) return;
    lastRefresh.current = p.refresh;
    if (irrelevant.current) { irrelevant.current = false; return; }
    again.current();
  }, [p.refresh]);

  // ------------------------------------------------------------------ state of the tab (R115, D-1048)
  // Only an answer for the page's centre (or the path its rename was followed to) is drawn: never the previous centre's.
  const forCentre = !!result && !!centrePath && (result.req.centre === centrePath || result.req.centre === followed.current);
  const res = forCentre ? result!.res : null;
  // The day's file isn't known yet (`daily_view` pending): nothing, never No file (R115).
  const state: ReturnType<typeof panelState> | 'broken' | null = p.pending ? null : broken ? 'broken' : panelState({ path: centrePath, error: failure ? (failure.kind === 'trash' ? 'CentreInTrash' : 'CentreNotFound') : error, waiting, result: res });

  // ------------------------------------------------------------------ model, layout and the first-paint fit (D-1031)
  const model = useMemo(() => (res ? buildModel(res, { sizeByLinks, scale: 'panel' }) : null), [res, sizeByLinks]);
  const sizeReady = !!size;
  const outerSize = size;
  const sizeNowH = () => outerSize?.height ?? 0;
  /** §20.4.7: the size the drawn positions were laid out for (`data-layout-size`). */
  const [laidSize, setLaidSize] = useState<{ width: number; height: number } | null>(null);
  const laidRef = useRef(laidSize);
  /** §21.12.8 (D-2992): the picture last laid out (a glide's target while it runs). */
  const drawn = useRef<Drawn | null>(null);
  /** §21.4.1, §21.6: the drawn positions' layout report (`data-layout-fill`, `data-hub-mode`). */
  const [laidInfo, setLaidInfo] = useState<LayoutInfo | null>(null);
  const gliding = useRef(0);
  const stopGlide = () => { if (gliding.current) cancelAnimationFrame(gliding.current); gliding.current = 0; };
  const firstCamera = (abs: Map<NodeKey, Point>, m: NonNullable<typeof model>, s: { width: number; height: number }): View => {
    return fitted({ zoom: panelFit(abs, fitBoxes(m, (n) => nodeBox(n, 'panel')), s, ROOM_MARGIN.panel, s.width < PANEL_NARROW_CANVAS), panX: 0, panY: 0 });
  };
  const viewNow = useRef(view);
  viewNow.current = view;
  /** Slice GC (§27.5): the drawing of more than 14 nodes. */
  const clusters = useClusterDrawing({
    setPositions, setView, view: () => viewNow.current, selected: () => selRef.current, onReady: () => {}, onPicture: (d) => { drawn.current = d; },
  });
  useEffect(() => {
    if (!result || !res || !model || !sizeReady) return;
    stopGlide();
    // The canvas as it is now: the footer that comes with the graph shortens it in the same commit (Issue 112 g), so a
    // first paint is never laid out for the old box and then laid out again by the resize rule (§20.4.7).
    const boxH = canvasBox.current?.clientHeight ?? 0;
    const size = { width: canvasW, height: boxH > 0 ? boxH : sizeNowH() };
    const r = result.req;
    const json = JSON.stringify(result.res);
    const centreNode = result.res.nodes.find((n) => n.depth === 0);
    const prev = shown.current;
    const sameCentre = !!prev && (prev.centre === r.centre || (!!prev.objectId && prev.objectId === (centreNode?.objectId ?? null)));
    const markMode = layoutMode(model);
    // CP-3 (D-2882): crossing the 14-node limit lays out fresh.
    const sameDepth = sameCentre && prev!.depth === r.depth && prev!.mode === markMode;
    const refit = !sameDepth || prev!.filters !== filterKey;
    if (clustered(model)) {
      const last = drawn.current;
      const kept = !refit && last?.filters === filterKey && last.size.width === size.width && last.size.height === size.height ? last : null;
      if (!kept) drawn.current = null;
      // Never the previous centre's picture, also while the new one is laid out (R115).
      if (!sameCentre) setPositions(new Map());
      shown.current = { centre: r.centre, objectId: centreNode?.objectId ?? null, depth: r.depth, filters: filterKey, json, mode: markMode };
      laidRef.current = size;
      if (!sameCentre || (selRef.current && !model.nodes.some((n) => n.key === selRef.current))) clearSelection(); // D-915
      clusters.draw(model, size, { filters: filterKey, kept, onDrawn: () => {
        if (selRef.current && !model.nodes.some((n) => n.key === selRef.current)) clearSelection();
        setEntering(new Set(kept && !reduceMotion() ? model.nodes.map((n) => n.key).filter((k) => !kept.positions.has(k)) : []));
        setLaidInfo(null);
        setLaidSize(size);
      } });
      return;
    }
    const cx = size.width / 2, cy = size.height / 2;
    let keep: Map<NodeKey, Point> | undefined;
    const kept = sameDepth ? drawn.current : null;
    if (kept) {
      keep = new Map();
      for (const [k, v] of kept.positions) keep.set(k, { x: v.x + cx, y: v.y + cy });
    }
    const { positions: abs, info } = layoutWithInfo(model, size, keep, { ...PANEL_FORCES, scale: 'panel', sameDrawing: sameDrawing(drawn.current, model, size, filterKey) });
    const out = new Map<NodeKey, Point>();
    for (const [k, v] of abs) out.set(k, { x: v.x - cx, y: v.y - cy });
    const fresh = new Set<NodeKey>(sameDepth && !reduceMotion() ? [...out.keys()].filter((k) => !positions.has(k)) : []);
    shown.current = { centre: r.centre, objectId: centreNode?.objectId ?? null, depth: r.depth, filters: filterKey, json, mode: markMode };
    setEntering(fresh);
    drawn.current = drawnOf(model, out, size, filterKey);
    setPositions(out);
    setLaidInfo(info);
    laidRef.current = { width: size.width, height: size.height };
    setLaidSize(laidRef.current);
    // §20.4.5: the first-paint camera (R254's 12 px margin; zoom 1 for a fresh layout).
    if (refit) setView(firstCamera(abs, model, size));
    if (!sameCentre) clearSelection();
    else if (selRef.current && !model.nodes.some((n) => n.key === selRef.current)) clearSelection(); // D-915
    clusters.plain(model);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, model, sizeReady]);
  // §20.4.7 (D-2924): while the canvas's size changes the drawing stays; 150 ms after the last change a fresh layout for
  // the new size, the `graph-relayout` mark and the first-paint camera, the nodes gliding there (at once under Reduce
  // motion). No request, nothing stored.
  const posRef = useRef(positions);
  posRef.current = positions;
  const modelNow = useRef(model);
  modelNow.current = model;
  const sizeNow = useRef(size);
  sizeNow.current = size;
  const relayoutTimer = useRef(0);
  const graphShown = useRef(false);
  graphShown.current = state === 'graph';
  useEffect(() => {
    if (!size || !laidRef.current) return;
    if (size.width === laidRef.current.width && size.height === laidRef.current.height) { window.clearTimeout(relayoutTimer.current); return; }
    window.clearTimeout(relayoutTimer.current);
    // §20.4.7 (FR-GRP-01 AC-72 (2)): while the panel's edge is still dragged the offsets stay; the relayout comes
    // RELAYOUT_DELAY after the drag ends.
    const run = () => {
      // Loading hides the footer, so the canvas is taller for a moment: no new size of the drawing (D-980).
      if (!graphShown.current) return;
      const m = modelNow.current, s = sizeNow.current, laid = laidRef.current;
      if (!m || !s || !shown.current || (laid && laid.width === s.width && laid.height === s.height)) return;
      stopGlide();
      if (clustered(m)) {
        laidRef.current = { width: s.width, height: s.height };
        drawn.current = null;
        clusters.draw(m, s, { filters: shown.current.filters, relayout: true, onDrawn: () => setLaidSize({ width: s.width, height: s.height }) });
        return;
      }
      const cx = s.width / 2, cy = s.height / 2;
      const { positions: abs, info } = layoutWithInfo(m, s, undefined, { ...PANEL_FORCES, scale: 'panel' });
      setLaidInfo(info);
      const to = new Map<NodeKey, Point>();
      for (const [k, v] of abs) to.set(k, { x: v.x - cx, y: v.y - cy });
      drawn.current = drawnOf(m, to, s, shown.current.filters);
      void ipc.perfMark('graph-relayout').catch(() => {});
      laidRef.current = { width: s.width, height: s.height };
      setLaidSize(laidRef.current);
      setView(firstCamera(abs, m, s));
      const from = new Map(posRef.current);
      if (reduceMotion()) { setPositions(to); return; }
      const t0 = performance.now();
      const frame = () => {
        const ms = performance.now() - t0;
        const next = new Map<NodeKey, Point>();
        for (const [k, v] of to) next.set(k, glide(from.get(k) ?? v, v, ms));
        setPositions(next);
        gliding.current = ms < GLIDE_MS ? requestAnimationFrame(frame) : 0;
      };
      frame();
    };
    if (canvasBox.current?.closest('[data-resizing]')) {
      const up = () => { window.clearTimeout(relayoutTimer.current); relayoutTimer.current = window.setTimeout(run, RELAYOUT_DELAY); };
      window.addEventListener('pointerup', up, { capture: true, once: true });
      return () => window.removeEventListener('pointerup', up, { capture: true });
    }
    relayoutTimer.current = window.setTimeout(run, RELAYOUT_DELAY);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size?.width, size?.height]);
  useEffect(() => () => { window.clearTimeout(relayoutTimer.current); stopGlide(); }, []);


  // Issue 112 g (FR-GRP-01 AC-41): the footer shows only beside a graph, so the canvas box changes height with the state.
  // The observer above reports that a frame later, and a graph coming back from Loading was drawn once around the
  // taller box's centre (every node 13 px low) and laid out for it. Measure in the commit that changes the footer.
  // So does the line above 1,000 objects (slice GT, R262).
  const footerShown = state === 'graph' && !!model;
  const cappedShown = state === 'graph' && !!res?.truncated;
  useLayoutEffect(() => {
    const b = canvasBox.current;
    if (b && b.clientHeight > 0) setHeight((h) => (h === b.clientHeight ? h : b.clientHeight));
  }, [footerShown, cappedShown]);

  // ------------------------------------------------------------------ selection and the preview popover (§15.4)
  const lines = (n: GraphNodeDto, r: GraphResultDto): string[] => {
    const first = t('graph.preview.connections', { type: typeNameOf(n.typeKey), count: n.degree });
    const second = connectionPhrase(n, r, relationNames(types));
    return second ? [first, second] : [first];
  };
  const shownLines = useRef<string>('');
  /** The popover beside the panel; `In full graph` hands over the previewed node in every mode (AP-973). */
  const showPreview = (n: GraphNodeDto, el: Element, r: GraphResultDto, origin: 'click' | 'key' | 'hover' = 'click') => {
    const l = lines(n, r);
    shownLines.current = JSON.stringify(l);
    preview.show(targetOf(n), { el: el as HTMLElement }, origin, { placement: 'popover' }, l,
      { label: t('graph.panel.inFullGraph'), run: () => p.onOpenFull({ depth, select: n.id }) });
  };
  /** A click (click mode), ⏎ (click mode) or ⌥Space: select and preview; the focus moves into the popover (AP-961). */
  const select = (n: ModelNode, el: Element, origin: 'click' | 'key' = 'click') => {
    if (!res) return;
    hover.cancel();
    setSelected(n.key);
    setFiltersOpen(false);
    showPreview(n.node, el, res, origin);
  };
  /** Clears the selection and closes its preview (D-1041). Reads only refs and the preview store, so a callback made
   *  at mount (`ask`) calls it safely. */
  function dropSelection() {
    if (selRef.current === null) return;
    setSelected(null);
    setHovered(null); // the pointer still on the node highlights again only once it re-enters
    if (currentPreview()) closePreview('outside');
  }
  const clearSelection = dropSelection;
  // Any close of the preview (Esc, its button, a click outside, a route or tab change) clears the selection (D-1041).
  const cur = preview.current;
  useEffect(() => {
    const k = selRef.current;
    if (!k) return;
    const n = model?.nodes.find((x) => x.key === k);
    if (!cur || !n || !sameTarget(cur.target, n.node)) { setSelected(null); setHovered(null); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);
  // A live update: the previewed node's lines follow (D-982).
  useEffect(() => {
    const k = selRef.current;
    if (!k || !model || !res || !preview.current) return;
    const n = model.nodes.find((x) => x.key === k);
    const el = n && elementOf(n.key);
    if (n && el && JSON.stringify(lines(n.node, res)) !== shownLines.current) showPreview(n.node, el, res, preview.current.origin === 'key' ? 'key' : 'click');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res]);
  // Closing the panel (⌘\, a tab change, the window too narrow) closes the preview it opened (D-1041).
  useEffect(() => () => {
    const c = currentPreview();
    if (selRef.current || (c && 'el' in c.anchor && root.current?.contains(c.anchor.el))) closePreview('outside');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------ hover (R126; §17.4; AP-941 = D-1101, AP-970 = D-1140)
  const modelRef = useRef(model);
  modelRef.current = model;
  const resRef = useRef(res);
  resRef.current = res;
  // The hover host is made once (below), but the panel stays mounted across navigation and depth changes: it reads the
  // latest `showPreview` (and through it the current lines, types, depth and `onOpenFull`), so `In full graph` in a hover
  // preview hands over the current centre and depth (FR-GRP-01 AC-45, D-1143; QA review of G3 in the panel).
  const showPreviewRef = useRef(showPreview);
  showPreviewRef.current = showPreview;
  /** A node's element in the shown view: its `<g>` on the canvas, its row in the List. */
  function elementOf(k: NodeKey): HTMLElement | null {
    return root.current?.querySelector<HTMLElement>(`[data-node-key="${CSS.escape(k)}"]`) ?? null;
  }
  const hover = useMemo(() => graphHover({
    delay: () => previewRef.current.hoverDelay,
    show: (k) => {
      const n = modelRef.current?.nodes.find((x) => x.key === k);
      const el = elementOf(k);
      const r = resRef.current;
      if (n && el && r) showPreviewRef.current(n.node, el, r, 'hover');
    },
    hide: () => { if (currentPreview()?.origin === 'hover') closePreview('outside'); },
    showing: (k) => {
      const c = currentPreview();
      // A link inside the popover replaced its content (D-1170): back on the node, its own preview shows again.
      return !!c && c.origin === 'hover' && 'el' in c.anchor && c.anchor.el === elementOf(k) && showsOwnTarget();
    },
    ring: (k) => {
      if (k === null) { setRing(null); return; }
      setRing((r) => {
        if (r && r.key === k) {
          // The same node: restart its fill from the last movement.
          for (const a of root.current?.querySelector('[data-hover-ring]')?.getAnimations() ?? []) a.currentTime = 0;
          return r;
        }
        return { key: k, ms: previewRef.current.hoverDelay, seq: (r?.seq ?? 0) + 1 };
      });
    },
  }, { grace: 'popover' }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);
  useEffect(() => () => hover.dispose(), [hover]);
  // The popover is a portal of the preview provider: the pointer reaching it is seen on the document (AP-941).
  useEffect(() => {
    let onPopover = false;
    const onOver = (e: PointerEvent) => {
      const now = !!(e.target as Element | null)?.closest?.('[data-preview-popover]');
      if (now !== onPopover) { onPopover = now; hover.area('popover', now); }
    };
    document.addEventListener('pointerover', onOver, true);
    return () => document.removeEventListener('pointerover', onOver, true);
  }, [hover]);
  // A mode change applies to the next pointer input (FR-LNK-12 AC-18).
  useEffect(() => { hover.cancel(); setRing(null); }, [mode, hover]);
  /** AP-970: while `Filters` is open, resting on a node only highlights it (§20.2.2). */
  const layerOpen = () => filtersOpenRef.current;
  const onNodePointer = (n: ModelNode, over: boolean) => {
    if (previewRef.current.mode !== 'hover') return;
    if (!over) { hover.leave(n.key); return; }
    if (layerOpen()) return;
    cancelHoverGrace();
    hover.move(n.key);
  };
  // R126: a click previews in click mode (⌘-click opens, R120); in hover and Off it opens; the centre never opens
  // (D-1042). The second click of a double-click and the double-click after an opening click do nothing more.
  /** The last single click opened the object (hover, Off, ⌘-click): the double-click it starts does nothing more. */
  const clickOpened = useRef(false);
  const openNode = (n: ModelNode, byKey = false) => p.onOpen(n.node, byKey ? { byKey } : undefined);
  const onNodeClick = (n: ModelNode, el: Element, e: React.MouseEvent) => {
    hover.cancel();
    if (e.detail > 1) return;
    clickOpened.current = false;
    if (mode === 'click' && !e.metaKey) { select(n, el); return; }
    if (!n.centre) { clickOpened.current = true; openNode(n); }
  };
  const onDoubleOpen = (n: ModelNode) => {
    hover.cancel();
    if (clickOpened.current) { clickOpened.current = false; return; }
    if (!n.centre) openNode(n);
  };

  // ------------------------------------------------------------------ keyboard (R126; §17.4)
  /** Slice GC: the model on screen; above 14 nodes it follows a new answer once that has its places. */
  const onScreen = model ? clusters.modelFor(model) : null;
  const focusNode = (k: NodeKey | null) => { if (k) elementOf(k)?.focus({ preventScroll: true }); };
  /** Pans the node into view with a 24 px margin, zoom unchanged (instant, also under Reduce motion). */
  const panInto = (k: NodeKey) => {
    const n = onScreen?.nodes.find((x) => x.key === k);
    const pos = positions.get(k);
    if (!n || !pos || !size) return;
    const half = shapeHalf(n, 'panel');
    setView((v) => {
      const sx = size.width / 2 + v.panX + pos.x * v.zoom, sy = size.height / 2 + v.panY + pos.y * v.zoom;
      const hw = half.w * v.zoom, hh = half.h * v.zoom;
      const shift = (c: number, h: number, len: number) => (c - h < PAN_MARGIN ? PAN_MARGIN - (c - h) : c + h > len - PAN_MARGIN ? len - PAN_MARGIN - (c + h) : 0);
      const dx = shift(sx, hw, size.width), dy = shift(sy, hh, size.height);
      return dx || dy ? { ...v, panX: v.panX + dx, panY: v.panY + dy } : v;
    });
  };
  // `+` / `−` zoom around the canvas's centre (D-985).
  const zoomBy = (f: number) => setView((v) => zoomCentre(v, f, size ?? null));
  /** AP-963 (D-1133): `0` returns to the first-paint camera, the centre pinned (§20.4.5). */
  const refit = () => {
    if (!model || !size) return;
    if (clustered(model)) { if (drawn.current) setView(clusters.own(clusterCamera(model, drawn.current.positions, size))); return; }
    const cx = size.width / 2, cy = size.height / 2;
    const abs = new Map<NodeKey, Point>();
    for (const [k, v] of positions) abs.set(k, { x: v.x + cx, y: v.y + cy });
    setView(firstCamera(abs, model, size));
  };
  const onKey = (e: React.KeyboardEvent, n: ModelNode, el: Element) => {
    // Any key with the focus in the graph hides a hover preview; Esc does only that (D-942).
    const hoverShown = currentPreview()?.origin === 'hover';
    hover.cancel();
    if (hoverShown && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return; }
    const action = graphKeyAction(e, mode);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    switch (action) {
      case 'focusDir': {
        if (!onScreen) return;
        const sortKeys = new Map(onScreen.nodes.map((x) => [x.key, x.sortKey]));
        const next = nearestInDirection(positions, n.key, ARROWS[e.key], sortKeys);
        if (next) { focusNode(next); panInto(next); }
        return;
      }
      case 'preview': select(n, el, 'key'); return;
      case 'open': if (!n.centre) openNode(n, true); return; // D-1042: the centre is the page already shown
      case 'centre': return; // AP-962 (D-1132): `C` does nothing in the panel
      case 'zoomIn': zoomBy(ZOOM_STEP); return;
      case 'zoomOut': zoomBy(1 / ZOOM_STEP); return;
      case 'fit': refit(); return;
      case 'escape':
        // 1st: the preview; 2nd (nothing shown): the panel's `Graph` tab (AP-960 = D-1130).
        if (selRef.current || currentPreview()) clearSelectionAndPreview();
        else p.onFocusTab();
        return;
    }
  };
  function clearSelectionAndPreview() {
    if (currentPreview()) closePreview('outside');
    setSelected(null);
  }
  // Esc hides a hover preview wherever the focus is (AP-941); the focus stays.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const c = currentPreview();
      if (!c || c.origin !== 'hover' || !('el' in c.anchor) || !root.current?.contains(c.anchor.el)) return;
      e.preventDefault();
      e.stopPropagation();
      hover.cancel();
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [hover]);
  const onFocusKey = (k: NodeKey | null) => { hadFocus.current = k !== null; setFocusKey(k); };
  // The focused node (or row) disappeared in a redraw: the tab stop, and the focus if it had it, go to the centre.
  useEffect(() => {
    if (!onScreen || !focusKey || onScreen.nodes.some((n) => n.key === focusKey)) return;
    setFocusKey(null);
    const lost = !document.activeElement || document.activeElement === document.body;
    if (hadFocus.current && lost) setTimeout(() => focusNode(onScreen.centre), 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen]);
  const positionIndex = useMemo(() => new Map((res ? positionOrder(res) : []).map((k, i) => [k, i + 1])), [res]);
  const relTypes = useMemo(() => relationNames(types), [types]);
  const describe = useMemo(() => once((n: ModelNode) => (res ? nodeDescription(n.node, res, relTypes, positionIndex.get(n.key) ?? null) : '')), [res, relTypes, positionIndex]);

  // ------------------------------------------------------------------ view state (§15.3, §17.2)
  // D-2855, D-2930: the stored entry without `view`, `hiddenKinds` and `preset`, then the patch; unknown keys stay.
  const write = (patch: Partial<GraphViewStateDto>) => p.onState(nextGraphState(p.state as Record<string, unknown> | undefined, patch));
  const setDepth = (d: 1 | 2 | 3) => { if (d !== depth) write({ depth: d }); };
  const knownTypes = (res?.typeCounts ?? lastCounts).map(([k]) => k);
  const unknown = unknownHidden(hiddenTypes, knownTypes);
  const setType = (key: string, visible: boolean) => write({ hiddenTypes: visible ? hiddenTypes.filter((k) => k !== key) : [...hiddenTypes, key] });
  const setAll = (visible: boolean) => write({ hiddenTypes: typesAfterAll(hiddenTypes, knownTypes, visible) });
  /** D-2911: a stepper press; at a limit (or with the controls off) nothing. */
  const stepBy = (dir: -1 | 1) => { if (triggerOff) return; const d = stepDepth(depth, dir); if (d !== null) setDepth(d); };

  // ------------------------------------------------------------------ to the full view (§15.5)
  const canOpenFull = state !== 'noFile' && state !== 'deleted' && !!centrePath;
  const selectedId = (): NodeIdDto | null => model?.nodes.find((n) => n.key === selRef.current)?.node.id ?? null;
  // The node selected when the button's pointerdown arrived: read before the preview's outside-click close (§15.5).
  const pressed = useRef<NodeIdDto | null | undefined>(undefined);
  const fullBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (fullBtn.current?.contains(e.target as Node)) pressed.current = selectedId(); };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  const openFull = (sel: NodeIdDto | null) => { if (canOpenFull) p.onOpenFull({ depth, select: sel }); };

  // ------------------------------------------------------------------ the shell's commands on the panel (R127, §20.5)
  if (p.commandRef) {
    p.commandRef.current = {
      depth: (d) => setDepth(d),
      openFull: () => openFull(selectedId()),
      command: (id) => {
        if (id === 'depth1' || id === 'depth2' || id === 'depth3') setDepth(Number(id.slice(5)) as 1 | 2 | 3);
      },
      status: () => ({}), // §20.5: App adds `state` from `state()` (D-1145)
      state: () => (state === 'broken' ? 'loading' : state), // D-2903: no graph drawn
    };
  }
  useEffect(() => () => { if (p.commandRef) p.commandRef.current = null; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // ------------------------------------------------------------------ zoom and pan (D-985, D-1031)
  // D-1169: a plain wheel pans, a ⌘- or ctrl-wheel and a pinch zoom around the pointer, and neither the tab panel nor
  // the note behind scrolls; any wheel over the canvas hides a hover popover at once (R126).
  useEffect(() => installCanvasInput({ box: () => canvasBox.current, setView, onInput: () => hover.cancel() }), [hover]);

  // ------------------------------------------------------------------ the `Filters` popover (R252, §20.2)
  const triggerOff = state === 'noLinks' || state === 'noFile' || state === 'deleted' || !!p.pending;
  const placePopover = useCallback(() => {
    const tr = triggerRef.current, pop = popover.current;
    const panel = tr?.closest('.context-panel');
    if (!tr || !panel) return;
    const pr = panel.getBoundingClientRect(), tb = tr.getBoundingClientRect();
    const h = pop?.offsetHeight ?? 0;
    const left = Math.max(GAP, pr.left - GAP - POPOVER_W);
    const top = Math.max(GAP, Math.min(tb.top, window.innerHeight - GAP - h));
    setPopPos((o) => (o && o.left === left && o.top === top ? o : { left, top }));
  }, []);
  useLayoutEffect(() => { if (filtersOpen) placePopover(); });
  useEffect(() => {
    if (!filtersOpen) return;
    // D-2931: at once on `All`, so a key pressed right after the opening goes on from there.
    allRef.current?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      if (popover.current?.contains(e.target as Node) || triggerRef.current?.contains(e.target as Node)) return;
      // §20.2.2: a pointer-down outside closes it and returns the focus to `Filters`.
      setFiltersOpen(false);
      setTimeout(() => triggerRef.current?.focus({ preventScroll: true }), 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      setFiltersOpen(false);
      triggerRef.current?.focus();
    };
    const onResize = () => placePopover();
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersOpen, placePopover]);
  useEffect(() => {
    if (!triggerOff || !filtersOpenRef.current) return;
    // AP-968 (b): the trigger turning aria-disabled with the focus inside puts the focus on the trigger (D-130).
    const inside = !!popover.current?.contains(document.activeElement);
    setFiltersOpen(false);
    if (inside) setTimeout(() => triggerRef.current?.focus(), 0);
  }, [triggerOff]);
  useEffect(() => {
    if (!p.focusTrigger || p.focusTrigger <= focusSeen) return;
    const tick = p.focusTrigger;
    // D-2919: the stepper's first enabled button: `More depth` at depth 1, else `Less depth`.
    const id = setTimeout(() => { focusSeen = tick; (depthRef.current === 1 ? moreRef : lessRef).current?.focus(); }, 0);
    return () => clearTimeout(id);
  }, [p.focusTrigger]);

  // ------------------------------------------------------------------ what to show
  const centreNode = res?.nodes.find((n) => n.depth === 0) ?? null;
  const title = centreNode ? displayTitle(centreNode) : (p.centre.title || (centrePath ? stemOf(centrePath) : ''));
  // D-2917: the hidden types counted against the `Types` rows (kept while loading).
  const hiddenK = hiddenTypeCount(res?.typeCounts ?? lastCounts, hiddenTypes);
  const keys = SHORTCUTS.find((s) => s.command === 'graph.open')?.keys ?? '';
  const needsObject = canOpenFull ? undefined : t('cmd.needsObject');
  const canvasName = state === 'noLinks' ? t('graph.noLinks.canvas', { title }) : t('graph.canvas', { title, count: depth });
  const drawState = state === 'graph' || state === 'noLinks' || state === 'allHidden';
  const showCanvas = drawState && !!model && !!size;
  const openFullText = t('graph.panel.openFullShortcut', { shortcut: keys });
  const filterProps = {
    typeCounts: res?.typeCounts ?? lastCounts, hiddenTypes, sizeByLinks, disabled: false,
    onType: setType, onAll: setAll, onSize: (on: boolean) => write({ sizeByLinks: on }),
  };

  return (
    <div ref={root} role="tabpanel" aria-label={t('tab.graph')} className="panel-body graph-panel">
      <div className="graph-panel-toolbar">
        <div role="group" aria-label={t('graph.depth')} className="graph-stepper" data-graph-stepper="">
          <button type="button" tabIndex={0} ref={lessRef} data-command="graph.panel.lessDepth" aria-label={t('graph.panel.lessDepth')} title={t('graph.panel.lessDepth')}
            aria-disabled={triggerOff || depth === 1 ? 'true' : undefined} onClick={(e) => { e.currentTarget.focus(); stepBy(-1); }}>
            <Icon name="minus" size={14} />
          </button>
          <span role="status" aria-live="polite" data-graph-depth-status="" className="graph-depth-status">{t('graph.panel.depthValue', { depth })}</span>
          <button type="button" tabIndex={0} ref={moreRef} data-command="graph.panel.moreDepth" aria-label={t('graph.panel.moreDepth')} title={t('graph.panel.moreDepth')}
            aria-disabled={triggerOff || depth === 3 ? 'true' : undefined} onClick={(e) => { e.currentTarget.focus(); stepBy(1); }}>
            <Icon name="plus" size={14} />
          </button>
        </div>
        <FilterButton btnRef={triggerRef} open={filtersOpen} hidden={hiddenK} off={triggerOff} onToggle={() => setFiltersOpen((o) => !o)} />
        <span className="graph-panel-spacer" />
        {/* As in G2, no explicit tab stop (WebKit's Tab skips it; ⌘⇧G and the palette reach it): ⇧Tab from the canvas
            goes to the trigger (FR-UX-03 AC-64). */}
        <button type="button" ref={fullBtn} className="graph-panel-full" data-command="graph.open" aria-label={openFullText} title={openFullText}
          aria-disabled={canOpenFull ? undefined : 'true'} aria-description={needsObject}
          onClick={() => { const sel = pressed.current !== undefined ? pressed.current : selectedId(); pressed.current = undefined; openFull(sel); }}>
          <Icon name="external" size={14} />
        </button>
      </div>
      {filtersOpen && (
        <div ref={popover} role="dialog" aria-modal="false" aria-label={t('graph.filtersButton')} className="graph-filters graph-panel-popover" data-graph-filters-popover=""
          style={{ left: popPos?.left ?? -9999, top: popPos?.top ?? 0, width: POPOVER_W }}>
          <GraphFilters {...filterProps} variant="popover" allRef={allRef} />
        </div>
      )}
      {/* R262 (D-3141): only above GRAPH_DRAWN_MAX objects. */}
      {cappedShown && res && (
        <div className="graph-banner graph-panel-capped">
          <span role="status" data-graph-capped="">{t('graph.capped', { shown: res.nodes.length, count: res.total }, fmt)}</span>
          {depth > 1 && res.depthTotals?.[depth - 2] !== undefined && (
            <button type="button" data-command="graph.lowerDepth" className="link-button" tabIndex={0} onClick={() => setDepth((depth - 1) as 1 | 2)}>
              {t('graph.lowerDepth', { depth: depth - 1, count: fmt(res.depthTotals[depth - 2]) })}
            </button>
          )}
        </div>
      )}
      {/* §21.6: the canvas box is the laid-out width (the panel's width less 28 px), so its centre is the layout's. */}
      <div ref={canvasBox} className="graph-panel-canvas" data-graph-canvas="" style={canvasW > 0 ? { width: canvasW, alignSelf: 'flex-start' } : undefined}>
        {showCanvas && (
          <GraphCanvas model={onScreen!} clustered={clustered(onScreen!)} positions={positions} size={size!} layoutSize={laidSize ?? undefined} view={view} onView={setView} scale="panel"
            svgAttrs={{ ...layoutAttrs(laidInfo), ...clusters.attrs }}
            selected={selected} hovered={hovered} onHover={setHovered} entering={entering} contentRef={content} name={canvasName}
            help={t('graph.canvas.help')} describe={describe} focusKey={focusKey} onFocusKey={onFocusKey} ring={mode === 'hover' ? ring : null}
            onKey={(e, n, el) => onKey(e, n, el)} onNodePointer={(n, over) => onNodePointer(n, over)} onPan={() => hover.cancel()}
            onNodeClick={onNodeClick}
            onOpen={onDoubleOpen}
            onEmpty={() => { setFiltersOpen(false); hover.cancel(); clearSelection(); }} />
        )}
        {state === 'noLinks' && <p className="graph-state">{t('graph.noLinks')}</p>}
        {state === 'allHidden' && res && (
          <div className="graph-state">
            <p>{t('graph.allHidden.types', { count: res.hidden }, fmt)}</p>
            <button type="button" data-command="graph.showAllTypes" className="button" onClick={() => write({ hiddenTypes: unknown })}>
              {t('graph.showAllTypes')}
            </button>
          </div>
        )}
        {state === 'loading' && (
          <div className="graph-loading graph-panel-loading">
            <div className="graph-skeleton" data-graph-skeleton="" aria-hidden="true"><span /><span /><span /><span /></div>
            <div role="status">{t('graph.panel.loading')}</div>
          </div>
        )}
        {state === 'broken' && <p role="alert" className="graph-state">{t('graph.error')}</p>}
        {state === 'noFile' && <div className="graph-panel-message"><p>{t('graph.panel.noFile')}</p></div>}
        {state === 'deleted' && failure && (
          <div role="status" className="graph-panel-message">
            <p className="graph-panel-title">{t('graph.deleted')}</p>
            <p>{t(failure.kind === 'trash' ? 'graph.deleted.trash' : 'graph.deleted.gone', { title: failure.title })}</p>
          </div>
        )}
      </div>
      {footerShown && <p className="graph-panel-footer">{footerText(model.nodes.length, mode)}</p>}
    </div>
  );
}
