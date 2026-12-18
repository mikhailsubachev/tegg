# Slices SM-2 and SM-3: existing tests that change

**Status: approved, 2026-12-13 (D-3215).** Listed by the test authors together with the red tests (D-61). Nothing here is changed yet. Each changes only because a decided rule changes the bytes Tegg writes, in one of these ways:

1. **New files** have the standard header (D-3206).
2. **Added links, images, callouts and mindmaps** have the standard forms (D-3205).
3. **Link text** equal to the old title follows a rename (AC-25).
4. **Backslashes** from Google Docs in quoted values are read differently (D-3195).
5. **New command, button and texts** for the conversion (AC-30, AC-33).

A test that fails during the build for another reason is not covered by this list and comes back to the owner. The lists were made partly by reading, so a few tests of the same five kinds may be added or turn out to need no change; the pull request names each one.

Also: `crates/tegg-core/tests/ac_standard_convert_perf.rs` (new, red) loads the text engine after its first assertion instead of before it.

The questions A and B named in the lists are readings 1 and 2 of the owner's approval.

## Text rules and editor

**`packages/doc/test`: new files get the standard header** (some also get standard links)
- `convert.ac`: `fr_cnv_02_ac3…`, `_ac4_checklist_items_one_action`, `_ac5_blocks_without_text_first`, `fr_cnv_03_ac1_the_new_task_bytes`, `fr_cnv_03_ac1_a_template_contributes_…`
- `task_edit.ac`: `fr_tsk_10_ac1_new_task_bytes_with_values`; `fr_tsk_01_ac3_recurrence_written_elsewhere_is_kept_by_every_write` (line 115 expects `/^status: To do$/m`, without the two spaces)
- `capture.ac` (12): `fr_cap_04_ac1`, `ac2` ×3, `ac3`, `ac4`, `ac5`, `fr_cap_01_ac5`, `fr_tsk_10_ac9` ×2, `ac10`, `ac11`
- `capture_review.ac`: both `fr_cap_04_ac9`
- `new_object.ac`: all 11
- `tags.ac`: `fr_tag_03_ac1` ×3, `fr_tag_05_ac3_virtual_tag_colour_file_bytes`, `fr_tag_10_ac1_slash_is_part_of_one_name`
- `dates.ac`: `fr_dly_02_ac2` ×2, with `tests/fixtures/format/dates/template-cases.json` (`firstWrite`), shared with `crates/tegg-format/tests/ac_dates.rs`
- `media.ac`: `fr_att_01_ac1_object_bytes_twin_table`, with `tests/fixtures/media/objects.json`, shared with `crates/tegg-core/tests/ac_media.rs`
- `import.ac` (10): `fr_imp_10_ac9` ×2, `ac12`, `ac7`, `fr_imp_15_ac6` ×2, `fr_imp_17_ac4`, `fr_imp_16_ac1`, `fr_imp_14_ac6`, `fr_imp_19_ac8`, with `tests/fixtures/import/capacities-expected/`
- `import.property.ac`: `fr_fmt_07_ac1_import_note_output…` expects old links (found by reading)
- `frontmatter.ac`: `fr_fmt_01_ac1_new_note…`, `fr_fmt_01_ac2_new_note…`, `fr_fmt_02_ac1_new_object…`, `fr_fmt_08_ac4_title…`
- `bug_3d_fr_edt_07_nonascii_key_quoted.test.ts`: the `…_new_note` test

