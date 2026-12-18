// Slice AND-7 (docs/contracts/android-views.md §4): the sort level editor shared by the desktop popover and the phone's
// sheet. Stub: renders nothing until the build.
import type { ReactElement } from 'react';
import type { SortDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';

export function SortLevels(_props: { sort: SortDto[]; type: TypeDto | null | undefined; onChange: (sort: SortDto[]) => void; phone?: boolean }): ReactElement | null {
  return null;
}
