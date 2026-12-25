# Contract: The local graph on the phone (slice AND-5a)

**Status: accepted, 2026-12-09** (owner: "Accept all"; CP-1…CP-4 → D-3030…D-3033, AF-1…AF-4 → D-3034, BRD v1.382).
The red tests are written from the ACs and this contract only (D-61).

Public interfaces of slice AND-5a, for the test author (D-61) and the build. ACs: `docs/acceptance/android-graph.md`
(approved; RA28…RA30; FR-UX-04 AC-12…AC-14, FR-GRP-01 AC-57…AC-66, FR-GRP-02 AC-42, AC-43, FR-GRP-03 AC-11…AC-13,
FR-GRP-05 AC-12, FR-GRP-06 AC-13…AC-16, FR-GRP-07 AC-7, FR-NAV-03 AC-20, FR-UX-03 AC-67, AR-03 AC-17, FR-UX-08 AC-39,
AC-40, FR-UX-05 AC-36, NFR-OTH-02 AC-34, FR-SYN-06 AC-65, FR-STO-07 AC-20, FR-SYN-03 AC-49, NFR-PERF-11 AC-5, FR-UX-01
AC-12, and the table "Existing criteria AND-5a changes"). Decisions: D-2830…D-2833 (slice GR), D-3000…D-3014 (plan
`docs/archive/plans/and-5-android-graph-plan.md`, BRD v1.380), D-3015…D-3029 (the ACs' AP-2415…AP-2429, BRD v1.381). Boards
`MobileGraph` / `MobileGraphDark` G1…G5 and the five-item bottom bar of `Mobile`, `Mobile2`, `MobileSync`.

Builds on [android-shell.md](android-shell.md) (AND-1: RA2, the command lists, the LA harness), [android-phone.md](android-phone.md)
(AND-2: the frame, `isPhone()`, the bridge, sheets, Back, the registry, the L5p and LA harnesses; "AND-2 §n" below),
[android-edit.md](android-edit.md) (AND-3: `PHONE_HIDDEN_COMMANDS`' exceptions, `New`, drafts; "AND-3 §n") and
[android-sync.md](android-sync.md) (AND-4). The graph itself is the desktop's: [v1-graph.md](v1-graph.md) §1…§6 (the
query, the route, state, requests, live updates) as amended by §19 (slice GR-1: marks, labels, layout, no kinds, no
List; "GR §19.n" below), and [v1-previews.md](v1-previews.md) for the preview body.

**What doesn't change.** The desktop (AR-03 AC-17's last bullet): every item below is chosen by `isPhone()` (AND-2
§4.1), a prop the desktop doesn't pass, or a pure function whose desktop results are unchanged. No file format change,
no new vault file, no restore point, no migration. The graph writes nothing to the vault on the phone: no
`graph_presets_apply` is ever invoked (it stays refused, §2.1), so `.tegg/graph.yml` is only read (D-3008). Its state
goes to the phone's `ui-state.json` (FR-STO-07) and, for the last note, to the vault's machine-local folder (§6.2,
D-3030). AND-5b (the Graph display on views, `graph_among`) is out of scope (D-3001).

## 1. Files

| Path | Owns |
| --- | --- |
| `app/ui/src/phone/graphTouch.ts` | **new**, pure (L1) and the installer: the tap classifier, `hitNode`, pan and pinch maths, the first-paint camera, the sheet lift (§4.1…§4.4), `installGraphTouch` (§8.4) |
| `app/ui/src/phone/lastNote.ts` | **new**, pure (L1): `lastNoteOf`, `lastNoteFor`, `graphTarget` (§4.5) |
| `app/ui/src/phone/graphNames.ts` | **new**, pure (L1): `phoneNodeName` (§4.6) |
| `app/ui/src/phone/PhoneGraphPage.tsx` | **new**: the routes `graph/<path>` and `graph` on the phone (§8) |
| `app/ui/src/phone/GraphSheet.tsx` | **new**: the non-modal preview sheet (§9) |
| `app/ui/src/phone/GraphFiltersSheet.tsx` | **new**: the `Depth and filters` sheet, an AND-2 `Sheet` (§10) |
| `app/ui/src/graph/useGraphQuery.ts` | **new**, extracted from `GraphPage.tsx` without behaviour change: the request lifecycle, the 300 ms loading rule, R110's states, live updates, the layout effect, presets reading (§8.6). `GraphPage.tsx` uses it with `cap: 150`; the phone with `cap: 60` |
| `app/ui/src/graph/GraphCanvas.tsx` | gains the props of §8.3 (`input`, `nodeName`, `nodeRole`); desktop defaults unchanged |
| `app/ui/src/graph/GraphFilters.tsx` | gains `commandPrefix` (§10.2); default `'graph'` keeps the desktop's ids |
| `app/ui/src/graph/PresetControl.tsx` | gains `readOnly` (§10.3) |
| `app/ui/src/phone/PhoneFrame.tsx` | the fifth bottom-bar item `Graph` (§7.1); `BarTab` gains `'graph'` |
| `app/ui/src/phone/routes.ts` | `PHONE_ROUTES` gains `graph`; `PHONE_NOT_OFFERED` loses `graph/<path>` (§3) |
| `app/ui/src/phone/commands.ts` | `PHONE_FRAME_COMMANDS` gains `phone.graph`; `phoneHidden`'s exceptions; the phone's graph commands (§11) |
| `app/ui/src/App.tsx` | on the phone, renders `PhoneGraphPage` for both routes; the shown object for §4.5; `android_last_note_set` (§6.2) |
| `app/ui/src/ipc/android.ts` | `ANDROID_EXCLUDED` loses `graph_neighbourhood`, `graph_presets_get` (§2.1) |
| `app/ui/src/ipc/client.ts` | `ipc.androidLastNoteGet()`, `ipc.androidLastNoteSet(path)` (§2.2, D-3030) |
| `app/ui/src/i18n/catalog.ts` | RA30's keys and §12's (§12) |
| `app/ui/src/phone/phone.css` | the graph page, the two sheets, the zoom group's lift (§8, §9) |
| `app/src-tauri/src/commands.rs` | `ANDROID` gains `graph_neighbourhood`, `graph_presets_get`; `ANDROID_ONLY` and `ANDROID` gain §2.2's two (§2.1) |
| `app/src-tauri/src/lib.rs` | `mod shellg1` compiled on every target; the mobile `generate_handler!` gains `shellg1::graph_neighbourhood`, `shellg3::graph_presets_get`, `mobile::android_last_note_get`, `mobile::android_last_note_set`; `repeatable_ui_mark` (§14.2) |
| `app/src-tauri/src/shellg1.rs`, `shellg3.rs` | `#[cfg(desktop)]` leaves `graph_neighbourhood` and `graph_presets_get`; stays on `graph_among` and `graph_presets_apply` |
| `app/src-tauri/src/mobile.rs` | `android_last_note_get`, `android_last_note_set` (§2.2) |
| `app/src-tauri/capabilities/android.json` | gains `allow-graph-neighbourhood`, `allow-graph-presets-get`, `allow-android-last-note-get`, `allow-android-last-note-set` |
| `app/src-tauri/build.rs` | lists §2.2's two commands |
| `crates/tegg-core/src/lib.rs` | `Core::record_last_note`, `Core::last_note` (§6.2), platform-neutral (AR-03) |
| `app/ui/test/phone-writes.ts` | `READ_COMMANDS` gains §2.2's two (§2.3) |
| `app/ui/test/fake-core.ts` | §2.2's two commands, `lastNotes`, `lastNote()` (§15.1) |
| `app/webkit/phone-graph-helpers.ts` | **new**: the L5p graph harness (§15.2) |
| `app/e2e-android/helpers/graph.ts` | **new**: the LA graph harness (§15.3) |

## 2. Commands

### 2.1 The lists (AR-03 AC-9, AC-17; RA2)

- `commands::ANDROID` gains `graph_neighbourhood` and `graph_presets_get`, in `DESKTOP`'s order (after `job_plan`,
  before `pins_get`), and §2.2's two at the end with `ANDROID_ONLY`. `DESKTOP` doesn't change.
