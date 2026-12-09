# Plan: slice GR, the graph redesign and a Graph display on type-page views (FR-GRP-01…08, FR-QRY-07)

Status: **decided**. The owner accepted §7 on 2026-12-08 ("Accept all"): AP-2240…AP-2252 are D-2834…D-2846 (BRD v1.364). The owner drew the boards on 2026-12-08 ("I love it, apply to all graph designs") and asked on the same day to remove the graph's List view and its connection kinds, and to add a Graph display to views on type pages. Four points were answered the same day (§6, D-2830…D-2833). ACs, contract and tests are not written yet.

Designs (`design/edit-note-page/`, commit d4a8bc1d):
- `GraphRedesign` / `GraphRedesignDark`: A (Capacities, Tegg today, proposal), B (rules), C1…C3 (full view), D1 (panel).
- `Graph`, `GraphDetails`, `GraphPanel`, `GraphStates` (+ dark): redrawn with the redesign; no `Graph · List` switch, no `Connections` filter.
- `Views` / `ViewsDark`: the Graph display on a type page (board after H3), `New view` with Graph (board B), no Graph in a query block (G).
- `MobileGraph` / `MobileGraphDark` (page `Android · Graph`): the Android graph. **Not in this slice** (D-2830); planned as slice AND-5.

The slice follows on from slices G1, G2, G3, the v0.94 follow-up (`docs/acceptance/graph*.md`, `docs/contracts/v1-graph.md` §1…§18) and slices Q2, Q3, Q4 (`docs/acceptance/views.md`, `docs/contracts/v1-views.md`).

## 1. What changes for the user

### 1.1 The local graph looks different (board `GraphRedesign` B)
1. **Tiles while few, dots when many.** Up to 14 drawn nodes: 28 px icon tiles (rounded squares, type colour border, the type icon), the centre 38 px with an accent ring. Above 14 nodes: every node is a dot filled with its type colour, 10 px, the centre 16 px with a ring. The icon shows in the hover label and the preview. (D-2832)
2. **Size by links is on by default** (owner, 2026-12-08; amends D-908). Three steps by D-975's degree bands: tiles 28 / 32 / 36 px, dots 10 / 14 / 18 px; the centre doesn't grow.
3. **More room.** Long edges and stronger repulsion in d3-force; the centre stays pinned, the layout stays seeded and deterministic (D-913). Up to 14 nodes, depth 1 sits on a ring around the centre.
4. **Labels by priority, never overlapping.** Order: centre, selected and hovered with their neighbours, depth 1, then by degree. A label that would overlap a higher one is hidden; it shows on hover or at zoom ≥ 150 %. 11.5 px, depth 0–1 in `--text`, deeper in `--muted`, with a halo in the canvas colour; cut at 22 characters (depth 1) or 18 (deeper) with `…`. Replaces D-985's and D-912's label rules (no more "all labels up to 60, none above").
5. **Quiet edges.** 1 px; centre ↔ depth 1 at 50 % opacity, the rest at 22 %. Hover or selection draws that node's edges in the accent and dims everything else to 25 % (C2). Amends D-1167 (1.5 px `--muted`).
6. **Tags stay pills** (D-909); no arrowheads (D-902, kept by D-2833).
7. The full view fits on the first paint when the graph is larger than the canvas (D-985 unchanged); the panel keeps its 60-node cap and the full view its 150 cap and banner (D-912).

### 1.2 Removed from the local graph (owner, 2026-12-08)
1. **No List view.** The `Graph · List` switch goes from the full view and the panel, and so do the palette commands `Graph: Show as list` / `Graph: Show as graph` (D-918). Keyboard navigation and VoiceOver on the nodes stay (D-916) and are the accessible way through the graph.
2. **No connection kinds.** The `Connections` filter (`Links`, `Relations`, `Embeds`, `Tags`; D-901) goes from both views and from the panel's depth and filters popover. Every kind is walked and drawn, always. Tag nodes are still shown or hidden by the `Tags` **type** in the type list (FR-GRP-08). The preview's connection line (`Linked from … by relation …`, D-917) and VoiceOver still name the kinds in words.
3. **Presets hold types only.** A preset's kinds key in `.tegg/graph.yml` is no longer read; it stays in the file byte for byte and is kept when the preset is saved again (D-2831). New presets don't write it.