**`packages/doc/test`: other reasons**
- `mindmap.ac`: `fr_mmp_01_ac2_wrap_keeps_the_list_bytes_w2_w3`, `fr_mmp_01_ac3_text_blocks_become_one_list_w4_w5`. A wrap now writes the label.
- `rewrite_links.ac`: `fr_lnk_03_ac7_every_link_form_rewritten_exactly_in_odkazy`, `fr_lnk_03_ac7_table_of_link_forms`. A link text equal to the old title now changes (AC-25, amends D-383).
- `standard_docs.ac`: `fr_fmt_14_ac10_undocs_gives_the_golden_files`, `_undocs_rule_by_rule`, `_docs_saved_note_reads_whole` (D-3195: `C:\\dir\\new` from Docs now reads `\n`).
  - Fixtures to change: `standard/undocs/header-values.md` and the `standard/undocs-cases.json` case "a double backslash inside double quotes stays".
  - Rust twin: `crates/tegg-format/tests/ac_standard_markdown.rs`.
- **Once `written-note.docs.md` exists:** `fr_fmt_14_ac11_every_fixture_keeps_its_bytes` fails, and its Rust twin probably does too. Both list five `MARKED` files. Add `written-note` with a golden file `standard/undocs/written-note.md`, and a row in `google-docs/README.md`.

**`packages/editor/test`** (found by reading, not run against an implementation)
- `mindmap.ac`: `fr_mmp_01_ac1_insert_mindmap_writes_w1_then_w1a_and_w1b`, `fr_mmp_01_ac1_slash_mindmap_after_a_paragraph_with_text`, `fr_mmp_01_ac2_turn_into_mindmap_wraps_a_list_w2_w3`, `fr_mmp_01_ac3_turn_into_mindmap_on_text_blocks_w4_w5`.
- `new_object.ac`, `new_object_nfc.ac` and `media.prop.ac` pass no `standardTarget`, so they stay valid if a missing lookup means the old form.
- Should stay as they are: `bug_sm1_labels.test.ts`, and the `history.ac` row `callout_type`, which only checks undo.

## App, core and importer

