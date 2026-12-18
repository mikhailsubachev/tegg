# Acceptance Criteria: Views on the phone, the sort sheet and link-chip Lists (slice AND-7)

See [README](README.md) for conventions. Slice **AND-7 "Views on the phone"** of the Android track (plan `docs/plans/and-7-phone-views-plan.md`; owner decisions D-3380…D-3385, BRD v1.499). It changes two things AND-2 built ([android-phone.md](android-phone.md)):
- **Lists are link chips (D-3380).** Everywhere the phone shows a List (type-page tabs, query pages, query blocks, tag pages), each object is its link chip as on the desktop (queries.md FR-QRY-05 AC-1): the type icon and the title, one per row, in the chip's own look, not a full-width bar row.
- **A sort of this page on this phone (D-3381…D-3385).** On a type page the sort line under the tabs becomes a button that opens the desktop's sort popover as a sheet (`Sort`, `Sort of this page on this phone`; board N3a) with its property and order choosers (N3b). The sort is kept per view tab in the phone's private storage (`ui-state.json`): `All <plural>` in its existing `typeSort`, a view tab in the new `phoneViewSort`. Nothing is written to the vault. Table rows, Table header arrows and the cards inside each lane follow it; lanes keep their order. `Clear` drops it, so the view's saved sort applies again. Query pages and query blocks have no sort control. Every other view setting stays read-only on the phone (D-3385 amends D-2006).

**Status: draft, 2026-12-18.** AP-2720…AP-2732 (end of this file) are open. A criterion that names one of them follows its proposal until the owner decides. The names used here (`phoneViewSort`, the `phone.sort*` catalog keys, the command ids, `data-` attributes) are proposals that the contract (`docs/contracts/android-phone.md` §4.3 and §9.5, amended for AND-7) starts from.

**Sources.** Board `Mobile` N3 (type page, List view) and, as the owner changed it on 2026-12-18, N3a (the sheet) and N3b (a chooser open); board `Mobile2` (a saved query page: a List of link chips, no sort controls). The repository's copy of `design/edit-note-page/Mobile.dc.html` does not yet hold N3a and N3b and its N3 still reads `view only on the phone` (AP-2730); these criteria follow the plan's description of them and D-3380…D-3385. Rules reused, not restated:
- [views.md](views.md) R186 (tabs and their states), R187 (lanes, the order inside a lane: the sort, then title, then path), R188 (the sort popover, the column and order lists, the header markers and `aria-sort`), R192 (`sort.*` strings), R193 (expected results), R206 (`typeSort` as a list of levels), R225 and R228 (grouped Table and List, the overlay's tabs), part two (a tab's saved sort is its `views:` item's `sort` when it has one, else the query's);
- [queries.md](queries.md) FR-QRY-05 AC-1 (List rows are link chips);
- [android-phone.md](android-phone.md) RA8…RA13, the layers, "untouched" and "zero writes", FR-UX-04 AC-5 (touch targets), contract §8.4 (sheets).

