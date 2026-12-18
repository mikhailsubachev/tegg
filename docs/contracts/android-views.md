# Contract: views on the phone, the sort sheet and link-chip Lists (slice AND-7)

Interfaces between the core, the shell and the UI for slice AND-7. ACs: `docs/acceptance/android-views.md`
(RA39, RA40). Decisions D-3380…D-3398. Amends `docs/contracts/android-phone.md` §4.3 and §9.5 where noted; everything
else there stands. The desktop is unchanged: it never reads `phoneViewSort` and keeps its own sort popover.

## 1. Storage (FR-STO-07; D-3381, D-3393, D-3394)

### 1.1 `ui_state` field (Rust, `app/src-tauri/src/dto.rs`)

```rust
/// Slice AND-7 (android-views §1.1, D-3381): the phone's sort per view tab, keyed `tab:<type key>/<name key>`
/// (NFC, lower case, as `tag_filter`); a list of levels. Machine-local, never in the vault; missing reads as empty.
#[serde(default, skip_serializing_if = "Option::is_none")]
#[ts(optional)]
pub phone_view_sort: Option<std::collections::BTreeMap<String, Vec<UsageSortDto>>>,
```

On `UiStateDto`, after `tag_filter`. TS: `phoneViewSort?: { [key in string]?: Array<UsageSortDto> }` (generated binding; same shape as `SortDto`).
`ui_state_get` / `ui_state_set` are unchanged; a write that doesn't name the field keeps it (the UI always sends the
whole state, as today). The desktop build reads and writes it through unchanged.

`All <plural>` keeps using `typeSort[<type key>]` (R206); no new field for it.

`tegg_app` re-exports `UiStateDto` and `UsageSortDto` (`pub use dto::{UiStateDto, UsageSortDto}`) so the Rust AC test
can serialize and parse `ui-state.json` (D-3399).

### 1.2 UI accessors (`app/ui/src/views/uiState.ts`)

```ts
export function phoneSortKey(typeKey: string, tabName: string): string;          // `tab:${nfc(typeKey)}/${nfc(tabName).toLowerCase()}`
export function phoneSortOf(key: string): SortDto[] | null;                      // null = no phone sort for the tab
export function setPhoneSort(key: string, levels: SortDto[] | null): void;       // null or [] removes the entry
```

`setPhoneSort` writes once (one `ui_state_set`) and only when the stored value changes. Callers pass `null` when the
levels equal the tab's saved sort (D-3393). Entries for tabs not on the page are never cleaned up (D-3394).

## 2. The sort in force (D-3383, D-3384, D-3394)

```ts
// app/ui/src/phone/phoneSort.ts
export function effectiveSort(saved: readonly SortDto[], phone: readonly SortDto[] | null, type: TypeDto | null | undefined): SortDto[];
export function samePhoneSort(a: readonly SortDto[], b: readonly SortDto[]): boolean;
```

`effectiveSort`: `phone` with every level whose `by` isn't Title, Created, Modified or an attribute of `type` dropped;
if `phone` is null or nothing is left, `saved`. `samePhoneSort`: same length, same `by` (NFC) and `order` at each index.

`ViewPanel` (a view tab) and `AllDisplay` (`All <plural>`) on the phone run the query with `effectiveSort(...)` in
place of the saved sort; the def written anywhere is never touched. Grouping and lane order come from the def as
before (D-3383, D-3398). Table header markers and `aria-sort` follow the sort in force (R188). Live re-runs
(`vault:changed`) use the same sort (FR-QRY-09).

## 3. The sort line (amends android-phone §4.3; D-3384, D-3390, D-3395)

```ts
// app/ui/src/phone/sortLine.ts
export function phoneSortLine(sort: readonly SortDto[], type: TypeDto | null | undefined): string;          // query pages, unchanged
export function phoneTypeSortLine(sort: readonly SortDto[], type: TypeDto | null | undefined): string;      // type pages
```

`phoneTypeSortLine`: `t('phone.sortLine', { column, order })` for the first level, then `' ' + t('sort.more', { count })`
when there are more; no `phone.viewOnly`. With no levels: the default `Modified: Newest first`.

On `type/<key>` the line is `<button type="button" class="phone-sort-line" aria-haspopup="dialog" aria-expanded
data-command="phone.sortView">`, min 48 × 48 px hit area, only while the selected tab shows results (D-3395). Query
pages keep `<p class="phone-sort-line">` with `phoneSortLine` (D-3389); query blocks have no line.

## 4. The sort sheet (RA39; D-3387…D-3398)