**`app/webkit`**
- `backups`: `fr_his_04_ac7_the_list_newest_first` (both zones). The intro line changes.
- `settings_layout`: `fr_ux_02_ac24_nothing_added_removed_or_changed`. The snapshot `tests/fixtures/settings/controls-0.5.json` lacks the new `Convert…` button.
- `capture`: `fr_cap_01_ac5_markdown_is_kept_in_the_call`, `fr_cap_04_ac1_the_capture_call` (header, links).
- `capture_tags`: `fr_cap_01_ac6_the_tag_field` (header).
- `capture_v052`: `fr_cap_04_ac9_a_task_capture_…`, `fr_cap_04_ac9_page_has_no_review_…` (header). The `fr_cap_01_ac21` tests stay, because the field shows `[[A]]`.
- `capture_media`: `fr_cap_01_ac12_a_pasted_image_is_saved_with_the_capture` (media).
- `convert-helpers.ts` `taskBytes`, used by the `maskId(t)` byte checks in `convert` (`fr_cnv_03_ac1_the_new_file_bytes`, `fr_cnv_02_ac4`, `fr_tsk_11_ac4`, `fr_cnv_03_ac9_crlf…`) (header). `bodyOf` and `fm` need checking too. `![[X]]` embeds stay.
- `convert_undo` and `convert_writes`: only where they compare the new object's bytes.
- `new-object-helpers.ts` `newBytes`. In `new_object_create`: the N1–N8 table, `fr_edt_03_ac15`, `ac16` (N9, N10, N11, task card and template), `ac17`, `fr_cnv_01_ac9`. In `new_object_misc`: `fr_syn_06_ac59`, `fr_ux_03_ac61` (link, header).
- `new_object_draft`: `fr_typ_09_ac17_…` a, b, d, f through `napadBytes` (header).
- `create_object` (`tail`), `starter` (`fr_vlt_02_ac8`), `tag_colour` (`fr_tag_05_ac3`) (header).
- `editor`: `fr_edt_02_ac21_embeds_typed_by_hand` (image only), `fr_edt_05_ac3_link_to_a_note`. Check the tests for `Mindmap` and `Callout` from the `/` menu and Turn into, and `bug_193` below.
- `editor_links`: `fr_edt_06_ac5`, `ac6`, `ac7` (table cell), `fr_edt_14_ac5`.
- `mentions`: `fr_edt_06_ac9`, `ac10` ×2. `ac11` writes into properties and stays.
- `date_mentions`: `fr_dly_08_ac1` (all variants), `ac2`, `ac3`, `ac4`. `date_picker_surfaces`: `fr_dly_08_ac9` (day links).
- `default_type`: `fr_vlt_05_ac3_create_as_in_link_autocomplete`.
- `daily`: `fr_dly_02_ac2_the_first_keystroke_creates_one_file` (header; the template's `[[day]]` links, see question A).
- `inbox_actions`: `fr_inb_02_ac8_link_to`, and `fr_inb_02_ac6_append_to_writes_the_target…` depending on question A. `bug_qa50_fr_inb_02_bulk_link_to`.
- `media_add`: `fr_att_01_ac1` ×2, `ac2`, `ac3` ×2, `ac7`, `ac8`, `ac9`; its `imageObject` helper is the header.
- `mindmap_edit`: `fr_mmp_01_ac1` ×2, `ac2`, `ac3`, `ac5`, `ac7`.
- `mindmap_misc`: `fr_ux_03_ac15_keyboard_only_run`. `mindmap_mm2_misc`: `fr_ux_03_ac16_keyboard_only_run`.
- `mindmap_mm2_layout` and `mindmap_mm3_nav`: tests that switch the layout of an **old** map stay if "old text keeps its form" covers that (question B).
- Phone: `phone_edit_panels` `fr_edt_06_ac13`, `phone_edit_bar` `fr_edt_05_ac9`, `bug_193_…_phone`. `phone_edit_create` and `phone_edit_sync`: check new-file headers.

**`app/e2e`** (not run; need the same edits)
- `new_object_menu` `fr_syn_06_ac59`
- `ms3_editor` `fr_edt_06_ac4`
- `ms4_links` `fr_lnk_01_ac10`
- `ms4_daily` `FIRST_WRITE` and `TEMPLATE_BODY`
- `ms4_tags` `fr_tag_03_ac1`
- `ms5_capture` `fr_cap_04_ac1`
- `ms5_convert` and `bug_emptyconv_…` `TASK_AC1`
- `ms6_trash_media` `fr_att_01_ac1`, `ac2`, `ac3`

**`app/test`**
- `bug_l6_fr_dly_02_created_at_first_write`, if the header moves into `@tegg/doc`'s draft.
- `mindmap_property` and `mindmap_mm2_property`, if they wrap or insert maps.
- `android_phone` and `android_edit` compare exact hidden-command and IPC lists: `vault.convertMarkdown` must be added to the phone's hidden list, and the three new IPC commands to the Android lists.

**`crates`**
- `tegg-core/tests/ac_media.rs`: the `media_object` tests and the shared table `tests/fixtures/media/objects.json`, which `packages/doc/test/media.ac.test.ts` also uses. Also check `ac_media_obsidian.rs`.
- `tegg-import/tests/ac_import_content.rs`: `fr_imp_14_ac2`, `ac3`, `ac4`, `ac6`, `ac7`, `ac8`; `fr_imp_15_ac6`, `ac8`; `fr_imp_17_ac2`.
- `ac_import_links.rs`: `fr_imp_10_ac1`, `ac2`, `ac3`, `ac6`, `ac8`, `ac9`, `ac12`; `fr_imp_11_ac3`, `ac4`, `ac5`, `ac6`.
- `ac_import_existing.rs`: `fr_imp_03_ac7`, `fr_imp_11_ac7`, `fr_imp_14_ac9`.
- `ac_import_engine.rs` (c02 bytes) and `ac_import_decisions.rs` (c12 and c24 bytes).
- All files in `tests/fixtures/import/capacities-expected/` (needs a `Fixture-Change` trailer).
