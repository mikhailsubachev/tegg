# Acceptance Criteria: The Menu page, Back and Search on the phone (v0.14.0 feedback)

See [README](README.md) for conventions. Owner feedback on the Android app 0.14.0 ([android-v0140-navigation.md](../feedback/android-v0140-navigation.md), F1…F5), decided as D-3120…D-3124 (BRD v1.430):
- the bottom bar and a note's tabs are centred (D-3120);
- the drawer becomes a full-screen **Menu page**, the root of the app (D-3121);
- the app still opens on the last note; Back from the first page opens the Menu page (D-3122), Back there keeps the app open (D-3154, was: leaves the app);
- Back on a note goes to its content, then leaves the note (D-3153, was D-3123);
- Search follows board `Mobile` N7 and `Mobile2` N19 (D-3124).

**Changed, 2026-12-13 (D-3153, D-3154; BRD v1.444):** Back on a note's tab goes to the note's content instead of the tab before it, and Back on the Menu page does nothing: the app stays open. This replaces D-3123, D-3127 and the parts of D-3122 and D-3125 that say Back leaves the app.

**Status: approved, 2026-12-12** (owner: "Accept all", with the changes to the existing tests listed below). AP-2600…AP-2606 are decided as proposed: D-3125…D-3131 (BRD v1.431). Contract: `docs/contracts/android-menu.md`.

**Out of scope.** The Mac (unchanged by every criterion); the edge swipe as anything but the system's Back (D-2404); which routes the phone offers, except the new `menu`.

**Risk.** T2: a typed property value or a composing word lost when Back changes the tab (FR-NAV-03 AC-23); Back leaving a note with unsaved text (FR-NAV-03 AC-22). The rest is T3.

**Layers, clock, fixtures:** as [android-phone.md](android-phone.md) (L5p, LA) and [android-note-tabs.md](android-note-tabs.md). No new fixture.

## Reference table

### RA35. The Menu page (route `menu`, phone only; replaces RA10's drawer)

| Part | Rules |
| --- | --- |
| Heading | `h1` `Menu`, visually hidden; the focus goes to it when the page opens (D-130) |
| App bar | the vault switcher `button` `Vault: <name>. Switch vault` (RA10 item 1); no `Back`, no `More actions` |
| Content | RA10 items 2…6 in the same order, full width; every entry ≥ 48 px high; no shortcut hints (`⌘D`) |
| Bottom bar | as on every page; `Menu` has `aria-current="page"` and no `aria-haspopup` / `aria-expanded` |

### Back (replaces RA12 rows 3 and 4)

| Input | Effect, first matching row wins |
| --- | --- |
| System Back with the on-screen keyboard shown | the system hides the keyboard |
| … with a menu, a sheet or a full-screen map open | closes it |
| … on a note's `Properties`, `Outline`, `Links` or `Graph` tab | shows its `Note` tab (D-3153) |
| … with an earlier history entry | `Go back` |
| … on the Menu page | nothing: the Menu page stays, and the app stays in front (D-3154) |

---

### FR-UX-04 Centred navigation (adds to AC-1…AC-21)

- **AC-22** **The bottom bar's items share the width (D-3120; board N7).** At 360 × 800, 412 × 915 and 915 × 412, on `menu`, `inbox`, `search` and a note, with insets 0 and with left and right insets of 24 px: the four buttons have equal widths (± 1 px) and together fill the bar between its side insets (± 1 px); each icon's and each label's centre is its button's centre (± 1 px). The current item and `New` look as on board N7: an icon on a pill with the label below (AP-2605). *(L5p)* Test: `fr_ux_04_ac22_bottom_bar_is_centred`
- **AC-23** **The note's tabs are centred (D-3120).** On `backlinks/`, Cíl with each tab selected in turn, at the three sizes of AC-22: the group from the first tab's left edge to the last tab's right edge is centred between `Back` and `More actions` (± 1 px). FR-UX-04 AC-16 still holds (targets, no overlap, no scrolling, the name only when it fits). *(L5p)* Test: `fr_ux_04_ac23_note_tabs_are_centred`

### FR-NAV-04 The Menu page (adds to AC-1…AC-15; replaces AC-14)

- **AC-16** **The menu is a page (RA35; D-3121).** On `views/` + `phone/`, `Menu` opens the route `menu`:
  - it fills the area between the app bar and the bottom bar; there is no `dialog` `Navigation`, no scrim, and nothing is `inert`;
  - it holds RA35's parts in order, with FR-NAV-04 AC-13's names, counts and collation (`cs`, `en`), and no `⌘` text;
  - the focus is on its `h1`; `Menu` has `aria-current="page"`;
  - a tap on each of `Inbox`, `Today`, `Tasks`, a pin, a type, `Tags`, `Queries`, `Settings` opens its route; one Back returns to `menu` with the scroll position it had (± 1 px);
  - on 360 × 800 with every type of the fixture, the page scrolls and its last row is fully above the bottom bar.

  Zero writes. *(L5p)* Test: `fr_nav_04_ac16_menu_is_a_page`
