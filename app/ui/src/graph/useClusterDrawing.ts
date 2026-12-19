// Slice GC (docs/contracts/v1-graph.md §27.5, §27.6; graph-clusters.md R278, R280): how every graph view draws more than 14
// nodes: the quick picture with the camera on it, then one glide to the final one, the camera with it unless the user
// moved it or selected a node meanwhile. One hook for the full view, the side panel and the phone (D-3430).
import { useEffect, useRef, useState } from 'react';
import { ipc } from '../ipc/client';
import { clusterInput, fitDrawing, placeNew, type Positions } from './clusters';
import type { View } from './GraphCanvas';
import type { GraphModel, NodeKey } from './graphModel';
import { runLayout, type LayoutJob } from './layoutJob';
import { drawnOf, type Drawn, type Point } from './layout';
import { MARK_MODE_LIMIT } from './marks';
import { GLIDE_MS, glide } from './room';
import { reduceMotion } from './viewState';

type Size = { width: number; height: number };
/** Whether a drawing of the model takes this way; up to 14 nodes `layout.ts` draws it. */
export const clustered = (m: GraphModel): boolean => m.nodes.length > MARK_MODE_LIMIT;
/** The first camera and `Fit to screen` (§27.3). */
export const clusterCamera = (m: GraphModel, positions: Positions, size: Size): View => fitDrawing(positions, new Map(m.nodes.map((n) => [n.key, n.size])), size);

type State = { state: 'quick' | 'settled' | null; pass: boolean };
export type DrawOptions = {
  filters: string;
  /** A picture whose nodes keep their places (a vault change, Back); without it the layout is fresh. */
  kept?: Drawn | null;
  /** With `kept`: the camera to show, or `fit`; without it the camera stays. */
  camera?: View | 'fit';
  /** The relayout after a resize marks `graph-relayout` (D-2924) in place of `graph-ready`. */
  relayout?: boolean;
  /** In the commit that first shows the new picture. */
  onDrawn?: () => void;
};

