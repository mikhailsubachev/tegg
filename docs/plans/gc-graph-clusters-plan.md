# Slice GC: graphs show clusters

Status: **approved by the owner** (2026-12-19: "Accept the plan"): GC-Q1…GC-Q6 → AP-2740…AP-2745 → D-3424…D-3429, the slice itself
D-3423, one layout for every graph D-3430 (BRD v1.501). Spacing B: D-3431. ACs: `docs/acceptance/graph-clusters.md`.
Requested by the owner 2026-12-19: obvious clusters, few crossing links, "umbrellas" around well-linked notes; slower drawing
is acceptable; the vault graph and the local graphs (full view, side panel, phone).
Requirements: FR-GRP-01, FR-GRP-04, FR-GRP-05, FR-GRP-07, NFR-PERF-11. Code: `app/ui/src/graph/layout.ts`.

## Why graphs look tangled today

1. **Hub ring** (R258, D-2953). Heavy depth-1 nodes are pinned on a circle. The vault graph has no centre and the core gives
   every node depth 1, so all its hubs land on one circle, far from their neighbours. The largest cause there.
2. **Even spreading and filling** (`spread`, D-3148; the fill step and room clamp, R257). They remove the gaps between
   clusters, and in the narrow panel they pile nodes up along the edges.
3. **Few ticks.** 60 from about 135 nodes (`ticksFor`), too few to untangle.
4. **Equal pull.** Links between clusters pull as strongly as links inside them.

## What the slice builds

**One layout function for every graph view (D-3430).** Its input is the nodes, the links, the canvas size and, for a local graph,
the centre; it has no other difference between the vault graph and a local one, and one spacing.

Above 14 drawn nodes. Up to 14 (tiles on a ring, R257) nothing changes: the ring is already an umbrella.

1. **Clusters** are found from the links alone (Louvain, our own code, no new dependency, deterministic). In a local graph the
   centre is left out, as it links to everything at depth 1.
2. **Forces.** Short, strong links inside a cluster; long, weak ones between clusters; a note with one link sits close to its
   hub; repulsion grows with the drawn degree. 400 ticks. No hub ring, no `spread`, no fill step, no room clamp.
3. **Final pass** (owner, 2026-12-19: longer targets are fine for readability). Notes are moved one at a time, each with its
   single-link notes, to places with fewer crossings, at a cost for longer links and tight gaps. A fixed seed and a fixed
   number of rounds (40), no time budget: the same graph on the same canvas still gives the same picture (D-913). The cost
   must also keep umbrellas open: the prototype's version squeezes them (see below).
4. **Centre.** A local graph's centre stays pinned during the simulation; the camera fits the whole drawing.
5. **Outer ring.** In a drawing with several connected groups (in practice the vault graph) the largest connected group is in the middle; small groups and unlinked notes go on a ring outside it.
6. **Camera.** The drawing takes the space it needs, then the camera fits it. Small drawings are scaled up evenly to fill
   the canvas, which adds no crossings.
7. **Marks.** Lighter links; dot size grows smoothly with the number of links; dots keep a minimum size on screen.
8. **Web worker, in two steps.** The layout runs outside the UI thread. The forces' picture shows first, then the nodes glide
   once to the final picture (no glide under Reduce motion). If the user has already panned, zoomed or selected, the camera
   and the selection stay.
9. **Live updates** keep the places of the nodes that stay (D-980, D-3361), as now.

Not in this slice: the Graph display of type-page views (`layoutAmong.ts`), GC-Q6.

## What the prototype measured

Throwaway code outside the repo, compared with today's `layoutOnArea`, on link structure without titles.

**Vault graph** (478 nodes, 557 links, canvas 1446 × 1264)

| | Today | 1 try | 12 tries |
| --- | --- | --- | --- |
| Link crossings | 5,565 | 564 | 425 |
| Single-link notes nearest their own hub | 58 % | 100 % | 100 % |
| Closest notes that are linked | 14 % | 55 % | 55 % |
| Layout time | 0.2 s | 0.7 s | 5.1 s |