- **AC-17** **Counts follow the files while the page shows (T2).** FR-NAV-04 AC-15's changes show on the Menu page within 2 s, without losing its scroll position. *(L5p; LA once for the Inbox count)* Test: `fr_nav_04_ac17_menu_counts_follow_files`

### FR-HOM-04 What opens (adds to AC-1)

- **AC-2** *(changed by AC-3; D-3619)* **The last note, else the Menu page (D-3122; AP-2601).** A cold start shows the last opened note, as FR-HOM-04 AC-1. When that file is gone, or no note was ever opened, it shows `menu` with no error. Opening another vault does the same for that vault. No start writes to the vault. *(L5p for each core answer; LA)* Test: `fr_hom_04_ac2_landing_or_menu`
- **AC-3** **The Menu page when it was the last page (D-3619).** With Mapa výletu the last note:
  - after `Menu`, or after Back from the note to `menu`, the next start shows `menu`, with no error, and Back there stays in the app (D-3154);
  - after `Menu` and then a note or a day, the next start shows that note or day;
  - a page that is neither (Inbox, a type, Search, Settings) doesn't count: the start shows the last of note, day and `menu` shown before it;
  - the record is kept per vault and survives a restart; `menu` never shows up in the recently opened objects. Nothing is written to the vault.

  *(L5p; L4 for the record)* Test: `bug_v0280_fr_hom_04_ac3_a_start_reopens_the_menu_page_when_it_was_last`, `bug_v0280_fr_hom_04_ac3_the_menu_page_is_kept_as_the_last_page`

### FR-NAV-03 Back on the phone (adds to AC-1…AC-21)

- **AC-22** **The Menu page is the root (D-3121, D-3122; AP-2600).** On the device with `views/` + `phone/`, Mapa výletu the last note:
  - cold start on Mapa výletu: the app bar has `Back`; one system Back shows `menu`; one more changes nothing: `menu` stays and the app stays in front (D-3154);
  - `menu` → `Books` → `Mapa bez severu` → Back → Back shows `Books`, then `menu`;
  - `Books` → `Mapa bez severu` → a tap on `Menu`, then one Back: `menu` stays, because `Menu` starts over from the root;
  - a tap on `Menu` while `menu` shows scrolls it to the top and adds nothing;
  - a text typed into a note's body right before Back or `Menu` is saved once (`note_write`), as any navigation saves it (T1).

  The edge gesture and the app bar's `Back` do the same. *(LA; L5p with `__TEGG_TEST__.systemBack()`)* Test: `fr_nav_03_ac22_menu_is_the_root`
- **AC-23** *(rewritten 2026-12-13, D-3153; was "Back retraces the tabs", D-3123)* **Back goes to the note's content, then leaves the note.** On `backlinks/`, Cíl opened from `search`:
  - from each of `Properties`, `Outline`, `Links` and `Graph`, whatever tabs were shown before: one Back shows `Note` at its earlier scroll position (± 1 px), the next shows `search`;
  - Back from `Related` shows `Note` too;
  - on Plán (outline fixture), `Outline` → a heading: the Note tab at the heading; one Back leaves Plán;
  - `Links` → chip `Odkazy v textu` → `Outline` → Back → Back → Back: `Note` of Odkazy v textu, then Cíl on `Links` (as it was left), then Cíl on `Note`;
  - the graph's `Full screen` → Back shows the Graph tab, then Back shows `Note`;
  - `Sál B` typed into a property and not committed: Back (after the keyboard is gone) commits it once (one `note_write`) and shows `Note`;
  - with the merge banner or the deleted alert shown, Back focuses it and changes neither tab nor route, as before (android-edit §10.6).

  *(L5p; LA: one Back with `KEYCODE_BACK`, one with the edge gesture)* Test: `fr_nav_03_ac23_back_goes_to_the_note`

### FR-SRC-03 Search as on the board (adds to AC-1…AC-22)

- **AC-23** **The field and the filter chips (D-3124; board N7; AP-2603).** On `search/` + `search-page/` at 360 × 800 and 412 × 915:
  - the app bar holds only the field: a fully rounded box on `--hover`, 52 px high, 16 px from both edges, with the search icon, the text and, once there is text, exactly one clear button (`Clear search`, ≥ 48 × 48 px); no `Back` button (system Back and the bottom bar leave the page) and no second clear control of the browser's;
  - below it one row with two chips, `All types` and `Tags`, each with its icon; their hit areas are ≥ 48 px high and don't overlap;
  - `All types` (accessible name `Type: all`) opens the type menu; with a type chosen the chip shows its name and looks selected;
  - `Tags` (accessible name `Filter by tag`) opens the sheet `Tags`: the search field and the list of tags with counts; a tap adds or removes a tag and keeps the sheet open; with tags chosen the chip reads `#finance`, or `#finance +1` for two; Back closes the sheet;
  - with a filter on, `Clear filters` follows the chips.

  *(L5p)* Test: `fr_src_03_ac23_phone_search_field_and_chips`