**Scope.**
- **FR-QRY-05** (List as chips; Table rows, header markers and board cards follow the phone's sort), **FR-TAG-06** (the tag page's List), **FR-TYP-09** (the sort line; `All <plural>`), **FR-QRY-07** (the sheet, its choosers, add, reorder, remove, `Clear`, per tab, nothing else changes), **FR-QRY-06** (no sort control on query pages and blocks), **FR-QRY-09** (live changes under the phone's sort).
- **Safety:** FR-STO-07 (private storage, never in the vault), FR-SYN-06 (zero vault writes).
- **Quality:** FR-UX-03 (commands), FR-UX-08 (TalkBack names, targets), FR-UX-05 (themes), NFR-OTH-02 (strings).

**Out of scope.** Changing columns, widths, grouping, display, lanes, filters, the tag filter or tabs on the phone (D-3385, D-2006); board drags (D-2006); a sort on query pages, query blocks, the Queries page, Inbox, search or the tag page (D-3382); the Graph display on views (AND-5b) and the graph tabs (VG); the desktop, which is unchanged (it never reads `phoneViewSort`).

**Risk tiers** (test-strategy §3).
- **T1, data loss:** any vault write caused by sorting on the phone, above all to `.tegg/queries/` or `.tegg/types/` (FR-SYN-06 AC-73, FR-QRY-07 AC-57, FR-STO-07 AC-26, AC-27).
- **T2, silently wrong data:** rows or cards in another order than the sort the line shows; a phone sort that leaks to another tab, to a query page or block, or survives `Clear`; a lane moved by the sort; a list that stops following the sync app's changes under a phone sort (FR-QRY-05 AC-61, AC-62, FR-QRY-07 AC-54…AC-56, FR-QRY-06 AC-31, FR-QRY-09 AC-12, FR-TYP-09 AC-44).

  These criteria are marked **(T1)** or **(T2)**. The rest is T3/T4.

**Test layers** as in [android-phone.md](android-phone.md) (L0, L1, L4, L5, L5p, LA). L5p runs on WebKit and Chromium at **412 × 915** and **360 × 800** (D-2009); taps are pointer events of type `touch`. Rust: `cargo test` in `app/src-tauri`. One LA test (FR-STO-07 AC-27), with the owner's OK right before the run.

**Untouched** and **zero writes** are android-phone.md's. Writes to the app's private storage are allowed; where a criterion says "**one `ui_state_set`**", the fake core (L5p) records exactly one `ui_state_set` call for that step and the stored `ui-state` differs from the previous one only in the named key.

**Test clock and state.** Views part one's clock: `2026-11-19T10:00:00+01:00`, Europe/Prague, region `cs`; **(C)** criteria also run with `en-US`. `ui-state.json` starts without `phoneViewSort` and without `typeSort`, unless a criterion sets them. "With the phone sort X on tab T" means `ui-state.json` holds `phoneViewSort["tab:book/<T in lower case, NFC>"] = X` before the page opens. Levels are written `title desc` for `{ by: "title", order: "desc" }`.

**Fixtures.** No new committed fixture (D-50, D-62). Every case uses a committed fixture, or a file the test writes into its own copy at runtime:
- `tests/fixtures/vaults/views/` + `new-empty/.tegg/` (**base**): `type/book` with `All Books`, `Rozečtené` (board, `sort: status asc, modified desc`), `Přečtené 2026` (table, three levels), `Výborné knihy` (table, `title asc`); the queries `Autoři` and `Knihy a autoři` (List); `Pages/Čtení 2026.md` (Čtení) with three query blocks, block 3 a List. R193's expected results.
- The base + the overlay `views-display/` (**overlay**): its `book.yml` `views:` items, among them `Podle žánru` as a List grouped by Genres and `Výborné knihy` as a Table grouped by Author; R228's expected results.
- **Runtime List tab:** the base with `book.yml`'s line 13 replaced by the block list `views:`, `  - Rozečtené`, `  - Přečtené 2026`, `  - name: Výborné knihy`, `    view: list` (an own display, R220): the tab `Výborné knihy` is an ungrouped List of Cizí přístavy, Čarovná mapa, Mapa bez severu (**(C)** `en-US`: Čarovná mapa, Cizí přístavy, Mapa bez severu).
- `tests/fixtures/vaults/views-tasks/` overlay (R208), `tests/fixtures/vaults/tags/` (`tag/účty`, R80, R82), `tests/fixtures/vaults/queries/` (Porada 7: `Schůzky/2026-10-07 Týdenní porada.md`, its first block a List of Tasks).

Reference tables RA39 and RA40 continue RA38 (note-header.md).

---

## Reference tables

### RA39. The sort line and the sort sheet (FR-TYP-09, FR-QRY-07; boards N3, N3a, N3b; D-3381…D-3385)

| Part | Role / element | Rules |
| --- | --- | --- |
| Sort line | `button.phone-sort-line` under the tabs, `aria-haspopup="dialog"`, `aria-expanded` | Only on `type/<key>`, and only while the selected tab shows results (not in a trashed, not-found or unreadable state, AP-2729). Its text is `phoneSortLine` of the sort in force (RA40): the phone's sort if the tab has one, else the saved sort (`All <plural>`: `typeSort`, default `Modified ↓`). Never `View only on the phone` (D-3384). A tap opens the sheet. Hit area ≥ 48 × 48 px |
| Sheet | android-phone contract §8.4's `Sheet`: `dialog` `Sort` (`aria-modal="true"`), the subtitle `Sort of this page on this phone` as its `aria-description` | Over a scrim; `Close`, the scrim, Esc and system Back close it and return the focus to the sort line. Opening it writes nothing |
| Level rows | one `group` per level, in order; the first labelled `Sort by`, the others `then by` (R188) | Each row: a grip `Drag to change the order` (described `Sort level <n>`), the property chooser, the order chooser, and `×` `Remove sort level <n>` (AP-2725 for the only level) |
| Property chooser (N3b) | `button` `aria-haspopup="listbox"`, `aria-expanded`, named `<Sort by / then by>: <property>` | Opens its `listbox` in place, inside the sheet (no second sheet, no menu over the page). Options: R188's column list for the type (Title, Created, Modified, then the type's attributes in schema order; AP-2730); a key used at another level isn't offered. The current one is `aria-selected` |
| Order chooser (N3b) | `button` `aria-haspopup="listbox"`, `aria-expanded`, named `Order: <label>` | Opens in place: the two orders of the property's kind with R192's labels (`A → Z` / `Z → A`, `Oldest first` / `Newest first`, `Smallest first` / `Largest first`, `<first option> first` / `<last option> first`, `Unchecked first` / `Checked first`), ascending first |
| `+ Add sort` | `button` | Appends the first unused property of the list, ascending (AP-1502). Absent when every property is used |
| `Clear` | `button` | Drops the phone's sort of this tab (D-3384): the saved sort applies again and the rows show it; the sheet stays open and shows the saved levels |
| Effect of a change | | Each add, remove, reorder, property or order change re-sorts the view behind the sheet within 300 ms and is stored by **one `ui_state_set`**, as the desktop popover writes each change once (AP-2731). A sort equal to the saved one is stored as no entry (AP-2727) |
| Storage (D-3381) | `ui-state.json` in the app's private storage | `All <plural>`: `typeSort[<type key>]`, a list of `{ by, order }` (R206). A view tab: `phoneViewSort["tab:<type key>/<name key>"]`, a list of `{ by, order }`, the key built as `tagFilter`'s (R206: NFC, lower case). Never in the vault, not synced |
| Not in the sheet | | No grouping, display, lanes, columns, filter or `Use the query's sort` item; nothing in it writes a vault file (D-3385) |

### RA40. Strings and commands (NFR-OTH-02, FR-UX-03; proposals for the contract)

