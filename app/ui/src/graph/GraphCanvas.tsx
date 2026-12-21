// Slice G1 (docs/contracts/v1-graph.md §4; graph.md R108, R109, R113; ADR 0004): the SVG canvas of the full view: one
// `<g data-graph-node>` per node and one `<line data-graph-edge>` per edge, zoom and pan (D-985). Positions come from
// `layout.ts`; this component only draws them. G3 (v1-graph §16.3, §16.5): roving focus (one node with `tabindex="0"`,
// the centre by default, AP-935), the `--focus` ring (`:focus-visible`), the hover ring `[data-hover-ring]` filling over
// the delay (AP-942), the accessible descriptions (R121) and one `keydown` listener that hands the keys to the page.
// Slice GR-1 (v1-graph §19.4.4, §19.7; graph.md R242…R244): tiles up to 14 drawn nodes, dots above (`marks.ts`); labels
// in 11.5 px on screen with a halo, shown by rank without overlaps (`labels.ts`); quiet edges in two tiers and the
// highlight of the selected, else hovered or focused node, the rest at 0.25 (D-2847). Slice GL (§21.12.4; R260): tag
// nodes are drawn like any node, with `#name` below, in the tag's colour.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { chipIcon, chipTypes, typeNameOf } from '../links/icons';
import { Icon } from '../shell/Icon';
import { displayTitle, typeColour, sortKey, type GraphModel, type ModelNode, type NodeKey } from './graphModel';
import { labelCandidates, labelPlan, labelRanks, labelShift, labelText, tieOrder, LABEL, type Rect } from './labels';
import type { Point } from './layout';
import { footprint, textWidth } from './room';
import { CENTRE_RING, CLUSTER_EDGE, DIM_OPACITY, DOT_MIN_SCREEN, EDGE, TILE_RADIUS, edgeKey, edgeTier, highlightSets, hoverRing, markBox, markPaint } from './marks';

/** `scale` only sets the panel's chrome: marks and labels are the same in every view (D-2851, D-2982). */
export type CanvasScale = 'full' | 'panel';

/** `min`: how far it zooms out when the first-paint fit is below ZOOM_MIN (slice GT, R263). */
export type View = { zoom: number; panX: number; panY: number; min?: number };

const colourOf = (typeKey: string) => typeColour(typeKey, chipTypes());

/** Half the width and height of a node's mark as drawn (with half its outline), for panning it into view (R120). */
export function shapeHalf(n: ModelNode, scale: CanvasScale = 'full'): { w: number; h: number } {
  const b = markBox(n, scale);
  return { w: b.w / 2 + 0.75, h: b.h / 2 + 0.75 };
}

/** A node's box for Fit (D-985): slice GP's `footprint` (room.ts, §20.4.1) under its old name; the mark (with the
 *  centre's ring) in layout units, `w`, `top`, `bottom` around its centre, and the label in screen pixels, `lw` wide and
 *  `lbelow` below the mark (R243, D-2848, D-2884). */
export type NodeBox = { w: number; top: number; bottom: number; lw?: number; lbelow?: number };
export function nodeBox(n: ModelNode, scale: CanvasScale = 'full'): NodeBox {
  return footprint(n, scale);
}

/** The screen extent of `boxes` at `zoom` (layout point × zoom, origin kept): left, right, top, bottom. Labels count
 *  at their screen size below 100 % and as if scaled above it (D-985's fit kept its room for them), so a fit never
 *  lets a label out and never zooms in further than G1's. */
export function screenExtent(positions: Map<NodeKey, { x: number; y: number }>, boxes: Map<NodeKey, NodeBox>, zoom: number): { l: number; r: number; t: number; b: number } | null {
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
  for (const [k, p] of positions) {
    const x = boxes.get(k);
    if (!x) continue;
    const lz = Math.max(1, zoom);
    const half = Math.max(zoom * x.w / 2, lz * (x.lw ?? 0) / 2);
    l = Math.min(l, zoom * p.x - half); r = Math.max(r, zoom * p.x + half);
    t = Math.min(t, zoom * (p.y - x.top)); b = Math.max(b, zoom * (p.y + x.bottom) + lz * (x.lbelow ?? 0));
  }
  return l < r ? { l, r, t, b } : null;
}

