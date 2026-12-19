// Slice AND-5a (docs/contracts/android-graph.md §8, RA28; FR-GRP-01 AC-57…AC-66, FR-GRP-03 AC-11…AC-13; D-3000…D-3027):
// the phone's full-screen local graph on `graph/<path>`, and its empty page on `graph`. The requests, states and live
// updates are the desktop's (`useGraphQuery`); the layout is the Mac's at the phone's size; touch pans, pinches and taps
// (`installGraphTouch`); a tap selects and shows the preview sheet; `Depth and filters` is a modal sheet.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { GraphCanvas, nodeBox, type View } from '../graph/GraphCanvas';
import { GRAPH_DRAWN_MAX, buildModel, displayTitle, layoutMode, type ModelNode, type NodeKey } from '../graph/graphModel';
import { drawnOf, layoutAttrs, fitBoxes, layoutWithInfo, sameDrawing, type Drawn, type LayoutInfo, type Point } from '../graph/layout';
import type { GraphViewStateDto } from '../graph/types';
import { keepVault, keptVault, vaultChanges } from '../graph/vaultKept';
import { useGraphQuery, type AnyGraphRequest } from '../graph/useGraphQuery';
import { ZOOM_STEP, fmt, nextGraphState, reduceMotion, sizeOn, strings, typesAfterAll, unknownHidden, validDepth } from '../graph/viewState';
import { Icon } from '../shell/Icon';
import { GraphFiltersSheet, DepthGroup } from './GraphFiltersSheet';
import { clusterCamera, clustered, useClusterDrawing } from '../graph/useClusterDrawing';
import { GraphSheet } from './GraphSheet';
import { phoneNodeName } from './graphNames';
import { fitCamera, installGraphTouch, liftAboveSheet, zoomStep, type HitMark } from './graphTouch';
import { PageHeading, useHeadingSlot, useStatusSlot } from './PageHeading';
import { createPortal } from 'react-dom';

/** §8.5 (D-3019): the zoom group sits this far above the preview sheet. */
const ZOOM_ABOVE_SHEET = 8;

/** §9.3: after `Center graph here` the next graph page focuses its centre's node once drawn. */
let focusCentreNext = false;

/** §14.1: what the test hooks read (in memory, Android only). */
export const graphHooks: { camera: (() => { zoom: number; panX: number; panY: number; width: number; height: number } | null) | null; first: (() => View | null) | null } = { camera: null, first: null };

export type PhoneGraphNav = {
  /** `Open`: the node's object in its own page (as the desktop's `GraphNav.open`). */
  open: (n: ModelNode) => void;
  /** `Center graph here`: pushes `graph/<path>` (D-914). */
  centre: (path: string) => void;
  /** An external rename of the centre: replaces the entry (D-914). */
  replace: (path: string) => void;
  back: () => void;
};

export type PhoneGraphPageProps = {
  /** The centre's path; `null` is the graph of the vault (slice VG, v1-graph §24.6, D-3351). */
  path: string | null;
  /** Slice VG: the vault's name, which keys what Back shows again. */
  vaultName?: string;
  /** Slice VG: the vault's path, which keys the kept record (§24.3). */
  vaultPath?: string;
  /** Slice VG (FR-NAV-03 AC-24): reached by Back or Forward; the vault graph shows the answer and camera it was left with. */
  byHistory?: boolean;
  view: GraphViewStateDto | undefined;
  onView: (next: GraphViewStateDto) => void;
  heading: React.RefObject<HTMLHeadingElement | null>;
  nav: PhoneGraphNav;
  /** §11.2: the page's commands while shown (`actions.phone(id)`); true when the id was the page's. */
  commandRef: React.MutableRefObject<((id: string) => boolean) | null>;
  /** §11.2: the keyed command forms (slice GP: no preset forms, v1-graph §20.5). */
  statusRef: React.MutableRefObject<(() => { types: string[] }) | null>;
};

