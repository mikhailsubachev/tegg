// Slice G1 (docs/contracts/v1-graph.md §3, §4, §6; graph.md R109…R113): the `graph/<path>` route: the request
// lifecycle (a newer request wins, a late answer is dropped), the full view's state (D-993), the 300 ms loading rule
// (D-912), the R110 states, the cap's banner, live updates (D-980), the node's lines in its preview (D-982) and the
// `Filters` button and its popover at every width (D-3155). Its state goes to `ui-state.json` through `onView`. G3 (v1-graph §16): the keyboard (R120), the
// hover controller and the hint per Object preview setting (FR-LNK-12). Slice GR-1 (v1-graph §19.4.5): no `Graph` /
// `List` switch and no connection kinds (R246, D-2831); `Size nodes by links` on unless stored `false` (D-2832); every
// write through `nextGraphState` (D-2855); a fresh layout when the mark mode changes (CP-3, D-2882). Slice GP (§20.3,
// §20.4, §20.7; R253…R255): no preview column, the popover beside the node's mark following the camera, no presets
// (D-2913), the room layout, the first-paint camera as `Fit` (D-2934) and the relayout after a resize (D-2924). Slice VG
// (§24.4; graph-vault.md R272): with `path: null` the page is the graph of the vault: `graph_vault`, no centre, no depth,
// no Recenter, `Local graph` in the preview, a fresh layout on every filter change (D-3366).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { chipIcon, chipTypes, typeNameOf } from '../links/icons';
import { usePreview } from '../preview/PreviewProvider';
import { close as closePreview, getCurrent, repositionPreview, show as showInStore, showsOwnTarget } from '../preview/store';
import type { GraphCommandId, GraphStatus } from '../shell/commands';
import { Icon } from '../shell/Icon';
import { GraphCanvas, nodeBox, shapeHalf, type View } from './GraphCanvas';
import { FilterButton } from './FilterButton';
import { GraphFilters } from './GraphFilters';
import { GRAPH_DRAWN_MAX, buildModel, connectionPhrase, displayTitle, headingCount, hiddenText, layoutMode, nodeDescription, positionOrder, sortKey, type ModelNode, type NodeKey } from './graphModel';
import { graphHover } from './hover';
import { cancelHoverGrace } from '../preview/hover';
import { ARROWS, graphKeyAction, nearestInDirection } from './keyboard';
import { drawnOf, layoutAttrs, fitBoxes, layoutWithInfo, sameDrawing, type Drawn, type LayoutInfo, type Point } from './layout';
import { hiddenTypeCount, panelFit } from './panelModel';
import { GLIDE_MS, RELAYOUT_DELAY, ROOM_MARGIN, glide } from './room';
import { clusterCamera, clustered, useClusterDrawing } from './useClusterDrawing';
import { fitted, installCanvasInput, zoomCentre } from './canvasInput';
import { ZOOM_STEP, fmt, nextGraphState, once, reduceMotion, sizeOn, relationNames, stemOf, strings, targetOf, typesAfterAll, unknownHidden, validDepth } from './viewState';
import type { GraphViewStateDto, NodeIdDto } from './types';
import { keepVault, keptVault, vaultChanges } from './vaultKept';
import { useGraphQuery, type AnyGraphRequest } from './useGraphQuery';
import { PageHeading } from '../phone/PageHeading';

/** D-3155: the filters popover's width (as the panel's) and its gap to the button and the window's edges. */
const POPOVER_W = 268;
const GAP = 8;
/** R120: the margin a focused node keeps from the canvas's edges after an arrow. */
const PAN_MARGIN = 24;

/** Positions per centre, depth, mark mode and canvas size for this session (never stored, D-913, D-2924): Back shows the
 *  picture it left. */
const placed = new Map<string, Drawn>();
/** `C` (R120): the next graph page focuses its centre once drawn. */
let focusCentreNext = false;

export type GraphNav = {
  /** Opens a node's object (double-click, D-970: in the current view). */
  open: (n: ModelNode) => void;
  /** `Center graph here` / `Recenter`: pushes `graph/<path>` (D-914). */
  centre: (path: string) => void;
  /** An external rename of the centre: replaces the entry (D-914). */
  replace: (path: string) => void;
  back: () => void;
};

export type GraphPageProps = {
  /** `null`: the graph of the vault (slice VG, §24.4). */
  path: string | null;
  /** The vault's name in the vault graph's heading (R272). */
  vaultName?: string;
  /** Slice VG: the vault's path, which keys the kept record (§24.3). */
  vaultPath?: string;
  view: GraphViewStateDto | undefined;
  onView: (next: GraphViewStateDto) => void;
  heading: React.RefObject<HTMLHeadingElement | null>;
  nav: GraphNav;
  onTitle: (title: string) => void;
  commandRef: React.RefObject<((id: GraphCommandId) => void) | null>;
  /** §20.5: what the palette's graph commands read (no preset state). */
  statusRef: React.RefObject<(() => GraphStatus) | null>;
  /** Slice G2 (v1-graph §15.5, D-1037): the panel's hand-over on this history entry: its depth overrides
   *  `graph.full.depth` for the entry only; its node is selected and previewed once drawn (D-2928). */
  handover?: { depth: 1 | 2 | 3; select: NodeIdDto | null } | null;
  /** A depth change on an entry with a hand-over: the entry keeps what was last seen. */
  onHandoverDepth?: (d: 1 | 2 | 3) => void;
  /** Slice VG (FR-NAV-03 AC-24): reached by Back or Forward; the vault graph shows the answer and camera it was left with. */
  byHistory?: boolean;
};


