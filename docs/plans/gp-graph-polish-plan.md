# Plan: slice GP, graph polish on the desktop (FR-GRP-01, -02, -03, -05, -06; Android FR-GRP-02)

Status: **decided** (owner, 2026-12-10, after 0.13.0). D-2911…D-2916, BRD v1.388. ACs, contract and tests are not
written yet.

The owner's feedback on 0.13.0's graph (2026-12-10), with the board `GraphPanel` A, C as reference:

> - the header of the right panel does not allow to change depth with one click (see designs)
> - the actual spread of the nodes does not allow to read the captions. there is plenty of room for nodes to be far
>   from each other
> - completely remove saving presets - just keep the latest setup
> - on full screen view do not display preview of the nodes in the right panel - keep it the same as in the right
>   panel on the object (modal on mouse over)

Four questions were answered the same day: presets go from the phone too; the panel and the full view each keep their
own latest setup; `.tegg/graph.yml` is left alone and ignored; the full view's canvas takes the preview column's
width.

## 1. What changes for the user

### 1.1 Depth in one click in the panel (D-2911; board `GraphPanel` A, "Depth in one click", owner 2026-12-08)
1. The panel's toolbar reads `− Depth n +` and steps the depth down or up at once, no popover. At depth 1 the `−`, at
   depth 3 the `+` is greyed and inert. The `+` / `−` keys on the canvas stay zoom (D-916).
2. Beside it a filter button (funnel icon) shows the number of hidden types as a count pill when it isn't 0, and opens
   the filters popover: the type list with All / None and `Size nodes by links`. The popover no longer holds Depth or
   a preset.
3. Recenter and `Open full view` (⌘⇧G) stay top right.
4. The panel's `Graph: Depth n` palette commands stay.

### 1.2 Room for the captions (D-2912)
1. The layout uses the canvas it is drawn in: the force layout spreads the nodes until the drawing fills most of the
   canvas in both directions (target: its bounding box covers at least 80 % of the canvas width and height whenever
   the nodes need that room), instead of a tight cluster in the middle.
2. Each node's spacing counts its label (the label's box below the mark, cut as today), so labels have room and are
   not hidden for overlapping where space allows. The priority rule for labels (centre, selected, hovered and their
   neighbours, depth 1, then by links) still decides when the canvas is genuinely too small.
3. Target at the first paint (100 %, the reference fixtures): in the full view every label shows up to 30 drawn nodes;
   in the panel at its default 288 px width every depth-1 label shows.
4. Still seeded and stable (D-913); the centre stays pinned; the ring up to 14 nodes stays (§19.4.3), with its radius
   grown to the canvas.

### 1.3 No presets (D-2913, D-2914)
1. The preset control, its menu (`Save as new preset…`, `Update`, `Rename…`, `Delete`, `Revert`), the `· modified`
   mark and the palette commands for presets go from the full view, the panel and the phone's filters sheet.
2. Each graph keeps its **latest setup** on this Mac (FR-STO-07): depth, hidden types and `Size nodes by links`,
   separately for the panel and the full view (as today), and for the phone's graph page. It survives restarts.
3. `.tegg/graph.yml` is no longer read or written. An existing file stays byte for byte (round-trip safety, no
   surprise writes). The commands `graph_presets_get` / `graph_presets_apply` and their watcher event go.
4. Amends D-906 (state per view stays; presets in `.tegg/graph.yml` go), D-907, D-2831 and D-3024; FR-GRP-02 is
   reworded.

### 1.4 The preview in the full view (D-2915)
1. The full view has no preview column. A node's preview opens as the same popover as in the panel and on links
   (FR-LNK-08), beside the node, per the Object preview setting (FR-LNK-12): hover mode after the delay (1,000 ms by
   default), click mode on a click. Esc or a click outside closes it.
2. The canvas takes the column's width (the filter column on the left stays). The narrow layout's preview overlay goes
   too.
3. Selection, neighbour highlight, double-click to open and `Open` inside the preview stay as in the panel (FR-GRP-03,
   FR-GRP-06).

## 2. Slice (D-2916)

One slice **GP**, desktop first, with the phone's preset removal in the same slice (shared code: `GraphFilters`,
`presets.ts`, the IPC commands):
1. ACs: `docs/acceptance/graph.md` part five; the preset criteria of parts two, four, `graph-panel-g3.md` and
   `android-graph.md` are retired by name, with D-2913 as the reason.
2. Contract: `docs/contracts/v1-graph.md` §20.
3. Red tests first (D-61); existing AC tests that test presets are deleted or changed with `AC-Test-Change` trailers
   citing D-2913 (approved by the owner's decision).
4. Build, QA review, `./verify merge`, then a release.

## 3. Decisions (owner, 2026-12-10)

| ID | Decision |
|---|---|
| D-2911 | Depth in one click in the panel: `− Depth n +` in the toolbar, and a filter button with the hidden-types count opening a types-only popover |
| D-2912 | The layout fills the canvas and spaces nodes by their label boxes; first-paint label targets of §1.2 |
| D-2913 | No graph presets on the Mac or the phone; `.tegg/graph.yml` is neither read nor written and stays byte for byte |
| D-2914 | Each graph keeps its latest setup on this Mac, separately for the panel, the full view and the phone |
| D-2915 | The full view's preview is the popover beside the node, per the Object preview setting; no preview column; the canvas takes its width |
| D-2916 | Slice GP: one slice for the four points, the phone's preset removal included |
