# Acceptance Criteria: graph dots take room for their mark only (slice GS)

See [README](README.md) for conventions. Slice **GS** (plan `docs/archive/plans/gs-graph-spread-dots-plan.md`). Since slice VG a
dot shows no name at rest except the centre's (D-3354, D-3355); this slice stops the layout keeping room for those hidden
names, so narrow canvases fill again, and keeps a name that does show inside the canvas.

**Status: approved by the owner's decisions D-3401…D-3406, 2026-12-18** (BRD v1.499; AP-2717…AP-2719: "accept all
recommendations").

**Scope.** FR-GRP-01 (the layout's footprints in dot mode, the fill checks), FR-GRP-05 (a shown name at the canvas's
edge), in every graph view that uses the local layout (`graph/layout.ts`: the full local view, the side panel, the phone's
Graph tab and page, the vault graph) and, for the edge rule, every view that draws labels with `GraphCanvas` (the
type-page Graph display included). **Out of scope:** tile mode (≤ 14 drawn nodes, rings), the centre's footprint, R257's
Caps and Aspect rows (D-3403), `room.footprint(n)` itself, large graphs' `marksOnly` rule (slice GT).

**Risk tier.** T3 (what is shown, where). No file is read or written differently.

**Test layers** as in [graph.md](graph.md): L1 Vitest on the fixture's results with the real d3-force, L2 property tests,
L5 Playwright on WebKit with the fake core, L5p the phone frame.

## Reference

### R276. Footprints of dots and names at the edge (FR-GRP-01, FR-GRP-05; D-3401, D-3403, D-3404; amends graph.md R254's rows Label room and Fill, R257's term footprint and its row Fill)

| Rule | What a test checks |
| --- | --- |
| Footprint in dot mode | Above 14 drawn nodes (dot mode, D-2832) a node other than the centre has a footprint for spacing of its **mark box alone**: the layout's room clamp, the hub ring's caps (R258), the fill step and the first camera's fit (`fitBoxes`) use it. In tile mode, and for the centre in either mode, the footprint is mark box joined with label box (R254, unchanged). `room.footprint(n)` still returns the label's room (FR-GRP-01 AC-85 (1)); the layout drops it (`lw` = `lbelow` = 0), as it already does for a `marksOnly` graph |
| Fill (D-3378 reversed) | R254's and R257's Fill rows count every `[data-node-mark]` box and every **shown** `[data-graph-label]` box; a hidden label's box does not count (WebKit `fillOnScreen` has no `laid` mode) |
| Tall canvases (D-3403) | R257's capped room binds as approved: a dot graph that fits it is not stretched past it. The fallback runs only when a label loses its room or a mark has no place in the capped room; a dot without label room never calls it (D-2949) |
| Name inside the canvas (D-3404) | After R243's pass places a shown label, a box that would leave the canvas is moved: sideways so that it lies at least 4 px inside the canvas's left and right edges (a label wider than the canvas less 8 px is centred on it), and, when its bottom would pass the canvas's bottom less 4 px, drawn above its mark instead (its box's bottom 4 px above the mark's top, `LABEL.gap`). R243's overlap check uses the moved boxes. A label inside the canvas is not moved (± 0.5 px). The move is on screen, made by R243's pass (after a zoom, a hover, a focus, a selection or a new result; a pan keeps the plan, as §22.4, so a moved label may stand off the edge after a pan until the next pass); it changes no position, camera or stored state |

## Criteria

### FR-GRP-01 Dots spread to the canvas (adds to AC-1…AC-89)

