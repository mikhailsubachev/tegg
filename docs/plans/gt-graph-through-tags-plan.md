# Slice GT: the graph goes through tags

Status: **scope approved by the owner** (2026-12-12); AP-2458 and AP-2459 accepted (D-3143, D-3144). Planned as 0.16.0,
Mac and phone.

**Why.** At depth 2 and 3 the owner sees a note's tags but not the other notes with those tags: D-903 made tag nodes
leaves. Owner, 2026-12-12: "Yes, go through tags" → **D-3140** (changes D-903 for tags; Daily Notes stay leaves).

## What was measured

A trial of the one-line change on the committed fixtures and on generated vaults (not committed):

- Plán goes from 10 / 19 / 22 to **10 / 21 / 23** nodes at depths 1 / 2 / 3 (edges 11 / 24 / 26).
- With `Tags` unticked the drawn graph is exactly what it was; only the `hidden` count can grow.
- On generated vaults the median depth-2 walk grows 152 → 179 (300 notes, 30 tags), 205 → 283 (1,000, 60) and
  226 → 394 (5,000, 200). These vaults are denser than a hand-kept one. The query stays well inside NFR-PERF-11:
  p95 at most 18 ms at depth 2 and 30 ms at depth 3 (one run, with other tests running).

## Decisions (owner, 2026-12-12)

| ID | Decision |
| --- | --- |
| D-3140 | "Yes, go through tags": the walk continues from tags; Daily Notes stay leaves |
| D-3141 | "can we just display all the nodes ?", "All nodes on phone too": the full view, the side panel and the phone draw every object of the walk, up to 1,000. The caps of 150 and 60, the panel's `Too many to show here` state, its offers, `Show all` and the phone's 60-node banner go. Above 1,000 the 1,000 that D-978's rule keeps are drawn, with `Showing 1,000 of <n>` and the filter and lower-depth actions. Replaces AP-2455; AP-2456 (linked objects first) is dropped. Changes D-912, D-978, D-1033, D-3005, D-3015 |
| D-3142 | The existing criteria and tests change to match, as listed below; any other kind of change goes back to the owner |

The Graph display of type-page views (`graph_among`, D-2841) isn't part of this slice and keeps its cap.

## Speed

Layout alone, median of 4 or 5 runs on the owner's Mac (other work running), on a synthetic graph with 12 objects at
depth 1 and the rest behind them. Painting and the phone's own processor aren't measured yet.

| Objects | Full view now | Panel now | Full view, growing drawing | Panel, growing | Phone layout, growing |
| --- | --- | --- | --- | --- | --- |
| 150 | 48 ms | 51 ms | 92 ms | 114 ms | 101 ms |
| 300 | 147 ms | 220 ms | 264 ms | 268 ms | 273 ms |
| 500 | 326 ms | 814 ms | 387 ms | 296 ms | 278 ms |
| 1,000 | 2,336 ms | **7,115 ms** | 690 ms | 603 ms | 632 ms |

Today's layout presses every object into the canvas. 1,000 dots don't fit in the panel, and the search for free places
takes seconds. "Growing" lays the graph out on a larger area (1,500 px² per object) and lets the first camera zoom out
to show all of it (to about 40 % in the panel at 1,000 objects).

| # | Point | Proposal |
| --- | --- | --- |
| AP-2458 | Large graphs | Above 150 objects the drawing grows with the number of objects and the first view is zoomed out to fit it all. Up to 150 nothing changes. The zoom-out limit goes as low as the fit needs |
| AP-2459 | NFR-PERF-11 for large graphs | Up to 150 objects: depth 2 drawn in < 300 ms p95, as now. New: 1,000 objects drawn in < 1.5 s p95 on the reference Mac in the full view and the panel. The phone's time is measured and reported, with no target yet |

## Criteria (approved; the binding text is `docs/acceptance/graph.md` part seven)

**R261. The walk through tags.** R110's walk expands every node except a Daily Note that isn't the centre. A tag is
expanded whether or not it has a file in `Tags/`. A hidden type is still not entered, so unticking `Tags` stops the walk
at them. An object is *reached only through a tag* when every neighbour one step closer to the centre is a tag other
than the centre.

