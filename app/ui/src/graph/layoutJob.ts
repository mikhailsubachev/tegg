// Slice GC (docs/contracts/v1-graph.md §27.2): runs the layout off the UI thread, or in slices on it. Stub until the build.
import type { ClusterInput, Positions } from './clusters';

export type LayoutJob = { cancel(): void };
/** `quick` then `final`, each once, both asynchronous; nothing after `cancel()`. */
export function runLayout(_input: ClusterInput, _on: { quick(p: Positions): void; final(p: Positions): void }): LayoutJob {
  throw new Error('slice GC: not built yet');
}
