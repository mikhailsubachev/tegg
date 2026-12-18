// Slice AND-7 (docs/contracts/android-views.md §4; RA39; D-3387…D-3398): the sort of a type page's tab on this phone, as
// a sheet. Stub: renders nothing until the build.
import type { ReactElement } from 'react';
import type { SortDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';

export function PhoneSortSheet(_props: {
  type: TypeDto;
  levels: SortDto[];
  saved: SortDto[];
  opener: HTMLElement;
  onChange: (levels: SortDto[] | null) => void;
  onClose: () => void;
}): ReactElement | null {
  return null;
}
