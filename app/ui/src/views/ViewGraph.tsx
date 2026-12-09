// Slice GR-2 (docs/contracts/v1-views.md part six §56.1, §57, §58.1; views.md part seven R247…R251; D-2838…D-2845,
// D-2859…D-2870, CP-1…CP-9 = D-2886…D-2894): the Graph display of a type page's view tab or `All <plural>`. Only the
// view's results (after its text and tag filters) are drawn, with the edges among them (`graph_among`, D-2845), no
// centre; the most connected 150, `Show all` up to 1,000 (D-2838, D-2864). It reuses v1-graph's canvas, marks, labels,
// hover controller, keyboard map and wheel input; the layout is `layoutAmong` (§57.3). Nothing it does is stored
// (D-2844): no zoom, pan, selection or show-all value; `Size nodes by links` is read from the full view's state.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { t } from '../i18n/catalog';
import { errorKind, events, ipc } from '../ipc/client';
import type { QueryRowDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';
import { typeNameOf } from '../links/icons';
import { usePreview } from '../preview/PreviewProvider';
import { close as closePreview, getCurrent as currentPreview, show as showPreviewIn, showsOwnTarget } from '../preview/store';
import type { PreviewTarget } from '../preview/types';
import { Icon } from '../shell/Icon';
import { installCanvasInput, zoomCentre } from '../graph/canvasInput';
import { GraphCanvas, nodeBox, shapeHalf, type View } from '../graph/GraphCanvas';
import type { ModelNode, NodeKey } from '../graph/graphModel';
import { graphHover } from '../graph/hover';
import { ARROWS, graphKeyAction, nearestInDirection } from '../graph/keyboard';
import type { Point } from '../graph/layout';
import { layoutAmong } from '../graph/layoutAmong';
import { panelFit } from '../graph/panelModel';
import type { GraphAmongResultDto, GraphNodeDto } from '../graph/types';
import { DEBOUNCE, LOADING_AFTER, ZOOM_STEP, targetOf } from '../graph/viewState';
import {
  GRAPH_CAP, SHOW_ALL_MAX, amongModel, bannerText, canvasName, firstStop, footerText, graphPaths, nodeDescription, nounOf, unlinked,
} from './viewGraphModel';

const nfc = (s: string) => s.normalize('NFC');
/** §57.3: the layout runs on this canvas and is drawn around the real canvas's centre (a resize keeps the drawing). */
const LAYOUT = { width: 1200, height: 800 };
/** §57.3 (CP-4 = D-2889): the first-paint fit's margin. */
const FIT_MARGIN = 24;
/** §57.7 (D-2866): the canvas is at least this tall. */
const MIN_HEIGHT = 480;
/** Room kept under the canvas for the footer. */
const FOOTER_ROOM = 36;
/** R120: a node moved to by an arrow is panned into view with this margin. */
const PAN_MARGIN = 24;

export type ViewGraphStatus = { drawn: number; total: number; truncated: boolean; showAll: boolean };
export type ViewGraphApi = { zoom(d: 'in' | 'out' | 'fit'): void; status(): ViewGraphStatus };

// ------------------------------------------------------------------ `window.__TEGG_TEST__.viewGraph()` (§59.1)
type Probe = { usageKey: string; nodes: string[]; edges: [string, string][]; unlinked: string[]; mode: 'tile' | 'dot'; truncated: boolean; total: number; showAll: boolean; zoom: number };
const mounted = new Set<() => Probe | null>();
function installHook() {
  if (typeof window === 'undefined') return;
  const w = window as { __TEGG_TEST__?: Record<string, unknown> };
  if (typeof w.__TEGG_TEST__?.viewGraph === 'function') return;
  w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), viewGraph: () => [...mounted].map((f) => f()).filter((x): x is Probe => x !== null) };
}

const sameTarget = (a: PreviewTarget, n: GraphNodeDto) => {
  const b = targetOf(n);
  return a.kind === b.kind && nfc(a.path) === nfc(b.path);
};
const pathOf = (id: { path: string } | { tag: string } | Record<string, unknown>): string | null => ('path' in id && typeof id.path === 'string' ? nfc(id.path) : null);

