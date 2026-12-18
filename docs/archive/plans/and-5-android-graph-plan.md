# Plan: slice AND-5, the local graph on Android (FR-GRP-01…08, FR-UX-04)

Status: **decided**. The owner accepted §8 on 2026-12-09 ("yes"): AP-2400…AP-2414 are D-3000…D-3014 (BRD v1.380). ACs, contract and tests are not written yet.

The Android MVP plan left the graph out (`docs/plans/android-mvp-plan.md` §8). The owner drew the Android graph on 2026-12-08 (boards `MobileGraph` / `MobileGraphDark`, page `Android · Graph`, G1…G5) and decided it is a later slice after GR (D-2830), with the points of D-2833. This plan starts from slice GR's branch (`claude/graph-redesign-android-628b88`, the desktop redesign, D-2830…D-2904) so that it reuses GR's graph modules; `main` is merged into this branch once GR is merged.

Inputs:
- Boards `design/edit-note-page/MobileGraph.dc.html` (+ dark): G1 Graph in the bottom bar, G2 depth 1 (10 objects, tiles), G3 depth 2 (46 objects, dots), G4 a tap selects and shows the preview sheet, G5 the depth and filters sheet.
- Owner decisions already taken: **D-2830** (AND-5 after GR), **D-2833** (60-node cap on the phone; Graph is the fifth bottom-bar item, Menu, Search, New, Graph, Today; with no note shown it opens the last note's graph; a tap selects and shows the preview sheet, only the sheet's `Open` opens; no double-tap; no arrowheads), **D-2832** and GR's look (tiles up to 14, dots above, labels by priority, quiet edges), no List view and no connection kinds (GR plan §1.2), **D-2891** (until AND-5 the phone shows a `view: graph` tab as a Table).
- The Android slices AND-1…AND-4: `docs/acceptance/android-*.md`, `docs/contracts/android-*.md`, test layers XC, APK, LA and L5p (`docs/test-strategy.md`).

Numbering: AND-5's open points are **AP-2400…**, its decisions **D-3000…**, its BRD versions from **v1.380**. The highest numbers on any branch today are AP-2302, D-2904 and v1.373 (slice GR); the gap keeps desktop work clear, as the earlier Android slices did (D-2000, D-2400, D-2500, D-2700).

## 1. What changes for the user

### 1.1 Graph in the bottom bar (G1; D-2833)
1. The bottom bar gets a fifth item, **Graph**, between `New` and `Today`: `Menu`, `Search`, `New`, `Graph`, `Today`. Each item keeps its icon and visible label (FR-UX-04: whole labels at 360 px, in at most two lines).
2. On a note (any object with a file: a note, a tag, a daily note with a file, an image or PDF object), Graph opens **that note's graph** full screen.
3. Anywhere else (a type page, a query, search, the Inbox, a virtual day), it opens **the last note's graph**: the last object opened on this phone in this vault (AP-2402 covers "never opened").
4. While the graph is shown, `Graph` is the current item (`aria-current="page"`), as `Search` and `Today` are on their routes.

### 1.2 The graph page (G2, G3)
1. Route `graph/<path>`, today in `PHONE_NOT_OFFERED`, becomes a phone route. The app bar shows `Back`, the heading `Graph` and a second line `<centre title> · <n> objects` (`· <k> hidden` when the type filter hides some, G5).
2. Under the app bar: the depth control `1 2 3` and a `Filters` button (G2). No `Graph · List` switch (no List view) and no Connections filter (no connection kinds).
3. The canvas fills the rest above the bottom bar, drawn by GR's rules: icon tiles up to 14 drawn nodes, dots above with the centre bigger and ringed, labels by priority with a halo and never overlapping, quiet edges, tag pills, size by links on (D-2832…D-2857). The same seeded layout gives the same picture as the Mac for the same vault and settings, scaled to the phone.
4. **At most 60 nodes** (D-2833). What happens above 60 is AP-2405.
5. **Touch:** one finger drags to pan; two fingers pinch to zoom around their midpoint; zoom buttons `+`, `−` and `Fit` sit at the canvas's bottom right for one-handed use (G2), as on the full-screen mindmap (AND-2). Labels hidden by overlap show at zoom ≥ 150 %, as on the Mac.
6. Live updates (D-915): a note changed or synced in while the graph is open redraws it.

### 1.3 Tap a node (G4; D-2833)
1. A tap on a node **selects** it: its edges in the accent, the rest dimmed to 25 % (as a hover or a selection on the Mac), and a **preview sheet** rises from the bottom: the type icon and title, the connection line (`Idea · 6 connections · links to Učení z chyb`), the start of the note, and two buttons, `Center graph here` and `Open`.
2. **Only `Open` opens** the object (D-2833); there is no double-tap.
3. `Center graph here` makes that node the centre (a new history entry; Back returns to the previous centre, as D-914).
4. A tap on the empty canvas clears the selection and closes the sheet; a tap on another node moves the selection and the sheet to it; Back closes the sheet first.

