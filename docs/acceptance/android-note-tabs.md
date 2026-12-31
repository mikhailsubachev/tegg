# Acceptance Criteria: Note tabs on the phone (slice AND-6)

See [README](README.md) for conventions. Slice **AND-6 "Note tabs on the phone"** of the Android track (plan `docs/archive/plans/and-6-note-tabs-plan.md`; owner decisions D-3040…D-3048, BRD v1.399). It brings to the phone what the Mac keeps beside a note, plus the note's properties, as five tabs in the note's app bar (board `MobileGraph` / `MobileGraphDark` section 1: V1…V5, 1b, 1c; section 3, the bottom sheet, was not chosen):
- on a note, the app bar holds `Back`, five tabs **Note, Properties, Outline, Links, Graph**, and `More actions` (D-3040); the selected tab shows its icon and name, the others their icon; `Links` carries the backlinks count;
- the bottom bar goes back to **Menu, Search, New, Today**; AND-5a's `Graph` item and its "last note's graph" rule end (D-3041);
- **Properties**: every property as a row with its icon, edited in place with AND-3's editors and save path; it replaces the `+N properties` strip and the Properties sheet; under the title on **Note** only the type chip stays (D-3043);
- **Outline**: the desktop outline card (slice OL) as a page, without folding, with the desktop's jump (D-3042);
- **Links**: two sub-tabs, **Backlinks** (always first, D-3044) and **Related** (worked out only while shown; `index_related` joins the Android command set, D-3040);
- **Graph**: AND-5a's canvas in the page, depth `1 2 3`, at most 60 nodes (D-3045), a tap selects and only the sheet's `Open` opens (D-3046), `Full screen` opens `graph/<path>`;
- tabs only on notes (D-3048); the boards N6 and N15 of `Mobile` are redrawn (D-3047, design only).

**Changed, 2026-12-12 (D-3120…D-3131, [android-menu.md](android-menu.md)):** the drawer is now the Menu page, the root of Back; Back on a note's tab shows its Note tab (D-3153); Search follows board N7. Where a criterion here says otherwise, that file's table "Existing criteria these change" holds.

**Changed, 2026-12-12 (slice GT, D-3140…D-3142, [graph.md](graph.md) part seven):** the tab's graph goes through tags and draws every object up to 1,000 (the request's `cap` is 1000). Plán at depth 2 draws 21 nodes (`21 objects`), with Tags hidden ` · 7 hidden`; Rozcestník draws 161 (`161 objects`) at depth 2 and `1,000 of 1,361 objects` at depth 3. Where FR-GRP-01 AC-81…AC-83 say 60, 19 or 5 hidden, these numbers hold.

**Status: approved, 2026-12-11** (owner: "Accept all"). AP-2439…AP-2454 (end of this file) are decided as recommended: D-3049…D-3064 (BRD v1.399). A criterion that names one of these points follows its decision. The names used here (`phone.tab.*` catalog keys and commands, `data-note-tab`, the `__TEGG_TEST__` hooks) are proposals that the contract (`docs/contracts/android-note-tabs.md`, written after approval) starts from.