- **AC-24** **The rows (D-3124; board N7; AP-2604).** `rozpočet` gives the rows of FR-SRC-03 AC-22 in the same order, each:
  - the type's icon in its colour, then two lines, each cut with `…` when too long, at least 62 px high, with a 1 px divider below, over the full width;
  - first line: the title, matches highlighted; `typo` stays after it when the match is a typo;
  - second line: the one line that says why it matched, matches highlighted: the excerpt, else the attribute, the alias or the file name, else `<Type> · title match`. Two results with the same title show their duplicate details (FR-LNK-14) there instead;
  - no date, no tag chips, no type name beside the title. The row's accessible description still has the type and the date.

  Empty filter-only search shows the type name as the second line. *(L5p)* Test: `fr_src_03_ac24_phone_search_rows`
- **AC-25** **Count, create and no results (D-3124, D-1343; board N19; AP-2606).**
  - The count line reads `5 results`, small and bold, with `+ Create` and `as…` at its right end; their accessible names stay `Create “rozpočet”` and `as…`.
  - `borůvkový koláč` shows `No results for “borůvkový koláč”` and `No matches. Create “borůvkový koláč”?`, aligned left, 16 px from the edge, then `Create “borůvkový koláč”` and `as…` as two full-width rounded buttons ≥ 48 px high, one under the other.
  - With no text and no filter the page shows the field, the chips and the hint `Search all your objects`.
  - What the buttons do is unchanged (FR-NAV-01 AC-25).

  *(L5p)* Test: `fr_src_03_ac25_phone_search_count_create_empty`

## Checks every page already has

The existing phone criteria for targets (FR-UX-04 AC-5), safe areas (AC-3), contrast in both themes (FR-UX-05 AC-28), TalkBack (FR-UX-08 AC-28), strings (NFR-OTH-02 AC-26), commands (FR-UX-03 AC-58) and "reading writes nothing" (FR-SYN-06 AC-54) run on `menu` and the new Search too: `menu` joins RA9's route table.

**Owner check [manual], OC-20:** on the phone, the edge gesture from a note's third tab back to the Menu page, step by step, and one more there, which keeps the app open; Menu, Search and a note in both themes beside boards N2 and N7.

## Existing criteria these change

| Criterion | Now | Becomes |
| --- | --- | --- |
| RA8, RA10, RA12, FR-UX-04 AC-2, FR-UX-08 AC-28 | the drawer, a modal `dialog` | the Menu page (RA35); `Back` shows on every page except `menu` and `search` |
| FR-NAV-04 AC-13, AC-15; FR-VLT-01 AC-29; FR-UX-01 AC-8; FR-HOM-02 AC-32 | "the drawer" | "the Menu page", same content |
| FR-NAV-04 AC-14 | opening and closing the drawer | retired (AC-16) |
| FR-NAV-03 AC-17, AC-18, AC-19 | Back from the landing leaves the app; Back closes the drawer | Back from the landing shows `menu`; `Menu` starts over from the root (AC-22) |
| FR-NAV-03 AC-21 | tabs are not history; Back never returns to the outline | AC-23 |
| FR-HOM-04 AC-1 | else the Inbox | else `menu` (AC-2) |
| FR-SRC-03 AC-22 | the desktop's filters; a row's tag chip adds a filter | AC-23…AC-25; tags only through the `Tags` chip |
| FR-VLT-05 AC-16, AC-17; FR-HIS-01 AC-16; FR-QRY-07 AC-36; FR-GRP-01 AC-83; FR-SYN-06 AC-56; FR-SYN-03 AC-44; the AND-6 property regression test (D-3132) | Back from the landing leaves the app or lands on the Inbox; Back leaves a note from any tab | `menu` first; the Note tab first; Back on `menu` stays there (D-3153, D-3154) |
| FR-UX-04 AC-17 | `Menu` has `aria-haspopup="dialog"` | RA35 |
| FR-SYN-06 AC-54, FR-UX-03 AC-58 and the other tours | "drawer open" as a state | the route `menu` |

## Points for the owner (AP-2600…AP-2606 → D-3125…D-3131, accepted as proposed)

| AP | Point | Proposal | Alternative |
| --- | --- | --- | --- |
| AP-2600 | What a tap on `Menu` does to Back | It starts over: Back on the Menu page always leaves the app, as Android apps do with their home tab *(since D-3154: does nothing)* | Keep the trail, so Back on the Menu page returns to the page before it |
| AP-2601 | Opening with no last note | The Menu page instead of the Inbox, as it is the app's home | Keep the Inbox |
| AP-2602 | What counts as a tab step | The five tabs, and the outline's jump to the Note tab. Not `Backlinks` / `Related` *(no steps since D-3153)* | Those two as steps as well |
| AP-2603 | `Back` in the app bar on Search | None, as N7 draws it: the field takes the whole bar. The gesture still works | Keep the arrow left of the field |
| AP-2604 | Filtering by a tag from a result row | Gone on the phone with the rows' tag chips; the `Tags` chip does it | – |
| AP-2605 | The bar's look and name | The item stays `Menu`, with board N7's icon (three lines), the current item on a tinted pill and `New` on a dark one | The house icon and `Home` |
| AP-2606 | Creating from Search | Board N7 has no create button beside results. Keep D-1343's two, small, at the end of the count line | Only when nothing matches (N19) |
