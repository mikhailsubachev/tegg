# Acceptance Criteria: Views on type pages (v1.0 slice Q2)

See [README](README.md) for conventions. Slice **Q2 "Views on type pages"** (plan `docs/archive/plans/q2-views-plan.md`, decided 2026-11-19; owner decisions D-1762…D-1780, BRD v1.190), released as **0.4.0**. It builds on slice Q ([queries.md](queries.md), R138…R146, D-1433…D-1510, contract `docs/contracts/v1-queries.md`) and on the type-page columns ([type-columns.md](type-columns.md), R130, D-1240…D-1256). Boards: `design/edit-note-page/Views.dc.html` (A type page with tabs and the multi-level sort, B add a view, C Edit view, D1 vertical board, D2 horizontal board, E a view's menu, F storage, G the view as a block in a note), `ViewsDark`, `ViewsApp`, `ViewsAppDark`. The boards' "To decide" lists are answered by D-1762…D-1780. Where a board and a decision differ, the decision wins. Where neither decides, a criterion follows the **proposal** of an AP point at the end of this file and names it.

**Status: approved, 2026-11-19.** AP-1497…AP-1518 (end of this file) are decided as D-1781…D-1802 (BRD v1.191). Contract: `docs/contracts/v1-views.md` (approved; CP-1…CP-9 → D-1803…D-1811). The contract's AC problems are fixed here as **D-1812** (2026-11-19): R184's order, FR-QRY-05 AC-23's width, the refusal alerts, R192's keys, the change table's type-only row, the board toolbar, the colour tokens, the card-move test layers, and the wording of FR-QRY-07 AC-1 and FR-QRY-05 AC-12. The names used here (`type_views_set`, `query_apply` with `group_by`, `lanes`, `lane_order`, `sort[]`, the `ui-state.json` keys, the catalog keys of R192, the command ids of R191) are the proposal the contract starts from.

**Part two** (end of this file): slice **Q2.1**, the 0.4.0 feedback (D-1835…D-1837, released as 0.4.1, D-1878): menus inside the window, trashing a view removes its tab, and sort, columns and widths per usage. R194…R200, AP-1519…AP-1532 (draft). Where part two amends a part-one criterion, its "Existing criteria this slice changes (part two)" table says so; part one's text isn't edited.

**Part three** (end of this file): slice **Q2-T**, Tasks on saved queries, released as 0.5.0 (D-1776, D-1777, D-1779, D-1780, D-1890…D-1895). R201…R208, AP-1533…AP-1550 (decided 2026-11-20 as D-1896…D-1913), overlay `tests/fixtures/vaults/views-tasks/`.

**Scope.**
- **FR-QRY-07** (views per type, D-1762…D-1765): the tabs on a type page, adding, reordering, renaming, duplicating, removing and trashing views, `views:` in the type file, the remembered tab.
- **FR-QRY-05** Board (D-1769, D-1770, D-1773, D-1778): `view: board`, lanes vertical and horizontal, card and lane drags, the excluded lane, the `No <attribute>` lane, folding, a board in a note.
- **FR-QRY-01** group by and multi-level sort (D-1766, D-1768): the sort popover, header click and ⇧-click, the `sort:` list, the editor rows `Group by`, `Lanes`, `On cards`.
- **FR-QRY-08** on boards (D-1439): the lane's `+` and dashed tile.
- The block's sort and column resize (D-1766, D-1767), widths shared per query.
- Wide pages (D-1772): FR-TYP-09 and FR-QRY-06.
- **NFR-PERF-07** for boards (D-1774).
- This slice's parts of FR-QRY-06 (Queries page mark, D-1764), FR-QRY-09, AR-07, FR-LNK-03, FR-SYN-02, FR-SYN-03, FR-SYN-06, FR-FMT-07, FR-FMT-12, FR-STO-07, NFR-POR-01, FR-UX-03 (palette only, D-1771), FR-UX-05, FR-UX-08, NFR-OTH-02.

Reference tables R184…R193.

**Out of scope** (D-1775, D-1776, D-1777, D-1779, D-1780, plan §7): slice Q2-T (the Tasks page on queries, grouping by date period, the done lane, default task views, the Tasks header and quick add), editable table cells, FR-QRY-04 (cross-type queries), Gallery, the Calendar view (D-1778; FR-TSK-06 moves to v1.x). The Tasks page (`tasks`, `tasks/kanban`) keeps its own Schedule and Kanban until Q2-T (plan §6): no criterion here changes it.

**Risk tiers** (test-strategy §3). This slice **writes vault files** in four new ways:
- the type file's `views:` line (tab drag, add, remove; the rename job);
- the query files' `sort`, `lanes`, `lane_order`, `group_by`, `view`, `columns` (sort popover, header click, lanes switch, lane drag, Reset lane order, the editor);
- an object's attribute on a **card drag**;
- new objects from a lane.

So its top risk is **T1, data loss**: a card drag that rewrites more than the one attribute, drops another value of a multi-value attribute, edits an inline tag in the body, or overwrites an external change; a `sort` or `lane_order` write that drops comments or unknown keys or rewrites a file Tegg can't read; a `views:` write that loses a tab name or rewrites the type file's other lines; a rename that misses a `views:` entry. Those criteria are marked **(T1)** and check bytes, mtime and inode. Next is **T2, silently wrong data**: a card in the wrong lane or in no lane, a missing lane, a wrong sort order between levels (ties, Czech collation, empty values, option order), a hidden card counted, a trashed or template object as a card, NFC/NFD names that split a tab or a lane. Those are marked **(T2)** and are checked against fixed expectations and the brute-force oracle of FR-QRY-02 AC-8.

**Test layers** (as in [queries.md](queries.md)):

| Tag | Layer |
| --- | --- |
| L1 | Vitest: the board model (lanes, order, excluded lanes, card pills), the sort model (header click, ⇧-click, popover), the width helper, the catalog and the registry; `cargo test` for the multi-key comparison and `group` |
| L2 | Property test (proptest / fast-check): a fixed seed plus one random seed per push, 10 × 1,000 runs nightly (TS-L2) |
| L3 | Conformance: the query-file reader in TS and Rust both read `tests/fixtures/queries-files/expected.json` (with Q2's keys added) |
| L4 | **Core.** Rust: `tegg-core` (`queries_q`, the type-file patch, the card-move write, the rename job) on a temporary copy of the fixture on APFS (`crates/tegg-core/tests/ac_views*.rs`); external writes through the watcher; a write counter on the one write function |
| L5 | **WebKit.** Playwright on WebKit with the fake core over mocked IPC (`app/webkit/views_*.ac.test.ts`). The fake core's twin `app/ui/test/fake-queries.ts` learns the Q2 keys, `group` and the card move; it records every call with its path and can hold, delay or fail writes per path, and change files with or without `vault:changed` |
| L6 | **Real app.** Appium `mac2` on the built app with `TEGG_TEST=1`, a temporary Application Support and a temporary copy of the fixture (`app/e2e/views.ac.test.ts`). Vault checks use bytes, mtime and inode. Every AC whose layer names L6 has an `app/e2e/` test in the red-test commit (D-382). Keys go only to Tegg (D-799) |
| manual | Owner design review, recorded in `qa/manual/` |

**Test clock** (L4, L5, L6 with `TEGG_TEST=1`), unless a criterion says otherwise:
- `2026-11-19T10:00:00+01:00` (a Thursday), Europe/Prague, region `cs` (week Monday–Sunday, D-329).
- Window 1,440 × 900, sidebar open (232 px), right panel closed.
- Object preview *Hover to preview*, 1,000 ms (D-1164).
- `ui-state.json` holds no `typeViews`, `queryColumnWidths` or `boardFolded` key (R190).
- `prefers-reduced-motion` off.

Criteria marked **(C)** also run with region `en-US` (collation, D-122). Each criterion names a suggested test name (`Test:`); a test may split a criterion into several tests with the same prefix.

**Fixture** (synthetic, D-50; drafted with this file, byte-exact): `tests/fixtures/vaults/views/` with `tests/fixtures/vaults/new-empty/.tegg/` copied in. Its README lists every file, the attributes of every book and the runtime variants. Ids are `01JB5V000000000000000000nn`. Short names used below:

| Short | Path | Notes |
| --- | --- | --- |
| book.yml | `.tegg/types/book.yml` | Book / Books; `author` relation to `autor`, `status` select To read / Reading / Read, `rating` select Excellent / Good / Bad, `genres` multi-select Román / Detektivka / Poezie / Eseje / Cestopis, `finished` date; line 12 `columns: [author, rating, status, modified]`, **line 13 `views: [Rozečtené, Přečtené 2026, Výborné knihy]`** |
| autor.yml | `.tegg/types/autor.yml` | Autor / Autoři; `poznámka` text; line 10 `preview: [poznámka]`; no `views`, no `columns` |
| Eva, Tomáš, Marek, Lucie, Jana | `Autoři/<name>.md` | the five authors (01…05) |
| Mapa … Zápisník | `Books/<title>.md` | 17 books (11…27); see R193 and the fixture README |
| Smazaná | `.trash/Books/Smazaná kniha.md` | Reading, in the trash (D-102) |
| Čtení | `Pages/Čtení 2026.md` | links Mapa bez severu and Noční vlak; blocks `saved: Přečtené 2026`, `saved: Rozečtené`, `saved: Knihy odkazované odsud` |
| Rozečtené | `.tegg/queries/Rozečtené.yml` | board by `status`, `lanes: vertical`, `lane_order: [Reading, To read, Read]`, two-level `sort` list, `columns: [author, rating]`; tab 1 |
| Přečtené 2026 | `.tegg/queries/Přečtené 2026.yml` | Table, three-level `sort` list, `columns: [author, rating, finished]`; tab 2; used in Čtení |
| Výborné knihy | `.tegg/queries/Výborné knihy.yml` | Table, single-mapping `sort: { by: title, order: asc }` (line 8); tab 3 |
| Podle žánru | `.tegg/queries/Podle žánru.yml` | board by `genres`, `lanes: horizontal`, comments and `x-barva`; not a tab |
| Podle autora | `.tegg/queries/Podle autora.yml` | board by `author`, **no `lanes`**; not a tab |
| Seskupeno podle data | `.tegg/queries/Seskupeno podle data.yml` | `group_by: finished` (broken, D-1770; per month since D-2679) |
| Autoři (query) | `.tegg/queries/Autoři.yml` | `types: [autor]` |
| Knihy a autoři | `.tegg/queries/Knihy a autoři.yml` | `types: [book, autor]` |
| Knihy odsud | `.tegg/queries/Knihy odkazované odsud.yml` | `linked_from: this` |
| Odložené | `.trash/.tegg/queries/Odložené.yml` | a trashed query |

**Shared definitions.** **Untouched**, **Name**, **Result**, **Usage** and **Commit** as in [queries.md](queries.md). A **view** is a saved query named in a type file's `views:` (D-1762). A **tab** is a `tab` in the type page's `tablist` `Views`. A **lane** is one group of a board: a `region` holding its cards. A **card** is one result drawn on a board; one object can be several cards (D-1769). **One minimal write** means: one call of the one write function for that file, atomic (FR-SYN-02), with the version last read as base (FR-SYN-03), changing only the lines named in the criterion plus `modified:` where R138 says so; every other byte unchanged.

---

## Existing criteria this slice changes

Not edited here. Each test changes in the commit that builds the slice, with `AC-Test-Change: slice Q2 builds views on type pages (FR-QRY-07); approved-by: owner` (AP-1518).

| Criterion | Test(s) | Change | By |
| --- | --- | --- | --- |
| types.md FR-TYP-09 AC-1 (the header count `3 objects`) | `app/webkit/type_page.ac.test.ts` `fr_typ_09_ac1_header_icon_plural_description_count_and_buttons`; `app/test/types_registry.ac.test.ts` `fr_typ_01_ac9_object_counts_use_plural_categories` only if `typePage.count` is removed or reworded | the count reads `<n> <plural>` with the plural as written (`3 Schůzky`), key `typePage.countPlural` (D-1816) | FR-QRY-07 AC-1, R193 |
| queries.md NFR-OTH-02 AC-17 (exactly R145's `query.*` keys); queries.md FR-FMT-06 AC-4 (every entry of `expected/` is a file) | `app/test/queries_catalog.ac.test.ts` `nfr_oth_02_ac17_…`; `app/test/queries_twin.ac.test.ts` `fr_fmt_06_ac4_…` | the key set is R145's plus R192's `query.editor.*` keys; the twin reads only files, not `expected/views/` (D-1824) | NFR-OTH-02 AC-21, D-1814 |
| queries.md FR-QRY-01 AC-7 (group by isn't offered; `group_by` ignored) | `app/webkit/queries_editor.ac.test.ts` `fr_qry_01_ac7_no_group_by_yet`; `crates/tegg-core/tests/ac_queries.rs` `fr_qry_01_ac7_no_group_by_yet` | superseded: `Group by` is offered with Board, and `group_by` is read | FR-QRY-01 AC-12, AC-13, FR-QRY-05 AC-10 |
| queries.md FR-QRY-05 AC-8 (View is List / Table only; `view: board` is a broken part) | `app/webkit/queries_block.ac.test.ts` `fr_qry_05_ac8_read_only_cells_two_views`; `crates/tegg-core/tests/ac_queries.rs` `fr_qry_05_ac8_read_only_cells_two_views` | the Board part is superseded (`view: board` is valid, the View control has `Board`); the read-only cells part stands (D-1775) | FR-QRY-05 AC-10 |
| queries.md FR-QRY-05 AC-6 (a header click sorts) | `app/webkit/queries_block.ac.test.ts` `fr_qry_05_ac6_header_click_sorts`; `crates/tegg-core/tests/ac_queries.rs` `fr_qry_05_ac6_header_click_sorts` | D-1766: a click makes the column the only level, ⇧-click adds a level. With AP-1500's proposal a click on the only level still flips it, so the test's steps hold as written; only its wording changes | extended: FR-QRY-01 AC-11 |
| queries.md FR-QRY-01 AC-4 (sort and limit through the editor's `Sort` row) | `app/webkit/queries_editor.ac.test.ts` `fr_qry_01_ac4_sort_and_limit`, `fr_qry_01_ac4_sort_and_limit_en_us`; `app/test/queries_model.ac.test.ts` `fr_qry_01_ac4_sort_and_limit` | with AP-1511's proposal the editor has no `Sort` row: the orders are reached through the sort popover; the result orders and the `Limit` part stand. The core test `crates/tegg-core/tests/ac_queries.rs` `fr_qry_01_ac4_sort_and_limit` is unchanged | FR-QRY-01 AC-9, AC-12 |
| queries.md R138 rows `sort`, `view`; R141 header (`No view switch and no filters`) and Table body; R142 rows `Sort and limit`, `View`; R145; contract D-1462 (a non-mapping `sort` is broken) | `tests/fixtures/queries-files/expected.json` (L3: `sort` becomes a list of levels in the expected DTO; `Fixture-Change` trailer); `app/ui/test/fake-queries.ts` (twin) | D-1768 amends D-1462: a list is valid; R185 adds the keys; the block header gains the sort button (board G) | R185, R188, FR-QRY-01 AC-10 |
| types.md FR-TYP-09 AC-8 (`Filter`, `Group`, `Add view` aria-disabled `Coming in v1.0`; the only tab is `All Schůzky`) | `app/webkit/type_page.ac.test.ts` `fr_typ_09_ac8_later_controls_are_disabled_and_cells_not_editable` | tabs come from `views:`; `Add view` is built; `Filter` and `Group` leave the page (AP-1517). Links column and read-only cells stand | FR-QRY-07 AC-1, AC-2, AC-17 |
| types.md FR-TYP-01 AC-8 (Type settings › Views: `All Nápady` marked Default, `Add view` and `Edit` disabled) | `app/webkit/type_settings.ac.test.ts` `fr_typ_01_ac8_templates_and_views_sections` | the Views section goes (AP-1517); the Templates part stands | FR-QRY-07 AC-17 |
| types.md FR-TYP-01 AC-9 (Type settings' section list includes `Views`) | `app/webkit/type_settings.ac.test.ts` `fr_typ_01_ac9_sections_contrast_and_palette_commands` | the Views section is gone from the list (D-1801, D-1826); the contrast and palette parts stand | FR-QRY-07 AC-17 |
| app-shell R3 rows `Filter`, `Group`, `Add view` (type page) and `Add view`, `Edit` (type settings, Views) | `app/test/shell-tables.ts` (R3 table); `app/test/types_registry.ac.test.ts` `fr_typ_01_ac9_r3_controls_added_in_3d`; `app/webkit/layout.ac.test.ts` `fr_ux_02_ac17_type_page_lists_sorted_rows_and_opens_them` (its R3 loop) and `fr_ux_02_ac12_disabled_controls_are_inert_and_explained` (iterates R3) | the five rows are removed from R3 (AP-1517) | FR-QRY-07 AC-17 |
| type-columns.md AP-1145 → D-1245 ("the table scrolls inside the page column, max 960 px") and FR-TYP-09 AC-29 | `app/webkit/type_columns.ac.test.ts` `fr_typ_09_ac29_many_columns_scroll_with_a_sticky_title`, `fr_typ_09_ac29_title_stays_opaque_in_dark_and_fills_with_few_columns`, `fr_typ_09_ac29_thirty_columns_scroll_with_a_sticky_title` | D-1772 makes the type page wide. The tests measure against the table's scroll container, not the page column, and 13 × 160 px still overflows the wider container at 1,280 × 800 (1,048 − 80 = 968 px), so they are expected to pass unchanged; the AP-1145 sentence about 960 px is superseded | FR-TYP-09 AC-35 |
| types.md FR-TYP-09 AC-11 and its e2e twin (type pages write nothing) | `app/webkit/type_page.ac.test.ts` `fr_typ_09_ac11_type_pages_write_nothing`; `app/e2e/ms3_types.ac.test.ts` `fr_typ_09_ac11_type_pages_write_nothing_on_the_real_core` | stands for viewing (also on view tabs); a view tab's sort, lanes and drags write by design (FR-SYN-06 AC-48). The tests open only `All <plural>`, so no change is expected; listed for the reviewer | FR-SYN-06 AC-48 |
| queries.md FR-QRY-06 AC-6 (rename patches usages and pins) | `crates/tegg-core/tests/ac_queries.rs`, `app/webkit/queries_*.ac.test.ts` `fr_qry_06_ac6_rename_patches_usages_and_pins` | extended: the job also patches `views:` lines of type files (D-1762). The slice Q fixture has no `views:`, so the test is unchanged | FR-QRY-07 AC-8, FR-LNK-03 AC-24 |
| queries.md R143 query page body ("exactly as a block shows them") | — | a board query's page shows the board (D-1773); no test changes | FR-QRY-05 AC-21 |
| slice Q tests that build a query definition or a type definition (type-only, D-1812, D-1813) | `crates/tegg-core/tests/ac_queries.rs`, `crates/tegg-core/tests/ac_queries_props.rs`, `crates/tegg-core/tests/queries_setup/mod.rs`, `crates/tegg-schema/tests/ac_schema.rs` (`TypeFile` gains `views`), `crates/tegg-jobs/tests/ac_queries_jobs.rs`, `app/test/queries_model.ac.test.ts`, `app/test/queries_props.ac.test.ts`, `app/webkit/queries_block.ac.test.ts`, `app/webkit/queries_live.ac.test.ts` (and the twin's `app/test/fake_queries.contract.test.ts`) | type-only: `sort` is a list of levels, and the definition gains `group_by`, `lanes`, `lane_order` (struct literals and `sort: { by, order }` objects); no behaviour changes. Same trailer as D-1802 | contract v1-views §1.1, §2 |

No other existing AC test is expected to change: `page_width.ac.test.ts` (no Page width group on `type/page`) and `layout.ac.test.ts` `fr_ux_01_ac1_note_column_max_760_and_centred` (notes stay centred, D-1772) hold.

---

## Reference tables

### R184. `views:` in the type file (FR-QRY-07, AR-07; D-1762; AP-1498)

```yaml
preview: [author, status]
columns: [author, rating, status, modified]
views: [Rozečtené, Přečtené 2026, Výborné knihy]
```

| Rule | |
| --- | --- |
| Meaning | the view tabs after `All <plural>`, in order. A missing key means only `All <plural>` |
| Names | resolve as `saved:` does (D-1434, D-1475): NFC, case-insensitive name match; written NFC, in the D-230 style (plain when YAML reads the name back unchanged, else double-quoted, e.g. `"Čtu, až bude čas"`) |
| Place (AP-1498) | TOP order `… preview, hidden, columns, views, embed, template, attributes` (D-1812); a missing key is inserted at that place on the first tab change |
| Shape (AP-1498) | a flow list; a hand-written block list is read and replaced by one flow line on the next change; once written the key stays (`views: []` after the last removal); never written in new, starter or built-in type files |
| Odd values (AP-1498) | a repeated name (also in another case or NFD) shows one tab, at its first place, and `Remove` removes every copy; a name that resolves to no query shows a tab in R141's not-found state; a value that isn't a list leaves only `All <plural>`, `Add view` aria-disabled with the reason `The views setting in .tegg/types/<key>.yml can't be read. Fix it in the file to change views.`, and no write until the file is fixed |
| Version (AR-07) | an optional key of version 1; `CURRENT_VERSION` stays 1 (as `columns`, AP-1149) |
| Writes | one minimal atomic write of that line per tab change (add, drag, remove), refused on an external change; the rename job patches it (D-1434) |

### R185. Query-file keys added by Q2 (R138 additions; D-1768…D-1770; AP-1499, AP-1508)

| Key | Rule |
| --- | --- |
| `view` | `list`, `table` or `board`; any other value is a broken part (default `list`) |
| `group_by` | an attribute key of the query's single type whose kind is Select, multi-select, relation, or `tags` (D-1770). Any other key or kind is broken: the view is drawn as a List with `The setting group_by can't be read, so its default is used.` (D-1442). Read only with `view: board`; kept and ignored with `list` or `table` |
| `lanes` | `vertical` or `horizontal`; missing = `vertical`; any other value is broken (default `vertical`) |
| `lane_order` | a list of lane values (option labels, tag keys, or relation link text `"[[…]]"`, AP-1508); lanes not listed follow in the default order of R187; a listed value with no lane is kept in the file and ignored; not a list → broken (default order) |
| `sort` | a list of `{ by, order }` mappings, one per level, or R138's single mapping (one level). A missing `order` is `asc` (D-1462). A level whose `by` is not `title`, `created`, `modified` or an attribute, or an item that isn't a mapping, makes the whole `sort` broken (default `{ by: modified, order: desc }`) and the file isn't rewritten. A key used twice counts at its first level. Ties after the last level: title (D-122), then path |
| `columns` on a board | the `On cards` attributes, in order (board C); keys as R130 |
| `limit` on a board | not applied: every lane holds all its cards (plan §3); kept in the file |
| `version` | stays 1 (D-1768). An older Tegg reads a list `sort` as broken and keeps the file (D-1442) |

**Write style** (D-1436, D-1457, AP-1499). A commit replaces only the lines of the top-level keys whose value changed.
- `sort` with **one** level is written as R138's single mapping `sort: { by: title, order: asc }`; with **two or more** as a block list of flow mappings, one per line (board F):
  ```yaml
  sort:
    - { by: finished, order: desc }
    - { by: rating, order: asc }
  ```
- A trailing comment on a single-line `sort:` that becomes a list stays on the `sort:` line (`sort:   # jedna úroveň`); a list that becomes one level keeps the comment of its `sort:` line (AP-1499).
- `lanes`, `group_by`, `view` are plain scalars; `lane_order` and `columns` flow lists (D-230 quoting).
- A missing changed key is inserted at its place in the create order (D-1457), which becomes `… sort, limit, view, group_by, lanes, lane_order, columns, created, modified` (AP-1499).
- `Reset lane order` removes the `lane_order` line (or block) (AP-1508).
- Each change sets `modified:` (R138) and is one write, refused on an external change (FR-SYN-03).

**Create** (`New view`, AP-1497, AP-1499): R138's create order with the new keys. A Board view writes `group_by` (the first Select attribute in schema order, else the first multi-select, else `tags`), `lanes: vertical` and no `lane_order`; its `columns` are the type's `preview` keys without the grouping key. Table and List views write no board keys; their `columns` are the R130 effective columns of the type.

### R186. The type page with views (FR-QRY-07, FR-TYP-09; boards A, B, E, `ViewsApp`; D-1762…D-1765, D-1772)

| Part | Role / element | Rules |
| --- | --- | --- |
| Tabs | `tablist` `Views` below the header, underline tabs (board A) | `All <plural>` first (table icon), then one `tab` per `views:` name (icon by its view: table, list, board), then the `button` `Add view` (`+`, `aria-haspopup="menu"`). The selected tab has `aria-selected="true"` and, for a view, a chevron; ←/→ move between tabs and select them, as the `Task views` tablist (D-517) |
| `All <plural>` | tab 0 | the type page of FR-TYP-09 and type-columns.md unchanged: its table, `Filter <plural>…`, `Columns` (writes the type file's `columns`, D-1240), its machine-local sort (`typeSort`) and widths (`typeColumnWidths`, D-1241). No menu, can't be dragged, nothing can be dropped before it, can't be removed (D-1762) |
| A view tab | a saved query | its results as its view draws them (Table, List, Board), with the type fixed to the page's type (board A). No filter summary. Toolbar: `Filter <plural>…` and `Filter by tag` (narrow the shown results; not saved; each tab keeps its own text while the page is open, D-1796), the sort button (R188), `Columns` (Table: writes the query's `columns`, board A) or the `Lanes` radiogroup (Board, R187), and `View actions` (`⋯`, AP-1512) |
| `Add view` menu (board B) | `menu` `Add view` | group `New view`: `Table`, `List`, `Board` (with the hint `by <attribute>`, AP-1499); separator; group `Show a saved query`: queries not already tabs on this page (board B), enabled ones first by title (D-122), then greyed ones (`aria-disabled`) by title with their reason (D-1763, AP-1515). Offered: `types` exactly `[<this type>]` and no `this` in any filter |
| View menu (board E) | `menu` `View actions`, from a click on the selected tab's chevron, a right-click on any view tab, ⇧F10 on a focused view tab (AP-1512) | `Edit view`, `Rename…`, `Duplicate`, `Open as query` (hint `Queries ›`; opens `query/<name>`), separator, `Remove from <plural> page` (description `Keeps the query in Queries`), `Move to trash` |
| States of a view tab | | ok; trashed: R141's `The query “<name>” is in the trash.` with `Restore` (board E); not found: R141's not-found text with `Remove from <plural> page` (AP-1498); unreadable: R141's unreadable state; read-only (`version` > 1): results, every write control `aria-disabled` with `Made by a newer version of Tegg. Read-only.`; types changed (D-1763): results of the query as written below `This view shows <types>, not only <Type>. Edit view to fix it.` (AP-1515) |
| Width (D-1772) | | the type page, its tabs, the Queries page and `query/<name>` fill the centre pane: no max width, 40 px side padding (board `ViewsApp`). Notes keep their centred column |
| Route (AP-1506) | | the route stays `type/<key>` on every tab; switching tabs adds no history entry; the opened tab is the remembered one (R190) |

### R187. The board (FR-QRY-05; boards D1, D2; D-1769, D-1770, D-1773; AP-1507…AP-1510)

| Part | Rules |
| --- | --- |
| Lanes (AP-1507) | Select and multi-select: one lane per option in the type file's order, empty ones included, then one lane per value that isn't an option (by collation, D-477), then `No <attribute>`. Tags: one lane per tag key among the results (spelling as D-185), by collation, then `No Tags`. Relation: one lane per linked object among the results, by title collation; an unresolved link is its own lane with its text; then `No <attribute>`. `lane_order` moves the listed lanes first, in its order (R185). `No <attribute>` is always last, shown only when it holds a card, never dragged |
| Excluded lane (AP-1507) | an option lane that a top-level filter on the grouping attribute (under `match: all`: `is`, `is_not`, `is_any_of`, `has_any_of`, `has_all_of`, `has_none_of`, `is_empty`) can never match. Drawn hatched (`--hover` stripes), count `0`, the text `Not in this view` (vertical) or `Not in this view: its filter shows only <values>.` (horizontal), no `+`. It is a drop target (board D1, AP-1510). Unknown-value and `No <attribute>` lanes that a filter excludes are not drawn |
| Lane header | the lane name (in the option's colour for Select options, `--muted` otherwise) as `h2`, the count of its cards; a grip `Drag to move the column` / `Drag to move the row` on hover and focus (not on `No <attribute>`); in horizontal rows a chevron `button` `Collapse <lane>` / `Expand <lane>` |
| Vertical | columns of 236 px in a row that scrolls sideways (trackpad, ⇧-wheel, the scrollbar) when they don't fit; the main pane is the only vertical scroller (as FR-TSK-05 AC-15) |
| Horizontal | one section per lane, cards in a grid that wraps (`repeat(auto-fill, minmax(210px, 1fr))`), the dashed tile `New <Type>` last; a folded row keeps only its header and count and is still a drop target; ⌥-click on a chevron folds or unfolds every row; folds are machine-local per view (R190) |
| Card (AP-1509) | the universal card (CardAnatomy, as the Tasks card R43 without the checkbox): `article` labelled `<Type>: <title>`; the title link; `More actions for "<title>"`; the tags (`#…`, grey); the body's first two lines; one pill per `On cards` attribute that isn't a relation (an empty value: the pill `No <attribute>` in `--faint`); relation values as link chips in the footer. The grouping attribute isn't on the card, except a multi-value one when the card has another value: then all its values show (D-1769) |
| Order inside a lane | the view's sort (R188), then title, then path. No manual order is stored |
| Card drag (AP-1509, AP-1510) | onto another lane: Select / single relation: sets the value; multi-select / multiple relation / tags: removes the source lane's value and appends the target's unless present (the D-478 rule of FR-TSK-05 AC-4, generalised, plan §3); Alt-drag only adds (D-1769). From `No <attribute>`: adds the value. Onto `No <attribute>` or an unknown-value lane: not a drop target. One minimal write of that object (the attribute's line or lines and `modified:`), refused on an external change. An inline `#tag` in the body is never changed (FR-TSK-05 AC-6) |
| `+` / dashed tile (FR-QRY-08) | `button` `New <Type> in <lane>`: the `+` at the end of a vertical lane, the dashed tile of a horizontal row; not on `No <attribute>` or an excluded lane. Opens `new/<type>` (D-520) pre-filled with the lane's value and the view's other top-level `is` filters on Select attributes (D-1439, D-1490) |
| Paging | none: no `Show more`, `limit` not applied (plan §3, board D2) |
| In a note (D-1773) | the same board, as wide as the note column, scrolling sideways inside the block; drags, `+`, folds and lane drags work and write as on the page |

### R188. Sort (FR-QRY-01, FR-QRY-05; boards A, G; D-1766, D-1768; AP-1500…AP-1502)

| Part | Rules |
| --- | --- |
| Sort button | on a view tab's toolbar and in a query block's header (board G): reads the first level's column and arrow, and `+<n>` for the other levels (`Finished ↓` `+2`); in a block it is an icon with the number of levels; `aria-haspopup="dialog"` |
| Popover | `dialog` `Sort`: one row per level (`Sort by` on the first, `then by` on the others), each with a grip `Drag to change the order`, a column `combobox` (Title, Created, Modified, then the type's attributes in schema order; a key already used at another level isn't offered), an order `combobox` with the kind's labels (AP-1502) and `Remove`; then `+ Add sort` and `Clear`. Each change (add, remove, reorder, change a column or order, Clear) writes `sort:` once (board A, D-1444) |
| Header click (AP-1500) | on a column not in the sort: it becomes the only level, ascending; on the only level: its order flips; on one level of several: it becomes the only level with its order. ⏎ / Space on a focused header do the same |
| ⇧-click (AP-1500) | on a column not in the sort: appended as the last level, ascending; on a level: its order flips, its place stays |
| Markers (AP-1500, AP-1501) | each sorted column's header shows `↑` (asc) or `↓` (desc); with two or more levels also the level's number in superscript (`Finished ↓¹`, `Rating ↑²`, `Title ↑³`). `aria-sort` is set on the first level's header only; the others have the description `Sort level <n>, <ascending/descending>` |
| Where | view tabs with Table, List or Board, `query/<name>`, and query blocks (board G). Not on `All <plural>`, which keeps its single machine-local sort (FR-TYP-09 AC-3, D-1767) |
| Writes | R185's write style; a sort equal to the one on disk writes nothing |

### R189. The editor (R142 changes; board C; AP-1511)

| Part | Rules |
| --- | --- |
| Opened from a tab (`Edit view`) | `dialog` `Edit query` as R142 with the title `<view name>`; `Show` shows the type chip with no `Remove` and no `Type` button, and the hint `fixed: a view of the <plural> page` |
| Opened from a block or `query/<name>` | `Show` is editable as R142; a view whose types change stays a tab with the D-1763 notice |
| View | segmented `Table`, `List`, `Board` |
| Group by (Board only) | `combobox` `Group by` listing the type's Select, multi-select and relation attributes in schema order, then `Tags`; hint `one lane per option` (board C) |
| Lanes (Board only) | segmented `Vertical`, `Horizontal` |
| On cards (Board only) | the chosen columns (`Author, Rating`) and `Change…`, which opens the Columns menu of R130 (writes `columns`) |
| Sort | no Sort row (board C); sorting is on the view (R188). With AP-1511's proposal also not in the editor opened from a block or `query/<name>` |
| Limit | hidden while View is Board |
| Usage notice | `Used on the <plural> page and <n> notes. Changes apply everywhere.` (plural forms) when the query is a tab and has ≥ 1 note usage; R142's notice otherwise (D-1446) |
| Commit | as R142: once on close; a commit that changes only the board keys writes only those lines |

### R190. Machine-local state (FR-STO-07; D-1765, D-1767; AP-1513)

In `ui-state.json` in Application Support, never in the vault:

| Key (proposal) | Holds |
| --- | --- |
| `typeViews.lastTab[<typeKey>]` | the name of the last tab used on that type page, or `null` for `All <plural>` (D-1765) |
| `queryColumnWidths[<query name>][<columnKey>]` | widths in px set on a view's table or a block's table of that query, shared by both (D-1767); R130's numbers and limits |
| `boardFolded[<query name>]` | the folded rows of a horizontal board (board D2) |

`typeColumnWidths` and `typeSort` stay the `All <plural>` tab's (D-1241). The rename job moves a query's keys to the new name (AP-1513); keys of a name that no longer exists are ignored.

### R191. Commands (FR-UX-03; D-1771; added to app-shell R4)

No new shortcut (D-1771). Every command is in the palette with `needsVault: true`:

| Id (proposal) | Title | Listed on | Does |
| --- | --- | --- | --- |
| `views.new` | `New view…` | `type/<key>` with tabs (R186, AP-1503) | opens the `Add view` menu at the `+` |
| `views.edit` | `Edit view` | a view tab | opens R189 |
| `views.next` / `views.previous` | `Next view` / `Previous view` | `type/<key>` with tabs | selects the next / previous tab; at the last / first tab nothing happens (AP-1505) |
| `views.moveLeft` / `views.moveRight` | `Move view left` / `Move view right` | a view tab selected (AP-1505) | moves it one place, one `views:` write; never before `All <plural>` |
| `board.switchLanes` | `Switch lanes` | a board tab, a board `query/<name>`, a selected board block | flips `lanes`, one write |
| `sort.addLevel` | `Add sort level` | a view tab, `query/<name>`, a selected query block | opens the `Sort` popover with a new level focused |
| `board.resetLaneOrder` | `Reset lane order` | a board with `lane_order` | removes `lane_order` (R185) |
| `board.cardNext` / `board.cardPrevious` | `Move card to next lane` / `Move card to previous lane` | a card focused | as a drag to the neighbouring drop-target lane (skipping `No <attribute>` and unknown-value lanes; an excluded lane is a target, AP-1510); at the end nothing happens |
| `board.laneLeft` / `board.laneRight` | `Move lane left` / `Move lane right` (vertical), `Move lane up` / `Move lane down` (horizontal) | a lane header or a card of it focused | as a lane drag, one `lane_order` write |

Arrow keys and ⏎ still move the focus and open cards (D-1771): ↑/↓ inside a vertical lane and ←/→ to the nearest card of the neighbouring lane; in horizontal rows ←/→ inside a row and ↑/↓ to the neighbouring row (AP-1505); ⏎ opens the focused card.

### R192. Strings (catalog keys, English text; AP-1515)

`views.all` `All {plural}` (as today's `All Schůzky`; the key `typePage.allView` is renamed to it, D-1812) · `views.add` `Add view` · `views.addMenu` `Add view` · `views.newGroup` `New view` · `views.kind.table` `Table` · `views.kind.list` `List` · `views.kind.board` `Board` · `views.kind.boardBy` `by {attribute}` · `views.savedGroup` `Show a saved query` · `views.reason.needsNote` `Needs the note it is used on` · `views.reason.otherType` `Shows {type}, not {thisType}` · `views.reason.severalTypes` `Shows several types, not only {thisType}` · `views.reason.allTypes` `Shows all types, not only {thisType}` · `views.reason.unreadable` `Can't be read` · `views.newName` `New view` · `views.menu` `View actions` · `views.edit` `Edit view` · `views.rename` `Rename…` · `views.duplicate` `Duplicate` · `views.openAsQuery` `Open as query` · `views.openAsQueryHint` `Queries ›` · `views.remove` `Remove from {plural} page` · `views.removeHint` `Keeps the query in Queries` · `views.trash` `Move to trash` · `views.brokenTypes` `This view shows {types}, not only {thisType}. Edit view to fix it.` · `views.unreadableSetting` `The views setting in {file} can't be read. Fix it in the file to change views.` · `views.pageMark` `{plural} page` · `views.addFailed` `The view was saved as a query but couldn't be added to the {plural} page.` · `views.changedOutside` `"{plural}" changed outside Tegg. The views weren't changed.` · `views.moved` `Moved view {name}` · `views.brokenAllTypes` `This view shows all types, not only {thisType}. Edit view to fix it.` · `typePage.countPlural` `{count} {plural}` (the type page's header count with the plural as written, `17 Books`, D-1816) · `query.editor.usedOnPage` `Used on the {plural} page and {count} notes. Changes apply everywhere.` (plural) · `query.editor.showFixed` `fixed: a view of the {plural} page` · `query.editor.board` `Board` · `query.editor.groupBy` `Group by` · `query.editor.groupByHint` `one lane per option` · `query.editor.lanes` `Lanes` · `query.editor.onCards` `On cards` · `query.editor.onCardsChange` `Change…` · `board.lanes` `Lanes` · `board.vertical` `Vertical` · `board.horizontal` `Horizontal` · `board.verticalTitle` `Vertical lanes` · `board.horizontalTitle` `Horizontal lanes` · `board.none` `No {attribute}` · `board.excluded` `Not in this view` · `board.excludedLong` `Not in this view: its filter shows only {values}.` · `board.dragColumn` `Drag to move the column` · `board.dragRow` `Drag to move the row` · `board.collapse` `Collapse {lane}` · `board.expand` `Expand {lane}` · `board.newIn` `New {type} in {lane}` · `board.newTile` `New {type}` · `board.dropSet` `Drop to set {attribute}: {lane}` · `board.dropAdd` `Drop to add {lane}` · `board.moved` `Moved "{title}" to {lane}` · `board.added` `Added "{title}" to {lane}` · `board.leftView` `Moved "{title}" to {lane}. It no longer shows in this view.` · `board.inlineKept` `#{tag} is in the text of "{title}" and stays.` · `board.card` `{type}: {title}` · `board.changedOutside` `"{title}" changed outside Tegg. Your change wasn't saved.` · `board.laneMoved` `Moved lane {lane}` · `board.laneCount` `{count} cards` (plural) · `board.cardMenu.moveTo` `Move to` · `board.cardMenu.alsoAdd` `Also add to` · `board.resetOrder` `Reset lane order` · `sort.button` `Sort` · `sort.dialog` `Sort` · `sort.by` `Sort by` · `sort.then` `then by` · `sort.add` `+ Add sort` · `sort.clear` `Clear` · `sort.remove` `Remove` · `sort.drag` `Drag to change the order` · `sort.orderLabel` `Order` · `sort.more` `+{count}` · `sort.level` `Sort level {n}, {order}` · `sort.ascending` `ascending` · `sort.descending` `descending` · `sort.order.textAsc` `A → Z` · `sort.order.textDesc` `Z → A` · `sort.order.dateAsc` `Oldest first` · `sort.order.dateDesc` `Newest first` · `sort.order.numberAsc` `Smallest first` · `sort.order.numberDesc` `Largest first` · `sort.order.optionFirst` `{option} first` · `sort.order.checkAsc` `Unchecked first` · `sort.order.checkDesc` `Checked first` · commands `cmd.newView` `New view…` · `cmd.editView` `Edit view` · `cmd.nextView` `Next view` · `cmd.previousView` `Previous view` · `cmd.moveViewLeft` `Move view left` · `cmd.moveViewRight` `Move view right` · `cmd.switchLanes` `Switch lanes` · `cmd.addSortLevel` `Add sort level` · `cmd.resetLaneOrder` `Reset lane order` · `cmd.cardNext` `Move card to next lane` · `cmd.cardPrevious` `Move card to previous lane` · `cmd.laneLeft` `Move lane left` · `cmd.laneRight` `Move lane right` · `cmd.laneUp` `Move lane up` · `cmd.laneDown` `Move lane down` · removed: the R3 labels of AP-1517 and `typePage.allView` (renamed to `views.all`). Reused existing keys, not part of this list (D-1812): `typePage.views` (the tablist name `Views`), `typePage.filter`, `typePage.columns`, `typePage.resize`, `typePage.resetWidths`, `tasks.tagFilter` (`Filter by tag`), `task.more` (`More actions for "{title}"`), `pinned.open` (`Open`), the `query.block.*` state texts, `queries.renameDialog`, `query.newQuery.taken`, `query.rename.notReady`, `query.saveFailed`, `attr.tags`. Query names, type names and plurals, attribute names, option labels, tag keys and object titles are user content.

### R193. Expected results on the fixture (T2; test clock, `cs`)

| Where | Expected |
| --- | --- |
| `type/book` tabs | `All Books`, `Rozečtené` (board icon), `Přečtené 2026` (table icon), `Výborné knihy` (table icon), then `Add view`. Header `Books`, `Knihy, které jsem četl, čtu nebo chci číst.`, `17 Books` on every tab (`typePage.countPlural`, the plural as written, D-1816) |
| `All Books` | 17 rows; headers `Title`, `Author`, `Rating`, `Status`, `Modified ↓`; rows Noční vlak, Účetní ze Žižkova, Dům u řeky, Světla přístavu, Zápisník z Tater, Kniha o horách, Ostrov bez jména, Mapa bez severu, Písně z dálky, Sto zimních dní, Čarovná mapa, Cizí přístavy, Šest cest k moři, Kniha o čaji, Tiché město, Zahrada v dešti, Čtvrtá zima (Smazaná never) |
| `Rozečtené` (vertical) | lanes `Reading` 3: Noční vlak, Účetní ze Žižkova, Světla přístavu; `To read` 2: Dům u řeky, Kniha o horách; `Read` 0, hatched, `Not in this view`. No `No Status` lane (Písně z dálky is excluded by `is_any_of`) and no `Rozečteno` lane (Zápisník z Tater, excluded); Ostrov bez jména excluded by `has_none_of [odloženo]`. Pills: Rating (`Good`, `No Rating`, `Bad`; `No Rating`, `No Rating` in To read); footer chips: the author. No Status pill |
| `Přečtené 2026` | 8 rows: Mapa bez severu, Sto zimních dní, Cizí přístavy, Čarovná mapa, Šest cest k moři, Kniha o čaji, Tiché město, Zahrada v dešti. **(C)** `en-US`: Čarovná mapa before Cizí přístavy. Headers `Title ↑³`, `Author`, `Rating ↑²`, `Finished ↓¹`; sort button `Finished ↓` `+2`. Čtvrtá zima (2025) is out |
| `Výborné knihy` | Cizí přístavy, Čarovná mapa, Mapa bez severu (**(C)** `en-US`: Čarovná mapa, Cizí přístavy, Mapa bez severu); headers `Title ↑`, `Author`, `Status`, `Finished`; sort button `Title ↑` |
| `Podle žánru` (horizontal) | `Román` 6: Čarovná mapa, Dům u řeky, Mapa bez severu, Noční vlak, Sto zimních dní, Účetní ze Žižkova; `Detektivka` 3: Čtvrtá zima, Tiché město, Účetní ze Žižkova; `Poezie` 2: Písně z dálky, Zahrada v dešti; `Eseje` 3: Kniha o čaji, Sto zimních dní, Světla přístavu; `Cestopis` 5: Cizí přístavy, Čarovná mapa, Kniha o horách, Šest cest k moři, Zápisník z Tater; `No Genres` 1: Ostrov bez jména. 20 cards for 17 books. Sto zimních dní shows `Román`, `Eseje` in both its lanes; Mapa bez severu shows no genre pill |
| `Podle autora` (vertical, no `lanes` key) | `Eva Lindová` 4: Cizí přístavy, Mapa bez severu, Písně z dálky, Světla přístavu; `Jana Brázdová` 3: Šest cest k moři, Účetní ze Žižkova, Zápisník z Tater; `Lucie Horká` 3: Čarovná mapa, Dům u řeky, Zahrada v dešti; `Marek Sova` 3: Čtvrtá zima, Kniha o čaji, Kniha o horách; `Tomáš Rybář` 3: Noční vlak, Sto zimních dní, Tiché město; `No Author` 1: Ostrov bez jména. Pills Rating and Genres; no author chip |
| `Seskupeno podle data` | a List of the 17 books by title: Cizí přístavy, Čarovná mapa, Čtvrtá zima, Dům u řeky, Kniha o čaji, Kniha o horách, Mapa bez severu, Noční vlak, Ostrov bez jména, Písně z dálky, Sto zimních dní, Světla přístavu, Šest cest k moři, Tiché město, Účetní ze Žižkova, Zahrada v dešti, Zápisník z Tater, below `The setting group_by can't be read, so its default is used.` |
| Runtime `Podle štítku` (`group_by: tags`) | `doporučené` 2: Dům u řeky, Mapa bez severu; `odloženo` 1: Ostrov bez jména; `večerní` 1: Světla přístavu (inline tag); `No Tags` 13 |
| Čtení | block 1: `Přečtené 2026` table as above; block 2: the `Rozečtené` board; block 3: Mapa bez severu, Noční vlak |
| `Add view` › `Show a saved query` on `type/book` | enabled: `Podle autora`, `Podle žánru`, `Seskupeno podle data`; greyed: `Autoři` (`Shows Autor, not Book`), `Knihy a autoři` (`Shows several types, not only Book`), `Knihy odkazované odsud` (`Needs the note it is used on`) |
| `queries` | 9 rows; `Rozečtené`, `Přečtené 2026`, `Výborné knihy` with the mark `Books page` |

---

### FR-QRY-07 Views per type (D-1762…D-1765)

- **AC-1** **Tabs come from `views:` (R184, R186; board A; T2).** On `type/book` the `tablist` `Views` holds exactly the tabs of R193 in that order, `All Books` selected on the first open, then `Add view`. On `type/autor` (no `views`) it holds only `All Autoři` and `Add view`. The tab icons follow each query's `view` (board, table, table). Opening the page calls the types store, `queries_list` and one `query_run` for the selected tab, and writes nothing (D-1812). *(L5; L1 for the model)* Test: `fr_qry_07_ac1_tabs_come_from_views`
- **AC-2** **`All <plural>` is today's type page (D-1762).** On `All Books` the page is FR-TYP-09 and type-columns.md unchanged: the R193 table, `Filter Books…`, `Columns` (writing `book.yml`'s `columns` line, D-1240), the header click sorting by one column machine-locally (`typeSort`, no vault write, FR-TYP-09 AC-3), its own widths (`typeColumnWidths`). Its tab has no chevron; a right-click and ⇧F10 on it open no menu; dragging it does nothing and nothing can be dropped before it; `Remove` isn't offered for it anywhere. The tests of types.md FR-TYP-09 AC-1…AC-5, AC-9, AC-10 and type-columns.md AC-18…AC-34 pass on it. *(L5)* Test: `fr_qry_07_ac2_all_tab_is_the_type_page`
- **AC-3** **A view tab shows its query (R186; board A; T2).** Selecting `Přečtené 2026` shows its R193 table and the toolbar `Filter Books…`, `Filter by tag`, the sort button `Finished ↓` `+2`, `Columns`, `View actions`; no filter summary. Selecting `Rozečtené` shows its R193 board and the toolbar `Filter Books…`, `Filter by tag`, the `radiogroup` `Lanes` (`Vertical` checked), the sort button, `View actions`; no `Columns`. Typing `mapa` in `Filter Books…` on `Přečtené 2026` leaves Mapa bez severu and Čarovná mapa (folded, D-109), writes nothing; switching to `Rozečtené` and back shows `mapa` again in `Filter Books…`, while leaving the page or a restart clears it (D-1796). `Columns` on `Přečtené 2026` lists R130's choices for Book; checking `Genres` writes `columns: [author, rating, finished, genres]` to `Přečtené 2026.yml` once (only that line and `modified:`) and leaves `book.yml` untouched. Each tab runs one `query_run` per open. *(L5; L4 for the bytes)* Test: `fr_qry_07_ac3_a_view_tab_shows_its_query`
- **AC-4** **New view (board B; AP-1497, AP-1499; T1).** On `type/autor`, `Add view` › `Table` shows a tab `New view` with the editor of R189 open (title `New view` selected) and writes nothing. (a) Esc right away, or leaving the page, removes the tab and writes nothing. (b) `Done` (with or without a change) creates `.tegg/queries/New view.yml` exclusively, with exactly:
  ```yaml
  # Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › New view.
  version: 1
  title: New view
  types: [autor]
  match: all
  filters: []
  sort: { by: modified, order: desc }
  limit: 50
  view: table
  columns: [poznámka, modified]
  created: 2026-11-19T10:00:00+01:00
  modified: 2026-11-19T10:00:00+01:00
  ```
  then writes `autor.yml` once, inserting the single line `views: [New view]` after line 10 (`preview: [poznámka]`), every other byte unchanged; the tab stays selected. (c) On `type/book`, `Add view` › `Board` (hint `by Status`) and `Done` creates `New view.yml` with `types: [book]`, `view: board`, `group_by: status`, `lanes: vertical`, `columns: [author]` in R185's create order, and writes `views: [Rozečtené, Přečtené 2026, Výborné knihy, New view]`. A second `New view` is `New view (2)` (D-1477). (d) If the type-file write is refused (`Conflict`), the query file stays, the tab isn't added and the alert says `The view was saved as a query but couldn't be added to the Books page.` (AP-1497); the same alert follows a refused write after `Duplicate` (a query create). Every other refused tab change shows `"Books" changed outside Tegg. The views weren't changed.` (FR-SYN-03 AC-30, D-1812). *(L5; L4 for the bytes)* Test: `fr_qry_07_ac4_new_view_creates_a_query_and_a_tab`
- **AC-5** **Show a saved query (D-1763; board B; T2).** On `type/book`, `Add view` lists under `Show a saved query` exactly R193's row, enabled ones first; a greyed item is `aria-disabled` with its reason as its description, and activating it writes nothing. Choosing `Podle žánru` writes `views: [Rozečtené, Přečtené 2026, Výborné knihy, Podle žánru]` (only line 13), adds and selects the tab, and shows the R193 board; the query file is untouched (nothing is copied, board B). It is then no longer listed. On `type/autor` the enabled item is `Autoři`; every Book query is greyed `Shows Book, not Autor`, `Knihy odkazované odsud` included (the type reason comes first, AP-1515). A runtime `version: 2` query of Book is offered (it opens read-only, R186); an unreadable query file is greyed `Can't be read`. *(L5; L4 for the bytes)* Test: `fr_qry_07_ac5_show_a_saved_query`
- **AC-6** **Reorder tabs by drag (board E; T1).** Dragging `Výborné knihy` before `Rozečtené` shows the tabs `All Books`, `Výborné knihy`, `Rozečtené`, `Přečtené 2026` and writes `book.yml` once, line 13 only: `views: [Výborné knihy, Rozečtené, Přečtené 2026]`. A drop at its own place, a press without moving more than 4 px (a click), or Esc during the drag writes nothing. A drop before `All Books` lands after it. With the palette, `Move view right` on the selected `Rozečtené` writes `views: [Přečtené 2026, Rozečtené, Výborné knihy]`; `Move view left` on the first view tab writes nothing (AP-1505). *(L5; L4 for the bytes; L6 once for a real drag)* Test: `fr_qry_07_ac6_reorder_tabs_writes_views_once`
- **AC-7** **The view's menu (R186; board E).** A click on the selected tab's chevron, a right-click on any view tab, and ⇧F10 on a focused view tab open the `menu` `View actions` with `Edit view`, `Rename…`, `Duplicate`, `Open as query` (`Queries ›`), a separator, `Remove from Books page` (`Keeps the query in Queries`), `Move to trash`. ↑/↓, ⏎ and Esc work; Esc returns the focus to the tab. `Edit view` opens R189; `Open as query` opens `query/Přečtené 2026` with one history entry. The toolbar's `View actions` (`⋯`) opens the same menu plus `Reset lane order` on a board with `lane_order` (AP-1512). *(L5)* Test: `fr_qry_07_ac7_the_views_menu`
- **AC-8** **Rename from the tab (D-1434, D-1762; T1).** `Rename…` on `Přečtené 2026` to `Přečtené letos` runs the query rename job (queries.md FR-QRY-06 AC-6: backup, base check, Undo) that also patches `book.yml` line 13 to `views: [Rozečtené, Přečtené letos, Výborné knihy]`, and Čtení's `saved:` line; nothing else in those files changes. The tab reads `Přečtené letos` within 1 s and stays selected; its widths and the remembered tab follow the new name (AP-1513). Renaming the same query from the Queries page does the same. A name taken by another query is refused before the job. Undo restores every old byte. While the index's first scan runs the rename is refused as D-1510. *(L4; L5)* Test: `fr_qry_07_ac8_rename_patches_views`
- **AC-9** **Duplicate (D-1434; AP-1504; T1).** `Duplicate` on `Výborné knihy` creates `Výborné knihy (2).yml` as queries.md FR-QRY-06 AC-8, then writes `views: [Rozečtené, Přečtené 2026, Výborné knihy, Výborné knihy (2)]`, the copy right after the original, and selects it. *(L4; L5)* Test: `fr_qry_07_ac9_duplicate_adds_a_tab_after_the_original`
- **AC-10** **Remove from the page (board E; T1).** `Remove from Books page` on `Přečtené 2026` writes line 13 only: `views: [Rozečtené, Výborné knihy]`; the query file and Čtení are untouched; the query stays in `queries` (without the mark) and in `Add view` › `Show a saved query`; the selected tab becomes the previous one. Removing the remaining two leaves `views: []` (the key stays, AP-1498). *(L4; L5)* Test: `fr_qry_07_ac10_remove_keeps_the_query`
- **AC-11** **Move to trash and restore (D-1435; board E; T1).** `Move to trash` on `Výborné knihy` moves its file to `.trash/.tegg/queries/Výborné knihy.yml` (same bytes), leaves `book.yml` untouched, and the tab shows `The query “Výborné knihy” is in the trash.` with `Restore`. `Restore` (or Undo) brings the file back and the results within 1 s. With the runtime `views: [Rozečtené, Odložené]`, the `Odložené` tab shows the trashed state from the start. Deleting the file for good from the Trash view turns the tab into the not-found state with `Remove from Books page` (AP-1498), still without a type-file write. *(L4; L5)* Test: `fr_qry_07_ac11_trashed_views_keep_their_tab`
- **AC-12** **Odd `views:` values and broken views (R184, R186; D-1763; AP-1498; T1, T2).** Each runtime variant keeps `book.yml`'s bytes until the user changes tabs: (a) `Ztracený pohled` (no such query) is a tab in the not-found state; (b) `[Rozečtené, rozečtené, Rozečtené]` (case) and an NFD `Rozečtené` show one tab; `Remove` writes `views: [<the others>]` without any copy; (c) a block list is read in order, and the next tab change writes one flow line in its place; (d) `views: Rozečtené` (a scalar) shows only `All Books`, `Add view` `aria-disabled` with `The views setting in .tegg/types/book.yml can't be read. Fix it in the file to change views.`; (e) a `version: 2` `book.yml` shows its tabs, and `Add view`, drags and `Remove` are `aria-disabled` with AR-07 AC-3's reason; (f) a runtime `Rozečtené.yml` with `types: [book, autor]` keeps its tab, showing the results of both types below `This view shows Book and Autor, not only Book. Edit view to fix it.`; (g) an unreadable query file shows R141's unreadable state in its tab. Expected bytes: (c)'s tab change is `Remove from Books page` on `Přečtené 2026` (`types/book-views-block-to-flow.yml`, D-1822). *(L5; L4 for the bytes)* Test: `fr_qry_07_ac12_odd_views_and_broken_views`
- **AC-13** **The remembered tab (D-1765; R190; AP-1506).** The first open of `type/book` shows `All Books`. After selecting `Rozečtené`, going to `type/autor` and back shows `Rozečtené`; after quitting and relaunching too. `type/autor` remembers its own tab. Switching tabs adds no history entry: Back from `type/book` on `Rozečtené` goes to the page before `type/book`. A remembered name that is no longer in `views:` opens `All Books`. `ui-state.json` gets `typeViews.lastTab.book: "Rozečtené"` in at most one write per switch; no vault file changes. A vault opened with a fresh Application Support opens on `All Books`. *(L5; L6 for the relaunch)* Test: `fr_qry_07_ac13_last_tab_per_type_is_machine_local`
- **AC-14** **Which type pages have views (AP-1503).** `Add view` and tabs are on `type/page`, `type/quick-note`, `type/daily-note`, `type/image`, `type/pdf` and user types (`type/book`, `type/autor`). On a vault without `.tegg/types/page.yml`, the first view added on `type/page` creates `page.yml` equal to new-empty's plus one `views:` line (D-90, as type-columns.md AC-27 (b)). The Tasks page has no `Add view` and ignores a hand-written `views:` in `task.yml`, which is kept (Q2-T). The page of an undefined type (`type/recept`) has no tabs and no `Add view`. *(L5; L4 for the bytes)* Test: `fr_qry_07_ac14_which_type_pages_have_views`
- **AC-15** **Live (FR-QRY-09; NFR-PERF-08).** Another program changing `book.yml` line 13 to `views: [Výborné knihy, Rozečtené]` changes the tabs within 2 s (the selected tab kept if still listed, else `All Books`), with no write. Another program editing `Rozečtené.yml`'s `lanes:` to `horizontal`, or creating `.tegg/queries/Nové.yml` and adding `Nové` to `views:`, shows within 2 s. *(L5; L4 for the watcher; L6 once with the helper)* Test: `fr_qry_07_ac15_views_follow_external_changes`
- **AC-16** [manual] **Design review.** The owner compares `type/book` on every tab, the `Add view` menu, the view menu, the sort popover, both board directions with a folded row, a hatched lane, a drag in progress, the editor from a tab, Čtení with its three blocks, and the Queries page with its marks, with boards `Views` A–G, `ViewsApp` and their Dark variants, and records each deviation as an issue or accepts it. *(manual)*
- **AC-17** **The old placeholders go (AP-1517).** The type page has no `Filter`, `Group` or disabled `Add view` control; Type settings has no Views section; app-shell R3 has none of these five rows; the catalog has no `Coming in v1.0` description for them. *(L1 for R3; L5)* Test: `fr_qry_07_ac17_view_placeholders_removed`
- **AC-18** **Columns reorder by header drag only (D-1798; R188; T1).** On `Přečtené 2026` (`columns: [author, rating, finished]`), dragging the `Finished` header before `Author` shows the order Title, Finished, Author, Rating and writes `Přečtené 2026.yml` once: only the `columns:` line, now `columns: [finished, author, rating]`, and `modified:`; `book.yml` is untouched. The same drag in Čtení's `Přečtené 2026` block writes the same file the same way, and the tab follows live. Title can't be dragged and stays first. ⌥← / ⌥→ on a focused header of a view's table or a block do nothing and write nothing (no new keys, D-1771); `All Books` keeps its own drag and ⌥←/⌥→ (D-1244). A drop in the same place writes nothing. *(L5; L4 for the bytes)* Test: `fr_qry_07_ac18_columns_reorder_by_header_drag`

### FR-QRY-05 Views: Board (D-1769, D-1770, D-1773; adds to AC-1…AC-9 in queries.md)

- **AC-10** **A board by a select (R187; board D1; T2).** The `Rozečtené` tab shows R193's board: three `region`s `Reading`, `To read`, `Read` in `lane_order`, each with its heading in the option colour and its count; `Read` hatched with `Not in this view` and no `+`. Cards are the R187 card; the Status pill is absent on every card (`data-attribute="status"` absent). The View control of the editor offers `Table`, `List`, `Board`. A runtime `lane_order: [To read]` shows `To read`, then `Reading`, `Read` (unlisted lanes in option order). *(L5; L4 for `group`; L1 for the lane model)* Test: `fr_qry_05_ac10_board_by_select`
- **AC-11** **Group by multi-value, relation, tags and other kinds (D-1769, D-1770; T2).** Shown as a tab (runtime `views:`) or as `query/<name>`: `Podle žánru` shows R193's six rows; `Podle autora` R193's six columns (vertical: no `lanes` key); runtime `Podle štítku` R193's four lanes, the inline `#večerní` included. Sto zimních dní, Čarovná mapa and Účetní ze Žižkova are in two lanes each, with all their genres on both cards; Mapa bez severu shows no genre pill. `Seskupeno podle data` (a date) is drawn as R193's List with the notice; runtime `group_by: poznámka` (Text on Autor), `group_by: neznámý` and `group_by` on a `view: table` behave the same way (the last without a notice: ignored, R185). No file is written. *(L4 for the lanes; L5)* Test: `fr_qry_05_ac11_group_by_kinds`
- **AC-12** **Cards (R187; AP-1509).** On `Rozečtené`, the card of Účetní ze Žižkova is an `article` `Book: Účetní ze Žižkova` with the title link, `More actions for "Účetní ze Žižkova"`, no tags, the body's first two lines, the pill `No Rating` in `--faint`, and the footer chip `Jana Brázdová` (a link that previews and opens as any chip, D-930). Dům u řeky shows `#doporučené`. A click on the title opens `note/Books/Dům u řeky.md`; hover previews per the Previews setting (FR-QRY-05 AC-7). Dům u řeky's `More actions` lists `Open`, `Move to` › `Reading`, `Read` and, on a multi-value board, `Also add to` › the other lanes. *(L5)* Test: `fr_qry_05_ac12_cards`
- **AC-13** **Dragging a card writes the attribute once (R187; board D1; T1).** On `Rozečtené`, dragging Kniha o horách from `To read` to `Reading` shows `Drop to set Status: Reading` over the target and on drop writes `Books/Kniha o horách.md` once, through a temporary file renamed in `Books/` (new inode), changing exactly line 6 `status: To read` → `status: Reading` and line 9 `modified: 2026-11-03T18:00:00+01:00` → `modified: 2026-11-19T10:00:00+01:00`; every other byte of it and every other vault file is untouched. The card shows first in `Reading` (now 4, sorted by status then modified ↓) and `To read` shows 1; the live region says `Moved "Kniha o horách" to Reading`. A drop on its own lane, outside any lane, or Esc during the drag writes nothing and the card returns. In a folded horizontal row the drop lands in that lane (board D2). *(L5; L1 for the bytes (`@tegg/doc`, D-82, D-1812); L4 for the write through `note_write`; L6 once)* Test: `fr_qry_05_ac13_card_drag_writes_once`
- **AC-14** **Multi-value and relation drags (D-1769; R187; T1).** On `Podle žánru`: (a) Sto zimních dní from `Eseje` to `Poezie` writes `genres: [Román, Eseje]` → `genres: [Román, Poezie]` (flow kept) and `modified:`; (b) Sto zimních dní from `Román` to `Eseje` (already there) writes `genres: [Eseje]`; (c) Čarovná mapa (block list) from `Cestopis` to `Eseje` replaces the lines `  - Cestopis`, `  - Román` by `  - Román`, `  - Eseje`; (d) Alt-drag of Mapa bez severu from `Román` to `Poezie` shows `Drop to add Poezie` and writes `genres: [Román, Poezie]`; Alt-drag onto a lane it already has writes nothing; (e) from `No Genres` to `Poezie`, Ostrov bez jména gets `genres: [Poezie]` appended after its last frontmatter entry (D-230, as FR-TSK-05 AC-2). On `Podle autora`: Dům u řeky from `Lucie Horká` to `Marek Sova` writes `author: "[[Lucie Horká]]"` → `author: "[[Marek Sova]]"` (the D-184 link text). On runtime `Podle štítku`: Světla přístavu from `večerní` to `doporučené` appends `tags: [doporučené]`, leaves the body (`#večerní`) byte-identical, shows `#večerní is in the text of "Světla přístavu" and stays.`, and the card is then in both lanes (FR-TSK-05 AC-6). Each is one write of that book. *(L1 for the bytes and the change model (`@tegg/doc`, D-82, D-1812); the write through `note_write` at L4 is AC-13's, the same path (D-1828); L5)* Test: `fr_qry_05_ac14_multi_value_and_relation_drags`
- **AC-15** **`No <attribute>`, unknown values and excluded lanes (R187; AP-1507; T2).** On runtime `Podle stavu` (Book, `group_by: status`, no filters): lanes `To read` 3 (Dům u řeky, Kniha o horách, Ostrov bez jména), `Reading` 3, `Read` 9, `Rozečteno` 1 (Zápisník z Tater), `No Status` 1 (Písně z dálky), in that order. `No Status` and `Rozečteno` have no grip and no `+`, and aren't drop targets (no drop label, nothing written, the card returns). Adding `- status: { is_not: Read }` hatches `Read` and hides `No Status` (`is_not` never matches an empty value, D-1459); adding `- status: { is_any_of: [Reading] }` instead hatches `To read` and `Read` and hides `Rozečteno` and `No Status`. A filter on another attribute, or `match: any`, hatches nothing. *(L4; L5)* Test: `fr_qry_05_ac15_no_value_unknown_and_excluded_lanes`
- **AC-16** **A drop on an excluded lane (board D1; AP-1510; T1).** On `Rozečtené`, dragging Noční vlak onto the hatched `Read` writes `status: Read` and `modified:` once; the card leaves the board, `Reading` shows 2, `Read` stays at 0, and the live region says `Moved "Noční vlak" to Read. It no longer shows in this view.` *(L5; L1 for the bytes, D-1812; the write through `note_write` at L4 is AC-13's, the same path (D-1828))* Test: `fr_qry_05_ac16_drop_on_an_excluded_lane`
- **AC-17** **The lanes switch writes `lanes` once (R185; boards D1, D2; T1).** On `Rozečtené`, `Horizontal` in the `radiogroup` `Lanes` (or `Switch lanes`) redraws the same lanes as rows and writes `Rozečtené.yml` once: line 15 `lanes: vertical` → `lanes: horizontal` and `modified:`. On `Podle autora` (no `lanes`), it inserts the line `lanes: horizontal` right after `group_by: author`. On `Podle žánru`, `Vertical` changes line 14 to `lanes: vertical            # vertical nebo horizontal` (the comment and its spaces kept, D-1457). Choosing the checked radio writes nothing. The view opens the same way in Čtení and on `query/<name>`. *(L5; L4 for the bytes)* Test: `fr_qry_05_ac17_lanes_switch_writes_once`
- **AC-18** **Folding rows (board D2; R190).** On `Podle žánru`, `Collapse Román` leaves the row's header and `6`; ⌥-click on any chevron folds every row, again unfolds every row. Folds are stored in `ui-state.json` (`boardFolded["Podle žánru"]`), survive a relaunch, are separate per query, and write nothing to the vault. A card dropped on the folded `Román` row lands in it. Vertical lanes have no chevron. *(L5; L6 for the relaunch)* Test: `fr_qry_05_ac18_folding_rows_is_machine_local`
- **AC-19** **Reordering lanes writes `lane_order` (R185; board D2; AP-1508; T1).** On `Rozečtené`, dragging the `To read` header by its grip before `Reading` writes line 16 only: `lane_order: [To read, Reading, Read]` (and `modified:`). On `Podle žánru` (no `lane_order`), dragging the `Cestopis` row before `Román` inserts `lane_order: [Cestopis, Román, Detektivka, Poezie, Eseje]` right after line 14; the comment lines stay. On `Podle autora`, dragging `Tomáš Rybář` first writes `lane_order: ["[[Tomáš Rybář]]", "[[Eva Lindová]]", "[[Jana Brázdová]]", "[[Lucie Horká]]", "[[Marek Sova]]"]`. `No <attribute>` can't be moved and nothing drops after it. `Move lane left` / `Move lane right` (`Move lane up` / `down` in rows) do the same from the palette and announce `Moved lane <lane>`. `Reset lane order` on `Rozečtené` removes line 16 and the lanes follow option order (`To read`, `Reading`, `Read`). A new option `Abandoned` added to `book.yml` at runtime shows after `Read`. *(L5; L4 for the bytes)* Test: `fr_qry_05_ac19_lane_order_by_drag_and_reset`
- **AC-20** **No paging; sideways scroll (R187; board D2).** A runtime `Rozečtené` with `limit: 2` still shows all 5 cards and no `Show more`. In a 1,024 × 768 window, `Podle autora` (six 236 px columns) scrolls sideways inside the board (trackpad, ⇧-wheel; `scrollLeft` changes), the page has no horizontal scroll bar, and the board never scrolls vertically (the main pane does). Every lane is reachable by Tab. *(L5)* Test: `fr_qry_05_ac20_no_paging_and_sideways_scroll`
- **AC-21** **A board in a note and on the query page (D-1773; T1).** Čtení's second block draws the `Rozečtené` board inside the note column (its width ≤ the column's, ± 1 px), scrolling sideways inside the block; the note column doesn't widen. A drag in it writes exactly AC-13's bytes, and the `Rozečtené` tab shows the change within 1 s. `Switch lanes`, a lane drag and `New Book in Reading` work in the block too. Typing in Čtení's paragraph never writes a query file. `query/Rozečtené` shows the same board. *(L5; L1 for the bytes (`@tegg/doc`); the write through `note_write` at L4 is AC-13's, the same path (D-1828); L6 once)* Test: `fr_qry_05_ac21_board_in_a_note`
- **AC-22** **The board by keyboard (D-1771; R191; AP-1505).** With only the keyboard on `Rozečtené`: Tab into the board focuses the first card (Noční vlak); ↓ moves to Účetní ze Žižkova; → to the card at the same place in `To read`, or its last card: Kniha o horách; ⏎ opens it; Back returns with the focus on it. `Move card to previous lane` on Dům u řeky moves it to `Reading` (one write: its `status` line and `modified:`); `Move card to next lane` on Noční vlak moves it to `To read`; on a card in `To read`, `Move card to next lane` moves it to the excluded `Read` as AC-16 does; in the last lane it does nothing. `No <attribute>` and unknown-value lanes are skipped. The focus stays on the moved card (or, when it leaves the view, on the next card of its old lane), and the live region announces it. No shortcut is registered for any of this (D-1771). *(L5)* Test: `fr_qry_05_ac22_board_by_keyboard`
- **AC-23** **Resize columns in blocks and view tabs; widths per query (D-1767; R190; type-columns.md R130).** In Čtení's `Přečtené 2026` block every header has the resize handle of type-columns.md AC-30 and AC-31 (pointer, ←/→, ⇧←/⇧→, Home/End, ⌫); dragging `Resize Title` to 200 px (board G; Title's minimum is 160 px, R130, D-1812) makes Title 200 px in the block and in the `Přečtené 2026` tab, within 1 s; `All Books` keeps its own Title width. `ui-state.json` gets `queryColumnWidths["Přečtené 2026"].title = 200` once on release; no vault file changes. A second block of the same query in another note shows 200 px. After a relaunch the width is kept; with a fresh Application Support it is R130's default. *(L5; L6 for the relaunch)* Test: `fr_qry_05_ac23_widths_per_query_shared_by_tab_and_blocks`

### FR-QRY-01 Group by and multi-level sort (adds to AC-1…AC-7 in queries.md)

- **AC-8** **Multi-level order (D-1768; R185; T2; (C)).** `Přečtené 2026` lists R193's 8 rows in `cs` and `en-US`: the 2026-08-02 tie is broken by rating (both Excellent), then by title with collation; the 2026-06-19 tie by rating option order (Good before Bad). A runtime `sort` with a missing `order` on its second item reads it as `asc`; an item that is a scalar makes `sort` broken (default Modified ↓, the notice `The setting sort can't be read, so its default is used.`, the file not rewritten). The L2 oracle of queries.md FR-QRY-02 AC-8 gains random sorts of 1…4 levels over every kind (empty values last per level, select by option order, unknown values after the options): the evaluator equals the brute-force order. *(L4; L2; no L1: there is no TS comparator, D-1821)* Test: `fr_qry_01_ac8_multi_level_order`
- **AC-9** **The sort popover (R188; board A; AP-1502; T1).** On `Přečtené 2026` the sort button opens `dialog` `Sort` with the rows `Sort by` `Finished` `Newest first`, `then by` `Rating` `Excellent first`, `then by` `Title` `A → Z`, then `+ Add sort` and `Clear`. Each change writes `Přečtené 2026.yml` once and updates the table within 300 ms: (a) `Rating` order to `Bad first` writes the list with `{ by: rating, order: desc }`; (b) dragging the `Title` row first writes the list `title asc, finished desc, rating desc`; (c) `Remove` on two levels leaves one: `sort: { by: title, order: asc }` (one line, D-1768); (d) `+ Add sort` adds the first unused column of the list (`Created`), ascending (AP-1502); (e) `Clear` writes `sort: { by: modified, order: desc }` and shows that one level (AP-1502). The column `combobox` never offers a column used at another level. Esc closes the popover and writes nothing more. The same popover is in Čtení's block header (an icon with `3`) and on `query/Přečtené 2026`. Expected bytes: the steps run in sequence, as `tests/fixtures/queries-files/expected/views/README.md` lists them (D-1822). *(L5; L4 for the bytes)* Test: `fr_qry_01_ac9_sort_popover_writes_each_change_once`
- **AC-10** **The file shapes of `sort` (D-1768; R185; T1).** Starting from the fixture: (a) ⇧-click on `Finished` in `Výborné knihy` replaces line 8 `sort: { by: title, order: asc }` by the three lines `sort:`, `  - { by: title, order: asc }`, `  - { by: finished, order: asc }`, and sets `modified:`; nothing else changes; (b) `Remove` on the `Finished` level then writes line 8 back as `sort: { by: title, order: asc }`, so the file equals the fixture except `modified:`; (c) on `Podle žánru`, `+ Add sort` writes `sort:   # jedna úroveň`, `  - { by: title, order: asc }`, `  - { by: created, order: asc }` in place of line 9 (AP-1499), and every comment, `x-barva` and the other lines stay; (d) `version: 1` is never changed. Files with one level are never rewritten into a list: opening, running and drawing every fixture query writes nothing. Every written file parses back to the intended levels (D-1458). *(L4; L5)* Test: `fr_qry_01_ac10_sort_file_shapes`
- **AC-11** **Header click and ⇧-click (D-1766; R188; AP-1500, AP-1501; T1).** On `Přečtené 2026`: (a) a click on `Rating` (level 2) makes it the only level with its order: lines 9…12 become `sort: { by: rating, order: asc }`; rows Cizí přístavy, Čarovná mapa, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Kniha o čaji, Zahrada v dešti (Excellent, Good, Bad; title inside); headers `Rating ↑` only; (b) a second click flips it (`order: desc`); (c) ⇧-click on `Finished` adds `{ by: finished, order: asc }` as level 2; ⇧-click on it again flips it in place; (d) a click on `Author` (not sorted) makes it the only level ascending. Each step is one write and the block in Čtení follows within 1 s. ⏎ / Space on a focused header act as a click and ⇧⏎ as ⇧-click. With several levels `aria-sort` is on the first level's header only; the others have the description `Sort level 2, ascending`. On `All Books` ⇧-click acts as a plain click (one machine-local level, no vault write). Expected bytes: the steps run in sequence, as `tests/fixtures/queries-files/expected/views/README.md` lists them (D-1822). *(L5; L4 for the bytes; L1 for the model)* Test: `fr_qry_01_ac11_header_click_and_shift_click`
- **AC-12** **The editor for a view (R189; board C; AP-1511).** `Edit view` on `Rozečtené` opens `Edit query` with the title `Rozečtené`, the notice `Used on the Books page and 1 note. Changes apply everywhere.`, `Show` holding `Book` with no `Remove Book` and no `Type`, and the hint `fixed: a view of the Books page`; the filter rows of R142; `View` `Table` / `List` / `Board` (Board checked); `Group by` `Status` (hint `one lane per option`); `Lanes` `Vertical` / `Horizontal`; `On cards` `Author, Rating` with `Change…`; no `Sort` row; no `Limit` while Board is checked. Choosing `Group by` `Genres` and `Done` writes `Rozečtené.yml` once, only `group_by: genres` and `modified:` (the `lane_order` line stays, now ignored where it names no genre). Switching to `Table` and `Done` writes only `view: table` and `modified:`; `group_by`, `lanes` and `lane_order` stay in the file (D-1457) and come back with `Board`. Opened from Čtení's block, `Show` is editable. Expected bytes: the steps run in sequence, as `tests/fixtures/queries-files/expected/views/README.md` lists them (D-1822). *(L5; L4 for the bytes)* Test: `fr_qry_01_ac12_the_editor_for_a_view`
- **AC-13** **What `Group by` offers (D-1770).** On Book the `combobox` `Group by` lists `Author`, `Status`, `Rating`, `Genres`, then `Tags`; `Finished` (a date) isn't offered. On Autor (only a Text attribute) it lists only `Tags`. *(L1; L5)* Test: `fr_qry_01_ac13_group_by_choices`

### FR-QRY-08 New objects from a lane (adds to AC-1 in queries.md; D-1439)

- **AC-2** **`New <Type> in <lane>` pre-fills the lane and the `is` filters (R187; boards D1, D2; T2).** On `Rozečtené`, `New Book in Reading` opens `new/book` with `Status` `Reading` in the attribute panel and nothing written; the first keystroke of a title writes the book with `status: Reading` (D-1490) and the card shows in `Reading` within 1 s. On `Podle žánru`, the dashed tile `New Book` in the `Poezie` row pre-fills `genres: [Poezie]`; on `Podle autora`, `New Book in Marek Sova` pre-fills `author: "[[Marek Sova]]"`. On a runtime board copy of `Výborné knihy` grouped by `status`, `New Book in To read` pre-fills `status: To read` and `rating: Excellent`. `No <attribute>` and excluded lanes have no `New` control. Leaving the draft unchanged writes nothing (D-520). *(L5; L4 for the first write)* Test: `fr_qry_08_ac2_new_object_from_a_lane`

### FR-QRY-09 Live boards (adds to AC-1…AC-5 in queries.md)

- **AC-6** **Cards follow edits (T2; NFR-PERF-08).** With `Rozečtené` open: Tegg setting Dům u řeky's status to `Reading` in its note moves its card within 1 s of the autosave; another program writing `status: Read` into Noční vlak, creating `Books/Nová kniha.md` with `status: To read`, and deleting Kniha o horách each show within 2 s, counts included. The board writes nothing. *(L5; L4 for the watcher; L6 once with the helper)* Test: `fr_qry_09_ac6_cards_follow_edits`
- **AC-7** **Lanes follow the type file and `lane_order` (T2).** Another program adding the option `Abandoned` to `book.yml` adds an `Abandoned` lane after `Read` on `Podle stavu` within 2 s; renaming the option `Read` to `Done reading` by hand shows `Done reading` empty and a `Read` unknown-value lane with 9 cards, and nothing is rewritten (no book, no query file). Another program writing `lane_order: [Read, Reading, To read]` into `Rozečtené.yml` reorders the lanes within 2 s. A drag on a card whose file changed on disk is refused (FR-SYN-03 AC-30). *(L5; L4)* Test: `fr_qry_09_ac7_lanes_follow_the_type_file`

### FR-QRY-06 Views on the Queries page and wide pages (adds to AC-1…AC-22 in queries.md)

- **AC-23** **The `<Type> page` mark (D-1764; R192).** On `queries`, the rows `Rozečtené`, `Přečtené 2026` and `Výborné knihy` show the mark `Books page` after the title; the other six rows have none; the count is `9 queries`. Adding `Podle žánru` as a tab adds its mark within 1 s; removing a tab removes it. A query that is a tab on two type files (hand-written) shows both marks. `Find a query…` matches titles only, not the mark. *(L5)* Test: `fr_qry_06_ac23_views_are_marked_on_the_queries_page`
- **AC-24** **`Used on` names the type page (AP-1515).** `query/Přečtené 2026` lists under `Used on` the chip `Books page` (opens `type/book` on that tab) first, then Čtení. `query_usages` returns the type file usage separately from note usages. *(L4; L5)* Test: `fr_qry_06_ac24_used_on_names_the_type_page`
- **AC-25** **The Queries page and query pages are wide (D-1772).** At 1,440 × 900 (sidebar open, panel closed) the content of `queries` and `query/Přečtené 2026` spans the centre pane minus 40 px on each side (± 1 px), with computed `max-width: none`; at 2,560 × 1,440 the same. *(L5)* Test: `fr_qry_06_ac25_queries_pages_are_wide`

### FR-TYP-09 The wide type page (D-1772; adds to AC-1…AC-34)

- **AC-35** **The type page fills the centre pane; notes stay centred.** At 1,440 × 900 with the sidebar open and the panel closed, `type/book` on every tab spans the centre pane (1,208 px) minus 40 px padding on each side (board `ViewsApp`; content 1,128 ± 1 px; computed `max-width: none`); at 2,560 × 1,440 it is 2,248 ± 1 px (D-1827: type pages have no right panel). Tables keep Title sticky and scroll sideways inside their container (type-columns.md AC-29). `note/Pages/Čtení 2026.md` keeps its centred column (FR-UX-01 AC-1, max 760 px) and its blocks stay inside it. *(L5)* Test: `fr_typ_09_ac35_type_page_is_wide`

### AR-07 Versioned type definitions (adds to AC-1…AC-8)

- **AC-9** **`views` is an optional key of version 1 (R184; AP-1498).** `tegg-schema` reads `views` as an optional flow or block list of strings; a file with `views` and `version: 1` is `Ok`, never `Newer`; `CURRENT_VERSION` stays 1. New, starter and built-in type files are written without `views` and stay byte-identical to their fixtures. Every type op other than the views op leaves the `views` line or block byte-identical, a malformed value included. AR-07 AC-6 (round trip) passes for every runtime variant of AC-12 with a readable `views`. *(L4)* Test: `ar_07_ac9_views_is_an_optional_version_1_key`

### FR-LNK-03 Renames reach views and lanes (adds to AC-23 in queries.md)

- **AC-24** **Rename jobs patch `views:` and relation lane values (D-1434, D-1467; AP-1508; T1).** (a) The query rename job of FR-QRY-07 AC-8 patches every type file whose `views:` names the query (one line each), with the job's base check, backup and Undo; a type file changed on disk since the scan stops the job before any write. (b) Renaming the author `Marek Sova` to `Marek Sovák` in Tegg (the 4C job) rewrites `"[[Marek Sova]]"` in the books' `author:` and in a runtime `Podle autora.yml` with `lane_order: ["[[Marek Sova]]", "[[Eva Lindová]]"]`, only those values, without touching `modified:` of the query file (D-1467); the lane keeps its place. Expected bytes: (b)'s runtime `lane_order` line follows `group_by: author` (`podle-autora-lane-order-marek-sovak.yml`, D-1822). *(L4; L5)* Test: `fr_lnk_03_ac24_renames_patch_views_and_lane_values`

### FR-SYN-02 Atomic writes (adds to AC-10 in queries.md)

- **AC-11** **Every Q2 write is atomic (T1).** The type-file `views:` write, the query-file writes of R185 and the card-move write go through the one write function (a `.tegg-tmp` in the same folder, flushed, renamed). The data-safety AC-3 harness kills the process at random points during 200 alternating `Switch lanes` on `Rozečtené`, 200 alternating tab drags on `book.yml` and 200 alternating card-move writes of Kniha o horách (its old and new bytes from `@tegg/doc`, written through `note_write`, D-82, D-1812): every time each file equals its complete old or new bytes, and no leftover temp file is listed as a query, type or object. *(L4)* Test: `fr_syn_02_ac11_view_writes_are_atomic`

### FR-SYN-03 / NFR-REL-02 External changes (adds to AC-28, AC-29 in queries.md)

- **AC-30** **Never overwrite a version Tegg didn't read (T1).** With the file changed on disk without `vault:changed` (L4: other bytes; L5: the fake core), each of these is refused with `Conflict`, writes nothing and reloads from disk: a tab drag, an add by `Show a saved query`, `Move view left` / `right` or a remove (`book.yml`; alert `"Books" changed outside Tegg. The views weren't changed.`; after a query create, New view or Duplicate, FR-QRY-07 AC-4 (d)'s `The view was saved as a query but couldn't be added to the Books page.`, D-1812); `Switch lanes`, a lane drag, `Reset lane order`, a sort change and a header click (`Rozečtené.yml` or `Přečtené 2026.yml`; queries.md's `This query changed outside Tegg. Your change wasn't saved.`); a card drag (`Books/Kniha o horách.md`; the card returns to the lane of its disk state within 2 s and FR-TSK-02 AC-11's alert names the book). A card dragged while its file is deleted writes nothing and disappears. The same bytes with only a new mtime are no conflict (D-175). *(L4; L5)* Test: `fr_syn_03_ac30_view_writes_check_the_base`

### FR-SYN-06 Minimal writes (slice Q2; adds to AC-47)

- **AC-48** **Only view actions write, once each (T1).** In the built app on a copy of the fixture, a tour leaves every vault file byte-, mtime- and inode-identical and creates nothing: opening `type/book` on every tab, `type/autor`, Čtení, every `query/<name>` and `queries`; scrolling boards sideways; opening and closing (Esc) every menu, the sort popover and the editor; folding and unfolding rows; resizing columns; switching tabs; hovering and previewing cards; a relaunch. Then each tab add, drag, remove, rename, duplicate, trash and restore, each sort change and header click, `Switch lanes`, lane drag, `Reset lane order`, card drag and `New <Type> in <lane>` writes exactly the files its criterion names, once each, and nothing else (no index or UI state in the vault). In L5 the fake core counts the same writes. *(L6; L5)* Test: `fr_syn_06_ac48_only_view_actions_write`

### FR-FMT-07 Round-trip (adds to AC-1…AC-31)

- **AC-32** **Query files with Q2 keys keep comments, unknown keys and style (T1; D-1436).** Starting from `Podle žánru.yml`: `Switch lanes`, a lane drag, a sort change and `Reset lane order` each change only their key's lines (R185) and `modified:`; the two header comment lines, `# tabule po řádcích`, the trailing comments on `sort:` and `lanes:`, `x-barva: zelená` and the final newline stay byte for byte; CRLF and no-final-newline runtime copies keep their line endings and missing newline. Property test: random query files with every Q2 key in flow and block styles, comments anywhere, unknown keys, CRLF and NFD, and a random Q2 change: every line outside the changed key is byte-identical, the result parses to the intended query, and a no-op change writes nothing. *(L4; L2)* Test: `fr_fmt_07_ac32_query_files_with_q2_keys_round_trip`
- **AC-33** **Type files and notes round-trip (T1).** Every tab change writes only `book.yml`'s `views` line (or inserts it at R184's place); the CRLF and no-final-newline copies of `book.yml` keep their bytes elsewhere. Opening and saving Čtení with no edit, and moving the cursor through its three blocks, leave it byte-identical; a card drag never writes the note that holds the block. *(L4; L5)* Test: `fr_fmt_07_ac33_type_files_and_notes_round_trip`

### FR-FMT-12 NFC (adds to AC-1…AC-11)

- **AC-12** **Names and lane values compare and are written NFC (T2).** A runtime `views:` entry in NFD and a runtime NFD file name `Rozečtené.yml` resolve to one tab `Rozečtené`; a runtime book with an NFD `genres: [Román]` and one with an NFD `status: Čtu` (a runtime option `Čtu` added to `book.yml`, D-1823) are cards in the `Román` and `Čtu` lanes, never in an extra lane; NFD tag `#doporučené` joins the `doporučené` lane. Every `views:`, `lane_order`, `sort` and card-move write is NFC; an NFD value in the moved card's file is replaced by the NFC target (as FR-TSK-05 AC-4), other NFD bytes kept. *(L4; L5; the card-move bytes at L1, D-1812)* Test: `fr_fmt_12_ac12_view_names_and_lanes_are_nfc`

### FR-STO-07 Machine-local view state (adds to AC-1…AC-9)

- **AC-10** **Last tab, widths and folds live in Application Support only (R190; AP-1513).** After FR-QRY-07 AC-13, FR-QRY-05 AC-18 and AC-23, `ui-state.json` in the temporary Application Support holds `typeViews.lastTab.book`, `queryColumnWidths["Přečtené 2026"]` and `boardFolded["Podle žánru"]`, written atomically; nothing under the vault's `.tegg/` is created or changed by any of them. Renaming `Přečtené 2026` in Tegg moves its width and last-tab keys to the new name; an external rename leaves them unused. *(L5; L6 once)* Test: `fr_sto_07_ac10_view_state_is_machine_local`

### NFR-POR-01 Obsidian and other tools (adds to AC-5 in queries.md)

- **AC-6** **Plain files, nothing Obsidian needs changes.** Every type file and query file the suite writes parses with the `yaml` npm package (YAML 1.2) to what Tegg shows; `views:` lives in `.tegg/` (not indexed by Obsidian); a card drag writes plain frontmatter values (D-230) that Obsidian's Properties show (a Select as a text, a multi-select and tags as lists, a relation as a link); no Q2 action writes inside `.obsidian/`. *(L4)* Test: `nfr_por_01_ac6_view_files_are_plain`

### NFR-PERF-07 Boards (D-1774; adds to AC-1 in performance.md and AC-2 in queries.md)

- **AC-3** **500 cards in 6 lanes render in ≤ 225 ms (AP-1516).** On the reference machine (D-59) with the 5,000-note reference vault plus a runtime type `karta` (`fáze` Select with 5 options) and 500 objects (100, 100, 100, 100, 50 per option, 50 without a value: 6 lanes) and a view `Karty` (`view: board`, `group_by: fáze`, `columns: [tags]`): selecting the `Karty` tab paints the cards visible in the viewport within **225 ms p95** of 20 runs (`perfMark('board-request')` → `perfMark('board-ready')`); the board keeps at most 150 card elements in the DOM while scrolling (lanes virtualised); every card is reachable by scrolling its lane. `query_run` with grouping returns in ≤ 100 ms p95 (L4). Report-only before the v1.0 release gate, enforced at it (as D-940). *(L6 benchmark `app/e2e/nfr_perf_07_board.ac.test.ts`; L4 benchmark; L5 for the DOM count)* Test: `nfr_perf_07_ac3_board_500_cards_6_lanes`
- **AC-4** **A dragged card shows in its lane within 100 ms (AP-1516).** On the same board, a drop of a card on the next lane shows the card in the target lane's DOM within **100 ms p95** of 20 drops of the drop event, before the write completes (the write follows; a refused write moves it back, FR-SYN-03 AC-30). *(L6 benchmark)* Test: `nfr_perf_07_ac4_dragged_card_shows_within_100_ms`

### FR-UX-03 Views by keyboard (adds to app-shell.md and related.md AC-48, AC-49)

- **AC-50** **Commands in the registry (R191; D-1771).** The registry has R191's commands with R192's titles, no shortcut, `needsVault: true`, each listed exactly where R191 says. FR-UX-03 AC-7 (no shortcut conflicts) passes, and AC-8 (every control reachable) passes on `type/book` on each tab with the `Add view` menu, the view menu, the sort popover and the editor open, on `Podle žánru` with a folded row, and on Čtení. *(L1; L5)* Test: `fr_ux_03_ac50_view_commands`
- **AC-51** **A keyboard-only tour.** With no pointer event: `Go to type: Books`; `New view…`, ↓ to `Show a saved query` › `Podle autora`, ⏎ (one `views:` write); `Move view left` (one write); `Next view` / `Previous view` to reach it; `Switch lanes` (one write); Tab to a card, `Move card to previous lane` (one book write); Tab to a lane header, `Move lane right` (one `lane_order` write); `Add sort level`, choose `Rating`, Esc (one write); ⇧F10 on the tab, `Remove from Books page` (one write). Each step is checked by its effect and the file bytes; every focused element shows the indicator of app-shell FR-UX-03 AC-13 (b). *(L5)* Test: `fr_ux_03_ac51_views_keyboard_only`

### FR-UX-08 Accessibility (adds to related.md AC-23)

- **AC-24** **What VoiceOver reads (R186…R188; AP-1501).** The tabs read `Views, tab list`, `All Books, tab, 1 of 4`, `Rozečtené, tab, selected, 2 of 4` (with `View actions, menu` available); `Add view` reads `menu button`. A board is a `group` labelled with the view name; each lane a `region` `<lane>, <n> cards` (plural forms), the excluded lane adding `Not in this view`; each card an `article` `Book: <title>`. The `radiogroup` `Lanes` reads its two radios with their state. The sort popover is a `dialog` `Sort` whose rows read `Sort by Finished, Newest first`, `then by Rating, Excellent first`. Sorted headers follow R188's `aria-sort` rule. A card move, a lane move and a tab move are announced once, politely. With `prefers-reduced-motion: reduce`, drags and folds run no animation (`getAnimations()` empty). In the built app the macOS accessibility tree shows the tabs, lanes and cards by name. *(L5; L6 once)* Test: `fr_ux_08_ac24_views_for_voiceover`

### FR-UX-05 Themes (adds to related.md AC-23)

- **AC-24** **Both themes (boards `Views`, `ViewsDark`, `ViewsApp`, `ViewsAppDark`).** In light and in dark, FR-UX-05 AC-4 and AC-5 pass and axe `color-contrast` reports zero violations on: `type/book` on `Přečtené 2026` with the sort popover open; `Rozečtené` vertical with a card being dragged over the hatched `Read`; `Podle žánru` horizontal with a folded row; the `Add view` menu with greyed items; the view menu; the editor from a tab; Čtení with its three blocks. Colours come from tokens only (`--hover` for the hatching, the option colour tokens `--type-*` for lane names (D-1812), `--faint` only for greyed items' icons and the empty pill, D-129); every text ≥ 4.5:1. *(L5)* Test: `fr_ux_05_ac24_views_in_both_themes`

### NFR-OTH-02 Strings (adds to related.md AC-20)

- **AC-21** **Catalog only (R192; AP-1515).** The catalog has exactly R192's keys (as fixed by D-1812) with the texts given and has lost AP-1517's labels; plural forms (`board.laneCount`, `query.editor.usedOnPage`, the lane `region` names) use `Intl.PluralRules` and the Czech test catalog shows 1, 3 and 5. With the pseudo-locale every visible text, tooltip and accessible name of the slice is inside `⟦ ⟧`, except user content (query names, type names and plurals, attribute names, option labels, tag keys, object titles; `data-user-content`). *(L1; L5)* Test: `nfr_oth_02_ac21_view_strings`

---

## Real-app tests (D-382)

`app/e2e/views.ac.test.ts` (built app, `TEGG_TEST=1`, temporary Application Support and fixture copy; keys only to Tegg, D-799): FR-QRY-07 AC-6 (a real tab drag), AC-13 (relaunch), AC-15 (helper edits); FR-QRY-05 AC-13 (a real card drag, bytes, mtime, inode), AC-18 (folds after relaunch), AC-21 (a drag in the note's block), AC-23 (widths after relaunch); FR-QRY-09 AC-6 (helper edits); FR-STO-07 AC-10; FR-SYN-06 AC-48 (the tour); FR-UX-08 AC-24 (accessibility tree). `app/e2e/nfr_perf_07_board.ac.test.ts`: NFR-PERF-07 AC-3, AC-4 (nightly, outside the push run).

---

## Points for the owner (AP-1497…AP-1518 → D-1781…D-1802, decided 2026-11-19)

The owner went through the points one by one and accepted each proposal, with two exceptions. **AP-1512** (D-1796): each view tab keeps its own filter text while the page is open; the rest of the proposal stands. **AP-1514** (D-1798): columns of a view's table and of a block reorder by header drag only, with no ⌥←/⌥→ (FR-QRY-07 AC-18). AP-1503 (D-1787): every type page except Tag; the Tasks page gets views in slice Q2-T.

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-1497 | **When `New view` writes.** Board B says New view "creates a saved query … adds its tab and opens the editor". Slice Q's `/query` › `New query` keeps a draft that writes nothing until the first commit, and Esc drops it (FR-QRY-06 AC-10, as D-1428). Creating at once means two writes (query file + type file) for a view the user may abandon. | Draft until the editor closes: the tab and the editor show `New view`; Esc right away or leaving the page drops it and writes nothing; `Done` (with or without a change) or any change + close creates the query file (exclusive, `free: true`, D-1477) and then writes `views:` (two writes, one Undo). If the type-file write fails, the query stays in Queries and an alert says it wasn't added to the page. | (b) As board B: create both files on the menu choice; Esc keeps the view. (c) Ask for a name first in a `New view` dialog, then create. | R185, FR-QRY-07 AC-4 |
| AP-1498 | **`views:` in the type file: place, shape and odd values.** D-1762 gives the key, not where it goes, how it is written, or what an unknown name, a duplicate or a non-list does. | As `columns` (D-1242, D-1245): TOP order `… preview, hidden, columns, views, template, attributes`; a flow list, D-230 quoting; never removed once written (`views: []`); not written in new, starter or built-in files; a block list is rewritten as one flow line on the next change; a duplicate shows once and `Remove` removes every copy; a name with no query is a tab in the not-found state with `Remove from <plural> page`; a non-list shows only `All <plural>` with `Add view` disabled and a reason, nothing written. | (b) Remove the key when the list becomes empty. (c) Drop unknown names on the next write. (d) Keep the key's position wherever the user wrote it (no TOP order). | R184, FR-QRY-07 AC-4, AC-10…AC-12, AR-07 AC-9 |
| AP-1499 | **Query-file create order and where new keys go.** D-1457 inserts a missing changed key at its R138 create-order place, but R138's order has no `group_by`, `lanes`, `lane_order`. A Board's default `group_by` and `columns` aren't defined. A single-line `sort:` with a trailing comment that becomes a list has nowhere obvious for the comment. | Create order `… sort, limit, view, group_by, lanes, lane_order, columns, created, modified`. A new Board writes `group_by` = the first Select in schema order, else the first multi-select, else `tags`; `lanes: vertical`; no `lane_order`; `columns` = the type's `preview` without the grouping key. Table/List create writes no board keys. A trailing comment on `sort:` stays on the `sort:` line when it becomes a list, and on the single line when a list becomes one level. | (b) `group_by` = the first groupable attribute of any kind (a relation such as Author would come first on Book). (c) `columns` on a new board empty. (d) Drop the trailing comment when the shape changes. | R185, FR-QRY-07 AC-4, FR-QRY-01 AC-10 |
| AP-1500 | **Header click details.** D-1766 says a click makes the column the only level and ⇧-click adds or flips. It doesn't say what a click on the only level does (without a flip, a column can never be sorted descending by clicks), the order of a new level, whether ⇧-click can remove a level, or how ¹ ² show with one level. Board A draws `Rating ↓²` for the order `Excellent first`, which is ascending (option order), and `Title` without a marker though it is level 3. | A click on an unsorted column: the only level, ascending; on the only level: flips; on one of several levels: the only level, keeping its order. ⇧-click on an unsorted column: appended, ascending; on a level: flips in place; ⇧-click never removes (the popover does). Arrows: ↑ ascending, ↓ descending (FR-QRY-05 AC-6), so board A's Rating reads `↑²`; every sorted column shows its marker, numbers only with ≥ 2 levels (`Title ↑³`). FR-QRY-05 AC-6's steps then still pass. | (b) A click on the only level does nothing; flipping only by ⇧-click or the popover. (c) A click on a level of several flips it and drops the others. (d) Numbers also with one level (`Title ↑¹`). | R188, FR-QRY-01 AC-11, FR-QRY-05 AC-6 |
| AP-1501 | **`aria-sort` with several levels.** WAI-ARIA expects `aria-sort` on one header at a time, and type-columns.md AC-22 checks "exactly one header" for the type page. | `aria-sort` on the first level's header only; the other sorted headers carry the description `Sort level <n>, ascending` / `descending`. | (b) `aria-sort` on every sorted header. | R188, FR-QRY-01 AC-11, FR-UX-08 AC-24 |
| AP-1502 | **The sort popover's labels, `+ Add sort` and `Clear`.** Board A shows `Newest first`, `Excellent first`, `A → Z` without a rule per kind. Keys are never removed (D-1457), so `Clear` and removing the last level need a written value. | Order labels by kind: text and title `A → Z` / `Z → A`; dates `Oldest first` / `Newest first`; numbers `Smallest first` / `Largest first`; select `<first option> first` / `<last option> first`; checkbox `Unchecked first` / `Checked first`. `+ Add sort` adds the first column of the list not yet used, ascending. `Clear` and removing the last level write the R138 default `sort: { by: modified, order: desc }` (one line) and show it as one level. Each change is one write. | (b) `Clear` writes `sort: []` (no levels: title, then path). (c) Write the sort once when the popover closes, not per change. | R188, FR-QRY-01 AC-9 |
| AP-1503 | **Which type pages get views.** D-1762 says "a type page"; the Tasks page is a type page in daily use (D-516) and Q2-T moves it later; Tag has its own pages; undefined types have no type file. | Every FR-TYP-09 page with a type file or a built-in system definition: Page, Quick Note, Daily Note, Image, PDF and user types (a missing system file is created with the first `views:` line, D-90). Not the Tasks page until Q2-T (a hand-written `views:` in `task.yml` is kept and ignored); not Tag; not undefined types. | (b) User types only in Q2. (c) Include Task now and show its views next to Schedule / Kanban. | R186, FR-QRY-07 AC-14 |
| AP-1504 | **Where a duplicated view goes.** Board E has `Duplicate` (the query's own, D-1434) but doesn't say whether the copy becomes a tab. | The copy is added as a tab right after the original and selected (one query create + one `views:` write). | (b) The copy is only a query; the user adds it with `Show a saved query`. | FR-QRY-07 AC-9 |
| AP-1505 | **Keyboard for tabs and boards.** D-1771's palette list has no command to move a tab, although tabs reorder by drag (FR-UX-03 needs a keyboard path); it says arrow keys move the focus but not how on a board; `Next view` at the last tab is undefined. | Add `Move view left` / `Move view right` (palette only). `Next view` / `Previous view` stop at the ends. On a board ↑/↓ move inside a vertical lane and ←/→ to the nearest card of the neighbouring lane; in horizontal rows ←/→ inside a row and ↑/↓ to the neighbouring row; ⏎ opens. `Move card to next lane` skips lanes that aren't drop targets. | (b) Reorder tabs only by pointer. (c) Next/Previous wrap around. | R191, FR-QRY-07 AC-6, FR-QRY-05 AC-22, FR-UX-03 AC-50, AC-51 |
| AP-1506 | **Tabs, the route and history.** The Tasks page's views are routes (`tasks`, `tasks/kanban`, D-481) and Back moves between them; nothing says whether type-page tabs are routes. D-1765 doesn't say what happens when the remembered tab is gone. | The route stays `type/<key>`; switching tabs adds no history entry and opens the remembered tab (D-1765); a remembered name that is no longer in `views:` opens `All <plural>`; a trashed one opens in its trashed state. Pins of a type page open its remembered tab. | (b) A route per tab (`type/<key>/<view>`) with Back between tabs, as the Tasks page. | R186, R190, FR-QRY-07 AC-13 |
| AP-1507 | **Which lanes a board has.** The boards show one lane per status and a `No <attribute>` lane "always last" (D-1769), but not: empty options, values that aren't options, tag and relation lane order, when `No <attribute>` shows, which lanes count as "excluded" (hatched), and whether `No <attribute>` is a drop target (the Tasks Kanban's `No status` / `No tag` aren't, FR-TSK-05 AC-7). | Select / multi-select: every option (empty ones too) in option order, then unknown values (one lane each, by collation, D-477), then `No <attribute>`. Tags: one lane per tag key among the results, by collation. Relation: one lane per linked object, by title collation; unresolved links one lane each. `No <attribute>` last, only when it has cards. An option lane is excluded when a top-level (`match: all`) filter on the grouping attribute can never match it; it is hatched with count 0. Unknown-value and `No` lanes a filter excludes aren't drawn. `No <attribute>` and unknown-value lanes aren't drop targets and have no `+` (no drag removes a value or writes an invalid one). | (b) `No <attribute>` always shown, also as a drop target that removes the value. (c) Hide empty option lanes. (d) Hatch any lane with 0 cards. | R187, FR-QRY-05 AC-10, AC-11, AC-15 |
| AP-1508 | **`lane_order`'s written form, and `Reset lane order` against D-1457.** Plan §2 says `Reset order` "removes the key", while D-1457 (slice Q contract) says "keys are never removed". Relation lanes need a value that survives renames. | `lane_order` lists every current lane's value except `No <attribute>`, in the new order: option labels, tag keys, or the relation's link text `"[[…]]"`, which the 4C rename job patches like other query-file links (D-1466, D-1467). `Reset lane order` removes the `lane_order` line or block: an explicit exception to D-1457 (one write), so the view follows the option order again, also for new options. | (b) `Reset` writes `lane_order: []` and keeps the key (D-1457 as written). (c) Store relation lanes by the target's `id`. | R185, FR-QRY-05 AC-19, FR-LNK-03 AC-24 |
| AP-1509 | **The card on a board.** Board D1 shows pills and an author chip but no rule for which `On cards` attributes become pills or the footer chip, the text of an empty value (`No rating`), or the card's menu. The Tasks card (R43) has a status checkbox and a task menu. | The universal card without a checkbox: relation values in `columns` go to the footer as link chips, other kinds are pills in `columns` order; an empty value shows the pill `No <attribute name as written>` in `--faint` (`No Rating`); tags as grey `#tags`; the body's first two lines. `More actions`: `Open`, `Move to` › drop-target lanes, and on multi-value boards `Also add to` › lanes. The lane's `New` control is `New <Type> in <lane>`. | (b) Empty values show no pill. (c) The name lower-cased as on the board (`No rating`): locale-fragile for user content. | R187, FR-QRY-05 AC-12, FR-QRY-08 AC-2 |
| AP-1510 | **A drop on an excluded lane.** Board D1 calls the hatched lane "a drop target" but not what the user sees after the card leaves the view. | The drop writes the value; the card leaves the board and the live region says `Moved "<title>" to <lane>. It no longer shows in this view.`; `Move card to next lane` can target it too. No Undo for card moves in Q2 (the Tasks Kanban has none either). | (b) Excluded lanes aren't drop targets (then why draw them). (c) Ask before writing. | R187, FR-QRY-05 AC-16 |
| AP-1511 | **The editor's rows.** Board C: no Sort row "when opened from a view", Group by / Lanes / On cards for Board, Show fixed. It doesn't say whether the editor opened from a block or `query/<name>` keeps its Sort row (both now have the sort popover), whether the Board rows show for Table/List, what `Limit` does on a board, or whether Show is locked outside the tab. | The Sort row goes from the editor everywhere (the sort is set on the view: tab, block or query page, plan §1.4); `Group by`, `Lanes`, `On cards` show only with Board; `Limit` is hidden with Board; Show is locked only when opened from the tab; the usage notice counts the tab: `Used on the <plural> page and <n> notes.` | (b) Keep the Sort row in the editor opened from a block or query page. (c) Lock Show everywhere for a query that is a view. | R189, FR-QRY-01 AC-4 (changed), AC-12 |
| AP-1512 | **The view menu's entry points and the toolbar.** Board E opens the menu from the selected tab's ▾ or a right-click; a `tab` can't hold a nested button for VoiceOver, and the keyboard path isn't drawn. The toolbar's `⋯` (`View actions`) is drawn but its items are only named for `Reset order`. The text and tag filters on a view tab: saved or not. | ⇧F10 on a focused view tab opens the menu (the app's existing menu key, as `Query actions`), the selected tab has `aria-haspopup="menu"`; the toolbar `⋯` opens the same items plus `Reset lane order` on boards with `lane_order`. `Filter <plural>…` and `Filter by tag` narrow the shown results, aren't saved, and reset when the tab changes. | (b) No `⋯` in the toolbar; the menu only from the tab. (c) Keep the filter text per tab while the page is open. | R186, FR-QRY-07 AC-3, AC-7 |
| AP-1513 | **Machine-local state across renames.** Widths (D-1767), folds and the last tab are keyed by query name, and a rename would lose them. | The rename job moves the `queryColumnWidths`, `boardFolded` and `typeViews.lastTab` entries to the new name; an external rename leaves them unused (ignored, not deleted). | (b) Lose them on a rename. (c) Key them by a hidden id stored in the query file. | R190, FR-QRY-07 AC-8, FR-STO-07 AC-10 |
| AP-1514 | **Reordering columns on a view's table.** On `All <plural>` headers drag and ⌥←/⌥→ reorder columns (D-1244). The boards don't say whether a view's table (or a block's) can, and D-1771 allows no new shortcuts. | A header drag on a view's table and in a block reorders and writes the query's `columns` once; ⌥←/⌥→ on a focused header do the same (the type page's existing keys, not new ones). | (b) Reorder only through the Columns menu order (uncheck, check). (c) Header drag only, no keys. | R188, FR-QRY-07 AC-3 (no criterion yet: added once decided) |
| AP-1515 | **Strings the boards don't give.** Board B's reasons cover one other type and `this`, not several or all types; D-1763's "broken notice" for a view whose types changed has no text; `All books` (board) vs `All Schůzky` (today, plural as written); D-1764 says `<Type> page`, board G says `Books page`; `Used on` for the type page; the reason order when both apply. | R192's texts: `Shows {type}, not {thisType}`, `Shows several types, not only {thisType}`, `Shows all types, not only {thisType}`, `Needs the note it is used on` (the type reason first when both apply), `This view shows {types}, not only {thisType}. Edit view to fix it.`, `All {plural}` and `{plural} page` with the plural as written, `Used on the {plural} page and {count} notes.`, the `Used on` chip `{plural} page` first; the excluded-lane texts of board D1/D2. | Other wording; lower-casing the plural as on the boards. | R186, R192, FR-QRY-07 AC-5, AC-12, FR-QRY-06 AC-23, AC-24, NFR-OTH-02 AC-21 |
| AP-1516 | **How D-1774 is measured.** "Renders in ≤ 225 ms p95" and "a drag shows within 100 ms" don't say from which event, what "lanes virtualised" bounds, or whether the 100 ms waits for the write. | From the tab selection to the visible cards painted (`board-request` → `board-ready`), 20 runs on the reference vault plus a generated 500-card type; at most 150 card elements in the DOM; the 100 ms is from the drop event to the card in the target lane's DOM, before the write completes (optimistic; a refused write moves it back). Report-only until the v1.0 release gate (as D-940). | (b) Measure the 100 ms after the write. (c) A DOM bound per lane (e.g. 40). | NFR-PERF-07 AC-3, AC-4 |
| AP-1517 | **The old placeholders.** The type page has aria-disabled `Filter`, `Group`, `Add view` (`Coming in v1.0`, D-233) and Type settings a Views section with disabled `Add view` / `Edit` (types.md FR-TYP-01 AC-8). Q2 builds views on the page itself. | Remove all five: `+` replaces `Add view`; filters and grouping live in views (the editor); Type settings has no Views section (views are managed on the page). Their R3 rows and catalog descriptions go. | (b) Keep a read-only Views list in Type settings. (c) Keep `Filter` and `Group` as shortcuts that open `New view`. | FR-QRY-07 AC-17, types.md FR-TYP-09 AC-8, FR-TYP-01 AC-8, app-shell R3 |
| AP-1518 | **Changed AC tests.** "Existing criteria this slice changes" lists the tests that change. | Approve them as one decision (as D-1447, D-1252); each changes in the commit that builds Q2, with `AC-Test-Change: slice Q2 builds views on type pages (FR-QRY-07); approved-by: owner`. | (b) Approve each separately at build time. | the table above |

---
---

# Part two: slice Q2.1, per-usage settings and trash (0.4.0 feedback)

Slice **Q2.1** (feedback `docs/feedback/q2-v040.md`, owner 2026-11-19; decisions D-1835…D-1837, BRD v1.198), released with Q2's fixes as **0.4.1** before Q2-T (D-1837). It changes what Q2 (part one above) built:

- **F1, a bug.** The toolbar `⋯` (`View actions`) opened its menu past the window's right edge. Fixed by a failing regression test first, `bug_q21_fr_qry_07_view_menu_stays_in_the_window` (no decision needed); FR-QRY-07 AC-19 states the rule for every menu and popover of views.
- **F2, D-1835.** `Move to trash` in a view's menu also removes its tab: one `views:` write plus the trash move, one Undo (8 s) restoring both. Notes that embed the query keep D-1435's trashed state with `Restore`; a query trashed elsewhere while listed in `views:` keeps its trashed tab. Amends D-1435 for views and FR-QRY-07 AC-11.
- **F3, D-1836.** Each **usage** (a tab on a type page, a block in a note) keeps its own `sort` and `columns` in the vault (the tab in its `views:` entry, the block in its fence) and its own column widths on this Mac. The query file's `sort` and `columns` are the **defaults** for a usage with none of its own; filters, `group_by`, `lanes` and `lane_order` stay shared. Amends D-1437, D-1444, D-1766, D-1767.

**Status: approved, 2026-11-19.** The shapes and edge cases D-1836 left open, AP-1519…AP-1532 at the end of this part, are decided as proposed: D-1838…D-1851 (BRD v1.199). Where a criterion names an AP, its proposal is the decision. Contract: `docs/contracts/v1-views.md` part two (CP-10…CP-21 → D-1852…D-1863); the contract review's AC fixes are D-1864 (the trailer wording, the rule for tabs of a type file that can't be written, FR-QRY-07 AC-19, AC-23, AC-24, FR-QRY-01 AC-14 (b), R197, R199 and FR-UX-03 AC-52).

**Scope.**
- **FR-QRY-07**: menus inside the window (F1); trash removes the tab (F2); a tab's own sort and columns in `views:` (F3).
- **FR-QRY-01**: sort per usage (header click, ⇧-click, the sort popover) in blocks; the query page sets the defaults.
- **FR-QRY-05**: columns, widths, On cards and folds per usage.
- This part's pieces of FR-FMT-06 (the fence), FR-FMT-07, FR-FMT-12, AR-07, FR-LNK-03, FR-SYN-02, FR-SYN-03, FR-SYN-06, FR-STO-07, FR-QRY-09, FR-TPL-04, FR-UX-03 (palette), NFR-OTH-02.

Reference tables R194…R200.

**Out of scope.** Inline (unsaved) fences stay as D-1810: no sort, no resize, no usage settings. `All <plural>` is not a usage: its sort (`typeSort`), widths (`typeColumnWidths`) and `columns` (the type file's, D-1240) are unchanged. Slice Q2-T. A usage's own `view`, `limit`, filters or lanes (AP-1530, AP-1525).

**Risk tiers.** Q2.1 moves writes from query files into **type files and notes**, which hold far more of the user's data:
- a tab's sort or columns rewrite the type file's `views:` key;
- a block's sort or columns rewrite lines inside a fence in a note (and its `modified:`, D-55);
- trashing a view writes the type file and moves the query file, and Undo reverses both.

So the top risk is again **T1, data loss**: a `views:` write that loses a tab, another tab's settings, an unknown item key or another line of the type file; a fence write that touches the `saved:` line, a comment or unknown line of the fence, a container prefix (`> `, list indentation), another block or another byte of the note; a trash whose Undo doesn't give back the exact bytes; any of these over an external change. Those criteria are marked **(T1)** and check bytes, mtime and inode. Next is **T2, silently wrong data**: a usage that shows the query's order or columns when it has its own (or the reverse), two blocks of one query sharing what should be separate, a broken usage value that silently drops rows or columns, NFC/NFD names or keys that split a usage. Marked **(T2)**.

**Test layers** as in part one. New test files (proposal for the contract): L1 `packages/doc/test/query_usage.ac.test.ts` (the fence bytes, `@tegg/doc`, D-82) and `app/test/views_usage_model.ac.test.ts` (effective values, R197's routing, usage keys); L4 `crates/tegg-schema/tests/ac_views_usage_type_file.rs` (the `views:` items), `crates/tegg-core/tests/ac_views_usage.rs`, `crates/tegg-jobs/tests/ac_views_usage_jobs.rs`; L5 `app/webkit/views_usage.ac.test.ts`, `app/webkit/views_menus.ac.test.ts` (F1); L6 `app/e2e/views_usage.ac.test.ts`. The bug test `bug_q21_fr_qry_07_view_menu_stays_in_the_window` lives in `app/webkit/views_menus.ac.test.ts` (L5) with a twin in `app/e2e/views_usage.ac.test.ts` (L6).

**Test clock** as in part one (1,440 × 900, sidebar open, `cs`, Europe/Prague, `2026-11-19T10:00:00+01:00`), except that `ui-state.json` holds no `usageColumnWidths` or `usageFolded` key either.

**Fixture.** Base: `tests/fixtures/vaults/views/` unchanged. Part-two criteria that say **overlay** copy the base, then the overlay `tests/fixtures/vaults/views-usage/` (new, synthetic, D-50; README there), then `new-empty/.tegg/`. The overlay replaces `book.yml` (its `views:` becomes a block list in which `Přečtené 2026` has its own sort and columns, lines 13…20) and adds `Pages/Knihy na cesty.md` (five fences, R200). The base can't take them: Q2's tests assert `Used on` of `Přečtené 2026` and the line-13 flow `views:` (see the overlay README).

| Short | Path | Notes |
| --- | --- | --- |
| book.yml (overlay) | `.tegg/types/book.yml` | lines 13…20: `views:` / `  - Rozečtené` / `  - name: Přečtené 2026` / `    sort:` / `      - { by: rating, order: asc }` / `      - { by: title, order: asc }` / `    columns: [author, rating, finished, genres]` / `  - Výborné knihy`; `attributes:` on line 21 |
| Cesty | `Pages/Knihy na cesty.md` | id `…30`, modified `2026-11-05T09:00:00+01:00`; block 1 (lines 10…14) `Přečtené 2026` with `sort: { by: title, order: asc }`, `columns: [author]`; block 2 (18…20) `Přečtené 2026` plain; block 3 (24…29) `Rozečtené` with `# jen hodnocení`, `columns: [rating]`, `x-poznámka: úzký sloupec`; block 4 (33…38) `Výborné knihy` with a broken two-level `sort` (`by: neznámý`); block 5 (41…43) `Výborné knihy` plain, inside the callout `> [!note] Na cestu` (line 40) |

Expected bytes after writes go to `tests/fixtures/queries-files/expected/views-usage/` (README there), written by the test author once AP-1519…AP-1532 are decided. The criteria below give the changed lines.

**Shared definitions.** A **usage** is one place that shows a saved query: a **tab** (one entry of a type file's `views:`) or a **block** (one reference fence `saved: <name>` in a note, a template included). The query page `query/<name>` is not a usage: it shows and sets the **defaults** (AP-1523). A usage's **own** value is a `sort` or `columns` stored in its entry or fence; its **effective** value is its own valid value, else the query file's effective value (R138, R185). **One minimal write** as in part one; for a note it is one autosave of the editor (FR-EDT-08) changing only the fence lines named and `modified:` (D-55).

---

## Existing criteria this slice changes (part two)

Not edited here. Each test changes in the commit that builds Q2.1, with `AC-Test-Change: slice Q2.1 builds per-usage settings and trash (D-1835, D-1836); approved-by: owner` (AP-1532; wording as D-1851, D-1864). "Moves to the query page" means: the same steps and expected bytes, run on `query/<name>` instead of the tab or block, where they still write the query file (AP-1523).

| Criterion | Test(s) | Change | By |
| --- | --- | --- | --- |
| FR-QRY-07 AC-11 (trash keeps the tab; D-1435) | `app/webkit/views_tabs.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_07_ac11_trashed_views_keep_their_tab` | `Move to trash` **from the view's menu** now removes the tab and writes `views:` (D-1835). The runtime `Odložené` part, `Restore` on a trashed tab and the not-found part after a final delete stand, for queries trashed elsewhere | FR-QRY-07 AC-20…AC-22 |
| FR-QRY-07 AC-3 (`Columns` on the `Přečtené 2026` tab writes the query file) | `app/webkit/views_tabs.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_07_ac3_a_view_tab_shows_its_query` (expected `prectene-2026-columns-genres.yml`) | the Columns step now writes `book.yml`'s `Přečtené 2026` item and leaves the query file untouched. The `Columns` step with its expected bytes moves to the query page; the rest stands | FR-QRY-07 AC-24 |
| FR-QRY-07 AC-18 (header drag on a tab and in a block writes the query's `columns`; the tab follows the block) | `app/webkit/views_tabs.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_07_ac18_columns_reorder_by_header_drag` (expected `prectene-2026-columns-reordered.yml`) | a drag on a tab writes its item, in a block its fence; the tab no longer follows the block. The drag and its bytes move to the query page; Title fixed, ⌥←/⌥→ inert and the no-op drop stand | FR-QRY-07 AC-24, FR-QRY-05 AC-24 |
| FR-QRY-07 AC-8 (rename: "its widths and the remembered tab follow the new name") | `fr_qry_07_ac8_rename_patches_views` (L4 `crates/tegg-jobs/tests/ac_views_jobs.rs`, L5 `views_tabs.ac.test.ts`) | widths are per usage keys (R198); the L5 check of `queryColumnWidths` becomes the usage keys. The `views:` bytes (plain names) stand | FR-LNK-03 AC-25, FR-STO-07 AC-11 |
| FR-QRY-01 AC-9 (the popover on the `Přečtené 2026` tab writes the query file) | `app/webkit/views_sort.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_01_ac9_sort_popover_writes_each_change_once` (expected `prectene-2026-sort-*.yml`) | on a tab the popover writes the item. Steps (a)…(e) and their bytes move to the query page; the labels, `+ Add sort`, `Clear` and "never offers a used column" stand | FR-QRY-07 AC-23, FR-QRY-01 AC-14, AC-15 |
| FR-QRY-01 AC-10 (sort file shapes, starting with ⇧-click on `Výborné knihy`) | `crates/tegg-core/tests/ac_views.rs`, `app/webkit/views_sort.ac.test.ts` `fr_qry_01_ac10_sort_file_shapes` | the L4 part (`query_apply`) stands; the L5 part moves to `query/Výborné knihy` and `query/Podle žánru` | FR-QRY-01 AC-15 |
| FR-QRY-01 AC-11 (header click on the tab writes the query file; "the block in Čtení follows within 1 s") | `app/webkit/views_sort.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_01_ac11_header_click_and_shift_click` (expected `prectene-2026-click-*.yml`, `-shift-finished.yml`) | moves to the query page, where Čtení's block (no own sort) still follows; on the tab the steps write the item (FR-QRY-07 AC-23). `aria-sort`, markers and `All Books` stand | FR-QRY-01 AC-15 |
| FR-QRY-01 AC-12 (the editor for a view: `On cards` › `Change…` writes the query's `columns`) | `app/webkit/views_sort.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_01_ac12_the_editor_for_a_view` | with AP-1525's proposal `Change…` from the tab writes the item; with AP-1523's the notice gains a second line. The `Group by` and `Table` commits (query file) stand | FR-QRY-05 AC-26, FR-QRY-01 AC-15 |
| FR-QRY-05 AC-18 (`boardFolded["Podle žánru"]`, folds per query) | `app/webkit/views_board.ac.test.ts`, `app/e2e/views.ac.test.ts` `fr_qry_05_ac18_folding_rows_is_machine_local` | with AP-1526's proposal folds are per usage (`usageFolded["page:podle žánru"]` on the query page, a tab or block key elsewhere) | FR-QRY-05 AC-27 |
| FR-QRY-05 AC-23 (widths per query, shared by tab and blocks) | `app/webkit/views_sort.ac.test.ts`, `app/e2e/views.ac.test.ts` `fr_qry_05_ac23_widths_per_query_shared_by_tab_and_blocks` | superseded by D-1767 as amended: widths are per usage; the tab and the other block keep theirs. The resize keys, Title's 160 px minimum and the relaunch stand | FR-QRY-05 AC-25 |
| FR-STO-07 AC-10 (`queryColumnWidths["Přečtené 2026"]`, `boardFolded["Podle žánru"]`; renaming moves them) | `app/webkit/views_writes.ac.test.ts`, `app/e2e/views.ac.test.ts` `fr_sto_07_ac10_view_state_is_machine_local` | the keys become R198's; `typeViews.lastTab` stands | FR-STO-07 AC-11 |
| FR-SYN-03 AC-30 ("a sort change and a header click" refused on `Přečtené 2026.yml`) | `crates/tegg-core/tests/ac_views.rs`, `app/webkit/views_writes.ac.test.ts` `fr_syn_03_ac30_view_writes_check_the_base` | on a tab these now write `book.yml` (alert `views.changedOutside`); on the query page the query-file refusal stands | FR-SYN-03 AC-31 |
| FR-SYN-06 AC-48 (each sort change and header click writes the file its criterion names) | `app/e2e/views.ac.test.ts`, `app/webkit/views_writes.ac.test.ts` `fr_syn_06_ac48_only_view_actions_write` | the files named change (tab → type file, block → note); trash writes `book.yml` too. The read-only tour stands | FR-SYN-06 AC-49 |
| FR-UX-03 AC-51 (the keyboard tour's `Add sort level` … Esc "one write", checked by the file bytes) | `app/webkit/views_a11y.ac.test.ts` `fr_ux_03_ac51_views_keyboard_only` | that write is now `book.yml`'s `Podle autora` item, not `Podle autora.yml` | FR-QRY-07 AC-23 |
| AR-07 AC-9 (`views` "an optional flow or block list of strings"; a non-string item is unreadable) | `crates/tegg-schema/tests/ac_views_type_file.rs` `ar_07_ac9_views_is_an_optional_version_1_key`, and FR-QRY-07 AC-12 (`fr_qry_07_ac12_odd_views_and_broken_views`) only if it asserts that a mapping item is unreadable | with AP-1521's proposal a mapping item with a string `name` is valid; other non-string items stay unreadable | AR-07 AC-10 |
| queries.md R140 (Reference: "`saved: <name>` (one line; other lines kept and ignored)"; "Nothing else ever changes its bytes"); queries.md FR-QRY-05 AC-3 (Columns in a block "commits `columns` … to the query file"; D-1437) | `app/webkit/queries_block.ac.test.ts`, `crates/tegg-core/tests/ac_queries.rs` `fr_qry_05_ac3_columns_menu_per_query` | `sort:` and `columns:` in a reference fence are read (R195), and a block's sort and Columns write its fence. AC-3's steps move to `query/Úkoly z této schůzky` (the query file, unchanged bytes); the L4 part stands. `fr_fmt_06_ac5_reference_fence_keeps_other_lines` stands (its lines aren't `sort` or `columns`) | FR-QRY-05 AC-24, FR-FMT-06 AC-7 |
| queries.md FR-QRY-05 AC-6 (a header click in Porada 7's block writes `sort:` to the query file; a second fence follows within 1 s; D-1444) | `app/webkit/queries_block.ac.test.ts` `fr_qry_05_ac6_header_click_sorts`; `crates/tegg-core/tests/ac_queries.rs` `fr_qry_05_ac6_header_click_sorts` | the click writes Porada 7's fence; the second fence (Porada 14) doesn't follow. The L5 steps move to the query page (D-1494's second fence then follows, as written); the L4 part (`query_apply`) stands | FR-QRY-01 AC-14 |
| queries.md FR-SYN-06 AC-44 (each "header sort, Columns change … writes exactly R138's / R140's files") | `app/e2e/queries.ac.test.ts`, `app/webkit/queries_*.ac.test.ts` `fr_syn_06_ac44_only_query_actions_write` | a block's header sort and Columns now write the note (R195) | FR-SYN-06 AC-49 |
| Reference rules of part one: R186 (`Columns` "writes the query's `columns`"), R188 `Writes`, R189 `On cards`, `Usage notice`, R190 `queryColumnWidths`, `boardFolded`, R184 `Shape` | the tests above | read with R194…R199 | this part |
| `tests/fixtures/queries-files/expected/views/README.md` (the step lists of FR-QRY-01 AC-9, AC-11 and FR-QRY-07 AC-3, AC-18 name the tab or block) | — | its text names the query page; the expected files keep their bytes. A README text change needs the `Fixture-Change:` trailer | the rows above |

Not expected to change: FR-QRY-07 AC-1…AC-10, AC-12…AC-17 (plain names in the base `views:`), FR-QRY-05 AC-10…AC-22 (lanes, drags, `lane_order` and the lanes switch stay shared), FR-QRY-06 AC-23…AC-25, FR-FMT-07 AC-32, AC-33, queries.md FR-QRY-06 AC-5…AC-7, AC-15, FR-FMT-07 AC-30, FR-TPL-04 AC-1 and FR-SYN-03 AC-29 (usage controls of a newer or unreadable query stay disabled, R194).

---

## Reference tables (part two)

### R194. Usage settings (D-1836; AP-1522, AP-1523, AP-1525, AP-1530)

| Setting | A tab | A block | `query/<name>` | Shared by every usage |
| --- | --- | --- | --- | --- |
| `sort` | own, in its `views:` item (R196) | own, in its fence (R195) | the query file's: the default | |
| `columns` (Table columns; On cards on a board, AP-1525) | own, in its item | own, in its fence | the query file's: the default | |
| column widths | own, machine-local (R198) | own, machine-local | own, machine-local | |
| folded rows (horizontal board) | own, machine-local (AP-1526) | own, machine-local | own, machine-local | |
| `types`, `match`, `filters`, `limit`, `view`, `group_by`, `lanes`, `lane_order`, `title` | | | | yes (D-1836; `view`, `limit`: AP-1530) |

| Rule | |
| --- | --- |
| Effective value | a usage's own **valid** value, else the query file's effective value (R138, R185: `sort` missing = Modified ↓; `columns` missing = R130's effective columns of the single type). An own value replaces the query's **whole** value: levels and columns are never merged |
| Broken own value | an own `sort` or `columns` that R185 would call broken (a level whose `by` isn't valid for the query's types, a non-mapping item, a non-list `columns`): the query's effective value is used, the usage shows R141's notice `The setting sort can't be read, so its default is used.` (`columns` likewise), and nothing is rewritten until the user changes that setting there |
| Unknown column keys | an own `columns` entry that isn't a column of the query's types is kept and not shown, as R138 (`columns: [neznámý, author]` shows Author) |
| First change | the first sort or column change on a usage without its own value starts from the effective (the query's) value and writes the **whole** result as the usage's own value |
| Equal values | an own value equal to the query's stays own (written, shown as own); only `Use the query's sort` / `Use the query's columns` removes it (AP-1522) |
| `sort: []` | as D-1806: zero levels, title then path |
| Read-only and unreadable queries | a usage of a `version` > 1 query: its sort and column controls are `aria-disabled` with `Made by a newer version of Tegg. Read-only.` (R186; the own values still apply); of an unreadable query: R141's unreadable state, no controls |
| Type file that can't be written (D-1864) | a tab of a type file that is Newer (`version` > 1) or invalid: its sort button, header click / ⇧-click / keys, sort popover, `Columns`, header drag, `Use the query's …` and `On cards` › `Change…` are `aria-disabled` with the reason `Remove` has (FR-QRY-07 AC-12 (e)); its own values still apply; resizing and folding still work (machine-local); nothing is written |
| Not usages | `All <plural>` (D-1762, D-1767: `typeSort`, `typeColumnWidths`, the type file's `columns`), inline fences (D-1810), fences in `.trash/` notes (shown with their own values, never written) |

### R195. Usage settings in a fence (FR-FMT-06; D-1836; AP-1519, AP-1520)

````markdown
```query
saved: Přečtené 2026
sort: { by: title, order: asc }
columns: [author]
```
````

| Rule | |
| --- | --- |
| Keys | `sort` and `columns`, top-level keys of the fence body (column 0 after any container prefix), with R185's values and read rules. `saved:` stays the reference (R140). Every other line (comments, unknown keys such as `x-poznámka`, `view:`, `filters:`) is kept byte for byte and ignored (R140) |
| Write style | as R185: `sort` with one level `sort: { by: title, order: asc }`, with two or more `sort:` then one `  - { by: …, order: … }` line per level; `columns` one flow line; D-230 quoting; NFC |
| Place (AP-1519) | a present key is replaced in place (its line or its block of lines, R185's range rules). A missing key is inserted after `saved:`, in the order `saved`, `sort`, `columns` (after `sort` when it is present). Removing an own value (R197 `Use the query's …`) removes its line or block |
| Bytes kept | the fence markers (```` ``` ```` or `~~~`, their length), the info string as written (`query meta`), the `saved:` line, container prefixes (`> `, list indentation; new lines get the prefix of the `saved:` line), the note's line endings and every byte outside the replaced lines |
| How it is written (AP-1520) | through the open editor: one transaction (`QueryCtl.setSource`, v1-queries §3.2), one undo step, one autosave (FR-EDT-08) whose `modified:` follows D-55; nothing else of the note changes |
| Where it can't be written (AP-1520) | a block with no editor of its note (the read view, a note in the Trash view, a block inside an embedded note): its sort button, header clicks, ⇧-clicks, header drags and `Columns` are `aria-disabled` with `Open the note to change how this block shows.`; resizing still works (machine-local) |
| Earlier fences | a reference fence written before 0.4.1 by hand with `sort:` or `columns:` lines now uses them (R140 ignored them) |

### R196. Usage settings in `views:` (R184 additions; AR-07; D-1836; AP-1521)

```yaml
views:
  - Rozečtené
  - name: Přečtené 2026
    sort:
      - { by: rating, order: asc }
      - { by: title, order: asc }
    columns: [author, rating, finished, genres]
  - Výborné knihy
```

| Rule | |
| --- | --- |
| Items | a name (a string, as R184) or a mapping with `name` (a non-blank string, resolved as R184) and optional `sort` and `columns` (R185 values). A mapping without a string `name` makes the whole `views` unreadable (R184 odd values). Other keys of an item are kept and ignored |
| Write style | while every item is a plain name: R184's one flow line. When any item has own settings: a block list, `  - <name>` for plain items and `  - name: <name>` followed by `    sort: …` and `    columns: […]` (that order; a multi-level `sort` as `    sort:` and `      - { by: …, order: … }` lines) for the others. The write switches back to the flow line when the last own setting goes |
| Minimal rewrite | a `views` write replaces the key's lines. An item whose value didn't change keeps its own lines byte for byte (as `filters` items, D-1436), its unknown keys and comments included; a changed item is re-emitted with its unknown-key lines kept after the known ones; full-line comments between items go (AP-1521) |
| Repeats | a name listed twice (any case, NFD) is one tab with the **first** item's settings; `Remove` removes every copy (R184) |
| Version | an optional shape of version 1; `CURRENT_VERSION` stays 1. Tegg 0.4.0 reads a mapping item as an unreadable `views` (only `All <plural>`, no write) (AP-1521) |

### R197. What each action writes (D-1836; AP-1522…AP-1525)

| Action | View tab | Block in a note | `query/<name>` | `All <plural>` (unchanged) |
| --- | --- | --- | --- | --- |
| Header click, ⇧-click, ⏎ / Space / ⇧⏎ on a header (R188 rules) | the tab's item `sort` (`book.yml`) | the fence's `sort:` (the note) | the query file's `sort` (Q2) | `typeSort` (machine-local) |
| Sort popover: add, remove, reorder, column, order, `Clear` | the item `sort` | the fence `sort:` | the query file | — |
| `Use the query's sort` (sort popover; only when the usage has the `sort` key, valid or broken, D-1856) | removes the item's `sort` | removes the fence's `sort:` | not offered | — |
| `Columns` menu: check, uncheck | the item `columns` | the fence `columns:` | the query file's `columns` | the type file's `columns` (D-1240) |
| `Use the query's columns` (Columns menu; only when the usage has the `columns` key, valid or broken, D-1856) | removes the item's `columns` | removes the fence's `columns:` | not offered | — |
| Header drag (D-1798) | the item `columns` | the fence `columns:` | the query file | the type file (D-1244) |
| `New property…` in `Columns` | the type file (FR-TYP-03), then the item `columns` (a second write) | the type file, then the fence | the type file, then the query file | the type file |
| Editor `On cards` › `Change…` (AP-1525) | as `Columns` on the tab | as `Columns` in the block | the query file | — |
| Resize, ⌫ on a handle, `Reset column widths`; fold a row | machine-local, the tab's key (R198) | the block's key | the page's key | `typeColumnWidths` |
| Editor `Done` (title, `Show`, filters, `View`, `Group by`, `Lanes`, `Limit`) | the query file (shared) | the query file | the query file | — |
| Lanes switch, lane drag, `Reset lane order` | the query file (shared, D-1836) | the query file | the query file | — |
| Card drag, `New <Type> in <lane>` | the object (part one) | the object | the object | — |

Every write in this table is **one** minimal write of the file named (the `New property…` row two), refused on an external change (FR-SYN-03), and writes nothing when the result equals what is on disk. A value removed by `Use the query's …` that leaves an item with only `name` turns it back into a plain name (R196).

The sort popover shows its scope as its first line: `This tab's sort`, `This block's sort`, or on the query page `Default for tabs and blocks without their own sort`. The Columns menu likewise: `Columns of this tab`, `Columns of this block`, `Default for tabs and blocks without their own columns` (R199).

### R198. Machine-local state per usage (FR-STO-07; D-1836; AP-1526)

In `ui-state.json`, never in the vault. A **usage key** is a string:

| Usage | Key | Example |
| --- | --- | --- |
| Tab | `tab:<type key>/<query name key>` | `tab:book/přečtené 2026` |
| Block | `block:<note key>/<query name key>#<n>`; note key `id:<frontmatter id>`, or `path:<vault path NFC>` when the note has no `id`; `n` = 1-based place among the note's reference fences of that query, document order, nested fences included | `block:id:01JB5V00000000000000000030/přečtené 2026#2` |
| Query page | `page:<query name key>` | `page:přečtené 2026` |

The query name key is the `name_key` of R184 / D-1818 (NFC, lower case).

| Key | Holds |
| --- | --- |
| `usageColumnWidths[<usage key>][<column key>]` | widths in px; R130's numbers and limits |
| `usageFolded[<usage key>]` | the folded lane ids of a horizontal board |

`typeViews.lastTab` stays (part one). Q2's (0.4.0) `queryColumnWidths` and `boardFolded` are no longer read or written; they stay in the file as they are (AP-1526). The query rename moves every usage key of the old name to the new one (as D-1797). An external rename, a note without `id` that is renamed, and a block moved past another block of the same query leave keys unused or swapped (AP-1526).

### R199. Commands and strings (FR-UX-03, NFR-OTH-02; AP-1531)

Commands (palette only, no shortcut, `needsVault: true`, section `view`):

| Id | Title | Listed on | Does |
| --- | --- | --- | --- |
| `sort.useQuery` | `Use the query's sort` | a view tab or a selected saved-query block that has the `sort` key in its item or fence (valid or broken; D-1856, D-1864) | as the popover button (R197) |
| `columns.useQuery` | `Use the query's columns` | a view tab or a selected saved-query block that has the `columns` key in its item or fence (valid or broken; D-1856, D-1864) | as the Columns menu item (R197) |

Catalog keys: `sort.scope.tab` `This tab's sort` · `sort.scope.block` `This block's sort` · `sort.scope.default` `Default for tabs and blocks without their own sort` · `sort.useQuery` `Use the query's sort` · `columns.scope.tab` `Columns of this tab` · `columns.scope.block` `Columns of this block` · `columns.scope.default` `Default for tabs and blocks without their own columns` · `columns.useQuery` `Use the query's columns` · `query.block.usageNotEditable` `Open the note to change how this block shows.` · `query.editor.perUsage` `Sort and columns are set on each tab and block.` · `views.trashFailed` `“{name}” couldn't be moved to the trash. The view is back on the page.` · `cmd.useQuerySort` `Use the query's sort` · `cmd.useQueryColumns` `Use the query's columns`. Reused: `queries.trashed` (`Moved “{name}” to the trash`, the Undo toast), `views.changedOutside`, `query.block.brokenKey`, `query.block.readOnly`.

### R200. Expected results on the overlay (T2; test clock, `cs`)

| Where | Expected |
| --- | --- |
| `type/book` | tabs as R193 |
| Tab `Přečtené 2026` (own `rating ↑`, `title ↑`; own columns) | rows Cizí přístavy, Čarovná mapa, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Kniha o čaji, Zahrada v dešti. **(C)** `en-US`: Čarovná mapa, Cizí přístavy, Mapa bez severu, Šest cest k moři, Sto zimních dní, Tiché město, Kniha o čaji, Zahrada v dešti. Headers `Title ↑²`, `Author`, `Rating ↑¹`, `Finished`, `Genres`; sort button `Rating ↑` `+1` |
| `query/Přečtené 2026` | R193's `Přečtené 2026` (the defaults: `Finished ↓` `+2`, columns Author, Rating, Finished). `Used on`: `Books page`, then Čtení 2026, Knihy na cesty |
| Cesty block 1 (own `title ↑`, `columns: [author]`) | Cizí přístavy, Čarovná mapa, Kniha o čaji, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Zahrada v dešti. **(C)** `en-US`: Čarovná mapa, Cizí přístavy, Kniha o čaji, Mapa bez severu, Šest cest k moři, Sto zimních dní, Tiché město, Zahrada v dešti. Headers `Title ↑`, `Author`; the sort icon's count `1` |
| Cesty block 2 (plain) | R193's `Přečtené 2026` rows and headers, sort count `3` |
| Cesty block 3 (`Rozečtené`, own `columns: [rating]`) | R193's lanes and cards; every card has only the Rating pill (Reading: `Good`, `No Rating`, `Bad`; To read: `No Rating`, `No Rating`) and no author chip in its footer |
| Cesty block 4 (`Výborné knihy`, broken own `sort`) | Cizí přístavy, Čarovná mapa, Mapa bez severu (**(C)** `en-US`: Čarovná mapa, Cizí přístavy, Mapa bez severu) below `The setting sort can't be read, so its default is used.`; headers `Title ↑`, `Author`, `Status`, `Finished` |
| Cesty block 5 (`Výborné knihy`, plain, in the callout) | as block 4 without the notice |
| Tab `Rozečtené`, tab `Výborné knihy` | as R193 (no own settings) |

---

### FR-QRY-07 Views per type (part two)

- **AC-19** **Menus and popovers stay inside the window (F1, bug; D-136; AP-1529).** At each window size 800 × 500 (the minimum, D-136), 1,024 × 768, 1,440 × 900 and 2,560 × 1,440, with the sidebar open and collapsed, each of these opens fully inside the window: the toolbar `⋯` `View actions` on `Přečtené 2026` and on `Rozečtené` (with `Reset lane order`); the tab menu from the chevron of the last tab, from a right-click on it and from ⇧F10; the `Add view` menu; the sort popover from the toolbar and from Čtení's block header; the `Columns` menu on a tab and in a block; `More actions` and its `Move to` submenu on the last card of the rightmost lane of a runtime `Podle autora` tab; the editor (`Edit view` from a tab, `Edit query` from a block; D-1864). "Inside" means: the popup's bounding box lies within 8 px of every window edge (left ≥ 8, top ≥ 8, right ≤ width − 8, bottom ≤ height − 8, ± 0.5 px); each of its items or controls, scrolled into view inside the popup, is the element `elementFromPoint` returns at its centre (no ancestor clips it, the board's sideways scroller included); the page gets no horizontal or vertical scroll from it. Placement: below the opener, left-aligned with it; when its right edge would pass width − 8 it is right-aligned with the opener's right edge (opens leftwards), then clamped to the 8 px margins; when it doesn't fit below it opens above the opener, and when it fits on neither side it goes on the side with more room with its height limited to that room, scrolling inside. A context menu does the same from the pointer. A submenu opens to the right of its item, else to its left. With Čtení scrolled so its block header is 40 px above the window's bottom, the block's sort popover opens upwards. Resizing the window while one is open leaves no part outside once the resize ends (it closes or is placed again). The regression test for the reported case is `bug_q21_fr_qry_07_view_menu_stays_in_the_window`: on `type/book`, `Přečtené 2026` selected, at 1,440 × 900 and at 800 × 500, the toolbar `⋯` menu's right edge is ≤ width − 8 and `Edit view` is hit by `elementFromPoint` at its centre; it is written first and committed red. *(L5 for the matrix; L6 once for the reported case in the built app)* Test: `fr_qry_07_ac19_view_menus_stay_in_the_window`
- **AC-20** **Move to trash from the view's menu removes the tab (D-1835; R197; AP-1528; T1).** On `type/book`, `View actions` › `Move to trash` on `Výborné knihy` (from the chevron, a right-click, ⇧F10 or the toolbar `⋯`): (1) writes `book.yml` once, line 13 only: `views: [Rozečtené, Přečtené 2026]`; (2) then moves `.tegg/queries/Výborné knihy.yml` to `.trash/.tegg/queries/Výborné knihy.yml` with the same bytes and inode; in that order, and nothing else is written. The tab is gone, `Přečtené 2026` (the previous tab) is selected, the toast `Moved “Výborné knihy” to the trash` with `Undo` shows for 8 s, `queries` lists 8 queries, and `Add view` doesn't offer it. A runtime note with `saved: Výborné knihy` is not written and its block shows `The query “Výborné knihy” is in the trash.` with `Restore`. On the overlay, trashing `Přečtené 2026` replaces lines 13…20 by the one line `views: [Rozečtené, Výborné knihy]` (its item and settings go with it); Čtení and Cesty are not written. With a `version: 2` `book.yml` (or an unreadable `views`), `Move to trash` in the view menu is `aria-disabled` with the reason `Remove` has (FR-QRY-07 AC-12 (e)) and nothing is written. *(L4 for the bytes; L5; L6 once)* Test: `fr_qry_07_ac20_trash_from_the_view_menu_removes_the_tab`
- **AC-21** **One Undo restores both; failures leave nothing half done (D-1835; AP-1528; T1).** (a) `Undo` in the toast (or ⌘Z while the page has the focus) within 8 s moves the file back (same bytes) and writes `book.yml` back to its exact previous bytes: on the base fixture byte-identical to the fixture; on the overlay byte-identical to the overlay, the `Přečtené 2026` item's lines 15…19 included. The tab is back at its place and selected; two writes in total (the move, the type file). (b) After the 8 s the toast is gone; `Restore` in the Trash view (or in a block) brings the query back but not the tab, and `Add view` › `Show a saved query` offers it again. (c) `book.yml` changed on disk without `vault:changed`: the trash is refused before anything moves; no write, no move, the alert `"Books" changed outside Tegg. The views weren't changed.` (d) The move fails (the fake core's `query_trash` returns `Io`): the `views:` write is reverted with its returned version as base, so `book.yml` equals its bytes before; the tab is back; the alert `“Výborné knihy” couldn't be moved to the trash. The view is back on the page.` (e) Undo when `book.yml` changed since the trash: the query is restored, the tab isn't, the alert `views.changedOutside`. *(L4 for (a), (c) bytes; L5 with the fake core for (d), (e))* Test: `fr_qry_07_ac21_trash_undo_and_failures`
- **AC-22** **A query trashed elsewhere keeps its tab (D-1835).** `Move to trash` on the `queries` row `Výborné knihy`, from `query/Výborné knihy`'s `⋯`, and a helper moving the file into `.trash/.tegg/queries/` each leave `book.yml` byte-, mtime- and inode-identical; the tab stays and shows `The query “Výborné knihy” is in the trash.` with `Restore` (FR-QRY-07 AC-11's state). With a runtime second type file listing `Výborné knihy` in `views:`, trashing it from the Books tab writes only `book.yml` and the other type page keeps a tab in the trashed state. *(L4; L5)* Test: `fr_qry_07_ac22_trashed_elsewhere_keeps_the_tab`
- **AC-23** **A tab's sort is its own (D-1836; R196, R197; AP-1522; T1).** On the base fixture, on the `Výborné knihy` tab: (a) ⇧-click on `Finished` writes `book.yml` once, line 13 replaced by the seven lines `views:` / `  - Rozečtené` / `  - Přečtené 2026` / `  - name: Výborné knihy` / `    sort:` / `      - { by: title, order: asc }` / `      - { by: finished, order: asc }`; `Výborné knihy.yml` and Čtení stay byte-, mtime- and inode-identical; `query/Výborné knihy` still shows `Title ↑` only. (b) In the sort popover (scope line `This tab's sort`), `Remove` on `Finished` replaces the item's sort lines by `    sort: { by: title, order: asc }` (an own value equal to the query's stays, AP-1522). (c) `Use the query's sort` (or the palette's `Use the query's sort`) writes `views: [Rozečtené, Přečtené 2026, Výborné knihy]` again: `book.yml` equals the fixture byte for byte. On the overlay tab `Přečtené 2026` (R200): a click on `Finished` replaces lines 16…18 by `    sort: { by: finished, order: asc }`, and line 19 (`columns`) and every other line stay. On the base fixture, `+ Add sort` in the `Rozečtené` board tab's sort popover appends the first column not used at another level, ascending, to the query's levels and writes them as the `Rozečtené` item's own `sort` in one write (expected `types/book-rozectene-sort-add.yml`); cards inside lanes are ordered by it (D-1864). Each step is one write and redraws within 300 ms; the blocks and the query page don't change. *(L5; L4 for the bytes; L1 for the model)* Test: `fr_qry_07_ac23_tab_sort_is_its_own`
- **AC-24** **A tab's columns are its own (D-1836; R197; T1).** On the base fixture, on the `Přečtené 2026` tab, `Columns` (scope line `Columns of this tab`) › `Genres` writes `book.yml` once, line 13 replaced by the five lines `views:` / `  - Rozečtené` / `  - name: Přečtené 2026` / `    columns: [author, rating, finished, genres]` / `  - Výborné knihy`; the query file and Čtení untouched; Čtení's block keeps three columns. Then dragging the `Finished` header before `Author` writes `    columns: [finished, author, rating, genres]`; `Use the query's columns` returns `book.yml` to the fixture's bytes. `New property…` with the Number property `Stran` (key `stran`) adds the attribute to `book.yml` (one write, expected `types/book-new-property-stran-1.yml`) and then appends `stran` to the item's `columns` (a second write, expected `types/book-new-property-stran-2.yml`) (D-1864). On the overlay, `Columns` on `Přečtené 2026` shows `Genres` checked and unchecking it replaces line 19 by `    columns: [author, rating, finished]` only. *(L5; L4 for the bytes)* Test: `fr_qry_07_ac24_tab_columns_are_its_own`
- **AC-25** **Reading and keeping `views:` items (R196; AP-1521; T1, T2).** The overlay's tabs read as R200. Runtime variants, each keeping `book.yml`'s bytes until the user changes something: (a) a mapping item without `name` (`- sort: { by: title }`): `views` unreadable, only `All Books`, `Add view` `aria-disabled` with `The views setting in .tegg/types/book.yml can't be read. Fix it in the file to change views.`; (b) `sort: sideways` in the `Přečtené 2026` item: the tab shows the query's sort and the notice `The setting sort can't be read, so its default is used.`; (c) an item key `x-barva: modrá` and a comment line inside the `Přečtené 2026` item stay byte for byte through a sort change of `Výborné knihy`'s tab, and the key stays (the comment goes, R196) through a sort change of `Přečtené 2026`'s own tab; (d) `Přečtené 2026` listed twice with different settings: one tab with the first item's settings; `Remove` removes both items; (e) an item `name: "Čtu, až bude čas"` (runtime query of that name) is written quoted; (f) an NFD `name` and an NFD `by` resolve as their NFC forms and are written NFC on the next change. A plain base `views:` is never rewritten into a block list by anything but an own setting. *(L4; L5)* Test: `fr_qry_07_ac25_views_items_read_and_kept`
- **AC-26** **Rename, Duplicate and Remove carry the settings (AP-1524; T1).** On the overlay: (a) `Rename…` `Přečtené 2026` → `Přečtené letos` runs the query rename job, which changes `book.yml` line 15 to `  - name: Přečtené letos` and Cesty's lines 11 and 19 and Čtení's line 11 to `saved: Přečtené letos`; the `sort:` / `columns:` lines of the item and of block 1 stay byte for byte; the usage keys of R198 move to the new name (`tab:book/přečtené letos`, `block:id:01JB5V00000000000000000030/přečtené letos#1`, …); Undo restores every byte. (b) `Duplicate` on the `Přečtené 2026` tab inserts after line 19 an item equal to lines 15…19 with the name `Přečtené 2026 (2)` (its own sort and columns copied, widths not), and selects it. (c) `Remove from Books page` on `Přečtené 2026` replaces lines 13…20 by `views: [Rozečtené, Výborné knihy]`; adding it back with `Show a saved query` writes a plain name (the settings are gone with the item). *(L4 for the bytes; L5)* Test: `fr_qry_07_ac26_rename_duplicate_remove_with_settings`

### FR-QRY-01 Sort per usage (part two)

- **AC-14** **A block's sort is its own (D-1836; R195, R197; AP-1520; T1).** On the base fixture, in Čtení's `Přečtené 2026` block: (a) a click on `Rating` writes Čtení once (one autosave): the line `sort: { by: rating, order: asc }` inserted after line 11 and line 6 `modified: 2026-11-19T10:00:00+01:00`; every other byte unchanged; `Přečtené 2026.yml` and `book.yml` byte-, mtime- and inode-identical; the `Přečtené 2026` tab still shows `Finished ↓` `+2`. (b) ⌘Z right after it, with the focus still on the block's header (or in the note's text), restores the fence's lines (one more autosave; the query block passes ⌘Z to the editor's history, D-1862, D-1864). (c) ⇧-click on `Finished` after (a) replaces the inserted line by `sort:`, `  - { by: rating, order: asc }`, `  - { by: finished, order: asc }`. (d) The block's sort popover (scope `This block's sort`) changes and `Use the query's sort` remove the `sort:` lines, so Čtení's body equals the fixture's body. On the overlay: a click on `Author` in block 1 replaces line 12 by `sort: { by: author, order: asc }` and keeps line 13; block 2 keeps the query's order; a click on `Finished` in block 5 inserts `> sort: { by: finished, order: asc }` after line 42 (the callout prefix kept). Opened in the read view, from the Trash view, or inside an embed, the block's sort button is `aria-disabled` with `Open the note to change how this block shows.`, header clicks do nothing and nothing is written. *(L5; L1 for the fence bytes (`@tegg/doc`, D-82); L6 once for a real click)* Test: `fr_qry_01_ac14_block_sort_is_its_own`
- **AC-15** **The query page sets the defaults (AP-1523; T1, T2).** On the base fixture, on `query/Přečtené 2026`, the sort popover's first line is `Default for tabs and blocks without their own sort`, and FR-QRY-01 AC-9's and AC-11's steps write the query file exactly as their expected files (`prectene-2026-sort-*.yml`, `prectene-2026-click-*.yml`); after each, the `Přečtené 2026` tab and Čtení's block (no own sort) show the new order within 1 s and write nothing. On the overlay, the same click on `query/Přečtené 2026` changes Cesty's block 2 within 1 s, while the tab (own sort) and block 1 (own sort) keep their order. `Columns` on the query page writes the query file's `columns` (the defaults; scope `Default for tabs and blocks without their own columns`). The editor opened from any usage still writes the query file (filters, View, Group by, Lanes, Limit; shared): adding the filter `rating: Excellent` from Cesty's block 1 leaves 3 rows in every usage of `Přečtené 2026`, each in its own order and columns. The editor's notice shows `query.editor.perUsage` (`Sort and columns are set on each tab and block.`) below the usage notice when the query has two or more usages. *(L5; L4 for the bytes)* Test: `fr_qry_01_ac15_query_page_sets_the_defaults`
- **AC-16** **Effective values and broken own values (R194; T2; (C)).** On the overlay, Cesty's block 4 shows R200's rows with the notice and `Výborné knihy.yml` and Cesty stay untouched by opening, running and drawing it. A click on `Title` there (the only level of the effective sort) flips it and replaces lines 35…37 by `sort: { by: title, order: desc }`. Runtime fences: `columns: [neznámý, author]` shows Title and Author and keeps `neznámý`; `sort: []` orders by title, then path. A block of a `version: 2` query has its sort and Columns controls `aria-disabled` with `Made by a newer version of Tegg. Read-only.`, and its own fence values still apply. A reference fence written before 0.4.1 with a hand-written `sort: { by: title, order: desc }` now sorts by it (R195). *(L4; L5)* Test: `fr_qry_01_ac16_effective_and_broken_usage_values`

### FR-QRY-05 Columns, widths, On cards and folds per usage (part two)

- **AC-24** **A block's columns are its own (D-1836; R195, R197; T1).** On the base fixture, in Čtení's `Přečtené 2026` block, `Columns` (scope `Columns of this block`) › `Genres` inserts `columns: [author, rating, finished, genres]` after line 11 (one autosave, `modified:` per D-55), the tab keeps three columns, the query file is untouched. Starting from the fixture instead, dragging `Finished` before `Author` in the block inserts `columns: [finished, author, rating]` after line 11. With an own `sort:` present, `columns:` goes after it. On the overlay, `Columns` › `Rating` in block 1 replaces line 13 by `columns: [author, rating]`; `Use the query's columns` removes line 13 and block 1 shows Author, Rating, Finished. *(L5; L1 for the fence bytes; L4 for the query file's bytes)* Test: `fr_qry_05_ac24_block_columns_are_its_own`
- **AC-25** **Widths per usage (D-1836 amends D-1767; R198; AP-1526).** On the overlay, dragging `Resize Title` to 200 px in Cesty's block 2 makes Title 200 px there only: block 1, Čtení's block, the `Přečtené 2026` tab and `query/Přečtené 2026` keep R130's default; `ui-state.json` gets `usageColumnWidths["block:id:01JB5V00000000000000000030/přečtené 2026#2"].title = 200` once on release. Resizing Title to 300 px on the tab writes `usageColumnWidths["tab:book/přečtené 2026"].title = 300`, on the query page `usageColumnWidths["page:přečtené 2026"]`. No vault file changes. After a relaunch each width is kept; with a fresh Application Support each is R130's default. Moving block 3 above block 1 (a different query) keeps block 2's width; `Reset column widths` on a usage clears only its key. *(L5; L6 for the relaunch)* Test: `fr_qry_05_ac25_widths_per_usage`
- **AC-26** **On cards per usage (AP-1525; T1).** On the overlay, Cesty's block 3 draws R200's cards (Rating pill only, no author chip), while the `Rozečtené` tab and `query/Rozečtené` draw R193's (author chip and Rating). `Edit query` from block 3 shows `On cards` `Rating`; `Change…` › `Author` replaces line 27 by `columns: [rating, author]` in one autosave (lines 26 and 28 kept), and the query file is untouched. From the tab, `Edit view` › `On cards` › `Change…` writes the `Rozečtené` item's `columns`; from `query/Rozečtené` the query file. `Switch lanes` in block 3 writes `Rozečtené.yml`'s `lanes` (shared, D-1836) and the tab's board turns horizontal within 1 s. *(L5; L4 for the query file; L1 for the fence bytes)* Test: `fr_qry_05_ac26_on_cards_per_usage`
- **AC-27** **Folds per usage (AP-1526).** With `Podle žánru` as a runtime tab and on `query/Podle žánru`: `Collapse Román` on the tab leaves the row open on the query page; `ui-state.json` gets `usageFolded["tab:book/podle žánru"]` with `option:Román`; a relaunch keeps it; no vault file changes. *(L5; L6 for the relaunch)* Test: `fr_qry_05_ac27_folds_per_usage`

### FR-QRY-09 Live usage settings (adds to AC-6, AC-7 above)

- **AC-8** **Own settings follow external changes (T2; NFR-PERF-08).** On the overlay: another program changing the `Přečtené 2026` item's sort in `book.yml` to `sort: { by: title, order: desc }` reorders the open tab within 2 s; changing the query file's `sort` reorders Čtení's block and Cesty's block 2 and leaves the tab and block 1 as they are; editing Cesty's line 12 while Cesty is closed shows on its next open, and while it is open reloads it by the editor's external-change rule (editor.md) and redraws block 1. None of this writes anything. *(L5; L4 for the watcher; L6 once with the helper)* Test: `fr_qry_09_ac8_usage_settings_follow_external_changes`

### FR-FMT-06 The fence with usage settings (adds to queries.md AC-4…AC-6)

- **AC-7** **`sort:` and `columns:` in a reference fence (R195; AP-1519; T1).** `@tegg/doc` reads a reference fence's `sort` and `columns` with R185's rules and writes them with R195's: for each case the result is byte-exact against `tests/fixtures/queries-files/expected/views-usage/`: insert into a plain fence; replace a one-line `sort` by a list and back; remove (`Use the query's …`); a `~~~query` fence; the info string `query meta`; a fence in a list item (indentation kept); the callout fence of block 5 (`> ` added to the new lines); block 3 (its comment and `x-poznámka` lines kept); a CRLF copy of Cesty; an NFD `saved:` value, which is never rewritten. The `saved:` line, the fence markers and every byte outside the changed key are unchanged; each result parses with the `yaml` npm package (YAML 1.2) to the intended `saved`, `sort`, `columns`, and `micromark` reads it as one code block with info `query`. *(L1; L3: the Rust `query_fences` reader reads the same `sort` and `columns` from the cases' expected files)* Test: `fr_fmt_06_ac7_fence_usage_keys`

### FR-FMT-07 Round-trip (adds to AC-32, AC-33)

- **AC-34** **Notes and type files with usage settings round-trip (T1).** Opening and saving the overlay's `book.yml` through every type op other than the views op (a new attribute, `columns`, a description) keeps lines 13…20 byte for byte; opening Cesty and moving the cursor through its five blocks writes nothing; an edit in its first paragraph changes only that paragraph and `modified:`; a card drag in block 3 never writes Cesty. Property tests: random type files with `views:` in flow and block style, plain and mapping items, unknown item keys, comments, CRLF and NFD, and a random usage change: every line outside the `views` key is byte-identical, unchanged items keep their lines, the result parses to the intended list, and a no-op writes nothing; random notes with random reference fences (nested, `~~~`, prefixes, CRLF) and a random usage change: only the changed key's lines in that one fence change. *(L4 for the type file; L1 and L2 for notes (`@tegg/doc`))* Test: `fr_fmt_07_ac34_usage_settings_round_trip`

### FR-FMT-12 NFC in usage settings (adds to AC-12)

- **AC-13** **Names, keys and usage keys are NFC (T2).** A `views:` item name, a fence's `saved:` value, a `by` value and a `columns` key typed in NFD resolve as their NFC forms (one tab, one usage, one column); every `views:` and fence write is NFC (an NFD value the user didn't change keeps its bytes, as FR-FMT-12 AC-12); R198's usage keys are NFC, so an NFD and an NFC spelling of `Přečtené 2026` never get two width entries. *(L4; L1; L5)* Test: `fr_fmt_12_ac13_usage_settings_are_nfc`

### AR-07 Versioned type definitions (adds to AC-9)

- **AC-10** **Mapping items in `views` are version 1 (R196; AP-1521).** `tegg-schema` reads `views` items as a string or a mapping with a string `name` and optional `sort` and `columns`; such a file with `version: 1` is `Ok`, never `Newer`; `CURRENT_VERSION` stays 1; a mapping without a string `name` gives `views_unreadable`. Every type op other than the views op leaves the `views` block byte-identical. New, starter and built-in type files still have no `views`. *(L4)* Test: `ar_07_ac10_views_items_are_version_1`

### FR-LNK-03 Renames reach usage settings (adds to AC-24)

- **AC-25** **The query rename job keeps usage settings (T1).** As FR-QRY-07 AC-26 (a): the job patches only the `name:` value of a mapping item (flow or block style kept) and only the `saved:` line of each fence, with its base check, backup and Undo; a type file whose item changed on disk since the scan stops the job before any write. After the job's report `done` (and after its Undo), the UI moves R198's keys of the old name to the new one in one `ui_state_set`. *(L4; L5)* Test: `fr_lnk_03_ac25_rename_keeps_usage_settings`

### FR-SYN-02 Atomic writes (adds to AC-11)

- **AC-12** **Usage writes are atomic (T1).** The data-safety AC-3 harness kills the process at random points during 200 alternating tab sort changes on the overlay's `book.yml` (the item's two-level sort ↔ one level, through `Core::type_patch`) and 200 alternating fence writes of Cesty (block 1's `sort:` line, its two texts from `@tegg/doc` through `Core::note_write`): each time each file equals its complete old or new bytes, and no temp file is left as a type, query or object. *(L4)* Test: `fr_syn_02_ac12_usage_writes_are_atomic`

### FR-SYN-03 / NFR-REL-02 External changes (adds to AC-30)

- **AC-31** **Usage writes never overwrite an unread version (T1).** With the file changed on disk without `vault:changed`: a tab's header click, popover change, `Columns` change, header drag and `Use the query's …` are refused with `Conflict`, write nothing, reload the tabs from disk and show `"Books" changed outside Tegg. The views weren't changed.`; a block's sort or column change in a note changed on disk follows the editor's external-change rule (the note reloads, the change isn't written over it); a trash is refused as FR-QRY-07 AC-21 (c). Same bytes with only a new mtime are no conflict (D-175). *(L4; L5)* Test: `fr_syn_03_ac31_usage_writes_check_the_base`

### FR-SYN-06 Minimal writes (adds to AC-48)

- **AC-49** **Each usage action writes one file once (T1).** In the built app on the overlay: opening every tab, Čtení, Cesty and every `query/<name>`; opening and closing (Esc) every sort popover, Columns menu and view menu; resizing and folding; a relaunch: every vault file stays byte-, mtime- and inode-identical. Then each header click, ⇧-click, popover change, `Columns` change, header drag and `Use the query's …` writes exactly one file once: on a tab `book.yml`, in a block its note, on the query page the query file; never a second file (except `New property…`, R197). `Move to trash` from a view menu writes `book.yml` once and moves one file; its Undo writes `book.yml` once and moves it back. In L5 the fake core counts the same writes. *(L6; L5)* Test: `fr_syn_06_ac49_each_usage_action_writes_one_file`

### FR-STO-07 Machine-local usage state (adds to AC-10)

- **AC-11** **Widths and folds per usage live in Application Support only (R198; AP-1526).** After FR-QRY-05 AC-25 and AC-27, `ui-state.json` holds `usageColumnWidths` and `usageFolded` with R198's keys, written atomically; nothing under the vault is created or changed. A `ui-state.json` from 0.4.0 holding `queryColumnWidths["Přečtené 2026"].title = 200` and `boardFolded["Podle žánru"]` leaves every usage at R130's default width and unfolded, and those two keys stay in the file unchanged after a width change. *(L5; L6 once)* Test: `fr_sto_07_ac11_usage_state_is_machine_local`

### FR-TPL-04 Query blocks in templates (adds to queries.md AC-1, AC-2)

- **AC-3** **A template's usage settings are copied (AP-1527).** A runtime template `_templates/Page/Seznam knih.md` holding the fence `saved: Přečtené 2026` + `sort: { by: title, order: asc }`: a new Page made from it copies the fence byte for byte, and its block orders by title; a header click in the new note's block writes only the new note; a header click in the template (opened in the editor) writes only the template. The template counts as a usage in `Used on` (FR-TPL-04 AC-2). *(L5; L4 for the copy)* Test: `fr_tpl_04_ac3_template_usage_settings_are_copied`

### FR-UX-03 Usage commands (adds to AC-50, AC-51)

- **AC-52** **`Use the query's sort` and `Use the query's columns` (R199).** The registry has both commands with R199's titles, no shortcut, `needsVault: true`, listed only on a view tab or a selected saved-query block whose usage has that key in its item or fence, valid or broken (D-1856, D-1864; not on `query/<name>`, `All <plural>` or an inline block); each does what its R197 row says with one write. FR-UX-03 AC-7 and AC-8 pass on the overlay's `Přečtené 2026` tab and on Cesty with the sort popover and the Columns menu open. *(L1; L5)* Test: `fr_ux_03_ac52_usage_commands`

### NFR-OTH-02 Strings (adds to AC-21)

- **AC-22** **Catalog only (R199; AP-1531).** The catalog has R199's keys with R199's texts in addition to R192's; with the pseudo-locale every new visible text, tooltip and accessible name is inside `⟦ ⟧`, except user content (query names, type plurals, attribute names, object titles). *(L1; L5)* Test: `nfr_oth_02_ac22_usage_strings`

---

## Real-app tests (part two; D-382)

`app/e2e/views_usage.ac.test.ts` (built app, `TEGG_TEST=1`, temporary Application Support and a copy of the base or the overlay; keys only to Tegg, D-799): `bug_q21_fr_qry_07_view_menu_stays_in_the_window` (the reported case, at 1,440 × 900 and at the native minimum 800 × 500); FR-QRY-07 AC-20 (trash: bytes, mtime, inode; Undo); FR-QRY-01 AC-14 (a real header click in Čtení's block: one note write, the query file untouched); FR-QRY-05 AC-25, AC-27 (widths and folds after relaunch); FR-QRY-09 AC-8 (helper edits); FR-STO-07 AC-11; FR-SYN-06 AC-49 (the tour).

---

## Points for the owner (AP-1519…AP-1532 → D-1838…D-1851, decided 2026-11-19)

The owner accepted every proposal (AP-1519 → D-1838 … AP-1532 → D-1851).

D-1835, D-1836 and D-1837 settle the direction; these points settle the shapes and edge cases they leave open. Each criterion above that depends on one follows its **proposal**.

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-1519 | **The fence's shape.** D-1836: "a block in its fence … with `saved: <name>` plus its own `sort:` / `columns:`". Not given: where the lines go, their style, what happens to other lines, nested fences, and that R140 says other lines are "kept and ignored" (so a hand-written `sort:` line written before 0.4.1 would start to apply). Obsidian: its core Search plugin renders a ```` ```query ```` fence as an embedded search of the body text, so in Obsidian the extra lines only change what that search looks for; nothing is written by Obsidian, and the manual check queries.md FR-FMT-06 AC-6 should note what Obsidian shows. | Top-level `sort:` and `columns:` lines in the fence body with R185's values and write style (one level as `sort: { by, order }`, more as a block list; `columns` one flow line); a missing key inserted after `saved:` in the order `saved, sort, columns`; a present key replaced in place; removed by `Use the query's …`; every other line, the markers, the info string and container prefixes kept (new lines get the `saved:` line's prefix). Earlier hand-written `sort:` / `columns:` lines now apply. | (b) One line `usage: { sort: […], columns: […] }` (one line to patch, but a new nested shape unlike the query file). (c) Prefixed keys `x-sort:` / `x-columns:` (no clash with earlier hand-written lines, but unlike the query file). | R195, FR-QRY-01 AC-14, FR-QRY-05 AC-24, FR-FMT-06 AC-7 |
| AP-1520 | **How a block's settings are written, and where they can't be.** A block's sort or columns change is a note edit: when is it written, does it set the note's `modified:` (D-55 says every autosave does), and what happens where there is no editor (read view, Trash view, a block inside an embedded note; v1-queries §3.3 hides the block's write buttons in the read view)? | Through the open editor: one transaction (`QueryCtl.setSource`), one undo step, one autosave, `modified:` set as for any edit (D-55). Without an editor of that note, sort and column controls are `aria-disabled` with `Open the note to change how this block shows.`; resizing still works (machine-local). | (b) Write the note directly (`@tegg/doc` patch + `note_write` with base check) from anywhere, also the read view and embeds. (c) Don't touch `modified:` for a usage change (a view preference, not content): needs an exception to D-55. | R195, FR-QRY-01 AC-14, FR-FMT-06 AC-7 |
| AP-1521 | **The `views:` item's shape and AR-07.** D-1836: "a tab in the type file's `views:` entry for that view". R184 makes `views:` a flow list of names; a non-string item makes it unreadable, so Tegg 0.4.0 shows only `All <plural>` for a file with a mapping item (no write, no loss). Also: which comments survive a rewrite. | Items are a name or a mapping `{ name, sort, columns }`; while all are names, one flow line (R184); with any own setting, a block list (`  - <name>` / `  - name: <name>` + `    sort:` + `    columns:`), back to the flow line when the last setting goes. An unchanged item keeps its own lines (as `filters` items, D-1436); unknown item keys are kept; full-line comments between items go. A mapping without a string `name` makes `views` unreadable. Version stays 1 (an older Tegg degrades to `All <plural>` without writing). | (b) A separate key `view_settings:` mapping a view name to `{ sort, columns }`; `views:` stays a flow list that 0.4.0 still reads; the rename and Remove must patch two keys. (c) Bump the type file's `version` to 2: 0.4.0 then shows the whole type read-only. | R196, FR-QRY-07 AC-23…AC-26, AR-07 AC-10 |
| AP-1522 | **Going back to the query's defaults, and own values equal to them.** D-1836 says a usage without its own uses the query's; it doesn't say how a usage loses its own value, nor whether `Clear` (D-1786: writes `{ by: modified, order: desc }`) does that. | A `Use the query's sort` button in the sort popover and a `Use the query's columns` item at the end of the Columns menu (and their palette commands), shown only when the usage has its own value; each removes it in one write. `Clear` keeps its meaning (an own sort Modified ↓). An own value equal to the query's stays own until reset. | (b) `Clear` resets a usage to the query's sort (no new button; `Clear` then means something else on a usage than on the query page). (c) An own value equal to the query's is removed automatically (it then follows later query changes, which may surprise). (d) No reset in the UI; edit the file. | R194, R197, R199, FR-QRY-07 AC-23, AC-24, FR-QRY-01 AC-14, FR-UX-03 AC-52 |
| AP-1523 | **What the query page and the editor change.** D-1836 makes the query file's `sort` and `columns` the defaults but doesn't say where they are set now that tabs and blocks write their own. The editor has no Sort row (D-1795) and its usage notice says `Changes apply everywhere.` | `query/<name>` is not a usage: its header click, ⇧-click, sort popover, `Columns` and header drag write the query file (the defaults), as Q2 did, with a scope line `Default for tabs and blocks without their own sort` / `… columns`. The editor (from anywhere) keeps writing the shared keys to the query file; under its usage notice a second line `Sort and columns are set on each tab and block.` when there are 2+ usages. The query page keeps its own widths (`page:` key). | (b) The query page is one more usage with machine-local sort and columns; the defaults are set only in the editor (a Sort row comes back there). (c) The defaults can't be changed in the UI once a usage exists. | R194, R197, FR-QRY-01 AC-15, the change table (tests moved to the query page) |
| AP-1524 | **Duplicate, rename, remove and trash with settings.** D-1836 leaves them to the ACs. | Rename: the job patches only the item's `name:` and the fences' `saved:` lines; the settings stay; R198's keys move. Duplicate from a tab: the copy's item gets the original's own `sort` and `columns` (widths not copied); Duplicate from the Queries page has no usage. Remove and Trash: the item with its settings goes; Undo of a trash restores the exact bytes; `Show a saved query` adds a plain name. | (b) The duplicated tab starts from the query's defaults. (c) Remove keeps the settings somewhere for a later re-add. | FR-QRY-07 AC-20, AC-21, AC-26, FR-LNK-03 AC-25 |
| AP-1525 | **On cards and Lanes per usage.** On a board `columns` is the `On cards` list (R185), so D-1836's "columns per usage" reads as On cards per usage; but On cards is set in the editor (R189), whose commit writes the query file. D-1836 keeps `lanes` shared, though the room argument applies to it too (a tab could be horizontal, a block vertical). | On cards per usage (the same `columns` key): the editor's `On cards` row shows the opener's value and `Change…` writes where that opener's `Columns` writes (tab item, fence, or the query file from the query page), at once as the Columns menu does. Lanes stay shared as D-1836 says. | (b) On cards shared (the query file), only Table columns per usage. (c) Also `lanes` per usage (amends D-1836). | R194, R197, FR-QRY-05 AC-26, FR-QRY-01 AC-12 (changed) |
| AP-1526 | **Machine-local keys per usage.** D-1836 keys widths "by the usage" without saying how a block is identified (a note can hold two blocks of one query; notes are renamed and moved), nor what happens to 0.4.0's `queryColumnWidths` and to folds (`boardFolded`, per query today). | Usage keys `tab:<type>/<name key>`, `block:<note key>/<name key>#<n>` (note key `id:<frontmatter id>`, else `path:<path>`; `n` = place among that note's fences of the query), `page:<name key>`; `usageColumnWidths` and `usageFolded` (folds per usage too). The query rename moves them; a note rename keeps id-keyed blocks; swapping two blocks of one query swaps their widths. 0.4.0's keys are ignored and left in the file. | (b) Block key by note path only, moved by the UI after rename jobs. (c) A hidden id line in each fence (stable, but writes notes for a view preference). (d) Use 0.4.0's per-query widths as each usage's starting width. (e) Folds stay per query. | R198, FR-QRY-05 AC-25, AC-27, FR-STO-07 AC-11 |
| AP-1527 | **Templates with `saved:` fences.** A template's fence is copied into each new note (FR-TPL-04 AC-1); with usage lines the new notes inherit them. | Copied byte for byte: a new note starts with the template's own sort and columns, and from then on its block is its own usage; the template's block is a usage like any note's. | (b) Usage lines are stripped when a note is made from a template. | FR-TPL-04 AC-3 |
| AP-1528 | **Trash from a view's menu: order, failure, Undo, scope.** D-1835 says one `views:` write plus the move, one Undo; it doesn't say the order, what a failed half does, what Undo does after the type file changed, what happens when the query is a tab on two type pages, or when the type file can't be written. | `views:` first (base-checked: on `Conflict` nothing is trashed), then `query_trash`; a failed move reverts the `views:` write and shows `views.trashFailed`. Undo (toast, 8 s, or ⌘Z on the page): `query_restore`, then the previous `views:` bytes; when the type file changed since, only the query comes back. Only the current type page's entry goes; other type pages keep a trashed tab. With a Newer type file or unreadable `views`, the menu's `Move to trash` is disabled like `Remove`. Restore from the Trash view or a block doesn't bring the tab back. | (b) Move first, then `views:`. (c) Remove the entry from every type file listing the query. (d) When the type file can't be written, trash only the query (the D-1435 tab). | FR-QRY-07 AC-20…AC-22, FR-SYN-03 AC-31 |
| AP-1529 | **Where the regression test lives and what F1 covers.** F1 names the toolbar `⋯`; the same placement code serves every view popup, and D-136's minimum window is 800 × 500. | One placement rule (8 px window margin, as the object preview, previews.md R104) for every menu and popover of views and the query block (FR-QRY-07 AC-19), tested at 800 × 500, 1,024 × 768, 1,440 × 900 and 2,560 × 1,440; the bug test covers the reported toolbar `⋯` at L5 and L6. | (b) Fix and test only the toolbar `⋯`. (c) Apply the rule app-wide now (every menu outside views too). | FR-QRY-07 AC-19 |
| AP-1530 | **`view` and `limit` per usage.** D-1836 lists the shared keys (filters, `group_by`, `lanes`, `lane_order`) and the per-usage ones (`sort`, `columns`) but not `view` (List / Table / Board) or `limit` (`Show more` page size). | Both shared: set in the editor, stored in the query file. | (b) `view` per usage (a block as a List, the tab as a Table), stored like `sort`. (c) `limit` per usage. | R194 |
| AP-1531 | **New strings and commands.** The decisions give no texts for the scope lines, the reset actions, the disabled block controls, the trash failure, or the editor's per-usage note; FR-UX-03 needs palette entries for new actions. | R199's keys and texts, and the commands `sort.useQuery`, `columns.useQuery` (palette only, no shortcut, D-1771). | Other wording; no scope lines (the user can't tell what a click will change). | R199, FR-UX-03 AC-52, NFR-OTH-02 AC-22 |
| AP-1532 | **Changed AC tests.** "Existing criteria this slice changes (part two)" lists the tests that change, most by moving their steps to `query/<name>` with unchanged expected bytes. | Approve them as one decision (as AP-1518 → D-1802), each changed in the commit that builds Q2.1 with `AC-Test-Change: slice Q2.1 builds per-usage settings and trash (D-1835, D-1836); approved-by: owner`; the README text change in `expected/views/` with a `Fixture-Change:` trailer. | (b) Approve each at build time. | the change table of part two |

---
---

# Part three: slice Q2-T, Tasks on saved queries (0.5.0)

Slice **Q2-T** (plan `docs/archive/plans/q2-views-plan.md` §7; feedback `docs/feedback/q2-v041.md`), released as **0.5.0**. The Tasks page becomes a type page with views: Schedule and Kanban become saved queries (`.tegg/queries/Schedule.yml`, `Kanban.yml`) listed in `task.yml`'s `views:`. It builds on parts one and two and on [tasks.md](tasks.md) (R40…R46, D-470…D-489, D-516…D-519, D-1280…D-1291, D-1357), [capture.md](capture.md) (FR-TSK-10 AC-9…AC-12) and the contracts `docs/contracts/v1-views.md`, `docs/contracts/ms5-tasks.md`. Boards: `design/edit-note-page/TasksQSpec.dc.html` (A Schedule as a view, B Kanban as a view, C files), `TasksQSchedule`, `TasksQKanban` and their Dark variants; `Views` / `ViewsApp` for everything they share.

Decisions this part carries out:
- **D-1776** grouping by date period, for any date attribute; **D-1777** default task views written as files, `Restore default views` in Type settings; **D-1779** the Tasks page takes the type-page header and tabs, All / Today / This week go, the tag and text filters stay unsaved in the vault; **D-1780** quick add leaves the Tasks page, its tokens work in the capture window, FR-TSK-10 is reworded. Amended: D-378, D-379, D-380 (place), D-481, D-516, D-517, D-520 (the `New Task` exception), D-1282, D-1357.
- **D-1890** (F1): a wide page fills the main pane up to **1600 px**, centred beyond it. Amends D-1772.
- **D-1891** (F2): a board card shows its own type's **Preview properties** (`preview:`); `On cards` goes; a `columns` key on a board is kept and ignored. Amends D-1793, D-1844, D-1860, D-1884.
- **D-1892** (owner, 2026-11-20): every view of every type offers multi-level sort and the tag filter: the Tasks views get the sort popover, header click and ⇧-click as other views; the searchable all-of tag filter (D-518) is on every view tab **and on `All <plural>`**. **D-1893**: the tag filter is remembered **per tab on this Mac** (machine-local, survives leaving the page and a relaunch). **D-1894**: query blocks in notes don't get the tag filter. **D-1895**: on boards and the Schedule the sort orders the cards within each lane, every lane alike, the done lane included.
- **F3, a bug** (no decision): on a board grouped by a multi-value relation, a card that sits in two lanes showed the grouping attribute's link chips as unresolved. Fixed by a failing regression test first, `bug_q2t_fr_qry_07_multi_lane_card_links_resolve` (L5, `app/webkit/views_board.ac.test.ts`): on the base fixture with a runtime book `Dvě ruce` (`author: ["[[Eva Lindová]]", "[[Tomáš Rybář]]"]`, the relation allowing several values) on `Podle autora`, both of its cards show both chips in the resolved style (no `data-unresolved`, no `No note named …` description), each previews and opens its author. No criterion is needed beyond the test.

**Status: approved, 2026-11-20.** AP-1533…AP-1550 at the end of this part are decided as proposed (option a each): AP-1533 → D-1896 … AP-1550 → D-1913. Where a criterion names an AP, it carries that decision. D-1893 (tag filter per tab on this Mac), D-1894 (no tag filter in query blocks) and D-1895 (the sort orders every lane alike, the done lane included) are owner decisions, not APs: FR-TSK-04 AC-28, FR-QRY-07 AC-30, FR-STO-07 AC-12, R206 (D-1893); FR-QRY-07 AC-30, R206 (D-1894); R203, FR-QRY-01 AC-19 (D-1895). **AC fixes before the red tests** (contract `docs/contracts/v1-views.md` CP-22…CP-31 → D-1914…D-1923, owner 2026-11-20): R203's Date-time rule (D-1917) and sort note (D-1923); R207's command ids, operator keys, summary composition, `board.laneCountOf` and exact removed-key list (D-1920…D-1922); `Due date ↑` in R208 and FR-TSK-04 AC-22 (D-1922); FR-UX-08 AC-25's lane names and NFR-OTH-02 AC-23's plural list (D-1920, D-1921).

**Scope.**
- **FR-TSK-04, FR-TSK-05** on queries: the Tasks page's header, tabs and toolbar; Schedule as a board grouped by `due` period with a done lane; Kanban as a board grouped by status; drags between period lanes; the default view files and the migration of existing vaults; `Restore default views`.
- **FR-QRY-01, FR-QRY-05** additions: `group_by: { <date attribute>: period }`, `done_lane`, the card per D-1891, multi-level sort on `All <plural>` (D-1892).
- **FR-QRY-02**: the state operators that Schedule and Kanban need to hide Cancelled tasks (AP-1533).
- **FR-QRY-07**: the tag filter on every view tab and `All <plural>` (D-1892…D-1894); the default views of Task.
- **FR-TSK-10** reworded: no quick-add row; tokens in the capture window (already built: capture.md FR-TSK-10 AC-10) keep working.
- Wide pages up to 1600 px (D-1890): FR-TYP-09, FR-QRY-06.
- This part's pieces of FR-TYP-01 (Type settings), FR-QRY-08, FR-QRY-09, FR-FMT-07, FR-FMT-11, FR-FMT-12, FR-SYN-02, FR-SYN-03, FR-SYN-06, FR-STO-07, NFR-PERF-07, FR-UX-03 (palette only, D-1771), FR-UX-05, FR-UX-08, NFR-OTH-02.

Reference tables R201…R208.

**Out of scope.** The Calendar view (D-1778). Recurrence (FR-TSK-07: no badge, no `recurrence` written, D-381; the boards' `monthly` / `weekly` badges stay a v1.0 marker). The Daily Note's `Tasks due` section, the Task embed card (D-74) and the attribute panel: unchanged. The tag filter in query blocks (D-1894). A usage's own `group_by`, `lanes` or `done_lane` (shared, D-1836).

**Risk tiers.** Q2-T **writes into every existing vault once** (the migration) and moves the most-used page onto the generic board:
- the migration creates two query files and writes `task.yml`'s `views:` line in a vault the user already has, possibly synced to another Mac;
- a drag between period lanes writes or **removes** a task's `due`, or changes `status` and `completed` together;
- `Restore default views` creates files and writes `task.yml`;
- the Kanban's lane order moves from `task.yml` to `Kanban.yml`.

So the top risk is **T1, data loss**: a migration that overwrites a user's own `Schedule.yml`, writes twice (two Macs, a crash, a second open), rewrites other lines of `task.yml`, or runs on a newer or unreadable type file; a period drag that rewrites more than `due` and `modified:`, shifts a date by a time zone, or overwrites an external change; a restore that replaces a changed view. Those criteria are marked **(T1)** and check bytes, mtime and inode. Next is **T2, silently wrong data**: a task in the wrong period lane (time zones, week starts, the last day of the week, midnight), an invalid `due` counted as a date, a Done task missing from the done lane or kept after N days, a Cancelled task shown, a lane count that hides cards, a tag filter that keeps a hidden tag selected without saying so. Marked **(T2)**, checked against R208 and the brute-force oracle of FR-QRY-02 AC-8.

**Test layers** as in part one. New test files (proposal for the contract): L1 `app/test/views_tasks_model.ac.test.ts` (period bucketing, the done lane, the drop-to-value table, the task card parts), `packages/doc/test/task_period_move.ac.test.ts` (the bytes of period and done-lane drags, `@tegg/doc`, D-82); L3 `tests/fixtures/queries-files/expected-views-tasks.json` (the Q2-T keys read in TS and Rust); L4 `crates/tegg-core/tests/ac_views_tasks.rs` (`group` by period, `done_lane`, the state operators, the migration, `Restore default views`), `crates/tegg-schema/tests/ac_views_tasks_type_file.rs` (the `views:` line of `task.yml`); L5 `app/webkit/views_tasks_*.ac.test.ts`, `app/webkit/views_tag_filter.ac.test.ts`, `app/webkit/views_width.ac.test.ts`; L6 `app/e2e/views_tasks.ac.test.ts`, benchmark `app/e2e/nfr_perf_07_tasks_board.ac.test.ts`.

**Test clock.** On the tasks fixture and the `views-tasks` overlay: tasks.md's clock, `2026-10-14T12:00:00+02:00` (a Wednesday), Europe/Prague, region `cs` (week Monday–Sunday, D-329); **(W)** also `en-US` (Sunday–Saturday); **(TZ)** also `America/Los_Angeles` (03:00 the same day). On the views fixture (D-1890, D-1891, D-1892 on Books): part one's clock. Window 1,440 × 900, sidebar open, right panel closed. `ui-state.json` holds no `typeViews`, `usageColumnWidths`, `usageFolded`, `tagFilter` or `typeSort` key unless the criterion says so. **Migrations off** in tests except where a criterion turns them on (AP-1550).

**Fixtures.** Base `tests/fixtures/vaults/tasks/` (with `new-empty/.tegg/` copied in; its `task.yml` has no `views`, so it is a vault from before Q2-T). **Overlay** `tests/fixtures/vaults/views-tasks/` (new, synthetic, D-50; README there): copy the base, then `new-empty/.tegg/`, then the overlay. The views fixture `tests/fixtures/vaults/views/` (unchanged) for the Book criteria.

| Short | Path | Notes |
| --- | --- | --- |
| task.yml (overlay) | `.tegg/types/task.yml` | new-empty's plus line 11 `views: [Schedule, Kanban, Čeká na ostatní]`; `attributes:` on line 12 |
| Schedule | `.tegg/queries/Schedule.yml` | R202's bytes; tab 1 |
| Kanban | `.tegg/queries/Kanban.yml` | R202's bytes; tab 2 |
| Čeká | `.tegg/queries/Čeká na ostatní.yml` | Task, `status: Waiting`, Table, `columns: [due, priority]`; tab 3 |
| Projekty board | `.tegg/queries/Projekty podle termínu.yml` | Projekt, `group_by: { due: period }   # podle termínu`, vertical, by title; not a tab |
| Web, Stěhování, Zahrada, Kuchařka | `Projekty/<title>.md` | due 2026-10-14, 2026-10-16, none, 2026-11-30 (Web from the base) |
| T01…T19 | `Tasks/…` | tasks.md's table, unchanged |

**Shared definitions** as in parts one and two. A **period board** is a board whose `group_by` is a period mapping (R201). The **done lane** is the lane `done_lane` adds (R201). **Done-state**, **open**, **valid `due`**, **priority rank** are tasks.md R44's.

---

## Existing criteria this slice changes (part three)

Not edited here. Each test changes in the commit that builds Q2-T, with `AC-Test-Change: slice Q2-T moves the Tasks page onto views (D-1776, D-1777, D-1779, D-1780, D-1890…D-1895); approved-by: owner` (AP-1549 → D-1912). "Route only" means: the test reaches the same thing through `type/task` on the named tab (or the old route as an alias, AP-1540) and its assertions stand.

| Criterion | Test(s) | Change | By |
| --- | --- | --- | --- |
| tasks.md FR-TSK-04 AC-1 (the page: quick-add row, date filter `All`, disabled `Sort`) | `app/webkit/tasks_schedule.ac.test.ts` `fr_tsk_04_ac1_sidebar_and_palette_open_the_schedule`; `app/e2e/ms5_tasks.ac.test.ts` `fr_tsk_04_ac1_the_tasks_page_in_the_built_app`; `app/test/tasks_registry.ac.test.ts` `fr_tsk_04_ac1_routes_tasks_and_kanban_are_built` | the header, tabs and toolbar of R204; no quick-add, no date filter, a working sort button; the routes become aliases (AP-1540) | FR-TSK-04 AC-22, AC-29 |
| tasks.md FR-TSK-04 AC-2, AC-8, FR-TSK-03 AC-1, FR-TSK-09 AC-1, FR-TSK-01 AC-5, AC-7, FR-TSK-11 AC-1…AC-3, FR-TSK-04 AC-6, AC-7 (sections R41; `data-section`) | `app/webkit/tasks_schedule.ac.test.ts` (every test of the file but AC-3, AC-4, AC-5, AC-9, AC-10, AC-11, AC-12, which have rows of their own); `app/test/tasks_views.ac.test.ts` `fr_tsk_04_ac2_*`, `fr_tsk_03_ac1_priority_order_and_missing_priority_last`, `fr_tsk_09_ac1_*`, `fr_tsk_01_ac5_*`, `fr_tsk_01_ac1_the_fake_core_twin_returns_t01_to_t19` | R41's five sections become R203's period lanes (no `Overdue` / `Today · <date>` sub-groups; every day of This week shown, AP-1536); order by the view's sort (R202), which gives R41's order on the fixture (R208); the `views.ts` bucketing function is replaced by the core's `group` | FR-TSK-04 AC-23, AC-27 |
| tasks.md FR-TSK-04 AC-3 (Done collapsed, all Done tasks, `Show <n> more`, expanded state per machine) | `tasks_schedule.ac.test.ts` `fr_tsk_04_ac3_done_is_collapsed_and_remembered`, `fr_tsk_04_ac3_done_shows_50_then_show_more` | the done lane: last 7 days only (T11 leaves), no `Show more` (boards don't page); folded per usage (R206) | FR-TSK-04 AC-24 |
| tasks.md FR-TSK-04 AC-4, FR-TSK-05 AC-9 (date filters All / Today / This week) | `tasks_schedule.ac.test.ts` `fr_tsk_04_ac4_date_filters_cs`, `fr_tsk_04_ac4_date_filters_en_us`; `tasks_kanban.ac.test.ts` `fr_tsk_05_ac9_filters_apply_to_every_column`; `app/test/tasks_views.ac.test.ts` `fr_tsk_04_ac4_date_filters_cs`, `fr_tsk_04_ac4_date_filters_en_us`, `fr_tsk_05_ac9_filters_restrict_every_column` | **superseded** (D-1779): no date filters; the tag part of FR-TSK-05 AC-9 stands (`fr_tsk_05_ac9_all_selected_tags_restrict_every_column`) | FR-TSK-04 AC-28 |
| tasks.md FR-TSK-04 AC-5 (tag filter: options of open tasks within the date filter; selection remembered per machine) | `tasks_schedule.ac.test.ts` `fr_tsk_04_ac5_tag_filter`, `fr_tsk_04_ac5_a_selected_tag_without_tasks_stays_at_0`, `fr_tsk_04_ac5_the_selection_is_remembered_per_machine`, `fr_tsk_04_ac5_at_most_12_options`; `app/test/tasks_views.ac.test.ts` `fr_tsk_04_ac5_*` | options and counts from the tab's shown cards, done lane included (`#finance 2`, AP-1545); remembered per tab on this Mac (D-1893, key of R206). The combobox, the all-of rule, the 12 limit and the chips stand | FR-QRY-07 AC-30, FR-TSK-04 AC-28 |
| tasks.md FR-TSK-04 AC-9, AC-15, AC-16, AC-17 (routes `tasks`, `tasks/kanban`, `type/task`; Back between the three; `Task views` tablist; `All tasks`; header layout; `New Task` focuses quick add) | `tasks_schedule.ac.test.ts` `fr_tsk_04_ac9_opening_a_task_and_back`; `app/webkit/tasks_all.ac.test.ts` (all six); `app/webkit/tasks_header.ac.test.ts` (all four); `app/webkit/bug_ms5b_fr_tsk_04_back_keeps_the_view.test.ts` (both); `app/webkit/new_object_draft.ac.test.ts` `fr_tsk_04_ac17_*` (three) | one route `type/task`, tabs add no history (D-1790), the remembered tab (D-1765) keeps "Back returns to the same view"; tablist `Views`, `All Tasks` (AP-1540); `New Task` opens the unsaved draft `new/task` (AP-1543) | FR-TSK-04 AC-22, AC-29, FR-TSK-10 AC-13 |
| tasks.md FR-TSK-04 AC-10, FR-TSK-05 AC-8, AC-18 (keyboard: Tab from the quick-add row; ⌥←/⌥→ on cards and headings; R45 commands) | `tasks_schedule.ac.test.ts` `fr_tsk_04_ac10_keyboard_only`; `tasks_kanban.ac.test.ts` `fr_tsk_05_ac8_keyboard_moves`; `app/webkit/tasks_kanban_columns.ac.test.ts` `fr_tsk_05_ac18_*` (three); `app/test/tasks_registry.ac.test.ts` `fr_tsk_04_ac10_every_r45_command_is_in_the_palette` | the board keys of R191 (arrows, ⏎), the R207 commands; no ⌥←/⌥→ (D-1905) | FR-TSK-05 AC-22, FR-UX-03 AC-53 |
| tasks.md FR-TSK-04 AC-11, AC-12 (R46 strings; both themes) | `tasks_schedule.ac.test.ts` `fr_tsk_04_ac11_pseudo_locale_marks_every_ui_text`, `fr_tsk_04_ac12_both_themes_*`; `app/test/tasks_registry.ac.test.ts` `fr_tsk_04_ac11_r46_strings_are_catalog_keys_with_the_exact_english`, `fr_tsk_04_ac11_summary_counts_use_plural_forms` | R46 loses the keys R207 removes and gains R207's; the summary becomes `… done this week` (AP-1540) | NFR-OTH-02 AC-23, FR-UX-05 AC-25 |
| tasks.md FR-TSK-04 AC-13, FR-SYN-06 AC-20, AC-21 (browsing writes nothing; each action one file, quick-add included) | `app/webkit/tasks_no_writes.ac.test.ts` (all three); `app/e2e/ms5_tasks.ac.test.ts` `fr_tsk_04_ac13_switching_views_filters_and_menus_writes_nothing_in_the_built_app`, `fr_syn_06_ac20_a_browsing_tour_writes_nothing`, `fr_syn_06_ac21_each_action_writes_one_file`; `app/webkit/bug_v094gp_fr_syn_06_tasks_view_unchanged_writes_nothing.test.ts` | the tour of FR-SYN-06 AC-50 (tabs, folds, the tag filter write only `ui-state.json`); the quick-add action goes; a period drag is one write | FR-SYN-06 AC-50 |
| tasks.md FR-TSK-04 AC-14 (performance of `route-ready:tasks`) | `app/e2e/nfr_perf_tasks.ac.test.ts` `fr_tsk_04_ac14_tasks_views_ready_on_the_reference_vault` (and `app/e2e/perf_tasks.ts`) | superseded by NFR-PERF-07 AC-5 (marks `board-request` → `board-ready`) | NFR-PERF-07 AC-5 |
| tasks.md FR-TSK-04 AC-19…AC-21, FR-TSK-05 AC-16 (search: Schedule hides empty sections; date-filter counts; not remembered across a view switch; quick add while searching; `Filter tasks` opens `tasks`) | `app/webkit/tasks_search.ac.test.ts` (all); `app/test/tasks_search.ac.test.ts` (all) | the field is `Filter Tasks…` of R186, first in the toolbar (R204); period lanes stay while searching (as the Kanban's columns); each tab keeps its text while the page is open (D-1796); the date-filter and quick-add parts go; `Filter tasks` opens `type/task`. Matching (folded title only) and the no-match status stand | FR-TSK-04 AC-28, AC-29 |
| tasks.md FR-TSK-05 AC-1, AC-3, AC-7, AC-11, AC-12, AC-14 (columns R42; `No status` holds unknown values; Group by Status / Tag; `also in`; inline quick add in a column; 272 px cards; status chip) | `app/webkit/tasks_kanban.ac.test.ts` `fr_tsk_05_ac1_kanban_by_status`, `fr_tsk_05_ac3_kanban_by_tag`, `fr_tsk_05_ac7_no_tag_and_no_status_are_not_drop_targets`, `fr_tsk_05_ac11_new_task_in_a_column`, `fr_tsk_05_ac12_many_statuses_scroll`; `app/webkit/tasks_5b_feedback.ac.test.ts` `fr_tsk_05_ac14_no_status_chip_on_the_board_by_status`; `app/test/tasks_views.ac.test.ts` `fr_tsk_05_ac1_kanban_by_status`, `fr_tsk_05_ac3_kanban_by_tag`; `app/webkit/bug_ms5b_fr_tsk_05_column_is_a_drop_zone.test.ts` | lanes per D-1791: T15 gets its own unknown-value lane `Rozpracováno` before `No Status` (label as written, R192 `board.none`); no `Group by` tablist (tags is a view of its own, AP-1542); all of a card's tags on it instead of `also in` (D-1769); `+` opens a draft (FR-QRY-08); R187's 236 px lanes; drop label `Drop to set Status: In progress` (R192) | FR-TSK-05 AC-19, AC-21, FR-QRY-08 AC-3 |
| tasks.md FR-TSK-05 AC-2, AC-4…AC-6, AC-10, AC-13, AC-15 (drags, bytes, external change, built app, scrollbar) | `tasks_kanban.ac.test.ts` `fr_tsk_05_ac2_*`, `ac4_*`, `ac5_*`, `ac6_*`, `ac10_*`; `app/e2e/ms5_tasks.ac.test.ts` `fr_tsk_05_ac13_two_drags_write_exactly_two_files`; `app/webkit/tasks_kanban_scrollbar.ac.test.ts` | route only; AC-4…AC-6 run on the runtime tags view (FR-TSK-05 AC-21) with the same bytes; AC-13's tag drag likewise | FR-TSK-05 AC-20, AC-21 |
| tasks.md FR-TSK-05 AC-17, AC-18 (D-1357: a column drag moves the option's line in `task.yml`) | `app/webkit/tasks_kanban_columns.ac.test.ts` (all six) | **superseded**: a lane drag writes `Kanban.yml`'s `lane_order` (R185, D-1792) and never `task.yml`; `No Status` and the unknown-value lane rules of R187; palette `Move lane left` / `right` (R191) | FR-TSK-05 AC-20 |
| tasks.md FR-TSK-02 AC-6, AC-8, AC-9 (a removed or unknown status shows in `No status`; `Odloženo` cancelled in no column) | `app/webkit/tasks_type_settings.ac.test.ts` `fr_tsk_02_ac6_removing_a_used_status`, `fr_tsk_02_ac8_the_app_follows_states_not_labels`, `fr_tsk_02_ac9_missing_and_unknown_values`; `app/webkit/tasks_card.ac.test.ts` `fr_tsk_02_ac9_an_unknown_status_shows_not_a_status` | an unknown value is its own lane (D-1791); a Cancelled-state option is hidden by the state filter (AP-1533). AC-2's "Kanban follows the option order" stands while `Kanban.yml` has no `lane_order` (AP-1534) | FR-TSK-05 AC-19, FR-QRY-02 AC-9 |
| tasks.md FR-TSK-02 AC-10…AC-12, FR-TSK-03 AC-3, FR-TSK-08 AC-1, AC-2, FR-TSK-09 AC-2…AC-5, FR-TSK-01 AC-2…AC-4 (card parts R43 on `tasks` / `tasks/kanban`) | `app/webkit/tasks_card.ac.test.ts` (all but the row above); `app/webkit/tasks_5b_feedback.ac.test.ts` `fr_tsk_09_ac4_*`; `app/webkit/date_picker_surfaces.ac.test.ts` `fr_tsk_09_ac5_card_menu_opens_pick_date_and_writes_once`, `fr_tsk_09_ac5_kanban_card_menu_opens_the_same_dialog` (and its quick-add assertion at line 56); `app/webkit/previews_surfaces.ac.test.ts` `fr_lnk_08_ac7_task_card_title_previews_on_schedule_checkbox_and_more_keep_their_job`, `fr_lnk_08_ac7_task_card_title_previews_on_kanban_and_a_drag_never_previews` | route only: the task card on boards keeps R43's parts (D-1904); the date picker test's quick-add assertion goes | FR-QRY-05 AC-29 |
| tasks.md FR-TSK-10 AC-1, AC-3, AC-4, AC-6…AC-8 (the quick-add row) | `app/webkit/tasks_quick_add.ac.test.ts` (all five); `app/e2e/ms5_tasks.ac.test.ts` `fr_tsk_10_ac8_quick_add_in_the_built_app` | **superseded** (D-1780). FR-TSK-10 AC-2 and AC-5's parser table (`app/test/quick_add.ac.test.ts`) stands: it is the capture window's parser (capture.md FR-TSK-10 AC-10) | FR-TSK-10 AC-13 |
| capture.md FR-VLT-05 AC-10, AC-13, FR-VLT-05 AC-6 (⏎ on Task in the picker, palette `New Task`, `New Task` focus `Add a task…`) | `app/webkit/new_object_picker.ac.test.ts` `fr_vlt_05_ac10_enter_or_click_creates` (its Task step), `fr_vlt_05_ac13_known_type_paths_skip_the_picker` (its palette step); `app/webkit/default_type.ac.test.ts` `fr_vlt_05_ac6_new_task_and_capture_a_task_ignore_the_default` | Task opens the draft `new/task` like other types (AP-1543) | FR-TSK-10 AC-13 |
| app-shell FR-UX-03 AC-13 (focus indicator on the date filter, `Group by`, the quick-add field) | `app/webkit/focus_indicator.ac.test.ts` `fr_ux_03_ac13_no_focus_ring_after_a_pointer_click`, `fr_ux_03_ac13_keyboard_focus_shows_the_neutral_indicator`, `fr_ux_03_ac13_text_fields_show_no_outline_ring` (and `app/webkit/tasks-helpers.ts`) | those controls are gone: the steps use the `Views` tabs, the `Lanes` radios and `Filter Tasks…` | FR-UX-03 AC-53 |
| app-shell R1 rows `tasks`, `tasks/kanban`; R4 rows of R45 | `app/test/shell-tables.ts`; the registry tests that iterate R1/R4 (`app/test/registry_6a.ac.test.ts`, `pinned_registry`, `outline_registry`, `related_registry`, `graph_catalog`, `graph_panel_catalog`, `new_object_picker_registry`) only if they assert the removed commands | the two routes become aliases (AP-1540); R45's removed commands go, R207's come | FR-TSK-04 AC-29, FR-UX-03 AC-53 |
| Part one FR-QRY-07 AC-14 (the Tasks page has no `Add view`; a hand-written `views:` in `task.yml` is ignored) | `app/webkit/views_tabs.ac.test.ts`, `crates/tegg-core/tests/ac_views.rs` `fr_qry_07_ac14_which_type_pages_have_views`; `app/test/views_model.ac.test.ts` (the `hasViews('task')` assertion, line 39) | **superseded**: Task has views (D-1787's exception ends) | FR-TSK-04 AC-22 |
| Part one FR-QRY-07 AC-2 and FR-QRY-01 AC-11's last sentence (`All Books`: one machine-local level; ⇧-click acts as a click) | `app/webkit/views_tabs.ac.test.ts` `fr_qry_07_ac2_all_tab_is_the_type_page`; `app/webkit/views_sort.ac.test.ts` `fr_qry_01_ac11_header_click_and_shift_click` (its `All Books` step) | D-1892: `All <plural>` gets multi-level sort (AP-1544) and the tag filter | FR-QRY-01 AC-20, FR-QRY-07 AC-30 |
| Part one FR-QRY-07 AC-4 (c) (a new Board writes `columns: [author]`); R185 `Create`; R185 row `columns on a board`; R187 row `Card`; R189 row `On cards`; FR-QRY-05 AC-10, AC-12 (pills from `columns`: `No Rating`); FR-QRY-01 AC-12 (`On cards` `Author, Rating` with `Change…`) | `views_tabs.ac.test.ts` and `crates/tegg-core/tests/ac_views.rs` `fr_qry_07_ac4_new_view_creates_a_query_and_a_tab` (expected bytes of (c)); `app/webkit/views_board.ac.test.ts` `fr_qry_05_ac10_board_by_select`, `fr_qry_05_ac12_cards`; `app/webkit/views_sort.ac.test.ts` and `ac_views.rs` `fr_qry_01_ac12_the_editor_for_a_view`; `tests/fixtures/queries-files/expected/views/` file of AC-4 (c) (`Fixture-Change:`) | D-1891: cards from Book's `preview: [author, status]` (Status is the grouping key, so only the author chip: no Rating pill); no `On cards` row; a new board writes no `columns` (AP-1547) | FR-QRY-05 AC-28 |
| Part two FR-QRY-05 AC-26 (On cards per usage); R194, R197 rows `On cards`; R200 Cesty block 3; FR-QRY-07 AC-19 (the `Columns` menu on a board tab); FR-UX-03 AC-52 (`Use the query's columns` on a board usage) | `app/webkit/views_usage.ac.test.ts` and `crates/tegg-core/tests/ac_views_usage.rs` `fr_qry_05_ac26_on_cards_per_usage`; `app/webkit/views_menus.ac.test.ts` `fr_qry_07_ac19_*` (board parts); `views_usage.ac.test.ts` `fr_ux_03_ac52_usage_commands` (board part) | **superseded** for boards: block 3's `columns: [rating]` is kept and ignored, its cards are R193's author chip only; `columns.useQuery` isn't listed on a board usage | FR-QRY-05 AC-28 |
| Part one FR-TYP-09 AC-35, FR-QRY-06 AC-25 (wide pages: `max-width: none`; 2,248 px at 2,560 × 1,440) | `app/webkit/views_tabs.ac.test.ts` (or the file holding them) `fr_typ_09_ac35_type_page_is_wide`, `fr_qry_06_ac25_queries_pages_are_wide` | D-1890: at most 1600 px, centred; the 1,440 × 900 numbers stand | FR-TYP-09 AC-36 |
| Part one NFR-OTH-02 AC-21, part two AC-22 (exact key sets) | `app/test/views_catalog.ac.test.ts`, `app/test/queries_catalog.ac.test.ts` | the key sets grow by R207's and lose `query.editor.onCards`, `query.editor.onCardsChange` (D-1891) | NFR-OTH-02 AC-23 |
| Tests that show the Tasks page's cards, lanes or route mark on a fixture without `views:` (D-1924): capture.md FR-TSK-10 AC-12, FR-SET-03 AC-3, conversion.md FR-CNV-04 AC-2, FR-CNV-05 AC-2, FR-TAG colour surfaces, FR-HIS-01 AC-3, previews.md FR-LNK-08…FR-LNK-13 task surfaces and FR-SYN-06 AC-37, AC-42, FR-TSK-09 AC-4 quick picks, FR-NAV-03 history and swipe | `app/e2e/ms5_capture.ac.test.ts` `fr_tsk_10_ac12_the_task_on_tasks_and_in_the_inbox`; `app/e2e/previews.ac.test.ts` `fr_syn_06_ac37_…`; `app/e2e/previews_v094.ac.test.ts` `fr_syn_06_ac42_…`; `app/webkit/capture.ac.test.ts` `fr_tsk_10_ac12_…`; `settings_machine.ac.test.ts` `fr_set_03_ac3_first_day_of_week`; `task_embed_card.ac.test.ts` `fr_cnv_05_ac2_…`; `convert.ac.test.ts` `fr_cnv_04_ac2_…`; `tag_colour.ac.test.ts` (the Tasks step); `trash.ac.test.ts` `fr_his_01_ac3_task_card_menu`; `previews_behaviour.ac.test.ts` `fr_syn_06_ac37_…`; `previews_modes`, `previews_v094_default`, `previews_v094_inside` (the `tasks` / `tasks/kanban` rows); `date_quick_picks`, `history_v094`, `nav_swipe` (their Tasks steps) | route only, plus the two default task views in the vault (`withTaskViews()` / `addTaskViews()`; migrations stay off, D-1913); marks `route-ready:type/task`; `data-section` / `data-column` read as `section[data-lane]`, `data-path` as `data-board-card`. `page_width` passes through the alias unchanged | D-1924 |
| tasks.md FR-TSK-02 AC-2…AC-4, AC-13 (type settings; the Kanban and Schedule follow) and app-shell FR-UX-03 AC-13 (the old blue) | `app/webkit/tasks_type_settings.ac.test.ts` `fr_tsk_02_ac2_*`, `fr_tsk_02_ac3_*`, `fr_tsk_02_ac4_*`, `fr_tsk_02_ac13_type_file_changes_from_outside` (with `task.yml` deleted it reads the built-in statuses on `query/Kanban`); `app/webkit/focus_indicator.ac.test.ts` `fr_ux_03_ac13_no_outline_in_the_old_blue_*` | moved to the views-tasks overlay (or the inbox fixture plus the default views); lane ids of part one; `task.yml` bytes against the overlay's file | D-1924 |
| tasks.md FR-TSK-03 AC-1, FR-TSK-05 AC-1, AC-3, AC-9 (L1 of the removed `schedule` / `kanban` / `counts`), FR-TSK-04 AC-19…AC-21, FR-TSK-05 AC-16 (L1 search), FR-TSK-02 AC-1, AC-3 (their bucketing steps) | `app/test/tasks_views.ac.test.ts` `fr_tsk_03_ac1_*`, `fr_tsk_05_ac1_*`, `fr_tsk_05_ac3_*`, `fr_tsk_05_ac9_*`; `app/test/tasks_search.ac.test.ts` (all but `fr_tsk_04_ac21_catalog_has_the_filter_tasks_command`); `fr_tsk_02_ac1_*`, `fr_tsk_02_ac3_*` | **removed** (no TS function left; the order and lanes are the core's, L4, and L5 covers the criteria); FR-TSK-02 AC-1, AC-3 keep their state checks, the Schedule step uses `period.ts`, the Kanban step goes | D-1924 |
| `tests/fixtures/vaults/new-empty/` | — | **unchanged**: migrations are off in tests unless a test turns them on (D-1913) | FR-QRY-07 AC-27 |

Tests that only open `tasks` or `tasks/kanban` as a place to visit (graph, outline, previews, layout, history, pinned, related, nav-swipe, page-width tests; 45 files reference the routes) are expected to pass unchanged through the aliases of AP-1540; the test author confirms the list with `./verify coverage` and adds any that fail to this table before the build.

Not expected to change: the Daily Note `Tasks due` tests (`fr_dly_04_*`), the Task embed (conversion.md), capture.md's FR-TSK-10 AC-9…AC-12, tasks.md FR-TSK-02 AC-1…AC-5, AC-7, AC-13 and FR-TSK-03 AC-2 (type settings, `task.yml` bytes), FR-TSK-04 AC-18 (sidebar count), parts one and two's criteria not in the table.

---

## Reference tables (part three)

### R201. Query-file keys added by Q2-T (R185 additions; D-1776; AP-1533, AP-1535, AP-1536)

| Key | Rule |
| --- | --- |
| `group_by: { <key>: period }` | a one-key flow mapping whose key is an attribute of kind Date or Date-time, or `created` / `modified`, of every type of the query, and whose value is `period` (D-1776). Read only with `view: board`. Any other mapping (two keys, another value such as `month`, a key of another kind) is broken: drawn as a List with `The setting group_by can't be read, so its default is used.` (D-1442). A plain `group_by: due` stays broken as in Q2 (D-1770) |
| Period lanes | R203 |
| `done_lane: { within_days: <n>, folded: <bool> }` | valid only when every type of the query has the attribute `status` whose options carry `state` (today: Task) and `within_days` is an integer 1…366; `folded` missing = `false`. Anything else is broken (ignored, with `The setting done_lane can't be read, so its default is used.`; default: no done lane). Read only with `view: board`; kept and ignored with `list` / `table` (AP-1535) |
| `done_lane` on a period board | Done-state cards leave the period lanes and form the lane `Done`, last, after the no-value lane; it holds only Done-state cards whose **completed day** (the local date of `completed`, else of `modified`, tasks.md R44) is today or one of the `within_days − 1` days before (7 → 8 Oct…14 Oct on the clock); older Done-state cards aren't shown and aren't counted. Not a lane of `lane_order` and never dragged; `folded` is its initial fold (R206) |
| `done_lane` on a board grouped by `status` | no extra lane: each lane of a Done-state option holds only cards within `within_days` as above; `folded` applies to those lanes in horizontal mode |
| `done_lane` on any other board (grouped by tags, a select…) | Done-state cards within `within_days` stay in their lanes; older ones aren't shown |
| `state_is` / `state_is_not` (filters; AP-1533) | operators of a Select attribute whose options carry `state`; values `open`, `in-progress`, `done`, `cancelled`; a value's state is tasks.md R44's (missing, unknown → open). Offered in the editor as `state is` / `state is not` with the state names. On any other attribute: a broken filter (R139). A top-level `state_is_not` / `state_is` on the grouping attribute hides (doesn't hatch) the option lanes it excludes |
| `lane_order` on a period board | the ids `today`, `week`, `later` only (AP-1536); other values kept and ignored |
| Create order | R185's with `done_lane` after `lane_order`: `… sort, limit, view, group_by, lanes, lane_order, done_lane, columns, created, modified` |
| Write style | `group_by` and `done_lane` as one-line flow mappings; a replaced line keeps its trailing comment (D-1457) |
| `version` | stays 1; an older Tegg reads a mapping `group_by` and `done_lane` as broken keys and keeps the file (D-1442) |

### R202. The default task views and the migration (D-1777; AP-1534, AP-1538, AP-1539, AP-1550)

`Schedule.yml` (no `created` / `modified`: the same bytes on every Mac, D-1936):

```yaml
# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › Schedule.
version: 1
title: Schedule
types: [task]
match: all
filters:
  - status: { state_is_not: cancelled }
sort:
  - { by: due, order: asc }
  - { by: priority, order: asc }
limit: 50
view: board
group_by: { due: period }
lanes: horizontal
done_lane: { within_days: 7, folded: true }
```

`Kanban.yml`: the same lines with `Queries › Kanban.`, `title: Kanban`, `group_by: status`, `lanes: vertical`, `done_lane: { within_days: 7, folded: false }`. Neither file has `columns` (D-1891) or `lane_order` (AP-1534). `task.yml` gets `views: [Schedule, Kanban]` at R184's place (line 11 of new-empty's file).

| Rule | |
| --- | --- |
| When (AP-1538, D-1936) | when Tegg opens a vault whose `task.yml` exists and has **no `views` key**, and the vault has no online-only placeholders (FR-VLT-03); and when Tegg creates a vault. Without `task.yml` (not synced yet) or with placeholders: nothing is written, no notice (an old vault without `task.yml` gets the views through `Restore default views`). A `views` key of any value (`views: []`, a hand-written list) means "done": nothing is written. A `task.yml` of `version` > 1 or with an unreadable `views`: nothing is written, no notice |
| Order (T1) | (1) each query file is created **exclusively** (`free: false`); (2) then `task.yml`'s `views:` line is written (one minimal write). The `views` line is written last, so a crash before it reruns the migration on the next open. Two Macs migrating before they sync write identical query files (D-1936) |
| A name already taken (AP-1538) | when a live query resolves to `Schedule` (or `Kanban`) by D-1434's rule (NFC, case-insensitive), that file isn't written or read for content: the existing query is used as the tab. A `.trash/` copy doesn't count |
| Failures | a refused or failed create or write stops the migration where it is; files already created stay; nothing is retried in that session; the next open retries. No alert |
| Restore point | none: the migration only creates files and adds one line (FR-HIS-04 is for bulk and destructive operations) |
| Old UI state (AP-1538) | slice 5A's remembered last Tasks view becomes `typeViews.lastTab.task` (`Schedule`, `Kanban`, or `null` for All tasks); `Done` expanded becomes the Schedule tab's unfolded done lane (R206); the Kanban grouping, date filter and tag selection are dropped. The old keys stay in the file unread |
| In tests (AP-1550) | with `TEGG_TEST=1` the migration runs only when the test sets `TEGG_TEST_TASK_VIEWS=1`; the fake core never runs it unless told |

**`Restore default views`** (Type settings of Task, AP-1539): for `Schedule` then `Kanban`, (a) when no live query resolves to the name, the default file is created exclusively (a `.trash/` copy stays where it is); (b) when the name isn't in `views:`, it is inserted: `Schedule` first, `Kanban` right after `Schedule` (or first when `Schedule` isn't listed); other names keep their order. All of it is one action with one Undo (8 s toast): the created files go to the trash and `views:` gets its exact old bytes back (D-1852's `SetViewsSource`). Disabled, with the description `Schedule and Kanban are on the Tasks page.`, when both names are listed and resolve to live queries; disabled with FR-QRY-07 AC-12 (e)'s reason for a Newer `task.yml` or an unreadable `views`.

### R203. Period lanes and what a drop writes (D-1776; AP-1536, AP-1537)

"Today" is the local date of the clock in the current zone; the week is the region's (D-329): its last day is the day before the next first weekday. A value is the attribute's **valid** date: for a Date attribute only `YYYY-MM-DD` (quoted or not; an impossible date, a date-time or text is no date, tasks.md AP-414); for a Date-time attribute and `created` / `modified`, the local date in the current zone (D-104).

| Lane (id) | Label | Holds | Drop of a card writes | `New <Type> in <lane>` pre-fills |
| --- | --- | --- | --- | --- |
| `today` | `Today & overdue` for Task's `due`; `Today & earlier` otherwise (AP-1536) | valid date ≤ today | `<key>: <today>` | today |
| `week` | `This week` | tomorrow … the week's last day; one **day group** per remaining day, every one shown (empty ones as a heading-only drop target), heading the region's long weekday and day (`středa 15.` in `cs`, `Thursday 15` in `en-US`). The lane isn't shown on the week's last day | the day group under the pointer: `<key>: <that date>` | the week's last day (D-380's preset) |
| `later` | `Later` | after the week's last day | `<key>: <the first day after the week>` (next Monday in `cs`) | the first day after the week |
| no value | `Not scheduled` for Task's `due`; `No <Name>` otherwise (`No Due date`) | no valid date (absent, empty, invalid) | removes the `<key>` line (AP-1537) | nothing |
| `done` (`done_lane` only) | `Done`, hint `Completed in the last <n> days` | R201 | `status: <first Done-state option>`, `completed: <clock>` (tasks.md FR-TSK-02 AC-10's checkbox write); `due` untouched | no tile |

| Rule | |
| --- | --- |
| Out of the done lane | a drop on a period lane writes, in one write, `status: <first Open-state option>`, removes `completed`, and the target's `<key>` value (tasks.md FR-TSK-01 AC-4) |
| Same lane | a drop in the card's own lane (or own day group) writes nothing; Alt-drag acts as a plain drag (a date has one value) |
| Lanes shown | the period lanes are always shown (except `week` on its last day), empty ones too, with count `0`; the no-value lane is always shown on a period board and **is a drop target** (AP-1537; an exception to D-1791); period lanes are never hatched; the text and tag filters hide cards, never lanes or day groups |
| Order | `lane_order` orders `today`, `week`, `later` (drag by the grip, R187); the no-value lane and `done` stay last in that order and have no grip |
| Inside a lane | the view's effective sort (D-1895), the same for every lane and day group, the done lane included; then title, then path. An invalid date sorts with the empty values (AP-1536); this holds for a Date attribute in every query view, the Kanban included (D-1923) |
| The card | the grouping date stays on the card (board A: a period lane doesn't give the date); it is the only exception to D-1793's hidden grouping attribute |
| Writes | each drop is one minimal write of that object (the changed lines and `modified:`, D-230 for an appended key), refused on an external change (FR-SYN-03); dates are `YYYY-MM-DD` with no time or offset (FR-FMT-11) |
| Date-time keys (D-1917) | on a period board grouped by a Date-time attribute, `created` or `modified`, the period lanes, day groups and the no-value lane aren't drop targets and their `New <Type> in <lane>` tiles pre-fill nothing; the done lane still takes drops (status only). The drop and pre-fill columns above apply to Date attributes only |
| Live | at midnight and on a zone change the lanes are recomputed within 60 s without a write (tasks.md FR-TSK-04 AC-8) |

### R204. The Tasks page (FR-TSK-04, FR-QRY-07; D-1779, D-1890; boards `TasksQSchedule`, `TasksQKanban`; AP-1540, AP-1542, AP-1543)

| Part | Rules |
| --- | --- |
| Route | `type/task` (D-1790). `tasks` and `tasks/kanban` are aliases that replace themselves by `type/task` with the remembered tab, or the `Kanban` tab for `tasks/kanban` when `Kanban` is listed (AP-1540); no extra history entry |
| Sidebar | the entry `Tasks` (Types list without Task, D-516) opens `type/task` and is `aria-current="page"` there; its count stays tasks.md FR-TSK-04 AC-18's |
| Header | the type page's (R186): heading `Tasks`; below it the summary `<n> open · <k> overdue · <m> done this week` (plural forms; open and overdue as R44, done this week: Done-state tasks whose completed day is in the current week; filters ignored) in place of the count `<n> Tasks` (AP-1540); right of it `Type settings` (D-519) and `New Task` |
| Tabs | `tablist` `Views`: `All Tasks` (tab 0, D-1762, the plural as written, D-1799), then one tab per `views:` name (`Schedule`, `Kanban`, `Čeká na ostatní`), then `Add view`. The first open (no remembered tab) selects the **first view tab**, else `All Tasks` (AP-1540; the Tasks exception to D-1765) |
| Toolbar | as R186: `Filter Tasks…`, `Filter by tag` (on every tab, `All Tasks` included, D-1892), on boards the `Lanes` radiogroup, the sort button (R188), `View actions`; on `All Tasks` `Columns` as FR-TYP-09 |
| Gone | the quick-add row, the date filter, the `Group by` tablist, the disabled `Sort`, the `Task views` tablist, the hints `tasks.board.hint*`, `Show <n> more` in Done |
| `New Task` | opens the unsaved draft `new/task` (D-520, no exception any more): `status` To do (D-470) and nothing else pre-filled; nothing written until the first change (D-522). The same for ⌘N › Task and the palette `New Task` (AP-1543) |
| Width | D-1890 (FR-TYP-09 AC-36) |

### R205. The card on a board (D-1891; AP-1541, AP-1547)

| Part | Rules |
| --- | --- |
| Attributes | the card's own type's `preview` keys, in that order (at most 4, D-1240); a type without `preview` shows no attribute. Relations as footer link chips, other kinds as pills, an empty value as the faint `No <Name>` pill (D-1793 layout). The grouping attribute is hidden as D-1793 says, except a multi-value one with several values (D-1769) and a period grouping (R203) |
| `columns` on a board | kept in the file, the `views:` item and the fence, never read for a board, never rewritten, no notice. A board's toolbar, the editor (no `On cards` row) and the palette (`Use the query's columns` not listed for a board usage) have no way to set it. Switching the view to Table uses it again. `New view` › Board writes no `columns` |
| Several types | each card per its own type's `preview` |
| A Task card (AP-1541) | on every board (tabs, blocks, `query/<name>`) a Task card is tasks.md R43's card: the checkbox; Task's `preview` keys drawn by R43's chip rules (`status` hidden for the first option and as the grouping key, `priority` hidden for the last option, when absent and on Done, `due` as the R44 due label with the overdue highlight, FR-TSK-09); the source chip (FR-TSK-08) whether or not `source` is in `preview`; tags; the body's first two lines (not on Done); `More actions` with R43's items plus `Move to ›` (and `Also add to ›` on multi-value boards). Any other `preview` key of Task is a pill as above |

### R206. Machine-local state (FR-STO-07; D-1893; AP-1538, AP-1544, AP-1545)

| Key (proposal) | Holds |
| --- | --- |
| `tagFilter[<usage key>]` | the selected tag keys (NFC, lower case) of a tab: `tab:<type key>/<query name key>` (R198), and `all:<type key>` for `All <plural>` (D-1893) |
| `typeSort[<type key>]` | `All <plural>`'s sort, now a list of `{ by, order }` (AP-1544); a 0.4.x single value reads as one level |
| `usageFolded[<usage key>]` | as R198; on a period board the done lane's entry is `done` (folded) or `!done` (unfolded against `folded: true`) |
| `typeViews.lastTab.task` | as R190; filled once from slice 5A's last view (R202) |

The query rename moves `tagFilter` entries as D-1797 does. A selected tag no longer on any card stays a chip with `0` (D-518). The text filter stays in the page only (D-1796).

### R207. Commands and strings (FR-UX-03, NFR-OTH-02; D-1771; AP-1542, AP-1543)

Commands, palette only, no shortcut, `needsVault: true`:

| Id (proposal) | Title | Listed on | Does |
| --- | --- | --- | --- |
| `tasks.go` (kept) | `Go to Tasks` | anywhere | opens `type/task` (R204) |
| `tasks.schedule`, `tasks.kanban` (kept, D-1922) | `Show Schedule`, `Show Kanban` | when that name is in `task.yml`'s `views:` | opens `type/task` on that tab |
| `tasks.search` (kept, D-1284, D-1922) | `Filter tasks` | anywhere | focuses `Filter Tasks…` of the current tab of `type/task` (opening it when elsewhere) |
| `task.complete`, `task.setStatus` (kept) | `Complete task`, `Set task status…` | a Task card focused on any board or tab | as tasks.md R45 |
| `types.restoreDefaultViews` | `Restore default views` | `type-settings/task` and `type/task` | R202's restore |
| removed | `Group Kanban by status`, `Group Kanban by tag`, `Show all tasks`, `Show tasks for today`, `Show tasks for this week`, `Add task…`, `Move task to next column`, `Move task to previous column`, `Move column left`, `Move column right` | | the board commands of R191 replace the last four |

Catalog keys: `tasks.summaryWeek` `{open} · {overdue} · {done}`, composed as D-505 of `tasks.summary.open` `{count} open`, `tasks.summary.overdue` `{count} overdue` (both kept) and new `tasks.summary.doneWeek` `{count} done this week` (each plural; English output `15 open · 2 overdue · 1 done this week`, D-1921) · `board.period.today` `Today & overdue` · `board.period.todayEarlier` `Today & earlier` · `board.period.week` `This week` · `board.period.later` `Later` · `board.period.none` `Not scheduled` · `board.period.dropDate` `Drop to set {attribute}: {date}` · `board.period.dropClear` `Drop to clear {attribute}` · `board.done` `Done` · `board.doneHint` `Completed in the last {count} days` (plural) · `board.doneStatusHint` `Last {count} days` (plural; on a Done-state status lane) · `board.dropDone` `Drop to mark done` · `query.editor.groupByPeriod` `{attribute} · by period` · `query.editor.groupByPeriodHint` `one lane per period` · `query.editor.doneLane` `Done in its own lane, last {count} days` (plural) · `query.op.state_is` `state is` · `query.op.state_is_not` `state is not` (the YAML operator names, as every `query.op.*` key, D-1922) · `board.laneCountOf` `{ one: '{count} {name}', other: '{count} {plural}' }` (lane and day-group counts on a board of one type, with its Name and plural as written; boards of several types keep `board.laneCount`, D-1920) · `sort.scope.thisMac` `Sort of this page on this Mac` (`All <plural>`, AP-1544) · `typeSettings.defaultViews` `Default views` · `typeSettings.restoreViews` `Restore default views` · `typeSettings.restoreViewsHint` `Brings back Schedule and Kanban if they were removed or deleted.` · `typeSettings.restoreViewsNone` `Schedule and Kanban are on the Tasks page.` · `typeSettings.restoredViews` `Restored {names}` · `cmd.restoreDefaultViews` `Restore default views`. Removed (exactly these, D-1922): `tasks.title`, `tasks.summary`, `tasks.summary.today`, `tasks.views`, `tasks.view.schedule`, `tasks.view.kanban`, `tasks.view.all`, `tasks.groupBy`, `tasks.group.status`, `tasks.group.tag`, `tasks.group.overdue`, `tasks.group.today`, `tasks.filter`, `tasks.filter.all`, `tasks.filter.today`, `tasks.filter.week`, `tasks.section.today`, `tasks.section.week`, `tasks.section.later`, `tasks.section.none`, `tasks.section.done`, `tasks.hint.today`, `tasks.hint.week`, `tasks.hint.later`, `tasks.hint.none`, `tasks.add`, `tasks.add.example`, `tasks.add.due`, `tasks.add.noDue`, `tasks.add.priority`, `tasks.add.noPriority`, `tasks.add.clearDue`, `tasks.add.clearPriority`, `tasks.add.hotkey`, `tasks.add.noTitle`, `tasks.add.today`, `tasks.add.week`, `tasks.add.none`, `tasks.add.dueToday` (the capture window uses none of them), `tasks.column.add`, `tasks.column.noTag`, `tasks.column.noStatus`, `tasks.column.empty`, `tasks.column.drag`, `tasks.column.moved`, `tasks.column.cantMove`, `tasks.drop.status`, `tasks.drop.tag`, `tasks.board.hintStatus`, `tasks.board.hintTag`, `tasks.moved`, `tasks.created`, `tasks.sort`, `tasks.sort.schedule`, `tasks.sort.kanban`, `tasks.doneMore`, `tasks.newIn`, `cmd.tasks.groupStatus`, `cmd.tasks.groupTag`, `cmd.tasks.filterAll`, `cmd.tasks.filterToday`, `cmd.tasks.filterWeek`, `cmd.tasks.add`, `cmd.tasks.columnLeft`, `cmd.tasks.columnRight`, `cmd.task.moveNext`, `cmd.task.movePrevious`; R192's `query.editor.onCards`, `query.editor.onCardsChange` (D-1891). Kept: `cmd.goto.tasks`, `cmd.tasks.schedule`, `cmd.tasks.kanban`, `cmd.tasks.search`, `cmd.task.complete`, `cmd.task.setStatus`, `tasks.summary.open`, `tasks.summary.overdue`. Reused: `tasks.tagFilter` and the D-518 tag keys, `typePage.filter`, `typePage.noMatch`, the R43 `task.*` keys, `state.*`, `board.*`, `views.*`, `sort.*`. Query names, titles, option labels, tag keys, attribute names and the plural are user content.

### R208. Expected results (T2)

On the `views-tasks` overlay at the test clock (`cs`; **(W)** `en-US` in brackets):

| Where | Expected |
| --- | --- |
| `type/task` header and tabs | `Tasks`, `15 open · 2 overdue · 1 done this week` (T10 is the only Done-state task completed Mon 12 – Sun 18 Oct); tabs `All Tasks`, `Schedule` (board icon, selected on the first open), `Kanban` (board), `Čeká na ostatní` (table), `Add view` |
| `Schedule` (horizontal) | `Today & overdue` 4: Zavolat Janě (T01), Poslat rozpočet (T02), Zalít květiny (T03), Bez stavu (T14). `This week` 4 in `cs` (Thu 15 – Sun 18): `čtvrtek 15.` Koupit dárek (T04), Nákup (T19); `pátek 16.` Cizí stav (T15); `sobota 17.` empty; `neděle 18.` Úklid garáže (T05). [`en-US`, Thu 15 – Sat 17: 3, the same without Sunday.] `Later` 2: Příprava prezentace (T06), Obnovit pas (T07) [`en-US` 3: T05, T06, T07]. `Not scheduled` 5: Přečíst knihu (T08), Opravit kolo (T09), S časem (T17), Špatné datum (T16), Štítek v textu (T18). `Done` 2, folded: Zaplatit fakturu (T10), Vrátit knihy (T12). Never: T11 (completed 5 Oct, 9 days ago), T13 (Cancelled), Web, Se stavem, Bez hlavičky, Šablona, Smazaný. Sort button `Due date ↑` (D-1922) `+1` |
| `Kanban` (vertical) | `To do` 10: T01, T03, T19, T05, T06, T07, T08, T17, T16, T18; `In progress` 2: T02, T09; `Waiting` 1: T04; `Done` 2: T10, T12 (hint `Last 7 days`); `Rozpracováno` 1: T15 (unknown value, D-1791); `No Status` 1: T14. No `Cancelled` lane. No Status pill on any card |
| `Čeká na ostatní` | one row: Koupit dárek, `Due date` Thu 15 Oct, no priority |
| `All Tasks` | as tasks.md FR-TSK-04 AC-15's table (T01…T19), now with `Filter by tag` |
| Tag filter options on `Schedule` | `#doma 4`, `#práce 4`, `#finance 2`, `#čtení 1`, `#rodina 1` (T05's `Doma` and T19's NFD `doma` are `doma`; T18's inline `#rodina` counts; T10 in the done lane counts for `finance`). `#práce` leaves T01, T02 (Today & overdue), T06 (Later), T18 (Not scheduled), every lane still shown |
| `Projekty podle termínu` (vertical, as a runtime tab or `query/…`) | `Today & earlier` 1: Web; `This week` 1: `pátek 16.` Stěhování (the other three days empty); `Later` 1: Kuchařka; `No Due date` 1: Zahrada. No done lane. Cards: `Status` pill and the date (preview `[status, due]`) |
| Migration on the base fixture | creates `Schedule.yml`, `Kanban.yml` (R202's bytes), then inserts line 11 `views: [Schedule, Kanban]` in `task.yml`; the page then shows R208's Schedule and Kanban |

On the views fixture (part one's clock):

| Where | Expected |
| --- | --- |
| `Rozečtené` cards (D-1891) | Book's `preview: [author, status]` without the grouping `status`: only the author chip (Účetní ze Žižkova: `Jana Brázdová`); no Rating pill, no `No Rating`; `columns: [author, rating]` stays in the file |
| `Podle žánru` cards | the author chip; the genre pills of D-1769 where a book has several genres; `Status` pill (`Read`, …) |
| `All Books` tag filter | `#doporučené 2`, `#odloženo 1`, `#večerní 1`; `#doporučené` leaves Dům u řeky, Mapa bez severu |
| `All Books` sorted by Status ↑ then ⇧ Title ↑ | Dům u řeky, Kniha o horách, Ostrov bez jména; Noční vlak, Světla přístavu, Účetní ze Žižkova; Cizí přístavy, Čarovná mapa, Čtvrtá zima, Kniha o čaji, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Zahrada v dešti; Zápisník z Tater (unknown `Rozečteno`); Písně z dálky (no status). Headers `Status ↑¹`, `Title ↑²` |

---

### FR-TSK-04 The Tasks page on views (part three; D-1776, D-1779)

- **AC-22** **Header, tabs and toolbar (R204; boards `TasksQSchedule`, `TasksQKanban`; AP-1540; T2).** On the overlay, the sidebar entry `Tasks` (and `Go to Tasks`) opens `type/task` with R208's header and tabs, `Schedule` selected on the first open; the `tablist` is `Views`; `Type settings` and `New Task` are right of the heading as on every type page. The `Schedule` tab's toolbar holds, in order, `Filter Tasks…`, `Filter by tag`, the `radiogroup` `Lanes` (`Horizontal` checked), the sort button `Due date ↑` (D-1922) `+1`, `View actions`; there is no `textbox` `Add a task…`, no `group` `Filter` (All / Today / This week), no `tablist` `Group by`, no `tablist` `Task views`, no aria-disabled `Sort`. `Add view` works as on Books (FR-QRY-07 AC-4, AC-5); tabs reorder by drag and write `task.yml`'s line 11 once (FR-QRY-07 AC-6). Opening the page sends no write command. *(L5; L6 once)* Test: `fr_tsk_04_ac22_header_tabs_and_toolbar`
- **AC-23** **Schedule lanes (R203, R208; D-1776; AP-1536; T2, TZ, W).** The `Schedule` tab shows R208's lanes, day groups, cards, order and counts, in both zones and, for `This week` and `Later`, in both regions; each lane is a `region` named by its label, with its count; the day groups are `group`s named by their heading, and `sobota 17.` is shown empty. With the clock on Sunday 2026-10-18 (`cs`) there is no `This week` lane and Úklid garáže (T05) is in `Today & overdue`, Příprava prezentace (T06) in `Later`. At `2026-10-14T22:30:00Z` Zalít květiny (T03) is overdue (`Wed 14 Oct · Yesterday`) in Prague and due `Today` in Los Angeles; its file isn't touched. T16 (`2026-02-30`) and T17 (a date-time) are in `Not scheduled` and show `Invalid due date`. Each Task card shows its due chip (R203 `The card`). Overdue chips per FR-TSK-09 AC-2. *(L4 for `group`; L1 for the bucketing table; L5)* Test: `fr_tsk_04_ac23_schedule_lanes`
- **AC-24** **The done lane (R201; AP-1535; T2).** The `Done` lane is last, folded (a `button` `Expand Done` with `aria-expanded="false"`, count `2`, hint `Completed in the last 7 days`); expanding shows Zaplatit fakturu (T10), Vrátit knihy (T12) with checked checkboxes and struck titles; T11 is in no lane and no count. With the clock at `2026-10-16T12:00:00+02:00` T12 (modified 10 Oct) is still in it; at `2026-10-17T12:00:00+02:00` it leaves (11 Oct is then the first day). Checking Zalít květiny (T03) on its card writes tasks.md FR-TSK-02 AC-10's bytes once and the card moves to `Done` within 1 s (count `3`); unchecking it there moves it back to `Today & overdue`. Expanding writes the Schedule tab's fold to `ui-state.json` only (R206); after a relaunch it is still expanded; nothing is written to the vault. A runtime `done_lane: { within_days: 30, folded: false }` in `Schedule.yml` shows `Done` 3 unfolded (T11 back, hint `Completed in the last 30 days`); removing the key shows T10, T12 (and T11) in their period lanes by `due`, with their checkboxes checked. *(L4; L5; L6 once for the relaunch)* Test: `fr_tsk_04_ac24_the_done_lane`
- **AC-25** **Drags between period lanes write `due` once (R203; AP-1537; T1, TZ).** On the overlay's `Schedule`, each drop writes exactly one file once, through a temporary file renamed in `Tasks/` (new inode), changing only the lines named and `modified: 2026-10-14T12:00:00+02:00` (`…T03:00:00-07:00` in Los Angeles); every other byte of it and every other vault file is untouched: (a) Přečíst knihu (T08) from `Not scheduled` onto `pátek 16.` appends `due: 2026-10-16` after the last entry (D-230) and shows `Drop to set Due date: Fri 16 Oct` while dragging; (b) Obnovit pas (T07) from `Later` onto `Today & overdue` changes `due: 2026-12-01` → `due: 2026-10-14` (in Los Angeles also `2026-10-14`: the local date, never shifted); (c) Zalít květiny (T03) onto `Later` writes `due: 2026-10-19` (`cs`; `en-US`: `2026-10-18`); (d) Koupit dárek (T04) onto `Not scheduled` removes its `due:` line (`Drop to clear Due date`); (e) Poslat rozpočet (T02) onto `Done` writes `status: Done` and appends `completed: 2026-10-14T12:00:00+02:00` (`Drop to mark done`), `due` kept; (f) Vrátit knihy (T12) from `Done` onto `Today & overdue` writes `status: To do`, appends `due: 2026-10-14` (T12 has no `completed` to remove), in one write; (g) Špatné datum (T16, `due: 2026-02-30`) onto `čtvrtek 15.` replaces the value by `due: 2026-10-15`. A drop in the card's own lane or day group, outside any lane, or Esc writes nothing and the card returns; Alt-drag writes the same as a drag. The live region says `Moved "<title>" to <lane or day>`. *(L1 for the bytes (`@tegg/doc`, D-82); L4 for the write through `note_write`; L5; L6 once for a real drag)* Test: `fr_tsk_04_ac25_period_drags_write_due_once`
- **AC-26** **Schedule and Kanban are saved queries (D-379, D-1762).** `Schedule` and `Kanban` are listed on `queries` with the mark `Tasks page` (FR-QRY-06 AC-23); `Edit view` on `Schedule` opens the editor of R189 with `Show` fixed to `Task`, the filter row `Status` `state is not` `Cancelled`, `View` Board, `Group by` `Due date · by period`, the checkbox `Done in its own lane, last 7 days` (checked), `Lanes` `Horizontal`, and no `On cards` row (D-1891). Unchecking the done-lane box and `Done` writes `Schedule.yml` once, removing only the `done_lane` line and setting `modified:` (D-1898 (e)); Done-state tasks then show in their period lanes by `due`; checking it again writes `done_lane: { within_days: 7, folded: true }` at R201's place. `Duplicate` on `Kanban` creates `Kanban (2).yml` and its tab after `Kanban` (FR-QRY-07 AC-9). A note with a reference fence `saved: Schedule` draws the same period board, sized to the note column, and a drag in it writes as AC-25 (D-1773). *(L5; L4 for the bytes)* Test: `fr_tsk_04_ac26_schedule_and_kanban_are_queries`
- **AC-27** **Live and midnight (FR-QRY-09; NFR-PERF-08; T2).** With `Schedule` open: another program changing Obnovit pas's `due` to `2026-10-15` moves its card to `čtvrtek 15.` within 2 s; writing `status: Done` and `completed: 2026-10-14T10:00:00+02:00` into Zalít květiny moves it to `Done`; creating `Tasks/Nový.md` (`type: task`, `status: To do`, `due: 2026-10-14`) adds it to `Today & overdue`; changing `Schedule.yml`'s `lanes:` to `vertical` redraws the lanes as columns. With the page open at 23:59:58 on 14 Oct, after midnight the lanes are recomputed within 60 s: T03 shows `Wed 14 Oct · Yesterday`, T04 and T19 move to `Today & overdue`, `čtvrtek 15.` leaves `This week`; a `TZ` change recomputes likewise. The summary follows. Nothing is written. *(L5; L4 for the watcher)* Test: `fr_tsk_04_ac27_live_and_midnight`
- **AC-28** **The text and tag filters (D-1779, D-1892, D-1893; R206; AP-1545; T2).** On `Schedule`, `Filter Tasks…` with `za` leaves Zavolat Janě and Zalít květiny in `Today & overdue` and Zaplatit fakturu in `Done`; every other lane stays shown with `0` (R203); `cesta` shows every lane empty and the `status` `No Tasks match "cesta"`; switching to `Kanban` and back shows `za` again, leaving the page or a relaunch clears it (D-1796). `Filter by tag` lists R208's options; `#práce` leaves R208's four cards; adding `#finance` leaves Poslat rozpočet and shows `Tasks with all selected tags`. The selection is the `Schedule` tab's: `Kanban` shows its own (empty) selection; going to a note and back, and a relaunch, show `#práce` `#finance` on `Schedule` again (D-1893), stored as `tagFilter["tab:task/schedule"]`. The summary and the sidebar count ignore both filters. Typing and selecting write nothing to the vault. *(L1 for the option list; L5; L6 once for the relaunch)* Test: `fr_tsk_04_ac28_text_and_tag_filters`
- **AC-29** **Routes, history and the remembered tab (R204; AP-1540).** `tasks` and `tasks/kanban` (typed in the route test hook, from a restored window tab or a pin) show `type/task` on the remembered tab, and on `Kanban` for `tasks/kanban`; no history entry is added for the alias. Opening Zalít květiny from its card and Back returns to `type/task` on the same tab with the same scroll position, folds and tag selection. Switching tabs adds no history entry (D-1790). With a 0.4.x `ui-state.json` whose last Tasks view is `kanban`, the first open after the update shows `Kanban` (R202). `Filter tasks` from a note opens `type/task` with the focus in that tab's `Filter Tasks…`. `Go to type: Tasks` and the type chip `Type: Task` lead to `type/task`. *(L5)* Test: `fr_tsk_04_ac29_routes_and_the_remembered_tab`

### FR-TSK-05 The Kanban as a view (part three)

- **AC-19** **Lanes (R201, R208; D-1791; AP-1533; T2).** The `Kanban` tab shows R208's lanes and cards: no `Cancelled` lane (the `state_is_not: cancelled` filter hides it rather than hatching it), `Rozpracováno` as an unknown-value lane and `No Status` last, neither a drop target nor with `+`; `Done` holds only T10, T12 with the hint `Last 7 days`. A runtime `task.yml` option `Delegováno` (state `done`) gives a `Delegováno` lane after `Done`, also limited to 7 days; one `Odloženo` (state `cancelled`) gives no lane, and a task with `status: Odloženo` is on no tab but `All Tasks`. Reordering `Waiting` above `In progress` in `type-settings/task` reorders the lanes within 2 s (no `lane_order` in `Kanban.yml`, AP-1534). *(L4; L5)* Test: `fr_tsk_05_ac19_kanban_lanes`
- **AC-20** **Drags and lane order (R185, R187; D-1357 superseded; T1).** Dragging Zalít květiny (T03) from `To do` to `In progress` writes tasks.md FR-TSK-05 AC-2's bytes once (`Drop to set Status: In progress`); onto `Done` it also sets `completed`, from `Done` back to `To do` removes it. Dragging the `Waiting` lane's grip before `To do` writes `Kanban.yml` once, inserting `lane_order: [Waiting, To do, In progress, Done, Rozpracováno]` after `lanes: vertical` (every current lane except `No Status`, D-1792) and setting `modified:`; `task.yml` and every task file stay byte-, mtime- and inode-identical. `Reset lane order` removes the line. The palette's `Move lane left` / `Move lane right` do the same; `Move column left` / `right` no longer exist. *(L5; L1 for the task bytes; L4 for the query file)* Test: `fr_tsk_05_ac20_kanban_drags_and_lane_order`
- **AC-21** **Grouped by tags (D-1769; AP-1542; T1).** A runtime view `Podle štítků` (a copy of `Kanban.yml` with `group_by: tags`) added with `Show a saved query` shows lanes `čtení` 1, `doma` 4, `finance` 2 (T02, T10), `práce` 4, `rodina` 1, then `No Tags` 7 (T14, T15, T07, T09, T17, T16 and T12: on a board not grouped by status, Done-state cards within `done_lane` stay in their lanes, R201), with all of a card's tags on it (no `also in`). tasks.md FR-TSK-05 AC-4, AC-5 and AC-6's drags give the same bytes there (T04 `doma` → `práce`; T05's `Doma`; T19's NFD `doma`; Alt-drag; T18's inline `#rodina` kept with `#rodina is in the text of "Štítek v textu" and stays.`). `No Tags` isn't a drop target. *(L5; L1 for the bytes)* Test: `fr_tsk_05_ac21_grouped_by_tags`
- **AC-22** **Keyboard (D-1771; R191; AP-1542).** With only the keyboard on `Kanban`: Tab reaches the first card (Zavolat Janě); ↓/↑ move inside a lane, →/← to the nearest card of the neighbouring lane, ⏎ opens, Space on the card's checkbox completes it (tasks.md FR-TSK-02 AC-10 write); `Move card to next lane` on Zalít květiny moves it to `In progress` (one write) and skips `Rozpracováno` and `No Status`; `Complete task` and `Set task status…` work on the focused card. On `Schedule` ↑/↓ move between rows, ←/→ inside a row (R191); `Move card to next lane` on a card in `Today & overdue` moves it to `čtvrtek 15.` (the next drop target; each day group counts as one), writing `due: 2026-10-15`. ⌥← / ⌥→ on a card or a lane heading do nothing and write nothing (AP-1542). *(L5)* Test: `fr_tsk_05_ac22_keyboard`

### FR-TSK-10 New tasks without the quick-add row (part three; D-1780)

- **AC-13** **Quick add is gone; tasks come from New Task, lanes, ⌘N and the capture window (AP-1543; T1).** No tab of `type/task` has a `textbox` `Add a task…` or `[data-quick-add]`. (a) `New Task` in the header, the palette's `New Task` and ⌘N › `Task` open `new/task` with an empty title and `Status` `To do`; leaving it unchanged writes nothing; typing `Zavolat do servisu` and ⏎ creates `Tasks/Zavolat do servisu.md` once with `status: To do` and no `due` (D-470, D-522), and its card shows in `Not scheduled` within 1 s. (b) On `Schedule`, the dashed tile `New Task` of `Today & overdue` opens `new/task` pre-filled with `Due date` 14 Oct, of `This week` with 18 Oct (`en-US` 17 Oct), of `Later` with 19 Oct (`en-US` 18 Oct), of `Not scheduled` with none (R203); the done lane has none. On `Kanban`, `New Task in Waiting` pre-fills `Status` `Waiting` (FR-QRY-08). Nothing is written before the first change. (c) The capture window with type Task still parses `Zavolat kominíkovi tomorrow !high #doma` into `Due: Tomorrow`, `Priority: High`, `#doma` and writes capture.md FR-TSK-10 AC-9's bytes (capture.md FR-TSK-10 AC-10 passes unchanged); the token table of tasks.md FR-TSK-10 AC-2 passes against the capture parser. Text typed on a board is never parsed for tokens. *(L5; L4 for the first write; L1 for the parser)* Test: `fr_tsk_10_ac13_new_tasks_without_quick_add`

### FR-QRY-07 Default views and the tag filter (part three)

- **AC-27** **A new vault gets the default views (D-1777; R202; AP-1538, AP-1550; T1).** With migrations on, creating a vault writes `task.yml` as new-empty's with line 11 `views: [Schedule, Kanban]`, and `Schedule.yml`, `Kanban.yml` with exactly R202's bytes (no time stamps, D-1936); nothing else differs from new-empty. The vault opens on `type/task` › `Schedule` when `Tasks` is chosen. Reopening writes nothing. *(L4; L5 for the page)* Test: `fr_qry_07_ac27_a_new_vault_gets_default_views`
- **AC-28** **An existing vault is migrated once (D-1777; R202; AP-1538; T1).** With migrations on, opening a copy of the base tasks fixture: creates `.tegg/queries/Schedule.yml` and `Kanban.yml` exclusively (R202's bytes), then writes `task.yml` once, inserting only line 11 `views: [Schedule, Kanban]`; every other vault file keeps its bytes, mtime and inode; no restore point is made. The page shows R208's Schedule. Closing and reopening, and opening the migrated copy on a second "Mac" (a fresh Application Support), write nothing. Runtime variants: (a) no `task.yml`: nothing is written and no alert shows (D-1936); (a′) an online-only placeholder in the vault (an iCloud stub): nothing is written, and the next open without it migrates (D-1936); (b) a user `Schedule.yml` (`title: Schedule`, a Table of Pages): it is neither read for content nor written (bytes, mtime, inode kept), `Kanban.yml` is created, `views: [Schedule, Kanban]` is written and the `Schedule` tab shows the user's query; an NFD or `schedule.yml` (other case) behaves the same; (c) `views: []` or a hand-written `views: [Moje]`: nothing is written; (d) `version: 2` or `views: Schedule` (unreadable): nothing is written and no alert shows; (e) a read-only `.tegg/queries/`: nothing is written, no alert, and the next open with the folder writable migrates. *(L4; L5 with the fake core for the page)* Test: `fr_qry_07_ac28_an_existing_vault_is_migrated_once`
- **AC-29** **The migration survives crashes and races (R202; T1).** The data-safety AC-3 harness kills the process at random points during the migration of the base fixture, 200 times, reopening each time: every file is either absent or its complete R202 bytes; `task.yml` is either the original or the original plus line 11; after the reopen that completes it, the vault equals AC-28's result; no `Schedule (2).yml` or `Kanban (2).yml` ever exists. When `task.yml` changes on disk between the creates and the `views:` write, the write is refused (FR-SYN-03), the external bytes stay, and the next open writes the line on top of them. *(L4)* Test: `fr_qry_07_ac29_migration_survives_crashes`
- **AC-30** **The tag filter on every tab and `All <plural>` (D-1892…D-1894; R206; AP-1545; T2).** On the views fixture: `All Books` has `Filter by tag` after `Filter Books…` with R208's options; `#doporučené` leaves R208's two rows; on `Rozečtené` the options are the tags of its 5 cards: `#doporučené 1` (Dům u řeky), `#večerní 1` (Světla přístavu's inline tag); Ostrov bez jména is excluded by the view's `has_none_of [odloženo]`, so `#odloženo` isn't offered, and `#doporučené` leaves only Dům u řeky's card while every lane stays shown; the view's own tag filters and the selection combine with AND. Each tab keeps its selection on this Mac (`tagFilter["all:book"]`, `tagFilter["tab:book/rozečtené"]`): another tab, another page and a relaunch keep it. Čtení's three query blocks have no `Filter by tag` (D-1894). The same on every type page with views (`type/page`, a user type, `type/task` on `All Tasks`); undefined types have none. Selecting tags writes nothing to the vault. *(L1 for the option list; L5; L6 once for the relaunch)* Test: `fr_qry_07_ac30_tag_filter_on_every_tab`
- **AC-31** [manual] **Design review.** The owner compares `type/task` on `Schedule` (a lane folded, a drag in progress over a day group, the done lane open), `Kanban` (a drag over `In progress`), `All Tasks` with the tag filter open, the editor from `Schedule`, `Type settings` › `Default views`, a Book board with D-1891's cards, and a 2,560 px window (D-1890) with boards `TasksQSchedule`, `TasksQKanban`, `TasksQSpec`, `ViewsApp` and their Dark variants, and records each deviation as an issue or accepts it (the boards' 300 px columns against R187's 236 px included). *(manual)*

### FR-TYP-01 Type settings: Restore default views (part three)

- **AC-11** **Restore default views (D-1777; R202; AP-1539; T1).** On the overlay, `type-settings/task` has a section `Default views` with the `button` `Restore default views` (description `Brings back Schedule and Kanban if they were removed or deleted.`), aria-disabled with `Schedule and Kanban are on the Tasks page.` while both are listed and live. After `Move to trash` on the `Kanban` tab (FR-QRY-07 AC-20: `views: [Schedule, Čeká na ostatní]`), the button is enabled; activating it creates `.tegg/queries/Kanban.yml` exclusively with R202's bytes (the trashed copy stays in `.trash/.tegg/queries/`), then writes line 11 `views: [Schedule, Kanban, Čeká na ostatní]`; the toast `Restored Kanban` offers `Undo` for 8 s, which trashes the new file and puts line 11's old bytes back. After `Remove from Tasks page` on `Schedule` (the file kept), the restore writes only `views: [Schedule, Kanban, Čeká na ostatní]`. A changed `Kanban.yml` (a `lane_order` line) is never replaced. `task.yml` changed on disk is refused as FR-SYN-03 AC-32. The palette `Restore default views` does the same on `type/task`. *(L4 for the bytes; L5)* Test: `fr_typ_01_ac11_restore_default_views`

### FR-QRY-01 Period grouping, the done lane and sort everywhere (part three)

- **AC-17** **Grouping by period works for any date attribute (D-1776; R201, R203; T2).** `Projekty podle termínu` (as a runtime tab on `type/projekt` and on `query/Projekty podle termínu`) shows R208's lanes: `Today & earlier`, `This week` with four day groups, `Later`, `No Due date` (AP-1536 labels). Dragging Zahrada onto `Later` writes `due: 2026-10-19` and `modified:` once; Web onto `No Due date` removes its `due:` line. The editor's `Group by` lists, after R189's choices, `Due date · by period`, `Created · by period`, `Modified · by period` (hint `one lane per period`); choosing `Created · by period` and `Done` writes only `group_by: { created: period }   # podle termínu` (the comment kept) and `modified:`, and the board shows every project in `Today & earlier` (created 1 Oct). The `done_lane` checkbox isn't offered for Projekt. *(L4 for `group`; L5; L1 for the choices)* Test: `fr_qry_01_ac17_period_grouping_for_any_date`
- **AC-18** **Read rules for `group_by` mappings and `done_lane` (R201; T2).** Runtime copies of `Schedule.yml`, each drawn without rewriting the file: `group_by: { due: month }`, `group_by: { due: period, created: period }`, `group_by: { priority: period }` and `group_by: { neznámý: period }` are drawn as a List of the 17 non-Cancelled tasks with `The setting group_by can't be read, so its default is used.`; `done_lane: { within_days: 0 }`, `{ within_days: tři }`, `done_lane: yes` and a `done_lane` on `Projekty podle termínu` are ignored with `The setting done_lane can't be read, so its default is used.` (Done-state tasks back in their lanes by `due`); `done_lane: { within_days: 7 }` (no `folded`) shows the lane unfolded; `lane_order: [later, today, week]` orders those three lanes and `lane_order: [Later, zítra]` is ignored. The L2 oracle of FR-QRY-02 AC-8 gains random period groupings over Date and Date-time attributes with random clocks, zones, regions and invalid values: `group` equals the brute-force lanes and day groups. *(L4; L2; L3: both readers read `expected-views-tasks.json`)* Test: `fr_qry_01_ac18_period_and_done_lane_read_rules`
- **AC-19** **Multi-level sort on the Tasks views (D-1892, D-1895; R197; T1, T2).** On the overlay's `Schedule`, the sort popover (scope `This tab's sort`) shows `Sort by` `Due date` `Oldest first`, `then by` `Priority` `High first`. Replacing them by one level `Title` `A → Z` writes `task.yml` once, lines 11 replaced by `views:` / `  - name: Schedule` / `    sort: { by: title, order: asc }` / `  - Kanban` / `  - Čeká na ostatní` (R196; `Schedule.yml` untouched), and within 300 ms every lane is ordered by title, the done lane too (D-1895): `Today & overdue` Bez stavu, Poslat rozpočet, Zalít květiny, Zavolat Janě; `čtvrtek 15.` Koupit dárek, Nákup; `Later` Obnovit pas, Příprava prezentace; `Not scheduled` Opravit kolo, Přečíst knihu, S časem, Špatné datum, Štítek v textu; `Done` Vrátit knihy, Zaplatit fakturu. `Use the query's sort` writes line 11 back byte for byte. On `Kanban`, `+ Add sort` adds `Title` as a third level for that tab only. On `Čeká na ostatní` a header click and ⇧-click work as FR-QRY-07 AC-23. *(L5; L4 for the bytes)* Test: `fr_qry_01_ac19_sort_on_the_tasks_views`
- **AC-20** **Multi-level sort on `All <plural>` (D-1892; R206; AP-1544; T2).** On `All Books`, a click on `Status` then ⇧-click on `Title` shows R208's order with `Status ↑¹`, `Title ↑²` (`aria-sort` on `Status` only, the description `Sort level 2, ascending` on `Title`); the sort button and popover (scope `Sort of this page on this Mac`) offer the R188 controls. `ui-state.json` gets `typeSort.book` as a list of two levels, once per change; no vault file changes (D-1241). A 0.4.x `typeSort.book` holding one value reads as one level. `All Tasks` behaves the same. *(L5; L1 for the model)* Test: `fr_qry_01_ac20_multi_level_sort_on_all_tab`

### FR-QRY-02 State operators (part three; AP-1533)

- **AC-9** **`state is` and `state is not` (R201; T2).** Over the tasks fixture: `status: { state_is_not: cancelled }` returns every task but T13 (T14 with no status and T15 `Rozpracováno` count as open, tasks.md R44); `status: { state_is: done }` returns T10, T11, T12; `status: { state_is: open }` returns T01, T03…T08, T14…T19 and not T02 or T09 (`in-progress`). A runtime `task.yml` renaming `Cancelled` to `Zrušeno` (no task used it) leaves the results unchanged. On Projekt (`status` without states) and on Book the filter is broken (R139, the red row and notice). The editor offers `state is` / `state is not` only for Select attributes with states, with the values `Open`, `In progress`, `Done`, `Cancelled`. *(L4; L1 for the editor)* Test: `fr_qry_02_ac9_state_operators`

### FR-QRY-05 Cards follow the Preview properties (part three; D-1891)

- **AC-28** **The card shows its type's `preview` (R205; AP-1547; T2).** On the views fixture, `Rozečtené`'s cards show R208's author chip only (no `data-attribute="rating"`), while `Rozečtené.yml` keeps `columns: [author, rating]` byte for byte; the editor from the tab has no `On cards` row; the board toolbar has no `Columns`; the palette doesn't list `Use the query's columns` there. Changing Book's Preview properties in Type settings to `[rating, genres]` (one `book.yml` write) changes every Book card on every board within 2 s (Rating pill, Genres pills), no query file written. On the overlay of part two, Cesty's block 3 (`columns: [rating]`) draws the same cards and is never rewritten. A runtime board over `[book, autor]` grouped by `tags` shows Book cards per Book's `preview` and Autor cards per `[poznámka]`. `New view` › `Board` on `type/book` writes no `columns` line. Switching `Rozečtené` to `Table` shows the columns Title, Author, Rating. *(L5; L4 for the bytes)* Test: `fr_qry_05_ac28_cards_follow_preview_properties`
- **AC-29** **The Task card on boards (R205; AP-1541; T2).** On every board that shows tasks (`Schedule`, `Kanban`, a board block in a note, a runtime board over `[task]` grouped by `priority`), each Task card has R43's checkbox `Complete "<title>"`, the title link, R43's chips for Task's `preview` (`status`, `priority`, `due`) with R43's hiding rules and the grouping key hidden (on `Kanban` no status chip; on the `priority` board no priority chip; on `Schedule` the due chip shown), the source chip `Porada` on Zavolat Janě (FR-TSK-08), tags, two body lines, and `More actions` with R43's items plus `Move to ›`. tasks.md FR-TSK-02 AC-10…AC-12, FR-TSK-03 AC-3, FR-TSK-08 AC-1, AC-2 and FR-TSK-09 AC-2…AC-5 pass on these cards. Adding `projekt` to Task's Preview properties adds a footer chip for it. *(L5; L1 for the parts)* Test: `fr_qry_05_ac29_task_card_on_boards`

### FR-QRY-08 New objects from a period lane (adds to AC-2)

- **AC-3** **Lanes pre-fill dates (R203; AP-1537).** As FR-TSK-10 AC-13 (b) for `Schedule`, and on `Projekty podle termínu` `New Projekt in This week` pre-fills `Due date` 18 Oct (`en-US` 17 Oct); nothing is written before the first change; the first change writes the date as `YYYY-MM-DD`. *(L5; L4 for the first write)* Test: `fr_qry_08_ac3_period_lanes_pre_fill_dates`

### FR-TYP-09 / FR-QRY-06 Wide pages up to 1600 px (D-1890; amends part one's AC-35, AC-25)

- **AC-36** **At most 1600 px, centred (AP-1546).** With the sidebar open and the panel closed: at 1,440 × 900, `type/book` on every tab, `type/task`, `queries` and `query/Přečtené 2026` keep part one's content width (1,128 ± 1 px); at 1,920 × 1,080 the content box is 1,600 ± 1 px with equal space on both sides (± 1 px); at 2,560 × 1,440 it is 1,600 ± 1 px, centred in the 2,328 px pane (± 1 px). A board wider than that (`Podle autora` with 12 runtime authors) scrolls sideways inside the 1,600 px box; the page has no horizontal scroll bar. `note/Pages/Čtení 2026.md` keeps its centred column (FR-UX-01 AC-1). Light and dark. *(L5)* Test: `fr_typ_09_ac36_wide_pages_max_1600`

### FR-FMT-07 Round-trip (adds to AC-32…AC-34)

- **AC-35** **Q2-T keys round-trip; opening writes nothing (T1).** Opening, running and drawing `Schedule.yml`, `Kanban.yml`, `Projekty podle termínu.yml` and every runtime variant of FR-QRY-01 AC-18 writes nothing. `Switch lanes`, a lane drag, `Reset lane order`, the editor's `Group by` and done-lane changes each change only their key's line and `modified:`; `# podle termínu` on `group_by:` and CRLF / no-final-newline copies keep their bytes. The property test of FR-FMT-07 AC-32 gains `group_by` mappings, `done_lane` and `state_is` / `state_is_not` filters. Period drags never write the note that holds a board block, nor any query or type file. *(L4; L2)* Test: `fr_fmt_07_ac35_q2t_keys_round_trip`

### FR-FMT-12 NFC (adds to AC-12, AC-13)

- **AC-14** **Names, tags and dates in Q2-T are NFC (T2).** Nákup (T19, NFD title and tag) is one card in `čtvrtek 15.` and under `#doma`; a period drag of T19 writes `due:` and keeps its NFD title bytes; an NFD `Schedule` in `views:` and an NFD `Čeká na ostatní.yml` file name resolve to one tab each; `tagFilter` keys are NFC (`práce` typed in NFD selects the same chip). The migration's names and every Q2-T write are NFC. *(L4; L5; L1 for the bytes)* Test: `fr_fmt_12_ac14_q2t_names_and_tags_are_nfc`

### FR-SYN-02 Atomic writes (adds to AC-12)

- **AC-13** **Period drags and restores are atomic (T1).** The data-safety AC-3 harness kills the process at random points during 200 alternating period drags of Zalít květiny (`due` 2026-10-14 ↔ removed, through `note_write`) and 200 alternating `Restore default views` / Undo on the overlay: every time each file equals its complete old or new bytes, and no temp file is listed as a query, type or object. (The migration is FR-QRY-07 AC-29.) *(L4)* Test: `fr_syn_02_ac13_q2t_writes_are_atomic`

### FR-SYN-03 / NFR-REL-02 External changes (adds to AC-31)

- **AC-32** **Q2-T writes never overwrite an unread version (T1).** With the file changed on disk without `vault:changed`: a period drag (`Tasks/Zalít květiny.md`: the card returns to the lane of its disk state within 2 s, `"Zalít květiny" changed outside Tegg. Your change wasn't saved.`); a done-lane drop; a Kanban lane drag (`Kanban.yml`, `This query changed outside Tegg. Your change wasn't saved.`); `Restore default views` and its Undo (`task.yml`, `"Tasks" changed outside Tegg. The views weren't changed.`; a file already created stays and is listed in Queries); the migration's `views:` write (FR-QRY-07 AC-29). Each is refused with `Conflict` and writes nothing more. Same bytes with only a new mtime are no conflict (D-175). *(L4; L5)* Test: `fr_syn_03_ac32_q2t_writes_check_the_base`

### FR-SYN-06 Minimal writes (adds to AC-49)

- **AC-50** **Browsing the Tasks page writes nothing to the vault; each action writes one file (T1).** In the built app on the overlay (migrations on, already migrated): opening `type/task` on every tab; folding and unfolding lanes and the done lane; typing and clearing `Filter Tasks…`; selecting and removing tags; opening and closing (Esc) every card menu, the sort popover and `View actions`; following every card title and Back; `type-settings/task` visited; a relaunch: every vault file keeps its bytes, mtime and inode and nothing is created (UI state only in Application Support). Then each checkbox, status drag, period drag, done-lane drop, tag drag (on `Podle štítků`), lane drag, sort change and `Restore default views` writes exactly the files its criterion names, once each. *(L6; L5 counts the same writes)* Test: `fr_syn_06_ac50_tasks_views_write_only_what_the_user_changes`

### FR-STO-07 Machine-local state (adds to AC-11)

- **AC-12** **Tag filters, `All` sorts and old Tasks keys (R206; D-1893; AP-1538, AP-1544).** After FR-QRY-07 AC-30, FR-QRY-01 AC-20 and FR-TSK-04 AC-24, `ui-state.json` holds `tagFilter["all:book"]`, `tagFilter["tab:book/rozečtené"]`, `tagFilter["tab:task/schedule"]`, `typeSort.book` (a list) and `usageFolded["tab:task/schedule"]`, written atomically; nothing under the vault changes. A 0.4.x `ui-state.json` with slice 5A's Tasks keys (last view `kanban`, grouping `tag`, date filter `today`, tags `[práce]`, Done expanded) opens `Kanban` with no tag selected, the Schedule done lane unfolded, and leaves those old keys in the file unchanged. Renaming `Rozečtené` in Tegg moves its `tagFilter` entry. *(L5; L6 once)* Test: `fr_sto_07_ac12_tag_filters_and_sorts_are_machine_local`

### NFR-PERF-07 Tasks boards (D-1774; AP-1548; supersedes tasks.md FR-TSK-04 AC-14)

- **AC-5** **Schedule and Kanban within the board budget.** On the reference machine (D-59) with the reference vault (`--seed 1 --small-images`, ≈ 750 tasks) plus R202's two files and `views:` line: selecting `Schedule` and `Kanban` each paints the visible cards within **225 ms p95** of 20 runs (`board-request` → `board-ready`), with at most 150 card elements in the DOM; `query_run` with period grouping and `done_lane` returns in ≤ 100 ms p95 (L4); a period drag shows the card in its target lane or day group within **100 ms p95** of the drop, before the write completes. Report-only until the v1.0 release gate, enforced at it (D-1800). *(L6 benchmark `app/e2e/nfr_perf_07_tasks_board.ac.test.ts`; L4 benchmark)* Test: `nfr_perf_07_ac5_tasks_boards`

### FR-UX-03 Keyboard (adds to AC-50…AC-52)

- **AC-53** **Commands and a keyboard-only tour (R207; D-1771).** The registry has R207's kept and new commands with their titles, no shortcut, `needsVault: true`, listed where R207 says, and none of the removed ones. FR-UX-03 AC-7 and AC-8 pass on `type/task` on each tab with the sort popover, `Filter by tag` and a card menu open, and on `type-settings/task`. With no pointer event: `Go to Tasks`; Tab to Přečíst knihu; `Move card to previous lane` (to `Later`, one write); `Next view` to `Kanban`; Tab to a lane heading, `Move lane right` (one `Kanban.yml` write); `Filter tasks`, type `za`, Esc; `Restore default views` (disabled, its reason read). Every focused element shows app-shell FR-UX-03 AC-13 (b)'s indicator. *(L1; L5)* Test: `fr_ux_03_ac53_tasks_views_by_keyboard`

### FR-UX-05 Themes (adds to AC-24)

- **AC-25** **Both themes (boards `TasksQSchedule`, `TasksQKanban`, `TasksQSpec` and Dark).** In light and dark, FR-UX-05 AC-4 and AC-5 pass and axe `color-contrast` reports no violation on: `Schedule` with the done lane open and a card dragged over `pátek 16.`; `Kanban` with a card dragged over `Done`; `All Tasks` with `Filter by tag` open; the editor from `Schedule`; `type-settings/task` with `Default views`. `Today & overdue`'s heading uses `--danger`, `Done`'s the Done option's colour token, `Not scheduled`'s `--muted` (board); overdue chips as tasks.md FR-TSK-09 AC-2, AC-3. Colours from tokens only. *(L5)* Test: `fr_ux_05_ac25_tasks_views_in_both_themes`

### FR-UX-08 Accessibility (adds to AC-24)

- **AC-25** **What VoiceOver reads.** The tabs read `Views, tab list`, `Schedule, tab, selected, 2 of 4`; each period lane a `region` `<label>, <n> Tasks` (`board.laneCountOf`: the Task Name for one, the plural as written otherwise, `1 Task`, `4 Tasks`, D-1920), the day groups `group` `<weekday day>, <n> Tasks`; the done lane's toggle `Expand Done, collapsed`; each card an `article` `Task: <title>`; overdue chips end with `, overdue` (FR-TSK-09 AC-3). A period drag, a done-lane drop and a lane move are announced once, politely. With `prefers-reduced-motion: reduce` drags and folds run no animation. In the built app the macOS accessibility tree shows the tabs, lanes, day groups and cards by name. *(L5; L6 once)* Test: `fr_ux_08_ac25_tasks_views_for_voiceover`

### NFR-OTH-02 Strings (adds to AC-22)

- **AC-23** **Catalog only (R207).** The catalog has R207's keys with R207's texts, has lost R207's removed keys, and the slice Q / Q2 / Q2.1 catalog tests' key sets follow; plural forms (`tasks.summary.open`, `tasks.summary.overdue`, `tasks.summary.doneWeek`, `board.doneHint`, `board.doneStatusHint`, `query.editor.doneLane`, `board.laneCountOf`; D-1920, D-1921) use `Intl.PluralRules`, and the Czech test catalog shows 1, 3 and 5. With the pseudo-locale every visible text, tooltip and accessible name of `type/task`, its tabs, the editor and `Default views` is inside `⟦ ⟧`, except user content (titles, tag keys, option labels, query names, the plural, attribute names) and region-formatted dates. *(L1; L5)* Test: `nfr_oth_02_ac23_q2t_strings`

---

## Real-app tests (part three; D-382)

`app/e2e/views_tasks.ac.test.ts` (built app, `TEGG_TEST=1`, temporary Application Support and a copy of the base or the overlay; keys only to Tegg, D-799): FR-TSK-04 AC-22 (the page), AC-24 (the done lane after a relaunch), AC-25 (a real period drag: bytes, mtime, inode), AC-28 (the tag filter after a relaunch); FR-QRY-07 AC-28 (the migration on the base fixture, with `TEGG_TEST_TASK_VIEWS=1`: bytes, mtime and inode of every other file), AC-30 (relaunch); FR-STO-07 AC-12; FR-SYN-06 AC-50 (the tour); FR-UX-08 AC-25 (accessibility tree). `app/e2e/nfr_perf_07_tasks_board.ac.test.ts`: NFR-PERF-07 AC-5 (nightly, outside the push run). The F3 bug test is L5 only.

---

## Points for the owner (AP-1533…AP-1550 → D-1896…D-1913, decided 2026-11-20)

The owner accepted every proposal, option (a) each (AP-1533 → D-1896 … AP-1550 → D-1913). D-1776…D-1780 and D-1890…D-1895 set the direction; these points settled what they left open. Each criterion above that names one carries its decision.

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-1533 → D-1896 | **Hiding Cancelled tasks needs task states in queries.** 5A hides Cancelled-*state* tasks (D-475; FR-TSK-02 AC-8: an `Odloženo` with state `cancelled` is hidden too). Board A/B write `status: { is_not: Cancelled }`, which compares the *label*: renaming `Cancelled`, or adding another cancelled-state status, would show those tasks (T2). R139 has no state operator. Q2 hatches an option lane a filter excludes (D-1791), but the boards draw no Cancelled lane. | New operators `state is` / `state is not` (`state_is`, `state_is_not`) on a Select whose options carry `state`; the default files use `status: { state_is_not: cancelled }`. A state filter on the grouping attribute **hides** the lanes it excludes (as the boards, and as 5A), instead of hatching them. FR-QRY-02 AC-9 | (b) The label filter as drawn (`is_not: Cancelled`), hatched `Cancelled` lane on the Kanban (a drop there cancels a task). (c) `done_lane` also hides Cancelled-state cards implicitly, no new operator | R201, R202, FR-QRY-02 AC-9, FR-TSK-05 AC-19 |
| AP-1534 → D-1897 | **The default files' exact bytes.** Board C shows `sort: [ {due, asc}, {priority, desc} ]` on one line, `columns: [tags, body, …]` (`body` isn't an attribute; D-1891 ignores `columns` on boards), Kanban `lane_order: [To do, In progress, Waiting, Done]`, no `version`, header, `match` or stamps. `priority desc` in option order puts `None` first; 5A orders High first. Writing `lane_order` would stop `type-settings/task`'s reordering from moving Kanban columns (FR-TSK-02 AC-2, D-1357). | R202: R138's create order and header; `sort` as R185's block list `due ↑`, `priority ↑` (High first: on the fixture this gives exactly R41's and R42's orders); `limit: 50` as every created query; no `columns`, no `lane_order` (the Kanban follows the option order until the user drags a lane, then `Kanban.yml` gets `lane_order`); English names and titles | (b) The board's text literally (one-line sort, `priority desc`, `columns`, `lane_order`). (c) Titles in the UI language (Czech names when the app is Czech) | R202, the overlay, FR-TSK-05 AC-19, AC-20 |
| AP-1535 → D-1898 | **What `done_lane` means.** Plan §7 names `done_lane: { within_days: 7, folded: true }`, board A "Done in its own lane, last 7 days, collapsed". Not given: which cards are "done" (label or state), what "7 days" counts, how it works on a board grouped by status (the Kanban's design instead uses a filter group with `completed within last 7 days`, an operator R139 doesn't have, and a label `is_not: Done`), on other types, how `folded` relates to the user's own fold, and what unchecking the editor's box writes when D-1457 never removes keys. | (a) Done = state Done (R44); kept when the completed day (`completed`, else `modified`) is today or the 6 days before (the 5A Kanban rule); older ones hidden and uncounted. (b) Period board: one lane `Done` last; board by `status`: no extra lane, the Done-state lanes are limited; other boards: Done cards stay in their lanes, limited. (c) Valid only when every type has `status` with states (Task), else broken. (d) `folded` is the initial fold; the user's fold is machine-local per usage. The Kanban default uses `done_lane: { within_days: 7, folded: false }`, not the filter group. (e) Unchecking the box in the editor **removes** the `done_lane` line (a second explicit exception to D-1457, as `Reset lane order`, D-1792); checking it writes `{ within_days: 7, folded: true }` | (b′) A new operator `within_last_days` and the board's filter group for the Kanban. (e′) Unchecking writes `done_lane: { within_days: 0 }` meaning "off". (f) Schedule keeps all Done tasks (5A's Done section, 50 + `Show more`) | R201, FR-TSK-04 AC-24, AC-26, FR-TSK-05 AC-19, FR-QRY-01 AC-18 |
| AP-1536 → D-1899 | **Period lanes in detail.** D-1776 gives the lanes but not: labels for a date that isn't a deadline (`Today & overdue` on Books by Finished files every past book as "overdue"), `No <attribute>` against board A's `Not scheduled`, whether This week is one lane with day groups (board) or one lane per day (D-1776's wording), empty days (R41 hides them), the week's last day, invalid values, date-time attributes, `lane_order` values for periods, and whether a period lane can be hatched. | Labels `Today & overdue` / `Not scheduled` for Task's `due`, `Today & earlier` / `No <Name>` for any other date; `This week` one lane with a day group per remaining day, **all shown** (empty ones as drop targets), absent on the week's last day; Date: valid `YYYY-MM-DD` only (AP-414), Date-time and `created` / `modified`: the local date (D-104); invalid values go to the no-value lane and sort with empty values; `lane_order` ids `today`, `week`, `later`, with the no-value lane and `Done` fixed last; never hatched; the grouping date stays on the card (board A) | (b) The same labels for every date (D-1776 literally). (c) One lane per day. (d) Empty days hidden (R41), so they can't be drop targets | R201, R203, FR-TSK-04 AC-23, FR-QRY-01 AC-17, AC-18 |
| AP-1537 → D-1900 | **What a drop on a period lane writes; tiles.** 5A's Schedule had no drags. Unclear: the date for `Later` (no single day), whether the no-value lane removes the date (D-1791 says `No <attribute>` lanes aren't drop targets "so no drag removes a value"), drops into and out of the done lane, and the dashed tile's pre-fill per lane. | `Today & overdue` → today; a day group → that day; `Later` → the first day after the week; the no-value lane **removes** the key (a drop target here, an exception to D-1791: a date has one value and the user sees it go); into `Done` → the checkbox write; out of `Done` → first Open status, `completed` removed and the target's date, one write; tiles pre-fill today, the week's last day (D-380's preset), the first day after the week, nothing | (b) `Later` and the no-value lane aren't drop targets (D-1791 kept). (c) Later = today + 7. (d) Out of `Done` only via the checkbox (not a drag) | R203, FR-TSK-04 AC-25, FR-TSK-10 AC-13, FR-QRY-08 AC-3 |
| AP-1538 → D-1901 | **Migration details.** D-1777: "once when an existing vault first opens with Q2-T". Where "once" is recorded (a synced vault opens on two Macs), what happens when `Schedule.yml` already exists (the user's own query, or a copy synced from the other Mac), D-1782 ("`views:` not written in new or starter files"), newer or unreadable type files, crashes, a restore point, and 5A's remembered UI state. | The marker is the vault itself: run only while Task has no `views` key; create the query files first (exclusive), write `views:` last (so a crash reruns safely); a name already taken is used as it is, never overwritten and never ` (2)`; `version` > 1, an unreadable `views` or a failure: nothing (more) written, no alert, retried next open; no restore point (only creates and one line); new vaults get the same files and line (amends D-1782 for `task.yml`); 5A's last view → the remembered tab, Done expanded → the fold, other old keys dropped and left unread | (b) A machine-local marker (a second Mac would migrate again and collide). (c) ` (2)` names on collision. (d) A restore point before the migration. (e) Ask the user on first open | R202, FR-QRY-07 AC-27…AC-29, FR-STO-07 AC-12 |
| AP-1539 → D-1902 | **`Restore default views`.** D-1777 names the button; D-1801 removed Type settings' Views section; it isn't said what counts as "deleted" (trashed, removed from `views:` only, edited), where restored tabs go, or whether it can be undone. | A `Default views` section in Task's Type settings (only Task) and a palette command; for each of Schedule and Kanban: create the default file when no live query has the name (a trashed copy stays in the trash), add the name to `views:` when missing (Schedule first, Kanban after it); an edited existing file is never touched; one Undo (8 s); disabled with a reason when nothing is missing | (b) Restore from the trash when a trashed copy exists. (c) Also reset edited files to the defaults (asks first) | R202, FR-TYP-01 AC-11 |
| AP-1540 → D-1903 | **The Tasks page's header, first tab and routes.** D-1779: the type-page header and tabs. Board: summary `11 open · 2 overdue · 1 done this week` (5A: `… due today`; a type page shows `<n> Tasks`, D-1816); tablist `Task views`; `views: [Schedule, Kanban, All tasks, …]` with Schedule first and the comment "Schedule first = opens first", while D-1762 fixes `All <type>` as tab 0 and D-1765 opens it first. Routes `tasks` / `tasks/kanban` are in restored window tabs, pins and history. | The summary as drawn (`… done this week`) in place of the count; tablist `Views`; tab 0 `All Tasks` (plural as written, D-1799) per D-1762, but the **first open selects the first view tab** (Schedule), a Tasks-only exception to D-1765; `tasks` and `tasks/kanban` stay as aliases that become `type/task` (Kanban tab for `tasks/kanban`) | (b) `All tasks` as a reserved name that can be placed anywhere in `views:` (the board). (c) Keep 5A's summary `… due today`. (d) The plain type-page count `19 Tasks`. (e) Drop the old routes (old window tabs and pins then open not-found) | R204, FR-TSK-04 AC-22, AC-29 |
| AP-1541 → D-1904 | **The Task card on boards (D-1891 against D-74 / R43).** D-1891: cards show the type's Preview properties (`task.yml`: `[status, priority, due]`) in D-1793's layout (pills, no checkbox). 5A's card (R43, used daily) has a checkbox, hides status for the first option and priority for None/Done, shows due as an overdue-aware label and always shows the source chip (FR-TSK-08: "every task in any view"). The boards draw R43's card. | A Task card on any board is R43's card driven by `preview`: checkbox, the `preview` keys with R43's chip rules (grouping key hidden), the source chip always, tags, body, R43's menu plus `Move to ›`; other `preview` keys of Task as pills | (b) Pure D-1891: pills `To do`, `High`, `14. 10. 2026`, plus a checkbox; source chip only when in `preview`. (c) R43 fixed, ignoring `preview` (D-1891 wouldn't apply to tasks) | R205, FR-QRY-05 AC-29, tasks.md FR-TSK-08 |
| AP-1542 → D-1905 | **Kanban by tag and the old keys and commands.** 5A's Kanban switches Status / Tag in one view (`Group by` tablist, remembered per Mac); Q2-T has `group_by` in the file (board B: "Group by: Tags"). 5A has ⌥←/⌥→ to move cards (AP-409) and columns (D-1357); D-1771 and D-1798 chose palette only for views. | No `Group by` toggle and no default tag view: a tag Kanban is `Edit view` › `Group by` `Tags` (shared) or a duplicate; the 5A commands of R207 go; ⌥←/⌥→ go (palette `Move card to next lane`, `Move lane right`, D-1771) | (b) Keep ⌥←/⌥→ for cards and lanes on every board (new keys for all boards). (c) A third default view `Kanban by tag` | R207, FR-TSK-05 AC-21, AC-22, FR-UX-03 AC-53 |
| AP-1543 → D-1906 | **New tasks after quick add, and FR-TSK-10's wording.** D-1780 removes quick add; D-520's exception (`New Task` focuses quick add) then has no target; quick add created in place without leaving the page, a lane's tile opens a draft (FR-QRY-08). The capture window already parses the tokens (capture.md FR-TSK-10 AC-10). | `New Task`, ⌘N › Task and the palette `New Task` open the draft `new/task` like every type (D-520's exception ends); lane tiles open drafts pre-filled (R203); `tasks/quickAdd.ts` stays as the capture parser. FR-TSK-10 reads: "Tasks are created from `New Task`, a task view's lane (pre-filled from the lane, FR-QRY-08) and the global New Task hotkey (FR-CAP-05, D-40), which opens the capture window with type Task; its first line parses `#tag`, `!priority` and a date word (`today`, `tomorrow`, a weekday) at the end (D-380). Tasks need no source note." | (b) An inline title field in the lane (no navigation), as 5A's column quick add. (c) Keep the token parser on the draft's title field too | R204, FR-TSK-10 AC-13, BRD FR-TSK-10 |
| AP-1544 → D-1907 | **Multi-level sort on `All <plural>` (D-1892).** `All <plural>` sorts by one column on this Mac (`typeSort`, FR-TYP-09 AC-3, D-1767); D-1892 wants every view to have multi-level sort. Where its levels live isn't said. | Machine-local as today: `typeSort[<type>]` becomes a list; ⇧-click adds a level, the sort button and popover with the scope `Sort of this page on this Mac`; a 0.4.x single value reads as one level | (b) In the type file (`sort:` next to `columns:`, synced, one more type-file write per click) | R206, FR-QRY-01 AC-20 |
| AP-1545 → D-1908 | **The tag filter's details beyond D-1893, D-1894.** Which tags are offered (5A: tags of open tasks; now cards may include the done lane), the counts, how it combines with the view's own tag filters, the key on `All <plural>`, and a selected tag that disappears. | Options: the tags of the cards the tab shows before the tag and text filters (done lane included, folded or not), most first, then D-122; each count = cards it would leave with the current selection (D-518); AND with the view's filters; keys `tab:<type>/<name key>` and `all:<type>`; a vanished tag stays as a chip with 0 (D-518); never on a Tag page or in blocks (D-1894) | (b) Only open tasks' tags on the Tasks page (5A). (c) The view's own tag filter values shown as fixed chips | R206, R208, FR-QRY-07 AC-30, FR-TSK-04 AC-28 |
| AP-1546 → D-1909 | **How D-1890's 1600 px is measured.** "Fills the main pane up to 1600 px" doesn't say whether the 40 px padding is inside it. | The content box (inside the 40 px padding) is at most 1,600 px; beyond it equal space on both sides | (b) 1,600 px including padding (content 1,520) | FR-TYP-09 AC-36 |
| AP-1547 → D-1910 | **Existing `columns` on boards (D-1891).** D-1891 keeps and ignores the key; open: a notice, rewriting, a new board, a usage's own `columns` on a board, the `Use the query's columns` command. | Kept byte for byte, never read for a board, no notice; tab items and fences likewise; `New view` › Board writes no `columns`; `Use the query's columns` isn't listed for a board usage; switching to Table uses it again | (b) A one-line notice `Cards follow the Preview properties of <Type>.` on boards with `columns`. (c) Remove the key on the next write of that file | R205, FR-QRY-05 AC-28 |
| AP-1548 → D-1911 | **Performance of the Tasks boards.** tasks.md FR-TSK-04 AC-14 measured `route-ready:tasks` against 225 ms; D-1774 / D-1800 measure boards from `board-request`. | NFR-PERF-07 AC-5: Schedule and Kanban on the reference vault (≈ 750 tasks) with D-1800's marks, 225 ms p95, ≤ 150 card elements, 100 ms for a period drag; report-only until the v1.0 gate; FR-TSK-04 AC-14's test is replaced | (b) Keep the route mark and its test | NFR-PERF-07 AC-5 |
| AP-1549 → D-1912 | **Changed AC tests.** The table "Existing criteria this slice changes (part three)" lists them (about 25 test files). | Approve them as one decision (as D-1802, D-1851), each changed in the commit that builds Q2-T with `AC-Test-Change: slice Q2-T moves the Tasks page onto views (D-1776, D-1777, D-1779, D-1780, D-1890…D-1895); approved-by: owner`; fixture text with `Fixture-Change:` | (b) Approve each at build time | the change table of part three |
| AP-1550 → D-1913 | **The migration in tests.** Nearly every fixture copies `new-empty/.tegg/` (no `views` in `task.yml`): with the migration always on, every L4/L6 test would see two new query files and a `task.yml` write on open, breaking the "opening writes nothing" tours and every query count. | With `TEGG_TEST=1` the migration (and the default views of a new vault) runs only when the test sets `TEGG_TEST_TASK_VIEWS=1`; the fake core does the same; new-empty stays unchanged; the shipped app always runs it | (b) new-empty's `task.yml` gains `views: []` ("migrated, no default views"): every test asserting its line numbers changes. (c) Accept the churn | R202, FR-QRY-07 AC-27…AC-29, the test strategy |

---

# Part four: slice OC, board cards are object cards (0.6.0; draft)

Slice **OC** (plan `docs/archive/plans/oc-object-cards-and-settings-plan.md` §4; D-2054…D-2065). Every card on a board is the one `ObjectCard` of [cards.md](cards.md) (R211, R212), drawn from its own type's **card list** (cards.md R209, R210) instead of its type's `preview` (D-2054 amends D-1891 and D-1904: their `preview` becomes `card`). **Status: approved, 2026-11-22** (cards.md's AP-1571…AP-1604 → D-2076…D-2109), and the changed tests are in cards.md's table "Existing criteria this slice changes".

**What changes in parts one to three.** R187's row `Card` and R205's rows `Attributes`, `Several types` and `A Task card` read "the card's own type's card list (cards.md R210) drawn as cards.md R211, R212" where they say `On cards` attribute or `preview`; an empty value draws nothing (D-2065) instead of the faint `No <attribute>` pill; the grouping key stays hidden as D-1793 and D-1769 say; R205's `columns on a board` row and D-1910 stand unchanged (a board never reads `columns`). The lane name `No <attribute>` (`board.none`) stays.

**Fixture:** cards.md's (the `views/` base, `new-empty/.tegg/`, the `cards/` overlay; test clock `2026-11-19T10:00:00+01:00`, region `en-US`), and the `views-tasks` overlay (part three's clock) for AC-31.

### FR-QRY-05 Board cards are object cards (D-2054; amends AC-12, AC-28)

- **AC-30** **Every board card is an `ObjectCard` of its own type's card list (cards.md R211…R213; T2).** On `Rozečtené` (Book has no `card:`, so R210's `tags, body, author, status, modified`; `status` groups): Účetní ze Žižkova's card is an `article` `Book: Účetní ze Žižkova` with `data-object-card`, the lead `svg[data-icon="book"]` (D-2056), the title and `More actions for "Účetní ze Žižkova"`, the text `Kriminálka z kanceláře nad hospodou.`, no pill (no `[data-attribute="status"]`, no `[data-attribute="rating"]`, no `No Rating`), and the footer `Jana Brázdová` (chip) and `Edited Mon`; Dům u řeky shows `#doporučené`. On `Podle autora` (relation grouping) the `author` chip is hidden and the footer holds only the date; on `Podle žánru` a book with two genres shows both genre pills (D-1769) though `genres` isn't on Book's card. `Výlety podle stavu` shows cards.md R218's Výlet cards without the `stav` pill. A runtime board over `[book, výlet]` grouped by `tags` draws each card by its own type's list. Adding `rating` through Book's `Card` section (one `book.yml` write of `card:`, cards.md FR-TYP-11 AC-21) adds a Rating pill to every Book card on every board within 2 s; no query file is written and `Rozečtené.yml`'s `columns: [author, rating]` stays byte for byte (D-1910). The board's drags, `+`, menus and keyboard (AC-12…AC-22) are unchanged. *(L5; L1 for the parts)* Test: `fr_qry_05_ac30_board_cards_are_object_cards`
- **AC-31** **The Task card on boards follows Task's card list (D-1904, D-2054; cards.md R211 row `Task`; T2).** On part three's `Schedule`, `Kanban`, a board block in a note and a runtime board over `[task]` grouped by `priority`, every Task card is the `ObjectCard` of cards.md FR-TYP-11 AC-14: R43's checkbox, Task's default card list (cards.md R210) drawn with R43's chip rules and the grouping key hidden (AC-29's cases unchanged), the source chip `Porada` on Zavolat Janě in the footer, tags, two body lines, `More actions` with R43's items plus `Move to ›`. Adding `projekt` to Task's card in Type settings › `Card` writes `task.yml`'s `card:` line once (`card: [tags, body, status, due, priority, recurrence, source, projekt]`) and, within 2 s, adds a `projekt` link chip on Tasks whose `projekt` is set: in the pill area when the task has a `source` (the source chip, first on the list, keeps the footer), in the footer when it has none (cards.md AP-1579); removing `priority` hides every priority chip. *(L5; L1 for the parts)* Test: `fr_qry_05_ac31_task_card_follows_the_card_list`

---
---

# Part five: slice Q3, display and grouping (0.7.0)

Slice **Q3** (plan `docs/archive/plans/q3-display-and-grouping-plan.md`; owner decisions D-2172…D-2187, BRD v1.249), planned as **0.7.0**. The plan calls this "part four"; it is **part five** here because part four is slice OC (0.6.0) above. Boards: `design/edit-note-page/Views.dc.html` (A, B, W1, D3, D1, D2, H1, H2, C, E, G, F), `ViewsDark`, `ViewsApp`, `ViewsAppDark`. Board F draws `view`, `group_by`, `lanes` and `lane_order` in the query file: they stay valid there as the **defaults** (D-2174). Board G's dot on a differing block is superseded by D-2176. Board D3's `Finished by month` isn't built (D-2180). `TasksQKanban`, `TasksQSpec` and `QueryBlock` are stale (D-2187). Where a board and a decision differ, the decision wins. Where neither decided, a point went to the owner (end of this part); a criterion that follows one names its AP and decision.

**Status: approved, 2026-11-23.** AP-2050…AP-2058 at the end of this part are decided as D-2188…D-2196 (BRD v1.250). The problems the contract found (`docs/contracts/v1-views.md` part four §46) are fixed here as D-2203 (BRD v1.251).

Decisions this part carries out:
- **D-2172**: three displays, List, Table, Wall. Wall replaces Board and Kanban. The file key stays `view`.
- **D-2173**: grouping in every display. `Lanes: Columns | Rows` sits in the Group menu.
- **D-2174**: `view`, `group_by`, `lanes` and `lane_order` are per usage. **D-2175**: no View, Lanes or Group by row in the editor. **D-2176**: no dot on a differing usage; `Use the query's display` / `grouping` instead.
- **D-2177**: a usage's column widths live in the vault. **D-2178**: `All <plural>` keeps its display and grouping on this Mac. **D-2179**: no migration.
- **D-2180**: no month grouping. **D-2181**: period groups in a Table or List are flat. **D-2182**: no row drag between groups. **D-2183**: no `New <Type>` in a group. **D-2184**: only groups that have rows.
- **D-2185**: an ungrouped wall is windowed and meets 225 ms p95. **D-2186**: FR-QRY-05 reworded. **D-2187**: stale boards.

These amend D-1769, D-1770, D-1773, D-1776, D-1778, D-1836, D-1845 and D-1849.

**Scope.**
- **FR-QRY-05**:
  - the display switch;
  - the Group menu;
  - the ungrouped wall;
  - the grouped wall (today's board);
  - grouped Tables and Lists;
  - own and effective display and grouping;
  - widths in the vault;
  - old words.
- **FR-QRY-07**:
  - `New view`;
  - tab icons and the toolbar;
  - rename, duplicate, remove and trash carrying the new keys.
- **FR-QRY-01**:
  - the editor without View, Lanes and Group by;
  - sort inside groups.
- **FR-TYP-09**: `All <plural>` display and grouping on this Mac.
- **FR-TYP-01**: Type settings › Views names.
- **FR-TSK-04**, **FR-TSK-05**: Schedule and Kanban as walls.
- **NFR-PERF-07**: the ungrouped wall and grouped Tables.
- This part's pieces of FR-QRY-06, FR-QRY-08, FR-QRY-09, FR-FMT-06, FR-FMT-07, FR-FMT-12, AR-07, FR-LNK-03, FR-SYN-02, FR-SYN-03, FR-SYN-06, FR-STO-07, NFR-POR-01, FR-UX-03 (palette only, D-1771), FR-UX-05, FR-UX-08 and NFR-OTH-02.

Reference tables R220…R228.

**Out of scope:**
- grouping by month (D-2180);
- row drags between groups and `New <Type>` rows in a Table or List group (D-2182, D-2183);
- a card per view (D-2055);
- editable table cells;
- a mark on a differing usage (D-2176);
- the Calendar view (D-1778);
- redrawing the stale boards (D-2187);
- inline (unsaved) fences, which keep D-1810 (AP-2056, D-2194 (e)).

**Risk tiers.** Q3 moves every display, grouping, lanes, lane-order and width change of a tab into the **type file**, and of a block into the **note** (D-2174, D-2177). A resize in a note now changes the note and its `modified:` (plan §4, accepted knowingly).

**T1, data loss** is the top risk. Those criteria are marked **(T1)** and check bytes, mtime and inode. Examples:
- a usage write that drops another item's own settings, an unknown item key, a comment, a fence line or a container prefix;
- a write that rewrites an old word (`board`, `vertical`, `horizontal`) in a key that didn't change (D-2179);
- a resize that writes once per pixel or per key press;
- any of these over an external change;
- a "migration" that rewrites files Tegg only reads.

**T2, silently wrong data** is next. Those criteria are marked **(T2)** and are checked against R228 and the brute-force oracle of queries.md FR-QRY-02 AC-8. Examples:
- a row in the wrong group, or a multi-value row shown only once;
- groups out of `lane_order` or option order;
- a group that has rows but is hidden, or an empty group shown in a Table;
- a usage drawn with the query's display when it has its own (or the reverse);
- `board` read as anything but `wall`;
- NFC/NFD spellings that split a group or a usage.

**Test layers** as in part one. New test files (proposal for the contract):

| Layer | Files |
| --- | --- |
| L1 | `packages/doc/test/query_usage_display.ac.test.ts` (fence bytes, `@tegg/doc`, D-82); `app/test/views_display_model.ac.test.ts` (effective values, the Group menu's choices, the group model of Table and List, write routing); `app/test/views_display_catalog.ac.test.ts` |
| L3 | `tests/fixtures/queries-files/expected-views-display.json` |
| L4 | `crates/tegg-core/tests/ac_views_display.rs`; `crates/tegg-schema/tests/ac_views_display_type_file.rs`; `crates/tegg-jobs/tests/ac_views_display_jobs.rs` |
| L5 | `app/webkit/views_display.ac.test.ts`; `app/webkit/views_grouped.ac.test.ts`; `app/webkit/views_wall.ac.test.ts` |
| L6 | `app/e2e/views_display.ac.test.ts`; benchmark `app/e2e/nfr_perf_07_wall.ac.test.ts` |

**Test clock** as in part one: `2026-11-19T10:00:00+01:00`, Europe/Prague, region `cs`, 1,440 × 900, sidebar open, right panel closed. `ui-state.json` holds no `typeViews`, `usageColumnWidths`, `usageFolded` or `allView` key unless a criterion says so. Tasks criteria use part three's clock and the `views-tasks` overlay.

**Fixtures.**
- Base `tests/fixtures/vaults/views/`, unchanged.
- Criteria that say **overlay** copy the base, then the new overlay `tests/fixtures/vaults/views-display/` (synthetic, D-50; README there), then `new-empty/.tegg/`.
- Tasks criteria: part three's `views-tasks` overlay.
- Expected bytes after writes: `tests/fixtures/queries-files/expected/views-display/`, written by the test author with the red tests (contract part four §43.4).

| Short | Path | Notes |
| --- | --- | --- |
| book.yml (overlay) | `.tegg/types/book.yml` | lines 13…28, a block `views:`: <br>• `Rozečtené` (14…15, `group_by: none`) <br>• `Přečtené 2026` (16…17, `view: wall`) <br>• `Výborné knihy` (18…21, `group_by: author`, `lane_order: ["[[Lucie Horká]]"]`, `widths: { title: 260, author: 180 }`) <br>• `Podle žánru` (22…24, `view: list`, `lanes: vertical`) <br>• `Podle autora` (25…27, `view: board`, `lanes: horizontal`) <br>• `Celá zeď` (28, plain) <br>`attributes:` on line 29 |
| Celá zeď | `.tegg/queries/Celá zeď.yml` | `view: board` (line 10) with **no `group_by`**, `lanes: horizontal` (line 11), `limit: 10`, `has_none_of [odloženo]`, title ↑, `columns: [author, status]` |
| Zobrazení | `Pages/Zobrazení knih.md` | id `…31`, modified `2026-11-18T09:00:00+01:00`. Six blocks: <br>• 1 (10…14): `Přečtené 2026`, `view: wall`, `group_by: none` <br>• 2 (18…23): `Rozečtené`, `view: table`, `lane_order: [To read]`, `widths: { title: 240 }` <br>• 3 (27…31): `Seskupeno podle data`, `view: list`, `group_by: { finished: period }` <br>• 4 (35…38): `Celá zeď`, `group_by: status` <br>• 5 (42…49): `Výborné knihy` with a comment and the broken `view: kanban`, `group_by: finished`, `lanes: diagonal`, `widths: široké` <br>• 6 (52…54): `Výborné knihy`, plain, in the callout `> [!tip] Na zeď` (line 51) |

**Shared definitions** as in parts one to three, plus:
- A **display** is `list`, `table` or `wall`.
- A **usage** is R194's: a tab or a block. `query/<name>` sets the defaults; `All <plural>` is not a usage.
- A usage's **own** and **effective** values follow R194, extended to `view`, `group_by`, `lanes`, `lane_order` and `widths` (R220).
- A **grouped** usage has an effective `group_by` other than none.
- A **group** is one group of a grouped Table or List: a header row and its rows. A **lane** is part one's, on a grouped wall.
- **One minimal write** as in parts one and two. For a note it is one autosave through the editor (D-1839).

---

## Existing criteria this slice changes (part five)

These criteria aren't edited here. Each test changes in the commit that builds Q3, with the trailer `AC-Test-Change: slice Q3 builds display and grouping per usage (D-2172…D-2187); approved-by: owner` (AP-2058). Expected-file and L3 corpus changes use a `Fixture-Change:` trailer.

**"Moves to the query page"** means: the same steps and expected bytes, run on `query/<name>`, where they still write the query file (D-2174). The list comes from a search of `app/webkit`, `app/test`, `app/e2e`, `crates/*/tests`, `packages/*/test` and `tests/fixtures/queries-files` for:
- the Board and Kanban display names, `views.kind.board`, `Board · by`;
- the editor's `View`, `Group by` and `Lanes` controls;
- the toolbar `Lanes` radiogroup and `Switch lanes`;
- query-file writes of `view`, `group_by`, `lanes` and `lane_order` from a tab or block;
- `usageColumnWidths` written by a tab or block resize;
- `view: board` without `group_by`;
- exact catalog key sets.

The test author confirms it with `./verify coverage` before the build.

| Criterion | Test(s) | Change | By |
| --- | --- | --- | --- |
| FR-QRY-07 AC-1 (tab icons follow the query's `view`) | `app/webkit/views_tabs.ac.test.ts` `fr_qry_07_ac1_tabs_come_from_views`; `app/test/views_model.ac.test.ts` `fr_qry_07_ac1_tabs_come_from_views` | The icon kind follows the tab's **effective** display; `board` becomes `wall` (D-2172). | FR-QRY-07 AC-33 |
| FR-QRY-07 AC-3 (on `Rozečtené` the toolbar holds the `radiogroup` `Lanes` with `Vertical` checked) | `views_tabs.ac.test.ts` `fr_qry_07_ac3_a_view_tab_shows_its_query` | The toolbar follows R223: the display switch, then `Group` reading `Status`. There is no `Lanes` radiogroup (D-2173). | FR-QRY-07 AC-33 |
| FR-QRY-07 AC-4 (c) and R185 `Create` (`Add view` › `Board`, hint `by Status`, writes `view: board`, `group_by`, `lanes: vertical`) | <br>• `views_tabs.ac.test.ts` `fr_qry_07_ac4_new_view_creates_a_query_and_a_tab_board_and_refusal` <br>• `crates/tegg-core/tests/ac_views_writes.rs` `fr_qry_07_ac4_new_view_creates_a_query_and_a_tab` <br>• `app/test/views_model.ac.test.ts` `fr_qry_07_ac4_new_view_creates_a_query_and_a_tab` (`newViewDef(BOOK, 'board')`) <br>• `app/test/views_tasks_model.ac.test.ts` `fr_qry_01_ac17_period_grouping_for_any_date` (its `newViewDef(BOOK, 'board')` line) <br>• `app/test/fake_views.contract.test.ts` `editor and column writes give the expected files` <br>• `app/webkit/views_cards.ac.test.ts` `fr_qry_05_ac28_cards_follow_preview_properties_new_board_writes_no_columns` <br>• expected file `tests/fixtures/queries-files/expected/views/new-view-board-book.yml` | There is no `Board` entry. `Wall` writes `view: wall` with no `group_by`, `lanes` or `columns` (board B). The (d) refusal part stands. | FR-QRY-07 AC-32 |
| FR-QRY-05 AC-10 (the editor's View offers `Table`, `List`, `Board`) | `app/webkit/views_board.ac.test.ts` `fr_qry_05_ac10_board_by_select` (its editor step) | The editor has no View (D-2175). The lanes, colours and hatching stand. | FR-QRY-01 AC-21 |
| FR-QRY-05 AC-11 and R185 `group_by` ("read only with `view: board`; kept and ignored with `list` / `table`"; a broken `group_by` "is drawn as a List") | `views_board.ac.test.ts` `fr_qry_05_ac11_group_by_kinds`; `ac_views_writes.rs` `fr_qry_05_ac11_group_by_kinds` | `group_by` with `view: table` now **groups** the Table (D-2173). A broken `group_by` on a wall draws the **ungrouped wall** with the notice, not a List (D-2179). `Seskupeno podle data` is then 17 cards, not 17 list rows. | FR-QRY-05 AC-36, AC-39 |
| FR-QRY-05 AC-17 (the toolbar's lanes switch; `lanes` written to the query file from a tab) | <br>• `views_board.ac.test.ts` `fr_qry_05_ac17_lanes_switch_writes_once`, `fr_qry_05_ac17_lanes_switch_writes_once_in_a_note_and_on_the_query_page` <br>• `ac_views_writes.rs` `fr_qry_05_ac17_lanes_switch_writes_once` <br>• expected `rozectene-lanes-horizontal.yml`, `podle-autora-lanes-horizontal.yml`, `podle-zanru-lanes-vertical.yml`, `-crlf`, `-no-newline` | There is no radiogroup: the Group menu's `Lanes` part replaces it. On a tab it writes the item. The query-file steps move to the query page. There the writer emits the new words: `lanes: rows`, `lanes: columns            # vertical nebo horizontal` (D-2179). The checked radio becomes the checked `Lanes` item, which still writes nothing. | FR-QRY-05 AC-34, AC-46 |
| FR-QRY-05 AC-19 (a lane drag on a tab writes the query file's `lane_order`) | `views_board.ac.test.ts` `fr_qry_05_ac19_lane_order_by_drag_and_reset` | On a tab a lane drag writes the item. The three drags and `Reset lane order` move to the query page, with unchanged bytes. The `No <attribute>` and `Abandoned` parts stand. The L4 test (`query_apply`) stands. | FR-QRY-05 AC-42, FR-QRY-06 AC-26 |
| FR-QRY-05 AC-21 text (`Switch lanes` in a block) and part two's FR-QRY-05 AC-26 last sentence (`Switch lanes` in block 3 writes `Rozečtené.yml`) | none (neither test switches lanes in a block) | Text only: a block's `lanes` goes to its fence (D-2174). | FR-QRY-05 AC-33 |
| FR-QRY-01 AC-12 (the editor for a view: `View`, `Group by`, `Lanes`; the `Genres` and `Table` commits) | `app/webkit/views_sort.ac.test.ts` `fr_qry_01_ac12_the_editor_for_a_view`; `ac_views_writes.rs` `fr_qry_01_ac12_the_editor_for_a_view` (type-only); expected `rozectene-group-by-genres.yml`, `rozectene-view-table.yml` (bytes stand) | The editor has none of these rows. The two commits move to `query/Rozečtené`'s Group menu and display switch, with the same bytes. Switching back writes `view: wall`. | FR-QRY-01 AC-21, FR-QRY-06 AC-26 |
| FR-QRY-01 AC-13 (what the editor's `Group by` offers) | `views_sort.ac.test.ts` `fr_qry_01_ac13_group_by_choices`; `app/test/views_model.ac.test.ts` `fr_qry_01_ac13_group_by_choices` | The same choices appear in the Group menu, with `None` first and the period entries after (R223). | FR-QRY-05 AC-34 |
| FR-QRY-05 AC-28 (part three: `New view` › `Board`; switching `Rozečtené` to `Table` in the editor) | `views_cards.ac.test.ts` `fr_qry_05_ac28_cards_follow_preview_properties` (its editor `View` step) and `…_new_board_writes_no_columns` | `New view` › `Wall`. `Table` comes from the display switch (an item write). | FR-QRY-07 AC-32 |
| queries.md FR-QRY-05 AC-8 (the View control has `Table`, `List`, `Board`; in core, `view: board` without `group_by` is a broken `group_by` drawn as a List) | `app/webkit/queries_block.ac.test.ts` `fr_qry_05_ac8_read_only_cells_two_views`; `crates/tegg-core/tests/ac_queries.rs` `fr_qry_05_ac8_read_only_cells_two_views` | No View in the editor. `view: board` without `group_by` is a **valid ungrouped wall** (D-2179): no `group_by` broken entry, no `group`, drawn as a wall. The read-only cells part stands. | FR-QRY-05 AC-46 |
| Slice Q tests that use the editor's View as a commit | <br>• `app/webkit/queries_editor.ac.test.ts` `fr_qry_01_ac6_editor_by_keyboard` (its `Table` step), `fr_qry_01_ac7_no_group_by_yet` (its `List` step; part one already superseded this criterion) <br>• `app/webkit/queries_a11y.ac.test.ts` `fr_ux_03_ac42_queries_without_the_pointer` <br>• `app/webkit/queries_live.ac.test.ts` `fr_syn_03_ac28_query_writes_check_the_base`, `fr_syn_06_ac44_only_query_actions_write` (their `viewChoice` steps) | The View step becomes the query page's display switch, with the same `view:` bytes, or is dropped where it only served as a commit. The rest stands. | FR-QRY-01 AC-21, FR-QRY-06 AC-26 |
| Parts two and one: widths per usage on this Mac (FR-QRY-05 AC-25, FR-STO-07 AC-11, FR-FMT-12 AC-13; part one's FR-QRY-05 AC-23 and FR-STO-07 AC-10 as amended) | <br>• `app/webkit/views_usage.ac.test.ts` `fr_qry_05_ac25_widths_per_usage`, `fr_sto_07_ac11_usage_state_is_machine_local`, `fr_fmt_12_ac13_usage_settings_are_nfc` <br>• `app/webkit/views_sort.ac.test.ts` `fr_qry_05_ac23_widths_per_query_shared_by_tab_and_blocks` <br>• `app/e2e/views.ac.test.ts` `fr_qry_05_ac23_widths_per_query_shared_by_tab_and_blocks`, `fr_sto_07_ac10_view_state_is_machine_local` (its tab width key) <br>• `app/e2e/views_usage.ac.test.ts` `fr_qry_05_ac25_widths_per_usage`, `fr_sto_07_ac11_usage_state_is_machine_local` <br>• `app/test/views_usage_model.ac.test.ts` `fr_qry_05_ac25_widths_per_usage`, `fr_fmt_12_ac13_usage_settings_are_nfc`, only if they assert that the usage width scope writes `ui-state.json` <br>• `app/webkit/views_writes.ac.test.ts` `fr_sto_07_ac10_view_state_is_machine_local`, only if it resizes a tab or block | D-2177: a tab's or block's resize writes `widths` into its item or fence once, when the drag ends. It is a vault write, not a `ui-state.json` entry. `query/<name>` keeps `usageColumnWidths["page:…"]`. Title's minimum, the relaunch and per-usage separation stand. Tests that only seed 0.6.0 entries and check that they move on a rename stand (`fr_qry_07_ac8_*`, `fr_qry_07_ac26_*`, `fr_lnk_03_ac25_*`). | FR-QRY-05 AC-43, AC-44, FR-STO-07 AC-16, FR-FMT-12 AC-16 |
| FR-SYN-06 AC-48, AC-49 (resizing writes nothing to the vault; the toolbar `Horizontal` radio writes `Rozečtené.yml`) | <br>• `views_usage.ac.test.ts` `fr_syn_06_ac49_each_usage_action_writes_one_file` (its tab resize) <br>• `app/e2e/views_usage.ac.test.ts` `fr_syn_06_ac49_each_usage_action_writes_one_file` <br>• `app/webkit/views_writes.ac.test.ts` `fr_syn_06_ac48_only_view_actions_write` (its `Horizontal` step) <br>• `app/e2e/views.ac.test.ts` `fr_syn_06_ac48_only_view_actions_write` (its `Horizontal` / `Vertical` steps) | A resize on a tab or block writes its type file or note once. `Lanes` from the Group menu writes the tab item (`book.yml`). The read-only tour stands without its resizes. | FR-SYN-06 AC-52 |
| FR-SYN-03 AC-30 (`Switch lanes` and a lane drag on a tab are refused on a changed `Rozečtené.yml`) | `app/webkit/views_writes.ac.test.ts` `fr_syn_03_ac30_view_writes_check_the_base` (its tab steps) | On a tab these are `book.yml` writes, refused with `views.changedOutside`. The query-file refusals move to the query page. The L4 test stands. | FR-SYN-03 AC-36 |
| FR-UX-03 AC-50, AC-51 (`Switch lanes` listed on a board; the keyboard tour's `Switch lanes` writes `Podle autora.yml`) | `app/webkit/views_a11y.ac.test.ts` `fr_ux_03_ac51_views_keyboard_only`; `app/test/views_registry.ac.test.ts` `fr_ux_03_ac50_view_commands` (exact id sets) | `Switch lanes` is listed on a grouped wall and writes the usage (the `Podle autora` tab writes `book.yml`). The id sets gain R227's commands. | FR-UX-03 AC-56, AC-57 |
| FR-UX-08 AC-24 (the `radiogroup` `Lanes` read with its radios) | `app/webkit/views_a11y.ac.test.ts` `fr_ux_08_ac24_views_for_voiceover`; `app/e2e/views.ac.test.ts` `fr_ux_08_ac24_views_for_voiceover` (`Lanes`, `Vertical`, `Horizontal` in the tree) | The display switch and the Group menu are read instead. | FR-UX-08 AC-27 |
| app-shell FR-UX-03 AC-13 (focus-indicator steps on the toolbar `Lanes` radios) | `app/webkit/focus_indicator.ac.test.ts` `fr_ux_03_ac13_no_focus_ring_after_a_pointer_click`, `fr_ux_03_ac13_keyboard_focus_shows_the_neutral_indicator` | The steps use the display switch's buttons. | FR-UX-03 AC-57 |
| Part three FR-TSK-04 AC-22 (the Schedule toolbar holds `Lanes` with `Horizontal` checked; tab icons `board`) | `app/webkit/views_tasks_page.ac.test.ts` `fr_tsk_04_ac22_header_tabs_and_toolbar`; `app/e2e/views_tasks.ac.test.ts` `fr_tsk_04_ac22_header_tabs_and_toolbar` (`Lanes` in the tree); `app/test/views_tasks_model.ac.test.ts` `fr_tsk_04_ac22_header_tabs_and_toolbar`, only if it lists the toolbar | The toolbar follows R223, with `Group` reading `Due date · by period`. The icons are `wall`. | FR-TSK-04 AC-30 |
| Part three FR-TSK-04 AC-26 (the editor from `Schedule` shows `View` Board, `Group by`, `Lanes`) | `app/webkit/views_tasks_queries.ac.test.ts` `fr_tsk_04_ac26_schedule_and_kanban_are_queries` | The editor has none of these rows. The done-lane checkbox and its writes stand (AP-2050). | FR-QRY-01 AC-21 |
| Part three FR-QRY-01 AC-17 (the editor's `Group by` lists the period choices; `Created · by period` + `Done` writes `Projekty podle termínu.yml`) | `views_tasks_queries.ac.test.ts` `fr_qry_01_ac17_period_grouping_for_any_date`, `…_on_the_query_page`; `app/test/views_tasks_model.ac.test.ts` `fr_qry_01_ac17_period_grouping_for_any_date`; expected `views-tasks/queries/projekty-group-created.yml` (bytes stand) | The choices are in the Group menu. The write moves to `query/Projekty podle termínu`, with the same bytes; on a runtime tab it writes the item. The L4 test stands. | FR-QRY-05 AC-34 |
| Part three FR-QRY-01 AC-18 and R201 (a broken period mapping is "drawn as a List"; `group_by` mapping and `done_lane` "read only with `view: board`") | `crates/tegg-core/tests/ac_views_tasks.rs` `fr_qry_01_ac18_period_and_done_lane_read_rules` (and any L5 twin); `tests/fixtures/queries-files/expected-views-tasks.json` | A broken `group_by` on a wall draws the ungrouped wall with the notice. A mapping `group_by` is read with every display. `done_lane` follows AP-2050. | FR-QRY-05 AC-36, AC-41 |
| Part three FR-TSK-05 AC-20, FR-UX-03 AC-53, FR-SYN-03 AC-32, FR-SYN-06 AC-50 (a lane drag on the `Kanban` tab writes `Kanban.yml` and leaves `task.yml` untouched) | <br>• `app/webkit/views_tasks_kanban.ac.test.ts` `fr_tsk_05_ac20_kanban_drags_and_lane_order` <br>• `app/webkit/views_tasks_a11y.ac.test.ts` `fr_ux_03_ac53_tasks_views_by_keyboard` <br>• `app/webkit/views_tasks_writes.ac.test.ts` `fr_syn_03_ac32_q2t_writes_check_the_base_kanban_lane_drag`, `fr_syn_06_ac50_tasks_views_write_only_what_the_user_changes` (its `lane drag` step) <br>• `app/e2e/views_tasks.ac.test.ts` `fr_syn_06_ac50_tasks_views_write_only_what_the_user_changes`, if it drags a lane | On the tab, a lane drag, `Move lane …` and `Reset lane order` write the `Kanban` item of `task.yml`. The base is `task.yml`; the alert is `"Tasks" changed outside Tegg. The views weren't changed.` `Kanban.yml` stays untouched. The `Kanban.yml` bytes move to `query/Kanban`. The L4 test stands. | FR-TSK-05 AC-23 |
| Part three FR-FMT-07 AC-35 (`Switch lanes` on `Schedule.yml` writes `lanes: vertical`) | `crates/tegg-core/tests/ac_views_tasks.rs` `fr_fmt_07_ac35_q2t_keys_round_trip`; expected `views-tasks/queries/schedule-lanes-vertical.yml`, `-crlf`, `-no-newline` | The writer emits `lanes: columns` (D-2179). | FR-FMT-07 AC-37 |
| types.md FR-TYP-01 AC-25, AC-27, AC-28 (`Board · by Status`, `Board · by Due date`; the key `typeSettings.viewBoardBy`) | `app/webkit/type_settings_oc.ac.test.ts` `fr_typ_01_ac25_views_lists_the_real_views`, `fr_typ_01_ac27_restore_default_views_inside_views`; `app/test/cards_catalog.ac.test.ts` `nfr_oth_02_ac24_card_and_picker_strings`, `fr_typ_01_ac28_type_settings_strings_themes_keyboard` | The texts become `Wall · by Status` and `Wall · by Due date`; the key becomes `typeSettings.viewKindBy` (R227). | FR-TYP-01 AC-29 |
| NFR-OTH-02 AC-17, AC-21, AC-23 (exact key sets) | `app/test/views_catalog.ac.test.ts` `nfr_oth_02_ac21_view_strings`; `app/test/queries_catalog.ac.test.ts` `nfr_oth_02_ac17_query_strings` (`R192_QUERY`, `R207_QUERY`); `app/test/views_tasks_registry.ac.test.ts` `nfr_oth_02_ac23_q2t_strings` | The sets lose R227's removed keys and gain its new ones. | NFR-OTH-02 AC-25 |
| L3 corpora | `tests/fixtures/queries-files/expected-views.json`, `expected-views-tasks.json` and their readers (`app/test/fake_views.contract.test.ts` `the twin fills the Q2 fields of summaries and rows` with `roz.view` `board`; the Rust L3 tests) | The DTO's `view` reads `wall` for `board`, and `lanes` reads `columns` / `rows`, as the contract's part four names them (§39.2; D-2203). | AR-07 AC-12 |
| Type-only (no behaviour change) | <br>• `crates/tegg-core/tests/`: `ac_queries_props.rs`, `queries_setup/mod.rs`, `cards_setup/mod.rs`, `ac_views.rs`, `ac_views_writes.rs`, `ac_views_round_trip_props.rs`, `ac_views_tasks.rs`, `ac_views_tasks_props.rs`, `ac_views_perf.rs`, `ac_cards_perf.rs` <br>• `app/webkit/views-helpers.ts`, `cards-helpers.ts` <br>• `app/e2e/nfr_perf_07_board.ac.test.ts`, `nfr_perf_07_cards.ac.test.ts` | Tests that build `View::Board` or `Lanes::Vertical` / `Horizontal` use the renamed variants. Hand-written `view: board` / `lanes: vertical` strings in their files stay valid (D-2179). | contract part four (D-2203) |
| `data-lanes` values | `views_board.ac.test.ts` (AC-10, AC-11, AC-17); `views_tabs.ac.test.ts` `fr_qry_07_ac15_views_follow_external_changes`; `views_tasks_kanban.ac.test.ts` `fr_tsk_05_ac19_kanban_lanes`; `views_tasks_queries.ac.test.ts` `fr_qry_01_ac17_*`; `views_tasks_schedule.ac.test.ts` `fr_tsk_04_ac27_live_and_midnight` | No change: the contract keeps `data-lanes` `vertical` / `horizontal` (part four §45 choice 4; D-2203). | contract part four |
| Part two's resizing in a block without an editor (R194, contract §13.3: "resizing and folding work"), now disabled (R222, FR-QRY-05 AC-45) | none: `app/webkit/views_usage.ac.test.ts` was searched (D-2203); no part-two test resizes in a block without an editor (`fr_qry_01_ac14_block_sort_is_its_own_without_an_editor` checks the sort only) | Text only: R194's "resizing works" for such blocks reads as "resizing is disabled". | FR-QRY-05 AC-45 |
| Reference rules: <br>• queries.md R142 `View` <br>• part one R185 `view` and `lanes` values; R186 `Add view` menu and toolbar; R187's `Vertical` / `Horizontal` names; R189 `View`, `Group by`, `Lanes`, `Limit`; R191 `board.switchLanes`; R192 keys <br>• part two R194 (the shared row), R195 `Place` and `Where it can't be written` (resizing works), R197 (`Editor Done`; `Lanes switch, lane drag, Reset lane order`; resize), R198 widths <br>• part three R201 (`Read only with view: board`), R204 `Toolbar`, R207 `query.editor.groupByPeriod*` <br>• cards.md R213's "Board views" wording | the tests above | Read with R220…R227. | this part |

Expected not to change:
- FR-QRY-05 AC-12…AC-16, AC-18, AC-20, AC-22, AC-30, AC-31 (a grouped wall is the board, FR-QRY-05 AC-38);
- FR-QRY-07 AC-2, AC-4 (a), (b), (d), AC-5…AC-15, AC-17…AC-31;
- FR-QRY-08 AC-2, AC-3; FR-QRY-09 AC-6…AC-8;
- FR-TSK-04 AC-23…AC-25, AC-27…AC-29; FR-TSK-05 AC-19, AC-21, AC-22;
- part three's migration and restore criteria (FR-QRY-07 AC-27…AC-29, FR-TYP-01 AC-11; AP-2057, D-2195);
- cards.md (the card itself is unchanged);
- NFR-PERF-07 AC-3…AC-6 (their files keep `view: board`).

---

## Reference tables (part five)

### R220. Display and grouping keys per usage (D-2174, D-2177, D-2178, D-2179; plan §3.1, §3.2)

| Key | Query file | A tab (its `views:` item) | A block (its fence) | `query/<name>` writes | `All <plural>` |
| --- | --- | --- | --- | --- | --- |
| `view` | the default | own | own | the query file | this Mac (R226) |
| `group_by` | the default | own; `none` = not grouped | own; `none` | the query file (`None`: AP-2053) | this Mac |
| `lanes` | the default | own | own | the query file | this Mac |
| `lane_order` | the default | own | own | the query file | none: option order, no drag (D-2178) |
| `widths` | none (kept and ignored if hand-written) | own (D-2177) | own | this Mac (`page:` key, R226) | this Mac (`typeColumnWidths`) |
| `sort`, `columns` | part two (R194) | | | | |
| `title`, `types`, `match`, `filters`, `limit`, `done_lane` | shared | none | none | | |

Values:

| Key | Values and read rules |
| --- | --- |
| `view` | `list`, `table` or `wall`. `board` reads as `wall` (D-2179). Any other value is broken. Missing in the query file = `list` (R185). |
| `group_by` | R185's attribute kinds and R201's `{ <date key>: period }`, now valid with **every** display (D-2173). `none`: not grouped (a usage's own value; in a query file, AP-2053). <br>Broken: another kind, an unknown key, `{ <key>: month }` (D-2180), a two-key mapping. A broken `group_by` on a wall draws the ungrouped wall with the notice (D-2179), not a List. |
| `lanes` | `columns` or `rows`. `vertical` / `horizontal` read as `columns` / `rows` (D-2179). Missing = `columns`. Any other value is broken. Used only on a grouped wall; kept and ignored otherwise, with no notice. |
| `lane_order` | as R185 and R201. It also orders the groups of a grouped Table or List. Values that name no group are kept and ignored. |
| `widths` | a mapping of column key to a whole number of px. A value outside R130's limits is drawn clamped, not rewritten. An unknown column key is kept and ignored. A non-mapping or non-integer value is broken (R130's defaults apply). |

| Rule | |
| --- | --- |
| Effective | the usage's own **valid** value, else the query file's effective value. An own value replaces the **whole** value; a `lane_order` is never merged with the query's. |
| Broken own value | R194's rule: the query's effective value is used and nothing is rewritten until that setting changes there. The notice `The setting <key> can't be read, so its default is used.` (`query.block.brokenKey`) shows once per broken key **that the effective display uses** (AP-2056, D-2194 (g)): <br>• `view` and `group_by`: always; <br>• `lanes`: on a grouped wall; <br>• `lane_order`: when grouped; <br>• `widths`: on a Table. |
| A query's broken key a usage replaces | no notice in that usage (R228 Zobrazení block 3) |
| Equal values | as R194: an own value equal to the query's stays own; only `Use the query's …` removes it (AP-2054) |
| A wall without `group_by` | valid: the ungrouped wall (D-2179) |
| Version | `version` stays 1 everywhere. No file is rewritten to change a word (D-2179). |

### R221. Where the keys go (FR-FMT-06, AR-07; plan §3.3; D-2179)

| Rule | |
| --- | --- |
| Order | in a `views:` item and in a fence: `name` / `saved`, `view`, `group_by`, `lanes`, `lane_order`, `sort`, `columns`, `widths` (plan §3.3). This extends R195 / R196: the new keys go before `sort`, and `widths` goes last. |
| Place | A missing key is inserted right after the nearest earlier key that is present, else right after `name:` / `saved:`. A present key is replaced in place (its line or block). A removed key loses its lines. |
| Style | <br>• `view`, `lanes`: plain scalars. <br>• `group_by`: a plain scalar, `none`, or a one-line flow mapping (`group_by: { finished: period }`). <br>• `lane_order`: one flow line with D-230 quoting (`lane_order: ["[[Lucie Horká]]"]`). <br>• `widths`: one flow mapping line, keys in the table's column order with Title first (`widths: { title: 300, author: 180 }`). <br>• Everything NFC. A replaced one-line key keeps its trailing comment (D-1457). |
| Words written | `wall`, `columns` and `rows`, only for the key being changed. An old word in another key, item, fence or file keeps its bytes (D-2179). |
| Items (R196) | <br>• A plain name becomes `  - name: <name>` plus the item's own keys. <br>• An item left with only `name` becomes plain. <br>• The list stays the flow line while every item is plain. <br>• Unknown item keys stay after the known ones. <br>• An unchanged item keeps its lines byte for byte. <br>• A changed item keeps the lines of every key the change doesn't touch (old words and trailing comments included); only the changed key's lines are replaced, inserted or removed; full-line comments inside it go (D-2200, D-2203). |
| Fences (R195) | <br>• Markers, info string, the `saved:` line (an NFD value too), comments, unknown lines, container prefixes and EOLs are kept. New lines get the `saved:` line's prefix. <br>• Written through the editor (D-1839): one transaction, one autosave, `modified:` per D-55, one undo step. |
| Query file | R185's write style and create order (`… sort, limit, view, group_by, lanes, lane_order, done_lane, columns, created, modified`); `modified:` set on each change |
| Older Tegg | 0.6.0 ignores unknown item keys (R196) and unknown fence lines (R195). It reads `view: wall` and `lanes: rows` in a query file as broken keys and keeps the file (D-1442). |

### R222. What each action writes (plan §4; D-2174, D-2177, D-2178)

| Action | Tab | Block | `query/<name>` | `All <plural>` |
| --- | --- | --- | --- | --- |
| Display switch | the item's `view` | the fence's `view` | the query file's `view` | `ui-state.json` (R226) |
| Group menu: an attribute, `None` | the item's `group_by` | the fence's `group_by` | the query file (`None`: AP-2053) | `ui-state.json` |
| Group menu: `Lanes`; `Switch lanes` | the item's `lanes` | the fence's `lanes` | the query file | `ui-state.json` |
| Lane drag (wall), group-header drag (Table, List), `Move lane …` | the item's `lane_order` | the fence's `lane_order` | the query file | not offered (D-2178) |
| `Reset lane order` | AP-2054 | AP-2054 | removes the line (D-1792) | not offered |
| Column resize (drag end; keys, `⌫`, `Reset column widths`: AP-2052) | the item's `widths` | the fence's `widths` | `ui-state.json` `usageColumnWidths["page:<name key>"]` | `typeColumnWidths` |
| `Use the query's display` | removes the item's `view` | removes the fence's `view` | not offered | not offered |
| `Use the query's grouping` | removes the item's grouping keys (AP-2054) | the fence's | not offered | not offered |
| Fold a group or lane (click, ⌥-click) | `ui-state.json` `usageFolded[<usage key>]` | same | same | `usageFolded["all:<type key>"]` |
| Sort, Columns | R197 (unchanged) | | | |
| Card drag between lanes, a lane's `+` | the object (unchanged) | | | |
| Editor `Done` | the query file: title, `Show`, filters, `Limit`, the done-lane checkbox | | | |

Every vault write here is **one** minimal write of one file, base-checked (FR-SYN-02, FR-SYN-03).

There is **no** write when the result equals the disk. That covers:
- choosing the pressed display, the checked grouping or the checked `Lanes` item;
- a drop at its own place;
- a resize that ends at its starting width.

A usage that can't be written has these controls disabled (FR-QRY-05 AC-45).

### R223. The display switch, the Group menu, the toolbar and the editor (boards A, C, D3, G, H1, H2; D-2172, D-2173, D-2175, D-2176)

| Part | Rules |
| --- | --- |
| Display switch | <br>• **Where:** a view tab's toolbar, `All <plural>`, a saved-query block's header and `query/<name>`. <br>• **Element:** a `group` named `Display` with three `button`s, `List`, `Table` and `Wall`, in that order. Each shows its icon, with the name as its accessible name and tooltip. The effective display has `aria-pressed="true"`. <br>• **Keys:** moving the focus (Tab, ←/→) writes nothing; choosing (click, ⏎, Space) writes once. <br>• **Effect:** filters, sort, grouping, columns, widths and folds are kept; only the drawing changes (board A). |
| `Group` button | <br>• **Place:** right of the display switch. <br>• **Element:** a `button` with `aria-haspopup="menu"` and `aria-expanded`. <br>• **Visible text:** the effective grouping's name when grouped (`Status`, `Due date · by period`; boards D1, H2), `Group` otherwise. <br>• **Names:** AP-2056, D-2194 (c). |
| Group menu (board D3) | <br>• **Element:** the `menu` `Group by`, placed inside the window by FR-QRY-07 AC-19's rule (`data-popup="group"`). <br>• **Items, in order:** <br>&nbsp;&nbsp;– a scope line (R227); <br>&nbsp;&nbsp;– the `menuitemradio` `None`; <br>&nbsp;&nbsp;– the attributes that can group: Select, multi-select and relation attributes of the query's single type in schema order, then `Tags`, then `<Name> · by period` for each Date and Date-time attribute in schema order, then `Created · by period`, `Modified · by period` (FR-QRY-01 AC-13, AC-17); <br>&nbsp;&nbsp;– for a query over several types: `None`, `Tags`, `Created · by period`, `Modified · by period`. <br>The effective grouping has `aria-checked="true"`. No month entry (D-2180). <br>• **Lanes part:** only on a **grouped wall**. A separator, then a `group` `Lanes` with the `menuitemradio`s `Columns` and `Rows`. It isn't shown on a Table, a List or an ungrouped wall. <br>• **Usage part:** when the usage has the keys, a separator and `Use the query's grouping` and `Use the query's display` (AP-2054). <br>• **Keys:** choosing an item writes once and closes the menu. Esc writes nothing and returns the focus to `Group`. |
| Toolbar (view tab) | <br>• **Order:** `Filter <plural>…`, `Filter by tag`, the display switch, `Group`, the sort button, `Columns`, `View actions` (boards A, H2). <br>• **`Columns`:** on Table, and on List where it is today; never on a Wall (D-1910). <br>• **No** `Lanes` radiogroup anywhere (D-2173). <br>• **`All <plural>`:** the same, with its machine-local sort and Columns (D-1240). |
| Block header (board G) | <br>• The display switch and `Group` come before the sort icon; the rest is part two's. <br>• A block that differs from its query shows **no** dot, badge or other mark (D-2176). |
| Editor (board C; D-2175) | <br>• **Rows:** `Show`, the filters and `Limit` (AP-2051). <br>• **No** `View`, `Lanes`, `Group by`, `Sort` or `On cards` row. <br>• **Done-lane checkbox:** shown when the query file's own `group_by` makes `done_lane` valid (R201; for which groupings, AP-2050). |

### R224. The wall (boards W1, D1, D2; D-2172, D-2185)

| Part | Rules |
| --- | --- |
| Ungrouped | <br>• **Cards:** every result as its own type's card (cards.md R211…R213). <br>• **Grid:** wraps, with as many columns as fit while each card is at least 220 px. Every card is 220…300 px wide (± 1 px); with fewer cards than columns they are 300 px and left-aligned. <br>• **Order:** the usage's effective sort, then title, then path; left to right, row by row. <br>• **Not drawn:** lanes, `No <attribute>`, hatching, the `+` tile, card drags and `Move to`. The hidden-grouping rule doesn't apply: every card key shows. <br>• **Scrolling:** with the page, never sideways. <br>• **Windowed:** at most 150 card elements in the DOM (D-2185). <br>• **`limit`:** AP-2051. |
| Grouped | Today's board: R187, R201, R203 and R205 as amended by cards.md. <br>• `Columns` is R187's "Vertical" (236 px lanes, sideways scroll); `Rows` is R187's "Horizontal" (wrapping rows, chevrons, folds). <br>• Unchanged: hatched excluded lanes, card drags, the `+` tile, lane drags, no paging, the hidden grouping key (D-1769), and period lanes with the done lane. |
| In a note | Ungrouped: the grid inside the note column. Grouped: D-1773. |

### R225. Grouped Table and List (boards H1, H2; D-2181…D-2184)

| Part | Rules |
| --- | --- |
| Groups | <br>• **Source:** the grouping's lanes by R187's and R203's rules (option groups, then unknown values, `No <attribute>` last; tags; relations; periods). <br>• **Order:** the effective `lane_order` first, then the default order. <br>• **Only groups that have rows** (D-2184): no hatched, empty or excluded groups, and no empty period groups. |
| Group header | <br>• **Row:** full width, before its rows. It holds a chevron `button`, the value and the row count. <br>• **Value:** a Select option in its option colour (as R187's lane heading); a relation as the related object's chip (a reference, previewing per D-1164; board H2); a tag as `#<tag>`; a period as R203's label. <br>• **Button:** named `<value>, <count>` with `board.laneCountOf`'s forms (`Reading, 3 Books`), with `aria-expanded`. |
| Rows | <br>• **Order:** the usage's effective sort inside each group, then title, then path. <br>• **Columns:** a Table keeps its columns as configured (AP-2056, D-2194 (a)). <br>• **Multi-value** (multi-select, tags, multiple relation): the whole row appears under each of its values (D-1769). A row with no value is under `No <attribute>`. <br>• **Elements:** each row keeps `data-query-result`. |
| Period groups | Flat (D-2181): `today`, `week`, `later`, the no-value group and, with `done_lane`, `done` (AP-2050). R203's labels. The week group holds every remaining day, ordered by the sort; no day sub-headings. |
| Fold | <br>• **Click** on the header, or ⏎ / Space on its button: folds that group; its header and count stay. <br>• **⌥-click:** folds or unfolds every group. <br>• **Stored:** on this Mac per usage (`usageFolded`, part one's lane ids `option:<label>`, `relation:<path>`, `tag:<key>`, `period:today`, `none`, `done`). <br>• One fold list per usage, so folds made on its wall's rows apply to its Table and List too. |
| Header drag | <br>• **Grip:** `Drag to move the group`, shown on hover and focus. Not on `No <attribute>` or `done`, and not on `All <plural>` (D-2178). <br>• **Write:** a drop writes the usage's `lane_order`: every lane of the grouping as a wall would draw it (excluded and empty ones included), except `No <attribute>` and `done`, in the new order (D-1792's rule). A drop at its own place writes nothing. <br>• **Palette:** AP-2056 (d). |
| Not in Q3 | Rows aren't dragged between groups (D-2182). No `New <Type>` row or tile in a group (D-2183). |
| Windowing and `limit` | Windowing as FR-QRY-05 AC-9; `limit`: AP-2051. |

### R226. Machine-local state (FR-STO-07; D-1845, D-2177, D-2178)

| Key (proposal) | Holds |
| --- | --- |
| `allView[<type key>]` | `{ view, groupBy, lanes }` of `All <plural>` (D-2178). Missing = Table, not grouped. |
| `usageFolded[<usage key>]` | as R198 and R206, now also the folded groups of a Table or List. `all:<type key>` for `All <plural>`. |
| `usageColumnWidths[<usage key>]` | For a `tab:` or `block:` key: read only while that usage has no own `widths` (D-2177); 0.7.0 never writes it (first write: AP-2052). For a `page:` key: read and written as before. |
| `typeColumnWidths`, `typeSort`, `tagFilter`, `typeViews.lastTab` | unchanged |

The query rename still moves R198's keys (D-1797).

### R227. Commands and strings (FR-UX-03, NFR-OTH-02; D-1771)

Commands, palette only, no shortcut, `needsVault: true`, section `view`:

| Id (proposal) | Title | Listed on | Does |
| --- | --- | --- | --- |
| `display.list`, `display.table`, `display.wall` | `Display as list`, `Display as table`, `Display as wall` | a view tab, `All <plural>`, `query/<name>`, a selected saved-query block, each writable; never for the effective display | as the switch |
| `group.open` | `Group by…` | the same places | opens the Group menu at `Group`, with the checked item focused |
| `group.remove` | `Remove grouping` | the same places, when grouped | as `None` |
| `display.useQuery` | `Use the query's display` | a tab or a selected block with an own `view` (valid or broken) | R222 |
| `group.useQuery` | `Use the query's grouping` | a tab or a selected block with own grouping keys (AP-2054) | R222 |
| `board.switchLanes` (kept) | `Switch lanes` | a grouped wall (tab, `All <plural>`, page, selected block) | flips the usage's `lanes` |
| `board.resetLaneOrder` (kept) | `Reset lane order` | a grouped usage or page with an effective `lane_order`; not `All <plural>` | R222 |
| `board.lane*` (kept) | `Move lane left` / `right` / `up` / `down` | as part one; on a focused group header of a Table or List, AP-2056 (d) | R222 |

Catalog keys (proposal; texts AP-2056, D-2194).

New:
- **Display:** `views.kind.wall` `Wall` · `display.switch` `Display`.
- **Group button and menu:** `group.button` `Group` · `group.buttonBy` `Grouped by {grouping}` · `group.menu` `Group by` · `group.none` `None` · `group.byPeriod` `{attribute} · by period` · `group.lanes` `Lanes` · `group.columns` `Columns` · `group.rows` `Rows`.
- **Scope lines:** `group.scope.tab` `This tab's display and grouping` · `group.scope.block` `This block's display and grouping` · `group.scope.default` `Default for tabs and blocks without their own` · `group.scope.thisMac` `Display and grouping of this page on this Mac`.
- **Usage actions:** `group.useQuery` `Use the query's grouping` · `display.useQuery` `Use the query's display`.
- **Groups:** `group.drag` `Drag to move the group` · `group.moved` `Moved group {group}`.
- **Type settings:** `typeSettings.viewKindBy` `{display} · by {attribute}`.
- **Editor:** `query.editor.limitHint` `Applies to a List or Table without grouping` (AP-2051).
- **Commands:** `cmd.displayList` `Display as list` · `cmd.displayTable` `Display as table` · `cmd.displayWall` `Display as wall` · `cmd.groupBy` `Group by…` · `cmd.removeGrouping` `Remove grouping` · `cmd.useQueryDisplay` `Use the query's display` · `cmd.useQueryGrouping` `Use the query's grouping`.

**Removed:**
- `views.kind.board`, `views.kind.boardBy`, `typeSettings.viewBoardBy`;
- `query.editor.board`, `query.editor.groupBy`, `query.editor.groupByHint`, `query.editor.lanes`, `query.editor.groupByPeriod`, `query.editor.groupByPeriodHint`;
- `board.lanes`, `board.vertical`, `board.horizontal`, `board.verticalTitle`, `board.horizontalTitle`.

After this no catalog text names `Board` or `Kanban` as a display. `cmd.tasks.kanban` `Show Kanban` and the typeSettings texts that name the default views `Kanban` and `Schedule` stay: they are file names.

**Kept but not drawn** (AP-2056 (f)): `query.editor.view`, `query.editor.list`, `query.editor.table`, `query.editor.tableHint`.

**Reused:** `query.block.brokenKey`, `query.block.usageNotEditable`, `query.block.readOnly`, `views.changedOutside`, `views.kind.table`, `views.kind.list`, `board.laneCountOf`, `board.collapse`, `board.expand`, `board.none`, `board.dragColumn`, `board.dragRow`, `board.laneMoved`, `cmd.switchLanes`, `cmd.resetLaneOrder`, `cmd.lane*`, the `board.period.*` labels.

User content: query names, type names and plurals, attribute names, option labels, tag keys and titles.

### R228. Expected results (T2; test clock, `cs`; (C) also `en-US`)

On the overlay:

| Where | Expected |
| --- | --- |
| `type/book` tabs | `All Books` (table icon), `Rozečtené` (wall), `Přečtené 2026` (wall), `Výborné knihy` (table), `Podle žánru` (list), `Podle autora` (wall), `Celá zeď` (wall), then `Add view`. `17 Books`. |
| Tab `Rozečtené` | An ungrouped wall of 5 cards: Dům u řeky, Kniha o horách, Noční vlak, Účetní ze Žižkova, Světla přístavu (status ↑ by option order, then modified ↓). At 1,440 × 900, 4 per row. Each card shows its `Status` pill (`To read`, `To read`, `Reading`, `Reading`, `Reading`). `Group` reads `Group`; the menu has `None` checked, no `Lanes` part, and `Use the query's grouping`. |
| Tab `Přečtené 2026` | An ungrouped wall of 8 cards in R193's order: Mapa bez severu, Sto zimních dní, Cizí přístavy, Čarovná mapa / Šest cest k moři, Kniha o čaji, Tiché město, Zahrada v dešti, 4 per row. (C) `en-US`: Čarovná mapa before Cizí přístavy. Sort button `Finished ↓` `+2`. |
| Tab `Výborné knihy` | A Table grouped by Author: `Lucie Horká` 1 (Čarovná mapa), then `Eva Lindová` 2 (Cizí přístavy, Mapa bez severu). The headers are the authors' chips. Columns Title (260 px), Author (180 px), Status, Finished, with `Title ↑`. |
| Tab `Podle žánru` | A List grouped by Genres, 20 rows for 17 books: <br>• `Román` 6: Čarovná mapa, Dům u řeky, Mapa bez severu, Noční vlak, Sto zimních dní, Účetní ze Žižkova <br>• `Detektivka` 3: Čtvrtá zima, Tiché město, Účetní ze Žižkova <br>• `Poezie` 2: Písně z dálky, Zahrada v dešti <br>• `Eseje` 3: Kniha o čaji, Sto zimních dní, Světla přístavu <br>• `Cestopis` 5: Cizí přístavy, Čarovná mapa, Kniha o horách, Šest cest k moři, Zápisník z Tater ((C) `en-US`: Čarovná mapa, Cizí přístavy, Kniha o horách, Šest cest k moři, Zápisník z Tater) <br>• `No Genres` 1: Ostrov bez jména |
| Tab `Podle autora` | A grouped wall as rows (`lanes: horizontal` read as `rows`): R193's six lanes and counts, with chevrons. The Group menu has `Author` and `Rows` checked. |
| Tab `Celá zeď` | An ungrouped wall of 16 cards by title (`limit: 10` not applied, AP-2051, D-2189), no notice. Order: <br>• `cs`: Cizí přístavy, Čarovná mapa, Čtvrtá zima, Dům u řeky, Kniha o čaji, Kniha o horách, Mapa bez severu, Noční vlak, Písně z dálky, Sto zimních dní, Světla přístavu, Šest cest k moři, Tiché město, Účetní ze Žižkova, Zahrada v dešti, Zápisník z Tater <br>• (C) `en-US`: Čarovná mapa, Cizí přístavy, Čtvrtá zima, Dům u řeky, Kniha o čaji, Kniha o horách, Mapa bez severu, Noční vlak, Písně z dálky, Šest cest k moři, Sto zimních dní, Světla přístavu, Tiché město, Účetní ze Žižkova, Zahrada v dešti, Zápisník z Tater |
| Zobrazení block 1 | As tab `Přečtené 2026`, inside the note column, 3 per row |
| Zobrazení block 2 | A Table grouped by Status: `To read` 2 (Dům u řeky, Kniha o horách), then `Reading` 3 (Noční vlak, Účetní ze Žižkova, Světla přístavu). No `Read` group (D-2184). Columns Title (240 px), Author, Rating. |
| Zobrazení block 3 | A List grouped by the period of Finished, no day headings, no notice: <br>• `Today & earlier` 9: Cizí přístavy, Čarovná mapa, Čtvrtá zima, Kniha o čaji, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Zahrada v dešti <br>• `No Finished` 8: Dům u řeky, Kniha o horách, Noční vlak, Ostrov bez jména, Písně z dálky, Světla přístavu, Účetní ze Žižkova, Zápisník z Tater <br>No `This week` or `Later` group. |
| Zobrazení block 4 | A grouped wall as rows (the query's `lanes: horizontal`), 16 cards, no hatched lane: <br>• `To read` 2: Dům u řeky, Kniha o horách <br>• `Reading` 3: Noční vlak, Světla přístavu, Účetní ze Žižkova <br>• `Read` 9: Cizí přístavy, Čarovná mapa, Čtvrtá zima, Kniha o čaji, Mapa bez severu, Sto zimních dní, Šest cest k moři, Tiché město, Zahrada v dešti <br>• `Rozečteno` 1: Zápisník z Tater <br>• `No Status` 1: Písně z dálky |
| Zobrazení block 5 | A Table, not grouped: Cizí přístavy, Čarovná mapa, Mapa bez severu. Headers `Title ↑`, Author, Status, Finished at R130's default widths. Above it three notices in the order `view`, `group_by`, `widths`; no `lanes` notice. |
| Zobrazení block 6 | R193's `Výborné knihy` table |
| `type-settings/book` › `Views` | `Rozečtené` `Wall`, `Přečtené 2026` `Wall`, `Výborné knihy` `Table · by Author`, `Podle žánru` `List · by Genres`, `Podle autora` `Wall · by Author`, `Celá zeď` `Wall` (D-2194 (b), D-2203) |
| `query/Celá zeď` | as tab `Celá zeď` |
| `query/Rozečtené`, `query/Seskupeno podle data` | R193's board, and R193's notice for `Seskupeno podle data`. Under FR-QRY-05 AC-36, the latter becomes R193's 17 books as an **ungrouped wall** in the same order, with the notice. |
| `queries` | 10 rows, `Celá zeď` first (Created ↓). Six rows carry `Books page`. |
| Type settings › Views (`type-settings/book`) | `All Books` `Default · always first`, `Rozečtené` `Wall`, `Přečtené 2026` `Wall`, `Výborné knihy` `Table · by Author`, `Podle žánru` `List · by Genres`, `Podle autora` `Wall · by Author`, `Celá zeď` `Wall` (the Table and List forms are AP-2056, D-2194 (b)) |

On the base fixture:

| Where | Expected |
| --- | --- |
| `All Books`, Group › `Status`, Table | <br>• `To read` 3: Dům u řeky, Kniha o horách, Ostrov bez jména <br>• `Reading` 3: Noční vlak, Účetní ze Žižkova, Světla přístavu <br>• `Read` 9: Mapa bez severu, Sto zimních dní, Čarovná mapa, Cizí přístavy, Šest cest k moři, Kniha o čaji, Tiché město, Zahrada v dešti, Čtvrtá zima <br>• `Rozečteno` 1: Zápisník z Tater <br>• `No Status` 1: Písně z dálky <br>Modified ↓ inside each group; no grips. |
| `All Books` as Wall | 17 cards in R193's `All Books` order |
| Tab `Přečtené 2026`, Group › `Genres`, Table | 10 rows for 8 books, no `No Genres` group: <br>• `Román` 3: Mapa bez severu, Sto zimních dní, Čarovná mapa <br>• `Detektivka` 1: Tiché město <br>• `Poezie` 1: Zahrada v dešti <br>• `Eseje` 2: Sto zimních dní, Kniha o čaji <br>• `Cestopis` 3: Cizí přístavy, Čarovná mapa, Šest cest k moři ((C) `en-US`: Čarovná mapa, Cizí přístavy, Šest cest k moři) |

On the `views-tasks` overlay (part three's clock; **(W)** `en-US` in brackets):

| Where | Expected |
| --- | --- |
| `Schedule` switched to Table | Flat groups: <br>• `Today & overdue` 4: T01, T02, T03, T14 <br>• `This week` 4: Koupit dárek (T04), Nákup (T19), Cizí stav (T15), Úklid garáže (T05) [`en-US` 3, without T05] <br>• `Later` 2: T06, T07 [`en-US` 3: T05, T06, T07] <br>• `Not scheduled` 5: T08, T09, T17, T16, T18 <br>• `Done` 2, folded: T10, T12 (AP-2050, D-2188) <br>No day sub-headings. |
| `Kanban` switched to List | <br>• `To do` 10: T01, T03, T19, T05, T06, T07, T08, T17, T16, T18 <br>• `In progress` 2: T02, T09 <br>• `Waiting` 1: T04 <br>• `Done` 2: T10, T12 (AP-2050, D-2188) <br>• `Rozpracováno` 1: T15 <br>• `No Status` 1: T14 |

---

### FR-QRY-05 Display and grouping (part five; D-2172…D-2186)

- **AC-32** **The display switch on a tab writes its item (R222, R223; D-2172, D-2174; T1).** On the base fixture, on `type/book` › `Přečtené 2026`, the `Display` group has `Table` pressed.
  1. Choosing `Wall` writes `book.yml` once. Line 13 is replaced by `views:` / `  - Rozečtené` / `  - name: Přečtené 2026` / `    view: wall` / `  - Výborné knihy`. `Přečtené 2026.yml` and Čtení stay byte-, mtime- and inode-identical.
  2. Within 300 ms the tab draws R228's 8 cards. Filters and sort are kept; the sort button still reads `Finished ↓` `+2`.
  3. `query/Přečtené 2026` and Čtení's block still draw the Table.
  4. Choosing `Wall` again writes nothing.
  5. `List` replaces only `    view: wall` by `    view: list`.
  6. `Use the query's display` (AP-2054, D-2192) writes the flow line back: `book.yml` equals the fixture byte for byte.
  7. On a grouped usage, switching displays keeps the grouping, `lane_order` and folds (FR-QRY-05 AC-39).

  *(L5; L4 for the bytes; L1 for the routing)* Test: `fr_qry_05_ac32_display_switch_on_a_tab`
- **AC-33** **In a block and on the query page (R222; D-2174, D-1839; T1).** On the base fixture:

  (a) In Čtení's `Přečtené 2026` block, `Wall` writes one autosave:
  - it inserts `view: wall` after line 11 and sets line 6 `modified:` per D-55; every other byte is kept;
  - the query file and `book.yml` are untouched;
  - the block draws the cards 3 per row inside the note column;
  - ⌘Z right after it restores the fence's lines, in one more autosave.

  (b) On the overlay's Zobrazení block 6, `Wall` inserts `> view: wall` after line 53.

  (c) On `query/Přečtené 2026`, `Wall` writes once: line 14 `view: table` → `view: wall`, and `modified:`. Within 1 s the `Přečtené 2026` tab and Čtení's block (no own `view`) draw walls, and they write nothing.

  (d) In Čtení's `Rozečtené` block, Group › `Lanes` › `Rows` inserts `lanes: rows` after line 15 of Čtení. `Rozečtené.yml` is untouched and the tab keeps columns. Then dragging `To read` before `Reading` inserts `lane_order: [To read, Reading, Read]` after the new `lanes: rows` line (expected `notes/cteni-2026-rozectene-lane-order.md`; D-2203).

  *(L5; L1 for the fence bytes; L4 for the query file)* Test: `fr_qry_05_ac33_display_and_grouping_in_a_block_and_on_the_query_page`
- **AC-34** **The Group menu (R223; boards D3, H1; D-2173, D-2175, D-2180; T1).** On the base `Výborné knihy` tab:
  1. `Group` (text `Group`) opens the `menu` `Group by` with the scope line `This tab's display and grouping`, then: `None` (checked), `Author`, `Status`, `Rating`, `Genres`, `Tags`, `Finished · by period`, `Created · by period`, `Modified · by period`. No month entry and no `Lanes` part (a Table).
  2. `Status` writes `book.yml` once: line 13 → `views:` / `  - Rozečtené` / `  - Přečtené 2026` / `  - name: Výborné knihy` / `    group_by: status`. `Group` then reads `Status`, and the Table shows one group, `Read` 3.
  3. `Wall` inserts `    view: wall` before `    group_by: status`. The menu now has the `Lanes` part with `Columns` checked.
  4. `Rows` inserts `    lanes: rows` after `group_by` and draws rows.
  5. `None` replaces `    group_by: status` by `    group_by: none`. The `Lanes` part goes; `    lanes: rows` stays in the item.
  6. `Status` again draws rows (the direction comes back).

  The menu lists `None`, `Tags`, `Created · by period`, `Modified · by period`:
  - on a runtime view over `[autor]` (only a Text attribute);
  - on a runtime view over `[book, autor]`.

  Other rules:
  - choosing the checked item writes nothing;
  - Esc closes the menu, writes nothing, and puts the focus back on `Group`;
  - at FR-QRY-07 AC-19's four window sizes the menu opens inside the window (`data-popup="group"`), also from the last block of a scrolled note.

  *(L5; L4 for the bytes; L1 for the choices)* Test: `fr_qry_05_ac34_group_menu`
- **AC-35** **Own and effective values (R220; D-2174, D-2176; T2).** On the overlay:
  1. Tabs and blocks draw R228; `query/Rozečtené` and Čtení's `Rozečtené` block draw R193's board.
  2. No usage shows a dot, badge or text saying it differs from its query (D-2176).
  3. On tab `Rozečtené`, `Use the query's grouping` (AP-2054) replaces lines 14…15 by `  - Rozečtené` in one write, and the tab draws R193's board.
  4. On `Přečtené 2026`, `Use the query's display` replaces lines 16…17 by `  - Přečtené 2026`.
  5. Neither action is offered on `Celá zeď` (plain), on `query/<name>` or on `All Books`.
  6. Choosing `Status` on tab `Rozečtené` writes `    group_by: status`: an own value equal to the query's stays own.
  7. On `query/Rozečtené`, Group › `Genres` changes the default. Within 1 s Čtení's block and Zobrazení block 2 (own `view: table`, no own `group_by`) regroup by Genres; block 2's own `lane_order: [To read]` names no genre, so its groups follow option order. Tab `Rozečtené` (own `none`) stays ungrouped. No usage file is written.

  *(L5; L4 for the run; L1 for the effective values)* Test: `fr_qry_05_ac35_own_and_effective_values`
- **AC-36** **Broken values (R220; T2).**

  (a) Zobrazení block 5:
  - It shows R228's Table with three notices in the order `view`, `group_by`, `widths`, and no `lanes` notice (AP-2056, D-2194 (g)). Opening, running, drawing and scrolling write nothing.
  - Its Group menu shows `None` checked (the query's) and `Use the query's grouping`.
  - Choosing `Author` replaces line 46 `group_by: finished` by `group_by: author` and that notice goes. Lines 44, 45, 47 and 48 keep their bytes.

  (b) Runtime item values: `view: Wall`, `lane_order: Reading`, `group_by: { due: month }` (D-2180) and `group_by: { finished: period, created: period }`. Each draws the query's value with its notice, and the file isn't rewritten.

  (c) Runtime `widths` values:
  - `widths: { title: 90 }` draws Title at R130's minimum, 160 px, with no notice and no rewrite;
  - `widths: { neznámý: 200 }` is kept and ignored.

  (d) A broken `group_by` in a query file on a wall: `Seskupeno podle data` draws an **ungrouped wall** of its 17 books by title with `The setting group_by can't be read, so its default is used.` (D-2179; was a List). A runtime copy of `Schedule.yml` with `group_by: { due: month }` draws the 17 non-Cancelled tasks as an ungrouped wall with that notice.

  *(L4; L5; L3)* Test: `fr_qry_05_ac36_broken_values`
- **AC-37** **The ungrouped wall (R224; board W1; D-2172, D-2185; T2; (C)).** On the overlay's tab `Přečtené 2026`:
  - **Cards:** 8 `article`s `Book: <title>` (cards.md R211) in R228's order.
  - **Sizes:** at window widths 800, 1,024, 1,440 and 2,560 (sidebar open), every card is 220…300 px wide (± 1 px). The number of columns is the most that fits at 220 px or more. The page never scrolls sideways.
  - **Few cards:** a runtime two-card wall at 1,440 shows two 300 px cards, left-aligned.
  - **Nothing hidden:** on tab `Rozečtené` every card shows its `Status` pill.
  - **Not drawn:** no lane, no `No <attribute>`, no `+` tile. A pointer drag on a card moves nothing and writes nothing. `More actions` has no `Move to`.
  - **Sort:** a change in the sort popover reorders the wall within 300 ms, in one item write.
  - **Limit:** tab `Celá zeď` shows all 16 cards (AP-2051, D-2189).
  - **Keyboard** (D-1771's arrows): Tab focuses the first card. → / ← move in reading order, and ↓ / ↑ move to the same column of the next or previous row. ⏎ opens the card; Back returns with the focus on it.

  *(L5; L1 for the grid model)* Test: `fr_qry_05_ac37_ungrouped_wall`
- **AC-38** **A grouped wall is today's board (R224; D-2172; T1, T2).** These pass unchanged on grouped walls:
  - FR-QRY-05 AC-12…AC-16, AC-18, AC-20, AC-22, AC-30, AC-31;
  - FR-QRY-08 AC-2, AC-3; FR-QRY-09 AC-6, AC-7;
  - FR-TSK-04 AC-23…AC-25; FR-TSK-05 AC-19, AC-21, AC-22.

  On the overlay:
  - tab `Podle autora` draws R193's six lanes as rows;
  - Zobrazení block 4 draws R228's rows;
  - a card drag in block 4 writes the book with FR-QRY-05 AC-13's rule (one write of the object) and never writes Zobrazení.

  *(L5)* Test: `fr_qry_05_ac38_grouped_wall_is_the_board`
- **AC-39** **The grouped Table (R225; board H1; D-2181…D-2184; T2; (C)).** On the overlay's tab `Výborné knihy` (R228):
  - Each group header is a full-width row with its chevron button, the author's chip (previewing and opening as any chip) and its count.
  - The `Author` column stays (AP-2056, D-2194 (a)).
  - A click on `Title` sorts inside every group (`Eva Lindová`: Mapa bez severu, Cizí přístavy) and writes the item's `sort` once. The groups keep their order.
  - There is no `New Book` row or tile in any group.
  - Dragging a row onto another group's header moves nothing and writes nothing.

  On Zobrazení block 2: R228, with no `Read` group, although `Read` is a hatched lane on the wall of the same query.

  On the base tab `Přečtené 2026` grouped by `Genres`: R228's 10 rows. Sto zimních dní and Čarovná mapa each appear in two groups with identical cells (`Genres` shows both values in both rows).

  *(L5; L4 for `group`; L1 for the group model)* Test: `fr_qry_05_ac39_grouped_table`
- **AC-40** **The grouped List (R225; board H2; T2; (C)).**
  - On the overlay's tab `Podle žánru` the groups and rows are R228's; each row is R141's list row.
  - Choosing `List` on tab `Výborné knihy` shows chip headers. A runtime book `Dvě ruce` (`author: ["[[Eva Lindová]]", "[[Tomáš Rybář]]"]`) is listed under both.
  - On `Podle žánru`, `Wall` replaces line 23 `    view: list` by `    view: wall` and draws **columns** (line 24 `    lanes: vertical` is read as `columns` and keeps its bytes).

  *(L5)* Test: `fr_qry_05_ac40_grouped_list`
- **AC-41** **Period groups in a Table or List are flat (R225; D-2181; T2).**
  - Zobrazení block 3 is R228's: no element `div[role=group][data-day]` and no heading `sobota 21.`.
  - With runtime books `Nová kniha` (`finished: 2026-11-21`) and `Pozdní kniha` (`finished: 2026-12-05`), the groups are `Today & earlier` 9, `This week` 1, `Later` 1, `No Finished` 8, in that order.
  - With the clock on Sunday 2026-11-22 there is no `This week` group, and `Nová kniha` is in `Today & earlier`.
  - Tasks: FR-TSK-04 AC-30.
  - The `Done` group follows AP-2050.

  *(L4 for `group`; L5)* Test: `fr_qry_05_ac41_period_groups_are_flat`
- **AC-42** **Group order and folds (R225; D-2182, D-1845; T1).**

  (a) Header drags:
  - In Zobrazení block 2, dragging `Reading` by its grip above `To read` replaces line 21 by `lane_order: [Reading, To read, Read]` in one autosave (every lane of the grouping, the hidden `Read` included).
  - On the overlay's tab `Výborné knihy`, dragging `Eva Lindová` above `Lucie Horká` replaces line 20 by `    lane_order: ["[[Eva Lindová]]", "[[Lucie Horká]]"]`.
  - `No <attribute>` has no grip and nothing drops after it. A drop at its own place writes nothing.
  - On `query/Rozečtené` shown as a Table, the same drag writes FR-QRY-05 AC-19's `rozectene-lane-order-to-read-first.yml`.
  - `Reset lane order` follows AP-2054.

  (b) Folds:
  - A click on `Reading`'s header hides its rows, keeps the header and count, and sets `aria-expanded="false"`.
  - `ui-state.json` gets `usageFolded["block:id:01JB5V00000000000000000031/rozečtené#1"]` = `["option:Reading"]` in one `ui_state_set`; no vault file changes.
  - ⌥-click folds or unfolds every group. A relaunch keeps the folds.
  - The same fold list applies when the block shows the query as a wall in rows.

  *(L5; L1 for the fence bytes; L4 for the query file; L6 once for the relaunch)* Test: `fr_qry_05_ac42_group_order_and_folds`
- **AC-43** **Column widths are stored with the usage (R221, R222; D-2177; T1).** On the base fixture:

  (a) On tab `Přečtené 2026`:
  - Dragging `Resize Title` to 300 px writes **nothing during the drag** (the write counter stays 0 until release) and `book.yml` **once on release**: line 13 → `views:` / `  - Rozečtené` / `  - name: Přečtené 2026` / `    widths: { title: 300 }` / `  - Výborné knihy`.
  - Then `Resize Author` to 200 replaces it by `    widths: { title: 300, author: 200 }` (column order).
  - `ui-state.json` gets no `usageColumnWidths` entry. A drag that ends at its starting width writes nothing.

  (b) In Čtení's block, Title 200 inserts `widths: { title: 200 }` after line 11 in one autosave (`modified:` per D-55).

  (c) Places that keep widths on this Mac:
  - on `query/Přečtené 2026` a resize writes only `usageColumnWidths["page:přečtené 2026"]`, no vault file;
  - `All Books` keeps `typeColumnWidths`.

  (d) The overlay's tab `Výborné knihy` draws Title 260 and Author 180 with a fresh Application Support and on a second one (another Mac).

  (e) A wall has no resize handles.

  (f) Keyboard resizing, `⌫` on a handle and `Reset column widths` follow AP-2052, D-2190:
  - keys: one write when the handle loses the focus or 1 s after the last key;
  - `⌫` removes that column's entry;
  - `Reset column widths` removes `widths`;
  - each is one write.

  *(L5; L4 for the type-file bytes; L1 for the fence bytes; L6 once)* Test: `fr_qry_05_ac43_widths_are_stored_with_the_usage`
- **AC-44** **Widths kept on this Mac by 0.6.0 (D-2177; AP-2052, D-2190; T2).** On the base fixture, `ui-state.json` holds `usageColumnWidths["tab:book/přečtené 2026"] = { title: 200, author: 180 }` and `usageColumnWidths["block:id:01JB5V00000000000000000029/přečtené 2026#1"] = { title: 220 }`.
  1. The tab draws Title 200 and Author 180; Čtení's block draws Title 220. Opening writes nothing.
  2. The tab's first resize (Rating to 150) writes `    widths: { title: 200, author: 180, rating: 150 }`: the kept widths plus the new one, in column order.
  3. In the same step that usage's `ui-state.json` entry is removed (one `ui_state_set`). From then on the tab reads only its own widths.
  4. On the overlay, tab `Výborné knihy` (own widths) ignores a kept entry `{ title: 400 }`.

  *(L5; L6 once)* Test: `fr_qry_05_ac44_widths_kept_by_0_6`
- **AC-45** **Where display and grouping can't be written (R222; D-1839, D-1864; T1).**
  - **Blocks without an editor:** Čtení in the read view, a note in the Trash view, and a block inside an embedded note. The display switch, `Group` and the resize handles are `aria-disabled` with `Open the note to change how this block shows.`. Own values still apply: Zobrazení in the read view still draws block 2 grouped, with Title 240.
  - **A newer query file:** with a `version: 2` `Celá zeď.yml`, the switch, `Group`, group and lane grips and resize on its tab, page and blocks are `aria-disabled` with `Made by a newer version of Tegg. Read-only.`.
  - **A newer type file:** with a `version: 2` `book.yml`, the same tab controls are `aria-disabled` with the reason `Remove` has (FR-QRY-07 AC-12 (e)). Folding still works (machine-local).
  - **Inline fences:** no display switch and no `Group` (D-1810; AP-2056, D-2194 (e)).
  - Nothing is written in any of these cases.

  *(L5)* Test: `fr_qry_05_ac45_where_display_and_grouping_cant_be_written`
- **AC-46** **No migration: old words keep reading (D-2179; T1).**

  (a) **Reads.** `view: board` reads as `wall`, with `group_by` (`Rozečtené`) and without it (`Celá zeď`; queries.md FR-QRY-05 AC-8's file: no broken entry, no `group`). `vertical` / `horizontal` read as `columns` / `rows` in query files, items and fences.

  (b) **No rewrites.** On the base fixture, the overlay and `views-tasks`, none of these write a file or replace `board`, `vertical` or `horizontal` (bytes, mtime, inode):
  - opening, running and drawing every query, tab and block, and a relaunch;
  - every action that doesn't change `view` or `lanes`.

  (c) **A changed key gets the new word:**
  - on `query/Rozečtené`, `Rows` replaces line 15 by `lanes: rows`;
  - on `query/Podle žánru`, `Columns` replaces line 14 by `lanes: columns            # vertical nebo horizontal`;
  - on `query/Rozečtené`, `Table` then `Wall` write `view: table`, then `view: wall`;
  - on the overlay's `Podle autora` item, `Columns` replaces only line 27 by `    lanes: columns`; line 26 `    view: board` keeps its bytes.

  (d) **Unchanged.** `version` never changes. R202's `Schedule.yml` and `Kanban.yml` keep `view: board` (AP-2057, D-2195).

  *(L4; L5)* Test: `fr_qry_05_ac46_old_words_keep_reading`
- **AC-47** [manual] **Design review.** The owner compares these with boards `Views` A, B, W1, D3, D1, D2, H1, H2, C, G, `ViewsApp` and their Dark variants, and records each deviation as an issue or accepts it:
  - the overlay's `type/book` on every tab;
  - the Group menu with and without the `Lanes` part;
  - a grouped Table with a folded group and a header being dragged;
  - Zobrazení with its six blocks;
  - `All Books` as a grouped wall;
  - `Schedule` as a Table.

  *(manual)*

### FR-QRY-07 Views per type (part five)

- **AC-32** **`New view` offers Table, List, Wall (board B; D-2172; T1).**
  1. On `type/autor`, the `Add view` menu's group `New view` holds exactly `Table`, `List`, `Wall`: no `Board` and no `by <attribute>` hint.
  2. `Wall` + `Done` creates `New view.yml` with FR-QRY-07 AC-4 (b)'s bytes except that `view: table` becomes `view: wall` and there is no `columns` line (D-1910). It has no `group_by` or `lanes`.
  3. Then `views: [New view]` is written as in AC-4 (b).
  4. The tab draws an ungrouped wall, and `Group` reads `Group`.
  5. On `type/book`, `Wall` creates `types: [book]`, `view: wall`, with no `group_by`, `lanes` or `columns`.

  *(L5; L4 for the bytes; L1 for `newViewDef`)* Test: `fr_qry_07_ac32_new_view_offers_table_list_wall`
- **AC-33** **Tab icons and the toolbar (R223; boards A, H2; T2).**
  - On the overlay the tab icons are R228's: each tab's `data-view-kind` is its effective display (`table`, `wall`, `wall`, `table`, `list`, `wall`, `wall`).
  - Each view tab's toolbar holds R223's controls in R223's order. The page has no `radiogroup` named `Lanes`.
  - `Columns` shows on Table tabs and not on Wall tabs.
  - Another program changing line 17 to `    view: list` changes the icon and the drawing within 2 s, with no write.

  *(L5)* Test: `fr_qry_07_ac33_tab_icons_and_toolbar`
- **AC-34** **Rename, Duplicate, Remove and Trash carry the new keys (plan §6; R196; T1).** On the overlay:

  (a) **Rename.** `Rename…` on `Výborné knihy` to `Nejlepší knihy` runs the query rename job:
  - it changes line 18 to `  - name: Nejlepší knihy` and Zobrazení's lines 43 and 53 to `saved: Nejlepší knihy` / `> saved: Nejlepší knihy`;
  - lines 19…21 and Zobrazení's lines 44…48 keep their bytes;
  - Undo restores every byte.

  (b) **Duplicate.** `Duplicate` on that tab inserts after line 21 an item equal to lines 18…21 with the name `Výborné knihy (2)`: `group_by`, `lane_order` and `widths` are copied, folds aren't. The copy is selected.

  (c) **Remove.** `Remove from Books page` on `Podle žánru` removes lines 22…24. `Show a saved query` adds it back as a plain name.

  (d) **Trash.** `Move to trash` on `Podle autora` from its view menu removes lines 25…27. Undo restores them byte for byte (FR-QRY-07 AC-20, AC-21).

  *(L4 for the bytes; L5)* Test: `fr_qry_07_ac34_rename_duplicate_remove_trash_carry_the_keys`
- **AC-35** **Items with the new keys are read and kept (R220, R221; T1, T2).**
  - Opening the overlay writes nothing.
  - A sort change on tab `Celá zeď` turns line 28 into `  - name: Celá zeď` / `    sort: { by: title, order: desc }`; lines 14…27 keep their bytes.
  - Runtime: `x-barva: modrá` in the `Výborné knihy` item survives a display change of that item, after the known keys.
  - An NFD item name resolves as its NFC form.
  - With `Výborné knihy` listed twice with different `view`s, the first item wins.
  - A full-line comment between items goes on the next write (R196).

  *(L4; L5)* Test: `fr_qry_07_ac35_items_with_display_keys_read_and_kept`

### FR-QRY-01 The editor and sort inside groups (part five)

- **AC-21** **The editor without View, Lanes and Group by (board C; D-2175).**
  - From `Edit view` on `Rozečtené`, `Edit query` from Čtení's block, `query/Rozečtené`'s editor and `Edit view` on `Schedule`, the `dialog` `Edit query` has `Show`, the filters and `Limit` (AP-2051, D-2189).
  - It has no `View` control, no `Group by` combobox, no `Lanes` control, no `Sort` row and no `On cards` row.
  - On `Schedule` the checkbox `Done in its own lane, last 7 days` shows and writes as FR-TSK-04 AC-26. On `Rozečtené` it doesn't. On `Kanban`: AP-2050.
  - A filter change + `Done` writes only the query file's filter lines and `modified:`, never a `view`, `group_by` or `lanes` line.

  *(L5; L1)* Test: `fr_qry_01_ac21_editor_without_view_lanes_group_by`
- **AC-22** **Sort inside groups (R225; D-2181; T2; (C)).**
  - On the base tab `Přečtené 2026` grouped by `Genres` as a Table, the rows inside each group follow the tab's sort (R228).
  - A click on `Title` reorders every group by title (`Román`: Čarovná mapa, Mapa bez severu, Sto zimních dní) in one item write; the groups keep their order.
  - Ties: title, then path.
  - The L2 oracle of queries.md FR-QRY-02 AC-8 gains random groupings × displays: for every group with rows, the rows of a grouped Table and List equal the cards of that lane on the wall, in the same order.

  *(L4; L5; L2)* Test: `fr_qry_01_ac22_sort_inside_groups`

### FR-QRY-06 The query page sets display and grouping defaults (part five)

- **AC-26** **`query/<name>` writes the query file (R222; D-2174; T1).**
  - On `query/Rozečtené` the Group menu's scope line is `Default for tabs and blocks without their own`; `Status` and `Columns` are checked; `Wall` is pressed.
  - `Genres` writes `Rozečtené.yml` once, with `rozectene-group-by-genres.yml`'s bytes (D-2174; formerly the editor's).
  - `Table` writes `rozectene-view-table.yml`'s bytes.
  - On `query/Celá zeď`, `Status` inserts `group_by: status` after line 10 and the wall draws rows (line 11 `lanes: horizontal` is read).
  - `None` follows AP-2053.
  - Resizing on a query page follows FR-QRY-05 AC-43 (c).
  - Usages without own values follow within 1 s (FR-QRY-05 AC-35).

  *(L5; L4 for the bytes)* Test: `fr_qry_06_ac26_query_page_sets_display_and_grouping_defaults`

### FR-QRY-08 New objects by display (part five; D-2183)

- **AC-4** **Only wall lanes pre-fill (R224, R225).**
  - Grouped walls keep `New <Type> in <lane>` (FR-QRY-08 AC-2, AC-3).
  - A grouped Table or List has no `New <Type>` button, row or tile in or under any group.
  - An ungrouped wall has no tile.
  - The block's and the page's existing `New <Type>` (queries.md FR-QRY-08 AC-1) is unchanged in every display.

  *(L5)* Test: `fr_qry_08_ac4_new_objects_by_display`

### FR-QRY-09 Live display and grouping (part five)

- **AC-9** **Own and default values follow external changes (T2; NFR-PERF-08).** On the overlay, each of these shows within 2 s and writes nothing:
  - another program changing line 17 to `    view: table` redraws that tab as a Table;
  - changing `Rozečtené.yml`'s `group_by: status` to `genres` regroups `query/Rozečtené`, Čtení's block and Zobrazení block 2, while tab `Rozečtené` stays ungrouped;
  - editing Zobrazení's line 20 while it is open reloads it by the editor's rule and redraws block 2.

  *(L5; L4 for the watcher; L6 once with the helper)* Test: `fr_qry_09_ac9_display_and_grouping_follow_external_changes`

### FR-TYP-09 `All <plural>` (part five; D-2178)

- **AC-37** **Display and grouping of `All <plural>` on this Mac (R226; T2).** On the base `All Books`:
  - **Controls:** the display switch and `Group` work as on a tab, with the scope line `Display and grouping of this page on this Mac`.
  - **Wall:** 17 cards in R193's order.
  - **Group › `Status`:** R228's groups, with no grips; `Reset lane order` isn't listed.
  - **Grouped wall:** lanes in option order, with R187's card drag (one write of the object) and `+`.
  - **Writes:** each choice writes `ui-state.json` `allView.book` once and no vault file; `book.yml` stays byte-identical. Folds write `usageFolded["all:book"]`.
  - **Persistence:** choices survive a relaunch. A fresh Application Support opens a Table, not grouped.
  - **Not offered:** `Use the query's …`.
  - **Unchanged:** `Columns` still writes `book.yml`'s `columns` (D-1240), and the machine-local sort stands (FR-QRY-01 AC-20).

  *(L5; L6 once for the relaunch)* Test: `fr_typ_09_ac37_all_tab_display_and_grouping_on_this_mac`

### FR-TYP-01 Type settings names displays (part five; amends types.md AC-25, AC-27)

- **AC-29** **`Views` lists each tab's display (plan §7).**
  - On the overlay, `type-settings/book`'s `Views` list is R228's (`type-settings/book` row).
  - On the base, `Rozečtené` reads `Wall · by Status`.
  - On `views-tasks`: `Schedule` `Wall · by Due date`, `Kanban` `Wall · by Status`, `Čeká na ostatní` `Table`.
  - The text comes from each tab's effective display and grouping; a change on the type page shows within 1 s.
  - No text in the section says `Board`.

  *(L5; L1)* Test: `fr_typ_01_ac29_views_section_names_displays`

### FR-TSK-04 Schedule is a wall (part five; D-2172)

- **AC-30** **Schedule is a wall grouped by the due period (T1, T2).** On the `views-tasks` overlay:
  1. The `Schedule` tab has `Wall` pressed and `Group` reading `Due date · by period`. The menu has that item and `Rows` checked (from `lanes: horizontal`). R208 is unchanged.
  2. `Table` writes `task.yml` once: line 11 → `views:` / `  - name: Schedule` / `    view: table` / `  - Kanban` / `  - Čeká na ostatní`. `Schedule.yml` and every task file are untouched.
  3. The tab draws R228's flat groups, with no day sub-headings, no row drags and no `New Task` rows.
  4. `Wall` brings the day groups back.
  5. `Use the query's display` writes line 11 back byte for byte.

  *(L5; L4 for the bytes)* Test: `fr_tsk_04_ac30_schedule_is_a_wall_grouped_by_due_period`

### FR-TSK-05 Kanban is a wall (part five; D-2172, D-2174)

- **AC-23** **Kanban is a wall grouped by Status; its lane order is the tab's (T1).** On the `views-tasks` overlay:
  1. The `Kanban` tab has `Wall` pressed, `Group` reading `Status` and `Columns` checked, with R208's lanes.
  2. Dragging `Waiting`'s grip before `To do` writes `task.yml` once: line 11 → `views:` / `  - Schedule` / `  - name: Kanban` / `    lane_order: [Waiting, To do, In progress, Done, Rozpracováno]` / `  - Čeká na ostatní`. `Kanban.yml` and every task file stay byte-, mtime- and inode-identical.
  3. `Move lane left` / `right` write the same item. `Reset lane order` follows AP-2054.
  4. On `query/Kanban` the same drag writes part three's FR-TSK-05 AC-20 bytes into `Kanban.yml`.
  5. `List` draws R228's groups.
  6. A `task.yml` changed on disk refuses the drag with `"Tasks" changed outside Tegg. The views weren't changed.`.

  *(L5; L4 for the bytes)* Test: `fr_tsk_05_ac23_kanban_is_a_wall_lane_order_on_the_tab`

### FR-LNK-03 Renames reach usage lane orders (part five; AP-2055, D-2193)

- **AC-26** **The 4C rename patches relation values in usages' `lane_order` (D-1467; T1).** On the overlay, renaming `Lucie Horká` to `Lucie Horká-Nová` in Tegg:
  - patches line 20 to `    lane_order: ["[[Lucie Horká-Nová]]"]`, and the `lane_order` line of a runtime fence `lane_order: ["[[Lucie Horká]]"]`;
  - uses the job's base check, backup and Undo;
  - changes nothing else in `book.yml` or the note, and leaves `book.yml` without a `modified:` change (D-1467).

  *(L4; L5)* Test: `fr_lnk_03_ac26_renames_reach_usage_lane_order`

### FR-FMT-06 The fence with display and grouping keys (part five)

- **AC-8** **`@tegg/doc` reads and writes the new fence keys (R220, R221; T1).** `fenceUsage` reads `view`, `group_by` (a key, `none`, a period mapping), `lanes` (old and new words), `lane_order` and `widths` with R220's shapes (Absent / Set / Broken). `withUsage` writes each case byte-exact against `tests/fixtures/queries-files/expected/views-display/`:
  - each key inserted into a plain fence in R221's order;
  - a replace;
  - a removal (`Use the query's display` / `grouping`);
  - a `~~~query` fence, the info string `query meta`, a fence in a list item;
  - block 6 (`> ` prefix);
  - block 5 (comment kept; a broken value replaced in place);
  - a CRLF copy;
  - an NFD `saved:`, never rewritten;
  - an old word in another key, never rewritten.

  Every result parses with the `yaml` package to the intended values, and `micromark` reads one code block with info `query`. The Rust `fence_usage` reads the same values (L3).

  *(L1; L3)* Test: `fr_fmt_06_ac8_fence_display_and_grouping_keys`

### FR-FMT-07 Round-trip (part five)

- **AC-37** **Display keys round-trip (T1).**
  - Opening, running and drawing the overlay and `views-tasks` write nothing.
  - Every type op other than the views ops keeps `book.yml`'s lines 13…28 byte for byte.
  - Moving the cursor through Zobrazení's six blocks writes nothing, and a card drag in block 4 never writes Zobrazení.
  - The query-file writer's `Switch lanes` on `Schedule.yml` writes `lanes: columns` (amends FR-FMT-07 AC-35's expected files).
  - The property tests of FR-FMT-07 AC-32 and AC-34 gain `view`, `group_by`, `lanes`, `lane_order` and `widths` in old and new words, flow and block styles, comments, unknown keys, CRLF and NFD. For a random Q3 change:
    - only the changed key's lines change;
    - every other old word keeps its bytes;
    - the result parses to the intended values;
    - a no-op writes nothing.

  *(L4; L1; L2)* Test: `fr_fmt_07_ac37_display_keys_round_trip`

### FR-FMT-12 NFC (part five)

- **AC-16** **Display keys and group values are NFC (T2).**
  - An NFD item name, an NFD `lane_order` value (`"[[Lucie Horká]]"`, `Román`) and an NFD `widths` key resolve as their NFC forms: one usage, one group, one column.
  - Every write of the new keys is NFC. An NFD value the user didn't change keeps its bytes.
  - Fold keys and group ids are NFC.

  *(L4; L1; L5)* Test: `fr_fmt_12_ac16_display_keys_are_nfc`

### AR-07 Versioned type and query files (part five)

- **AC-12** **The new keys are version 1 (R220, R221).**
  - `tegg-schema` reads `views:` items with `view`, `group_by`, `lanes`, `lane_order` and `widths` (Absent / Set / Broken). Such a file with `version: 1` is `Ok`, never `Newer`; `CURRENT_VERSION` stays 1.
  - Query files with `view: wall` and `lanes: rows` are version 1.
  - The L3 corpus `expected-views-display.json` is read alike by TS and Rust, `board` as `wall` in both.
  - New, starter and built-in type files are unchanged.

  *(L4; L3)* Test: `ar_07_ac12_display_keys_are_version_1`

### FR-SYN-02 Atomic writes (part five)

- **AC-15** **Display, grouping and width writes are atomic (T1).** The data-safety AC-3 harness kills the process at random points, 200 times each, during:
  - alternating display switches of the overlay's `Přečtené 2026` item (`view: wall` ↔ `view: table`, through `type_patch`);
  - alternating fence writes of Zobrazení block 2 (`view: table` ↔ `view: list`, bytes from `@tegg/doc` through `note_write`);
  - alternating `widths` writes.

  Each time, each file equals its complete old or new bytes, and no temp file is left as a type, query or object.

  *(L4)* Test: `fr_syn_02_ac15_display_writes_are_atomic`

### FR-SYN-03 / NFR-REL-02 External changes (part five)

- **AC-36** **Display writes check the base (T1).** With the file changed on disk without `vault:changed`:
  - **On a tab:** the display switch, a Group choice, `Lanes`, a group-header drag, a lane drag, a resize end and `Use the query's …` are each refused with `Conflict`. Nothing is written, the tabs reload, and the alert says `"Books" changed outside Tegg. The views weren't changed.`.
  - **In a block:** the editor's external-change rule applies.
  - **On the query page:** `This query changed outside Tegg. Your change wasn't saved.`.
  - **`All <plural>`:** only `ui-state.json` is written.
  - The same bytes with only a new mtime are no conflict (D-175).

  *(L4; L5)* Test: `fr_syn_03_ac36_display_writes_check_the_base`

### FR-SYN-06 Minimal writes (part five)

- **AC-52** **Each display action writes one file once; browsing writes nothing (T1).** In the built app on the overlay:

  (a) This tour leaves every vault file byte-, mtime- and inode-identical:
  - opening every `type/book` tab, `All Books`, Zobrazení and every `query/<name>`;
  - opening and closing (Esc) the Group menu;
  - moving the focus across the display switch;
  - hovering resize handles;
  - folding and unfolding groups and rows;
  - scrolling walls;
  - choosing the pressed display and the checked Group item;
  - a resize that ends at its starting width;
  - a relaunch.

  (b) Then each display choice, Group choice, `Lanes` choice, header or lane drag, resize end and `Use the query's …` writes exactly one file once: a tab `book.yml`, a block its note, a page the query file, `All Books` none.

  (c) A 300 px resize drag writes once (the write counter is 1).

  *(L6; L5 counts the same writes)* Test: `fr_syn_06_ac52_display_actions_write_one_file_once`

### FR-STO-07 Machine-local state (part five)

- **AC-16** **What stays on this Mac (R226; D-2177, D-2178).**
  - After FR-TYP-09 AC-37, FR-QRY-05 AC-42 and AC-43 (c), `ui-state.json` holds `allView.book`, the `usageFolded` entries and `usageColumnWidths["page:přečtené 2026"]`, written atomically.
  - 0.7.0 never adds or changes a `usageColumnWidths["tab:…"]` or `["block:…"]` entry; it only removes a usage's 0.6.0 entry after that usage's first vault width write (FR-QRY-05 AC-44; D-2203).
  - Nothing machine-local is written under `.tegg/`.

  *(L5; L6 once)* Test: `fr_sto_07_ac16_display_state_on_this_mac`

### NFR-POR-01 Obsidian and other tools (part five)

- **AC-8** **Plain files.**
  - Every type file and query file the suite writes with the new keys parses with the `yaml` package to what Tegg shows.
  - A fence's new lines stay inside its code block (`micromark`), so Obsidian shows the fence as before.
  - No Q3 action writes inside `.obsidian/`.

  *(L4)* Test: `nfr_por_01_ac8_display_keys_are_plain`

### NFR-PERF-07 Walls and grouped tables (part five; D-2185)

- **AC-7** **An ungrouped wall over the largest type meets 225 ms p95.** On the reference machine (D-59) with the reference vault (`--seed 1 --small-images`), add a view `Zeď` (`view: wall`, no `group_by`, `sort: { by: title, order: asc }`) over the type with the most objects. The test reads that count from the index and reports it.
  - Selecting the tab paints the visible cards within **225 ms p95** of 20 runs (part one's `board-request` → `board-ready`, or the contract's wall marks).
  - Scrolling from top to bottom keeps at most 150 card elements in the DOM, and the last card shows.
  - Report-only until the v1.0 release gate, enforced at it (as D-1800).

  *(L6 benchmark `app/e2e/nfr_perf_07_wall.ac.test.ts`; L5 for the DOM count)* Test: `nfr_perf_07_ac7_ungrouped_wall_largest_type`
- **AC-8** **A grouped Table of 1,000 results meets 225 ms p95 (NFR-PERF-07; D-59; AP-2051, D-2189).**
  - A runtime query over 1,000 generated objects grouped by a Select with 6 options paints its first screen within **225 ms p95** of 20 runs.
  - It keeps the row-element bound of FR-QRY-05 AC-9 while scrolling.
  - Every group and row is reachable.
  - Report-only until the v1.0 gate.

  *(L6 benchmark; L5 for the DOM count)* Test: `nfr_perf_07_ac8_grouped_table_1000_rows`

### FR-UX-03 Keyboard (part five; D-1771)

- **AC-56** **Commands (R227).**
  - The registry has R227's commands with their titles, no shortcut and `needsVault: true`, each listed exactly where R227 says.
  - `Switch lanes` is listed only on grouped walls.
  - FR-UX-03 AC-7 passes, and AC-8 passes on the overlay's tabs with the Group menu open, on a grouped Table and on Zobrazení.

  *(L1; L5)* Test: `fr_ux_03_ac56_display_commands`
- **AC-57** **A keyboard-only tour.** With no pointer event, on the base fixture, each step is checked by its effect and the file bytes:
  1. `Go to type: Books`.
  2. `Next view` to `Přečtené 2026`.
  3. `Display as wall` (one write).
  4. Tab to the display switch, → to `List`, ⏎ (one write).
  5. `Group by…`, ↓ to `Status`, ⏎ (one write).
  6. `Display as wall` (one write).
  7. `Group by…`, then `Rows` (one write).
  8. Tab to a lane header, `Move lane down` (one write).
  9. `Use the query's grouping` (one write; AP-2054).
  10. `Use the query's display` (one write).

  Every focused element shows app-shell FR-UX-03 AC-13 (b)'s indicator.

  *(L5)* Test: `fr_ux_03_ac57_display_keyboard_only`

### FR-UX-05 Themes (part five)

- **AC-27** **Both themes.** In light and dark, FR-UX-05 AC-4 and AC-5 pass and axe `color-contrast` reports zero violations on:
  - the overlay's `Přečtené 2026` wall;
  - `Výborné knihy`'s grouped Table;
  - `Podle žánru`'s grouped List with a folded group;
  - the Group menu with the `Lanes` part (on `Podle autora`);
  - the display switch focused;
  - Zobrazení.

  Group header colours come from the option tokens (`--type-<colour>`), and every colour comes from tokens.

  *(L5)* Test: `fr_ux_05_ac27_display_in_both_themes`

### FR-UX-08 Accessibility (part five)

- **AC-27** **What VoiceOver reads.**
  - The display switch reads `Display, group` with `List, button` / `Table, button, pressed` / `Wall, button`.
  - `Group` reads as a menu button with its description (AP-2056 (c)).
  - The Group menu reads `Group by, menu`, its items as radio menu items with their state, and the `group` `Lanes`.
  - A group header reads `Reading, 3 Books, expanded`.
  - Wall cards read as `article`s `Book: <title>` in reading order.
  - A group or lane move is announced once, politely (`Moved group <group>`).
  - With `prefers-reduced-motion: reduce`, folds run no animation.
  - In the built app the macOS accessibility tree shows the switch, the Group button, the group headers and the cards by name.

  *(L5; L6 once)* Test: `fr_ux_08_ac27_display_for_voiceover`

### NFR-OTH-02 Strings (part five)

- **AC-25** **Catalog only (R227).**
  - The catalog has R227's new keys with their texts and has lost R227's removed keys. No catalog text names `Board` or `Kanban` as a display.
  - Group counts use `Intl.PluralRules`.
  - With the pseudo-locale every new visible text, tooltip and accessible name is inside `⟦ ⟧`, except user content.

  *(L1; L5)* Test: `nfr_oth_02_ac25_display_strings`

---

## Real-app tests (part five; D-382)

`app/e2e/views_display.ac.test.ts` runs on the built app with `TEGG_TEST=1`, a temporary Application Support and a copy of the base or the overlay. Keys go only to Tegg (D-799). It covers:
- FR-QRY-05 AC-32 (a real display click: `book.yml` bytes, mtime, inode);
- FR-QRY-05 AC-42 (folds after a relaunch);
- FR-QRY-05 AC-43 (a real resize drag: one write on release; widths read on a fresh Application Support);
- FR-QRY-05 AC-44 (0.6.0 widths);
- FR-TYP-09 AC-37 (`All Books` after a relaunch);
- FR-QRY-09 AC-9 (helper edits);
- FR-STO-07 AC-16;
- FR-SYN-06 AC-52 (the tour);
- FR-UX-08 AC-27 (the accessibility tree).

`app/e2e/nfr_perf_07_wall.ac.test.ts` holds NFR-PERF-07 AC-7 and AC-8 (nightly, outside the push run).

---

## Points for the owner (part five; AP-2050…AP-2058 → D-2188…D-2196, decided 2026-11-23)

D-2172…D-2187 set the direction; these points cover what they leave open. The owner accepted every proposal on 2026-11-23 ("Accept all"): AP-2050…AP-2058 are D-2188…D-2196 (BRD v1.250).

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2050 | **`done_lane` outside a grouped wall.** R201 reads `done_lane` only with `view: board` and ignores it with `list` / `table`. D-2181 names a `Done` group in a Table or List "with `done_lane`". Not said: <br>• a Table or List grouped by `status` (Kanban as a List); <br>• an ungrouped display (now also a wall); <br>• what `folded: true` means for a group; <br>• whether the editor's checkbox shows for `Kanban` (D-2175 says "for a period grouping"; Kanban groups by status); <br>• D-2181's `No date` against R203's `Not scheduled` / `No <Name>`. | `done_lane` applies whenever the usage is **grouped**, in every display, with R201's rules per grouping: <br>• period: a `Done` group or lane, last; <br>• `status`: Done-state groups limited to the last n days; <br>• others: older Done-state rows hidden. <br>An ungrouped usage ignores it and shows every Done-state row. `folded` is also the `Done` group's initial fold. The checkbox shows whenever R201 makes `done_lane` valid for the query's own grouping (period **or** `status` with states, as built in Q2-T). Labels are R203's. | (b) `done_lane` only on walls: Tables and Lists show every Done task and no `Done` group (against D-2181). <br>(c) Checkbox for period groupings only (D-2175 literally): Kanban's `done_lane` is then editable only in the file. | R222, R225, R228, FR-QRY-05 AC-41, FR-QRY-01 AC-21, FR-TSK-04 AC-30, FR-TSK-05 AC-23 |
| AP-2051 | **`limit` and paging per display.** R185 doesn't apply `limit` on boards. D-2185 windows an ungrouped wall, which implies every result. Not said: <br>• whether an ungrouped wall honours `limit` (`Celá zeď`: 10 of 16); <br>• whether a grouped Table or List pages (paging per group or overall would make group counts wrong); <br>• what the editor's `Limit` row does, now that the editor doesn't know the display (R189 hid it for Board). | `limit` applies only to an **ungrouped List or Table** (R141's `Show more`). Ungrouped and grouped walls and grouped Tables and Lists show every result, windowed, with true counts. The editor always shows `Limit` with the hint `Applies to a List or Table without grouping`. | (b) Ungrouped walls page with `Show more`; grouped Tables page per group. <br>(c) `limit` cuts the whole result in every display. | R224, R225, FR-QRY-05 AC-37, NFR-PERF-07 AC-8, FR-QRY-01 AC-21 |
| AP-2052 | **Width writes beyond a pointer drag, and 0.6.0's widths.** D-2177: written once when the drag ends; widths kept on this Mac are read until the usage has its own. Not covered: <br>• keyboard resizing (←/→, ⇧←/⇧→, Home/End; each key is a step); <br>• `⌫` on a handle; <br>• `Reset column widths`; <br>• what the first write does with 0.6.0's other widths for that usage; <br>• whether the 0.6.0 entry can come back after a reset. | <br>• Keys: one write when the handle loses the focus or 1 s after the last key, whichever comes first; never per key. <br>• `⌫` removes that column's entry, and `widths` goes when it is empty. <br>• `Reset column widths` removes `widths`. <br>• The first vault write of a usage's widths (resize or reset) writes the 0.6.0 widths plus the change, and **removes** that usage's `ui-state.json` entry in the same step, so it never comes back. | (b) The first resize writes only the resized column; the others fall back to defaults. <br>(c) Copy 0.6.0 widths into the vault on first open (a write by opening, against FR-SYN-06). <br>(d) Ignore 0.6.0 widths from 0.7.0. <br>(e) Write on every key press. | R222, R226, FR-QRY-05 AC-43, AC-44, FR-STO-07 AC-16 |
| AP-2053 | **`None` on the query page and `group_by: none` in a query file.** D-2174 makes `none` a usage-only value, but `query/<name>` sets the defaults, so choosing `None` there needs a written form. D-1457 never removes keys, with two explicit exceptions (D-1792, D-1898 (e)). A hand-written `group_by: none` in a query file has no rule. | `None` on `query/<name>` **removes** the `group_by` line: a third explicit exception to D-1457. `lanes` and `lane_order` stay. A query file holding `group_by: none` reads as not grouped, with no notice, and is kept. | (b) Write `group_by: none` in the query file (0.6.0 then draws a List with a notice). <br>(c) No `None` on the query page. | R220, R222, FR-QRY-06 AC-26 |
| AP-2054 | **`Use the query's …` and `Reset lane order` on a usage.** D-2176 names `Use the query's display` and `grouping`. Not said: <br>• where they are offered (sort's button is in its popover, columns' in its menu; the display switch has no menu); <br>• whether "grouping" covers `lanes` and `lane_order` (D-2173: lanes are part of grouping); <br>• what `Reset lane order` writes on a usage whose order comes from the query (D-1792 removes the query file's line). | <br>• Both actions sit at the end of the **Group menu** below a separator, shown when the usage has the key (valid or broken), and are in the palette. <br>• `Use the query's grouping` removes the usage's `group_by`, `lanes` and `lane_order` in one write. <br>• `Reset lane order` on a usage writes `lane_order: []` when the query file has a `lane_order`, else removes the usage's own key; either way the usage shows option order. | (b) `Use the query's grouping` removes only `group_by`. <br>(c) `Reset` on a usage only removes its own key, so the query's order returns. <br>(d) `Use the query's display` in the tab's `View actions` menu, and only the palette for blocks. | R222, R223, R227, FR-QRY-05 AC-32, AC-35, AC-42, FR-TSK-05 AC-23, FR-UX-03 AC-57 |
| AP-2055 | **Relation values in a usage's `lane_order` when the object is renamed.** The 4C rename patches link texts in query files' `lane_order` (D-1467, FR-LNK-03 AC-24). D-2174 also puts `lane_order` into `views:` items and fences, which the 4C job doesn't scan: type files aren't notes, and fence bodies are code. A renamed author's group would silently lose its place (T2). | The 4C job also patches `"[[…]]"` entries in the `lane_order` of `views:` items (type files, no `modified:` change, D-1467) and in reference fences' `lane_order` lines (notes, by the job's usual note write), with its base check, backup and Undo. | (b) No patch: the group falls back to its default place. <br>(c) Store relation groups by the target's `id`. | FR-LNK-03 AC-26 |
| AP-2056 | **UI details and strings the plan and boards don't give.** <br>(a) Whether a grouped Table hides its grouping attribute's column (board H1 draws none, but its columns may simply lack it). <br>(b) Type settings' text for a grouped Table or List. <br>(c) The `Group` button's accessible name. <br>(d) A keyboard path for group-header drags. <br>(e) Inline fences (plan: "every query block" has the switch; D-1810: inline fences have no usage settings). <br>(f) The editor's slice Q keys `query.editor.view`, `.list`, `.table`, `.tableHint` and the route text `purpose.tasks` ("as a list or board"). <br>(g) Notices for broken keys the display doesn't use (`lanes` on a Table). <br>(h) R227's texts. | (a) Columns stay as configured. <br>(b) `<Display> · by <attribute>` for every grouped display (`Table · by Author`), `<Display>` when ungrouped. <br>(c) Name `Group`, description `Grouped by <name>`. <br>(d) Part one's `Move lane up` / `Move lane down` act on a focused group header; no new commands. <br>(e) Inline fences keep D-1810: no switch, no `Group`. <br>(f) The four keys stay in the catalog undrawn (as D-1812 kept `query.editor.sort`); `purpose.tasks` becomes `All tasks as a list, table or wall, grouped by status or date.`. <br>(g) A notice only for keys the effective display uses (as D-1910). <br>(h) R227's texts. | (a′) Hide the grouping column. <br>(b′) Name only walls (`Table`). <br>(d′) New `Move group up` / `down` commands. <br>(e′) Inline fences get the switch, writing their own definition. <br>(f′) Remove the four keys. <br>(g′) A notice for every broken key. | R223, R225, R227, R228, FR-QRY-05 AC-36, AC-39, AC-45, FR-TYP-01 AC-29, FR-UX-08 AC-27, NFR-OTH-02 AC-25 |
| AP-2057 | **The default task view files.** New vaults and `Restore default views` create `Schedule.yml` and `Kanban.yml` with R202's bytes, which hold `view: board` and `lanes: horizontal` / `vertical`. D-2179 says new words are written "when that key next changes" but not what a **create** writes. D-1936 wants identical bytes on every Mac. | Keep R202's bytes (old words): identical files across synced Macs on any version, valid forever (D-2179), and no change to FR-QRY-07 AC-27…AC-29 or FR-TYP-01 AC-11. `New view` and other creates write the new words. | (b) R202 with `view: wall`, `lanes: rows` / `columns`: a 0.6.0 Mac draws them as Lists with a notice until updated, and R202's expected bytes and four criteria change. | R202, FR-QRY-05 AC-46 |
| AP-2058 | **Changed AC tests.** "Existing criteria this slice changes (part five)" lists them. | Approve them as one decision (as D-1802, D-1851, D-1912). Each changes in the commit that builds Q3 with `AC-Test-Change: slice Q3 builds display and grouping per usage (D-2172…D-2187); approved-by: owner`; expected files and L3 corpora with `Fixture-Change:`. | (b) Approve each at build time. | the change table of part five |

---

# Part six: grouping by a date per day, week, month or year (0.9.0)

The owner's board comments of 2026-12-04 on `Views` (sections H3 and P1…P5; artifact threads "Group by", "Finisheddate", "DayWeekMonthYear") and the owner's answers the same day (D-2678…D-2683, BRD v1.344). Planned as **0.9.0**. Boards: `design/edit-note-page/Views.dc.html` H3, P1…P5 (copied from the canvas with this part). Where a board and a decision differ, the decision wins.

**Status: approved, 2026-12-04.** AP-2134…AP-2141 at the end of this part are decided as proposed: D-2684 (BRD v1.345).

Decisions this part carries out:
- **D-2678**: a date attribute groups **per period**: `Schedule` (today's `{ <date>: period }`, unchanged), `Day`, `Week`, `Month`, `Year`. Amends D-2180 (no month grouping) and D-1770 (a plain date `group_by` was a broken key).
- **D-2679**: stored as the map Q2-T already uses: `group_by: { finished: day | week | month | year }`, next to `{ finished: period }`. A plain `group_by: finished` on a date reads as per month.
- **D-2680**: weeks start on Settings › Date & time › `First day of week` (D-566; per Mac, Region by default).
- **D-2681**: period groups take no drops. A card can't be dragged to another period's lane, and the groups can't be reordered by drag.
- **D-2682**: the **current period** (today, this week, this month, this year) is always shown and highlighted, also with 0 objects and when folded. Amends D-2184 (only groups that have rows) for that group.
- **D-2683**: each date attribute is its own entry under `Dates` in the Group menu. A view groups by one date at a time, and the period carries over to another date. No nested grouping.

**Scope.** FR-QRY-05 (the Group menu, period groups in a Table, List and Wall, the file format), FR-TYP-09 (`All <plural>`), and this part's pieces of FR-FMT-06, FR-FMT-07, FR-SYN-06, FR-STO-07, NFR-PERF-07, FR-UX-05, FR-UX-08 and NFR-OTH-02.

**Out of scope:** nested grouping (D-2683); drops on period lanes (D-2681); quarters; a calendar (D-1778); changing Schedule's lanes (D-1899, D-1900).

**Risk tiers.** **T1**: a Group menu change that writes more than the item's `group_by` line, or rewrites a `{ due: period }` it didn't change. **T2**: a row in the wrong period (time zone, week start, a date-time near midnight), a missing current period, a period with rows hidden.

**Test layers, clock and fixtures** as in part five: clock `2026-11-19T10:00:00+01:00` (a Thursday), Europe/Prague, region `cs` (weeks start on Monday), base `tests/fixtures/vaults/views/` and the `views-display` overlay. New test files (proposal): L1 `app/test/views_date_groups_model.ac.test.ts`, `packages/doc/test/query_date_groups.ac.test.ts`; L4 `crates/tegg-core/tests/ac_views_date_groups.rs`; L5 `app/webkit/views_date_groups.ac.test.ts`; L6 one step in `app/e2e/views_display.ac.test.ts`.

## Existing criteria this slice changes (part six)

| Criterion | Change |
| --- | --- |
| FR-QRY-05 AC-34 (part five) | The menu lists the date attributes under a `Dates` heading (`Finished`, `Created`, `Modified`) instead of `Finished · by period`, `Created · by period`, `Modified · by period`; "No month entry" goes (D-2678). The runtime views list `None`, `Tags`, then `Dates`: `Created`, `Modified`. |
| R223, R228 Zobrazení block 5 (part five) | Block 5's `group_by: finished` is no longer broken: it reads as per month (D-2679). The block draws a Table grouped by Finished per month: `This month · November 2026` 0, `October 2026` 1 (Mapa bez severu), `August 2026` 2 (Cizí přístavy, Čarovná mapa). Its notices drop `group_by`. |
| Every test that reads `group.byPeriod` (`<Name> · by period`) or `groupName(…)` of a period choice | The name of a Schedule grouping becomes `<Name> · Schedule`; a Day…Year grouping `<Name> · <Period>` (R239). |
| `views_display_model` `groupChoices` | Date choices carry `per` (R239). |
| Part one R193 (`Seskupeno podle data` "broken, D-1770"), FR-QRY-05 AC-11 | A plain date `group_by` groups per month (D-2679): `Seskupeno podle data` draws R241's Finished month groups (newest first, the sort being by title), no notice (D-2687, RT-7). |
| FR-QRY-01 AC-18 (`group_by: { due: month }` drawn ungrouped with the notice) | `{ due: month }` groups by Due date per month, oldest first by `due ↑`, with no `group_by` notice; the other three `group_by` mappings stay broken (D-2686). |
| Part five FR-QRY-05 AC-36 (b), (d) | `group_by: { due: month }` is a valid own value, and `Seskupeno podle data` is grouped per month, not an ungrouped wall with the notice (D-2687, RT-7). |
| FR-QRY-05 AC-51 (phone) and the phone frame's row heights | Their `Seskupeno podle data` gets `group_by: { finished: quarter }` in the test's vault, still broken, so they keep checking the ungrouped wall (D-2686). |
| FR-TSK-04 AC-22 (real app) | The Schedule tab's Group button reads `Schedule`, its accessible name `Group by Due date, Schedule` (D-2687, RT-6). |

## Reference tables (part six)

### R239 The Group menu and the names of a date grouping

| Item | Rule |
| --- | --- |
| Menu order | `None`; the single type's Select, multi-select and relation attributes; `Tags`; heading `Dates`; the type's Date and Date-time attributes in schema order, then `Created`, `Modified`. Several types: `None`, `Tags`, `Dates`: `Created`, `Modified`. |
| Period part | Shown only when the effective grouping is a date: heading `<Name> by`, then a radio group `Schedule` · `Day` · `Week` · `Month` · `Year`, the effective one checked. |
| Choosing a date | Keeps the current period when the grouping already is a date (D-2683), else `Month`. |
| Written value | `group_by: { <key>: day }` (`week`, `month`, `year`); `Schedule` writes `{ <key>: period }`. One write to the item, fence or file, only that line (T1). |
| Read value | `{ <key>: day \| week \| month \| year \| period }`; plain `<key>` of a Date, Date-time, `created` or `modified` = month. Any other period word is a broken `group_by` (part five's notice and fallback). |
| Toolbar `Group` button | Text: the period (`Day`, `Week`, `Month`, `Year`, `Schedule`). Tooltip and accessible name: `Group by <Name>, per <period>` (`Group by Finished, per month`), Schedule: `Group by <Name>, Schedule`. |
| `groupName` | `<Name> · Day` … `<Name> · Year`, `<Name> · Schedule`. |

### R240 Period groups

| Item | Rule |
| --- | --- |
| Which day | A Date's value; a Date-time's, `created`'s and `modified`'s local date in the vault's time zone (as Q2-T's `instant_date`). Invalid dates go to `No <Name>`. |
| Periods | Day: that date. Week: the 7 days from the last `First day of week` on or before it (D-2680). Month: the calendar month. Year: the calendar year. |
| Which groups | Every period with at least one row, plus the **current** period (the one holding today) even with 0 rows (D-2682), then `No <Name>` when it has rows. |
| Order | By the sort's first level on the grouping key: ↓ newest first, ↑ oldest first. Without such a level: newest first. `No <Name>` last. `lane_order` is ignored for a date grouping (and kept in the file). On `All <plural>` a sort level on the grouping key is kept even when its column isn't shown (D-2685). |
| Lane ids (folds, DOM) | `day:YYYY-MM-DD`, `week:YYYY-MM-DD` (first day), `month:YYYY-MM`, `year:YYYY`, `none`. Folds are kept on this Mac by id, as part five's. |
| Header text | Day: `Thu 19 Nov`; another year adds it: `Tue 2 Dec 2025`. Week: `9 – 15 Nov · week 46`; across months `26 Oct – 1 Nov · week 44`; another year adds it after the range. Month: `October 2026`. Year: `2025`. |
| Current header | Badge `Today`, `This week`, `This month`, `This year` before the text; the week drops its number (`This week · 16 – 22 Nov`). Accent tint, a 3 px accent bar on the left, `aria-current="date"`; also when folded or empty (count `0`). |
| Week number | Monday start: the ISO 8601 week number. Sunday start: see AP-2134. |
| Rows | Day grouping on a Date-time, `created` or `modified`: the grouping column shows the time (`22:00`). Otherwise the cell keeps its own text, a date-time with its time (D-2686). |
| Wall | One lane per group, same order, header and highlight; an empty current lane draws the hatched empty lane. No drop target, no grip (D-2681). |
| Header words | In words as above, whatever Settings › `Date format` says (AP-2135). |

### R241 Golden groups (base fixture, clock above, `All Books`, sort as stated)

Grouped by **Finished**, sort `Finished ↓`:
- Month: `This month · November 2026` 0; `October 2026` 1 (Mapa bez severu); `September 2026` 1 (Sto zimních dní); `August 2026` 2 (Cizí přístavy, Čarovná mapa); `June 2026` 2 (Kniha o čaji, Šest cest k moři); `March 2026` 1 (Tiché město); `January 2026` 1 (Zahrada v dešti); `December 2025` 1 (Čtvrtá zima); `No Finished` 8.
- Year: `This year · 2026` 8; `2025` 1; `No Finished` 8.
- Month with `Finished ↑`: `December 2025` 1 … `October 2026` 1, then `This month · November 2026` 0, then `No Finished` 8.

Grouped by **Modified**, sort `Modified ↓`:
- Day: `Today · Thu 19 Nov` 0; `Wed 18 Nov` 1 (Noční vlak, row time `22:00`); `Mon 16 Nov` 2 (Účetní ze Žižkova `19:00`, Dům u řeky `08:00`); `Sat 14 Nov` 1; `Tue 10 Nov` 1; `Tue 3 Nov` 1; `Fri 30 Oct` 1; `Mon 12 Oct` 1; `Thu 1 Oct` 1; `Mon 28 Sep` 1; `Mon 3 Aug` 1; `Sun 2 Aug` 1; `Sat 20 Jun` 1; `Fri 19 Jun` 1; `Wed 11 Mar` 1; `Tue 20 Jan` 1; `Tue 2 Dec 2025` 1. No `No Modified` group.
- Week: `This week · 16 – 22 Nov` 3 (Noční vlak, Účetní ze Žižkova, Dům u řeky); `9 – 15 Nov · week 46` 2; `2 – 8 Nov · week 45` 1; `26 Oct – 1 Nov · week 44` 1; `12 – 18 Oct · week 42` 1; `28 Sep – 4 Oct · week 40` 2; `3 – 9 Aug · week 32` 1; `27 Jul – 2 Aug · week 31` 1; `15 – 21 Jun · week 25` 2; `9 – 15 Mar · week 11` 1; `19 – 25 Jan · week 4` 1; `1 – 7 Dec 2025 · week 49` 1.
- Week with `First day of week: Sunday`: `This week · 15 – 21 Nov` 3; the next group is `8 – 14 Nov · week 46` 2 (Světla přístavu, Zápisník z Tater; D-2687).
- Month: `This month · November 2026` 6; `October 2026` 3; `September 2026` 1; `August 2026` 2; `June 2026` 2; `March 2026` 1; `January 2026` 1; `December 2025` 1.
- Year: `This year · 2026` 16; `2025` 1.

### FR-QRY-05 Grouping by a date (part six)

- **AC-52** **The Group menu's dates and periods (R239; D-2678, D-2683; T1).** On the base `Výborné knihy` tab:
  1. `Group` opens the menu: `None` (checked), `Author`, `Status`, `Rating`, `Genres`, `Tags`, heading `Dates`, `Finished`, `Created`, `Modified`. No `Finished by` part.
  2. `Finished` writes `book.yml` once, line 13 → `views:` / `  - Rozečtené` / `  - Přečtené 2026` / `  - name: Výborné knihy` / `    group_by: { finished: month }`. Every other byte is kept. The button reads `Month`, its accessible name `Group by Finished, per month`.
  3. The menu now shows `Finished by` with `Month` checked. `Week` replaces only that line by `    group_by: { finished: week }`.
  4. `Modified` writes `    group_by: { modified: week }` (the period carries over).
  5. `Schedule` writes `    group_by: { modified: period }` and draws part three's Schedule lanes; `Day` then writes `{ modified: day }`.
  6. Choosing the checked period again writes nothing.
  7. On a runtime view over `[book, autor]` the menu lists `None`, `Tags`, `Dates`, `Created`, `Modified`.

  *(L5; L4 for the bytes; L1 for the choices)* Test: `fr_qry_05_ac52_group_menu_dates_and_periods`
- **AC-53** **Month and year groups in a Table (R240, R241; D-2678, D-2682; T2).** On the base `All Books`, sort `Finished ↓`, with `ui-state.json` `allView.book` grouped by Finished per month: the Table draws R241's month groups in that order with those counts and rows (sort inside each group). `This month · November 2026` shows count 0, no rows, `aria-current="date"`, the badge `This month` and the accent bar. Per year: R241's year groups. With `Finished ↑`: R241's ascending order, the current month after `October 2026`.

  *(L5; L4 for the groups of the run; L1 for the header text)* Test: `fr_qry_05_ac53_month_and_year_groups_in_a_table`
- **AC-54** **Day and week groups on a date-time (R240, R241; D-2680; T2).** On the base `All Books`, sort `Modified ↓`, grouped by Modified:
  1. Per day: R241's day groups; `Today · Thu 19 Nov` is shown with 0; rows of `Wed 18 Nov` show `22:00` in the Modified column.
  2. Per week: R241's week groups; the current header reads `This week · 16 – 22 Nov`, without a number.
  3. With Settings › Date & time › `First day of week` = `Sunday`: `This week · 15 – 21 Nov` 3, then `8 – 14 Nov · week 46` 2.
  4. An object whose `modified` is `2026-11-18T23:30:00Z` (00:30 on 19 Nov in Prague) is in `Today`, not `Wed 18 Nov`.

  *(L5; L4 for 1, 3, 4; L1 for the headers)* Test: `fr_qry_05_ac54_day_and_week_groups_on_a_date_time`
- **AC-55** **Period groups in a List and on a Wall (R240; D-2681, D-2682).** On the base `All Books`, grouped by Finished per month:
  1. List: the same groups and headers as AC-53.
  2. Wall: one lane per group in the same order; `This month · November 2026` is a highlighted lane with the hatched empty state; `No Finished` last.
  3. Dragging `Mapa bez severu` from `October 2026` onto `September 2026` writes nothing and the card goes back. No lane has a grip; ⌥← / ⌥→ on a lane header do nothing.
  4. Folding `October 2026` and the current lane keeps the current lane highlighted; after a relaunch both stay folded (ids `month:2026-10`, `month:2026-11`).

  *(L5)* Test: `fr_qry_05_ac55_period_groups_in_a_list_and_on_a_wall`
- **AC-56** **Reading the period (R239; D-2679; T2).** In the core: `group_by: { finished: day }`, `week`, `month`, `year` give date groupings with that period; plain `group_by: finished` and `group_by: modified` give month; `{ finished: period }` gives part three's Schedule unchanged; `{ finished: quarter }`, `{ status: month }` and `{ finished: [month] }` are broken `group_by` with part five's notice and fallback; NFC and NFD keys group alike; a `lane_order` next to a date grouping is ignored and kept.

  *(L4)* Test: `fr_qry_05_ac56_reading_the_period`
- **AC-57** **A block's period and the fence (R239; D-2679; T1).** On the overlay's Zobrazení block 3 (`group_by: { finished: period }`), `Group` › `Finished by` › `Year` writes one autosave that changes only fence line 30 to `group_by: { finished: year }`, and `modified:`. The block draws `This year · 2026` 8, `2025` 1, `No Finished` 8 (R241's year groups for the block's rows). ⌘Z restores the line.

  *(L5; L1 for the fence bytes)* Test: `fr_qry_05_ac57_a_blocks_period_and_the_fence`

### FR-TYP-09 `All <plural>` (part six)

- **AC-39** **The period is kept on this Mac (D-2178, D-2679).** On `All Books`, `Group` › `Finished`, then `Year`, writes no vault file; `ui-state.json` `allView.book` reads `{ view, groupBy: "finished", groupPeriod: false, groupPer: "year", lanes }`. After a relaunch the tab shows R241's year groups.

  *(L5; L6 for the relaunch)* Test: `fr_typ_09_ac39_all_plural_keeps_the_period`

## Other requirements (part six)

Headings and IDs per D-2878 and D-2895: the four IDs first written here as FR-SYN-06 AC-60, FR-UX-05 AC-32, FR-UX-08 AC-32 and NFR-OTH-02 AC-30 are also IDs in `android-sync.md`; they are now FR-SYN-06 AC-64, FR-UX-05 AC-35, FR-UX-08 AC-38 and NFR-OTH-02 AC-33, their tests renamed under `AC-Test-Change`.

### FR-SYN-06 Minimal writes (part six)

- **AC-64** **Minimal writes (T1).** The AC-52 tour writes `book.yml` exactly once per changed period or date and nothing else; no other file's bytes, mtime or inode change. *(L4, L5)* Test: `fr_syn_06_ac64_date_group_writes_are_minimal`

### NFR-PERF-07 Grouped by day (part six)

- **AC-9** **Grouped by day on the 5,000-note vault.** `All Pages` grouped by Modified per day as a Table opens and redraws after an external edit within NFR-PERF-07's grouped-table target (part five's AC-8 numbers). *(L6, nightly)* Test: `nfr_perf_07_ac9_day_groups_on_5000_notes`

### FR-UX-05 Themes (part six)

- **AC-35** **Themes.** The current group's tint, bar and badge meet the contrast rules of part five in light and dark, on a Table header and a Wall lane. *(L5)* Test: `fr_ux_05_ac35_current_period_in_both_themes`

### FR-UX-08 Accessibility (part six)

- **AC-38** **Accessibility.** The current header has `aria-current="date"`; its chevron's accessible name starts with the badge (`This month, November 2026, 0 books`); the period radio group is named `Finished by` and reachable with the keyboard. *(L5)* Test: `fr_ux_08_ac38_current_period_is_announced`

### NFR-OTH-02 Strings (part six)

- **AC-33** **Strings.** The badge words, `Dates`, `<Name> by`, `Schedule`, `Day`, `Week`, `Month`, `Year`, the tooltip, `week {n}` come from the catalog; month and weekday names come from the UI language (`en-GB`, as D-574's `Long`), never from the region, so `cs` still reads `Thu 19 Nov`. *(L1)* Test: `nfr_oth_02_ac33_date_group_strings`

## Real-app tests (part six; D-382)

`app/e2e/views_display.ac.test.ts` gains one step: FR-QRY-05 AC-52 1…3 on the built app (bytes, mtime, inode of `book.yml`) and FR-TYP-09 AC-39's relaunch.

## Points for the owner (part six; AP-2134…AP-2141 → D-2684, decided 2026-12-04)

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2134 | **Week numbers when weeks start on Sunday.** ISO numbers assume Monday. | Number the week by the ISO week of its Monday (the second day), so the number matches the Monday-start week that holds most of its days. | US numbering (week 1 holds 1 January); no number on Sunday-start weeks. | R240 |
| AP-2135 | **Header words and Settings › Date format.** The ISO setting (D-566) would turn `October 2026` into `2026-10`. | Headers stay in words in every setting; they name periods, not dates. Row cells keep following the setting. | Follow the setting (`2026-10-19`, `2026-W47`, `2026-10`, `2026`). | R240 |
| AP-2136 | **Group order without a sort on the date.** The board only says groups follow the sort on that date. | Newest first when the sort has no level on the grouping key. | Oldest first; follow the first sort level's direction whatever its key. | R240 |
| AP-2137 | **`lane_order` with a date grouping.** | Ignored and kept in the file; no notice. | Removed on the next grouping write. | R240, AC-56 |
| AP-2138 | **Rows inside a period.** The board shows the time in Day groups and the weekday inside this week. | Only the time in Day groups on a Date-time, `created` or `modified`; other cells keep their own text (D-2686: a date-time cell shows its date and time, not a relative date). | Strip the period's part from every date cell. | R240 |
| AP-2139 | **The current period when the filters exclude it** (a view of books finished in 2025). | Still shown, empty (D-2682 says always). | Shown only when the filters could match it. | R240 |
| AP-2140 | **Zobrazení block 5, `Seskupeno podle data.yml` and other plain date `group_by`s.** They were broken and now group per month (D-2679), so vaults that had one draw differently with no write. | Accept: no migration and no notice. | Keep a plain date `group_by` broken; only the map form groups. | AC-56, part five R228 |
| AP-2141 | **Changed AC tests.** "Existing criteria this slice changes (part six)" lists them. | Approve them as one decision. Each changes in the commit that builds this part with `AC-Test-Change: grouping by date per day, week, month or year (D-2678…D-2683); approved-by: owner` (D-2684 adds D-2684 to the range). | Decide per test. | tests listed |

---
---

# Part seven: slice GR-2, a Graph display on type-page views (D-2838…D-2844)

Slice **GR-2** of the graph redesign (plan `docs/archive/plans/gr-graph-redesign-plan.md` §1.3; owner decisions D-2838…D-2846, BRD v1.364). It builds after GR-1 ([graph.md part four](graph.md#part-four-slice-gr-1-the-redesign-and-the-removals-d-2830d-2846)), whose look it reuses. Boards: `design/edit-note-page/Views.dc.html` X1 (the Graph display, after H3), B (`New view` with Graph), G (no Graph in a query block); `ViewsDark`. Where a board and a decision differ, the decision wins: board X1 calls Graph "a fifth display", the plan and D-2838 a fourth (AP-2290).

**Status: approved, 2026-12-09.** The owner accepted AP-2272…AP-2292 (end of this part) as proposed: D-2859…D-2879 (BRD v1.365). Contract: `docs/contracts/v1-views.md` part six (approved: CP-1…CP-9 → D-2886…D-2894; `graph_among`, D-2845) and `docs/contracts/v1-graph.md` §19; the contract's AC fixes AF-1…AF-4 (D-2895, BRD v1.366) are applied in FR-QRY-07 AC-43, AC-45, FR-UX-03 AC-65 and part six's IDs.

Decisions this part carries out:
- **D-2838**: at most 150 results drawn, most connected first, D-912's banner, `Show all` up to 1,000.
- **D-2839**: `view: graph` per usage (a `views:` item) or as the query's default; `All <plural>` keeps it on this Mac (D-2178).
- **D-2840**: a query block and `query/<name>` reading `view: graph` draw a Table, keep the key and offer no Graph.
- **D-2841**: nodes are only the results (after the filters and the tag filter); edges are every kind alike, one per pair; no tag pills or other objects; results linked to no other result sit at the edge; no centre.
- **D-2842**: Tab lands on the most connected result; arrows, Return, ⌘Return, ⌘⇧Return, `+ − 0`, Esc as D-916; no `C`.
- **D-2843**: NFR-PERF-11's 300 ms p95 for 150 results (225 ms on the reference machine, D-59).
- **D-2844**: the zoom resets; size by links follows the full view's setting; nothing new is stored.
- **D-2845**: `graph_among(paths, cap)` in `tegg-index`: the edges between the given objects, their vault-wide degrees and a truncated flag.

**Scope.** FR-QRY-07 (the display on type-page views), FR-QRY-05 (the drawing), FR-QRY-06 and FR-FMT-06 (the query page and blocks reading `view: graph`), FR-TYP-09 (`All <plural>`), FR-TYP-01 (Type settings › Views), NFR-PERF-11 (150 results), and GR-2's pieces of FR-QRY-09, FR-LNK-12, FR-FMT-07, FR-FMT-12, AR-07, FR-SYN-06, FR-STO-07, FR-UX-03, FR-UX-05, FR-UX-08 and NFR-OTH-02. Reference tables R247…R251.

**Out of scope:** the Android phone (slice AND-5; how the phone reads `view: graph` until then is AP-2289); a Graph display in a query block or on `query/<name>` (D-2840); depth, a centre or `C` (D-2841, D-2842); a `Size nodes by links` control on the type page (D-2844); how an older Tegg reads `view: graph` (plan §2): no criterion, since no automated test runs an older build.

**Risk tiers.**
- **T1, data loss**: a display write that changes more than the item's `view` line; a block or `query/<name>` that rewrites or drops `view: graph` because it can't draw it (D-2840); a write of `sort`, `group_by` or `columns` while they are hidden. Marked **(T1)**; bytes, mtime and inode.
- **T2, silently wrong data**: a node that isn't a result (an author, a tag, a template, a trashed book), a missing edge or an edge to a non-result, two edges for one pair, a cap that drops a more connected result than one it keeps, `Show all` drawing a partial set.

**Test layers, clock and fixtures** as part five: clock `2026-11-19T10:00:00+01:00`, Europe/Prague, region `cs`, 1,440 × 900, sidebar open, right panel closed, `preview.mode = click` stored (D-1164's test rule), no `graph` and no `allView` entry in `ui-state.json` (so size by links is on, D-2832).
- Base `tests/fixtures/vaults/views/`.
- **Overlay** `tests/fixtures/vaults/views-graph/` (new, synthetic, D-50; README there): copy the base, then the overlay, then `new-empty/.tegg/`. It replaces `.tegg/types/book.yml` and adds two books, two queries, a template and a note; nothing else. It is not combined with the other overlays.
- The **Svazky generator** of the overlay README writes 160 (or 1,100) books into the temporary copy for the cap criteria only.

New test files (proposal for the contract): L1 `app/test/views_graph_model.ac.test.ts` (offered displays, effective display per place, cap and order, footer, unlinked placement), `app/test/views_graph_catalog.ac.test.ts`; L4 `crates/tegg-index/tests/ac_graph_among.rs`, `crates/tegg-core/tests/ac_views_graph.rs` (bytes); L5 `app/webkit/views_graph.ac.test.ts`; L6 `app/e2e/views_graph.ac.test.ts`, benchmark `app/e2e/nfr_perf_11_views_graph.ac.test.ts`.

| Short | Path | Notes |
| --- | --- | --- |
| book.yml (overlay) | `.tegg/types/book.yml` | line 13 `views:`, then 14 `  - Rozečtené`, 15 `  - Přečtené 2026`, 16 `  - name: Výborné knihy`, 17 `    view: graph`, 18 `    group_by: author`, 19 `  - Propojené knihy`, 20 `  - Svazky`; `attributes:` on line 21 |
| Atlas | `Books/Atlas mlhy.md` | id `…41`; Reading, Excellent, author Eva Lindová; `inspirace: "[[Cizí přístavy]]"` (a key without a definition, D-971); body links Mapa bez severu and `[[Noční vlak\|nočnímu vlaku]]`, embeds `![[Čarovná mapa]]`, links itself, `[[Neexistující kniha]]` and Eva Lindová; modified `2026-11-17T21:00:00+01:00` |
| Mlhy | `Books/Mlhy nad Vltavou.md` | id `…42`; To read, author Lucie Horká, `tags: [doporučené]`; `předloha: "[[Dům u řeky]]"`; body links and embeds Atlas; modified `2026-11-17T08:00:00+01:00` |
| Propojené knihy | `.tegg/queries/Propojené knihy.yml` | `has_none_of [odloženo]`, title ↑, `limit: 10`, `view: graph`, `columns: [author, status]` |
| Svazky | `.tegg/queries/Svazky.yml` | `tags has_any_of [svazek]`, title ↑, `limit: 50`, `view: graph`, `columns: [author, status]` |
| Šablona knihy | `_templates/Book/Kniha.md` | links Mapa bez severu and Noční vlak; never a node, never an edge |
| Graf v poznámce | `Pages/Graf v poznámce.md` | id `…43`; block 1 (lines 10…12) `saved: Propojené knihy`; block 2 (lines 16…19) `saved: Rozečtené`, `view: graph` |

---

## Existing criteria this slice changes (part seven)

These criteria aren't edited here. Each test changes in the commit that builds GR-2, with the trailer `AC-Test-Change: slice GR-2 adds a Graph display on type-page views (D-2838…D-2844); approved-by: owner` (AP-2292). The test author confirms the list with `./verify coverage`.

| Criterion | Change | Replaced by |
| --- | --- | --- |
| R220 `view` values (`list`, `table`, `wall`; "any other value is broken") | `graph` is valid in a query file and a `views:` item; a block's or the query page's `graph` is drawn as a Table, not broken (D-2840) | R249 |
| R223 display switch ("three `button`s") | four on a type page's view tabs and `All <plural>`; three in a block and on `query/<name>` | R247 |
| R227 commands and catalog (exact sets) | `display.graph` and R251's keys added | R251 |
| R228 `type/book` tabs, Type settings › Views (overlay forms) | unchanged on the `views-display` overlay; Graph forms are R250's | R250 |
| FR-QRY-07 AC-32 ("`New view` holds exactly `Table`, `List`, `Wall`") | on a type page it holds `Table`, `List`, `Wall`, `Graph` | FR-QRY-07 AC-39 |
| FR-QRY-07 AC-33 (`data-view-kind` values `table`, `wall`, `list`) | `graph` is a further value | FR-QRY-07 AC-37 |
| FR-QRY-05 AC-32 (if its test asserts exactly three buttons in `Display`) | four on a tab | FR-QRY-07 AC-37 |
| FR-UX-03 AC-56 (exact command id sets) | `display.graph` added | FR-UX-03 AC-66 |
| FR-UX-08 AC-27 (the display switch read with three buttons) | four on a type page | FR-UX-08 AC-36 |
| NFR-OTH-02 AC-25 (exact key sets) | R251's keys added | NFR-OTH-02 AC-32 |
| FR-TYP-01 AC-29 (Type settings › Views names: Table, List, Wall forms) | adds `Graph` | FR-TYP-01 AC-30 |
| android-phone.md views criteria that read a `view` value (FR-QRY-05 AC-51 and its phone frames) | per AP-2289 (proposal: `graph` drawn as a Table on the phone, the key kept) | AP-2289 |

Expected not to change: every other criterion of parts one to six (no file of the base or of the other overlays holds `view: graph`).

---

## Reference tables (part seven)

### R247. The Graph display (FR-QRY-07, FR-QRY-05; boards X1, B; D-2838…D-2844)

| Part | Rules |
| --- | --- |
| Where | Every view tab on a type page (`type/<key>`), `All <plural>` included (D-2839); the Tasks page per AP-2288. Never in a query block or on `query/<name>` (D-2840). |
| Display switch | On a type page: the `group` `Display` with four `button`s `List`, `Table`, `Wall`, `Graph`, in that order (AP-2290); `Graph`'s icon and tab icon `data-view-kind="graph"` per AP-2284. Elsewhere R223's three. Choosing writes per R249. |
| `New view` (board B) | On a type page the group `New view` holds `Table`, `List`, `Wall`, `Graph`. `Graph` + `Done` creates the query with `view: graph` and no `group_by`, `lanes` or `columns` line (AP-2285). |
| Toolbar while Graph shows | `Filter <plural>…`, `Filter by tag`, the display switch, `View actions`. **No** `Group` button, sort button or `Columns` (D-2841, board X1); the usage's `sort`, `group_by`, `lanes`, `lane_order`, `columns` and `widths` are kept untouched. No `Size nodes by links` control (D-2844). |
| Canvas | An SVG `role="group"` (name and description per AP-2283) with the zoom buttons `Zoom in`, `Zoom out`, `Fit to screen`; size per AP-2279. A plain wheel pans, ⌘-wheel and pinch zoom around the pointer (D-1169, AP-2279). |
| Nodes and edges | GR-1's look (graph.md R242…R244): tiles up to 14 drawn nodes, dots above, sizes by vault-wide degree when `graph.full.sizeByLinks` is on (missing = on), labels by priority with no centre (AP-2281), 1 px edges with no arrowheads, one per pair, the highlight in the accent and the rest at 25 %. No `[data-centre-ring]`, no node with `data-size-step="centre"`, no `data-depth`. |
| Layout | Seeded and deterministic; results linked to another result are laid out by the force layout; results linked to none sit at the edge (AP-2280). The first paint fits every node with a 24 px margin; the zoom is never stored (D-2844). |
| Footer | `[data-graph-footer]` under the canvas (board X1), per AP-2276: `<n> <noun> · <u> not linked to another · <mode hint>`; the middle part is left out when `<u>` is 0. |
| Preview | Per AP-2278: slice P's popover beside the node, its first line `<Type> · <n> connections`, no connection phrase, `Open`; no `Center graph here`, no `In full graph`. |
| Input | R120's table for nodes except: no `C`; Tab into the canvas lands on the most connected result (AP-2272); the second Esc moves the focus to the selected view tab (AP-2282). |

### R248. What is drawn (FR-QRY-05; D-2838, D-2841, D-2845; AP-2272…AP-2275)

1. The UI runs the view's query as for a Table (filters, the type fixed to the page's type, the tag filter and the text in `Filter <plural>…`, AP-2274), **without** `limit` (AP-2273), and passes the result paths in the view's sort order to `graph_among(paths, cap: 150)`.
2. `graph_among` returns every edge between two given paths, of every kind of graph.md R108 (link, relation, embed; a date link to a Daily Note when the type is Daily Note), one per pair with every kind and direction listed; never an edge to a path not given; no tag nodes (D-2841). Not edges: graph.md R108's list (unresolved links, self-links, `_templates/`, `.trash/`). It returns each path's vault-wide degree (graph.md R113, D-975) and `truncated`.
3. **The cap** (D-2838): with more than 150 results, keep the 150 with the highest vault-wide degree, ties by the view's order (AP-2272); `truncated` is true and the banner of AP-2277 shows. `Show all` draws every result when there are at most 1,000; it isn't remembered (D-912).
4. No results: AP-2275's empty state.

### R249. Where `view: graph` is read and written (FR-FMT-06, FR-QRY-06, FR-TYP-09; D-2839, D-2840; AP-2287)

| Place | Reads `view: graph` as | Its display switch | Choosing Graph writes | Choosing another display |
| --- | --- | --- | --- | --- |
| A view tab on a type page | Graph | four buttons, `Graph` pressed | the item's `view: graph` (R221's item rules) | replaces only the item's `view` line |
| `All <plural>` | Graph | four buttons | `ui-state.json` `allView[<type key>].view: "graph"`, no vault file | `allView` only |
| A query block in a note (own or the query's `view: graph`) | a **Table** (with the effective grouping and columns), no notice | three buttons, `Table` pressed | not offered | `List` / `Wall` replace the fence's own `view: graph` (or insert their own line when the `graph` is the query's); choosing `Table` writes nothing (AP-2287) |
| `query/<name>` with `view: graph` | a **Table**, no notice | three buttons, `Table` pressed | not offered | `List` / `Wall` replace the file's `view: graph`; `Table` writes nothing (AP-2287) |
| Any write that doesn't change `view` | — | — | — | the `view: graph` line keeps its bytes (T1) |

### R250. Expected results on the overlay (T2; test clock, `cs`)

| Where | Expected |
| --- | --- |
| `type/book` tabs | `All Books` (table), `Rozečtené` (wall), `Přečtené 2026` (table), `Výborné knihy` (graph), `Propojené knihy` (graph), `Svazky` (graph), then `Add view`. |
| Edges among all 19 books | 6: Atlas–Mapa bez severu {link Atlas→Mapa}; Atlas–Noční vlak {link}; Atlas–Čarovná mapa {embed}; Atlas–Cizí přístavy {relation `inspirace`}; Mlhy–Atlas {link Mlhy→Atlas, embed Mlhy→Atlas}; Mlhy–Dům u řeky {relation `předloha`}. Not edges: Mapa–Noční vlak (only through Čtení 2026 and the template), Mapa–Dům–Mlhy (a shared tag), Atlas's self-link and `[[Neexistující kniha]]`, every author link. |
| Vault-wide degrees | Atlas 6 (`medium`); Mapa bez severu 4, Mlhy 4; Noční vlak 3, Dům u řeky 3; Čarovná mapa 2, Cizí přístavy 2; every other book ≤ 2 (`small`). |
| `All Books` as Graph | 19 dots (Atlas 14 px, the others 10), 6 edges, 12 results not linked to another. Footer `19 Books · 12 not linked to another · click to preview, double-click to open` (AP-2276). |
| `Propojené knihy` tab | 18 dots (no `odloženo`; `limit: 10` not applied, AP-2273), 6 edges, 11 unlinked. |
| `Výborné knihy` tab | 4 tiles: Atlas 32 px, Mapa, Cizí, Čarovná 28 px; 3 edges; footer `4 Books · click to preview, double-click to open`. |
| `Rozečtené` switched to Graph | 7 tiles: Noční vlak, Světla přístavu, Účetní ze Žižkova, Dům u řeky, Kniha o horách, Atlas, Mlhy; 3 edges (Atlas–Noční vlak, Mlhy–Atlas, Mlhy–Dům); 3 unlinked (Světla, Účetní, Kniha o horách). |
| `Svazky` without the generator | no results: AP-2275's empty state |
| `Svazky` with 160 generated | 150 drawn: Svazek 001…150; not 151…160 (degree 1: only the tag); 149 edges; banner with `Show all` (AP-2277); `Show all` → 160 nodes, 149 edges |
| `Svazky` with 1,100 generated | the same 150 and 149 edges; the banner without `Show all` |
| Graf v poznámce block 1 | a Table of 10 rows by title: Atlas mlhy, Cizí přístavy, Čarovná mapa, Čtvrtá zima, Dům u řeky, Kniha o čaji, Kniha o horách, Mapa bez severu, Mlhy nad Vltavou, Noční vlak; columns Title, Author, Status |
| Graf v poznámce block 2 | a Table grouped by Status: `Reading` 4 (Noční vlak, Atlas mlhy, Účetní ze Žižkova, Světla přístavu), `To read` 3 (Mlhy nad Vltavou, Dům u řeky, Kniha o horách); no `Read` group; no notice |
| `query/Propojené knihy` | block 1's Table |
| Type settings › Views | `All Books` `Default · always first`, `Rozečtené` `Wall · by Status`, `Přečtené 2026` `Table`, `Výborné knihy` `Graph`, `Propojené knihy` `Graph`, `Svazky` `Graph` (AP-2286) |

### R251. Commands and strings (FR-UX-03, NFR-OTH-02; AP-2276…AP-2284)

Command (palette only, no shortcut, `needsVault: true`, section `view`): `display.graph` `Display as graph`, listed on a view tab and `All <plural>` of a type page when the effective display isn't Graph; never on a block or `query/<name>`. While Graph shows, `Group by…`, `Remove grouping`, `Switch lanes`, `Reset lane order`, the lane moves and the sort and column commands aren't listed.

While Graph is the shown display, `Use the query's grouping`, `Use the query's sort` and `Use the query's columns` are not listed and do nothing if run, as `Group by…` and the sort and column commands (D-2900; QA review `qa/reviews/slice-gr-build.md` finding 1).

An error of `graph_among` other than `Cancelled` and `NotReady` shows the same `graph.error` `Couldn't draw the graph. Try again.` (`role="alert"`) in place of the canvas, the footer hidden (D-2902, D-2903).

New catalog keys (texts per the APs named):
- `views.kind.graph` `Graph`; `cmd.displayGraph` `Display as graph` (AP-2284).
- `viewGraph.footer` `{count} {noun}`; `viewGraph.unlinked` `{count} not linked to another`; `viewGraph.hint.click` `click to preview, double-click to open`; `viewGraph.hint.hover` `hover to preview, click to open`; `viewGraph.hint.off` `click to open` (AP-2276).
- `viewGraph.tooMany` `{count} {noun} in this view.`; `viewGraph.showing` `Showing the {shown} most connected.`; `viewGraph.tooManyOver` `Too many to show at once: filter the view.`; `viewGraph.shownAll` `Showing all {count} {noun}.` (AP-2277). `graph.showAll` is reused.
- `viewGraph.canvas` `Graph of {view}: {count} {noun}`; `viewGraph.canvas.help` `Use the arrow keys to move between results.`; `viewGraph.a11y.node` `{connections}. {position}.` (AP-2283). `graph.a11y.name`, `graph.a11y.position`, `graph.connectionsCount`, `graph.zoomIn`, `graph.zoomOut`, `graph.fit`, `graph.preview.connections` are reused.
- `typeSettings.viewKindGraph` `Graph` (AP-2286).

---

### FR-QRY-07 A Graph display on type-page views (D-2838…D-2844; adds to AC-1…AC-36)

- **AC-37** **Where Graph is offered (R247, R249; D-2839, D-2840; AP-2288).**
  1. On the base `type/book`, every view tab's `Display` group holds `List`, `Table`, `Wall`, `Graph` in that order, and so does `All Books`; on `type/autor` the same.
  2. Čtení 2026's three blocks and `query/Přečtené 2026` hold `List`, `Table`, `Wall` only.
  3. On the overlay the tab icons are R250's (`data-view-kind` `table`, `wall`, `table`, `graph`, `graph`, `graph`).
  4. Opening the overlay's `type/book` and each tab writes nothing.

  *(L5; L1 for the offered displays)* Test: `fr_qry_07_ac37_graph_is_offered_on_type_pages_only`
- **AC-38** **Choosing Graph on a tab writes its item (R249; D-2839; T1).** On the base fixture, tab `Přečtené 2026` (Table):
  1. `Graph` writes `book.yml` once: line 13 becomes `views:` / `  - Rozečtené` / `  - name: Přečtené 2026` / `    view: graph` / `  - Výborné knihy`; every other byte, `Přečtené 2026.yml` and Čtení stay byte-, mtime- and inode-identical.
  2. Within 300 ms the tab draws 8 tiles, 0 edges, footer `8 Books · 8 not linked to another · click to preview, double-click to open`.
  3. `Graph` again writes nothing. `Table` replaces only `    view: graph` by `    view: table`. `Use the query's display` gives the base bytes back.
  4. On the overlay, `Graph` on tab `Rozečtené` replaces line 14 `  - Rozečtené` by `  - name: Rozečtené` / `    view: graph` and draws R250's 7 tiles and 3 edges; `Rozečtené.yml` is untouched.

  *(L5; L4 for the bytes)* Test: `fr_qry_07_ac38_graph_on_a_tab_writes_its_item`
- **AC-39** **`New view` › `Graph` (board B; AP-2285; T1).**
  1. On `type/autor`, `Add view`'s group `New view` holds exactly `Table`, `List`, `Wall`, `Graph`.
  2. `Graph` + `Done` creates `New view.yml` with FR-QRY-07 AC-4 (b)'s bytes except that `view: table` becomes `view: graph` and there is no `columns` line; no `group_by` or `lanes`. Then `autor.yml` gets `views: [New view]` as in AC-4 (b), and the tab draws a graph.
  3. On `type/book` it creates `types: [book]`, `view: graph`, with no `group_by`, `lanes` or `columns`.

  *(L5; L4 for the bytes)* Test: `fr_qry_07_ac39_new_view_offers_graph`
- **AC-40** **`graph_among` (R248; D-2841, D-2845; T2).** On the overlay:
  1. Given the 19 book paths (in any order), it returns exactly R250's 6 edges with their kinds and directions (relations with their key), each pair once, and R250's degrees.
  2. Given only Rozečtené's 7 paths: 3 edges; given Výborné knihy's 4: 3 edges.
  3. No edge has an end outside the given paths: Autoři, Čtení 2026, `_templates/Book/Kniha.md`, `.trash/Books/Smazaná kniha.md` and the tag `doporučené` are never ends; a path under `_templates/` or `.trash/` passed in is ignored.
  4. With 160 Svazky passed and `cap: 150`: `truncated` true and the kept set is Svazek 001…150; with `cap: 1000`, 160 and `truncated` false.
  5. Two calls and a call after an index rebuild give identical answers. It lives in `tegg-index` without desktop-only dependencies (architecture-rules AR-03). A new request from the same window cancels the running one, as `graph_neighbourhood` (graph.md FR-GRP-01 AC-9).

  *(L4; L0 for AR-03; L2: for random vaults and path sets, every returned edge joins two given paths and equals the brute-force edges of R108)* Test: `fr_qry_07_ac40_graph_among_edges_degrees_cap`
- **AC-41** **Nodes are only the results (R248; D-2841; AP-2274; T2).** On the overlay:
  1. `All Books` as Graph draws exactly 19 `[data-graph-node]`s whose `data-path`s are the 19 book paths, and 6 `[data-graph-edge]`s; no node for an author, a page, a tag, the template or the trashed book; no pill.
  2. Typing `mlh` in `Filter Books…` leaves Atlas mlhy and Mlhy nad Vltavou and the edge between them; clearing it restores 19.
  3. The tag filter `doporučené` leaves Mapa bez severu, Dům u řeky and Mlhy (1 edge, Mlhy–Dům; Mapa unlinked).
  4. Tab `Výborné knihy` draws R250's 4 nodes and 3 edges.

  *(L5)* Test: `fr_qry_07_ac41_nodes_are_only_the_results`
- **AC-42** **No centre; unlinked results at the edge (R247; D-2841; AP-2280; T2).** On `All Books` as Graph: no `[data-centre-ring]`, no `data-size-step="centre"`, no `data-depth`; each of the 12 unlinked results is farther from the layout's centre than every one of the 7 linked results (mark centres, layout units), and they are evenly spaced on one circle (± 1 px, ± 1°) in the view's order clockwise from the top. Two page loads give the same positions (± 0.01 px). *(L1 with the real d3-force; L5)* Test: `fr_qry_07_ac42_no_centre_unlinked_at_the_edge`
- **AC-43** **GR-1's look (graph.md R242…R244; AP-2281).**
  1. `Výborné knihy`: 4 tiles with their type icon, Atlas 32 px, the others 28 px.
  2. `All Books`: 19 dots in `--type-purple`, Atlas 14 px, the others 10, no icon.
  3. With `graph.full.sizeByLinks: false` stored, every node is 28 px (tiles) or 10 px (dots).
  4. Every edge is 1 px `--muted` with `stroke-opacity` 0.5 and no marker (AP-2281).
  5. Labels follow graph.md R243 with every result at depth 1's style (`--text`, 500, cut at 22 characters); invariants 2 and 3 of graph.md FR-GRP-05 AC-10 hold at 50 %, 100 % and 250 %; at least one label is shown.
  6. Selecting Atlas highlights its 5 edges in the accent (its sixth link, to Eva Lindová, isn't a result; D-2895) and dims the other 13 nodes to 0.25 (graph.md R244).

  *(L5 computed styles)* Test: `fr_qry_07_ac43_graph_display_uses_gr1_look`
- **AC-44** **The footer (R247; board X1; AP-2276).** R250's footers on `All Books` and `Výborné knihy`; `Rozečtené` as Graph `7 Books · 3 not linked to another · click to preview, double-click to open`. With `preview.mode = hover`, the hint reads `hover to preview, click to open`; with `off`, `click to open`. Region `cs` and `en-US` give the same digits for these counts; `1,100` groups by the region. *(L5; L1 for the text)* Test: `fr_qry_07_ac44_footer_counts_and_hint`
- **AC-45** **The cap and `Show all` (R248; D-2838, D-912; AP-2272, AP-2273, AP-2277; T2).** With the Svazky generator (160):
  1. Tab `Svazky` draws 150 nodes (Svazek 001…150) and 149 edges, and the `status` banner `160 Books in this view.` `Showing the 150 most connected.` with `Show all`; Svazek 151…160 are not drawn. `limit: 50` is not applied.
  2. `Show all` draws 160 nodes and 149 edges with `Showing all 160 Books.`; switching to `All Books` and back, or reopening the page, draws 150 again; `ui-state.json` holds no show-all value.
  3. With 1,100 generated: the same 150 and the banner `1 100 Books in this view.` (region `cs`, a no-break space; `1,100` under `en-US`; D-2895) `Too many to show at once: filter the view.`, no `Show all`.

  *(L4 for the kept set; L5)* Test: `fr_qry_07_ac45_cap_and_show_all`
- **AC-46** **Click previews, double-click opens (R247; FR-GRP-03; AP-2278).** On `All Books` as Graph, click mode:
  1. A click on Atlas selects it, highlights it and opens slice P's popover `Preview: Atlas mlhy` (`data-preview-path="Books/Atlas mlhy.md"`) with `Book · 6 connections`, no connection phrase, `Open`; no `Center graph here` or `In full graph`. A click on Mlhy replaces it; a click on empty canvas closes it and clears the selection. Nothing is written; no `nav_opened`.
  2. A double-click on Atlas opens `note/Books/Atlas mlhy.md` with one `nav_opened`; Back returns to `type/book` with `All Books` selected and Graph drawn. ⌘-double-click does the same in place (D-970).

  *(L5)* Test: `fr_qry_07_ac46_click_previews_double_click_opens`
- **AC-47** **Sort, Group and Columns hidden and kept (R247; D-2841; T1).** On the overlay's `Výborné knihy` (own `view: graph`, `group_by: author`):
  1. The toolbar holds `Filter Books…`, `Filter by tag`, the display switch and `View actions` only; no `Group`, sort button or `Columns`; the palette lists none of R251's hidden commands.
  2. Opening it writes nothing; `book.yml` lines 16…18 keep their bytes.
  3. `Table` replaces only line 17 by `    view: table`; the tab draws a Table grouped by Author: `Eva Lindová` 3 (Atlas mlhy, Cizí přístavy, Mapa bez severu) and `Lucie Horká` 1 (Čarovná mapa), in R187's relation-lane order, title ↑ inside each group.
  4. `Graph` again replaces only that line back; `group_by: author` stays.

  *(L5; L4 for the bytes)* Test: `fr_qry_07_ac47_sort_group_columns_hidden_and_kept`
- **AC-48** **The zoom resets; nothing new is stored (D-2844).** On `All Books` as Graph, zooming in twice (`+`, 156 %) and panning, then selecting `Propojené knihy` and back, draws the first-paint fit again (every node inside with 24 px margin); a reload does the same. No `ui_state_set` is sent for zoom, pan, selection or `Show all`; `ui-state.json` gains no key but `allView.book.view` (FR-TYP-09 AC-40). Changing `Size nodes by links` in the full view (`graph/Books/Atlas mlhy.md`) and returning applies the new sizes. *(L5)* Test: `fr_qry_07_ac48_zoom_resets_nothing_new_stored`

### FR-QRY-09 Live Graph displays (adds to AC-1…AC-10)

- **AC-11** **External changes redraw within 2 s (D-915; T2).** On `All Books` as Graph: another program adding `[[Mapa bez severu]]` to `Books/Kniha o horách.md` adds that edge within 2 s and the footer reads `11 not linked to another`; removing `předloha` from Mlhy removes Mlhy–Dům; a new book file adds a node; moving Atlas to `.trash/` removes it and its 5 edges (a selected Atlas clears the selection and closes the preview). On `Rozečtené` as Graph, setting Mlhy's status to `Read` removes its node. Ten changes within 500 ms cause at most 3 `graph_among` calls and a final drawing equal to a fresh one. *(L5; L6 once)* Test: `fr_qry_09_ac11_graph_display_is_live`

### FR-TYP-09 `All <plural>` as a graph (adds to AC-1…AC-39)

- **AC-40** **On this Mac only (D-2839, D-2178; T1).** On the overlay's `All Books`, `Graph` writes no vault file; `ui-state.json` `allView.book` gains `view: "graph"` with its other fields kept. After a relaunch `All Books` draws R250's graph. `Table` writes `view: "table"` and draws the table with its `typeSort` and `typeColumnWidths` unchanged. *(L5; L6 for the relaunch)* Test: `fr_typ_09_ac40_all_plural_graph_on_this_mac`

### FR-QRY-06 The query page reads `view: graph` as a Table (D-2840; adds to AC-1…AC-29)

- **AC-30** **A Table, no Graph, the key kept (R249; AP-2287; T1).** `query/Propojené knihy` draws R250's 10-row Table with no notice; its `Display` group has `List`, `Table` (pressed), `Wall`; opening it writes nothing. Choosing `Table` writes nothing. Checking `Genres` in `Columns` writes only the `columns` line and `modified:`; line 10 `view: graph` keeps its bytes. Choosing `List` replaces line 10 by `view: list` (and `modified:`), and the `Propojené knihy` tab on `type/book` then draws a List within 1 s. *(L5; L4 for the bytes)* Test: `fr_qry_06_ac30_query_page_reads_graph_as_a_table`

### FR-FMT-06 Blocks with `view: graph` (D-2840; adds to AC-1…AC-8)

- **AC-9** **Drawn as a Table, the fence kept (R249; AP-2287; T1).** On Graf v poznámce:
  1. Block 1 (the query's `view: graph`) draws R250's 10-row Table; block 2 (own `view: graph`) the Table grouped by Status of R250. No notice in either; each `Display` group holds `List`, `Table` (pressed), `Wall`.
  2. Choosing `Table` in either block writes nothing.
  3. `Wall` in block 2 replaces fence line 18 by `view: wall` in one autosave (and `modified:`); ⌘Z restores it. `List` in block 1 inserts `view: list` after line 11.
  4. `Use the query's display` in block 2 removes line 18; the block then draws the Rozečtené grouped wall.

  *(L5; L1 for the fence bytes)* Test: `fr_fmt_06_ac9_blocks_draw_graph_as_a_table`

### FR-FMT-07 Round-trip with `view: graph` (adds to AC-1…AC-43)

- **AC-44** **Nothing rewrites `view: graph` (T1).** Opening and saving Graf v poznámce without edits, and moving the cursor through both blocks, leave it byte-identical. Opening the overlay's `type/book`, every tab, `query/Propojené knihy` and `query/Svazky` leaves `book.yml` and both query files byte-, mtime- and inode-identical. A sort change on `query/Svazky` writes only the `sort` line and `modified:`. The CRLF and no-final-newline copies of `book.yml` keep their line endings when a display changes (L4). *(L4; L5)* Test: `fr_fmt_07_ac44_view_graph_round_trips`

### FR-FMT-12 NFC in the Graph display (adds to AC-1…AC-20)

- **AC-21** **NFD links and paths are one node and one edge (T2).** A runtime copy of Mlhy whose body link `[[Atlas mlhy|Atlasu mlhy]]` is written in NFD bytes, and a runtime rename of `Books/Čarovná mapa.md` to its NFD name, give the same 19 nodes, 6 edges and NFC `data-path`s on `All Books` as Graph; `graph_among` given NFD paths answers with NFC paths. *(L4; L5)* Test: `fr_fmt_12_ac21_graph_display_nfd_is_one_node`

### AR-07 `view: graph` in version 1 files (adds to AC-1…AC-12)

- **AC-13** **A valid value, no version change.** `view: graph` in a query file and in a `views:` item is read as valid at `version: 1`; no write adds or changes `version`; a `views:` item with `view: Graph` (other case) or `view: graf` is a broken key with part five's notice and fallback, and is kept. *(L4)* Test: `ar_07_ac13_view_graph_is_version_one`

### FR-TYP-01 Type settings › Views (adds to AC-1…AC-29)

- **AC-30** **Graph views are named `Graph` (AP-2286).** On the overlay, `type-settings/book` › `Views` lists R250's rows; `Výborné knihy` reads `Graph` (its own `group_by` isn't named). *(L5)* Test: `fr_typ_01_ac30_type_settings_names_graph_views`

### NFR-PERF-11 150 results (D-2843; adds to AC-1…AC-3)

- **AC-4** **Benchmark.** On the reference machine and vault (`tools/gen-vault --seed 1 --small-images`), with a runtime view `Graf` over the vault's largest type (more than 150 results), from `perfMark('graph-request')` (the `Graph` button) to `perfMark('graph-ready')`, p95 of 20 runs is under **225 ms** (D-59's factor on 300 ms); `graph_among` alone (L4) and the layout alone (L1) are reported. Report-only before the v1.0 release gate, enforced at it (as D-940). `Show all` is reported only. *(L6 benchmark, outside the push run)* Test: `nfr_perf_11_ac4_graph_display_150_under_225_ms`

### FR-SYN-06 Minimal writes (adds to AC-38…AC-62)

- **AC-63** **Only display choices write (T1).** In the built app on the overlay with the 160 Svazky, a tour that opens every tab, `All Books`, `query/Propojené knihy` and Graf v poznámce, switches every place through its displays and back, previews, opens and goes Back, zooms, pans, uses `Show all`, the filters and every key of R247, and relaunches, writes: `book.yml` once per tab display change, Graf v poznámce once per block display change (one autosave), the query file once per query-page change, `ui-state.json` for `All Books`; nothing else (bytes, mtime, inode). *(L6; L5 counts writes)* Test: `fr_syn_06_ac63_graph_display_writes_only_display_choices`

### FR-STO-07 Machine-local state (adds to AC-1…AC-18)

- **AC-19** **Only `allView.<type>.view`.** After FR-SYN-06 AC-63's tour, `ui-state.json` differs from its start only in `allView.book.view`; no zoom, pan, selection, show-all or position key exists; the vault holds no new file. *(L5; L6)* Test: `fr_sto_07_ac19_graph_display_stores_only_the_display`

### FR-LNK-12 Preview modes in the Graph display (adds to AC-1…AC-22)

- **AC-23** **Hover and Off (R120; D-1164).** With `hover` and 1,000 ms: resting on Atlas shows the ring (graph.md FR-LNK-12 AC-22's shapes) and the popover at 1,000 ms (± 50 ms); a click opens `note/Books/Atlas mlhy.md`. With `off`: a click opens; resting shows the highlight only; ⌥Space on the focused Atlas previews. A mode change applies at once. *(L5)* Test: `fr_lnk_12_ac23_graph_display_preview_modes`

### FR-UX-03 The Graph display by keyboard (adds to AC-20…AC-64)

- **AC-65** **Keys (R247; D-2842; AP-2272, AP-2282).** On `All Books` as Graph:
  1. Tab from `View actions` (the toolbar's last control, after the display switch; D-2895) lands on Atlas (the most connected result); one node has `tabindex="0"`.
  2. Arrows follow graph.md R120's direction rule; ⏎ previews in click mode with the focus kept; ⌘⏎ and ⌘⇧⏎ open Atlas in place; ⌥Space previews.
  3. `+`, `−`, `0` zoom ×1.25, ÷1.25 and fit; `C` does nothing (no route change, no history entry).
  4. Esc closes the preview with the focus on the node; a second Esc moves the focus to the `All Books` tab.
  5. With the focus in `Filter Books…`, typing `C+0` gives the text.
  6. On a view where two results share the top degree, Tab lands on the first of them in the view's order.

  *(L5)* Test: `fr_ux_03_ac65_graph_display_by_keyboard`
- **AC-66** **`Display as graph` (R251; AP-2284).** The registry gains `display.graph` `Display as graph`, listed per R251, running as the button (one write); it isn't listed in a block, on `query/<name>` or while Graph is the effective display. FR-UX-03 AC-7 and AC-8 pass on the overlay's tabs in Graph. *(L1 for the registry; L5)* Test: `fr_ux_03_ac66_display_as_graph_command`

### FR-UX-08 Accessibility (adds to AC-1…AC-35)

- **AC-36** **Names and descriptions (R251; AP-2283).** The `Display` group reads four buttons with their pressed state on a type page; the canvas is named `Graph of All Books: 19 Books` with the description `Use the arrow keys to move between results.`; Atlas is named `Atlas mlhy, Book` with the description `6 connections. 1 of 19.` (positions by vault-wide degree descending, then the view's order); the banner and the footer are text in a `status` region. *(L5 computed accessible names)* Test: `fr_ux_08_ac36_graph_display_for_voiceover`
- **AC-37** [manual] **VoiceOver session.** The owner switches a Books tab to Graph, tabs into it, moves with the arrows, previews, opens, goes Back and switches to Table, with VoiceOver on in the built app; recorded in `qa/manual/`. *(manual)*

### FR-UX-05 Themes (adds to AC-1…AC-33)

- **AC-34** **The Graph display in both themes.** `All Books` and `Výborné knihy` as Graph, with Atlas selected, the banner and the footer, in light and dark: axe `color-contrast` zero violations outside `[data-dimmed="true"]`; FR-UX-05 AC-5 (no colour leaks). *(L5)* Test: `fr_ux_05_ac34_graph_display_in_both_themes`

### NFR-OTH-02 Strings (adds to AC-1…AC-31)

- **AC-32** **R251's keys.** The catalog gains exactly R251's keys with the texts given (as decided by AP-2276, AP-2277, AP-2283, AP-2284, AP-2286); plurals use `Intl.PluralRules`; with the pseudo-locale every visible text and accessible name of the Graph display is inside `⟦ ⟧` except titles, type names and plurals, view names and relation names. *(L1; L5)* Test: `nfr_oth_02_ac32_graph_display_strings`

---

## Real-app tests (part seven; D-382)

`app/e2e/views_graph.ac.test.ts`: FR-QRY-07 AC-38 (1) on the built app (bytes, mtime, inode of `book.yml`), FR-TYP-09 AC-40's relaunch, FR-FMT-06 AC-9 (2) (no write), FR-SYN-06 AC-63's tour. Keys go only to Tegg (D-799).

## Trace (part seven): requirement → criteria

| Requirement | Criteria | Decisions and open points |
| --- | --- | --- |
| FR-QRY-07 | AC-37…AC-48 (12) | D-2838…D-2845; AP-2272…AP-2285, AP-2288, AP-2290 |
| FR-QRY-09 | AC-11 (1) | D-915 |
| FR-TYP-09 | AC-40 (1) | D-2839, D-2178 |
| FR-QRY-06 | AC-30 (1) | D-2840; AP-2287 |
| FR-FMT-06 | AC-9 (1) | D-2840; AP-2287 |
| FR-FMT-07 | AC-44 (1) | D-2840 |
| FR-FMT-12 | AC-21 (1) | — |
| AR-07 | AC-13 (1) | — |
| FR-TYP-01 | AC-30 (1) | AP-2286 |
| NFR-PERF-11 | AC-4 (1) | D-2843 |
| FR-SYN-06 | AC-63 (1) | — |
| FR-STO-07 | AC-19 (1) | D-2844 |
| FR-LNK-12 | AC-23 (1) | D-1164 |
| FR-UX-03 | AC-65, AC-66 (2) | D-2842; AP-2272, AP-2282, AP-2284 |
| FR-UX-08 | AC-36, AC-37 (2, one manual) | AP-2283 |
| FR-UX-05 | AC-34 (1) | — |
| NFR-OTH-02 | AC-32 (1) | AP-2276, AP-2277, AP-2283, AP-2284, AP-2286 |

**30 new criteria** (29 automated, 1 manual). T1: FR-QRY-07 AC-38, AC-39, AC-47, FR-TYP-09 AC-40, FR-QRY-06 AC-30, FR-FMT-06 AC-9, FR-FMT-07 AC-44, FR-SYN-06 AC-63.

## Points for the owner (part seven; AP-2272…AP-2292)

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2272 | **"Most connected".** D-2838 and D-2842 don't say whether it is the vault-wide degree or the links among the results, nor the tie order. | Vault-wide degree (D-975, the same number as the size and the preview), ties by the view's sort order. | Degree among the results only; ties by path. | R248, FR-QRY-07 AC-45, FR-UX-03 AC-65 |
| AP-2273 | **`limit` in Graph.** Not said. | Ignored, as on a wall (D-2189); the cap is the only limit. | Applied before the cap (Propojené knihy would draw 10 nodes, the same 6 edges). | R248, R250, FR-QRY-07 AC-45 |
| AP-2274 | **The text filter.** D-2841 names the filters and the tag filter. | `Filter <plural>…` narrows the nodes too. | The text filter only highlights matching nodes. | R248, FR-QRY-07 AC-41 |
| AP-2275 | **No results, and no edges.** | No results: the view's existing empty state of a Table. Results with no edge: drawn on the outer circle with the footer `<n> not linked to another`, no other message. | A message `None of these <plural> link to each other.` | R248, R250 |
| AP-2276 | **The footer.** Board X1: `12 books · 2 not linked to another · click to preview, double-click to open`. | The count with the type's name or plural as written (`1 Book`, `19 Books`; user content, not lowercased); the middle part left out at 0; the hint per preview mode (`hover to preview, click to open`, `click to open`). | Lowercase plural as drawn; keep `0 not linked`. | R247, R251, FR-QRY-07 AC-44 |
| AP-2277 | **The banner.** D-2838 reuses D-912's banner, which names a depth. | `<n> <plural> in this view.` `Showing the 150 most connected.` with `Show all`; above 1,000 `Too many to show at once: filter the view.`; after `Show all` `Showing all <n> <plural>.`; not remembered. | The full view's texts with "objects". | R248, R251, FR-QRY-07 AC-45 |
| AP-2278 | **The preview.** A type page has no preview column and no centre. | Slice P's popover beside the node (the panel's), `<Type> · <n> connections`, no connection phrase, `Open` only. | A preview column at the right of the canvas; an `Open local graph` button. | R247, FR-QRY-07 AC-46 |
| AP-2279 | **Canvas size and input.** Not drawn in detail. | The tab's full content width (wide pages ≤ 1,600 px, D-1890) and the window's height below the toolbar minus the footer, at least 480 px, so the page doesn't scroll; zoom buttons bottom right; plain wheel pans, ⌘-wheel and pinch zoom (D-1169); no `Size nodes by links` control (D-2844). | A fixed 640 px height with the page scrolling. | R247 |
| AP-2280 | **"At the edge".** D-2841 doesn't place unlinked results. | One circle outside the linked cluster, evenly spaced, in the view's order clockwise from the top. | Force layout with weak gravity (no ring); a grid below the cluster. | R247, FR-QRY-07 AC-42 |
| AP-2281 | **Look without a centre.** GR-1's label style, label rank and edge opacity depend on depth. | Every result is styled as depth 1 (`--text`, 500, cut at 22); ranks: selected and neighbours, hovered and neighbours, then vault-wide degree, then the view's order; every edge at 50 %. | Every edge at 22 %; labels `--muted`. | R247, FR-QRY-07 AC-43 |
| AP-2282 | **The second Esc.** D-916's "leaves the graph". | The focus moves to the selected view tab. | To the display switch's pressed button. | R247, FR-UX-03 AC-65 |
| AP-2283 | **What VoiceOver reads.** | Canvas `Graph of <view>: <n> <plural>`, description `Use the arrow keys to move between results.`; a node `<title>, <Type>` with `<n> connections. <i> of <N>.` | Add `linked to <k> of these results`. | R251, FR-UX-08 AC-36 |
| AP-2284 | **Command and icon.** | `display.graph` `Display as graph`; the Lucide icon `network` for the button and the tab. | `share-2`; no command. | R247, R251, FR-UX-03 AC-66 |
| AP-2285 | **`New view` › `Graph` bytes.** | As `Wall` (D-1910): `view: graph`, no `columns`, `group_by` or `lanes`. | Write the Table's `columns` line so a later Table has columns. | R247, FR-QRY-07 AC-39 |
| AP-2286 | **Type settings › Views.** | `Graph`, without `· by <attribute>` (grouping doesn't apply). | `Graph · by <attribute>` when the usage has a grouping. | R250, FR-TYP-01 AC-30 |
| AP-2287 | **A block's or the query page's switch with `view: graph`.** D-2840 draws a Table and keeps the key. | `Table` is pressed and choosing it writes nothing; `List` / `Wall` write as usual (replacing `graph`); a block with its own `view: graph` offers `Use the query's display`. | Choosing `Table` writes `view: table`; disable the switch until the user picks. | R249, FR-QRY-06 AC-30, FR-FMT-06 AC-9 |
| AP-2288 | **Which pages are type pages.** | Every `type/<key>` including Daily Notes and the Autoři-like user types; also the Tasks page's view tabs (the Task type's page, D-1779). | Not on the Tasks page. | R247, FR-QRY-07 AC-37 |
| AP-2289 | **The phone until AND-5.** Android reads views read-only (D-2000…D-2012). | The phone draws `view: graph` as a Table and keeps the key, as a block does. | The broken-key notice and fallback. | android-phone.md views criteria |
| AP-2290 | **Fourth or fifth display.** Board X1 says fifth, the plan and D-2838 fourth. | Fourth: `List · Table · Wall · Graph`. | — | R247 |
| AP-2291 | **Part six's headings and IDs.** Part six writes `## FR-QRY-05` and `- **FR-SYN-06 AC-60**`, which `tools/qa/src/coverage.ts` doesn't parse (only `### ` headings set an ID), and its FR-SYN-06 AC-60, FR-UX-05 AC-32, FR-UX-08 AC-32 and NFR-OTH-02 AC-30 are also IDs in `android-sync.md`, which the push gate's `ac-ids` check would fail once parsed (D-2427). This part and graph.md part four start after both. | An AC fix: part six's headings become `### `, its four inline IDs move to the next free numbers, their tests renamed under `AC-Test-Change`. | Renumber android-sync.md's instead. | views.md part six |
| AP-2292 | **AC-test changes for GR-2.** "Existing criteria this slice changes (part seven)" lists them. | Approve as one decision with the trailer named there. | Decide per test. | tests listed |

---

---

# Part eight: grouping by a linked type, and group headers that stand out (plan `docs/archive/plans/inbox-query-grouping.md`)

**Status: draft, 2026-12-21.** Open points D-3467… are at the end of the plan (`## Open points from the ACs`). A criterion that depends on one names it.

Decisions this part carries out:
- **D-3453…D-3458**: a query, a type-page view, `All <plural>` and a query block can be grouped by `Linked: <Type>`: one lane per object of that type that a result links to (the `links_to` sense), for any set of types, with no drops, written `group_by: { linked: <type key> }`, in List, Table, Wall and on the phone.
- **D-3461, D-3466**: every grouping (List, Table, Wall, Board, Schedule, date periods included; query page, type page, query blocks, phone) draws each group as a bordered block with a tinted header strip, an 18 px bold title and an `N items` chip. Board columns have no chevron and don't fold.

Other parts of the same slice: review from Wall cards (D-3459) is inbox.md FR-INB-02 AC-22…AC-27; `review is unreviewed` (D-3460) is queries.md FR-QRY-02 AC-10; review on Quick Notes and Daily Notes (D-3462…D-3465) is types.md FR-TYP-12 AC-12…AC-18, inbox.md FR-INB-01 AC-17…AC-22, daily-notes.md FR-DLY-05 AC-6…AC-8 and capture.md FR-CAP-04 AC-10, AC-11.

**Out of scope:** grouping by objects that link *to* the item (backlinks; except for Image and PDF items, D-3604) or by any linked object (D-3453); drops, `+` and new objects in a linked lane (D-3455); nested grouping (D-2683); the Inbox page as a query (plan step 4).

**Risk tiers.** **T1**: a Group menu choice that writes more than the item's `group_by` line; a `group_by: { linked: … }` line that a broken read, an older build or another edit rewrites or drops. **T2**: an item in the wrong lane or missing from one (links in relation values, in property text, embeds, multi-value relations, NFD links, aliases), a lane that shouldn't exist (unresolved, trashed, template, self links), a missing lane, the wrong lane order (collation).

**Test layers, clock and fixtures.** Clock `2026-12-21T10:00:00+01:00` (a Monday), Europe/Prague, region `cs` unless stated. Linked grouping: the vault `tests/fixtures/vaults/linked-grouping/` (described in its README, R277's golden lanes) with `tests/fixtures/vaults/new-empty/.tegg/` copied in. Group headers: the base `tests/fixtures/vaults/views/` with the `views-display/` overlay (part five's clock `2026-11-19T10:00:00+01:00`) and `tests/fixtures/vaults/views-tasks/` (part three). New test files (proposal): L1 `app/test/views_linked_groups_model.ac.test.ts`, L4 `crates/tegg-core/tests/ac_views_linked_groups.rs`, L5 `app/webkit/views_linked_groups.ac.test.ts` and `app/webkit/views_group_headers.ac.test.ts`, L5p `app/webkit/phone_group_headers.ac.test.ts`, L6 steps in `app/e2e/views_display.ac.test.ts`.

## Existing criteria this slice changes (part eight)

| Criterion | Change |
| --- | --- |
| R223 Group menu, R239 Menu order, FR-QRY-05 AC-34 (part five), AC-52 (part six) | The menu gains `Linked object` with its submenu (R277), for single-type and multi-type queries. AC-52 step 1's and step 7's item lists gain it. |
| R225 Group header (part five) | Replaced by R279: the value is no longer a chip with its type icon; the count is a chip `N items` after the title; the header is a tinted strip. Fold rules, ids and the grip are unchanged. |
| R240 Current header (part six), FR-QRY-05 AC-53, AC-55 step 2 | The accent tint and the 3 px accent bar go (D-3461). The current period's title is in the link colour; the badge words and `aria-current="date"` stay. |
| FR-UX-05 AC-35 (part six) | Checks R279's colours (strip, link-coloured current title, danger, muted) instead of the tint, bar and badge. |
| R187 lane heading, R224 grouped Wall | Wall lanes and Board columns get R279's strip; Board columns lose any fold control (D-3466). |
| Part five's grouped-List and grouped-Table tests that read the header's text as `<value> <count>` | The count is a separate chip `<n> items` (`1 item`); a Board column's count is the bare number. |

## Reference tables (part eight)

### R277. Grouping by a linked type (D-3453…D-3456)

| Item | Rule |
| --- | --- |
| Which links | The links the `links_to` filter counts (R139, FR-LNK-01): body links, embeds, relation values and links inside property text, whatever property or text holds them; never tags. A link counts once per item however often it occurs. A link resolves by file or `id` (FR-LNK-14), compared in NFC (FR-FMT-12). |
| Lanes | One lane per object of the picked type that at least one result item links to. Objects of the type that no result links to have no lane. |
| Images and PDFs (D-3604, proposed) | An Image or PDF item is also in the lane of each object of the picked type that embeds it or links to it, once per lane; the `No lane` rules below apply to those objects too. |
| No lane | A link that resolves to nothing; a link to an object in `.trash/` or `_templates/`; an item's link to itself; a link to an object of another type. A link to a day with no Daily Note file: D-3472. |
| An item in lanes | In every lane it links to; with none, in `No <Type>` (the type's singular name, `No Projekt`). |
| Lane order | By the lane object's title, D-122 collation; equal titles by NFC path (D-3473). `No <Type>` last, shown only when it has items. `lane_order` is ignored and kept in the file (D-3473). |
| Inside a lane | The usage's effective sort, then title, then path (as R225). |
| Drops (D-3455) | No lane is a drop target; no `+` tile, no `New <Type> in <lane>`, no header grip (D-3473); a card dragged to another lane writes nothing and goes back. |
| Valid for | One type, several types, all types (`types: []`); no D-1807 same-key check. |
| Group menu (D-3456) | One `menuitem` `Linked object` (position: D-3469) with `aria-haspopup="menu"`; it opens the submenu `Linked object`: a filter field, then one `menuitemradio` per type with a definition except Image and PDF, Daily Note and Tag included, whether or not the results link to it (order: D-3470). When the grouping is linked, the item shows the picked type's name and that type's radio is checked. → opens the submenu with the focus in the filter field, ← and Esc close it and return the focus to `Linked object`. |
| Names (D-3471) | The `Group` button's text `Linked: <Type>`, its name and tooltip `Group by Linked: <Type>`; Type settings › Views `<Display> · by Linked: <Type>` (D-2194 (b)). |
| Folds | As part five's: per usage on this Mac, the lane id built from the lane object's NFC path. |

### R278. How it is written and read (D-3457)

| Item | Rule |
| --- | --- |
| Written | `group_by: { linked: <type key> }`, one line in flow style, in the query file, in a query fence and in a type file's `views:` entry (R221's places); one write that changes only that line (and `modified:` where the file has one). `All <plural>` keeps it in `ui-state.json` only (D-2178). |
| Read | A mapping with exactly one key `linked` whose value is the key of a type with a definition (NFC-compared) is a linked grouping. Any other mapping with the key `linked` (`{ linked: neexistuje }`, `{ linked: [projekt] }`, `{ linked: }`, `{ linked: projekt, per: month }`) is a broken `group_by`: part five's notice and fallback, the file is not rewritten. `{ linked: image }` and `{ linked: pdf }`: D-3474. |
| Older builds | A build before this part reads the line as a broken `group_by` (ungrouped, with the D-1807 notice) and keeps it byte for byte (part five's rule for unknown values). |
| Type renames | A type's key never changes (D-221), so renaming a type's name writes no query file, fence or `views:` entry; the names in R277 follow the new name. |

### R279. Group headers (D-3461, D-3466; boards `LinkedGrouping`, `Views`, `TasksQSchedule`, `TasksQKanban`)

| Item | Rule |
| --- | --- |
| Group block | List groups, Wall lanes as rows and Board columns: each group is one element with a 1 px border in the stronger border colour and a 10 px radius; neighbouring blocks are 12…16 px apart. A Table stays one `table`; each group is a full-width group row (one cell spanning every column). |
| Header strip | Background `#EFEFEA` in light, `#2E2E32` in dark, across the block's (or row's) full width. |
| Chevron | The fold `button` of part five (name `<value>, <count>`, `aria-expanded`), first in the strip, on List groups, Table group rows, Wall lanes as rows and date-period groups. **Not** on Board columns (a Wall with `Lanes: Columns`, the Tasks Kanban, the Schedule's columns): they don't fold (D-3466). |
| Title | 18 px, font weight 700; in Board columns and narrow places 15…16 px (what counts as narrow: D-3475). No type icon in the strip. |
| Count | A chip right after the title: `<n> items` with plural forms (`1 item`); in Board columns the bare number. |
| Value styles | A Select option: its option colour. A linked object (relation lane, linked-type lane): its title as a link with no fill and no chip border, followed by `↗` (`aria-hidden`), opening its page (one history entry); a click on it doesn't fold. A tag: `#<tag>`. The current period (`Today`, `This week`, `This month`, `This year`, the Schedule's today lane): the title in the link colour, with its badge words and `aria-current="date"`. Overdue: the danger colour (where an Overdue group exists: D-3476). `No <attribute>` and `Not scheduled`: the muted text colour. |
| Hierarchy | View title 20 px > group title 18 px > item title 13 px > details 12 px (which element is the view title: D-3475). |
| Replaced | Part five's muted 13 px header with the chip value, and part six's current-period tint and 3 px bar. |

## Criteria (part eight)

### FR-QRY-05 Grouping by a linked type and group headers (part eight; D-3453…D-3458, D-3461, D-3466)

- **AC-63** **The Group menu's `Linked object` (R277; D-3456; T1).** On a runtime query `Vše` (all types, ungrouped, Wall) in the linked-grouping vault:
  1. `Group` opens the menu with `None` (checked), `Tags`, heading `Dates`, `Created`, `Modified`, and `Linked object` (position per D-3469).
  2. → on `Linked object` (or a click) opens the submenu with the focus in its filter field; it lists one radio per type except Image and PDF: Page, Task, Quick Note, Daily Note, Tag, Projekt, Schůzka, Zpráva (order per D-3470), whether or not a result links to it.
  3. Typing `zpr` leaves only `Zpráva`; `ZPR` and `zpr` typed in NFD leave it too. Clearing the field lists them all again.
  4. Choosing `Projekt` writes `.tegg/queries/Vše.yml` once: only a `group_by: { linked: projekt }` line (and `modified:`) changes or is added; every other byte stays. The menu closes, the button reads `Linked: Projekt`, and `Linked object` now shows `Projekt` with that radio checked.
  5. Choosing `Projekt` again writes nothing. Esc in the submenu returns the focus to `Linked object`; a second Esc closes the menu with the focus on `Group`; neither writes.
  6. On the `type/zpráva` tab the menu lists, in this order, `None`, `K projektu`, `Linked object`, `Tags`, `Dates`, `Created` and `Modified` (D-3469, D-3491).

  *(L5; L4 for the bytes; L1 for the choices; L6 once for step 4)* Test: `fr_qry_05_ac63_group_menu_linked_object`
- **AC-64** **Lanes and their order (R277; D-3453, D-3454; T2).** `query/Podle projektu` (all types, Wall, sort Title ↑) draws exactly the README's golden lanes: `Apartmán` 4 (2026-12-21, Čajovna, Porada, Zaplatit zálohu), `Cesta` 3 (Faktura, Nápad na menu, Porada), `Čajovna` 5 (Faktura, Nabídka, Nápad na menu, Objednat čaj, Přehled), `No Projekt` 6 (Apartmán, Bez projektu, Cesta, Do koše, Jen štítek, Zahrada). Porada, Faktura and Nápad na menu appear in two lanes each. With region `en-US` the order is `Apartmán`, `Čajovna`, `Cesta`, `No Projekt` **(C)**. No lane `Zahrada` (no result links to it). The core's grouping of the run returns the same lanes, items and counts. *(L4; L5)* Test: `fr_qry_05_ac64_linked_lanes_and_order`
- **AC-65** **Which links make a lane (R277; D-3453, D-3454; T2).** In the same view:
  1. Čajovna's link to itself puts it in no `Čajovna` lane; its link to Apartmán puts it in `Apartmán`.
  2. Do koše's links to `Smazaný projekt` (in `.trash/`) and to the Projekt template, and Bez projektu's unresolved `[[Neexistující projekt]]`, make no lane; both are in `No Projekt`.
  3. Porada is in `Apartmán` through its relation `projekt` and in `Cesta` through the link inside its Text property `poznámka`; Zaplatit zálohu is in `Apartmán` through an embed `![[Apartmán]]`; Faktura is in both its multi-value relation's lanes.
  4. Jen štítek's tag `čajovna` puts it in no lane.
  5. Runtime copies: a body link to Čajovna typed in NFD, as `[[Čajovna|čajovna]]` and as `[[Projekty/Čajovna]]` put Objednat čaj in `Čajovna` once; a `[[Cesta]]` inside a code span adds no lane; three links to Cesta in one body count once.

  *(L4; L5 for 1–4; L2: for random vaults the lanes equal, per lane object, the `links_to` filter's results minus the excluded links)* Test: `fr_qry_05_ac65_which_links_make_a_lane`
- **AC-66** **Several types without a shared key (D-3453).** `query/Zprávy a úkoly` (`types: [zpráva, task]`, Table) is grouped with no `group_by` notice, though Task has no `k-projektu`: group rows `Apartmán` (Zaplatit zálohu), `Cesta` (Faktura), `Čajovna` (Faktura, Nabídka, Objednat čaj), `No Projekt` (Bez projektu). Only groups with rows are drawn (D-2184). *(L4; L5)* Test: `fr_qry_05_ac66_linked_grouping_over_several_types`
- **AC-67** **Every display (D-3458).** On `query/Podle projektu`, switching the display to List, Table, and Wall with `Lanes: Rows` and `Columns` keeps AC-64's groups, order and counts in each (List and Table: only groups with rows). A runtime query `types: [zpráva]`, filter `title is not Bez projektu`, grouped by Linked: Projekt, has no `No Projekt` group in any display. *(L5)* Test: `fr_qry_05_ac67_linked_grouping_in_every_display`
- **AC-68** **No drops (D-3455; T1).** On `query/Podle projektu` as a Wall: dragging Nabídka from `Čajovna` to `Cesta` writes nothing and the card goes back; no lane shows a `+` tile, a `New <Type> in <lane>` entry or a header grip; ⌥← / ⌥→ on a lane header write nothing. As a List and a Table, no group header has a grip. *(L5; L4 for zero writes)* Test: `fr_qry_05_ac68_linked_lanes_take_no_drops`
- **AC-69** **The query page's bytes (R278; D-3457; T1).** On `query/Podle projektu`, `Group` › `Tags` replaces only the line `group_by: { linked: projekt }` with `group_by: tags` and sets `modified:`; `Group` › `Linked object` › `Zpráva` then writes `group_by: { linked: zpráva }` (NFC) the same way; `None` removes the line. Each is one atomic write with the read version as base (FR-SYN-02, FR-SYN-03); an external change refuses it as part five's. Grouped by Zpráva the view draws `Nabídka` (Přehled) and `No Zpráva` with the 14 others. *(L4 for the bytes; L5; L6 once on the built app: bytes, mtime and inode of the file)* Test: `fr_qry_05_ac69_query_page_writes_linked_group_by`
- **AC-70** **Type page, `All <plural>` and Type settings (R278; D-3457).**
  1. The `type/zpráva` tab `Zprávy podle projektu` (its saved query has `types: [zpráva]`; `group_by: { linked: projekt }` in `zpráva.yml`'s `views:`) draws as a List `Cesta` (Faktura), `Čajovna` (Faktura, Nabídka), `No Projekt` (Bez projektu).
  2. Choosing `Linked object` › `Daily Note` on that tab changes only that entry's `group_by` line in `zpráva.yml` to `group_by: { linked: daily-note }`; every other byte stays. All three Zprávy are then in `No Daily Note`.
  3. On `All Zprávy`, `Group` › `Linked object` › `Projekt` writes no vault file, and `ui-state.json`'s `allView.zpráva` holds the grouping; after a relaunch the page is still grouped by Linked: Projekt.
  4. Type settings › Views names the tab `List · by Linked: Projekt` (names per D-3471).

  *(L5; L4 for 2; L6 for 3's relaunch)* Test: `fr_qry_05_ac70_linked_grouping_on_the_type_page`
- **AC-71** **A query block (R278; FR-FMT-06).** In a runtime note holding a ```` ```query ```` fence that uses `Podle projektu` with its own `view: list`, the block's `Group` › `Linked object` › `Daily Note` makes one autosave that adds or changes only the fence's `group_by: { linked: daily-note }` line and the note's `modified:`; the block draws `2026-12-21` (Přehled) and `No Daily Note`. ⌘Z restores the fence's bytes. `Podle projektu.yml` is not written. *(L5; L1 for the fence bytes)* Test: `fr_qry_05_ac71_linked_grouping_in_a_block`
- **AC-72** **Broken forms (R278; T1).** In the core, each of `{ linked: neexistuje }`, `{ linked: [projekt] }`, `{ linked: }` and `{ linked: projekt, per: month }` as a query file's `group_by` gives part five's broken `group_by` (the notice `The setting group_by can't be read, so its default is used.`, the ungrouped display) and the file's bytes, mtime and inode stay unchanged; `{ linked: projekt }` with the key typed in NFD and in NFC are both read as Linked: Projekt. Deleting `projekt.yml` makes `Podle projektu`'s grouping broken the same way, without a write. *(L4; L5 for the notice)* Test: `fr_qry_05_ac72_broken_linked_group_by`
- **AC-73** [manual] **An older build keeps the line (R278; D-3457; T1).** With the newest release before this part (`git tag -l 'v*'`) on a copy of the linked-grouping vault: `query/Podle projektu` shows its 15 objects ungrouped with the `group_by` notice; switching its display to Table in that build writes the file with the `group_by: { linked: projekt }` line byte for byte unchanged. Recorded once before the release.
- **AC-74** **Live and rebuilt (FR-QRY-09, AR-01; T2).** With `query/Podle projektu` open, within 2 s and without a write by Tegg: another program adding `[[Cesta]]` to Objednat čaj's body adds it to `Cesta`; removing Nabídka's `k-projektu` value moves it to `No Projekt`; moving Cesta to `.trash/` removes the `Cesta` lane and leaves Faktura, Nápad na menu and Porada in their other lanes only (none moves to `No Projekt`); restoring it brings the lane back. Renaming Cesta to `Cesta kolem světa` in Tegg renames the lane, still between `Apartmán` and `Čajovna`. After deleting the index and reopening, the lanes, items and counts equal AC-64's. *(L4; L5)* Test: `fr_qry_05_ac74_linked_lanes_live_and_rebuilt`
- **AC-75** **On the phone (D-3458; android-phone.md FR-QRY-05 AC-48, AC-49).** At 412 px, `query/Podle projektu` as a Wall with `Lanes: Rows` shows AC-64's lanes stacked in AC-64's order, each with R279's header; as Columns, the lanes scroll sideways as AC-48 says. A tap on a lane title opens its Projekt; a card drag scrolls and writes nothing; there are no `+` tiles or grips. Reading writes nothing to the vault. *(L5p)* Test: `fr_qry_05_ac75_linked_grouping_on_the_phone`
- **AC-76** **Group blocks in a List (R279; D-3461).** On the base `All Books` as a List grouped by Status, in light theme: each group is one element with a 1 px border in the stronger border colour, border radius 10 px, and 12…16 px between neighbouring groups; its header strip has the background `rgb(239, 239, 234)` and holds, in order, the chevron button, the title (`Reading`, computed font size 18 px, weight 700) and a chip whose text is the group's row count as `<n> items` (`1 item` for one row); the strip holds no type icon. A row title is 13 px and a row's details 12 px. In dark theme the strip is `rgb(46, 46, 50)`. *(L5)* Test: `fr_qry_05_ac76_group_blocks_in_a_list`
- **AC-77** **Group rows in a Table (R279).** `All Books` as a Table grouped by Status is one `table`; each group header is a row whose single cell spans every column, with the strip background, the chevron, the 18 px bold title and the `<n> items` chip; the rows under it keep their columns (D-2194 (a)). Folding a group keeps its header row and chip. *(L5)* Test: `fr_qry_05_ac77_group_rows_in_a_table`
- **AC-78** **Wall rows and Board columns (R279; D-3466).**
  1. `All Books` as a Wall grouped by Status with `Lanes: Rows`: each lane is a block with the strip, the chevron, the 18 px title and the `<n> items` chip; the chevron folds it and the fold is kept after a relaunch (part five's ids).
  2. With `Lanes: Columns`: each column has the strip and the title at 15…16 px with the bare count (`3`), and no chevron or other element with `aria-expanded`; a click on the strip doesn't fold it.
  3. The Tasks page's Kanban tab and its Schedule tab (`views-tasks/`, columns) draw their columns the same way as 2.
  4. A fold stored before this part for a column lane draws the column unfolded (the stored entry is kept).

  *(L5)* Test: `fr_qry_05_ac78_wall_rows_and_board_columns`
- **AC-79** **Value styles (R279; D-3461).**
  1. Grouped by Status, each title is in its option's colour (as R187's lane heading).
  2. Grouped by Author (a relation) and, in the linked-grouping vault, by Linked: Projekt, each title is a link whose computed background is transparent and that has no border, followed by `↗`; it has no type icon; clicking it opens the author's (the Projekt's) page with one history entry and doesn't fold the group.
  3. Grouped by Tags, titles read `#<tag>`.
  4. `No Status`, `No Author` and `No Projekt` titles are in the muted text colour.

  *(L5)* Test: `fr_qry_05_ac79_header_value_styles`
- **AC-80** **Header keys (R279; FR-UX-03).** In a grouped List, Tab moves from a group's chevron to its title link (when it has one), then into the group's rows; ⏎ or Space on the chevron folds and unfolds (part five's rules, ⌥-click folding all); ⏎ on the title link opens the object. The chevron's accessible name stays `<value>, <count>` with part five's forms (`Reading, 3 Books`); the link's name is the object's title; `↗` isn't read. *(L5)* Test: `fr_qry_05_ac80_header_keys_and_names`
- **AC-81** **Date groups and the Schedule (R279; D-3461; T2).** On `All Books` grouped by Finished per month (part six, its clock): `This month · November 2026` shows the strip and chevron like the others, its title in the link colour with `aria-current="date"`, and no other background and no 3 px bar; the other month titles are in the normal text colour and `No Finished` in the muted colour. On the Tasks page's Schedule tab the today lane's title is in the link colour and `Not scheduled` in the muted colour (Overdue: D-3476). At midnight the link colour moves to the new current period within 60 s without a write (R203). *(L5)* Test: `fr_qry_05_ac81_date_group_headers`
- **AC-82** **Both themes (R279; FR-UX-05).** In light and dark, axe's `color-contrast` rule passes for every header text on its strip (titles in option, link, danger and muted colours, the count chip) on a grouped List, Table, Wall in rows and columns, and a month grouping. *(L5)* Test: `fr_qry_05_ac82_group_headers_in_both_themes`
- **AC-83** **Query blocks and the phone (R279; D-3461).** A grouped query block in a note and the phone's grouped List and Wall in rows (412 px) draw R279's strip, chevron, title and chip, with the title size D-3475 gives for narrow places; on the phone a tap on the chevron folds (kept per usage on this phone, android-phone.md FR-QRY-05 AC-49) and a tap on a linked title opens it. *(L5; L5p)* Test: `fr_qry_05_ac83_group_headers_in_blocks_and_on_the_phone`
- **AC-84** **Strings (NFR-OTH-02).** `Linked object`, `Linked: {type}`, `Group by Linked: {type}`, `No {type}`, the submenu's filter placeholder and `{count} items` (plural forms) come from the catalog (pseudo-locale check); type names are user content. *(L1)* Test: `fr_qry_05_ac84_linked_grouping_strings`
- **AC-85** **A type rename (R278; D-221, D-3457; T1).** Renaming Projekt's name to `Zakázka` in Type settings writes only `projekt.yml`; `Podle projektu.yml`, `Zprávy a úkoly.yml` and `zpráva.yml` keep their bytes, mtime and inode; the views' buttons read `Linked: Zakázka` and the last lane `No Zakázka`. *(L4 for the writes; L5)* Test: `fr_qry_05_ac85_type_rename_keeps_linked_group_by`
- **AC-86** **Images and PDFs by the notes that use them (R277; D-3604, proposed).** A query of `types: [image, pdf]` grouped by Linked: Projekt:
  1. An image embedded in Apartmán (`![dům](../_attachments/dům.png)`, twice) is once in `Apartmán`; so are an image embedded as `![[mapa.png]]` and a PDF embedded there. An image that Cesta links to by its object (`[[Images/mapa]]`) is in `Cesta` too.
  2. An image whose own body links to Cesta is in `Cesta`; one that also is embedded in Cesta is there once.
  3. An image used only by a Task, by a template or by nothing is in `No Projekt`.
  4. Removing the embed from Apartmán and adding it to Zahrada moves the image to a new lane `Zahrada`, in an open view too (within 2 s).
  5. Items of other types are grouped by their own links only: grouped by Linked: Zpráva, a Projekt that a Zpráva links to is in `No Zpráva`.

  *(L4; L5 for steps 1, 3 and 4; L1 for the twin's lanes)* Tests: `bug_v0233_fr_qry_05_ac86_images_and_pdfs_by_the_notes_that_use_them`, `bug_v0233_fr_qry_05_ac86_images_by_the_notes_that_use_them_live`, `bug_v0233_fr_qry_05_ac86_other_types_group_by_their_own_links_only`

### NFR-PERF-07 Grouped by a linked type (part eight)

- **AC-10** **On the 5,000-note vault.** A query over all types grouped by Linked: Page, as a Table, opens and redraws after an external edit within NFR-PERF-07's grouped-table target (part five's AC-8 numbers). *(L6, nightly)* Test: `nfr_perf_07_ac10_linked_groups_on_5000_notes`

## Real-app tests (part eight; D-382)

`app/e2e/views_display.ac.test.ts` gains: FR-QRY-05 AC-63 step 4 and AC-69 on the built app (bytes, mtime, inode of the query file), FR-QRY-05 AC-70 step 3's relaunch, and NFR-PERF-07 AC-10 (nightly). AC-73 is a manual check on the previous release.

## Trace (part eight): requirement → criteria

| Requirement | Criteria | Decisions and open points |
| --- | --- | --- |
| FR-QRY-05 | AC-63…AC-86 (24, one manual) | D-3453…D-3458, D-3461, D-3466; D-3469…D-3476; D-3604 |
| NFR-PERF-07 | AC-10 (1) | D-3458 |
