// Slice GC (v1-graph §27.1): what the layouts and the views share, without imports, so `clusters.ts` can run in a worker.

export type Point = { x: number; y: number };
/** D-985: ⌘-scroll / pinch zoom limits and step. */
export const ZOOM_MIN = 0.25, ZOOM_MAX = 4, ZOOM_STEP = 1.25;
/** D-913: a seeded generator, so a layout never depends on chance. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