### 1.3 A Graph display on type-page views (board `Views`, after H3)
1. **Graph is a fourth display** on a type page's views: `List · Table · Wall · Graph` in the display switch, and in `New view` (board B: "Graph · type pages only"). It is stored as `view: graph` in the view's `views:` item (per usage, D-2174) or in the query file as its default.
2. **Nodes are the view's own results**, after its filters and the tag filter; **edges are the links between them**, every kind alike. Nothing outside the results is added, so `All books` shows how books refer to each other.
3. **The local graph's look and rules** (§1.1): tiles up to 14 nodes, dots above, labels by priority, size by links on. **No centre**: the layout spreads the results; a result with no link to another one sits at the edge. A line under the canvas: `12 books · 2 not linked to another · click to preview, double-click to open`.
4. Click previews, double-click opens, as in the local graph (FR-GRP-03, FR-LNK-12). Sort, Group and Columns don't apply and are hidden while Graph is the display; the usage keeps their values.
5. `All <plural>` offers Graph too; its display stays on this Mac (D-2178).
6. A **query block in a note** keeps List · Table · Wall (board G); so does `query/<name>` (AP-2246).

### 1.4 Android (not in this slice)
The `MobileGraph` boards become slice **AND-5** after the Android MVP slices, with the owner's answers of 2026-12-08 (D-2833): Graph as the fifth item of the bottom bar (Menu, Search, New, Graph, Today; with no note shown it opens the last note's graph), the panel's 60-node cap, a tap selects and shows the preview sheet, the sheet's `Open` opens (no double-tap), no List view, no connection kinds. Its ACs come with that slice.

## 2. File format

| File | Change |
|---|---|
| `.tegg/graph.yml` | A preset's kinds key is ignored on read and kept on write (D-2831); presets written by GR hold only the hidden types. An older Tegg reading a GR preset sees no kinds key and shows every kind, which is what GR draws. |
| `.tegg/queries/*.yml`, type file `views:` | `view` gains the value `graph` (AP-2245). An older Tegg reading `view: graph` falls back as for any unknown display (contract to check; v1-views §…). |
| `ui-state.json` (machine-local) | `graph.full` / `graph.panel` lose `view` (Graph / List) and the kinds; old keys are ignored. `sizeByLinks` defaults to on when absent. |

No vault file is rewritten by opening a vault (FR-SYN-06). No restore point is needed: nothing is rewritten in bulk.

## 3. Core

1. `graph_neighbourhood` keeps its signature for now; GR always passes every kind (D-2831). Whether the `kinds` argument goes from `tegg-index` is a contract choice (AP-2251).
2. **New query** `graph_among(paths, cap)` in `tegg-index` (AR-03): the edges between the given objects (all kinds, one per pair, D-902), their vault-wide degrees (D-975) and a truncated flag. The UI passes the view's results in the view's order. Same determinism and cancellation rules as `graph_neighbourhood` (§1.5–§1.6 of the graph contract). NFR-PERF-11's 300 ms p95 applies to a view of 150 results (AP-2249).

## 4. What stays

FR-GRP-01's depth 1–3, the type filter with All / None and counts (the legend, D-910), presets (types only), the full view's route and history (D-914), live updates (D-915), keyboard (D-916 without List), previews and hover (D-917, D-1164…), the caps and `Show all` (D-912), ⌘⇧G, the panel's `Open in full view`.

## 5. Requirements and decisions touched

