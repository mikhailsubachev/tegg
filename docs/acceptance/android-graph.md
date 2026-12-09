# Acceptance Criteria: The local graph on the phone (slice AND-5a)

See [README](README.md) for conventions. Slice **AND-5a "The graph on the phone"** of the Android track (plan `docs/plans/and-5-android-graph-plan.md`; owner decisions D-3000…D-3014, BRD v1.380, and D-2830, D-2832, D-2833 of slice GR). AND-5a is the first part of D-3012:
- the bottom bar's fifth item `Graph` (D-2833, D-3003), which opens the shown note's graph, else the last note's (D-2833), else an empty graph page (D-3002), and does nothing on the graph (D-3004);
- the route `graph/<path>` on the phone, full screen only (D-3000), drawn by slice GR's rules (tiles up to 14, dots above, labels by priority, quiet edges; D-2832);
- the depth control and the `Depth and filters` sheet with presets to choose only (D-3008);
- at most 60 nodes, with a banner above 60 (D-3005);
- touch: pan, pinch, `+`, `−`, `Fit`, no node drag, no double-tap (D-3009), and the tap rule (D-3006);
- a tap selects and shows a non-modal preview sheet with `Center graph here` and `Open`; only `Open` opens (D-2833, D-3007);
- the view state per vault on this phone (D-3013) and Back after `Open` (D-3014);
- TalkBack (D-3010), live updates (D-915), report-only speed (D-3011);
- the Android command set: `graph_neighbourhood` and `graph_presets_get` registered, `graph_presets_apply` and `graph_among` still refused (D-3000, D-3008).

**Status: approved, 2026-12-09** (owner: "Accept all"). AP-2415…AP-2429 (end of this file) are decided as recommended: D-3015…D-3029 (BRD v1.381). A criterion that names one of these decisions follows it. The names used here (`phone.graph*` catalog keys, `data-graph-subtitle`, the route `graph` for the empty page, the command `phone.graph`, the `__TEGG_TEST__` hooks) are proposals that the contract (`docs/contracts/android-graph.md`, written after approval) starts from.

