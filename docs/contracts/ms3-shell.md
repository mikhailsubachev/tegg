# MS3 Shell Interface Contract (slice 3A)

- **Status:** draft, 2026-10-12. AP-65…AP-82 accepted as D-121…D-138 (BRD v1.26). The app interfaces the slice 3A acceptance tests use (D-61: tests are written from the ACs and this contract only).
- **ACs:** [docs/acceptance/app-shell.md](../acceptance/app-shell.md). Its reference tables R1 (routes), R2 (right-panel tabs), R3 (disabled controls) and R4 (shortcuts) are the expected registry contents and are not repeated here. Where this contract and the ACs disagree, the ACs win and this contract is corrected before the red tests.
- **Scope:** slice 3A "Frame and page flow" (D-115, D-116, D-120; `docs/archive/plans/ms3-implementation-plan.md` §3, §4). The contract follows D-121…D-138.
- **Builds on** [ms2-shell.md](ms2-shell.md) (launching, test environment, marks, IPC, generated DTOs, automation labels) and [ms2-core.md](ms2-core.md). Everything there stays valid unless this contract changes it.
- **Later slices** add their own sections here: 3B read view (§11), 3C `note_write` and the editor (§13), 3D types and attributes (§14).

Until a part is implemented it exists as a stub that compiles and returns a deliberately wrong result (an empty list, `null`, `{}` or an `Io` error), so a test fails on its assertion, never on a build or import error (TS-I1).

---

## 1. Launching and test hooks

Unchanged from ms2-shell §1, plus:

- **Release build (D-118, D-1514, D-1512, D-2227):** `cd app && npm run app:release -- <MAJOR.MINOR.PATCH>` builds the app and DMG with the feature `preview` and `tauri.preview.conf.json` (product name `Tegg`, bundle id `app.tegg.preview`, bundle version and `TEGG_VERSION` = the given version), ad-hoc signed, with Application Support root `~/Library/Application Support/Tegg Preview/`, and installs `/Applications/Tegg.app` (D-2227; removing `Tegg Preview.app` and any earlier `Tegg.app` in `~/Applications`). The test build (`app:build`, `app.tegg.desktop`, folder `Tegg`) is unchanged.
- **Minimum window size:** 800 × 500 pt, set on the native window (AP-80, FR-UX-02 AC-18).
- **Test environment** (only with `TEGG_TEST=1`), added in 3A:
  - `TEGG_TEST_PICK_DIR=<dir>`: the folder dialog returns `<dir>` without showing NSOpenPanel; an empty value means the user cancelled (AP-79).
  - `TEGG_THEME=system|light|dark`: start with this theme instead of the stored one, without storing it.
  - `TEGG_ROUTE=<route>`: open this route (§4.1) after the vault opens, instead of the launch landing (§4.3).
  - Slice I2 (v1-import-window §8): `TEGG_TEST_PICK_FILE=<path>`: the Import window's zip dialog (`import_pick_source('zip')`) returns `<path>` without a dialog; empty = cancelled. `TEGG_TEST_PICK_SOURCE_DIR=<dir>`: its folder dialog (`import_pick_source('folder')`) returns `<dir>`; when unset, `TEGG_TEST_PICK_DIR` answers it. The import's own hooks (`TEGG_TEST_IMPORT_PACE`, `TEGG_TEST_IMPORT_FAIL`, `TEGG_TEST_IMPORT_FREE`) are in v1-import-window §8.
- **App menu, slice I2 (v1-import-window §4.1):** `File › Import…` (item id `tegg-import`, no accelerator, its text `cmd.import` from `strings.rs`) shows the main window and emits `import:open`; the UI runs the command `import.open`.
- **Marks** (ms2-shell §1):
  - `ui-ready` is redefined: the frame is shown (title bar, sidebar, centre pane, or the chooser when no vault is open) and the palette and the switcher accept input (AP-79).
  - New: `route-ready:<route>` is written once per route per process when that route's page has painted, so Appium waits on navigation instead of sleeping.

## 2. IPC added in 3A

All commands are `async`; errors are `{ kind, message }`. New error kinds: `NotEmpty` (create in a non-empty folder), `NotATeggVault` (open a folder without `.tegg/`, D-91), `Unsupported` (a feature of a later slice, such as a Starter vault before 3D). The UI shows a catalog message per kind and never the `message` text (NFR-OTH-02 AC-2).

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `vault_create` | `parent`, `name`, `kind: 'empty' \| 'starter'` | `VaultInfo` | `Vault::create` (ms1-core §3.2), NFC name, then opens it like `vault_open`. Errors `NotEmpty`, `NameTaken`, `Io`; `'starter'` returns `Unsupported` until 3D (D-92). |
| `vault_pick_dir` | — | `string \| null` | Shows the folder dialog (or honours `TEGG_TEST_PICK_DIR`); `null` = cancelled. Replaces the direct `plugin-dialog` call so the test hook has one place. |
| `vault_last` | — | `LastOpenedDto \| null` | The launch landing's note (AP-76): by path if the file exists; else the indexed object with the same `id`; `null` if neither exists or the object is in `.trash/`. Never writes. On the phone `path` is `menu` when its Menu page was the last page (D-3619). |
| `vault_types` | — | `TypeDefDto[]` | One per `.tegg/types/*.yml`, NFC keys, read-only; full schema is `tegg-schema` in 3D (AR-07). Order is not guaranteed; the UI orders the list (§3.6). |
| `index_type_counts` | — | `Record<string, number>` | Object count per `type` value of indexed objects, untyped files as `page` (D-103), templates and `.trash/` excluded (FR-TPL-07, D-102). Types with no objects are absent. Types without a definition appear under their raw value (AP-65). |
| `index_list` | `type` | `ObjectRowDto[]` | The objects of one type, same exclusions as the counts, in no particular order (the UI sorts, AP-66, AP-67). |
| `ui_state_get` | — | `UiStateDto` | Machine-local, `<Application Support>/ui-state.json` (FR-STO-07, AP-72). Missing or unreadable file → defaults. |
| `ui_state_set` | `state: UiStateDto` | — | Atomic write of the whole file (temp + rename). Never touches the vault. |
| `nav_opened` | `path` | — | Records an opened note (path and `id`) as the last opened and for switcher recency (D-105). Called by the UI on every note route (AP-82). |

DTOs (Rust structs in the shell, TypeScript generated by `ts-rs` into `app/ui/src/ipc/types.ts`, as in ms2-shell §2):

```ts
type TypeDefDto = {
  key: string;      // file stem of .tegg/types/<key>.yml, NFC: "page", "quick-note", "čajovna"
  name: string;     // "Čajovna"
  plural: string;   // "Čajovny"
  folder: string;   // vault-relative folder
  icon: string;     // icon name from the type file, e.g. "file-text"
  color: string;    // colour name from the type file, e.g. "gray" (mapped to a theme token, §3.5)
  system: boolean;
  invalid: boolean; // the file couldn't be read; name and plural fall back to the key (NFR-REL-03)
};
type ObjectRowDto = { path: string; id: string | null; title: string; type: string; modified: string | null };
type LastOpenedDto = { path: string; id: string | null };
type UiStateDto = {
  version: 1;
  theme: 'system' | 'light' | 'dark';                       // default 'system' (AP-72)
  sidebarOpen: boolean;                                     // default true
  rightPanel: { open: boolean; tab: 'backlinks' | 'graph' };  // default closed, 'backlinks'; a stored 'outline' (removed tab, D-1675) shows Backlinks
};
```

The last-opened record and switcher recency stay in their MS2 store; `ui-state.json` holds only display state.

A type file that changes on disk arrives as `vault:changed` with a path under `.tegg/types/`; any other changed path can change counts. The UI calls `vault_types` and `index_type_counts` again on `vault:changed` (no new event).

Unchanged commands keep their MS2 shape. New object (⌘N) creates through `note_create` with the vault's default type, the same call the switcher's create item makes (AP-75, FR-NAV-01 AC-7).

## 3. UI modules the tests use

Paths are under `app/ui/src/`. Vitest tests import these modules; Playwright tests drive the built UI.

### 3.1 String catalog (NFR-OTH-02)

```ts
// i18n/catalog.ts
type Message = string | { one?: string; few?: string; many?: string; other: string };  // ICU plural categories
type Catalog = Record<string, Message>;                 // flat keys, e.g. 'cmd.goto.inbox', 'page.inbox.purpose'
export const en: Catalog;
export function setCatalog(c: Catalog, locale: string): void;   // tests: Czech test catalog, pseudo-locale
export function t(key: string, vars?: Record<string, string | number>): string;
// `{name}` placeholders; a message with plural forms needs `count` and picks the form with Intl.PluralRules(locale) (AP-77)
export function pseudo(c: Catalog): Catalog;            // wraps every message in ⟦ ⟧ (NFR-OTH-02 AC-3)
```

- The MS2 `strings.ts` moves into `en`; its `n === 1` plurals become plural messages.
- **User content** (titles, file names, type names from the vault, note text) is rendered inside an element with `data-user-content`, which the pseudo-locale test skips.
- **Static rule** (`app/test/static_strings.ac.test.ts`, L0, NFR-OTH-02 AC-1): exactly as the AC states, including its self-test on a sample file.

### 3.2 Registries

`shell/registry.ts` exports the four registries whose content must equal the ACs' tables:

```ts
type Milestone = 'MS3' | 'MS4' | 'MS5' | 'MS6' | 'MS7' | 'MS8' | 'v1.0' | 'v1.x';
type Slice = '3A' | '3B' | '3C' | '3D' | '3E';
type Due = { milestone: Milestone; slice?: Slice };     // displayed "MS5", "MS3 (3D)" (AP-68)

type RouteDef = {
  id: string;                     // R1 route id: 'home', 'type/<type>', 'note/<path>', 'settings/appearance'
  name: string;                   // catalog key of the page name
  purpose: string;                // catalog key of the one-line purpose
  status: { built: true; due?: Due } | { built: false; due: Due };
  reqs: string[];                 // requirement IDs shown on the placeholder
  design: string | null;          // design board name ('Home', 'Ideas', …) or null
};
type TabDef = { id: 'backlinks' | 'graph'; name: string; status: RouteDef['status']; reqs: string[] };  // 'outline' removed by D-1675
type DisabledControl = { label: string; where: string; due: Due; req: string };   // R3
type ShortcutDef = { keys: string; command: string };                              // R4, keys in ⌃⌥⇧⌘ order

export const ROUTES: RouteDef[];
export const PANEL_TABS: TabDef[];
export const DISABLED_CONTROLS: DisabledControl[];
export const SHORTCUTS: ShortcutDef[];
export function overdue(milestone: Milestone): string[];   // entries still TBD or disabled at or before it (AP-68)
```

`app/test/registry.ac.test.ts` compares the four registries with tables R1–R4 (FR-UX-02 AC-11, AC-13; FR-UX-03 AC-7). It reads `VERIFY_MILESTONE` from the environment; `./verify milestone --milestone MSn` sets it for every step (AP-68, `tools/qa/CONTRACT.md` §2.1 gets that line).

### 3.3 Commands (FR-UX-03)

```ts
// shell/commands.ts
type Command = {
  id: string;                       // 'goto.inbox', 'goto.type:čajovna', 'object.new', 'view.toggleSidebar', 'theme.dark'
  title: string;                    // catalog key; type commands carry the plural as a variable
  section: 'navigate' | 'create' | 'view' | 'vault' | 'app' | 'edit' | 'file';   // 'file': `import.open` (slice I2, v1-import-window §4.2)
  shortcut?: string;                // one of SHORTCUTS' keys
  due?: Due;                        // set for R3 commands: listed, shown "Coming in …", never run (AP-74)
  needsVault: boolean;              // false only for the commands of AP-81
  run: (ctx: ShellContext) => void | Promise<void>;
};
export function commands(ctx: ShellContext): Command[];   // static commands + one per type definition and undefined type value
export function rank(query: string, list: Command[]): Command[];   // folded (case, diacritics, NFC/NFD), letters in order
```

- One key handler, installed once by the shell, runs commands by their shortcut, so a shortcut and its palette entry can't drift (FR-UX-03 AC-7, AC-9).
- **Control-to-command link** (FR-UX-03 AC-8): every button, link, tab, menu item, checkbox, radio and switch in the frame has `data-command="<command id>"`.

### 3.4 Placeholders and disabled controls (D-116, AP-74)

- `shell/Placeholder.tsx` renders a TBD route or tab from its `RouteDef`/`TabDef`: a `region` named by the page name, containing the purpose, `Coming in <due>`, the requirement IDs, and `View design: <board>` or `No design board yet`. It sends no IPC command.
- `ui/Disabled.tsx` wraps a control of R3: `aria-disabled="true"`, focusable, accessible description `Coming in <due>`, shown as a tooltip on hover and focus; activation does nothing.

### 3.5 Themes (FR-UX-05, FR-SET-02)

*(D-3611: two more themes, `cream` and `anthracite`, and the pair that `system` uses: [themes.md](themes.md).)*

- `theme/tokens.ts` is the only module with colour literals (plus the logo asset, FR-UX-05 AC-2). It exports `light` and `dark` with the same keys: `bg`, `side`, `panel`, `pop`, `row`, `hover`, `border`, `text`, `muted`, `faint`, `link`, `accent`, `danger`, `focus`, and per type colour `type-<color>` and `type-<color>-bg`. They are applied as CSS custom properties `--<key>` on `:root`.
- The resolved theme is `document.documentElement.dataset.theme` (`light` | `dark`). With `system`, it follows `prefers-color-scheme` live.
- **No flash** (FR-UX-05 AC-6): the shell injects the stored theme into the page before the first paint (an initialization script set from `ui_state` by the Rust side), so the UI doesn't wait for an IPC round trip.
- `theme/contrast.ts` exports `ratio(fg: string, bg: string): number` (WCAG 2.x relative luminance) for the token check (FR-UX-05 AC-3).

### 3.6 Sorting (AP-66)

`i18n/collate.ts`: `collator()` returns an `Intl.Collator` for the macOS region locale, which the shell passes to the page at start (`navigator.language` is the UI language, not the region); `setCollationLocale(locale)` for tests. The Types list order of AP-65 and every name-sorted list use it.

### 3.7 Accessibility labels

Labels from the ACs, for Playwright, Appium and the explorer agent. MS2 labels (ms2-shell §3) stay.

| Element | Role | Accessible name |
| --- | --- | --- |
| Title bar tab (one) | `tab` | current page name or note title |
| Back, Forward | `button`, `aria-disabled` | `Back`, `Forward` |
| Left sidebar | `navigation` | `Sidebar` |
| Vault switcher (title bar, before Back, D-219) | `button`, `aria-haspopup="menu"`, `aria-expanded` | `Vault: <name>. Switch vault` |
| Vault menu | `menu`; recent vaults `menuitemradio`, actions `menuitem` | `Vaults`; `Open folder as vault…`, `Create new vault…`, `Vault settings…` |
| Logo button (bottom left of the sidebar, D-220) | `button`, `aria-haspopup="menu"`, `aria-expanded` | `Tegg: About and Settings` |
| Logo menu | `menu` with `menuitem`s | `About and Settings`; `About Tegg`, `Settings…` |
| Sidebar search button (D-759) | `button` | `Search` (tooltip `Search · ⇧⌘F`); beside the filled `New object` button |
| New object | `button` | `New object` |
| Types list | `list` | `Types` |
| New type | `button`, `aria-disabled` | `New type` |
| Centre pane | `main` | current page name or note title |
| Page heading | `heading` level 1, `tabindex="-1"` | page name; receives focus after navigation (AP-74) |
| Right panel | `complementary` | `Context panel` |
| Right panel toggle | `button` | `Toggle right panel` |
| Focus mode toggle | `button` | `Focus mode` |
| Command palette | `dialog` | `Command palette`, input `Command query` (`combobox`), list `Commands` (`listbox`) |
| New object dialog | `dialog` | `New object`, input `Title`, button `Create` |
| Chooser | `main` | `Choose a vault`, buttons `Create new vault`, `Open existing folder` |
| New vault form | `form` | `New vault`: input `Vault name`, `Location` with button `Choose…`, radios `Empty vault`, `Starter vault` (disabled), buttons `Create`, `Cancel` |
| Theme control | `radiogroup` | `Theme`: `System`, `Light`, `Dark` |
| Indexing status | `status` | `Indexing progress` (MS2) |

## 4. Navigation

### 4.1 Routes

Route strings are the R1 ids with their parameter: `home`, `type/čajovna`, `note/Schůzky/2026-10-07 Porada.md`, `settings/appearance`. Paths and type keys are NFC; `parseRoute` normalizes input to NFC. Used by `TEGG_ROUTE`, the `route-ready:` marks and the router.

