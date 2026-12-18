# Slice VG: the graph of the vault, and no titles on dots

Status: **approved by the owner** (2026-12-18: "Accept all"), AP-2700…AP-2709 → D-3355…D-3364; board decisions D-3350…D-3354 (BRD v1.497). Mac and phone; released together with AND-7 in one release from main after both merge (D-3376).
Board: `design/edit-note-page/GraphVault.dc.html` and `GraphVaultDark.dc.html` (A1, B1, B2, C1, C2, D1, D2).

**Why.** Owner, 2026-12-18: "Implement global graph on desktop and android" and "make changes to all graph views
to keep in sync - when nodes become dots hide their titles". FR-GRP-04 (global graph) was v1.x by D-35 (OQ-14).

## Decided on the board (owner, 2026-12-18), to record as D-3350…D-3354

| ID | Decision |
| --- | --- |
| D-3350 | The graph of the vault is built now, not in v1.x: amends D-35 (OQ-14) and §11; FR-GRP-04 moves to the current release |
| D-3351 | The phone is in scope: `Graph` on the Menu page after `Queries`, a full-screen page like the local graph's (board D1, D2) |
| D-3352 | No cap: the vault graph draws every object; a cap comes later only if speed needs it. D-912's limits of the local graph are unchanged |
| D-3353 | Unlinked objects and small groups get no special treatment in this slice: they sit where the force layout puts them (no islands view, no layout change) |
| D-3354 | No titles at rest on dots, in every graph view: once nodes are dots (above 14 drawn, D-2832) no title shows at rest; hover, keyboard focus, a click or a tap shows the node's and its neighbours' titles where they fit, with its links highlighted (R243, R244). Changes R243 |

## What the slice builds

1. **Core.** A new query `graph_vault` (crates/tegg-index `graph.rs`, core wrapper, Tauri command on desktop and
   Android): every object of the vault except templates (FR-TPL-07) and `.trash/`, every link pair as in the local
   graph (one edge per pair, D-902; tags as nodes with their objects, D-3140), the same `hidden_types`, type counts
   and vault-wide degree. No centre, no depth, no cap.
2. **Desktop route `graph`** with no object: header `Graph of the vault · <vault> · <n> objects`, the canvas, the
   `Filters` button (types All / None with counts, `Size nodes by links`), no depth control, no `Fit to` centre.
   Opened from a new sidebar entry `Graph` after `Queries` (Lucide `network`, no count, current while shown) and the
   command `Open graph of the vault` (no shortcut; ⇧⌘G stays the local graph).
3. **Preview** (click a dot): `Local graph` opens `graph/<path>` of that object, `Open` opens it (board B1).
4. **Phone page `graph`**: app bar Back and Filters (the Types sheet as on the local graph), subtitle
   `<n> objects · <m> links`; a tap highlights and opens the sheet with `Local graph` and `Open` (board D1, D2).
   `graph` leaves `PHONE_NOT_OFFERED` (D-3061) for the vault graph only.
5. **Labels (D-3354) in every view**: the full local view, the side panel, the phone's Graph tab and page, the
   type-page Graph display and the vault graph. In dot mode R243's walk only takes the labels of the node shown
   (hovered, focused, selected or tapped) and its neighbours; every other label stays hidden. Tile mode (≤ 14) is
   unchanged.
6. **Layout**: the centre-less layout of the type-page Graph display (`layoutAmong`) on the growing area of D-3143
   (1,500 px² per object above 150), first paint fits everything.

## Points for the owner (AP-2700…AP-2709)

| # | Point | Proposal |
| --- | --- | --- |
| AP-2700 | **The centre's title in a local graph with dots.** The board's rule "above 14 every node is a dot without a title" was drawn on the vault graph, which has no centre | The centre of a local graph keeps its title at rest; every other dot has none |
| AP-2701 | **Zooming in at rest.** Today a hidden label shows when zoom gives it room (R243 runs at every zoom) | No titles at rest at any zoom. With a node shown, its and its neighbours' titles that meet wait for zoom (board B1) |
| AP-2702 | **What keeps the titles shown.** | Hover or keyboard focus shows them while it lasts; a click (Mac) or tap (phone) keeps them until the selection is cleared (Esc, a click or tap on empty canvas), as R244's highlight does today |
| AP-2703 | **Speed.** No cap, and the 5,000-note reference vault has 5,000+ objects; GT measured 1,000 objects laid out in about 0.6 s | NFR-PERF-11 gains: the vault graph of the generated 1,000-object vault drawn in < 1.5 s p95 on the reference Mac (as D-3144); the 5,000-note vault is measured and reported, with no target yet. A loading state after 300 ms |
| AP-2704 | **What is in it.** | Every object of every type including Daily Notes, Images, PDFs and tag nodes (as the local graph); not templates, not `.trash/`. `Tags` in Filters hides the tag nodes |
| AP-2705 | **Its filters and size switch are remembered.** | Machine-local, one state for the vault graph on each device (FR-STO-07), apart from the local graph's. Starts with every type shown and size by links on |
| AP-2706 | **Live updates.** | A vault change updates the graph and keeps the places of the objects that stay (D-3149's rule for large graphs); a filter change lays out fresh above 150 |
| AP-2707 | **Tabs and history.** | One tab title `Graph of the vault`; the route is in history like any page; Back from a `Local graph` opened from it returns to it with its camera |
| AP-2708 | **Existing criteria and tests that change by D-3354.** R243's rule, FR-GRP-05 AC-10 and the label checks that count shown labels in dot mode (graph.md parts four to seven, graph-panel*.md, android-graph.md, views.md part seven) | They change as one decision, listed in the ACs with the trailer `AC-Test-Change: D-3354 hides titles on dots at rest; approved-by: owner`; any other kind of change goes back to the owner |
| AP-2709 | **Release.** | 0.20.0 (a feature: MINOR), Mac and APK together |

## Steps

Owner answers → BRD v1.497 (D-3350… and FR-GRP-04's text, §11) → ACs (`docs/acceptance/graph-vault.md`, plus the
D-3354 changes) → contract (`docs/contracts/v1-graph.md` §24) → red tests by `test-author` → build → QA review →
release. Builds and test runs wait until PR #237 is merged (gate lock, coordination note of 2026-12-18).
