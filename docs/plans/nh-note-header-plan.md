# Plan: slice NH, the note header (tags under the title, dates in `⋯`, optional Aliases and Source) and phone fixes

Status: **decided**. The owner accepted §5 on 2026-12-13 ("Accept all"): AP-2620…AP-2627 are D-3300…D-3307 (BRD v1.480).

The owner asked for this on 2026-12-13, with a phone screenshot and links to the design boards. It runs beside slice SM (`claude/sm2-write-standard-markdown`).

Boards (artifact `Tegg – Edit note page`, read 2026-12-13):
- Phone: `MobileGraph`, section 1 (V1…V5) and section 1a "Properties in detail" (P1…P3).
- Mac: `Main`, `MainDark`, `MainProperties`, `MainNoTags`.
- The links carry artboard ids that don't name their board. The boards above were matched by content: they are the ones that draw the requested changes.
- The copies in `design/edit-note-page/` are older and are refreshed with the ACs.

Numbering, clear of slice SM's (D-3215, v1.459): points **AP-2620…**, decisions **D-3300…**, BRD from **v1.480**.

## 1. What changes for the user

| # | Where | Today | After |
|---|---|---|---|
| 1 | Phone | Checklist rows are 52 px apart, bulleted rows about 27 px | Checklist rows are as close as bulleted rows |
| 2 | Phone | The Properties tab lists Type, the type's attributes, Tags, Aliases, Source, Review, Created, Modified. Only attributes with a chosen icon have one | Board V2: an icon on every row; no Tags, Created or Modified rows; Select and date values open a sheet (P3) |
| 3 | Phone | `Saved` is a 16 px check beside the title | Board V1…V5: a 20 px check at the right end of the line above the title. On the other four tabs that line is the type icon, the small title and the check |
| 4 | Both | Created and Modified are rows in the properties | Two read-only lines at the end of the `⋯` menu. On the Mac it is the `⋯` beside the type chip |
| 5 | Both | Tags are a row in the properties | Tag chips under the title, with `+`. With no tags: one `Add tags` chip (Mac), `Add tag` (phone) |
| 6 | Both | Aliases and Source are on every type and can only be hidden | Each can be removed from a type and added back, like any other property. Existing vaults keep both until the user removes them |

Not part of this slice, although the boards draw it: the Mac toolbar's new order (`Saved` on the right), and `Find in note` and `Copy link` in the phone's `⋯` menu.

## 2. How it is built

### NH-1: phone fixes (items 1…3)
- The phone's Tags, Created and Modified rows stay in NH-1. They leave with NH-2, which gives them their new place, so no build is without them.
- **Cause of item 1.** `app/ui/src/phone/phone.css:996` gives each checklist row `min-height: 52px` and `padding-top: 14px`, so that the 48 × 48 px hit areas FR-UX-04 AC-11 requires never overlap. Rows at text spacing can't hold a 48 px tall area each, so the criterion has to change (AP-2620).
- The fix starts with a failing regression test, `bug_<issue>_fr_ux_04_…`.
- Items 2 and 3 change `AttributePanel` (`variant="tab"`), `NotePage`'s phone branch and `phone.css`.

### NH-2: tags and dates (items 4, 5)
- A `NoteTags` row under the title on both platforms, reusing `TagsControl` and the note's one save path: one `note_write`, only the `tags:` entry and `modified` change.
- `panelRows` stops returning `tags`, `created` and `modified`. Both `⋯` menus get a read-only footer with the two dates.
- No file format change. Cards, table columns, queries, sorting, embeds and previews keep all three.

### NH-3: optional Aliases and Source (item 6)
- A new key in the type file, `removed: [aliases, source]` (AR-07). **Without the key both properties are there**, so existing vaults look the same and nothing is written to them on upgrade.
- Type settings get `Remove` on Aliases and Source and a way to add them back.
- Trap: `tegg_schema::builtin()` reads the new-vault files (`tests/fixtures/vaults/new-empty/`) as the fallback for a missing type file. If those files get `removed:`, an existing vault without, say, `page.yml` would lose both rows. The fallback must ignore the key, and an AC must cover it.
- The switcher and link completion keep reading `aliases:` from every note, whatever its type says.

Order: NH-1, NH-2, NH-3, each with its own ACs, red tests and review.

## 3. Requirements and decisions touched

| ID | Change |
|---|---|
| FR-TYP-08 | Aliases and Source stop being on all types; Tags, Created and Modified move out of the panel |
| FR-TYP-17, D-316 | Tags, Created and Modified leave the `Hidden properties` list (AP-2624) |
| FR-EDT-07 AC-1 and the criteria after it | The panel's rows |
| FR-EDT-07 AC-27, AC-29, AC-30; D-3053, D-3054, D-3064 | The phone's tab no longer equals the Mac's panel row for row (icons); the Note tab also shows tags |
| FR-UX-04 AC-11, AC-21; D-2418 | Checklist hit area; the title line and Save state on the tabs |
| FR-STO-06, D-90, D-99 | The new-vault type files, if AP-2626 is accepted |

Existing AC tests change, each needing `AC-Test-Change: …; approved-by: owner`. Known so far: `panel`, `attribute_panel`, `attribute_values`, `hidden_properties`, `types_followup`, `type_settings_oc`, `daily_context`, `ms3_types`, `ms4_tags`, `phone_tabs`, `phone_tabs_properties`, `phone_edit_bar`. The exact list comes with the red tests.

## 4. Overlap with slice SM

SM's branch so far changes `packages/doc`, the jobs and `tegg-core`'s convert code, not the note page, the panel or `phone.css`. Shared files are the BRD, `CLAUDE.md`, the coverage table and `app/ui/test/fake-core.ts`. Whichever branch merges second takes main first. Gates run one at a time on the machine (D-1330), and real-app and emulator runs are agreed between the sessions.

## 5. Points for the owner (accepted as proposed: D-3300…D-3307)

| # | Question | Proposal | Alternative |
|---|---|---|---|
| AP-2620 | Checklist rows on the phone: how big is the tap area? | Rows as close as bulleted rows. The box's tap area is 48 px wide and as tall as its row, so a tap never ticks the neighbour. Amends FR-UX-04 AC-11 for checklists only | Rows 40 px apart, with 48 × 40 areas |
| AP-2621 | Property icons on the phone when none is chosen | The icon of the property's kind (calendar for a date, and so on), on the phone only: the Mac boards draw no icons | Also on the Mac |
| AP-2622 | How a property is edited on the phone | As P3: Select, Multi-select, relation and date open a sheet; text, number, URL and e-mail are still edited in the row | Everything in a sheet |
| AP-2623 | Which notes get the tags row | Every object with a file, Daily Notes, Images and PDFs included, and a new unsaved object. A read-only note shows its tags without `+`, and nothing when it has none. Tags written in the text stay in the text, as now | Not on Daily Notes |
| AP-2624 | A type that hides Tags, Created or Modified today | The setting stops applying to those three: they leave the `Hidden properties` list. The keys stay in the type file and are ignored | A hidden Tags still hides the row under the title |
| AP-2625 | What `Remove` does to values already in notes | As for any property (D-807): it shows how many notes have a value, backs up, then removes the values | Remove it from the type only; values stay under `Other properties` |
| AP-2626 | Where Aliases and Source start out absent | In types created after this version, and in every type of a new vault, **except Source on Task**, because `Turn into object` writes the note a task came from there | Only in types the user creates; a new vault's own types keep both |
| AP-2627 | A note with a value its type doesn't have (an import, a note from another app) | Shown read-only under `Other properties`, like any unknown key; never removed | Shown as a normal, editable row when there is a value |