| ID | Change |
|---|---|
| FR-GRP-02 | Reworded: a type filter with presets; no connection toggles. |
| FR-GRP-05 | Reworded: icon tiles up to 14 nodes, dots above with the icon in the hover label and preview; labels by priority. |
| FR-GRP-07 | On by default. |
| FR-QRY-07 | A type page's views can show as a graph. |
| D-901, D-973 | Superseded: no connection toggles. |
| D-904 | The walk follows every kind (visible types only). |
| D-906, D-907 | No Graph / List or kinds in the state; a preset holds types only, the old kinds key kept. |
| D-908 | Size by links on by default. |
| D-912, D-985 | Labels by priority and overlap, not by count. |
| D-916, D-918 | No List view and no `Show as list / graph` commands. |
| D-975 | Size steps for tiles and dots. |
| D-1167 | Edge 1 px, two opacities, accent on hover and selection. |
| D-2174, D-2178 (Q3 displays) | Graph is a fourth display, on type pages only, `All <plural>` included (its display kept on this Mac, D-2178). |

## 6. Decided on 2026-12-08 (owner)

- **D-2830** Scope: GR builds the desktop redesign, the removals and the Graph display on views; the Android graph is a later slice AND-5.
- **D-2831** Old presets: the kinds key in `.tegg/graph.yml` is kept byte for byte and ignored.
- **D-2832** Dots start above 14 drawn nodes, at any depth.
- **D-2833** No arrowheads (D-902 kept). For AND-5: a 60-node cap, Graph as the fifth bottom-bar item, open only with the sheet's `Open`.
- Also from the boards (owner, 2026-12-08): size by links on by default; every edge looks the same and there is no Connections filter; no List view; Graph is a display on type pages only.

## 7. Open points for the owner (recommendations in bold)

| AP | Question | Recommendation |
|---|---|---|
| AP-2240 | With dots, is the hover label enough to see an object's type, or should the type icon show in a dot at zoom ≥ 150 %? | **Hover label and preview only**, as drawn. |
| AP-2241 | Up to 14 nodes depth 1 sits on a ring. Above 14, is the layout purely force-directed? | **Yes**, force-directed with the centre pinned (C1). |
| AP-2242 | The panel (340 px): the same label rules, so depth-2 labels mostly show on hover? | **Yes**, as D1. |
| AP-2243 | A preset in `graph.yml` that hid some kinds (e.g. `Tags`): after GR those kinds show. Tell the user? | **No message**; the Tags type is still in the type filter. |
| AP-2244 | Graph display: how many results at most? | **As the full view**: 150 drawn (most connected first) with the banner and `Show all` up to 1,000 (D-912). |
| AP-2245 | File value of the display | **`view: graph`**, per usage or as the query's default (D-2174). |
| AP-2246 | A query block or `query/<name>` reading `view: graph` (set on a type page as the query's default) | **Shows as Table** and keeps the key; the block's switch offers no Graph. |
| AP-2247 | Graph display: which objects can be nodes? Tags are not results of a type page, so no tag pills; Daily notes only on the Daily Note type page. | **Only the results**, as drawn. |
| AP-2248 | Graph display: keyboard and the first focus | **Tab lands on the most connected result**; arrows, Return, ⌘Return, `+ − 0` as D-916; no `C` (no centre). |
| AP-2249 | Speed target for the Graph display | **NFR-PERF-11's 300 ms p95** for 150 results on the reference vault. |
| AP-2250 | Graph display: the zoom, size by links and the folded state | **Zoom resets** when the view opens; size by links follows the full view's setting; nothing new is stored. |
| AP-2251 | Remove the `kinds` argument from `graph_neighbourhood`, or keep it and always pass all? | **Remove it** (contract choice, recorded in the contract). |
| AP-2252 | Slice order | **GR-1** removals (List, kinds) and the redesign of both views; **GR-2** the Graph display on views. Each ships its real-app tests (D-382). |

## 8. Next steps

1. Owner answers §7 → D-2834… in the BRD (§3), FR-GRP-02, -05, -07 and FR-QRY-07 reworded.
2. ACs: `docs/acceptance/graph.md` part four (GR-1) and `docs/acceptance/views.md` part seven (GR-2), by the ac-author; existing List-view and kinds ACs retired with `AC-Test-Change` trailers.
3. Contract: `docs/contracts/v1-graph.md` §19 and `docs/contracts/v1-views.md` part six.
4. Red tests (test-author), build, `./verify merge`, QA review.