const TABBABLE = 'a[href], button, input, select, textarea, [tabindex]';
/** The first tab stop after (or before) `svg` in document order. From the panel's canvas, as WebKit's own Tab, a button
 *  without an explicit `tabindex` is not a tab stop (`Open full view` stays out of the tab order, D-1156), so Tab and
 *  ⇧Tab skip the same elements (D-1162). The full view keeps its toolbar buttons as the canvas's neighbours (AC-22). */
function tabNeighbour(svg: Element, back: boolean, panel: boolean): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter((e) => {
    if (svg.contains(e) || e.tabIndex < 0 || (e as HTMLButtonElement).disabled) return false;
    if (panel && e.tagName === 'BUTTON' && !e.hasAttribute('tabindex')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  });
  const after = all.filter((e) => !!(svg.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
  const before = all.filter((e) => !!(svg.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING));
  // The last canvas of the window (the right panel's): Tab wraps to the first tab stop, as the window's tab order does.
  return back ? before[before.length - 1] ?? after[after.length - 1] ?? null : after[0] ?? before[0] ?? null;
}

/** After Tab wrapped from the canvas to the window's first tab stop (or ⇧Tab to its last), the opposite key from
 *  there comes back to the canvas's tab stop, as the window's tab order cycles (FR-UX-03 AC-31). */
function armReturn(from: HTMLElement, svg: Element, back: boolean) {
  const off = () => { window.removeEventListener('keydown', onKey, true); from.removeEventListener('blur', off); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Shift' || e.key === 'Meta' || e.key === 'Alt' || e.key === 'Control') return;
    off();
    if (e.key !== 'Tab' || e.shiftKey === back || document.activeElement !== from) return;
    const stop = svg.isConnected ? svg.querySelector<SVGElement>('[tabindex="0"]') : null;
    if (!stop) return;
    e.preventDefault();
    stop.focus();
  };
  window.addEventListener('keydown', onKey, true);
  from.addEventListener('blur', off);
}

export type CanvasProps = {
  model: GraphModel;
  positions: Map<NodeKey, Point>;
  size: { width: number; height: number };
  view: View;
  onView: (v: View) => void;
  selected: NodeKey | null;
  hovered: NodeKey | null;
  onHover: (k: NodeKey | null) => void;
  /** A click on a node; the page decides by the Object preview setting (R120). */
  onNodeClick: (n: ModelNode, el: Element, e: React.MouseEvent) => void;
  onOpen: (n: ModelNode) => void;
  onEmpty: () => void;
  /** A pan started (it hides a hover preview, AP-941). */
  onPan?: () => void;
  name: string;
  /** R121: the canvas's description (`graph.canvas.help`) and each node's. */
  help?: string;
  describe?: (n: ModelNode) => string;
  /** The node with the tab stop (null: the centre) and its changes; null on focus leaving the canvas (AP-935). */
  focusKey?: NodeKey | null;
  onFocusKey?: (k: NodeKey | null) => void;
  /** G3's keyboard map; without it no node is a tab stop and no focus ring is drawn. */
  onKey?: (e: React.KeyboardEvent, n: ModelNode, el: SVGGElement) => void;
  /** The pointer over a node, for the hover controller (`over` false: it left). */
  onNodePointer?: (n: ModelNode, over: boolean) => void;
  /** The node showing the hover ring and the ring's run time (ms, the hover delay). `ringSeq` restarts it. */
  ring?: { key: NodeKey; ms: number; seq: number } | null;
  /** Nodes added by a live update or a filter change fade in (D-992). */
  entering: Set<NodeKey>;
  contentRef: React.RefObject<SVGGElement | null>;
  /** Slice G2 (R114): the panel; only the chrome (D-2851, D-2982). */
  scale?: CanvasScale;
  /** Slice GR-2 (v1-views §56.2, D-2868): the label ranks' tie order (default R243's `tieOrder`). */
  order?: (a: ModelNode, b: ModelNode) => number;
  /** Slice GP (§20.3.1): the size the drawn positions were laid out for (`data-layout-size`); default `size`. */
  layoutSize?: { width: number; height: number };
  /** Slice GR-2 (§58.1): extra attributes on the `svg` (`data-view-graph`). */
  svgAttrs?: Record<string, string | undefined>;
  /** Slice AND-5a (android-graph §8.3): `touch` drops the canvas's own pan, double-click and hover (the phone's
   *  `installGraphTouch` handles the pointers); `pointed` is then always null and the `svg` gets `touch-action: none`. */
  input?: 'mouse' | 'touch';
  /** Each node's accessible name (default `graph.a11y.name`). */
  nodeName?: (n: ModelNode) => string;
  /** Slice VG (D-3353): false in the vault graph, where an object with no link gets no mark of its own. */
  markUnlinked?: boolean;
  /** Slice GC (§27.4): a graph view above 14 nodes: lighter links, the dots' least size on screen and `data-node-size`. */
  clustered?: boolean;
  /** Each node's role (default `img`; the phone's `button`, D-3032). */
  nodeRole?: 'img' | 'button';
};

export function GraphCanvas(p: CanvasProps) {
  const { model, positions, size, view } = p;
  const scale: CanvasScale = p.scale ?? 'full';
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const [, setTick] = useState(0);
  /** The node with the DOM focus: only it draws the focus ring element (shown by `:focus-visible`). */
  const [focusedNode, setFocusedNode] = useState<NodeKey | null>(null);
  /** The focused node whose preview, opened by key, took the focus (AP-961): it keeps its ring until the focus comes
   *  back or goes elsewhere (FR-UX-08 AC-14 in the panel: the ring also when the node is selected). */
  const [held, setHeld] = useState<NodeKey | null>(null);
  useEffect(() => {
    if (!held) return;
    const away = (e: Event) => {
      const tg = e.target as Element | null;
      if (tg?.closest?.('[data-preview-popover]')) return;
      setHeld(null);
    };
    document.addEventListener('focusin', away, true);
    document.addEventListener('pointerdown', away, true);
    return () => { document.removeEventListener('focusin', away, true); document.removeEventListener('pointerdown', away, true); };
  }, [held]);
  // R244 (R120): the highlight follows the selected node, else the hovered or focused one.
  // FR-GRP-06 AC-8 (BP-5): the focus a closing preview hands back to its node doesn't light the highlight; the next
  // focus move does.
  const [quiet, setQuiet] = useState<NodeKey | null>(null);
  const touch = p.input === 'touch';
  const pointed = touch ? null : p.hovered ?? (focusedNode !== quiet ? focusedNode : null);
  const hlKey = p.selected ?? pointed;
  const hl = useMemo(() => highlightSets(hlKey, model), [hlKey, model]);
  const bySort = useMemo(() => new Map(model.nodes.map((n) => [n.sortKey, n])), [model]);
  const order = p.order ?? tieOrder;
  const ranks = useMemo(() => labelRanks({ model, centre: model.centre, selected: p.selected, hovered: pointed, order }), [model, p.selected, pointed, order]);
  // Slice GR-2 (v1-views §56.2, §57.3, §58.1): a centreless model (a Graph display on a view) has no depth attribute,
  // every edge is a spoke (stroke-opacity 0.5, D-2868), and a node with no edge carries `data-unlinked` (D-2867).
  const centreless = model.centre === null;
  const linked = useMemo(() => {
    if (!centreless || p.markUnlinked === false) return null;
    const out = new Set<string>();
    for (const e of model.edges) { out.add(sortKey(e.a)); out.add(sortKey(e.b)); }
    return out;
  }, [model, centreless, p.markUnlinked]);
  const tx = size.width / 2 + view.panX, ty = size.height / 2 + view.panY;
  const zoom = view.zoom > 0 ? view.zoom : 1;
  // Without a keyboard map (`onKey`) the canvas draws no focus ring and no tab stop (v1-graph §16 seams).
  const keys = !!p.onKey && !touch;
  const stop = !keys ? null : p.focusKey && bySort.size && model.nodes.some((n) => n.key === p.focusKey) ? p.focusKey : model.centre;

  // R243 (D-2883): after every draw (zoom, pan, hover, focus, selection, a new result), the labels' on-screen boxes decide
  // which are shown: the centre's and the hovered or focused node's always, the rest by rank without overlaps. A hidden
  // label keeps its box (`visibility: hidden`). React never sets these two, so a re-render keeps the plan until it runs.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const items: { key: NodeKey; rank: number; box: Rect }[] = [];
    const els = new Map<NodeKey, SVGGElement>();
    // Slice VG (§25, D-3354): in dot mode only the centre and the shown node's neighbourhood are candidates.
    const cand = labelCandidates(model, { centre: model.centre, selected: p.selected, pointed });
    // Slice GS (§26.4, D-3404): a candidate's label that would leave the canvas moves inside it; measured unmoved.
    const shifts = [...svg.querySelectorAll<SVGGElement>('[data-graph-label] > [data-label-shift]')];
    for (const g of shifts) if (g.hasAttribute('transform')) g.removeAttribute('transform');
    const c = svg.getBoundingClientRect();
    const canvas: Rect = { left: c.left, top: c.top, right: c.right, bottom: c.bottom };
    const box = (r: DOMRect): Rect => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    const moves: [SVGGElement, SVGGElement, { dx: number; dy: number; above: boolean }][] = [];
    for (const l of svg.querySelectorAll<SVGGElement>('[data-graph-label]')) {
      const key = l.getAttribute('data-label-key');
      const text = l.querySelector('text');
      if (key === null || !text) continue;
      let r = box(text.getBoundingClientRect());
      els.set(key, l);
      // Only a candidate can show, so only a candidate is moved; every other label is left unmoved (cleared above).
      if (!cand || cand.has(key)) {
        const inner = l.querySelector<SVGGElement>(':scope > [data-label-shift]');
        const mark = l.parentElement?.querySelector('[data-node-mark]');
        if (inner && mark) {
          const move = labelShift(box(l.getBoundingClientRect()), box(mark.getBoundingClientRect()), canvas);
          r = { left: r.left + move.dx, top: r.top + move.dy, right: r.right + move.dx, bottom: r.bottom + move.dy };
          moves.push([l, inner, move]);
        }
      } else if (l.hasAttribute('data-label-above')) l.removeAttribute('data-label-above');
      items.push({ key, rank: Number(l.getAttribute('data-label-rank')), box: r });
    }
    for (const [l, inner, m] of moves) {
      if (m.dx || m.dy) inner.setAttribute('transform', `translate(${m.dx / zoom} ${m.dy / zoom})`);
      if (m.above) l.setAttribute('data-label-above', 'true');
      else if (l.hasAttribute('data-label-above')) l.removeAttribute('data-label-above');
    }
    const always = [model.centre, pointed].filter((k): k is NodeKey => k !== null);
    const shown = labelPlan(cand ? items.filter((it) => cand.has(it.key)) : items, always);
    for (const [k, l] of els) {
      const on = shown.has(k);
      if (l.getAttribute('data-label-shown') !== String(on)) l.setAttribute('data-label-shown', String(on));
      l.style.visibility = on ? '' : 'hidden';
    }
  // A pan moves every box alike, so it keeps the plan (slice GT: 1,000 names aren't measured at each step of a drag).
  }, [model, positions, view.zoom, ranks, pointed, scale, p.selected]);

  const depthOf = (id: Parameters<typeof sortKey>[0]) => bySort.get(sortKey(id))?.node.depth ?? 99;
  return (
    <svg ref={svgRef} className="graph-svg" role="group" aria-label={p.name} aria-description={p.help} width={size.width} height={size.height}
      data-zoom={String(view.zoom)} data-layout-size={`${(p.layoutSize ?? size).width}x${(p.layoutSize ?? size).height}`} {...(p.svgAttrs ?? {})}
      style={touch ? { touchAction: 'none' } : undefined}
      onKeyDown={(e) => {
        e.currentTarget.removeAttribute('data-pointer');
        // WebKit finds no next element after a focused SVG `<g>`: Tab and ⇧Tab leave the canvas here (AP-935).
        if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const svg = e.currentTarget;
          const next = tabNeighbour(svg, e.shiftKey, scale === 'panel');
          if (next) {
            e.preventDefault();
            const wrapped = !!(svg.compareDocumentPosition(next) & (e.shiftKey ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING));
            next.focus();
            if (wrapped) armReturn(next, svg, e.shiftKey);
          }
          return;
        }
        const el = (e.target as Element).closest('[data-graph-node]') as SVGGElement | null;
        const n = el && model.nodes.find((x) => x.key === el.getAttribute('data-node-key'));
        if (el && n) p.onKey?.(e, n, el);
      }}
      onBlur={(e) => { const to = e.relatedTarget as Node | null; if (to && !e.currentTarget.contains(to)) p.onFocusKey?.(null); }}
      onPointerDown={touch ? undefined : (e) => {
        // Pointer input hides the focus ring until the next key (FR-UX-08 AC-3: `:focus-visible` only).
        e.currentTarget.setAttribute('data-pointer', '');
        if ((e.target as Element).closest('[data-graph-node]')) return;
        drag.current = { x: e.clientX, y: e.clientY, panX: view.panX, panY: view.panY, moved: false };
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={touch ? undefined : (e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 3) return;
        if (!d.moved) p.onPan?.();
        d.moved = true;
        p.onView({ ...view, panX: d.panX + dx, panY: d.panY + dy });
      }}
      onPointerUp={touch ? undefined : () => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved) p.onEmpty();
        setTick((n) => n + 1);
      }}>
      <defs>
        <pattern id="graph-dots" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" className="graph-dot" />
        </pattern>
      </defs>
      <rect className="graph-bg" x={0} y={0} width={size.width} height={size.height} />
      <rect className="graph-grid" x={0} y={0} width={size.width} height={size.height} fill="url(#graph-dots)" />
      <g ref={p.contentRef} transform={`translate(${tx} ${ty}) scale(${view.zoom})`}>
        <g className="graph-edges">
          {model.edges.map((e) => {
            const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
            const pa = a && positions.get(a.key), pb = b && positions.get(b.key);
            if (!a || !b || !pa || !pb) return null;
            const tier = centreless ? 'spoke' : edgeTier(e, depthOf);
            const rest = p.clustered ? (centreless || tier === 'rest' ? CLUSTER_EDGE.rest : CLUSTER_EDGE.spoke) : tier === 'spoke' ? EDGE.spoke : EDGE.rest;
            const on = !!hl && hl.edges.has(edgeKey(e));
            const dim = !!hl && !on;
            const kinds = [...new Set(e.ways.map((w) => w.kind))].join(' ');
            return (
              <line key={`${a.sortKey}|${b.sortKey}`} data-graph-edge="" data-a={a.sortKey} data-b={b.sortKey} data-kinds={kinds} data-style={e.style}
                data-edge-tier={tier} data-highlighted={on ? 'true' : undefined} data-dimmed={dim ? 'true' : undefined}
                x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} vectorEffect="non-scaling-stroke"
                className={`graph-edge${on ? ' hl' : ''}`}
                style={{ strokeWidth: on ? EDGE.hlWidth : EDGE.width, strokeOpacity: on ? EDGE.hlOpacity : rest, strokeDasharray: 'none', opacity: dim ? DIM_OPACITY : undefined }} />
            );
          })}
        </g>
        <g className="graph-nodes">
          {model.nodes.map((n) => {
            const pos = positions.get(n.key);
            if (!pos) return null;
            const isTag = n.node.typeKey === 'tag';
            const dim = !!hl && !hl.nodes.has(n.key);
            const selected = p.selected === n.key;
            const ring = p.ring && p.ring.key === n.key ? p.ring : null;
            const typeName = typeNameOf(n.node.typeKey);
            const least = p.clustered && n.shape === 'dot' ? DOT_MIN_SCREEN / zoom : 0;
            const own = markBox(n, scale), box = own.w < least ? { ...own, w: least, h: least } : own;
            const { w, h } = box;
            const focusRing = keys && (focusedNode === n.key || held === n.key);
            const hr = ring ? hoverRing(n.shape, box) : null;
            const common = {
              'data-graph-node': '', 'data-type': n.node.typeKey, 'data-depth': centreless ? undefined : n.node.depth, 'data-size-step': n.step, 'data-node-size': p.clustered && n.shape === 'dot' ? n.size : undefined,
              'data-unlinked': linked && !linked.has(n.sortKey) ? '' : undefined,
              'data-shape': n.shape, 'data-mode': n.mode, 'data-dimmed': dim ? 'true' : undefined,
              'data-selected': selected ? 'true' : undefined, 'data-node-key': n.key, tabIndex: n.key === stop ? 0 : -1, role: p.nodeRole ?? 'img',
              'aria-label': p.nodeName ? p.nodeName(n) : t('graph.a11y.name', { title: displayTitle(n.node), type: typeName }), 'aria-description': p.describe?.(n),
              className: `graph-node${n.centre ? ' centre' : ''}${p.entering.has(n.key) ? ' graph-enter' : ''}`,
              transform: `translate(${pos.x} ${pos.y})`, style: { opacity: dim ? DIM_OPACITY : undefined },
              onPointerEnter: touch ? undefined : () => { p.onHover(n.key); p.onNodePointer?.(n, true); },
              onPointerMove: touch ? undefined : () => p.onNodePointer?.(n, true),
              onPointerLeave: touch ? undefined : () => { p.onHover(null); p.onNodePointer?.(n, false); },
              onFocus: () => { setQuiet(held === n.key ? n.key : null); setFocusedNode(n.key); setHeld(null); p.onFocusKey?.(n.key); },
              onBlur: (e: React.FocusEvent) => {
                const to = e.relatedTarget as Element | null;
                if (to?.closest?.('[data-preview-popover]')) setHeld(n.key);
                setFocusedNode((k) => (k === n.key ? null : k));
              },
              'data-focus-held': held === n.key ? '' : undefined,
              onClick: (e: React.MouseEvent<SVGGElement>) => { e.stopPropagation(); p.onNodeClick(n, e.currentTarget, e); },
              onDoubleClick: touch ? undefined : (e: React.MouseEvent) => { e.stopPropagation(); p.onOpen(n); },
            } as const;
            const hoverEl = hr && (hr.kind === 'circle'
              ? <circle key={ring!.seq} data-hover-ring="" r={hr.w / 2} pathLength={100} transform="rotate(-90)" className="graph-hover-ring" style={{ animationDuration: `${ring!.ms}ms` }} />
              : <rect key={ring!.seq} data-hover-ring="" x={-hr.w / 2} y={-hr.h / 2} width={hr.w} height={hr.h} rx={hr.rx} pathLength={100} className="graph-hover-ring" style={{ animationDuration: `${ring!.ms}ms` }} />);
            // R260 (§21.12.4): one branch for every node; a tag node differs in its attributes and its paint only.
            const paint = markPaint(n.node, colourOf(n.node.typeKey));
            const icon = chipIcon(n.node.typeKey);
            const dot = n.shape === 'dot';
            const cr = n.centre ? CENTRE_RING.gap : 0;
            const near = n.node.depth <= 1;
            const weight = near ? LABEL.weightNear : LABEL.weightFar;
            const label = labelText(n.node);
            // D-2832: in dot mode the hovered or focused node's label carries its type icon before the text.
            const labelIcon = dot && pointed === n.key;
            const iconPx = 12 / zoom;
            const textW = labelIcon ? textWidth(label, LABEL.font, weight) / zoom : 0;
            const tileIcon = n.centre ? 20 : 16;
            return (
              <g key={n.key} {...common} data-tag-key={isTag ? n.node.tagKey ?? '' : undefined} data-path={isTag ? undefined : n.node.path ?? undefined}>
                {dot
                  ? <circle data-node-mark="" r={w / 2} className="graph-mark-dot" style={{ fill: paint.dot }} />
                  : (
                    <g data-node-mark="" className="graph-mark-tile">
                      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={TILE_RADIUS} style={{ fill: paint.tileFill, stroke: paint.tileStroke, strokeWidth: 1.5 }} />
                      <g transform={`translate(${-tileIcon / 2} ${-tileIcon / 2})`} style={{ color: paint.icon }}>
                        <Icon name={icon.glyph} dataIcon={icon.def} size={tileIcon} />
                      </g>
                    </g>
                  )}
                {n.centre && (dot
                  ? <circle data-centre-ring="" r={w / 2 + cr} className="graph-centre-ring" />
                  : <rect data-centre-ring="" x={-w / 2 - cr} y={-h / 2 - cr} width={w + 2 * cr} height={h + 2 * cr} rx={TILE_RADIUS + cr} className="graph-centre-ring" />)}
                {/* FR-UX-08 AC-3 (unchanged by GR-1): a selected node keeps an `--hl` ring, drawn as the centre's (CP-2);
                    the centre's own ring already marks it. */}
                {selected && !n.centre && (dot
                  ? <circle data-selection-ring="" r={w / 2 + CENTRE_RING.gap} className="graph-centre-ring" />
                  : <rect data-selection-ring="" x={-w / 2 - CENTRE_RING.gap} y={-h / 2 - CENTRE_RING.gap} width={w + 2 * CENTRE_RING.gap} height={h + 2 * CENTRE_RING.gap} rx={TILE_RADIUS + CENTRE_RING.gap} className="graph-centre-ring" />)}
                {focusRing && (dot
                  ? <circle r={w / 2 + cr + 5.5} className="graph-focus-ring" />
                  : <rect x={-w / 2 - cr - 5.5} y={-h / 2 - cr - 5.5} width={w + 2 * (cr + 5.5)} height={h + 2 * (cr + 5.5)} rx={TILE_RADIUS + cr + 5.5} className="graph-focus-ring" />)}
                {hoverEl}
                {/* Slice GR-2 (§58.1): on a view's Graph a transparent strip under the mark down to its label is part of the
                    node, so a pointer at the node's box centre (mark and label) reaches it; it is no mark (after it). */}
                {centreless && <rect data-node-hit="" x={-w / 2} y={-h / 2} width={w} height={h + (LABEL.gap + LABEL.font * 1.4) / zoom} style={{ fill: 'transparent', stroke: 'none' }} />}
                <g data-graph-label="" data-label-key={n.key} data-label-rank={ranks.get(n.key)} className="graph-label"
                  transform={`translate(0 ${h / 2 + (n.centre ? cr + CENTRE_RING.width : 0) + LABEL.gap / zoom})`}
                  style={{ fontSize: LABEL.font / zoom, fontWeight: weight, fill: paint.label, stroke: 'var(--canvas)', strokeWidth: LABEL.halo, paintOrder: 'stroke', strokeLinejoin: 'round' }}>
                  {/* §26.4 (D-3404): R243's pass sets this group's transform when the label would leave the canvas; React never does. */}
                  <g data-label-shift="">
                    {labelIcon && (
                      <g transform={`translate(${-textW / 2 - iconPx - 3 / zoom} 0)`} style={{ color: paint.icon, stroke: 'none' }}>
                        <Icon name={icon.glyph} dataIcon={icon.def} size={iconPx} />
                      </g>
                    )}
                    {/* R243: the halo is 3.5 px on screen; the text's own width undoes the zoom (the group states the on-screen value). */}
                    <text data-user-content="" textAnchor="middle" dominantBaseline="text-before-edge" style={{ strokeWidth: LABEL.halo / zoom }}>{label}</text>
                  </g>
                </g>
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}