**Sources.** Boards `design/edit-note-page/MobileGraph.dc.html` (+ `MobileGraphDark`) G1…G5, and the five-item bottom bar of `Mobile`, `Mobile2`, `MobileSync` (+ dark; D-3003, commit 85282f73). The desktop rules this slice reuses are referenced, not restated: [graph.md](graph.md) parts one to four (R108…R113, R118…R121, R242…R246) and [graph-panel.md](graph-panel.md) (R116's cap call), contract `docs/contracts/v1-graph.md` §1…§6 and §19. Where a board and a decision differ, the decision wins; where neither decides, an AP point says so.

**Scope.**
- **FR-GRP-01** (the route, the bottom bar's way in, depth, the 60 cap, touch zoom and pan, layout, states, live updates), **FR-GRP-02** (the sheet, presets to choose), **FR-GRP-03** (tap, the hit rule, no drag), **FR-GRP-05** (marks and labels on the phone), **FR-GRP-06** (the preview sheet), **FR-GRP-07** (size by links on the phone).
- **FR-UX-04** (the five-item bottom bar, the graph page's frame, touch targets), **FR-NAV-03** (Back through the graph), **FR-UX-03** (every control a command), **AR-03** (the Android command set), **FR-UX-08** (TalkBack), **FR-UX-05**, **NFR-OTH-02**, **FR-UX-01** (design review).
- **Safety:** FR-SYN-06 (the graph writes nothing to the vault), FR-STO-07 (its state is machine-local), FR-SYN-03 (the sync app's changes), NFR-PERF-11 (report-only on the emulator, D-3011).

**Out of scope.**
- **AND-5b** (D-3001): the Graph display on type-page views. Until AND-5b is built the phone keeps showing a `view: graph` tab as a Table (D-2891), and `graph_among` stays refused on Android.
- No right panel, no Graph tab on a note, no object previews outside the graph (D-3000; FR-NAV-08 AC-3 unchanged).
- Saving, updating, renaming and deleting presets, so no write of `.tegg/graph.yml` on the phone (D-3008).
- The desktop's `Show all`, the List view and connection kinds (D-3005, D-2832), hover and the hover ring (no pointer hover on a phone), the keyboard map of R120 (a hardware keyboard gets nothing extra on the phone, D-2405).
- The global graph (FR-GRP-04) and phone speed targets (D-2010; NFR-PERF-11 AC-5 bounds a defect only).

**Risk tiers** (test-strategy §3). AND-5a adds no vault write.
- **T1, data loss:** any write to the vault from the graph, `.tegg/graph.yml` included, also when it holds old kinds lines or can't be read (FR-SYN-06 AC-65, FR-GRP-02 AC-43).
- **T2, silently wrong data:** a node missing from or added to the 60 kept (FR-GRP-01 AC-62); a tap that selects another node than the one under the finger (FR-GRP-03 AC-12); `Graph` opening another note's graph than the shown or last one (FR-GRP-01 AC-57, AC-58); a graph that doesn't follow the sync app's changes (FR-GRP-01 AC-66, FR-SYN-03 AC-49).

  These criteria are marked **(T1)** or **(T2)**. The rest is T3/T4.

**Test layers** as in [android-phone.md](android-phone.md) (L0, L1, L5p, LA, manual) and [android-shell.md](android-shell.md) (XC):

| Tag | Layer |
| --- | --- |
| L0 | Static rules over the source tree (`tools/qa`), every commit |
| L1 | Vitest, Node: the phone's pure parts (the tap and hit rule, the pan and pinch maths, the last-note rule, the phone command list, the catalog); Rust host tests of the command sets (`app/src-tauri/tests/ac_android_commands.rs`) |
| L5p | Playwright with the fake core, `__TEGG_PLATFORM__ = 'android'`, `hasTouch`, `isMobile`, scale 2.625, viewports **412 × 915** and **360 × 800**, landscape **915 × 412** where named; WebKit and Chromium (D-2009); pinch with CDP `Input.dispatchTouchEvent` on Chromium only; insets `__TEGG_TEST__.insets({ top: 36, bottom: 24, left: 0, right: 0 })`. Taps and drags are synthetic pointer events of type `touch` |
| XC | The `android-check` step: the Android handler compiles with RA2's set |
| LA | The test APK on the emulator (AVD `pixel_7` profile, D-2428), CDP over `adb forward`, `uiautomator dump`; taps by `adb shell input tap`, drags by `input swipe`, pinch by a two-point CDP `Input.dispatchTouchEvent` over `adb forward` (D-3034) |
| manual | The owner on the owner's phone, recorded in `qa/manual/and-5.md` |

**Untouched** and **zero writes** are android-phone.md's: same SHA-256, size, inode and mtime for every vault file and nothing created; the fake core (L5p) or the IPC log (LA) records none of the write commands listed there, and none of `graph_presets_apply`. Writes to the app's private storage (`ui-state.json`, the index, recent vaults) are allowed.

**Test clock and state** (L5p, LA): graph.md's clock `2026-10-28T10:00:00+01:00`, Europe/Prague, region `en-US`; `ui-state.json` without a `graph` entry (depth 1, every type visible, size by links on, D-2832) and with `preview.mode` stored as `click`, unless a criterion says otherwise. Mark sizes are read as in graph.md part four: a mark's `getBBox()` in layout units (± 0.5); colours and opacities as computed styles; overlaps with `getBoundingClientRect()`.

**Fixtures.** No new committed fixture: every case below exists in a committed fixture or is written at runtime into the test's copy (D-50, D-62; synthetic, Czech names).
- `tests/fixtures/vaults/graph/` + `tests/fixtures/vaults/new-empty/.tegg/`, with graph.md's short names (Plán, Rozpočet, Zápis, Jana, Den, Graf, `#účty`, `#nápad`, Osamělá, …) and its runtime **hub** (`make-hub.mjs`: Rozcestník, Paprsek NN, Uzel NN-x, List NN-x-MM, Široký).
- `tests/fixtures/graph-presets/` (`valid`, `unknown-keys`, `entries`, `invalid-yaml`, `newer-version`) as `.tegg/graph.yml`.
- `tests/fixtures/vaults/shell/` as a second vault (FR-GRP-01 AC-58, FR-STO-07 AC-20).
- One runtime note, written by the tests that name it: **Dlouhý záznam** `Pages/Dlouhý záznam.md` (`type: page`; body `Souvisí s [[Plán čtvrtletí]].` and then 40 paragraphs `Odstavec <n>: Poznámka k plánu na čtvrtletí.`, n = 1…40). With it Plán's depth-1 graph has 11 objects; only the criteria that name it use it. graph.md part four's runtime note **Dvě otázky** is reused the same way (FR-GRP-05 AC-12).
- The generated vault `tools/gen-vault --seed 1 --small-images` (NFR-PERF-11 AC-5).

Reference tables RA28…RA30 continue AND-4's RA20…RA27.

---

## Reference tables

### RA28. The graph page on the phone (FR-GRP-01, FR-GRP-02, FR-UX-04; boards G2…G5; D-3000, D-3005, D-3007, D-3008)

| Part | Role / name | Rules |
| --- | --- | --- |
| Route | `graph/<path>` | `<path>` the centre's vault path, NFC (graph.md R109). Offered on the phone (RA9 changes, below). `graph` without a path is the empty page (D-3016) |
| App bar | `banner` | `Back` by RA8's history rule; the `h1` `Graph` (`phone.graph`); under it the line `[data-graph-subtitle]`: `<centre title> · <n> objects` (`graph.count`), or `<centre title> · <shown> of <n> objects` when the cap dropped nodes (`graph.countTruncated`, D-976), then ` · <k> hidden` (`graph.hidden`) when the type filter hides k > 0 (board G5). The title is user content. No `More actions` (D-3023) |
| Control row | below the app bar | `group` `Depth` with `button`s `1`, `2`, `3` (`aria-pressed`), and at the right `button` `Filters` (`aria-haspopup="dialog"`, `aria-expanded`) (board G2) |
| Banner | `status`, between the control row and the canvas | only while the cap dropped nodes: `Showing <shown> of <n> · most connected first` (`phone.graph.capped`; D-3005, D-3015) and a `button` `Filters` that opens the sheet. No `Show all`, no `Depth <d> · <m>`, no `Filter types…` |
| Canvas | GR's SVG `role="group"` (R109's name, R242…R245's marks, labels, edges and layout) | from the control row (or the banner) down to the bottom bar, the viewport's full width. At its bottom right: `Zoom in`, `Zoom out`, `Fit to screen` (`graph.zoomIn`, `graph.zoomOut`, `graph.fit`), icon buttons ≥ 48 × 48 px |
| Preview sheet | `complementary` `Preview` (`graph.preview.label`), not modal | RA29's tap opens it; FR-GRP-06 AC-13…AC-16; D-3019…D-3021 |
| Depth and filters sheet | `dialog` `Depth and filters` (`graph.panel.filters`), `aria-modal="true"` (RA8's sheet) | in order: `Depth` (`1`, `2`, `3`), the preset row (`Preset` label, `button` `Preset: <name>`), the fieldset `Types` (`All`, `None`, one `checkbox` per type with its swatch, plural name and count, in FR-GRP-02 AC-1's order), `checkbox` `Size nodes by links` (D-3025); the sheet's `Close` is in its head, as RA8's sheet (D-3034). Changes apply at once behind it (board G5) |
| States | in the canvas's place | graph.md R110 and part four: `No links yet` (D-991, depth and `Filters` `aria-disabled`); all hidden by the type filter (`All <n> linked objects are hidden by the type filter.`, `Show all types`); loading after 300 ms (`Building the graph…`); the centre deleted (`This object was deleted`, the trash or gone text, `Back`); an error (`graph.error`, `role="alert"`, D-2903) |
| Empty page | route `graph` (D-3016) | the `h1` `Graph`, the text `Open a note to see its graph.` (`phone.graph.empty`) and a `button` `Search` (`phone.search`) that opens `search` (D-3002); no control row, canvas or sheet |
| Absent | | `Recenter`, the hint line, `Show all`, the filter column, `Connections`, the `View` switch and the List, the preset items `Save as new preset…`, `Update`, `Rename`, `Delete`, `Revert` (D-3008, D-3024), `Open full view`, the hover ring, `More actions` |

### RA29. Touch input in the graph (FR-GRP-01, FR-GRP-03; D-2833, D-3004, D-3006, D-3007, D-3009; D-3018, D-3019)

A **tap** is one pointer that moves less than 8 px from where it went down and lifts within 500 ms (D-3018). Distances are CSS px on screen, at any zoom. A mark's distance from a point is 0 inside its box (`[data-node-mark]`'s on-screen rectangle), else the distance to the box's nearest edge (D-3018).

| Input | Effect, first matching row wins |
| --- | --- |
| A tap within 24 px of one or more marks | selects the node of the nearest mark (ties: the earlier node in R121's order); its highlight per R244; the preview sheet shows it (or moves to it) |
| A tap farther than 24 px from every mark (empty canvas) | clears the selection and closes the preview sheet; nothing else |
| A second tap within 300 ms (double-tap) | is a tap like any other: no open, no zoom, no page zoom (D-3009) |
| A one-finger drag (8 px or more), starting anywhere, a mark included | pans the canvas; no node moves in the layout; the selection and the sheet stay (D-3009, D-3019) |
| A two-finger pinch | zooms around the fingers' midpoint, between 25 % and 400 % (D-985, D-3027); the sheet stays |
| A long press (500 ms or more without moving 8 px), or a two-finger tap | nothing |
| `Zoom in` / `Zoom out` | the scale × 1.25 / ÷ 1.25 around the canvas's centre, within 25 %…400 % (FR-GRP-05 AC-3) |
| `Fit to screen` | the first-paint camera (D-3027) |
| `Center graph here` in the sheet | `graph/<that node's path>` as a new history entry (D-914) |
| `Open` in the sheet | opens the node's object (FR-GRP-03 AC-2's targets), one `nav_opened` |
| A tap inside the sheet outside its two buttons | nothing opens (D-3020); the body scrolls by drag |
| The bottom bar's `Graph` while the graph or the empty page is shown | nothing (D-3004) |
| System Back or the app bar's `Back` | closes the preset menu, else the `Depth and filters` sheet, else the preview sheet (clearing the selection, D-3019); else Back (RA12) |

### RA30. Strings (catalog keys, English text; NFR-OTH-02)

New keys (proposals for the contract):
- `phone.graph` `Graph` (the bottom-bar item and the page's `h1`)
- `phone.graph.empty` `Open a note to see its graph.`
- `phone.graph.capped` `Showing {shown} of {count} · most connected first` (`{shown}` and `{count}` formatted with the region's grouping, `1,361` / `1 361`)
- `phone.graph.nodeName` `{title}, {type}, {connections}, {depth}` (D-3022)
- `phone.graph.depthCentre` `centre of the graph` · `phone.graph.depthSteps` `{count} step from the centre` / `{count} steps from the centre` (plural forms, D-3022)

Reused unchanged: `phone.search`, `phone.close`, `graph.count`, `graph.countTruncated`, `graph.hidden`, `graph.depth`, `graph.filtersButton`, `graph.panel.filters`, `graph.types`, `graph.types.all`, `graph.types.none`, `graph.sizeByLinks`, `graph.zoomIn`, `graph.zoomOut`, `graph.fit`, `graph.canvas`, `graph.preview.label`, `graph.preview.connections`, the D-982 phrases (`graph.rel.*`, `graph.relKey.*`), `graph.connectionsCount`, `graph.centerHere`, slice P's `Open`, `graph.noLinks`, `graph.noLinks.canvas`, `graph.allHidden.types`, `graph.showAllTypes`, `graph.loading`, `graph.deleted`, `graph.deleted.trash`, `graph.deleted.gone`, `graph.back`, `graph.error`, and `graph.preset.label`, `.button`, `.default`, `.builtIn`, `.modified`, `.modifiedA11y`, `.menu`, `.unreadable`, `.unreadableLine`. `{title}` and `{type}` are user content. `graph.canvas.help` is not used on the phone: the phone's canvas has no `aria-description` (no keyboard map, D-2405; D-3034).

---

### FR-UX-04 The bottom bar and the graph page (adds to AC-1…AC-11)

- **AC-12** **Five items, `Graph` fourth (D-2833, D-3003).** On every route of RA9 (as changed below) at 412 × 915 and 360 × 800, and in landscape at 915 × 412:
  - the `navigation` `Main` holds exactly five `button`s in this order: `Menu`, `Search`, `New`, `Graph`, `Today`, each an icon (`svg`) with a visible label;
  - `Graph` carries `data-command="phone.graph"` and is never `aria-disabled`, on every route, with or without a note shown and with or without a last note (D-3002);
  - `aria-current="page"` is on `Graph` exactly on `graph/<path>` and on the empty page `graph`, on `Search` exactly on `search`, on `Today` exactly on today's daily route, and on no item elsewhere;
  - each item's hit area is at least 48 × 48 px (FR-UX-04 AC-5's rule) and each label is shown whole (`scrollWidth ≤ clientWidth`) in at most two lines at 360 px;
  - the bar is hidden while the on-screen keyboard is shown and while a full-screen map is open (RA8, unchanged).

  *(L5p)* Test: `fr_ux_04_ac12_five_item_bottom_bar`
- **AC-13** **The graph page's frame (RA28; boards G2…G5).** On `graph/Pages/Plán čtvrtletí.md` at 412 × 915, 360 × 800 and 915 × 412:
  - the app bar has `Back`, the `h1` `Graph` and the subtitle `Plán čtvrtletí · 10 objects`; then the `Depth` group and `Filters`; then the canvas; then the bottom bar;
  - the canvas's top equals the control row's bottom (± 1 px), its bottom the bottom bar's top (± 1 px), its width the viewport's width (± 1 px); `main` doesn't scroll (`scrollHeight ≤ clientHeight`) and FR-UX-04 AC-6 holds (no sideways page scroll);
  - `Zoom in`, `Zoom out` and `Fit to screen` lie fully inside the canvas's bottom-right quarter;
  - RA28's absent parts are not in the DOM;
  - with the insets of FR-UX-04 AC-3, nothing with text or a role lies under them.

  *(L5p; LA once for the system bars, FR-UX-04 AC-3's method)* Test: `fr_ux_04_ac13_graph_page_frame`
- **AC-14** **Touch targets on the graph's surfaces.** At 360 × 800 on Plán's graph, with the `Depth and filters` sheet, the preset menu and the preview sheet open in turn, FR-UX-04 AC-5's rule holds for every control (the depth buttons, `Filters`, the zoom buttons, the banner's `Filters`, `All`, `None`, each type checkbox, `Size nodes by links`, `Close`, each preset `menuitemradio`, `Center graph here`, `Open`, the empty page's `Search`). Graph nodes and tag pills are exempt from AC-5's box rule: they use RA29's 24 px rule instead (FR-GRP-03 AC-12). *(L5p)* Test: `fr_ux_04_ac14_touch_targets_in_the_graph`

### FR-GRP-01 The graph on the phone (adds to AC-1…AC-56)

- **AC-57** **`Graph` opens the shown object's graph (D-2833; T2).** With `__TEGG_PLATFORM__ = 'android'` on the graph vault, `Graph` in the bottom bar:
  - on `note/Pages/Plán čtvrtletí.md` opens `graph/Pages/Plán čtvrtletí.md` as a new history entry, with the subtitle `Plán čtvrtletí · 10 objects`; the fake core records exactly one request `{ centre: "Pages/Plán čtvrtletí.md", depth: 1, hiddenTypes: [], cap: 60, showAll: false }` (no `hiddenKinds` key, D-2845);
  - on `daily/2026-10-07` opens `graph/Daily/2026-10-07.md`; on `tag/účty` `graph/Tags/Účty.md`; on `note/Images/Graf výdajů.md` `graph/Images/Graf výdajů.md`; on `note/PDFs/Smlouva.md` `graph/PDFs/Smlouva.md`;
  - opening the graph calls `nav_opened` zero times (D-138);
  - Back returns to the note with the same first visible block (± one line).

  *(L5p; LA once from Plán's note)* Test: `fr_grp_01_ac57_graph_opens_the_shown_objects_graph`
- **AC-58** **Elsewhere, the last note's graph (D-2833; D-3017; T2).** After `note/Projekty/Rozpočet 2027.md` was opened and the user moved on, `Graph` opens `graph/Projekty/Rozpočet 2027.md` from each of: `type/page`, `queries`, `search`, `inbox`, the virtual `daily/2026-10-30`, the virtual tag page `tag/nápad`, `settings`, and a draft from `New` (AND-3; it has no file). Then:
  - `Center graph here` on Zápis, then Back to `search`, then `Graph` still opens Rozpočet's graph (centring is not an open);
  - `Open` on Zápis in the sheet makes Zápis the last note;
  - a template (`_templates/Page/Šablona.md`) shown read-only is not a note for `Graph` and never becomes the last note;
  - after a cold start (LA: `am force-stop`, `am start -W`) on `inbox`, `Graph` opens the same last note;
  - the second vault (`shell/`) has its own last note: switching to it and tapping `Graph` on `inbox` shows the empty page until a note of it is opened;
  - when another program renames the last note's file (same `id`), `Graph` opens the renamed path (followed by `id`).

  The rule is a pure function of the route history and the stored last note (L1 table over these cases). *(L1; L5p; LA for the cold start)* Test: `fr_grp_01_ac58_graph_elsewhere_opens_the_last_note`
- **AC-59** **No note: the empty page (D-3002; D-3016, D-3017).** `Graph` shows the empty page (RA28: `h1` `Graph`, `Open a note to see its graph.`, `Search`) with `Graph` current and no `graph_neighbourhood` call:
  - on a fresh install after the vault opens on `inbox`, with no note ever opened;
  - on a new vault (FR-VLT-01's New vault form);
  - after the last note was moved to `.trash/` by another program (`adb shell mv`), and after it was deleted (`adb shell rm`).

  `Search` opens `search` as a new history entry; Back from the empty page returns to the route `Graph` was tapped on. Zero writes: no note, Daily Note or folder is created. *(L5p; LA once for the deleted note)* Test: `fr_grp_01_ac59_no_note_shows_the_empty_page`
- **AC-60** **`Graph` on the graph does nothing (D-3004).** On Plán's graph at depth 2 with Rozpočet selected (sheet shown), zoomed to 200 % and panned by (60, 40) px: a tap on `Graph` adds no history entry (Back still leads to the note), sends no `graph_neighbourhood`, and leaves the route, the zoom, the pan (± 0.5 px), the selection and the sheet as they were. The same on the empty page. `Fit to screen` then returns the camera to the first paint's (D-3027). *(L5p)* Test: `fr_grp_01_ac60_graph_on_the_graph_does_nothing`
- **AC-61** **Depth, and the state per vault (D-905, D-3013).** On Plán's graph with no stored state, `1` is pressed in the control row and in the sheet.
  - Choosing `2` (in either place) redraws at depth 2 (19 nodes, the subtitle `Plán čtvrtletí · 19 objects`), presses `2` in both places, and sends one `ui_state_set` whose `vaults[<vault path>].graph.full.depth` is 2.
  - The next graph opened (`Graph` on Rozpočet's note) starts at depth 2, also after a cold start (LA).
  - Hidden types and `Size nodes by links` are kept the same way (FR-GRP-02 AC-42, FR-GRP-07 AC-7).
  - The `shell/` vault opened on the same phone starts at depth 1.
  - No zoom, pan or selection value is stored (D-3013).

  *(L5p; LA for the cold start)* Test: `fr_grp_01_ac61_depth_remembered_per_vault_on_the_phone`
- **AC-62** **At most 60 nodes, the most connected (D-2833, D-3005, D-978; D-3015; T2).** With the hub generated:
  - Rozcestník at depth 1 draws its 41 nodes and 40 edges, no banner.
  - At depth 2 the request has `cap: 60`; the view draws exactly 60 nodes: Rozcestník, the 40 `Paprsek NN`, and `Uzel 01-a`, `Uzel 01-b` … `Uzel 09-a`, `Uzel 09-b`, `Uzel 10-a` (degree 16, by path); no `Uzel NN-c`, no other `Uzel`. It draws 59 edges. The subtitle reads `Rozcestník · 60 of 161 objects`, and the banner `Showing 60 of 161 · most connected first` with `Filters`, which opens the `Depth and filters` sheet. There is no `Show all`, no `Depth 1 · 41` and no `Filter types…`.
  - At depth 3 the same 60 nodes are drawn, with `Showing 60 of 1,361 · most connected first` (`1 361` with region `cs`).
  - `Uzel 01-a` at depth 2 draws 21 nodes (dots), no banner.
  - Depth 1 is never cut (D-978, D-3015): Široký at depth 1 draws 161 nodes and no banner; at depth 2 it draws the same 161 with `Showing 161 of 241 · most connected first`.
  - Hiding `Pages` from Rozcestník at depth 2 leaves the centre only (the all-hidden state, no banner).

  *(L4 for the kept sets with `cap: 60`; L5p)* Test: `fr_grp_01_ac62_sixty_most_connected_with_a_banner`
- **AC-63** **Pan and zoom by touch (D-3009, D-985; D-3027).** On Plán's graph at depth 2, at 100 %:
  - A one-finger drag of (120, 80) px starting on empty canvas, and one starting on Rozpočet's mark, each move every mark on screen by (120, 80) ± 10 px, all marks by the same vector (± 0.5 px); no node's layout position changes (± 0.01), and the selection doesn't change.
  - `Zoom in` gives 125 %, `Zoom out` from 100 % gives 80 %; repeated taps stop at 400 % and 25 %.
  - **Chromium:** a two-finger pinch from 100 px to 200 px apart doubles the scale (± 2 %, clamped to 400 %); the layout point under the fingers' midpoint moves at most 8 px on screen. Pinching in from 200 px to 100 px halves it (clamped to 25 %).
  - After a pinch or a double-tap, `visualViewport.scale` is still 1 (the page never zooms).
  - The zoom and the pan are never written to `ui-state.json` (D-3013).
  - At 250 % more labels are shown than at 100 % (R243 runs at every zoom; AP-2261).

  *(L1 for the pan and pinch maths; L5p; L5p Chromium for the pinch; LA once with a two-point CDP touch pinch and `input swipe`, D-3034)* Test: `fr_grp_01_ac63_pan_and_zoom_by_touch`
- **AC-64** **The Mac's layout, at the phone's size (D-913, D-2835).** For Plán at depths 1 and 2 and Rozcestník at depth 2, the node positions on the phone (layout units, read from the DOM) equal `layout(buildModel(result, { sizeByLinks: true, scale: 'full' }), size)` called in L1 with the phone canvas's size (± 0.01): the same module and constants as the Mac, no phone-only layout. R245 holds: at depth 1 Plán's 9 neighbours sit on the ring in R121's order (Rozpočet at the top, clockwise); two page loads give the same positions; no two marks are closer than 2 px. At the first paint every node lies inside the canvas with a 24 px margin, at most at 100 % (D-3027). *(L1 with the real d3-force; L5p)* Test: `fr_grp_01_ac64_mac_layout_at_phone_size`
- **AC-65** **States on the phone (R110, part four; D-991, D-981, D-990, D-2903).**
  - `graph/Pages/Osamělá.md`: Osamělá alone, `No links yet`, the canvas named `Local graph: Osamělá has no links`; the depth buttons and `Filters` are `aria-disabled`.
  - `None` in the sheet on Plán: the centre alone and `All 9 linked objects are hidden by the type filter.` with `Show all types`, which ticks every type again.
  - With the fake core answering after 800 ms: `Building the graph…` from 300 ms; none with 250 ms.
  - Plán moved to `.trash/` while shown: `This object was deleted`, `“Plán čtvrtletí” is in the trash, so there is no graph to show.` and `Back`, within 2 s; depth, `Filters` and the zoom buttons `aria-disabled`.
  - `graph/Pages/Neexistuje.md`: `“Neexistuje” no longer exists, so there is no graph to show.`.
  - An error other than `Cancelled` and `NotReady`: `Couldn't draw the graph. Try again.` as an `alert`.
  - While the index builds (`NotReady`), the loading state, then the graph without a reload.

  *(L5p)* Test: `fr_grp_01_ac65_states_on_the_phone`
- **AC-66** **Live updates and renames (D-915, D-914; T2).** With Plán's graph at depth 1 shown:
  - another program adding `Viz [[Plán čtvrtletí]].` to Osamělá adds Osamělá within 2 s (11 objects, still tiles on a re-spaced ring, R242, R245);
  - ten changes to Plán within 500 ms cause at most 3 `graph_neighbourhood` calls, and the final graph equals a fresh request;
  - with Shrnutí selected at depth 2, moving `Pages/Shrnutí.md` to `.trash/` removes it within 2 s, clears the selection and closes the preview sheet;
  - another program renaming `Pages/Plán čtvrtletí.md` to `Pages/Plán Q4.md` with `title: Plán Q4` (same `id`) replaces the route with `graph/Pages/Plán Q4.md` (Back still leads where it did) and shows `Plán Q4` in the subtitle within 2 s.

  *(L5p; LA in FR-SYN-03 AC-49)* Test: `fr_grp_01_ac66_live_updates_on_the_phone`

### FR-GRP-02 Depth, filters and presets on the phone (adds to AC-1…AC-41)

- **AC-42** **The `Depth and filters` sheet (board G5; D-3008, D-3013; D-3025).** On Plán's graph, `Filters` (or the banner's `Filters`) opens the `dialog` `Depth and filters`, `aria-modal`, with RA28's parts in order:
  - `Depth` with `1` pressed; the preset row `Preset: Default`; `Types` with `All`, `None` and the rows of FR-GRP-02 AC-1 in its order with its counts (depth 1: 2, 1, 0, 1, 0, 0, 1, 1, 1, 0, 2, 1); `Size nodes by links` ticked; and the sheet's `Close` in its head (RA8, D-3034).
  - No `Connections`, no `Links`, `Relations` or `Embeds` checkbox (FR-GRP-02 AC-36).
  - Unticking `Tags` with the sheet open redraws behind it within the loading rule (8 nodes and 8 edges), the subtitle becomes `Plán čtvrtletí · 8 objects · 2 hidden`, the preset row `Preset: Default · modified`, and one `ui_state_set` stores `hiddenTypes: ["tag"]` under `graph.full` (no `hiddenKinds`, no `view` key).
  - Choosing `2` in the sheet changes the counts to FR-GRP-02 AC-1's depth-2 row.
  - `Close`, a tap on the scrim and Back close it; the focus returns to the `Filters` that opened it. Opening and closing add no history entry.
  - The hidden types apply to the next graph opened and survive a cold start (LA).

  *(L5p; LA for the cold start)* Test: `fr_grp_02_ac42_depth_and_filters_sheet`
- **AC-43** **Presets: choose only (D-3008; D-3024; T1).** With `valid` as `.tegg/graph.yml`:
  - `Preset: Default` opens the `menu` `Presets` with exactly the `menuitemradio`s `Default` (`built-in`, checked), `Bez štítků`, `Jen vztahy`, `Lidé a schůzky`; no separator, `Save as new preset…`, `Update`, `Rename`, `Delete` or `Revert` anywhere on the page.
  - Choosing `Bez štítků` draws 8 nodes and 8 edges, shows `Preset: Bez štítků` and stores `preset: "Bez štítků"` and `hiddenTypes: ["tag", "kniha"]` in one `ui_state_set`. `Jen vztahy` draws Plán's 10 nodes and 11 edges (its old kinds are ignored, D-2831). Ticking `Tags` after `Bez štítků` shows `Bez štítků · modified`; choosing `Bez štítků` again restores its types.
  - With `invalid-yaml`, the menu holds `Default` and the line `The presets file can't be read (line 5).`; with `newer-version`, `Bez štítků` is listed and can be chosen.
  - Another program replacing the file so that `Bez štítků` hides `[page]` updates the menu within 2 s and leaves the drawn filters as they were (FR-GRP-02 AC-23's rule).
  - Throughout, `.tegg/graph.yml` keeps its bytes, mtime and inode (also with `unknown-keys`), and the fake core records no `graph_presets_apply` (on the device: none in the IPC log).

  *(L5p; LA once for the file check)* Test: `fr_grp_02_ac43_presets_choose_only_on_the_phone`

### FR-GRP-03 A tap selects (adds to AC-1…AC-10)

- **AC-11** **A tap selects and shows the sheet; nothing opens (D-2833, D-3007, D-3009; T2).** On Plán's graph at depth 2:
  - A tap on Rozpočet's mark centre sets `data-selected` on it, gives FR-GRP-03 AC-10 (1)'s highlight (its 6 edges `data-highlighted` in the accent; 12 nodes and 15 edges `data-dimmed` at 0.25), and shows the preview sheet for Rozpočet. No route change, no `nav_opened`, zero writes.
  - A tap on Jana moves the selection and the sheet to Jana.
  - A tap on empty canvas clears every `data-selected`, `data-dimmed` and `data-highlighted` and closes the sheet.
  - A double-tap on Rozpočet (two taps 150 ms apart) leaves Rozpočet selected, the route unchanged, `nav_opened` uncalled and the scale unchanged.
  - A long press of 800 ms on Zápis, and a two-finger tap, change nothing.
  - The same holds with `preview.mode` stored as `hover` and as `off` (the phone has one tap behaviour, D-2833).

  *(L5p)* Test: `fr_grp_03_ac11_tap_selects_and_shows_the_sheet`
- **AC-12** **The 24 px hit rule (D-3006; D-3018; T2).** The pure rule `hitNode(point, marks, 24)` returns, for marks given as screen rectangles: the mark containing the point; else the nearest within 24 px; ties by R121 order; none beyond 24 px (L1 table: a point 20 px right of a 10 px dot → the dot; 30 px → none; between two dots 14 and 18 px away → the 14 px one; a point inside a pill 40 px from its centre → the pill; two marks at equal distance → the earlier in R121 order). On Plán's graph at depth 2, at zoom 100 % and 250 %:
  - a tap 20 px straight below the bottom edge of Graf's mark, where no other mark is within 24 px, selects Graf;
  - a tap 30 px below it selects nothing and clears the selection;
  - a tap on a point whose nearest mark is Jana's selects Jana and never Rozpočet (the test picks the point from the DOM's rectangles).

  At zoom 50 % only the nearest mark within 24 px wins *(changed by D-3037: the fixture's marks crowd Graf on every side at 50 %)*: a tap 20 px straight below the bottom edge of Graf's mark selects the mark nearest to that point among those within 24 px (none: nothing), and a tap on a point whose nearest mark is Jana's selects Jana and never Rozpočet.

  *(L1; L5p)* Test: `fr_grp_03_ac12_tap_hits_the_nearest_mark_within_24_px`
- **AC-13** **Nodes never move by touch (D-3009).** On Plán's graph at depths 1 and 2, a one-finger drag of 150 px starting on each of Plán, Rozpočet and `#účty` pans the canvas (FR-GRP-01 AC-63), changes no node's layout position (± 0.01) and selects nothing. A drag that ends on another mark doesn't select it. *(L5p)* Test: `fr_grp_03_ac13_drag_pans_and_never_moves_a_node`

### FR-GRP-05 Marks and labels on the phone (adds to AC-1…AC-11)

- **AC-12** **GR's marks and labels at 412 and 360 px (R242…R244; D-2832; D-3028).** On the phone:
  - Plán at depth 1: tiles of 38 (centre, with `[data-centre-ring]`), 32 (Rozpočet, Zápis) and 28 px; `#účty`, `#nápad` pills 26 px high (the full view's height, not the panel's 22).
  - Plán at depth 2: dots of 16, 14 and 10 px with no `[data-icon]`.
  - Labels are 11.5 px on screen at 50 %, 100 % and 250 % zoom, cut at 22 / 18 characters (Dvě otázky's label `Dvě otázky před rozho…` with graph.md's runtime note); no two shown labels intersect and every hidden label intersects a shown one of a higher rank, at both widths (FR-GRP-05 AC-10's invariants 2 and 3).
  - Label ranks on the phone: the centre; the selected node and its neighbours; the other depth-1 nodes; the rest (no hover step).
  - Edges: `spoke` 0.5, `rest` 0.22, 1 px `--muted`, no arrowhead (FR-GRP-01 AC-51).

  *(L5p)* Test: `fr_grp_05_ac12_marks_and_labels_on_the_phone`

### FR-GRP-06 The preview sheet (adds to AC-1…AC-12)

- **AC-13** **A non-modal sheet up to 45 % (D-3007; D-3019).** With Rozpočet selected on Plán's graph at depth 2, at 412 × 915 and 360 × 800:
  - the sheet is `complementary` `Preview`, at the bottom above the bottom bar, at most 45 % of `innerHeight` high (± 1 px), and not `aria-modal`; nothing behind it is `inert`;
  - the canvas above it stays drawn and takes taps: a tap on Zápis above the sheet moves the selection and the sheet to Zápis;
  - when the selected node's mark would lie under the sheet, the canvas pans (zoom unchanged) so that the mark's bottom is at least 24 px above the sheet's top;
  - while the sheet is shown, the zoom buttons sit above it, fully visible;
  - a drag upward on the sheet's top edge doesn't change its height (no drag to full height);
  - panning and pinching the canvas keep the sheet.

  *(L5p)* Test: `fr_grp_06_ac13_non_modal_preview_sheet`
- **AC-14** **What the sheet shows (D-3007, D-917, D-982; D-3020, D-3021).**
  - **Rozpočet:** the `folder` type icon, the title `Rozpočet 2027` as the sheet's heading, the lines `Projekt · 6 connections` and `Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí`, the body `Rozpočet na příští rok.` drawn by the read view, then `Center graph here` and `Open`. The content comes from `embed_load` (no `note_read`, no `nav_opened`).
  - **Plán (the centre):** no second line; `Center graph here` `aria-disabled`.
  - **Den:** `Daily Note · 2 connections` and `Ráno: Nákupní seznam.`. **Graf:** `Image · 1 connection` and the image. **`#účty`:** `Tag · 3 connections`, `3 objects` and the chips of FR-GRP-06 AC-2. **`#nápad`:** `Center graph here` `aria-disabled`.
  - **Dlouhý záznam** (runtime): the body starts at its top with `Souvisí s Plán čtvrtletí.`; dragging inside the sheet scrolls the body (`scrollTop` grows), not the canvas; at most 300 block elements are in the DOM (D-934).
  - A tap on a link, chip or image inside the sheet opens nothing: no route change, no `nav_opened`.

  *(L5p)* Test: `fr_grp_06_ac14_what_the_sheet_shows`
- **AC-15** **`Open` and `Center graph here` (D-2833, D-914, D-3014; D-3026).** On Plán's graph at depth 2 with Tags hidden, zoomed to 200 %:
  - `Open` on Rozpočet opens `note/Projekty/Rozpočet 2027.md` with one `nav_opened`. Back shows `graph/Pages/Plán čtvrtletí.md` at depth 2 with Tags hidden (14 nodes), the camera equal to a fresh first paint (scale ± 0.001, translation ± 0.5 px), nothing selected and no sheet (D-3014).
  - `Open` on `#nápad` opens `tag/nápad` and writes nothing; on Den `daily/2026-10-07`; on Graf `note/Images/Graf výdajů.md`.
  - `Center graph here` on Rozpočet (depth 1) pushes `graph/Projekty/Rozpočet 2027.md`: the subtitle `Rozpočet 2027 · 7 objects`, nothing selected, the sheet closed, depth and filters kept, the camera at its first paint. Back returns to Plán's graph (10 objects), with the camera at its first paint and nothing selected (D-3026); a second Back returns to Plán's note.

  *(L5p; LA once for `Open` and Back)* Test: `fr_grp_06_ac15_open_and_center_graph_here`
- **AC-16** **The sheet follows the files (FR-GRP-06 AC-5).** With Rozpočet's sheet shown, another program changing its body to `Rozpočet na rok 2027.` updates the sheet within 2 s; adding `[[Rozpočet 2027]]` to Osamělá changes the line to `Projekt · 7 connections` within 2 s. The sheet's scroll position and the selection stay. *(L5p)* Test: `fr_grp_06_ac16_sheet_updates_live`

### FR-GRP-07 Size by links on the phone (adds to AC-1…AC-6)

- **AC-7** **On by default, kept per vault (D-2832, D-3013; D-3025).** With no stored state, `Size nodes by links` in the sheet is ticked and Paprsek 01 at depth 1 draws Rozcestník 36, `Uzel 01-a` and `Uzel 01-b` 32, `Uzel 01-c` 28 and Paprsek 01 38 (FR-GRP-07 AC-5 (2)). Unticking it writes `graph.full.sizeByLinks: false` once; every non-centre node is then `default` (28 px tiles, 10 px dots). A cold start keeps it (LA). Reading the default writes nothing. *(L5p; LA for the cold start)* Test: `fr_grp_07_ac7_size_by_links_on_the_phone`

### FR-NAV-03 Back through the graph (adds to AC-1…AC-19)

- **AC-20** **Back steps through graphs and sheets (RA12, RA29; D-914, D-3007, D-3014).** On the device with the graph vault: `note/Pages/Plán čtvrtletí.md` → `Graph` → tap Rozpočet → `Center graph here` → `Filters`. Then each system Back (`input keyevent KEYCODE_BACK`):
  1. closes `Depth and filters`;
  2. returns to `graph/Pages/Plán čtvrtletí.md` (nothing selected);
  3. returns to Plán's note at its scroll position.

  Before step 2, a tap on Jana shows her sheet, and one Back closes it (clearing the selection) without leaving the route. The edge back gesture gives the same steps; the app bar's `Back` does what one system Back does. A horizontal drag over the canvas pans it and never navigates (RA12). The vault is untouched. *(LA; L5p with `__TEGG_TEST__.systemBack()` for RA29's order)* Test: `fr_nav_03_ac20_back_through_the_graph`

### FR-UX-03 Graph controls are commands (adds to AC-1…AC-66)

- **AC-67** **Every graph control carries a command (AP-2041's rule).** FR-UX-03 AC-58's rule holds on `graph/<path>` and the empty page, with the `Depth and filters` sheet, the preset menu and the preview sheet open in turn: the bottom bar's `Graph` carries `phone.graph`, the depth buttons `graph.depth1`…`graph.depth3`, `Center graph here` `graph.recenter`, the preset button `graph.preset.apply`, and the zoom buttons, `Filters`, `All`, `None`, each type checkbox, `Size nodes by links`, `Open` and `Search` a command of the contract's. Graph nodes are exempt as map nodes are.
  - `PHONE_HIDDEN_COMMANDS` keeps `graph.open`, `graph.preset.save`, `graph.preset.update`, `graph.preset.revert`, `graph.preset.rename`, `graph.preset.delete` and `panel.graph`; none of them is offered on the phone.
  - Running each offered command by id (`__TEGG_TEST__.run`) has the tap's effect (`phone.graph` on Plán's note opens its graph; `graph.depth2` redraws at depth 2).

  *(L1 for the phone command list; L5p)* Test: `fr_ux_03_ac67_graph_controls_are_commands`

### AR-03 The graph's commands on Android (adds to AC-1…AC-16)

- **AC-17** **Two graph commands join the Android set (D-3000, D-3008); the last note's two commands are Android-only (D-3030, D-3034).** RA2 (as changed below):
  - the host test of AR-03 AC-9 finds `graph_neighbourhood` and `graph_presets_get` in `commands::ANDROID`, in the Android capability and in the Android handler, and `graph_presets_apply` and `graph_among` in group O only (allowed by macOS capabilities only), and `android_last_note_set` and `android_last_note_get` in `commands::ANDROID_ONLY` (D-3034); the `android-check` step compiles (XC);
  - on the device, `graph_neighbourhood` for Plán at depth 1 and `graph_presets_get` answer (positive controls), and `graph_presets_apply` (`save` of `X`) and `graph_among` return an error with no effect: `.tegg/graph.yml` untouched, same pid;
  - with `'android'`, the IPC client never invokes `graph_presets_apply` or `graph_among` during the tour of FR-SYN-06 AC-65, and AR-03 AC-13's DOM walk passes on RA28's surfaces;
  - with `'macos'`, the L5 graph suites pass unchanged and no `[data-layout="phone"]` or `phone.graph*` key renders.

  *(L1; XC; LA; L5p; L5)* Test: `ar_03_ac17_graph_commands_on_android`

### FR-UX-08 TalkBack in the graph (adds to AC-1…AC-38)

- **AC-39** **Every node is named and reachable (D-3010; D-3022).** On Plán's graph:
  - each `[data-graph-node]` is in the accessibility tree with the name `<title>, <Type>, <n> connections, <depth>` (RA30): `Plán čtvrtletí, Page, 9 connections, centre of the graph`; `Rozpočet 2027, Projekt, 6 connections, 1 step from the centre`; `#Účty, Tag, 3 connections, 1 step from the centre`; `Zaplatit fakturu, Task, 1 connection, 1 step from the centre` (the `one` form); at depth 2 `Jana Nováková, Osoba, 3 connections, 2 steps from the centre`;
  - the nodes' document order is R121's order (Plán 1 … Úkol 10 at depth 1; Jana 11 at depth 2), and a cut label never changes a name;
  - the `Depth` group, its buttons with `aria-pressed`, `Filters`, `Zoom in`, `Zoom out` and `Fit to screen` have their names;
  - **on the device**, `uiautomator dump` on Plán's graph at depth 1 lists the 10 node names in that order, each `clickable="true"` and `focusable="true"`, plus the five bottom-bar items, `Depth`, `Filters` and the three zoom buttons.

  *(L5p computed accessible names; LA)* Test: `fr_ux_08_ac39_talkback_names_every_node`
- **AC-40** **Activation selects; the sheet takes the focus (D-3010).** A bare `click` event dispatched on Rozpočet's node element (no pointer events before it, as TalkBack's activation sends) selects Rozpočet and shows the sheet, and the focus moves to the sheet's heading `Rozpočet 2027`. Back closes the sheet and returns the focus to Rozpočet's node. `Center graph here` moves the focus to the new centre's node; `Open` to the opened page's `h1` (D-130). *(L5p)* Test: `fr_ux_08_ac40_activation_selects_and_focuses_the_sheet`

### FR-UX-05 The graph in both themes on the phone (adds to AC-1…AC-35)

- **AC-36** **Contrast on the graph's surfaces.** In light and dark at 412 × 915: Plán's graph at depth 1 and 2, with Rozpočet selected and the sheet shown, the `Depth and filters` sheet and the preset menu open, Rozcestník at depth 2 with its banner, each RA28 state and the empty page: axe `color-contrast` reports zero violations outside `[data-dimmed="true"]`, FR-UX-05 AC-5 holds (no colour from the other theme), and FR-UX-05 AC-33's token rules hold (labels `--text` / `--muted` with the `--canvas` halo, edges `--muted`, the accent, dots against `--canvas` ≥ 3:1). *(L5p; L1 tokens)* Test: `fr_ux_05_ac36_graph_on_the_phone_in_both_themes`

### NFR-OTH-02 Strings of AND-5a (adds to AC-1…AC-33)

- **AC-34** **Catalog, plurals, pseudo-locale.**
  - RA30's new keys are in the catalog with those texts; no literal in `app/ui/src/phone/` (AC-1's L0 rule).
  - With the Czech test catalog, `phone.graph.depthSteps` and `graph.connectionsCount` pick three forms for 1, 3 and 5, and `phone.graph.capped` groups `1 361`.
  - With the pseudo-locale, the graph page, both sheets, the preset menu, the banner, each state, the empty page and the bottom bar show every visible text and accessible name inside `⟦ ⟧`, except titles, type names, tag names and preset names.

  *(L0; L1; L5p)* Test: `nfr_oth_02_ac34_graph_strings_on_the_phone`

### FR-SYN-06 The graph writes nothing on the phone (adds to AC-1…AC-64)

- **AC-65** **A graph tour leaves the vault untouched (T1).** On the graph vault with the hub generated, `unknown-keys` as `.tegg/graph.yml`, and a `ui-state.json` whose `graph.full` holds `{ depth: 2, view: "list", hiddenKinds: ["relation"] }`, the tour:
  - opens the graph from Plán's note, Den, `tag/účty`, `tag/nápad` (through `Open` in a sheet), Graf, Osamělá and Rozcestník, and from `inbox` (the last note);
  - changes depth 1→2→3, every type, `All`, `None`, `Show all types`, `Size nodes by links`, every preset and Default;
  - taps, double-taps and long-presses nodes and empty canvas, pans, pinches, zooms, `Fit to screen`;
  - opens every kind of node's sheet, scrolls Dlouhý záznam's body, `Center graph here` twice, `Open`, Back;
  - shows the empty page; (LA) sends the app to the background and back, and cold-starts.

  Throughout: the vault is untouched (`graph.yml` included; no `Tags/nápad.md`, no `Daily/` file), zero writes, no `graph_presets_apply`. `ui-state.json` is written only on a user change of depth, types, size or preset, and never on opening the graph; the first such write drops `view` and `hiddenKinds` (D-2855). *(L5p; LA)* Test: `fr_syn_06_ac65_graph_on_the_phone_writes_nothing`

### FR-STO-07 The graph's state is machine-local (adds to AC-1…AC-19)

- **AC-20** **In the phone's `ui-state.json`, per vault (D-3013).** After the changes of FR-GRP-01 AC-61, FR-GRP-02 AC-42 and AC-43 and FR-GRP-07 AC-7, the app's private `ui-state.json` (LA: `adb shell run-as <id> cat files/…/ui-state.json`) holds under `vaults[<the vault's on-disk path, NFC>].graph.full` exactly the keys `depth`, `hiddenTypes`, `sizeByLinks`, `preset` with the chosen values, and no key for the zoom, the pan, the selection, the last centre or the sheet. `graph.panel` is never written on the phone. The `shell/` vault has its own entry. No file under the vault (`.tegg/` included) holds any of it. *(L5p; LA)* Test: `fr_sto_07_ac20_graph_state_in_private_storage`

### FR-SYN-03 / NFR-REL-02 The sync app's changes in the graph (adds to AC-1…AC-48)

- **AC-49** **Changes from the sync app redraw the graph (D-915; T2).** On the device with Plán's graph at depth 1 shown, each change made by `adb shell` (a temporary file, then `mv`):
  - `Viz [[Plán čtvrtletí]].` appended to Osamělá adds Osamělá within 2 s;
  - Plán's file moved to `.trash/` shows the trash text of FR-GRP-01 AC-65 within 2 s;
  - a `graph.yml` that adds the preset `Z jiného Macu` lists it in the preset menu within 2 s, with the drawn filters unchanged.

  Tegg writes nothing. These bound a defect; they are not phone targets (D-2010). *(LA)* Test: `fr_syn_03_ac49_sync_app_changes_redraw_the_graph`

### NFR-PERF-11 The graph on the emulator, report-only (adds to AC-1…AC-4)

- **AC-5** **Bounds a defect, not a target (D-3011, D-2010).** On the emulator with `tools/gen-vault --seed 1 --small-images` in shared storage, after `index-idle`, the perf log reports, from `graph-request` to `graph-ready`, 20 runs of depth 2 around the vault's object with the highest vault-wide degree (60 nodes drawn, the cap applied). The run fails only when p95 is above **1,500 ms**. The numbers go to D-2010's targets. *(LA nightly)* Test: `nightly_nfr_perf_11_ac5_graph_on_the_emulator`

### FR-UX-01 The graph screens' design (adds to AC-1…AC-11)

- **AC-12** [manual] **Design review on the owner's phone.** The owner compares the bottom bar on several routes, Plán's graph at depths 1 and 2, a selection with its sheet, the `Depth and filters` sheet, Rozcestník with its banner and the empty page with boards `MobileGraph` G1…G5 and the five-item bars of `Mobile`, `Mobile2` and `MobileSync`, in light and dark, with gesture and three-button navigation. Each deviation is recorded in `qa/manual/and-5.md` as an issue or as accepted. *(manual)*

---

## Owner checks (manual)

These need the owner's phone. They are recorded in `qa/manual/and-5.md` and are not criteria. Each runs on an AND-5a test build (D-2042: unversioned, `dev`), on a copy of a generated vault, never the real vault (D-62).
- **OC-15** [manual] **Touch on a real phone:** one-finger pan, pinch around the fingers, one-handed `+`, `−`, `Fit`; taps on 10 px dots near each other select the dot under the finger; a double-tap does nothing; the sheet's body scrolls without moving the graph (FR-GRP-01 AC-63, FR-GRP-03 AC-11…AC-13, FR-GRP-06 AC-13).
- **OC-16** [manual] **TalkBack through a graph:** swipe through the nodes of a depth-2 graph, hear each node's name with its connections and depth, double-tap to select, the sheet's heading read next, `Open`, Back (FR-UX-08 AC-39, AC-40; D-3010).

---

## Real-app tests (D-382)

`app/e2e-android/` (test APK on the emulator, a fresh vault copy in shared storage per test):
- `android_graph.ac.test.ts`: FR-UX-04 AC-13 (system bars); FR-GRP-01 AC-57, AC-58 (cold start), AC-59 (deleted note), AC-61 (cold start), AC-63 (pinch and swipe once); FR-GRP-02 AC-42, AC-43 (file check); FR-GRP-06 AC-15; FR-GRP-07 AC-7; FR-NAV-03 AC-20; FR-UX-08 AC-39; AR-03 AC-17 (device part); FR-STO-07 AC-20.
- `android_graph_sync.ac.test.ts`: FR-SYN-06 AC-65; FR-SYN-03 AC-49.
- `nightly_android_graph.ac.test.ts`: NFR-PERF-11 AC-5.

The L5p tests are `app/webkit/phone_graph*.ac.test.ts`, run on WebKit and on Chromium (D-2009).

## Test files (proposal for the contract)

| Layer | Files |
| --- | --- |
| L1 | `app/test/phone_graph.ac.test.ts` (`hitNode`, the tap classifier, the pan and pinch maths, `lastNoteFor`, the phone command list, RA30's catalog and plurals); `app/src-tauri/tests/ac_android_commands.rs` (AR-03 AC-17's host part, beside the changed AR-03 AC-9) |
| L4 | `crates/tegg-index/tests/ac_graph_gr.rs` gains the `cap: 60` kept sets of FR-GRP-01 AC-62 |
| L5p | `app/webkit/phone_graph.ac.test.ts` (the bottom bar, the page, the route, the last note, the empty page, states, the cap, live updates, Back order, commands), `app/webkit/phone_graph_touch.ac.test.ts` (tap, hit rule, drag, pinch, zoom, the sheet's layout), `app/webkit/phone_graph_sheets.ac.test.ts` (the preview sheet's content, `Open`, `Center graph here`, the `Depth and filters` sheet, presets, size by links), `app/webkit/phone_graph_quality.ac.test.ts` (TalkBack names, themes, strings, the write tour, state keys) |
| XC | the existing `android-check` step |
| LA | `app/e2e-android/android_graph.ac.test.ts`, `android_graph_sync.ac.test.ts`, `nightly_android_graph.ac.test.ts` |
| manual | `qa/manual/and-5.md` (FR-UX-01 AC-12, OC-15, OC-16) |

---

## Existing criteria AND-5a changes

The wording below was applied to those files on approval (2026-12-09). Each test changes in the commit that builds AND-5a, with the trailer `AC-Test-Change: slice AND-5a adds Graph to the phone's bottom bar and the graph route and commands to Android (D-2833, D-3000, D-3003, D-3008); approved-by: owner` (D-3029). "Wording" is the new text of the criterion's changed part.

| Criterion | Change | New wording |
| --- | --- | --- |
| android-phone.md, intro, line 4 | five items | "an app bar and a bottom bar (`Menu`, `Search`, `New`, `Graph`, `Today`; `Graph` from AND-5a, D-2833)" |
| android-phone.md RA8, row `Bottom bar` | five items, `Graph` current on the graph | "Above the navigation-bar inset. Five `button`s in this order, each an icon with a visible label: `Menu` (`aria-haspopup="dialog"`, opens RA10), `Search` (→ `search`), `New` (from AND-3 enabled, the type sheet, android-edit.md FR-VLT-05 AC-16), `Graph` (→ the shown object's graph, else the last note's, else the empty page; never disabled; android-graph.md FR-GRP-01 AC-57…AC-60), `Today` (→ `daily/<today>`). `aria-current="page"` on `Search` on `search`, on `Graph` on `graph/<path>` and `graph`, and on `Today` on today's daily route. Shown on every route of RA9, also on notes; hidden while the on-screen keyboard is shown and while a full-screen map is open" |
| android-phone.md RA8, row `Absent` | the graph's own sheet is not an object preview | append: "(the graph's preview sheet, android-graph.md RA28, is not an object preview)" |
| android-phone.md RA9 | `graph/<path>` and `graph` offered | new row: "`graph/<path>`, `graph` (AND-5a, Android: the empty page, D-3016) · the graph, android-graph.md RA28 · bottom bar `Graph`; `Center graph here`"; the `Not offered` row loses `graph` and `graph/<path>` |
| android-phone.md RA11 | a row for the graph | new row: "Graph · RA28's absent parts (`Recenter`, the hint, `Show all`, the filter column, the preset editing items, `Open full view`, the hover ring)" |
| android-phone.md RA12, row 2 | the preview sheet | "System Back with a menu, the drawer, a sheet (the graph's preview sheet included, android-graph.md RA29) or a full-screen map open · closes it; the route stays" |
| android-phone.md RA13 | new key | add "`phone.graph` `Graph`" (with RA30's other keys) |
| android-phone.md FR-UX-04 AC-2 | five items; `New` as AND-3 left it | first bullet: "the app bar is at the top and the bottom bar at the bottom, with `Menu`, `Search`, `New`, `Graph`, `Today` in that order;"; second bullet: "`New` is enabled and opens the type sheet (android-edit.md FR-VLT-05 AC-16), and `Graph` is never `aria-disabled`;" |
| android-phone.md FR-UX-04 AC-5 | graph nodes exempt | "**Exempt:** links and chips inside a note's running text, map nodes, and graph nodes and tag pills (they use the 24 px tap rule, android-graph.md FR-GRP-03 AC-12). Each exempt target's centre is at least 24 px from every other target's centre (WCAG 2.5.8), except graph nodes." |
| android-phone.md FR-UX-04 AC-1, AC-6; FR-UX-03 AC-58; FR-UX-05 AC-28; NFR-OTH-02 AC-26 | "every route of RA9" now includes `graph/<path>` and `graph` | wording unchanged; each test's route table gains `graph/Pages/Plán čtvrtletí.md` (graph vault) and `graph` |
| android-phone.md FR-UX-08 AC-28 | five items | first bullet: "On the device, `uiautomator dump` on `inbox` lists the nodes `Menu`, `Search`, `New`, `Graph` and `Today` in the bottom bar, each enabled, and `Back` in the app bar after one navigation." |
| android-phone.md FR-UX-08 AC-29 | five labels at font scale 2.0 | wording unchanged ("each bottom-bar label"); the test changes only if it lists four items |
| android-phone.md AR-03 AC-13 | the phone's command list | wording unchanged; the test's RA9 / RA11 table gains the graph route and FR-UX-03 AC-67's commands |
| android-phone.md "Out of scope", plan §8 line | the graph leaves "Not on the phone" | "… the graph's right panel and note tab (the full-screen graph is AND-5a, android-graph.md), Related notes, the Backlinks panel, object previews, …" |
| android-edit.md FR-UX-03 AC-60 | `PHONE_HIDDEN_COMMANDS` loses some `graph.*` ids | wording unchanged; the test's hidden set follows FR-UX-03 AC-67 (`graph.*` stays hidden except `graph.depth1…3`, `graph.recenter`, `graph.preset.apply`) |
| android-edit.md AR-03 AC-15 | the Android set | second bullet: "The Android command set is RA2's (as changed by AND-3 and AND-5a): `trash_restore`, `graph_neighbourhood` and `graph_presets_get` are in it (AP-2079; D-3000)." |
| android-shell.md RA2, group O | two commands leave; `graph_among` named | "O not in this version · `graph_presets_apply`, `graph_among` (until AND-5b, D-3001), `index_related`, `trash_delete`, `trash_empty` · plan §8; D-3000, D-3008" (`trash_restore` left with AND-3, AP-2079) |
| android-shell.md RA2, Android-only | the last note's two commands join (D-3030, D-3034) | "… AND-2 and AND-3 add theirs; AND-4 adds its twelve sync commands, …; AND-5a adds `android_last_note_set` and `android_last_note_get` (D-3030, D-3034)." |
| android-shell.md AR-03 AC-9 | the sets of RA2 | wording unchanged; the host test's `ANDROID` gains `graph_neighbourhood`, `graph_presets_get` |
| android-shell.md AR-03 AC-10 | `graph_neighbourhood` is no longer refused | "… `vault_pick_dir`, `app_quit`, `open_external`, `graph_presets_apply`." and "`vault_start`, `note_read`, `vault_recent` and `graph_neighbourhood` succeed (positive controls)." |
| Contract `android-phone.md` §7, §10 (not a criterion) | `PHONE_NOT_OFFERED` loses `graph/<path>`; `PHONE_HIDDEN_COMMANDS`' `graph.*` narrows | for the contract of AND-5a |

Expected not to change: FR-NAV-08 AC-3 (the graph's sheet is not a `dialog` `Preview: …`), FR-HOM-04 AC-1 (the graph route is not a landing), FR-SYN-06 AC-54, every desktop graph criterion (graph.md, graph-panel.md, graph-panel-g3.md, views.md part seven), and D-2891's Table for `view: graph` tabs.

---

## Trace: requirement → criteria

| Requirement | Criteria | Decisions and points |
| --- | --- | --- |
| FR-UX-04 | AC-12…AC-14 (3) | D-2833, D-3003; D-3023 |
| FR-GRP-01 | AC-57…AC-66 (10) | D-2833, D-3000, D-3002, D-3004, D-3005, D-3009, D-3013, D-905, D-913, D-915, D-978, D-985; D-3015…D-3017, D-3027 |
| FR-GRP-02 | AC-42, AC-43 (2) | D-3008, D-3013, D-2831; D-3024, D-3025 |
| FR-GRP-03 | AC-11…AC-13 (3) | D-2833, D-3006, D-3009; D-3018 |
| FR-GRP-05 | AC-12 (1) | D-2832; D-3028 |
| FR-GRP-06 | AC-13…AC-16 (4) | D-3007, D-3014, D-917, D-982, D-934; D-3019…D-3021, D-3026 |
| FR-GRP-07 | AC-7 (1) | D-2832, D-3013; D-3025 |
| FR-NAV-03 | AC-20 (1) | D-914, D-3007, D-3014 |
| FR-UX-03 | AC-67 (1) | D-2405 |
| AR-03 | AC-17 (1) | D-3000, D-3001, D-3008 |
| FR-UX-08 | AC-39, AC-40 (2) | D-3010; D-3022 |
| FR-UX-05 | AC-36 (1) | — |
| NFR-OTH-02 | AC-34 (1) | — |
| FR-SYN-06 | AC-65 (1) | D-3008, D-2855 |
| FR-STO-07 | AC-20 (1) | D-3013 |
| FR-SYN-03 / NFR-REL-02 | AC-49 (1) | D-915 |
| NFR-PERF-11 | AC-5 (1) | D-3011, D-2010 |
| FR-UX-01 | AC-12 [manual] (1) | — |

**36 new criteria, 35 automated, 1 [manual].** Two owner checks (OC-15, OC-16) are not criteria. T1: FR-GRP-02 AC-43, FR-SYN-06 AC-65. T2: FR-GRP-01 AC-57, AC-58, AC-62, AC-66, FR-GRP-03 AC-11, AC-12, FR-SYN-03 AC-49.

**Changes made on approval** (2026-12-09):
- **README:** a row for this file in `docs/acceptance/README.md`.
- **BRD:** the decisions D-3015…D-3029 (BRD v1.381); FR-GRP-01's and FR-UX-04's notes name the phone.
- **Earlier criteria:** the wording of the table above is applied in `android-phone.md`, `android-edit.md` and `android-shell.md`; the tests change in the build commit under one `AC-Test-Change` trailer (D-3029).
- **Plan:** `docs/plans/android-mvp-plan.md` §8 (the full-screen graph leaves "Not in this version").

Still to do:
- **Contract:** `docs/contracts/android-graph.md`: the `phone.graph` command and the last-note store, the empty route, the touch input module (`hitNode`, the tap classifier, pan and pinch), the preview sheet component, the phone's `PHONE_HIDDEN_COMMANDS` and `PHONE_NOT_OFFERED`, RA2's sets, the test hooks.

---

## Points for the owner (AP-2415…AP-2429 → D-3015…D-3029, accepted as recommended)

The owner accepted every recommendation on 2026-12-09 ("Accept all"): AP-2415…AP-2429 are D-3015…D-3029 in order (BRD v1.381). The table is kept as the record; the first column names each point's decision.

Raised while writing these criteria. Each criterion that depends on one names its decision. References inside the table use the decision numbers.

| AP → Decided | Point | Recommendation (decided) | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2415 → D-3015 | **Depth 1 above 59 on the phone, and the banner's number.** D-2833 says "at most 60 nodes"; D-3005 says "centre and depth 1 always kept" (D-978). They clash when a note has more than 59 direct neighbours: the hub's Široký has 160, so its depth-1 graph would draw 161. D-3005's banner text also fixes `60`, which is wrong whenever depth 1 alone is above 60. | **Keep D-978 as D-3005 says**: depth 1 is never cut, so such a graph draws more than 60 (no banner at depth 1, as on the Mac, where the result isn't truncated), and the banner shows the drawn number: `Showing <shown> of <n> · most connected first` (Široký at depth 2: `Showing 161 of 241 …`). No core change. | A strict 60: keep the centre and the 59 most connected depth-1 nodes (R111 rule 3's order), with the banner; needs a core flag, since the Mac's rule 2 never cuts depth 1 below 1,000 | FR-GRP-01 AC-62, RA28, RA30 |
| AP-2416 → D-3016 | **The empty graph page's route.** D-3002 needs a page with `Graph` current and Back working; plan §3 keeps `graph` (no path) not offered, and `graph/<path>` needs a path. | **The route `graph` (no path) is the empty page, on the phone only**; it is reached only from the bottom bar, adds a history entry and sends no request. The global graph (FR-GRP-04) would take the route later and replace this page. | No route: the empty state is drawn over the current route without a history entry (then `Graph` can't be current and Back is odd) | RA9, RA28, FR-GRP-01 AC-59, FR-UX-04 AC-12 |
| AP-2417 → D-3017 | **What "the last note" is.** D-2833 and the plan say "the last object opened on this phone in this vault" but not which routes count, whether it survives a restart, or what a rename does. | **The last of `note/<path>`, `daily/<date>` with a file, `tag/<key>` with a Tag file and media object pages shown on this phone, per vault, stored with path and `id` in private storage (the landing's `vault_last`, FR-HOM-04), so it survives a cold start.** The graph's own centres (`Center graph here`) don't count; `Open` from the sheet does. Drafts, templates (`_templates/`) and files in `.trash/` never count. A rename (same `id`) is followed; a trashed or deleted last note gives the empty page (D-3002). | Session-only memory (empty page after every restart); or the last graph centre instead of the last note | FR-GRP-01 AC-58, AC-59 |
| AP-2418 → D-3018 | **What a tap is, and how far "within 24 px" is measured.** D-3006 doesn't say from where (a pill can be 80 px wide, so its centre may be 40 px from a tap on it) or how a tap differs from a pan. | **A tap: one pointer that moves less than 8 px and lifts within 500 ms; longer is a long press (nothing), more movement a pan. The distance is from the tap point to the mark's on-screen box (0 inside), in CSS px at any zoom; the nearest mark within 24 px wins, ties by R121 order.** | Distance to the mark's centre (a tap on a long pill's end could miss it); a 24 px rule in layout units (shrinks when zoomed out) | RA29, FR-GRP-03 AC-11…AC-13 |
| AP-2419 → D-3019 | **The preview sheet's behaviour around the graph.** D-3007 fixes the size and the closing rules, not: its role; what happens when the selected node lies under it; where the zoom buttons go; whether pan and pinch close it; whether Back's close clears the selection. | **`complementary` `Preview` (not a `dialog`, so FR-NAV-08 AC-3 still holds); the canvas pans (zoom unchanged) so the selected mark is ≥ 24 px above the sheet; the zoom buttons move above the sheet while it is shown; pan and pinch keep it; Back closes it and clears the selection (as a tap on the canvas).** | Shrink the canvas above the sheet instead of overlaying it; Back closes the sheet but keeps the node highlighted | RA28, RA29, FR-GRP-06 AC-13, FR-NAV-03 AC-20, FR-UX-08 AC-40 |
| AP-2420 → D-3020 | **Taps inside the sheet.** On the Mac a click inside a preview opens the object (D-1165) and links in it are live. D-2833 says only `Open` opens. | **Nothing inside the sheet opens except `Open`**: links, chips and images in the body are drawn but inert; a drag scrolls the body. This avoids opening while scrolling the sheet. | Links in the body open their targets (a second way out of the graph) | RA29, FR-GRP-06 AC-14 |
| AP-2421 → D-3021 | **What the sheet shows.** Board G4 puts the connections on one line (`Idea · 6 connections · links to Učení z chyb`, lowercase); the Mac shows two lines (`<Type> · <n> connections`, then the D-982 phrase). D-3007 lists "the note's start" without saying how much, and nothing for tags, images and PDFs; it doesn't list the property strip. | **The Mac's two lines with their existing keys (no new string); the full body, scrolling inside the sheet, windowed as D-934; for a tag, image or PDF node what slice P's preview shows for that kind (`<n> objects` and chips, the image, the PDF card); no property strip (D-3007 doesn't list it).** | The board's single line (a new string); a fixed excerpt with `Open to read the rest`; the strip as on the Mac | FR-GRP-06 AC-14 |
| AP-2422 → D-3022 | **TalkBack's node names.** D-3010: `<title>, <type>, <n> connections` "with its depth in words", ordered "centre, depth 1 by priority, then by degree". The words aren't given; the order is close to R121's but not stated as it. The Mac also gives each node a description, which TalkBack would read after the name. | **The name `<title>, <Type>, <n> connections, <depth>` with `centre of the graph` or `<n> step(s) from the centre` (RA30, plural forms); the order is R121's (depth, degree, sort key); no description on the phone (the sheet gives the link phrase).** | Depth as `depth 1`, `depth 2`; keep the Mac's description too | RA30, FR-UX-08 AC-39 |
| AP-2423 → D-3023 | **The board's `More` (⋯) on the graph's app bar.** G2…G5 draw a `More` button; RA8 has `More actions` on notes only, and nothing for it to hold on the graph is drawn or decided. | **No `More actions` on the graph page.** | `More actions` with `Open <centre>` (another way to open the centre) | RA28, FR-UX-04 AC-13 |
| AP-2424 → D-3024 | **Choose-only presets: `Revert`, `Update`, unreadable files.** D-3008 rules out save and delete; on the Mac a modified preset also shows `Update` (a write) and `Revert` (no write). | **No `Update`, `Revert`, `Save as new preset…`, `Rename` or `Delete` on the phone; choosing the current preset again restores its types (as `Revert` does). An unreadable file lists `Default` and R119's line; a newer file's presets can be chosen.** | Keep `Revert` (machine-local only) | RA28, FR-GRP-02 AC-43 |
| AP-2425 → D-3025 | **`Size nodes by links` on the phone.** D-3013 keeps it per vault, so it must be settable, but board G5 doesn't draw it. | **A checkbox in the `Depth and filters` sheet after `Types`, as the Mac's filter column orders it (FR-GRP-02 AC-36).** | Always on, no control on the phone | RA28, FR-GRP-02 AC-42, FR-GRP-07 AC-7 |
| AP-2426 → D-3026 | **Back to an earlier centre, and rotation.** D-3014 covers Back after `Open`; Back after `Center graph here`, and a rotation while a graph is shown, aren't covered. | **Back to an earlier graph entry works as D-3014: same depth and filters, the camera fitted again, nothing selected. A rotation keeps the route, depth, filters, the selection and the sheet, and fits the camera to the new canvas.** | Restore the selection and camera of that entry (needs per-entry state, which D-3013 rules out for the camera) | FR-GRP-06 AC-15, FR-NAV-03 AC-20 |
| AP-2427 → D-3027 | **The first paint, `Fit` and the zoom range.** D-3013 says "each open fits" and the board names a `Fit` button; neither says whether a small graph is enlarged above 100 % to fill the phone, or which limits apply. | **As the Mac's full view (D-985, R245): zoom 25 %…400 % in steps of 1.25; the first paint and `Fit to screen` both fit every node with a 24 px margin, at most at 100 % (a small graph is centred, not enlarged).** | Fit at any scale up to 400 % (tiles drawn larger on the phone than on the Mac) | RA29, FR-GRP-01 AC-60, AC-63, AC-64, FR-GRP-06 AC-15 |
| AP-2428 → D-3028 | **Label ranks without hover.** R243's ranks include "the hovered or keyboard-focused node and its neighbours"; the phone has no hover, and TalkBack's focus isn't visible to the page as a keyboard focus. | **On the phone the step is skipped: the centre; the selected node and its neighbours; the other depth-1 nodes; the rest.** | Treat the TalkBack-focused node as hovered when the platform reports it | FR-GRP-05 AC-12 |
| AP-2429 → D-3029 | **AC-test changes for AND-5a.** The table "Existing criteria AND-5a changes" lists them (the bottom bar's five items, RA2 group O, AR-03 AC-10's refused list, the route tables). | **Approve them as one decision**; each changes in the build commit with the trailer named there. | Decide per test | the listed tests |
