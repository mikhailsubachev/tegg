# Contract: the Menu page, Back and Search on the phone

Implements [android-menu.md](../acceptance/android-menu.md) (D-3120…D-3131). It amends [android-phone.md](android-phone.md)
§7, §8.2, §8.3, §8.5, §9.8, §10, §11 and [android-note-tabs.md](android-note-tabs.md) §4. Everything here is phone only
(`isPhone()`); the desktop's DOM, history and commands don't change. No IPC, file format or stored state changes.

## 1. The route `menu`

- `PHONE_ROUTES` gains `{ id: 'menu', name: 'phone.menu', purpose: 'purpose.phone.menu', status: { built: true }, reqs: ['FR-NAV-04', 'FR-UX-04'], design: 'Mobile N2' }`.
  It is not in `ROUTES`; on `macos` `parseRoute('menu')` stays unknown.
- `__TEGG_ROUTE__ = 'menu'` starts on it, with no earlier entry.

## 2. History

`createHistory()` gains

```ts
/** Starts over: `root` is the first entry; `then`, when given and another route, the current one after it. */
reset(root: Route, then?: Route): void;
```

- Landing (start, another vault, `__TEGG_ROUTE__`): `reset({ id: 'menu' }, landing)`. The landing is `vault_last`'s note, else `menu`.
- `Menu` (the bottom bar, the command `phone.menu`): on another route, the leave rules of `go` (flush, commit), then `reset({ id: 'menu' })`
  and the page at its top. On `menu`: `main` scrolls to 0; nothing else.
- Opening a vault: `reset({ id: 'menu' })` at once, so a page opened before the landing has the root under it too.
- Everything else pushes as before. `canBack()` is false exactly when only the root is left.

## 3. The frame

- The drawer (`Drawer.tsx`, `.phone-drawer*`, `phone.drawer`'s dialog) is removed.
- `header.phone-appbar`: `Back` while `canBack()`, except on `search` (D-3128). On `menu` the title slot is empty
  and hidden, and `VaultSwitcher` takes its place (`button "Vault: <name>. Switch vault"`, `data-command="vault.switch"`).
- `main` on `menu`: `h1.sr-only` `Menu` (the shared heading ref), then `nav[aria-label="Navigation"]`: the `Sidebar` component in
  `variant="page"` with the entries, commands and data attributes the drawer variant had (`goto.inbox`, `daily.today`,
  `sidebar.pinned.*`, `app.logoMenu`, …). `main` is the only scroller; the version button is the last row. No shortcut hints.
- `nav "Main"` (`.phone-bottombar`): four equal columns; each `button.phone-tab` holds `span.phone-tab-pill` (the icon) and
  `span.phone-tab-label`. `aria-current="page"` on `Menu` (`menu`), `Search`, `Today`. `Menu` has no `aria-haspopup` / `aria-expanded`;
  its icon is `menu` (three lines). Current: pill `--link-bg`, icon and label `--link`. `New`: pill `--text`, icon `--bg`.

## 4. Back

`systemBack()`, the app bar's `Back` and the command `nav.back`, first match wins:
1. (system Back only) close the topmost layer;
2. focus a blocking merge banner or deleted alert (android-edit §10.6);
3. `noteTabHooks.back?.()` is true: a tab step was taken;
4. `history.canBack()`: the history's Back;
5. `systemBack()` returns `false` (the plugin moves the app to the background).

## 5. Tab steps

```ts
// noteTabs.ts, pure
/** The trail after going from `from` to `to`: unchanged when they are the same. */
export function trailAfter(trail: readonly NoteTab[], from: NoteTab, to: NoteTab): NoteTab[];
/** The tab a Back shows and the trail left, or null when there is none. */
export function trailBack(trail: readonly NoteTab[]): { tab: NoteTab; trail: NoteTab[] } | null;
```

- `NoteTabState` and `NoteTabsMemo` gain `trail` (fresh: `[]`), kept on the history entry with the tab and the scroll positions. Memory only.
- Every tab selection goes through `trailAfter` (a tap, a command, the outline's jump, `Show source`). The Links sub-tabs don't.
- `noteTabHooks.back(): boolean` takes a step with the leave rules of a tab tap (android-note-tabs §4.2: commit a composition, commit a
  property, hide the keyboard), without adding to the trail. The shown page's `h1` gets the focus, and its scroll position stays.
- The outline's jump keeps the Note tab's position from before it; Back to `Outline` puts it back, so the next Back to `Note` shows it.

## 6. Search

`Search` with `phone`. Commands, queries, ordering and state are unchanged.

| Part | DOM |
| --- | --- |
| Field | in the app bar: `div[role="search"].search-field`: icon, `input`, `button "Clear search"` while there is text. `::-webkit-search-cancel-button` is not drawn |
| Filters | `div[role="group"][aria-label="Filters"].phone-search-chips`: `button.phone-chip[data-command="search.type"]`, name `search.typeAll` / `search.typeOne`, text `search.phone.allTypes` or the type's name; `button.phone-chip[data-command="search.tags"]`, name `tasks.tagFilter`, `aria-haspopup="dialog"`, text `search.phone.tags`, `#<tag>` or `search.phone.tagsMore`; `data-active` while set; `Clear filters` |
| Tags sheet | `Sheet` titled `Tags` (`dialog`), holding `TagFilter` with `alwaysOpen`; it doesn't take the focus on opening, so no keyboard shows |
| Count line | `div.count-line`: `div.count[role="status"]`, then the create buttons: `button[aria-label="Create “…”"]` with the text `search.phone.create`, `button` `as…` |
| Row | `li > a.result` (name, description, `data-path` as before): `span.icon`, `span.phone-result-text` holding `span.title` (+ `span.typo`) and exactly one `span.phone-result-why` |
| Empty states | `section.search-empty`; with no match the create buttons with their full text, stacked |

`phone-result-why`, the first that applies: the duplicate details; the snippet; the attribute; the alias; the file name; a title match:
`search.phone.titleMatch`; else (filters only) the type's name.

## 7. Strings

| Key | English |
| --- | --- |
| `phone.menu` (kept) | `Menu` |
| `purpose.phone.menu` | `The app's home: everything the sidebar holds on the Mac.` |
| `cmd.phone.menu` | `Open the menu` |
| `phone.drawer` (kept, the nav's name) | `Navigation` |
| `search.phone.allTypes` | `All types` |
| `search.phone.tags` | `Tags` |
| `search.phone.tagsMore` | `#{tag} +{count}` |
| `search.phone.titleMatch` | `{type} · title match` |
| `search.phone.create` | `+ Create` |

New command: `search.tags` (offered on `search` on the phone only).

## 8. Test helpers

`drawer`, `openDrawer` and `drawerEntry` in `app/webkit/phone-helpers.ts` become `menuPage` (the `nav "Navigation"` in `main`),
`openMenu` and `menuEntry`; the LA helpers likewise. `RA9_ROUTES` gains `menu`.
