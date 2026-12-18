# Plan: slice GL, the graph's layout (FR-GRP-01, FR-GRP-05; NFR-PERF-11; Mac and Android)

Status: **decided**. The owner accepted the direction on 2026-12-11 ("Yes, start both"): D-2944…D-2946; and §8's
points the same day as recommended ("Accept all"): AP-2312…AP-2324 are D-2947…D-2959 in order (BRD v1.401). ACs,
contract and tests are not written yet.

The owner's feedback on 0.13.1's graph (2026-12-11), from screenshots of his own vault (no names from them are used
here or in fixtures, D-62):

1. **Small graphs are stretched.** In a tall right panel (about 400 × 1,250 px) a note with 3 neighbours puts one at
   the very top and two near the bottom, about 850 px apart. Cause: `ringRadii` (`app/ui/src/graph/room.ts`) takes
   `rx` from the canvas's width and `ry` from its height, independently and whatever the count (D-2935), × `RING_SHARE`
   0.75 when deeper nodes are drawn.
2. **Hubs clump.** In a full-view depth-2 graph with several heavy nodes, the hubs bunch around the centre and their
   leaves mix. He wants heavy nodes far from each other.

## 1. What changes for the user

### 1.1 Small graphs keep a natural size (D-2944)
1. The depth-1 ring is as big as its nodes need, not as big as the canvas: enough room that no two ring nodes' marks
   and labels touch, and none touches the centre's, with a minimum radius. It grows with the count and stops at what
   the canvas holds. A note with 3 neighbours draws a small triangle mid-canvas with space around it, in the panel, the
   full view and on the phone.
2. The ring is never more than about 1.4 times as tall as it is wide, or as wide as tall, whatever the canvas.
3. Big graphs (above 14 nodes, force layout) still spread to use the canvas, within the same aspect limit unless their
   labels need more (AP-2314).
4. Kept: the centre pinned at the canvas's centre, the first ring node at the top and R121's order clockwise, deeper
   nodes placed by forces outside the ring, the first paint at 100 %, the label rules (R243) and targets (D-2912,
   D-2923), seeded and stable (D-913), the relayout on resize (D-2924).

### 1.2 Hubs keep apart (D-2945)
1. When a graph has heavy nodes (hubs), each hub pushes harder the more links it has, links between hubs are long and
   links to leaves short: every hub gets its own cluster of leaves, and a note linked from two hubs sits between them.
2. Heavy depth-1 nodes are spread evenly around the centre, as far apart as their number allows, and the ring takes
   more room when it holds several.
3. A graph without heavy nodes is laid out exactly as today apart from §1.1's ring (most notes' depth-1 graphs).

### 1.3 Where
The panel, the full view and the phone's graph page share `graph/layout.ts` and `graph/room.ts`, so all three change;
AND-6's planned Graph tab on the phone (`docs/archive/plans/and-6-note-tabs-plan.md`, another branch) gets the change with
them. The type-page **Graph display** (`ViewGraph`, GR-2) does not: it uses its own `graph/layoutAmong.ts` (no
centre, one force cluster, unlinked results on a circle; only `seeded`, `separate` and `ringRadius` are shared, and GL
doesn't change them). It is out of GL (AP-2320).

## 2. The layout rules (contract §21 fixes the details)

Terms: **room** = the canvas less the view's margin (R254: 24 px full view and phone, 12 px panel); **footprint** =
a node's mark box joined with its label box (`room.footprint`, R243's cut); **drawn degree** = the node's edges in the
drawn model (after filters and the cap), not the vault-wide degree of R121 and D-975; **capped room** = the room centred
on the canvas with its longer side cut to `ASPECT_MAX` × its shorter side.

