# Contract: the note header (slice NH)

Criteria: [note-header.md](../acceptance/note-header.md). Plan: `docs/archive/plans/nh-note-header-plan.md`. Decisions D-3300…D-3316. Tests are written against this file and the criteria only (D-61).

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

## 3. Part three: optional Aliases and Source (NH-3)

### 3.1 The type file (RA38, AR-07 AC-14)

`K` is `aliases` or `source`. For one type, `K` is:

| State | When | Definition |
| --- | --- | --- |
| item | `attributes` has an item with the key `K` | the item |
| implicit | no item, `removed` doesn't name `K` | Aliases: `{ key: aliases, name: Aliases, type: text, multiple: true }`; Source: `{ key: source, name: Source, type: text }`; after all items, Aliases first |
| absent | no item, `removed` names `K` | none |

`type: text` with `multiple: true` is allowed for `aliases` only: a list of names. `removed` comes after `hidden` in the canonical order. `CURRENT_VERSION` stays 1.

`builtin(key)` and `tests/fixtures/vaults/new-empty/` don't change: they are what a missing file stands for, and what a write that creates it starts from, so neither has a `removed` line. A new vault's files are another set, `new_vault_file(key)`, byte-equal to `tests/fixtures/vaults/new-vault/.tegg/types/<key>.yml`.

A `removed` value that isn't a list of strings is replaced by the list when a removal writes the line.

### 3.2 `tegg-schema`

- `TypeFile.removed: Vec<String>`: the entries as read; a value that isn't a list of strings gives an empty list.
- `pub const OPTIONAL_KEYS: [&str; 2] = ["aliases", "source"]`.
- `pub fn optional_state(def: &TypeFile, key: &str) -> OptionalState`, `enum OptionalState { Item, Implicit, Absent }`.
- `pub fn new_vault_file(key: &str) -> Option<&'static str>` for the system types.
- `pub fn effective_attributes(def: &TypeFile) -> Vec<AttrDef>`: the items, then the implicit ones.
- `TypeOp::AddAttribute` with a `K`: allowed only when absent, else `AttrKeyTaken`; any kind for `source`, for `aliases` the kind is always the one of §3.1. It takes `K` out of `removed`.
- `TypeOp::RemoveAttribute(K)`: allowed on every type, system types included; §3.1's `removed` plus what it does today for `preview`, `hidden`, `columns` and `card`. On an absent one: no change.
- `TypeOp::UpdateAttribute`, `SetAttributeIcon`, `MoveAttribute` on an implicit `K` write its item first, then apply the change, in one patch. `MoveAttribute`'s `to` is an index into `effective_attributes`; a move that would leave the other implicit one before an item writes that one's item too. A move to the place it already has writes nothing.
- `check_attr_key` refuses the other reserved keys as today.
- `new_type_file`, `new_type_file_in`: `removed: [aliases, source]`.

`@tegg/schema` exports the same three names in camelCase (`OPTIONAL_KEYS`, `optionalState` giving `'item' | 'implicit' | 'absent'`, `effectiveAttributes`), and its key check follows the same rule.

### 3.3 Commands

`TypeDto` gains `removed: string[]`. `TypeDto.attributes` is `effective_attributes`, so a type's lists, rows, columns, card and the job see both as ordinary attributes; `builtIn` is false for them. No command is new: `type_patch` and `value_remove_start` take them. `value_remove_start` writes the note lines, then the type file as `RemoveAttribute`; for an absent one it answers `UnknownProperty`.

### 3.4 The panel and the lists

`UNIVERSAL_KEYS` in `panel.ts` becomes `['review']`; the rows of Aliases and Source come from the attributes. `data-row="aliases"`, `data-row="source"` and their controls stay: Aliases the control it has today, Source as a Text attribute unless its kind says otherwise. An absent one's value goes to `Other properties`. `UNIVERSAL_COLUMNS`, the card's built-ins and the query keys lose `aliases` and `source` for a type where they are absent. Where they are offered, they come among the type's properties, in `effective_attributes` order, not among the built-ins. Queries over several types or all types don't offer them, even when every type has them (D-3313); a saved query that already uses one keeps working and shows it as today, also when one of its types is without the property (that type's notes match by what their files hold). The exported `CARD_BUILT_INS` and `UNIVERSAL_COLUMNS` no longer hold the two.

### 3.5 Files of a new vault

`new-vault/` is `new-empty/` with `removed: [aliases, source]` after `preview` in each type file, in `task.yml` `removed: [aliases]`. `Vault::create` writes it, and so does an import into a new vault. `new-starter/.tegg/types/*.yml` get `removed: [aliases, source]` after `preview`; Idea's `preview` loses `source` (D-3306). The import's new types leave out of `removed` each `K` an imported object of the type has a non-empty value for; an import still maps no own attribute to a reserved key.

### 3.6 `Turn into task` and `Turn into object` (D-3316, D-3598)

`Turn into object` never writes `source`. `Turn into task` writes it only when the new object's type isn't `Absent` for it. Nothing else of the conversion changes.

### 3.7 Jobs (D-3317, D-3318)

A type change's plan has no row for either key and its mapping ignores them; their lines stay. `Host::remove_property` takes `base: Option<&FileVersion>`: `None` is a system type whose file was missing at planning. It is created from `builtin(key)` with the change, and `Conflict` is answered when the file exists by then.
