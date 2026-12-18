# Contract: Note tabs on the phone (slice AND-6)

> §4 are amended by [android-menu.md](android-menu.md) (D-3120…D-3131, 2026-12-12).

**Status: accepted, 2026-12-11** (no contract points: every choice follows D-3040…D-3064). The red tests are written from the ACs and this contract only (D-61).

Public interfaces of slice AND-6, for the test author and the build. ACs: `docs/acceptance/android-note-tabs.md`
(approved; RA31…RA34, and the table "Existing criteria AND-6 changes"). Decisions: D-3040…D-3048 (plan
`docs/archive/plans/and-6-note-tabs-plan.md`), D-3049…D-3064 (the ACs' AP-2439…AP-2454), BRD v1.399. Board `MobileGraph` /
`MobileGraphDark` section 1.

Builds on [android-phone.md](android-phone.md) (AND-2: the frame, `isPhone()`, `PageHeading`, sheets, Back, the
registry, the L5p and LA harnesses), [android-edit.md](android-edit.md) (AND-3: the editor on the phone, the save path,
`AttributePanel variant="sheet"`, `Save state`), [android-graph.md](android-graph.md) (AND-5a: the canvas, touch, the
preview sheet, `useGraphQuery`) as changed by slice GP ([v1-graph.md](v1-graph.md) §20), [v1-outline.md](v1-outline.md)
(slice OL), [v1-related.md](v1-related.md) (slice REL), [ms4-links.md](ms4-links.md) (the Backlinks panel).

**What doesn't change.** The desktop: every item below is chosen by `isPhone()` or a prop the desktop doesn't pass.
No file format change, no new vault file, no new write path, no restore point. Switching tabs writes nothing to the
vault and nothing to `ui-state.json` (FR-STO-07 AC-22: no tab is stored). The shared graph layout (`graph/layout.ts`,
`graph/room.ts`) is reused unchanged: no criterion or test fixes node positions or ring shapes (they follow slice GL
when it lands).

## 1. Files

| Path | Owns |
| --- | --- |
| `app/ui/src/phone/noteTabs.ts` | **new**, pure (L1): §3 |
| `app/ui/src/phone/NoteTabs.tsx` | **new**: the `tablist` portalled into the app bar's title slot (§4.1) and the tab state store (§4.2) |
| `app/ui/src/phone/PropertiesTab.tsx` | **new**: the Properties page (§5.2) |
| `app/ui/src/phone/OutlineTab.tsx` | **new**: the Outline page (§5.3) |
| `app/ui/src/phone/LinksTab.tsx` | **new**: the Links page with its sub-tabs (§5.4); renders `BacklinksPanel` and `RelatedPanel` |
| `app/ui/src/phone/GraphTab.tsx` | **new**: the Graph page (§5.5); reuses `useGraphQuery`, `GraphCanvas`, `installGraphTouch`, `GraphSheet` |
| `app/ui/src/pages/NotePage.tsx` | on the phone with tabs: wraps its content in the Note `tabpanel`, moves the title to an in-page `h1`, `Save state` beside it, renders the other panels; drops `PhoneProperties` (§5.1) |
| `app/ui/src/phone/PhoneFrame.tsx` | the bottom bar loses `Graph` (`BarTab` = `'search' \| 'today' \| null`); `onGraph` removed (§6) |
| `app/ui/src/phone/routes.ts` | `PHONE_ROUTES` loses `graph`; `PHONE_NOT_OFFERED` gains `graph` (§7) |
| `app/ui/src/phone/commands.ts` | the commands of §8; `phone.graph` removed |
| `app/ui/src/phone/lastNote.ts` | **removed** with its tests' subject (D-3061); `App.tsx` no longer calls `android_last_note_*` |
| `app/ui/src/read/PropertiesStrip.tsx` | `PhonePropertiesView` (strip, `+N properties`, sheet) removed; the desktop strip unchanged |
| `app/ui/src/ipc/android.ts` | `index_related` leaves the excluded list (§9) |
| `app/src-tauri/src/commands.rs` (Android lists) | `index_related` joins `ANDROID`; `android_last_note_set`, `android_last_note_get` leave `ANDROID_ONLY` and the handler |
| `app/ui/src/i18n/catalog.ts` | the keys of §10 |
| `app/ui/src/phone/phone.css` | the tab bar, badge, tab pages, rows (tokens only; L0) |

## 2. Routes with tabs (RA31, D-3048, D-3059)

A route has tabs when `noteTabsFor(route, hasFile)` is true (§3.1). Tabs: `note/<path>` with a file (any type, media
objects, read-only notes, `_templates/…`, `.trash/…`) and `daily/<date>` with a file. No tabs: every other route,
`daily/<date>` without a file, `new/<type>` until its first write (then the route becomes `note/<path>` as AND-3 does
and the tabs appear, `Note` selected), `graph/<path>`, `tag/<key>`.

## 3. Pure functions (L1, `app/ui/src/phone/noteTabs.ts`)

### 3.1 `noteTabsFor(route: string, hasFile: boolean): boolean`
`true` iff `route` starts with `note/` or `daily/`, and `hasFile`. Every other route: `false` whatever `hasFile` is.

### 3.2 Tabs and their order
```ts
export type NoteTab = 'note' | 'properties' | 'outline' | 'links' | 'graph';
export const NOTE_TABS: readonly NoteTab[] = ['note', 'properties', 'outline', 'links', 'graph'];
export type LinksTab = 'backlinks' | 'related';
export const TAB_TARGET = 48;   // px, every tab's hit area is TAB_TARGET × TAB_TARGET at least
export const NAME_PAD = 12;     // px after the selected tab's name
```

### 3.3 The fit rule (D-3049): `selectedNameFits(available: number, nameWidth: number): boolean`
`available` is the width between `Back`'s right edge and `More actions`' left edge, `nameWidth` the selected tab's
name measured on one line. True iff `4 * TAB_TARGET + TAB_TARGET + nameWidth + NAME_PAD <= available`. When false the
name is not rendered (not merely hidden by CSS): the selected tab is icon-only, marked by its filled background.
The page measures with the real font after fonts load and on every resize, rotation and tab change.

### 3.4 Badge text (D-3060): `badgeText(n: number, locale: string): string | null`
`null` for `n <= 0`; `'99+'` (catalog `phone.badge.overflow` with `count: 99`) for `n > 99`; otherwise `n` formatted
with `Intl.NumberFormat(locale)`.

### 3.5 Outline rows (D-3056): `outlinePageRows(headings: readonly OutlineHeading[]): { index: number; depth: number; text: string }[]`
One row per heading of `outlineHeadings` (packages/doc), in note order. `depth` is the row's depth in `outlineTree`
(0 for a top node), `text` the heading text as the desktop outline shows it. The row's indent is `INDENT` (14 px,
`outline/model.ts`) × `depth`. No folding: every row is returned.

