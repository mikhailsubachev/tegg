// Slice GC (docs/contracts/v1-graph.md §27.2): runs the layout in a worker, or in slices on this thread where a worker
// doesn't start (no module workers in the webview, unit tests). Both give the same positions.
import { finalSteps, quickSteps, type ClusterInput, type Positions } from './clusters';
import type { LayoutAnswer } from './layoutWorker';

export type LayoutJob = { cancel(): void };
type On = { quick(p: Positions): void; final(p: Positions): void };

/** How long a worker may take to say that it runs. */
const START_WITHIN = 1000;
/** The longest piece of work on this thread. */
const SLICE = 12;
/** Set when workers don't start here: later jobs don't wait for one again. One late start (a busy computer) isn't that. */
let noWorker = typeof Worker === 'undefined', late = 0;

/** A task break that isn't slowed down to 4 ms as nested timers are. */
function nextTask(f: () => void) {
  const c = new MessageChannel();
  c.port1.onmessage = () => { c.port1.close(); f(); };
  c.port2.postMessage(null);
}
function inSlices(input: ClusterInput, on: On, alive: () => boolean, quick: Positions | null) {
  const run = (steps: Generator<void, Positions, void>, done: (p: Positions) => void) => {
    const slice = () => {
      if (!alive()) return;
      const until = performance.now() + SLICE;
      do {
        const s = steps.next();
        if (s.done) { done(s.value); return; }
      } while (performance.now() < until);
      nextTask(slice);
    };
    nextTask(slice);
  };
  const final = (q: Positions) => run(finalSteps(input, q), on.final);
  if (quick) final(quick);
  else run(quickSteps(input), (q) => { on.quick(q); final(q); });
}

/** `quick` then `final`, each once, both asynchronous; nothing after `cancel()`. */
export function runLayout(input: ClusterInput, on: On): LayoutJob {
  let alive = true, worker: Worker | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  let quick: Positions | null = null;
  const end = () => { clearTimeout(timer); worker?.terminate(); worker = null; };
  const here = () => { end(); if (alive) inSlices(input, on, () => alive, quick); };
  const broken = () => { if (worker) { noWorker = true; here(); } };
  const tooLate = () => { if (worker) { noWorker = ++late >= 2; here(); } };
  if (!noWorker) {
    try {
      worker = new Worker(new URL('./layoutWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<LayoutAnswer>) => {
        if (!alive) return;
        const a = e.data;
        if (a.what === 'started') { late = 0; clearTimeout(timer); }
        else if (a.what === 'quick') { quick = a.positions; on.quick(a.positions); }
        else { end(); on.final(a.positions); }
      };
      worker.onerror = broken;
      worker.onmessageerror = broken;
      timer = setTimeout(tooLate, START_WITHIN);
      worker.postMessage(input);
    } catch { noWorker = true; end(); }
  }
  if (!worker) here();
  return { cancel: () => { alive = false; end(); } };
}
