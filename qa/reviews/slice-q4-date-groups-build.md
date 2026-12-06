# QA review: slice Q4 (grouping by a date per day, week, month or year), build

Branch `claude/q4-date-groups`, reviewed at head `bbaf1f78` after a passing `./verify push`. Reviewer: `qa-reviewer`
agent, 2026-12-04. Scope: ACs `docs/acceptance/views.md` part six (R239…R241), contract `docs/contracts/v1-views.md`
part five §49…§51, BRD decisions D-2678…D-2687 (BRD v1.344…v1.346), the build commit `bbaf1f78` and the test changes
`2d0af560`, `8d498256`.

**Verdict: ready with notes.** No blocker, no T1 finding.

## T1 / blocker

- None. `group_by: { <date>: <per> }` is written field by field through the existing fence and type-file writers
  (`queryfence.ts` `groupLines`, `nfcGroup`; `fake-schema.ts` `viewGroup`), NFC on every new value; a plain date key
  keeps its text (D-2679). Period lanes take no drops (D-2681), so no grouping writes a date.

## Fixed on the branch

- **`defEquals` ignored the period** (`app/ui/src/queries/model.ts`): changing only Day → Week compared equal, so the
  query page did not see the change as unsaved. → `groupPer` is compared.
- **`withGroup` sat between the imports** (`app/ui/src/views/AllDisplay.tsx`). → moved below them.

## Should fix (follow-up)

- **S1 The NFR-PERF-07 date-groups test may write identical content** (`app/e2e/nfr_perf_07_date_groups.ac.test.ts`):
  each run writes the same text, so on a warm vault the measured edit can be a no-op and the nightly run can fail or
  measure nothing. Changing it is an AC-test change and needs the owner's approval.

## Minor (follow-up)

- Header separators (`, `, ` · `, `–`) and the lower-cased month are in code, not the catalog (NFR-OTH-02).
- No golden case for a week across the year boundary or an ISO week 53.
- `board.switchLanes` is still not offered in the palette on a grouped All wall.
- The All tab's palette fix (`TypeViews.tsx` `viewWritable`) has no regression test.