export function GraphPage(p: GraphPageProps) {
  const vault = p.path === null;
  const centrePath = p.path?.normalize('NFC') ?? '';
  /** The key of this page's pictures in `placed` (a path can't start with NUL). */
  const placeKey = vault ? '\u0000vault' : centrePath;
  const depth = vault ? 1 : p.handover ? validDepth(p.handover.depth) : validDepth(p.view?.depth);
  const hiddenTypes = strings(p.view?.hiddenTypes);
  const sizeByLinks = sizeOn(p.view);
  const keepScope = `mac\n${(p.vaultPath ?? '').normalize('NFC')}`;
  /** Slice VG (FR-NAV-03 AC-24): on Back or Forward, the vault graph as it was left. Read once, at mount. */
  const restore = useRef(vault ? keptVault(keepScope, !!p.byHistory, JSON.stringify([hiddenTypes, sizeByLinks])) : null);
  const [positions, setPositions] = useState<Map<NodeKey, Point>>(new Map());
  const [entering, setEntering] = useState<Set<NodeKey>>(new Set());
  const [selected, setSelected] = useState<NodeKey | null>(null);
  const [hovered, setHovered] = useState<NodeKey | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, panX: 0, panY: 0 });
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // G3: the node with the tab stop (AP-935) and the hover ring (AP-942).
  const [focusKey, setFocusKey] = useState<NodeKey | null>(null);
  const [ring, setRing] = useState<{ key: NodeKey; ms: number; seq: number } | null>(null);
  const hadFocus = useRef(false);
  // Read once, on the first render of this page (an older page re-rendering must not take it).
  const focusCentre = useRef<boolean | null>(null);
  if (focusCentre.current === null) { focusCentre.current = focusCentreNext; focusCentreNext = false; }
  const root = useRef<HTMLDivElement>(null);
  const canvasBox = useRef<HTMLDivElement>(null);
  const content = useRef<SVGGElement>(null);
  const allRef = useRef<HTMLButtonElement>(null);
  const [popPos, setPopPos] = useState<{ left: number; top: number } | null>(null);
  /** §20.4.7: the size the drawn positions were laid out for (`data-layout-size`). */
  const [laidSize, setLaidSize] = useState<{ width: number; height: number } | null>(null);
  const laidRef = useRef(laidSize);
  /** §21.12.8 (D-2992): the picture last laid out (a glide's target while it runs). */
  const drawn = useRef<Drawn | null>(null);
  /** §21.4.1, §21.6: the drawn positions' layout report (`data-layout-fill`, `data-hub-mode`). */
  const [laidInfo, setLaidInfo] = useState<LayoutInfo | null>(null);
  const gliding = useRef(0);
  const stopGlide = () => { if (gliding.current) cancelAnimationFrame(gliding.current); gliding.current = 0; };
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const preview = usePreview();
  const mode = preview.mode;
  const previewRef = useRef(preview);
  previewRef.current = preview;
  // v1-graph §3: `route-ready:graph/<path>` once the first graph or state has painted.
  const routeMarked = useRef(false);
  const markRoute = () => {
    if (routeMarked.current) return;
    routeMarked.current = true;
    void ipc.perfMark(vault ? 'route-ready:graph' : `route-ready:graph/${centrePath}`).catch(() => {});
  };

  // FR-GRP-01 AC-55 (D-2845): the walk follows every kind; the request holds no kinds.
  const req: AnyGraphRequest = useMemo(() => (vault ? { hiddenTypes } : { centre: centrePath, depth, hiddenTypes, cap: GRAPH_DRAWN_MAX, showAll: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vault, centrePath, depth, JSON.stringify(hiddenTypes)]);

  // ------------------------------------------------------------------ requests (§6): useGraphQuery (android-graph §1)
  const q = useGraphQuery({ req, onTitle: p.onTitle, onReplace: (path) => p.nav.replace(path), onFailure: () => setSelected(null), initial: restore.current?.result });
  const { result, lastCounts, failure, loading, broken, shown } = q;
  useEffect(() => { if (failure) requestAnimationFrame(() => markRoute()); });
  // G3 build note: the mark goes with the commit that first shows the result's heading count, so a test that saw the
  // heading has seen the mark too (the graph itself is drawn by the next commit; `graph-ready` keeps its frame wait).
  useLayoutEffect(() => { if (result || failure) markRoute(); }, [result, failure]);

  // ------------------------------------------------------------------ sizes
  useLayoutEffect(() => {
    const measure = () => {
      const b = canvasBox.current;
      if (b && b.clientWidth > 0 && b.clientHeight > 0) setSize((s) => (s && s.width === b.clientWidth && s.height === b.clientHeight ? s : { width: b.clientWidth, height: b.clientHeight }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (canvasBox.current) ro.observe(canvasBox.current);
    return () => ro.disconnect();
  }, []);

  // ------------------------------------------------------------------ model and layout
  const model = useMemo(() => (result ? buildModel(result, { sizeByLinks }) : null), [result, sizeByLinks]);
  /** §20.4.5: the first-paint camera, the centre at the canvas's centre (R254's 24 px margin; zoom 1 for a fresh layout). */
  const firstCamera = (abs: Map<NodeKey, Point>, m: NonNullable<typeof model>, s: { width: number; height: number }): View =>
    fitted({ zoom: panelFit(abs, fitBoxes(m, (n) => nodeBox(n)), s, ROOM_MARGIN.full), panX: 0, panY: 0 });
  const viewNow = useRef(view);
  viewNow.current = view;
  /** Slice GC (§27.5): the drawing of more than 14 nodes; `placed` keeps its picture as the others'. */
  const pictureKey = useRef('');
  const clusters = useClusterDrawing({
    setPositions, setView, view: () => viewNow.current, selected: () => selectedRef.current, onReady: markRoute,
    onPicture: (d) => { drawn.current = d; placed.set(pictureKey.current, d); },
  });
  const filterKey = JSON.stringify([hiddenTypes, sizeByLinks]);
  const shownFilters = useRef<string | null>(null);
  // Slice VG (FR-NAV-03 AC-24): what Back shows again.
  // R273: `at` is the change count when this answer arrived, so a record kept after a later change still reads as old.
  const resultAt = useMemo(() => vaultChanges(), [result]);
  useEffect(() => { if (vault && result) keepVault(keepScope, { result, view: clusters.resting(view), filters: filterKey, at: resultAt }); }, [vault, result, view, filterKey, keepScope, resultAt]);
  const sizeReady = !!size;
  const sizeNow0 = useRef(size);
  sizeNow0.current = size;
  useEffect(() => {
    if (!result || !sizeNow0.current || !model) return;
    stopGlide();
    // The canvas as it is now (a banner that comes with the result shortens it in the same commit): never laid out for
    // the old box and then again by the resize rule (§20.4.7).
    const cb = canvasBox.current;
    let size = sizeNow0.current;
    if (cb && cb.clientWidth > 0 && cb.clientHeight > 0 && (cb.clientWidth !== size.width || cb.clientHeight !== size.height)) {
      size = { width: cb.clientWidth, height: cb.clientHeight };
      setSize(size);
    }
    const json = JSON.stringify(result);
    const markMode = layoutMode(model);
    const sizeKey = `${size.width}x${size.height}`;
    const key = `${placeKey}\n${depth}\n${markMode}\n${sizeKey}`;
    const prev = shown.current;
    if (clustered(model)) {
      // §27.6: a vault change keeps the places, as does a picture of this session (Back, a depth shown before); a filter,
      // depth or size change and a first paint lay out fresh.
      const live = !!prev && prev.depth === depth && prev.mode === markMode && shownFilters.current === filterKey;
      const last = live ? (drawn.current?.size.width === size.width && drawn.current.size.height === size.height ? drawn.current : null) : placed.get(key);
      const kept = last && last.filters === filterKey ? last : null;
      const back = !prev ? restore.current : null;
      restore.current = null;
      const laid = { width: size.width, height: size.height };
      if (!kept) drawn.current = null;
      pictureKey.current = key;
      shown.current = { json, depth, sizeKey, mode: markMode };
      shownFilters.current = filterKey;
      laidRef.current = laid;
      if (selectedRef.current && !model.nodes.some((n) => n.key === selectedRef.current)) clearSelection();
      clusters.draw(model, size, { filters: filterKey, kept, camera: live ? undefined : back?.view ?? 'fit', onDrawn: () => {
        // selected on the old picture while the new one was laid out
        if (selectedRef.current && !model.nodes.some((n) => n.key === selectedRef.current)) clearSelection();
        setEntering(new Set(kept && live && !reduceMotion() ? model.nodes.map((n) => n.key).filter((k) => !kept.positions.has(k)) : []));
        setLaidInfo(null);
        setLaidSize(laid);
      } });
      return;
    }
    // Same centre, depth and mark mode: the nodes that stay keep their place (a filter change or a live update, D-913);
    // a new depth or a first paint: the session's last picture of it, else a fresh layout. CP-3 (D-2882): crossing the
    // 14-node limit lays out fresh, the picture a new open gives.
    // Slice VG (D-3366): in the vault graph a filter change, either way, lays out fresh at any size.
    const kept = (prev && prev.depth === depth && prev.mode === markMode ? drawn.current : placed.get(key)) ?? null;
    const keep = vault && kept && kept.filters !== filterKey ? null : kept;
    const rel = new Map<NodeKey, Point>();
    if (keep) for (const [k, v] of keep.positions) rel.set(k, { x: v.x + size.width / 2, y: v.y + size.height / 2 });
    const { positions: abs, info } = layoutWithInfo(model, size, keep ? rel : undefined, { sameDrawing: sameDrawing(keep, model, size, filterKey) });
    const out = new Map<NodeKey, Point>();
    for (const [k, v] of abs) out.set(k, { x: v.x - size.width / 2, y: v.y - size.height / 2 });
    const fresh = new Set<NodeKey>(prev && prev.depth === depth && !reduceMotion() ? [...out.keys()].filter((k) => !positions.has(k)) : []);
    drawn.current = drawnOf(model, out, size, filterKey);
    placed.set(key, drawn.current);
    // §20.4.5: the first-paint camera on a first paint, a depth, mark mode or filter change; not on a live update.
    const refit = !prev || prev.depth !== depth || prev.mode !== markMode || shownFilters.current !== filterKey;
    shown.current = { json, depth, sizeKey, mode: markMode };
    shownFilters.current = filterKey;
    setEntering(fresh);
    setPositions(out);
    setLaidInfo(info);
    laidRef.current = { width: size.width, height: size.height };
    setLaidSize(laidRef.current);
    // Slice VG (FR-NAV-03 AC-24): Back to the vault graph keeps the camera it was left with.
    if (refit) setView(!prev && restore.current ? restore.current.view : firstCamera(abs, model, size));
    restore.current = null;
    if (selected && !model.nodes.some((n) => n.key === selected)) clearSelection();
    clusters.plain(model);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, model, sizeReady]);

  // §20.4.7 (D-2924): while the canvas's size changes the drawing stays; 150 ms after the last change a fresh layout for
  // the new size, the `graph-relayout` mark and the first-paint camera, the nodes gliding there (at once under Reduce
  // motion). No request, nothing stored; the selection and its popover stay.
  const posRef = useRef(positions);
  posRef.current = positions;
  const modelNow = useRef(model);
  modelNow.current = model;
  const sizeNow = useRef(size);
  sizeNow.current = size;
  const relayoutTimer = useRef(0);
  useEffect(() => {
    if (!size || !laidRef.current) return;
    window.clearTimeout(relayoutTimer.current);
    if (size.width === laidRef.current.width && size.height === laidRef.current.height) return;
    relayoutTimer.current = window.setTimeout(() => {
      const m = modelNow.current, s = sizeNow.current, laid = laidRef.current;
      if (!m || !s || !shown.current || (laid && laid.width === s.width && laid.height === s.height)) return;
      stopGlide();
      if (clustered(m)) {
        const laid = { width: s.width, height: s.height };
        const sizeKey = `${s.width}x${s.height}`;
        pictureKey.current = `${placeKey}\n${shown.current.depth}\n${shown.current.mode}\n${sizeKey}`;
        shown.current = { ...shown.current, sizeKey };
        laidRef.current = laid;
        drawn.current = null;
        clusters.draw(m, s, { filters: shownFilters.current ?? filterKey, relayout: true, onDrawn: () => setLaidSize(laid) });
        return;
      }
      const cx = s.width / 2, cy = s.height / 2;
      const { positions: abs, info } = layoutWithInfo(m, s, undefined, {});
      setLaidInfo(info);
      const to = new Map<NodeKey, Point>();
      for (const [k, v] of abs) to.set(k, { x: v.x - cx, y: v.y - cy });
      const sizeKey = `${s.width}x${s.height}`;
      drawn.current = drawnOf(m, to, s, shownFilters.current ?? filterKey);
      placed.set(`${placeKey}\n${shown.current.depth}\n${shown.current.mode}\n${sizeKey}`, drawn.current);
      shown.current = { ...shown.current, sizeKey };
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
    }, RELAYOUT_DELAY);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size?.width, size?.height]);
  useEffect(() => () => { window.clearTimeout(relayoutTimer.current); stopGlide(); }, []);

  // ------------------------------------------------------------------ selection and preview (D-982, D-983)
  const lines = useCallback((n: ModelNode) => {
    if (!result) return [];
    const first = t('graph.preview.connections', { type: typeNameOf(n.node.typeKey), count: n.node.degree });
    const second = connectionPhrase(n.node, result, relationNames(chipTypes()));
    return second ? [first, second] : [first];
  }, [result]);
  const centreable = (n: ModelNode) => !n.centre && !!n.node.path;
  /** §20.3.2: the node's mark, the popover's anchor (D-2926). */
  const markOf = (k: NodeKey): HTMLElement | null => elementOf(k)?.querySelector<HTMLElement>('[data-node-mark]') ?? null;
  /** §20.3.2: slice P's popover beside the node's mark (`data-preview-side="beside"` on the canvas), with D-982's lines,
   *  `Center graph here` and `Open`; the focus returns to the node's `g`. */
  const showPreview = (n: ModelNode, _el: Element | null, origin: 'click' | 'hover' | 'key' = 'click') => {
    const mark = markOf(n.key);
    if (!mark) return;
    showInStore(targetOf(n.node), { el: mark }, origin, { placement: 'popover' }, lines(n),
      { returnFocus: () => elementOf(n.key)?.focus({ preventScroll: true }), relocate: () => markOf(n.key) },
      vault
        // R272: `Local graph` opens `graph/<path>`; a virtual tag (no path) has none.
        ? (n.node.path ? { label: t('graphVault.localGraph'), disabled: false, run: () => p.nav.centre(n.node.path!) } : undefined)
        : { label: t('graph.centerHere'), disabled: !centreable(n), run: () => { if (centreable(n)) p.nav.centre(n.node.path!); } });
  };
  const select = (n: ModelNode, el: Element | null, origin: 'click' | 'key' = 'click') => {
    setSelected(n.key);
    setFiltersOpen(false);
    showPreview(n, el, origin);
  };
  function clearSelection() {
    setSelected(null);
    if (getCurrent()) closePreview('outside');
  }
  // Slice G2 (§15.5), GP (D-2928): the hand-over's node is selected and its popover shown (`origin: 'key'`) once drawn.
  const handed = useRef(false);
  useEffect(() => {
    const want = p.handover?.select;
    if (handed.current || !model || positions.size === 0) return;
    handed.current = true;
    if (!want) return;
    const n = model.nodes.find((x) => x.sortKey === sortKey(want));
    if (!n) return;
    const el = elementOf(n.key);
    if (el) { clusters.adopt(n.key); select(n, el, 'key'); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, positions]);
  // The preview closed by itself (its close button): the selection goes too.
  const hadPreview = useRef(false);
  const paletteSel = useRef<NodeKey | null>(null);
  useEffect(() => {
    if (preview.current) hadPreview.current = true;
    else if (hadPreview.current) {
      hadPreview.current = false;
      // The focus left the page (the palette opened over it): `Graph: Recenter` from there still acts on this node.
      const away = !root.current?.contains(document.activeElement);
      paletteSel.current = away && selected ? selected : null;
      // Slice VG (FR-GRP-04 AC-8 (2)): the Filters popover replaces the preview; the node stays selected.
      if (selected && !(vault && filtersPress.current === selected)) setSelected(null);
      filtersPress.current = null;
    }
  }, [preview.current]);
  // A live update or a filter change: the selected node's lines follow (D-982).
  const shownLines = useRef('');
  useEffect(() => {
    const c = getCurrent();
    if (!selected || !model || !c) return;
    const n = model.nodes.find((x) => x.key === selected);
    if (!n) return;
    const l = JSON.stringify(lines(n));
    if (l === shownLines.current) return;
    shownLines.current = l;
    showPreview(n, null, c.origin === 'key' ? 'key' : 'click');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);
  // §20.3.3 (D-2926): the popover follows its node after every camera change, glide frame and redraw; it closes once the
  // node's mark has left the canvas's visible rectangle.
  useLayoutEffect(() => {
    const c = getCurrent();
    if (!c || !('el' in c.anchor) || !root.current?.contains(c.anchor.el)) return;
    const box = canvasBox.current?.getBoundingClientRect();
    const m = c.anchor.el.getBoundingClientRect();
    if (box && (m.right < box.left || m.left > box.right || m.bottom < box.top || m.top > box.bottom)) { clearSelection(); return; }
    repositionPreview();
  });
  // FR-GRP-06 AC-18 (2): a depth change keeps the popover when the node stays drawn. The depth button's pointer-down
  // closes it as a press outside (slice P AC-11), so the selection is read first and shown again once redrawn.
  const reopen = useRef<NodeKey | null>(null);
  /** Slice VG: the selection when `Filters` was pressed (its popover closes the preview). */
  const filtersPress = useRef<NodeKey | null>(null);
  const pressedSel = useRef<NodeKey | null | undefined>(undefined);
  const depthRef = useRef(depth);
  depthRef.current = depth;
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      // `Recenter` acts on the node selected when its pointer-down came, before the popover's outside close (as the
      // panel's `Open full view`, §15.5).
      const rc = (e.target as Element | null)?.closest?.('[data-command="graph.recenter"]');
      pressedSel.current = rc && root.current?.contains(rc) ? selectedRef.current : undefined;
      const b = (e.target as Element | null)?.closest?.('[data-command^="graph.depth"]');
      const d = Number(b?.getAttribute('data-command')?.slice('graph.depth'.length));
      const fb = (e.target as Element | null)?.closest?.('[data-graph-filters-button]');
      filtersPress.current = fb && root.current?.contains(fb) ? selectedRef.current : null;
      reopen.current = b && d !== depthRef.current && b.getAttribute('aria-disabled') !== 'true' && root.current?.contains(b) && selectedRef.current && getCurrent() ? selectedRef.current : null;
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);
  useEffect(() => {
    const k = reopen.current;
    if (!k || !model || !positions.size || shown.current?.depth !== depth) return;
    reopen.current = null;
    const n = model.nodes.find((x) => x.key === k);
    const el = n && elementOf(n.key);
    if (n && el) { clusters.adopt(n.key); select(n, el); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions]);
  // A centre change in the same page (a rename followed, D-914) closes the popover and clears the selection.
  const lastCentre = useRef(centrePath);
  useEffect(() => {
    if (lastCentre.current === centrePath) return;
    lastCentre.current = centrePath;
    clearSelection();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centrePath]);
  // A preview this page opened closes when the page goes (route change, AC-18 (5)).
  useEffect(() => () => {
    const c = getCurrent();
    if (c && 'el' in c.anchor && (!c.anchor.el.isConnected || root.current?.contains(c.anchor.el))) closePreview('outside');
  }, []);

  // ------------------------------------------------------------------ hover (R120, AP-941, AP-942)
  const modelRef = useRef(model);
  modelRef.current = model;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  /** The element of a node: its `<g>` on the canvas. */
  function elementOf(k: NodeKey): HTMLElement | null {
    return root.current?.querySelector<HTMLElement>(`[data-node-key="${CSS.escape(k)}"]`) ?? null;
  }
  const hover = useMemo(() => graphHover({
    delay: () => previewRef.current.hoverDelay,
    show: (k) => {
      const n = modelRef.current?.nodes.find((x) => x.key === k);
      const el = elementOf(k);
      if (n && el) showPreview(n, el, 'hover');
    },
    hide: () => { if (getCurrent()?.origin === 'hover') closePreview('outside'); },
    showing: (k) => {
      const c = getCurrent();
      // A link inside the preview replaced its content (D-1170): back on the node, its own preview shows again.
      return !!c && c.origin === 'hover' && 'el' in c.anchor && c.anchor.el === markOf(k) && showsOwnTarget();
    },
    ring: (k) => {
      if (k === null) { setRing(null); return; }
      setRing((r) => {
        if (r && r.key === k) {
          // The same node: restart its fill from the last movement.
          for (const a of document.querySelector('[data-hover-ring]')?.getAnimations() ?? []) a.currentTime = 0;
          return r;
        }
        return { key: k, ms: previewRef.current.hoverDelay, seq: (r?.seq ?? 0) + 1 };
      });
    },
  }, { grace: 'popover' }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);
  useEffect(() => () => hover.dispose(), [hover]);
  // §20.3.4 (D-2927): the popover is a portal of the preview provider: the pointer reaching it is seen on the document.
  const canvasWrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let onPopover = false;
    const onOver = (e: PointerEvent) => {
      const now = !!(e.target as Element | null)?.closest?.('[data-preview-popover]');
      if (now !== onPopover) { onPopover = now; hover.area('popover', now); }
    };
    document.addEventListener('pointerover', onOver, true);
    return () => document.removeEventListener('pointerover', onOver, true);
  }, [hover]);
  // A mode change applies to the next pointer input (FR-LNK-12 AC-13).
  useEffect(() => { hover.cancel(); setRing(null); }, [mode, hover]);
  const onNodePointer = (n: ModelNode, over: boolean) => {
    if (previewRef.current.mode !== 'hover') return;
    if (!over) { hover.leave(n.key); return; }
    if (filtersOpen) return; // AC-51 (6): while the filters are open, a node is only highlighted (as the panel's, AP-970)
    cancelHoverGrace();
    hover.move(n.key);
  };
  // R120: a click previews in click mode; in hover and Off, and with ⌘ in every mode, it opens.
  const onNodeClick = (n: ModelNode, el: Element, e: React.MouseEvent) => {
    hover.cancel();
    if (mode === 'click' && !e.metaKey) select(n, el);
    else p.nav.open(n);
  };

  // ------------------------------------------------------------------ keyboard (R120; §16.5)
  /** Slice GC: the model on screen; above 14 nodes it follows a new answer once that has its places. */
  const onScreen = model ? clusters.modelFor(model) : null;
  const focusNode = (k: NodeKey | null) => {
    if (!k) return;
    elementOf(k)?.focus({ preventScroll: true });
  };
  /** Pans the node into view with a 24 px margin, zoom unchanged (instant: within D-913's 150 ms, and so under
   *  Reduce motion too). */
  const panInto = (k: NodeKey) => {
    const n = onScreen?.nodes.find((x) => x.key === k);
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
    // Any key with the focus in the graph hides a hover preview; Esc does only that (D-942, FR-UX-03 AC-26).
    const hoverShown = getCurrent()?.origin === 'hover';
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
      case 'open': p.nav.open(n); return;
      case 'centre':
        if (!vault && centreable(n)) { focusCentreNext = true; p.nav.centre(n.node.path!); }
        return;
      case 'zoomIn': zoomBy(ZOOM_STEP); return;
      case 'zoomOut': zoomBy(1 / ZOOM_STEP); return;
      case 'fit': fit(); return;
      case 'escape':
        if (selected || getCurrent()) clearSelection();
        else p.heading.current?.focus();
        return;
    }
  };
  const onFocusKey = (k: NodeKey | null) => { hadFocus.current = k !== null; setFocusKey(k); };
  // The focused node disappeared in a redraw: the tab stop, and the focus if it had it, go to the centre (AC-22).
  useEffect(() => {
    if (!onScreen || !focusKey || onScreen.nodes.some((n) => n.key === focusKey)) return;
    setFocusKey(null);
    const lost = !document.activeElement || document.activeElement === document.body;
    if (hadFocus.current && lost) setTimeout(() => focusNode(vault ? onScreen.nodes[0]?.key ?? null : onScreen.centre), 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen]);
  // After `C` the focus lands on the new centre (R120).
  useEffect(() => {
    if (!focusCentre.current || !model?.centre || !positions.size) return;
    const el = elementOf(model.centre);
    if (!el) return;
    focusCentre.current = false;
    el.focus({ preventScroll: true });
  });
  const positionIndex = useMemo(() => new Map((result ? positionOrder(result) : []).map((k, i) => [k, i + 1])), [result]);
  const types = useMemo(() => relationNames(chipTypes()), [result]);
  const describe = useMemo(() => once((n: ModelNode) => (!result ? '' : vault
    ? t('graphVault.a11y.node', { connections: t('graph.connectionsCount', { count: n.node.degree }), position: t('graph.a11y.position', { index: positionIndex.get(n.key) ?? 0, total: result.nodes.length }, fmt) })
    : nodeDescription(n.node, result, types, positionIndex.get(n.key) ?? null))), [result, types, positionIndex, vault]);

  // ------------------------------------------------------------------ view state (D-993)
  // D-2855, D-2930: the stored entry without `view`, `hiddenKinds` and `preset`, then the patch; unknown keys stay.
  // Slice VG (§24.3, FR-STO-07 AC-23): `graph.vault` holds both settings, never a depth.
  const write = (patch: Partial<GraphViewStateDto>) => p.onView(vault
    ? { hiddenTypes: patch.hiddenTypes ?? hiddenTypes, sizeByLinks: patch.sizeByLinks ?? sizeByLinks }
    : nextGraphState(p.view as Record<string, unknown> | undefined, patch));
  const setDepth = (d: 1 | 2 | 3) => {
    if (d === depth) return;
    write({ depth: d });
    if (p.handover) p.onHandoverDepth?.(d);
  };
  const known = (result?.typeCounts ?? []).map(([k]) => k);
  const unknown = unknownHidden(hiddenTypes, known);
  const setType = (key: string, visible: boolean) => write({ hiddenTypes: visible ? hiddenTypes.filter((k) => k !== key) : [...hiddenTypes, key] });
  const setAll = (visible: boolean) => write({ hiddenTypes: typesAfterAll(hiddenTypes, known, visible) });
  const recenter = () => {
    const k = pressedSel.current !== undefined ? pressedSel.current : selected;
    pressedSel.current = undefined;
    const n = model?.nodes.find((x) => x.key === k);
    if (!vault && n && centreable(n)) p.nav.centre(n.node.path!);
  };
  p.statusRef.current = () => ({});
  p.commandRef.current = (id) => {
    if (id === 'recenter') {
      if (!selected && paletteSel.current) pressedSel.current = paletteSel.current;
      paletteSel.current = null;
      recenter();
    }
    else if (!vault) setDepth(Number(id.slice(5)) as 1 | 2 | 3);
  };

  // ------------------------------------------------------------------ zoom and pan (D-985)
  // `Zoom in`, `Zoom out` and `+` / `−` zoom around the canvas's centre (D-985, R120).
  const zoomBy = (f: number) => setView((v) => zoomCentre(v, f, size ?? null));
  // D-2934 (§20.4.5): `Fit to screen` and `0` return to the first-paint camera.
  const fit = () => {
    if (!model || !size) return;
    if (clustered(model)) { if (drawn.current) setView(clusters.own(clusterCamera(model, drawn.current.positions, size))); return; }
    const abs = new Map<NodeKey, Point>();
    for (const [k, v] of positions) abs.set(k, { x: v.x + size.width / 2, y: v.y + size.height / 2 });
    setView(firstCamera(abs, model, size));
  };
  // D-1169: a plain wheel pans, a ⌘- or ctrl-wheel and a pinch zoom around the pointer; any of them hides a hover preview.
  useEffect(() => installCanvasInput({ box: () => canvasBox.current, setView, onInput: () => hover.cancel() }), []);

  // ------------------------------------------------------------------ keys: Esc closes the popover, then the preview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // AC-51 (4): the open filters close first, also with the focus on a node.
      if (filtersOpen && getCurrent()?.origin !== 'hover') {
        e.preventDefault();
        e.stopPropagation();
        setFiltersOpen(false);
        filtersBtn.current?.focus();
        return;
      }
      // The graph handles its own Esc.
      if ((e.target as Element | null)?.closest?.('svg[role="group"]')) return;
      // Esc hides a hover preview wherever the focus is (AP-941).
      if (getCurrent()?.origin === 'hover') { e.preventDefault(); hover.cancel(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  useEffect(() => {
    if (!filtersOpen) return;
    const onDown = (e: PointerEvent) => {
      if (popover.current?.contains(e.target as Node) || filtersBtn.current?.contains(e.target as Node)) return;
      setFiltersOpen(false);
      // As the panel's (§20.2.2); a control or a field the press focused keeps it.
      setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) filtersBtn.current?.focus({ preventScroll: true }); }, 0);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [filtersOpen]);
  // D-3155: the popover opens under the button, inside the window, with the focus on `All` (as the panel's, D-2931).
  const placeFilters = useCallback(() => {
    const b = filtersBtn.current?.getBoundingClientRect();
    if (!b) return;
    const left = Math.max(GAP, Math.min(b.left, window.innerWidth - GAP - POPOVER_W));
    const top = b.bottom + GAP;
    setPopPos((o) => (o && o.left === left && o.top === top ? o : { left, top }));
  }, []);
  useLayoutEffect(() => { if (filtersOpen) placeFilters(); });
  useEffect(() => {
    if (!filtersOpen) return;
    allRef.current?.focus({ preventScroll: true });
    window.addEventListener('resize', placeFilters);
    return () => window.removeEventListener('resize', placeFilters);
  }, [filtersOpen, placeFilters]);
  const filterTypes = () => { setFiltersOpen(true); allRef.current?.focus(); };

  // ------------------------------------------------------------------ what to show
  const centre = result?.nodes.find((n) => n.depth === 0) ?? null;
  const title = centre ? displayTitle(centre) : stemOf(centrePath);
  // Slice VG (D-3369): the vault graph is empty with no object, all hidden with no drawn node.
  const noLinks = !!result && (vault ? result.unfiltered === 0 : result.unfiltered <= 1);
  const allHidden = !!result && !noLinks && (vault ? result.total === 0 : result.total <= 1);
  const deleted = !!failure;
  const controlsOff = deleted || noLinks;
  // The button turning aria-disabled closes the popover; a focus inside goes to the button (as the panel's, AP-968 (b)).
  useEffect(() => {
    if (!controlsOff || !filtersOpen) return;
    const inside = !!popover.current?.contains(document.activeElement);
    setFiltersOpen(false);
    if (inside) filtersBtn.current?.focus();
  }, [controlsOff, filtersOpen]);
  const canvasName = vault ? t('graphVault.canvas', { count: result?.nodes.length ?? 0 }, fmt) : noLinks ? t('graph.noLinks.canvas', { title }) : t('graph.canvas', { title, count: depth });
  const selNode = model?.nodes.find((n) => n.key === selected) ?? null;
  const filterProps = {
    typeCounts: result?.typeCounts ?? lastCounts, hiddenTypes, sizeByLinks, disabled: controlsOff,
    onType: setType, onAll: setAll, onSize: (on: boolean) => write({ sizeByLinks: on }), allRef,
  };
  const banner = (() => {
    if (!result || deleted) return null;
    const lower = depth > 1 && result.depthTotals?.[depth - 2] !== undefined
      ? <button type="button" data-command="graph.lowerDepth" className="link-button" onClick={() => setDepth((depth - 1) as 1 | 2)}>{t('graph.lowerDepth', { depth: depth - 1, count: fmt(result.depthTotals![depth - 2]) })}</button>
      : null;
    if (!result.truncated) return null;
    // R262 (D-3141): only above GRAPH_DRAWN_MAX objects.
    return (
      <div className="graph-banner">
        <span role="status" data-graph-capped="">{t('graph.capped', { shown: result.nodes.length, count: result.total }, fmt)}</span>
        <span className="graph-banner-actions">
          {lower}
          <button type="button" data-command="graph.filterTypes" className="link-button" onClick={filterTypes}>{t('graph.filterTypes')}</button>
        </span>
      </div>
    );
  })();

  return (
    <div ref={root} className="graph-page" data-graph-page="" data-graph-scope={vault ? 'vault' : 'local'}>
      {deleted ? (
        <div role="status" className="graph-deleted">
          <PageHeading ref={p.heading} tabIndex={-1}>{t('graph.deleted')}</PageHeading>
          <p>{t(failure.kind === 'trash' ? 'graph.deleted.trash' : 'graph.deleted.gone', { title: failure.title })}</p>
          <button type="button" data-command="nav.back" className="button" onClick={p.nav.back}>{t('graph.back')}</button>
        </div>
      ) : vault ? (
        <PageHeading ref={p.heading} tabIndex={-1} className="graph-heading">
          {t('graphVault.title')}
          {result && <span className="graph-vault-count"> · <span data-user-content>{p.vaultName ?? ''}</span> · {t('graphVault.count', { count: result.unfiltered }, fmt)}</span>}
        </PageHeading>
      ) : (
        <PageHeading ref={p.heading} tabIndex={-1} className="graph-heading">
          {t('graph.heading')}{' '}
          <span className="graph-centre-chip" data-user-content>
            {centre && centre.typeKey !== 'tag' && <Icon name={chipIcon(centre.typeKey).glyph} dataIcon={chipIcon(centre.typeKey).def} size={14} />}
            {title}
          </span>
          {result && <>{' · '}{headingCount(result)}</>}
        </PageHeading>
      )}
      <div className="graph-toolbar">
        {!vault && <div role="group" aria-label={t('graph.depth')} className="graph-depth">
          {([1, 2, 3] as const).map((d) => (
            <button key={d} type="button" data-command={`graph.depth${d}`} aria-pressed={depth === d} aria-disabled={controlsOff ? 'true' : undefined}
              onClick={() => { if (!controlsOff) setDepth(d); }}>{d}</button>
          ))}
        </div>}
        <FilterButton btnRef={filtersBtn} open={filtersOpen} hidden={hiddenTypeCount(filterProps.typeCounts, hiddenTypes)} off={controlsOff} onToggle={() => setFiltersOpen((o) => !o)} />
        {result && !deleted && hiddenText(result) && <span role="status" className="graph-hidden">{hiddenText(result)}</span>}
        {!vault && <button type="button" data-command="graph.recenter" className="button" aria-disabled={!selNode || selNode.centre || !selNode.node.path ? 'true' : undefined} onClick={recenter}>{t('graph.recenter')}</button>}
      </div>
      {filtersOpen && (
        <div ref={popover} role="dialog" aria-modal="false" aria-label={t('graph.filtersButton')} className="graph-filters graph-panel-popover" data-graph-filters-popover=""
          style={{ left: popPos?.left ?? -9999, top: popPos?.top ?? 0, width: POPOVER_W, maxHeight: `calc(100vh - ${(popPos?.top ?? 0) + GAP}px)` }}>
          <GraphFilters {...filterProps} />
        </div>
      )}
      {banner}
      <div className="graph-body">
        <div ref={canvasWrap} className="graph-canvas-wrap">
          <div ref={canvasBox} className="graph-canvas" data-graph-canvas="" data-preview-side="beside">
            {broken && !deleted && <p role="alert" className="graph-state">{t('graph.error')}</p>}
            {size && !(broken && !deleted) && (
              <GraphCanvas markUnlinked={!vault} model={deleted || !model ? { centre: null, nodes: [], edges: [] } : onScreen!} positions={positions} size={size} layoutSize={laidSize ?? undefined} view={view} onView={setView}
                clustered={!!onScreen && clustered(onScreen)} svgAttrs={deleted || !model ? undefined : { ...layoutAttrs(laidInfo), ...clusters.attrs }}
                selected={selected} hovered={hovered} onHover={setHovered} entering={entering} contentRef={content} name={canvasName} help={t('graph.canvas.help')}
                describe={describe} focusKey={focusKey ?? (vault ? onScreen?.nodes[0]?.key ?? null : null)} onFocusKey={onFocusKey} ring={mode === 'hover' ? ring : null}
                onKey={(e, n, el) => onKey(e, n, el)} onNodePointer={(n, over) => onNodePointer(n, over)} onPan={() => hover.cancel()}
                onNodeClick={onNodeClick} onOpen={(n) => { hover.cancel(); p.nav.open(n); }} onEmpty={() => { setFiltersOpen(false); hover.cancel(); clearSelection(); }} />
            )}
            {loading && (
              <div className="graph-loading">
                <div className="graph-skeleton" data-graph-skeleton="" aria-hidden="true"><span /><span /><span /><span /></div>
                <div role="status">{t('graph.loading')}</div>
              </div>
            )}
            {noLinks && <p role={vault ? 'status' : undefined} className="graph-state">{t(vault ? 'graphVault.empty' : 'graph.noLinks')}</p>}
            {allHidden && (
              <div className="graph-state">
                <p>{vault ? t('graphVault.allHidden', { count: result!.unfiltered }, fmt) : t('graph.allHidden.types', { count: result!.hidden }, fmt)}</p>
                <button type="button" data-command="graph.showAllTypes" className="button" onClick={() => write({ hiddenTypes: unknown })}>
                  {t('graph.showAllTypes')}
                </button>
              </div>
            )}
            {<p className="graph-hint">{t(mode === 'hover' ? 'graph.hint.hover' : mode === 'off' ? 'graph.hint.off' : 'graph.hint.click')}</p>}
            {<div className="graph-zoom">
              <button type="button" className="icon-button" data-command="graph.zoomIn" aria-label={t('graph.zoomIn')} aria-disabled={deleted ? 'true' : undefined} onClick={() => { if (!deleted) zoomBy(ZOOM_STEP); }}><Icon name="plus" size={14} /></button>
              <button type="button" className="icon-button" data-command="graph.zoomOut" aria-label={t('graph.zoomOut')} aria-disabled={deleted ? 'true' : undefined} onClick={() => { if (!deleted) zoomBy(1 / ZOOM_STEP); }}><Icon name="minus" size={14} /></button>
              <button type="button" className="icon-button" data-command="graph.fit" aria-label={t('graph.fit')} aria-disabled={deleted ? 'true' : undefined} onClick={() => { if (!deleted) fit(); }}><Icon name="focus" size={14} /></button>
            </div>}
          </div>
        </div>
      </div>
    </div>
  );
}
