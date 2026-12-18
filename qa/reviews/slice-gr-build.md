# QA review: slice GR (graph redesign GR-1, Graph display on type-page views GR-2), build

- Branch `claude/graph-redesign-android-628b88`, head `dc48bb69` (tree `c44a95c6`). Verify: **pass** (`c44a95c6`, push
  gate 2026-12-09T11:54Z, matches HEAD).
- Reviewer: `qa-reviewer` agent, 2026-12-09 (read-only; saved here by the lead). Sources: `.verify/review/diff.patch`,
  plan `docs/archive/plans/gr-graph-redesign-plan.md`, ACs `docs/acceptance/graph.md` part four (R242…R246) and
  `docs/acceptance/views.md` part seven (R247…R251), contracts `docs/contracts/v1-graph.md` §19 and
  `docs/contracts/v1-views.md` part six, BRD D-2830…D-2899 (v1.364…v1.370), and the changed files in full.
- Verdict: **READY WITH NOTES**: no blocker, one major, six minor. The L6 Appium tests (`app/e2e/graph_gr`,
  `views_graph`, `nfr_perf_11_views_graph`) did not run for this review.

## What holds

- **`.tegg/graph.yml` round trip (D-2831, D-2880; T1).** `graph_presets.rs` no longer reads `hidden-kinds`. `Update`
  splices only the `hidden-types` value range. New items get no kinds line (`item_lines`). `patch` keeps its G3 safety
  net and adds a second check, `kinds_kept`: every `hidden-kinds` block of an item that isn't deleted must be
  byte-identical after the write and no new one may appear, or nothing is written (`Unreadable`). A malformed
  `hidden-kinds` no longer drops the preset from the list (CP-1). Covered by `ac_graph_presets_gr.rs` (bytes against
  `expected-gr/`) and the L2 property test `fr_fmt_07_ac43`.
- **`view: graph` (AR-07 AC-13).** `graph` is accepted case-sensitively in `queries_q.rs` `read_text` and in
  `tegg-format/usage.rs` `view_value`, and written by `View::as_str` and `views.rs` `view_word`. `Graph` and `graf`
  stay broken keys. A graph is created like a wall (no `columns`, `group_by` or `lanes`, D-2872). Blocks, `query/<name>`
  and the phone show `graph` as a Table without rewriting it (`shownDisplay`). `useUsageWrite` treats a click on the
  shown display as no change, so `Table` there writes nothing (D-2874). Bytes are checked in `ac_views_graph.rs` and
  `query_usage_graph.ac.test.ts`.
- **Minimal and atomic writes.** No new write path: displays go through the existing type-file, query-file and fence
  writers. The GR-1 UI state drops a stored `view` or `hiddenKinds` only on that view's next `ui_state_set`
  (`nextGraphState`, D-2855). Reading old state writes nothing (FR-SYN-06 AC-62).
- **Core and platform.** `GraphData::among` lives in `tegg-index` with no desktop dependency (AR-03). It is NFC,
  de-duplicates, keeps only object nodes, ranks by degree with ties in the view's order, checks cancellation every 256
  items, and runs in its own `among:<window>` slot (CP-7). The Tauri command is `#[cfg(desktop)]`. No network code,
  no new machine-local keys, nothing written in the vault.
- **Strings, themes, keyboard, VoiceOver.** R246's removed keys are gone. R251's keys are in `catalog.ts:1004-1018`,
  and the changed GR-1 texts are at `catalog.ts:1921,1964,1987`. Colours come from tokens. A keyboard map, roving tab
  stop, second Esc to the view tab, accessible names and descriptions, and `status` regions for the banner and footer
  are all in place.
- **Tests.** Every automated AC of graph.md part four and views.md part seven has a test named after it. No `.only`,
  skip, `#[ignore]` or `toBeTruthy()` in the slice's test files. The push gate's `ac-test-protection` and `fixtures`
  checks enforce the `AC-Test-Change:` and `Fixture-Change:` trailers per commit and passed. The trailer rewrite is
  recorded (D-2897 BP-9).
- **Privacy.** Fixtures are synthetic (`views-graph/`, `graph-presets/expected-gr/`). Nothing from `test exports/`.

## Findings