### 2.1 The ring (≤ 14 drawn nodes, tiles; replaces §20.4.3 rule 4)
1. **Natural radius** `r`: the smallest radius ≥ `ringMin` at which, with the depth-1 nodes on a circle at
   θk = −90° + k·360°/n, every two adjacent footprints are at least `LABEL_CLEAR` apart (box gap on either axis) and
   every footprint is at least `LABEL_CLEAR` from the centre's footprint (its label sits below it). Found by
   bisection; it depends on n and the footprints, so it grows with the count.
2. **Caps**: `rx = min(r, capX)`, `ry = min(r, capY)`, where `capX`, `capY` are today's `ringRadii` values (half the room
   less the widest half-footprint across or the deepest one down), × `RING_SHARE` 0.75 when deeper nodes are drawn.
   Big rings that need the whole canvas therefore fill it as now.
3. **Aspect**: then `max(rx, ry) ≤ ASPECT_MAX × min(rx, ry)`, shortening the longer radius.
4. **When capped**: if a cap shortened one radius and labels would touch, the other radius grows (today's `grow()`
   floor, now on footprints) up to its own cap and the aspect limit; beyond that R243's priority rule hides labels, as
   today in rooms that are too small.
5. **Order**: R121's order from the top, clockwise. With `h` ≥ 2 heavy depth-1 nodes (§2.3), they take slots
   ⌊j·n/h⌋ (j = 0…h−1) and the others fill the remaining slots in R121's order; the first heavy node is at the top.
   With 0 or 1 heavy node the order is R121's (unchanged).
6. **Hub room**: with `h` ≥ 2 heavy depth-1 nodes, `r` is at least `h · HUB_ARC / 2π` (before the caps).
7. **Live updates**: a depth-1 node added or removed re-spaces the ring (D-2852) on the radii a fresh layout would give
   for the new count (AP-2323).

### 2.2 Force layouts (> 14 drawn nodes; §20.4.3 rules 6 and 7)
1. Without heavy nodes the simulation is today's (`distance`, `charge`, collide, `TICKS`), positions identical to
   0.13.1's for the same input.
2. **Fill step** (fresh layouts, ≥ `FILL_FROM` nodes): stretches the free nodes about the centre per half-axis until the
   union of footprints reaches the **capped room's** edge (was: the room's). If `settle` then has to fall back to
   mark-only room for any node (a label would lose its room), the fill step is redone against the full room, as today
   (AP-2314). `settle` itself always searches the full room.

### 2.3 Heavy nodes and hub mode (new; amends §20.4.3 rule 6)
1. **Heavy**: a non-centre node with drawn degree ≥ `HEAVY_MIN_LINKS` and among the top `HEAVY_SHARE` of the drawn
   non-centre nodes by drawn degree (`max(1, ⌈HEAVY_SHARE × (N − 1)⌉)` nodes; ties by R121's order). The centre is
   never heavy. **Hub mode** is on when at least one node is heavy; otherwise §2.2.1 holds (AP-2316, AP-2319).
2. **Repulsion** (hub mode): each node's many-body strength is `charge × min(CHARGE_MAX, √(drawn degree))` (degree 0
   counts as 1).
3. **Link lengths** (hub mode): a link between two heavy nodes, or between the centre and a heavy node, is
   `HUB_LINK × distance`; a link to a node of drawn degree 1 is `LEAF_LINK × distance` with strength `LEAF_STRENGTH`;
   others `distance` and 0.6, as today.
4. **Hub ring** (hub mode, > 14 nodes, `h` ≥ 2 heavy depth-1 nodes): those nodes are pinned during the simulation on a
   circle of radius `R_h = max(ringMin, h · HUB_ARC / 2π)`, within the capped room × `RING_SHARE`, at equal steps from
   the top in R121's order; the fill step then scales them with the free nodes and `settle` treats them as fixed
   (AP-2318). Heavy depth-2 and depth-3 nodes are not pinned; repulsion and link lengths keep them apart.
5. Deterministic: the same LCG seed (0x7e99), the centre's frame (D-2940), no new randomness.

### 2.4 Tunables (constants in `room.ts` / `layout.ts`; changing one is a code change with its tests)

