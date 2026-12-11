// Slice AND-6 (docs/contracts/android-note-tabs.md §5.5; FR-GRP-01 AC-81…AC-84, FR-GRP-03 AC-15; D-3045, D-3046,
// D-3057): a note's Graph tab. Mounted only while shown (no `graph_neighbourhood` otherwise); the phone's graph with
// `cap: 60` and the shared `graph.full` state; `Full screen` opens `graph/<path>` (a new history entry).
import { useRef } from 'react';
import type { GraphViewStateDto } from '../graph/types';
import { PhoneGraphView, type PhoneGraphNav } from './PhoneGraphPage';

export function GraphTab(p: { path: string; view: GraphViewStateDto | undefined; onView: (next: GraphViewStateDto) => void; nav: PhoneGraphNav; onFullScreen: () => void }) {
  const commandRef = useRef<((id: string) => boolean) | null>(null);
  const statusRef = useRef<(() => { types: string[] }) | null>(null);
  return (
    <PhoneGraphView path={p.path} view={p.view} onView={p.onView} nav={p.nav} commandRef={commandRef} statusRef={statusRef}
      headingEl={null} slot={null} variant="tab" onFullScreen={p.onFullScreen} />
  );
}