Catalog keys:
- New: `phone.sortScope` `Sort of this page on this phone` · `phone.sortRemove` `Remove sort level {n}` · `phone.sortMoveUp` `Move sort level up` · `phone.sortMoveDown` `Move sort level down` · `phone.sortProperty` `{level}: {property}` · `phone.sortOrder` `Order: {order}` · `cmd.phoneSortView` `Sort this view…`.
- Changed: `phone.sortLine` `{column}: {order}`, followed by ` ` and `sort.more` (`+{count}`) when there are more levels. On a type page nothing follows (D-3384; AP-2724). `phone.sortLineJoin` (`{sort} · {viewOnly}`) stays only on query pages (AP-2723).
- Reused unchanged: `sort.dialog` `Sort` (the sheet's name), `sort.by`, `sort.then`, `sort.add`, `sort.clear`, `sort.drag`, `sort.level`, `sort.more`, the `sort.order.*` labels, `phone.close`, `phone.viewOnly`.

`{property}` and `{column}` are user content when they name an attribute; `Title`, `Created` and `Modified` come from the catalog.

Commands (the phone's registry, contract §10; no shortcut):

| Id (proposal) | Title | Listed on | Does |
| --- | --- | --- | --- |
| `phone.sortView` | `Sort this view…` | `type/<key>` on Android, while the selected tab shows results | opens the sheet, as a tap on the sort line |
| `phone.sort.property:<n>`, `phone.sort.order:<n>` | — (controls) | the sheet open | open that level's chooser |
| `phone.sort.remove:<n>` | `Remove sort level {n}` | the sheet open | as `×` |
| `phone.sort.moveUp:<n>` (n ≥ 2), `phone.sort.moveDown:1` | `Move sort level up` / `down` | the sheet open, two or more levels | moves the level one place (AP-2726) |
| `phone.sort.add`, `phone.sort.clear` | `+ Add sort`, `Clear` | the sheet open | as the buttons |

The desktop's `sort.addLevel` and every write command of R191, R199 and R227 stay unlisted on the phone.

---

### FR-QRY-05 Lists as link chips; Tables and boards follow the phone's sort (adds to AC-1…AC-58)

- **AC-59** **A List tab is link chips (D-3380; AP-2720, AP-2732).** At 412 × 915 and 360 × 800:
  - On the overlay, `type/book` › `Podle žánru` shows R228's groups in R228's order, each group header as R225 draws it (chevron, value, count; folding works and is stored in `usageFolded`, private storage). Under each header, every result is one `listitem` holding one `link`: the object's link chip with Book's icon in Book's colour and the title, nothing else (no author, rating or date line).
  - On the runtime List tab, `Výborné knihy` shows three such chips: Cizí přístavy, Čarovná mapa, Mapa bez severu.
  - Each chip has the desktop List chip's look: the same `border-radius`, `background-color`, `padding` and font as the desktop's chip for the same object in the same theme (the test reads both at L5 and L5p). Its width is its content's: `Noční vlak`'s chip is narrower than half the row. No row has a full-width background or divider of its own.
  - Every row is at least 48 px high and the whole row is the tap target (AP-2720). A runtime Book whose title is 120 characters of Czech text wraps inside the row, with no sideways scroll of the page at 360 px.
  - A tap on a chip, or on its row beside the chip, opens the object (`note/Books/Noční vlak.md`) with one history entry. A long press does nothing (RA12). Zero writes.

  *(L5p)* Test: `fr_qry_05_ac59_list_tab_is_link_chips`
- **AC-60** **Query pages and query blocks draw Lists as chips (D-3380; AP-2722).**
  - On the base, `query/Autoři` shows 5 chips with Autor's icon: Eva Lindová, Jana Brázdová, Lucie Horká, Marek Sova, Tomáš Rybář. `query/Knihy a autoři` shows chips with each object's own type icon (Book and Autor).
  - In Čtení, block 3 shows the chips Mapa bez severu and Noční vlak inside the block.
  - On `tests/fixtures/vaults/queries/` (as queries.md uses it), Porada 7's first block shows T1, T2, T3 as the desktop's Task chips (queries.md FR-QRY-05 AC-1: the task box drawn `aria-disabled`, the title, the due date and the status), per AP-2722.
  - The chips and rows meet AC-59's look and target rules. A tap opens the object. Zero writes.

  *(L5p)* Test: `fr_qry_05_ac60_query_lists_are_link_chips`
- **AC-61** **A Table follows the phone's sort (D-3383; T2; (C)).** On the base, with the phone sort `author asc, title desc` on `Přečtené 2026`:
  - the rows are Mapa bez severu, Cizí přístavy, Šest cest k moři, Zahrada v dešti, Čarovná mapa, Kniha o čaji, Tiché město, Sto zimních dní, in `cs` and `en-US`;
  - the headers read `Title ↓²`, `Author ↑¹`, `Rating`, `Finished`. `aria-sort="ascending"` is on `Author` only; `Title` has the description `Sort level 2, descending`; `Rating` and `Finished` have no marker and no `aria-sort`;
  - the line reads `Author: A → Z +1`;
  - a tap and a long press on each header change nothing: no `ui_state_set`, the same rows. Title stays sticky as android-phone.md FR-TYP-09 AC-38. A tap on a row opens it.

  `query/Přečtené 2026` and Čtení's block 1 still show R193's order (FR-QRY-06 AC-31). Zero writes. *(L5p)* Test: `fr_qry_05_ac61_table_follows_the_phone_sort`
- **AC-62** **Cards and grouped rows follow the sort; lanes and groups keep their order (D-3383; T2; (C)).**
  - Base, `Rozečtené` with the phone sort `title desc`: the lanes are still `Reading` 3, `To read` 2, `Read` 0 (hatched, `Not in this view`), in that order. `Reading` holds Účetní ze Žižkova, Světla přístavu, Noční vlak; `To read` holds Kniha o horách, Dům u řeky. The line reads `Title: Z → A`.
  - Overlay, `Výborné knihy` (a Table grouped by Author, `lane_order` Lucie Horká first) with `title desc`: the groups are `Lucie Horká` 1 (Čarovná mapa), then `Eva Lindová` 2 (Mapa bez severu, Cizí přístavy).
  - Overlay, `Podle žánru` with `title desc`: the groups are in R228's order; `Román` holds Účetní ze Žižkova, Sto zimních dní, Noční vlak, Mapa bez severu, Dům u řeky, Čarovná mapa. `Cestopis` holds Zápisník z Tater, Šest cest k moři, Kniha o horách, Čarovná mapa, Cizí přístavy (**(C)** `en-US`: …, Kniha o horách, Cizí přístavy, Čarovná mapa).
  - `views-tasks` overlay, `type/task` › `Kanban` with the phone sort `title asc` (key `tab:task/kanban`): R208's lanes in R208's order with R208's counts, each lane's cards ordered by title with `cs` collation.
  - No lane, group or card can be dragged (D-2006); the lane row still scrolls sideways as android-phone.md FR-QRY-05 AC-48 says. Zero writes.

  *(L5p)* Test: `fr_qry_05_ac62_cards_follow_the_sort_lanes_keep_their_order`

### FR-TAG-06 The tag page's List on the phone (adds to AC-1…AC-14)

- **AC-15** **Tag-page rows are link chips (D-3380; AP-2721, AP-2720).** On `tags/`, `tag/účty` shows its 6 objects in the order of android-phone.md FR-TAG-06 AC-14, each row the object's link chip (type icon in the type's colour, the title; the Task chip as AP-2722), followed in the same row by its other tags' chips, which wrap below the object's chip when the row is too narrow at 360 px. A tap on the object's chip or on its row's free space opens the object; a tap on a tag chip opens that tag's page. The page has no sort line and no sort control (D-3382). Zero writes. *(L5p)* Test: `fr_tag_06_ac15_tag_page_rows_are_link_chips`

### FR-TYP-09 The sort line on the phone (adds to AC-1…AC-42)

- **AC-43** **The line shows the sort in force and opens the sheet (D-3384; RA39; AP-2724, AP-2729).**
  - On the base, without a phone sort, the line under the tabs reads `Modified: Newest first` on `All Books`, `Status: To read first +1` on `Rozečtené`, `Finished: Newest first +2` on `Přečtené 2026` and `Title: A → Z` on `Výborné knihy`. No text on the page contains `View only on the phone`, apart from the task checkboxes of `type/task` (android-phone.md FR-TSK-04 AC-31).
  - With the phone sort `title desc` on `Přečtené 2026`, that tab's line reads `Title: Z → A`, and the other three tabs' lines don't change.
  - The line is a `button` with `aria-haspopup="dialog"`. A tap opens the `dialog` `Sort` within 300 ms, with `aria-expanded="true"` on the line while the sheet is open. Opening and closing the sheet without a change makes no `ui_state_set` call.
  - On a runtime copy where `Výborné knihy.yml` is in `.trash/.tegg/queries/`, the tab shows R186's trashed text and has no sort line, and `phone.sortView` isn't listed.

  Zero writes. *(L5p; L1 for `phoneSortLine`)* Test: `fr_typ_09_ac43_sort_line_shows_the_sort_and_opens_the_sheet`
- **AC-44** **`All <plural>` keeps its sort in `typeSort` (D-3381, D-3384; T2).** On the base, `All Books`:
  - The sheet shows one row: `Sort by: Modified`, `Order: Newest first`.
  - Choosing `Title` in the property chooser and then `A → Z` in the order chooser (one `ui_state_set` each) gives `typeSort.book = [title asc]`. No `phoneViewSort` key is created. The 17 rows then read Cizí přístavy, Čarovná mapa, Čtvrtá zima, Dům u řeky, Kniha o čaji, Kniha o horách, Mapa bez severu, Noční vlak, Ostrov bez jména, Písně z dálky, Sto zimních dní, Světla přístavu, Šest cest k moři, Tiché město, Účetní ze Žižkova, Zahrada v dešti, Zápisník z Tater, with the header `Title ↑`, no marker on `Modified`, and the line `Title: A → Z`.
  - `Clear` removes `typeSort.book` (one `ui_state_set`): R193's `All Books` rows, `Modified ↓` and the line `Modified: Newest first` come back.
  - A page reload in between keeps whichever state was stored.

  Zero writes. *(L5p)* Test: `fr_typ_09_ac44_all_plural_sort_on_the_phone`

### FR-QRY-07 The sort sheet on view tabs (adds to AC-1…AC-48)

- **AC-52** **The sheet's parts (board N3a; RA39).** On the base, `Přečtené 2026` without a phone sort, a tap on the line opens the `dialog` `Sort`, described `Sort of this page on this phone`, with, in order:
  - three level groups: `Sort by: Finished` / `Order: Newest first`, then `then by: Rating` / `Order: Excellent first`, then `then by: Title` / `Order: A → Z`. Each has a grip `Drag to change the order` and `Remove sort level <n>`;
  - `+ Add sort`, `Clear` and `Close`.

  Nothing else is in it: no grouping, display, lanes, columns or filter control (D-3385). The sheet stays within the viewport and its insets at 360 × 800 and in landscape 915 × 412, and scrolls inside itself when its content doesn't fit. `Close`, the scrim, Esc and system Back each close it, and the focus returns to the line. *(L5p)* Test: `fr_qry_07_ac52_sort_sheet_parts`
- **AC-53** **The choosers open in place (board N3b; AP-2730).** In AC-52's sheet:
  - `Sort by: Finished` opens a `listbox` inside the sheet, below its row. It holds exactly the desktop popover's column list for level 1 of the same tab (read at L5 in the same test): Title, Created, Modified, then Book's attributes in schema order, without Rating and Title, which levels 2 and 3 use. `Finished` is `aria-selected`.
  - `Order: Newest first` lists `Oldest first`, `Newest first`; on the `Rating` level, `Excellent first`, `Bad first`; on `Title`, `A → Z`, `Z → A`.
  - Choosing an option closes the list and applies it. Esc or system Back with a list open closes only the list (RA12's order); a second one closes the sheet. Only one list is open at a time.
  - Every option is at least 48 px high.

  *(L5p)* Test: `fr_qry_07_ac53_property_and_order_choosers`
- **AC-54** **Add, reorder, remove, change (T2).** Starting from AC-52's sheet, the steps run in sequence. Each is **one `ui_state_set`** of `phoneViewSort["tab:book/přečtené 2026"]` and re-sorts the table within 300 ms:
  - (a) `+ Add sort` appends `then by: Created` / `Order: Oldest first`. Stored `finished desc, rating asc, title asc, created asc`. The rows are still R193's. Line `Finished: Newest first +3`.
  - (b) dragging `Title`'s grip above `Sort by` (a touch drag) stores `title asc, finished desc, rating asc, created asc`. Rows Cizí přístavy, Čarovná mapa, Kniha o čaji, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Zahrada v dešti (**(C)** `en-US`: Čarovná mapa first). Headers `Title ↑¹`, `Finished ↓²`, `Rating ↑³`. Line `Title: A → Z +3`. The first group is now labelled `Sort by`.
  - (c) `Remove sort level 4`, then `Remove sort level 3`: stores `title asc, finished desc` (two calls). Line `Title: A → Z +1`. Headers `Title ↑¹`, `Finished ↓²`.
  - (d) `Order: Z → A` on Title stores `title desc, finished desc`. Rows reverse to Zahrada v dešti … Cizí přístavy. Line `Title: Z → A +1`.
  - (e) the property chooser of level 2 no longer offers Title. `+ Add sort` offers the first unused property (`Created`).

  The table never shows an order other than the one the line shows, and the page never shows the sheet's levels in another order than the stored list. Zero writes. *(L5p)* Test: `fr_qry_07_ac54_add_reorder_remove_change`
- **AC-55** **`Clear` brings back the saved sort (D-3384; T2; AP-2727).**
  - After AC-54, `Clear` removes the key `tab:book/přečtené 2026` (one `ui_state_set`). The sheet shows the saved three levels; the rows, headers and line are R193's and android-phone.md FR-QRY-05 AC-50's (`Finished: Newest first +2`).
  - On a tab without a phone sort, `Clear` makes no `ui_state_set` call.
  - Changing `Výborné knihy`'s only level to `Z → A` and back to `A → Z` leaves no `phoneViewSort` entry for it, because the sort equals the saved one (AP-2727).
  - On the overlay, with a runtime `sort: { by: title, order: desc }` added to `book.yml`'s `Přečtené 2026` item, setting the phone sort `finished asc` and then `Clear` shows the item's sort (line `Title: Z → A`), not the query file's (views.md part two: a tab's saved sort is its item's when it has one).

  Zero writes. *(L5p)* Test: `fr_qry_07_ac55_clear_brings_back_the_saved_sort`
- **AC-56** **Each tab keeps its own sort, on this phone (D-3381; T2).** On the base:
  - Setting `title desc` on `Přečtené 2026` leaves `Rozečtené`, `Výborné knihy` and `All Books` with their saved order and lines (FR-TYP-09 AC-43).
  - Selecting each tab and coming back shows `Přečtené 2026` still at `title desc`. A page reload, and leaving `type/book` for a note and coming back, do the same.
  - `ui-state.json` then holds exactly one `phoneViewSort` key, `tab:book/přečtené 2026`.
  - On a runtime copy of `book.yml` whose `views:` line writes `Přečtené 2026` in NFD, the tab shows the same stored sort (the key is NFC), and no second key is created.
  - The phone's sort of a tab is not used by any other usage of its query (FR-QRY-06 AC-31).

  *(L5p)* Test: `fr_qry_07_ac56_sort_kept_per_view_tab`
- **AC-57** **Only the sort can change (D-3385; T1).** With a phone sort on each of the base's four tabs and on the overlay's `Podle žánru`:
  - RA11's type-page controls are still not in the DOM, apart from the sort button, which the line replaces: `Type settings`, `New Book`, `Add view`, `View actions`, tab chevrons, `Filter Books…`, `Filter by tag`, `Columns`, column resize separators, `Lanes`, lane grips, `+` and `New Book` tiles, card `More actions`, `Restore`, `Remove from Books page`.
  - Table headers are `th` without `role="button"` and without a click handler that sorts.
  - The phone's registry lists on `type/book` none of the write commands of views.md R191, R199 and R227 (`sort.addLevel`, `views.moveLeft`, `board.switchLanes`, `display.*`, `group.*`, `Use the query's sort`, `Use the query's columns`, …).
  - The whole flow makes none of android-phone.md's write calls (the `query_*` and `type_*` writes among them), and `.tegg/queries/` and `.tegg/types/` are untouched.

  *(L5p)* Test: `fr_qry_07_ac57_only_the_sort_changes_on_the_phone`

### FR-QRY-06 Query pages and query blocks show their view as saved (adds to AC-1…AC-30)

- **AC-31** **No sort control outside type pages (D-3382; T2; AP-2723).** On the base, with the phone sort `title desc` on the tab `Přečtené 2026`:
  - `query/Přečtené 2026` shows R193's 8 rows in R193's order, with the headers `Title ↑³`, `Author`, `Rating ↑²`, `Finished ↓¹`. Its line is a `p`, not a button, and reads `Finished: Newest first +2 · View only on the phone` (AP-2723). A tap on it, or on a header, opens nothing and makes no `ui_state_set` call.
  - Čtení's block 1 shows the same order; its header has the title and the count and no sort control.
  - `query/Autoři` and `query/Rozečtené` have no sort button and no sort sheet. `phone.sortView` isn't listed on `query/<name>` or on `note/<path>`.

  Zero writes. *(L5p)* Test: `fr_qry_06_ac31_no_sort_on_query_pages_and_blocks`

### FR-QRY-09 Live views under the phone's sort (adds to AC-1…AC-11)

- **AC-12** **The sync app's changes show in the phone's order (T2).** On the base, with the phone sort `author asc, title desc` on `Přečtené 2026` and that tab shown:
  - (a) An external write (temporary file, then rename) that gives Dům u řeky `finished: 2026-11-10` adds its row within 2 s between Zahrada v dešti and Čarovná mapa: 9 rows in AC-61's rule.
  - (b) An external rewrite of `Přečtené 2026.yml`'s `sort:` to `sort: { by: title, order: asc }` keeps the tab's rows and the line `Author: A → Z +1`, while `query/Přečtené 2026` shows the new title order within 2 s. `Clear` on the tab then shows the title order and the line `Title: A → Z`.
  - (c) An external `book.yml` whose `views:` no longer names `Přečtené 2026` removes the tab within 2 s, with no `ui_state_set` call (AP-2728). A second external write that names it again brings the tab back with `author asc, title desc`.

  No write by Tegg. *(L5p)* Test: `fr_qry_09_ac12_live_views_under_the_phone_sort`

### FR-STO-07 The phone's sort is machine-local (adds to AC-1…AC-23)

- **AC-26** **`phoneViewSort` stays in private storage (D-3381; T1).**
  - **Rust:** `UiStateDto` with `phoneViewSort = { "tab:book/přečtené 2026": [{ by: "title", order: "desc" }] }` serialises and reads back equal. A `ui-state.json` without the key reads as none and is written without the key. `ui_state_set` writes only the app's data file (on Android, the private files dir; android-shell.md FR-STO-07), never a path inside the vault.
  - **L5p:** selecting a tab (which stores `typeViews.lastTab`) and folding a lane (`usageFolded`) keep `phoneViewSort` unchanged.
  - **L5, desktop:** with `__TEGG_PLATFORM__ = 'macos'` and the same `ui-state.json`, `Přečtené 2026` shows R193's order and the sort button `Finished ↓` `+2`, as before AND-7.

  *(Rust; L5p; L5)* Test: `fr_sto_07_ac26_phone_view_sort_stays_in_private_storage`
- **AC-27** **On the device (D-3381; T1).** On the emulator, on a copy of the base + `phone/` in shared storage:
  - In `type/book` › `Přečtené 2026`, a tap on the line, then `Order: Z → A` on the Title level, then `Remove sort level 1` and `Remove sort level 1` again, leaves `title desc`. `adb shell run-as <package> cat files/ui-state.json` shows it under `phoneViewSort`.
  - After `am force-stop` and a cold start, `type/book` reopens on `Přečtené 2026` (the remembered tab) with the rows Zahrada v dešti … Cizí přístavy and the line `Title: Z → A`.
  - `Clear`, then a second cold start, shows R193's order, and `ui-state.json` has no key for the tab.
  - Throughout, every vault file is untouched (android-phone.md's SHA-256, size, inode and mtime), and `grep -r phoneViewSort` over the vault finds nothing.

  *(LA, once)* Test: `fr_sto_07_ac27_phone_sort_on_the_device`

### FR-SYN-06 Sorting on the phone writes nothing to the vault (adds to AC-1…AC-70)

- **AC-73** **A sorting tour leaves the vault untouched (T1).** On the base + `phone/`, then on the overlay, then on `views-tasks`:
  - the tour does every step of FR-QRY-07 AC-52…AC-56 and FR-TYP-09 AC-44, a phone sort on each tab of each `type/<key>` with views, each chooser opened and closed, the sheet closed by `Close`, the scrim, Esc and system Back, a reload, and `query/<name>` and Čtení visited in between;
  - the vault is untouched and there are zero writes;
  - every `ui_state_set` call the fake core records changes only `phoneViewSort`, `typeSort`, `typeViews.lastTab` or `usageFolded`.

  *(L5p)* Test: `fr_syn_06_ac73_sorting_on_the_phone_writes_nothing`

### FR-UX-03 The sort sheet's commands (adds to AC-1…AC-71)

- **AC-74** **`Sort this view…` and the sheet's controls are commands (RA40; AP-2726).**
  - The phone's registry has `phone.sortView` with the title `Sort this view…`, no shortcut, listed exactly where RA40 says: on `type/book` and `type/task` with a tab that shows results; not on `query/<name>`, on notes or on the desktop.
  - Running it opens the sheet with the same content as a tap on the line.
  - android-phone.md FR-UX-03 AC-58's rule holds with the sheet open and with each chooser open: every button carries the `data-command` of a registered command. The options of a `listbox` are exempt, as rows of object lists are.
  - Running each sheet command by id has the tap's effect (data-driven over RA40's commands). `phone.sort.moveUp:3` on AC-52's sheet gives `finished desc, title asc, rating asc`, one `ui_state_set`. `phone.sort.moveDown:1` moves level 1 below level 2.

  *(L1; L5p)* Test: `fr_ux_03_ac74_sort_sheet_commands`

### FR-UX-08 TalkBack and targets in the sheet and the chip Lists (adds to AC-1…AC-46)

- **AC-49** **Names, focus and targets (RA39; AP-2720).** At 360 × 800:
  - The line's accessible name is its text (`Finished: Newest first +2`), with `aria-haspopup="dialog"`.
  - The sheet is `aria-modal` and the page behind it is `inert`. Opening it moves the focus to `Sort by: Finished`; closing it returns the focus to the line.
  - Every control of RA39 has a unique name in the sheet: `Sort by: Finished`, `Order: Newest first`, `Remove sort level 1`, the grip `Drag to change the order` described `Sort level 1`, …. An open chooser is `aria-expanded="true"`, and its `listbox` is named after its button.
  - Every button and option in the sheet, the line, and every List row (AC-59, AC-60, FR-TAG-06 AC-15) has a hit area of at least 48 × 48 px by android-phone.md FR-UX-04 AC-5's measure. Each chip is a `link` named by its title.
  - On a Table under a phone sort, the header markers carry `aria-sort` and the descriptions of AC-61.

  *(L5p)* Test: `fr_ux_08_ac49_sort_sheet_and_chips_for_talkback`

### FR-UX-05 Both themes (adds to AC-1…AC-40)

- **AC-43** **The sheet, the choosers and the chips in light and dark.** The axe-core `color-contrast` rule reports zero violations, and FR-UX-05 AC-5 holds (no light colour in dark), at 412 × 915, in light and dark, on:
  - `type/book` with the sheet open, with each chooser open in turn, and with an option pressed;
  - the overlay's `Podle žánru`, `query/Knihy a autoři` and `tag/účty`, with their chips.

  Colours come from tokens only (the L0 colour rule). *(L5p; L0)* Test: `fr_ux_05_ac43_sort_sheet_and_chips_in_both_themes`

### NFR-OTH-02 Strings of AND-7 (adds to AC-1…AC-37)

- **AC-40** **Catalog and pseudo-locale (RA40).**
  - Every new and changed key of RA40 is in the catalog, and the phone's view and sort components hold no string literal (the L0 rule).
  - With the pseudo-locale, `type/book` with the sheet and a chooser open shows every visible text inside `⟦ ⟧`, except user content (attribute names, option labels, view names, titles).
  - `phone.sortLine` with `+{count}` reads `+1` and `+3` in English.

  *(L0; L1; L5p)* Test: `nfr_oth_02_ac40_phone_views_strings`

---

## Owner checks (manual)

Recorded in `qa/manual/and-7.md`; not criteria. On an AND-7 test build (`dev`), on a copy of a generated vault, never the real vault (D-62).
- **OC-19** [manual] **Boards N3, N3a, N3b and Mobile2:** compare the type page with a List tab, the sheet and an open chooser, and a query page's List, in light and dark, on the owner's phone; record each deviation as an issue or accept it.
- **OC-20** [manual] **One-handed sorting:** open the sheet, add a level, drag it first and `Clear`, with the thumb, with TalkBack off and then on.

---

## Real-app tests (D-382)

`app/e2e-android/android_phone_views.ac.test.ts`: FR-STO-07 AC-27 (the only LA test, with the owner's OK right before the run).

The L5p tests are `app/webkit/phone_views_lists.ac.test.ts` (FR-QRY-05 AC-59…AC-62, FR-TAG-06 AC-15, FR-QRY-06 AC-31, FR-QRY-09 AC-12), `app/webkit/phone_views_sort.ac.test.ts` (FR-TYP-09 AC-43, AC-44, FR-QRY-07 AC-52…AC-57, FR-STO-07 AC-26's L5p and L5 parts) and `app/webkit/phone_views_quality.ac.test.ts` (FR-SYN-06 AC-73, FR-UX-03 AC-74, FR-UX-08 AC-49, FR-UX-05 AC-43, NFR-OTH-02 AC-40); the L0/L1 parts are in `app/test/phone_views.ac.test.ts`, the Rust part in `app/src-tauri/tests/ac_phone_view_sort.rs`. (`app/webkit/phone_views.ac.test.ts` is AND-2's.)

---

## Existing criteria AND-7 changes

Marked in [android-phone.md](android-phone.md) with *(changed by android-views.md; D-338x)*. Each test changes in the commit that builds AND-7, with the trailer `AC-Test-Change: slice AND-7 makes the type page's sort line a button without "View only on the phone" and draws Lists as link chips (D-3380…D-3385); approved-by: owner`.

| Criterion | Change |
| --- | --- |
| android-phone.md intro, bullet "type and query pages … read-only (D-2006)" | type pages' sort can change on this phone (D-3385) |
| android-phone.md risk tiers, T2 "a view shown with a different sort … than the saved one" | on a type page, a phone sort the line shows is not this error; query pages and blocks keep the rule (D-3382) |
| RA11, row "Type page, `type/task`" | `the sort button (replaced by the view-only line)` → the sort line, a button that opens the sort sheet (RA39) |
| RA13, `phone.sortLine` | no ` · ` and `phone.viewOnly` on type pages; RA40 |
| FR-UX-04 AC-5 | "List rows (…, type-page List, …) are at least 56 px high" → Lists drawn as chips: rows ≥ 48 px, the whole row the target (AP-2720) |
| FR-TYP-09 AC-38 | the line reads `Modified: Newest first`; it is a button (FR-TYP-09 AC-43, AC-44). The header-tap part stands |
| FR-QRY-05 AC-50 | the line reads `Finished: Newest first +2`, a button. The rest stands |
| FR-TAG-06 AC-14 | rows are link chips (FR-TAG-06 AC-15, AP-2721) |

FR-QRY-06 AC-27 (the query page's view-only line) stands under AP-2723's proposal. FR-QRY-05 AC-48, AC-49, AC-51 and FR-TSK-04 AC-31 stand: the drawn order changes only under a phone sort.

---

## Trace: requirement → criteria

| Requirement | Criteria | Decisions and points |
| --- | --- | --- |
| FR-QRY-05 | AC-59…AC-62 (4) | D-3380, D-3383; AP-2720, AP-2722, AP-2732 |
| FR-TAG-06 | AC-15 (1) | D-3380, D-3382; AP-2720, AP-2721 |
| FR-TYP-09 | AC-43, AC-44 (2) | D-3381, D-3384; AP-2724, AP-2729 |
| FR-QRY-07 | AC-52…AC-57 (6) | D-3381, D-3384, D-3385; AP-2725…AP-2727, AP-2730, AP-2731 |
| FR-QRY-06 | AC-31 (1) | D-3382; AP-2723 |
| FR-QRY-09 | AC-12 (1) | D-3381; AP-2728 |
| FR-STO-07 | AC-26, AC-27 (2) | D-3381 |
| FR-SYN-06 | AC-73 (1) | D-3385 |
| FR-UX-03 | AC-74 (1) | AP-2726 (D-3392) |
| FR-UX-08 | AC-49 (1) | AP-2720 (D-3386) |
| FR-UX-05 | AC-43 (1) | — |
| NFR-OTH-02 | AC-40 (1) | AP-2724 (D-3390) |

**22 new criteria, all automated.** Two owner checks (OC-19, OC-20) are not criteria. T1: FR-QRY-07 AC-57, FR-STO-07 AC-26, AC-27, FR-SYN-06 AC-73. T2: FR-QRY-05 AC-61, AC-62, FR-TYP-09 AC-44, FR-QRY-07 AC-54…AC-56, FR-QRY-06 AC-31, FR-QRY-09 AC-12.

**Numbers.** The slice VG (branch `claude/vault-graph`, merging first) holds FR-QRY-07 AC-49, FR-STO-07 AC-23, FR-SYN-06 AC-70, FR-UX-03 AC-71, FR-UX-08 AC-45, AC-46, FR-UX-05 AC-40 and NFR-OTH-02 AC-37. This file leaves two numbers free after each of them for VG's QA round. If VG takes more, renumber here before the rebase (`ac-ids`, D-2427).

---

## Points for the owner (AP-2720…AP-2732 → D-3386…D-3398, accepted as proposed)

Raised while writing these criteria. Each criterion that depends on one names it and follows the proposal.

| AP | Point | Proposal | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2720 | **Chip rows: 44 px or 48 px, and what is tappable.** D-3380 says "at least 44 px high". android-phone.md FR-UX-04 AC-5 asks a 48 × 48 hit area for every link, and 56 px for List rows (board N1). A chip is narrower than its row. | **Each List row is at least 48 px high, and the whole row is the tap target that opens its object. The chip keeps its own look inside it. FR-UX-04 AC-5's 56 px applies no more to Lists drawn as chips; Inbox, Queries, All tags and search keep 56 px.** | (b) 44 px rows, as D-3380 says literally (an exception to AC-5's 48 px); (c) only the chip is tappable, padded to 48 × 48 | FR-QRY-05 AC-59, AC-60, FR-TAG-06 AC-15, FR-UX-08 AC-49, FR-UX-04 AC-5 |
| AP-2721 (D-3387) | **The tag page isn't a List on the desktop.** D-3380 names tag pages, but the desktop's tag page is a table (tags.md R82) and the phone's rows also carry the object's other tags as chips (android-phone.md FR-TAG-06 AC-14). | **Each row is the object's link chip followed by its other tags' chips, which wrap below on a narrow row. The order and the taps stay as they are.** | (b) the link chip only, other tags dropped on the phone; (c) leave the tag page as built | FR-TAG-06 AC-15, AC-14 |
| AP-2722 (D-3388) | **Task chips in a List.** D-3380 says "type icon and title"; the desktop List chip of a Task also shows its box, due date and status (queries.md FR-QRY-05 AC-1). | **As the desktop ("as on the desktop" in D-3380): the Task chip with its box drawn `aria-disabled`, the due date and the status.** | (b) icon and title only for every type on the phone | FR-QRY-05 AC-60, FR-TAG-06 AC-15 |
| AP-2723 (D-3389) | **The query page's line.** D-3384 removes `View only on the phone` from type pages only. Mobile2 shows "one line saying what the view shows". android-phone.md FR-QRY-06 AC-27 keeps the view-only line on query pages. | **Query pages keep their line as built, with ` · View only on the phone`, as text and not a button. Query blocks keep no line.** | (b) the same line without the suffix on query pages too; (c) no line on query pages | FR-QRY-06 AC-31, AC-27, RA40 |
| AP-2724 | **The line's wording.** D-3384's example reads `Author A→Z`; RA13 and contract §4.3 build `Author: A → Z` with R192's labels. | **Keep RA13's form without the suffix: `Author: A → Z`, `Finished: Newest first +2`.** | (b) the board's compact form `Author A→Z` (a new key, other arrows than the sheet's labels) | FR-TYP-09 AC-43, RA40 |
| AP-2725 (D-3391) | **Removing the only level.** The sheet shows `×` on every level. Removing the last one leaves no sort, and R188 doesn't say what that means. | **On the only level, `Remove sort level 1` is drawn `aria-disabled` (`Clear` is the way back to the saved sort).** | (b) removing the only level acts as `Clear` | RA39, FR-QRY-07 AC-54 |
| AP-2726 | **Reordering without a mouse.** The grip is a drag. On touch there is no hover, and TalkBack users and FR-UX-03 need a command. | **A touch drag on the grip moves the level at once (no long press). Each grip also carries a command: `phone.sort.moveUp:<n>` for level n ≥ 2 and `phone.sort.moveDown:1` for level 1, which TalkBack's double-tap runs.** | (b) `Move up` / `Move down` buttons on each row (more controls, wider rows) | RA39, RA40, FR-UX-03 AC-74 |
| AP-2727 (D-3393) | **A phone sort equal to the saved sort.** If it is kept, later changes of the saved sort made on the Mac no longer show on this phone, though the sheet looks unchanged. | **When the levels in the sheet equal the saved sort, the tab's entry is removed (as `Clear`), so the view follows the saved sort again.** | (b) keep whatever was set until `Clear` | RA39, FR-QRY-07 AC-55 |
| AP-2728 (D-3394) | **Stale entries.** On the Mac a view can be renamed or removed, and an attribute deleted. Entries on the phone then point at nothing. | **An entry for a tab that isn't on the page is kept and ignored, with no clean-up write. A renamed query loses its phone sort, because the rename runs on the Mac. A level whose property no longer exists is skipped; with no level left, the saved sort applies. Nothing is stored until the user changes the sort.** | (b) remove stale entries when the page opens (a `ui-state` write while only reading) | FR-QRY-09 AC-12 (c) |
| AP-2729 (D-3395) | **Tabs in a state.** Trashed, not-found and unreadable tabs show only their text; read-only (`version` > 1) and types-changed tabs show results. | **No line and no `Sort this view…` on trashed, not-found and unreadable tabs. Read-only and types-changed tabs get the line and the sheet: the sort writes nothing to the vault.** | (b) no sheet on read-only tabs either | RA39, FR-TYP-09 AC-43 |
| AP-2730 (D-3396) | **The design source and the property order.** The repository's `Mobile.dc.html` has no N3a or N3b, and its N3 still reads `view only on the phone`, with List rows that carry a second line. The plan lists the chooser as "the type's properties, Title, Created, Modified". R188 lists Title, Created, Modified, then the attributes. | **Follow R188's order (the desktop popover's list), with used keys not offered. Update the repository's copy of the board to the owner's 2026-12-18 version, in its own commit.** | (b) the type's properties first, then Title, Created, Modified (a phone-only order) | RA39, FR-QRY-07 AC-53, OC-19 |
| AP-2731 (D-3397) | **When a change applies.** The desktop popover writes each change at once. A sheet could also apply its levels only when it closes. | **At once, as the desktop: each change re-sorts the view behind the sheet within 300 ms and is stored by one `ui_state_set`.** | (b) apply and store on close (one write, no live preview) | RA39, FR-QRY-07 AC-54 |
| AP-2732 (D-3398) | **Grouped Lists and Tables.** D-3383 says lanes keep their order; R225's groups come from the same lanes. On the phone a grouped List's headers are R225's full-width rows. | **Group headers stay R225's rows (fold works, stored in `usageFolded`), and groups keep their order like lanes. Only the rows become chips and follow the sort.** | (b) drop grouping on the phone (a flat List of chips) | FR-QRY-05 AC-59, AC-62 |
