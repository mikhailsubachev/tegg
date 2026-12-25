# Acceptance Criteria: the graph of the vault, and no titles on dots (slice VG)

See [README](README.md) for conventions. Slice **VG** (plan `docs/archive/plans/vg-vault-graph-plan.md`; boards
`design/edit-note-page/GraphVault.dc.html` and `GraphVaultDark.dc.html`, panels A1, B1, B2, C1, C2, D1, D2). It builds the
graph of the whole vault (FR-GRP-04) on the Mac and the phone, and hides the titles of dots at rest in every graph view
(D-3354). Planned as 0.20.0, Mac and APK together (D-3364).

**Status: approved by the owner's decisions D-3350…D-3371, 2026-12-18** (BRD v1.498; AP-2710…AP-2716 → D-3365…D-3371). The points AP-2710…AP-2716 at the end
of this file are decided (owner, 2026-12-18: "AP-2711 - hide, when the object type is filtered out or added - graph redraws;
all other accepted"); where a criterion says "per AP-27xx" the decision is the proposal, except AP-2711 and AP-2712 as noted there.

**Scope.** FR-GRP-04 (new), FR-GRP-05 (labels in dot mode, every view), FR-QRY-07 (the type-page Graph display's labels),
NFR-PERF-11 (the vault graph's time), and the slice's checks of AR-03, FR-NAV-03, FR-NAV-04, FR-STO-07, FR-SYN-06,
FR-UX-03, FR-UX-04, FR-UX-05, FR-UX-08 and NFR-OTH-02. **Out of scope:** a way to pick out unlinked objects or small groups
(an islands view; D-3353, a later iteration); a cap for the vault graph (D-3352); any change to the local graph's limits
(D-912, D-3141), walk, marks, edges, highlight or layout other than the labels of R270; tile mode (≤ 14 drawn nodes).

**Risk tiers** (test-strategy §3). The vault graph only reads, so its T1 risk is a write it shouldn't make (FR-SYN-06
AC-70). Its main risk is **T2, silently wrong data**: an object missing or drawn twice (NFC/NFD), a template or trashed
object drawn, a wrong edge or degree, a filter that hides more than it says, a stale graph after an external change. Those
criteria have exact node and edge sets from the fixture. D-3354 is T3 (what is shown), except that it must never hide the
title of the node the user points at (FR-GRP-05 AC-18).

**Test layers** as in [graph.md](graph.md) and [android-graph.md](android-graph.md): L0 static, L1 Vitest, L2 property
tests, L4 Rust on a temporary copy of the fixture, L5 Playwright on WebKit with the fake core (which answers `graph_vault`
with the TypeScript reference of the contract over the same extraction as `graph_neighbourhood`), L5p the phone frame on
WebKit and Chromium at 412 × 915 and 360 × 800, L6 the built Mac app (Appium `mac2`, only with the owner's OK), XC the
Android cross-compile, LA the APK on the `pixel_7` AVD (only with the owner's OK). Test clock, region (`en-US`), canvas and
stored state as graph.md's header says, unless a criterion says otherwise.

**Fixture:** `tests/fixtures/vaults/graph/` (synthetic, D-50) with `new-empty/.tegg/` copied in, as graph.md. Short names
are graph.md's (Plán, Rozpočet, Zápis, Jana, Petr, Beta, Shrnutí, Výdaje, Bez hlavičky, Úkol, Den, Nákup, Graf, Smlouva,
Faktury, Výlet, Recept, Osamělá, Chybná, `#účty`, `#finance`, `#zdraví`, `#archiv`, `#cestování`, `#nápad`). The hub
(1,362 generated pages) and the runtime files are the fixture README's. Views criteria use views.md part seven's overlay
(`All Books`, `Výborné knihy`). No new committed fixture; the counts below follow from the fixture README and go into it
with the red tests (`Fixture-Change:` trailer).

**Expected vault graph of `graph/`** (every type shown, D-3359):

| Case | Objects (nodes) | Links (edges) | Notes |
| --- | --- | --- | --- |
| The fixture | **25**: the 19 objects Plán … Chybná and Osamělá, the 5 Tag files and the virtual `#nápad` | **27**: E1…E27, one per pair | Not nodes: Šablona (`_templates/`), Smazaná (`.trash/`), `[[Neexistující poznámka]]`, `[[Nikde]]`, `2026-10-30`. Osamělá has degree 0 |
| Type counts (D-977 order) | Pages 8, Tasks 1, Quick Notes 1, Daily Notes 1, Cesty 0, Osoby 2, Projekty 2, Schůzky 1, Images 1, PDFs 1, Tags 6, recept 1 | | sum 25 |
| Tags hidden | 19 | 18 (E7, E8, E12, E13, E18, E20, E21, E24, E26 go) | 6 hidden; Osamělá and Faktury unlinked |
| Only Pages and Osoby | 10 (tiles) | 3: E3, E22, E27 | 15 hidden |
| With the hub | 1,387 (Pages 1,370) | 1,547 (27 + 1,520) | no cap; Široký `large` (160) |
| Hub, Tags hidden | 1,381 | 1,538 | |

Degrees are the fixture README's vault-wide degrees (D-975): Plán 9, Rozpočet 6, Zápis 6 (`medium`), every other node
`small`, Osamělá 0.

---

## Reference tables

### R270. Titles on dots (FR-GRP-05, FR-QRY-07, FR-GRP-04; D-3354…D-3357; amends graph.md R243's rows Rank, Rule and Dots and D-2836 in dot mode only)

**Dot mode** is R242's: more than 14 drawn nodes (D-2832), tag nodes and the centre counted. **Tile mode** (≤ 14) keeps R243
as it is. Every `[data-graph-label]` stays in the DOM with its text, `data-label-rank` (R243's ranks, unchanged) and
`data-label-shown`; a hidden label is laid out but not painted, so footprints and layout don't change (R257's footprint
"shown or not").

| Part | Rule in dot mode |
| --- | --- |
| At rest | Nothing hovered, keyboard-focused, selected or tapped. A **local graph** (full view, panel, phone page, phone Graph tab) shows only the centre's label (D-3355). The **vault graph** and the **type-page Graph display** (no centre) show no label. Every other label has `data-label-shown="false"` |
| Zoom at rest | Zooming in or out, panning, `Fit to screen`, a resize or a live update never shows another label at rest, at any zoom from the lowest to 400 % (D-3356) |
| The node shown | N is **shown** while it is hovered or keyboard-focused (for as long as that lasts), and from a click (Mac) or a tap (phone) that selects it until the selection is cleared: Esc, a click or tap on empty canvas, `Close preview`, the phone's Back closing the sheet, the node no longer drawn, a route change (D-3357; R244's highlight follows the same events) |
| Candidates | The labels R243 may walk are: the centre's (local graph), the label of each shown node and of each of its drawn neighbours. With a selection and a hover on another node both sets are candidates. Every other label stays hidden |
| Walk | R243's walk over the candidates only, by rank: the centre's label and the hovered or focused node's label are always shown and placed first (D-2836, D-2883); the selected node's label and the neighbours' labels are shown when their box meets no label already shown; the others wait for zoom (board B1). It runs again on every zoom, pan end, hover, focus, selection and redraw (D-3356) |
| Icon | Unchanged: the hovered or focused node's label holds its type's `[data-icon]` (R243 Dots, R260 for tags) |
| Dimming | Unchanged (R244): a dimmed node's label, shown or not, has computed `opacity` 0.25 |
| Invariants a test checks | (i) at rest the shown set is exactly {centre} or ∅; (ii) every shown label belongs to a candidate; (iii) no two shown labels intersect, except two always-shown ones; (iv) every hidden candidate's box intersects a shown label of a lower rank or an always-shown label; (v) a hovered or focused node's label is shown within one frame |

### R271. What the vault graph holds (FR-GRP-04; D-3352, D-3359; graph.md R108, R113)

1. **Nodes:** every object of the vault, whatever its type (Daily Notes, Images and PDFs included), and one tag node per
   tag (D-3140): a Tag file's object, or a virtual tag used inline or in `tags:` without a file. Not nodes: anything under
   `_templates/` (FR-TPL-07) or `.trash/` (D-102), unresolved links, dates without a Daily Note. An NFC and an NFD form of
   one name are one node (FR-FMT-12).
2. **Edges:** every edge of graph.md R108 between two nodes, one per pair with every kind and direction listed (D-902);
   not edges: R108's list (self-links, `file:` of the object itself, plain dates, `icon` / `cover`).
3. **Per node:** type, title, path (none for a virtual tag), `data-tag-key` for a tag, the vault-wide degree (R113, D-975).
4. **Per answer:** the type counts of the whole vault in D-977's order (unfiltered), the count hidden by the type filter,
   and the totals. No centre, no depth, no cap, no `truncated` (D-3352).
5. **Filter:** `hiddenTypes` removes those types' nodes and their edges; `Tags` hides every tag node (D-3359).

### R272. The vault graph on the Mac (FR-GRP-04; D-3350, D-3362; boards A1, B1, B2)

| Part | Role / element | Rules |
| --- | --- | --- |
| Route | `graph` (no path) | the tab title and the window title `Graph of the vault` (D-3362); a history entry like any page |
| Header | `h1` `Graph of the vault`, then the text `· <vault name> · <n> objects` | `<n>` per AP-2710 (proposal: the vault's total, unfiltered, as board B2) |
| Toolbar | | the `<k> hidden` status (`graph.hidden`, absent when 0) and the `Filters` button as the full view's (graph.md FR-GRP-02 AC-51): funnel, chevron, the pill `<k>` and the description `<k> types hidden` when types are hidden. **No** `Depth` group, no `Recenter` (board A1) |
| Filters popover | `dialog` `Filters` | fieldset `Types` (`All`, `None`, one `checkbox` per type with swatch, plural name and count, R271 (4)'s order and counts), `checkbox` `Size nodes by links`. As AC-51's popover: placement, focus, Esc, a click on the canvas |
| Canvas | SVG `role="group"` named `Graph of the vault: <n> objects` | R242's marks and sizes (by vault-wide degree when size by links is on) without a centre: no `[data-centre-ring]`, no `data-size-step="centre"`, no `data-depth`; R244's edges in one tier: every edge `stroke-opacity` 0.5 as the type-page display (views.md FR-QRY-07 AC-43 (4)) — see AP-2716; R270's labels; zoom buttons `Zoom in`, `Zoom out`, `Fit to screen` |
| Layout | | the local graph's force layout (graph.md R245, R257) without a centre: no pinned node, no ring other than R245's tile-mode ring of the (all depth-1) nodes, no circle for unlinked nodes (D-3367), on graph.md R263's drawing area (1,500 px² per node above 150; D-3143, D-3147, D-3148); seeded, the same positions for the same answer and canvas; the first camera and `Fit` show every mark (inside the canvas, 24 px margin up to 150 nodes). A filter change lays the graph out fresh at any size (D-3366); a vault change keeps the places (D-3361) |
| Hint | text | the full view's hint by mode (`Click to preview · double-click to open`, `Hover to preview · click to open`, `Click to open`; R120). See AP-2715 |
| Preview | slice P's popover `Preview: <title>`, placed as graph.md R253 | first line `<Type> · <n> connections` (vault-wide degree), no connection phrase (no centre), then `Local graph` and `Open` (board B1); no `Center graph here`, no `In full graph`. Opening and closing by mode as R253 |
| `Local graph` | | `graph/<that object's path>` (NFC) as a new history entry; absent on a virtual tag (it has no path, so no `graph/<path>`) |
| States | in the canvas's place | loading after 300 ms (`Building the graph…`, `status`, D-3358); an error (`graph.error`, `role="alert"`); an empty vault and all types hidden per AP-2714 |
| Absent | | the right panel (no object: D-127, ⌘\ does nothing), the cap line, `Show all`, `Depth <d> · <m>` |

### R273. Where it opens, history and stored state (FR-GRP-04, FR-NAV-04, FR-NAV-03, FR-STO-07; D-3351, D-3360, D-3362; boards C1, C2)

| Part | Rule |
| --- | --- |
| Mac sidebar | an entry `Graph` directly after `Queries` (before `Trash`), Lucide `network` icon, no count; `aria-current="page"` while the route is `graph`, on no other route (board C1) |
| Phone Menu page | the same entry `Graph` directly after `Queries` (before `Settings`), same icon, no count; a tap opens the phone page `graph` (board C2) |
| Command | `Open graph of the vault` (palette only, **no shortcut**, `needsVault: true`); on every route with a vault, listed and enabled; on the phone in its command list. ⇧⌘G stays `Open graph` (the local graph) |
| History | Opening it pushes `graph`; Back and Forward reach it like any page. Back from a `Local graph` opened from it returns to `graph` with the camera it had (zoom and pan ± 0.5 px) and without a new `graph_vault` request when the vault didn't change (D-3362). Opening it while shown adds no entry |
| Stored state | under `vaults[<vault path, NFC>].graph.vault` (name per the contract) in `ui-state.json` (Mac: Application Support; phone: private storage): at most `hiddenTypes` and `sizeByLinks`; apart from `graph.full` and `graph.panel`; missing = every type shown and `sizeByLinks` on (D-3360). Never `depth`, zoom, pan or selection. Never in the vault |
| Phone route | `graph` leaves `PHONE_NOT_OFFERED` for the vault graph only (D-3061 still holds for every other missing-path case) |

### R274. The vault graph on the phone (FR-GRP-04, FR-UX-04; D-3351; boards D1, D2; android-graph.md RA28, RA29)

| Part | Rule |
| --- | --- |
| App bar | `Back` (RA8's history rule); `h1` `Graph of the vault`; under it `[data-graph-subtitle]` `<n> objects · <m> links` (`<n>`, `<m>` per AP-2710), then ` · <k> hidden` when types are hidden; at the right a `button` `Filters` (funnel, `aria-haspopup="dialog"`, `aria-expanded`). No control row, no `Depth`, no `More actions` |
| Canvas | from the app bar to the bottom bar, the viewport's full width; R272's marks, edges, labels and layout for the phone canvas's size; `Zoom in`, `Zoom out`, `Fit to screen` ≥ 48 × 48 px at its bottom right |
| Input | RA29: a tap within 24 px selects the nearest node (R244 highlight, R270 labels) and opens the sheet; a tap on empty canvas clears; one finger pans, two zoom (25 %…400 %, or lower for the fit, D-3147); no double-tap open; no node drag |
| Sheet | `complementary` `Preview`, not modal (RA28): `<title>`, `<Type> · <n> connections`, `Local graph` and `Open` (board D2). `Local graph` opens the phone's `graph/<path>`; `Open` opens the object with one `nav_opened` |
| Filters sheet | `dialog` `Filters` (`graph.filtersButton`), `aria-modal="true"`: fieldset `Types` (`All`, `None`, one `checkbox` per type with swatch, plural name and count) and `checkbox` `Size nodes by links`; no `Depth`, no preset; changes apply at once behind it; `Close` in its head |
| Back | closes the Filters sheet, else the preview sheet (clearing the selection), else goes back (RA12) |
| States | R272's, in the canvas's place |

### R275. Strings and commands (FR-UX-03, NFR-OTH-02; proposals for the contract)

New keys: `graphVault.title` `Graph of the vault` (h1, tab and window title, phone app bar) ·
`graphVault.count` `{count} objects` (plural; reuse `graph.count` if the contract prefers) · `graphVault.links` `{count} links`
(plural) · `graphVault.canvas` `Graph of the vault: {count} objects` (plural) · `graphVault.localGraph` `Local graph` ·
`nav.graph` `Graph` (sidebar and Menu entry) · `cmd.graph.openVault` `Open graph of the vault` · `graphVault.a11y.node`
`{connections}. {position}.` · `phone.graph.vaultNodeName` `{title}, {type}, {connections}` · AP-2714's two state texts.
Reused: `graph.hidden`, `graph.filtersButton`, `graph.panel.typesHidden`, `graph.types`, `graph.types.all`,
`graph.types.none`, `graph.sizeByLinks`, `graph.zoomIn`, `graph.zoomOut`, `graph.fit`, `graph.hint.*`, `graph.preview.label`,
`graph.preview.connections`, `graph.connectionsCount`, `graph.a11y.name`, `graph.a11y.position`, `graph.canvas.help`,
`graph.loading`, `graph.error`, `graph.back`, slice P's `Open` and `Close preview`. `{title}`, `{type}` and the vault name are
user content. Counts use the region's grouping (`1,387` / `1 387`).

---

## Criteria

### FR-GRP-04 The graph of the vault

- **AC-1** **`graph_vault` holds every object and link (R271; D-3359, D-3352; T2).** On `graph/`:
  1. `graph_vault({ hiddenTypes: [] })` returns exactly 25 nodes and 27 edges: the 25 of the table above, each edge E1…E27
     with the README's kinds and directions (relations with their key), one per pair; Osamělá with degree 0; `#nápad` with
     no path; Den, Graf and Smlouva as nodes of their types.
  2. Every node's degree equals the README's vault-wide degree; the type counts are 8, 1, 1, 1, 0, 2, 2, 1, 1, 1, 6, 1 in
     D-977's order; `hidden` is 0.
  3. No node's path is under `_templates/` or `.trash/`; no node for `Neexistující poznámka`, `Nikde` or `2026-10-30`; no
     edge from Šablona or Smazaná is counted (Plán 9, `#účty` 3).
  4. With the runtime `Pages/NFD odkaz.md` and Shrnutí renamed to its NFD name: 26 nodes, 28 edges, Shrnutí one node with
     its NFC path.
  5. The request carries no centre, depth, cap or `showAll`; the answer has no `truncated`.

  *(L4; L2: for random vaults with templates, trash, self-links, NFD names and unresolved links, the nodes are exactly the
  non-template, non-trashed objects and tags, and the edges equal the brute-force R108 edges; the fake core gives the same
  JSON as the core)* Test: `fr_grp_04_ac1_graph_vault_holds_every_object_and_link`
- **AC-2** **Filters and no cap (R271; D-3352, D-3359; T2).**
  1. `hiddenTypes: ["tag"]`: 19 nodes, 18 edges (E7, E8, E12, E13, E18, E20, E21, E24, E26 absent), `hidden` 6; the type
     counts are unchanged.
  2. Every type hidden but Page and Osoba: 10 nodes, 3 edges (E3, E22, E27), `hidden` 15. Every type hidden: 0 nodes,
     `hidden` 25.
  3. With the hub generated: 1,387 nodes and 1,547 edges, every one of them (no node dropped, Široký's 160 Lists
     included); with Tags hidden 1,381 and 1,538.
  4. Two calls, and a call after deleting and rebuilding the index, give identical answers (AR-01). A new request from the
     same window cancels the running one (graph.md FR-GRP-01 AC-9's rule).

  *(L4)* Test: `fr_grp_04_ac2_filters_and_no_cap`
- **AC-3** **The page `graph` on the Mac (R272; D-3362; board A1).** From `note/Pages/Plán čtvrtletí.md`, running `Open
  graph of the vault`:
  1. The route is `graph`; the tab and the window title read `Graph of the vault`; the `h1` reads `Graph of the vault`
     followed by `· <vault name> · 25 objects` (the name the sidebar shows for the vault; AP-2710 for filtered counts); exactly one `graph_vault`
     request, `{ hiddenTypes: [] }`; no `graph_neighbourhood`; no `nav_opened`.
  2. The toolbar holds `Filters` (no pill) and the zoom buttons; no `Depth` group, no `Recenter`, no `<k> hidden`, no cap
     line or `Show all`; no right panel and ⌘\ does nothing.
  3. The canvas `Graph of the vault: 25 objects` draws 25 `[data-graph-node]` with the 25 keys and 27 `[data-graph-edge]`;
     every node is a dot (25 > 14) of 14 px (Plán, Rozpočet, Zápis) or 10 px (the others), in its type colour, no
     `[data-icon]`, no `[data-centre-ring]`, no `data-size-step="centre"`, no `data-depth`.
  4. Opening `graph` again from the palette sends no request and adds no history entry.

  *(L5; L6 once for the window title)* Test: `fr_grp_04_ac3_vault_graph_page_on_the_mac`
- **AC-4** **First paint fits the whole vault (R272; D-3143, D-3147; T3).** For the fixture (25), the fixture with Tags
  hidden (19), only Pages and Osoby (10, tiles) and the hub (1,387), at 1,440 × 980 and 800 × 500: after the first paint
  every `[data-node-mark]` lies inside the canvas (with 24 px margin up to 150 nodes); no two marks are closer than 2 px
  (layout units); `Fit to screen` after zooming gives the first camera's zoom again (± 0.01); two page loads give the same
  positions (± 0.01 px); for the hub the zoom-out limit is the first camera's zoom when that is below 25 % (D-3147). Edges
  are 1 px `--muted`, no marker, one per pair. *(L1 with the real d3-force; L5)* Test: `fr_grp_04_ac4_first_paint_fits_the_vault`
- **AC-5** **Unlinked objects sit where the layout puts them (D-3353; AP-2712).** On the fixture, Osamělá (degree 0) is
  drawn like any node, with no other mark, badge, colour or group than its type's dot. No placement rule of its own
  (D-3367): with Tags hidden, Osamělá and Faktury are not on a common circle around the canvas's centre (their distances
  from it differ by more than 2 px or they aren't the only nodes outside every linked node), and the positions of every node
  equal the local graph's force layout of the same answer without a centre (± 0.01 px). *(L1; L5)* Test: `fr_grp_04_ac5_unlinked_objects_get_no_special_treatment`
- **AC-6** **No titles at rest; the pointed node shows its neighbourhood (R270; D-3354…D-3357; board B1; T3).** On the
  fixture (25 dots), click mode:
  1. At rest no `[data-graph-label]` has `data-label-shown="true"`, at 25 %, 100 %, 250 % and 400 % and after `Fit to
     screen`; the same on the hub (1,387).
  2. Hovering Plán: Plán's label is shown with the `file-text` `[data-icon]` within one frame; the candidates are Plán and
     Rozpočet, Zápis, Shrnutí, Graf, Úkol, Den, `#účty`, `#nápad`, Recept; R270's invariants (ii)…(iv) hold; E1…E9 are
     highlighted and the other 15 nodes dimmed (R244). Leaving: no label shown.
  3. A click on Rozpočet selects it: its label and those of Plán, Jana, Výdaje, `#účty`, `#finance`, Zápis per R270; moving
     the pointer away keeps them; zooming to 400 % keeps the invariants; Esc clears the selection and no label is shown; a
     click on empty canvas does the same.
  4. With Rozpočet selected, hovering Den adds Den's label (always shown) and its candidates Plán and Nákup; leaving Den
     restores Rozpočet's set.
  5. Moving the focus with the arrows to Jana (nothing selected) shows Jana's label with the `user` icon and her candidates
     (Rozpočet, Zápis, Beta).
  6. Only Pages and Osoby (10, tiles): labels follow R243 with no centre unchanged: at rest at least one label is shown and
     invariants 2 and 3 of graph.md FR-GRP-05 AC-10 hold.

  *(L1 for the candidate set and the plan; L5)* Test: `fr_grp_04_ac6_no_titles_at_rest_in_the_vault_graph`
- **AC-7** **The preview offers the local graph (R272; board B1; T2).** Click mode, on the fixture:
  1. A click on Rozpočet opens the popover `Preview: Rozpočet 2027` beside it (graph.md R253's placement), with
     `Projekt · 6 connections`, no connection phrase, then `Local graph` and `Open`; no `Center graph here`, no `In full
     graph`. Nothing is written; no `nav_opened`.
  2. `Local graph` opens `graph/Projekty/Rozpočet 2027.md` (one history entry) drawing Rozpočet's local graph at the full
     view's stored depth.
  3. `Open` opens `note/Projekty/Rozpočet 2027.md` with one `nav_opened`; a double-click on a node does the same, ⌘-double-
     click too (in place, D-970).
  4. `#nápad` (virtual): the popover has `Tag · 2 connections` and `Open` (to `tag/nápad`), no `Local graph`. `#účty`
     (a Tag file) has both.
  5. Hover mode: resting on Rozpočet for 1,000 ms opens the popover without selecting; a click opens the object. Off: a
     click opens; no popover. ⌥Space on the focused node opens the popover in every mode.

  *(L5)* Test: `fr_grp_04_ac7_preview_offers_local_graph_and_open`
- **AC-8** **Filters (R272; D-3359, D-3361; board B2; T2).** On the fixture:
  1. `Filters` opens the `dialog` `Filters` with the focus on `All`; `Types` lists Pages 8, Tasks 1, Quick Notes 1, Daily
     Notes 1, Cesty 0, Osoby 2, Projekty 2, Schůzky 1, Images 1, PDFs 1, Tags 6, recept 1, each ticked; `Size nodes by
     links` is ticked.
  2. Unticking Tags redraws behind the open popover: 19 nodes, 18 edges, no tag node; the pill `1` and the description `1
     type hidden`; `6 hidden` in the toolbar; the graph redraws: the positions equal a fresh layout of the new answer
     (± 0.01 px; D-3366); a selected node that stays drawn stays selected. Ticking Tags again redraws fresh with the 25.
  3. `None` draws AP-2714's all-hidden state; `All` brings the 25 back.
  4. Unticking `Size nodes by links` makes every dot 10 px.
  5. With the hub, unticking Tags draws 1,381 nodes and lays them out fresh (the positions equal a fresh layout of the new
     answer, ± 0.01 px; D-3149).
  6. A hidden type's nodes are removed, not faded (D-3366).

  *(L5; L1 for the layout choice)* Test: `fr_grp_04_ac8_filters_types_and_size`
- **AC-9** **Live updates (D-3361; T2).** With `graph` shown, another program (the fake core's change in L5, the helper
  process in L6):
  1. writes `Pages/Nový most.md` (`id: 01JBGR0000000000000000R040`, `type: page`, body `[[Osamělá]] a [[Plán čtvrtletí]].`):
     within 2 s 26 nodes, 29 edges, the header `26 objects`, Osamělá `small` with one edge; every node drawn before keeps its
     position (± 0.5 px);
  2. moves `Pages/Výdaje 2026.md` to `.trash/`: within 2 s 25 nodes, 28 edges (E11 gone), Výdaje not drawn; a selected
     Výdaje is cleared with its popover;
  3. renames `Pages/Shrnutí.md` to `Pages/Souhrn.md` with `title: Souhrn` and every `[[Shrnutí]]` rewritten: within 2 s the
     node at the same position (± 0.5 px) is named `Souhrn, Page`;
  4. writes to `_templates/Page/Šablona.md` or `.trash/Pages/Smazaná.md`: nothing changes.

  Each update sends at most one `graph_vault` per change batch; nothing is written. *(L5; L6 once for 1)*
  Test: `fr_grp_04_ac9_live_updates_keep_places`
- **AC-10** **Loading, error, empty and all hidden (R272; D-3358; AP-2714).**
  1. On opening (live updates: FR-GRP-01 AC-106, D-3594), with the fake core answering after 800 ms: nothing at 299 ms; from 300 ms the skeleton and `Building the graph…` in
     a `status` region; `Filters` stays usable; the answer replaces it.
  2. An error other than `Cancelled` and `NotReady` shows `Couldn't draw the graph. Try again.` (`role="alert"`) in the
     canvas's place.
  3. On `new-empty/` (no objects): AP-2714's empty state, `Filters` `aria-disabled`, the header `0 objects`, no request
     error.
  4. With every type hidden: AP-2714's all-hidden state with `Show all types`, which ticks every type.

  *(L5)* Test: `fr_grp_04_ac10_loading_error_empty_and_all_hidden`
- **AC-11** **The phone page (R274; D-3351; boards D1, D2; T2).** At 412 × 915 and 360 × 800, on the fixture:
  1. From the Menu page's `Graph`: the route `graph`, the app bar `Back`, `Graph of the vault`, the subtitle `25 objects ·
     27 links`, `Filters`; 25 dots and 27 edges; no label shown at rest; every mark inside the canvas at the first paint;
     the node positions equal the shared layout for the phone canvas's size (± 0.01; android-graph.md FR-GRP-01 AC-64's
     method).
  2. A tap on Rozpočet: its edges in the accent, its and its neighbours' labels per R270, and the sheet with `Rozpočet
     2027`, `Projekt · 6 connections`, `Local graph`, `Open`. A tap on empty canvas clears it and no label is shown.
     Pinching to 400 % at rest shows no label.
  3. `Local graph` opens `graph/Projekty/Rozpočet 2027.md` (the phone's local graph page); Back returns to `graph` with
     its camera (± 0.5 px) and no new request.
  4. `Filters` opens the `Filters` sheet (Types with the counts of AC-8, `Size nodes by links`; no Depth, no preset);
     unticking Tags draws 19 nodes and the subtitle gains ` · 6 hidden` (AP-2710); Back closes the sheet.
  5. With the hub: 1,387 dots; the first camera fits them; `1,387 objects · 1,547 links`.

  *(L5p; LA once with the owner's OK)* Test: `fr_grp_04_ac11_vault_graph_on_the_phone`
- **AC-12** [manual] **Design review.** The owner compares the built vault graph (the fixture and his generated vault, a
  hover, a selection with its popover, Filters with Tags hidden) on the Mac in light and dark, and the phone page with a
  tap and its sheet, with boards `GraphVault` A1, B1, B2, C1, C2, D1, D2 and `GraphVaultDark`, and records each deviation
  as an issue or accepts it. *(manual)*

### FR-GRP-05 No titles on dots at rest, in every view (D-3354…D-3357; adds to AC-1…AC-17)

- **AC-18** **The full local view (R270; T3).** Click mode, at 1,440 × 980:
  1. Plán at depth 2 (21 dots) and depth 3 (23): at rest only Plán's label is shown (rank 1), at 25 %, 100 %, 250 % and
     400 % and after `Fit to screen`; ranks are R243's (graph.md FR-GRP-05 AC-10 (4)).
  2. Hovering Rozpočet: Rozpočet's label shown within one frame with the `folder` icon; candidates Plán, Jana, Výdaje,
     `#účty`, `#finance`, Zápis; invariants (ii)…(v). Leaving: only Plán's.
  3. Clicking Rozpočet keeps its set after the pointer leaves and while the popover is open; Esc, a click on empty canvas
     and `Close preview` each leave only Plán's label.
  4. Rozcestník at depth 2 (hub, 161): at rest only Rozcestník's; hovering Paprsek 01 shows Paprsek 01's label and its
     candidates Rozcestník, Uzel 01-a, Uzel 01-b, Uzel 01-c, per R270.
  5. Tile mode is unchanged: Plán at depth 1 (10), Rozpočet at depth 1 (7) and `#účty` at depth 2 (14) show every label
     at the first paint (graph.md FR-GRP-05 AC-13).

  *(L1 for the candidate set and the plan; L2: for random dot-mode models, positions, titles, selections and hovers, R270's
  invariants (i)…(iv) hold; L5)* Test: `fr_grp_05_ac18_no_titles_on_dots_full_view`
- **AC-19** **The side panel (R270; T3).** In the panel at 240, 288 and 480 px: Plán at depths 2 and 3 and Rozcestník at
  depth 1 (41): at rest only the centre's label; a click on Rozpočet (Plán, depth 2) gives AC-18 (2)'s set and keeps it until
  Esc or a click on empty canvas; Plán at depth 1 keeps graph.md FR-GRP-05 AC-14 (every depth-1 label but `#nápad`).
  *(L5)* Test: `fr_grp_05_ac19_no_titles_on_dots_panel`
- **AC-20** **The phone's page and Graph tab (R270; T3).** At 412 × 915 and 360 × 800, on `graph/Pages/Plán čtvrtletí.md`
  at depth 2 and in Plán's note's Graph tab at depth 2: at rest only Plán's label, also after `Zoom in` ×5 and a pinch to
  400 %; a tap on Rozpočet shows its set (no hover step on the phone) and keeps it while the sheet is open; a tap on empty
  canvas, or Back closing the sheet, leaves only Plán's. Depth 1 (tiles) unchanged. *(L5p)* Test: `fr_grp_05_ac20_no_titles_on_dots_phone`

### FR-QRY-07 No titles on the Graph display's dots (D-3354; adds to AC-1…AC-48)

- **AC-49** **The type-page Graph display (R270; views.md R247; T3).** On the overlay:
  1. `All Books` as Graph (19 dots): at rest no label is shown, at 50 %, 100 %, 250 % and after `Fit to screen`.
  2. Hovering Atlas mlhy: its label (with its type's `[data-icon]`) and those of its result neighbours Mapa bez severu,
     Noční vlak, Čarovná mapa, Cizí přístavy, Mlhy nad Vltavou per R270; a click keeps them until Esc or a click on empty
     canvas; then none.
  3. `Výborné knihy` (4 tiles): unchanged, labels by priority with no centre, at least one shown (FR-QRY-07 AC-43 (5)).

  *(L5)* Test: `fr_qry_07_ac49_graph_display_no_titles_on_dots`

### NFR-PERF-11 The vault graph (D-3358; adds to AC-1…AC-8)

- **AC-9** **1,000 objects in < 1.5 s (D-3358).** (1) A vault generated by `tools/gen-vault --seed 1 --small-images` with
  `--notes`, `--images` and `--tags` chosen so that `graph_vault` returns between 1,000 and 1,050 nodes (the test prints
  the count): from `graph-request` to `graph-ready` on the reference Mac, 3 warm-up and 20 timed runs, p95 < 1,500 ms
  (L6, with the owner's OK). (2) The layout alone for 1,000 nodes on R263's area at 900 × 640: p95 reported with AC-8's
  numbers, no new limit (L1). (3) The 5,000-note reference vault (`--seed 1`): the same measure reported with the node and
  edge counts, no target. (4) The phone's time on the AVD reported, no target (LA). *(L1; L6; LA)*
  Test: `nfr_perf_11_ac9_vault_graph_of_a_thousand_objects`

### AR-03 `graph_vault` on the Mac and on Android (adds to AC-1…AC-19)

- **AC-20** **The command in every set.** `graph_vault` lives in `tegg-index` with no desktop-only dependency (AR-03's
  static rule); the host test of AR-03 AC-9 finds it in the macOS and the Android command sets, capabilities and handlers;
  the `android-check` step compiles (XC); on the AVD `graph_vault` on the pushed fixture answers 25 nodes and 27 edges
  (LA, with the owner's OK); the IPC client calls it only on the route `graph`. *(L0; L1; XC; LA)*
  Test: `ar_03_ac20_graph_vault_on_mac_and_android`

### FR-NAV-04 `Graph` in the sidebar and on the Menu page (R273; adds to AC-1…AC-17)

- **AC-18** **The entry (boards C1, C2).** On the Mac, the sidebar holds `Graph` directly after `Queries` and before `Trash`,
  with the `network` icon and no count; a click opens `graph`; it has `aria-current="page"` there and on no other route. On
  the phone (412 × 915), the Menu page holds the same entry after `Queries` and before `Settings`; a tap opens the page
  `graph`; with no vault neither shows it. *(L5; L5p)* Test: `fr_nav_04_ac18_graph_entry_after_queries`

### FR-NAV-03 The vault graph in history (R273; D-3362; adds to AC-1…AC-23)

- **AC-24** **Back returns with the camera.** On the Mac: Plán's note → `graph` (sidebar) → zoom in twice and pan by
  (50, 30) px → select Rozpočet → `Local graph` → Back: the route is `graph`, the camera equals the one before (± 0.5 px,
  ± 0.01 zoom), no new `graph_vault`; Back again → Plán's note; Forward → `graph`. On the phone: Menu → `Graph` → the same
  steps with a tap and the sheet's `Local graph`, system Back. *(L5; L5p)* Test: `fr_nav_03_ac24_back_returns_to_the_vault_graph`

### FR-STO-07 The vault graph's state is machine-local (R273; D-3360; adds to AC-1…AC-22)

- **AC-23** **One state per device, apart from the local graph's.** With no stored state the vault graph shows every type
  and size by links on, and opening it writes nothing. Unticking Tags writes exactly one `ui_state_set` whose
  `graph.vault` is `{ hiddenTypes: ["tag"], sizeByLinks: true }`, leaving `graph.full` and `graph.panel` unchanged; a
  relaunch restores it (L6); the full local view's stored `hiddenTypes` don't apply to it, nor its to them. Zoom, pan and
  selection are never stored. On the phone the same in private storage (`run-as`, LA). No file under the vault changes.
  *(L5; L5p; L6; LA)* Test: `fr_sto_07_ac23_vault_graph_state_is_machine_local`

### FR-UX-04 The phone page (R274; adds to AC-1…AC-26)

- **AC-27** **Layout and touch targets.** At 412 × 915, 360 × 800 and 915 × 412 (landscape): the app bar, then the canvas
  to the bottom bar's top (± 1 px) at the viewport's width; no page scroll; `Back`, `Filters` and the zoom buttons ≥ 48 ×
  48 px; the sheets keep out of the safe areas; a rotation lays out again and fits. *(L5p)*
  Test: `fr_ux_04_ac27_vault_graph_page_layout`

### FR-SYN-06 The vault graph writes nothing (adds to AC-1…AC-69)

- **AC-70** **A tour leaves the vault untouched (T1).** On `graph/` with the hub, on the Mac and the phone: open the vault
  graph from the sidebar, the palette and the Menu page; hover, click, tap, double-tap and long-press nodes; open and close
  previews; zoom, pan, `Fit`; tick and untick every type and `Size nodes by links`; open `Local graph` and go Back; resize;
  (LA) background and cold start. Every vault file keeps its bytes, mtime and inode; no write command is sent;
  `ui-state.json` is written only by the filter and size changes (`graph.vault`). *(L5; L5p; L6; LA)*
  Test: `fr_syn_06_ac70_vault_graph_tour_writes_nothing`

### FR-UX-03 The vault graph by keyboard (R273; adds to AC-1…AC-70)

- **AC-71** **Command and keys.** The palette lists `Open graph of the vault` with no shortcut on note, type, search, tag
  and settings routes, and runs it; ⇧⌘G still runs `Open graph` and is not bound to it. On `graph`: Tab reaches `Filters`,
  then the canvas, and the arrows move between nodes (R120); ⏎ selects in click mode; ⌥Space previews; Esc clears the
  selection, a second Esc moves the focus to the `h1`. `Graph: Depth 1…3`, `Graph: Recenter` and ⇧⌘G per AP-2713. *(L5)*
  Test: `fr_ux_03_ac71_vault_graph_command_and_keys`

### FR-UX-08 Accessibility of the vault graph (adds to AC-1…AC-44)

- **AC-45** **VoiceOver on the Mac.** The canvas is a `group` named `Graph of the vault: 25 objects` with
  `graph.canvas.help` as its description; each node is named `<title>, <Type>` with the description `<n> connections.
  <i> of 25.` (AP-2713 for the order); the sidebar entry is named `Graph` and carries `aria-current` per FR-NAV-04 AC-18; the popover is a `dialog` `Preview: <title>`;
  axe reports no violation on `graph` with and without the popover. Reduce motion: no animated transition on a filter
  change or live update. *(L5)* Test: `fr_ux_08_ac45_vault_graph_for_voiceover`
- **AC-46** **TalkBack on the phone.** Each node is named `<title>, <Type>, <n> connections` (`phone.graph.vaultNodeName`);
  `Back`, `Filters`, the zoom buttons and the sheet's `Local graph` and `Open` are named buttons; activating a node selects
  it and moves the focus into the sheet (android-graph.md FR-UX-08 AC-40's rule). *(L5p)*
  Test: `fr_ux_08_ac46_vault_graph_for_talkback`

### FR-UX-05 The vault graph in both themes (adds to AC-1…AC-39)

- **AC-40** **Contrast.** In light and dark, on the Mac (`graph` at rest, with Rozpočet selected and its popover, the
  Filters popover with Tags hidden, the loading and empty states) and on the phone (D1, D2 and the Filters sheet): axe
  `color-contrast` reports zero violations outside `[data-dimmed="true"]`; no colour from the other theme (FR-UX-05 AC-5);
  the sidebar's current `Graph` entry is told apart by more than colour. *(L5; L5p)*
  Test: `fr_ux_05_ac40_vault_graph_in_both_themes`

### NFR-OTH-02 Strings of VG (adds to AC-1…AC-36)

- **AC-37** **Catalog, plurals, pseudo-locale.** R275's new keys are in the catalog with those texts; no literal in the
  vault graph's modules (AC-1's L0 rule). With the Czech test catalog, `{count} objects` and `{count} links` pick three
  forms for 1, 3 and 5, and `1 387` groups with a no-break space. With the pseudo-locale every string on `graph`, the
  sidebar and Menu entry, the popover, the sheets and the states shows inside `⟦ ⟧`, except titles, type names, tag names
  and the vault name. *(L0; L1; L5; L5p)* Test: `nfr_oth_02_ac37_vault_graph_strings`

---

## Existing criteria and tests D-3354 changes (D-3363)

Not edited here. They change as one decision (D-3363) in the red-test step; each test change carries
`AC-Test-Change: D-3354 hides titles on dots at rest; approved-by: owner`. The rule for every row: **in dot mode (more than
14 drawn nodes) the checks of shown labels follow R270; tile mode is unchanged.** A test that fails for any other reason,
or a change that isn't about which labels are shown, goes back to the owner. The test author confirms the list with
`./verify coverage` and a red run before the build.

**Criteria**

| Criterion | Old | New |
| --- | --- | --- |
| graph.md R243 rows Rank, Rule, Dots | the walk over every label, at every zoom | read with R270 in dot mode: the walk over the candidates only; ranks unchanged |
| graph.md FR-GRP-05 AC-10 (2), (3), (5)…(7) | invariants 2 and 3 over every label; Rozcestník at depth 2 "shows more than the centre's label" | depth 1 unchanged; at depths 2, 3 and Rozcestník: R270's invariants (i)…(v); at rest only the centre's label |
| graph.md FR-GRP-01 AC-53 | Rozcestník at depth 2 and Široký at depth 1: "labels follow R243" | labels follow R270 (only the centre's at rest) |
| graph.md FR-GRP-01 AC-56 (3) | panel, depths 1–3: invariants 2 and 3 | depth 1 unchanged; depths 2 and 3 per R270 |
| graph.md R254 rows Full-view label target and Panel label target; FR-GRP-05 AC-13, AC-14 | every label shown at the first paint for each listed graph | only the listed graphs with ≤ 14 drawn nodes keep "every label"; Plán at depths 2 and 3 (with Krátké eseje too), Uzel 01-a at depths 1 (17) and 2 (21) and Třicítka (30) show only the centre's label at rest |
| graph.md FR-GRP-01 AC-71 (Rozcestník part) | FR-GRP-05 AC-10's invariants 1…3 at depth 2 | R270's invariants; the centre's label shown |
| graph.md FR-GRP-08 AC-10 (4) | invariants 1…3 "for its graphs and zooms" | read with R270 for its dot-mode graphs (Plán at depths 2 and 3) |
| graph.md FR-GRP-08 AC-11 (2) (phone, Rozpočet selected at depth 2) | invariants hold over every label | R270's invariants with Rozpočet selected; ranks unchanged |
| graph-panel.md FR-GRP-01 AC-32 | Rozcestník at depth 1 (41): "each with its label" (already read with R243) | only Rozcestník's label at rest |
| android-graph.md FR-GRP-01 AC-63, last bullet | "At 250 % more labels are shown than at 100 %" | in dot mode at rest none more at any zoom (D-3356); in tile mode no fewer |
| android-graph.md FR-GRP-05 AC-12, third bullet | invariants 2 and 3 at both widths | read with R270 in dot mode (its test checks depth 1, unchanged) |
| android-note-tabs.md FR-GRP-01 AC-81 ("labels are AND-5a's") | R243 | R270 at depth 2 (FR-GRP-05 AC-20) |
| views.md R247 row Nodes and edges ("labels by priority with no centre"); FR-QRY-07 AC-43 (5) | at least one label shown on `All Books` (19 dots) | `All Books`: none at rest (FR-QRY-07 AC-49); `Výborné knihy` (tiles) keeps "at least one" |
| graph.md R254 Fill row, R257 Fill row; FR-GRP-01 AC-69, AC-75 (3), FR-GRP-01 AC-85 (2)'s Fill | the union of marks and every **shown** label | wording unchanged; in dot mode the shown labels are only the centre's, so the measured union changes (to check: see the tests below) |

**Tests whose label checks change in dot mode**

| Test file | Test(s) | Change |
| --- | --- | --- |
| app/webkit/graph_gr.ac.test.ts | `fr_grp_05_ac10_labels_by_priority_never_overlap`, `…_hub`, `…_selection` | invariants per R270; the hub's "more than the centre's label shown" and its hunt for a hidden label by zooming out become "only the centre's at rest"; the selection's checks over Rozpočet's candidates |
| app/webkit/graph_gr.ac.test.ts | `fr_grp_01_ac53_cap_banner_without_hidden_labels` | `labelInvariants` on Rozcestník d2 and Široký d1 → R270 at rest |
| app/webkit/graph_gr.ac.test.ts | `fr_grp_05_ac9_label_text_style_and_halo` | (1)'s 11.5 px check iterates shown labels at depth 2: with only Plán shown, measure with Rozpočet selected (to check) |
| app/webkit/graph.ac.test.ts | `fr_grp_01_ac17_depth_one_is_never_cut` | `labelInvariants` on Široký d1 (161) → R270 |
| app/webkit/graph_panel.ac.test.ts | `fr_grp_01_ac32_panel_cap_sixty_and_lower_depth_offer` (`labelsPerR243` on Rozcestník d1) | invariant (iv) instead of "every hidden label meets a shown one" |
| app/webkit/graph_panel_gr.ac.test.ts | `fr_grp_01_ac56_panel_draws_the_same_marks_and_labels` | invariants at depths 2 and 3 → R270 |
| app/webkit/graph_gp_layout.ac.test.ts | `fr_grp_05_ac13_every_label_up_to_thirty_nodes`, `fr_grp_05_ac13_every_label_after_fit_and_depth_change` | "every label shown" only for listed graphs ≤ 14; dot-mode ones: only the centre's |
| app/webkit/graph_gp_layout.ac.test.ts | `fr_grp_05_ac14_every_depth_one_label_in_the_panel` | Uzel 01-a d1 (17) and d2 (21), Plán d2, d3: only the centre's |
| app/webkit/graph_gp_layout.ac.test.ts | `fr_grp_01_ac71_spacing_leaves_room_for_labels_rozcestnik` | `labelInvariants` → R270 |
| app/webkit/graph_gp_layout.ac.test.ts | `fr_grp_01_ac71_spacing_leaves_room_for_labels`, `fr_grp_01_ac69_drawing_fills_the_canvas`, `fr_grp_01_ac72_…` (`fillOnScreen`, `screenBoxes`) | to check: the fill union counts shown labels; dot-mode graphs now count only the centre's |
| app/webkit/graph_gl_layout.ac.test.ts | `fr_grp_01_ac75_aspect_limit_for_rings_and_force_layouts_forces_*` (`fillOnScreen`) | to check, as above |
| app/webkit/graph_gl_tags.ac.test.ts | `fr_grp_08_ac10_tag_label_hash_name_below_ranks` and `…_${theme}` where they apply invariants on Plán d2 / d3 | R270's invariants in dot mode |
| app/webkit/phone_graph_gl_tags.ac.test.ts | `fr_grp_08_ac11_tags_as_nodes_on_the_phone_*` (2) | `labelInvariants` with Rozpočet tapped → R270 |
| app/webkit/phone_graph_touch.ac.test.ts | `fr_grp_01_ac63_pan_and_zoom_by_touch` (the 250 % label count) | dot mode: no more shown at 250 % at rest |
| app/webkit/phone_graph_quality.ac.test.ts | `fr_ux_08_ac40_activation_selects_and_focuses_the_sheet` (iterates shown labels) | to check |
| app/webkit/views_graph.ac.test.ts | `fr_qry_07_ac43_graph_display_uses_gr1_look` (5) | `All Books`: no label at rest; the weight and cut checks move to a hovered Atlas |
| app/test/graph_gr_model.ac.test.ts | `fr_grp_05_ac10_labels_by_priority_never_overlap` (L1/L2 on `labelRanks`, `labelPlan`) | to check: unchanged if the contract keeps `labelPlan` pure and adds the candidate filter; else its dot-mode cases follow R270 |
| app/test/graph_gl_tags.ac.test.ts | `fr_grp_08_ac10_tag_label_hash_name_below` (ranks and plan) | as above |
| app/test/graph_gp_model.ac.test.ts, app/test/graph_gl_model.ac.test.ts | the fill helpers (`labelPlan` with the centre always) behind `fr_grp_01_ac69`, `ac71`, `ac75` | to check: the helper's "shown" set in dot mode becomes {centre} |

Unchanged (checked): `fr_grp_05_ac3_labels_below_nodes_and_zoom` (measures every laid-out label), `fr_grp_05_ac8_…_hover`
(hover shows the icon), `fr_grp_03_ac10_…` (dimming), `fr_grp_05_ac16_…` (rings, tiles),
`fr_grp_01_ac43_panel_canvas_size_scale_and_labels` (depth 1), `fr_grp_05_ac12_marks_and_labels_on_the_phone` (labels at
depth 1; ranks at depth 2), `fr_grp_08_ac10_…_hover` and `…_dot_icon`, `fr_grp_01_ac85_…` (3) (depth 1),
`fr_grp_08_ac11_tags_as_nodes_on_the_phone` on the AVD (depth 1). No Mac real-app (L6) test checks shown labels.

**Count:** 14 criteria rows (13 to change, 1 to check) and 19 test rows covering 27 named tests (16 that change, 11 to
check).

---

## Trace: requirement → criteria

| Requirement | Criteria | Reference |
| --- | --- | --- |
| FR-GRP-04 | AC-1…AC-12 | R271…R275 |
| FR-GRP-05 | AC-18…AC-20 | R270 |
| FR-QRY-07 | AC-49 | R270, views.md R247 |
| NFR-PERF-11 | AC-9 | D-3358 |
| AR-03 | AC-20 | R271 |
| FR-NAV-04 | AC-18 | R273 |
| FR-NAV-03 | AC-24 | R273 |
| FR-STO-07 | AC-23 | R273 |
| FR-UX-04 | AC-27 | R274 |
| FR-SYN-06 | AC-70 | |
| FR-UX-03 | AC-71 | R273, R275 |
| FR-UX-08 | AC-45, AC-46 | R272, R274 |
| FR-UX-05 | AC-40 | |
| NFR-OTH-02 | AC-37 | R275 |

---

## Points for the owner (AP-2710…AP-2716)

Decided 2026-12-18: AP-2710 → D-3365, AP-2711 → D-3366 (hidden types are removed and the graph redraws, laid out fresh, on
every filter change), AP-2712 → D-3367 (no circle: the force layout alone), AP-2713 → D-3368, AP-2714 → D-3369,
AP-2715 → D-3370, AP-2716 → D-3371 (one tier, 0.5). The table keeps the proposals as asked.

| # | Point | Proposal | Affects |
| --- | --- | --- | --- |
| AP-2710 | **What the counts say when types are hidden.** The header `<n> objects` (Mac) and the subtitle `<n> objects · <m> links` (phone) aren't defined under a filter. Board B2 keeps `410 objects` with five types hidden. | `<n>` and `<m>` are the whole vault's totals, unfiltered (as B2); the hidden count shows apart: `<k> hidden` in the Mac toolbar and ` · <k> hidden` after the phone subtitle, as the local graph (R109, RA28) | FR-GRP-04 AC-3, AC-8, AC-11; R272, R274 |
| AP-2711 | **Hidden types fade or go.** Board B2's note says the other dots "fade but keep their place"; the local graph removes hidden types, and D-3361 lays out fresh above 150 after a filter change, which implies removal. | Removed, as the local graph (FR-GRP-02) and D-3361; the board's fade is not built | FR-GRP-04 AC-8 |
| AP-2712 | **Where unlinked objects sit.** D-3353 says "where the force layout puts them, no layout change"; the plan reuses the type-page display's centre-less layout, which puts results with no link on an outer circle (views.md AP-2280, D-2867). | Reuse that layout as it is: unlinked objects on the outer circle, as boards A1 and D1 show them on the outskirts. Alternative: the force layout alone, with no circle | FR-GRP-04 AC-5; R272 |
| AP-2713 | **Keyboard and local-graph commands on the vault graph.** ⇧⌘G (`Open graph`), `Graph: Depth 1…3` and `Graph: Recenter` have no current object there; where Tab lands in a centre-less canvas and the node order for VoiceOver aren't defined. | ⇧⌘G and `Open graph` listed disabled with `Open an object first`, as on other routes without an object; Depth and Recenter not listed; Tab lands on the most connected node and the order is by degree, then title, as the type-page display (views.md AP-2272, AP-2283) | FR-UX-03 AC-71, FR-UX-08 AC-45 |
| AP-2714 | **Empty vault and every type hidden.** No text is decided for a vault with no objects or with every type unticked. | No objects: `There are no objects in this vault yet.` (`graphVault.empty`) in the canvas's place, `Filters` `aria-disabled`. All hidden: `All {count} objects are hidden by the type filter.` (`graphVault.allHidden`, plural) with `Show all types` (reused) | FR-GRP-04 AC-10; R272, R275 |
| AP-2715 | **The hint line.** The board's hint adds `· drag to pan, pinch to zoom` to the full view's `Click to preview · double-click to open`. | Keep the full view's hint by mode unchanged (no new text); the phone has no hint line (RA28) | R272 |
| AP-2716 | **Edge opacity without a centre.** R244's two tiers (`spoke` 0.5 to the centre, `rest` 0.22) need a centre. | One tier at 0.5 for every edge, as the type-page display (views.md FR-QRY-07 AC-43 (4)). Alternative: every edge 0.22, quieter on a dense vault | FR-GRP-04 AC-4; R272 |