| Constant | Value | Meaning |
| --- | --- | --- |
| `ringMin` | `clamp(RING_MIN_SHARE × shorter canvas side, 90, 140)`, `RING_MIN_SHARE` 0.25 | the ring's smallest radius: 90 px in the 288 px panel, about 100 in the owner's 400 px panel and on a 412 px phone, 140 in the full view (AP-2312) |
| `LABEL_CLEAR` | 8 px | gap between adjacent ring footprints and to the centre's (AP-2313) |
| `ASPECT_MAX` | 1.4 | ring and fill step, either way (AP-2314) |
| `RING_SHARE` | 0.75 (kept) | the ring's cap share when deeper nodes are drawn; now a cap, not a size |
| `HEAVY_MIN_LINKS`, `HEAVY_SHARE` | 6, 0.10 | heavy = ≥ 6 drawn links and in the top 10 % (AP-2316) |
| `CHARGE_MAX` | 4 | repulsion grows with √degree up to 4× (AP-2317) |
| `HUB_LINK`, `LEAF_LINK`, `LEAF_STRENGTH` | 2.5, 0.6, 0.9 | link length factors and the leaf link's strength (AP-2317) |
| `HUB_ARC` | 2.2 × `distance` | arc per heavy node on the ring or hub ring: 308 px full view, 158 px panel |

## 3. Decisions and criteria GL changes

**Decisions** (each amended by D-2944…D-2946 and the AP answers; none withdrawn outright):
- **D-2935 (AF-2)** reversed: the ring's radii depend on the count again (its natural size), the canvas only caps them.
- **D-2922**: the ring stays an ellipse in R121's order from the top, but its radii come from §2.1, not "from the
  canvas's sides"; the fill measure no longer applies to ring layouts (≤ 14 nodes).
- **D-2912**: "fills the canvas" becomes "fills the capped room" and binds force layouts (> 14) only; the label
  targets (D-2912, D-2923) and the spacing by footprints stay.
- **D-2939 (BP-20 (b))**: the 75 % width target for ring-only panels goes with the ring fill. BP-20's per-angle `rx`
  cap is not revived: D-2939 withdrew it for count-independent radii plus a relaxed 75 % width target, after it
  narrowed the ring against the panel's width fill and, by D-2938 BP-21, still failed an L1 label check under the
  fallback measure. GL removes the cause instead: no fill target for rings, and the ring sized from its footprints.
- **D-2937 BP-3** (below a 288 px panel only the height binds, the camera fits the height): kept for force layouts;
  rings follow AP-2321.
- **D-2852 / AP-2265** (a live update re-spaces the ring "on the same `rx` and `ry`"): per AP-2323.
- **D-2835** (above 14 force-only, "long edges, strong repulsion"): amended by hub mode. **D-913**, D-2924, D-2940,
  R243 unchanged.

**Criteria** (graph.md part six will list them in its "Existing criteria GL retires or changes" table, approved as one
decision as D-2932 did, AP-2324):

| Criterion | GL |
| --- | --- |
| R254 rows Fill, Ring, Above 14; contract §20.4.3 rules 4, 6, 7, 10 | rewritten per §2; new R257 (heavy nodes, hub mode, tunables) |
| graph.md FR-GRP-01 AC-69 | changed: no fill for ≤ 14 nodes (the 75 % ring-only rule and the "4 or fewer" sentence go); > 14 fills ≥ 80 % of the capped room both ways |
| FR-GRP-01 AC-70 (1), (3), (4) | changed: same angles and order, radii from §2.1 |
| FR-GRP-01 AC-70 (2) ("`ry` > `rx` in the panel, `rx` > `ry` in the full view") | retired: the aspect cap and natural size replace it |
| FR-GRP-01 AC-70 (5) (re-space "on the same `rx` and `ry`") | changed per AP-2323 |
| FR-GRP-01 AC-52 (part four, the ring) and AC-20 (G1, re-space pointer to AC-70 (5)) | changed: point to the new ring rule |
| android-graph.md FR-GRP-01 AC-64 ("same module and constants") | unchanged wording if AP-2312's canvas-derived `ringMin` is taken; else changed to pass the phone's options |
| FR-GRP-01 AC-71, AC-72, AC-54, FR-GRP-05 AC-10, AC-13, AC-14, graph-panel.md FR-GRP-01 AC-43 | unchanged wording; must pass on the new layout (they bind label room, overlap, fit and the label targets) |
| New FR-GRP-01 AC-74…AC-79 | the natural ring and its growth; the aspect cap; the heavy rule; hubs apart (every two heavy nodes ≥ 1.5 × `distance` apart, each single-hub leaf nearer its hub than any other heavy node, a node shared by two hubs nearer each of them than they are to each other); no heavy → forces as before; NFR-PERF-11's layout time on a hub-heavy 150-node graph |