### 3.6 The phone command list
`NOTE_TAB_COMMANDS: readonly string[]` (in `noteTabs.ts`) lists §8.1's ids in that order.
`noteTabCommandsOffered(route: string, hasFile: boolean): readonly string[]` returns `NOTE_TAB_COMMANDS` when
`noteTabsFor(route, hasFile)`, else `[]`. The phone's existing `phoneCommands(list, ctx)` (`phone/commands.ts`)
never returns `phone.graph`, and `PHONE_FRAME_COMMANDS` no longer contains it.

## 4. The tab bar

### 4.1 DOM (`NoteTabs`, portalled into the app bar's title slot, `PageHeading`'s slot)
```html
<div role="tablist" aria-label="Note views" class="phone-note-tabs" data-note-tabs>
  <button role="tab" id="note-tab-note" aria-controls="note-panel-note" aria-selected="true"
          data-note-tab="note" data-command="phone.tab.note" aria-label="Note">
    <svg aria-hidden="true">…</svg><span class="phone-note-tab-name" aria-hidden="true">Note</span>
  </button>
  … properties, outline, links (+ <span class="phone-tab-badge" aria-hidden="true">4</span>
     and aria-description "4 objects link here"), graph
</div>
```
- Each tab's accessible name is its catalog name (§10), whether or not the name is rendered. `tabindex` 0 on the
  selected tab, −1 on the others; ←/→ move between tabs (hardware keyboard), Home/End to the ends.
- The app bar on a note holds no `heading`: the `h1` is in each panel (§5).
- The badge: `badgeText(count)`; `data-badge` on the Links tab holds the raw count (0 when none).