export function PhoneGraphPage(p: PhoneGraphPageProps) {
  const slot = useHeadingSlot();
  const heading = <PageHeading ref={p.heading} tabIndex={-1}>{t(p.path === null ? 'graphVault.title' : 'phone.graph')}</PageHeading>;
  return <PhoneGraphView {...p} headingEl={heading} slot={slot} />;
}

/** The graph itself: the full-screen page (`variant` absent) or, slice AND-6 (android-note-tabs §5.5; FR-GRP-01
 *  AC-81…AC-84, D-3045, D-3046, D-3057), a note's Graph tab: the depth group, the count line and `Full screen` in one
 *  row, the canvas filling the rest; no zoom group, `Fit`, `Filters`, banner or `Recenter`. */
export function PhoneGraphView(p: Omit<PhoneGraphPageProps, 'heading'> & { headingEl: React.ReactNode; slot: HTMLElement | null; variant?: 'tab'; onFullScreen?: () => void }) {
  const tab = p.variant === 'tab';
  const vault = p.path === null;
  const statusSlot = useStatusSlot();
  const centrePath = p.path?.normalize('NFC') ?? '';
  const depth = vault ? 1 : validDepth(p.view?.depth);
  const hiddenTypes = strings(p.view?.hiddenTypes);
  const sizeByLinks = sizeOn(p.view);
  const keepScope = `phone\n${(p.vaultPath ?? '').normalize('NFC')}`;
  /** Slice VG (FR-NAV-03 AC-24): on Back or Forward, the vault graph as it was left. Read once, at mount. */
  const restore = useRef(vault ? keptVault(keepScope, !!p.byHistory, JSON.stringify([hiddenTypes, sizeByLinks, depth])) : null);
  const [positions, setPositions] = useState<Map<NodeKey, Point>>(new Map());
  const [entering, setEntering] = useState<Set<NodeKey>>(new Set());
  const [selected, setSelected] = useState<NodeKey | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);
  const [view, setView] = useState<View>({ zoom: 1, panX: 0, panY: 0 });
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(0);
  const canvasBox = useRef<HTMLDivElement>(null);
  const content = useRef<SVGGElement>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const focusCentre = useRef<boolean | null>(null);
  if (focusCentre.current === null) { focusCentre.current = focusCentreNext; focusCentreNext = false; }

  // §14.2: `route-ready:graph/<path>` once the first graph or state has painted (repeating on Android).
  const routeMarked = useRef(false);
  const markRoute = () => {
    if (routeMarked.current) return;
    routeMarked.current = true;
    void ipc.perfMark(vault ? 'route-ready:graph' : `route-ready:graph/${centrePath}`).catch(() => {});
  };

  const req: AnyGraphRequest = useMemo(() => (vault ? { hiddenTypes } : { centre: centrePath, depth, hiddenTypes, cap: GRAPH_DRAWN_MAX, showAll: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vault, centrePath, depth, JSON.stringify(hiddenTypes)]);
  const q = useGraphQuery({ req, onReplace: (path) => p.nav.replace(path), onFailure: () => setSelected(null), initial: restore.current?.result });
  const { result, lastCounts, failure, loading, broken, shown } = q;
  useLayoutEffect(() => { if (result || failure || broken) markRoute(); }, [result, failure, broken]);

  // ------------------------------------------------------------------ the canvas's size (§8.3)
  useLayoutEffect(() => {
    const b = canvasBox.current;
    if (!b) return;
    const measure = () => {
      if (b.clientWidth > 0 && b.clientHeight > 0) setSize((s) => (s && s.width === b.clientWidth && s.height === b.clientHeight ? s : { width: b.clientWidth, height: b.clientHeight }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);

  // ------------------------------------------------------------------ model, layout and camera (§8.3, §8.5)
  const model = useMemo(() => (result ? buildModel(result, { sizeByLinks, scale: 'full' }) : null), [result, sizeByLinks]);
  /** §21.4.1, §21.6: the drawn positions' layout report (`data-layout-fill`, `data-hub-mode`). */
  const [laidInfo, setLaidInfo] = useState<LayoutInfo | null>(null);
  /** §21.12.8 (D-2992): the picture last laid out. */
  const drawn = useRef<Drawn | null>(null);
  const selectedNow = useRef(selected);
  selectedNow.current = selected;
  /** Slice GC (§27.5): the drawing of more than 14 nodes. */
  const clusters = useClusterDrawing({
    setPositions, setView, view: () => viewRef.current, selected: () => selectedNow.current, onReady: markRoute, onPicture: (d) => { drawn.current = d; },
  });
  const boxesOf = (m: NonNullable<typeof model>, s: { width: number; height: number }) => fitBoxes(m, (n) => nodeBox(n));
  const absolute = (pos: Map<NodeKey, Point>, s: { width: number; height: number }) => {
    const out = new Map<NodeKey, Point>();
    for (const [k, v] of pos) out.set(k, { x: v.x + s.width / 2, y: v.y + s.height / 2 });
    return out;
  };
  useEffect(() => {
    if (!result || !size || !model) return;
    // The banner comes with the result that is truncated and shortens the canvas in the same commit: lay out for the
    // canvas as it is now, so the first paint isn't laid out twice (FR-GRP-01 AC-64).
    const b = canvasBox.current;
    if (b && b.clientWidth > 0 && b.clientHeight > 0 && (b.clientWidth !== size.width || b.clientHeight !== size.height)) {
      setSize({ width: b.clientWidth, height: b.clientHeight });
      return;
    }
    const json = JSON.stringify(result);
    const markMode = layoutMode(model);
    const sizeKey = `${size.width}x${size.height}`;
    const prev = shown.current;
    // The first paint of this entry: a fresh layout, no `previous` (D-913, D-2835). A live update, a depth or filter
    // change, a rotation: the nodes that stay keep their place relative to the centre.
    const filters = JSON.stringify([hiddenTypes, sizeByLinks, depth]);
    if (clustered(model)) {
      // §27.6: a vault change keeps the places, as does Back to the vault graph at the same canvas size; anything else
      // lays out fresh and fits the camera.
      const was = !prev && restore.current?.positions && restore.current.sizeKey === sizeKey ? restore.current : null;
      const live = !!prev && prev.mode === markMode && prev.sizeKey === sizeKey && drawn.current?.filters === filters;
      const kept = live ? drawn.current : was ? { ...drawnOf(model, was.positions!, size, filters), settled: was.settled } : null;
      restore.current = null;
      if (!kept) drawn.current = null;
      shown.current = { json, depth, sizeKey, mode: markMode };
      if (selected && !model.nodes.some((n) => n.key === selected)) setSelected(null);
      clusters.draw(model, size, { filters, kept, camera: was?.view, onDrawn: () => {
        if (selectedNow.current && !model.nodes.some((n) => n.key === selectedNow.current)) setSelected(null);
        setEntering(new Set(live && kept && !reduceMotion() ? model.nodes.map((n) => n.key).filter((k) => !kept.positions.has(k)) : []));
        setLaidInfo(null);
      } });
      return;
    }
    // Coming back from a drawing in dots fits the camera again.
    const refit = !prev || prev.sizeKey !== sizeKey || prev.mode !== markMode;
    // Slice VG (D-3366): the vault graph lays out fresh and fits again on every filter change.
    const vaultFilter = vault && !!prev && drawn.current?.filters !== filters;
    const keep = prev && prev.mode === markMode && !vaultFilter ? positions : undefined;
    // Slice VG (FR-NAV-03 AC-24): Back to the vault graph at the same canvas size keeps its drawing and camera.
    const back = !prev && restore.current?.positions && restore.current.sizeKey === sizeKey ? restore.current : null;
    const { positions: abs, info } = layoutWithInfo(model, size, back ? absolute(back.positions!, size) : keep ? absolute(keep, size) : undefined, { sameDrawing: back ? true : sameDrawing(drawn.current, model, size, filters) });
    const out = new Map<NodeKey, Point>();
    for (const [k, v] of abs) out.set(k, { x: v.x - size.width / 2, y: v.y - size.height / 2 });
    const fresh = new Set<NodeKey>(prev && !reduceMotion() ? [...out.keys()].filter((k) => !positions.has(k)) : []);
    shown.current = { json, depth, sizeKey, mode: markMode };
    setEntering(fresh);
    drawn.current = drawnOf(model, out, size, filters);
    setPositions(out);
    setLaidInfo(info);
    // First paint and a rotation fit the camera (D-3014, D-3026); a depth or filter change keeps it.
    if (back) setView(back.view);
    else if (refit || vaultFilter) setView(fitCamera(abs, boxesOf(model, size), size));
    restore.current = null;
    if (selected && !model.nodes.some((n) => n.key === selected)) setSelected(null);
    clusters.plain(model);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, model, size?.width, size?.height]);

  // Slice VG (FR-NAV-03 AC-24): what Back shows again; `at` is the change count when this answer arrived (R273).
  const resultAt = useMemo(() => vaultChanges(), [result]);
  useEffect(() => {
    if (!vault || !result || !size || !shown.current) return;
    keepVault(keepScope, { result, view: clusters.resting(view), filters: JSON.stringify([hiddenTypes, sizeByLinks, depth]), at: resultAt, positions: drawn.current?.positions ?? positions, settled: drawn.current?.settled, sizeKey: `${size.width}x${size.height}` });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault, result, view, positions, size?.width, size?.height, keepScope, resultAt]);

  // §14.1: the camera hooks.
  const firstCamera = (): View | null => (model && size && clustered(model) ? (drawn.current ? clusterCamera(model, drawn.current.positions, size) : null) : model && size && positions.size ? fitCamera(absolute(positions, size), boxesOf(model, size), size) : null);
  graphHooks.camera = () => (size ? { ...viewRef.current, width: size.width, height: size.height } : null);
  graphHooks.first = firstCamera;
  useEffect(() => () => { graphHooks.camera = null; graphHooks.first = null; }, []);

  // ------------------------------------------------------------------ touch (§8.4)
  const elementOf = (k: NodeKey) => canvasBox.current?.querySelector<SVGGElement>(`[data-node-key="${CSS.escape(k)}"]`) ?? null;
  const marks = (): HitMark[] => [...(canvasBox.current?.querySelectorAll<SVGGElement>('[data-graph-node]') ?? [])].flatMap((g) => {
    const mark = g.querySelector('[data-node-mark]');
    const key = g.getAttribute('data-node-key');
    if (!mark || !key) return [];
    const r = mark.getBoundingClientRect();
    return [{ key, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }];
  });
  const onTapRef = useRef<(k: NodeKey | null) => void>(() => {});
  onTapRef.current = (k) => { if (k) select(k, false); else setSelected(null); };
  const installed = useRef<{ svg: SVGSVGElement; off: () => void } | null>(null);
  useEffect(() => {
    const svg = canvasBox.current?.querySelector<SVGSVGElement>('svg.graph-svg') ?? null;
    if (installed.current?.svg === svg) return;
    installed.current?.off();
    installed.current = svg ? {
      svg,
      off: installGraphTouch({ svg: () => svg, view: () => viewRef.current, setView, marks, onTap: (k) => onTapRef.current(k) }),
    } : null;
  });
  useEffect(() => () => { installed.current?.off(); installed.current = null; }, []);

  // ------------------------------------------------------------------ selection and the sheet (§8.5, §9)
  function select(k: NodeKey, activated: boolean) {
    setSelected(k);
    // A touch tap never moves the focus; an activation (TalkBack, a bare click) moves it to the sheet's `h2`.
    setFocusSeq((n) => (activated ? Math.abs(n) + 1 : -Math.abs(n)));
  }
  const closeSheet = () => {
    const k = selected;
    const active = document.activeElement;
    const inside = !!active && (!!sheetRef.current?.contains(active) || (k !== null && elementOf(k) === active));
    setSelected(null);
    // FR-UX-08 AC-40: Back returns the focus to the node when it was in the sheet or on the node.
    if (inside && k) requestAnimationFrame(() => elementOf(k)?.focus({ preventScroll: true }));
  };
  // D-3019: the selected mark stays above the sheet (once per selection and per height change).
  useEffect(() => {
    if (!selected || !sheetHeight) return;
    const mark = elementOf(selected)?.querySelector('[data-node-mark]');
    const sheet = sheetRef.current;
    if (!mark || !sheet) return;
    setView((v) => liftAboveSheet(v, mark.getBoundingClientRect().bottom, sheet.getBoundingClientRect().top));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, sheetHeight]);

  // ------------------------------------------------------------------ view state (§6.1, D-3013)
  // Slice VG (§24.6, FR-STO-07 AC-23): `graph.vault` holds both settings, never a depth.
  const write = (patch: Partial<GraphViewStateDto>) => p.onView(vault
    ? { hiddenTypes: patch.hiddenTypes ?? hiddenTypes, sizeByLinks: patch.sizeByLinks ?? sizeByLinks }
    : nextGraphState(p.view as Record<string, unknown> | undefined, patch));
  const setDepth = (d: 1 | 2 | 3) => { if (d !== depth) write({ depth: d }); };
  const known = (result?.typeCounts ?? []).map(([k]) => k);
  const unknown = unknownHidden(hiddenTypes, known);
  const setType = (key: string, visible: boolean) => write({ hiddenTypes: visible ? hiddenTypes.filter((k) => k !== key) : [...hiddenTypes, key] });
  const setAll = (visible: boolean) => write({ hiddenTypes: typesAfterAll(hiddenTypes, known, visible) });

  // ------------------------------------------------------------------ what to show
  const centre = result?.nodes.find((n) => n.depth === 0) ?? null;
  const title = centre ? displayTitle(centre) : centrePath.split('/').pop()!.replace(/\.md$/i, '');
  const noLinks = !!result && (vault ? result.unfiltered === 0 : result.unfiltered <= 1);
  const allHidden = !!result && !noLinks && (vault ? result.total === 0 : result.total <= 1);
  const deleted = !!failure;
  const controlsOff = deleted || noLinks;
  const canvasName = vault ? t('graphVault.canvas', { count: result?.nodes.length ?? 0 }, fmt) : noLinks ? t('graph.noLinks.canvas', { title }) : t('graph.canvas', { title, count: depth });
  const selNode = model?.nodes.find((n) => n.key === selected) ?? null;
  const zoomBy = (f: number) => setView((v) => (size ? zoomStep(v, f, size) : v));
  const fit = () => { const v = firstCamera(); if (v) setView(clusters.own(v)); };
  const open = () => { if (selNode) p.nav.open(selNode); };
  const recentre = () => { if (selNode && !selNode.centre && selNode.node.path) {
    if (vault) { p.nav.centre(selNode.node.path); return; } focusCentreNext = true; p.nav.centre(selNode.node.path); } };
  useEffect(() => {
    if (!focusCentre.current || !model?.centre || !positions.size) return;
    const el = elementOf(model.centre);
    if (!el) return;
    focusCentre.current = false;
    el.focus({ preventScroll: true });
  });
  const typeRows = result?.typeCounts ?? lastCounts;

  const count = result ? (result.truncated ? t('graph.countTruncated', { shown: result.nodes.length, count: result.total }, fmt) : t('graph.count', { count: result.nodes.length }, fmt)) : '';
  // The tab's count line (§5.5): `<n> objects` (or `<shown> of <n> objects`), then ` · <k> hidden`.
  const tabCount = result && !deleted ? (result.hidden > 0 ? t('phone.graph.tabCount', { count, hidden: t('graph.hidden', { count: result.hidden }, fmt) }) : count) : '';
  // Slice VG (D-3365): `<n> objects · <m> links` of the whole vault, then ` · <k> hidden`.
  const vaultLine = result ? `${t('graphVault.count', { count: result.unfiltered }, fmt)} · ${t('graphVault.links', { count: result.linksUnfiltered ?? result.edges.length }, fmt)}${result.hidden > 0 ? ` · ${t('graph.hidden', { count: result.hidden }, fmt)}` : ''}` : null;
  const subtitle = vault ? vaultLine : result && !deleted ? (result.hidden > 0
    ? t('phone.graph.subtitleHidden', { title, count, hidden: t('graph.hidden', { count: result.hidden }, fmt) })
    : t('phone.graph.subtitle', { title, count })) : null;

  // ------------------------------------------------------------------ commands (§11.2)
  p.statusRef.current = () => ({ types: typeRows.map(([k]) => k.normalize('NFC')) });
  p.commandRef.current = (id) => {
    const typeAt = (key: string) => { if (!controlsOff) setType(key, hiddenTypes.includes(key)); };
    if (id === 'phone.graph.filters') { if (!controlsOff) setFiltersOpen(true); return true; }
    if (id === 'phone.graph.zoomIn') { if (!deleted) zoomBy(ZOOM_STEP); return true; }
    if (id === 'phone.graph.zoomOut') { if (!deleted) zoomBy(1 / ZOOM_STEP); return true; }
    if (id === 'phone.graph.fit') { if (!deleted) fit(); return true; }
    if (id === 'phone.graph.types.all') { if (!controlsOff) setAll(true); return true; }
    if (id === 'phone.graph.types.none') { if (!controlsOff) setAll(false); return true; }
    if (id === 'phone.graph.type') { if (typeRows[0]) typeAt(typeRows[0][0]); return true; }
    if (id.startsWith('phone.graph.type:')) { typeAt(id.slice('phone.graph.type:'.length)); return true; }
    if (id === 'phone.graph.sizeByLinks') { if (!controlsOff) write({ sizeByLinks: !sizeByLinks }); return true; }
    if (id === 'phone.graph.showAllTypes') { if (allHidden) write({ hiddenTypes: unknown }); return true; }
    if (id === 'phone.graph.open') { open(); return true; }
    if (/^graph\.depth[123]$/.test(id)) { if (!controlsOff && !vault) setDepth(Number(id.slice(-1)) as 1 | 2 | 3); return true; }
    if (id === 'graph.recenter') { recentre(); return true; }
    return false;
  };
  useEffect(() => () => { p.commandRef.current = null; p.statusRef.current = null; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // WebKit doesn't focus a clicked button: focus it, so the sheet returns the focus to it (FR-GRP-02 AC-42).
  const filtersButton = (cls: string, ref?: React.RefObject<HTMLButtonElement | null>, icon = false) => (
    <button type="button" ref={ref} className={cls} data-command="phone.graph.filters" aria-haspopup="dialog" aria-expanded={filtersOpen}
      aria-disabled={controlsOff ? 'true' : undefined} onClick={(e) => { if (controlsOff) return; e.currentTarget.focus(); setFiltersOpen(true); }}>{icon && <Icon name="sliders" size={16} />}{t('graph.filtersButton')}</button>
  );
  const zoomOff = deleted ? 'true' : undefined;

  return (
    <div className={tab ? 'phone-graph phone-graph-tab' : 'phone-graph'}>
      {p.headingEl}
      {!tab && subtitle && p.slot && createPortal(<p className="phone-graph-subtitle" data-graph-subtitle="" data-user-content>{subtitle}</p>, p.slot)}
      {tab ? (
        <div className="phone-graph-controls" data-graph-controls="">
          <DepthGroup depth={depth} disabled={controlsOff} onDepth={setDepth} />
          <p className="phone-graph-count" data-graph-subtitle="">{tabCount}</p>
          <button type="button" className="button phone-graph-full" data-command="phone.graph.fullScreen" aria-label={t('phone.graph.fullScreenName')}
            onClick={() => p.onFullScreen?.()}>{t('phone.graph.fullScreen')}</button>
        </div>
      ) : vault ? (
        // Slice VG (R274, board D1): no control row; `Filters` in the app bar.
        statusSlot ? createPortal(filtersButton('button phone-graph-filters-btn', filtersBtn, true), statusSlot) : filtersButton('button phone-graph-filters-btn', filtersBtn, true)
      ) : (
        <div className="phone-graph-controls">
          <DepthGroup depth={depth} disabled={controlsOff} onDepth={setDepth} />
          {filtersButton('button phone-graph-filters-btn', filtersBtn, true)}
        </div>
      )}
      {!tab && result?.truncated && !deleted && (
        <div role="status" className="phone-graph-banner" data-graph-banner="">
          <span>{t('phone.graph.capped', { shown: result.nodes.length, count: result.total }, fmt)}</span>
          {filtersButton('link-button')}
        </div>
      )}
      <div ref={canvasBox} className="phone-graph-canvas" data-graph-canvas="">
        {broken && !deleted && <p role="alert" className="graph-state">{t('graph.error')}</p>}
        {deleted && (
          <div role="status" className="graph-deleted">
            <p className="graph-deleted-title">{t('graph.deleted')}</p>
            <p>{t(failure.kind === 'trash' ? 'graph.deleted.trash' : 'graph.deleted.gone', { title: failure.title })}</p>
            <button type="button" data-command="nav.back" className="button" onClick={p.nav.back}>{t('graph.back')}</button>
          </div>
        )}
        {size && !deleted && !broken && model && (
          <GraphCanvas markUnlinked={!vault} model={clusters.modelFor(model)} clustered={clustered(clusters.modelFor(model))} positions={positions} size={size} view={view} onView={setView} input="touch"
            svgAttrs={{ ...layoutAttrs(laidInfo), ...clusters.attrs }}
            nodeName={(n) => phoneNodeName(n.node, vault)} nodeRole="button"
            selected={selected} hovered={null} onHover={() => {}} entering={entering} contentRef={content} name={canvasName}
            onNodeClick={(n) => select(n.key, true)} onOpen={() => {}} onEmpty={() => {}} />
        )}
        {loading && <div role="status" className="graph-loading">{t('graph.loading')}</div>}
        {noLinks && !deleted && <p role={vault ? 'status' : undefined} className="graph-state">{t(vault ? 'graphVault.empty' : 'graph.noLinks')}</p>}
        {allHidden && !deleted && (
          <div className="graph-state">
            <p>{vault ? t('graphVault.allHidden', { count: result!.unfiltered }, fmt) : t('graph.allHidden.types', { count: result!.hidden }, fmt)}</p>
            <button type="button" data-command="phone.graph.showAllTypes" className="button" onClick={() => write({ hiddenTypes: unknown })}>{t('graph.showAllTypes')}</button>
          </div>
        )}
        {!tab && <div className="phone-graph-zoom" data-graph-zoom="" style={selNode && sheetHeight ? { bottom: sheetHeight + ZOOM_ABOVE_SHEET } : undefined}>
          <button type="button" className="icon-button" data-command="phone.graph.zoomIn" aria-label={t('graph.zoomIn')} aria-disabled={zoomOff} onClick={() => { if (!deleted) zoomBy(ZOOM_STEP); }}><Icon name="plus" /></button>
          <button type="button" className="icon-button" data-command="phone.graph.zoomOut" aria-label={t('graph.zoomOut')} aria-disabled={zoomOff} onClick={() => { if (!deleted) zoomBy(1 / ZOOM_STEP); }}><Icon name="minus" /></button>
          <button type="button" className="icon-button" data-command="phone.graph.fit" aria-label={t('graph.fit')} aria-disabled={zoomOff} onClick={() => { if (!deleted) fit(); }}><Icon name="focus" /></button>
        </div>}
        {selNode && result && !deleted && (
          <GraphSheet key={selNode.key} node={selNode} result={result} focusSeq={focusSeq} boxRef={sheetRef} onHeight={setSheetHeight}
            onOpen={open} onCentre={recentre} onClose={closeSheet} vault={vault} />
        )}
      </div>
      {!tab && filtersOpen && (
        <GraphFiltersSheet depth={vault ? null : depth} onDepth={setDepth} disabled={controlsOff}
          filters={{ typeCounts: typeRows, hiddenTypes, sizeByLinks, disabled: controlsOff, onType: setType, onAll: setAll, onSize: (on) => write({ sizeByLinks: on }) }}
          onClose={() => setFiltersOpen(false)} />
      )}
    </div>
  );
}
