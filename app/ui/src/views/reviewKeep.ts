// Review from a Wall card (docs/contracts/v1-views.md §66; D-3459, D-3482): a card marked reviewed in a view that
// filters on `review` stays where it was until the view unmounts or its filters change. Pure functions; the view holds
// the `kept` set.
import type { FilterItemDto, LaneDto, QueryDefDto, QueryResultDto, QueryRowDto } from '../ipc/queries';

const nfc = (s: string) => s.normalize('NFC');

/** Any filter item whose key is `review`, at any depth, with any operator (D-3482). */
export function filtersOnReview(def: QueryDefDto | null | undefined): boolean {
  const walk = (items: FilterItemDto[] | undefined): boolean =>
    (items ?? []).some((f) => (f.kind === 'filter' ? nfc(String(f.key)).trim().toLowerCase() === 'review' : f.kind === 'group' ? walk(f.filters) : false));
  return walk(def?.filters);
}

/** `next` with every kept path that `prev` showed and `next` no longer has put back at its old index, and on a grouped
 *  Wall in its old lane at its old place there (a lane `next` lacks comes back at its old position). `total` and the lane
 *  counts the view shows leave kept cards out (they read `next`'s). */
export function keepReviewed(prev: QueryResultDto, next: QueryResultDto, kept: Set<string>): QueryResultDto {
  const inNext = new Set(next.rows.map((r) => nfc(r.path)));
  const keepSet = new Set([...kept].map(nfc));
  const back = prev.rows.map((r, i) => ({ r, i })).filter(({ r }) => keepSet.has(nfc(r.path)) && !inNext.has(nfc(r.path)));
  if (back.length === 0) return next;
  // Rows: next's in order, each kept row inserted at its old index (in old-index order).
  const rows: { row: QueryRowDto; from: 'next' | 'prev'; i: number }[] = next.rows.map((row, i) => ({ row, from: 'next', i }));
  for (const { r, i } of back) rows.splice(Math.min(i, rows.length), 0, { row: r, from: 'prev', i });
  const nextAt = new Map<number, number>();
  const prevAt = new Map<number, number>();
  rows.forEach((x, at) => (x.from === 'next' ? nextAt : prevAt).set(x.i, at));
  let group = next.group;
  if (next.group && prev.group) {
    const lanes: LaneDto[] = next.group.lanes.map((l) => ({
      ...l,
      cards: l.cards.map((c) => ({ ...c, row: nextAt.get(c.row) ?? c.row })),
      days: l.days.map((d) => ({ ...d, cards: d.cards.map((c) => ({ ...c, row: nextAt.get(c.row) ?? c.row })) })),
    }));
    for (const { i } of back) {
      prev.group.lanes.forEach((pl, li) => {
        const ci = pl.cards.findIndex((c) => c.row === i);
        if (ci < 0) return;
        let lane = lanes.find((l) => l.id === pl.id);
        if (!lane) {
          lane = { ...pl, cards: [], days: [] };
          lanes.splice(Math.min(li, lanes.length), 0, lane);
        }
        lane.cards.splice(Math.min(ci, lane.cards.length), 0, { ...pl.cards[ci], row: prevAt.get(i)! });
      });
    }
    group = { ...next.group, lanes };
  }
  return { ...next, rows: rows.map((x) => x.row), group };
}
