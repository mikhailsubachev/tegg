// Review from a Wall card (docs/contracts/v1-views.md part seven §66; FR-INB-02 AC-22, AC-24; D-3459, D-3482): the pure
// part. A view that filters on `review` keeps the cards the user marked reviewed in place (dimmed) while it is mounted,
// though the next run no longer has them.
import type { FilterItemDto, LaneCardDto, LaneDto, QueryDefDto, QueryResultDto, QueryRowDto } from '../ipc/queries';

const nfc = (s: string) => s.normalize('NFC');

/** D-3482: any filter item whose key is `review`, at any depth, with any operator. */
export function filtersOnReview(def: QueryDefDto | null | undefined): boolean {
  const any = (items: FilterItemDto[] | null | undefined): boolean => (items ?? []).some((f) =>
    (f.kind === 'filter' && nfc(f.key) === 'review') || (f.kind === 'group' && any(f.filters)));
  return any(def?.filters as FilterItemDto[] | undefined);
}

/** `next` with every kept path that `prev` showed and `next` lacks put back at its old index (and, grouped, in its old
 *  lanes at its old index there). Counts (`total`) stay those of `next`. */
export function keepReviewed(prev: QueryResultDto, next: QueryResultDto, kept: Set<string>): QueryResultDto {
  if (kept.size === 0) return next;
  const keptN = new Set([...kept].map(nfc));
  const inNext = new Set(next.rows.map((r) => nfc(r.path)));
  const back = prev.rows.map((r, i) => ({ r, i })).filter(({ r }) => keptN.has(nfc(r.path)) && !inNext.has(nfc(r.path)));
  if (back.length === 0) return next;

  // Rows: the next run's, with the kept ones spliced in at their old indexes (ascending, so earlier ones count).
  const rows: QueryRowDto[] = [...next.rows];
  const nextIndex = next.rows.map((_, i) => i); // next row i → its index in `rows`
  const prevNew = new Map<number, number>(); // prev row index → index in `rows`
  for (const { r, i } of back) {
    const at = Math.min(i, rows.length);
    rows.splice(at, 0, r);
    for (let k = 0; k < nextIndex.length; k++) if (nextIndex[k] >= at) nextIndex[k]++;
    for (const [p, v] of prevNew) if (v >= at) prevNew.set(p, v + 1);
    prevNew.set(i, at);
  }

  let group = next.group;
  if (next.group && prev.group) {
    const remap = (cs: LaneCardDto[]) => cs.map((c) => ({ ...c, row: nextIndex[c.row] ?? c.row }));
    const lanes: LaneDto[] = next.group.lanes.map((l) => ({ ...l, cards: remap(l.cards), days: (l.days ?? []).map((d) => ({ ...d, cards: remap(d.cards) })) }));
    const insert = (cards: LaneCardDto[], at: number, card: LaneCardDto) => { cards.splice(Math.min(at, cards.length), 0, card); };
    prev.group.lanes.forEach((pl, pli) => {
      const mine = (cs: LaneCardDto[]) => cs.map((c, ci) => ({ c, ci })).filter(({ c }) => prevNew.has(c.row));
      const inLane = mine(pl.cards);
      const inDays = (pl.days ?? []).map((d) => ({ d, cards: mine(d.cards) })).filter((x) => x.cards.length > 0);
      if (inLane.length === 0 && inDays.length === 0) return;
      let lane = lanes.find((l) => l.id === pl.id);
      if (!lane) {
        lane = { ...pl, cards: [], days: (pl.days ?? []).map((d) => ({ ...d, cards: [] })) };
        lanes.splice(Math.min(pli, lanes.length), 0, lane);
      }
      for (const { c, ci } of inLane) insert(lane.cards, ci, { ...c, row: prevNew.get(c.row)! });
      for (const { d, cards } of inDays) {
        let day = (lane.days ?? []).find((x) => x.date === d.date);
        if (!day) { day = { ...d, cards: [] }; lane.days = [...(lane.days ?? []), day]; }
        for (const { c, ci } of cards) insert(day.cards, ci, { ...c, row: prevNew.get(c.row)! });
      }
    });
    group = { ...next.group, lanes };
  }
  return { ...next, rows, group };
}
