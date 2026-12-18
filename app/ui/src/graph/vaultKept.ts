// Slice VG (v1-graph §24.3, §24.6; D-3362; FR-NAV-03 AC-24): Back or Forward to the vault graph shows it as it was left:
// the same answer (no new `graph_vault`) and the same camera. Kept in memory per vault for this session only; a fresh
// open (the sidebar, the Menu page, the command) asks again and fits the drawing.
import type { View } from './GraphCanvas';
import type { Point } from './layout';
import type { GraphResultDto } from './types';

/** `positions` and `sizeKey`: the phone page's drawing (the Mac page keeps its own pictures per size). */
export type VaultKept = { result: GraphResultDto; view: View; filters: string; positions?: Map<string, Point>; sizeKey?: string };

const kept = new Map<string, VaultKept>();

/** `scope` tells the Mac page's record from the phone page's (their canvases differ). */
export const keepVault = (scope: string, k: VaultKept): void => { kept.set(scope, k); };

/** The kept record if the page was reached by Back or Forward and its filters are the same, else null. */
export const keptVault = (scope: string, byHistory: boolean, filters: string): VaultKept | null => {
  const k = byHistory ? kept.get(scope) : undefined;
  return k && k.filters === filters ? k : null;
};