1. **[major] Palette commands rewrite hidden settings while Graph shows** (R251, FR-QRY-07 AC-47, D-2841; part seven's
   T1 tier: "a write of `sort`, `group_by` or `columns` while they are hidden").
   - `app/ui/src/shell/commands.ts:397` lists `group.useQuery` (`Use the query's grouping`) whenever the tab has its
     own grouping, with no `!graphShown` check. On the overlay's `Výborné knihy` (own `view: graph`, `group_by: author`)
     it is listed, and running it (`ViewPanel.tsx:204`) removes the item's `group_by: author`. AC-47 (4) requires that
     line to stay.
   - `commands.ts:403-407` likewise lists `sort.useQuery` and `columns.useQuery` on a Graph tab that has its own
     `sort:` or `columns:`. `ViewPanel.tsx:189-190` (`usage()`, `useQuery`) has no Graph guard either.
   - AC-47 (1)'s test passes only because R251's list doesn't name the `Use the query's …` commands.
   - *Fix:* add `!graphShown` to lines 397 and 404 and return early in `ViewPanel.run('group.useQuery')`, `usage()` and
     `useQuery()` while Graph shows. *Test:* a `bug_` regression test on `Výborné knihy` checking the palette and the
     bytes of `book.yml`. *Owner point AP-2300.*
2. **[minor] Any other `graph_among` error leaves an empty canvas with no message** (`app/ui/src/views/ViewGraph.tsx:127-135`).
   Only `Cancelled` and `NotReady` are handled (contract §57.2 (5)); an `Io` or unknown error clears loading and shows
   nothing. *Owner point AP-2302.*
3. **[minor] Node descriptions are O(n² log n)** (`app/ui/src/views/viewGraphModel.ts:130-136`). `nodeDescription` sorts
   the whole result once per node, and `GraphCanvas` calls `describe` for every node on every render, including each
   hover. Fine at 150 nodes; after `Show all` at 1,000 it is about 10⁷ comparisons per hover. *Fix:* memoise one index
   map per result.
4. **[minor] Separators are in code, not the catalog** (NFR-OTH-02). `viewGraphModel.ts:110` joins with ` · `, and
   `:120-121` joins the banner's sentences with a space. The space is decided (D-2896); the ` · ` is not. The same
   pattern was noted in slice Q4.
5. **[minor] The review diff used a stale local `main`** (merge-base `130aaff7`). It includes already-merged PRs. The
   slice itself is `d4a8bc1d..dc48bb69`. Update `main` before `./verify merge` so the PR diff is the slice only.
6. **[minor] Scope:** `dc48bb69` (D-2899 BP-21) changes `trash.ac` FR-HIS-01 AC-6's wait to 8 s, which is outside
   slice GR. Owner-approved and harmless; it belongs in the PR description.
7. **[minor] CLAUDE.md Status** names slice GR only up to D-2898 / BRD v1.369. Add D-2899 (v1.370) and this review.
8. [nit] `ViewGraph.tsx:249-250`: two doc comments in a row; the first ("No `Center graph here` …") documents nothing.

Observations, owner-approved and recorded: D-2897 BP-3 widens G1 FR-GRP-01 AC-20's tolerance from 100 px to 210 px
above 14 nodes; BP-1 keeps G3's insertion point for a missing `hidden-types` key, against contract §19.6's wording;
D-2899 BP-20 and BP-21 are test readings. None of these weakens a T1 check.

## Not verified here

- The L6 real-app tests (`app/e2e/graph_gr.ac.test.ts`, `views_graph.ac.test.ts`) and the NFR-PERF-11 AC-4 benchmark
  (`nfr_perf_11_views_graph.ac.test.ts`, report-only before the v1.0 gate, D-2843). Read only: they check bytes, mtime
  and inode, and none is skipped.
- The manual ACs FR-GRP-05 AC-11 (design review), FR-UX-08 AC-35 and FR-UX-08 AC-37 (VoiceOver sessions). Nothing is
  recorded in `qa/manual/` yet.

## Points for the owner

| # | Question | Recommendation |
| --- | --- | --- |
| AP-2300 | While Graph shows, should `Use the query's grouping`, `Use the query's sort` and `Use the query's columns` be offered? They rewrite settings the Graph display hides (finding 1). | **Hide them** while Graph is the shown display, as for `Group by…` and the sort and column commands. Fix in this branch with a `bug_` test; R251 gains one sentence. |
| AP-2301 | The L6 and manual checks of slice GR (D-382). | **Run the three L6 files on the owner's Mac before merging.** Record FR-GRP-05 AC-11, FR-UX-08 AC-35 and AC-37 in `qa/manual/gr.md` before the 0.x release that ships GR. |
| AP-2302 | What the Graph display shows when `graph_among` fails with anything other than `Cancelled` or `NotReady`. | **The graph's existing error text** (as the full view), with the footer hidden. Add it to contract §57.2 (5). |

## L6 run on the owner's Mac (2026-12-09, at 143ba022, app built from 829d18a5)

`node --import ./e2e/helpers/l6-guard.ts --test --test-concurrency=1 e2e/graph_gr.ac.test.ts e2e/views_graph.ac.test.ts e2e/nfr_perf_11_views_graph.ac.test.ts`: **10 of 11 pass**. Earlier runs failed on a macOS automation prompt (System Events timed out) and on the test readings D-2904 BP-23, BP-26.

- Fails: `nfr_perf_11_ac4_graph_display_150_under_225_ms` (report-only before the v1.0 gate, D-2843). Run 0 measured `graph-request → graph-ready` **288 ms** on the reference vault's Image type (150 results): under NFR-PERF-11's 300 ms, over AC-4's tightened 225 ms. Run 1 recorded no mark after `All Images` loaded (`rows-ready`), not even `graph-request`: the switch back to the graph tab did not happen (a missed click is likely, unproven). Follow-up after the merge (owner, 2026-12-09: "merge now").