A variant with one index page of 208 drawn links: 13,759 → 954 crossings, and 12 tries found nothing better than 1.
Larger vaults, 1 try, the main group only: about 1.0 s at 956 nodes, 6.6 s at 4,780.

**Local graphs** (89 graphs of 15 to 150 nodes at depths 1–3, crossings added up)

| | Panel 288 × 640 | Full view | Worse than today (panel / full) | Slowest graph |
| --- | --- | --- | --- | --- |
| Today | 5,566 | 4,766 | | |
| 1 try | 3,582 | 3,426 | 13 / 26 | 0.1 s |
| 1 try, 1,600 ticks | 3,124 | 3,031 | 11 / 14 | 0.4 s |
| 4 tries | 3,171 | 3,063 | 6 / 11 | 0.4 s |
| 30 tries | 2,802 | 2,725 | 1 / 4 | 3.0 s |
| **1 try and the final pass** | **1,405** | **1,407** | **0 / 0** | **0.7 s** |
| 4 tries, each with the pass | 1,191 | 1,167 | 0 / 0 | 2.7 s |
| 12 tries, each with the pass | 1,070 | 1,092 | 0 / 0 | 8.2 s |

**Vault graph with the final pass** (the main group only)

| | Without the index page | With it |
| --- | --- | --- |
| 1 try | 564 in 0.4 s | 954 in 0.7 s |
| 1 try and the pass | 350 in 4.6 s | 405 in 10.3 s |
| 4 tries, each with the pass | 247 in 18 s | 405 in 42 s |
| 12 tries, each with the pass | 231 in 54 s | 405 in 124 s |

The pass is worth far more than extra ticks or tries. Two limits: it compares every link with every other, so a grid of links
must make it faster before large vaults use it (not measured above about 500 nodes); and it packs some clusters tightly and
squeezes umbrellas (smallest gap between dots 7–8 px instead of 10–12; with the index page, single-link notes nearest
their hub 87 % instead of 97 %). The build tunes its cost for even spacing and wide fans, and the owner sees pictures
before the tests are written.

A large graph in the 288 px panel needs a smaller zoom (0.38 at 101 nodes), hence the minimum dot size.
Not yet prototyped: points 6 (scaling up), 8 (worker, two steps) and 9, the 360 px phone, dark theme.

## The tuned pass (2026-12-19)

The cost also counts narrow angles between a hub's links, uneven gaps, and dots on other notes' lines; a grid of links and dots
replaces comparing every pair. Three spacings, one layout and 40 rounds; times are the pass alone, vault figures the main group.

| | Quick layout | First version | A even | B open | C wide |
| --- | --- | --- | --- | --- | --- |
| Vault: crossings (today 3,678) | 564 | 350 | 405 | 414 | 420 |
| Vault: umbrella openness (100 % = even angles) | 45 % | 49 % | 63 % | 66 % | 65 % |
| Vault: dots on another note's line | 54 | 89 | 0 | 0 | 0 |
| Vault: middle gap between dots | 36 px | 18 px | 20 px | 29 px | 37 px |
| Vault: pass time | | 4.2 s | 1.0 s | 0.9 s | 0.9 s |
| 89 local graphs, panel / full: crossings | 3,582 / 3,426 | 1,405 / 1,407 | 1,992 / 2,064 | 2,276 / 2,305 | 2,466 / 2,426 |
| Local graphs worse than today, panel / full | 13 / 26 | 0 / 0 | 3 / 1 | 3 / 5 | 6 / 6 |

Local graphs: pass p95 about 0.35 s, slowest 0.5 s. Spacing B on copies of the vault joined together: 956 nodes 1.0 s quick and
2.2 s pass, 4,780 nodes 6.8 s and 15.6 s. With the 377-link index page: 13,414 → 592 crossings (B), but only 59 % of single-link notes
are nearest their own hub (97 % in the quick layout), as the page's fan surrounds smaller hubs; to improve in the build.

