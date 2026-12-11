# Plan: slice AND-6, note tabs on Android (FR-UX-04, FR-TYP-02, FR-EDT-16, FR-LNK-01, FR-LNK-15, FR-GRP-01…08)

Status: **decided**. The owner accepted §8 on 2026-12-11 ("Accept all"): AP-2430…AP-2438 are D-3040…D-3048 (BRD v1.399). ACs, contract and tests are not written yet.

On 2026-12-11 the owner chose the **note tabs** design (board `MobileGraph` / `MobileGraphDark`, page `Android · sub-navigation`, section 1, V1…V5, 1b, 1c) and asked for it to be built: "implement the sub-nav for properties, backlinks, related notes, graph and outline" and "implement the properties display". It replaces the bottom bar's `Graph` item of slice AND-5a (D-2833) and the note's `+N properties` strip and Properties sheet of slice AND-3 (board `Mobile` N6, N15).

Inputs:
- Board `design/edit-note-page/MobileGraph.dc.html` (+ dark), section 1 (chosen), sections 1b (Outline), 1c (Related), 2 (full-screen graph, as AND-5a built it). Section 3 (a bottom sheet) is the variation not chosen.
- Slices this reuses: AND-5a (the phone graph page, `docs/acceptance/android-graph.md`), AND-3 (properties editing, `docs/acceptance/android-edit.md` FR-EDT-07 AC-24…AC-26), slice OL (the outline card, `docs/acceptance/outline.md`), slice REL (Related, `docs/acceptance/related.md`), slice 4A (Backlinks, D-368).

Numbering: open points **AP-2430…**, decisions **D-3040…**, BRD from **v1.399**.

## 1. What changes for the user

### 1.1 Five tabs in the note's top bar (V1)
1. On a note (any object with a file), the app bar's empty middle holds five tabs between `Back` and `⋯`: **Note**, **Properties**, **Outline**, **Links**, **Graph**. The selected tab shows its icon and name; the others show their icon only, each with an accessible name and a 48 dp target.
2. `Links` carries the backlinks count as a small badge (none at 0).
3. Each tab fills the page between the app bar and the bottom bar. The note opens on `Note`.
4. ~~`Find in note` moves from the app bar into the `⋯` menu.~~ It was never built on the phone; it stays out of AND-6 (D-3052).
5. The bottom bar goes back to four items: **Menu, Search, New, Today**. The `Graph` item of AND-5a is removed (this reverses that part of D-2833).

