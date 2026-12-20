// Slice GC (docs/contracts/v1-graph.md §27.2): the Web Worker entry of the clustered layout. In: a `ClusterInput`; out:
// `started` at once (the worker runs), then the quick and the final positions. One input per worker; `layoutJob.ts`
// ends it.
import { finalLayout, quickLayout, type ClusterInput, type Positions } from './clusters';

export type LayoutAnswer = { what: 'started' } | { what: 'quick' | 'final'; positions: Positions };

const scope = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage: (m: LayoutAnswer) => void; onmessage?: unknown };
if (typeof scope.WorkerGlobalScope !== 'undefined') {
  scope.onmessage = (e: MessageEvent<ClusterInput>) => {
    scope.postMessage({ what: 'started' });
    const quick = quickLayout(e.data);
    scope.postMessage({ what: 'quick', positions: quick });
    scope.postMessage({ what: 'final', positions: finalLayout(e.data, quick) });
  };
}