- **AC-90** **Dots take room for their mark only (R276; D-3401; T3).**
  1. L1: for Plán at depths 2 and 3, Uzel 01-a at depths 1 and 2, Třicítka at depth 1 and Rozcestník at depths 1 and 2,
     in the full view (900 × 640), the panel (canvases 212 × 600, 260 × 600 and 452 × 600, the panel's forces) and the
     phone (360 × 800 and 412 × 915): every node other than the centre lies with its **mark box** inside the room
     (± 0.5 px; below a 260 px canvas only top and bottom), and the centre's mark and label box inside the room.
  2. L1, same graphs and canvases, R257's Fill row on the union of the mark boxes and the centre's label box: without
     the fallback it covers at least 80 % of the capped room's width and of its height and lies inside it (± 0.5 px);
     with the fallback (the capped room can't take every mark: Rozcestník at depth 2, and Plán at depths 2 and 3 on the
     phone) part five's measure, at least 80 % of the canvas's width and height, inside the room. At 212 px only the
     height binds.
  3. L1: in every case of (1) the union's width is at least the width the same graph has when every footprint carries
     its label (the rule before GS): the spread never narrows the drawing.
  4. L2: for random results of 15…60 nodes with titles of 1…40 characters on canvases 260…900 × 600…915, (1) and (2) hold.
  5. L5, the side panel at 288 px and the phone at 360 × 800: at the first paint of Uzel 01-a at depth 1 and Rozcestník
     at depth 1, `fillOnScreen` (shown boxes only) is at least 80 % of the capped room both ways.
  *(L1 with the real d3-force; L2; L5, L5p)* Test: `fr_grp_01_ac90_dots_take_room_for_their_mark_only`

### FR-GRP-05 A shown name stays inside the canvas (adds to AC-1…AC-20)

- **AC-21** **Names at the edge move inside (R276; D-3404; T3).**
  1. L1: a pure helper (`labels.ts` `labelShift`, v1-graph.md §26.3) given a label box, its mark box and the canvas returns the
     sideways shift and whether the label goes above the mark: inside → no shift, not above; 30 px past the left edge →
     shift +34; 30 px past the right → −34; wider than the canvas less 8 px → centred; bottom past the canvas's bottom
     less 4 px → above, its bottom 4 px above the mark's top.
  2. L5, the side panel at 288 px, Rozcestník at depth 1 (41 dots), click mode: hovering, in turn, the leftmost and the
     rightmost dot, then, after a pan of the empty canvas puts the lowest mark 12 px above the canvas's bottom (the drawing
     sits mid-height in the capped room, D-3403), the lowest dot: the hovered dot's `[data-graph-label]` is shown, it was
     moved (`g[data-label-shift]` has a transform), and its text box lies at least 4 px inside the canvas on the left,
     right and bottom (± 0.5 px); the lowest one's label lies above its mark (D-3406).
     After the pointer leaves, the label is hidden and nothing else moved (mark positions ± 0.5 px).
  3. L5, the full view at 1,440 × 980, Plán at depth 1 (tiles): every label's box equals its box before GS (no shown
     label is moved when it fits; ± 0.5 px).
  4. L5p, the phone at 360 × 800, Rozcestník at depth 1: a tap on the rightmost dot shows its label, moved, inside the
     canvas with the same 4 px.
  *(L1; L5, L5p)* Test: `fr_grp_05_ac21_shown_names_stay_inside_the_canvas`

## Existing criteria and tests GS changes (D-3402)

Every row is changed with the trailer `AC-Test-Change: D-3401 graph dots take room for their mark only; approved-by:
owner`. The rule: wherever a test builds the layout's footprint of a node in dot mode other than the centre, it uses the
mark box alone (R276); where it measures fill, it counts the shown labels only.

| Criterion | Test | Change |
| --- | --- | --- |
| graph.md FR-GRP-01 AC-69 | `app/test/graph_gp_model.ac.test.ts`, `app/webkit/graph_gp_layout.ac.test.ts` | L1: dot footprints from their marks, shown labels from R270's candidates at rest (the centre's); WebKit: `fillOnScreen` without `laid` |
| graph.md FR-GRP-01 AC-71 | `app/test/graph_gp_model.ac.test.ts` | rule 3 (footprints inside the room) with R276's footprints |
| graph.md FR-GRP-01 AC-72 | `app/test/graph_gp_model.ac.test.ts` | the 480 px fill with R276's footprints |
| graph.md FR-GRP-01 AC-75 | `app/test/graph_gl_model.ac.test.ts`, `app/webkit/graph_gl_layout.ac.test.ts` | (3), (6) and the Fill measure with R276's footprints; WebKit without `laid` |
| graph.md FR-GRP-01 AC-77 | `app/test/graph_gl_model.ac.test.ts` | the hub ring's `capX'`, `capY'` from the hubs' mark boxes |
| graph.md FR-GRP-01 AC-78 (2) | `app/test/graph_gl_model.ac.test.ts` and `layout-0131.json` | Rozcestník d1's 0.13.1 positions recorded again under R276 (forces unchanged: (1) as before) |
| graph.md FR-GRP-01 AC-85 (2) | `app/test/graph_gl_tags.ac.test.ts` | a tag dot other than the centre carries no label in its layout footprint; (1) unchanged |