### One layout for every graph (D-3430)

The two prototype versions merged into one function and measured again, on the whole drawing, outer ring included:

| | Today | B open | C wide |
| --- | --- | --- | --- |
| Vault graph: crossings | 5,565 | 435 | 438 |
| Vault graph: whole layout | 0.2 s | 1.7 s | 1.7 s |
| 89 local graphs, panel: crossings (worse than today) | 5,566 | 2,265 (6) | 2,412 (8) |
| Full view | 4,766 | 2,307 (7) | 2,491 (10) |
| Phone 412 × 760 | 7,251 | 2,265 (1) | 2,412 (3) |
| Mean zoom in the panel | | 0.91 | 0.83 |

Chosen: **B** everywhere (D-3431). Local graphs' whole layout: p95 about 0.4 s.

**Known risk: index pages.** On a synthetic graph of 397 nodes whose index page links to 80 % of them, the layout takes 9 s (a
1,000-node graph without one: 3 s), 62 to 64 % of one-link notes are nearest their own hub, and over 100 dots lie on other notes'
lines. The build works on this case first; FR-GRP-01 AC-95 and NFR-PERF-11 AC-11 hold it.

## Questions for the owner (recommendations accepted)

| ID | Question | Recommendation |
| --- | --- | --- |
| GC-Q1 | **Final pass and tries.** | One try and the final pass, in every graph. More tries cost several times the time for a small gain |
| GC-Q2 | **Speed targets** (NFR-PERF-11, D-912, D-986, D-3144, D-3358). Today 300 ms for a local graph up to 150 nodes (225 ms on the reference Mac) and 1.5 s for 1,000 objects. | Two targets each, p95 on the reference Mac. Local up to 150: first picture < 300 ms (as now), final < 1.5 s. 1,000 objects: first < 3 s, final < 15 s. The 5,000-note vault is reported without a target; above a size set in the build the pass may be left out. Checked again on the real build |
| GC-Q3 | **First paint at less than 100 %** (R254, R257's Fill and Room and camera rows). The drawing no longer fills at least 80 % of both sides at 100 % zoom; the camera fits it instead. | Yes, above 14 nodes |
| GC-Q4 | **Unlinked notes and small groups** of the vault graph on an outer ring. Reverses D-3367 and D-3353. | Yes |
| GC-Q5 | **Marks.** One link opacity of 0.2 in the vault graph (D-3371: 0.5); local graphs keep R244's two tiers, with links to the centre at 0.3 (now 0.5) and the others at 0.2 (now 0.22). Dot size smooth by link count instead of three steps (D-975), never under 4 px on screen. Changes D-2832 and D-2847 for dots | Yes |
| GC-Q6 | **The Graph display on type pages** has its own layout. | Leave it; decide after using this slice |

## Rules and tests that change

- Rules: R254, R257 and R258 above 14 nodes, R259's tunables, R263 (drawing area), R276's fill, R244 and the vault graph's edge
  row. ADR 0004 gets an amendment (worker, clusters, final pass); d3-force and SVG stay.
- Criteria likely to change: FR-GRP-01 AC-69, AC-71, AC-72, AC-75…AC-80, AC-89, AC-90; FR-GRP-04 AC-4, AC-5; NFR-PERF-11 AC-1, AC-2,
  AC-6, AC-8, AC-9. The exact list goes to the owner before any AC test changes (`AC-Test-Change` trailer).
- New criteria, on synthetic graphs with known clusters: crossings below a limit, notes nearest their own cluster, single-link
  notes nearest their hub, small groups outside the main one, the same picture twice, no long UI-thread block.

## After approval

1. Decisions in the BRD, ACs, contract section, the ADR amendment.
2. Red tests by `test-author`.
3. Build the one layout, switch all views to it together, and remove the old paths above 14 nodes. Prototype the open points first.
4. `./verify push`, QA review, `./verify merge`. No real-app (L6) or emulator run without the owner's OK.