- **FR-GRP-01 AC-86 The walk goes through tags (T2).** From Plán: depth 2 = 21 nodes and 24 edges (now with Faktury
  through `#účty` and Výlet through `#nápad`, which has no file); depth 3 = 23 nodes and 26 edges; Nákup is never
  reached (only through Den). From Faktury: 2, 4, 14 nodes and 1, 4, 16 edges at depths 1, 2, 3. From Výlet: 3, 6, 16
  nodes and 2, 6, 19 edges. Property: depth is the shortest distance in the graph where only Daily Notes other than
  the centre have no way out. *(L4; L2; L5 and L5p on the fake core)*
- **FR-GRP-02 AC-49 Unticking `Tags` gives the graph without them (T2).** With Tags hidden, Plán draws 8, 14, 16 nodes
  and 8, 15, 17 edges, with 2, 7, 7 hidden; Faktury draws itself alone. *(L4; L5)*
- **FR-GRP-01 AC-87 Every object is drawn, up to 1,000 (D-3141; T2).** With the hub generated, Rozcestník at depth 2
  draws all 161 nodes and 160 edges in the full view, the panel and the phone, with no banner and no `Show all`; Široký
  at depth 1 draws 161 in the panel. *(L4; L5; L5p)*
- **FR-GRP-01 AC-88 Above 1,000 (D-3141; T2).** Rozcestník at depth 3 (1,361 objects) draws exactly 1,000: the centre, depth 1,
  then depth by depth by D-978's rule, each with a drawn neighbour one step closer, and the line
  `Showing 1,000 of 1,361` in the full view, the panel and the phone. *(L4; L5; L5p)*

- **FR-GRP-01 AC-89 A large graph is laid out on a larger area (AP-2458; T3).** With 161 (Rozcestník, depth 2) and 1,000
  (depth 3) objects in the full view, the panel and the phone: after the first paint every mark is inside the canvas,
  no two marks overlap, and `Fit` gives the same camera. At 150 objects and below the positions are the ones of GL.
  *(L1; L5; L5p)*
- **NFR-PERF-11 AC-8 1,000 objects (AP-2459).** Rozcestník at depth 3 from request to drawn: p95 < 1.5 s in the full view
  and the panel on the reference Mac. *(L1 for the layout; L6 after the owner's OK; LA reports only)*

## Existing criteria to change (D-3142)

| Criterion | Change |
| --- | --- |
| graph.md FR-GRP-01 AC-3, AC-4, AC-5, AC-7 | the counts of AC-86; tags no longer leaves |
| graph.md FR-GRP-02 AC-1, AC-2 | type counts at depths 2 and 3; `hidden` with Tags or Projekty hidden |
| graph.md FR-GRP-01 AC-55 (GR) | the same counts |
| graph.md R111, AC-9, AC-15, AC-16, AC-17 | the cap is 1,000; no `Show all` |
| graph-panel.md FR-GRP-01 AC-32, AC-33 | Plán 10 / 21 / 23; Rozcestník, Uzel 01-a, Paprsek 01 and Široký are drawn whole; no Too many state, no offers below 1,000 |
| android-graph.md FR-GRP-01 AC-62 | 161 drawn at depth 2, 1,000 at depth 3 |
| FR-GRP-08 AC-4 and `tests/fixtures/vaults/graph/README.md` | walks, counts and golden scenarios |
| UI tests | every WebKit, phone and real-app test that opens Plán at depth 2 or 3 and expects 19 / 22 nodes or 21 / 25 edges: 21 / 23 and 24 / 26. In a trial run stopped after 294 of 492 tests, 34 failed; most open such a graph. The red-test step goes through all of them and lists each one; a test that fails for another reason than a changed count or D-3141 comes back to the owner |
| `bug_d2943_…` (two tests) | the Too many state is gone: they check that a large graph in the panel marks `graph-ready` once |
| `bug_112g_…the_graph_after_loading…` | the count only |

The Mac real-app graph tests (L6) and the Android ones (LA) are adjusted where they name a changed count and only run
after the owner's OK.

## Order

Approval → criteria, BRD rows and contract (`docs/contracts/v1-graph.md` §22) → red tests by a separate agent → build in
`crates/tegg-index/src/graph.rs`, the test fake and `GraphPanel.tsx` → QA review → gate, merge, release 0.16.0.