export function ViewGraph(p: {
  /** The run's rows after the view's text and tag filters, in the view's order (D-2861). */
  rows: QueryRowDto[];
  /** The tab's name, or `All <plural>` (canvas name, D-2870). */
  viewName: string;
  type: TypeDto;
  types: TypeDto[];
  /** `vaults[…].graph.full.sizeByLinks !== false` (D-2844). */
  sizeByLinks: boolean;
  /** The view's live re-run tick (§57.6). */
  refresh: number;
  /** The usage key for the test hook (`tab:…`, `all:<type>`). */
  usageKey: string;
  /** The view's text and tag filters: `Show all` is kept while they stay (CP-8, §57.2 (4)). */
  filterKey: string;
  onOpen(path: string, how: 'click' | 'key'): void;
  /** The second Esc: the selected view tab (D-2869). */
  onFocusTab(): void;
  apiRef?: Ref<ViewGraphApi | null>;
}) {
  const paths = useMemo(() => graphPaths(p.rows, { text: '', tags: [] }), [p.rows]);
  const pathsKey = paths.join('\n');
  const [showAll, setShowAll] = useState(false);
  const cap = showAll ? SHOW_ALL_MAX : GRAPH_CAP;
  const [result, setResult] = useState<GraphAmongResultDto | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [view, setView] = useState<View>({ zoom: 1, panX: 0, panY: 0 });
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [selected, setSelectedState] = useState<NodeKey | null>(null);
  const selRef = useRef<NodeKey | null>(null);
  /** The selected node's path: a node whose path changed (moved to the trash, renamed) is another result. */
  const selPath = useRef<string | null>(null);
  const setSelected = (k: NodeKey | null, path: string | null = null) => { selRef.current = k; selPath.current = k ? path : null; setSelectedState(k); };
  const [hovered, setHovered] = useState<NodeKey | null>(null);
  const [focusKey, setFocusKey] = useState<NodeKey | null>(null);
  const [ring, setRing] = useState<{ key: NodeKey; ms: number; seq: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const canvasBox = useRef<HTMLDivElement>(null);
  const content = useRef<SVGGElement>(null);
  const seq = useRef(0);
  const shownJson = useRef<string | null>(null);
  const notReady = useRef(false);
  // D-2902, D-2903: any other error shows `graph.error` in place of the canvas, the footer hidden, until an answer comes.
  const [broken, setBroken] = useState(false);
  const preview = usePreview();
  const mode = preview.mode;
  const previewRef = useRef(preview);
  previewRef.current = preview;

  // ------------------------------------------------------------------ requests (§57.2, §57.6)
  const req = useMemo(() => ({ paths, cap }), [pathsKey, cap]); // eslint-disable-line react-hooks/exhaustive-deps
  const reqRef = useRef(req);
  reqRef.current = req;
  const ask = async (r: { paths: string[]; cap: number }) => {
    const my = ++seq.current;
    const timer = window.setTimeout(() => { if (seq.current === my) setWaiting(true); }, LOADING_AFTER);
    try {
      const res = await ipc.graphAmong(r);
      if (seq.current !== my) return; // a late answer of an older request (D-912)
      window.clearTimeout(timer);
      notReady.current = false;
      setWaiting(false);
      setBroken(false);
      // An answer equal to the drawn one redraws nothing (§57.6).
      const json = JSON.stringify([res.nodes, res.edges, res.total, res.truncated]);
      if (shownJson.current === json) return;
      shownJson.current = json;
      setResult(res);
    } catch (e) {
      if (seq.current !== my) return;
      const kind = errorKind(e);
      if (kind === 'Cancelled') return; // a newer request runs
      window.clearTimeout(timer);
      // NotReady: the loading state until `index:progress` `done` asks again (§57.2 (5), D-990).
      if (kind === 'NotReady') { notReady.current = true; setWaiting(true); return; }
      setWaiting(false);
      setBroken(true);
    }
  };
  const askRef = useRef(ask);
  askRef.current = ask;
  // Live changes, the view's re-runs and narrowing ask again 300 ms after the last one (§57.6); the first request and
  // `Show all` ask at once.
  const timer = useRef(0);
  const again = useRef(() => {});
  again.current = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (reqRef.current.paths.length) void askRef.current(reqRef.current); }, DEBOUNCE);
  };
  const askedCap = useRef<number | null>(null);
  useEffect(() => {
    if (!req.paths.length) return; // §57.2 (2): no results, no call
    if (askedCap.current === null || askedCap.current !== req.cap) {
      askedCap.current = req.cap;
      window.clearTimeout(timer.current);
      void ask(req);
      return;
    }
    again.current();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);
  const lastRefresh = useRef(p.refresh);
  useEffect(() => {
    if (lastRefresh.current === p.refresh) return;
    lastRefresh.current = p.refresh;
    again.current();
  }, [p.refresh]);
  useEffect(() => {
    const offA = events.changed(() => again.current());
    const offB = events.progress((x) => { if (x.state === 'done' && notReady.current) again.current(); });
    return () => {
      window.clearTimeout(timer.current);
      void offA.then((f) => f()).catch(() => {});
      void offB.then((f) => f()).catch(() => {});
    };
  }, []);
  // CP-8 (D-2893): `Show all` is dropped when the view's filters change (and with the component: another tab, page).
  const lastFilter = useRef(p.filterKey);
  useEffect(() => {
    if (lastFilter.current === p.filterKey) return;
    lastFilter.current = p.filterKey;
    setShowAll(false);
    fitted.current = false;
  }, [p.filterKey]);

  // ------------------------------------------------------------------ model and layout (§57.3)
  const model = useMemo(() => (result ? amongModel(result, { sizeByLinks: p.sizeByLinks }) : null), [result, p.sizeByLinks]);
  const dtoOf = useMemo(() => new Map((result?.nodes ?? []).map((n) => [n.objectId ?? nfc(n.path), n])), [result]);
  /** Positions around the canvas centre (GraphCanvas draws them from its centre, plus the pan). CP-5: fresh each time. */
  const positions = useMemo(() => {
    const out = new Map<NodeKey, Point>();
    if (!model) return out;
    for (const [k, v] of layoutAmong(model, LAYOUT)) out.set(k, { x: v.x - LAYOUT.width / 2, y: v.y - LAYOUT.height / 2 });
    return out;
  }, [model]);
  /** D-2868: label ranks' ties by degree, then the view's order. */
  const order = useMemo(() => {
    const idx = new Map((result?.nodes ?? []).map((n) => [n.objectId ?? nfc(n.path), n.index]));
    return (a: ModelNode, b: ModelNode) => b.node.degree - a.node.degree || (idx.get(a.key) ?? 0) - (idx.get(b.key) ?? 0);
  }, [result]);
  const unlinkedPaths = useMemo(() => (result ? unlinked(result) : []), [result]);

  // ------------------------------------------------------------------ the canvas's size (§57.7, D-2866)
  useLayoutEffect(() => {
    const b = canvasBox.current;
    if (!b) return;
    const measure = () => {
      const r = b.getBoundingClientRect();
      const width = Math.round(b.clientWidth);
      const height = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - Math.max(0, r.top) - FOOTER_ROOM));
      if (width <= 0) return;
      setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(b);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  // ------------------------------------------------------------------ camera (CP-4 = D-2889; D-2844)
  const fitView = (): View | null => {
    if (!model || !size) return null;
    const cx = size.width / 2, cy = size.height / 2;
    const abs = new Map<NodeKey, Point>();
    for (const [k, v] of positions) abs.set(k, { x: v.x + cx, y: v.y + cy });
    const boxes = new Map(model.nodes.map((n) => [n.key, nodeBox(n)]));
    return { zoom: panelFit(abs, boxes, size, FIT_MARGIN), panX: 0, panY: 0 };
  };
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (fitted.current || !model || !size) return;
    const v = fitView();
    if (!v) return;
    fitted.current = true;
    setView(v);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, size]);
  const refit = () => { const v = fitView(); if (v) setView(v); };
  const zoomBy = (f: number) => setView((v) => zoomCentre(v, f, size));

  // ------------------------------------------------------------------ perf mark (§57.2 (1), NFR-PERF-11 AC-4)
  const readyMarked = useRef(false);
  useEffect(() => {
    if (readyMarked.current || !model || !size || !fitted.current) return;
    readyMarked.current = true;
    requestAnimationFrame(() => requestAnimationFrame(() => { void ipc.perfMark('graph-ready').catch(() => {}); }));
  }, [model, size, view]);

  // ------------------------------------------------------------------ selection and the preview (§57.4, CP-3)
  const lines = (n: GraphNodeDto) => [t('graph.preview.connections', { type: typeNameOf(n.typeKey), count: n.degree })];
  /** The node element the last preview opened from here is anchored to. */
  const anchorEl = useRef<Element | null>(null);
  const showPreview = (n: GraphNodeDto, el: Element, origin: 'click' | 'key' | 'hover') => {
    anchorEl.current = el;
    if (origin === 'key') {
      // FR-UX-03 AC-65 (2): ⏎ and ⌥Space preview with the focus kept on the node.
      showPreviewIn(targetOf(n), { el: el as HTMLElement }, 'key', { placement: 'popover' }, lines(n), { keepFocus: true });
      return;
    }
    preview.show(targetOf(n), { el: el as HTMLElement }, origin, { placement: 'popover' }, lines(n));
  };
  const select = (n: ModelNode, el: Element, origin: 'click' | 'key') => {
    hover.cancel();
    setSelected(n.key, n.node.path ? nfc(n.node.path) : null);
    showPreview(n.node, el, origin);
  };
  const clearSelection = () => {
    setSelected(null);
    setHovered(null);
    if (currentPreview()) closePreview('outside');
  };
  // Any close of the preview clears the selection (as v1-graph D-1041).
  const cur = preview.current;
  useEffect(() => {
    const k = selRef.current;
    if (!k) return;
    const n = model?.nodes.find((x) => x.key === k);
    if (!cur || !n || !sameTarget(cur.target, n.node)) { setSelected(null); setHovered(null); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);
  // A live update: a selected node that is gone clears the selection and closes its preview (§57.6).
  useEffect(() => {
    // The preview's node was drawn no more (its file moved to the trash, it left the results): close it at once.
    const c = currentPreview();
    if (model && c && 'el' in c.anchor && c.anchor.el === anchorEl.current && !c.anchor.el.isConnected) { setSelected(null); closePreview('outside'); return; }
    const k = selRef.current;
    if (!k || !model) return;
    const n = model.nodes.find((x) => x.key === k);
    if (!n || (n.node.path ? nfc(n.node.path) : null) !== selPath.current) clearSelection();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  // Leaving the view (another tab, display or route) closes the preview it opened (§57.4).
  useEffect(() => () => {
    const c = currentPreview();
    if (selRef.current || (c && 'el' in c.anchor && root.current?.contains(c.anchor.el))) closePreview('outside');
  }, []);

  // ------------------------------------------------------------------ hover (R120; v1-graph §17.4)
  const modelRef = useRef(model);
  modelRef.current = model;
  const showPreviewRef = useRef(showPreview);
  showPreviewRef.current = showPreview;
  function elementOf(k: NodeKey): HTMLElement | null {
    return root.current?.querySelector<HTMLElement>(`[data-node-key="${CSS.escape(k)}"]`) ?? null;
  }
  const hover = useMemo(() => graphHover({
    delay: () => previewRef.current.hoverDelay,
    show: (k) => {
      const n = modelRef.current?.nodes.find((x) => x.key === k);
      const el = elementOf(k);
      if (n && el) showPreviewRef.current(n.node, el, 'hover');
    },
    hide: () => { if (currentPreview()?.origin === 'hover') closePreview('outside'); },
    showing: (k) => {
      const c = currentPreview();
      return !!c && c.origin === 'hover' && 'el' in c.anchor && c.anchor.el === elementOf(k) && showsOwnTarget();
    },
    ring: (k) => {
      if (k === null) { setRing(null); return; }
      setRing((r) => {
        if (r && r.key === k) {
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
  useEffect(() => {
    let onPopover = false;
    const onOver = (e: PointerEvent) => {
      const now = !!(e.target as Element | null)?.closest?.('[data-preview-popover]');
      if (now !== onPopover) { onPopover = now; hover.area('popover', now); }
    };
    document.addEventListener('pointerover', onOver, true);
    return () => document.removeEventListener('pointerover', onOver, true);
  }, [hover]);
  useEffect(() => { hover.cancel(); setRing(null); }, [mode, hover]);
  const onNodePointer = (n: ModelNode, over: boolean) => {
    if (previewRef.current.mode !== 'hover') return;
    if (!over) { hover.leave(n.key); return; }
    hover.move(n.key);
  };
  // R120: a click previews in click mode (⌘-click opens); in hover and Off it opens; a double-click opens.
  const clickOpened = useRef(false);
  const openNode = (n: ModelNode, how: 'click' | 'key') => { if (n.node.path) p.onOpen(nfc(n.node.path), how); };
  const onNodeClick = (n: ModelNode, el: Element, e: React.MouseEvent) => {
    hover.cancel();
    if (e.detail > 1) return;
    clickOpened.current = false;
    if (mode === 'click' && !e.metaKey) { select(n, el, 'click'); return; }
    clickOpened.current = true;
    openNode(n, 'click');
  };
  const onDoubleOpen = (n: ModelNode) => {
    hover.cancel();
    if (clickOpened.current) { clickOpened.current = false; return; }
    openNode(n, 'click');
  };
  useEffect(() => installCanvasInput({ box: () => canvasBox.current, setView, onInput: () => hover.cancel() }), [hover]);

  // ------------------------------------------------------------------ keyboard (§57.4; D-2842, D-2869)
  const focusNode = (k: NodeKey | null) => { if (k) elementOf(k)?.focus({ preventScroll: true }); };
  const panInto = (k: NodeKey) => {
    const n = model?.nodes.find((x) => x.key === k);
    const pos = positions.get(k);
    if (!n || !pos || !size) return;
    const half = shapeHalf(n);
    setView((v) => {
      const sx = size.width / 2 + v.panX + pos.x * v.zoom, sy = size.height / 2 + v.panY + pos.y * v.zoom;
      const hw = half.w * v.zoom, hh = half.h * v.zoom;
      const shift = (c: number, h: number, len: number) => (c - h < PAN_MARGIN ? PAN_MARGIN - (c - h) : c + h > len - PAN_MARGIN ? len - PAN_MARGIN - (c + h) : 0);
      const dx = shift(sx, hw, size.width), dy = shift(sy, hh, size.height);
      return dx || dy ? { ...v, panX: v.panX + dx, panY: v.panY + dy } : v;
    });
  };
  const onKey = (e: React.KeyboardEvent, n: ModelNode, el: Element) => {
    const hoverShown = currentPreview()?.origin === 'hover';
    hover.cancel();
    if (hoverShown && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return; }
    const action = graphKeyAction(e, mode);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    switch (action) {
      case 'focusDir': {
        if (!model) return;
        const sortKeys = new Map(model.nodes.map((x) => [x.key, x.sortKey]));
        const next = nearestInDirection(positions, n.key, ARROWS[e.key], sortKeys);
        if (next) { focusNode(next); panInto(next); }
        return;
      }
      case 'preview': select(n, el, 'key'); return;
      case 'open': openNode(n, 'key'); return;
      case 'centre': return; // D-2842: `C` does nothing (no route change, no history entry)
      case 'zoomIn': zoomBy(ZOOM_STEP); return;
      case 'zoomOut': zoomBy(1 / ZOOM_STEP); return;
      case 'fit': refit(); return;
      case 'escape':
        // 1st: the preview, the focus kept; 2nd (nothing shown): the selected view tab (D-2869).
        if (selRef.current || currentPreview()) clearSelection();
        else p.onFocusTab();
        return;
    }
  };
  // Esc hides a hover preview wherever the focus is; the focus stays.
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
  // D-2842: the tab stop is the most connected result (ties by the view's order) until a node took the focus.
  const stop = focusKey && model?.nodes.some((n) => n.key === focusKey) ? focusKey : (result ? firstStop(result) : null);

  // ------------------------------------------------------------------ the hook and the shell's api
  const probe = useRef<() => Probe | null>(() => null);
  probe.current = () => (result ? {
    usageKey: p.usageKey,
    nodes: [...result.nodes].sort((a, b) => a.index - b.index).map((n) => nfc(n.path)),
    edges: result.edges.map((e) => [pathOf(e.a as never), pathOf(e.b as never)]).filter((x): x is [string, string] => !!x[0] && !!x[1]),
    unlinked: unlinkedPaths, mode: model?.nodes[0]?.shape === 'dot' ? 'dot' : 'tile', truncated: result.truncated, total: result.total, showAll, zoom: view.zoom,
  } : null);
  useEffect(() => {
    installHook();
    const f = () => probe.current();
    mounted.add(f);
    return () => { mounted.delete(f); };
  }, []);
  const statusRef = useRef<ViewGraphStatus>({ drawn: 0, total: 0, truncated: false, showAll: false });
  statusRef.current = { drawn: result?.nodes.length ?? 0, total: result?.total ?? 0, truncated: !!result?.truncated, showAll };
  useEffect(() => {
    const api: ViewGraphApi = {
      zoom: (d) => { if (d === 'fit') refit(); else zoomBy(d === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP); },
      status: () => statusRef.current,
    };
    if (typeof p.apiRef === 'function') p.apiRef(api);
    else if (p.apiRef) (p.apiRef as React.MutableRefObject<ViewGraphApi | null>).current = api;
  });

  // ------------------------------------------------------------------ drawing (§58.1)
  const drawn = result?.nodes.length ?? 0;
  const drawnNoun = nounOf(p.type, drawn);
  const banner = result ? bannerText({ truncated: result.truncated, showAll, drawn }, result.total, nounOf(p.type, result.total)) : null;
  const loading = waiting && !result;
  return (
    <div ref={root} className="view-graph" data-view-graph-root="" data-preview-side="beside" /* CP-3, D-2888: the preview sits beside the node */>
      {banner && !broken && (
        <div role="status" className="graph-banner view-graph-banner" data-graph-banner="">
          <span>{banner.text}</span>
          {banner.showAll && (
            <button type="button" tabIndex={0} className="text-button" data-command="graph.showAll"
              onClick={() => { setShowAll(true); fitted.current = false; }}>
              {t('graph.showAll')}
            </button>
          )}
        </div>
      )}
      <div ref={canvasBox} className="graph-canvas view-graph-canvas" style={{ height: size?.height ?? MIN_HEIGHT }}>
        {broken && <p role="alert" className="graph-state">{t('graph.error')}</p>}
        {model && size && !broken && (
          <GraphCanvas model={model} positions={positions} size={size} view={view} onView={setView}
            selected={selected} hovered={hovered} onHover={setHovered} entering={NO_ENTER} contentRef={content}
            name={canvasName(p.viewName, drawn, drawnNoun)} help={t('viewGraph.canvas.help')}
            describe={(n) => { const d = dtoOf.get(n.key); return d && result ? nodeDescription(d, result) : ''; }}
            focusKey={stop} onFocusKey={(k) => setFocusKey(k)} ring={mode === 'hover' ? ring : null}
            onKey={(e, n, el) => onKey(e, n, el)} onNodePointer={(n, over) => onNodePointer(n, over)} onPan={() => hover.cancel()}
            onNodeClick={onNodeClick} onOpen={onDoubleOpen} onEmpty={() => { hover.cancel(); clearSelection(); }}
            order={order} svgAttrs={{ 'data-view-graph': '' }} />
        )}
        {loading && (
          <div className="graph-loading">
            <div className="graph-skeleton" data-graph-skeleton="" aria-hidden="true"><span /><span /><span /><span /></div>
            <div role="status">{t('graph.loading')}</div>
          </div>
        )}
        <div className="graph-zoom">
          <button type="button" className="icon-button" data-command="graph.zoomIn" aria-label={t('graph.zoomIn')} title={t('graph.zoomIn')} onClick={() => zoomBy(ZOOM_STEP)}><Icon name="plus" size={14} /></button>
          <button type="button" className="icon-button" data-command="graph.zoomOut" aria-label={t('graph.zoomOut')} title={t('graph.zoomOut')} onClick={() => zoomBy(1 / ZOOM_STEP)}><Icon name="minus" size={14} /></button>
          <button type="button" className="icon-button" data-command="graph.fit" aria-label={t('graph.fit')} title={t('graph.fit')} onClick={refit}><Icon name="focus" size={14} /></button>
        </div>
      </div>
      {result && !broken && <p role="status" className="view-graph-footer" data-graph-footer="">{footerText(result, drawnNoun, mode)}</p>}
    </div>
  );
}

const NO_ENTER = new Set<NodeKey>();