export function useClusterDrawing(o: {
  setPositions: (p: Map<NodeKey, Point>) => void;
  setView: (f: (v: View) => View) => void;
  view: () => View;
  selected: () => NodeKey | null;
  /** The picture the view goes to, quick or final (a glide's target while it runs). */
  onPicture: (d: Drawn) => void;
  onReady: () => void;
}) {
  const host = useRef(o);
  host.current = o;
  const [state, setState] = useState<State>({ state: null, pass: false });
  /** The model of the picture on screen: the old one stays until the new one has places. */
  const [model, setModel] = useState<GraphModel | null>(null);
  const job = useRef<LayoutJob | null>(null);
  const run = useRef(0);
  const frame = useRef(0);
  /** A `graph-ready` not marked yet, when a resize replaces the first layout. */
  const owed = useRef(false);
  /** The camera the drawing set last; any other one is the user's. It outlives a job, so that a vault change before the
   *  final picture doesn't take the user's camera for its own. */
  const ours = useRef<View | null>(null);
  /** The selection the quick picture came with; another one later is the user's (R278). */
  const base = useRef<NodeKey | null>(null);
  /** Where a running glide takes the camera. */
  const goal = useRef<View | null>(null);

  const stop = () => {
    run.current++;
    job.current?.cancel();
    job.current = null;
    cancelAnimationFrame(frame.current);
  };
  useEffect(() => stop, []);

  const mark = (name: string) => { void ipc.perfMark(name).catch(() => {}); };
  const afterPaint = (f: () => void) => requestAnimationFrame(() => requestAnimationFrame(f));
  const ready = () => { mark('graph-ready'); host.current.onReady(); };

  /** A drawing of up to 14 nodes: shown at once, both marks together. */
  const plain = (m: GraphModel) => {
    stop();
    goal.current = null;
    ours.current = null;
    owed.current = false;
    setModel(m);
    setState({ state: 'settled', pass: false });
    afterPaint(() => { ready(); mark('graph-settled'); });
  };

  const draw = (m: GraphModel, size: Size, opt: DrawOptions) => {
    stop();
    const glideTo = goal.current;
    goal.current = null;
    const my = run.current, alive = () => run.current === my;
    const input = clusterInput(m, size);
    let shown: Positions | null = null;
    let painted: Promise<void> = Promise.resolve();
    const aim = (next: View, always = false) => { const was = ours.current; ours.current = next; host.current.setView((v) => (always || v === was ? next : v)); };
    const picture = (p: Positions, settled: boolean) => { shown = p; host.current.onPicture({ ...drawnOf(m, p, size, opt.filters), settled }); };
    const show = (p: Positions, settled: boolean) => {
      picture(p, settled);
      host.current.setPositions(p);
      setModel(m);
      setState({ state: settled ? 'settled' : 'quick', pass: settled });
      opt.onDrawn?.();
      if (opt.relayout) mark('graph-relayout');
      const first = !opt.relayout || owed.current;
      painted = new Promise((done) => afterPaint(() => {
        if (alive()) { if (first) { owed.current = false; ready(); } if (settled) mark('graph-settled'); }
        done();
      }));
    };
    const settle = () => { setState({ state: 'settled', pass: true }); afterPaint(() => { if (alive()) mark('graph-settled'); }); };
    const final = async (to: Positions) => {
      await painted;
      await (window as { __TEGG_TEST_HOLD_FINAL__?: Promise<void> }).__TEGG_TEST_HOLD_FINAL__;
      if (!alive() || !shown) return;
      const from = shown, start = ours.current;
      const now = host.current.selected();
      const fit = start && (now === null || now === base.current) ? clusterCamera(m, to, size) : null;
      picture(to, true);
      if (reduceMotion()) {
        host.current.setPositions(to);
        if (fit) aim(fit);
        settle();
        return;
      }
      goal.current = fit;
      const t0 = performance.now();
      const step = () => {
        const ms = performance.now() - t0, end = ms >= GLIDE_MS;
        const next = new Map<NodeKey, Point>();
        for (const [k, p] of to) next.set(k, end ? p : glide(from.get(k) ?? p, p, ms));
        host.current.setPositions(next);
        if (fit && start && goal.current === fit) {
          const at = (a: number, b: number) => glide({ x: a, y: 0 }, { x: b, y: 0 }, ms).x;
          aim(end ? fit : { ...fit, zoom: at(start.zoom, fit.zoom), panX: at(start.panX, fit.panX), panY: at(start.panY, fit.panY) });
        }
        if (end) { goal.current = null; settle(); } else frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    };

    if (opt.kept) {
      const p = placeNew(input, opt.kept.positions);
      if (opt.camera) {
        const fit = clusterCamera(m, p, size), c = opt.camera === 'fit' ? fit : opt.camera;
        base.current = host.current.selected();
        aim(c, true);
        // Any other camera brought back is the user's: the final picture doesn't move it.
        if (c.zoom !== fit.zoom || c.panX !== fit.panX || c.panY !== fit.panY) ours.current = null;
      } else if (glideTo) aim(glideTo); // a glide cut short: the camera goes where the nodes go
      show(p, !!opt.kept.settled);
      if (!opt.kept.settled) job.current = runLayout(input, { quick: () => {}, final: (f) => { void final(f); } });
      return;
    }
    if (!opt.relayout) owed.current = true;
    setState({ state: null, pass: false });
    job.current = runLayout(input, {
      quick: (p) => { base.current = host.current.selected(); show(p, false); aim(clusterCamera(m, p, size), true); },
      final: (p) => { void final(p); },
    });
  };

  const attrs = { 'data-graph-state': state.state ?? undefined, 'data-graph-pass': state.state === 'settled' && state.pass ? 'run' : undefined };
  /** The model to draw: the last picture's, unless it has another centre than `now`. */
  const modelFor = (now: GraphModel): GraphModel => (model && model.centre === now.centre ? model : now);
  /** A camera or a selection the app set (Fit to screen, a hand-over), not the user: the final picture still fits. */
  const own = (v: View): View => { ours.current = v; goal.current = null; return v; };
  const adopt = (k: NodeKey | null) => { base.current = k; };
  /** The camera to keep for Back: during a glide the one it goes to. */
  const resting = (v: View): View => (goal.current && v === ours.current ? goal.current : v);
  return { draw, plain, stop, modelFor, attrs, own, adopt, resting };
}