- RA2 group O becomes `graph_presets_apply`, `graph_among`, `index_related`, `trash_delete`, `trash_empty` (android-shell.md
  RA2 as the ACs' change table words it). `ANDROID_EXCLUDED` (`app/ui/src/ipc/android.ts`) equals it in group O; its
  `QUIET` set loses `graph_presets_get` (no longer refused). `ANDROID_HIDDEN_COMMANDS` keeps `graph.open` and
  `panel.graph`.
- `shellg1` is compiled on every target; `graph_neighbourhood` and `graph_presets_get` lose `#[cfg(desktop)]`;
  `graph_among` and `graph_presets_apply` keep it, so the mobile handler can't reach them (a direct invoke answers Tauri's
  unknown-command error: AR-03 AC-17's device part, "same pid").
- `build.rs` already lists both graph commands; `capabilities/android.json` gains their permissions. The host test of
  AR-03 AC-9 ties lists, handlers, `build.rs` and capabilities together as before.

### 2.2 New Android-only commands (D-3030)

`Result<T, IpcError>`, camelCase DTOs. Both are machine-local, never touch the vault, and are classified as reads (§2.3).

| Command | Arguments | Returns |
| --- | --- | --- |
| `android_last_note_set` | `{ path: string }` | `()`. `Core::record_last_note(path)`: NFC; ignored (Ok, nothing written) unless `path` is an indexed object outside `_templates/` and `.trash/`; else writes `{ "path", "id" }` to `last-note.json` in the vault's machine-local folder (beside `last-opened.json`), atomically, only when it differs from the stored one |
| `android_last_note_get` | none | `LastOpenedDto \| null` (`{ path: string; id: string \| null }`, the existing DTO). `Core::last_note()`: the stored path if it is still indexed, else the indexed object with the stored `id` (an external rename), else `null` (trashed, deleted, never set, unreadable file). Never writes |

Client: `ipc.androidLastNoteSet(path)`, `ipc.androidLastNoteGet()`. The desktop never calls them (and doesn't register
them, `ANDROID_ONLY`).

### 2.3 Writes and reads ("zero writes", AND-2 §2.3)

`READ_COMMANDS` gains `android_last_note_get` and `android_last_note_set` (a private-storage writer, like `nav_opened`);
`WRITE_COMMANDS` is unchanged and still holds `graph_presets_apply`. "Zero writes" for this slice: the fake core's
`calls()` hold no `WRITE_COMMANDS` entry and no `graph_presets_apply`, `writesTo()` is empty and its files are unchanged
(L5p); the IPC log has none of them and the vault is untouched (LA). Private writes allowed: `ui_state_set`,
`nav_opened`, `android_last_note_set`, `perf_mark`.

### 2.4 The graph calls the phone makes

| Call | When | Arguments |
| --- | --- | --- |
| `graph_neighbourhood` | the route opens; a depth, type, `All`, `None`, `Show all types` or preset change; `Center graph here`; a debounced `vault:changed` (300 ms, not for a change of `.tegg/graph.yml` alone); `index:progress` `done` after `NotReady` | `{ req: { centre: <path, NFC>, depth: 1 \| 2 \| 3, hiddenTypes: string[], cap: 60, showAll: false } }`, no `hiddenKinds` key (D-2845, FR-GRP-01 AC-57) |
| `graph_presets_get` | the route opens; a `vault:changed` naming `.tegg/graph.yml` | none |
| `embed_load` / `tag_objects` | the preview sheet shows a node (slice P's `loadPreview` / `loadTag`) | as slice P |
| `index_path_by_id` | `CentreNotFound` with a known `objectId` (v1-graph §3) | as v1-graph §3 |
| `ui_state_set` | a committed depth, type, `All`, `None`, `Show all types`, `Size nodes by links` or preset change; never on opening the graph, never for zoom, pan or selection (D-3013) | `vaults[<vault path, NFC>].graph.full = nextGraphState(stored, patch)` (GR §19.5); `graph.panel` passed through untouched |
| `android_last_note_get` | a tap on `Graph` (or `phone.graph` run) on a route that shows no object (§4.5) | none |

`showAll` is always `false` on the phone; no control sets it (D-3005). The phone never calls `note_read`, `nav_opened`,
`graph_among`, `graph_presets_apply` or `index_related` for the graph or its sheets.

## 3. Routes (RA9 as changed)

- `graph/<path>`: offered on the phone (`PHONE_NOT_OFFERED` loses it). `parseRoute` normalizes `<path>` to NFC (v1-graph
  §3). The page is `PhoneGraphPage` (§8). History rules: opening it, `Center graph here` and the empty page's `Search`
  push an entry; an external rename of the centre replaces the entry (v1-graph §3, D-914); sheets, the preset menu,
  depth, filters, zoom and selection add none.
- `graph` (no path, D-3016): a new `PHONE_ROUTES` entry `{ id: 'graph', name: 'phone.graph', purpose: 'purpose.phone.graph',
  status: { built: true }, reqs: ['FR-GRP-01', 'FR-UX-04'], design: 'MobileGraph G1' }`. Reached only from the bottom
  bar (§7.1); sends no `graph_neighbourhood`. `ROUTES` (the desktop registry) doesn't gain it: on `macos` `graph` stays an
  unknown route.
- `main`'s name: `Graph` on both (`route.graph` / `phone.graph`, same text).
- `route-ready:graph/<path>` as v1-graph §3; `route-ready:graph` once the empty page has painted (AND-2 §12.3's
  repeating rule on Android).

## 4. Pure functions (L1, Vitest in Node)

No DOM at import time in these modules; `installGraphTouch` (§8.4) is the only DOM code in `graphTouch.ts`.

### 4.1 The tap classifier (RA29, D-3018)

```ts
export const TAP_SLOP = 8;        // px on screen: a move of 8 px or more is a pan
export const TAP_MAX_MS = 500;    // a press of 500 ms or more without a pan is a long press
export type Gesture = 'tap' | 'pan' | 'longPress' | 'pinch' | 'multiTap';
/** One pointer gesture as tracked from the first `pointerdown` to the last `pointerup` / `pointercancel`:
 *  `pointers` the most fingers down at once, `maxMove` the largest distance any finger got from where it went down
 *  (px on screen), `ms` from the first down to the last up. */
export function classifyGesture(g: { pointers: number; maxMove: number; ms: number }): Gesture;
```

`pointers ≥ 2`: `maxMove ≥ TAP_SLOP` → `'pinch'`, else `'multiTap'`. One pointer: `maxMove ≥ TAP_SLOP` → `'pan'`; else
`ms ≥ TAP_MAX_MS` → `'longPress'`; else `'tap'`. A second tap within 300 ms is classified on its own (no double-tap,
D-3009). L1 table: (1, 7.9, 499) tap; (1, 8, 100) pan; (1, 0, 500) longPress; (1, 3, 800) longPress; (2, 0, 120)
multiTap; (2, 40, 300) pinch.

### 4.2 The hit rule (FR-GRP-03 AC-12, D-3006, D-3018)

```ts
export const HIT_RADIUS = 24;     // px on screen, at any zoom
export type Pt = { x: number; y: number };
export type HitMark = { key: NodeKey; rect: Rect };   // `Rect` of graph/labels.ts: { left, top, right, bottom }, screen px
/** 0 inside or on the edge of `r`, else the Euclidean distance to its nearest edge or corner. */
export function rectDistance(p: Pt, r: Rect): number;
/** The key of the mark nearest to `p` among those within `radius` (≤ radius counts); ties keep the earlier mark in
 *  `marks`' order, which the caller gives in R121's order (`positionOrder`); `null` when none is within `radius`. */
export function hitNode(p: Pt, marks: readonly HitMark[], radius = HIT_RADIUS): NodeKey | null;
```

The marks are every node's `[data-node-mark]` `getBoundingClientRect()`, tag pills included. FR-GRP-03 AC-12's L1 table
is written against this signature.

### 4.3 Pan, pinch and zoom (FR-GRP-01 AC-63; D-985, D-3009, D-3027)

`View` is `GraphCanvas`'s `{ zoom, panX, panY }`; canvas-local points are px from the canvas's top-left; a layout point
`(x, y)` (relative to the canvas centre, §8.3) is drawn at `(w/2 + panX + x·zoom, h/2 + panY + y·zoom)`.

```ts
export type Size = { width: number; height: number };
export function panView(v: View, dx: number, dy: number): View;              // { ...v, panX: v.panX + dx, panY: v.panY + dy }
/** Two fingers from `from` to `to` (canvas-local): zoom = clamp(start.zoom × |to₀to₁| ⁄ |from₀from₁|) to
 *  [ZOOM_MIN, ZOOM_MAX]; the layout point under from's midpoint at `start` is drawn under to's midpoint. */
export function pinchView(start: View, from: readonly [Pt, Pt], to: readonly [Pt, Pt], size: Size): View;
```

```ts
/** The zoom buttons (D-3036 BP-11): zoom × `f` around the canvas centre, clamped to [ZOOM_MIN, ZOOM_MAX], pan scaled by
 *  the same factor; unlike `zoomCentre` it doesn't round, so one step is exactly × 1.25 from a fitted zoom. */
export function zoomStep(v: View, f: number, size: Size): View;
```

The zoom buttons call `zoomStep(v, ZOOM_STEP | 1/ZOOM_STEP, size)` (D-3036 BP-11; the desktop keeps `zoomCentre` of
`graph/canvasInput.ts`); the limits are `viewState.ts`' `ZOOM_MIN = 0.25`, `ZOOM_MAX = 4`, `ZOOM_STEP = 1.25`
(FR-GRP-01 AC-63: 125 %, 80 %, stops at 400 % and 25 %). `pinchView` uses `zoomAround` and then moves by the midpoints'
difference.

### 4.4 The first-paint camera and the sheet lift (D-3027, D-3019)

```ts
export const FIT_MARGIN = 24;
/** The camera of the first paint and of `Fit to screen`: the largest zoom ≤ `max` (default 1) at which every node's
 *  box (`nodeBox`, GraphCanvas.tsx: the mark with the centre's ring and its label, as the desktop's Fit measures) fits
 *  inside the canvas less `margin` on each side, never below ZOOM_MIN; the boxes' extent centred. */
export function fitCamera(positions: Map<NodeKey, Point>, boxes: Map<NodeKey, NodeBox>, size: Size, o?: { margin?: number; max?: number }): View;
/** D-3019: when a mark's bottom (canvas-local y at `v`) is lower than `sheetTop − margin`, the view moved up by the
 *  difference (zoom unchanged); else `v`. */
export function liftAboveSheet(v: View, markBottom: number, sheetTop: number, margin = 24): View;
```

`fitCamera` with a graph smaller than the canvas returns zoom 1 and the extent centred (a small graph is centred, not
enlarged). It is pure over `screenExtent` (GraphCanvas.tsx, exported).

**Coordinates of `fitCamera`** (D-3035 RT-10): `positions` are `layout()`'s output as it returns it (points in the
canvas's own frame, the canvas centre at `(size.width/2, size.height/2)`), not §8.3's centre-relative transforms. The
returned `View` is GraphCanvas's: a layout point `(x, y)` is drawn at `(w/2 + panX + (x − w/2)·zoom, h/2 + panY +
(y − h/2)·zoom)`, which is §8.3's rule applied to the node's transform `x − w/2`. So `fitCamera` measures the boxes'
extent around the canvas centre and returns the pan that centres that extent.

### 4.5 The last note and the `Graph` target (FR-GRP-01 AC-57…AC-59; D-2833, D-3002, D-3004, D-3017)

```ts
export type LastNote = { path: string; id: string | null };
/** What the route on screen shows, as the frame knows it once the page has loaded: `path` the object file (NFC) or
 *  null (a virtual day, a virtual tag page, a draft, a list page). */
export type Shown = { route: Route; path: string | null; id: string | null };
/** The object `Shown` counts as the last note: `note/<path>` (media object pages included), `daily/<date>` and `today`
 *  with a file, `tag/<key>` with a Tag file; never a path under `_templates/` or `.trash/`, never a graph route. */
export function lastNoteOf(s: Shown): LastNote | null;
/** The last note: the latest entry of `history` (oldest first) for which `lastNoteOf` isn't null, else `stored`. */
export function lastNoteFor(history: readonly Shown[], stored: LastNote | null): LastNote | null;
/** The bottom bar's `Graph` (D-2833): `stay` on `graph/<path>` and `graph` (D-3004); the shown object's graph; else
 *  the last note's (`last` as `android_last_note_get` resolved it); else the empty page. */
export function graphTarget(current: Shown, last: LastNote | null): { go: 'stay' } | { go: 'graph'; path: string } | { go: 'empty' };
```

The frame calls `android_last_note_set({ path })` each time `lastNoteOf(shown)` gives a path different from the last one
it sent in this session; it calls `android_last_note_get` on a `Graph` tap only when `lastNoteOf(current)` is null, and
uses the answer as `last`. L1 table (FR-GRP-01 AC-58, AC-59): `note/Pages/Plán čtvrtletí.md` → graph of it;
`daily/2026-10-07` with `Daily/2026-10-07.md` → that path; `tag/účty` with `Tags/Účty.md` → that path; `daily/2026-10-30`
(no file), `tag/nápad` (no file), `type/page`, `queries`, `search`, `inbox`, `settings`, `new/page` (draft) → the last
note; `note/_templates/Page/Šablona.md` → never counted; `graph/…` and `graph` → `stay`; no last note → `empty`.

### 4.6 Node names for TalkBack (FR-UX-08 AC-39, D-3022)

```ts
/** `phone.graph.nodeName` with `{title}` = displayTitle(node) (`#<name>` for a tag), `{type}` = typeNameOf(typeKey)
 *  (the singular name), `{connections}` = `graph.connectionsCount` with `degree`, `{depth}` =
 *  `phone.graph.depthCentre` at depth 0, else `phone.graph.depthSteps` with `count: depth`. */
export function phoneNodeName(node: GraphNodeDto): string;
```

Examples: `Plán čtvrtletí, Page, 9 connections, centre of the graph`; `Zaplatit fakturu, Task, 1 connection, 1 step
from the centre`; `Jana Nováková, Osoba, 3 connections, 2 steps from the centre`.

## 5. Core

- `Core::record_last_note(&self, path: &str)` and `Core::last_note(&self) -> Option<(String, Option<String>)>` (§2.2;
  `tegg-core`, no platform API, AR-03). `LAST_NOTE_FILE = "last-note.json"` beside `LAST_FILE`. `last_note` follows
  `last_opened`'s rules (D-132) except that a daily route string is never stored or returned. L4 test:
  `crates/tegg-core/tests/ac_android_graph.rs` (`fr_grp_01_ac58_…`: set, rename by `id`, trash → None, template ignored,
  per vault).
- `tegg-index`'s query is unchanged; the phone's `cap: 60` uses R111's rules (D-978, D-3015). L4: FR-GRP-01 AC-62's kept
  sets in `crates/tegg-index/tests/ac_graph_gr.rs` (§17).
- No new event.

## 6. Machine-local state

### 6.1 `ui-state.json` (FR-STO-07 AC-20; D-3013)

Under `vaults[<the vault's on-disk path, NFC>].graph.full` exactly the keys of GR §19.5: `depth`, `hiddenTypes`,
`sizeByLinks`, `preset`, each written only when the user changed it (`nextGraphState`, which drops `view` and
`hiddenKinds`, D-2855). Read: missing `depth` → 1, missing `hiddenTypes` → `[]`, `sizeByLinks` missing or not a boolean
→ true (D-2832). Never written on the phone: `graph.panel`, the zoom, the pan, the selection, the sheet, the last centre.
The preview mode (`preview.mode`) is read by nothing on the phone's graph (FR-GRP-03 AC-11).

### 6.2 The last note (D-3030; D-3017)

`<vault local dir>/last-note.json` = `{ "path": <NFC>, "id": <string | null> }`, one per vault, in the app's private
storage (AND-1's `files_dir` layout). Written only by `android_last_note_set`; read only by `android_last_note_get`.

## 7. The frame (RA8 as changed)

### 7.1 The bottom bar (FR-UX-04 AC-12; D-2833, D-3003)

`nav[aria-label="Main"]` holds five `button.phone-tab`s in this order, each an `Icon` and `span.phone-tab-label`
(`aria-hidden`), named by `aria-label`:

| Item | `data-command` | Icon | Notes |
| --- | --- | --- | --- |
| `Menu` | `phone.menu` | `sidebar` | unchanged |
| `Search` | `goto.search` | `search` | `aria-current="page"` on `search` |
| `New` | `object.new` | `plus` | unchanged (AND-3) |
| `Graph` | `phone.graph` | `graph` | **new**; never `aria-disabled`; `aria-current="page"` on `graph/<path>` and `graph`; tap → §7.2 |
| `Today` | `daily.today` | `calendar` | `aria-current="page"` on today's daily route |

The bar's existing rules stay: ≥ 48 × 48 px hit areas, labels whole in at most two lines at 360 px (`.phone-tab-label`
may wrap; `scrollWidth ≤ clientWidth`), hidden while the keyboard or a full-screen map is shown. `PhoneFrame` gains
`onGraph: () => void`; `BarTab` is `'search' | 'today' | 'graph' | null`.

### 7.2 What `Graph` does

`phone.graph`'s run and the tap: `graphTarget(current, last)` (§4.5) → `stay`: nothing (no history entry, no request,
camera, selection and sheets kept, D-3004); `graph`: `go({ id: 'graph/<path>', param: path })` as a new entry;
`empty`: `go({ id: 'graph' })` as a new entry. No `nav_opened` (D-138). The route `Graph` was tapped on is what Back
returns to (AND-2 §8.5).

### 7.3 Absent on the graph routes

No `More actions` (D-3023). RA28's absent parts are not in the DOM (§8.7).

## 8. The graph page (`PhoneGraphPage`, RA28)

### 8.1 The app bar

- `Back` as AND-2 §8.2 (`nav.back`).
- `PageHeading`: `h1` `Graph` (`phone.graph`, `tabIndex=-1`, the shared heading ref of D-130).
- `p[data-graph-subtitle][data-user-content]`, portalled into the title slot after the `h1`: `phone.graph.subtitle`
  `{title} · {count}` where `{count}` is `graph.count` (n objects) or, when `result.truncated`, `graph.countTruncated`
  (`{shown}` = drawn nodes, `{count}` = `result.total`, both with the region's grouping); with `result.hidden > 0` the key
  is `phone.graph.subtitleHidden` `{title} · {count} · {hidden}` (`graph.hidden`). `{title}` is the centre's
  `displayTitle`. Absent on the empty page.

### 8.2 The control row and the banner

- `div.phone-graph-controls` directly under the app bar, in `main`: `div[role="group"][aria-label="Depth"]` with three
  `button`s `1`, `2`, `3` (`aria-pressed`, `data-command="graph.depth1"`…`"graph.depth3"`); at the right
  `button` `Filters` (`graph.filtersButton`; `data-command="phone.graph.filters"`, `aria-haspopup="dialog"`,
  `aria-expanded` while §10's sheet is open). In R110's no-links and deleted states the depth buttons and `Filters` are
  `aria-disabled="true"` and do nothing.
- The banner, only while `result.truncated`: `div[role="status"][data-graph-banner]` between the control row and the
  canvas, text `phone.graph.capped` (`{shown}` = drawn nodes, `{count}` = `result.total`, grouped by the region,
  D-3015) and `button` `Filters` (`phone.graph.filters`, opens §10). Nothing else.

### 8.3 The canvas (`GraphCanvas` with `input: 'touch'`)

The page's canvas box `div[data-graph-canvas]` fills from the control row's (or the banner's) bottom to the bottom bar's
top, the viewport's full width; `main` doesn't scroll on the graph routes. `size` is that box's `clientWidth ×
clientHeight` and doesn't change while the preview sheet shows (the sheet overlays it, D-3019).

`GraphCanvas` gains (desktop defaults in brackets):

| Prop | Phone | Effect |
| --- | --- | --- |
| `input?: 'mouse' \| 'touch'` (`'mouse'`) | `'touch'` | No `onPointerDown/Move/Up` pan of its own, no `onDoubleClick`, no hover handlers; `pointed` (hover or focus) is always `null`, so no hover step in the label ranks (D-3028), no focus highlight and no label icon; the `svg` gets `touch-action: none` |
| `nodeName?: (n) => string` (`graph.a11y.name`) | `phoneNodeName` (§4.6) | each node's `aria-label` |
| `nodeRole?: 'img' \| 'button'` (`'img'`) | `'button'` (D-3032) | each node's `role` |
| `describe` | not passed | no `aria-description` on nodes (D-3022) |
| `onKey` | not passed | no roving tab stop, no focus ring (no keyboard map, D-2405); every node `tabindex="-1"` |
| `help` | not passed (D-3034) | no `aria-description` on the canvas (`graph.canvas.help` isn't used on the phone) |

Unchanged from GR §19.7: `svg.graph-svg[role="group"]` named by `graph.canvas` (or `graph.noLinks.canvas`); one
`g[data-graph-node]` per node with `data-path`, `data-type`, `data-depth`, `data-size-step`, `data-node-key`,
`data-shape`, `data-mode`, `data-selected="true"`, `data-dimmed="true"`, and inside it `[data-node-mark]`,
`[data-icon]` (tiles), `[data-centre-ring]`, `[data-selection-ring]`, `[data-graph-label]` (`data-label-shown`,
`data-label-rank`); `line[data-graph-edge]` with `data-a`, `data-b`, `data-kinds`, `data-style`, `data-edge-tier`,
`data-highlighted`, `data-dimmed`. Marks, labels and edges are GR's (`buildModel(result, { sizeByLinks, scale: 'full' })`;
pills 26 px). The node elements are in R121's order (`positionOrder(result)`) in the document (FR-UX-08 AC-39).

**Coordinates** (for FR-GRP-01 AC-63, AC-64): a node's `transform="translate(x y)"` is its layout position relative to
the canvas centre, i.e. `layout(buildModel(result, { sizeByLinks, scale: 'full' }), size)`'s point minus
`(size.width/2, size.height/2)`; the content group's `transform="translate(tx ty) scale(z)"` has `tx = width/2 + panX`,
`ty = height/2 + panY`, `z = zoom`. No phone-only layout and no `previous` on a first paint (D-913, D-2835).

### 8.4 Touch input (`installGraphTouch`, RA29)

```ts
export function installGraphTouch(o: {
  svg: () => SVGSVGElement | null;
  view: () => View;
  setView: (v: View) => void;
  /** Every mark's screen rectangle, in R121's order (§4.2). */
  marks: () => HitMark[];
  /** A tap's result: a node key, or null for empty canvas. */
  onTap: (key: NodeKey | null) => void;
}): () => void;
```

- Listens on the `svg` to `pointerdown`, `pointermove`, `pointerup`, `pointercancel` of every `pointerType` (tests use
  `touch`), with pointer capture; `preventDefault` on the moves so the WebView neither scrolls nor zooms the page
  (`visualViewport.scale` stays 1).
- One finger: once `maxMove ≥ TAP_SLOP` the gesture is a pan and every move applies `panView` from the down point (all
  marks move by the finger's vector; layout positions never change; selection and sheet stay). On up,
  `classifyGesture`: `tap` → `onTap(hitNode(upPoint, marks()))`; `longPress` → nothing.
- Two fingers: `pinchView` from the two down points on every move; the gesture never selects; lifting one finger ends
  the pinch (the remaining finger doesn't pan until it lifts and goes down again).
- **Clicks.** A `click` that follows a pointer sequence handled here (within 700 ms of its `pointerup`) is stopped in
  the capture phase. A `click` with no such sequence before it (TalkBack's activation, a bare `dispatchEvent`) on a
  `[data-graph-node]` selects that node (FR-UX-08 AC-40); elsewhere on the canvas it does nothing.
- The AND-2 frame's long-press rules (no context menu, the click after a long touch dropped) stay in force.

### 8.5 Selection and the camera

- `onTap(key)`: a key selects that node (`data-selected`, GR's highlight, R244) and shows or moves the preview sheet
  (§9); `null` clears every `data-selected`, `data-dimmed`, `data-highlighted` and closes the sheet. The same tap on the
  selected node keeps it selected.
- First paint and every new entry (a new centre, Back to an entry, D-3014, D-3026): `fitCamera(…)`, nothing selected,
  no sheet. A depth or filter change keeps the camera and keeps the selection while the node is still drawn (D-915: a
  node gone clears it and closes the sheet). Rotation: route, depth, filters, selection and sheet kept; the layout runs
  for the new size with `previous` (positions relative to the centre kept) and the camera is `fitCamera` again (D-3026).
- `Zoom in` / `Zoom out` (`graph.zoomIn` / `graph.zoomOut` labels, `data-command="phone.graph.zoomIn"` /
  `"phone.graph.zoomOut"`), `Fit to screen` (`graph.fit`, `phone.graph.fit`): icon buttons ≥ 48 × 48 px in
  `div[data-graph-zoom]` at the canvas's bottom right (16 px from its right and bottom edges); `aria-disabled` in the
  deleted state. While the preview sheet shows, `[data-graph-zoom]`'s bottom is 8 px above the sheet's top (D-3019).
- When a node is selected and its mark's bottom would be within 24 px of the sheet's top or under it, the view is
  `liftAboveSheet` (once per selection and when the sheet's height changes).

### 8.6 Requests, states, live updates

`useGraphQuery` holds GraphPage's §6 behaviour (one request in flight, late answers dropped, `Cancelled` ignored,
`NotReady` keeps the loading state, or for a live update the graph on screen (D-3594), until `index:progress` `done`,
D-990, D-1005), with `cap: 60`,
`showAll: false`. States in the canvas box's place (R110, part four):

| State | DOM |
| --- | --- |
| No links | the canvas with the centre alone and `p.graph-state` `No links yet` (`graph.noLinks`); controls `aria-disabled` |
| All hidden | `div.graph-state`: `graph.allHidden.types` and `button` `Show all types` (`data-command="phone.graph.showAllTypes"`), which writes `hiddenTypes` = the unknown keys only (as the desktop) |
| Loading | after 300 ms without an answer, not for a live update of the graph on screen (D-3594): `div[role="status"]` `Building the graph…` (`graph.loading`) |
| Deleted | `div[role="status"].graph-deleted`: `This object was deleted` as text (the `h1` stays `Graph`), `graph.deleted.trash` / `graph.deleted.gone`, `button` `Back` (`graph.back`, `data-command="nav.back"`); depth, `Filters` and zoom `aria-disabled` |
| Error | `p[role="alert"]` `Couldn't draw the graph. Try again.` (`graph.error`, D-2903) |

Live updates: v1-graph §6 and FR-GRP-01 AC-66 (debounce 300 ms, equal result → no redraw, layout with `previous`, a
renamed centre followed by `objectId` with `replace`). Perf marks `graph-request` / `graph-ready` as v1-graph §6.

### 8.7 Absent on the phone's graph (RA28)

Not in the DOM: `Recenter` (as a toolbar button), the hint line (`graph.hint.*`), `Show all`, `Depth <d> · <m>`,
`Filter types…`, the filter column (`complementary` `Graph filters`), `Connections`, the `View` switch and any List,
`Save as new preset…`, `Update`, `Rename`, `Delete`, `Revert`, `Open full view`, `[data-hover-ring]`, `More actions`,
`Local graph of` (the desktop heading), the desktop's preview column (`complementary` `Preview` is only §9's sheet).

### 8.8 The empty page (route `graph`, D-3002, D-3016)

In `main`: `p` `Open a note to see its graph.` (`phone.graph.empty`) and `button` `Search` (`phone.search`,
`data-command="goto.search"`), which pushes `search`. The `h1` `Graph` is in the app bar; no subtitle, control row,
banner, canvas, zoom group or sheet. Back returns to the route `Graph` was tapped on.

## 9. The preview sheet (`GraphSheet`, FR-GRP-06 AC-13…AC-16; D-3007, D-3019…D-3021)

### 9.1 DOM

```
aside[aria-label="Preview"][data-graph-sheet]                       role complementary; never aria-modal, nothing inert
  header.graph-sheet-head
    span[data-icon]                                                 the type icon (slice P's HeaderIcon rules; `#` tile for a tag)
    h2[tabindex="-1"][data-user-content]                            the title (slice P's previewTitle)
    p[data-sheet-line="1"]                                          `graph.preview.connections` (<Type> · <n> connections)
    p[data-sheet-line="2"][data-user-content]                       connectionPhrase (D-982); absent for the centre
  article[data-sheet-body][aria-label="Content of <title>"]         slice P's `PreviewBody` (windowed, D-934); own scroller
  footer.graph-sheet-actions
    button "Center graph here"  data-command="graph.recenter"       aria-disabled for the centre and a tag without a file
    button "Open"               data-command="phone.graph.open"     name `preview.openShort`; aria-disabled when the model is `gone`
```

No property strip, no `Close`, no `Back` inside, no resize handle, no hint (D-3021). The model comes from slice P's
`loadPreview` (`embed_load`) or `loadTag`; the body is what slice P's preview shows for that kind (a note's full body,
an image, a PDF card, a tag's `<n> objects` and chips).

### 9.2 Layout

Fixed at the bottom of the viewport, its bottom at the bottom bar's top, full width, `max-height: 45vh` measured as
`0.45 × innerHeight`; its height is its content's up to that. The body scrolls inside (`overflow-y: auto`,
`touch-action: pan-y`); a drag on the sheet never reaches the canvas and never changes the sheet's height. The canvas
above stays drawn and takes taps.

### 9.3 Behaviour

- **Inert body** (D-3020): a capture-phase `click` listener on `[data-sheet-body]` and the header calls
  `preventDefault()` and `stopPropagation()`; links, chips and images are drawn but open nothing.
- `Open` (`phone.graph.open`): the selected node's target as the desktop's `GraphNav.open` (note → `note/<path>`, daily
  file → `daily/<date>`, tag → `tag/<key>`, image or PDF object → `note/<path>`), a new history entry; the opened page
  calls `nav_opened` as it always does (one). Focus moves to the opened page's `h1` (D-130).
- `Center graph here` (`graph.recenter`): pushes `graph/<path>` (D-914); the new entry starts per §8.5 (nothing
  selected, no sheet, depth and filters kept, camera fitted); once drawn, focus moves to the new centre's node.
- Live (FR-GRP-06 AC-16): a `vault:changed` naming the selected node's file reloads the model (body and title) and the
  next result updates the lines; the body's `scrollTop` and the selection stay.
- **Focus** (FR-UX-08 AC-40): a selection by activation (§8.4's bare `click`) moves the focus to the sheet's `h2`
  (`preventScroll`); a selection by a touch tap doesn't move the focus. Closing the sheet by Back returns the focus to
  the selected node's element when the focus was inside the sheet or on that node.
- **Back** (RA29): the sheet registers an AND-2 layer (`pushLayer`) while shown; its close clears the selection.

## 10. The `Depth and filters` sheet (`GraphFiltersSheet`, FR-GRP-02 AC-42, AC-43; D-3008, D-3024, D-3025)

### 10.1 DOM

An AND-2 `Sheet` titled `Depth and filters` (`graph.panel.filters`): `div[role="dialog"][aria-modal="true"]`, scrim,
the head's `h2` and `Close` (`phone.close`, `phone.sheet.close`; see D-3034), body in this order:

1. `div[role="group"][aria-label="Depth"]` with `button`s `1`, `2`, `3` (`aria-pressed`, `graph.depth1…3`), the same
   state as the control row's;
2. the preset row: `span` `Preset` (`graph.preset.label`) and `PresetControl` with `readOnly` (§10.3);
3. `GraphFilters` with `commandPrefix: 'phone.graph'` (§10.2): the fieldset `Types` (`All`, `None`, one checkbox per
   type named `<Plural> <count>`, swatch, plural name and count, in FR-GRP-02 AC-1's order);
4. `checkbox` `Size nodes by links`.

Changes apply at once behind the sheet (the canvas redraws under the scrim). Opening and closing add no history entry;
closing (`Close`, scrim, Back, Esc) returns the focus to the `Filters` that opened it. The preview sheet and the
selection, if any, stay under the modal sheet (inert while it is open).

### 10.2 `GraphFilters.commandPrefix`

`'graph'` (default): today's ids. `'phone.graph'`: `All` `phone.graph.types.all`, `None` `phone.graph.types.none`, a
type checkbox `phone.graph.type:<key>` (the type key, NFC; `tag` for Tags), `Size nodes by links`
`phone.graph.sizeByLinks`. Nothing else changes.

### 10.3 `PresetControl.readOnly`

- The button `Preset: <name>` (`graph.preset.button`, `data-command="graph.preset.apply"`, `aria-haspopup="menu"`), the
  visible ` · modified` and `aria-description` `Modified` when `isModified` (GR §19.4.5). No `Update`, no `Revert`.
- The menu `div[role="menu"][aria-label="Presets"]`, placed inside the viewport and the insets, items ≥ 48 px: `Default`
  (with `built-in`), then each preset of the file in its order, each `div[role="menuitemradio"][aria-checked]` with
  `data-command="phone.graph.preset:<n>"` (n from 1 = `Default`, in menu order). No separator, `Save as new preset…`,
  `Update`, `Rename`, `Delete`, `Revert`. With an unreadable file: `Default` and `graph.preset.unreadableLine` (or
  `.unreadable`) as `role="presentation"` text; with a newer file the presets are listed and can be chosen.
- Choosing an item: `applyPreset(view, preset)` → one `ui_state_set` (`preset`, `hiddenTypes`; `Default` removes
  `preset` and sets `hiddenTypes: []`), the menu closes, the focus returns to the button. Choosing the current preset
  again restores its types (D-3024). Never `graph_presets_apply`.
- The menu registers an AND-2 layer: Back and Esc close it first (RA29).

## 11. Commands (FR-UX-03 AC-67; AND-2 §10, AND-3 §13.2)

### 11.1 Hidden and shown

`PHONE_HIDDEN_COMMANDS` is unchanged: it keeps `graph.*` and `panel.*`, so `graph.open`, `graph.preset.save`,
`graph.preset.update`, `graph.preset.revert`, `graph.preset.rename`, `graph.preset.delete`, `graph.lowerDepth`,
`graph.showAll`, `graph.filterTypes` and `panel.graph` stay hidden. `phoneHidden(id)` gains the exceptions
`PHONE_GRAPH = ['graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter', 'graph.preset.apply']` (registered by
the desktop list only on `graph/<path>`, as today). `NO_PHONE_GOTO` keeps `goto.graph`.

### 11.2 The phone's graph commands

`PHONE_FRAME_COMMANDS` gains `phone.graph`. The phone's own list (`own(ctx)`) gains:

| Id | Registered | Run (= the control's tap) | Title key |
| --- | --- | --- | --- |
| `phone.graph` | every route with a vault | §7.2 | `cmd.phone.graph` |
| `phone.graph.filters` | `graph/<path>` | opens §10 | `cmd.phone.graph.filters` |
| `phone.graph.zoomIn`, `phone.graph.zoomOut`, `phone.graph.fit` | `graph/<path>` | §8.5 | `cmd.phone.graph.zoomIn`, `.zoomOut`, `.fit` |
| `phone.graph.types.all`, `phone.graph.types.none` | `graph/<path>` | `All` / `None` | `cmd.phone.graph.typesAll`, `.typesNone` |
| `phone.graph.type`, `phone.graph.type:<key>` | `graph/<path>`; the keyed forms for the types the page lists | toggles that type (bare: the first row) | `cmd.phone.graph.type` |
| `phone.graph.sizeByLinks` | `graph/<path>` | toggles it | `cmd.phone.graph.sizeByLinks` |
| `phone.graph.showAllTypes` | `graph/<path>` | `Show all types` | `cmd.phone.graph.showAllTypes` |
| `phone.graph.open` | `graph/<path>` | `Open` of the selected node; nothing without one | `cmd.phone.graph.open` |
| `phone.graph.preset`, `phone.graph.preset:<n>` | `graph/<path>`; the numbered forms for the listed presets | chooses that preset (bare: `Default`) | `cmd.phone.graph.preset` |

**Keyed and numbered ids** (D-3035 RT-12): a type row's checkbox carries `phone.graph.type:<key>`, `<key>` the type
key as `typeCounts` gives it (NFC; `tag` for Tags); a preset menu item carries `phone.graph.preset:<n>`, numbered from 1
in menu order, `Default` = 1, then the file's presets in their order (§10.3). A run of a keyed or numbered id has the tap
of the control carrying it; while the control isn't shown, the bare id's rule applies.

Each runs through `actions.phone(id)`, which `PhoneGraphPage` handles while shown (its `commandRef`). On the phone,
`graph.depth1…3` set the depth (both groups follow), `graph.recenter` is `Center graph here` for the selected node, and
`graph.preset.apply` opens §10 if closed, then the `Presets` menu. The keyed forms come from
`actions.phoneGraphStatus?.(): { types: string[]; presets: number }`; without it (an L1 context) only the bare ids are
listed. The empty page's `Search` carries `goto.search`, the deleted state's `Back` `nav.back`, the filters sheet's
`Close` `phone.sheet.close`. Graph nodes carry no `data-command` (exempt, as map nodes).

### 11.3 Palette keys

None: the phone has no palette and no keyboard map for the graph (D-2405).

## 12. Strings (RA30; NFR-OTH-02 AC-34)

All in `app/ui/src/i18n/catalog.ts`; no literal in `app/ui/src/phone/` (AC-1's L0 rule).

| Key | English |
| --- | --- |
| `phone.graph` | `Graph` |
| `phone.graph.empty` | `Open a note to see its graph.` |
| `phone.graph.capped` | `Showing {shown} of {count} · most connected first` |
| `phone.graph.nodeName` | `{title}, {type}, {connections}, {depth}` |
| `phone.graph.depthCentre` | `centre of the graph` |
| `phone.graph.depthSteps` | `{ one: '{count} step from the centre', other: '{count} steps from the centre' }` |
| `phone.graph.subtitle` | `{title} · {count}` (contract choice, §20) |
| `phone.graph.subtitleHidden` | `{title} · {count} · {hidden}` |
| `purpose.phone.graph` | `The local graph of an object and its links.` |
| `cmd.phone.graph` | `Open the graph` |
| `cmd.phone.graph.filters` | `Graph: Depth and filters` |
| `cmd.phone.graph.zoomIn` / `.zoomOut` / `.fit` | `Zoom in on the graph` / `Zoom out of the graph` / `Fit the graph to the screen` |
| `cmd.phone.graph.typesAll` / `.typesNone` | `Graph: Show all types` / `Graph: Hide all types` |
| `cmd.phone.graph.type` | `Graph: Show or hide a type` |
| `cmd.phone.graph.sizeByLinks` | `Graph: Size nodes by links` |
| `cmd.phone.graph.showAllTypes` | `Graph: Show all types` |
| `cmd.phone.graph.open` | `Graph: Open the selected object` |
| `cmd.phone.graph.preset` | `Graph: Choose a preset` |

`{shown}` and `{count}` in `phone.graph.capped` are formatted with `fmt` (`viewState.ts`: `Intl.NumberFormat(region)`):
`1,361` (en-US), `1 361` (cs). The Czech test catalog gives `phone.graph.depthSteps` `one`, `few`, `other`. RA30's
reused keys are used unchanged (`graph.preview.label`, `graph.panel.filters`, `graph.zoomIn`, …).

## 13. Accessibility (FR-UX-08 AC-39, AC-40; D-3010, D-3022)

- Node names per §4.6; no `aria-description` on nodes; `role` per D-3032; `tabindex="-1"` on every node (focusable, not
  a tab stop). A cut label never changes a name.
- Controls: `Depth` groups with `aria-pressed` buttons, `Filters` (`aria-haspopup="dialog"`, `aria-expanded`), the three
  zoom buttons named by `graph.zoomIn`, `graph.zoomOut`, `graph.fit`.
- Focus: §9.3 (activation → the sheet's `h2`; Back → the node; `Center graph here` → the new centre's node; `Open` → the
  page's `h1`); §10.1 (the sheet returns the focus to `Filters`).

## 14. Test hooks and perf marks

### 14.1 In the page (`window.__TEGG_TEST__`, Android, in-memory)

| Hook | Does |
| --- | --- |
| `graphCamera(): { zoom, panX, panY, width, height } \| null` | the shown canvas's `View` and size; `null` off the graph route |
| `graphFirstCamera(): { zoom, panX, panY } \| null` | `fitCamera` for the drawn result and the current canvas size (what a fresh first paint would give) |
| `route(): string` | the shown route as its route string (`routeString`, NFC): `graph/<path>`, `graph`, `note/<path>`, `search`, …; on every route, not only the graph's (D-3035 RT-1) |
| `systemBack()`, `run(id)`, `insets(…)` | AND-2 §12.2, unchanged; `run` covers §11.2's ids |

### 14.2 Perf marks (NFR-PERF-11 AC-5; D-3011)

On Android (`cfg(mobile)`), `graph-request` and `graph-ready` are repeatable marks (`repeatable_ui_mark`), written on
every request and every drawn result; the desktop keeps once-per-process. A run's duration is `graph-ready.ms −
graph-request.ms` of the same request (pairs in order). `route-ready:graph/<path>` and `nav-start:graph/<path>` repeat
as AND-2 §12.3.

### 14.3 On the device

The IPC log (AND-2 §12.1) shows the graph calls by name. `TEGG_ROUTE=graph/<path>` in `test-env.json` opens a graph
route at start, as any route.

## 15. The harnesses

### 15.1 Fake core (`app/ui/test/fake-core.ts`)

- `graph_neighbourhood`, `graph_presets_get` answer on Android as on the desktop (the reference walk, `graphDelay`,
  `graphNotReady`, `graphCalls()`, `fake-presets.ts`); `graph_presets_apply` and `graph_among` never arrive (the
  client refuses them).
- `FakeOptions.lastNotes?: Record<string /* vault path, NFC */, { path: string; id: string | null }>`;
  `android_last_note_set` stores `{ path, id }` for the open vault when `path` is a vault file outside `_templates/` and
  `.trash/` (the id from its frontmatter), else ignores it; `android_last_note_get` answers the stored path if the file
  exists, else the file whose frontmatter `id` equals the stored id, else `null`. Handle: `lastNote(vaultPath?)`.
- `ui_state_get` / `ui_state_set` keep `vaults` as today; `uiState()` reads it.

### 15.2 L5p (`app/webkit/phone-graph-helpers.ts`)

On top of `phone-helpers.ts` and `graph-helpers.ts` (node-key helpers, `writeCutNotes`, `make-hub` through
`graphVault({ hub: true })`):

- `GRAPH_VAULT_PATH = '/storage/emulated/0/Documents/Graf'`; `GRAPH_NOW = '2026-10-28T10:00:00+01:00'` (graph.md's
  clock), region `en-US`, Europe/Prague.
- `startPhoneGraph(page, o: PhoneOptions & { hub?: boolean; long?: boolean; presets?: 'valid' | 'unknown-keys' | 'entries' | 'invalid-yaml' | 'newer-version'; graph?: GraphState; second?: boolean; lastNotes?: … })`:
  `startPhone` with the graph vault (+ `new-empty/.tegg/`), `ui-state.json` without a `graph` entry and with
  `preview.mode: 'click'` unless `graph` / `uiState` say otherwise; `long` writes **Dlouhý záznam** (the ACs' runtime
  note); `second` registers `tests/fixtures/vaults/shell/` in `dirs` and `recent`.
- Locators: `graphBarButton(page)`, `subtitle(page)` (`[data-graph-subtitle]`), `controlDepth(page)`,
  `sheetDepth(page)`, `filtersButton(page)`, `banner(page)`, `canvasBox(page)`, `zoomGroup(page)`, `previewSheet(page)`
  (`getByRole('complementary', { name: 'Preview' })`), `filtersSheet(page)` (`sheet(page, 'Depth and filters')`),
  `presetMenu(page)`, `emptyPage(page)`.
- Actions and reads: `tapAt(page, x, y)` (synthetic `touch` pointer events, `touchDrag` with 0 movement and ≤ 100 ms),
  `tapNode(page, path, offset?)`, `doubleTap(page, at, gapMs)`, `twoFingerTap(page, at)` (Chromium CDP), `markRects(page)`
  (`[data-node-mark]` rectangles by node key, R121 order), `layoutPositions(page)` (§8.3's transforms by node key),
  `camera(page)` / `firstCamera(page)` (§14.1), `nodeNames(page)` (computed accessible names in document order).
- `phone-helpers.ts` changes (D-3029): `barButton`'s names gain `'Graph'`; `NOT_OFFERED` loses `'graph'` and
  `graph/${PH.mapa}`; `RA9_GRAPH_ROUTES` (the graph vault's `graph/Pages/Plán čtvrtletí.md` and `graph`) for the route
  tables; `controls()` marks `[data-graph-node]` elements `exempt`.

### 15.3 LA (`app/e2e-android/helpers/graph.ts`, on top of `device.ts`, `phone.ts`)

`pushGraphVault({ hub?, presets? })` (the graph fixture + `new-empty/.tegg/`, hub from `make-hub.mjs` on the host, into
shared storage), `graphCamera()`, `markRects()` (through CDP over `adb forward`), `tapNode(path)` (`adb shell input tap`
at the mark's centre), `swipeOn(from, dx, dy, ms)` (`input swipe`), `pinch(centre, from, to)` (D-3031), `lastNoteFile()`
(`run-as cat` of `last-note.json`), `uiStateGraph()` (`run-as cat` of `ui-state.json`, `vaults[…].graph`),
`graphMarks(since)` (perf log pairs). `nightly_android_graph` picks its centre with `app/e2e/perf_graph.ts`'s degree
estimate over the generated vault (v1-graph §14).

## 16. Fixtures (D-50, D-62)

No new committed fixture (the ACs' "Fixtures"): `tests/fixtures/vaults/graph/` + `new-empty/.tegg/`, its runtime hub,
`tests/fixtures/graph-presets/` as `.tegg/graph.yml`, `tests/fixtures/vaults/shell/` as the second vault, the runtime
notes **Dlouhý záznam** and **Dvě otázky**, the generated vault for NFR-PERF-11 AC-5.

## 17. Test layout (one file per layer; the ACs' proposal)

| Criterion | L1 / Rust host | L4 | L5p (`app/webkit/`) | LA (`app/e2e-android/`) |
| --- | --- | --- | --- | --- |
| FR-UX-04 AC-12 | | | `phone_graph` | |
| FR-UX-04 AC-13 | | | `phone_graph` | `android_graph` (system bars) |
| FR-UX-04 AC-14 | | | `phone_graph_touch` | |
| FR-GRP-01 AC-57 | | | `phone_graph` | `android_graph` |
| FR-GRP-01 AC-58 | `phone_graph` (§4.5 table) | `crates/tegg-core/tests/ac_android_graph.rs` (§5) | `phone_graph` | `android_graph` (cold start) |
| FR-GRP-01 AC-59 | | | `phone_graph` | `android_graph` (deleted note) |
| FR-GRP-01 AC-60 | | | `phone_graph` | |
| FR-GRP-01 AC-61 | | | `phone_graph` | `android_graph` (cold start) |
| FR-GRP-01 AC-62 | | `crates/tegg-index/tests/ac_graph_gr.rs` (kept sets with `cap: 60`) | `phone_graph` | |
| FR-GRP-01 AC-63 | `phone_graph` (`panView`, `pinchView`, `zoomCentre` limits) | | `phone_graph_touch` (pinch on Chromium only) | `android_graph` (pinch, swipe) |
| FR-GRP-01 AC-64 | `phone_graph` (real d3-force, `fitCamera`) | | `phone_graph_touch` | |
| FR-GRP-01 AC-65 | | | `phone_graph` | |
| FR-GRP-01 AC-66 | | | `phone_graph` | (`android_graph_sync`, FR-SYN-03 AC-49) |
| FR-GRP-02 AC-42 | | | `phone_graph_sheets` | `android_graph` (cold start) |
| FR-GRP-02 AC-43 | | | `phone_graph_sheets` | `android_graph` (file check) |
| FR-GRP-03 AC-11 | | | `phone_graph_touch` | |
| FR-GRP-03 AC-12 | `phone_graph` (`hitNode`, `rectDistance`, `classifyGesture` tables) | | `phone_graph_touch` | |
| FR-GRP-03 AC-13 | | | `phone_graph_touch` | |
| FR-GRP-05 AC-12 | | | `phone_graph_quality` | |
| FR-GRP-06 AC-13 | `phone_graph` (`liftAboveSheet`) | | `phone_graph_touch` | |
| FR-GRP-06 AC-14, AC-16 | | | `phone_graph_sheets` | |
| FR-GRP-06 AC-15 | | | `phone_graph_sheets` | `android_graph` |
| FR-GRP-07 AC-7 | | | `phone_graph_sheets` | `android_graph` (cold start) |
| FR-NAV-03 AC-20 | | | `phone_graph` (`systemBack()`) | `android_graph` |
| FR-UX-03 AC-67 | `phone_graph` (`phoneCommands`, `phoneHidden`) | | `phone_graph` | |
| AR-03 AC-17 | `phone_graph` (`ANDROID_EXCLUDED`); `app/src-tauri/tests/ac_android_commands.rs` (host); XC `android-check` | | `phone_graph` (`'android'` tour; `'macos'` part with `startDesktop`) | `android_graph` (device part) |
| FR-UX-08 AC-39 | | | `phone_graph_quality` | `android_graph` (`uiautomator dump`) |
| FR-UX-08 AC-40 | | | `phone_graph_quality` | |
| FR-UX-05 AC-36 | `phone_graph` (tokens) | | `phone_graph_quality` | |
| NFR-OTH-02 AC-34 | `phone_graph` (catalog, plurals, grouping) | | `phone_graph_quality` (pseudo-locale) | |
| FR-SYN-06 AC-65 | | | `phone_graph_quality` | `android_graph_sync` |
| FR-STO-07 AC-20 | | | `phone_graph_quality` | `android_graph` |
| FR-SYN-03 AC-49 | | | | `android_graph_sync` |
| NFR-PERF-11 AC-5 | | | | `nightly_android_graph` |
| FR-UX-01 AC-12 | manual, `qa/manual/and-5.md` (with OC-15, OC-16) | | | |

Files: L1 `app/test/phone_graph.ac.test.ts`; Rust host `app/src-tauri/tests/ac_android_commands.rs`
(`ar_03_ac17_graph_commands_on_android`); L4 as above; L5p `app/webkit/phone_graph.ac.test.ts`,
`phone_graph_touch.ac.test.ts`, `phone_graph_sheets.ac.test.ts`, `phone_graph_quality.ac.test.ts` (both phone projects,
AND-2 §13.2's `PHONE` pattern); LA `app/e2e-android/android_graph.ac.test.ts`, `android_graph_sync.ac.test.ts`,
`nightly_android_graph.ac.test.ts`. Test names are the ACs'. No new `qa.config.json` step (the files fall under the
existing app, webkit, cargo, android-check and android-e2e steps).

## 18. Existing tests AND-5a changes (D-3029)

Each changes in the build commit with the trailer:

`AC-Test-Change: slice AND-5a adds Graph to the phone's bottom bar and the graph route and commands to Android (D-2833, D-3000, D-3003, D-3008); approved-by: owner`

The test author confirms the list with `./verify coverage` before the build.

| File | Tests | Change |
| --- | --- | --- |
| `app/webkit/phone_frame.ac.test.ts` | `fr_ux_04_ac1_phone_layout_on_android`, `fr_ux_04_ac2_phone_frame`, `fr_ux_04_ac5_touch_targets`, `fr_ux_04_ac6_no_sideways_page_scroll`, `fr_ux_08_ac28_talkback_reads_the_frame` | five items `Menu, Search, New, Graph, Today`; `Graph` never disabled; route tables gain `RA9_GRAPH_ROUTES`; AC-5's exemption of graph nodes and pills |
| `app/webkit/android_phone_desktop.ac.test.ts` | `fr_ux_04_ac1_phone_layout_on_android` | route table only, if it lists RA9 |
| `app/webkit/phone_quality.ac.test.ts` | `fr_ux_03_ac58_commands_without_a_palette`, `fr_ux_05_ac28_contrast_on_phone_surfaces`, `nfr_oth_02_ac26_phone_strings`, `ar_03_ac13_phone_offers_no_excluded_action` | route tables gain `RA9_GRAPH_ROUTES`; the RA2 list loses `graph_neighbourhood`, `graph_presets_get` |
| `app/webkit/phone_edit_quality.ac.test.ts` | `fr_ux_03_ac60_commands_after_and`, `ar_03_ac15_platform_layer_after_and` | the shown exceptions gain §11.1's `PHONE_GRAPH`; group O per §2.1 |
| `app/webkit/phone-helpers.ts` | (harness) | §15.2's changes |
| `app/test/android_phone.ac.test.ts` | `ar_03_ac13_phone_offers_no_excluded_action`, `fr_ux_04_ac1_phone_layout_on_android`, `nfr_oth_02_ac26_phone_strings` | `NOT_OFFERED_TABLE` loses `graph/<path>`; RA2 loses the two; route table gains the graph routes; the frame commands gain `phone.graph`; RA13 gains `phone.graph` |
| `app/test/android_edit.ac.test.ts` | `fr_ux_03_ac60_commands_after_and`, `ar_03_ac15_platform_layer_after_and` | `SHOWN` gains `PHONE_GRAPH`; group O per §2.1 |
| `app/test/android_platform.ac.test.ts` | `ar_03_ac9_command_sets_per_platform` | O loses `graph_neighbourhood`, `graph_presets_get`; `ONLY` gains §2.2's two (D-3030) |
| `app/src-tauri/tests/ac_android_commands.rs` | `ar_03_ac9_command_sets_per_platform` | `O` per §2.1; the Android-only list gains §2.2's two |
| `app/e2e-android/android_shell.ac.test.ts` | `ar_03_ac10_excluded_commands_refused_on_android` | the refused list loses `graph_neighbourhood`, gains `graph_presets_apply`; `graph_neighbourhood` joins the positive controls |
| `app/e2e-android/android_phone.ac.test.ts` | `fr_ux_08_ac28_talkback_reads_the_frame`, `fr_ux_08_ac29_system_font_size` | five names in the dump; AC-29 only if it lists four labels |
| `app/ui/test/phone-writes.ts` | (shared list) | `READ_COMMANDS` gains §2.2's two |

Not changed (the ACs' "Expected not to change"): FR-NAV-08 AC-3, FR-HOM-04 AC-1, FR-SYN-06 AC-54, every desktop graph
test, D-2891's Table for `view: graph` tabs.

## 19. Changes to earlier contracts (applied with this contract's acceptance)

| Contract | Change |
| --- | --- |
| android-shell.md §2.1, RA2 group O | per §2.1 |
| android-phone.md §1, §7, §8.2 (bottom bar), §10 (`PHONE_FRAME_COMMANDS`), §11, §12.3 | per §3, §7.1, §11, §12, §14.2 |
| android-phone.md §2.3 | per §2.3 |
| android-edit.md §13.2 | `phoneHidden`'s exceptions gain `PHONE_GRAPH` |
| v1-graph.md §4, §19.4.4 | `GraphCanvas`' new props (§8.3); `useGraphQuery` extracted (§1); desktop behaviour unchanged |

## 20. Contract choices (no owner decision needed)

1. **One page component per platform.** The request lifecycle moves to `useGraphQuery` unchanged and both pages use
   it; the phone page draws RA28 instead of adding phone branches to `GraphPage.tsx`.
2. **The canvas keeps its desktop default.** Touch input is a prop (`input: 'touch'`) plus an installer, so the desktop's
   pointer, wheel and keyboard paths are untouched (AR-03 AC-17's last bullet).
3. **Commands outside `graph.*`.** The phone's new graph controls carry `phone.graph.*` ids, so `PHONE_HIDDEN_COMMANDS`
   keeps `graph.*` and AND-3's AC-60 wording ("`graph.*` stays hidden except …") holds; type rows and preset items get
   keyed and numbered forms (`:<key>`, `:<n>`), as AND-4's numbered controls did.
4. **The subtitle's separator is a catalog key** (`phone.graph.subtitle`, `.subtitleHidden`), as AND-2's
   `phone.sortLineJoin` (D-2439), so `app/ui/src/phone/` keeps no literal.
5. **Clicks after a handled pointer sequence are dropped; a bare click selects.** This gives TalkBack's activation
   (FR-UX-08 AC-40) without a second selection on every tap.
6. **Focus moves to the sheet only on activation**, not on a finger tap, so a sighted user's taps don't move the
   focus while TalkBack's flow (D-3010) gets the heading.
7. **`fitCamera` measures labels too** (`nodeBox`, as the desktop's Fit), so no label is cut at the first paint.
8. **Graph perf marks repeat on Android only** (`cfg(mobile)`), as AND-2's reading marks (D-2440); the desktop's
   NFR-PERF-11 measurement is unchanged.
9. **The empty page sends no request** and reads nothing but `android_last_note_get`.
10. **`Graph` asks the core for the last note only when needed** (a route without an object), so a rename or a trash
    since the last set is always seen (FR-GRP-01 AC-58, AC-59).

11. **Kept as built (D-3036 BP-12, BP-13).** `parseRoute` accepts the phone's routes (`graph`, `graph/<path>`) without a
    window (BP-12). `__TEGG_ROUTE__` is used once per page on Android; `today` lands on today's daily route in the test
    landing hook; today's daily rows (`.daily-row`) are 48 px tall on the phone; the zoom buttons form a column in
    portrait and a row in landscape; the click a touch generates after a handled pointer sequence is dropped only
    within 700 ms and 8 px of where the finger lifted, once (BP-13).

## 21. Contract points (CP-1…CP-4 → D-3030…D-3033, accepted as proposed)

| CP | Decision | Point | Recommendation | Alternative | Affects |
| --- | --- | --- | --- | --- | --- |
| CP-1 | D-3030 | **Where the last note is kept.** D-3017 says "stored with path and `id` in private storage (with `vault_last`)". `vault_last` itself can't serve: `nav_opened` also records virtual days and templates, and tag pages don't call it. `ui-state.json` can't either: FR-SYN-06 AC-65 allows its writes only for depth, types, size or preset, and every `Open` would write it. | A second machine-local file `last-note.json` beside `last-opened.json`, kept by the core (`Core::record_last_note`, `Core::last_note`, rename followed by `id`, trashed or deleted → none), reached by two Android-only commands `android_last_note_set { path }` and `android_last_note_get` (§2.2, §5, §6.2). The desktop doesn't change. AR-03 AC-17's "two graph commands" stays true; `ANDROID_ONLY` gains two more (AR-03 AC-9's lists, §18). | (a) Extend `nav_opened` / `vault_last` with a "note only" record (touches the desktop's commands and its switcher recency); (b) the WebView's `localStorage` per vault path (no command; not removed with the vault's private data, not readable by `run-as` for the LA check) | §2.2, §4.5, §5, §6.2, FR-GRP-01 AC-58, AC-59, AR-03 AC-9 |
| CP-2 | D-3031 | **How LA pinches.** FR-GRP-01 AC-63's LA part names Appium's `mobile: pinchOpenGesture` / `pinchCloseGesture`. The LA harness has no Appium today (CDP over `adb forward`, `input tap` / `swipe`); `adb input` has no multi-touch. | CDP `Input.dispatchTouchEvent` with two touch points over the existing `adb forward` (as L5p's Chromium pinch); no new tool. AF-3 (D-3034) rewords AC-63's LA method. | Add Appium with the UiAutomator2 driver to the LA toolchain (real system touch; a new dependency to install and keep working with the emulator) | §15.3, FR-GRP-01 AC-63 |
| CP-3 | D-3032 | **The nodes' role on the phone.** R121 makes nodes `role="img"`. FR-UX-08 AC-39 wants each node `clickable="true"` in `uiautomator dump`, which Chromium reports for actionable roles; React's delegated click listeners don't make an `img` clickable. TalkBack then reads "… , button". | `role="button"` on the phone's nodes (§8.3, `nodeRole`); the desktop keeps `img`. Nodes stay exempt from the command and the 48 px rules (§11.2, FR-UX-04 AC-14). | Keep `img` and add a `click` listener on each node element (TalkBack reads "image"; `clickable` depends on Chromium's listener detection) | §8.3, §13, FR-UX-08 AC-39, AC-40 |
| CP-4 | D-3033 | **What one run of NFR-PERF-11 AC-5 is.** "20 runs of depth 2 around" the centre: by reopening the route or by re-asking on the same page. | One run = `Graph` on the centre's note → `graph-ready` → system Back, 20 times after one warm-up, depth 2 stored beforehand; the pair is `graph-request` → `graph-ready` of the route's first request (§14.2). | Re-ask on one page (toggle depth 1 → 2; leaves the route's layout and paint cost out of half the runs) | §14.2, §15.3, NFR-PERF-11 AC-5 |

## 22. AC fix points (AF-1…AF-4 → D-3034, applied to the ACs)

| # | Decision | Where | Problem | Fix |
| --- | --- | --- | --- | --- |
| AF-1 | D-3034 | RA30 "Reused unchanged" (`graph.canvas.help`); FR-UX-08 AC-39 | `graph.canvas.help` is `Use the arrow keys to move between nodes.`; the phone has no keyboard map (out of scope, D-2405), so TalkBack would read an instruction that does nothing. | The phone's canvas has no `aria-description`; `graph.canvas.help` leaves RA30's reused list. (If the owner prefers a phone text, a new key `phone.graph.canvasHelp`, e.g. `Tap a node to preview it.`, is an owner decision.) |
| AF-2 | D-3034 | RA28 row `Depth and filters sheet` ("in order: `Depth`, the preset row, `Types`, `Size nodes by links`, `Close`"); FR-GRP-02 AC-42 | AND-2's sheet (RA8, android-phone §8.4), which RA28 names, has its `Close` in the head, before the body; "`Close`" last contradicts it if read as DOM order. | RA28: "in order: `Depth`, the preset row, `Types`, `Size nodes by links`; and the sheet's `Close` (RA8)". AC-42's order check covers the body. |
| AF-3 | D-3034 | FR-GRP-01 AC-63 layer line; the layer table's LA row | Appium's pinch (CP-2, D-3031). | "LA once with a two-point CDP touch pinch and `input swipe`"; the LA row: "pinch by CDP `Input.dispatchTouchEvent` over `adb forward`". |
| AF-4 | D-3034 | AR-03 AC-17 first bullet; android-shell.md RA2's Android-only row | With CP-1 (D-3030), `ANDROID_ONLY` gains `android_last_note_get` and `android_last_note_set`; AC-17 lists only the graph commands. | AC-17's first bullet adds: "and `android_last_note_get`, `android_last_note_set` in `ANDROID_ONLY` (D-3030)"; RA2's Android-only row names them. |

## 23. Notes on the ACs (readings, not decisions)

- FR-GRP-01 AC-57 "opening the graph calls `nav_opened` zero times": the phone's `android_last_note_set` is not
  `nav_opened` and isn't sent for graph routes (§4.5).
- FR-GRP-01 AC-58 "a pure function of the route history and the stored last note": `lastNoteFor` (§4.5); in the app the
  stored note is updated on every qualifying show, so the history only matters inside one session's L1 table.
- FR-GRP-01 AC-62's "Uzel NN-x … (degree 16, by path)" is R111 rule 3's order at `cap: 60`; the L4 test asserts the
  kept sets, the L5p test the DOM.
- FR-GRP-01 AC-63 "every mark … by (120, 80) ± 10 px": `panView` moves by the finger's full vector; the ± 10 px covers
  the engine's last move event.
- FR-GRP-06 AC-13 "the zoom buttons sit above it": §8.5 (8 px above the sheet's top); FR-UX-04 AC-13's "bottom-right
  quarter" is checked without the sheet.
- FR-GRP-06 AC-14 "the title as the sheet's heading": the sheet's `h2` (the app bar keeps the page's only `h1`).
- FR-UX-03 AC-67 "Graph nodes are exempt as map nodes are": nodes carry no `data-command`; `controls()` marks them
  `exempt` (§15.2).
- FR-SYN-06 AC-65 "`ui-state.json` is written only on a user change": `android_last_note_set` writes `last-note.json`,
  not `ui-state.json` (D-3030).
- RA28 "Depth and filters … (`1`, `2`, `3`)": the same `group` / `aria-pressed` buttons as the control row (not the
  desktop popover's `radiogroup`), so FR-GRP-01 AC-61's "presses `2` in both places" reads one pattern.