```ts
// app/ui/src/phone/PhoneSortSheet.tsx
export function PhoneSortSheet(props: {
  type: TypeDto;
  levels: SortDto[];                 // the sort in force
  saved: SortDto[];                  // the tab's saved sort (All <plural>: [{ by: 'modified', order: 'desc' }])
  opener: HTMLElement;               // the sort line; focus returns to it
  onChange(levels: SortDto[] | null): void;   // null = Clear, or levels equal to `saved`
  onClose(): void;
}): JSX.Element;
```

- Built on `phone/Sheet.tsx`: title `sort.dialog` (`Sort`), `aria-description` `phone.sortScope`. Close: `phone.close`,
  scrim, Esc, system Back (android-phone §8.4).
- The level editor is `queries/SortLevels.tsx` (`export function SortLevels(props: { sort, type, onChange, onClear?,
  phone?: boolean })`), a phone editor built on `SortPopover`'s helpers in `queries/sort.ts` (`levels`, `addLevel`,
  `removeLevel`, `moveLevel`, `sortChoices`, `orderLabels`); the desktop `SortPopover` is unchanged. Choosers open their
  `listbox` in place inside the sheet, named as their button; rows ≥ 48 px; the grip starts a touch drag at once (no
  long press) and a tap on it runs its move command (§5); the only level's `×` is `aria-disabled` (D-3391); no `Use the
  query's sort` item. Esc and system Back with a list open close only the list (a `phone/back.ts` layer). The sheet
  opens with the focus on level 1's property chooser and shows the scope note under the levels (board N3a).
- `SortLevels.tsx` also exports `sortSheetMoves: { count, run }`, set by the open sheet, which the registry reads for
  the move commands (§5).
- `onChange` is called once per add, remove, move, property or order change, and per `Clear` (D-3397). The view
  re-sorts within 300 ms.
- Strings: RA40's new keys `phone.sortScope`, `phone.sortRemove`, `phone.sortMoveUp`, `phone.sortMoveDown`,
  `phone.sortProperty`, `phone.sortOrder`, `cmd.phoneSortView`, in `app/ui/src/i18n/catalog.ts` (NFR-OTH-02).

## 5. Commands (FR-UX-03; RA40; D-3392)

Registered by the phone's registry (android-phone §10), Android only, no shortcut:

| Id | Title key | Listed when |
| --- | --- | --- |
| `phone.sortView` | `cmd.phoneSortView` | `type/<key>`, the selected tab shows results |
| `phone.sort.property:<n>`, `phone.sort.order:<n>` | — | the sheet is open, level n exists |
| `phone.sort.remove:<n>` | `phone.sortRemove` | the sheet is open, two or more levels |
| `phone.sort.moveUp:<n>` (n ≥ 2), `phone.sort.moveDown:1` | `phone.sortMoveUp` / `phone.sortMoveDown` | the sheet is open, two or more levels; each is level n's grip, whose tap runs it (AP-2726, D-3392) |
| `phone.sort.add` | `sort.add` | the sheet is open, an unused property exists |
| `phone.sort.clear` | `sort.clear` | the sheet is open |

None of them writes a vault file. The desktop's `sort.addLevel` and the write commands of R191, R199, R227 stay
unlisted on the phone.

## 6. Link-chip Lists (D-3380, D-3386…D-3388, D-3398)

The List keeps `queries/Grouped.tsx`'s and the flat List's `ResultChip` rows. `ResultChip` draws `ObjectChip`
(`queries/QueryBlock.tsx`), which the phone tag page uses too; `phoneRowTap(path, open)` gives a List `li` its tap. On the phone
(`html[data-layout="phone"]`), `phone/phone.css`:
- `.query-list li`: min-height 48 px, no full-width bar look (no row border, no row background); the whole `li` is the
  tap target (a tap outside the chip opens the same object; `ResultChip`'s `onOpen`).
- The chip keeps its desktop look (`.chip` sizing as android-phone §9.1 minus the 56 px row rule for Lists).
- Task chips keep box, due date and status; the box is `aria-disabled` with `phone.viewOnly` (D-3388).
- Grouped Lists keep their group headers and folding (D-3398).
- The tag page's rows (`tags/TagPage.tsx`, phone only): `li.tag-list-row[data-path]` with the object's `ObjectChip`
  (`rowPath`: no `data-path` on the chip), then its other tags' chips, wrapping; type groups keep their heading (D-3387).
- The phone hides `display.*` and `group.*` with the other write commands (`phoneHidden`, through its own list `PHONE_VIEW_HIDDEN`; `PHONE_HIDDEN_COMMANDS` stays as AND-2 and AND-3 fix it; D-3385).

## 7. Test hooks

L5p (`app/webkit/phone-helpers.ts`): the fake core already records `ui_state_set` calls and vault writes; no new hook.
LA: FR-STO-07 AC-27 reads `ui-state.json` from the app's private storage with `adb shell run-as`.