**Sources.** Board `design/edit-note-page/MobileGraph.dc.html` (+ `MobileGraphDark`) section 1 (V1 Note, V2 Properties, V3 Outline, V4 Links, V5 Graph), 1b (O1 the jump, O2 no headings), 1c (R1…R3 Related) and section 2 (the full-screen graph as AND-5a built it). The rules this slice reuses are referenced, not restated:
- [outline.md](outline.md) R170…R172, R177 (rows, headings, current section, jump, strings);
- [related.md](related.md) R178…R183, FR-LNK-15 AC-21…AC-31 (the tab, the switch, AC-29's "no background work");
- [backlinks.md](backlinks.md) R15, FR-LNK-01 AC-3, AC-9, AC-13, AC-17…AC-26 (D-368: one chip per source, no excerpts);
- [types.md](types.md) FR-EDT-07 AC-1…AC-22 (the desktop attribute panel, its rows, writes and icons), [cards.md](cards.md) R209 (`icon:` per attribute, D-2070);
- [android-edit.md](android-edit.md) FR-EDT-07 AC-24…AC-26 and RA14, RA17, RA18 (the phone's property editors and save path, which this slice moves into a tab);
- [android-graph.md](android-graph.md) RA28…RA30 as changed by [graph.md](graph.md) part five (slice GP: no presets anywhere, D-2913; the latest setup per graph, D-2914);
- [android-phone.md](android-phone.md) RA8…RA13 (the frame, routes, Back), FR-UX-04 AC-5 (48 px targets).

Where a board and a decision differ, the decision wins; where neither decides, an AP point says so.

**Scope.**
- **FR-UX-04** (the note's app bar with tabs, the four-item bottom bar, which routes have tabs, switching, the title and save state on tab pages), **FR-EDT-07** (the Properties tab; the Note tab keeps only the type chip), **FR-INB-02** (the review control's new place), **FR-EDT-11** (the Outline tab), **FR-LNK-01** (the Links badge and the Backlinks sub-tab), **FR-LNK-15** (the Related sub-tab), **FR-GRP-01**, **FR-GRP-03** (the Graph tab), **FR-NAV-03** (Back with tabs).
- **FR-UX-03** (every control a command), **AR-03** (`index_related` on Android), **FR-UX-08** (TalkBack), **FR-UX-05**, **NFR-OTH-02**, **FR-UX-01** (design review).
- **Safety:** FR-SYN-06 (switching tabs writes nothing; a pending edit is never lost or doubled), FR-STO-07 (no tab is stored; the Related switch and the graph's setup are machine-local), FR-SYN-03 (the sync app's changes redraw the shown tab).

**Out of scope.**
- **AND-5b** (the Graph display on views, D-3001); `graph_among` stays refused on Android.
- The Mac: nothing changes on the desktop (D-1675 stands there: rail and card, no Outline tab). Every desktop criterion of the reused files holds unchanged.
- Schema changes from the phone (D-72, D-2007): adding, renaming or deleting a property, changing the type (AP-2443).
- Folding in the outline (board 1b), a search field in the outline, reordering sections.
- `Find in note`: not built on the phone (D-2422 left board N17 out); AP-2442.
- Object previews outside the graph (FR-NAV-08 AC-3 unchanged: a tap on a chip opens).
- The tablet layout, phone speed targets (D-2010).

**Risk tiers** (test-strategy §3). AND-6 adds no new kind of vault write: the Properties tab writes through AND-3's path.
- **T1, data loss:** a write caused by switching tabs, by the outline's jump, by the Links or Graph tabs (FR-SYN-06 AC-68); a body or property edit lost or written twice when the user switches tabs, leaves the note or the app stops while another tab is shown (FR-SYN-06 AC-69, FR-EDT-07 AC-28); a property edit written over an external change (FR-EDT-07 AC-28).
- **T2, silently wrong data:** a badge count that differs from the backlinks shown (FR-LNK-01 AC-28); a jump that lands on another of two same-named headings, or a current-section mark on the wrong heading (FR-EDT-11 AC-22, AC-23); a Related list, backlinks list or graph of another note drawn even for one frame (FR-LNK-15 AC-38, FR-GRP-01 AC-81); a property value shown with a shifted date or under the wrong name (FR-EDT-07 AC-27); a tab that doesn't follow the sync app's changes (FR-SYN-03 AC-51).

  These criteria are marked **(T1)** or **(T2)**. The rest is T3/T4.

**Test layers** as in [android-graph.md](android-graph.md):

| Tag | Layer |
| --- | --- |
| L0 | Static rules over the source tree (`tools/qa`), every commit: no string literal in `app/ui/src/phone/`, no colour literal |
| L1 | Vitest, Node: the pure parts (`noteTabsFor(route, file)`, the selected tab's fit rule, the badge text, the outline page's rows from `outlineHeadings`, the phone command list, the catalog and plurals); Rust host tests of the command sets (`app/src-tauri/tests/ac_android_commands.rs`) |
| L5p | Playwright with the fake core, `__TEGG_PLATFORM__ = 'android'`, `hasTouch`, `isMobile`, scale 2.625, viewports **412 × 915** and **360 × 800**, landscape **915 × 412** where named; WebKit and Chromium (D-2009); pinch with CDP `Input.dispatchTouchEvent` on Chromium only; insets `__TEGG_TEST__.insets({ top: 36, bottom: 24, left: 0, right: 0 })`; taps are pointer events of type `touch` |
| XC | The `android-check` step: the Android handler compiles with RA2's set |
| LA | The test APK on the emulator (AVD `pixel_7`, D-2428), CDP over `adb forward`, `uiautomator dump`, `adb shell input tap` / `swipe` / `keyevent KEYCODE_BACK`; changes by "another program" are `adb shell` writes of a temporary file, then `mv` |
| manual | The owner on the owner's phone, recorded in `qa/manual/and-6.md` |

**Untouched** and **zero writes** are android-phone.md's (same SHA-256, size, inode and mtime for every vault file, nothing created; the fake core or the IPC log records none of the write commands listed there). **Writes exactly X** is android-edit.md's. Writes to the app's private storage (`ui-state.json`, the index, recent vaults) are allowed unless a criterion says otherwise.

**Test clock and state** (L5p, LA): each fixture's own clock, Europe/Prague, as its README or criteria file says (backlinks.md, outline.md, related.md, graph.md, cards.md, types.md); `ui-state.json` without `related` and without `graph` entries and with `preview.mode` stored as `click`, unless a criterion says otherwise. "Opening a note" means a tap on its row in `search` unless a criterion names another way.

**Fixtures.** No new committed fixture: every case uses a committed fixture or a file written at runtime into the test's copy (D-50, D-62; synthetic, Czech names).
- `tests/fixtures/vaults/backlinks/` + `new-empty/.tegg/`: **Cíl** (`Pages/Cíl.md`, 9 backlinking sources in 5 groups, heading `## Úvod`), **Osamělá** (no backlinks), **Odkazy v textu**, **Denní** (`Daily/2026-10-07.md`).
- `tests/fixtures/vaults/outline/` + `new-empty/.tegg/`: **Plán** (`Pages/Plán offsitu 2026.md`, 11 headings), **Čtenářské** (51), **Okraje** (three `Poznámky`, a heading in a folded callout), **Bez nadpisů**, **Den** (`Daily/2026-11-12.md`), the virtual `daily/2026-11-13`; the README's "Expected outlines".
- `tests/fixtures/vaults/related/` + `new-empty/.tegg/`: **Rozpočet** (`Pages/Rozpočet na offsite 2027.md` → Den 30. 9., Úkol), **Souhvězdí**, **Svatba**, **Buben**, **Zahrada**, **Včelstvo**, **Prohlídka**; the README's "Expected lists".
- `tests/fixtures/vaults/graph/` + `new-empty/.tegg/` with graph.md's short names (**Plán čtvrtletí**, Rozpočet 2027, Osamělá, …) and the runtime **hub** (`make-hub.mjs`: Rozcestník, Široký).
- `tests/fixtures/vaults/views/` + `new-empty/.tegg/` + `cards/`: **Sněžka z Pece** (`Výlety/Sněžka z Pece.md`, every Výlet value, attributes with and without `icon:`); `views/` + `phone/`: **Mapa bez severu** (Book).
- `tests/fixtures/vaults/types/` + `new-empty/.tegg/`: **Porada**, **Rozpočet**, **Prázdná schůzka** (property editing).
- `tests/fixtures/vaults/inbox/` (Q1, a Quick Note with `review: unreviewed`); `tests/fixtures/vaults/editor/` + `phone-edit/` (Psaní, Neplatná, the NFD-named Poznámka of android-shell.md FR-FMT-12 AC-17); `tests/fixtures/vaults/shell/` as a second vault.

Reference tables RA31…RA34 continue AND-5a's RA28…RA30.

---

## Reference tables

### RA31. The note's app bar with tabs (FR-UX-04; board V1; D-3040, D-3041; AP-2439, AP-2440, AP-2442)

| Part | Role / name | Rules |
| --- | --- | --- |
| App bar on a note | `banner` | Left to right: `button` `Back` (RA8's history rule, unchanged), the `tablist` `Note views` (`phone.tabs`), `button` `More actions` (⋯). No `heading` in the banner on a note (the title is the tab page's `h1`, AP-2440). Height ≥ 48 px |
| Tabs | `tab`s in this order: `Note`, `Properties`, `Outline`, `Links`, `Graph` | Each: an icon (`svg`, `aria-hidden`), `aria-selected`, `aria-controls` = its `tabpanel`, a hit area ≥ 48 × 48 px, `data-command` RA34's. The selected tab shows its icon and its visible name when the name fits (AP-2439); the others show their icon only. Exactly one is selected. A note always opens on `Note` (D-3044); Back restores the tab its history entry had (AP-2445) |
| Links badge | on the `Links` tab, `aria-hidden` | The number of linking objects (R15's count) when > 0, formatted with the region's grouping, `99+` above 99 (AP-2450); none at 0. The tab's accessible description is R15's `<n> objects link here` (plural forms), none at 0 |
| Tab page | `tabpanel` named after its tab | Fills the space from the app bar's bottom to the bottom bar's top (to the keyboard's top while the keyboard is shown), the viewport's full width. Only the selected panel is in the accessibility tree; the others are `hidden`. Each page starts with the note's title as `h1` (AP-2440) and keeps its own scroll position while the note stays open |
| `More actions` | `menu` | `Show Markdown source` / `Show formatted note`, `Pin` / `Unpin`, `Export…` (D-3602), `Move to trash` (AND-3's items without `Properties`); no `Find in note` (AP-2442) |
| Bottom bar | `navigation` `Main` | Four `button`s: `Menu`, `Search`, `New`, `Today` (D-3041); RA8's other rules unchanged |
| Pages without tabs | | `inbox`, `today` and `daily/<date>` without a file, `type/<key>`, `queries`, `query/<name>`, `tags`, `tag/<key>` (AP-2449), `search`, `conflicts`, `settings…`, `graph/<path>`, `new/<type>` (a draft until its first write): RA8's app bar as before (`Back`, the `h1`, no `More actions`) (D-3048) |

### RA32. The tab pages (boards V1…V5, 1b, 1c)

| Tab | Content, top to bottom | Reused rules |
| --- | --- | --- |
| Note | the type chip (the type's icon and name, a link to `type/<key>`), the `h1` title, `Save state` beside the title (AP-2441), the body (AND-3's editor or the read view of RA14) | D-3043: no strip, no `+N properties`, no property value |
| Properties | the `h1`, then the `list` `Properties`: the row `Type` (icon, name, link to `type/<key>`, read-only), the desktop attribute panel's rows in its order (types.md FR-EDT-07 AC-1 as changed by D-313, D-314, D-316: the type's attributes in schema order, `Tags`, `Aliases`, `Source`, `Review` when FR-TYP-08 AC-11's condition holds, `Created`, `Modified`), then `Other properties (<n>)` when n > 0. Each row ≥ 48 px high: the attribute's icon when it has `icon:` (D-2070, `aria-hidden`), its label, its value | android-edit.md FR-EDT-07 AC-24, AC-26 (editors, bytes, save path); no `Add property` (AP-2443) |
| Outline | the `h1`, then the `tree` `Outline`: one `treeitem` per heading of R171, in note order; or the text `No headings yet` (`outline.empty`) | R170's row look without chevrons; rows ≥ 48 px; R172's current section and jump (AP-2446) |
| Links | the `h1`, then the `tablist` `Links` with `tab`s `Backlinks` (with its count when > 0) and `Related`, each ≥ 48 px high; then the selected sub-tab's page | Backlinks: R15 as changed by D-368 (heading, groups, chips). Related: R178 (switch, list, excerpts, empty and loading states) |
| Graph | the `h1`, then a control row: `group` `Depth` with `button`s `1`, `2`, `3` (`aria-pressed`), the count line `<n> objects` (or `<shown> of <n> objects`, then ` · <k> hidden`), `button` `Full screen` (accessible name `Open graph full screen`); then the canvas down to the bottom bar | android-graph.md RA28's canvas, marks, labels, states, RA29's touch rules, the preview sheet; no zoom buttons, `Filters`, banner or `Recenter` (AP-2447) |

### RA33. What runs while a tab isn't shown (AP-2448)

| Data | Requested |
| --- | --- |
| Backlinks count (badge) | `index_backlinks` (`daily_backlinks` for a Daily Note) once when the note opens and again within 2 s of a change that affects it, on every tab |
| Backlinks list | the same answer as the badge (one read) |
| Related list | `index_related` only while `Links › Related` is shown (related.md AC-29) |
| Graph | `graph_neighbourhood` only while the Graph tab is shown |
| Outline | computed in the UI from the text the Note tab holds (R171 rule 1), never from the index |
| Properties | from the note's frontmatter as the editor holds it, plus the type file |

### RA34. Strings and commands (catalog keys, English text; NFR-OTH-02, FR-UX-03)

New keys (proposals for the contract):
- `phone.tabs` `Note views`
- `phone.tab.note` `Note` · `phone.tab.outline` `Outline` · `phone.tab.links` `Links` (also the sub-tablist's name); `Properties` reuses `phone.properties`, `Graph` reuses `phone.graph`
- `phone.links.backlinks` `Backlinks`; `Related` reuses `related.tab`
- `phone.badge.overflow` `{count}+` (shown as `99+`, AP-2450)
- `phone.graph.fullScreen` `Full screen` · `phone.graph.fullScreenName` `Open graph full screen`

Reused unchanged: `outline.empty`, `outline.tree`, R15's backlinks strings (heading, hint, group header, description with plural forms), R183's Related strings, AND-5a's `graph.*` and `phone.graph.*` keys except `phone.graph.empty`, AND-3's `Rename this note on the Mac.` description and save-state texts (editor.md R9). Removed: `phone.moreProperties` (`+{count} properties`), `phone.graph.empty`.

New commands (each `needsVault: true`, offered only on a route with tabs): `phone.tab.note`, `phone.tab.properties`, `phone.tab.outline`, `phone.tab.links`, `phone.tab.graph`, `phone.links.backlinks`, `phone.links.related`, `phone.graph.fullScreen`. Reused: `related.toggleLinked`, `graph.depth1`…`graph.depth3`, `graph.recenter` (`Center graph here`). Removed from the phone: `phone.graph` (the bottom-bar item).

---

### FR-UX-04 The note's app bar with tabs (adds to AC-1…AC-14)

- **AC-15** **Five tabs between `Back` and `⋯` (RA31; D-3040, D-3044; board V1).** On `backlinks/`, Cíl opened from `search`, at 412 × 915 and 360 × 800:
  - the `banner` holds, in this order, `Back`, the `tablist` `Note views` with exactly five `tab`s `Note`, `Properties`, `Outline`, `Links`, `Graph`, and `More actions`; it holds no `heading`;
  - `Note` is selected (`aria-selected="true"`, the only one), its `tabpanel` `Note` is shown, and the other four panels are `hidden` and not in the accessibility tree;
  - each tab has an `svg` icon with `aria-hidden="true"` and its accessible name; an unselected tab has no visible text;
  - the shown `tabpanel`'s top equals the banner's bottom (± 1 px), its bottom the bottom bar's top (± 1 px), its width the viewport's (± 1 px); FR-UX-04 AC-6 holds (no sideways page scroll);
  - tapping each tab in turn selects it, shows its panel and hides the previous one; the route (`location`) is unchanged, the history length is unchanged, and no `nav_opened` is sent;
  - opening Cíl again (from `search`, a chip, a pinned item, a cold start landing on it, FR-HOM-04 AC-1) shows `Note` selected, whatever tab was selected before (D-3044).

  *(L5p; L1 for `noteTabsFor`)* Test: `fr_ux_04_ac15_five_note_tabs_in_the_app_bar`
- **AC-16** **48 px targets, and the selected tab's name only when it fits (AP-2439).** On Cíl, with `Back` shown, each tab selected in turn, at 360 × 800, 412 × 915 and 915 × 412, in English and with the pseudo-locale:
  - every `tab`, `Back` and `More actions` has a hit area of at least 48 × 48 px (FR-UX-04 AC-5's method), and no two hit areas overlap;
  - the `tablist`'s box lies between `Back`'s right edge and `More actions`' left edge, and it never scrolls (`scrollWidth ≤ clientWidth`);
  - the selected tab's visible name is either shown whole on one line (`scrollWidth ≤ clientWidth`, one line box, no `…`) or not rendered; it is not rendered only when rendering it would make the tablist wider than the space between `Back` and `More actions` (L1: the fit rule over measured widths);
  - positive controls: at 412 × 915 in English the selected `Note`, `Links` and `Graph` show their names; at 915 × 412 every selected tab shows its name;
  - without `Back` (a cold start landing on Cíl), the tablist is wider and the rules above hold.

  *(L1; L5p)* Test: `fr_ux_04_ac16_tab_targets_and_the_name_fit_rule`
- **AC-17** *(changed by [android-menu.md](android-menu.md); D-3120…D-3131)* **The bottom bar has four items again (D-3041).** On every route of RA9 (as changed below) at 412 × 915, 360 × 800 and 915 × 412:
  - the `navigation` `Main` holds exactly four `button`s in this order: `Menu`, `Search`, `New`, `Today`, each an icon with a visible label, each hit area ≥ 48 × 48 px, each label whole in at most two lines at 360 px;
  - no element on any route has the accessible name `Graph` outside a note's tablist and the graph page's `h1`, and no control carries `data-command="phone.graph"`;
  - `aria-current="page"` is on `Search` exactly on `search` and on `Today` exactly on today's daily route; on `graph/<path>` no item is current;
  - the route `graph` (no path) lands as an unknown route does (FR-UX-02's not-found rule) and no control links to it (AP-2451);
  - the bar is hidden while the on-screen keyboard is shown and while a full-screen map is open (RA8, unchanged).

  *(L5p)* Test: `fr_ux_04_ac17_four_item_bottom_bar`
- **AC-18** **Tabs only on notes (D-3048; AP-2449).**
  - These routes show RA31's tabs: `note/Pages/Cíl.md`; `note/Pages/Osamělá.md`; `daily/2026-10-07` (backlinks' Denní, a file); `note/Images/Graf výdajů.md` (graph fixture, an Image object); Neplatná (`editor/`, read view); the NFD-named Poznámka (read-only, android-edit.md FR-FMT-12 AC-18).
  - These show RA8's app bar with the `h1` and no `tablist`: `inbox`, `daily/2026-11-13` (outline fixture, no file), `type/page`, `queries`, `query/<name>` (views fixture), `tags`, `tag/účty` (graph fixture), `search`, `conflicts`, `settings`, `graph/Pages/Plán čtvrtletí.md`, `new/page`.
  - On `new/page`, typing `Výlet` into `Title` and ⏎ (android-edit.md FR-EDT-01 AC-18's first write) replaces the route with `note/Pages/Výlet.md` and shows the tabs with `Note` selected; the caret stays at the start of the body and the keyboard stays shown.
  - On the virtual `daily/2026-11-13`, the first keystroke (`daily_create`, android-edit.md FR-DLY-02 AC-11) shows the tabs with `Note` selected; the typed character is in the file and the caret after it.

  *(L1 for `noteTabsFor`; L5p)* Test: `fr_ux_04_ac18_tabs_only_on_notes`
- **AC-19** **Switching keeps each tab's place (AP-2452; T1 for the edit).** On Plán (outline fixture) in the editor:
  - with the Note tab scrolled so that `Den 1` is the first visible block and the caret in its paragraph, tapping `Properties`, `Links`, `Graph` and `Note` again shows `Den 1` as the first visible block (± one line), the editor's document unchanged, the same undo depth (`__TEGG_TEST__.editor.undoDepth()`), and the editor element is the same DOM node (not re-created);
  - with the keyboard shown, tapping another tab hides the keyboard (LA: `mInputShown=false` within 500 ms) and the app bar stays at the top; `Note` again shows no keyboard until the body is tapped;
  - the Outline tab scrolled to its end and the Links tab scrolled by 300 px keep those scroll positions (± 1 px) when the user leaves and comes back while the note stays open;
  - a horizontal touch drag of 200 px in both directions over each tab page (and over the Graph canvas) never switches the tab (RA12, AP-2040);
  - a rotation to 915 × 412 and back keeps the selected tab and its scroll position (± one line).

  *(L5p; LA for the keyboard and the rotation)* Test: `fr_ux_04_ac19_switching_keeps_each_tabs_place`
- **AC-20** **`More actions` on a note (AP-2442).** On Cíl, `More actions` lists exactly `Show Markdown source`, `Pin`, `Export…` (D-3602), `Move to trash` (RA14 without `Properties`); on Neplatná (invalid frontmatter, so source view and read-only, NFR-REL-03; AND-3 removes `Pin` on read-only notes) exactly `Show formatted note` *(changed by D-3065)* and `Export…` (D-3602). No item is named `Find in note` or `Properties`, no `dialog` `Properties` opens from any control, and the app bar holds no `Find in note` button. `Show Markdown source` switches the Note tab to the source view (and selects `Note` when another tab is shown). *(L5p)* Test: `fr_ux_04_ac20_more_actions_on_a_note`
- **AC-21** **The title and the save state on the tab pages (AP-2440, AP-2441; board V1…V5).** On Psaní (`editor/` + `phone-edit/`):
  - each of the five tab pages starts with the `h1` `Psaní` (on Note after the type chip), with the description `Rename this note on the Mac.`; a tap on it shows no keyboard; there is exactly one `h1` in the accessibility tree *(in a vault with built-in sync the Note tab's `h1` holds the `Title` field, D-3601, android-sync.md FR-EDT-01 AC-21)*;
  - the `status` `Save state` follows the `h1` on every tab page, with editor.md R9's texts: `Saved` and `Saving…` as an icon with the text visually hidden, `Not saved`, `Changed outside Tegg` and `Read-only` as visible text; after a property edit on Properties it reads `Saving…` and then `Saved` without leaving the tab;
  - the merge banner (`alert` `Changed outside Tegg`, android-edit.md FR-SYN-03 AC-41) and the deleted alert show directly below the app bar on whichever tab is shown, and their choices work there;
  - at 360 × 800 a title of 120 characters wraps inside the page (no sideways scroll) and never enters the app bar.

  *(L5p)* Test: `fr_ux_04_ac21_title_and_save_state_on_tab_pages`

### FR-EDT-07 The Properties tab (adds to AC-1…AC-26)

- **AC-27** **Every property as a row with its icon (RA32; D-3043, D-2070; AP-2454; T2).** On Sněžka z Pece (`views/` + `new-empty/.tegg/` + `cards/`, cards clock, region `en-US`, Date & time `Region`) at 412 × 915, the Properties tab shows the `h1`, then the `list` `Properties`:
  - first the row `Type` with the type's `map` icon and `Výlet`, a link that opens `type/výlet`;
  - then exactly the rows the desktop attribute panel shows for Sněžka z Pece, in the same order, with the same labels and the same displayed values (the test renders the desktop panel with `'macos'` at 1440 × 900 in the same run and compares label, value text and icon name per row): `stav`, `náročnost`, `kraj`, `vybavení`, `Délka v km`, `termín`, `odkaz`, `průvodce`, `poznámka`, `Tags`, … , `Created`, `Modified`;
  - rows of attributes with `icon:` start with that icon (`circle-dot`, `map-pin`, `backpack`, `calendar`, `link`; `Délka v km`'s unknown name drawn as the desktop draws it); `náročnost`, `průvodce` and `poznámka` have no icon; each icon is `aria-hidden` and a row's accessible name is its label;
  - tags and relation values are chips (`Eva Lindová` opens her note on its Note tab; a tag chip opens `tag/<key>`); dates follow the Date & time setting as on the desktop; with the zone America/Los_Angeles `termín` still shows 14 February 2026;
  - every row is at least 48 px high, and at 360 × 800 the ten `vybavení` values wrap inside the row (no sideways scroll);
  - on Porada (`types/`) the last row is `Other properties (1)`, collapsed; expanded it lists `nálada` read-only.

  Showing the tab is zero writes. *(L5p)* Test: `fr_edt_07_ac27_properties_tab_rows_and_icons`
- **AC-28** **Edited in place, one write (D-2413, D-3043; T1).** On `types/`, every editable row of Porada, Rozpočet and Prázdná schůzka opens its AND-3 editor from the row: a text, number, URL or e-mail value becomes a field inside the row with the focus and the keyboard; a Select, Multi-select or relation opens AND-3's list or picker over the tab; a Date or Date-time opens the one date picker (D-763). Closing returns to the Properties tab with the edited row in view and the new value shown.
  - android-edit.md FR-EDT-07 AC-24 (bytes equal to the desktop's, one `note_write` with the note's version as base) and AC-26 (a refused `Conflict` shows the merge banner with the value kept; a property and a body edit within 1 s in one write) hold for edits made in the tab.
  - With `Sál B` typed into `místo` and not committed, tapping `Note`, `Back`, or sending the app to the background (HOME) commits it first: exactly one `note_write`, and the file holds `místo: Sál B` once.
  - Esc-equivalents (system Back with the field open) close the keyboard first and keep the typed text in the field (RA12's first row); a second Back commits as above and leaves.

  *(L5p; LA for HOME)* Test: `fr_edt_07_ac28_properties_edited_in_place`
- **AC-29** **What stays read-only, and no `Add property` (D-72, D-834, D-2007; AP-2443).**
  - The `Type`, `Created` and `Modified` rows and `Other properties` have no control (no input, option list or `contenteditable`); a tap on `Type` opens `type/<key>`, a tap on the others does nothing.
  - The tab has no `Add property`, `Change type…`, `Delete property`, `Add to type` or any control whose command is a schema change; the fake core records no `type_patch`, `type_create` or `type_delete` during this test.
  - On Neplatná (invalid frontmatter) and the NFD-named Poznámka every row is read-only, each value control `aria-disabled` with the reason the Note tab shows, and a tap writes nothing.

  *(L5p)* Test: `fr_edt_07_ac29_read_only_rows_and_no_add_property`
- **AC-30** **The Note tab keeps only the type chip (D-3043; board V1).** On Mapa bez severu (`views/` + `phone/`; Book with `preview: [author, status]`) and on Sněžka z Pece:
  - between the app bar and the body the Note tab shows the type chip (`Book` with its icon; `Výlet`), the `h1` and `Save state`, and nothing else (a note with a review state also has the review button, D-3326): no `Eva Lindová` chip, no `Status` value, no button whose name starts with `+` and ends with `properties`/`property`;
  - the type chip is a link that opens `type/book` (`type/výlet`);
  - no `dialog` named `Properties` exists on any route, and the catalog has no `phone.moreProperties`.

  *(L5p; L1 for the catalog)* Test: `fr_edt_07_ac30_note_tab_shows_only_the_type_chip`

### FR-INB-02 Reviewing from the Properties tab (adds to AC-1…AC-18)

- **AC-19** **The review control is the `Review` row (AP-2444; T1).** *(Replaced by D-3326: the control is the button on the Note tab's title line, note-header.md FR-INB-02 AC-20; what it writes, the Inbox count and the notes that have it stay as here.)* On `inbox/`, Q1 (a Quick Note with `review: unreviewed`) opened from its Inbox row:
  - its Note tab has no review control; its Properties tab has the row `Review` with the `checkbox` `Mark reviewed` (48 × 48 px hit area), in the desktop panel's place for it (types.md FR-EDT-07 AC-1);
  - checking it writes as android-edit.md FR-INB-02 AC-18 says (one `note_write`, `review: reviewed`), the checkbox becomes `Reviewed`, and the Inbox count in the drawer drops within 1 s; unchecking writes `review: unreviewed`;
  - a Daily Note with a file (`daily/2026-10-07`) has the row as well; a Page without the review workflow (Cíl) has none;
  - the Inbox row's `Reviewed` checkbox is unchanged.

  *(L5p; LA once)* Test: `fr_inb_02_ac19_review_row_on_the_properties_tab`

### FR-EDT-11 The Outline tab (adds to AC-1…AC-20)

- **AC-21** **The headings as a full, unfolded list (RA32; D-3042; board V3, 1b; AP-2446; T2).** On `outline/` at 412 × 915:
  - Plán's Outline tab shows the `h1`, then the `tree` `Outline` with exactly the README's 11 rows in order (`Cíle` 1·1 … `Rozpočet` 2·2), each `treeitem` named by its text with `aria-level` = its depth; each row's left inset is 14 × (depth − 1) px more than a depth-1 row's (± 1 px); each row is at least 48 px high;
  - no row has a chevron, `aria-expanded`, `Expand` or `Collapse`; Čtenářské lists all 51 rows (the tree scrolls; every row reachable); Okraje lists exactly its 11 rows and none of its "Not listed" lines;
  - row weights and colours are R170's row type (depth-1 level-1 rows weight 500, others 400, levels 5 and 6 `--muted`);
  - Dlouhé's long heading is one line cut with `…` at 360 × 800 (`text-overflow: ellipsis`), its accessible name the full text;
  - a tap on a row and a horizontal drag over the tree never fold, select text or switch the tab without the jump of AC-23.

  *(L1 for the rows; L5p)* Test: `fr_edt_11_ac21_outline_tab_lists_every_heading`
- **AC-22** **The current section from the Note tab (R172; AP-2446; T2).** On Plán, with the Note tab scrolled so that `Ráno: strategie`'s top is 10 px above the line at the Note page's top + 30 px, the Outline tab shows `Ráno: strategie` with `aria-current="location"`, R170's 3 px bar and weight 600; its ancestors `Den 1` and `Program` have weight 600; no other row is bold except depth-1 level-1 rows' 500. R172's rules 2 and 3 hold (scrolled to the top: no current row; scrolled to the end: `Rozpočet`). Opening the Outline tab scrolls the tree so that the current row is fully in view. The test reads the same section from `__TEGG_TEST__.outline.current()`. *(L5p)* Test: `fr_edt_11_ac22_current_section_on_the_phone`
- **AC-23** **A tap jumps on the Note tab (R172; board O1; AP-2446; T1, T2).** On Plán, Note tab at scrollTop 0:
  - a tap on `Den 2` selects `Note`, puts `Den 2`'s top 24 px (± 2) below the Note page's top, and gives it `data-outline-flash` for 2,000 ms (± 100), then no flash; under `prefers-reduced-motion: reduce` there is no fade;
  - no caret is placed and no keyboard shows (LA: `mInputShown=false`); `dirty()` stays false, the undo depth is unchanged, zero writes;
  - on Okraje, taps on the 9th, 10th and 11th rows (`Poznámky` 2·2, `Poznámky` 3·3, `Poznámky` 2·2) land on the first, second and third `Poznámky` heading by position (`from`), never all on the first;
  - on Okraje, a tap on `Skrytý nadpis` unfolds its callout in the view and lands on it; the file keeps the callout's `-` marker (zero writes);
  - with the heading deleted by the fake core's external change in the moment before the tap (R172 rule 9), nothing scrolls and the tree refreshes.

  *(L5p; LA once for the keyboard)* Test: `fr_edt_11_ac23_tap_jumps_on_the_note_tab`
- **AC-24** **No headings, and live updates (board O2; NFR-PERF-08; T2).**
  - On Bez nadpisů the Outline tab shows the `h1` and the text `No headings yet`, and the tab stays in the bar.
  - Typing `## Termíny` as a new block on Bez nadpisů's Note tab, then tapping `Outline`, shows one row `Termíny` 2·1 (no save needed: the outline follows the editor's text, R171 rule 1).
  - With Plán's Outline tab shown and no unsaved edit, another program appending `\n## Rezervy\n\nText.\n` adds the row `Rezervy` at the end within 2 s, with the tree's scroll position kept.
  - Den (`Daily/2026-11-12.md`) lists `Čtvrtek`, `Ráno`, `Večer`; the virtual `daily/2026-11-13` has no tabs (FR-UX-04 AC-18).

  *(L5p; LA once for the external change)* Test: `fr_edt_11_ac24_no_headings_and_live_updates`
- **AC-25** **The source view and read-only notes.** With Plán's Note tab in the source view (`Show Markdown source`), the Outline tab lists the same 11 rows, and a tap on `Den 1` scrolls the source view so that its line's top is 24 px (± 2) below the page's top, with the flash; no caret. On Rozbitá (invalid frontmatter, so source view, NFR-REL-03) the tab lists `První v rozbité`, `Druhý v rozbité` and the jump scrolls the source view to the heading's line *(changed by D-3065)*. Zero writes. *(L5p)* Test: `fr_edt_11_ac25_outline_with_source_and_read_views`

### FR-LNK-01 The Links badge and the Backlinks sub-tab (adds to AC-1…AC-27)

- **AC-28** **The badge counts what the sub-tab lists (RA31; T2).** On `backlinks/`:
  - on Cíl, with any tab selected, the `Links` tab shows the badge `9` and has the accessible description `9 objects link here`; the Backlinks sub-tab shows the count `9` and the heading `9 objects link here`; the three numbers equal the number of chips the sub-tab draws;
  - on Osamělá, no badge, no description and no sub-tab count;
  - on Denní (`daily/2026-10-07`), the badge equals the number of sources `daily_backlinks` returns;
  - with Cíl's Note tab shown, another program adding `Viz [[Cíl]].` to Osamělá changes the badge to `10` within 2 s; removing it changes it back within 2 s;
  - with the Czech test catalog, the description takes the `one`, `few` and `other` forms for 1, 3 and 5;
  - with 100 and with 1,250 runtime sources linking a runtime note, the badge reads `99+` and the description `100 objects link here` / `1,250 objects link here` (AP-2450); the badge stays inside the tab's box.

  *(L1 for the badge text; L5p)* Test: `fr_lnk_01_ac28_links_badge_counts_backlinks`
- **AC-29** **`Links` opens on Backlinks, the desktop tab as a page (D-3044, D-368; board V4).** On Cíl at 412 × 915 and 360 × 800:
  - tapping `Links` shows the `tablist` `Links` with `Backlinks` selected and `Related`; selecting `Related`, then `Note`, then `Links` again shows `Backlinks` selected; so does reopening Cíl; no `ui_state_set` is sent for any of it;
  - the Backlinks page shows the `h2` `9 objects link here`, then the groups of backlinks.md FR-LNK-01 AC-3 in order (`Pages, 4`, `Quick Notes, 1`, `Daily Notes, 1`, `Schůzky, 2`, `neznámý, 1`) with header `button`s (`aria-expanded`, a tap collapses and expands, not stored), and the chips of AC-17 and AC-22 in AC-18's order; no excerpt, no `Show <n> more`, no `Unlinked mentions`;
  - each header button and each chip has a hit area ≥ 48 px high; a 120-character title wraps inside the page (AC-25's rule at the page's width);
  - Osamělá shows `No backlinks yet` and the hint `Link to this note with [[ or @ from another note.`;
  - with 300 runtime sources the page draws at most 100 entry elements while scrolling and shows the last chip whole at the end (AC-26).

  Zero writes. *(L5p)* Test: `fr_lnk_01_ac29_backlinks_sub_tab`
- **AC-30** **A chip opens its source (D-368, D-255; FR-NAV-08 AC-3; AP-2445).** On Cíl's Backlinks page scrolled by 200 px, a tap on `Odkazy v textu` opens `note/Pages/Odkazy v textu.md` with `Note` selected and one `nav_opened`; no preview opens in any `preview.mode`. A long press of 800 ms on a chip does nothing. Back returns to Cíl with `Links › Backlinks` selected and the page's scroll position (± 1 px). Zero writes. *(L5p; LA once)* Test: `fr_lnk_01_ac30_chip_opens_the_source`
- **AC-31** **Live while shown (backlinks.md AC-9, AC-21; T2).** With Cíl's Backlinks page shown and scrolled to its middle, the changes of FR-LNK-01 AC-9 (Osamělá links Cíl; Rychlá poznámka's links removed; Starší porada trashed; Bez typu's `type:` set to `page`) each show within 2 s, the badge and the counts follow, the scroll position is kept, and nothing is written. *(L5p; LA in FR-SYN-03 AC-51)* Test: `fr_lnk_01_ac31_backlinks_live_while_shown`

### FR-LNK-15 The Related sub-tab (adds to AC-1…AC-35)

- **AC-36** **The desktop Related tab as a page (R178; board 1c R1, R3).** On `related/` at its clock, Rozpočet's `Links`, then `Related`:
  - sends exactly one `index_related` `{ path: "Pages/Rozpočet na offsite 2027.md", showLinked: false }` and no `ui_state_set`;
  - shows the `switch` `Show linked notes` (unchecked, hit area ≥ 48 px high), then the `list` `Related notes` with exactly 2 `listitem`s, Den 30. 9. then Úkol, with AC-22's chips; no count, no group, no heading with a number;
  - each excerpt is the whole sentence in a `p[data-related-excerpt]` clamped to 3 lines at the page's width, with no `link` role and no `tabindex`; a tap on it does nothing;
  - the empty cases of AC-24 (Svatba, Buben, Zahrada with linked hidden; Svatba trashed by another program while shown, within 2 s) show the switch and `No related notes` only; `Not enough text to find related notes` appears nowhere;
  - a tap on Úkol's chip opens it with `Note` selected and one `nav_opened`, no preview; Back returns to Rozpočet on `Links › Related` with the list's scroll position.

  *(L5p)* Test: `fr_lnk_15_ac36_related_sub_tab`
- **AC-37** **The `Show linked notes` switch on the phone (D-1695; board R2; T2).** On Souhvězdí, turning the switch on sends one `ui_state_set` with the top-level `related: { showLinked: true }` and one `index_related` with `showLinked: true`; the list becomes related.md AC-12's linked-shown list with the mark `Linked` on Hvězda 02 and Hvězda 01 only (their chips described `Linked with this note`). The choice holds on every note, in the `shell/` vault opened on the same phone, and after a cold start (LA). A missing value or `showLinked: "yes"` reads as off and isn't rewritten until the switch changes. *(L5p; LA for the cold start)* Test: `fr_lnk_15_ac37_show_linked_switch_on_the_phone`
- **AC-38** **Worked out only while shown; live while shown (D-1688, related.md AC-27…AC-30; T2).**
  - Opening 5 notes, showing each of `Note`, `Properties`, `Outline`, `Graph` and `Links › Backlinks` on them, and 3 external changes cause 0 `index_related` calls; selecting `Related` causes exactly 1. Leaving `Related` for another tab and 3 more external changes cause 0.
  - With Včelstvo's Related page shown, another program moving Prohlídka to `.trash/` shows `No related notes` within 2 s and moving it back shows [Prohlídka] within 2 s; ten changes within 500 ms cause at most 3 calls and the final list equals a fresh query.
  - With the fake core answering Rozpočet's request after 800 ms, opening Hiking before the answer (Back, then Hiking from `search`, then `Links › Related`) shows only Hiking's list; a mutation observer records no list of another note drawn on any frame. `Loading…` appears no earlier than 300 ms after the request; with 250 ms it never appears; while the core reports `indexing` the page shows `Loading…` and then the list without a reload.

  *(L5p; L4 for the core's counter: 0 lists computed with no Related page shown for 60 s)* Test: `fr_lnk_15_ac38_related_only_while_shown`

### FR-GRP-01 The Graph tab (adds to AC-1…AC-80; AC-74…AC-80 are slice GL's, graph.md part six)

- **AC-81** **The local graph fills the page (RA32; D-3040; board V5; AP-2447, AP-2448; T2).** On `graph/`, Plán čtvrtletí's note, at 412 × 915 and 360 × 800, with no stored graph state:
  - before `Graph` is selected, no `graph_neighbourhood` is sent; selecting it sends exactly one `{ centre: "Pages/Plán čtvrtletí.md", depth: 1, hiddenTypes: [], cap: 60, showAll: false }`;
  - the page shows the `h1`, the control row (`Depth` with `1` pressed, `10 objects`, `Full screen`), then the canvas; the canvas's top equals the control row's bottom (± 1 px), its bottom the bottom bar's top (± 1 px), its width the viewport's (± 1 px); the page doesn't scroll;
  - the node positions (layout units, read from the DOM) equal the shared layout function's output for this result and the tab canvas's size, called in L1 with the same module and constants as android-graph.md FR-GRP-01 AC-64 (± 0.01); no position, ring shape or aspect ratio is fixed here, so the tab follows whichever layout is on main; the marks and labels are AND-5a's (FR-GRP-05 AC-12's rules, measured against the same function);
  - there is no `Zoom in`, `Zoom out`, `Fit to screen`, `Filters`, banner, `Recenter`, `Depth and filters` sheet or preset control in the tab;
  - choosing `2` draws 19 nodes, shows `19 objects`, presses `2`, and sends one `ui_state_set` whose `vaults[<vault>].graph.full.depth` is 2 (the one phone setup, AP-2447); choosing `2` again does nothing;
  - a one-finger drag pans and a two-finger pinch zooms (Chromium) as android-graph.md FR-GRP-01 AC-63, between 25 % and 400 %; `visualViewport.scale` stays 1; a horizontal drag never switches the tab; the zoom and pan are never stored;
  - leaving the tab and coming back shows the same depth with the camera at its first paint.

  *(L1 for the layout comparison; L5p; LA once)* Test: `fr_grp_01_ac81_graph_tab_fills_the_page`
- **AC-82** **At most 60 nodes in the tab (D-3045, D-978, D-3015; AP-2447; T2).** With the hub generated, on Rozcestník's note: at depth 1 the tab draws its 41 nodes and `41 objects`; at depth 2 the request has `cap: 60`, the tab draws exactly the 60 nodes of android-graph.md FR-GRP-01 AC-62 (Rozcestník, the 40 `Paprsek NN`, `Uzel 01-a` … `Uzel 10-a`) and the line `60 of 161 objects`, with no banner; at depth 3 `60 of 1,361 objects` (`1 361` with region `cs`). Široký at depth 1 draws 161 nodes with `161 objects` (depth 1 is never cut). *(L4 for the kept sets; L5p)* Test: `fr_grp_01_ac82_sixty_nodes_in_the_tab`
- **AC-83** **`Full screen`, and Back to the tab (D-3045, D-3026; board V5, G1; AP-2445, AP-2447).** On Plán čtvrtletí's Graph tab at depth 2 with Rozpočet selected:
  - `Full screen` opens `graph/Pages/Plán čtvrtletí.md` as a new history entry, at depth 2, with `Filters` and the `Depth and filters` sheet of android-graph.md RA28 as changed by graph.md R255 (no presets), the cap 60, nothing selected;
  - unticking Tags in that sheet, then Back, returns to the note with `Graph` selected, at depth 2 with Tags hidden: the line ends with ` · 5 hidden` *(changed by D-3065: unticking Tags hides 5 nodes at depth 2 in the fixture)* and the drawn nodes equal a fresh request with `hiddenTypes: ["tag"]`; nothing is selected, no sheet is shown and the camera is at its first paint (scale ± 0.001, translation ± 0.5 px);
  - a second Back leaves the note to the route it was opened from.

  *(L5p; LA once)* Test: `fr_grp_01_ac83_full_screen_and_back_to_the_tab`
- **AC-84** **States and live updates in the tab (R110; D-915; AP-2448; T2).**
  - Osamělá's Graph tab shows `No links yet` with the canvas named `Local graph: Osamělá has no links`; the depth buttons are `aria-disabled`; `Full screen` stays enabled and opens Osamělá's graph.
  - With the fake core answering after 800 ms: `Building the graph…` from 300 ms; none with 250 ms. An error other than `Cancelled` and `NotReady` shows `Couldn't draw the graph. Try again.` as an `alert`.
  - With Plán's Graph tab shown, another program adding `Viz [[Plán čtvrtletí]].` to Osamělá adds Osamělá within 2 s (`11 objects`); ten changes to Plán within 500 ms cause at most 3 requests and the final graph equals a fresh request.
  - With Plán's Note tab shown, the same change causes 0 `graph_neighbourhood`; selecting `Graph` afterwards sends one request and shows `11 objects`.

  *(L5p; LA in FR-SYN-03 AC-51)* Test: `fr_grp_01_ac84_graph_tab_states_and_live_updates`

### FR-GRP-03 A tap in the Graph tab (adds to AC-1…AC-14)

- **AC-15** **A tap selects; only `Open` opens (D-3046, D-2833, D-3006; AP-2447; T2).** On Plán čtvrtletí's Graph tab at depth 2:
  - a tap on Rozpočet's mark selects it (FR-GRP-03 AC-11's highlight) and shows the non-modal preview sheet of android-graph.md FR-GRP-06 AC-13 and AC-14 (`complementary` `Preview`, at most 45 % of `innerHeight`, above the bottom bar) with `Center graph here` and `Open`; no route change, no `nav_opened`, zero writes;
  - the 24 px rule of FR-GRP-03 AC-12 picks the node (the test picks points from the DOM's rectangles); a tap on empty canvas clears the selection and closes the sheet;
  - a double-tap (150 ms apart), a long press of 800 ms and a two-finger tap open nothing and change no zoom; the same with `preview.mode` stored as `hover` and as `off`;
  - `Open` opens `note/Projekty/Rozpočet 2027.md` with `Note` selected and one `nav_opened`; Back returns to Plán with `Graph` selected at depth 2, nothing selected;
  - `Center graph here` on Rozpočet opens `graph/Projekty/Rozpočet 2027.md` full screen as a new history entry (AP-2447); Back returns to Plán's Graph tab;
  - with the sheet shown, system Back closes it and clears the selection without leaving the note.

  *(L5p; LA once for `Open` and Back)* Test: `fr_grp_03_ac15_tap_in_the_graph_tab`

### FR-NAV-03 Back with tabs (adds to AC-1…AC-20)

- **AC-21** *(changed by [android-menu.md](android-menu.md) FR-NAV-03 AC-23; D-3120…D-3131)* **Tabs are not history; Back restores the tab (AP-2445).** On the device with `backlinks/`: cold start on `inbox` → Cíl from `search` → `Links` → chip `Odkazy v textu` → `Outline` on Odkazy v textu → back to `Note`. Then each system Back (`input keyevent KEYCODE_BACK`):
  1. returns to Cíl with `Links › Backlinks` selected and its scroll position;
  2. returns to `search`;
  3. returns to `inbox`.

  Switching among Odkazy v textu's tabs added no entry. On Plán (outline fixture), a jump from the Outline tab, then one Back, leaves Plán (the jump adds no entry; Back never shows the Outline tab again). With a sheet, a menu or the keyboard shown, Back first closes it (RA12's order). The edge gesture and the app bar's `Back` do the same; L5p checks the order with `__TEGG_TEST__.systemBack()`. The vault is untouched. *(LA; L5p)* Test: `fr_nav_03_ac21_back_with_tabs`

### FR-UX-03 Tab controls are commands (adds to AC-1…AC-69)

- **AC-70** **Every new control carries a command (AP-2041's rule; RA34).** FR-UX-03 AC-58's rule holds on Cíl, Plán čtvrtletí and Rozpočet with each tab and each Links sub-tab shown, the preview sheet open, and an editor of the Properties tab open:
  - the tabs carry `phone.tab.note`, `phone.tab.properties`, `phone.tab.outline`, `phone.tab.links`, `phone.tab.graph`; the sub-tabs `phone.links.backlinks`, `phone.links.related`; `Full screen` `phone.graph.fullScreen`; the switch `related.toggleLinked`; the depth buttons `graph.depth1`…`graph.depth3`; `Center graph here` `graph.recenter`; the group headers and the Properties tab's controls a command of the contract's;
  - outline `treeitem`s, backlink and related chips, chips in property values and graph nodes are exempt, as rows of object lists and map nodes are;
  - `phone.graph` is not registered, and the `phone.tab.*` and `phone.links.*` commands are not offered on routes without tabs;
  - running each offered command by id (`__TEGG_TEST__.run`) has the tap's effect (`phone.tab.outline` shows the Outline tab; `phone.links.related` sends one `index_related`).

  *(L1 for the phone command list; L5p)* Test: `fr_ux_03_ac70_tab_controls_are_commands`

### AR-03 `index_related` on Android (adds to AC-1…AC-18)

- **AC-19** **The Related command joins the Android set; the last note's commands go (D-3040; AP-2451).** RA2 as changed below:
  - the host test of AR-03 AC-9 finds `index_related` in `commands::ANDROID`, in the Android capability and in the Android handler; group O is exactly `graph_among`, `trash_delete`, `trash_empty`; `android_last_note_set` and `android_last_note_get` are in no command set, capability or handler; the `android-check` step compiles (XC);
  - on the device, `index_related` for Rozpočet answers with its 2 entries (positive control), and `graph_among`, `trash_empty` return an error with no effect (same pid, vault untouched);
  - with `'android'`, AR-03 AC-13's DOM walk passes on RA31…RA32's surfaces, and the IPC client never invokes an RA2-excluded command during FR-SYN-06 AC-68's tour;
  - an existing `last-note.json` in the vault's private folder is left as it is and never read;
  - with `'macos'`, the L5 suites pass unchanged and no `tablist` `Note views`, `phone.tab.*` key or `[data-layout="phone"]` renders.

  *(L1; XC; LA; L5p; L5)* Test: `ar_03_ac19_related_on_android_and_no_last_note`

### FR-UX-08 TalkBack with tabs (adds to AC-1…AC-42)

- **AC-43** **Names, roles and states (RA31, RA32).** At L5p on Cíl and Plán čtvrtletí:
  - the `tablist` `Note views` holds five `tab`s with the names `Note`, `Properties`, `Outline`, `Links`, `Graph`, whether or not a name is visible; `Links` has the description `9 objects link here` (none on Osamělá); the badge is `aria-hidden`;
  - the shown `tabpanel` is named after its tab and is the tab's `aria-controls` target; the hidden panels and the Note tab's hidden editor are not in the accessibility tree;
  - the sub-tablist `Links` holds `Backlinks` (description `9 objects link here`) and `Related`; the outline is a `tree` `Outline` with `treeitem`s named by their texts and `aria-level`s; the Properties rows are named by their labels;
  - selecting a tab by a bare `click` (as TalkBack's activation sends) moves the focus to the shown page's `h1`; the outline's jump moves it to the target heading; Back after `Open` from a chip puts it on the restored page's `h1`;
  - the graph's nodes are named as android-graph.md FR-UX-08 AC-39 says.

  *(L5p computed accessible names)* Test: `fr_ux_08_ac43_tabs_named_for_talkback`
- **AC-44** **On the device.** `uiautomator dump` on Cíl lists `Back`, the five tabs (each `clickable="true"`, `selected="true"` on `Note` only), `More actions`, and the bottom bar's four items `Menu`, `Search`, `New`, `Today`, each enabled; after selecting `Links`, `selected` moves to `Links` and the dump lists `Backlinks`, `Related` and the 9 chips' titles. With `settings put system font_scale 2.0`, every tab keeps a hit area of at least 48 × 48 device-independent px, no tab or label overlaps another, and the page has no sideways scroll. *(LA)* Test: `fr_ux_08_ac44_tabs_on_the_device`

### FR-UX-05 The tabs in both themes (adds to AC-1…AC-37)

- **AC-38** **Contrast on every tab page.** In light and dark at 412 × 915: Cíl with each tab selected in turn (Backlinks and Related shown, the badge, the empty states on Osamělá and Svatba), Sněžka z Pece's Properties tab with a field and the date picker open, Plán's Outline tab with a current row and during the jump's flash, Plán čtvrtletí's Graph tab with Rozpočet selected and its sheet, and Osamělá's `No links yet`: axe `color-contrast` reports zero violations outside `[data-dimmed="true"]`, FR-UX-05 AC-5 holds (no colour from the other theme), and the selected tab is told apart from the others by more than colour (its background and its name or its background alone, AP-2439). *(L5p; L1 tokens)* Test: `fr_ux_05_ac38_tabs_in_both_themes`

### NFR-OTH-02 Strings of AND-6 (adds to AC-1…AC-35)

- **AC-36** **Catalog, plurals, pseudo-locale.**
  - RA34's new keys are in the catalog with those texts; `phone.moreProperties` and `phone.graph.empty` are gone; no literal in `app/ui/src/phone/` (AC-1's L0 rule).
  - With the Czech test catalog, the Links description picks three forms for 1, 3 and 5 and the graph count line groups `1 361`.
  - With the pseudo-locale, every tab page, the sub-tabs, the badge description, `Full screen`, the outline's empty state, the Properties labels of built-in rows (`Type`, `Tags`, `Created`, `Modified`, `Review`) and every accessible name show inside `⟦ ⟧`, except titles, type names, attribute names, tag names, heading texts and excerpts (user content).

  *(L0; L1; L5p)* Test: `nfr_oth_02_ac36_note_tab_strings`

### FR-SYN-06 Tabs write nothing (adds to AC-1…AC-67)

- **AC-68** **A tab tour leaves the vault untouched (T1).** On `backlinks/`, `outline/`, `related/` and `graph/` (with the hub) in turn, the tour opens five notes and on each: selects every tab and sub-tab twice, scrolls each page, collapses and expands every backlinks group, jumps from three outline rows (Okraje's folded callout included), opens Properties without changing anything (and opens and cancels a Select and the date picker), toggles nothing but `Show linked notes` on and off, changes the depth 1→2→3→1, taps, double-taps and long-presses nodes, opens `Full screen` and goes Back, rotates, and (LA) goes to the background and back and cold-starts. Throughout: the vault is untouched and there are zero writes; the fake core or IPC log records no write command; `ui-state.json` is written only by the switch (`related`) and the depth changes (`graph.full`), and never on opening a note or switching a tab. *(L5p; LA)* Test: `fr_syn_06_ac68_tab_tour_writes_nothing`
- **AC-69** **A switch never loses or doubles an edit (AP-2452; T1).** On Psaní (`editor/` + `phone-edit/`):
  - ` Doplněno.` typed at the end of block 5, then `Properties` tapped within 100 ms: after 2 s the file holds ` Doplněno.` once and exactly one `note_write` was sent for it;
  - a word typed during a composition (RA16, not committed), then `Links` tapped: the composition is committed and saved once (android-edit.md FR-EDT-08 AC-15's rule);
  - text typed, `Outline` tapped, then HOME and `am kill` within 300 ms (LA): after a new start the file holds the text (FR-EDT-08 AC-16), and the app lands on the note with `Note` selected;
  - ⌘Z-equivalent `Undo` in the formatting bar after coming back to `Note` undoes the typed text (the history survived the switch).

  *(L5p; LA)* Test: `fr_syn_06_ac69_switching_tabs_never_loses_an_edit`

### FR-STO-07 No tab is stored (adds to AC-1…AC-21)

- **AC-22** **Only the switch and the graph setup, in private storage (D-3044, D-2914, D-1695).** After FR-SYN-06 AC-68's tour, the app's private `ui-state.json` (LA: `adb shell run-as <id> cat …`) holds the top-level `related.showLinked` and, under `vaults[<the vault's path, NFC>].graph`, only `full` with keys from `depth`, `hiddenTypes`, `sizeByLinks`; it holds no key for a selected tab, a Links sub-tab, an outline or page scroll position, or `graph.tab`. No file under the vault (`.tegg/` included) holds any of it, and no `last-note.json` is created or changed. *(L5p; LA)* Test: `fr_sto_07_ac22_no_tab_is_stored`

### FR-SYN-03 / NFR-REL-02 The sync app's changes in the shown tab (adds to AC-1…AC-50)

- **AC-51** **Each tab follows the sync app (T2).** On the device, each change by `adb shell` (a temporary file, then `mv`), with the named tab shown:
  - Porada's Properties tab: `místo: Brno` written into Porada shows `Brno` in the row within 2 s, with no write (types.md FR-EDT-07 AC-14's rule);
  - Plán's Outline tab (outline fixture): an appended `## Rezervy` adds its row within 2 s;
  - Cíl's Links › Backlinks: `Viz [[Cíl]].` appended to Osamělá adds the chip within 2 s and the badge reads `10`;
  - Včelstvo's Links › Related: Prohlídka moved to `.trash/` shows `No related notes` within 2 s;
  - Plán čtvrtletí's Graph tab: `Viz [[Plán čtvrtletí]].` appended to Osamělá adds the node within 2 s.

  Tegg writes nothing. These bound a defect; they are not phone targets (D-2010). *(LA)* Test: `fr_syn_03_ac51_sync_app_changes_in_the_shown_tab`

### FR-UX-01 The note tabs' design (adds to AC-1…AC-12)

- **AC-13** [manual] **Design review on the owner's phone.** The owner compares a note with each tab selected, a long Properties tab with an open editor, the outline's jump and its flash, Links with both sub-tabs and an empty state, the Graph tab with a selection and its sheet, `Full screen` and Back, and the four-item bottom bar with board `MobileGraph` section 1 (V1…V5, 1b, 1c) and the redrawn N6, N15 of `Mobile` (D-3047), in light and dark, at the phone's widest and a 360 dp display size, with gesture and three-button navigation. Each deviation is recorded in `qa/manual/and-6.md` as an issue or as accepted. *(manual)*

---

## Owner checks (manual)

Recorded in `qa/manual/and-6.md`; not criteria. Each runs on an AND-6 test build (`dev`), on a copy of a generated vault, never the real vault (D-62).
- **OC-17** [manual] **One-handed tabs:** reach and hit every tab with the thumb on the owner's phone; the selected tab's name, the badge, no accidental `Back` or `⋯` taps (FR-UX-04 AC-16).
- **OC-18** [manual] **TalkBack through a note:** swipe through the tablist, hear each tab's name and the Links description, activate `Outline`, jump, Back (FR-UX-08 AC-43, AC-44).

---

## Real-app tests (D-382)

`app/e2e-android/` (test APK on the emulator, a fresh vault copy in shared storage per test):
- `android_note_tabs.ac.test.ts`: FR-UX-04 AC-19 (keyboard, rotation); FR-EDT-07 AC-28 (HOME); FR-INB-02 AC-19; FR-EDT-11 AC-23, AC-24 (once each); FR-LNK-01 AC-30; FR-LNK-15 AC-37 (cold start); FR-GRP-01 AC-81, AC-83; FR-GRP-03 AC-15; FR-NAV-03 AC-21; AR-03 AC-19 (device part); FR-UX-08 AC-44; FR-STO-07 AC-22.
- `android_note_tabs_sync.ac.test.ts`: FR-SYN-06 AC-68, AC-69; FR-SYN-03 AC-51.

The L5p tests are `app/webkit/phone_tabs*.ac.test.ts`, run on WebKit and on Chromium (D-2009): `phone_tabs.ac.test.ts` (frame, fit rule, bottom bar, routes, switching, `More actions`, title and save state, commands, strings, themes, TalkBack names, writes, state), `phone_tabs_properties.ac.test.ts`, `phone_tabs_outline.ac.test.ts`, `phone_tabs_links.ac.test.ts`, `phone_tabs_graph.ac.test.ts`. L1: `app/test/phone_tabs.ac.test.ts`; host: `app/src-tauri/tests/ac_android_commands.rs` (AR-03 AC-19).

---

## Existing criteria AND-6 changes

Applied to those files on 2026-12-11, after the owner's approval (D-3049…D-3064). Each test changes in the commit that builds AND-6, with the trailer `AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet and the app bar's title on notes with note tabs (D-3040…D-3048); approved-by: owner` (D-3063). "Retired" means struck through with "Retired by D-30xx", as D-368 did in backlinks.md; its test is deleted under the same trailer.

| Criterion | Change | New wording |
| --- | --- | --- |
| android-graph.md intro, bullet 1; "Out of scope" bullet 2; FR-UX-01 AC-12 | the bottom-bar item ends; the graph is a note tab | bullet 1: "~~the bottom bar's fifth item `Graph`…~~ *(ended by D-3041: the graph is reached from the note's Graph tab, android-note-tabs.md)*"; out of scope: "No right panel and no object previews outside the graph (D-3000); the Graph tab on a note is AND-6"; AC-12: "… the graph page reached from a note's Graph tab, … with board `MobileGraph` G1…G5 and section 1 …" |
| android-graph.md FR-UX-04 AC-12 | five items | Retired by D-3041; replaced by android-note-tabs.md FR-UX-04 AC-17 |
| android-graph.md FR-UX-04 AC-14 | the empty page's `Search` | drop "the empty page's `Search`" from the list |
| android-graph.md FR-GRP-01 AC-57 | `Graph` opens the shown object's graph | "**`Full screen` opens the shown note's graph (D-3040, D-3041; T2).** From the Graph tab of `note/Pages/Plán čtvrtletí.md`, `Full screen` opens `graph/Pages/Plán čtvrtletí.md` as a new history entry with the subtitle `Plán čtvrtletí · 10 objects`; the request is `{ centre: "Pages/Plán čtvrtletí.md", depth: 1, hiddenTypes: [], cap: 60, showAll: false }`; from `daily/2026-10-07` `graph/Daily/2026-10-07.md`; from `note/Images/Graf výdajů.md` and `note/PDFs/Smlouva.md` their graphs; `nav_opened` is called zero times; Back returns to the note's Graph tab." (the `tag/účty` case goes: tag pages have no tabs, AP-2449) |
| android-graph.md FR-GRP-01 AC-58, AC-59, AC-60 | the last note, the empty page, `Graph` on the graph | Retired by D-3041 (no bottom-bar item, no last-note rule, no empty page; AP-2451) |
| android-graph.md FR-GRP-01 AC-61 | "the next graph opened (`Graph` on Rozpočet's note)" | "The next graph opened (Rozpočet's Graph tab, or `Full screen` from it) starts at depth 2, also after a cold start (LA). The Graph tab and its full-screen page share this setup (android-note-tabs.md AP-2447)." |
| android-graph.md FR-GRP-06 AC-15 | "a second Back returns to Plán's note" | "… a second Back returns to Plán's note, on its Graph tab when the graph was opened from it." |
| android-graph.md FR-NAV-03 AC-20 | the steps start with the bottom bar's `Graph` | "`note/Pages/Plán čtvrtletí.md` → `Graph` tab → `Full screen` → tap Rozpočet → `Center graph here` → `Filters`. Then each system Back: 1. closes `Depth and filters`; 2. returns to `graph/Pages/Plán čtvrtletí.md` (nothing selected); 3. returns to Plán's note on its Graph tab." |
| android-graph.md FR-UX-03 AC-67 | `phone.graph` and the empty page | "… the graph page and its sheets: the depth buttons `graph.depth1`…`graph.depth3`, `Center graph here` `graph.recenter`, and the zoom buttons, `Filters`, `All`, `None`, each type checkbox, `Size nodes by links` and `Open` a command of the contract's. (`phone.graph` and the empty page's `Search` ended with D-3041.)" |
| android-graph.md AR-03 AC-17 | the last note's commands | first bullet: drop "and `android_last_note_set` and `android_last_note_get` in `commands::ANDROID_ONLY` (D-3034)"; add "(removed by AND-6, AP-2451; android-note-tabs.md AR-03 AC-19)" |
| android-graph.md FR-UX-08 AC-39 | five bottom-bar items | device bullet: "… plus the four bottom-bar items, `Depth`, `Filters` and the three zoom buttons." |
| android-graph.md FR-SYN-06 AC-65 | the last note and the empty page | first bullet: "opens the graph from the Graph tab and `Full screen` of Plán's note, Den, Graf, Osamělá and Rozcestník, and through `Open` in a sheet on `#nápad`"; drop "shows the empty page;" |
| android-graph.md RA28 row `Empty page`; RA29 row "The bottom bar's `Graph` while …"; RA30 `phone.graph.empty` | gone | remove the row, the row and the key (D-3041; AP-2451) |
| android-phone.md intro bullet 1 | four items | "one column, a drawer for the sidebar, an app bar (on notes with tabs, android-note-tabs.md) and a bottom bar (`Menu`, `Search`, `New`, `Today`; D-3041)" |
| android-phone.md RA8 row `App bar` | tabs on notes | "… Then the page's `heading` level 1 (route name, type plural, `#<tag>`, query name); on a note (android-note-tabs.md FR-UX-04 AC-18) the `tablist` `Note views` takes its place and the title is the tab page's `h1` (RA31); on `search` the `search` region. Right: `button` `More actions` (⋯) on note pages only. Height ≥ 48 px" |
| android-phone.md RA8 row `Bottom bar` | four items | "Four `button`s in this order, each an icon with a visible label: `Menu` (…), `Search` (→ `search`), `New` (…), `Today` (→ `daily/<today>`). `aria-current="page"` on `Search` on `search` and on `Today` on today's daily route. …" (the `Graph` clause and its `aria-current` go) |
| android-phone.md RA8 row `Sheet` | the properties sheet is gone | "A bottom sheet (the type sheet, android-edit.md RA18); …" |
| android-phone.md RA9 | `graph` not offered; how `graph/<path>` is reached | the row becomes "`graph/<path>` (AND-5a) · the graph, android-graph.md RA28 · a note's Graph tab `Full screen`; `Center graph here`"; `graph` (no path) moves to `Not offered` |
| android-phone.md RA13 | keys | remove `phone.moreProperties`; `phone.graph` stays (the Graph tab's name and the graph page's `h1`) |
| android-phone.md "Out of scope", plan §8 line | Backlinks, Related and the outline come to the phone | "… object previews, the outline rail (the Outline, Backlinks and Related are note tabs, android-note-tabs.md, D-3040, D-3042), editing queries and views, …" |
| android-phone.md FR-UX-04 AC-2 | four items | first bullet: "… with `Menu`, `Search`, `New`, `Today` in that order;"; second bullet: "`New` is enabled and opens the type sheet, since D-3605 the default type's draft (android-edit.md FR-VLT-05 AC-16) *(changed by AND-3 and AND-6, D-3041)*"; last bullet unchanged |
| android-phone.md FR-UX-04 AC-1, AC-6; FR-UX-03 AC-58; FR-UX-05 AC-28; NFR-OTH-02 AC-26 | route tables | wording of AC-1, AC-6, AC-58 unchanged; their tests' route tables drop `graph` and add each note tab of Cíl; FR-UX-05 AC-28: "… with the drawer open, each note tab shown and a full-screen map …"; NFR-OTH-02 AC-26: "… the drawer, the note tabs, the map controls …" and its third bullet (`+{count} properties`) is retired |
| android-phone.md FR-EDT-07 AC-23 | strip and sheet | Retired by D-3043; replaced by android-note-tabs.md FR-EDT-07 AC-27, AC-30 |
| android-phone.md FR-EDT-10 AC-10 | `More actions` and the title | third bullet: "The app bar's `More actions` lists exactly `Show Markdown source` (and AND-3's items, android-note-tabs.md FR-UX-04 AC-20). …" |
| android-phone.md FR-UX-08 AC-28 | four items | first bullet: "`uiautomator dump` on `inbox` lists `Menu`, `Search`, `New` and `Today` in the bottom bar, each enabled, …" |
| android-phone.md FR-SYN-06 AC-54 | sheets | second bullet: "five notes opened, each of their tabs and their source views" |
| android-edit.md RA14 rows `Title`, `Save state`, `Properties`, `More actions` | title and state on the tab pages; no sheet | `Title`: "The tab page's `h1` (android-note-tabs.md RA31, AP-2440), never editable after the file exists …"; `Save state`: "`status` `Save state` after the `h1` on every tab page (AP-2441), with editor.md R9's texts …"; `Properties`: "The Properties tab (android-note-tabs.md FR-EDT-07 AC-27…AC-29)"; `More actions`: "`Show Markdown source` / `Show formatted note`, `Pin` / `Unpin`, `Move to trash`" |
| android-edit.md RA15 last sentence; RA17 rows 2, 5, 8; RA18 row `Properties sheet` | sheet → tab | "the Properties tab's fields"; row 2 Where: "Properties tab"; row 5 Where: "Inbox row, the Properties tab's `Review` row"; row 8 Where: "panels, the Properties tab"; RA18's `Properties sheet` row is removed |
| android-edit.md FR-EDT-01 AC-18 | the title's place | first bullet: "On Psaní the title is only the tab pages' `h1`, with the description `Rename this note on the Mac.` …"; last bullet: "(the Properties tab has no `Title` row, android-note-tabs.md FR-EDT-07 AC-27)" |
| android-edit.md FR-EDT-07 AC-24 | sheet → tab | "**The Properties tab edits values (D-2413, D-3043; AP-2074; T1).** On `types/`, the Properties tab of Porada, Rozpočet and Prázdná schůzka has one control per editable row …" (rest unchanged) |
| android-edit.md FR-EDT-07 AC-25 | strip bullets | first bullet: "On the Properties tab, `Type` (…), `Created` and `Modified` have no control. There is no `Change type…`, `Add property` or `Delete property` (D-72)."; second and third bullets retired by D-3043 (no strip; the review control is the `Review` row, android-note-tabs.md FR-INB-02 AC-19) |
| android-edit.md FR-EDT-07 AC-26 | closing the sheet | second bullet: "Leaving the Properties tab (another tab, Back, HOME) with a field typed but not committed commits it first, in one write." |
| android-edit.md FR-EDT-08 AC-16 (c) | sheet | "Porada with `Sál B` typed into the Properties tab's `místo` field …" |
| android-edit.md FR-EDT-10 AC-12 | `More actions` on read-only notes | "… `More actions` lists `Show Markdown source` and `Pin` only." |
| android-edit.md FR-INB-02 AC-18 | the strip's checkbox | second bullet: "on a Quick Note's page and a Daily Note's page with a file, the Properties tab's `Review` row holds the checkbox `Mark reviewed` / `Reviewed` (android-note-tabs.md FR-INB-02 AC-19);" |
| android-edit.md FR-FMT-12 AC-18 | sheet | "… its checkboxes, `Reviewed`, the Properties tab's controls and `Move to trash` are `aria-disabled` …" |
| android-edit.md FR-UX-04 AC-11; FR-UX-03 AC-60; FR-UX-05 AC-29; FR-SYN-06 AC-56 (a); FR-UX-01 AC-10; OC-8 | sheet | each "the Properties sheet" becomes "the Properties tab" ("opening the Properties sheet without changing anything" → "showing the Properties tab without changing anything") |
| android-edit.md AR-03 AC-15 | the Android set | second bullet: "The Android command set is RA2's (as changed by AND-3, AND-5a, GP and AND-6): `trash_restore`, `graph_neighbourhood` and `index_related` are in it (AP-2079; D-3000; D-3040) *(changed by AND-6)*." |
| android-shell.md RA2 group O | `index_related` leaves | "O not in this version · `graph_among` (until AND-5b, D-3001), `trash_delete`, `trash_empty` · plan §8; D-3000, D-2913, D-3040 (`index_related` joined the Android set with AND-6)" |
| android-shell.md RA2 Android-only | the last note's commands go | "… AND-5a added `android_last_note_set` and `android_last_note_get` (D-3030, D-3034); AND-6 removes them (AP-2451)." |
| android-shell.md AR-03 AC-9 | the sets of RA2 | wording unchanged; the host test's `ANDROID` gains `index_related`, `ANDROID_ONLY` loses the two last-note commands |
| graph.md part five R255 "Stored state", FR-GRP-02 AC-48 (6) | the phone's setup | wording unchanged; the phone's `graph.full` is shared by the Graph tab and its full-screen page (AP-2447) |
| Contracts `android-phone.md` §7, §10, `android-graph.md` §2.2, §4.5, §6.2 (not criteria) | `PHONE_NOT_OFFERED` gains `graph`; the last note goes; `PHONE_HIDDEN_COMMANDS` loses `phone.graph` | for the contract of AND-6 |

Expected not to change: every desktop criterion (outline.md, related.md, backlinks.md, types.md, cards.md, graph.md, graph-panel*.md, views.md), FR-NAV-08 AC-3 (no previews; the graph's sheet stays the only one), FR-HOM-04 AC-1 (the landing), android-graph.md FR-GRP-01 AC-62…AC-66, FR-GRP-02 AC-42, FR-GRP-03 AC-11…AC-13, FR-GRP-05 AC-12, FR-GRP-06 AC-13, AC-14, AC-16, FR-GRP-07 AC-7, the full-screen page's frame (FR-UX-04 AC-13).

---

## Trace: requirement → criteria

| Requirement | Criteria | Decisions and points |
| --- | --- | --- |
| FR-UX-04 | AC-15…AC-21 (7) | D-3040, D-3041, D-3044, D-3048; AP-2439…AP-2442, AP-2445, AP-2449, AP-2451, AP-2452 |
| FR-EDT-07 | AC-27…AC-30 (4) | D-3043, D-2413, D-72, D-2070; AP-2443, AP-2454 |
| FR-INB-02 | AC-19 (1) | D-2403; AP-2444 |
| FR-EDT-11 | AC-21…AC-25 (5) | D-3042; AP-2446 |
| FR-LNK-01 | AC-28…AC-31 (4) | D-3044, D-368; AP-2445, AP-2450 |
| FR-LNK-15 | AC-36…AC-38 (3) | D-3040, D-1688, D-1695 |
| FR-GRP-01 | AC-81…AC-84 (4) | D-3040, D-3045, D-2914; AP-2447, AP-2448 |
| FR-GRP-03 | AC-15 (1) | D-3046; AP-2447 |
| FR-NAV-03 | AC-21 (1) | AP-2445 |
| FR-UX-03 | AC-70 (1) | D-2405 |
| AR-03 | AC-19 (1) | D-3040; AP-2451 |
| FR-UX-08 | AC-43, AC-44 (2) | — |
| FR-UX-05 | AC-38 (1) | — |
| NFR-OTH-02 | AC-36 (1) | — |
| FR-SYN-06 | AC-68, AC-69 (2) | AP-2452 |
| FR-STO-07 | AC-22 (1) | D-3044, D-2914 |
| FR-SYN-03 / NFR-REL-02 | AC-51 (1) | D-915 |
| FR-UX-01 | AC-13 [manual] (1) | D-3047 |

**41 new criteria, 40 automated, 1 [manual].** Two owner checks (OC-17, OC-18) are not criteria. T1: FR-EDT-07 AC-28, FR-INB-02 AC-19, FR-EDT-11 AC-23, FR-SYN-06 AC-68, AC-69, FR-UX-04 AC-19 (the edit part). T2: FR-EDT-07 AC-27, FR-EDT-11 AC-21…AC-24, FR-LNK-01 AC-28, AC-31, FR-LNK-15 AC-37, AC-38, FR-GRP-01 AC-81, AC-82, AC-84, FR-GRP-03 AC-15, FR-SYN-03 AC-51.

**Changes on approval:** a row for this file in `docs/acceptance/README.md`; the decisions for AP-2439…AP-2454 in the BRD; the wording of "Existing criteria AND-6 changes" applied to android-graph.md, android-phone.md, android-edit.md and android-shell.md; `docs/plans/android-mvp-plan.md` §8 (Backlinks, Related and the outline leave "Not in this version").

---

## Points for the owner (AP-2439…AP-2454)

Raised while writing these criteria. Each criterion that depends on one names it and follows the recommendation.

| AP | Point | Recommendation | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2439 | **The tabs don't fit at 360 px with 48 dp targets.** The board draws icon tabs 34 px wide and 38 px high; FR-UX-04 AC-5 and the plan ask for 48 × 48. Between `Back` and `⋯` (48 px each) a 360 px phone leaves about 256 px: four 48 px icons take 192, so the selected tab has 64 px, too little for any name; at 412 px `Properties` doesn't fit either. | **Keep 48 × 48 for every tab. The selected tab shows its name only when the whole tablist then fits between `Back` and `⋯` (measured, no truncation, no wrap); otherwise all five are icons and the selected one is marked by its filled background.** At 412 px in English `Note`, `Links` and `Graph` show their names; at 360 px none do; in landscape all do. | (b) Smaller icon targets (44 px) to keep names (breaks AC-5); (c) truncate the name with `…`; (d) hide `Back` on notes (system Back only) | RA31, FR-UX-04 AC-16, FR-UX-05 AC-38 |
| AP-2440 | **Where the note's title goes.** RA8 and android-edit.md FR-EDT-01 AC-18 put the title in the app bar's `h1`; the tabs take that space, and the board draws the title at the top of every tab page. | **The title is the `h1` at the top of every tab page (on Note after the type chip), with AND-3's description `Rename this note on the Mac.`; the app bar holds no heading on notes; the Properties tab has no `Title` row.** | Keep a small title line in the app bar above the tabs (a taller app bar) | RA31, RA32, FR-UX-04 AC-21, android-edit.md FR-EDT-01 AC-18 |
| AP-2441 | **Where `Save state` and the merge banner go.** RA14 puts `Save state` in the app bar left of `⋯`; there is no room left, the board doesn't draw it, and edits now happen on two tabs (Note, Properties). | **`Save state` follows the `h1` on every tab page, with R9's texts (icon-only for `Saved` and `Saving…`); the merge banner and the deleted alert show below the app bar on whichever tab is shown.** | Only on the Note tab (a failed property save then shows nowhere on Properties); a dot on `⋯` | FR-UX-04 AC-21, android-edit.md RA14 |
| AP-2442 | **`Find in note` doesn't exist on the phone.** D-3040 moves it "into `⋯`", but D-2422 left board N17 (Find in note) out of AND-2 and no slice built it, so there is nothing to move. Separately, `⋯`'s `Properties` item opened the sheet that D-3043 ends. | **No `Find in note` in AND-6** (a later slice adds it to `⋯` with its own criteria); `⋯` lists `Show Markdown source` / `Show formatted note`, `Pin` / `Unpin`, `Move to trash`, without `Properties`. | Build a simple find-in-note in AND-6 (new scope, its own criteria) | RA31, FR-UX-04 AC-20 |
| AP-2443 | **`+ Add property` contradicts D-72 and D-2007.** The plan and board V2 put `+ Add property` at the end "as the Mac's attribute panel", but D-72 says properties are added only on the type page or in type settings, the Mac's panel has none (types.md FR-EDT-07 AC-13), and schema changes are not on the phone (D-2007, `type_patch` in RA2 group J). | **No `+ Add property` on the phone.** The tab shows every type attribute (empty ones with the desktop's `Empty`, editable) and the universal rows, as the desktop panel does, so every value can be set without a schema change. | (b) `+ Add property` that offers only the universal keys not set yet (`Aliases`, `Source`, …): a value write, no schema change; (c) a real `Add property` on the phone, which reverses D-72 and D-2007 | RA32, FR-EDT-07 AC-29 |
| AP-2444 | **Where the review control goes.** AP-2080 (D-2515) made it the first item of the properties strip, which D-3043 ends. The desktop panel has a `Review` row (types.md FR-EDT-07 AC-1). | **The `Review` row of the Properties tab, with the checkbox `Mark reviewed` / `Reviewed`, where the desktop panel has it; nothing on the Note tab.** | Beside the type chip on the Note tab (D-3043 says "only the type chip") | FR-INB-02 AC-19, android-edit.md FR-INB-02 AC-18, FR-EDT-07 AC-25 |
| AP-2445 | **Back and tabs.** D-3044 says "a note always opens on the Note tab"; the plan says Back from `Full screen` returns to the Graph tab and Back after the outline's jump doesn't return to the outline. Not said: whether a tab switch is a history entry, what Back to a note restores after `Open` from Links or Graph, and whether system Back on a non-Note tab goes to `Note` first. | **Switching tabs adds no history entry; Back to a note's entry restores the tab, the Links sub-tab and the page's scroll that the entry had when it was left (in memory only); every fresh open (a row, link, chip, search, cold start) starts on `Note`; system Back on any tab leaves the note (after closing sheets, menus and the keyboard). The outline's jump adds no entry.** | Back on a non-Note tab first returns to `Note`; or Back always lands on `Note` | RA31, FR-NAV-03 AC-21, FR-LNK-01 AC-30, FR-LNK-15 AC-36, FR-GRP-01 AC-83, FR-GRP-03 AC-15 |
| AP-2446 | **The outline's details on the phone.** The desktop jump puts the caret at the heading and focuses the editor (R172 rule 4), which on a phone shows the keyboard over the target; the current section is defined on a viewport the Outline tab doesn't show; long headings and row indent aren't drawn for 48 dp rows. | **The jump places no caret and shows no keyboard (as R172's source-view rule 5); the current section is computed on the Note tab's scroll position; opening the Outline tab scrolls the current row into view; rows keep R170's indent of 14 px per depth, R170's weights and colours, one line cut with `…`, the full text as the name.** | Place the caret as on the desktop (keyboard shows); wrap long headings | FR-EDT-11 AC-21…AC-23 |
| AP-2447 | **The Graph tab's details.** Board V5 draws only `1 2 3`, `<n> objects` and `Full screen` ("Full screen only adds the filters"). Not said: zoom buttons; whether the tab and its full-screen page share depth and hidden types (D-2914 gives the phone one `graph.full`); the cap's banner (its `Filters` button opens a sheet the tab doesn't have); what `Center graph here` does in the tab. | **No zoom, `Fit`, `Filters`, banner or `Recenter` in the tab (pinch and drag only; the camera fits at each first paint). The tab and `Full screen` share the phone's `graph.full` (depth, hidden types, size), so types hidden full screen show in the tab's line as ` · <k> hidden`. When the cap cuts, the line reads `<shown> of <n> objects` (D-976's text) and no banner. `Full screen` opens at the tab's depth. In the tab's sheet, `Center graph here` opens `graph/<that node>` full screen as a new entry; `Open` opens the object.** | Separate state for the tab (`graph.tab`); the banner in the tab with `Full screen` instead of `Filters`; `Center graph here` recentres the tab in place | RA32, FR-GRP-01 AC-81…AC-83, FR-GRP-03 AC-15, FR-STO-07 AC-22 |
| AP-2448 | **What is worked out while a tab isn't shown.** Only Related is decided (AC-29 of related.md). The badge needs the backlinks count on every tab; the graph costs the most. | **RA33: the backlinks read once on open and on each change (it serves the badge and the list); the graph only while the Graph tab is shown; the outline from the editor's text; Related only while its sub-tab is shown.** | Prefetch the graph when the note opens (faster tab, a read per open) | RA33, FR-GRP-01 AC-81, AC-84, FR-LNK-15 AC-38 |
| AP-2449 | **Which routes are "notes".** D-3048 lists type pages, queries, the Inbox, Search and a virtual day as without tabs, but not tag pages, media objects (Image, PDF), drafts, templates or files in `.trash/`. | **Tabs on every `note/<path>` with a file (media objects and read-only notes included) and on `daily/<date>` with a file; none on `tag/<key>` (a list page, as the type page), `new/<type>` until its first write, `graph/<path>`. Templates and `.trash/` files shown read-only get the tabs too, with the Links and Graph states the core gives them (no backlinks; the deleted state for `.trash/`).** | Tabs on tag pages (their Tag object's properties and backlinks); no tabs on templates and trashed files | RA31, FR-UX-04 AC-18 |
| AP-2450 | **The badge above 99.** The board's badge is 14 px high; R15 shows `<n>` with no cap, and a count like `1,250` doesn't fit a 48 px tab. | **`99+` above 99 on the tab's badge; the accessible description and the sub-tab's heading keep the full number (`1,250 objects link here`).** | Always the full number (the badge grows past the tab) | RA31, RA34, FR-LNK-01 AC-28 |
| AP-2451 | **What D-3041 leaves unused.** The `Graph` item's end also ends the empty graph page (route `graph`, D-3016, reached only from the bottom bar) and the last-note store (`android_last_note_set` / `_get`, `last-note.json`, D-3017, D-3030), whose only reader was the item. | **Remove the route `graph` (it lands as an unknown route), both commands (AR-03 AC-19) and the store; an existing `last-note.json` is left as it is and never read. FR-HOM-04's landing keeps `vault_last`.** | Keep them unused for a later global graph | FR-UX-04 AC-17, AR-03 AC-19, FR-STO-07 AC-22, android-graph.md FR-GRP-01 AC-58…AC-60 |
| AP-2452 | **The Note tab while another tab is shown.** Not said whether the editor stays alive (undo history, caret, scroll, a composition) when the user switches to another tab, or what happens to the keyboard. | **The editor stays mounted and hidden: document, undo history, caret and scroll are kept; leaving `Note` commits a composition and hides the keyboard; pending edits are saved by the normal autosave, exactly once; a property field not committed is committed when leaving the Properties tab.** | Unmount the editor on each switch (flush first; undo history lost) | FR-UX-04 AC-19, FR-SYN-06 AC-69, FR-EDT-07 AC-28 |
| AP-2453 | **AC-test changes for AND-6.** The table "Existing criteria AND-6 changes" lists them (the bottom bar, AND-5a's `Graph` item and last note, the strip and sheet, the title, RA2). | **Approve them as one decision**; each changes in the build commit with the trailer named there. | Decide per test | the listed tests |
| AP-2454 | **The Properties tab's rows and icons.** Board V2 draws an icon on every row and the order `Type, Stage, Tags, Source, Review on, Created, Modified`; the desktop panel orders the type's attributes first, then `Tags`, `Aliases`, `Source`, `Review`, `Created`, `Modified`, and draws icons only for attributes with `icon:` (D-2070). AND-3's sheet adds a `Type` row. | **A `Type` row first (the type's icon and name, read-only, a link to the type page), then exactly the desktop panel's rows in its order (with `Other properties (<n>)` last when n > 0); an icon only where the attribute has `icon:` (built-in rows none), as D-2070.** | Built-in icons for `Tags`, `Source`, `Created`, `Modified` as the board draws (new icon choices, the Mac changed too) | RA32, FR-EDT-07 AC-27 |
