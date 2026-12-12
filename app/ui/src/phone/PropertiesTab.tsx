// Slice AND-6 (docs/contracts/android-note-tabs.md §5.2; FR-EDT-07 AC-27…AC-29, FR-INB-02 AC-19; D-3053, D-3054,
// D-3064): the Properties tab. The list is the attribute panel's `tab` variant: the desktop panel's rows in its order,
// edited in place with AND-3's editors and its `commit` (one `note_write`); a read-only note's controls are
// aria-disabled with the reason; the `Review` row holds `ReviewCheck`.
import type { ReactNode } from 'react';
import type { TypeDto } from '../ipc/types';
import { AttributePanel, type Commit } from '../types/AttributePanel';

export function PropertiesTab(p: {
  text: string;
  type: TypeDto;
  types: TypeDto[];
  path: string;
  editable: boolean;
  readOnlyReason: string | null;
  review: ReactNode;
  onCommit: Commit;
  onOpen: (path: string) => void;
  onOpenSource?: (path: string) => void;
  onTag: (key: string) => void;
}) {
  return (
    <AttributePanel text={p.text} type={p.type} types={p.types} path={p.path} editable={p.editable} variant="tab" open otherOpen={false}
      onToggleOther={() => {}} onCommit={p.onCommit} onOpen={p.onOpen} onOpenSource={p.onOpenSource} onTag={p.onTag}
      readOnlyReason={p.readOnlyReason} review={p.review} />
  );
}