### 1.4 Depth and filters (G5)
One sheet: depth `1 2 3`, the preset, the types with their counts and All / None (no connection kinds: every link counts the same). Changes apply live behind the sheet. Whether presets can be saved on the phone is AP-2408.

### 1.5 A Graph display on type-page views (AP-2401)
Until AND-5 the phone shows a `view: graph` tab as a Table (D-2891). The recommendation is that AND-5 shows it as **the Graph display**, read-only like every phone view (D-2006): the view's results as nodes, the links between them as edges (D-2841), no centre; a tap selects and shows the same preview sheet with `Open` only.

## 2. What is reused from GR and the Android slices

| Piece | Where | On the phone |
|---|---|---|
| `graph_neighbourhood` (no kinds, D-2845), the 150 cap rule (D-978) | `tegg-index` | Registered on Android (moves out of `ANDROID_EXCLUDED` group O, android-shell RA2); called with `cap: 60` |
| `graph_among` (D-2845) | `tegg-index` | Registered on Android only if AP-2401 is yes (it is group O today, BP-11 of D-2898) |
| `graph_presets_get` | `tegg-core::graph_presets` | Registered (read); `graph_presets_apply` stays out unless AP-2408 says otherwise |
| `marks.ts`, `labels.ts`, `layout.ts`, `layoutAmong.ts`, `graphModel.ts` | `app/ui/src/graph/` | Pure modules, reused as they are (L1 tests already cover them) |
| `GraphCanvas.tsx` | `app/ui/src/graph/` | Reused for drawing; its input (`canvasInput.ts`: wheel, WebKit `gesture*` pinch, hover) is desktop-only, so the phone adds a **touch input module** with pointer events (Chromium WebView): pan, pinch, tap, with the hit rule of AP-2406 |
| `hover.ts`, `keyboard.ts` | `app/ui/src/graph/` | Hover is not used (no hover on a phone). The keyboard model gives the node order for TalkBack (AP-2410) |
| `GraphFilters.tsx`, `PresetControl.tsx`, `presets.ts` | `app/ui/src/graph/` | The type list, counts and All / None move into a phone sheet (G5); the preset menu read-only or full, per AP-2408 |
| Phone frame, sheets, Back | `app/ui/src/phone/` (AND-2) | `PhoneFrame` gains the fifth item; the depth and filters sheet is an AND-2 sheet; the preview sheet is new (AP-2407) |
| Zoom rules and controls | `app/ui/src/mindmap/zoom.ts`, `MapViewport.tsx` (AND-2) | The pattern for `+`, `−`, `Fit` and pinch; the graph keeps its own zoom limits (G1, AP-842) |
| Read view renderer | AND-2 | Draws the note's start inside the preview sheet |

Nothing new in the core except registering commands on Android: no file format change, no new vault file, no restore point. Opening the graph writes nothing to the vault (FR-SYN-06); its state goes to the phone's machine-local `ui-state.json` (FR-STO-07).

## 3. Requirements and decisions touched

| ID | Change |
|---|---|
| FR-GRP-01…08 | Gain phone ACs (a new `docs/acceptance/android-graph.md`) |
| FR-UX-04 (phone layout, android-phone.md) | Bottom bar of five items; existing ACs that say four (`Menu`, `Search`, `New`, `Today`) change with `AC-Test-Change` trailers |
| android-mvp-plan §8 | The graph (full view) leaves "Not in this version"; the right panel, Related, Backlinks panel and object previews stay out, except the graph's own preview sheet |
| android-shell RA2 group O | `graph_neighbourhood`, `graph_presets_get` (and `graph_among`, `graph_presets_apply` per AP-2401, AP-2408) move to the Android command set |
| android-phone RA9 | `graph/<path>` leaves `PHONE_NOT_OFFERED`; `graph` (no path) stays out |
| D-2891 | Ends when AP-2401 is yes |
| D-912 | The phone cap is 60 (D-2833); its behaviour above 60 per AP-2405 |

## 4. File format

None. `.tegg/graph.yml` is read as on the Mac (D-2831: the old kinds key ignored and kept); it is written only if AP-2408 allows saving presets on the phone, by the same writer as the Mac. `view: graph` is read as on the Mac.

## 5. Testing (layers as AND-2…AND-4)

- **L1** for the new pure parts: the touch input (pan, pinch, tap hit), the last-note rule, the phone cap call.
- **L5p** (Chromium, phone viewport, injected insets) for the graph page, the bottom bar, the sheets, tap and pinch with synthetic pointer events, the 60 cap, light and dark, the pseudo-locale.
- **XC / APK** for the Android command set (graph commands registered, the rest of group O still refused).
- **LA** on the emulator: open a note's graph from the bottom bar, pinch and pan with `adb` gestures, tap a node, `Open`, Back; `uiautomator dump` for the five bottom-bar items and the TalkBack names (AP-2410).
- **Owner checks** (`qa/manual/and-5.md`): on the owner's phone, pinch and pan feel, one-handed zoom buttons, TalkBack through a graph.
- Fixtures: the graph fixture `tests/fixtures/vaults/graph/` and GR's overlay `views-graph/`; no new vault unless the ACs need a 60+ neighbourhood (the generated vault is used for speed).
- Speed: report-only on the emulator, as NFR-PERF-05 AC-6 (D-2010, AP-2411).