```ts
// shell/routes.ts
export function parseRoute(s: string): { id: string; param?: string } | null;
export function routeString(r: { id: string; param?: string }): string;
```

### 4.2 No history in 3A

Back/Forward (FR-NAV-03) is MS5: the buttons and ⌘[ / ⌘] are disabled controls (R3), and the shell keeps no history stack in 3A.

### 4.3 Launch landing

After the vault opens: `TEGG_ROUTE` if set; else `vault_last` as a note route; else `home`. No error dialog, no vault writes (FR-UX-02 AC-16, AP-76).

## 5. Fake core for Playwright (L5)

`app/ui/test/fake-core.ts`:

```ts
type FakeVault = { name: string; files: Record<string, string> };   // vault-relative NFC path → UTF-8 text
export function loadFixtureVault(...dirs: string[]): FakeVault;      // e.g. tests/fixtures/vaults/shell + new-empty/.tegg
export function installFakeCore(page: Page, vault: FakeVault | null, opts?: { uiState?: UiStateDto; pickDir?: string | null }): Promise<FakeCoreHandle>;
type FakeCoreHandle = {
  calls(): Promise<{ cmd: string; args: unknown }[]>;        // every IPC call in order
  writes(): Promise<number>;                                 // vault_create, note_create and any other writing call
  emit(event: 'index:progress' | 'vault:changed' | 'note:conflict', payload: unknown): Promise<void>;
  setFile(path: string, text: string | null): Promise<void>; // external change: updates the vault and emits vault:changed
};
```

It implements every command of ms2-shell §2 and §2 above with `@tauri-apps/api/mocks` (`mockIPC`) over the in-memory files. Types come from `.tegg/types/*.yml`, counts and lists from the `type:` frontmatter, untyped files as `page`, `_templates/` and `.trash/` excluded. Search and switcher in the fake match titles by folded substring only; their real behaviour is tested at the core (MS2). A test checks that the fake handles exactly the commands the shell registers, so a new command without a fake fails.

## 6. Appium (real app, L6)

The 3A real-app suite uses the test build with `TEGG_TEST=1`, `TEGG_APP_SUPPORT` in a temp dir, `TEGG_VAULT` set to a temp copy of the fixture (or unset for chooser cases), `TEGG_TEST_PICK_DIR` for folder choices, and `TEGG_THEME` where a case needs a theme without the stored one. It waits on `route-ready:` marks. Vault immutability (FR-SYN-06 AC-5) is checked by bytes, mtime and inode of every file before and after.

- **`TZ` (D-382 run):** WebKit's content process doesn't inherit the app's environment, so with `TEGG_TEST=1` the core passes `TZ` to the UI before the first paint (`window.__TEGG_TZ__`); every local date and stamp in the UI is computed in that zone (`ui/src/zone.ts`), else in the Mac's zone.
- **Region (D-3231):** with `TEGG_TEST=1`, `TEGG_TEST_REGION=<tag>` sets `window.__TEGG_REGION__` in place of the macOS region.

## 7. Fixtures

- `tests/fixtures/vaults/shell/` (synthetic, D-50), with `tests/fixtures/vaults/new-empty/.tegg/` copied in. Contents: `app-shell.md` fixture table.
- `tests/fixtures/vaults/new-empty/` (D-99) for the new-vault flows.

## 8. What 3A does not change

- No vault write except `vault_create` and `note_create` (New object, switcher create) (D-119, FR-SYN-06 AC-5).
- The note route keeps the MS2 raw text view under the new breadcrumb and title; 3B replaces it (D-117).
- No new core crate: `vault_types` reads type files through `tegg-vault`; `index_type_counts` and `index_list` are `tegg-index` queries over the MS2 tables. `tegg-schema` arrives in 3D.

## 9. Point raised by this contract (accepted: AP-82 → D-138)

| # | Point | Proposal |
| --- | --- | --- |
| AP-82 | **What counts as "opened" for recency and the launch landing.** MS2's `Core::read_note` records recency (D-105) on every read. `note_read` will also serve previews, embeds (MS4) and the read view's link hovers (3B); counting those would reorder the switcher and change the launch note without the user opening anything. | Only a note route shown in the centre pane counts: the UI calls `nav_opened(path)`, which records path and `id`; `Core::read_note` stops recording recency (a change to the MS2 core contract, ms2-core §3). |

## 10. Clarifications from the red tests (2026-10-12)

The test author had to fix these names to write the 3A tests (commit `44a4610`). They complete §2–§5 without changing any AC.

- **Core functions (L4):** `tegg_vault::Vault::types() -> Vec<TypeDef>` (fields as `TypeDefDto`), `tegg_core::Core::types()`, `Core::type_counts() -> BTreeMap<String, usize>`, `Core::list_type(type) -> Vec<ObjectInfo>`. The IPC commands `vault_types`, `index_type_counts` and `index_list` call them.
- **`ShellContext`:** `{ vault: VaultInfo | null; types: TypeDefDto[]; counts: Record<string, number> }` plus the shell's navigation and state actions. Type commands have the id `goto.type:<key>` and the title key `cmd.gotoType` with the variable `{plural}`; undefined type values use the raw value.
- **Catalog keys:** one message per core error kind, keyed `error.<kind>` (`error.notEmpty`, `error.noVault`, …); the placeholder warning is the plural message `banner.placeholders`; the disabled-control text is `due.comingIn` = `Coming in {due}`.
- **Stored theme before first paint (§3.5):** the shell's initialization script sets `window.__TEGG_UI_STATE__` (a `UiStateDto`) before the UI bundle runs; the UI reads it synchronously. The fake core does the same.
- **Region locale (§3.6):** the same script sets `window.__TEGG_REGION__` (e.g. `cs-CZ`); `collator()` uses it, `setCollationLocale` overrides it in tests. When neither is set, `collator()` uses the UI language (`navigator.language`), never code-point order (D-122).
- **Test hooks:** `window.__TEGG_TEST__ = { commands(): string[]; routes(): string[] }` returns the registered command ids and the router's route ids, for FR-UX-03 AC-8 and FR-UX-02 AC-11 (read-only, always set). With `TEGG_TEST=1` the init script also sets `window.__TEGG_ROUTE__` from `TEGG_ROUTE`.
- **Selectors:**
  - the sidebar collapse control has `data-command="view.toggleSidebar"`;
  - the breadcrumb's first part is a link named after the type plural (or the raw type value);
  - the placeholder banner is a `region` named `Offline files`;
  - the "no type definition" mark is the entry's accessible description;
  - object-list rows are `link` elements whose title is inside `[data-user-content]`.
- **Settings section list:** a `navigation` named `Settings sections` with links `Appearance`, `Date & time`, `Vault`, `Shortcuts`, `Menu bar and startup`, `Trash and history`, `Previews` (R1 order).
- **Registry conventions:** R1 requirement ranges are stored as written (`FR-INB-01…04`); R3 has one entry per control, and `New <Type>` is stored as that template. `chooser` is reached by `Open vault…` and `Create new vault…`; `type-settings/<type>` by the type page control (no palette command: its title would read as a route that FR-UX-03 AC-2 checks); R4's `⌘,` runs `goto.settings/appearance`.
- **Test layout:** L1 in `app/test/*.ac.test.ts` (R1–R4 data in `app/test/shell-tables.ts`), L5 in `app/webkit/`, L6 in `app/e2e/ms3_shell.ac.test.ts` (needs `npm run e2e:setup` once), L4 in `crates/tegg-core/tests/ac_shell.rs`.
- **Recency in 3A (D-138):** `nav_opened` records opens (path and `id`, `Core::record_open`) and `vault_last` reads them (`Core::last_opened`). `Core::read_note` still records recency as in MS2, because FR-NAV-01 AC-4 uses it as the open signal; it stops when 3B adds reads that aren't opens (previews), with an owner-approved change to that AC test.
- **Window (§1):** the shell builds the main window itself (no window in `tauri.conf.json`), so the init script runs before the UI: overlay title bar, minimum 800 × 500 pt (D-136).

---

## 11. Slice 3B: read view (D-140…D-151)

ACs: [docs/acceptance/read-view.md](../acceptance/read-view.md) (FR-EDT-10, FR-EDT-02, FR-TYP-08, NFR-PERF-05 AC-2/AC-3, NFR-REL-03 AC-3…5, FR-SYN-03 AC-10/11, FR-SYN-06 AC-6) and its table R5. Where this section and those ACs disagree, the ACs win. Draft, 2026-10-13.

### 11.1 IPC added in 3B

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `link_resolve` | `from` (vault path of the note), `targets: string[]` | `LinkTargetDto[]`, same order and length as `targets` | One call per opened note for all its body links, embeds and frontmatter relations (NFR-PERF-05 AC-3). Calls `Core::resolve_links`. Read-only, records no recency. D-601: each DTO also has `review`, `status`, `due`, `completed: string \| null` (the trimmed string values of those frontmatter keys of the resolved object; null when unresolved or not a string). |
| `open_external` | `url` | — | Opens `http:`, `https:` or `mailto:` in the default macOS handler (`/usr/bin/open`; with `TEGG_TEST=1` nothing is launched). A local `file:` URL of a folder opens it in Finder, any other existing path is only selected there (`open -R`; D-3327, NFR-SEC-01 AC-9); a path that doesn't exist returns `NotFound`. Any other scheme or host returns `Unsupported` and opens nothing; the shell checks the URL itself, not only the UI (D-145). The decision is the pure `tegg_app_lib::external::plan_open(url) -> Result<OpenPlan, OpenRefusal>` with `OpenPlan::{Url(String), Folder(PathBuf), Reveal(PathBuf)}` and `OpenRefusal::{Unsupported, NotFound}`. No network access by the app. |

```ts
type LinkTargetDto = {
  target: string;          // as given (wikilink target without subpath and alias, or decoded Markdown link path)
  kind: 'note' | 'daily' | 'date-missing' | 'unresolved';
  path: string | null;     // vault path (NFC) for 'note' and 'daily'
  title: string | null;    // the target's title (D-73 chip text), null unless resolved
  type: string | null;     // the target's type key, for the type icon
};
```

**Resolution rules** (`Core::resolve_links(from: &str, targets: &[String]) -> Vec<LinkTarget>`, dialect §6, FR-LNK-14):

0. A target `YYYY-MM-DD`: `daily` with the path of `Index::daily_note(date)`, else `date-missing` (D-162).
1. NFC, trim; strip `#…` and `|…` if the UI didn't; compare case-insensitively. A Markdown link path (`Cíl.md`, URL-decoded) is first tried relative to the folder of `from` (D-155).
2. A vault path (with or without `.md`), then an `id`, then a file stem. Several files with the stem: the one in the folder of `from`, else the shortest path, then code-point order (dialect §6). This replaces `Index::resolve_link`'s single-stem map for this command; `resolve_link` keeps its MS2 behaviour.
3. Never by title or alias alone (D-141). Never to `_templates/` or `.trash/` (FR-TPL-07, D-102).
5. Attachment targets (with a non-`.md` extension) aren't sent: R5 placeholders read nothing (D-144).

`note_read` is unchanged. `Core::read_note` keeps recording recency (§10): 3B has no reads that aren't opens (no previews, D-140; embeds are placeholders, D-144).

Commands the fake core must implement (§5): `link_resolve` by the same rules over its in-memory files, `open_external` recording the URL (`FakeCoreHandle.externalOpened(): Promise<string[]>`) and rejecting other schemes with `Unsupported`. Since D-3327 it also records local `file:` URLs, and rejects one whose decoded path starts with `/chybí/` with `NotFound`.

### 11.2 Routes, shortcut, UI state

- **Search with a tag** (D-143): route `search` takes an optional parameter `tag:<key>` (`search/tag:projekt`, key from `tagKey`); the page opens with that tag filter set and an empty text query.
- **Note subpath** (D-140): route `note/<path>` takes an optional fragment `#<heading text>` or `#^<block id>` (`note/Pages/Cíl.md#Druhá kapitola`); `parseRoute` returns it as `fragment`. The view scrolls to it after `note-ready`.
- **Shortcut** (D-146): R4 gets `⌥⌘U` → command `note.toggleSource` (`Toggle Markdown source`, section `view`, `needsVault: true`). On a route without a note it does nothing.
- **R3/R1 changes** as in read-view.md ("R3 and R1 changes"), made with the 3B implementation (D-150).
- **UI state** (D-147): `UiStateDto` gets `propertiesOpen: boolean` (default `true`, a missing field reads as `true`; `version` stays 1).

### 11.3 UI modules the tests use

Paths under `app/ui/src/read/`. L1 tests render these with React Testing Library in the DOM environment; nothing in this folder calls IPC directly (the note page passes data and callbacks in).

```ts
// read/ReadView.tsx: the formatted body (FR-EDT-02)
export function ReadView(props: {
  text: string;                                 // file text from note_read
  path: string;
  links: Map<string, LinkTargetDto>;            // by target, from link_resolve
  onOpen: (path: string, fragment?: string) => void;
  onTag: (key: string) => void;
  onExternal: (url: string) => void;
  onScrollInNote: (fragment: string) => void;
}): JSX.Element;
export function linkTargets(text: string): string[];   // the targets to send to link_resolve (body + frontmatter relations, no attachments), deduplicated in first-seen order

// read/SourceView.tsx (FR-EDT-10)
export function SourceView(props: { text: string; warning?: FrontmatterWarning }): JSX.Element;

// read/properties.ts (FR-TYP-08, D-147)
export type AttrRow = {
  key: string;                                  // 'tags', 'stav', 'cesta' (a date range shows once)
  label: string;                                // catalog text for reserved keys, else the key
  value:
    | { kind: 'text' | 'number'; text: string }
    | { kind: 'checkbox'; checked: boolean }
    | { kind: 'date'; date: string } | { kind: 'datetime'; datetime: string }
    | { kind: 'range'; start: string; end: string }
    | { kind: 'tags'; tags: string[] } | { kind: 'links'; targets: string[] }
    | { kind: 'list'; items: string[] } | { kind: 'review'; value: string }
    | { kind: 'yaml'; source: string };
};
export function attributeRows(doc: Doc): { subtitle: string | null; rows: AttrRow[] };   // order and hiding of D-147

// read/PropertiesStrip.tsx (D-154; not `Properties.tsx`, which collides with `properties.ts` on a case-insensitive disk): subtitle + Properties strip, placed between the title and ReadView
export function Properties(props: { text: string; links: Map<string, LinkTargetDto>; open: boolean; onToggle: () => void; onOpen: (path: string) => void; onTag: (key: string) => void }): JSX.Element | null;

// read/warning.ts (NFR-REL-03)
export type FrontmatterWarning = { kind: 'invalidYaml' | 'notClosed'; line: number };
export function frontmatterWarning(doc: Doc): FrontmatterWarning | null;

// read/callout.ts (FR-EDT-02 AC-3)
export const CALLOUT_TYPES: readonly string[];  // the 13 Obsidian types
export function calloutType(raw: string /* first line: '> [!type]± Title' (D-157) */): { type: string; label: string; fold: '+' | '-' | null; title: string | null };   // aliases mapped, unknown → 'note' with the raw label
```

