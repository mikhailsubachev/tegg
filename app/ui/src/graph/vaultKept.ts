// Slice VG (v1-graph §24.3, §24.6; D-3362; FR-NAV-03 AC-24): Back or Forward to the vault graph shows it as it was left:
// the same answer (no new `graph_vault`) and the same camera. Kept in memory per vault for this session only; a fresh
// open (the sidebar, the Menu page, the command) asks again and fits the drawing. R273: only when the vault didn't change
// meanwhile (D-3361): a listener that lives for the session counts the vault's graph-relevant changes, and a record
// kept before a change is not restored.
import { events } from '../ipc/client';
import type { View } from './GraphCanvas';
import type { Point } from './layout';
import type { GraphResultDto } from './types';
import { graphRelevant } from './viewState';

/** `positions` and `sizeKey`: the phone page's drawing (the Mac page keeps its own pictures per size). */
/** `at`: `vaultChanges()` when `result` arrived. */
export type VaultKept = { result: GraphResultDto; view: View; filters: string; at: number; positions?: Map<string, Point>; settled?: boolean; sizeKey?: string };

const kept = new Map<string, VaultKept>();
let changes = 0;
let watching = false;

/** Starts the session's change counter (once); the pages call it on mount, before any record is kept. */
export function watchVault(): void {
  if (watching) return;
  watching = true;
  try {
    void events.changed((c) => { if (graphRelevant((c?.paths ?? []).map((x) => x.normalize('NFC')))) changes++; }).catch(() => {});
    void events.progress((x) => { if (x.state === 'done') changes++; }).catch(() => {});
  } catch { /* no event source: nothing to count */ }
}
/** The number of graph-relevant vault changes seen this session. */
export const vaultChanges = (): number => changes;

/** `scope` tells the Mac page's record from the phone page's (their canvases differ) and one vault from another. */
export const keepVault = (scope: string, k: VaultKept): void => { kept.set(scope, k); };

/** The kept record if the page was reached by Back or Forward, its filters are the same and the vault didn't change
 *  since its answer arrived, else null. */
export const keptVault = (scope: string, byHistory: boolean, filters: string): VaultKept | null => {
  watchVault();
  const k = byHistory ? kept.get(scope) : undefined;
  return k && k.filters === filters && k.at === changes ? k : null;
};
