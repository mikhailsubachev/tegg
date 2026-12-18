// Slice AND-7 (docs/contracts/android-views.md §2; D-3383, D-3384, D-3394): the sort in force on the phone. Stub.
import type { SortDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';

/** The phone's levels whose property still exists, or the saved sort when none is left or there is no phone sort. */
export function effectiveSort(_saved: readonly SortDto[], _phone: readonly SortDto[] | null, _type: TypeDto | null | undefined): SortDto[] {
  throw new Error('not implemented: effectiveSort');
}

/** Same levels in the same order (keys NFC). */
export function samePhoneSort(_a: readonly SortDto[], _b: readonly SortDto[]): boolean {
  throw new Error('not implemented: samePhoneSort');
}