- **Rendering** goes through `@tegg/doc` `parse` for frontmatter and `markdownTree(body)` (new export, the mdast `parse` builds on, ms1-core §4) (unified/remark with the wikilink, embed, tag, callout, highlight, comment and math plugins of the dialect). It never uses `dangerouslySetInnerHTML` or a raw-HTML plugin: HTML and math nodes become text (D-145). A static rule (L0) fails on `dangerouslySetInnerHTML` and `rehype-raw` in `app/ui/src/**`.
- **Registry** (`shell/registry.ts`): adds `IN_NOTE_PLACEHOLDERS: { id: 'embed-note' | 'embed-image' | 'embed-pdf' | 'embed-other' | 'query' | 'mindmap'; name: string; due: Due; reqs: string[] }[]` equal to R5 (after 4F, 6A and slice MM it holds `query` only, D-431, D-630, D-679; the editor's `placeholder` kinds lose `'mindmap'`, mm-mindmap.md §3.3); `overdue()` includes them (FR-UX-02 AC-13, D-144). `read/InNotePlaceholder.tsx` renders one.
- **Data attributes** for tests: link chips `data-link-kind="note|daily|date-missing|unresolved|external"`; tag chips `data-tag="<key>"`; placeholders `data-placeholder="<id>"`; callouts `data-callout="<type>"`; source lines `data-line="<n>"`.

### 11.4 Accessibility labels (added to §3.7)

| Element | Role | Accessible name |
| --- | --- | --- |
| Note body | `article` | note title |
| Source toggle | `button` with `aria-pressed` | `Show Markdown source` / `Show formatted note` |
| Source view | `region` | `Markdown source` |
| Line number gutter | presentation, `aria-hidden` | — |
| Frontmatter warning | `alert` | catalog message with kind and line |
| Properties strip | `region` | `Properties`; its header `button` `Properties` with `aria-expanded` |
| Subtitle (description) | paragraph, `data-user-content` | — |
| Link chip | `link` | display text; unresolved: description `No note named <target>` |
| Date link without a note | `link`, `aria-disabled` | display text; description `Coming in MS4` |
| Tag chip | `link` | `#<name>` as written |
| External link | `link` | link text; description `Opens in your browser` |
| Callout | `note` | the title or type label; fold toggle `button` with `aria-expanded`, named `Expand <title>` / `Collapse <title>` (D-159) |
| Checklist item checkbox | `checkbox`, `aria-readonly="true"` | item text |
| In-note placeholder | `region` | catalog name of the R5 row |
| Edit (disabled, until 3C) | `button`, `aria-disabled` | `Edit` |
| Deleted-note message | `status` | `This note was moved or deleted` |

### 11.5 Marks and the performance benchmark (NFR-PERF-05 AC-2, D-148)

- `switcher-enter`: written when ⏎ on a switcher result starts a note navigation.
- `note-ready`: written when a note route has painted its formatted view (or source view), all links are resolved, and the title has the focus. Like every mark, at most once per process (ms2-shell §1).
- Gate (D-152): the benchmark runs in its own `qa.config` step; it enforces 112 ms only with `TEGG_PERF_REF=1`, else it reports the p95 and passes.
- Benchmark: `app/e2e/perf_open_note.ts` launches the release test build on the reference vault with `TEGG_PERF_LOG` and `TEGG_EXIT_AFTER=note-ready`, opens the switcher, types the target's title, presses ⏎, and records `note-ready − switcher-enter`; 20 launches, p95 < 112 ms. Target note: the generated vault's longest note, with 10 embeds and 50 links added by `tools/gen-vault --perf-note` (a new flag; the seed-1 vault is otherwise unchanged).

### 11.6 Test layout

- L1: `app/test/read_view.ac.test.ts`, `app/test/properties.ac.test.ts`, `app/test/source_view.ac.test.ts`, R5 in `app/test/in_note_placeholders.ac.test.ts` (D-153; `app/test/shell-tables.ts` gets R5).
- L0: `app/test/static_html.ac.test.ts` (no `dangerouslySetInnerHTML`, no `rehype-raw`).
- L4: `crates/tegg-core/tests/ac_read_view.rs` (`resolve_links` on the fixture, external rename and delete events).
- L5: `app/webkit/read_view.ac.test.ts`; the network check of FR-EDT-02 AC-10 uses Playwright's `page.on('request')` and fails on any non-local host.
- L6: `app/e2e/ms3_read.ac.test.ts` (no-write tour, invalid frontmatter files, relaunch cases) and the benchmark of §11.5.
- Fixture: `tests/fixtures/vaults/read-view/` plus `new-empty/.tegg/` (read-view.md).

---

## 12. Slice 3B.1: back and forward, logo (D-164, D-165)

ACs: [app-shell.md](../acceptance/app-shell.md) FR-NAV-03 AC-1…AC-7 and FR-UX-01 AC-5. Draft, 2026-10-13. No IPC changes.

### 12.1 History (`shell/history.ts`)

```ts
type Entry = { route: Route; scrollTop: number };           // Route includes `fragment` (§11.2)
export function createHistory(): {
  push(r: Route): void;          // drops forward entries; no entry if routeString(r) equals the current one
  back(): Entry | null;          // null when there is nothing back
  forward(): Entry | null;
  canBack(): boolean; canForward(): boolean;
  saveScroll(scrollTop: number): void;   // stores the centre pane's scroll position on the current entry before leaving it
  clear(): void;                 // another vault opened or created
};
```

- One history per window, in memory; nothing is stored (AC-7).
- The shell pushes on every navigation (`go`), not on Back/Forward themselves. Back/Forward show the entry's route and restore its `scrollTop` after `note-ready` (notes) or the route's first paint (other routes); they don't re-apply the fragment (AC-4).
- A note route shown by Back/Forward calls `nav_opened` like any other open (D-138).
- Slice OL (v1-outline.md §4, D-1610): an outline jump adds an entry on the same route (`pushPlace`) carrying the selection
  (`caret`, with `follow` mapping it through later edits, D-112); a step between two entries of the same route happens in
  place (no flush, no remount, no `note_read`, no `nav_opened`, D-1637).

### 12.2 Commands, shortcuts, controls

- Commands `nav.back` (`Go back`, ⌘[) and `nav.forward` (`Go forward`, ⌘]), section `navigate`, `needsVault: true`; they do nothing when there is nothing in their direction. They replace the R3 disabled controls `ctl.back` / `ctl.forward` (R3 and R4 changed, app-shell.md).
- Title-bar buttons `Back` / `Forward` keep their labels and `data-command="nav.back"` / `"nav.forward"`; without history in their direction they are `aria-disabled="true"` with no description (not "Coming in", D-130).
- Mouse: one `mouseup` listener on the window maps `button === 3` to Back and `4` to Forward (and prevents the default), ignored while a dialog is open.
- Two-finger swipe between pages (D-1511, amends D-1168): the shell command `nav_swipe_scroll() → bool` answers macOS's `Swipe between pages` set to scroll with two fingers (`NSEvent.isSwipeTrackingFromScrollEventsEnabled`; `false` off macOS; read-only, main window only). The UI asks it at start and each time the window gets the focus, which is the DOM `focus` event of the page's `window` (WKWebView sends it when the app window becomes key; no Tauri window event is used). While the answer is `false` (or not yet known), wheel events only scroll what is under the pointer and never navigate (D-1168). While it is `true`: a gesture is the `wheel` events until 200 ms pass without one (by the events' `timeStamp`), and its first event decides it. A first event that is mostly vertical (|deltaY| > |deltaX|), carries ⌘ or ctrl (zoom), or has the pointer over an element that scrolls sideways (it or an ancestor has `overflow-x` `auto` / `scroll` and `scrollWidth` > `clientWidth` + 1, at its edges too) or over the graph's drawing (`svg.graph-svg`, full view and panel, which pans, D-1169) makes a gesture that never navigates. Otherwise the gesture's net `deltaX` is summed, and when |net| reaches 120 px the UI goes Back (net < 0, fingers move right) or Forward exactly as the title-bar buttons do, once per gesture: later events of the gesture (momentum) are ignored. Nothing happens when there is no entry that way or while the palette, the New object picker or a dialog is open (AC-6). The listener never prevents an event. The shell's native `nav:mouse` event (the AppKit monitor's `OtherMouseUp` 3 / 4 and navigation swipes, e.g. a three-finger swipe or a mouse utility's Back) still goes back or forward; a page `mouseup` and a native event of one press within 300 ms are one step. Manual check (AC-3, AC-14's setting), L5 FR-NAV-03 AC-8…AC-14.

### 12.3 Logo (D-164)

- *(D-597: the in-app logo assets are removed; the mark lives only in `src-tauri/icons/` for the app icon and the status item.)*
- The button `Tegg: About and Settings` at the bottom left of the sidebar (D-220, §12.5) shows the text `__TEGG_VERSION__` (D-597, D-1512): a Vite `define` set at build time from `versionLabel(process.env.TEGG_VERSION)` in `app/ui/src/version.ts`. `versionLabel(version: string | undefined): string` returns `v<version>` when `version` is `MAJOR.MINOR.PATCH` (each part `0` or a number without a leading zero), else `dev`. Its `aria-label` stays `Tegg: About and Settings`.

### 12.5 Vault switcher and logo menu (D-219, D-220)

- IPC `vault_recent() -> RecentVaultDto[]` with `RecentVaultDto = { name: string, path: string, exists: boolean }`, most recent first, at most 9. The list lives in Application Support next to the last-opened vault file (`tegg-vault`, `Vault::recent(&dirs)`); `vault_open` and `vault_create` record the vault first on success (NFC-normalized path, no duplicates). `vault_open` of the open vault is not called by the UI.
- IPC `app_about()` shows the standard macOS About panel (no other effect).
- Commands: `vault.recent.<n>` (n = 1…9, title `Open recent vault <n>`, keys `⌃⌘<n>`, `needsVault: true`), `vault.openFolder` (`Open folder as vault…`), `vault.create` (existing), `goto.settings/vault`; logo menu items run `app.about` and `goto.settings/appearance` (`⌘,` unchanged).
- Vault colour: `vaultColor(path)` in `shell/vaultColor.ts` = `VAULT_COLORS[fnv1a32(nfc(path)) % VAULT_COLORS.length]`, with `VAULT_COLORS` the type colour names of `theme/tokens.ts` (`blue`, `green`, …); the dot uses `var(--type-<name>)`, so it follows the theme.
- Both menus: Arrow keys move, Enter/Space choose, Esc or a click outside closes and returns focus to the opener.

### 12.6 Removing vaults from the list (D-3609; FR-VLT-01 AC-36…AC-42)

```rust
// tegg-vault
pub struct ListedAt { pub path: PathBuf, pub index: usize }              // as spelled in the list, its place before the removal
impl Vault {
    /// Takes `paths` (compared after NFC) off the recent-vaults list, and the last opened vault when it names one of them.
    pub fn unlist(dirs: &AppDirs, paths: &[PathBuf]) -> io::Result<Vec<ListedAt>>;   // what was listed, by index
    /// Puts them back at their places; one that is listed meanwhile is left where it is.
    pub fn relist(dirs: &AppDirs, entries: &[ListedAt]) -> io::Result<()>;
}
```

- IPC on both platforms: `vault_recent_remove { paths: string[] } -> RecentPlaceDto[]` with `RecentPlaceDto = { path: string, index: number }`, and `vault_recent_restore { entries: RecentPlaceDto[] } -> null`. `vault_recent_remove` refuses the whole call with `Open` when a path is the open vault, and with `Synced` when it is a vault in Tegg's own storage (android-sync §28). Neither touches a vault folder.
- The × is a `button` `Remove <name> from the list` beside its `menuitemradio`, both in a `role="none"` row (a control can't be nested in a menu item); it isn't in the arrow keys' order, and ⌫/⌦ on the radio does the same. The row's `Undo` line is a `role="status"` after the last vault, before the separator.
- `data-command`: `vault.remove` (×), `vault.undoRemove` (`Undo`), `vault.removeMissing` (the item, and the palette's `Remove vaults not found`, `needsVault: true`).
- Catalog: `vault.remove` = `Remove {name} from the list`; `vault.removed` = `Removed “{name}” from the list`; `vault.removedCount` = `Removed {count} vault(s) from the list`; `vault.undoRemove` = `Undo`; `vault.removeMissing` = `Remove {count} vaults not found`; `cmd.removeMissingVaults` = `Remove vaults not found`. The ×'s tooltip is `vault.removeTip` = `Remove from list`.
- Fake core (L5): `vault_recent_remove` and `vault_recent_restore` change `recent` with these rules; neither counts as a vault write.

### 12.7 The window's size and position (D-3618; FR-UX-02 AC-27…AC-30)

`app/src-tauri/src/winframe.rs`, `pub mod winframe` of `tegg_app_lib`; the functions below are pure apart from the one file and compiled on every target, the wiring to the window is desktop-only. No IPC command and no UI part.

```rust
pub const FILE: &str = "window-state.json";            // in the Application Support root (AppDirs.root)
pub const DEFAULT_SIZE: (f64, f64) = (1280.0, 800.0);
pub const MIN_SIZE: (f64, f64) = (800.0, 500.0);

/// Points, from the top left of the main display; y grows downwards. File: {"x":…,"y":…,"width":…,"height":…}
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Frame { pub x: f64, pub y: f64, pub width: f64, pub height: f64 }
/// `bounds`: the whole display; `work`: without the menu bar and the Dock.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Display { pub bounds: Frame, pub work: Frame }

/// None: missing, unreadable, not finite, or a width or height of 0 or less.
pub fn load(root: &Path) -> Option<Frame>;
/// Ok(false): the file already holds this frame and isn't written.
pub fn save(root: &Path, frame: &Frame) -> io::Result<bool>;
/// AC-28. `displays[0]` is the main display; with no displays the frame is returned with the minimum size applied.
pub fn place(saved: Frame, displays: &[Display]) -> Frame;
```

- `place`, in order: raise the size to `MIN_SIZE`; (a) wholly on the displays' `bounds` together: unchanged; (b) the title bar (the frame's top 44 pt) overlaps some display's `work` by at least 100 pt in width and 20 pt in height, and the frame is no wider and no higher than that display's `bounds`: unchanged; (c) no overlap with any display: centred in `displays[0].work`, the size limited to it; (d) otherwise: the size limited to the `work` of the display with the largest overlap, then moved by the smallest distance that puts it inside. A work area smaller than `MIN_SIZE` keeps `MIN_SIZE` and the work area's top left corner.
- With no stored frame the window has `DEFAULT_SIZE`, limited to and centred in `displays[0].work`. On equal overlaps in (d) the earlier display wins. `save` creates a missing root folder.
- The main window is built with the placed frame, so it never jumps after it appears. A hidden login launch (D-547) uses it too.
- While the app runs, a move or resize stores the frame within 1 s, at most twice a second; a normal quit stores it once more. In full screen nothing is stored.

### 12.4 Tests

- L1: `app/test/history.ac.test.ts` (history semantics), `app/test/logo.ac.test.ts` (assets).
- L5: `app/webkit/history.ac.test.ts` (AC-1, AC-2, AC-4…AC-7, logo AC-5).
- L6: the relaunch part of AC-7 in `app/e2e/ms3_shell.ac.test.ts`.

---

## 13. Slice 3C: editor and autosave (D-173…D-193)

ACs: [docs/acceptance/editor.md](../acceptance/editor.md) and its tables R6–R9. Where this section and those ACs disagree, the ACs win. Draft, 2026-10-13.

### 13.1 Core change from D-175 (ms1-core §3.2, ms2-core §3)

- `FileVersion` keeps `{ mtime_ns, size, hash }`, but **version equality is `size` + `hash`** (`FileVersion::same_content(&self, other) -> bool`). `mtime_ns` only decides whether the file must be re-read and re-hashed.
- `Vault::write(path, bytes, base)`, in order: (1) disk bytes equal `bytes` → `Unchanged` (no write, even if `base` is stale); (2) disk `same_content` as `base` → write, also when only the mtime differs; (3) else `Conflict { disk }`; missing file with `base: Some` → `Gone`. `base: None` unchanged (ms1-core §3.2).
- ms1-core §3.2's doc comment and data-safety FR-SYN-03 AC-7's wording ("mtime + size + hash") change with it; a red L4 test (`fr_syn_03_ac16_…`, editor.md FR-SYN-03 AC-16) comes first. The MS1 test that expects `Conflict` on an mtime-only change, if any, needs an `AC-Test-Change` approval.
- `Core::read_note` additionally returns `utf8: bool` (D-180): `false` when the bytes aren't valid UTF-8. `Core::write_note` refuses a path whose last read had `utf8: false` with `CoreError::NotUtf8` (defence in depth; the UI never sends it).

### 13.2 IPC added or changed in 3C

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `note_read` | `path` | `{ text, version, utf8 }` | `utf8` new (D-180). `text` is decoded with U+FFFD for bad bytes, for display only. |
| `note_write` | `path`, `text`, `base: VersionDto \| null` | `{ outcome: 'written' \| 'unchanged', version: VersionDto }` | `Core::write_note` (encoded by `@tegg/doc` `encode`). Errors: `Conflict` (payload `ConflictDto`, and the `note:conflict` event), `Gone`, `NotUtf8`, `Io`. Writes to one path are serialized in the core; the UI also never has two in flight per note (editor.md FR-EDT-08 AC-6). |
| `note_create_exact` | `path`, `text` | `VersionDto` | For `Keep both` (D-176): creates exactly `path` with `RENAME_EXCL`, error `NameTaken` (the UI then appends ` (2)`…). Never sanitizes, never replaces. |
| `note_trash` | `path`, `base: VersionDto` | `string` (trash path) | `Vault::trash` after a base check (`Conflict` if the file changed). Used only by the Conflicts view (D-177). |
| `index_tags` | — | `TagDto[]` | D-185: every tag key of indexed objects (frontmatter `tags` + inline), templates and `.trash/` excluded; `spelling` = most frequent written form, ties by code point. Read-only. |
| `index_conflicts` | — | `ConflictRowDto[]` | `Core::conflicts()` (ms2-core §2.3) with versions. Updated content is signalled by `vault:changed`; the UI calls it again. |

```ts
type VersionDto = { mtimeNs: string; size: number; hash: string };  // mtimeNs as decimal string (i128); hash hex BLAKE3
type ConflictDto = { path: string; mine: string; theirs: string; theirsVersion: VersionDto };  // texts decoded
type TagDto = { key: string; spelling: string; count: number };
type ConflictRowDto = {
  kind: 'duplicateId' | 'possibleCopy' | 'nameNormalization';
  primary: string;                       // the file links resolve to (left in the compare)
  others: string[];
  versions: Record<string, VersionDto>;  // for every path above
};
```

- **Event `note:conflict`** payload becomes `ConflictDto` (was `{ path }`, ms2-shell §2). It is emitted on every `Conflict` result of `note_write`.
- **Resolving conflicts (D-177)** is composed in the UI from these commands, no job: `Keep left` = `note_trash(other, base)`; `Keep right` = `note_write(primary, otherText, primaryBase)` then `note_trash(other, otherBase)`; merge `Done` = `note_write(primary, draft, primaryBase)` then `note_trash`; `Give the copy a new id` = `@tegg/doc` `setAttribute(id)` + `note_write(copy, …, copyBase)`. A `Conflict` at any step stops the rest and reloads the row (editor.md FR-SYN-04 AC-11).
- No restore point (D-57) for these: each touches one or two files and the trash keeps the removed one.

### 13.3 `@tegg/editor` (`packages/editor`, D-83 port of S2)

Pure TypeScript + TipTap/ProseMirror; no Tauri, no `app/` imports (AR-03 AC-2), no imports from `spikes/` (L0). L1 tests import it directly.

```ts
export type Now = () => string;                    // ISO date-time with offset, injected
export interface EditorOptions {
  text: string;                                    // from note_read
  element?: HTMLElement;                           // omitted in headless L1 tests
  now: Now; newId: () => string;                   // for touchModified / ensureIdentity (D-174)
  resolve?: (targets: string[]) => Promise<LinkTargetDto[]>;  // link chips (§11.1)
  suggest?: { links(q: string): Promise<SwitcherItemDto[]>; tags(): Promise<TagDto[]> };
  onChange?: (dirty: boolean) => void;
}
export interface TeggEditor {
  view: import('prosemirror-view').EditorView;
  /** Bytes to save, or null when nothing changed (no write, FR-SYN-06). Runs reconcile + verify (ADR 0002 §4–5),
   *  then ensureIdentity and touchModified. Throws `VerifyError` when every escalation fails (NFR-REL-03 AC-9). */
  save(): Promise<string | null>;
  markSaved(text: string): void;                   // the text now on disk becomes the new original
  reload(text: string): void;                      // external change: keeps caret per D-112/D-191, clears history (D-178)
  readonlyBlocks(): number[];                      // source-block indices (normalization guard, D-181)
  commands: {                                      // one function per R6/R8 action, for L1 and the palette
    turnInto(kind: string, opts?: { level?: number; calloutType?: string }): boolean;
    toggleMark(mark: 'bold' | 'italic' | 'strike' | 'code' | 'highlight'): boolean;
    moveBlock(dir: 'up' | 'down'): boolean; duplicateBlock(): boolean; deleteBlocks(): boolean;
    selectBlock(): boolean; extendBlockSelection(dir: 'up' | 'down'): boolean;
    toggleChecklist(): boolean;                    // one-character patch (D-192)
    insertLink(target: LinkChoice): boolean; insertTag(spelling: string): boolean;
    pasteText(text: string, plain?: boolean): boolean; pasteHtml(html: string): boolean;
    tableAction(a: 'addRowBelow' | 'addColumnRight' | 'deleteRow' | 'deleteColumn'): boolean;
    undo(): boolean; redo(): boolean;
  };
  destroy(): void;
}
export type LinkChoice = { path: string; title: string; viaAlias?: string; fromPath: string; stemResolves: boolean; wikilink?: boolean /* keep `[[…]]`: no path names the target (D-3225) */ };
export function createEditor(opts: EditorOptions): TeggEditor;
/** D-184: the wikilink text to insert for a chosen object. */
export function linkText(c: LinkChoice): string;   // 'Cíl', 'Cíl|Reading list', 'Quick Notes/Dvojník|Dvojník'
export function slashItems(): { id: string; group: 'objects' | 'blocks' | 'media' | 'advanced'; label: string; due?: Due }[];  // = R6
export class VerifyError extends Error {}
/** The operations of the S2 property test (`spikes/s2-editor/test/edit.test.ts`), ported for FR-FMT-07 AC-10/AC-11. */
export const OPERATIONS: readonly string[];
export function applyOperation(ed: TeggEditor, op: string, block: number): boolean;
```

- The note page owns autosave (`app/ui/src/edit/autosave.ts`): debounce with a 1 s maximum wait (D-179), one write in flight per note, pauses while a composition is active (editor.md FR-EDT-08 AC-12), flushes on route change, vault change, source toggle, window close and quit (the shell asks the page to flush before closing and waits up to 2 s, then the D-179 quit dialog).
- `save()` runs in a Web Worker in the app (architecture §5.2); in L1 it runs inline.

### 13.4 Marks, routes, registry

- `note-ready` (§11.5) is redefined: the note route has painted the **editor**, it is editable, links are resolved and the title has the focus (NFR-PERF-05 AC-4). For read-only files (NFR-REL-03 AC-6…AC-8) it is written when the read or source view is painted.
- New mark `note-saved`: written after each successful `note_write` from the editor (L6 waits on it; at most once per process like every mark, so L6 waits on the file instead after the first).
- `TEGG_PERF_LOG` also enables the latency probe: one line per keystroke `{"mark":"key","frame":<n>,"ms":<float>}` (NFR-PERF-06 AC-3).
- R1/R3/R4 changes as in editor.md; R6 is `SLASH_ITEMS` in `shell/registry.ts` (included in `overdue()`), its 19 static rows in new-object-menu.md R234's order (Blocks with `mindmap` after `checklist`, Objects, Media, Advanced `query` then `blockEmbed`; no `task` row, D-2611); the menu adds the computed New object group (`app/ui/src/edit/slashMenu.ts`, [new-object-menu.md](new-object-menu.md) §2), never registry rows; R8 commands have ids `edit.<name>` (`edit.undo`, `edit.bold`, `edit.moveBlockUp`, `edit.blockMenu`, `edit.pastePlain`, `edit.saveNow`, …), section `edit`, `needsVault: true`. `goto.conflicts` exists already (R1).
- Sidebar entry `Conflicts` (D-177): a `link` with `data-command="goto.conflicts"`, only while `index_conflicts` is non-empty.

### 13.5 Accessibility labels (added to §3.7)

| Element | Role | Accessible name |
| --- | --- | --- |
| Editor body | `textbox`, `aria-multiline="true"` | `Note body` |
| Title field | `textbox` | `Title` |
| Save state | `status` (polite) | `Save state`; text from R9 |
| Block buttons | `button` | `Add block below`, `Drag to move, click for block menu` |
| Block menu | `menu` | `Block actions`; items `Turn into` (with `Mindmap` after `Checklist` from slice MM, D-685, D-768), `Callout type` (the 13 `CALLOUT_TYPES` then `mindmap`, D-680), `Duplicate`, `Delete`, `Copy link to block` (disabled), `Turn into object` (disabled), `Add row below`, `Add column right`, `Delete row`, `Delete column` |
| Selected block | element with `data-block-selected` | — |
| Source block | `group` | `Source block` |
| Slash menu | `listbox` | `Insert block`; empty state `No matching blocks` |
| Formatting toolbar | `toolbar` | `Formatting`; `button`s `Bold`, `Italic`, `Strikethrough`, `Inline code`, `Highlight`, `Link`, `Turn into object` (disabled), with `aria-pressed` |
| Link field | `combobox` | `Link`; button `Remove link` |
| Link suggestions | `listbox` | `Link suggestions`; last option `Create "<query>"` |
| Tag suggestions | `listbox` | `Tag suggestions`; last option `Create tag "<query>"` |
| Merge dialog | `dialog`, `aria-modal` | `Note changed outside Tegg`; buttons `Keep mine`, `Keep theirs`, `Keep both`, `Compare` |
| Compare | `region` | `Compare versions`; columns `Your version` / `Version on disk` (dialog) or the two paths (Conflicts view); changed lines `data-diff="changed"` |
| Deleted alert | `alert` | `This note was deleted outside Tegg`; buttons `Restore file`, `Discard` |
| Save failure | `alert` | catalog message; button `Try again` (Io) or `Undo` (verification) |
| Quit dialogs | `dialog` | `Quit without saving?` (`Cancel`, `Quit anyway`); `Quit and keep both versions?` |
| Read-only warnings | `alert` | `This file isn't valid UTF-8`; `This note opened read-only because the editor couldn't load it` |
| Paste notice | `status` | `Pasting images comes in MS6` |
| Conflicts list | `list` | `Conflicts`; rows are `link`s; actions `Keep left`, `Keep right`, `Merge…`, `Done`, `Cancel`, `Give the copy a new id` |

### 13.6 Test hooks (only with `TEGG_TEST=1`, and in the L5 build)

- `window.__TEGG_TEST__.editor` (read-only accessors): `text(): string` (current serialized-would-be text without saving), `dirty(): boolean`, `historyDepth(): number`.
- `window.__TEGG_TEST__.faults = { editorLoad?: boolean; verify?: boolean }`: set before opening a note; `editorLoad` makes `createEditor` throw (NFR-REL-03 AC-8), `verify` makes `save()` throw `VerifyError` after escalation (AC-9).
- The clock: the UI takes "now" only from `Date.now()` and the time zone from `Intl`, so Playwright `clock` and `timezoneId` control `modified` (FR-FMT-02 AC-6). L6 uses the system clock.
- L6 helper `app/e2e/helpers/external.ts`: a separate process that writes, renames, deletes and polls vault files (FR-SYN-02 AC-6, FR-SYN-03 AC-12…AC-20).

### 13.7 Fake core additions (§5)

`installFakeCore` implements `note_write`, `note_create_exact`, `note_trash`, `index_tags`, `index_conflicts` by the rules above, with versions computed like the core (size + a hash of the bytes; mtime a counter), and the `note_read` `utf8` flag (files given as `Uint8Array` may be invalid UTF-8). `FakeCoreHandle` gains:

```ts
  setFile(path: string, text: string | Uint8Array | null, opts?: { silent?: boolean; sameBytesTouch?: boolean }): Promise<void>;
    // silent: change without vault:changed (FR-SYN-03 AC-14); sameBytesTouch: new mtime, same bytes (AC-16)
  renameFile(from: string, to: string, opts?: { silent?: boolean }): Promise<void>;
  writeControl(c: { delayMs?: number; fail?: 'Io' | null; hold?: boolean }): Promise<void>;
    // delay or fail every note_write; hold queues writes until release()
  release(): Promise<void>;
  writesTo(): Promise<string[]>;                     // paths of successful writes, in order
  setConflicts(rows: ConflictRowDto[]): Promise<void>; // e.g. a nameNormalization pair (APFS can't hold one)
```

### 13.8 Test layout

- L0: `app/test/static_spikes.ac.test.ts` (new in 3C, D-83): no file under `app/` or `packages/` imports from `spikes/` or uses the `@core` alias.
- L1: `packages/editor/test/*.ac.test.ts` (FR-EDT-01…-15 transactions, FR-FMT-07 AC-10, the probe); L2 `packages/editor/test/property.ac.test.ts` (FR-FMT-07 AC-11); `app/test/editor_registry.ac.test.ts` (R6, R8, FR-UX-03 AC-13).
- L4: `crates/tegg-core/tests/ac_editor.rs` (D-175 write rule, `utf8`, `index_tags`, conflicts, NFD path write, rename identity).
- L5: `app/webkit/editor*.ac.test.ts`, `app/webkit/conflicts.ac.test.ts`; benchmark `app/webkit/perf_typing.ts` (NFR-PERF-06 AC-4).
- L6: `app/e2e/ms3_editor.ac.test.ts` (flush on quit, chmod failure, NFD file, kill cycles nightly, readers), benchmarks `app/e2e/perf_typing.ts` and the §11.5 one; 60 Hz per D-190.
- Fixtures: `tests/fixtures/vaults/editor/`, `tests/fixtures/vaults/conflicts/`, `tests/fixtures/editor/paste/` (each plus `new-empty/.tegg/`).

### 13.9 Points raised by this section (accepted 2026-10-13: AP-138…AP-141 → D-194…D-197)

| # | Point | Proposal |
| --- | --- | --- |
| AP-138 | **`Keep both` needs an exact-path create.** `note_create` sanitizes a title and picks a free name in a type folder (ms2-core `create_note`); `Keep both` (D-176) must create `<stem> (conflict …).md` in the note's own folder with the note's `id`. | Add `note_create_exact(path, text)` (§13.2) on `Vault::create_file`'s `RENAME_EXCL` path; on `NameTaken` the UI appends ` (2)`… itself. |
| AP-139 | **Trashing from the UI.** No IPC command trashes a file before MS6's trash view, but the Conflicts view (D-177) must move one file to `.trash/`, and a file changed since the compare must not be trashed. | Add `note_trash(path, base)` with a base check, used only by the Conflicts view until MS6 generalizes it. |
| AP-140 | **Flushing on quit has no time limit.** FR-EDT-08 AC-3 requires the flush; a hung write would block quitting forever. | The shell waits up to 2 s for the page's flush; on timeout or failure it shows the D-179 `Quit without saving?` dialog. |
| AP-141 | **`note-saved` can only be a once-per-process mark** (ms2-shell §1 rule), so L6 can't wait on later saves with it. | Keep the once-only rule; L6 waits on file content for later saves (as written in §13.4). Alternative: allow repeatable marks with a counter suffix. |


### 13.10 Clarifications from the red tests (accepted 2026-10-13: AP-142…AP-157 → D-198…D-213)

- **D-198 Core signatures for 3C.** `Core::read_note` → `NoteRead { bytes, version, utf8 }`; `Core::tags() -> Vec<TagInfo>`; `Core::create_exact(path, bytes) -> Result<FileVersion>`; `Core::trash_note(path, base) -> Result<String>` (AP-142).
- **D-199 Latency probe.** `createLatencyProbe({ nextFrame, log }) → { keydown(), painted() }` in @tegg/editor; L5 switch `window.__TEGG_TEST__.latencyProbe`; reports `perf_mark {mark:'key',frame,ms}` (AP-143).
- **D-200 Already-green L4 checks.** Added as regression tests in the build commit (AP-144).
- **D-201 `stemResolves`.** `LinkChoice.stemResolves` is renamed `stemResolves`: the stem resolves to that file from `fromPath` (AP-145).
- **D-202 Conflict error shape.** `note_write` Conflict error is `{kind:'Conflict', message, path, mine, theirs, theirsVersion}` (AP-146).
- **D-203 Switcher created date.** `SwitcherItemDto` gains `created: string \| null` (AP-147).
- **D-204 Clipboard in L5.** L5 dispatches synthetic clipboard events; ⇧⌘V = keys then a paste event (AP-148).
- **D-205 Unsaved-content equality.** FR-SYN-03 AC-16 compares disk with the editor's `text()` (AP-149).
- **D-206 Foldable fixture callout.** Deset bloků's callout becomes `[!tip]+` (AP-150).
- **D-207 NFC/NFD pair in the fake.** Fake core stays NFC; FR-SYN-04 AC-12 keep results are checked in L6/L4 only (AP-151).
- **D-208 `index-idle` mark.** A repeatable `index-idle` perf mark under `TEGG_PERF_LOG` when the index queue drains (AP-152).
- **D-209 ⌘↩ title.** `Open link or toggle checklist item` (AP-153).
- **D-210 Command context route.** `commands(ctx)` gets `ctx.route: { id, path? }` (AP-154).
- **D-211 Editor test assumptions.** `readonlyBlocks()` returns @tegg/doc block indices; editor top-level nodes map 1:1 to body blocks; title is outside the editor document; L1 `faults` read from `globalThis` (AP-155).
- **D-212 Typing perf note in L5.** L5 uses a synthetic 5,000-word Czech note; the reference-vault note is used in L6 (AP-156).
- **D-213 Quit dialogs.** Quit and window-close dialogs are tested in L6 only (AP-157).

### 13.11 Decisions while building 3C (accepted 2026-10-13: AP-158…AP-160 → D-214…D-216)

- **D-214 Editor package and the DOM.** AR-03 AC-2's DOM clause applies to the platform-neutral packages (`packages/doc`); `packages/editor` is a UI package and may use the DOM; it still never imports `@tauri-apps/*` or `app/` (AP-158).
- **D-215 3B tests after 3C.** The 3B read-view WebKit tests run against the read view through the test-only switch `window.__TEGG_TEST__.readView` (the read view ships as the fallback, D-117); the editor's matching look is FR-EDT-02 AC-16; 3B-only assertions (the disabled Edit control) are retired (AP-159).
- **D-216 `read_note_info`.** D-198 amended: `Core::read_note` keeps its tuple; `Core::read_note_info` returns `NoteRead { bytes, version, utf8 }` (AP-160).
- Test hook (D-215): `window.__TEGG_TEST__.readView = true` before a note opens shows it in the read view (read-only, `Save state` `Read-only`, no alert).

---

## 14. Slice 3D: types and attributes (D-221…D-244)

ACs: [docs/acceptance/types.md](../acceptance/types.md) and its tables R10–R14. Where this section and those ACs disagree, the ACs win and this section is corrected before the red tests. Written per D-241 (AP-181). Draft, 2026-10-14.

**Split of work (D-82, ADR 0003).** Type files (`.tegg/types/*.yml`, YAML, not notes) are parsed, checked and line-patched by the new Rust crate `tegg-schema`; the core writes them. Note bytes (attribute edits, type changes, new objects) are produced only by `@tegg/doc` in the UI and written with `note_write` / `note_create`, as in 3C. The rules the UI needs before it calls the core (value validity, input parsing, key derivation, name and folder rules, type matching) live in the new TypeScript package `@tegg/schema` (`packages/schema`), which mirrors `tegg-schema`'s rules; both are checked against one corpus (§14.9). The fake core (L5) uses `@tegg/schema` and `@tegg/doc` and implements the type-file patch rules of §14.1.4 in test code.

### 14.1 `tegg-schema` (new crate, `crates/tegg-schema`)

Depends only on `tegg-format` and a YAML 1.2 parser (`yaml-rust2`, already used by the core); no file system, no index (AR-03). Added to the workspace `members` and to `qa.config.json` (cargo test of the crate).

#### 14.1.1 Model

```rust
pub const CURRENT_VERSION: u32 = 1;                         // AR-07 AC-1
pub const TYPES_DIR: &str = ".tegg/types";
/// The first line of every type file Tegg writes (as new-empty, D-99).
pub const HEADER: &str = "# Tegg type definition (FR-TYP-01, FR-STO-06, D-90). Edit it in Tegg's type settings.\n";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AttrType {
    Text, LongText, Number, Checkbox, Date, DateTime, DateRange, Select, MultiSelect, Url, Email, Relation, // R10
    File, Color, Recurrence,           // system-only, read-only in the panel (FR-TYP-02 AC-4)
    Other(String),                     // e.g. `rating`: kept, shown read-only (FR-TYP-02 AC-5)
}
impl AttrType {
    pub const OFFERED: [AttrType; 12];             // R10 order: the `Type` control's list (FR-TYP-02 AC-1)
    pub fn parse(s: &str) -> AttrType;             // R10 `type` strings: `text`, `long-text`, …, `relation`
    pub fn as_str(&self) -> &str;
    pub fn editable(&self) -> bool;                // the 12 R10 types
}

#[derive(Debug, Clone, PartialEq)]
pub struct OptionDef { pub label: String, pub color: Option<String>, pub extra: Vec<(String, serde_json::Value)> } // `extra`: e.g. Task's `state`, kept

#[derive(Debug, Clone, PartialEq)]
pub struct AttrDef {
    pub key: String, pub name: String, pub r#type: AttrType,
    pub default: Option<serde_json::Value>, pub required: bool, pub options: Vec<OptionDef>,
    pub to: Option<Vec<String>>,       // Relation: allowed type keys; None = any type
    pub multiple: bool, pub description: Option<String>,
    pub built_in: bool,                // a system type's attribute present in its built-in default (FR-TYP-06 AC-2)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Review { Off, On, Locked }     // `review: false | true | locked`

#[derive(Debug, Clone, PartialEq)]
pub struct TypeFile {
    pub key: String,                    // file stem, NFC (D-221: fixed at creation)
    pub declared_version: Option<i64>,  // None = missing (read as 1, D-235)
    pub name: String, pub plural: String, pub system: bool, pub folder: String,
    pub icon: String, pub color: String,  // as written; display fallback is the UI's (R14)
    pub description: Option<String>, pub review: Review, pub preview: Vec<String>,
    pub template: Option<String>,       // vault path of the default template (D-232)
    pub attributes: Vec<AttrDef>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Readability {
    Ok,
    Newer(i64),                                   // version > CURRENT_VERSION: read, never written (AR-07 AC-3)
    Invalid { message: String, line: usize },     // 1-based file line (AR-07 AC-4)
}

#[derive(Debug, Clone, PartialEq)]
pub struct Parsed {
    pub def: TypeFile,                  // for Invalid: defaults with name = plural = key
    pub readability: Readability,
    pub preview_ignored: Vec<String>,   // preview keys that are neither attributes nor universal (FR-TYP-11 AC-2)
}

/// Never fails and never writes (NFR-REL-03). `text` is the file's UTF-8 text; not UTF-8 → Invalid at line 1.
pub fn parse(key: &str, text: &str) -> Parsed;
/// The built-in default file of a system type (byte-equal to `new-empty/.tegg/types/<key>.yml`), else None (D-90).
pub fn builtin(key: &str) -> Option<&'static str>;
pub const SYSTEM_KEYS: [&str; 7];      // page, task, quick-note, daily-note, tag, image, pdf
/// R11, byte-equal to `tests/fixtures/vaults/new-starter/` (D-238): (vault path, bytes), type files then templates.
pub const STARTER_FILES: &[(&str, &[u8])];
```

**Validity of a file** (AR-07 AC-4): `Invalid` when the YAML doesn't parse (line of the error; an unclosed quote points at the line that opens it, as `@tegg/doc`), the top level isn't a mapping, `version` is present but not a plain positive integer (`0`, `"1"`, `1.5` are invalid), `attributes` isn't a list, an item lacks a string `key` or `type`, or two items share a key. Missing other fields fall back without being invalid: `name` → key, `plural` → name, `folder` → plural, `icon` → `file-text`, `color` → `gray`, `review` → off, `preview` → `[]`, `system` → whether the key is a system key. Unknown keys and comments are ignored when reading and kept when writing.

#### 14.1.2 Keys and rules

```rust
/// D-96 / D-239: NFC, trim, lower case, each whitespace run as `-`. `Quick Note` → `quick-note`.
pub use tegg_format::type_key;          // new in tegg-format, used by the index too (§14.2.4)
/// D-223: as type_key, then characters other than letters (any script), digits, `-` and `_` removed,
/// leading characters that aren't letters removed. `Telefon do práce` → `telefon-do-práce`.
pub fn derive_attr_key(name: &str) -> String;

pub struct TypeNames<'a> { pub key: &'a str, pub name: &'a str, pub folder: &'a str, pub is_self: bool }
pub fn check_type_name(name: &str, plural: &str, others: &[TypeNames], undefined_ok: bool) -> Result<String /* key */, RuleError>;
pub fn check_folder(folder: &str, others: &[TypeNames]) -> Result<String /* NFC, no trailing / */, RuleError>;
pub fn check_attr_key(key: &str, def: &TypeFile, new_type: &AttrType) -> Result<(), RuleError>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RuleError {
    Empty { field: Field },               // name, plural, folder, attribute key/name, option label
    ForbiddenChar { field: Field },       // `/ : \ * ? " < > | # ^ [ ]` or a control character (D-52, D-68)
    KeyTaken,                             // type key equals another type's key, system types included (case-insensitive, NFC)
    KeyTooLong,                           // key > 200 UTF-8 bytes (D-51)
    FolderTaken,                          // equals another type's folder (case-insensitive, NFC)
    FolderInvalid,                        // absolute, `..`, segment starting with `.`, `_templates`, `_attachments`, `.trash`, `.tegg` or under them
    ReservedKey { key: String },          // FR-TYP-15, any case
    AttrKeyTaken, AttrKeyInvalid, RangeCollision,   // D-223
    OptionEmpty, OptionDuplicate,         // D-227 (case-insensitive, NFC)
    OptionUsed { label: String },         // renaming an option used by an object (D-227); checked by the core
    PreviewFull,                          // more than 4 preview keys (FR-TYP-11 AC-1)
}
pub enum Field { Name, Plural, Folder, AttrKey, AttrName, OptionLabel }
```

- Type names (FR-TYP-01 AC-3, D-222): Name and Plural non-empty after trim, no forbidden character; key = `type_key(name)` unique, ≤ 200 bytes; the default folder (= Plural) passes `check_folder`. A key equal to a `type` value used only by objects (no file) is allowed (D-121, D-222).
- Folders (FR-TYP-01 AC-5): relative, `/`-separated, NFC, no empty segment, each segment without forbidden characters; nested allowed.
- Attribute keys (FR-TYP-03 AC-2, D-223): non-empty; only letters (Unicode `L`), digits (`N`), `-`, `_`; starts with a letter; not reserved; not equal to another attribute key of the type; for a date range `x` neither `x-start` nor `x-end` exists, and no new key equals `<range>-start`/`-end` of an existing date range.

#### 14.1.3 Value validity (R10 "Valid when read", D-231)

```rust
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Validity { Empty, Valid, Invalid { items: Vec<usize> } }   // items: invalid list positions (Multi-select, multiple Relation); empty = the whole value
/// `fm` is the note's frontmatter as JSON (the index's `attributes` form). Date range reads `<key>-start` / `<key>-end`.
pub fn validate(attr: &AttrDef, fm: &serde_json::Map<String, serde_json::Value>) -> Validity;
```

Empty = key absent, `null`, `""` or `[]` (empty is never invalid, D-231). Rules exactly as R10's last column: Number = a JSON number (from an unquoted YAML int/float); Checkbox = JSON bool; Date = string `YYYY-MM-DD` that is a calendar date; Date-time = RFC 3339 with offset or `Z`; Date range = each present half valid, end ≥ start, a half may be missing; Select = string equal to an option label (NFC, exact); Multi-select = list (a single string counts as a one-item list) of option labels; URL = absolute `http`/`https`; Email = `local@domain`, a dot in the domain, no whitespace; Relation = a string `[[…]]` (or a list of them when `multiple`; a single value when not multiple, else Invalid); Text and Long text = any scalar. Types not in R10 are always `Valid` (read-only). Whether a relation's target has an allowed type is not validity; it is the UI's `Not a <Type>` warning (FR-EDT-07 AC-6).

#### 14.1.4 Writing type files (D-235, AR-07 AC-1, AC-5, AC-6)

```rust
pub fn new_type_file(name: &str, plural: &str) -> String;   // canonical file; Čajovna → tests/fixtures/types/expected/čajovna.yml
pub fn serialize(def: &TypeFile) -> String;                 // canonical write of a whole definition (AR-07 AC-6, D-90 default files)

pub enum TypeOp {
    SetName(String), SetPlural(String), SetFolder(String), SetIcon(String), SetColor(String),
    SetDescription(Option<String>), SetReview(bool), SetPreview(Vec<String>),
    AddAttribute(AttrDef), UpdateAttribute { key: String, change: AttrChange }, RemoveAttribute(String),
    MoveAttribute { key: String, to: usize },
}
#[derive(Default)]
pub struct AttrChange {
    pub name: Option<String>, pub r#type: Option<AttrType>, pub default: Option<Option<serde_json::Value>>,
    pub required: Option<bool>, pub options: Option<Vec<OptionDef>>, pub to: Option<Option<Vec<String>>>,
    pub multiple: Option<bool>, pub description: Option<Option<String>>,
}
pub struct PatchContext<'a> { pub others: &'a [TypeNames<'a>] }
/// Ok(None): the ops leave every value equal, nothing to write (FR-SYN-06). Ops apply in order, all or nothing.
pub fn patch(key: &str, text: &str, ops: &[TypeOp], ctx: &PatchContext) -> Result<Option<String>, SchemaError>;

#[derive(Debug, Clone, PartialEq)]
pub enum SchemaError { NewerVersion, Invalid, BuiltInChanged, ReviewLocked, SystemTypeName, Rule(RuleError) }
```

- **Canonical order** (fixtures): top level `version, name, plural, system, folder, icon, color, description, review, preview, template, attributes`; attribute items `key, name, type, default, required, options, to, multiple, description`. Indentation: items `  - `, fields 4 spaces; `options` items `      - { label: <l>, color: <c> }` (flow mapping, extra fields after `color`); `preview` and `to` as flow lists `[a, b]`; `attributes: []` when empty. LF, final newline.
- **Patch rules** (like frontmatter, dialect §3): a changed top-level field replaces only that entry's lines; an absent field is inserted right after the entry of the nearest preceding canonical key that exists (else after `version`); a cleared optional field (`description`, attribute `default`, `description`, `to`, `required: false`, `multiple: false`) removes its lines. `version: 1` is inserted as the first key after the leading comment lines when it is missing and any other change is written (AR-07 AC-2). Inside an item the same rules apply at item level; `AddAttribute` appends one item at the end of `attributes` (replacing `attributes: []` by `attributes:` plus the item); `RemoveAttribute` removes the item's lines and the key from `preview` in the same patch (FR-TYP-04 AC-4, FR-TYP-11 AC-2); `MoveAttribute` moves the item's lines unchanged (FR-TYP-03 AC-9); changing `options` rewrites only the `options:` block; changing the `type` of an item writes its `type:` line and removes `options`, `to`, `multiple` when the new type has no use for them (FR-TYP-03 AC-11). Comments, unknown keys, blank lines, quoting and order of untouched lines stay byte-identical. A setting equal to the current value is no change; if all ops are no change, `Ok(None)`.
- **Scalars written**: plain when YAML 1.2 reads the plain text back as the same string, else double-quoted (JSON escapes, non-ASCII kept); numbers and booleans plain; a default of a Date as `YYYY-MM-DD`; NFC everywhere.
- **Refusals**: `Invalid` for an invalid file; `NewerVersion` for `Newer`; `BuiltInChanged` when an op changes or removes a `built_in` attribute or Task's status options (FR-TYP-06 AC-2); `ReviewLocked` for `SetReview` on a `locked` type; `SystemTypeName` for `SetName`/`SetPlural` on a system type; `Rule(..)` per §14.1.2 (names, folder, attribute key on add, option labels, preview size). The file text is never returned partially changed.
- **Missing system file** (D-90, FR-TYP-06 AC-4): the core patches `builtin(key)` and creates the file (`base: None`).

### 14.2 Core additions (`tegg-core`, `tegg-index`, `tegg-vault`)

#### 14.2.1 Type information

```rust
/// What `vault_types` / `type_get` return. Superset of 3A's `TypeDef` (§10): `pub type TypeDef = TypeInfo;` in tegg-core,
/// so 3A tests keep compiling. `tegg_vault::Vault::types()` stays for 3A and agrees with it on valid files.
pub struct TypeInfo {
    pub key: String, pub name: String, pub plural: String, pub folder: String, pub icon: String, pub color: String,
    pub system: bool, pub invalid: bool,                       // 3A fields
    pub exists: bool,                                          // false: system type without a file, built-in defaults (D-90)
    pub version: Option<FileVersion>,                          // the file's version as read; None when !exists
    pub readability: tegg_schema::Readability,
    pub def: tegg_schema::TypeFile, pub preview_ignored: Vec<String>,
}
impl Core {
    pub fn types(&self) -> Vec<TypeInfo>;                       // one per file + every system key without a file
    pub fn type_get(&self, key: &str) -> Option<TypeInfo>;      // key NFC; None: neither a file nor a system key
}
```

#### 14.2.2 Type CRUD with base versions (D-235, NFR-REL-02)

```rust
impl Core {
    /// FR-TYP-01 AC-2: rules of §14.1.2 against `types()`, then `Vault::create_exact(".tegg/types/<key>.yml")` (RENAME_EXCL;
    /// a file that appeared → VaultError::NameTaken, nothing overwritten). Writes no folder and no template.
    pub fn type_create(&self, name: &str, plural: &str) -> Result<TypeInfo, CoreError>;
    /// Reads the file, refuses if its content differs from `base` (Conflict, nothing written), runs `tegg_schema::patch`,
    /// writes through `Vault::write(path, bytes, base)`. `base: None` only for a system type without a file (creates
    /// it from `builtin`; a file that appeared meanwhile → Conflict). `Ok` with the new state also when nothing changed.
    pub fn type_patch(&self, key: &str, base: Option<&FileVersion>, ops: &[TypeOp]) -> Result<TypeInfo, CoreError>;
    /// FR-TYP-05 AC-1, AC-5 (D-225): refuses a system key (SystemType), a changed file (Conflict) and a type with objects
    /// (HasObjects(n), counted at the call as §14.2.4). Moves the type file and `_templates/<Name>/` (if present) with
    /// `Vault::trash` (relative paths kept, ` (2)` on a taken path). Returns the trash paths.
    pub fn type_delete(&self, key: &str, base: &FileVersion) -> Result<Vec<String>, CoreError>;
}
// CoreError gains: Schema(tegg_schema::SchemaError), SystemType, HasObjects(usize), UnknownType.
```

Every write emits `CoreEvent::VaultChanged` with the type file path (as the watcher does for external changes under `.tegg/types/`). A type-file change never reindexes notes: validity, option counts and rows are computed against the current definitions at query time (AR-07 AC-7).

#### 14.2.3 Creating objects (D-232, D-92, D-96, FR-TYP-12, D-243)

```rust
impl Core {
    /// The default template of a type: `template` key of the type file; None when absent, missing or under `.trash/`.
    pub fn type_template(&self, key: &str) -> Result<Option<(String, Vec<u8>)>, CoreError>;
    /// The one creation path's write: the folder is the type's current `folder` (re-read at the call, FR-TYP-01 AC-5),
    /// folders created as needed, file name from `sanitize_file_stem(title)` with ` (2)`… (FR-LNK-14); indexed at once.
    /// Refuses a key that is neither defined nor a system key (UnknownType) and bytes whose `type` doesn't match it.
    pub fn create_object(&self, type_key: &str, title: &str, bytes: &[u8]) -> Result<String, CoreError>;
}
```

The bytes come from `@tegg/doc` `newObject` (§14.5) in the UI (D-82). `Core::create_note(dir, …)` (MS2) stays for its tests; the UI no longer calls it.

#### 14.2.4 Index: type matching, rows, counts (D-239, D-233, D-227)

- **Matching** (FR-TYP-13): `tegg-index` stores per object `type_key` = `type_key(value)` when `type` is a non-empty string, else `page` with `type_single = false` (list, number, empty, missing value: missing is D-103 and has `type_single = true`). The extractor (`tegg-format` `extract`, conformance fixture) is unchanged; matching happens in `prepare`. `ObjectInfo.r#type` holds the matched key; new field `ObjectInfo.type_single: bool`. Files are never rewritten.
- **Counts** (`Core::type_counts`, 3A): keyed by matched key. An undefined key is listed under its most frequent raw spelling (ties by code point), as D-185 does for tags.
- **Rows** (FR-TYP-09 AC-2, one query):

```rust
pub struct TypeRow {
    pub path: String, pub id: Option<String>, pub title: String,
    pub created: Option<String>, pub modified: Option<String>,   // as written
    pub values: serde_json::Map<String, serde_json::Value>,      // preview keys; a date range as `<k>-start`, `<k>-end`;
                                                                 // universal keys `tags`, `aliases`, `source` when previewed
    pub links: Vec<LinkTarget>,                                  // resolved relation values of previewed keys (§11.1 rules, from = path)
    pub type_single: bool,
}
impl Core {
    pub fn type_rows(&self, key: &str) -> Vec<TypeRow>;           // objects whose matched key = key; no templates, no `.trash/`; unsorted
    /// FR-TYP-05 AC-2, FR-TYP-03 AC-5, FR-TYP-04 AC-4: object count, per attribute the number of non-empty values,
    /// per Select/Multi-select attribute the number of objects using each option label (exact, NFC).
    pub fn type_usage(&self, key: &str) -> TypeUsage;
    /// FR-TYP-03 AC-11: objects of the type whose value of `attr` is non-empty and not Valid for `as_attr` (§14.1.3).
    pub fn count_misfits(&self, key: &str, attr: &str, as_attr: &tegg_schema::AttrDef) -> usize;
}
pub struct TypeUsage { pub objects: usize, pub values: BTreeMap<String, usize>, pub options: BTreeMap<String, BTreeMap<String, usize>> }
```

#### 14.2.5 Starter types (FR-VLT-02 AC-6…AC-9, D-238, D-244)

- `tegg_vault::VaultKind::Starter(&'static [(&'static str, &'static [u8])])`: `Vault::create` writes `EMPTY_VAULT` plus the given files; the shell's `vault_create` passes `tegg_schema::STARTER_FILES` (so `tegg-vault` doesn't depend on `tegg-schema`). `vault_create` with `kind: 'starter'` no longer returns `Unsupported`.

```rust
pub struct StarterPlan {
    pub add: Vec<String>,                                   // starter keys to add, R11 order
    pub skip: Vec<(String, StarterSkip)>,                   // key and reason
    pub skip_templates: Vec<String>,                        // template paths that exist and are kept
}
pub enum StarterSkip { NameExists, FolderUsed { folder: String } }   // data-safety FR-VLT-02 AC-4 rules
impl Core {
    pub fn starter_plan(&self) -> StarterPlan;               // read-only
    /// Re-plans at the call and writes the `add` type files (create_exact) and their templates (create_exact; an
    /// existing path is skipped). Never changes an existing file. Returns the plan it applied.
    pub fn starter_add(&self) -> Result<StarterPlan, CoreError>;
}
```

A starter type is skipped when its key equals an existing type's key (`NameExists`) or its folder equals an existing type's folder (case-insensitive, NFC; `FolderUsed`).

### 14.3 IPC added or changed in 3D

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `vault_types` | — | `TypeDto[]` | Changed: `TypeDto` (a superset of `TypeDefDto`, which becomes an alias). Includes system types without a file. |
| `type_get` | `key` | `TypeDto \| null` | One type, freshly read. |
| `type_create` | `name`, `plural` | `TypeDto` | Errors `Rule`, `NameTaken`, `Io`. |
| `type_patch` | `key`, `base: VersionDto \| null`, `ops: TypeOpDto[]` | `TypeDto` | One call = at most one write. Errors `Conflict` (with `disk: TypeDto`), `NewerVersion`, `InvalidType`, `BuiltInChanged`, `ReviewLocked`, `SystemType`, `Rule`, `Io`. |
| `type_delete` | `key`, `base: VersionDto` | `string[]` (trash paths) | Errors `SystemType`, `HasObjects` (with `count`), `Conflict`, `Io`. |
| `type_template` | `key` | `{ path: string; text: string } \| null` | For `newObject`. Read-only. |
| `type_usage` | `type` | `TypeUsageDto` | Read-only, from the index. |
| `type_misfits` | `type`, `attr`, `as: AttributeInputDto` | `number` | Read-only (FR-TYP-03 AC-11). |
| `index_type_rows` | `type` | `TypeRowDto[]` | Read-only, one index query (D-233, D-241). |
| `note_create` | `type`, `title`, `text` | `string` (path) | Changed: was `dir, title, text`; now `Core::create_object`. Errors `UnknownType`, `Io`. |
| `starter_plan` | — | `StarterPlanDto` | Read-only. |
| `starter_add` | — | `StarterPlanDto` (applied) | Writes only new files. |
| `vault_create` | unchanged | | `kind: 'starter'` supported. |

```ts
type TypeDto = TypeDefDto & {               // TypeDefDto (§2) fields: key, name, plural, folder, icon, color, system, invalid
  exists: boolean;                          // false: system type with built-in defaults, no file (D-90)
  version: VersionDto | null;               // base for type_patch / type_delete
  state: 'ok' | 'newer' | 'invalid';
  error: { message: string; line: number } | null;   // when invalid
  declaredVersion: number | null;
  description: string | null;
  review: 'off' | 'on' | 'locked';
  preview: string[];
  previewIgnored: string[];
  hidden: string[];          // FR-TYP-17, D-316: left out of the attribute panel's rows, shown under Other properties
  template: string | null;
  attributes: AttributeDto[];
};
type OptionDto = { label: string; color: string | null };
type AttributeDto = {
  key: string; name: string;
  type: string;                             // R10 string, or the raw string of another type
  supported: boolean;                       // one of the 12 R10 types
  readOnlyReason: 'file' | 'color' | 'recurrence' | 'unsupported' | null;   // FR-TYP-02 AC-4, AC-5
  default: unknown | null; required: boolean; options: OptionDto[];
  to: string[] | null; multiple: boolean; description: string | null; builtIn: boolean;
};
type AttributeInputDto = Omit<AttributeDto, 'supported' | 'readOnlyReason' | 'builtIn'>;
type AttributeChangeDto = Partial<{ name: string; type: string; default: unknown | null; required: boolean;
  options: OptionDto[]; to: string[] | null; multiple: boolean; description: string | null }>;
type TypeOpDto =
  | { op: 'set'; field: 'name' | 'plural' | 'folder' | 'icon' | 'color' | 'description'; value: string | null }
  | { op: 'review'; on: boolean }
  | { op: 'preview'; keys: string[] }
  | { op: 'hidden'; keys: string[] }    // FR-TYP-17, D-316: `hidden: [..]` after `preview`; not written in new files while empty
  | { op: 'addAttribute'; attribute: AttributeInputDto }
  | { op: 'updateAttribute'; key: string; change: AttributeChangeDto }
  | { op: 'removeAttribute'; key: string }
  | { op: 'moveAttribute'; key: string; to: number };
type TypeUsageDto = { objects: number; values: Record<string, number>; options: Record<string, Record<string, number>> };
type TypeRowDto = { path: string; id: string | null; title: string; created: string | null; modified: string | null;
  values: Record<string, unknown>; links: LinkTargetDto[]; typeSingle: boolean };
type StarterPlanDto = { add: string[]; skip: { key: string; reason: 'nameExists' | 'folderUsed'; folder?: string }[]; skipTemplates: string[] };
```

- **Errors** keep `{ kind, message }` plus: `Rule` → `reason` (`empty`, `forbiddenChar`, `keyTaken`, `keyTooLong`, `folderTaken`, `folderInvalid`, `reservedKey`, `attrKeyTaken`, `attrKeyInvalid`, `rangeCollision`, `optionEmpty`, `optionDuplicate`, `optionUsed`, `previewFull`), `field` (`name`, `plural`, `folder`, `attrKey`, `attrName`, `optionLabel`) and `key`/`label` when the message names one; `Conflict` → `disk: TypeDto`; `HasObjects` → `count`. Catalog keys `typeRule.<reason>`, `error.<kind>` (§10).
- Add column (FR-TYP-09 AC-7) sends `[addAttribute, preview]` in one `type_patch` when fewer than 4 preview keys are set.
- `vault:changed` carries `.tegg/types/…` paths for own and external type-file writes; the UI then calls `vault_types` and, on a type page or type settings page, `type_get` / `index_type_rows` again. Note routes recompute the panel (FR-EDT-07 AC-14).

### 14.4 `@tegg/schema` (`packages/schema`, new)

Pure TypeScript, platform-neutral (AR-03; no DOM, no Tauri); added to `qa.config.json`. Used by the UI and the fake core; L1 tests import it directly.

```ts
export const CURRENT_VERSION = 1;
export const ATTR_TYPES: readonly { type: string; label: string }[];      // R10 order, label = catalog key `attrType.<type>`
export const COLORS: readonly string[];                                    // R14 order
export const ICONS: readonly string[];                                     // R14 order (24)
export function typeKey(name: string): string;                             // = @tegg/doc typeKey (D-96)
export function deriveAttrKey(name: string): string;                       // D-223
export function typeMatch(value: unknown): { key: string; single: boolean };   // D-239: non-string/empty → { 'page', false }; absent → { 'page', true }
export type RuleError = { reason: string; field?: string; key?: string };  // §14.3 reasons
export function checkTypeName(name: string, plural: string, types: TypeDto[], undefinedKeys: string[]): RuleError | null;
export function checkFolder(folder: string, types: TypeDto[], selfKey?: string): RuleError | null;
export function checkAttrKey(key: string, type: TypeDto, attrType: string): RuleError | null;
export type Validity = { state: 'empty' | 'valid' } | { state: 'invalid'; items: number[] };
export function validate(attr: AttributeDto, data: Record<string, unknown>): Validity;   // §14.1.3, same corpus
/** Committed input → the Value to write (@tegg/doc `Value`) or a catalog error key. `region` from `__TEGG_REGION__`
 *  (§10), zone from Intl (Playwright `timezoneId`). */
export type Parsed = { ok: true; value: Value } | { ok: false; error: string };
export function parseNumber(text: string, region: string): Parsed;          // `3,5`, `3.5` → 3.5; `250 000`/NBSP → 250000; else 'value.notNumber'
export function parseDate(text: string, region: string): Parsed;            // `8. 10. 2026`, `2026-10-08` → { date }; impossible dates refused
export function parseDateTime(date: string, time: string, zone?: string): Parsed;   // { datetime } with that moment's offset;
                                                                            // non-existent → 'value.timeNotExist'; ambiguous → first occurrence
export function parseUrl(text: string): Parsed;                             // 'value.notUrl'
export function parseEmail(text: string): Parsed;                           // 'value.notEmail'
export function parseDateRange(start: string | null, end: string | null): Parsed;   // 'value.endBeforeStart'
```

`TypeDto` and `AttributeDto` are imported as types from the generated `app/ui/src/ipc/types.ts` shapes, redeclared structurally in the package (no app import).

### 14.5 `@tegg/doc` additions (D-230, D-232, D-174)

```ts
/** D-230: set one frontmatter value, keeping the entry's key text and quoting and its style:
 *  - existing entry: only its lines change; the key text up to `:` is copied from the source;
 *  - flow list stays flow (`[a, b, c]`), block list stays block, a scalar that becomes a list is a block list;
 *  - a single-quoted or double-quoted string stays in that quote style when the new value fits it on one line;
 *    otherwise the default rule;
 *  - default rule for strings: plain when YAML 1.2 reads it back as the same string, else double-quoted
 *    (`"ano: ne"`, `"123"`, `"true"`, `"2026-10-07"`, `"[[Cíl]]"`, `"#doma"`); NFC;
 *  - multi-line string: `|-` block, two-space indent;
 *  - `null`, `''` or `[]`: removes the entry's lines (clear, dialect §3);
 *  - absent entry: appended after the last entry (a file without frontmatter gets one, D-174).
 *  Throws on invalid frontmatter (NFR-REL-03). */
export function setValue(doc: Doc, key: string, value: Value): string;
/** Date range: both halves in one edit, consecutive lines; null clears that half. */
export function setRange(doc: Doc, key: string, start: string | null, end: string | null): string;
/** D-232: the bytes of a new object. */
export function newObject(opts: {
  type: { key: string; attributes: { key: string; type: string; default?: unknown }[]; review: 'off' | 'on' | 'locked' };
  title: string; template: string | null; now: string; newId: () => string;
}): string;
export function typeMatch(value: unknown): { key: string; single: boolean };   // re-exported by @tegg/schema
```

- **Key quoting fix.** `formatEntry` today writes any key outside `[\w-]` (ASCII) double-quoted, so `účastníci` would become `"účastníci":`. New rule for keys Tegg writes fresh: plain when the key consists of Unicode letters, digits, `-`, `_` and spaces, doesn't start with `-` or a space, and YAML reads it back as the same string; else double-quoted. `setAttribute` and `setValue` never re-format the key of an existing entry. `newNote` (MS2) and `newObject` use the new rule; round-trip and existing fixture tests stay green (FR-FMT-07, AR-06: a regression test `bug_3d_fr_edt_07_nonascii_key_quoted` comes first).
- **`newObject` order** (FR-TYP-03 AC-12): `id`, `type: <key>`, `title`; then each schema attribute in order: the template frontmatter's entry for that key copied verbatim (a date range: both halves), else `default` formatted per type, else omitted; then the template's other entries in template order verbatim, except `id`, `type`, `title`, `review`, `created`, `modified`; then `review: unreviewed` when review is `on` or `locked`; then `created`, `modified` (`now`); then the template's body verbatim (from `bodyStart`; a template with invalid frontmatter contributes only its body).
- Existing `setAttribute`, `removeAttribute`, `setDateRange` keep their contracts; the panel uses `setValue` / `setRange`.

### 14.6 Panel edits through the editor's save path and undo (D-240, FR-EDT-07 AC-4)

`@tegg/editor` `TeggEditor` gains:

```ts
  /** A committed frontmatter edit (panel value, description, tags, aliases, review, type change). `next` is the whole
   *  note text from `@tegg/doc` applied to `ed.text()`; only its frontmatter is taken (throws if the body differs).
   *  It is one step of the note's undo history, marks the note dirty and is written by the next `save()` together
   *  with any body change (§13.3 autosave, one `note_write`). `ensureIdentity` and `touchModified` run as for body edits. */
  applyFrontmatter(next: string): void;
```

- Undo (FR-EDT-07 AC-16, FR-TYP-07 AC-9): `commands.undo()` / `redo()` step through body and frontmatter steps in one chronological history (implementation: the frontmatter text as a ProseMirror doc attribute set with `setDocAttribute`, so it lives in the same history). The shell runs `edit.undo` / `edit.redo` when the focus is in the body or in the panel outside an open text field; in an open text field ⌘Z is the field's own undo.
- `reload(text)` (external change, D-178) replaces the frontmatter too and clears history; a committed but unsaved panel edit makes the note dirty, so an external change opens the merge dialog (D-176, FR-EDT-07 AC-14).
- The title stays outside the history (D-211); `setTitle` is unchanged and composes with `applyFrontmatter` (title last).
- Read-only modes (§13 NFR-REL-03 AC-6…AC-8, `__TEGG_TEST__.readView`) have no editor: the panel is not editable and sends nothing (FR-EDT-07 AC-11).

### 14.7 UI

#### 14.7.1 Routes, registry, UI state

- Routes `type/<key>` (built, full) and `type-settings/<key>` (built); `<key>` NFC. `route-ready:` marks as §1. A route whose type no longer exists (after a delete) shows a `status` `This type no longer exists.` (FR-TYP-05 AC-1). After `type_create` the route is `type-settings/<key>` with the focus on its heading; after `type_delete` it is `type/page`.
- R1/R3/R4 changes as types.md ("R1, R3, R4 changes"), in `shell/registry.ts`; `overdue()` includes the new R3 entries.
- `UiStateDto` gains `typeSort: Record<string, { column: string; dir: 'asc' | 'desc' }>` (column `title`, `modified` or a preview key; default `modified`/`desc`) and `otherPropertiesOpen: boolean` (default `false`). Missing fields read as defaults; `version` stays 1.
- Slice OL (v1-outline.md §5, D-1601, D-1611): `outlineRail?: boolean` (missing reads as `true`) and
  `vaults[<vault path, NFC>].outline.collapsed` (fold keys per note); the Rust `UiState` keeps them unchanged.
- Modules (L1 imports them): `types/panel.ts` (row model), `types/AttributePanel.tsx`, `types/controls/*.tsx` (one per R10 control), `types/RelationPicker.tsx`, `types/ChangeTypeMenu.tsx`, `types/NewTypeDialog.tsx`, `types/StarterTypesDialog.tsx`, `types/create.ts`, `pages/TypePage.tsx`, `pages/TypeSettingsPage.tsx`.

```ts
// types/panel.ts (FR-EDT-07 AC-1, AC-2, D-229)
export type PanelRow = {
  key: string;                       // attribute key; date range once; universal: 'tags' | 'aliases' | 'source' | 'review' | 'created' | 'modified'
  label: string;                     // attribute Name (user content) or catalog label
  attr: AttributeDto | null;         // null for universal rows
  raw: unknown;                      // the frontmatter value(s) as parsed; a date range `{ start, end }`
  validity: Validity;                // @tegg/schema validate; universal rows by FR-TYP-08 AC-10, AC-11
  editable: boolean;                 // false for read-only types, Created, Modified, read-only files
  required: boolean;
};
export function panelRows(doc: Doc, type: TypeDto): {
  subtitle: string | null; rows: PanelRow[];
  other: { key: string; value: unknown }[];     // file order (Other properties)
  typeWarning: boolean;                          // FR-TYP-13 AC-2
};
// types/create.ts (FR-TYP-03 AC-12): the one creation path of every entry point
export function createObject(typeKey: string, title: string): Promise<string /* path */>;
//   type_get → type_template → @tegg/doc newObject (now from Date.now() + Intl zone, ULID ids) → note_create(type, title, text)
```

Every entry point (⌘N New object, the switcher's create item, `[[` create, the type page's `New <Name>`, the relation picker's `Create "<query>"`) calls `createObject`; ⌘N and the switcher use the vault's default type (D-131, D-234); the relation picker uses `to[0]`, else the default type (D-243), and links the result without leaving the note.

#### 14.7.2 Commands (R13; FR-UX-03)

| Id | Title (catalog) | Section | Present in `commands(ctx)` |
| --- | --- | --- | --- |
| `type.new` | `New type…` | `create` | with a vault |
| `type.openSettings` | `Open type settings` | `navigate` | `ctx.route.id` is `type` (defined types) or `note` |
| `type.newObject` | `New {name}` | `create` | `type` routes of defined types (not `newer`-blocked: creating writes no type file) |
| `note.changeType` | `Change type…` | `edit` | `note` routes |
| `note.editProperties` | `Edit properties` | `edit` | `note` routes |
| `vault.addStarterTypes` | `Add starter types…` | `vault` | with a vault |

All `needsVault: true`, no shortcut (D-234). Controls carry `data-command`: sidebar `New type` → `type.new`; type page `Type settings` → `type.openSettings`, `New <Name>` → `type.newObject`; the type chip → `note.changeType`.

#### 14.7.3 Accessibility labels (added to §3.7)

Attribute panel (note route, editable mode):

| Element | Role | Accessible name |
| --- | --- | --- |
| Panel | `region` | `Properties` |
| Description subtitle | `textbox` (single line), placeholder `Add a description` | `Description` |
| Type chip (D-369) | `link` to `type/<key>`, never disabled; `data-command="note.openType"` | `Type: <Name>` |
| More button (D-369) | `button`, `aria-haspopup="menu"`, after the type chip | `More` |
| More menu (D-369) | `menu` with the `menuitem` `Change type…` (`aria-disabled` with description on Daily Note, Tag, Image, PDF (`The type of <Name> objects can't be changed`) and read-only files) | `More` |
| Change type menu | `menu` with `menuitem`s (type Names) | `Change type` |
| Type warning | `status` | `The type value isn't a single type name. Shown as Page.` |
| Row label | text, `id` referenced by the control | attribute Name (`data-user-content`); tooltip = attribute description |
| Text, Number, URL, Email | `textbox` | attribute Name |
| Long text | `textbox`, `aria-multiline="true"` | attribute Name |
| Checkbox | `checkbox` | attribute Name |
| Date | `textbox` + `button` `Choose date for <Name>` opening `dialog` `Choose date` (grid of days) | attribute Name |
| Date-time | `group` with `textbox`es `<Name> date`, `<Name> time` | attribute Name |
| Date range | `group` with `textbox`es `<Name> start`, `<Name> end` | attribute Name |
| Select, Review | `combobox` with `listbox` `<Name> options` (options + `Clear`) | attribute Name / `Review` |
| Multi-select | `group`; chips with `button` `Remove <label>`; `button` `Add <Name>` opening the options `listbox` | attribute Name |
| Relation, Source | `group`; chips `link` (D-73 text) with `button` `Remove <title>`; `button` `Add <Name>` | attribute Name / `Source` |
| Relation picker | `dialog` `Choose <Name>` with `combobox` `Search` and `listbox` `Results`; last option `Create "<query>"` | |
| Tags | `group` `Tags`; chips `link` `#<name>` with `button` `Remove tag <name>`; `button` `Add tag` → combobox `Tag` + `Tag suggestions` (§13.5) | |
| Aliases | `group` `Aliases`; chips with `button` `Remove alias <name>`; `button` `Add alias` → `textbox` `Alias` | |
| Created, Modified | text (no control) | `Created`, `Modified` |
| Empty value | the control shows `Empty` (`muted`), focusable | |
| Read-only value (file, color, recurrence, unsupported) | text, `tabindex="0"`, description `Editing comes in <milestone>` or `<Type> isn't supported yet` | attribute Name |
| Required | description `Required` on the control; empty → also a visible warning `Required` | |
| Invalid value | raw text + `img` `aria-hidden`; description `Not a valid <type label>. The value is kept as it is.` (`Not an option` per item) | |
| Relation to a non-allowed type | chip description `Not a <Type Name>` | |
| Other properties | `button`, `aria-expanded` | `Other properties (<n>)`; content `list` `Other properties` |
| Field error | text referenced by `aria-describedby`, `role="alert"` | catalog message (`Not a number`, …) |

The control's accessible description is, in this order: the attribute description, `Required`, the validity or read-only message.

Type page (`type/<key>`):

| Element | Role | Accessible name |
| --- | --- | --- |
| Heading | `heading` level 1 | plural (or raw value for undefined types) |
| Count | text | `<n> objects` (plural message `typePage.count`) |
| Buttons | `button` | `Type settings`, `New <Name>`, `Add column`; `Filter`, `Group`, `Add view` `aria-disabled` (`Coming in v1.0`) |
| View tabs | `tablist` `Views` with one `tab` (selected) | `All <Plural>` |
| Filter field | `searchbox`, Esc clears | `Filter <Plural>…` |
| Table | `table` | plural; `columnheader`s `Title`, preview Names, `Modified`, each focusable with `aria-sort` |
| Row | `row`, roving `tabindex`; ↑/↓, ⏎, click open | title cell text in `data-user-content` |
| No match | `status` | `No <Plural> match "<text>"` |
| Undefined type | `note` | `No type definition for "<value>"` |

Type settings (`type-settings/<key>`; R12 names apply as written there):

| Element | Role | Accessible name |
| --- | --- | --- |
| Heading | `heading` level 1, `tabindex="-1"` | `<Name> type settings` |
| Applies line | text | `Applies to <n> <objects> · stored in .tegg/types/<key>.yml` |
| Save state | `status` | `Save state` (R9 texts) |
| Sections | `navigation` `Settings sections` with `link`s; each section a `region` named by its title | `General`, `Properties`, `Built in on every type`, `Preview properties`, `Review workflow`, `Templates`, `Views`, `Delete type` |
| Name, Plural, Folder, Description | `textbox` | `Name`, `Plural name`, `Folder in the vault`, `Description`; folder help text as description |
| Icon | `button` `Change icon` → `listbox` `Icon` of `option`s (R14 labels) | |
| Color | `radiogroup` `Color` of `radio`s (R14 labels) | |
| Property | `group` named by its Name; `button`s `Drag to reorder <name>` (⌥↑/⌥↓), `Edit <name>` / `Collapse <name>` (`aria-expanded`); badge text `Built in` | |
| Property fields | `textbox` `Name`, `Key in frontmatter`; `combobox` `Type`; `checkbox` `Required`, `Multiple`; `textbox` `Description`; `group` `Allowed types` of `checkbox`es; `Default value` = the R10 control named `Default value`; `button` `Delete property…`; new row: `button`s `Add`, `Cancel` | |
| Options | `list` `Options`; per option `textbox` `Option label`, `button` `Change color of <label>`, `Remove option <label>`, drag handle `Drag to reorder <label>`, text `Used by <n>`; `button` `Add option` | |
| Preview | `list` `Preview properties` with chips, `button` `Remove <name> from preview`; `button` `Add (<n> left)` → `menu` `Add preview property` | |
| Review | `switch` | `Review workflow` |
| Read-only notices | `status` | `Made by a newer version of Tegg. Read-only.`; invalid: `Line <n>: <message>` |
| External-change notice | `alert` (non-modal) | `Changed outside Tegg. Your change to <field label> wasn't saved.` |

Dialogs (all `dialog`, `aria-modal`, Esc = Cancel, focus returns to the opener):

| Dialog name | Content |
| --- | --- |
| `New type` | `textbox` `Name` (focused), `Plural name`; `button`s `Create`, `Cancel`; field errors as above |
| `Delete property "<Name>"?` | `button`s `Keep values in notes` (default; description `They stay in the files and show under Other properties.`), `Remove values from <n> notes` (`aria-disabled`, `Coming in MS4`), `Cancel` |
| `Change type of "<Name>"?` | text `<n> objects have values that aren't valid for <Type>. They stay unchanged in the files.`; `Change type`, `Cancel` |
| `Remove option "<label>"?` | text of FR-TYP-03 AC-5; `Remove`, `Cancel` |
| `Delete type "<Name>"?` | `No objects use this type.` or `<n> objects use this type.`; `Change their type to…`, `Move them to the trash` (`aria-disabled`, `Coming in MS4`); `Delete type`, `Cancel` (default) |
| `Add starter types` | `list` `Will be added`, `list` `Skipped` (name and reason), skipped templates; `Add`, `Cancel`; when nothing to add: `status` `All starter types are already in this vault.` and `Close` |
| `New object` (§3.7) | gains text `Type` with the type Name (not changeable) |

Sidebar: `New type` enabled (`data-command="type.new"`); an invalid type's entry has the description `Invalid type definition`. New vault form: `radiogroup` `Vault contents` with `Empty vault` (default), `Starter vault`, each with a description.

#### 14.7.4 Flows

- **Type settings writes**: each committed field (⏎, blur, choice) sends one `type_patch` with the `version` of the last `type_get`; `Saving…` while in flight, then `Saved`; on `Rule` the message shows under the field and the field keeps the typed text; on `Conflict` the page loads `disk`, shows the external-change alert and focuses nothing new; `NewerVersion`/`InvalidType` pages never send writes (all controls disabled). Writes to one type file are serialized in the UI.
- **Panel values**: a control commits per FR-EDT-07 AC-4 and AC-10, parses with `@tegg/schema`, and on success calls `applyFrontmatter(setValue(parse(ed.text()), key, value))` (date range: `setRange`; type change: `setValue(…, 'type', key)`). Esc reverts to the saved value. Invalid raw values are shown until a valid value is committed (D-231).
- **External changes**: the panel recomputes on reload; schema changes (type file events) re-render rows without touching the note.

### 14.8 Fake core additions (§5, §13.7)

`installFakeCore` implements `type_get`, `type_create`, `type_patch`, `type_delete`, `type_template`, `type_usage`, `type_misfits`, `index_type_rows`, `starter_plan`, `starter_add`, the changed `vault_types` and `note_create(type, title, text)` and `vault_create(kind: 'starter')` over the in-memory files: type files parsed with the `yaml` package by §14.1.1, patched by the line rules of §14.1.4 (`app/ui/test/fake-schema.ts`), versions as §13.7, rules and validity from `@tegg/schema`, matching by `typeMatch`, starter and built-in bytes read from `tests/fixtures/vaults/new-starter/` and `new-empty/`. Type-file writes count in `writes()` and `writesTo()`. `setFile(path, …, { silent: true })` on a type file is the AR-07 / FR-TYP-01 AC-7 conflict case. No new `FakeCoreHandle` method is needed. The "fake handles exactly the registered commands" test (§5) covers the new commands.

No new `__TEGG_TEST__` hook: clock, zone and region are injected as in §13.6 and §10 (`__TEGG_REGION__`).

### 14.9 Test layout

- **L4** `crates/tegg-schema/tests/ac_schema.rs`: AR-07 AC-1, AC-4, AC-5, AC-6; FR-TYP-01 AC-3, AC-5 (rules); FR-TYP-02 AC-2 (validity on the fixture's frontmatter), AC-5 (bytes kept); FR-TYP-03 AC-1, AC-2, AC-9, AC-11 (bytes); FR-TYP-04 AC-4; FR-TYP-06 AC-2, AC-3; FR-TYP-11 AC-1, AC-2; FR-TYP-12 AC-1, AC-2.
- **L4** `crates/tegg-core/tests/ac_types.rs`: AR-07 AC-2, AC-3, AC-7; FR-TYP-01 AC-2 (file, race), AC-4, AC-6 (watcher), AC-7; FR-TYP-03 AC-5 (counts), AC-11 (count), AC-12 (folder, name, one write, index; bytes see Questions); FR-TYP-04 AC-5; FR-TYP-05 AC-1, AC-2, AC-5; FR-TYP-06 AC-1, AC-4; FR-TYP-09 AC-2 (query), AC-9 (watcher); FR-TYP-12 AC-3; FR-TYP-13 AC-1…AC-3; FR-VLT-02 AC-6, AC-7, AC-9.
- **Shared corpus** `tests/fixtures/types/values.json` (attribute item + frontmatter YAML → expected `Validity`) and `tests/fixtures/types/rules.json` (names, folders, keys → expected reason), read by both `ac_schema.rs` and `packages/schema/test/conformance.ac.test.ts`, so Rust and TS can't drift (D-241).
- **L1** `packages/schema/test/*.ac.test.ts` (FR-TYP-02 AC-2; FR-TYP-03 AC-1 key derivation, AC-2; FR-EDT-07 AC-5 input parsing incl. zones and DST, AC-7); `packages/doc/test/set_value.ac.test.ts` (FR-EDT-07 AC-3, AC-5 formatting, AC-8, AC-9, AC-12; FR-TYP-08 AC-7…AC-9 writes; the key-quoting regression) and `packages/doc/test/new_object.ac.test.ts` (FR-TYP-03 AC-12 bytes, FR-TYP-12 AC-3); `packages/editor/test/frontmatter.ac.test.ts` (`applyFrontmatter` + undo, FR-EDT-07 AC-16, FR-TYP-07 AC-9 at the editor level); `app/test/panel.ac.test.ts` (FR-EDT-07 AC-1, AC-2 row model); `app/test/types_registry.ac.test.ts` (R13, R14, R1/R3/R4 changes, FR-TYP-01 AC-9 plural messages; R10–R14 data in `app/test/shell-tables.ts`).
- **L5** `app/webkit/type_settings.ac.test.ts` (AR-07 AC-2…AC-4, FR-TYP-01 AC-1…AC-9, FR-TYP-02 AC-1, AC-5, FR-TYP-03, FR-TYP-04, FR-TYP-05, FR-TYP-06, FR-TYP-11, FR-TYP-12), `app/webkit/type_page.ac.test.ts` (FR-TYP-09 AC-1…AC-11, FR-TYP-06 AC-5), `app/webkit/attribute_panel.ac.test.ts` (FR-EDT-07 AC-1…AC-4, AC-6, AC-7, AC-9…AC-17, FR-TYP-08 AC-7…AC-12, FR-TYP-02 AC-3, AC-4), `app/webkit/attribute_values.ac.test.ts` (FR-EDT-07 AC-5, AC-8 one case, AC-15), `app/webkit/type_change.ac.test.ts` (FR-TYP-07 AC-4…AC-10, FR-TYP-13 AC-1, AC-2), `app/webkit/starter.ac.test.ts` (FR-VLT-02 AC-6, AC-8, AC-9), `app/webkit/create_object.ac.test.ts` (FR-TYP-03 AC-12 per entry point).
- **L6** `app/e2e/ms3_types.ac.test.ts`: FR-TYP-01 AC-2 once, FR-TYP-09 AC-3 relaunch, AC-11 once, FR-VLT-02 AC-8 once, FR-EDT-07 AC-14 one external edit; benchmark `app/e2e/perf_type_page.ts` (FR-TYP-09 AC-12, report only in MS3, D-152).
- **AC-Test-Change** (D-242, D-228): read-view FR-TYP-08 AC-6 via the read-view switch, app-shell FR-UX-02 AC-17 wording, links.md markers; each needs the owner-approved trailer.
- **Fixtures**: `tests/fixtures/vaults/types/` + `new-empty/.tegg/`, `new-starter/`, `tests/fixtures/types/` (expected file, corpora), `tests/fixtures/vaults/editor/` for FR-EDT-07 AC-6.

### 14.10 Contract choices (no owner decision needed)

1. A TypeScript twin `@tegg/schema` of `tegg-schema`'s reading rules, kept equal by two shared corpora; type-file writing exists only in Rust (and in the fake as test code).
2. Canonical key orders of type files and attribute items as derived from the approved fixtures (§14.1.4); insertion after the nearest preceding canonical key.
3. Missing `name`/`plural`/`folder`/`icon`/`color`/`review`/`preview` fall back without making a file invalid; only the listed structural faults make it invalid.
4. Matching (`type_key`) happens in the index's `prepare`, not the extractor, so the extract conformance fixture is unchanged; an undefined type is keyed by its matched key and shown under its most frequent raw spelling.
5. `TypeDto` is a superset of `TypeDefDto` and `TypeInfo` of 3A's `TypeDef` (type alias), so 3A tests keep compiling; `note_create` keeps its name with new arguments (`type, title, text`); `Core::create_note` stays.
6. Type rows carry raw values and resolved relation targets from the index; validity in cells is computed in the UI with `@tegg/schema`.
7. Panel undo via a ProseMirror doc attribute holding the frontmatter (one history); `applyFrontmatter` takes the whole next text and rejects body changes.
8. Accessible names not fixed by the ACs: the date-time and date-range groups' field names, `Choose date for <Name>`, picker `Search`/`Results`, `Option label`, `Add preview property`, `Remove alias <name>`, type-chip disabled reason `The type of <Name> objects can't be changed`, dialog titles `Change type of "<Name>"?` and `Remove option "<label>"?`, `Line <n>: <message>`.
9. `newObject` copies template entries verbatim (style kept) and ignores template `id`, `type`, `title`, `review`, `created`, `modified`; a template with invalid frontmatter contributes only its body.
10. Starter files are compiled into `tegg-schema` (`STARTER_FILES`, from the fixture) and passed to `Vault::create` through `VaultKind::Starter`; `tegg-vault` gets no dependency on `tegg-schema`.
11. Command ids and sections of §14.7.2; `type.newObject` and `type.openSettings` only appear on their routes.
12. UI state fields `typeSort` and `otherPropertiesOpen` (default collapsed) without a version bump.

### 14.11 Questions (owner)

- **Q-3D-1 (D-82 vs D-232, FR-TYP-03 AC-12 layer) — decided: D-245 (owner, 2026-10-14), recommendation accepted.** D-232 asks for "one core creation path"; D-82 says every new note's bytes come from `@tegg/doc`, never Rust. This contract keeps D-82: the core command `note_create(type, title, text)` decides folder, name, folders and indexing, and the bytes come from `@tegg/doc` `newObject` through one UI function `createObject` used by every entry point. Consequence: FR-TYP-03 AC-12's "L4 for the bytes" becomes L1 (`packages/doc/test/new_object.ac.test.ts`) plus L5 per entry point; L4 keeps folder, name, one write and index. Recommendation: accept (AC tag change to "L1 for the bytes; L4 for the write; L5 for each entry point"). Alternative: the core builds new-object frontmatter in Rust (an exception to D-82 for frontmatter-only new files).

## 15. Slice 3D follow-up: preview feedback (D-246…D-262)

ACs: FR-SRC-01 AC-12…AC-17 ([search-navigation.md](../acceptance/search-navigation.md)), FR-EDT-01 AC-11, AC-12 and FR-EDT-06 AC-8…AC-11 ([editor.md](../acceptance/editor.md)), FR-TYP-01 AC-10, AC-11, FR-TYP-08 AC-13, AC-14, FR-TYP-09 AC-13…AC-16, FR-EDT-07 AC-18, AC-19, FR-LNK-02 AC-1…AC-3 ([types.md](../acceptance/types.md)). Where this section and those ACs disagree, the ACs win and this section is corrected before the red tests. Written per D-261. 2026-10-15.

### 15.1 Search: tiers and file names (D-246, D-253, D-254)

Additive changes to ms2-core §2.1 (`tegg-index`, `tegg-core`, IPC `SearchResultDto`):

```rust
pub enum MatchField { Title, FileName, Alias, Attribute, Body }   // FileName new (D-254), ranked as Title
pub enum QueryTier { Phrase, AllWords, AnyWord }                  // D-253; a single-word query is always Phrase
pub struct SearchResult {
    pub path: String, pub r#type: String, pub title: String,
    pub matched_in: MatchField,
    pub tier: QueryTier,                       // new
    pub typo: bool,                            // true if any counted word matched only by a typo (D-101)
    pub snippet: Option<Snippet>,              // body text; also present for FileName-only hits (start of body)
    pub file_name: Option<Snippet>,            // new: Some only when matched_in == FileName; `text` = stem, `line` = 0
}
```

- File stems are matched from the index's in-memory note data (folded tokens of the stem, derived from the path), so a rebuild gives the same results (AR-01) and no index schema change is needed. External renames update it with the path (FR-SRC-01 AC-13). Searching writes nothing.
- Order: tier (Phrase < AllWords < AnyWord), then non-typo before typo, then `matched_in` (Title = FileName < Alias < Attribute < Body), then FTS rank, then path. Quoted phrases filter strictly and `-word` excludes as before (D-108): every result must contain each quoted phrase and none of the excluded words; the remaining unquoted words are ranked in the tiers above (FR-SRC-01 AC-16: `účet chaty -opravy` keeps the AC-15 order without the excluded note).
- `.trash/` and `_templates/` stay excluded (FR-SRC-01 AC-12).
- IPC DTO gains `tier: 'phrase' | 'allWords' | 'anyWord'` and `file_name: SnippetDto | null`; `matched_in` gains `'fileName'`. UI label `search.fileName` = `File name: {stem}`.

### 15.2 Caret on open (D-247, D-255)

- `NotePage` exposes `data-focus-target="body" | "title" | "heading"` on its root after `note-ready`; tests read it and `document.activeElement`.
- Existing note: caret at offset 0 of the first editable textblock (`@tegg/editor` `firstEditablePos(doc): number | null`), set with `scrollIntoView: false`; `null` or a read-only file → D-130 heading focus. The editor's `aria-describedby` points to the title element.
- Route parameters `note/<path>?at=<line>:<byte>` (search result) and `#<heading>` place the caret there instead (FR-SRC-03 AC-5).
- New note (`note_create` from ⌘N, switcher Create, `New <Type>`): the title is in edit mode, caret at its end, no selection; `note-ready` for NFR-PERF-05 AC-4 means "editor mounted and focus target set".

### 15.3 `source` as text (D-248, D-256)

- `@tegg/schema`: `UNIVERSAL_ATTRS.source.type` becomes `text` (was `relation`); validity never fails for it. `tegg-schema` mirrors it. Importers are unchanged.
- The panel renders `source` with the Text control plus link support (§15.4).

### 15.4 Links in text values (D-249, D-257)

- `@tegg/schema` `formatText(value: string): string` quotes every single-line value containing `[[` (double quotes, YAML 1.2 escapes); Long text keeps `|-`. Applies to Text, Long text, `description`, `source`.
- `@tegg/doc` extraction: each frontmatter link record gains `attribute: string | null` (`null` for body links). Scanned keys: values of Text/Long text attributes of the note's type, `description`, `source`, and (as before) relation values. Without a type definition, every string value outside the reserved keys except `title`, `aliases`, `tags` is scanned. `![[…]]` in a value gives `embed: true` but renders as a chip. Inline code inside a value is not scanned.
- `tegg-format::extract::Link` gains `pub attribute: Option<String>`; the public `@tegg/doc` `wikilinks()` shape (ms1-core §4) is unchanged, only `extract()` records carry `attribute`. TS/Rust parity is checked by the paired tests `packages/doc/test/property_links.ac.test.ts` and `crates/tegg-format/tests/ac_property_links.rs` (one shared expectation); the spikes' corpus (`tests/fixtures/format/extract/`) is not product code and isn't changed.
- `tegg-core::backlinks(path)` already returns sources; new `backlinks_detailed(path) -> Vec<Backlink { source: String, attribute: Option<String> }>` for L4 tests. IPC `backlinks` unchanged.
- Search highlights render as `<mark>` elements (title, file-name line, snippet).
- UI: `<TextWithLinks text>` renders `[[…]]` as link chips (D-140, broken style D-142) for those four kinds; edit mode shows raw text.

### 15.5 `@` mentions (D-250, D-258)

- `@tegg/editor` suggestion plugin config gains a second trigger: `{ char: '@', allowSpaces: true, startOfLine: false, allowedPrefixes: [' ', '(', null] }`, with the same item source and the same insert (`[[Target]]` / `[[Target|alias]]`, same bytes as `[[`). Disabled in code, links, math, source blocks.
- Closing rule: Esc, a choice, or a space typed when only the `Create` row is left; the typed `@query` stays as text.
- Property fields of §15.4 get the same picker via `useLinkSuggest(inputRef, { triggers: ['[[', '@'] })`.
- The listbox keeps its accessible name `Link suggestions`.

### 15.6 `Create type "<value>"` (D-251, D-259)

- `TypePage` for an undefined key shows the button `Create type "{value}"` (i18n `typePage.createType`). It opens `NewTypeDialog` with a new prop `fromValue?: string`: Name = `upperFirst(value)` read-only, key = `typeKey(value)`, Plural prefilled with the Name and focused, Folder following Plural until edited.
- `@tegg/schema` `canDefine(value): { ok: true } | { ok: false; reason: 'fileName' }`: D-222 characters, or a key over 200 UTF-8 bytes → disabled with `typePage.cannotDefine` = `This type name can't be used as a file name`.
- Writes through the existing `type_create` (§14); no new core command. After create: route `type-settings/<key>`.

### 15.7 Columns menu (D-252, D-260)

> Superseded in part by D-1240…D-1252 ([type-columns.md](type-columns.md)): toggles write `columns`, not `preview`; no 4-limit; `New property…` sends `[addAttribute, columns]`.

- `TypePage` toolbar: button `Columns` (i18n `typePage.columns`, `aria-haspopup="menu"`) replaces `typePage.addColumn`, which is removed. Menu `role="menu"`, name `Columns`; items `menuitemcheckbox` labelled with the attribute name or `Tags`, `Source`, `Aliases`, `Created`; separator; `menuitem` `New property…` (`typePage.newProperty`).
- Each toggle calls the existing `type_patch` with `{ preview: string[] }` (one line written, §14.1.4); the 4-limit description is `typePage.columnLimit` = `Up to 4 columns`; the message after a property added at the limit is `typePage.columnLimitAdded`.
- `New property…` uses the Add property flow with `alsoPreview: preview.length < 4` and one `type_patch`.
- Disabled (aria-disabled) for invalid and newer-version type files; absent for undefined types.

### 15.8 Fake core (L5)

`app/ui/test/fake-core.ts` gains: search tiers, `fileName` matches and the `file_name` snippet (using `@tegg/schema` folding), `backlinks` from frontmatter text links via `@tegg/doc` extraction, and the `?at=` route handling needs nothing. No other fake-core change.

## 16. v0.52 feedback (D-598, D-600, D-605…D-608; `docs/feedback/ms5-v052.md`)

1. **Chips (D-600):** one module `app/ui/src/links/chip.ts` decides a chip's state from a `LinkTargetDto` and the types: `chipState(info, types, today, zone) -> { unreviewed: boolean; task: null | { state: 'open' | 'in-progress' | 'done' | 'cancelled'; status: string; color: string | null; date: string | null; tone: 'none' | 'today' | 'overdue' | 'done' } }`. The editor's `EditorUi.chipExtra?(info) -> { attrs: Record<string,string>; suffix: Element | null }` and the read view's `Chip` use it. DOM hooks on every link chip: `data-review="unreviewed"` when unreviewed (with `aria-description` `Unreviewed`, joined to any other description), `data-task-state`, and the suffix element `.chip-suffix` (`data-tone` on its date). `LinkInfo` (editor) gains `review`, `status`, `due`, `completed`. Tokens: `--link-bg-h`, `--unrev`, `--unrev-ring`, `--unrev-bg`, `--chip-div` (light and dark, LinkChips board values).
2. **Link-mode block embed (D-598):** `LinkEmbed` renders the chip then the `Display as` button (`ModeMenu`) when the embed is a block (`!node.inline`); `embedKey(pos, 'displayAs')` finds it.
3. **Context menu (D-605):** `EditorPane` handles `contextmenu` on its host (and nested embed editors through the same handler): with a non-empty, non-node text selection outside code it calls `preventDefault()` and opens `SelectionMenu` (`role=menu`, `aria-label` `Selection`) at the pointer. `Cut`/`Copy` use `document.execCommand` on the editor's selection; `Paste` reads `navigator.clipboard.readText()` and inserts as the editor's paste does (plain text). Strings: `menu.selection` `Selection`, `menu.cut` `Cut`, `menu.copy` `Copy`, `menu.paste` `Paste`; the others reuse `toolbar.*` and `ctl.turnIntoObject`.
4. **Rendered read-only tables (D-606):** `@tegg/doc` exports `tableCells(raw: string): { align: ('left'|'center'|'right'|null)[]; rows: string[][] }`, which splits rows on unescaped `|` outside `[[…]]`, backticks and HTML; the editor's raw-block node view and the read view render a `table` block whose candidate isn't lossless with it (cells as inline Markdown through the read view's inline renderer), `data-table-readonly=""`, `aria-description` `Edit in the source view` (`table.readOnly`).
5. **Review control (D-607):** the D-591 button becomes `role=checkbox` `aria-checked`, class `review-check`, in `.note-type-row` (with the type chip and the object menu); `DailyHeader` renders the same component.
6. **Help › Keyboard Shortcuts (D-608):** route `help/shortcuts` (registry: built, MS5, req FR-UX-03), command `help.shortcuts` (`Keyboard shortcuts`, shortcut ⇧⌘/), grouping by command id prefix in `shell/shortcutGroups.ts`. The native Help submenu (Tauri default menu) gains `MenuItem` id `tegg-shortcuts` (`Keyboard Shortcuts`, `CmdOrCtrl+Shift+/`); its event shows `main` and emits `shell:route { route: 'help/shortcuts' }`. String `menubar.shortcuts` in `strings.rs` equals the catalog's.
7. **Own saves (FR-SYN-03 AC-21):** `Saver` exposes `writing: string | null` (the text of the write in flight) and `lastWritten: string | null`; NotePage's `external()` treats a disk text equal to either as the note's own write. `diskTextRef.current` is set in the `written` callback before `setDiskText`.
8. **Fake core:** `FakeOptions.echoWrites?: boolean` emits `vault:changed { paths: [p] }` for every `note_write`, once before resolving it and once after (FR-SYN-03 AC-21).

