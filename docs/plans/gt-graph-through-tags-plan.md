# Slice GT: the graph goes through tags

Status: **draft, for the owner's approval** (2026-12-12). Planned as 0.16.0, Mac and phone.

**Why.** At depth 2 and 3 the owner sees a note's tags but not the other notes with those tags: D-903 made tag nodes
leaves. Owner, 2026-12-12: "Yes, go through tags" → **D-3140** (changes D-903 for tags; Daily Notes stay leaves).

## What was measured

A trial of the one-line change on the committed fixtures and on generated vaults (not committed):

- Plán goes from 10 / 19 / 22 to **10 / 21 / 23** nodes at depths 1 / 2 / 3 (edges 11 / 24 / 26).
- With `Tags` unticked the drawn graph is exactly what it was; only the `hidden` count can grow.
- On generated vaults the median depth-2 walk grows 152 → 179 (300 notes, 30 tags), 205 → 283 (1,000, 60) and
  226 → 394 (5,000, 200). These vaults are denser than a hand-kept one. The query stays well inside NFR-PERF-11:
  p95 at most 18 ms at depth 2 and 30 ms at depth 3 (one run, with other tests running).

Two consequences the rule alone doesn't handle:

1. **The side panel draws nothing above 60 objects** (D-912: `Too many to show here`). The phone instead draws the 60
   most connected with a banner (D-3005). With tags walked, depth 2 in the panel would often be that empty state.
2. **The cap keeps the most connected objects of a depth** (D-978), so notes that merely share a tag could push out
   notes that are really linked.

## Points for the owner

| # | Point | Proposal | Alternative |
| --- | --- | --- | --- |
| AP-2455 | The side panel above 60 objects | Draw the 60 that the cap keeps, with the phone's line `Showing 60 of <n> · most connected first` above the graph and the existing offers `Depth <d> · <m>` and `Open full view`. The empty `Too many to show here` state stays only when depth 1 alone is above 60 (the centre included). Changes D-912 and D-1033 for the panel | Keep the empty state |
| AP-2456 | Who stays when the cap cuts | Within a depth, objects joined by a link, relation or embed first, then those reached only through a tag; inside each group by degree, then path, as now. Changes D-978's order | One order by degree, as now |
| AP-2457 | Tests and fixture numbers | Change the criteria and tests listed under "Existing criteria" to the numbers below, as one decision | none |

## Draft criteria (to `docs/acceptance/graph.md` part seven when approved)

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
- **FR-GRP-01 AC-87 Linked objects come before tag-mates at the cap (T2; AP-2456).** Generator *Hojnost*: a centre
  tagged `#hojný` linking 10 notes, each linking 5 more; 120 other notes tagged `#hojný`, each linking 2 notes of its
  own. Depth 2 has 182 objects. With cap 150: the centre, its 11 neighbours, all 50 linked notes and 88 tag-mates in
  path order. With cap 60: the centre, 11 and 48 of the linked notes; no tag-mate. *(L4; L5)*
- **FR-GRP-01 AC-88 The panel draws a graph above 60 (AP-2455).** On Hojnost at depth 2 the panel draws 60 nodes and
  the line `Showing 60 of 182 · most connected first`, with `Depth 1 · 12` and `Open full view`. On Široký at depth 1
  (161) it still shows `Too many to show here`. *(L5)*

## Existing criteria to change (AP-2457)

| Criterion | Change |
| --- | --- |
| graph.md FR-GRP-01 AC-3, AC-4, AC-5, AC-7 | the counts of AC-86; tags no longer leaves |
| graph.md FR-GRP-02 AC-1, AC-2 | type counts at depths 2 and 3; `hidden` with Tags or Projekty hidden |
| graph.md FR-GRP-01 AC-55 (GR) | the same counts |
| graph.md R111 rule 3 | AP-2456's order |
| graph-panel.md FR-GRP-01 AC-32, AC-33 | Plán 10 / 21 / 23; Rozcestník, Uzel 01-a and Paprsek 01 above 60 are drawn cut to 60 |
| FR-GRP-08 AC-4 and `tests/fixtures/vaults/graph/README.md` | walks, counts and golden scenarios |
| UI tests | every WebKit, phone and real-app test that opens Plán at depth 2 or 3 and expects 19 / 22 nodes or 21 / 25 edges: 21 / 23 and 24 / 26. In a trial run stopped after 294 of 492 tests, 34 failed; most open such a graph. The red-test step goes through all of them and lists each one; a test that fails for another reason than a changed count or AP-2455 comes back to the owner |
| `bug_d2943_…` (two tests) | use Široký at depth 1, where the Too many state stays |
| `bug_112g_…the_graph_after_loading…` | the count only |

The Mac real-app graph tests (L6) and the Android ones (LA) are adjusted where they name a changed count and only run
after the owner's OK.

## Order

Approval → criteria, BRD rows and contract (`docs/contracts/v1-graph.md` §22) → red tests by a separate agent → build in
`crates/tegg-index/src/graph.rs`, the test fake and `GraphPanel.tsx` → QA review → gate, merge, release 0.16.0.
