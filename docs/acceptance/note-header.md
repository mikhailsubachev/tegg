# Acceptance Criteria: The note header (slice NH)

See [README](README.md) for conventions. Plan `docs/plans/nh-note-header-plan.md`; owner decisions D-3300…D-3310 (BRD v1.480, v1.481); boards `MobileGraph` (sections 1 and 1a) and `Main`, `MainDark`, `MainProperties`, `MainNoTags`. Three parts, built in this order:
- **NH-1, phone fixes** (this file's part one): checklist spacing, the Properties tab's look and sheets, the title line with `Save state`;
- **NH-2**, tags under the title and the dates in `⋯`, on the Mac and the phone (part two);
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

# Part two: tags under the title, dates in `⋯` (NH-2)

**Scope.** FR-TYP-08 (Tags, Created, Modified), FR-TYP-17 (hiding), FR-UX-04 (the row on the phone). The Mac and the phone, editor and read view.

**Not in part two.** Cards, table columns, queries, sorting, embeds, previews and the tag page keep tags and both dates as they are. Files don't change form. Aliases and Source stay as they are until NH-3.

**Risk.** T1: a tag edit that loses or rewrites other frontmatter, or writes by opening. T2: a tap that removes a tag instead of opening it. The rest is T3.

**Layers, clock, fixtures:** L1; L5 (WebKit, 1440 × 900) and L5p as part one. Fixtures `types/`, `cards/`, `daily/`, `tags/`; other notes are written at runtime into the test's copy.

## Reference table

### RA37. The tags row and the dates

| Part | Rules |
| --- | --- |
| Where | A `group` named `Tags` directly below the title, above everything else on the page: a new object's `Not saved yet…` line, an image or PDF, the properties, the body. On the phone on the Note tab only |
| Shown for | Every object with a file (Daily Note, Image and PDF included) and a new unsaved object (D-3303). Not for a day without a file (D-3310), not while the Markdown source is shown |
| Chip | `#<display name>` in the tag's colour (D-709, D-3309); a `link` that opens `tag/<key>`; `Remove tag <name>` (`×`) inside it |
| `×` | Phone: always drawn. Mac: drawn while the pointer is on the chip or the focus is in it; always in the accessibility tree |
| Add | `+`, the button `Add tag`, after the last chip. Without tags it is one chip with visible text: `Add tags` on the Mac, `Add tag` on the phone, which is also its name. It opens today's field with suggestions (types.md FR-TYP-08 AC-8) |
| Read-only note | The chips without `×` and without `+`; no row when the note has no tags. Read-only: a file the editor can't open, a note in `.trash/`, one whose merge, deletion or move waits for an answer |
| Dates | At the end of the `⋯` menu, after a separator: a line `Created` and a line `Modified`, label and value, not items (no focus, no action). Mac: the `More` menu beside the type chip. Phone: `More actions` |
| Date value | `Today, <time>` for a moment on the current day in the app's zone, else the date and time, both by the Date & time setting; a value that isn't a date-time as written. A missing date has no line; with neither, no separator either |

---

### FR-TYP-08 (adds to AC-1…AC-15)

- **AC-16** **The tags row (RA37; D-3303, D-3309, D-3310).** On the Mac and on the phone:
  - Porada (`tags: [finance, q4]`) shows the `group` `Tags` with `#finance`, `#q4` and `Add tag`, in this order, below the title and above the properties (phone: above the body), left-aligned with the title (± 2 px); Obyčejná stránka (no `tags`) shows one button, `Add tags` (phone `Add tag`);
  - the written Daily Note 2026-10-07, an Image, a PDF and a new unsaved object (`new/page`) show the row; a day without a file shows none, and after the first typed text and its save it does;
  - a note in `.trash/` with tags shows the chips without `×` and `+`; one without tags, and Neplatná hlavička, whose frontmatter can't be read, show no `group` `Tags`;
  - with `Show Markdown source` on, the row isn't shown;
  - an inline `#tag` in the body isn't added to the row and stays in the text (D-229);
  - activating a chip opens its tag's page; opening notes, and a chip's page and back, writes nothing.

  *(L5; L5p)* Test: `fr_typ_08_ac16_tags_row_under_the_title`
- **AC-17** **Editing tags there (T1).** On the Mac and on the phone, each action is one `note_write` through the note's save path, with the note's version as base, changing only the `tags` entry and `modified`, with the bytes AC-8 of types.md names:
  - adding `rozpočet` to Porada by typing, adding an existing tag by choosing its suggestion, and `Create tag "<text>"`; a tag already there (other case, NFD) writes nothing; `#` typed first is dropped;
  - adding to a note without `tags` writes a block list; removing the last tag removes the key and shows the `Add tags` chip;
  - removing: `×` by click and by tap; on the Mac also ⌫ on the focused chip; the focus then goes to the next chip, else `Add tag`, never to the page's start;
  - Esc (phone: Back) closes the field, writes nothing and gives the focus back to `Add tag`;
  - on a new unsaved object a tag is kept like any other property set before the first save, and is in the file that save creates;
  - a tag edit and a body edit within 1 s are one write; a conflicting change on disk is never overwritten (NFR-REL-02).

  *(L5; L5p; L1 for the bytes)* Test: `fr_typ_08_ac17_editing_tags_under_the_title`
- **AC-18** **No Tags, Created or Modified rows (amends FR-EDT-07 AC-1, AC-27 and read-view AC-1).** The Mac's `Properties`, the phone's Properties tab and the read view's `Properties` have no row with the key `tags`, `created` or `modified`, and don't count or list them under `Other properties`. Jen systémové (read view) has no `Properties` region. All other rows keep their order. *(L1 for the row model; L5; L5p)* Test: `fr_typ_08_ac18_no_rows_for_tags_and_dates`
- **AC-19** **The dates in `⋯` (RA37; boards `Main`, P1).** With the clock at 2026-10-20 09:30, Europe/Prague:
  - on Obyčejná stránka the menu ends with a separator, `Created` `Sep 10, 2026, 8:00 AM` and `Modified` with its value (region en-US), and after a saved edit `Modified` reads `Today, 9:30 AM` without reopening the note;
  - the two lines aren't menu items: ↑ and ↓ skip them, a click on them does nothing and keeps the menu open; they are the menu's description for VoiceOver and TalkBack;
  - a note without `created` shows only `Modified`; a new unsaved object and a day without a file show no dates and no separator for them; `created: včera` is shown as `včera`;
  - the Date & time setting and the zone apply; `Today` follows the app's zone, not UTC;
  - a read-only note shows them too; opening the menu writes nothing.

  *(L5; L5p; L1 for the value)* Test: `fr_typ_08_ac19_dates_in_the_more_menu`
- **AC-20** **Keyboard on the Mac.** Tab from the title goes to the first control of the tags row (a chip, else `Add tags`), then through the chips and `Add tag` to the properties; ⇧Tab goes back the same way; ⏎ and ↓ in the title still go to the body. ⏎ on a chip opens its page. Every control shows its focus ring. *(L5)* Test: `fr_typ_08_ac20_tags_row_keyboard`

### FR-TYP-17 (adds to AC-1…AC-4)

- **AC-5** **Hiding doesn't apply to the three (D-3304).** `Hidden properties` lists the attributes, then `Aliases`, `Source`, `Review`. With Page's file holding `hidden: [created, tags, místo]`: the tags row and both dates are shown; opening the note and the settings writes nothing; ticking `Source` writes `hidden: [created, tags, místo, source]`, unticking it restores the bytes. *(L5; L1)* Test: `fr_typ_17_ac5_hiding_skips_tags_and_dates`

### FR-UX-04 (adds to AC-1…AC-25)

- **AC-26** **The tags row under a finger (D-3308; board P2; T2).** On the Note tab, for a note with eight tags, one of them 40 characters long, at 412 × 915 and 360 × 800, in both themes:
  - the chips wrap onto further lines inside the page, nothing scrolls sideways, and a long name ends with an ellipsis before its `×`;
  - each tag and each `×` has a hit area at least 40 px tall and 32 px wide, `+` one of 48 × 40, and no two overlap: a tap at the centre of each `×` removes that tag and no other, a tap at the centre of each tag opens its page;
  - the field opened by `+` is at least 16 px text, stays above the keyboard with its suggestions, each suggestion ≥ 48 px high; Back closes it first.

  *(L5p)* Test: `fr_ux_04_ac26_tags_row_on_the_phone`

## Existing criteria part two changes

| Criterion | Change |
| --- | --- |
| types.md FR-EDT-07 AC-1, AC-12, AC-20, AC-21; read-view.md FR-TYP-08 AC-1, AC-3, AC-4 | No `Tags`, `Created`, `Modified` rows (AC-18) |
| types.md FR-TYP-08 AC-12 | Created and Modified are read in `⋯` (AC-19) |
| tags.md FR-TAG-02 AC-4; types.md FR-TYP-08 AC-8 | The `Tags` row is the row under the title (AC-16, AC-17) |
| types.md FR-TYP-17 AC-1, AC-2 | The list and the example no longer hold `Tags`, `Created`, `Modified` (AC-5) |
| types.md FR-EDT-07 AC-10 (Tab from the title) | Tab goes to the tags row first (AC-20) |
| tags.md FR-TAG-05 AC-6, FR-TAG-06 AC-1 | "attribute panel Tags chips" are the row's chips |
| android-note-tabs.md FR-EDT-07 AC-27, AC-29, AC-30, FR-INB-02 AC-19, NFR-OTH-02 AC-36; android-edit.md FR-EDT-07 AC-24, AC-25 | The same rows leave the Properties tab; tags are edited on the Note tab |
| android-phone.md FR-UX-04 AC-5 | The tags row follows AC-26 |
| note-header.md RA36, FR-EDT-07 AC-31 | The icons of `Tags`, `Created`, `Modified` are unused |