## 4. Test impact (D-2941: the tests whose assertions or drive helpers depend on positions, not only the ACs whose wording changes)

| Layer | Files and cases |
| --- | --- |
| L1 | `app/test/graph_gp_model.ac.test.ts`: AC-69 (fill measure, ring-only 0.75), AC-70 (hand `ringRadii` values 376 × 262 and count independence, `RING_SHARE` as a cap), AC-71, AC-72 (2); `graph_gr_model.ac.test.ts`: AC-52 (ellipse fit), AC-54, FR-GRP-05 AC-10; `graph_layout.ac.test.ts`: AC-19, AC-20 (ellipse fit, Osamělá ≤ 210 px), NFR-PERF-11 AC-2 (report); `graph_panel_model.ac.test.ts` AC-43 (fit at 240 px); `phone_graph.ac.test.ts` AC-64 (the L1 `layout()` call and its options), AC-63, FR-GRP-03 AC-12. Golden inputs (`tests/fixtures/vaults/graph-golden/expected.json`) are results, not positions: unchanged |
| L5 | `app/webkit/graph_gp_layout.ac.test.ts` (all ten cases: AC-69 ×2, AC-70, AC-71 ×2, AC-72 ×2, FR-GRP-05 AC-13 ×2, AC-14); `graph_gr.ac.test.ts` (AC-52, AC-54 ×2, FR-GRP-05 AC-10 ×3, AC-7); `graph_live.ac.test.ts` (AC-20, AC-13 "keeps its place"); `graph_panel_live.ac.test.ts` (AC-39 ×3); `graph.ac.test.ts` (AC-19, FR-GRP-02 AC-6, FR-GRP-03 AC-2 "keeps positions", FR-GRP-05 AC-3); `graph_keyboard` AC-23 and `graph_panel_keyboard` AC-32 (direction rule computed from positions: re-run); `graph_hover`, `graph_panel_hover`, `graph_gp_preview` (a popover beside a node of a compact ring covers its neighbours more often: close before the next node, D-2937 BP-12); helpers `graph-helpers.ts`, `graph-panel-helpers.ts`; `bug_112g_…_stale_height` |
| L5p | `phone_graph_touch.ac.test.ts` (AC-63, AC-64 with D-2938 BP-18's tolerance, FR-GRP-03 AC-11…AC-13, FR-GRP-06 AC-13, FR-UX-04 AC-14); `phone_graph.ac.test.ts` (AC-62, AC-66); `phone_graph_sheets.ac.test.ts` (FR-GRP-06 AC-14, AC-15, FR-GRP-07 AC-7: taps a node the sheet may cover, D-3036 BP-4); `phone_graph_quality.ac.test.ts` (FR-GRP-05 AC-12, FR-SYN-06 AC-65 tour); `phone_graph_gp.ac.test.ts` AC-47; helper `phone-graph-helpers.ts` |
| L6 | `app/e2e/graph.ac.test.ts` FR-SYN-06 AC-38 (clicks five nodes by element in turn; popovers on a compact ring), FR-GRP-01 AC-20 (external edit re-spaces the ring); `graph_gp.ac.test.ts` FR-SYN-06 AC-66 tour, FR-UX-03 AC-69; `graph_gr.ac.test.ts` FR-SYN-06 AC-62 tour; `nfr_perf_11_graph.ac.test.ts`, `nfr_perf_11_graph_panel.ac.test.ts` (layout time). `views_graph.ac.test.ts` and `nfr_perf_11_views_graph` unaffected (`layoutAmong`) |
| LA | `app/e2e-android/android_graph.ac.test.ts`: FR-GRP-01 AC-63 (swipe start and pinch centre on the canvas, "every mark moves"), FR-GRP-06 AC-15 and FR-NAV-03 AC-20 (`tapNode` at the mark's on-screen centre: Rozpočet, Jana), FR-GRP-07 AC-7; `android_graph_sync.ac.test.ts` FR-SYN-06 AC-65 (taps six nodes then Jana; the preview sheet covers the canvas's lower part); `android_graph_gp.ac.test.ts` FR-GRP-02 AC-47 (taps Rozpočet); `nightly_android_graph` NFR-PERF-11 AC-5 (time). LA is still to run on the emulator for AND-5a; GL's LA run goes with it |

Fixtures that move: Plán at depths 2 and 3 has two heavy nodes (Rozpočet and Zápis, 6 drawn links each), `#účty` at
depth 2 two (Plán 9, Rozpočet 6), Den at depth 2 one (Plán): their pictures change in every view and the label targets
must still hold. Rozcestník, Široký, Uzel 01-a, Paprsek 01 and Třicítka have no heavy node (the centre never counts):
only §1.1 changes them.

## 5. Fixture

New overlay **`tests/fixtures/vaults/graph-hubs/`**, copied over `tests/fixtures/vaults/graph/` (adds files only; same
byte rules: LF, NFC, one final newline, `type: page`, ids `01JBGL…`). Hand-written, every name invented (D-50, D-62):
- **Domácnost** (`Pages/Domácnost/Domácnost.md`, the centre): links the five hubs and the leaves **Adresa**, **Klíče**.
- Five hubs: **Zahrada** (8 own leaves `Zahrada 01`…`08`), **Dílna** (7), **Knihovna** (9), **Kuchyně** (6),
  **Garáž** (6). Hub–hub links: Zahrada–Kuchyně, Dílna–Garáž.
- Shared leaves: **Bylinky** (Zahrada, Kuchyně), **Nářadí** (Dílna, Garáž), **Katalog** (Knihovna, Dílna, Garáž).
- **Tři sousedé** linking **Sklep**, **Půda**, **Balkon** (each `Konec.`): the owner's case, 4 drawn nodes, for the tall
  panel (400 × 1,250) as well as 288 px, the full view and the phone.

Expected: Domácnost at depth 1 = 8 nodes, 9 edges (ring, no heavy node: drawn degrees ≤ 2); at depth 2 = 47 nodes,
52 edges (force layout, under the panel's and phone's 60); drawn degrees Zahrada, Dílna, Knihovna 11, Garáž 10,
Kuchyně 9, Domácnost 7; ⌈0.1 × 46⌉ = 5 heavy = the five hubs; at depth 2 all five are depth-1 heavy nodes on the hub
ring (Dílna at the top). Nothing else links into the overlay, so no count of `graph/`'s README changes.

Runtime set **Souhvězdí** (README section, generated by the L1 and L6 speed tests, never committed): a centre, 10 hubs
with 13 leaves each and 9 leaves shared by neighbouring hubs = 150 nodes, for NFR-PERF-11 in hub mode.

## 6. Performance (NFR-PERF-11)

- Repulsion and link lengths are per-node and per-link accessors that d3 reads once at initialisation: no per-tick
  cost. The heavy rule is one sort (O(n log n)). Pinned hubs reduce the free nodes.
- The natural radius is a bisection over ≤ 14 footprints: microseconds.
- The fill step's fallback (§2.2.2) can run the fill step and `settle` twice; `settle` is the costly part today.
- Target: the 150-node layout stays ≤ 60 ms p95 in L1 (today about 40 ms, D-2940), measured on the Rozcestník hub (no
  heavy node) and on Souhvězdí (hub mode, fallback forced once); the L6 benchmarks (depth 2 on the generated vault, full
  view and panel, target 225 ms, D-2942's anchored wait) are re-run and reported in the build's decision.

## 7. Risks

1. **Mode switch.** A node gaining its sixth drawn link turns hub mode on and changes a fresh layout's picture.
   Accepted: live updates keep positions (AC-20), so it shows only on a centre, depth or filter change.
2. **Compact rings and popovers.** A smaller ring puts neighbours closer to an open popover or the phone's sheet; tests
   that click or tap a second node must close the first preview or bring the node into view (D-2937 BP-12, D-3036 BP-4).
3. **Label targets under the capped room.** Uzel 01-a at depth 1 in the 288 px panel (17 dots, 16 depth-1 labels) needs
   more height than a 1.4:1 box gives; §2.2.2's fallback exists for this and must be proven by FR-GRP-05 AC-14.
4. **The fallback measure.** L1 measures labels at 0.55 em, WebKit with the real font (BP-21): natural radii differ
   between layers, so tests assert the rule with the measure in use, never absolute radii across layers.
5. **Tuning on fixtures.** The owner's vault has other shapes. The constants are named and tested by rule, and the
   build ends with an owner check on 0.14.0 (`qa/manual/gl.md`: his panel, full view and phone on two hub-heavy notes
   and one small note) before the slice is called done.
6. **AND-6 in parallel.** AND-6's phone Graph tab draws through the same `layout()`; its tests compare positions to
   `layout()` (AC-64 style) rather than pinning numbers, so either order of merging works. GL uses D-2944… and
   v1.401…, AND-6 D-3040… and v1.399.
7. **Determinism.** New code must stay in the centre's frame and use only the seeded LCG; FR-GRP-01 AC-72 (1) and
   android-graph AC-64 catch drift between engines.

## 8. Points for the owner (AP-2312…AP-2324)

AP-2312…AP-2324 are unused in the repo (checked 2026-12-11).

| # | Issue | Recommendation | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2312 | **The ring's minimum radius per view.** The proposal said about 90 px in the panel, 140 in the full view and "something sensible" on the phone; android-graph AC-64 says the phone uses the Mac's module and constants. | One rule from the canvas: `ringMin = clamp(0.25 × the shorter canvas side, 90, 140)`: 90 at 288 px, about 100 in a 400 px panel and on a 412 px phone, 140 in the full view. No phone-only constant; AC-64 stays. | Fixed 90 / 140 / 110 per view, with a `ringMin` option the phone passes (AC-64 changes). | §2.1, R257, android-graph AC-64 |
| AP-2313 | **How far apart ring nodes' labels must be.** "Enough not to touch" needs a number, and the centre's label sits under the centre. | 8 px between adjacent footprints and between each footprint and the centre's. | 2 px (`MARK_GAP`, tighter rings); 12 px (airier). | §2.1, AC-74 |
| AP-2314 | **Does the 1.4:1 cap bind force layouts (> 14 nodes) too?** The accepted point caps the ring's ellipse; a 20-node graph in the tall panel is still stretched 3:1 by the fill step. | Yes: the fill step stretches to the capped room; if any label then loses its room it stretches to the full room as today; `settle` always searches the full room. | Ring only: force layouts fill the canvas as in 0.13.1. | §2.2, AC-69, AC-75 |
| AP-2315 | **Small rings in the full view shrink too.** Plán's 9 neighbours fill the full view's canvas today; with a natural ring they sit in a ring of about 140–200 px, mid-canvas. | Yes, the same rule in every view, as the owner's "a small graph sits mid-canvas" says; no fill required up to 14 nodes. | Natural size in the panel and on the phone only; the full view keeps GP's fill for rings. | §1.1, AC-69, AC-70 |
| AP-2316 | **Which nodes are heavy.** "≥ 6 drawn links and the top 10 %" leaves the rounding, ties and the centre open. | Drawn degree; top `max(1, ⌈0.1 × (N − 1)⌉)` non-centre nodes, ties by R121's order, then ≥ 6 links; the centre is never heavy (it is pinned anyway). | Vault-wide degree (R121's, the size steps); count the centre. | §2.3, R257, AC-76 |
| AP-2317 | **The hub forces.** | Repulsion `charge × min(4, √degree)` for every node in hub mode; links hub–hub and centre–hub 2.5 × `distance`, links to a degree-1 node 0.6 × `distance` at strength 0.9, others as today. | Scale only the heavy nodes' repulsion (2×); linear growth `1 + 0.25 × (degree − 1)` capped at 4. | §2.3, AC-77 |
| AP-2318 | **Heavy depth-1 nodes above 14 nodes: pinned or guided?** | Pinned on a hub ring for the simulation (equal steps from the top, radius from their count), then scaled by the fill step and fixed in `settle`: hubs are reliably far apart and deterministic. | Only seeded start positions on that ring plus a radial force: freer, but hubs can drift back together. | §2.3, AC-77 |
| AP-2319 | **Hub mode is all or nothing.** "Without heavy nodes, unchanged" means degree-scaled repulsion would switch on with the first heavy node. | All or nothing: without a heavy node the forces are exactly 0.13.1's, so most graphs and their tests keep their positions. | Degree-scaled repulsion always (smoother, but every force layout moves and every position-pinning test changes). | §2.2, §2.3, AC-78 |
| AP-2320 | **The type-page Graph display (GR-2).** It uses `layoutAmong` (no centre, one cluster), not `layout()`. | Out of GL; a follow-up can reuse hub mode in `layoutAmong` if the owner sees clumping there (and AND-5b gets it with it). | Hub forces in `layoutAmong` now (views.md part seven's layout criteria and `views_graph*` tests join the slice). | §1.3 |
| AP-2321 | **Rings in a panel narrower than 288 px.** D-2937 BP-3 fits the camera to the height there and lets the drawing run past the sides. | Keep BP-3 for every layout below a 260 px canvas: the ring keeps its natural size and only the height binds; pan to see the sides. | Cap the ring by the narrow width (labels then hidden by the priority rule). | §2.1, AC-69, BP-3 |
| AP-2322 | **What "hubs far apart" means in a test.** | Three checks on Domácnost at depth 2 in each view: every two heavy nodes ≥ 1.5 × `distance` apart; each leaf of a single hub nearer its hub than any other heavy node; Bylinky, Nářadí and Katalog nearer each of their hubs than those hubs are to each other. | A visual owner check only (`qa/manual/gl.md`), no automated hub criterion. | AC-77, §5 |
| AP-2323 | **The ring on a live update.** D-2852 re-spaces the ring when a depth-1 node arrives, "on the same `rx` and `ry`" (AC-70 (5)); natural radii depend on the count. | Re-space on the radii a fresh layout gives for the new count (the ring grows or shrinks with it), so a live update never ends in a picture a fresh layout wouldn't draw. | Keep the radii until the next fresh layout (a ring may grow crowded until then). | §2.1, AC-70 (5), AC-20, AC-39 |
| AP-2324 | **Slice and AC-test changes.** | One slice GL for the Mac and the phone: ACs in graph.md part six (R257…), contract `docs/contracts/v1-graph.md` §21, red tests, build, QA, release 0.14.0, then the owner check. The criteria of §3's table and the tests of §4 change as one decision with `AC-Test-Change` trailers citing it (as D-2932). | Split GL-1 (natural ring, aspect) and GL-2 (hubs), releasing GL-1 first. | §3, §4 |