## 6. Design boards

The `Mobile`, `Mobile2` and `MobileSync` boards (+ dark) draw a four-item bottom bar. With D-2833 every Android board should show five items (AP-2403).

## 7. Slice order (AP-2412)

- **AND-5a**: the bottom bar with Graph, the graph page (depth, filters sheet, 60 cap, touch, zoom buttons), the tap and the preview sheet, TalkBack.
- **AND-5b**: the Graph display on type-page views (if AP-2401 is yes).

Each follows the usual order: ACs (ac-author), owner approval, contract, red tests (test-author), build, `./verify push`, QA review (qa-reviewer), and ships its real-app (LA) tests (D-382).

## 8. Open points for the owner (recommendations in bold)

| AP | Question | Recommendation |
|---|---|---|
| AP-2400 | Scope: the local graph full screen only, no graph in a right panel or a note-page tab? | **Yes**: the phone has no right panel (plan §8); the bottom bar's Graph is the way in. |
| AP-2401 | Does the Graph display on type-page views (GR-2) come to the phone, replacing D-2891's Table? | **Yes, as AND-5b**: read-only like all phone views (D-2006), the same tap and preview sheet, `Open` only. It reuses `graph_among` and `layoutAmong.ts`. |
| AP-2402 | Graph with no note shown and no last note (a fresh install, a new vault, the last note trashed) | **The item stays enabled** and opens an empty graph page: `Open a note to see its graph.` with a `Search` button. No greyed-out item. |
| AP-2403 | The bottom bar's change on the boards | **I redraw the bottom bar on every Android board** (`Mobile`, `Mobile2`, `MobileSync`, light and dark) to five items, in one design commit for you to look at; the earlier slices' ACs that count four items change with `AC-Test-Change` trailers. |
| AP-2404 | Graph in the bottom bar while the graph is already shown | **Nothing happens** (it is the current item); `Fit` is the way to reset the view. |
| AP-2405 | Above 60 nodes: draw the 60 most connected (the full view's rule, D-978, with a banner), or draw nothing and offer a lower depth (the Mac panel's rule)? | **Draw the 60 most connected** (centre and depth 1 always kept, D-978) with a banner `Showing 60 of <n> · most connected first` and a `Filters` button. **No `Show all`** on the phone. |
| AP-2406 | Tap targets: dots are 10–18 px, below Android's 48 dp. How is a tap matched to a node? | **The nearest node within 24 px** of the tap (a 48 px target) wins; a tap with no node that near is a tap on the canvas. |
| AP-2407 | The preview sheet: object previews are out of the phone MVP (plan §8). What does the graph's sheet show, and is it modal? | **A non-modal sheet** up to 45 % of the screen, the graph still visible and tappable above it: icon and title, the connection line (as D-917), the note's start drawn by the read view (scrolls inside the sheet), `Center graph here` and `Open`. No drag to full height. |
| AP-2408 | Presets on the phone: choose only, or also save and delete (a write to `.tegg/graph.yml`)? | **Choose only**, as views are read-only on the phone (D-2006); a changed filter shows `Default · modified` and lives in the phone's `ui-state.json`. |
| AP-2409 | Gestures: does a drag on a node move it, and does a double-tap zoom? | **No to both**: a drag anywhere pans, a double-tap does nothing (D-2833 has no double-tap; a zoom on double-tap would be confused with opening). Pinch and the buttons zoom. |
| AP-2410 | TalkBack | **Every node is a focusable element** named `<title>, <type>, <n> connections` (depth in words), in the order centre, depth 1 by priority, then by degree; TalkBack's double-tap selects (the sheet opens and takes focus); the zoom buttons and the depth control have names. Checked by `uiautomator dump` at LA and by the owner on the phone. |
| AP-2411 | Speed on the phone | **Report-only on the emulator** (as NFR-PERF-05 AC-6, D-2010) with a defect bound: the graph of a 60-node neighbourhood drawn within 1,500 ms p95 on the 5,000-note vault. |
| AP-2412 | Slice order | **AND-5a** the graph page, bottom bar, tap and sheet, TalkBack; **AND-5b** the Graph display on views. |
| AP-2413 | Graph state on the phone: depth, hidden types and size by links | **Kept per vault in the phone's `ui-state.json`** under the full view's keys (`graph.full`), as the Mac keeps them on that Mac; the camera is not kept (each open fits). |
| AP-2414 | Back after `Open`: what does the graph show when the user comes back? | **The same centre, depth and filters, the camera fitted again, nothing selected.** |

## 9. Next steps

1. Owner answers §8 → D-3000… in the BRD §3 (v1.380), the Android plan §8 and FR-GRP / FR-UX-04 notes updated.
2. Boards: the five-item bottom bar on every Android board (AP-2403).
3. ACs: `docs/acceptance/android-graph.md` (ac-author), with the changes to `android-phone.md`'s bottom-bar ACs.
4. Contract: `docs/contracts/android-graph.md`.
5. Red tests (test-author), build, `./verify push`, QA review.
