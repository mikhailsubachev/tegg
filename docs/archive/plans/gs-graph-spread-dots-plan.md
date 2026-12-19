# Slice GS: graph dots take room for their mark only

Status: **approved by the owner** (2026-12-18: "accept all recommendations"), AP-2717…AP-2719 → D-3401…D-3404 (BRD v1.499); test corrections D-3405. ACs `docs/acceptance/graph-spread.md`, contract `docs/contracts/v1-graph.md` §26. Built; released in 0.20.0 with VG and AND-7.
Follows D-3378 (`docs/plans/open-items.md` item 12). Mac and phone (one shared layout, `app/ui/src/graph/layout.ts`).

**Why.** Since slice VG a dot shows no name at rest, except the centre's (D-3354, D-3355). The layout still keeps
every name's room (R254's footprint: mark box joined with label box), so the dots sit far from the sides: in the
288 px panel and on the phone they cover 63–77 % of the width. VG relaxed the fill checks to count that laid-out
room (D-3378, `fillOnScreen(…, laid)`); this slice spreads the dots instead and puts the checks back.

## What the slice builds

1. **Layout** (`layout.ts`): in dot mode (more than 14 drawn nodes, D-2832) a node other than the centre takes room
   for its mark alone: `lw` and `lbelow` are 0 in the layout's footprint map (the room clamp, the hub ring's caps,
   the fill step) and in `fitBoxes` (the first camera), as large graphs already do (slice GT, `marksOnly`). Tile mode
   (≤ 14 nodes, rings) and the centre are unchanged. `room.footprint(n)` itself is unchanged (FR-GRP-01 AC-85 (1)).
2. **Names at the edge** (`GraphCanvas.tsx`, R243's pass, AP-2718): a name shown on hover, focus, selection or tap
   whose box would leave the canvas is moved inside it.
3. **Checks**: R257's fill checks count only what is shown again (`fillOnScreen` loses `laid`; D-3378 reversed in
   FR-GRP-01 AC-69 and AC-75's on-screen tests).

## What a probe of the change measured (L1 layout, union of marks and the centre's name)

| Canvas | Width now | Width with GS | Height now | Height with GS |
| --- | --- | --- | --- | --- |
| Full view 900 × 640 (7 graphs) | 0.79–0.89 | 0.92–0.95 | 0.89 | 0.93 |
| Panel 480 (canvas 452 × 600) | 0.64–0.83 | 0.95 | 0.91–0.93 | 0.96 |
| Panel 288 (canvas 260 × 600) | 0.38–0.76 | 0.91 | 0.90–0.93 | **0.55** (0.96 for Rozcestník d2) |
| Phone 360 × 800 | 0.49–0.78 | 0.87 | 0.88–0.91 | **0.55** for 4 of 7 graphs |
| Phone 412 × 915 | 0.55–0.81 | 0.88 | 0.53–0.93 | **0.56** for 5 of 7 graphs |

The width fills. The height falls on tall canvases because the drawing now fits R257's capped room (longer side at
most 1.4 × the shorter, D-2949) without the fallback: until now the names did not fit it, so the fallback stretched
the drawing over the whole height. See AP-2717 (b).

## Points for the owner (AP-2717…AP-2719)

| ID | Question | Recommendation |
| --- | --- | --- |
| AP-2717 | **(a) R254's footprint rule for dots.** R254's Label room row says every node's footprint for spacing is its mark joined with its label, shown or not. Change it to: in tile mode, and for the centre, mark and label; for a dot other than the centre, its mark only. R257's Fill row counts marks and shown labels (D-3378 reversed). The tests that build R254's footprints change with it, under `AC-Test-Change: GS dots take room for their mark only; approved-by: owner`: FR-GRP-01 AC-69, AC-71 (L1 footprints inside the room), AC-72 (the 480 px fill), AC-75 (R257 measured on mark footprints for dots), AC-77 (the hub ring's caps from the hubs' mark footprints), AC-78 (2) (Rozcestník d1's recorded 0.13.1 positions are recorded again: the forces are unchanged, the room clamp now uses the marks), AC-85 (2) (tag dots' labels no longer in their footprints; (1) unchanged), and on WebKit AC-69 and AC-75 drop `laid`. **(b) Tall canvases (found by the probe).** With mark-only room the drawing fits the 1.4 capped room, so on the 288 px panel and the phone a dot graph fills about 91 % of the width but only about 55 % of the height, centred (now ≈ 70 % × 92 %). Either keep R257 as approved (the capped room binds, as D-2944 and D-2949 chose against stretched drawings), or let dot mode use the whole room (no aspect cap), which also rewrites R257's Caps row and AC-74…AC-76 | (a) accept; (b) keep R257 as approved |
| AP-2718 | **A shown name near the canvas edge.** With no room kept, a hovered or selected dot's name (up to about 140 px wide) can run past the canvas side, or below its bottom. (a) Move it inside: shift it sideways so it stays inside the canvas (4 px in), and if it would cross the bottom, draw it above the mark; R243's overlap pass uses the moved box. (b) Let it run past the edge, cut by the canvas, as large graphs do now | (a), in every graph view (it also fixes large graphs' names at the edge) |
| AP-2719 | **Release.** Slice VG has no release of its own: it joins the next MINOR after AND-7 (D-3376), and no release has had names hidden on dots. (a) GS joins that same release; (b) a PATCH of its own | (a): the problem never shipped, so no fix release is needed |

## After approval

1. Record D-3401… in the BRD (§3, a change-log row), amend `docs/acceptance/graph.md` R254 (Label room, Fill) and
   R257 (Fill), FR-GRP-01 AC-69, AC-71, AC-75, AC-85, and `docs/contracts/v1-graph.md` §20.4 / §21.4 (footprints in
   dot mode, the edge rule); mark D-3378 as reversed by the new decision.
2. Red tests by `test-author`: the amended L1 tests, a new L1/L2 check that dots other than the centre lie inside the
   room by their marks and fill ≥ 80 % of the capped room, a WebKit check of AP-2718's edge rule (a hovered dot at
   the left, right and bottom edge in the 288 px panel), `fillOnScreen` without `laid`.
3. Build: `layout.ts` (foot map, `fitBoxes`), `GraphCanvas.tsx` (the edge shift in R243's layout effect).
4. `./verify push`, QA review, `./verify merge`. No L6 run without the owner's OK.
5. Close open-items.md item 12.
