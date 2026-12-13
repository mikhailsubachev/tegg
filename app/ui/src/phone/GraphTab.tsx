// Slice AND-6 (docs/contracts/android-note-tabs.md §5.5; FR-GRP-01 AC-81…AC-84, FR-GRP-03 AC-15; D-3045, D-3046,
// D-3057): a note's Graph tab. Mounted only while shown (no `graph_neighbourhood` otherwise); the phone's graph with
// `cap: GRAPH_DRAWN_MAX` (D-3141) and the shared `graph.full` state; `Full screen` opens `graph/<path>` (a new history entry).
import { useEffect, useRef } from 'react';
import { graphTabCommand } from './noteTabs';
import type { GraphViewStateDto } from '../graph/types';
import { PhoneGraphView, type PhoneGraphNav } from './PhoneGraphPage';

export function GraphTab(p: { path: string; view: GraphViewStateDto | undefined; onView: (next: GraphViewStateDto) => void; nav: PhoneGraphNav; onFullScreen: () => void }) {
  const commandRef = useRef<((id: string) => boolean) | null>(null);
  const statusRef = useRef<(() => { types: string[] }) | null>(null);
  // §8.2: the depth buttons and `Center graph here` run by id while the tab is shown (FR-UX-03 AC-70).
  useEffect(() => {
    const run = (id: string) => commandRef.current?.(id) ?? false;
    graphTabCommand.run = run;
    return () => { if (graphTabCommand.run === run) graphTabCommand.run = null; };
  }, []);
  return (
    <PhoneGraphView path={p.path} view={p.view} onView={p.onView} nav={p.nav} commandRef={commandRef} statusRef={statusRef}
      headingEl={null} slot={null} variant="tab" onFullScreen={p.onFullScreen} />
  );
}