### 1.2 Properties tab (V2)
1. Every property of the note as a row: its icon (the attribute's `icon:`, D-2054…), its name, its value: Type, the type's attributes in the type's order, Tags as chips, link values as chips, dates per the Date & time setting, `Created` and `Modified` read-only at the end.
2. Editable in place where the note is editable, with AND-3's editors and save path (one `note_write`), read-only otherwise.
3. ~~`+ Add property` at the end.~~ No `+ Add property` on the phone: properties come from the type (D-72, D-2007, D-3053).
4. This replaces the `+N properties` strip under the title (N6) and the Properties sheet (N15). What stays under the title is AP-2433.

### 1.3 Outline tab (V3, 1b)
1. The note's headings as the desktop outline card (slice OL): indented by level, the section in view carries the bar and its parents are bold; rows 48 dp.
2. No folding: always complete, scrolls.
3. A tap switches to `Note`, scrolled to that heading, tinted for 2 s (the desktop jump). Back does not return to the outline.
4. No headings: the desktop text `No headings yet`; the tab stays.

### 1.4 Links tab (V4, 1c)
1. Two sub-tabs: **Backlinks** (with its count) and **Related**.
2. Backlinks: the desktop tab: `<n> objects link here`, grouped by type, one chip per linking object, no excerpts (D-368).
3. Related: the desktop Related tab (FR-LNK-15) as a page: one flat list, best match first, at most 10, each with one excerpt sentence, no count (AP-1441); the `Show linked notes` switch in the list's header, linked notes marked `Linked`; one empty state for no match and too-short notes, with the desktop's text. Worked out only while its sub-tab shows (AC-29 of `related.md`). `index_related` moves out of the Android group O.

### 1.5 Graph tab (V5)
1. The local graph fills the page: depth `1 2 3`, pinch and drag, tap selects with AND-5a's preview sheet, the 60 cap; a `<n> objects` line and a **Full screen** button.
2. Full screen opens AND-5a's graph page (`graph/<path>`) with the filters; Back returns to the note's Graph tab.

## 2. What is reused

| Piece | From | Change |
|---|---|---|
| Graph page, touch input, preview sheet, 60 cap | AND-5a | The canvas also draws inside the Graph tab; the bottom-bar item and its "last note's graph" rule go |
| Properties strip and sheet, attribute editors | AND-3 (`read/PropertiesStrip.tsx`) | The rows move into a tab page; the sheet goes |
| Outline model and card | slice OL (`app/ui/src/outline/`) | A full-page list without folding, 48 dp rows |
| Backlinks panel | slice 4A (`BacklinksPanel.tsx`) | Drawn in a tab page |
| Related tab | slice REL | Drawn in a tab page; `index_related` registered on Android |

No file format change, no new vault file. The selected tab and Links sub-tab live in the phone's `ui-state.json` only if AP-2434 says so.

## 3. Requirements and decisions touched

| ID | Change |
|---|---|
| D-2833 | The bottom bar's `Graph` item ends; the graph is reached from the note's Graph tab |
| android-mvp-plan §8 | Backlinks, Related and the outline leave "Not in this version" on the phone |
| D-1675 | The desktop keeps the rail; the phone gets an Outline tab (no room for a rail) |
| FR-UX-04 (android-phone.md) | Note top bar with tabs; bottom bar of four; AND-5a's five-item ACs change with `AC-Test-Change` trailers |
| FR-EDT-07 AC-24…AC-26 (android-edit.md) | The strip and sheet become the Properties tab |
| android-shell RA2 group O | `index_related` moves to the Android command set |

## 4. Testing
L1 for the tab model and outline list; L5p (phone viewport, light, dark, pseudo-locale, 360 px) for the tabs, each page, the jump, the badge, TalkBack names; XC/APK for the command set; LA on the emulator.

## 8. Open points for the owner (recommendations in bold)

| AP | Question | Recommendation |
|---|---|---|
| AP-2430 | Scope: one slice AND-6 with all five tabs, after AND-5a | **Yes**, one slice; AND-5b (Graph display on views) stays separate. |
| AP-2431 | Bottom bar back to Menu, Search, New, Today, the `Graph` item removed (board) | **Yes**, as drawn. |
| AP-2432 | Outline returns on the phone as a tab though D-1675 removed the desktop tab | **Yes**: the desktop keeps the rail. |
| AP-2433 | Under the title on `Note`: nothing, or a short read-only strip of the type's card properties | **Nothing but the type chip** (as V1); all properties live in the tab. |
| AP-2434 | Which Links sub-tab opens first | **Backlinks always** (as drawn); the note always opens on `Note`. |
| AP-2435 | Graph tab cap: 60 as AND-5a, or the full view's 150 | **60** (D-2833), Full screen also 60. |
| AP-2436 | Double-tap a node to open, or only the sheet's `Open` | **Only `Open`** (D-2833). |
| AP-2437 | Boards N6 and N15 on `Mobile` still show the old properties | **I redraw them** to the tabs in one design commit. |
| AP-2438 | Tabs on non-note pages (type page, query, Inbox, Search, a virtual day) | **No tabs**; their app bar stays as it is. A virtual day gets tabs once it has a file. |

## 9. Next steps
1. Owner answers §8 → D-3040… (BRD v1.399), android-mvp-plan §8, android-graph and android-edit notes.
2. ACs `docs/acceptance/android-note-tabs.md` (ac-author) with the AC changes to AND-3 and AND-5a.
3. Contract `docs/contracts/android-note-tabs.md`.
4. Red tests (test-author), build, `./verify push`, QA review, LA on the emulator.