### 4.2 State (`useNoteTab()`; in memory only)
- `tab: NoteTab`, `links: LinksTab`, `scroll: Record<NoteTab, number>`, kept per history entry (the router's entry
  key). A fresh open of a note (a row, link, chip, search result, `Open` from a sheet, cold start) starts at
  `{ tab: 'note', links: 'backlinks' }` (D-3044, D-3055). Back to an earlier entry restores what that entry had when
  it was left.
- Switching tabs adds no history entry and calls no IPC write; it sets `tab` and focuses the selected tab.
- Leaving `note` (D-3062): the editor stays mounted (its panel `hidden`); a composition is committed
  (`editor.view.domObserver.flush()` then blur), the keyboard hidden (`hideKeyboard()`); the autosave stays as it is
  (pending edits are written by the normal saver, exactly once). Leaving `properties` commits a field typed but not
  committed (AND-3 §10.5's commit) before the switch.
- System Back on any tab: closes a sheet, menu or keyboard first (AND-2's order), then shows `Note`; on `Note` it leaves the note
  (D-3153, [android-menu.md](android-menu.md) §5; was D-3055).

### 4.3 Test hooks (`window.__TEGG_TEST__`, phone only)
- `noteTab(): { tab: NoteTab; links: LinksTab } | null` (null on routes without tabs).
- `noteTabFit(): { available: number; nameWidth: number; nameShown: boolean } | null`.
- The existing `run(commandId)` runs §8's commands.

## 5. The panels

Every panel: `<section role="tabpanel" id="note-panel-<tab>" aria-labelledby="note-tab-<tab>" data-note-panel="<tab>">`,
only the selected one without `hidden`. Each panel scrolls on its own (`overflow-y: auto`, fills `main.phone-main`);
its scroll is kept per tab (§4.2). Each starts with the title `h1` (`PageHeading` rendered in place, not portalled,
class `note-title`), with AND-3's description `Rename this note on the Mac.` (`phone.title.fixed`) where it had it;
on `note` and `properties` `Save state` follows the `h1` in the same row (`.phone-title-row`), with AND-3 §7.3's
element (D-3051). The merge banner and the deleted alert render once, under the app bar, above whichever panel is
shown.

### 5.1 `note`
The type chip (`a.type-chip` → `type/<key>`, the type's icon and name), the `h1` row, then the body exactly as AND-3
renders it (editor, read view, source view, alerts). No strip, no `+N properties`, no property value (D-3043).

### 5.2 `properties` (D-3053, D-3054, D-3064)
`<ul role="list" aria-label="Properties" class="phone-properties">`: first `li[data-row="type"]` (the type's icon and
name as a link to `type/<key>`, no control), then `AttributePanel` with `variant="tab"`: the desktop panel's rows in
its order (type attributes in schema order, `Tags`, `Aliases`, `Source`, `Review` when the review workflow applies,
`Created`, `Modified`, `Other properties (<n>)`), each `li` ≥ 48 px high with `data-row="<key>"`. Icon only for an
attribute with `icon:`. Editable rows use AND-3's editors and `commit` (one `note_write`); read-only notes render
values only. The `Review` row holds `ReviewCheck` (`note.markReviewed` / `note.markUnreviewed`). No `Add property`,
`Change type…` or delete control.

### 5.3 `outline` (D-3056)
`<ul role="tree" aria-label="Outline">` of `li role="treeitem"` from `outlinePageRows`, `data-index` = heading index,
48 px rows, indent 14 px × depth, R170's weights and colours, one line with `text-overflow: ellipsis`, `aria-label` =
the full text. The current section is computed from the Note panel's scroll position with `outline/tracker.ts`'s rule
(the line at the Note panel's top + `CURRENT_LINE`), on the Note panel even while hidden (kept from its last layout);
the current row has `aria-current="location"` and the bar; its parents are bold. Opening the tab scrolls the current
row into view (`block: 'nearest'`). A tap: `tab = 'note'`, then the OL jump (`outline/jump.ts` via
`OutlineSource.jump(i, version)`) with `via: 'card'`, placing no caret and showing no keyboard; the heading is tinted
2 s (`FLASH_MS`). No headings: `<p class="outline-empty">No headings yet</p>`.

### 5.4 `links` (D-3044, D-3058)
`<div role="tablist" aria-label="Links">` with `tab`s `Backlinks` (`data-links-tab="backlinks"`, the count as text
when > 0) and `Related` (`data-links-tab="related"`), each ≥ 48 px high, then the sub-panel:
- Backlinks: `BacklinksPanel` (path, or `date` for a Daily Note) as on the desktop. The badge and this list use one
  read: `NotePage` reads `index_backlinks` / `daily_backlinks` once when the note opens and again on each change
  event that affects it (the desktop panel's refresh rule), and passes the answer down; switching to Links issues no
  new read.
- Related: `RelatedPanel` mounted only while this sub-tab is shown (`index_related` only then), with the
  `Show linked notes` switch (`related.toggleLinked`) and its machine-local setting.

### 5.5 `graph` (D-3045, D-3046, D-3057)
Mounted only while shown (no `graph_neighbourhood` otherwise). A control row: `div role="group" aria-label="Depth"`
with `button`s `1` `2` `3` (`graph.depth1…3`, `aria-pressed`), the count line `[data-graph-subtitle]` (`<n> objects`;
`<shown> of <n> objects` when the cap cut; then ` · <k> hidden`), `button` `Full screen` (`phone.graph.fullScreen`,
`aria-label` `Open graph full screen`) → `graph/<path>` (a new history entry; Back returns to this tab). Then
`GraphCanvas` with `input: 'touch'` filling the rest, `useGraphQuery` with `cap: 60` and the phone's shared
`graph.full` state (depth, hidden types, size; D-2914). No zoom buttons, `Fit`, `Filters`, banner or `Recenter`; the
camera fits at each first paint. A tap selects and shows `GraphSheet`; its `Center graph here` opens
`graph/<node>` full screen (new entry); its `Open` opens the object. No double-tap.

## 6. Bottom bar (D-3041)
`Menu`, `Search`, `New`, `Today`; the `Graph` button, `phone.graph`, `onGraph` and `BarTab`'s `'graph'` are removed.
On `graph/<path>` no item is current.

## 7. Routes (D-3061)
`graph` (no path) leaves `PHONE_ROUTES` and joins `PHONE_NOT_OFFERED`: opened on the phone it lands as an unknown
route (AND-2 §7). `graph/<path>` stays. `last-note.json` is left on disk unread.

## 8. Commands

### 8.1 New (each `needsVault: true`, offered only on a route with tabs, `phoneHidden` false)
`phone.tab.note`, `phone.tab.properties`, `phone.tab.outline`, `phone.tab.links`, `phone.tab.graph`,
`phone.links.backlinks` (also selects the Links tab), `phone.links.related` (also selects the Links tab),
`phone.graph.fullScreen` (opens `graph/<path>` of the shown note). Running one by id has the tap's effect.

### 8.2 Removed
`phone.graph`. Reused: `related.toggleLinked`, `graph.depth1…3`, `graph.recenter`, `note.markReviewed`,
`note.markUnreviewed`.

## 9. Core and the Android command set (AR-03 AC-19)
`index_related` is registered on Android (removed from `ANDROID_EXCLUDED` in `ipc/android.ts` and added to the Rust
`ANDROID` list). Group O becomes `graph_among`, `trash_delete`, `trash_empty`. `android_last_note_set` and
`android_last_note_get` are removed from `ANDROID_ONLY` and the handler. Nothing else in the core changes.

## 10. Catalog keys (NFR-OTH-02)
New: `phone.tabs` `Note views`; `phone.tab.note` `Note`; `phone.tab.outline` `Outline`; `phone.tab.links` `Links`;
`phone.links.backlinks` `Backlinks`; `phone.badge.overflow` `{count}+`; `phone.graph.fullScreen` `Full screen`;
`phone.graph.fullScreenName` `Open graph full screen`; `phone.properties.list` `Properties`. Reused: `phone.properties`
(the Properties tab's name), `phone.graph` (the Graph tab's name and the graph page's `h1`), `related.tab`,
`outline.empty`, `outline.tree`, the backlinks strings, `phone.title.fixed`, `save.*`. Removed:
`phone.moreProperties`, `phone.graph.empty`. Every new key has its pseudo-locale form.

## 11. Contract points for the owner
None open: every choice above follows a decision or an approved criterion.
