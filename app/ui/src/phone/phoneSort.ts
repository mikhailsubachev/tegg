// Slice AND-7 (docs/contracts/android-views.md §2; D-3383, D-3384, D-3394): the sort in force on the phone.
import type { LaneCardDto, QueryResultDto, QueryRowDto, SortDto } from '../ipc/queries';
import type { TypeDto, TypeRowDto } from '../ipc/types';
import { sortTypeRows } from '../views/allSort';

const nfc = (s: string) => s.normalize('NFC');
const BUILT_IN = new Set(['title', 'created', 'modified']);

/** Whether `by` still names a sortable property of `type` (D-3394). Without a type every level is kept. */
function known(by: string, type: TypeDto | null | undefined): boolean {
  const k = nfc(by);
  if (BUILT_IN.has(k)) return true;
  if (!type) return true;
  return (type.attributes ?? []).some((a) => nfc(a.key) === k);
}

/** The phone's levels whose property still exists, or the saved sort when none is left or there is no phone sort. */
export function effectiveSort(saved: readonly SortDto[], phone: readonly SortDto[] | null, type: TypeDto | null | undefined): SortDto[] {
  const kept = (phone ?? []).filter((l) => known(l.by, type));
  return kept.length ? kept.map((l) => ({ ...l })) : saved.map((l) => ({ ...l }));
}

/** Same levels in the same order (keys NFC). */
export function samePhoneSort(a: readonly SortDto[], b: readonly SortDto[]): boolean {
  return a.length === b.length && a.every((l, i) => nfc(l.by) === nfc(b[i].by) && l.order === b[i].order);
}

/** A run's result in another sort (D-3383, D-3398): the rows sorted as the type page does (the levels, then title, then
 *  path), and every lane's and day's cards re-pointed and put in the rows' new order. Lanes and groups keep their order.
 *  The same object when there are no rows. */
export function resortResult(r: QueryResultDto, sort: readonly SortDto[], type: TypeDto, coll: Intl.Collator): QueryResultDto {
  if (!r.rows.length || !sort.length) return r;
  const order = sortTypeRows(r.rows as unknown as TypeRowDto[], [...sort], type, coll) as unknown as QueryRowDto[];
  const at = new Map<QueryRowDto, number>(order.map((row, i) => [row, i]));
  const moved = r.rows.map((row, i) => at.get(row) ?? i);
  const cards = (cs: LaneCardDto[]) => cs.map((c) => ({ ...c, row: moved[c.row] ?? c.row })).sort((a, b) => a.row - b.row);
  const group = r.group ? { ...r.group, lanes: r.group.lanes.map((l) => ({ ...l, cards: cards(l.cards), days: l.days.map((d) => ({ ...d, cards: cards(d.cards) })) })) } : r.group;
  return { ...r, rows: order, group };
}
