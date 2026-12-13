# Acceptance Criteria: The note header (slice NH)

See [README](README.md) for conventions. Plan `docs/plans/nh-note-header-plan.md`; owner decisions D-3300…D-3307 (2026-12-13, BRD v1.480); boards `MobileGraph` (sections 1 and 1a) and `Main`, `MainDark`, `MainProperties`, `MainNoTags`. Three parts, built in this order:
- **NH-1, phone fixes** (this file's part one): checklist spacing, the Properties tab's look and sheets, the title line with `Save state`;
- **NH-2**, tags under the title and the dates in `⋯`, on the Mac and the phone (criteria to be written);
- **NH-3**, optional Aliases and Source (criteria to be written).

**Status, part one:** written from the accepted plan, 2026-12-13.

# Part one: phone fixes (NH-1)

**Scope.** FR-UX-04 (checklist rows, the title line), FR-EDT-07 (the Properties tab). Phone layout only: the Mac is unchanged by every criterion here.

**Not in NH-1.** The rows `Tags`, `Created` and `Modified` stay on the Properties tab until NH-2 moves them. `Find in note` and `Copy link` in `⋯` (board P1) are not in this slice.

**Risk.** T1: a property value written twice, or with other bytes, because its editor is now a sheet (FR-EDT-07 AC-32). T2: a tap that ticks the neighbouring checklist item (FR-UX-04 AC-24). The rest is T3.

**Layers, clock, fixtures:** L5p as [android-note-tabs.md](android-note-tabs.md) (412 × 915 and 360 × 800, WebKit and Chromium, touch). No new committed fixture: checklists are written at runtime into the test's copy.

## Reference table

### RA36. The title line and the property rows on the phone

| Part | Rules |
| --- | --- |
| Note tab, title line | One line above the `h1`: the type chip at the left, `Save state` at the right end. The `h1` follows below it, alone on its line |
| Other tabs, title line | One line at the top of the page: the type's icon (`aria-hidden`), the note's title as the `h1` in the body text's size, `Save state` at the right end |
| `Save state` | `Saved` is a check icon 20 px wide, `Saving…` a dot, both with their text visually hidden; the other states as visible text (editor.md R9) |
| Property row | Full width of the page, ≥ 48 px high, a hairline below it; left to right: the property's icon, its label, its value |
| Icon | The attribute's own `icon:` when it has a known one, else the icon of its kind (D-3301): Text `type`, Long text `align-left`, Number `hash`, Checkbox `square-check`, Date, Date-time and Date range `calendar`, Select `circle-dot`, Multi-select `list-checks`, URL `link`, E-mail `mail`, Relation `link-2`, any other kind `circle`. `Type` `shapes`, `Tags` `tag`, `Aliases` `at-sign`, `Source` `book-open`, `Review` `circle-check`, `Created` and `Modified` `clock`. Always `aria-hidden` |
| Value | Type, a select option, a tag and a link are chips; dates and text are plain text; an empty value reads `Empty` |

---

### FR-UX-04 (adds to AC-1…AC-23)

- **AC-24** **Checklist rows are as close as bulleted rows (D-3300; T2).** In a note whose body has a checklist of four one-line items, a checklist with an item that wraps to two lines, an item with a nested checklist, and a bulleted list of four one-line items:
  - the distance between the tops of two neighbouring one-line checklist items equals that of two neighbouring bulleted items (± 2 px), in the editor and in the read view;
  - each box is vertically centred on its item's first text line (± 2 px), also on the item that wraps;
  - each box's hit area is at least 48 px wide and as tall as its item's first line; no point of it lies in another item's row: a tap at the vertical centre of each box, and one 2 px inside the top and the bottom edge of its first line, toggles that item and no other;
  - a toggle is one write that changes only that item's `[ ]` or `[x]` (and `modified`).

  *(L5p)* Test: `fr_ux_04_ac24_checklist_rows_as_close_as_bullets`
- **AC-25** **The title line (RA36; boards V1…V5).** On Sněžka z Pece (`cards` fixture), at both sizes and in both themes:
  - on Note, the type chip and `Save state` share one line (their vertical centres within 4 px), `Save state`'s right edge is the content's right edge (± 2 px), and the `h1` starts below both;
  - on Properties, Outline, Links and Graph, the first line holds the type's icon, the `h1` and `Save state` in that order, their vertical centres within 4 px, `Save state` at the right end; the `h1`'s font is smaller than on Note;
  - `Saved` is drawn by a check icon 20 × 20 px (± 1 px) in a muted colour, with no visible text; its accessible text is `Saved`;
  - there is exactly one `h1` in the accessibility tree on every tab, with the note's title as its name;
  - a title of 120 characters at 360 × 800 wraps inside the page on every tab, and `Save state` stays fully visible.

  *(L5p)* Test: `fr_ux_04_ac25_title_line_with_save_state`

### FR-EDT-07 (adds to AC-1…AC-30)

- **AC-31** **Every property row has an icon (RA36; D-3301; board V2).** On Sněžka z Pece's Properties tab:
  - every row but `Other properties` starts with exactly one icon, `aria-hidden`, all at the same left edge (± 1 px), and all labels start at one left edge (± 1 px);
  - attributes with a known `icon:` keep it (`circle-dot`, `map-pin`, `backpack`, `calendar`, `link`); `Náročnost`, `Průvodce` and `Poznámka`, which have none, show their kind's icon from RA36; `Type` shows `shapes` before its label and the type's own `map` icon in its value chip;
  - each row's hairline spans the full width of the page (± 1 px), and each row is at least 48 px high;
  - a row's accessible name is its label;
  - the Mac's attribute panel for the same note shows no icon on `Náročnost`, `Průvodce` and `Poznámka` (unchanged).

  *(L5p; L1 for the kind → icon table, where every name exists in the Lucide set)* Test: `fr_edt_07_ac31_every_property_row_has_an_icon`
- **AC-32** **Choices open as a sheet (D-3302; board P3; T1).** On Porada and Rozpočet (`types` fixture) and Sněžka z Pece:
  - a tap on the value of a Select, a Multi-select's `Add`, a relation's `Add` or a Date opens a modal `dialog` at the bottom of the screen: its bottom and both sides are the window's (± 1 px), the app behind it is `inert` under a scrim, and its name contains the property's name; a Date-time's and a Date range's date buttons do the same;
  - a Select's sheet lists its options in order, each ≥ 48 px high with its colour dot, the current one marked with a check and `aria-selected="true"`, then `Clear` (none on a Task's Status);
  - a choice closes the sheet, shows the new value in the row and is exactly one `note_write`, whose bytes are those the Mac's panel writes for the same choice;
  - the scrim, `Close` and system Back close the sheet, write nothing, keep the Properties tab and give the focus back to the control that opened it;
  - with more options than fit, the sheet scrolls inside itself and stays below the app bar;
  - text, long text, number, URL and e-mail values are still edited in their row, with no dialog.

  *(L5p)* Test: `fr_edt_07_ac32_choices_open_as_a_sheet`

## Existing criteria part one changes

| Criterion | Change |
| --- | --- |
| android-edit.md FR-UX-04 AC-11 | Its last sentence holds for task checkboxes; a checklist box follows AC-24 (D-3300) |
| android-phone.md FR-UX-04 AC-5 | Checklist boxes are excepted: AC-24 |
| android-note-tabs.md RA32, FR-UX-04 AC-21 | `Save state` stands at the right end of the title line, on Note above the `h1` (AC-25) |
| android-note-tabs.md FR-EDT-07 AC-27 | The icons follow AC-31; labels, values and order are still the Mac panel's |
| android-note-tabs.md FR-UX-05 AC-38 (test) | The date picker opened from a property row is named after the property, not `Pick date` (AC-32, contract §1.4) |
| android-note-tabs.md FR-EDT-07 AC-28 | "over the tab" is a sheet (AC-32) |
