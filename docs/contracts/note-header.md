# Contract: the note header (slice NH)

Criteria: [note-header.md](../acceptance/note-header.md). Plan: `docs/plans/nh-note-header-plan.md`. Decisions D-3300…D-3307. Tests are written against this file and the criteria only (D-61).

## 1. Part one: phone fixes (NH-1)

No command, file format or stored state changes. Everything below is drawn only with `html[data-layout="phone"]`.

### 1.1 Checklist rows (FR-UX-04 AC-24)

The DOM is unchanged: `li.checklist-item > .check[role="checkbox"]` beside `.li-content` in the editor, the read view's own checkbox there. Only `phone.css` changes: the 52 px minimum height and the 14 px top padding go, and the box's `::before` hit area is 48 px wide and as tall as the item's first line. The hit area is measured as android-phone.md FR-UX-04 AC-5 measures it (`elementFromPoint`).

### 1.2 The title line (RA36, AC-25)

On a note with tabs, each `section[data-note-panel]` holds one `[data-title-line]`:
- Note: `a.type-chip`, then the `status` `Save state`; the `h1` is outside it, after it;
- the other four: the type's `svg[data-type-icon]`, the `h1`, the `status` `Save state`.

The `status` keeps its name, class `save-state` and text; its `Saved` icon is an `svg` 20 × 20 px. Pages without tabs (a draft, a virtual day) keep the status in the app bar.

### 1.3 Property rows (RA36, FR-EDT-07 AC-31)

In `ul.phone-properties`, each `li[data-row]` but `data-row="other"` has three children in this order: `[data-row-icon]` (holding one `svg` with `data-icon="<name>"`, `aria-hidden`), `[data-row-label]`, `[data-row-value]`. `data-icon` is the attribute's `icon:` as written when it resolves, else the kind's name of RA36.

`app/ui/src/phone/propIcons.ts` exports `KIND_ICONS: Record<string, string>` (attribute type → Lucide name), `ROW_ICONS: Record<string, string>` (`type`, `tags`, `aliases`, `source`, `review`, `created`, `modified`) and `OTHER_KIND_ICON = 'circle'`. Every name is in `packages/schema/data/lucide-0.460.0.json`.

### 1.4 Choice sheets (AC-32)

Select, Multi-select, relation and date choices opened from the Properties tab are drawn by `phone/Sheet.tsx` or with its geometry and behaviour: `[role="dialog"][aria-modal="true"]` at the window's bottom over `.phone-scrim`, the rest of the app `inert`, one layer on the Back stack (android-phone.md RA12).

| Choice | Dialog name | Inside |
| --- | --- | --- |
| Select, Multi-select | the property's name | the `listbox` `<Name> options` with its `option`s as before (`Clear` last). The current option has `aria-selected="true"` and a check icon |
| Relation | `Choose <Name>` (unchanged) | the search field, results and `Create` row, unchanged |
| Date, the date buttons of a Date-time and a Date range | `<Name>` | the one date picker, unchanged |

The controls that open them, their names and `data-command`s are unchanged. The commit path is the attribute panel's `onCommit`, unchanged.

## 2. Part two: tags under the title, dates in `⋯` (NH-2)

No command, file format or stored state changes.

### 2.1 The tags row (RA37, FR-TYP-08 AC-16, AC-17, AC-20)

`[role="group"][aria-label="Tags"][data-note-tags]`, a sibling after the title's row in `.note-column` (phone: in `section[data-note-panel="note"]`). Inside, in order: one `[data-tag-chip]` per tag, holding the `link` `#<name>` and the `button` `Remove tag <name>`; then the `button` `Add tag` (`Add tags` on the Mac without tags). While adding: the `combobox` `Tag` field and the `listbox` `Tag suggestions`, with their names of today. At most one `group` `Tags` on a page.

Commits go through the note page's `commit`, the attribute panel's path. On the phone `+` has `data-command="phone.prop:tags"`, the other controls `phone.prop:tags:<n>` in document order.

### 2.2 The row model (AC-18)

`panelRows(doc, type)` returns no row, hidden row or other entry with the key `tags`, `created` or `modified`. `UNIVERSAL_KEYS` is `['aliases', 'source', 'review']`. The phone's `ROW_ICONS` (§1.3) is unchanged.

### 2.3 The dates (AC-19)

The last entry of the menu is `[data-note-dates]`, after a separator, with one `[data-note-date="created"]` and one `[data-note-date="modified"]`, each holding the label and `[data-note-date-value]`. The menu's `aria-describedby` names it. `app/ui/src/types/noteDates.ts` exports `noteDateText(raw: unknown, now: number): string | null` (null: no line). New catalog text `date.todayAt`: `Today, {time}`.

### 2.4 Hidden properties (FR-TYP-17 AC-5)

Type settings list `aliases`, `source`, `review` after the attributes. A write keeps every key of `hidden:` it doesn't show.
