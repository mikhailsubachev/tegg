# Acceptance Criteria: graphs show clusters (slice GC)

See [README](README.md) for conventions. Slice **GC** (plan `docs/archive/plans/gc-graph-clusters-plan.md`). Above 14 drawn nodes
every graph is laid out by the clusters its links form, with few crossings, one-link notes fanned round their hub, and one
layout for every view. Up to 14 drawn nodes only the order round the ring changes, and only where links would cross (D-3444).

**Status: approved by the owner** (2026-12-19: "Accept all"): AP-2746…AP-2753 → D-3432…D-3439, the table of changed criteria →
D-3440 (BRD v1.502). Every proposal below is accepted as asked; the figures were fixed from the first build (D-3433, D-3439, D-3442).

**Scope.** FR-GRP-01, FR-GRP-04, FR-GRP-05, FR-GRP-07, NFR-PERF-11 and FR-UX-08, in the full local view, the side panel,
the vault graph and the phone's graphs. **Out of scope:** up to 14 drawn nodes (tiles and their ring, R257) but for the ring's order and the places of notes whose links cross (AC-104), and the Graph
display of type pages (`layoutAmong.ts`, D-3429).

**Risk tier.** T3 (what is shown, where). No file is read or written differently.

**Test layers** as in [graph.md](graph.md): L1 Vitest with the real d3-force, L2 property tests, L5 Playwright on WebKit
with the fake core, L5p the phone frame, L6 the built app and LA the emulator (both only with the owner's OK).

**Numbers.** The limits were fixed from the build's first measurement and approved by the owner (AP-2747, D-3442).
Figures in brackets after a limit are the prototype's, on other graphs; they are no limits.

## Reference

### R277. One layout (FR-GRP-01, FR-GRP-04; D-3423, D-3424, D-3430, D-3431; above 14 drawn nodes replaces R257's and R258's force and fill rows, R263's drawing area and R245's force row)

| Rule | What a test checks |
| --- | --- |
| Input | The drawn nodes with their dot sizes, the links, the canvas size and an optional centre. Nothing says which view asks: no panel distances or charges, no view name |
| Clusters | Found from the links alone, the centre left out; own code, no new dependency. Types, tags and folders play no part |
| Forces | Short, strong links inside a cluster; long, weak links between clusters; a one-link note close to its hub; repulsion grows with the number of drawn links. No hub ring, even spreading, fill step or room clamp |
| Final pass | 40 rounds with a fixed seed. It moves notes, each with its one-link notes, to lower a cost: 1 per crossing; weights link length 0.25, gaps 2, hub angles 3, dots on other notes' lines 1 (spacing B). No time budget. Where links still cross after it (D-3589): the pass goes on with a dearer crossing, then each group that still has crossings is drawn anew without them (not in a tangle of more than 60 notes: some crossings have to stay and there are more than a third as many as links); such a picture counts only with fewer crossings and dots on lines, no less room for the dots and at least 0.6 of the size |
| Gaps | Wanted 30 px between dots, at least 8 px where the graph allows it, in drawing units at 100 % |
| Stable | The same input gives the same positions (D-913) |
| Centre | Pinned while the layout runs. Where it ends on screen: AP-2746 |
| Outer ring | With more than one connected group, the largest is in the middle; the smaller groups and the unlinked notes lie on a ring outside it. It follows from the links, never from the view |
| Up to 14 | R257's ring, tiles, sizes and link opacities as they are; the ring's order avoids crossing links (D-3444); a ring note that would still cross a link between two others lies below it, nearer the centre (D-3590), and the notes outside the ring avoid crossings (D-3589) |

### R278. Camera (FR-GRP-01, FR-GRP-04; D-3426)

| Rule | What a test checks |
| --- | --- |
| Fit | The drawing takes the space it needs; the first camera shows all of it, below 100 % when it must |
| Small drawings | Positions are scaled up evenly, by one factor in both directions, so crossings stay the same. How far: AP-2749 |
| Narrow canvases | The same rules at 288 px and on the phone |

### R279. Marks above 14 (FR-GRP-01, FR-GRP-05, FR-GRP-07; D-3428)

| Rule | What a test checks |
| --- | --- |
| Links | With a centre: `stroke-opacity` 0.3 on links to the centre, 0.2 on the others. Without one: 0.2 on every link. Width, colour and the highlight (R244) unchanged |
| Dot sizes | With *Size nodes by links* on, the size grows smoothly with the number of links. Formula: AP-2748 |
| Minimum | No dot is drawn under 4 px on screen |

### R280. Drawing in two steps (FR-GRP-01; D-3425)

| Rule | What a test checks |
| --- | --- |
| Worker | The layout runs in a web worker, not on the UI thread |
| Quick picture | The forces' positions are drawn first, with the camera fitted |
| Final picture | The nodes glide once to the final positions, and the camera to its fit. Under Reduce motion both change at once |
| The user acted | After a pan, zoom or selection, the camera and the selection stay; the nodes still go to their final places |
| Live updates | Nodes that stay keep their places (D-980, D-3361); only new nodes are placed |
| Marks for tests | `graph-ready` and a new `graph-settled`: AP-2751 |

### R281. Synthetic graphs

Built by a seeded test helper; names are made up (`Uzel 01`, `List 01-a`). "Hub" is a note with at least three one-link notes.

| Name | Contents |
| --- | --- |
| **K8** | Eight known clusters. Each: one hub and 16 leaves linked to it; leaves 1–6 joined in a path; leaves 7–16 have one link. The hubs are joined in a ring. 136 nodes, 176 links. It can be drawn with no crossing |
| **K8i** | K8 and one index page. The page links to the eight hubs and leaves 1–6 of each, to 120 one-link notes of its own, and to 20 small hubs and the 6 notes round each of them: 397 nodes, 612 links, the page linked to 316 of the other 396. The small hubs inside the page's fan are what makes the weak spot show |
| **K8g** | K8, three separate stars of 3, 4 and 5 notes and 6 unlinked notes: 154 nodes, 185 links |
| **K56** | 56 clusters as K8's and 48 unlinked notes: 1,000 nodes, 1,232 links |
| Fixtures | `tests/fixtures/vaults/graph` with `make-hub.mjs` and the overlay `graph-hubs`: Plán d3 (23), Třicítka d1 (30), Domácnost d2 (47), Souhvězdí d2 (150), Rozcestník d2 (161, a tree) |

Canvases: **full** 900 × 640, **panel** 288 × 640, **phone** 412 × 760 and 360 × 640.

## Criteria

### FR-GRP-01 One layout, clusters, two steps (adds to AC-1…AC-90)

- **AC-91** **One layout for every view (R277; D-3430; T3).**
  (1) For K8, K8g and Plán d3, the positions drawn in the full view, the panel and the phone equal (± 0.6 px, after
  undoing the camera) the shared layout function's result for the same nodes, links, canvas size and centre.
  (2) The function called with equal input as each view calls it returns identical positions.
  (3) Its arguments hold no view name, distance or charge. (4) K8 with a centre and without one both go through it.
  *(L1; L5; L5p)* Test: `fr_grp_01_ac91_one_layout_for_every_view`
- **AC-92** **The same picture every time (R277; D-913, D-3424).** For generated graphs of 15 to 150 nodes with 0 to 3
  links per node, and for every graph of R281, two runs give identical, finite positions for every node; no two nodes share
  a place; changing the order of the nodes and links in the answer changes nothing. A canvas of another size may give
  another picture. *(L2; L1)* Test: `fr_grp_01_ac92_same_input_same_picture`
- **AC-93** **Known clusters end up apart (R277; D-3423).** On K8 and K56, on the full, panel and phone canvases:
  (1) the share of notes whose nearest cluster middle (mean position of its notes) is their own is at least **90 %**;
  (2) the mean length of links inside clusters is less than the mean length of links between clusters;
  (3) in K8 no two hubs are closer than the middle distance between a hub and its own leaves.
  *(L1)* Test: `fr_grp_01_ac93_known_clusters_end_up_apart`
- **AC-94** **One-link notes form a fan round their hub (R277; D-3423, D-3431).**
  (1) On K8, Domácnost d2 and Souhvězdí d2 the share of one-link notes whose nearest hub is their own is at least **88 %**
  (prototype's quick layout: 100 %).
  (2) Openness of a node with five or more links: sort the angles between neighbouring links as seen from it, take the mean
  of the smaller half, and divide it by 360° ÷ its links, the angle of an even spread. The mean over K8's hubs is at least
  **0.7** (prototype on K8: 79 %; the plan's 66 % is the same measure on another graph).
  *(L1)* Test: `fr_grp_01_ac94_one_link_notes_fan_round_their_hub`
- **AC-95** **An index page, the known weak spot (R277; D-3431).** On K8i, where one page links to 80 % of the notes:
  (1) the share of one-link notes whose nearest hub is their own is at least **66 %**. Some do end up nearer another hub: the
  prototype kept 62 to 64 % here, and the build is to improve it, so this limit is lower than AC-94's and the test prints the
  figure. (2) Crossings are at most **161** (prototype: 254 to 337). (3) K8's own clusters stay apart: AC-93 (1) holds for them.
  *(L1)* Test: `fr_grp_01_ac95_index_page_keeps_most_fans`
- **AC-96** **Few crossings (R277; D-3424).** Two links cross when they share no end and their segments meet. For K8, K8i,
  K8g, Plán d3, Domácnost d2, Souhvězdí d2 and Rozcestník d2, on the full, panel and phone canvases:
  (1) the count is at most the fixed limit for that graph and canvas (D-3442: the first build's count + 10 %, at least + 2; the table is `LIMITS` in
  `app/test/graph-clusters-data.ts`);
  (2) the total is lower than the total of the layout before GC on the same graphs, recorded once as numbers in a synthetic
  fixture before the code changes; (3) the final picture has no more crossings in total than the quick one.
  *(L1)* Test: `fr_grp_01_ac96_crossings_within_fixed_limits`
- **AC-97** **Dots keep apart and off other lines (R277; D-3431).** On K8, K8g and Rozcestník d2, which can all be drawn
  without a crossing: (1) the gap between any two dots is at least 8 px in drawing units; (2) no dot touches a link that
  doesn't end at it; (3) the middle of the nearest-neighbour gaps is at least **21 px** (wanted 30 px; prototype 29 px).
  On K8i and K56: least gap at least 7.7 and 15 px, at most 3 and 2 dots on other notes' lines, middle gap at least 21 px. No two marks overlap on any graph of R281.
  *(L1)* Test: `fr_grp_01_ac97_dots_apart_and_off_other_lines`
- **AC-98** **The centre of a local graph (R277, R278; D-3430).** With a hub as its centre, K8's layout keeps the centre at
  the same drawing position in the quick and the final result (± 0.01 px). The clusters found with and without the centre's
  links are the same. On screen the centre has its ring and size, and it lies where AP-2746 puts it: as proposed, inside the
  canvas, with the box round all marks centred on the canvas (± 2 px) in both directions.
  *(L1; L5; L5p)* Test: `fr_grp_01_ac98_centre_pinned_and_drawing_centred`
- **AC-99** **The whole drawing is inside the canvas (R278; D-3426).** After the quick and after the final picture, with
  the camera untouched, every mark of Plán d3, Třicítka d1, Souhvězdí d2 and Rozcestník d2 lies inside the canvas (± 0.5 px)
  in the full view (1440 × 980 and 800 × 500 windows), the panel at 288 px and the phone at 412 × 915 and 360 × 640. *Fit to
  screen* after zooming in gives the final picture's zoom again (± 0.01). *(L5; L5p)*
  Test: `fr_grp_01_ac99_whole_drawing_inside_the_canvas`
- **AC-100** **Small drawings are scaled up (R278; D-3426).** For Plán d3 and Třicítka d1 on the full canvas, the box round
  all marks reaches the canvas less its margin in at least one direction (± 2 px), unless AP-2749's cap stops it first.
  Every distance between two nodes has grown by the same factor (± 0.1 %), and the crossing count is the one before scaling.
  Dots are not enlarged by the scaling. *(L1; L5)* Test: `fr_grp_01_ac100_small_drawings_scaled_up_evenly`
- **AC-101** **Quick picture, then one glide (R280; D-3425).** Opening Souhvězdí d2 in the full view, the panel and the
  phone, and the vault graph of the fixture: (1) all nodes and links are drawn at the quick picture; (2) the nodes then move
  once, in one run of frames, to the final positions; (3) after the final mark no node and no camera moves in the next
  1,000 ms; (4) one `graph_neighbourhood` or `graph_vault` is sent, and nothing is written.
  *(L5; L5p)* Test: `fr_grp_01_ac101_quick_picture_then_one_glide`
- **AC-102** **What the user did meanwhile stays (R280; D-3425).** With the final result held back by the test, on Souhvězdí
  d2 in the full view and the panel: (1) after a pan, then after a zoom, the camera's pan and zoom are unchanged (± 0.5 px,
  ± 0.001) once the final positions are drawn; (2) a selected node stays selected with its highlight, and its preview stays
  open; (3) without any of these the camera goes to the final fit; (4) *Fit to screen* afterwards fits the final drawing.
  *(L5)* Test: `fr_grp_01_ac102_users_camera_and_selection_stay`
- **AC-103** **Live updates keep the places (R280; D-980, D-3361).** On Plán d3, Souhvězdí d2 and the vault graph, after the
  final picture: (1) a new note linked to a drawn one appears within 2 s, every other node stays (± 0.5 px), and the new
  node overlaps no mark; (2) a deleted note goes and the others stay (± 0.5 px); (3) a rename moves nothing; (4) an update
  with an equal result starts no layout. (5) An update that arrives before the final picture ends with exactly the new
  result's nodes and links drawn; the older result is never drawn after it.
  *(L1; L5; L6 once)* Test: `fr_grp_01_ac103_live_updates_keep_places`
- **AC-106** **The graph stays on screen while it updates (D-3594; amends D-912, D-990).** For graphs of any size, in the side
  panel, the full view, the vault graph and the phone's two graph pages (the note's Graph tab holds the same view), with the fake core answering after 1,500 ms or more once the
  graph is drawn:
  1. A new note linked to a drawn one is written. From the write until the new note is drawn, every node drawn before is in
     the DOM in every frame, and no loading element (skeleton nodes, `status` `Loading…` or `Building the graph…`) appears
     at any time. The new graph then replaces the old one.
  2. While the update runs, a click or a tap on a node still does what it does at rest (it selects and previews the node).
  3. When the core reports `NotReady` for the update, the graph stays the same way, and the new note is drawn once
     `index:progress` reports `done`, without a reload.
  4. Another depth (in the vault graph another type filter) chosen while an update runs shows the loading state 300 ms after its request, as AC-24 and AC-38 say. So
     does an update that arrives while the answer for another depth is still awaited: the loading state shows, or stays,
     until the answer to the last request arrives. The graph of that depth is then drawn.

  A rename of the centre note counts as another centre, and AC-41 and D-1054 stay as they are. After an error (D-2903) no
  graph is on screen, so the next request shows the loading state again.

  *(L5, L5p)* Test: `fr_grp_01_ac106_graph_stays_while_it_updates`
- **AC-104** **The owner's maximums for two notes (D-3443).** In the sample vault (`tests/fixtures/vaults/graph`), with every type
  shown, on the full, panel and phone canvases, the final picture of the local graph has at most this many crossings:

  | Note | Depth 1 | Depth 2 | Depth 3 |
  | --- | --- | --- | --- |
  | Plán čtvrtletí | 0 | 3 | 4 |
  | Rozpočet 2027 | 0 | 0 | 3 |

  So up to 14 drawn nodes the ring's order is R121's when no link crosses, else the order found with the fewest crossings, in
  local graphs and in the vault graph (D-3444). Where links still cross in that order, a ring note under a link between two
  others lies inside the ring, below that link (D-3590). Where a few crossings are left, in the side panel's widths too, a
  larger and taller ring is taken if the search finds a picture without crossings on it (D-3591); on a narrow panel some
  crossings stay with long names. A ring without crossing links is R257's.
  A ring of only two notes that are linked to each other takes two of three places (the first at the top, the second at 120°
  clockwise), so that their link doesn't run behind the centre's mark, also when it is added while the graph is open; without
  that link the two stay opposite each other (D-3600).
  *(L1)* Test: `fr_grp_01_ac104_crossings_of_the_owners_two_notes`; regressions `bug_gx_fr_grp_01_…`
  (D-3589), `bug_gy_fr_grp_01_…` (D-3590, D-3591) and `bug_gz_fr_grp_01_…` (D-3600)

### FR-GRP-04 The vault graph (adds to AC-1…AC-12)

- **AC-13** **Small groups and unlinked notes lie outside (R277; D-3427, D-3430).**
  (1) On K8g, with the middle of the largest group's box as origin, every node of the three stars and the six unlinked notes
  is outside the convex hull of the largest group's nodes, and none of their links crosses a link of another group.
  (2) In the vault graph of the fixture with Tags hidden (19 objects), Osamělá and Faktury lie outside the hull of the
  largest group, with the same dots, colours and attributes as before.
  (3) The same model passed as a local graph gives the same ring. (4) A graph with one group has none: each of its nodes has
  a link. (5) Two groups of equal size give the same picture on every run.
  *(L1; L5; L5p)* Test: `fr_grp_04_ac13_small_groups_and_unlinked_notes_outside`

### FR-GRP-05 Link strength (adds to AC-1…AC-21)

- **AC-22** **Lighter links above 14 (R279; D-3428).** Computed `stroke-opacity` at rest, in light and dark: in Plán d3 in
  the full view, the panel and the phone 0.3 on every link to the centre and 0.2 on every other; in the vault graph of the
  fixture (25 objects) 0.2 on every link. With 14 or fewer drawn nodes local graphs keep R244's 0.5 and 0.22; the vault
  graph per AP-2752. Hover and selection look as R244 says. A type page's Graph display keeps its values.
  *(L5; L5p)* Test: `fr_grp_05_ac22_lighter_links_above_fourteen`

### FR-GRP-07 Dot size by links (adds to AC-1…AC-7)

- **AC-8** **Sizes grow smoothly, never under 4 px (R279; D-3428).** (1) Above 14 drawn nodes, with the switch on, the size
  never falls as the number of links grows from 0 to 200, every link count from 1 to 20 gives a larger dot than the one
  before, and the sizes are the formula's (AP-2748, ± 0.1 px). (2) With the switch off every dot but the centre is 10 px.
  (3) On Rozcestník d3 (1,000 drawn) in the 288 px panel and on the 360 px phone, at the first camera and at the furthest
  zoom out, no dot is narrower than 4 px on screen (± 0.1 px). (4) Tiles and type pages keep their sizes.
  *(L1; L5; L5p)* Test: `fr_grp_07_ac8_dots_grow_smoothly_with_a_minimum`

### FR-UX-08 Reduce motion (adds to AC-1…AC-49)

- **AC-50** **No glide under Reduce motion (R280; D-3425).** With `prefers-reduced-motion: reduce`, Souhvězdí d2 and the
  vault graph show the quick picture and then the final one, with no frame in which a node is at any third place and no
  running animation (`getAnimations()` is empty). The keyboard focus on a node stays on that node across the change, with
  Reduce motion on and off. *(L5; L5p)* Test: `fr_ux_08_ac50_no_glide_under_reduce_motion`

### NFR-PERF-11 Speed (adds to AC-1…AC-9)

- **AC-10** **Local graphs up to 150 nodes (D-3425).** On the reference Mac, p95 of 20 runs from the request: first picture
  under 300 ms, final picture under 1,500 ms, at depth 2 round the reference vault's most linked object whose graph has at
  most 150 nodes, in the full view and the panel. The layout alone for K8 and Souhvězdí d2 is printed, quick part and
  pass apart. *(L6 benchmark; L1 benchmark)* Test: `nfr_perf_11_ac10_local_first_300_ms_final_1500_ms`
- **AC-11** **1,000 objects (D-3425).** On the reference Mac, p95 of 20 runs from the request: first picture under 3 s,
  final picture under 15 s, for Rozcestník d3 in the full view and the panel and for the vault graph of a generated vault
  of 1,000 objects. The layout alone of K56 and of K8i takes less than the same limits (prototype: 3 s and 9 s). The 5,000-note vault's two times are printed with
  no target, with a line saying whether the pass ran. *(L6 benchmark; L1 benchmark)*
  Test: `nfr_perf_11_ac11_a_thousand_objects_first_3_s_final_15_s`
- **AC-12** **The app stays usable meanwhile (R280; D-3425).** While K56 is laid out, from request to final picture, the
  longest time in which the UI thread answers no timer is at most **200** ms (AP-2753, D-3442), a click on *Filters* opens it before
  the final picture, and the layout function is not called on the UI thread above 14 drawn nodes.
  *(L5; L6 once)* Test: `nfr_perf_11_ac12_no_long_block_of_the_ui`

### Owner's check

- **FR-GRP-01/AC-105** [manual] **It reads well.** The owner compares the built vault graph, a local graph in the full view
  and the panel, and the phone's graph, in light and dark: clusters, fans and few crossings are easy to see. *(manual)*

## Existing criteria and tests affected

The owner approves this table before any AC test changes. Verdicts come from the criterion and test texts; no test was run.
"Amended" means the rule stays and the named part changes. Each changed AC test is committed with
`AC-Test-Change: <reason>; approved-by: owner`. Test files are under `app/` (`test/` L1, `webkit/` L5 and L5p, `e2e/` L6,
`e2e-android/` LA).

### Replaced

| Criterion | Why | Tests | By |
| --- | --- | --- | --- |
| FR-GRP-01 AC-69 (the drawing fills the canvas) | D-3426 | `fr_grp_01_ac69_…`: `test/graph_gp_model`, `webkit/graph_gp_layout` | AC-99, AC-100 |
| FR-GRP-01 AC-77 (hubs apart, hub ring) | D-3423 | `fr_grp_01_ac77_hubs_keep_apart…`: `test/graph_gl_model`, `webkit/graph_gl_layout`, `webkit/phone_graph_gl`, `e2e/graph_gl` | AC-93, AC-94 |
| FR-GRP-01 AC-78 (old forces without a heavy node, golden file) | D-3423 | `fr_grp_01_ac78_no_heavy_node_keeps_the_old_forces`: `test/graph_gl_model` | AC-91, AC-92 |
| FR-GRP-01 AC-90 (room, fill and capped room of dots) | D-3423, D-3426 | `fr_grp_01_ac90_…`: `test/graph_gs_layout`, `webkit/graph_gs`, `webkit/phone_graph_gs` | AC-97, AC-99 |
| FR-GRP-04 AC-5 (unlinked objects get no own place) | D-3427 | `fr_grp_04_ac5_…`: `test/graph_vault_layout`, `webkit/graph_vault` | FR-GRP-04 AC-13 |
| NFR-PERF-11 AC-1, AC-3 (225 ms, one step) | D-3425 | `nfr_perf_11_ac1_depth_two_under_225_ms` (`e2e/nfr_perf_11_graph`), `nfr_perf_11_ac3_panel_depth_two_under_225_ms` (`e2e/nfr_perf_11_graph_panel`) | NFR-PERF-11 AC-10 |
| NFR-PERF-11 AC-6 (hub mode's layout time) | D-3423, D-3425 | `nfr_perf_11_ac6_layout_time_in_hub_mode`: `test/graph_gl_perf`, `e2e/graph_gl` | NFR-PERF-11 AC-10 |

### Amended

| Criterion | What changes | Why | Tests |
| --- | --- | --- | --- |
| FR-GRP-01 AC-19 | No node moves after the *final* mark, not after `graph-ready`; above 14 the centre is no longer held at the canvas's centre | D-3425, D-3426, AP-2746, AP-2751 | `fr_grp_01_ac19_seeded_layout_centre_pinned_at_rest` (`webkit/graph`), `…_positions` (`test/graph_layout`) |
| FR-GRP-01 AC-20 | Above 14 the kept places stay; the test's 210 px to the neighbour follows the old link length | D-3423 | `fr_grp_01_ac20_…_layout_keeps_positions` (`test/graph_layout`); the WebKit test re-run |
| FR-GRP-01 AC-43 (panel) | Depths 2 and 3: dot sizes, centre's place | D-3426, D-3428 | `fr_grp_01_ac43_…_deeper_and_narrow` (`webkit/graph_panel`); the depth 1 test unchanged |
| FR-GRP-01 AC-51 | Above 14: 0.3 and 0.2 | D-3428 | `fr_grp_01_ac51_quiet_edges_in_two_tiers` (`webkit/graph_gr`); its L1 and panel tests re-run |
| FR-GRP-01 AC-52 (4) | Only its reference to AC-19 | D-3425 | none changes |
| FR-GRP-01 AC-56 (2), (4) | Dot sizes; first fit | D-3426, D-3428 | `fr_grp_01_ac56_panel_draws_the_same_marks_and_labels` |
| FR-GRP-01 AC-63 (phone) | The first zoom need not be 100 % | D-3426 | `fr_grp_01_ac63_pan_and_zoom_by_touch` (`webkit/phone_graph_touch`, `e2e-android/android_graph`); L1 re-run |
| FR-GRP-01 AC-64 (phone) | Compares with the one shared layout, no scale argument | D-3430 | `fr_grp_01_ac64_mac_layout_at_phone_size` (`test/phone_graph`, `webkit/phone_graph_touch`) |
| FR-GRP-01 AC-71 | Its cases above 14, and the centre's place | D-3423, D-3426 | `fr_grp_01_ac71_…` (`test/graph_gp_model`, `webkit/graph_gp_layout`, with `…_rozcestnik`) |
| FR-GRP-01 AC-72 | A resize still lays out again; compares final pictures; AC-69's fill goes | D-3425, D-3426 | `fr_grp_01_ac72_seeded_per_size_and_relaid_on_resize` (L1, WebKit); `…_window` unchanged |
| FR-GRP-01 AC-75 | (1), (2) and the rings of (6) unchanged; (3)–(5) and the force cases of (6) go | D-3423, D-3426 | `fr_grp_01_ac75_…_forces_…` and the force cases in `test/graph_gl_model` and `webkit/phone_graph_gl`; `…_rings_…` unchanged |
| FR-GRP-01 AC-76 | Hub mode's forces (3), (4) go; the tile points stay | D-3423 | `fr_grp_01_ac76_heavy_nodes_and_hub_mode` (`test/graph_gl_model`); WebKit unchanged |
| FR-GRP-01 AC-79 | (4) and Domácnost d2 in (5) | D-3423 | `fr_grp_01_ac79_…` (`test/graph_gl_model`, `webkit/graph_gl_layout`); L6: the order only (D-3446) |
| FR-GRP-01 AC-80 (phone) | Domácnost d2 and Plán d2 follow the new layout | D-3423, D-3430 | `fr_grp_01_ac80_phone_draws_the_new_layout…` (`test/graph_gl_model`, `webkit/phone_graph_gl`, `e2e-android/android_graph_gl`) |
| FR-GRP-01 AC-85 (2), (4) | The fill at Plán d2 and d3; the golden file | D-3423, D-3426 | `fr_grp_01_ac85_layout_counts_the_tag_label` (`test/graph_gl_tags`); WebKit unchanged |
| FR-GRP-01 AC-89 | The drawing area of R263 and the centre ± 2 px go; no overlap, all inside and *Fit* stay | D-3423, D-3426 | `fr_grp_01_ac89_large_graph_drawing_area…` (`test/graph_gt_model`, `webkit/graph_gt`, `webkit/phone_graph_gt`) |
| FR-GRP-02 AC-6 | Only if AP-2750 is accepted: above 14 a filter change lays out fresh | D-3430, AP-2750 | `fr_grp_02_ac6_filter_change_keeps_positions_and_selection` (`webkit/graph`) |
| FR-GRP-03 AC-10 | Wording unchanged; the test holds the old link opacities | D-3428 | `fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter` (`webkit/graph_gr`); its L1, `…_hover` and panel tests re-run |
| FR-GRP-04 AC-3 (3) | Dots of 14 and 10 px become smooth sizes | D-3428 | `fr_grp_04_ac3_vault_graph_page_on_the_mac` (`webkit/graph_vault`) |
| FR-GRP-04 AC-4 | The drawing area and one-step drawing; the inside-the-canvas rule stays. R272's Edges row: 0.5 to 0.2 | D-3425, D-3426, D-3428 | `fr_grp_04_ac4_…` (`test/graph_vault_layout`, `webkit/graph_vault`) |
| FR-GRP-04 AC-8, AC-11 (phone) | The rules stay; the expected positions come from the new layout (D-3441) | D-3430 | `fr_grp_04_ac8_filters_types_and_size` (`webkit/graph_vault`), `fr_grp_04_ac11_vault_graph_on_the_phone` (`webkit/phone_graph_vault`) |
| FR-GRP-07 AC-4 | The rule stays; dot sizes (D-3441) | D-3428 | `fr_grp_07_ac4_panel_size_by_links` (`webkit/graph_panel`) |
| FR-GRP-05 AC-7 (4) | Dot sizes | D-3428 | `fr_grp_05_ac7_…_depth_two_dots` (`webkit/graph_gr`); the tile tests unchanged |
| FR-GRP-05 AC-12 (phone) | Dot sizes, link opacities | D-3428 | `fr_grp_05_ac12_marks_and_labels_on_the_phone` |
| FR-GRP-05 AC-13, AC-14 | Above 14 the first zoom need not be exactly 100 % | D-3426 | `fr_grp_05_ac13_…` (two tests), `fr_grp_05_ac14_…` (`webkit/graph_gp_layout`) |
| FR-GRP-05 AC-21 | Only its words "capped room"; the edge rule stays | D-3426 | `fr_grp_05_ac21_…` re-run |
| FR-GRP-07 AC-2 | Three steps stay for tiles; smooth sizes for dots | D-3428, AP-2748 | `fr_grp_07_ac2_three_steps_by_vault_degree` (`webkit/graph`), `…_steps` (`test/graph_model`) |
| FR-GRP-07 AC-5 (3), (5) | Dot sizes | D-3428 | `fr_grp_07_ac5_size_by_links_on_by_default` (`webkit/graph_gr`, `webkit/graph_panel_gr`) |
| FR-GRP-08 AC-8 (2), (4); AC-11 (1) (phone) | Sizes of tag dots | D-3428 | `fr_grp_08_ac8_…` (L1, `…_dots_and_zoom`, `…_panel`; L6 re-run), `fr_grp_08_ac11_…` (`webkit/phone_graph_gl_tags`, `e2e-android/android_graph_gl_tags`) |
| FR-LNK-12 AC-22, AC-26 | Hover ring sizes at depth 2 follow the dot; the distance stays | D-3428 | `fr_lnk_12_ac22_…`, `fr_lnk_12_ac26_…` (cases with dots) |
| NFR-PERF-11 AC-2 | Reports the quick part and the pass apart | D-3425 | `nfr_perf_11_ac2_query_and_layout_reported` (`test/graph_layout`) |
| NFR-PERF-11 AC-8, AC-9 | The Mac limits (1,000 and 1,500 ms) and R263's area go to AC-11; the phone's reported time stays | D-3425, D-3426 | `nfr_perf_11_ac8_…` (`test/graph_gt_perf`, `e2e/nfr_perf_11_graph_gt`), `nfr_perf_11_ac9_…` (L1, `e2e/nfr_perf_11_vault_graph`) |

### Added later (approved by the owner)

- D-3442: `fr_grp_01_ac103_…` waits for the renamed node, `fr_grp_01_ac52_…`'s centre size ± 0.1, the second test of
  `webkit/bug_112g_…`.
- D-3444, the order round the ring (the old one, or one with fewer crossings): `fr_grp_01_ac52_…`, `…_ac70_…`,
  `…_ac71_…`, `…_ac74_…`, `…_ac75_…`, `…_ac79_…` and `…_ac85_…` in `test/graph_gr_model`, `graph_gp_model`, `graph_gl_model` and
  `graph_gl_tags`.

- D-3445, the same rule in WebKit: `fr_grp_01_ac52_…`, `…_ac70_…`, `…_ac74_…`, `…_ac76_…` (5) and `…_ac79_…`; the phone's
  `fr_grp_01_ac64_…` and `…_ac81_graph_tab_…` compare at the page's real letter widths.
- D-3446, the same rule in the real app: `fr_grp_01_ac79_…` (`e2e/graph_gl`).
- D-3447, the timing of two real-app tests: `nfr_perf_11_ac9_…` (`e2e/nfr_perf_11_vault_graph`), `nfr_perf_11_ac12_…`
  (`e2e/graph_gc`).

### Unchanged

Criterion and test keep their text. Tests that read positions must wait for the final picture: a change to the shared helpers
(`webkit/graph-helpers.ts`, `e2e/perf_graph.ts`, `e2e-android/helpers/graph.ts`), not to a criterion.

| Criteria | Note |
| --- | --- |
| FR-GRP-01 AC-13, AC-20's ring part, AC-54, AC-70, AC-74, AC-81…AC-84, AC-86…AC-88 | AC-81 compares with the shared layout |
| FR-GRP-01 AC-28…AC-42, AC-44 (panel) | Sizes in graph-panel.md were already changed by earlier slices |
| FR-GRP-03 AC-12 and the phone's touch criteria | Re-run on the new positions |
| FR-GRP-04 AC-1, AC-2, AC-6, AC-7, AC-9, AC-10, AC-12 | AC-8 already lays out fresh after a filter change (D-3366) |
| FR-GRP-05 AC-8…AC-10, AC-16, AC-18…AC-20 | AC-9 and AC-10 step the zoom from the first camera: re-run |
| FR-GRP-07 AC-3, AC-6, AC-7 | Tiles, or the switch off |
| FR-QRY-07 AC-37…AC-49, NFR-PERF-11 AC-4 | Type pages (D-3429) |
| NFR-PERF-11 AC-5, FR-NAV-03 AC-24, FR-UX-08 AC-4, AC-14, AC-45 | |

Tests with no criterion of their own: `test/regress/bug_gt_fr_grp_01_large_graphs` calls `drawingArea`, `layoutOnArea` and
`keptDrawing` directly, so five of its tests change (`…_dont_pile_up_at_the_edges`, `…_no_room_at_all_still_gives_a_usable_zoom`,
`…_hidden_names_dont_shrink_the_first_view`, `…_crossing_150_objects`, `…_big_windows_and_live_updates_stay_quick`: its 3,000 ms
are below D-3425's 15 s). `webkit/bug_d2943_…` (`graph-ready` marked once) depends on AP-2751.
`test/graph_same_drawing.contract` is on small graphs and stays.

## Points for the owner

- **AP-2746** **Where a local graph's centre ends on screen.** Older criteria put it in the middle of the canvas; D-3426 says
  only that the camera fits the drawing. (a) Centre the whole drawing: it can be larger, but the centre note is off the
  middle. (b) Keep the centre note in the middle: familiar, but a lopsided drawing gets smaller. *Proposed: (a).*
  Affects FR-GRP-01 AC-19, 43, 71, 89, 98.
- **AP-2747** **The limits still to be fixed.** The plan's figures come from another graph set, so this file has **TBF** for:
  notes nearest their own cluster (AC-93), one-link notes nearest their hub and openness (AC-94), the index page (AC-95),
  crossings per graph (AC-96), gaps (AC-97). The prototype, run on this file's graphs, gives a first idea: K8, K8g and K56 have 100 % of notes nearest their own cluster
  and 100 % of one-link notes nearest their hub, gaps of at least 13 px (middle 27 px), openness 77 to 80 %, and 7 to 10
  crossings in K8; K8i is the weak one (AC-95), with over 100 dots on other notes' lines. (a) Measure the first working build on R281's graphs, propose each limit 10 %
  looser than measured, and you approve the table with pictures before the limits go into the tests; until then those tests
  hold only the parts with exact outcomes. (b) You set numbers now. *Proposed: (a).*
- **AP-2748** **How a dot's size follows its links.** D-3428 gives no formula. Which count: (a) all links in the vault (as
  D-975), so a note has the same size in every graph; (b) the links drawn, so size matches the picture. Range: 10 px with no
  link, growing with the square root, 18 px from 20 links on (today's smallest, largest and upper step); the centre stays
  16 px in local graphs. With that cap 20 and 200 links look the same; a larger cap makes big hubs stand out more.
  *Proposed: (a) with 10 to 18 px, compared with 10 to 26 px in the build's pictures.*
- **AP-2749** **How far small drawings are scaled up.** Without a cap, 15 notes on a wide window end up very far apart.
  (a) Fill the canvas less 24 px, no cap. (b) The same, with the mean link at most a fixed length, set from pictures.
  (c) No scaling. *Proposed: (b), one margin and one cap for every view (D-3430).*
- **AP-2750** **Changing a filter above 14 nodes.** The vault graph is laid out fresh (D-3366); a local graph up to 150 nodes
  keeps its places (D-3146, FR-GRP-02 AC-6). One layout suggests one rule. (a) Fresh everywhere: always the best picture, but
  notes move. (b) Keep places everywhere. (c) Leave the two rules. *Proposed: (a).* Up to 14 nothing changes.
- **AP-2751** **When the graph counts as ready, and the glide.** D-986 defines `graph-ready` as "at rest", which now has two
  moments. (a) `graph-ready` marks the quick picture and a new `graph-settled` the final one, after a glide of at most 300 ms
  (as D-2924's). (b) `graph-ready` marks the final picture and a new mark the quick one. *Proposed: (a).*
- **AP-2752** **Link opacity in a vault graph of 14 notes or fewer.** D-3428 says 0.2 for every vault link; D-3423 leaves
  graphs up to 14 as they are (0.5). (a) 0.5. (b) 0.2. *Proposed: (a), the same cut at 14 as everything else.*
- **AP-2753** **How long the app may stop answering while a graph is laid out.** D-3425 moves the layout to a worker but gives
  no number; drawing 1,000 nodes still takes the UI thread. (a) Fix it from the first measurement on K56 and approve it with
  AP-2747. (b) Set 100 ms now, with the risk that drawing alone breaks it. *Proposed: (a).*
