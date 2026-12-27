# Acceptance Criteria: Local graph, core and full view (v1.0 slice G1)

> **Changed by slice GT (D-3140, D-3141, D-3142).** The cap of 150, `Show all` and tags as dead ends in parts one to six are replaced by part seven.

See [README](README.md) for conventions. Release v1.0 (BRD §11), slice **G1 "Graph core and full view"** (D-919; plan `docs/archive/plans/v1-local-graph-plan.md` §3), the second graph slice after slice P (object previews, [previews.md](previews.md)). G1 builds the neighbourhood query in `tegg-index` (D-911), its d3-force layout (D-913), the full-view route `graph/<path>` (D-914) with the filter column, the canvas and the preview column, the empty, loading, too-many and deleted states, and live updates. The graph only reads: it writes nothing to the vault, ever; its view state is machine-local (`ui-state.json`, D-906). Exit goal: from any object the owner opens its neighbourhood as a full view, filters it by type and connection, and previews and opens what is near it.

**Status: approved, 2026-10-29.** The owner accepted AP-827…AP-850 (end of this file) as proposed: D-970…D-993 (BRD v1.111). Contract: `docs/contracts/v1-graph.md`; ADR 0004 (`docs/adr/0004-graph-layout-d3-force-svg.md`).

**Scope.** FR-GRP-01 (the full view; the right panel's Graph tab is G2), FR-GRP-02 without presets, FR-GRP-03, FR-GRP-05, FR-GRP-06, FR-GRP-07, FR-GRP-08, the graph part of FR-TAG-05, NFR-PERF-11, and G1's checks of AR-01, FR-SYN-06, FR-UX-03, FR-UX-05, NFR-OTH-02 and the Reduce-motion part of FR-UX-08 that D-913 names. **Out of scope** (see [Seams](#seams-what-g1-leaves-for-g2-and-g3)): the panel's Graph tab, its depth and filters popover, its 60-node cap and its preview popover, panel → full view, FR-NAV-05 (G2); filter presets and `.tegg/graph.yml`, the keyboard map, VoiceOver reading, the List view, hover mode and Off in the graph, FR-UX-03 / FR-UX-08 beyond what is listed here, FR-LNK-12 in the graph (G3); the global graph (FR-GRP-04, v1.x); tabs (FR-NAV-06, D-970).

**Risk tiers** (test-strategy §3). G1 writes nothing, so its T1 risk is a write it shouldn't make (FR-SYN-06 AC-38). Its main risk is **T2, silently wrong data**: a missing or extra edge, a wrong depth, a node from `_templates/` or `.trash/`, a filter that hides more than it says, or a stale graph after an external change. Those criteria have exact node and edge sets from the fixture.

**Test layers** as in [previews.md](previews.md):

| Tag | Layer |
| --- | --- |
| L0 | Static checks (architecture-rules: AR-03, no desktop-only dependency in `tegg-index`) |
| L1 | Vitest: UI modules and React components in a DOM environment; the layout module with the real d3-force; the slice P preview component (never mocked) |
| L2 | Property test (proptest / fast-check): fixed seed plus one random seed per push, 10 × 1,000 runs nightly; a failing seed is logged and its minimized case becomes a fixture (TS-L2) |
| L4 | Rust: `tegg-index` / `tegg-core` on a temporary copy of the fixture on APFS (`crates/*/tests/ac_*.rs`) |
| L5 | Playwright on WebKit with the fake core over mocked IPC; the fake core answers `graph_neighbourhood` with the TypeScript reference walk of the G1 contract over the real `@tegg/doc` extraction and the resolution rules of ms3-shell §11.1, can change, rename or delete files with or without `vault:changed`, can delay an answer, and records every call; clock, time zone, region, `prefers-reduced-motion` and `prefers-color-scheme` injected |
| L6 | Appium `mac2` on the built app with `TEGG_TEST=1`, a temporary Application Support and a temporary copy of the fixture; vault checks by bytes, mtime and inode; external changes by the helper process of ms3-shell §13.6; benchmarks on the reference machine (performance.md) |
| manual | Owner or explorer session, recorded in `qa/manual/` or `qa/sessions/` |

**Test clock** (L5, L6 with `TEGG_TEST=1`): `2026-10-28T10:00:00+01:00`, Europe/Prague, region `en-US`, Object preview setting *Click to preview* *(changed by D-1164: stored as `preview.mode = click`, since the product default is now hover; part three)*, `ui-state.json` without a `graph` entry (so depth 1, every type and kind visible, `Size nodes by links` off), unless a criterion says otherwise. The canvas is 820 × 640 px (window 1,440 × 980) unless a criterion says otherwise. Each criterion names a suggested test name (`Test:`); a test may split a criterion into several tests with the same prefix.

**Fixture:** `tests/fixtures/vaults/graph/` (synthetic, D-50; exact files, the hub generator spec and every expected count in its `README.md`) plus `tests/fixtures/vaults/new-empty/.tegg/` copied into it. Short names used below:

| Short name | Path | Type | Role |
| --- | --- | --- | --- |
| Plán | `Pages/Plán čtvrtletí.md` | page | the main centre: every edge kind, a `#Heading` and a `#^block` link, a self-link, an unresolved link, a date with and without a Daily Note |
| Rozpočet | `Projekty/Rozpočet 2027.md` | projekt | relations `vlastník` → Jana, `podklady` → Plán, a link in the Text value `poznámka` → Výdaje, tags `účty`, `finance` |
| Zápis | `Schůzky/Zápis z porady.md` | schůzka | relations `účastníci` → Jana, Petr and `projekt` → Rozpočet, embeds of Rozpočet and `Smlouva.pdf`, inline `#cestování`, a plain date `datum: 2026-10-07` |
| Jana, Petr | `Osoby/Jana Nováková.md`, `Osoby/Petr Dvořák.md` | osoba | depth 2; Jana links Beta; Petr has `tags: [zdraví]` |
| Beta | `Projekty/Projekt Beta.md` | projekt | depth 3; `vlastník` → Jana |
| Shrnutí | `Pages/Shrnutí.md` | page | embedded by Plán, links back; `tags: [archiv]` |
| Výdaje | `Pages/Výdaje 2026.md` | page | reached only through Rozpočet's Text value |
| Bez hlavičky | `Pages/Bez hlavičky.md` | none (no frontmatter, Page by D-103) | links Shrnutí |
| Chybná | `Pages/Chybná hlavička.md` | invalid YAML (Page by D-103) | links Shrnutí |
| Úkol | `Tasks/Zaplatit fakturu.md` | task | embedded by Plán; `source: "[[Plán čtvrtletí]]"` |
| Den | `Daily/2026-10-07.md` | daily-note | the date mention of Plán; links Nákup |
| Nákup | `Pages/Nákupní seznam.md` | page | reached only through Den (a leaf) |
| Graf | `Images/Graf výdajů.md` | image | the object of `![[graf.png]]` |
| Smlouva | `PDFs/Smlouva.md` | pdf | the object of `![[Smlouva.pdf]]` |
| Faktury | `Pages/Faktury.md` | page | `tags: [účty]` and `[[Účty]]`; reached only through `#účty` (a leaf) |
| Výlet | `Quick Notes/Nápad na výlet.md` | quick-note | links Petr, inline `#nápad` |
| Recept | `Pages/Recept na koláč.md` | `recept` (no type definition, D-121) | links Plán |
| Osamělá | `Pages/Osamělá.md` | page | no edges: a self-link, an unresolved link, a date without a note; linked only from the template and the trash |
| #Účty, #Finance, #Zdraví | `Tags/Účty.md`, `Tags/Finance.md`, `Tags/Zdraví.md` | tag | colours `blue`, `orange`, `green` |
| #Archiv, #Cestování | `Tags/Archiv.md`, `Tags/Cestování.md` | tag | no colour (`None`); unknown colour `magenta` |
| #nápad | — | virtual tag (D-694) | on Plán and Výlet, no Tag file |
| Šablona, Smazaná | `_templates/Page/Šablona.md`, `.trash/Pages/Smazaná.md` | template, trashed | link Plán and Osamělá and carry `účty`; never nodes, never edges |
| Rozcestník, Široký, Paprsek, Uzel, List | `Pages/Hub/…` (generated at runtime, fixture README "Hub") | page | the big neighbourhoods: 41 / 161 / 1,361 objects at depth 1 / 2 / 3 from Rozcestník; 161 at depth 1 from Široký |

The benchmark (NFR-PERF-11) uses the reference vault (`tools/gen-vault --seed 1`, performance.md).

---

## Reference tables

### R108. Edges (FR-GRP-01, FR-GRP-02; D-900…D-902, board `Graph` `STY`)

| Kind (toggle label) | What makes it, from either object | Line (board `Graph`) | Strength (D-902) |
| --- | --- | --- | --- |
| `Embeds` | `![[…]]` in the body, resolved; an attachment embed `![[photo.png]]` counts as an embed of its Image or PDF object (FR-ATT-07) | 3 px solid | 1 (strongest) |
| `Relations` | a link in a frontmatter value (OccurrenceKind `Attribute`): relation properties, and, D-971, links in Text values, `description`, `source` and keys without a definition | 1.5 px dashed | 2 |
| `Links` | `[[…]]` and Markdown links to notes in the body (`#Heading` and `#^block` links count as links to the object); a `[[YYYY-MM-DD]]` date link to an existing Daily Note (D-900 "date mention"; D-972) | 1.5 px solid | 3 |
| `Tags` | `tags:` or an inline `#tag`, to the Tag node of its key (D-694), virtual or not | 1 px dotted | 4 (weakest) |

- **Not edges** (D-900): unresolved links, dates without a Daily Note (no ghost nodes), links from an object to itself (also through its own attachment, `file:`), anything in `_templates/` (FR-TPL-07) or `.trash/` (D-102); plain date values and `icon` / `cover` (D-971, D-972).
- **One edge per pair** (D-902): every way two objects are joined is one line in the style of the strongest **visible** kind (D-973); no arrowheads. Colour `--edge`; the selected node's edges `--hl`.
- *(changed by D-1167: the "Line" column goes: every edge, of any kind and any mix of visible kinds, is a 1.5 px solid line in `--muted`; one line per pair and no arrowheads stay; D-973's style rule goes; the strength order stays only as data per D-1177 (AP-1007) and the highlight per D-1178 (AP-1008); FR-GRP-01 AC-46)*
- Every edge whose two ends are drawn is drawn, also when one end is a leaf (Tag node or Daily Note) (D-974).

### R109. The full view (FR-GRP-01, -02, -05, -06; boards `Graph`, `GraphDark` after plan §5)

Accessible names are catalog strings (R112) except titles, type names and tag names (user content, `data-user-content`).

| Part | Role / element | Name, content and rules |
| --- | --- | --- |
| Route | `graph/<path>` | `<path>` the centre's vault path, NFC, encoded as `note/<path>` (D-914); the title bar's tab and the window title `Graph · <title>` |
| Heading | `h1` | `Local graph of` and the centre as a chip (type icon and title), then `· <n> objects` (`<shown> of <n> objects` when truncated; D-976) |
| Depth | `group` `Depth` | three `button`s `1`, `2`, `3` with `aria-pressed`; after it a `status` text `<n> hidden` when the filters removed objects at this depth, absent when 0 (D-976) |
| Recenter | `button` `Recenter` | centres on the selected node; `aria-disabled` with no selection or the centre selected (D-984) |
| Filter column | `complementary` `Graph filters` | fieldset `Types` (buttons `All`, `None`, one `checkbox` per type: swatch in the type colour with its icon, a pill swatch for Tag, the plural name, the count); fieldset `Connections` (four `checkbox`es `Links`, `Relations`, `Embeds`, `Tags`, each with its R108 line sample *(changed by D-1167: no line sample, the checkbox and its label only; FR-GRP-02 AC-35)*); `checkbox` `Size nodes by links`. No preset select (G3). Below 960 px of centre-pane width: a `Filters` button opens the column as a popover (D-988) *(changed by D-3155: no column at any width; FR-GRP-02 AC-51)* |
| Canvas | SVG, `role="group"` named `Local graph: <title> and the objects linked to it, <d> level(s) deep` | one element per node (`[data-graph-node]` with `data-path` (none for a virtual tag), `data-tag-key` for tag nodes, `data-type`, `data-depth`, `data-size-step`, `data-selected`; accessible name `<title>, <Type>`), one per edge (`[data-graph-edge]` with `data-a`, `data-b`, `data-kinds`, `data-style`); no arrowhead markers |
| Zoom | `button`s `Zoom in`, `Zoom out`, `Fit to screen` | bottom right of the canvas (D-985 for the limits) |
| Hint | text | `Click to preview · double-click to open` (bottom left; the board's `⌘-double-click opens in a new tab` waits for tabs, D-970) |
| Preview column | `complementary` `Preview` | the slice P preview mounted with `host.placement = 'column'` (v1-previews §7) and the graph lines of D-982, then `Center graph here` and `Open`; with no selection the empty state `Click a node to preview it` / `Its neighbours are highlighted; double-click opens the object.` |
| Banner | `status` above the canvas | only in the too-many states of R110 |

**Nodes** (FR-GRP-05, board `Graph`): an object node is a circle with its type's icon (`data-icon`; an undefined type: `file-text`, gray, D-977), fill `--type-<colour>-bg`, border and icon `--type-<colour>`, the title below it. The centre is 68 px with a ring in its type colour and a 14 px / 650 label; with `Size nodes by links` off, other nodes are 44 px at depth 1 and 38 px deeper (board); with it on, the R113 steps. A tag node is a 26 px high pill `#<name>` (D-909, R113). Selected: a `--hl` ring; while a node is selected, non-neighbours are drawn at opacity 0.3 and edges not touching it at 0.35 (board).

### R110. States (FR-GRP-01; board `GraphStates`, `GraphStatesDark`)

| State | When | What the full view shows |
| --- | --- | --- |
| No links | the centre has no edge of any kind | the centre node alone, its label, the line `No links yet`; canvas name `Local graph: <title> has no links`; depth buttons, filters and `Size nodes by links` `aria-disabled` (D-991) |
| All hidden | edges exist but the filters leave only the centre | the centre alone; `All <n> linked objects are hidden by the type filter.` and `Show all types` when only types are hidden; `All <n> linked objects are hidden by the filters.` and `Show everything` when a connection kind is off (D-991); `<n>` = the hidden count at this depth |
| Loading | the answer takes longer than 300 ms (D-912); not for a live update of the graph on screen (D-3594, AC-106) | from 300 ms after the request: grey skeleton nodes, a static ring under Reduce motion, `Building the graph…` in a `status` live region (D-986: no `<n> of <m> links read`); depth and filters stay usable |
| Too many, ≤ 1,000 | the cap dropped nodes (R111 rule 3; never for depth 1 alone, D-978) | the 150 kept nodes (R111 rule), labels hidden; banner `<n> objects at depth <d>.` `Showing the <shown> most connected; labels hidden.` with `Depth <d−1> · <m>` (absent at depth 1), `Filter types…`, `Show all` |
| Shown all | after `Show all` | every node; banner `Showing all <n> objects.` (D-979) |
| Too many, > 1,000 | more than 1,000 objects at this depth and the cap dropped nodes | the 150 kept nodes; banner `<n> objects at depth <d>. Too many to show at once: choose a lower depth or filter types.` with `Depth <d−1> · <m>` and `Filter types…`, no `Show all` (D-979) |
| Centre deleted | the centre's file is in `.trash/`, deleted, or the route's path doesn't exist | `This object was deleted`, then `“<title>” is in the trash, so there is no graph to show.` (in `.trash/`) or `“<title>” no longer exists, so there is no graph to show.` (gone; D-981), and `Back`; a live region; depth, filters and zoom `aria-disabled`; no nodes |

### R111. The cap (FR-GRP-01; D-912; D-978)

1. Count the filtered walk at this depth (`total`, the centre included). If `total` ≤ 150, draw it all.
2. Otherwise keep the centre and every depth-1 node (if depth 1 alone is above 1,000, its 1,000 most connected by rule 3).
3. Fill the remaining places depth by depth (2, then 3); within a depth, by vault-wide degree descending, then by sort key in NFC code-point order: the path for objects, `tag:<key>` for tag nodes. A node is eligible only if a neighbour one step closer to the centre is kept, so no kept node is cut off.
4. `Show all` draws the whole walk when `total` ≤ 1,000; it is offered only when rule 3 dropped nodes.

### R112. Strings (catalog keys, English text)

`graph.tabTitle` `Graph · {title}` · `graph.heading` `Local graph of` · `graph.count` `{count} objects` (plural) · `graph.countTruncated` `{shown} of {count} objects` · `graph.depth` `Depth` · `graph.hidden` `{count} hidden` · `graph.recenter` `Recenter` · `graph.filters` `Graph filters` · `graph.types` `Types` · `graph.types.all` `All` · `graph.types.none` `None` · `graph.connections` `Connections` · `graph.filtersButton` `Filters` · `graph.kind.links` `Links` · `graph.kind.relations` `Relations` · `graph.kind.embeds` `Embeds` · `graph.kind.tags` `Tags` · `graph.sizeByLinks` `Size nodes by links` · `graph.canvas` `Local graph: {title} and the objects linked to it, {count} level deep` / `… {count} levels deep` (plural on the depth) · `graph.zoomIn` `Zoom in` · `graph.zoomOut` `Zoom out` · `graph.fit` `Fit to screen` · `graph.hint.click` `Click to preview · double-click to open` · `graph.preview.label` `Preview` · `graph.preview.empty` `Click a node to preview it` · `graph.preview.emptyNote` `Its neighbours are highlighted; double-click opens the object.` · `graph.preview.connections` `{type} · {count} connections` (plural) · `graph.centerHere` `Center graph here` · `graph.noLinks` `No links yet` · `graph.noLinks.canvas` `Local graph: {title} has no links` · `graph.allHidden.types` `All {count} linked objects are hidden by the type filter.` (plural) · `graph.allHidden.filters` `All {count} linked objects are hidden by the filters.` (plural) · `graph.showAllTypes` `Show all types` · `graph.showEverything` `Show everything` · `graph.loading` `Building the graph…` · `graph.tooMany` `{count} objects at depth {depth}.` · `graph.tooMany.showing` `Showing the {shown} most connected; labels hidden.` · `graph.tooMany.over` `Too many to show at once: choose a lower depth or filter types.` · `graph.shownAll` `Showing all {count} objects.` · `graph.lowerDepth` `Depth {depth} · {count}` · `graph.filterTypes` `Filter types…` · `graph.showAll` `Show all` · `graph.deleted` `This object was deleted` · `graph.deleted.trash` `“{title}” is in the trash, so there is no graph to show.` · `graph.deleted.gone` `“{title}” no longer exists, so there is no graph to show.` · `graph.back` `Back` · the connection phrases of D-982 (`graph.rel.linkFrom` `Linked from {title}`, `graph.rel.linkTo` `Links to {title}`, `graph.rel.relationFrom` `Linked from {title} by relation {name}`, `graph.rel.relationTo` `Links to {title} by relation {name}`, `graph.rel.embedFrom` `Embedded in {title}`, `graph.rel.embedTo` `Embeds {title}`, `graph.rel.tagOf` `Tag of {title}`, `graph.rel.taggedWith` `Tagged {title}`) · the names of reserved keys in those phrases (D-971): `graph.relKey.source` `Source`, `graph.relKey.description` `Description` (other keys: the property's Name, else the raw key) · `cmd.graph.open` `Open graph` · `cmd.graph.depth1` `Graph: Depth 1` · `cmd.graph.depth2` `Graph: Depth 2` · `cmd.graph.depth3` `Graph: Depth 3` · `cmd.graph.recenter` `Graph: Recenter`.

### R113. Node size and tag pills (FR-GRP-07, FR-GRP-08; D-908, D-909)

- **Vault-wide degree** (D-975): the number of distinct objects (tag nodes included) joined to the object by an edge of any kind (R108) anywhere in the vault outside `_templates/` and `.trash/`, independent of depth and filters. The preview line's `<n> connections` is the same number.
- **Steps** (D-975), with `Size nodes by links` on: `small` 0–4 (36 px), `medium` 5–19 (44 px), `large` ≥ 20 (56 px); the centre stays 68 px with `data-size-step="centre"` in both cases. Off: every other node `data-size-step="default"`.
- **Tag pill:** `#<display name>` (D-711), 12 px / 600, fill `--type-<c>-bg`, 1.5 px border and text `--type-<c>` for the tag's colour token (D-707); `None`, an unknown value and virtual tags use the neutral chip (`--hover` fill, `--muted` border and text, as `tagChipStyle(null)`, ms4-tags §6). Tag edges are 1 px dotted (R108). *(changed by D-1167: tag edges are 1.5 px solid `--muted` like every edge)*

---

### FR-GRP-01 Local graph: the neighbourhood, depth, route and states

- **AC-1** **Edge kinds (D-900; T2).** `graph_neighbourhood("Pages/Plán čtvrtletí.md", depth 1, all types, all kinds, cap 150)` returns exactly 10 nodes (Plán at depth 0; Rozpočet, Zápis, Shrnutí, Graf, Úkol, Den, `#účty`, `#nápad`, Recept at depth 1) and exactly 11 edges with these kinds and directions: Plán–Rozpočet {link Plán→Rozpočet, relation Rozpočet→Plán `podklady`}; Plán–Zápis {link Plán→Zápis} (the `#Závěry` and `#^klic` links are one link kind of one edge); Plán–Shrnutí {embed Plán→Shrnutí, link Shrnutí→Plán}; Plán–Graf {embed Plán→Graf} (the attachment embed `![[graf.png]]`); Plán–Úkol {embed Plán→Úkol, relation Úkol→Plán `source`} *(D-971)*; Plán–Den {link Plán→Den} (the date mention `[[2026-10-07]]`); Plán–`#účty` {tag}; Plán–`#nápad` {tag} (inline, virtual); Recept–Plán {link Recept→Plán}; Rozpočet–`#účty` {tag}; Zápis–Rozpočet {relation Zápis→Rozpočet `projekt`, embed Zápis→Rozpočet}. *(L4)* Test: `fr_grp_01_ac1_every_edge_kind_from_plan`
- **AC-2** **What is never an edge (D-900, FR-TPL-07, D-102; T2).** For every object of the fixture as centre at depths 1–3: no node's path is under `_templates/` or `.trash/`; no node exists for `Neexistující poznámka`, `Nikde` or `2026-10-30` (no ghost nodes); no edge joins a node to itself (Plán's `[[Plán čtvrtletí]]`, Osamělá's `[[Osamělá]]`, Graf's `file: "[[graf.png]]"`); Zápis's `datum: 2026-10-07` gives no Zápis–Den edge *(D-972)*. Vault-wide degrees: Plán 9 and `#účty` 3 (Šablona's and Smazaná's links and tags don't count), Osamělá 0. *(L4; L2: for random vaults with templates, trash, self-links and unresolved links, no result ever contains them)* Test: `fr_grp_01_ac2_templates_trash_unresolved_and_self_links_are_not_edges`
- **AC-3** **One edge per pair, strongest kind, no arrows (D-902).** Each edge carries every kind joining its pair and the style of the strongest: Plán–Rozpočet `relation`, Plán–Shrnutí `embed`, Plán–Úkol `embed`, Zápis–Rozpočet `embed`, Jana–Beta `relation` (link one way, relation the other), Faktury–`#účty` `link` (a link and a tag). In the full view of Plán at depth 2 there is exactly one `[data-graph-edge]` per pair (21), each drawn with its R108 line, and no `marker-start`, `marker-end` or arrowhead element anywhere in the canvas. *(L4; L5 computed styles)* Test: `fr_grp_01_ac3_one_edge_per_pair_in_the_strongest_style` *(changed by D-1167: one edge per pair (21) and no arrowheads stay; each is drawn as the one line of AC-46, not "with its R108 line"; the result's `style` and `data-style` per D-1177 (AP-1007, decided: kept as data, so the L4 part is unchanged))*
- **AC-4** **The walk (D-903; T2).** From Plán with every type and kind visible: depth 1 = 10 nodes and 11 edges, depth 2 = 19 nodes and 21 edges, depth 3 = 22 nodes and 25 edges, each node's `depth` as the fixture README lists (Jana 2, Beta 3, Výlet 3). Výlet is at depth 3 (through Petr), not 2 through `#nápad`, because tag nodes are leaves; Nákup and Faktury are not in the depth-3 result, because they are reached only through Den and `#účty`, which are shown but not walked. *(L4; L2: depth = shortest distance in the graph where Tag nodes and Daily Notes other than the centre have no onward step, and every node at depth ≥ 2 has a neighbour at depth − 1 that is the centre or not a leaf)* Test: `fr_grp_01_ac4_breadth_first_with_tags_and_daily_notes_as_leaves`
- **AC-5** **A leaf can be the centre (D-903, D-904).** The centre is always walked, whatever its type *(D-974)*: centre `#účty` (`Tags/Účty.md`): depth 1 = 4 nodes (Plán, Rozpočet, Faktury) and 4 edges, depth 2 = 14 nodes and 16 edges; centre Den: depth 1 = 3 nodes (Plán, Nákup) and 2 edges, depth 2 = 11 nodes and 12 edges; centre Faktury: depth 1 and depth 2 both = 2 nodes (`#účty` is reached and not walked) and 1 edge; centre Graf: depth 1 = 2 nodes, 1 edge (embed Plán→Graf). *(L4)* Test: `fr_grp_01_ac5_tag_daily_and_image_centres`
- **AC-6** **Edges between drawn nodes (D-974).** Every edge whose two ends are in the result is returned, also edges between two nodes at the same depth and edges touching a leaf: from Plán at depth 1 the result contains Rozpočet–`#účty` and Zápis–Rozpočet; from Den at depth 2 it contains Rozpočet–`#účty`. Each of them can be seen in the picture: the link between the centre's only two neighbours doesn't run behind its mark (D-3600; regression `bug_gz_fr_grp_01_…`). No edge is returned with an end outside the result. *(L4; L2)* Test: `fr_grp_01_ac6_all_edges_among_drawn_nodes`
- **AC-7** **What the query returns (D-911, AR-03).** Each node has its path (NFC; none for a virtual tag), title, type key, depth, vault-wide degree (R113) and, for tag nodes, the tag key, display name and colour token: from Plán at depth 3, Rozpočet `Rozpočet 2027`, `projekt`, 1, 6; Chybná `Chybná hlavička` (the stem, its frontmatter can't be read), `page`, 2, 1; Bez hlavičky `Bez hlavičky`, `page` (D-103); Recept `recept` (no definition); `účty` `Účty` `blue` degree 3; `finance` `Finance` `orange`; `zdraví` `Zdraví` `green`; `archiv` `Archiv` none; `cestování` `Cestování` none (the raw `magenta` is not a token, D-707); `nápad` `nápad` none, virtual. Each edge has its pair, its kinds with their direction (and the frontmatter key for relations) and its style. The result has `hidden`, `total` and `truncated` (AC-15). The query lives in `tegg-index` and compiles without desktop-only dependencies (architecture-rules AR-03 check). *(L4; L0 for AR-03)* Test: `fr_grp_01_ac7_result_shape_on_the_fixture`
- **AC-8** **Same answer twice and after a rebuild (D-911, AR-01; T2).** For every fixture object as centre, depths 1–3 and the filter scenarios of the fixture README: two calls give identical results (same nodes, edges and order); deleting the index and rebuilding it from the files gives identical results again. *(L4)* Test: `fr_grp_01_ac8_deterministic_and_rebuild_stable`
- **AC-9** **A new request cancels the running one (D-911; board `GraphStates` 2).** With the hub generated, a request for Rozcestník at depth 3 whose `CancelFlag` is set between BFS levels (L4 test hook: a pause callback after level 1, v1-graph §8) ends as `Cancelled` with no result; in `tegg-core`, a second request from the same window sets the first one's flag before it starts (checked with the same pause hook) and answers normally. In the full view, choosing depth 3 on Rozcestník and then depth 1 while the loading state shows draws only the depth-1 result (41 nodes); the depth-3 answer, if it arrives, is dropped. *(L4; L5 with a delayed fake core)* Test: `fr_grp_01_ac9_new_request_cancels_the_old`
- **AC-10** **The route (D-914; app-shell R1).** `graph/Pages/Plán čtvrtletí.md` shows the full view of Plán: heading `Local graph of Plán čtvrtletí · 10 objects`, the title bar's tab and the window title `Graph · Plán čtvrtletí`. The same route given with the path in NFD bytes shows the same view and is stored as NFC (the history entry holds the NFC route; the `vaults` key of `ui-state.json`, D-993, is NFC). Showing the graph calls `nav_opened` zero times (the graph isn't an open of the object, D-138), so the switcher's recent list doesn't change. The right panel isn't shown on this route and ⌘\ does nothing there *(D-988)*. The R1 row `graph` (TBD v1.0) becomes `graph/<path>`, built, in the commit that builds G1. *(L5; L1 for the registry)* Test: `fr_grp_01_ac10_graph_route_title_and_nfc`
- **AC-11** **Opening the full view (D-914, D-918).** On `note/Pages/Plán čtvrtletí.md`, ⌘⇧G or the palette's `Open graph` opens `graph/Pages/Plán čtvrtletí.md` **in the current view as a new history entry** until tabs exist *(D-970)*; Back returns to the note with its scroll position and caret. On `daily/2026-10-07` it opens `graph/Daily/2026-10-07.md`, on `tag/účty` `graph/Tags/Účty.md`, on `note/Images/Graf výdajů.md` `graph/Images/Graf výdajů.md`. On a virtual `daily/2026-10-30`, on `tag/nápad` (a virtual tag), on `new/<type>` and on routes without an object (`search`, `tasks`, `type/page`) `Open graph` is listed `aria-disabled` and ⌘⇧G does nothing and shows no error *(D-987)*. *(L5)* Test: `fr_grp_01_ac11_cmd_shift_g_and_palette_open_the_full_view`
- **AC-12** **Centring pushes history (D-914).** On Plán's graph, after selecting Rozpočet, `Center graph here` in the preview column changes the route to `graph/Projekty/Rozpočet 2027.md`, the tab title to `Graph · Rozpočet 2027` and the heading to `Local graph of Rozpočet 2027 · 7 objects` (depth 1: Plán, Jana, Výdaje, `#účty`, `#finance`, Zápis); Back returns to `graph/Pages/Plán čtvrtletí.md` (10 objects), Forward to Rozpočet again. `Recenter` with Rozpočet selected does the same; with nothing selected, or the centre selected, `Recenter` is `aria-disabled` *(D-984)*. Depth and filters stay as they are (they belong to the view, D-906); after centring nothing is selected *(D-983)*. *(L5)* Test: `fr_grp_01_ac12_center_here_and_recenter_push_history`
- **AC-13** **Renames (D-914; FR-LNK-05, ms4-jobs).** With Plán's graph open, renaming Plán in Tegg to `Plán Q4` (the 4C rename job) changes the route to `graph/Pages/Plán Q4.md` by replacing the history entry (Back still leads where it did before), the tab title to `Graph · Plán Q4` and the centre's label, with the same nodes and edges. Another program renaming `Pages/Plán čtvrtletí.md` to `Pages/Plán Q4.md` (same `id`) and changing its `title:` to `Plán Q4` changes the route, the tab title and the centre's label the same way within 2 s (found with `index_path_by_id`, v1-previews §2), and is never shown as deleted; no links are rewritten, so objects that reached Plán only through `[[Plán čtvrtletí]]` links drop out: 9 objects instead of 10 (D-1022). Renaming a drawn node (Shrnutí → `Souhrn`, its `title:` and every `[[Shrnutí]]` link rewritten, as the rename job leaves them; D-1004) changes only its label within 2 s; its position stays (± 0.5 px). *(L5; L6 once for the external rename)* The window title is checked in L6 (D-1009). Test: `fr_grp_01_ac13_route_and_labels_follow_renames`
- **AC-14** **Depth 1 by default, remembered per view (D-905, D-906).** With no `graph` entry in `ui-state.json`, the full view opens with `1` pressed. Choosing `2` (button or palette `Graph: Depth 2`) redraws at depth 2 and writes `ui-state.json` once, with the full view's depth 2 stored for this vault under `graph.full` *(D-993 for the key)*; the next graph opened (any centre) starts at depth 2, also after a relaunch; a second vault opened in the same app still starts at depth 1. A missing, unknown or out-of-range stored depth reads as 1 and isn't rewritten until the user changes it. No vault file is written (FR-SYN-06 AC-38). *(L5; L6 for the relaunch)* Test: `fr_grp_01_ac14_depth_defaults_to_one_and_is_remembered`
- **AC-15** **The 150 cap (D-912, R111; T2).** With the hub generated: Rozcestník at depth 1 draws all 41 nodes, no banner, labels shown. At depth 2 the walk has 161 objects; the result has `total` 161, `truncated` true, and the view draws 150: the centre, the 40 `Paprsek`, the 80 `Uzel NN-a` / `Uzel NN-b` (degree 16) and `Uzel 01-c` … `Uzel 29-c` (degree 1, by path order), and none of `Uzel 30-c` … `Uzel 40-c`; 149 edges; heading `· 150 of 161 objects` *(D-976, D-978)*; the banner `161 objects at depth 2.` `Showing the 150 most connected; labels hidden.` with `Depth 1 · 41`, `Filter types…` and `Show all`. `Depth 1 · 41` switches to depth 1 (and remembers it); `Filter types…` moves the focus to the `All` button of the Types fieldset. *(L4 for the kept set; L5)* Test: `fr_grp_01_ac15_cap_keeps_the_most_connected_150`
- **AC-16** **`Show all` (D-912).** On Rozcestník at depth 2, `Show all` draws 161 nodes and 160 edges and the banner `Showing all 161 objects.` *(D-979)*. It is not remembered: switching to depth 1 and back to 2, choosing another centre, or relaunching draws 150 again, and `ui-state.json` holds no show-all value. At depth 3 (1,361 objects) there is no `Show all`; the banner reads `1,361 objects at depth 3. Too many to show at once: choose a lower depth or filter types.` with `Depth 2 · 161` and `Filter types…`, and the 150 drawn nodes are the same as at depth 2 (rule 3: no depth-3 node fits). Numbers use the region's grouping (`1,361` in `en-US`, `1 361` in `cs`). *(L5; L4)* Test: `fr_grp_01_ac16_show_all_once_and_not_above_1000`
- **AC-17** **Depth 1 above the cap (D-978).** Široký has 160 objects at depth 1: the view draws all 161 nodes and 160 edges, labels hidden, and no banner; at depth 2 (241 objects) it draws the same 161 with the banner `241 objects at depth 2.` `Showing the 161 most connected; labels hidden.` and `Depth 1 · 161`, `Filter types…`, `Show all`; `Show all` draws 241. *(L4; L5)* Test: `fr_grp_01_ac17_depth_one_is_never_cut`
- **AC-18** **Labels (D-912, FR-GRP-05; D-985).** With at most 60 drawn nodes (Plán at depths 1–3, Rozcestník at depth 1: 41) every node shows its label below it, cut at 150 px with `…` (the full title stays in the accessible name). With more than 60 (Rozcestník at depth 2: 150) labels are hidden except the centre's, the selected node's and the node under the pointer; zooming in to ≥ 150 % shows them all; zooming out below 60 % hides every label except those three in every case (D-985). The test sets the zoom to 100 % before its checks. *(L5)* Test: `fr_grp_01_ac18_labels_hide_above_sixty_and_return_on_zoom_or_hover`
- **AC-19** **Layout (D-913; FR-UX-08 Reduce motion).** The canvas is SVG; the centre's centre is at the canvas's centre (± 0.5 px) at the first paint and after every redraw. Two renders of Plán at depth 2 at the same canvas size, in two page loads, give the same position for every node (± 0.01 px); positions are not stored anywhere (no new key in `ui-state.json`, no file). The layout reaches rest before the first paint: after the `graph-ready` mark no node moves (positions sampled every frame for 500 ms are equal), with `prefers-reduced-motion` on and off *(D-992 for animation after updates)*. d3-force is bundled: no network request is made during any graph test (NFR-SEC-01). *(L1 with the real d3-force for positions; L5)* Test: `fr_grp_01_ac19_seeded_layout_centre_pinned_at_rest`
- **AC-20** **Live updates (D-915, NFR-PERF-08; T2).** With Plán's graph at depth 1 open: another program adding `Viz [[Plán čtvrtletí]].` to Osamělá (a node not drawn) adds Osamělá at depth 1 within 2 s *(D-980)*; the other nodes keep their positions (± 0.5 px) and Osamělá starts within 100 px of Plán. Removing `podklady` from Rozpočet keeps the Plán–Rozpočet edge with kinds {link} and style `link`; then removing `[[Rozpočet 2027]]` from Plán removes Rozpočet from depth 1 within 2 s (it is now reached only through Zápis, at depth 2), leaving 10 objects with Osamělá. Ten changes to Plán within 500 ms cause at most 3 `graph_neighbourhood` calls (debounced) and a final graph equal to a fresh query. A change that leaves the result equal causes no visible redraw (no node moves). *(L5; L6 once for an external edit)* Test: `fr_grp_01_ac20_live_updates_within_two_seconds`
- **AC-21** **A selected node that disappears (D-915).** At depth 2 with Shrnutí selected (its preview in the column), another program moving `Pages/Shrnutí.md` to `.trash/` removes Shrnutí, Bez hlavičky, Chybná and `#archiv` within 2 s (they were reached only through it; 15 objects), clears the selection (no `data-selected`, all nodes and edges at full opacity) and shows the column's empty state. *(L5)* Test: `fr_grp_01_ac21_selected_node_removed_clears_selection`
- **AC-22** **The centre is deleted (D-915; board `GraphStates` 4; D-981).** With Plán's graph open, Plán moved to `.trash/` (by another program; L5: by the fake core with `vault:changed`) shows within 2 s `This object was deleted` and `“Plán čtvrtletí” is in the trash, so there is no graph to show.` in a live region, with `Back`; no node remains; depth, filters and zoom are `aria-disabled`. `Back` (or ⌘[) returns to the previous route. Restoring Plán from the Trash brings the graph back within 2 s. Deleting the file outright shows `“Plán čtvrtletí” no longer exists, so there is no graph to show.`; opening `graph/Pages/Neexistuje.md` shows the same with the stem `Neexistuje`. *(L5; L6 once)* Test: `fr_grp_01_ac22_centre_deleted_state`
- **AC-23** **No links (board `GraphStates` 1).** `graph/Pages/Osamělá.md` draws only Osamělá, the line `No links yet`, the canvas name `Local graph: Osamělá has no links`, and no edge; depth, filters and `Size nodes by links` are `aria-disabled` *(D-991)*. Its links to itself, `Nikde` and `2026-10-30`, and the links from Šablona and Smazaná, don't count. When another program adds `[[Shrnutí]]` to Osamělá, the graph of Osamělá and Shrnutí appears within 2 s and the controls are enabled. *(L5)* Test: `fr_grp_01_ac23_no_links_state`
- **AC-24** **Loading only after 300 ms (D-912; board `GraphStates` 2).** For a graph that is opened or gets another depth or filter (live updates: AC-106, D-3594): with the fake core answering after 250 ms, no loading element (`status` `Building the graph…`, skeleton nodes) is in the DOM at any time and the graph appears when the answer arrives. With 800 ms, the loading state appears no earlier than 300 ms after the request (± 1 frame) and is replaced by the graph; its ring doesn't rotate under `prefers-reduced-motion` (no running animation, `getAnimations()` empty); the depth buttons and filters stay enabled, and using one cancels the request (AC-9). *(L5)* Test: `fr_grp_01_ac24_loading_state_after_300_ms`
- **AC-25** **Index not ready, files that can't be read (D-990).** While the vault's first index build runs (L5: the fake core reports `indexing`), the graph shows the loading state and draws once the index is ready, without a reload. Chybná (invalid frontmatter) is a Page node with the title `Chybná hlavička` and its body link to Shrnutí (as backlinks do, D-278); a file whose bytes aren't valid UTF-8 (made at runtime, linking `[[Shrnutí]]`) is a node with its stem title and the links the index has; no error dialog. *(L4; L5)* Test: `fr_grp_01_ac25_indexing_and_unreadable_files`
- **AC-26** **Czech names and NFC (FR-FMT-12; T2).** A runtime note `Pages/NFD odkaz.md` whose body is `[[Plán čtvrtletí]]` in NFD bytes is a node at depth 1 of Plán (the heading reads `11 objects`) with one link edge to Plán, not a ghost and not a second Plán; `Pages/Shrnutí.md` renamed at runtime to its NFD name (APFS keeps one file) is the same node `Shrnutí` (NFC title and path in the result); every path and title in every result is NFC. Results are the same with region `cs` and `en-US` (ties use the path, not a locale's collation, R111). *(L4; L5)* Test: `fr_grp_01_ac26_nfd_names_and_links_are_one_node`
- **AC-27** **Narrow windows (D-988).** With the window at 800 × 500 (centre-pane width below 960 px) on Plán's graph: the filter column is not shown and a `button` `Filters` (`aria-haspopup="dialog"`, `aria-expanded`) opens it as a popover with the same fieldsets; Esc or a click outside closes it and returns focus to the button; a filter change inside it redraws as FR-GRP-02 AC-6. A click on Rozpočet shows the preview column over the canvas from the right edge (the canvas keeps its size; the node stays visible); a click on empty canvas or Esc closes it. At 1,440 × 980 the button is absent and both columns are beside the canvas. *(L5)* Test: `fr_grp_01_ac27_narrow_window_filters_popover_and_preview_overlay` *(changed by D-3155: at 1,440 × 980 the button stays and there is no filter column)*

### FR-GRP-02 Filters (without presets)

- **AC-1** **The type list (D-910; D-977).** The `Types` fieldset lists every type of the vault, each a `checkbox` with its swatch, plural name and count, in this order: Pages, Tasks, Quick Notes, Daily Notes, Cesty, Osoby, Projekty, Schůzky, Images, PDFs, Tags (pill swatch), `recept` (raw key, no definition, gray). For Plán at depth 1 the counts are 2, 1, 0, 1, 0, 0, 1, 1, 1, 0, 2, 1 (= 10, the centre included); at depth 2: 5, 1, 0, 1, 0, 2, 1, 1, 1, 1, 5, 1 (= 19). Types with 0 are listed with the count in `muted`. The counts don't change when a filter hides objects (they count the unfiltered walk, D-976). *(L5)* Test: `fr_grp_02_ac1_type_list_order_and_counts`
- **AC-2** **Hiding a type drives the walk (D-904; T2).** From Plán: unticking Tags at depth 1 draws 8 nodes and 8 edges and the depth status `2 hidden`; at depth 2, 14 nodes, 15 edges, `5 hidden`. Unticking Projekty at depth 2 draws 16 nodes (no Rozpočet, Výdaje, `#finance`: the last two are cut off behind Rozpočet) and 15 edges, `3 hidden`. Unticking Pages at depth 1 still draws Plán (the centre is always drawn) and draws 9 nodes, `1 hidden` (Shrnutí). In every case each drawn node is joined to the centre through drawn nodes (L2 invariant) and the result's `hidden` equals the depth status. *(L4; L5; L2)* Test: `fr_grp_02_ac2_hidden_types_are_not_walked`
- **AC-3** **Connection toggles (D-901; T2).** From Plán: `Relations` off at depth 2 draws 16 nodes and 17 edges, `3 hidden` (Jana, Petr, Výdaje); Plán–Rozpočet stays, drawn as `link` (its visible kinds) *(D-973)*, and Plán–Úkol and Zápis–Rozpočet stay as `embed`. `Links` off at depth 1 draws 7 nodes (Plán, Rozpočet, Shrnutí, Graf, Úkol, `#účty`, `#nápad`), `3 hidden`: a link counts in both directions, so Recept (linking to Plán) goes with Zápis and Den. `Tags` off at depth 1 draws 8 nodes and 8 edges, `2 hidden`; the Tags type stays ticked. *(L4; L5)* Test: `fr_grp_02_ac3_connection_toggles_both_directions` *(changed by D-1167: the edges that stay are drawn as the one line (AC-46); "drawn as `link`" / "as `embed`" read as their `style` data per D-1177 (AP-1007))*
- **AC-4** **All, None and the all-hidden state (board `GraphStates` 1; D-991).** `None` unticks every type: Plán alone, `All 9 linked objects are hidden by the type filter.` and `Show all types`, which ticks every type again. `All` ticks every type. With every type ticked but all four connection kinds off: `All 9 linked objects are hidden by the filters.` and `Show everything`, which turns every type and kind back on. At depth 2 with `None`: `All 18 linked objects are hidden by the type filter.`. *(L5)* Test: `fr_grp_02_ac4_all_none_and_all_hidden`
- **AC-5** **Remembered per view, per vault (D-906; D-977, D-993).** Hidden types and kinds are stored in `ui-state.json` under the vault's `graph.full` as the **hidden** keys (`hiddenTypes: ["tag"]`, `hiddenKinds: ["relation"]`), written once per change; they apply to every centre and survive a relaunch. A type created after that (runtime `.tegg/types/kniha.yml`) is visible. An unknown type key in `hiddenTypes` is ignored and kept. `graph.panel` is never written by the full view. Another vault keeps its own filters. *(L5; L6 for the relaunch)* Test: `fr_grp_02_ac5_filters_remembered_per_view_and_vault`
- **AC-6** **A filter change redraws in place.** Toggling a type or kind redraws within the loading rule of FR-GRP-01 AC-24; nodes present before and after keep their positions (± 0.5 px); the selection stays if the selected node is still drawn, else it clears as FR-GRP-01 AC-21. *(L5)* Test: `fr_grp_02_ac6_filter_change_keeps_positions_and_selection`

### FR-GRP-03 Click, double-click, ⌘-double-click

- **AC-1** **A click selects and highlights (board `Graph`).** On Plán at depth 2, a click on Rozpočet sets `data-selected` on it with the `--hl` ring; its neighbours (Plán, Jana, Výdaje, `#účty`, `#finance`, Zápis) stay at opacity 1, the other 12 nodes go to 0.3; its 6 edges turn `--hl`, the others go to 0.35; the preview column shows Rozpočet (FR-GRP-06 AC-1). A click on Jana moves the selection; a click on empty canvas clears it *(D-983)*. No route change, no `nav_opened`, no write. *(L5)* Test: `fr_grp_03_ac1_click_selects_highlights_and_previews`
- **AC-2** **A double-click opens (D-909).** A double-click opens, with one `nav_opened` call for objects: Rozpočet → `note/Projekty/Rozpočet 2027.md`; Den → `daily/2026-10-07`; Graf → `note/Images/Graf výdajů.md`; `#účty` → `tag/účty`; `#nápad` → `tag/nápad` (nothing written, no `Tags/nápad.md`). Back returns to `graph/Pages/Plán čtvrtletí.md` with the same depth, filters and positions. *(L5)* Test: `fr_grp_03_ac2_double_click_opens_the_object`
- **AC-3** **⌘-double-click before tabs (D-970).** ⌘-double-click on Rozpočet opens it in the current view exactly as AC-2 (D-925's rule); no window or tab is created. *(L5)* Test: `fr_grp_03_ac3_cmd_double_click_opens_in_place_until_tabs`
- **AC-4** **The preview setting in G1 (D-983).** With the Object preview setting `Hover to preview` or `Off`, the graph behaves as in click mode (AC-1, AC-2) and the hint reads `Click to preview · double-click to open`; hovering a node never opens a preview in G1 (hover mode in the graph is G3). Hovering a node shows its label (AC-18 of FR-GRP-01) and highlights its neighbours and edges as a selection would, without changing the selection or the preview column. *(L5)* Test: `fr_grp_03_ac4_g1_uses_click_mode_and_hover_highlights`
- **AC-5** **The centre node.** A click on Plán selects it and previews it; `Center graph here` is `aria-disabled` for it; a double-click opens `note/Pages/Plán čtvrtletí.md`. *(L5)* Test: `fr_grp_03_ac5_centre_node_previews_and_opens`

### FR-GRP-05 Type icons, colours, labels and the legend

- **AC-1** **Icons and colours by type (D-217).** Each object node shows its type's icon (`data-icon`) and colour tokens: Plán, Shrnutí, Výdaje, Bez hlavičky, Chybná `file-text` gray; Rozpočet, Beta `folder` orange; Zápis `users` teal; Jana, Petr `user` purple; Úkol `check-square` blue; Den `calendar` purple; Graf `image` teal; Smlouva `file` red; Výlet `zap` yellow; Recept `file-text` gray *(D-977)*. Fill `--type-<c>-bg`, border and icon `--type-<c>`. A runtime `icon: rocket` / `cover:` on Rozpočet changes nothing (D-217). *(L5 computed styles)* Test: `fr_grp_05_ac1_type_icon_and_colour_per_node`
- **AC-2** **The filter list is the legend (D-910).** Each type row shows the swatch in the type's colour with its icon (the Tag row a pill), the plural name and the count (FR-GRP-02 AC-1); the view has no other legend element. *(L5)* Test: `fr_grp_05_ac2_filter_list_is_the_legend`
- **AC-3** **Labels.** The title label sits below its node (the label box's top ≥ the node's bottom + 4 px), the centre's in 14 px / 650 and the others 12 px (11 px at depth ≥ 2, board); label rules by count and zoom as FR-GRP-01 AC-18. Zoom: `Zoom in` / `Zoom out` change the scale by × 1.25 between 25 % and 400 %, `Fit to screen` fits every node with a 24 px margin; dragging the empty canvas pans; nodes can't be dragged *(D-985)*. *(L5)* Test: `fr_grp_05_ac3_labels_below_nodes_and_zoom` *(changed by D-1169: a plain wheel or two-finger scroll also pans, and ⌘-wheel and pinch zoom around the pointer, FR-GRP-01 AC-47, AC-48; the buttons keep zooming around the canvas's centre)*
- **AC-4** [manual] **Design review.** The owner compares the built full view (Plán at depths 1 and 2, a selection, each R110 state, the hub banner) with the boards `Graph`, `GraphStates`, `GraphDetails` A in light and dark, and records each deviation as an issue or accepts it. *(manual)*

### FR-GRP-06 The preview in the graph

- **AC-1** **The preview column (D-917).** A click on Rozpočet fills the `Preview` column with the slice P preview content (the same component, previews.md FR-LNK-10 AC-16; `data-preview-path="Projekty/Rozpočet 2027.md"`): the `folder` icon, `Rozpočet 2027`, `Projekt`, the line `Projekt · 6 connections`, the strip `Vlastník` chip `Jana Nováková` and `Termín` `Dec 31, 2026`, the body `Rozpočet na příští rok.`, then `Center graph here` and `Open` *(D-982)*. The column has no position, resize handle or outside-click closing (v1-previews §7); there is never a preview `dialog` at the same time. The content comes from `embed_load` (no `note_read`, no `nav_opened`, previews.md FR-LNK-11 AC-12). *(L5; L1)* Test: `fr_grp_06_ac1_preview_column_with_the_connections_line`
- **AC-2** **Another node replaces it, for every kind of object (FR-GRP-06; previews.md R105).** Clicking in turn: Jana → `Osoba · 3 connections`, strip `Firma Alfa s.r.o.`, `Vede Projekt Beta.`; `#účty` → the blue tag tile, `#Účty`, `Tag`, `Tag · 3 connections`, `3 objects` and the chips Rozpočet 2027, Plán čtvrtletí, Faktury (most recently modified first); `#nápad` → the neutral tile, `#nápad`, `2 objects`, nothing written; Den → `Daily Note · 2 connections`, `Ráno: Nákupní seznam.` (no `Date`: a Daily Note's card list is `body, modified`, its title is the date, D-2135); Graf → `Image · 1 connection`, `Width 64`, `Height 48`, the image; Chybná → `Page · 1 connection`, the notice `This note's properties can't be read.` and `Text s odkazem na Shrnutí.`. Each replaces the previous preview (one preview at a time). *(L5)* Test: `fr_grp_06_ac2_every_kind_of_node_previews`
- **AC-3** **How the node is linked, in words (D-902; D-982).** Under the connections line, with Plán the centre: Rozpočet `Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí`; Shrnutí `Embedded in Plán čtvrtletí · Links to Plán čtvrtletí`; Úkol `Embedded in Plán čtvrtletí · Links to Plán čtvrtletí by relation Source`; Recept `Links to Plán čtvrtletí`; Den `Linked from Plán čtvrtletí`; `#účty` `Tag of Plán čtvrtletí`; Jana (depth 2) `Linked from Rozpočet 2027 by relation Vlastník`; the centre has no such line. With `#účty` the centre, Faktury reads `Links to #Účty · Tagged #Účty`. *(L1 for the phrases; L5)* Test: `fr_grp_06_ac3_connection_in_words`
- **AC-4** **`Open` and `Center graph here`.** `Open` (or ⏎ with the focus in the column, slice P) opens the previewed object as FR-GRP-03 AC-2; `Center graph here` centres as FR-GRP-01 AC-12. With no selection the column shows `Click a node to preview it` and `Its neighbours are highlighted; double-click opens the object.`. *(L5)* Test: `fr_grp_06_ac4_open_center_and_empty_column`
- **AC-5** **Live (previews.md FR-LNK-11 AC-11).** With Rozpočet previewed, another program changing its body to `Rozpočet na rok 2027.` updates the column within 2 s; adding `[[Rozpočet 2027]]` to Osamělá changes the line to `Projekt · 7 connections` within 2 s. *(L5)* Test: `fr_grp_06_ac5_preview_column_updates_live`

### FR-GRP-07 Node size by links

- **AC-1** **Off by default (D-908).** With no stored state, `Size nodes by links` is unticked and every node except the centre has `data-size-step="default"` (44 px at depth 1, 38 px deeper; the centre 68 px). *(L5)* Test: `fr_grp_07_ac1_size_by_links_off_by_default`
- **AC-2** **Three steps by vault-wide degree (D-908; D-975).** Ticking it gives, from Plán at depth 2: Plán `centre`, Rozpočet and Zápis `medium` (degree 6), every other node `small`; in the hub, Paprsek 01's graph at depth 1 has Rozcestník `large` (degree 40), `Uzel 01-a` and `Uzel 01-b` `medium` (16) and `Uzel 01-c` `small` (1), and `List 01-a-01`'s graph has Široký `large` (160) and `Uzel 01-a` `medium`. Rozpočet is `medium` at depth 1, 2 and 3 and in `#účty`'s graph (the step doesn't change with depth or centre). The choice is stored (`sizeByLinks: true` under `graph.full`) and restored. *(L4 for degrees; L5)* Test: `fr_grp_07_ac2_three_steps_by_vault_degree`
- **AC-3** **Filters don't change the size (T2).** With Tags and Relations hidden, Rozpočet stays `medium` and its preview line stays `6 connections`; a template or trashed note linking Rozpočet (runtime) changes neither. *(L4; L5)* Test: `fr_grp_07_ac3_degree_ignores_filters_templates_and_trash`

### FR-GRP-08 Tag nodes

- **AC-1** **Pills in the tag's colour (D-909, D-707, R113).** From Plán at depth 3: `#Účty` fill `--type-blue-bg`, border and text `--type-blue`; `#Finance` orange; `#Zdraví` green; `#Archiv` (no colour), `#Cestování` (unknown `magenta`) and `#nápad` (virtual) the neutral chip; each pill's text is `#` and the display name (D-711); tag edges are 1 px dotted *(changed by D-1167: 1.5 px solid `--muted`, AC-46)*. *(L5 computed styles)* Test: `fr_grp_08_ac1_tag_pills_in_tag_colours`
- **AC-2** **Shown and hidden with the filters.** The Tags type checkbox and the `Tags` connection toggle hide them as FR-GRP-02 AC-2, AC-3 say; a tag reached by a `[[Účty]]` link (Faktury's graph with `Tags` off) still shows as a pill. *(L5)* Test: `fr_grp_08_ac2_tag_nodes_follow_type_and_kind_filters`
- **AC-3** **Click previews, double-click opens (D-909).** As FR-GRP-06 AC-2 and FR-GRP-03 AC-2; virtual tags write nothing. *(L5)* Test: `fr_grp_08_ac3_tag_click_previews_double_click_opens`
- **AC-4** **One node per tag key (D-694; D-974).** `tags: [účty]`, inline `#účty` and `[[Účty]]` all reach the one node of key `účty` (Faktury's graph: 2 nodes). A runtime losing duplicate `Tags/Účty (2).md` (`title: účty`, newer `created`) adds no node and no edge; `#ÚČTY` written inline in a runtime note joins the same node. *(L4)* Test: `fr_grp_08_ac4_one_node_per_tag_key`
- **AC-5** **Colour changes are live.** Choosing `Green` for `účty` on `tag/účty` (FR-TAG-05 AC-1) and returning to the graph, or another program changing `color: blue` to `color: green`, shows the `#Účty` pill green within 2 s; removing `color` makes it neutral. *(L5)* Test: `fr_grp_08_ac5_tag_colour_changes_are_live`

### FR-TAG-05 Tag colour on graph nodes (adds to tags.md)

- ~~**AC-9** **Contrast of tag pills (D-709, D-129).**~~ Retired by D-2981, D-2991 (slice GL): replaced by FR-TAG-05 AC-10.

### NFR-PERF-11 Local graph at depth 2 drawn in < 300 ms

- **AC-1** **Benchmark (D-912; D-986).** On the reference machine and vault, from the request (a depth click, `perfMark('graph-request')`) to the `graph-ready` mark (nodes and edges painted with the layout at rest), for depth 2 around the reference vault's most linked object whose depth-2 graph has at most 150 objects (slice GT, D-3144, D-3150), p95 of 20 runs is under **225 ms** (75 % of 300 ms, D-59); report-only before the v1.0 release gate, enforced at it (as D-940). Larger graphs are AC-8's. *(L6 benchmark, `app/e2e/nfr_perf_11_graph.ac.test.ts`, outside the push run)* Test: `nfr_perf_11_ac1_depth_two_under_225_ms`
- **AC-2** **Query and layout parts.** The L4 bench reports the query time alone (`graph_neighbourhood`, depth 2, same centre) and the L1 bench the layout time alone for the same result; both are reported with the AC-1 total, so a regression shows where it is. *(L4, L1 benchmarks; reported)* Test: `nfr_perf_11_ac2_query_and_layout_reported`

### FR-SYN-06 No writes from the graph (slice G1)

- **AC-38** **The graph never writes to the vault (T1).** In the built app on a copy of the fixture with the hub generated, a tour that opens the graph of Plán, Rozcestník, `#účty`, Den and Osamělá, selects and previews `#nápad` (D-1006), changes depth 1→2→3, toggles every type and kind, `All`, `None`, `Show all types`, `Size nodes by links`, `Show all`, zooms, selects and previews every kind of node, centres twice, goes Back and Forward, and relaunches, leaves every vault file's bytes, mtime and inode unchanged and creates no file or folder (no `.tegg/graph.yml`, no `Tags/nápad.md`, no `Daily/2026-10-30.md`); the only file the graph writes is `ui-state.json` in the temporary Application Support, atomically (a new inode; D-1007). *(L6; L5 counts write commands to the fake core: 0)* Test: `fr_syn_06_ac38_graph_tour_writes_nothing`

### FR-UX-03 Graph commands (adds to app-shell.md)

- **AC-20** **Commands and the one shortcut (D-918).** The registry gains ⌘⇧G `Open graph` (`graph.open`, section `navigate`, `needsVault: true`) and the palette commands `Graph: Depth 1`, `Graph: Depth 2`, `Graph: Depth 3` and `Graph: Recenter`, listed only while `graph/<path>` is shown; `Show local graph`, `Graph: Apply preset…` and `Graph: Show as list` / `Show as graph` are not in the registry in G1 (G2, G3). FR-UX-03 AC-7 (no conflicts with R4 or macOS-reserved shortcuts) passes with ⌘⇧G; FR-UX-03 AC-8 (every control is a command or reachable by keyboard) passes on Plán's graph for the depth buttons, filters, zoom and the preview column's buttons. *(L1 for the registry; L5)* Test: `fr_ux_03_ac20_graph_commands_and_shortcut`

### FR-UX-05 Themes (adds to app-shell.md)

- **AC-15** **The full view in both themes.** Plán's graph at depth 2 with Rozpočet selected, and each R110 state, in light and dark: axe `color-contrast` zero violations; FR-UX-05 AC-5 (no colour leaks between themes); node fills, borders, icons, edges (`--edge`, `--hl`), the canvas dots and the tag pills use the theme's tokens (board `GraphDark`, `GraphStatesDark`, `GraphDetailsDark` A). *(L5)* *(changed by D-1167: an edge is `--muted`; the selected node's edges per D-1178 (AP-1008, decided: `--hl`))* Test: `fr_ux_05_ac15_graph_in_light_and_dark`

### NFR-OTH-02 Strings (adds to app-shell.md)

- **AC-12** **Catalog only.** The catalog has exactly the R112 keys added by G1 with the texts given; plural forms use `Intl.PluralRules` (the Czech test catalog shows `graph.count`, `graph.hidden` and `graph.preview.connections` for 1, 3 and 5); with the pseudo-locale every visible text and accessible name of the full view, its states and its banner is inside `⟦ ⟧` except titles, type names, tag names, the Names of defined attributes and raw undefined keys (user content); `Source` and `Description` come from the catalog. *(L1; L5)* Test: `nfr_oth_02_ac12_graph_strings_in_the_catalog`

---

## Trace: requirement → criteria

| Requirement | Criteria | Decisions |
| --- | --- | --- |
| FR-GRP-01 (full view) | FR-GRP-01 AC-1…AC-27 (27) | D-900…D-905, D-911…D-915, D-918 |
| FR-GRP-02 (without presets) | FR-GRP-02 AC-1…AC-6 (6) | D-901, D-904, D-906, D-910 |
| FR-GRP-03 | FR-GRP-03 AC-1…AC-5 (5) | D-909, D-917, D-925 |
| FR-GRP-05 | FR-GRP-05 AC-1…AC-4 (4, one manual) | D-217, D-910, D-912 |
| FR-GRP-06 | FR-GRP-06 AC-1…AC-5 (5) | D-902, D-917, D-935, D-937, D-938 |
| FR-GRP-07 | FR-GRP-07 AC-1…AC-3 (3) | D-908 |
| FR-GRP-08 | FR-GRP-08 AC-1…AC-5 (5) | D-694, D-707, D-711, D-909 |
| FR-TAG-05 (graph part) | FR-TAG-05 AC-9 (1); FR-GRP-08 AC-1, AC-5 | D-707, D-709, D-129 |
| NFR-PERF-11 | NFR-PERF-11 AC-1, AC-2 (2); FR-GRP-01 AC-24 (the 300 ms loading rule) | D-912, D-59 |
| AR-01, AR-03 | FR-GRP-01 AC-7, AC-8 | D-911 |
| FR-SYN-06 | AC-38 (1) | D-906 |
| FR-UX-03 | AC-20 (1) | D-918 |
| FR-UX-05 | AC-15 (1) | — |
| FR-UX-08 (Reduce motion only) | FR-GRP-01 AC-19, AC-24 | D-913 |
| NFR-OTH-02 | AC-12 (1) | D-133 |
| FR-TPL-07, D-102 (exclusions) | FR-GRP-01 AC-2, FR-GRP-07 AC-3 | D-900 |

**62 criteria** (61 automated, 1 manual). **Decisions used:** D-05, D-59, D-102, D-103, D-121, D-122, D-127, D-129, D-133, D-138, D-217, D-278, D-319, D-694, D-707, D-709, D-711, D-900…D-919, D-921…D-944, D-970…D-993 (slice P: the preview itself, D-925 for ⌘-double-click, D-935 for live previews, D-937 tags, D-938 images), D-940 (the report-only rule for a new speed target).

**App-shell changes in the commit that builds G1:** R1 row `graph` (TBD v1.0) → `graph/<path>` built (`Graph · <title>`, reached by ⌘⇧G and `Open graph`); R2 row `graph` stays TBD until G2; R4 adds ⌘⇧G `Open graph`.

---

## Seams: what G1 leaves for G2 and G3

| Seam | G1 builds | Later slice adds |
| --- | --- | --- |
| The query | `graph_neighbourhood(centre, depth, hidden types, hidden kinds, cap, showAll)` (v1-graph §1) with `cap` as a parameter | G2 calls it with `cap = 60` (D-912); because R111 always keeps depth 1, the panel checks `total > 60` itself and shows the lower-depth / full-view offer instead of drawing (no panel-specific query parameter) |
| View state | `graph.full` in `ui-state.json` (depth, hidden types and kinds, size) | G2 adds `graph.panel` and the panel → full view hand-over of the panel's depth (D-905); G3 adds `view: graph \| list` and the current preset to both (D-906) |
| Filter column | starts with `Types`; no preset select | G3 puts the `Preset` select (with `· modified`, `Update`, `Revert`, board `GraphDetails` D) above `Types`; presets in `.tegg/graph.yml` (D-907) |
| Toolbar | depth, hidden count, Recenter | G3 adds the `Graph` / `List` switch (D-916) between depth and Recenter |
| Preview | the column host and the graph lines (D-982) | G2 mounts the same preview as a popover beside the panel (`host.placement = 'popover'`); G3's hover mode uses the same preview with the ring fill and the 300 ms grace (D-917) |
| Input | click mode in every setting (D-983) | G3 makes the graph follow FR-LNK-12 (hover, Off) and adds the keyboard map (Tab to the centre, arrows, Return, ⌘Return, `C`, `+` `−` `0`, Esc; D-916) and VoiceOver reading; the node elements already have names and are SVG elements that can take focus |
| Commands | ⌘⇧G `Open graph`, `Graph: Depth 1…3`, `Graph: Recenter` | G2 `Show local graph` and the panel's `Open full view (⌘⇧G)`; G3 `Graph: Apply preset…`, `Graph: Show as list` / `Show as graph`; the `C` key |
| Tabs | opening in the current view (D-970) | the tabs slice (FR-NAV-06) opens the graph and ⌘-double-click in a new tab, with its own AC-test change |
| FR-NAV-05 AC-1 | unchanged (the panel's Graph tab stays `Coming in v1.0`) | G2 applies the D-920 AC-test change |

---

## Decided points (AP-827…AP-850 → D-970…D-993)

Raised while writing these criteria. **Decided 2026-10-29: all accepted as proposed**, AP-827 → D-970 … AP-850 → D-993 (AP-n → D-(n+143)). The criteria cite the decisions.

| AP | Point | Proposal | Alternative |
| --- | --- | --- | --- |
| AP-827 | **"Opens in a new tab" before tabs exist.** D-914 opens the full view in a new tab from the panel, the palette and ⌘⇧G, and FR-GRP-03 opens with ⌘-double-click in a new tab; tabs (FR-NAV-06) aren't built, the title bar's `New tab` is a `Coming in v1.0` placeholder, and D-925 settled the same question for ⌘-click only. | As D-925: until tabs exist, the full view opens in the current view as a new history entry (Back returns to the note), and ⌘-double-click opens in the current view; the tabs slice switches both, with its own AC-test change. The "tab title" `Graph · <title>` is the title bar's single tab and the window title. Affects FR-GRP-01 AC-10, AC-11, FR-GRP-03 AC-3 | Build tabs before G1 (G1 waits) |
| AP-828 | **Which frontmatter links are "relations".** D-900 says "a relation property value"; the index's `OccurrenceKind::Attribute` covers every link in frontmatter: relation properties, links inside Text values (`poznámka: "Viz [[Výdaje 2026]]"`), `description`, `source`, keys without a definition, and the reserved `file`, `icon`, `cover`. | Every frontmatter link is a **Relation**, named by the property's name (its key when undefined); `file:` of an Image/PDF points to the object itself (no edge); `icon` and `cover` are not edges (D-217: not used). Affects R108, FR-GRP-01 AC-1, FR-GRP-06 AC-3 | Only properties of type Relation (and `source`) are Relations; links inside Text values and `description` count as Links; `cover` counts as an embed |
| AP-829 | **What a "date mention" is.** D-900 counts "a date mention of an existing Daily Note". Date links `[[2026-10-07]]` resolve to the Daily Note (D-162), but plain date values (`datum: 2026-10-07`, `due`, `termín`) and `created` / `modified` also name a day. | Only date **links** (`[[YYYY-MM-DD]]`, in the body = Links, in a property = Relations) that resolve to an existing Daily Note are edges; plain date values are not; with two notes for a date, the one D-319 opens. Affects FR-GRP-01 AC-1, AC-2 | Plain Date property values also join the object to that day's Daily Note (a Relation named by the property) |
| AP-830 | **The edge's style when its strongest kind is hidden.** D-902 draws a pair in the style of its strongest kind; D-901's toggles hide kinds. Plán–Rozpočet is a link and a relation; with `Relations` off, is it drawn, and how? | The edge stays while any of its kinds is visible and is drawn in the style of the strongest **visible** kind (`link`); it goes only when all its kinds are hidden. Affects R108, FR-GRP-02 AC-3 | The edge goes when its strongest kind is hidden |
| AP-831 | **Leaves, centres and tag identity.** D-903 makes Tag nodes and Daily Notes leaves, but doesn't say: whether a leaf **centre** is walked; whether edges between drawn nodes are drawn when one end is a leaf (Rozpočet–`#účty` at depth 1); whether `[[Účty]]` (a link to the Tag file) reaches the same node as `#účty`; what a losing duplicate Tag file (D-694) is. | The centre is always walked, whatever its type; every edge between two drawn nodes is drawn; a tag node is one per tag key: `tags:`, inline `#tags` and links to its winning Tag file all reach it; losing duplicates are not nodes (they appear on Duplicate titles, D-718). Affects FR-GRP-01 AC-5, AC-6, FR-GRP-08 AC-4 | A Tag or Daily Note centre shows only depth 1; links to a Tag file are a separate object node; losers are their own nodes |
| AP-832 | **Vault-wide degree and the three steps.** D-908 sizes nodes "by the number of connections in the whole vault, in three steps" without saying what counts or where the steps are; D-917's `<n> connections` needs the same number; the board's `4 connections` doesn't match its data (5). | Degree = distinct objects (tag nodes included) joined by any kind, outside `_templates/` and `.trash/`, independent of filters and depth; steps `small` 0–4 (36 px), `medium` 5–19 (44 px), `large` ≥ 20 (56 px), the centre 68 px; the preview line uses the same degree. Affects R113, FR-GRP-07 AC-2, AC-3, FR-GRP-06 | Count only visible kinds (size changes with the toggles); steps by the vault's degree tertiles (relative, harder to predict) |
| AP-833 | **What the counts count.** D-904's `Depth 1 · 2 hidden` and the type counts "report how many objects the filter removed", but not whether objects cut off behind a hidden one count, whether the cap's dropped nodes count, where the full view shows it (the full-view board has no hidden count), what a hidden type's legend count shows, and whether `<n> objects` includes the centre (the boards do). | `hidden` = objects of the unfiltered walk at this depth minus objects of the filtered walk (cut-off ones included; the cap's dropped ones not, the banner names them); shown as `<n> hidden` after the depth buttons; legend counts = each type's objects in the unfiltered walk at this depth, centre included; the heading counts drawn nodes with the centre (`150 of 161 objects` when capped). Affects R109, FR-GRP-01 AC-15, FR-GRP-02 AC-1…AC-4 | `hidden` counts only objects of hidden types; legend counts drawn nodes only (a hidden type shows 0) |
| AP-834 | **Which types the filter lists, their order, undefined types, and how the choice is stored.** The board lists 8 types in its own order; the vault may have types without objects nearby (Cesty) and `type` values without a definition (D-121). D-907 stores a preset's **hidden** types; D-906 doesn't say for the view state. | List every type of the vault (count 0 shown muted) in the sidebar order (D-121: Page, Task, Quick Note, Daily Note, user types by name, Image, PDF), then Tag, then each undefined `type` value (raw, gray, `file-text`); plural names; the view state stores hidden keys, so a later type is visible. Affects R109, FR-GRP-02 AC-1, AC-5, FR-GRP-05 AC-1 | List only types present in the unfiltered walk at this depth; store the visible types |
| AP-835 | **The 150 cap in detail.** D-912: "most connected first; the centre and depth 1 always kept". Open: ties, whether ranking crosses depths (a depth-3 node with many links over a depth-2 node, which can leave the depth-3 node cut off), and what happens when depth 1 alone exceeds 150 (Široký: 160). | R111: keep the centre and depth 1 (up to 1,000), then fill depth by depth, by vault-wide degree then path (NFC code-point order: locale-free and rebuild-stable), only nodes with a kept neighbour one step closer; depth 1 above 150 is drawn whole with no banner (labels hidden), `Show all` only when nodes were dropped. Affects R111, FR-GRP-01 AC-15…AC-17 | Rank by degree across all depths (may leave islands); cap depth 1 at 150 too, with `Show all` |
| AP-836 | **`Show all` lifetime and the texts around it.** "Once, not remembered" doesn't say whether a live update, a filter change or Back keeps it, what the banner says afterwards, or what is drawn above 1,000 (the board shows no such state). | `Show all` lasts while centre, depth and filters stay as they are (live updates keep it, up to 1,000); then `Showing all <n> objects.`; above 1,000 the 150 stay drawn with `<n> objects at depth <d>. Too many to show at once: choose a lower depth or filter types.`, `Depth <d−1> · <m>`, `Filter types…`. Affects R110, FR-GRP-01 AC-16 | A live update returns to the cap; above 1,000 nothing is drawn, only the message |
| AP-837 | **Which changes redraw.** D-915: "when the index reports a change to any drawn object". A change in an object **not** drawn can add an edge to a drawn one (Osamělá gains `[[Plán čtvrtletí]]`), and would then never appear. | Re-run the query on every `vault:changed` (debounced, 300 ms), redraw only when the result differs; within NFR-PERF-08 (2 s). Affects FR-GRP-01 AC-20 | Only changes to drawn objects (as D-915 reads); new backlinks show after Recenter or a depth change |
| AP-838 | **The deleted-centre state's texts and exits.** The board covers only "is in the trash"; not a permanent delete, a route to a path that doesn't exist, or a restore while the state shows. | Trash: the board's text; gone: `“<title>” no longer exists, so there is no graph to show.`; a missing path at open shows the same (title = stem); a restore (Trash, undo) brings the graph back; a rename is followed (D-914), never shown as deleted. Affects R110, FR-GRP-01 AC-22 | One text for all cases (`This object was deleted`, no second line) |
| AP-839 | **What the graph adds to the slice P preview.** D-917 adds one line `<Type> · <n> connections`; D-902 also names "direction and every kind in words in the preview header (`Linked from <title> by relation <Name>`)", and the board puts `Center graph here` next to `Open`. The slice P seam (v1-previews §7) takes one `extraLine` and no extra button; the phrases for each kind and direction, and for nodes not next to the centre, aren't defined. | The seam takes `extraLines: string[]` and an optional extra action; line 1 `<Type> · <n> connections` (n = AP-832's degree), line 2 the connection to the centre in words (R112 phrases, strongest kind first, ` · ` between), for a node at depth ≥ 2 its connection to the first neighbour one step closer (by path); none for the centre; the column adds `Center graph here` before `Open`. Affects R109, FR-GRP-06 AC-1, AC-3 | One line only (D-917 as written); directions in words only in VoiceOver and the List view (G3) |
| AP-840 | **Input details in G1.** FR-GRP-03 says the graph follows the Object preview setting, but D-919 puts FR-LNK-12 in the graph into G3; the board's hover table shows a hover highlight in click mode; nothing says what a click on empty canvas does or whether the new centre is selected after centring. | G1 behaves as click mode in every setting; hovering a node highlights it and its neighbours (no preview); a click on empty canvas clears the selection; after centring nothing is selected. Affects FR-GRP-03 AC-1, AC-4, FR-GRP-01 AC-12 | G1 also honours Off (a click opens); no hover highlight |
| AP-841 | **What `Recenter` does.** D-914 lists Recenter with `Center graph here` and `C` as ways to centre on another node; the toolbar button has no target of its own. | `Recenter` centres on the selected node; `aria-disabled` with no selection or the centre selected; resetting the camera is `Fit to screen`. Affects R109, FR-GRP-01 AC-12 | `Recenter` resets the camera to the centre (pan and zoom), with no history entry |
| AP-842 | **Zoom, pan, dragging and labels.** FR-GRP-05 says labels "fade at low zoom" and D-912 "show on zoom or hover" without values; zoom limits, panning and node dragging aren't covered. | Zoom 25–400 %, × 1.25 per step (buttons, ⌘-scroll, pinch); first paint at 100 % or fit when larger; drag on empty canvas pans; nodes can't be dragged (positions aren't stored, D-913); labels: shown with ≤ 60 nodes at zoom ≥ 60 %; above 60 nodes only when zoom ≥ 150 %; the centre's, the selected and the hovered node's always; cut at 150 px. Affects FR-GRP-01 AC-18, FR-GRP-05 AC-3 | Labels fade continuously with zoom; nodes can be dragged for the session |
| AP-843 | **NFR-PERF-11 details and the loading text.** The target doesn't say whether D-59's 75 % applies (D-940 applied it to NFR-PERF-12), which centre is measured, or where timing starts and ends; the board's loading line `128 of 412 links read` names a progress the D-911 query doesn't report. | 225 ms p95 of 20 runs (D-59), report-only until the v1.0 release gate (as D-940); the centre with the highest vault-wide degree in the reference vault (cap applied); from the request to `graph-ready` (painted, layout at rest); the loading state shows `Building the graph…` without numbers. Affects NFR-PERF-11 AC-1, R110 | 300 ms without the factor; a random sample of 20 centres; the query reports nodes visited for a progress line |
| AP-844 | **Objects without a file as centres.** D-909 draws virtual tags and D-914's route is `graph/<path>`; a virtual tag has no path, and a virtual Daily Note (`daily/2026-10-30`) has no file and no edges (D-900). ⌘⇧G works "on any object route". | Virtual tags can be nodes but not centres in G1: `Center graph here` is `aria-disabled` for them and `Open graph` is `aria-disabled` on `tag/<key>` of a virtual tag, on a virtual `daily/<date>` and on `new/<type>`. Affects FR-GRP-01 AC-11 | A route `graph/tag/<key>` for virtual tags (and `graph/daily/<date>` for days without a note, showing `No links yet`) |
| AP-845 | **The right panel and narrow windows on `graph/<path>`.** D-127 shows the right panel on routes with an object; the full view has its own preview column; the boards are 1,440 px wide and the window can be 800 × 500 (D-136). | No right panel on the graph route (⌘\ does nothing); below 960 px of centre-pane width the filter column becomes a `Filters` button opening it as a popover, and the preview column overlays the canvas from the right while a node is selected. Affects FR-GRP-01 AC-10, R109 | The panel stays available; the columns wrap below the canvas as the board's flex layout does |
| AP-846 | **Placeholders for G2/G3 controls.** The boards show the preset select, the `Graph` / `List` switch and (panel) `Open full view`; all are v1.0, so a `Coming in v1.0` placeholder (D-116) says nothing. | Leave them out in G1 (the layout keeps their slots, see Seams); no disabled placeholders. Affects R109, FR-UX-03 AC-20 | `aria-disabled` placeholders `Coming in v1.0` |
| AP-847 | **Indexing and unreadable files.** Not covered: the graph while the first index build runs, and objects whose frontmatter or bytes can't be read. | Loading state (after 300 ms) until the index is ready, then draw without a reload; invalid frontmatter and invalid UTF-8 files are nodes with their stem as title and the body links the index has (as backlinks, D-278); no error dialog. Affects FR-GRP-01 AC-25 | Draw from the partial index and redraw as it grows |
| AP-848 | **Empty-state details.** The board's all-hidden text names only the type filter; connection kinds can also hide everything. The board disables depth and filters in the panel's no-links state but doesn't say it for the full view. | Types only → the board's text and `Show all types`; any kind off → `All <n> linked objects are hidden by the filters.` and `Show everything` (every type and kind on); in the full view's no-links state depth, filters and size are `aria-disabled` too. Affects R110, FR-GRP-01 AC-23, FR-GRP-02 AC-4 | One text for both; controls stay enabled in the no-links state |
| AP-849 | **Animation after the first paint.** D-913: "runs to rest before the first paint, with no settling animation under Reduce motion": does anything animate without Reduce motion (live updates, depth and filter changes)? | The first layout never animates; on a live update or a depth or filter change surviving nodes stay, new ones fade in over 150 ms next to a neighbour and removed ones fade out; nothing animates under Reduce motion. Affects FR-GRP-01 AC-19, AC-20 | New layouts settle visibly for up to 300 ms when motion is allowed |
| AP-850 | **Where per-vault view state lives in `ui-state.json`.** D-906 says `graph.full`, per vault; `ui-state.json` (ms3-shell §2) is per machine with no per-vault part yet, and the vault must not be written. | A per-vault map keyed by the vault's absolute path (NFC): `vaults[<path>].graph.full = { depth, hiddenTypes, hiddenKinds, sizeByLinks }`; missing or invalid values read as defaults and aren't rewritten until changed; moving the vault folder resets its graph state. Recorded in the G1 contract. Affects FR-GRP-01 AC-14, FR-GRP-02 AC-5, FR-GRP-07 AC-2 | Keyed by the vault's `id` (would need an id in `.tegg/vault.yml`, a vault write); or one `graph.full` for all vaults (unknown type keys ignored) |

---
---

# Part two: slice G3 "Presets, keyboard, List"

Release v1.0, slice **G3** (D-919; plan `docs/archive/plans/v1-local-graph-plan.md` §3), in parallel with G2 (the panel, [graph-panel.md](graph-panel.md)). G3 adds filter presets stored in the vault file `.tegg/graph.yml` (FR-GRP-02, D-906, D-907; board `GraphDetails` D and `Graph` / `GraphDark` B9), the graph's keyboard map and VoiceOver reading (D-916, FR-UX-03, FR-UX-08; board `GraphDetails` C), the `Graph` / `List` switch and the List view (D-916), and hover mode and Off in the graph (FR-LNK-12; D-917, D-923, D-942; board `GraphDetails` B), replacing G1's interim rule D-983. Exit goal: the owner saves the filters they use as named presets that sync with the vault, and reads and moves through a neighbourhood without the pointer.

**Status: approved, 2026-10-30.** The owner accepted AP-920…AP-945 (end of this part) as proposed: D-1080…D-1105 (BRD v1.126; AP-n → D-(n+160)); the criteria cite the AP numbers. Contract: `docs/contracts/v1-graph.md` §16. Fixtures: `tests/fixtures/vaults/graph/` (G1, unchanged) and `tests/fixtures/graph-presets/` (new: sample `graph.yml` files and the expected bytes after each write).

**Scope.** FR-GRP-02 (presets), FR-UX-03 (the graph keyboard map, palette commands), FR-UX-08 (VoiceOver reading, the List view as the text alternative, the focus ring, Reduce motion for the hover ring), FR-LNK-12 in the graph (hover, Off), and G3's checks of FR-SYN-02, FR-SYN-03 / NFR-REL-02, FR-SYN-06, FR-FMT-07, FR-FMT-12, NFR-POR-01, FR-STO-06 / AR-01, FR-UX-05 and NFR-OTH-02. All criteria are written against the full view `graph/<path>`. **Out of scope**: the right panel's Graph tab, its popover, panel → full view, ⌘⇧G changes and FR-NAV-05 (G2); what G2 must hook up to G3's pieces is listed in [Seams for G2](#seams-what-g3-leaves-for-g2); tabs (FR-NAV-06, D-970).

**Risk tiers** (test-strategy §3). G3 is the first graph slice that **writes a vault file**, so its top risk is **T1, data loss in `.tegg/graph.yml`**: an external or synced change overwritten, a file that can't be read rewritten, unknown keys, comments or unknown type keys dropped, a preset lost on delete, a file created or rewritten when nothing changed. Those criteria are marked **(T1)** and check bytes. Next is **T2, silently wrong data**: a preset that applies other filters than it names, a wrong `· modified`, a List tree that differs from the canvas, VoiceOver reading a wrong relation or position.

**Test layers, clock and fixture** as in part one, plus **L2** for the `graph.yml` patcher (random files: comments, flow and block lists, quoting, CRLF, NFD, no final newline). Unless a criterion says otherwise, the vault is a temporary copy of `tests/fixtures/vaults/graph/` with `new-empty/.tegg/` and **no** `.tegg/graph.yml`; "with `valid`" means `tests/fixtures/graph-presets/valid.yml` copied to `.tegg/graph.yml` before the app opens the vault (likewise `unknown-keys`, `entries`, …). The centre is Plán at depth 1 unless stated. "The graph" means the canvas, or the List tree when the List view is shown.

---

## Reference tables (G3)

### R118. `.tegg/graph.yml` (FR-GRP-02, FR-STO-06; D-906, D-907; AP-920…AP-923, AP-926, AP-945)

**Format** (as `tests/fixtures/graph-presets/valid.yml`; versioned like `.tegg/types/*.yml`, AR-07):

```yaml
# Tegg graph filter presets (FR-GRP-02, D-906, D-907). Edit them in the graph's Preset menu.
version: 1
presets:
  - name: Bez štítků
    hidden-types: [tag, kniha]
    hidden-kinds: []
  - name: Jen vztahy
    hidden-types: []
    hidden-kinds: [link, embed, tag]
```

| Key | Rule |
| --- | --- |
| `version` | positive integer; missing reads as 1 (as D-235); 1 is current; > 1 → read-only (AP-923); `0`, a string, a non-integer → the file is unreadable |
| `presets` | a list; missing reads as no presets; anything else → unreadable |
| `name` | a string, compared after NFC and trimming, case-insensitively (D-907); shown as written (NFC) |
| `hidden-types` | a list of type keys (strings); missing = `[]`; unknown keys are kept and ignored (D-907, D-977) |
| `hidden-kinds` | a list of `link`, `relation`, `embed`, `tag`; missing = `[]`; other values are kept and ignored |
| anything else | top-level and per-preset unknown keys and every comment are kept byte for byte (FR-FMT-07) |

**Read rules** (AP-922): the file is read as UTF-8 YAML; invalid YAML, invalid UTF-8, a top level that isn't a mapping, a bad `version` or `presets` → **unreadable**: the menu lists only `Default` and never rewrites the file. Within a readable file an entry is **skipped** (not listed, kept byte for byte) when its `name` is missing, not a string, or blank after trimming; when it equals `Default` (case-insensitive); when it duplicates an earlier listed name (NFC, case-insensitive); or when `hidden-types` or `hidden-kinds` isn't a list of strings. Listed presets keep the file order (AP-945). Only the exact path `.tegg/graph.yml` is read; sync conflict copies (`graph 2.yml`, `graph (conflicted copy …).yml`) are never read, written or deleted (AP-925).

**Write rules** (AP-921), one atomic write per user action (FR-SYN-02), with the version last read as base (FR-SYN-03 AC-22): `save` appends one item after the last line of the `presets` list (or replaces `presets: []`, or adds `presets:` at the end) with the existing items' indentation (else 2 / 4 spaces); `update` rewrites only that item's `hidden-types` and `hidden-kinds` values as one-line flow lists, keeping a trailing ` # comment` on the line; `rename` rewrites only that item's `name` value; `delete` removes the item's lines (from its `- ` line to the line before the next line indented at most as far as the dash); deleting the last item leaves `presets: []` (AP-926). Values are written plain when YAML reads them back unchanged, else double-quoted (the `vault.yml` rule, D-230). Lists are written with the vault's types in the D-977 order, then unknown keys in their previous order; kinds in the order `link, relation, embed, tag`. Names are written NFC. A missing `version` is written as `version: 1` after the header comments on the first write. Line endings follow the file (CRLF stays CRLF); a missing final newline stays missing. A new file is `tests/fixtures/graph-presets/expected/created.yml`'s shape: the header comment line, `version: 1`, `presets:` and the item. **`Default` is never written.** Nothing writes the file except `save`, `update`, `rename`, `delete` (D-906); an operation that leaves the bytes equal writes nothing.

### R119. The preset control (FR-GRP-02; boards `Graph` B9, `GraphDetails` D; AP-927…AP-931)

Accessible names are catalog strings (R124) except preset names (user content, `data-user-content`).

| Part | Role / element | Name, content and rules |
| --- | --- | --- |
| Label | text above the button | `Preset` (the slot above `Types` in `Graph filters`, G1 seam) |
| Preset button | `button`, `aria-haspopup="menu"`, `aria-expanded` | name `Preset: <name>` (`Default` when none); visible text `<name>`, then ` · modified` in `--type-orange` when modified; description `Modified` when modified |
| Modified row | under the button, only when modified | `· modified` text, `button` `Update` (absent for Default), `button` `Revert` |
| Menu | `menu` `Presets` | `menuitemradio` `Default` with the muted text `built-in`, then one `menuitemradio` per listed preset (R118 order), `aria-checked` on the current one; a separator; `menuitem`s `Save as new preset…`, `Update “<name>”`, `Rename “<name>”…`, `Delete “<name>”…`. For Default the last three are absent; `Update` is `aria-disabled` (`The filters match the preset.`) unless modified. Unreadable file: only `Default`, the line `The presets file can't be read (line <n>).` (or without the line), and the editing items `aria-disabled` with `Fix .tegg/graph.yml to save presets.`; newer version: the presets are listed and the editing items `aria-disabled` with `Made by a newer version of Tegg. Read-only.` ↑/↓ move, ⏎ / Space choose, Esc closes and returns the focus to the button |
| Save dialog | non-modal `dialog` `Save preset`, anchored to the button | `textbox` `Name` (empty, focused), the note `Saves the types and connection kinds. Depth is not part of a preset.`, `button`s `Cancel` and `Save`; `Save` is `aria-disabled` while the name is invalid; the message under the field (`aria-describedby`, live): `Enter a name.` (empty after trimming; shown only after an attempt), `A preset named “<existing>” already exists.`, `Use at most 100 characters.`, `Names can't contain control characters.` (AP-928). ⏎ saves, Esc cancels and returns the focus to the button |
| Rename field | the button turns into a `textbox` `Preset name` with the current name selected and the hint `↩ save` | ⏎ saves (same validation and messages as Save), Esc or the focus leaving cancels without a write (AP-927) |
| Delete confirm | `alertdialog` `Delete “<name>”?` | the text `The graph keeps its current filters. Other graphs using it fall back to Default.`, `button`s `Cancel` (focused) and `Delete` (`--danger`) |
| Alert | `role="alert"` under the control | `Presets changed outside Tegg. Your change wasn't saved.` (AP-924) or `Couldn't save the presets. Try again.` (`Io`); stays until the next preset action or 10 s |

**Modified** (AP-929): a view is modified when its hidden types or hidden kinds, compared as sets of NFC keys (unknown keys included), differ from its current preset's (Default: both empty). Depth, `Size nodes by links`, `Show all` and the view (`Graph` / `List`) are not part of it. **Per view** (board D note; AP-930, AP-931): applying, `Revert` and `Save as` change only this view's filters; `Update`, `Rename` and `Delete` change the shared list, and another view that shows the same preset keeps its filters (it becomes modified if they now differ). The view's preset is stored as its name (`preset` in `graph.full`, contract §16.4).

### R120. Input in the graph (FR-LNK-12, FR-UX-03; D-916, D-917, D-925, D-928, D-929, D-942; AP-933…AP-936, AP-941…AP-943)

"Open" is FR-GRP-03 AC-2's open, in the current view until tabs (D-970). "Preview" selects the node and shows it in the preview column (FR-GRP-06). "Focused node" is the node with the keyboard focus.

| Input | Click to preview (default) | Hover to preview | Off |
| --- | --- | --- | --- |
| Click on a node | preview (G1) | open | open |
| Double-click, ⌘-click, ⌘-double-click | open | open | open |
| Pointer resting on a node for the delay | nothing (hover highlight, G1) | ring fills over the delay, then preview in the column without changing the selection | nothing (hover highlight) |
| Click on empty canvas | clears the selection (D-983) | clears the selection and a hover preview | nothing to clear |
| ⏎ on the focused node | preview, the focus stays on the node | open | open |
| ⌘⏎ | open | open | open |
| ⌘⇧⏎ | open, as ⌘⏎, until tabs (AP-933) | same | same |
| ⌥Space | preview | preview | preview (D-928) |
| ← → ↑ ↓ | focus the nearest node in that direction (R120 rule below) | same | same |
| `C` | centre on the focused node (D-914: a history entry; FR-GRP-01 AC-12); nothing on the centre or a virtual tag (D-987); the focus lands on the new centre | same | same |
| `+` (also `=`, keypad `+`), `−` (also `-`, keypad `−`), `0` (also keypad `0`) | `Zoom in`, `Zoom out`, `Fit to screen` | same | same |
| Esc | 1st: closes the preview (clears the selection, or hides a hover preview), the focus stays; 2nd (nothing shown): the focus moves to the page heading `h1` (AP-936) | same | same |
| Tab into the canvas | lands on the centre node (AP-935) | same | same |
| Hint (bottom left) | `Click to preview · double-click to open` | `Hover to preview · click to open` | `Click to open` |

Single-key inputs (arrows, `C`, `+`, `−`, `0`, ⏎, Esc of this table) act only while the focus is on a node or a List row, and never with ⌘, ⌃ or ⌥ held (except ⌘⏎, ⌘⇧⏎, ⌥Space). **Arrow rule** (AP-934): from the focused node's layout position (x right, y down; zoom and pan don't matter), the candidates for → are the nodes with dx > 0 and |dy| ≤ dx (likewise for ←, ↑, ↓); the chosen one has the lowest `primary + 2 × |cross|` (dx + 2·|dy| for →), then the lowest Euclidean distance, then the lowest sort key (§1.6). No candidate: the focus stays and nothing else happens. The newly focused node is panned into view with a 24 px margin, zoom unchanged. Reference cases for the pure rule (positions in px, from A (400, 300); B (500, 300), C (470, 230), D (430, 390), E (300, 290), F (400, 180), G (330, 230)): → B; ↑ F; ↓ D; ← E; from B → none.

**Hover in the full view** (AP-941, AP-942): the delay is `preview.hoverDelay` (D-923). While the pointer rests on a node, `[data-hover-ring]` around it (a circle 5 px outside the node; for a tag pill a rounded rectangle 4 px outside it), 2.5 px `--hl`, fills clockwise from the top over the delay; under Reduce motion it is drawn full at once, with no animation. At the end of the delay the column shows the node's preview (`origin: 'hover'`, the focus doesn't move). The hover preview stays while the pointer is over the canvas or the preview column; resting on another node for the delay replaces it; it hides 300 ms after the pointer has left both the canvas and the column (D-917's grace), on Esc, on a click on empty canvas, on a key press with the focus in the graph, or on a wheel or pan; then the column shows its empty state (or the selected node's preview, if one is selected). A click inside the hover preview makes it a clicked preview (D-942). *(changed by D-1164: the delay defaults to 1,000 ms, so the ring fills over 1,000 ms with nothing stored, FR-LNK-12 AC-21; by D-1165: a click on the hover preview's header, strip or body opens the node's object, FR-GRP-06 AC-11; by D-1169: a plain wheel over the canvas pans it, and so hides the hover preview)*

### R121. What VoiceOver reads (FR-UX-08; D-916; AP-937)

| Element | Accessible name (unchanged from G1) | Accessible description (G3) |
| --- | --- | --- |
| Object node | `<title>, <Type>` | `<n> connections. <how it is linked>. <i> of <N>.` |
| Tag node | `#<name>, Tag` | as an object node |
| The centre | `<title>, <Type>` | `<n> connections. Centre of the graph. 1 of <N>.` |
| Canvas | `Local graph: <title> and the objects linked to it, <d> level(s) deep` | `Use the arrow keys to move between nodes. Switch the view to List to read the same objects as a list.` |

`<n>` is the vault-wide degree (D-975, plural forms D-133); `<how it is linked>` is the D-982 phrase of the preview's second line (to the centre, or for depth ≥ 2 to the first neighbour one step closer by sort key); `<i> of <N>` is the node's place in the result's node order (depth, then degree descending, then sort key; §1.6) among the `<N>` drawn nodes. From Plán at depth 1: Plán 1, Rozpočet 2, Zápis 3, Shrnutí 4, `#účty` 5, Den 6, `#nápad` 7, Graf 8, Recept 9, Úkol 10. From Plán at depth 2 (19): the same 1…10, then Jana 11, Petr 12, Smlouva 13, Bez hlavičky 14, Chybná 15, Výdaje 16, `#archiv` 17, `#cestování` 18, `#finance` 19.

### R122. The List view (FR-UX-08, FR-UX-03; D-916; AP-938…AP-940)

| Part | Role / element | Name, content and rules |
| --- | --- | --- |
| Switch | `group` `View` in the toolbar between the depth group and `Recenter` (board `Graph` B8) | `button`s `Graph` and `List` with `aria-pressed`; `Graph` by default |
| Tree | `tree` `Local graph as a list`, in the canvas's place | one `treeitem` per drawn node (the same set as the canvas: filters, cap, `Show all`, R110 states and banner as in Graph); `aria-level` = depth + 1; every item with children `aria-expanded="true"` at first; one tab stop (roving), the centre row first |
| Parent | — | a node at depth ≥ 1 sits under its first neighbour one step closer, by sort key (the D-982 line-2 rule); children in the result's node order (R121) |
| Row | the treeitem's content | the type icon (or the tag pill), the title (`#<name>` for tags), then muted ` · <how it is linked to its parent>` (D-982 phrases; none on the centre row) and ` · <n> connections`; name `<title>, <Type>`, description as R121 without the position (the tree gives it) |
| Not in List | — | the zoom buttons and the hint; `Size nodes by links` stays enabled and applies to Graph only |

Rows take R120's inputs as nodes do (AP-939): a click, ⏎, ⌥Space and hover follow the mode; `C`, Esc as on nodes; ↑ / ↓ move between visible rows, → expands or moves to the first child, ← collapses or moves to the parent, Home / End to the first / last visible row. The selection and the preview stay when the view switches; the focus stays on the switch button. A row in hover mode shows no ring (as R103 rows).

From Plán at depth 2 the tree is (levels by indent; 19 rows):

```
Plán čtvrtletí
  Rozpočet 2027 · Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí · 6 connections
    Jana Nováková · Linked from Rozpočet 2027 by relation Vlastník · 3 connections
    Výdaje 2026
    #Finance
  Zápis z porady
    Petr Dvořák
    Smlouva
    #Cestování
  Shrnutí
    Bez hlavičky
    Chybná hlavička
    #Archiv
  #Účty
  2026-10-07
  #nápad
  Graf výdajů
  Recept na koláč
  Zaplatit fakturu
```

### R123. Commands (FR-UX-03; D-918; added to app-shell R4; AP-932)

Section `navigate`, `needsVault: true`, registered only while `graph/<path>` is shown (G1 rule); none has a shortcut.

| Id | Title | Does | Listed `aria-disabled` when |
| --- | --- | --- | --- |
| `graph.preset.apply` | `Graph: Apply preset…` | opens the preset menu with the focus on the current preset (in a narrow window, first the `Filters` popover) | — |
| `graph.preset.save` | `Graph: Save as new preset…` | opens the Save dialog | the file is unreadable or newer |
| `graph.preset.update` | `Graph: Update preset` | `Update` | not modified, Default, unreadable or newer |
| `graph.preset.revert` | `Graph: Revert preset` | `Revert` | not modified |
| `graph.preset.rename` | `Graph: Rename preset…` | the rename field | Default, unreadable or newer |
| `graph.preset.delete` | `Graph: Delete preset…` | the delete confirm | Default, unreadable or newer |
| `graph.view.list` | `Graph: Show as list` | the List view | listed only in Graph |
| `graph.view.graph` | `Graph: Show as graph` | the Graph view | listed only in List |

### R124. Strings (catalog keys, English text; G3)

`graph.preset.label` `Preset` · `graph.preset.button` `Preset: {name}` · `graph.preset.default` `Default` · `graph.preset.builtIn` `built-in` · `graph.preset.modified` `· modified` · `graph.preset.modifiedA11y` `Modified` · `graph.preset.menu` `Presets` · `graph.preset.update` `Update` · `graph.preset.revert` `Revert` · `graph.preset.saveAs` `Save as new preset…` · `graph.preset.updateNamed` `Update “{name}”` · `graph.preset.renameNamed` `Rename “{name}”…` · `graph.preset.deleteNamed` `Delete “{name}”…` · `graph.preset.notModified` `The filters match the preset.` · `graph.preset.isDefault` `Default can't be changed.` (the reason on R123's commands while Default is current) · `graph.preset.saveTitle` `Save preset` · `graph.preset.name` `Name` · `graph.preset.saveNote` `Saves the types and connection kinds. Depth is not part of a preset.` · `graph.preset.cancel` `Cancel` · `graph.preset.save` `Save` · `graph.preset.renameField` `Preset name` · `graph.preset.renameHint` `↩ save` · `graph.preset.deleteTitle` `Delete “{name}”?` · `graph.preset.deleteNote` `The graph keeps its current filters. Other graphs using it fall back to Default.` · `graph.preset.delete` `Delete` · `graph.preset.err.empty` `Enter a name.` · `graph.preset.err.taken` `A preset named “{name}” already exists.` · `graph.preset.err.long` `Use at most 100 characters.` · `graph.preset.err.control` `Names can't contain control characters.` · `graph.preset.unreadable` `The presets file can't be read.` · `graph.preset.unreadableLine` `The presets file can't be read (line {line}).` · `graph.preset.fixFile` `Fix .tegg/graph.yml to save presets.` · `graph.preset.newer` `Made by a newer version of Tegg. Read-only.` · `graph.preset.changedOutside` `Presets changed outside Tegg. Your change wasn't saved.` · `graph.preset.saveFailed` `Couldn't save the presets. Try again.` · `graph.view` `View` · `graph.view.graph` `Graph` · `graph.view.list` `List` · `graph.list` `Local graph as a list` · `graph.connectionsCount` `{count} connections` (plural) · `graph.a11y.name` `{title}, {type}` (a node's and a List row's name, D-1163) · `graph.a11y.node` `{connections}. {relation}. {position}.` · `graph.a11y.centre` `{connections}. Centre of the graph. {position}.` · `graph.a11y.position` `{index} of {total}` · `graph.canvas.help` `Use the arrow keys to move between nodes. Switch the view to List to read the same objects as a list.` · `graph.hint.hover` `Hover to preview · click to open` · `graph.hint.off` `Click to open` · `graph.preview.emptyHover` `Hover over a node to preview it` · `graph.preview.emptyHoverNote` `Its neighbours are highlighted; click opens the object.` · `graph.preview.emptyOff` `Previews are off` · `graph.preview.emptyOffNote` `Press ⌥Space on a focused node to preview it.` · `cmd.graph.applyPreset` `Graph: Apply preset…` · `cmd.graph.savePreset` `Graph: Save as new preset…` · `cmd.graph.updatePreset` `Graph: Update preset` · `cmd.graph.revertPreset` `Graph: Revert preset` · `cmd.graph.renamePreset` `Graph: Rename preset…` · `cmd.graph.deletePreset` `Graph: Delete preset…` · `cmd.graph.showList` `Graph: Show as list` · `cmd.graph.showGraph` `Graph: Show as graph`. The header comment of a new `graph.yml` is file content, not a catalog string.

---

### FR-GRP-02 Filter presets (adds to AC-1…AC-6 above and AC-7…AC-10 in graph-panel.md)

- **AC-11** **The control and the menu (R119; AP-927).** With no `graph.yml`, the filter column starts with the label `Preset` and the `button` `Preset: Default` above `Types`; its menu `Presets` holds `Default` (`built-in`, checked), a separator and `Save as new preset…` only. With `valid`, the menu holds `Default`, `Bez štítků`, `Jen vztahy`, `Lidé a schůzky` in that order, then `Save as new preset…`; with a stored preset current it also holds `Update “<name>”` (`aria-disabled`, `The filters match the preset.`), `Rename “<name>”…`, `Delete “<name>”…`. ↑/↓, ⏎ and Esc work as R119 says. Opening the menu reads nothing new and writes nothing. *(L5)* Test: `fr_grp_02_ac11_preset_control_and_menu`
- **AC-12** **Applying a preset (D-907; T2).** With `valid`, choosing `Bez štítků` from Plán at depth 1 draws 8 nodes and 8 edges with `2 hidden`, unticks the Tags checkbox, shows `Preset: Bez štítků` with no `· modified`, keeps depth 1 and `Size nodes by links` as they were, and sends exactly one `ui_state_set` whose `graph.full` holds `hiddenTypes: ["tag", "kniha"]`, `hiddenKinds: []`, `preset: "Bez štítků"`; `graph.panel` is not written (AP-931). `Jen vztahy` then draws 3 nodes (Plán, Rozpočet, Úkol) and 2 edges, both styled `relation` *(changed by D-1167: their `style` data per D-1177 (AP-1007); drawn as the one line)*, `7 hidden`; `Lidé a schůzky` draws 2 nodes (Plán, Zápis) and 1 edge, `8 hidden`, and at depth 2 4 nodes (+ Jana, Petr), 3 edges, `15 hidden`. `Default` turns every type and kind on (10 nodes). `.tegg/graph.yml` keeps its bytes, mtime and inode throughout. *(L5; L6 once for the file check)* Test: `fr_grp_02_ac12_applying_a_preset_sets_this_views_filters`
- **AC-13** **`· modified`, `Update`, `Revert` (board B9; AP-929).** After applying `Bez štítků`, ticking Tags shows ` · modified` (description `Modified`) with `Update` and `Revert`, and the menu's `Update “Bez štítků”` is enabled. Unticking Tags again (back to the preset's set) removes `· modified`. Changing depth, `Size nodes by links`, `Show all` or the view never shows it. `Revert` restores `hiddenTypes ["tag", "kniha"]` (8 nodes) with one `ui_state_set` and no vault write. `Update` instead writes `.tegg/graph.yml` once, byte-identical to `expected/valid-after-update.yml` (only line 5 changes to `    hidden-types: [kniha]`: the unknown key stays, D-907), and `· modified` disappears. With `Default` current, hiding Tags shows `Default · modified` with `Revert` only (no `Update`, AP-929). *(L5; L4 for the bytes)* Test: `fr_grp_02_ac13_modified_update_and_revert`
- **AC-14** **Save as new, and the first save creates the file (T1; AP-926, AP-928).** With no `graph.yml`, from Default with Tags hidden: `Save as new preset…` opens `Save preset`; `Save` stays `aria-disabled` while the name is empty or blank; typing `Bez štítků` and ⏎ creates `.tegg/graph.yml` byte-identical to `expected/created.yml` (an atomic create, FR-SYN-02 AC-8), shows `Preset: Bez štítků` without `· modified` and stores `preset: "Bez štítků"`. Before that save no `.tegg/graph.yml` exists at any point: applying Default, toggling filters, `Revert`, opening and cancelling the dialog, and relaunching create nothing. With `valid`, the names `bez ŠTÍTKŮ`, ` Bez štítků ` and `Default` / `default` show `A preset named “Bez štítků” already exists.` / `A preset named “Default” already exists.` and keep `Save` disabled; 101 characters show `Use at most 100 characters.`; a pasted name with a tab shows `Names can't contain control characters.`; nothing is written for any of them. The name `Lidé: #1` is saved as `  - name: "Lidé: #1"` (quoted) and reads back as `Lidé: #1`. *(L4 for the bytes; L5)* Test: `fr_grp_02_ac14_save_as_new_creates_the_file_once`
- **AC-15** **Rename (T1; AP-927, AP-930).** With `valid` and `Jen vztahy` current in the full view and stored as the panel's preset (runtime `ui-state.json`): `Rename “Jen vztahy”…` turns the button into `Preset name` with the name selected; typing `Vztahy` and ⏎ changes only line 7 of `graph.yml` to `  - name: Vztahy` (every other byte equal), shows `Preset: Vztahy`, and updates `preset` to `Vztahy` in both `graph.full` and `graph.panel` in one `ui_state_set`. Esc, or moving the focus away, writes nothing and shows the old name. Renaming to `jen VZTAHY` (only case) is written; renaming to `Bez štítků` shows `A preset named “Bez štítků” already exists.` and writes nothing; renaming to the same name writes nothing. *(L4; L5)* Test: `fr_grp_02_ac15_rename_in_place`
- **AC-16** **Delete, also the last preset (T1; AP-926, AP-930).** With `valid` and `Jen vztahy` current: `Delete “Jen vztahy”…` shows the `alertdialog` `Delete “Jen vztahy”?` with R119's text, `Cancel` focused; `Cancel` or Esc writes nothing. `Delete` removes exactly lines 7–9; the view keeps its filters (3 nodes) and shows `Default · modified`; `preset` is removed from every view that named it, in one `ui_state_set`. Deleting the other two presets in turn leaves `.tegg/graph.yml` byte-identical to `expected/valid-after-deleting-all.yml` (`presets: []`; the file is never deleted), and the menu holds `Default` and `Save as new preset…`. On `unknown-keys`, deleting `Lidé: schůzky` gives `expected/unknown-keys-after-delete.yml`. *(L4; L5)* Test: `fr_grp_02_ac16_delete_keeps_the_file_and_the_filters`
- **AC-17** **Default is built in (D-907; T1).** No operation writes a preset named `Default` (any case) or an entry for it: Default has no `Update`, `Rename` or `Delete` item and the palette's `Graph: Update preset`, `Graph: Rename preset…`, `Graph: Delete preset…` are `aria-disabled` while it is current; a `Default` entry in the file is skipped and kept (AC-20). Applying Default sets `hiddenTypes: []`, `hiddenKinds: []` and removes `preset` from `graph.full`. *(L1 for the model; L5)* Test: `fr_grp_02_ac17_default_is_never_stored`
- **AC-18** **Hidden types, unknown keys (D-907, D-977; T1).** With `valid`, after creating `.tegg/types/kniha.yml` at runtime, applying `Bez štítků` hides the new `Knihy` type too (it is in the preset); with `kniha.yml` absent, `kniha` has no checkbox and changes nothing drawn. A type created later (runtime `.tegg/types/cesta2.yml`) is visible in every preset. Every write of AC-13…AC-16 keeps `kniha` and `recept` in their entries; `update` and `save` write the hidden keys in R118's order. *(L4; L5)* Test: `fr_grp_02_ac18_presets_store_hidden_keys_and_keep_unknown_ones`
- **AC-19** **A file that can't be read is never rewritten (D-907; T1; AP-922).** With `invalid-yaml`, and with each runtime variant of the fixture README (`version: 0`, `"1"`, `1.5`, invalid UTF-8, a top-level list, `presets` not a list): the menu holds `Default`, the line `The presets file can't be read (line 5).` (the line where the parser reports it; without a line when there is none), and `Save as new preset…`, `Update`, `Rename`, `Delete` `aria-disabled` with `Fix .tegg/graph.yml to save presets.`; the palette's preset commands are `aria-disabled` likewise; applying Default and every filter change work; a stored `preset: "Bez štítků"` shows `Default · modified` (if the filters differ) and is not rewritten in `ui-state.json`. At the end, `.tegg/graph.yml` has its original bytes, mtime and inode. When another program fixes the file, the presets appear within 2 s. *(L4; L5; L6 once)* Test: `fr_grp_02_ac19_unreadable_file_is_never_rewritten`
- **AC-20** **Entries that are skipped (R118; T1).** With `entries`, the menu lists `Default`, `Lidé`, `Bez druhů`, `Neznámé spoje` only; `Bez druhů` applies `hiddenTypes ["task"]`, `hiddenKinds []`; `Neznámé spoje` applies `hiddenKinds ["link", "backlink"]` (Links unticked; `backlink` ignored and kept). Saving `lidé` is refused as taken (`Lidé`). Renaming `Lidé` to `Lidé 2`, updating `Bez druhů` (which adds `    hidden-kinds: []` after its last line) and deleting `Neznámé spoje` each change only their own lines: every skipped entry (`lidé`, `Default`, `"   "`, the nameless one, `Špatný seznam`, `42`) stays byte for byte. *(L4; L5)* Test: `fr_grp_02_ac20_invalid_entries_are_skipped_and_kept`
- **AC-21** **Versions (AR-07; T1; AP-923).** With `newer-version`, `Bez štítků` is listed and can be applied; `Save as new preset…`, `Update`, `Rename` and `Delete` are `aria-disabled` with `Made by a newer version of Tegg. Read-only.`; the core refuses a write (`NewerVersion`); the file keeps its bytes. With `valid` without its `version` line, presets are listed as version 1, nothing is written on open, and the first `update` adds `version: 1` as line 2 (after the header comment) and changes nothing else but the updated values. *(L4; L5)* Test: `fr_grp_02_ac21_newer_and_missing_versions`
- **AC-22** **The stored preset per view (D-906; AP-930).** `preset` is stored per view under `vaults[<path>].graph.full` (G2: `.panel`) and survives a relaunch: relaunched with `preset: "Bez štítků"` and its filters, the full view shows `Preset: Bez štítků` without `· modified`. A missing `preset` reads as Default; a name not in the list (deleted or renamed by another program) shows `Default` (with `· modified` if the filters differ) and is not rewritten until the user applies, saves, reverts or changes a filter. The name matches case-insensitively after NFC (`bez štítků` stored → `Bez štítků`). Another vault in the same app has its own `preset`. *(L5; L6 for the relaunch)* Test: `fr_grp_02_ac22_preset_remembered_per_view_and_vault`
- **AC-23** **Changes from outside are shown, never applied to the filters (NFR-REL-02; AP-929).** With `valid` and `Bez štítků` current: another program replacing `.tegg/graph.yml` so that `Bez štítků` hides `[page]` updates the menu within 2 s, leaves the view's filters as they were (8 nodes) and shows `· modified`; `Revert` then applies `[page]`. Another program adding a preset lists it within 2 s; deleting the file outright leaves `Default` only, the view's filters unchanged, and creates nothing. No `graph_neighbourhood` call follows a change to `graph.yml` alone. *(L5; L6 once with the helper process)* Test: `fr_grp_02_ac23_external_changes_reload_the_list_only`
- **AC-24** **Narrow windows (D-988).** At 800 × 500 the preset control is the first item of the `Filters` popover; the preset menu, the Save dialog and the delete confirm open above the popover; Esc closes them one at a time (dialog, then popover) and returns the focus to the control that opened each. *(L5)* Test: `fr_grp_02_ac24_presets_in_the_filters_popover`
- **AC-25** [manual] **Design review.** The owner compares the preset control (Default, a preset, modified, the menu, Save, rename, delete), the keyboard focus ring, the hover ring and the List view with the boards `Graph` B9 and `GraphDetails` B, C, D in light and dark, and records each deviation as an issue or accepts it. *(manual)*

### FR-SYN-03 / NFR-REL-02 External changes to `graph.yml` (adds to data-safety AC-1…AC-9 and editor.md AC-12…AC-21)

- **AC-22** **Never overwrite a version Tegg didn't read (T1; D-175; AP-924).** Every write passes the version of the last `graph_presets_get` as base. With `valid` read and then changed on disk without `vault:changed` (L4: other bytes on disk; L5: the fake core), each of `save`, `update`, `rename` and `delete` is refused with `Conflict`, nothing is written (the disk bytes stay), the menu reloads from disk, and `Presets changed outside Tegg. Your change wasn't saved.` appears; the Save dialog stays open with the typed name, so a second `Save` writes on top of the new version (both the other program's and the new preset are in the file). A disk change to the same bytes (only the mtime) is not a conflict (D-175). A base given while the file is gone → `Gone`, shown the same way; nothing is created. *(L4; L5)* Test: `fr_syn_03_ac22_graph_yml_writes_check_the_base`
- **AC-23** **Another device through sync (T1; AP-925).** With `valid` open in the full view: the helper process replacing `.tegg/graph.yml` atomically with a version that adds `Z jiného Macu` (as a sync client does) shows it in the menu within 2 s; a `save` of `Moje` then produces a file with all four earlier presets and `Moje` last. The sync conflict copies `.tegg/graph (conflicted copy 2026-10-28).yml` and `.tegg/graph 2.yml` are never listed, read for presets, written, renamed or deleted (bytes, mtime and inode unchanged after a tour of FR-GRP-02 AC-12…AC-16). *(L6; L4)* Test: `fr_syn_03_ac23_synced_changes_and_conflict_copies`
- **AC-24** **The file appears while the first preset is being saved (T1).** With no `graph.yml` read (base none) and a `graph.yml` created by another program before `Save`, the save is refused with `Conflict` (no file is replaced: `RENAME_EXCL` semantics, ms3-shell §13), the other program's file stays byte for byte, and the menu shows its presets. *(L4; L5)* Test: `fr_syn_03_ac24_first_save_never_replaces_a_new_file`

### FR-SYN-02 Atomic writes of `graph.yml` (adds to data-safety AC-1…AC-5, editor.md AC-6, AC-7)

- **AC-8** **Atomic, in `.tegg/` (T1).** Every `graph.yml` write goes through the vault's one write function: a `.graph.yml.<…>.tegg-tmp` file in `.tegg/`, flushed, renamed over the target (a new inode each time). The data-safety AC-3 harness, killing the process at random points during 200 alternating `update`s of `Bez štítků`, leaves `graph.yml` equal to the complete old or the complete new bytes every time; a leftover temp file is never listed as presets. *(L4)* Test: `fr_syn_02_ac8_graph_yml_atomic_writes`

### FR-SYN-06 Minimal writes of `graph.yml` (slice G3; adds to AC-38 above and AC-39 in graph-panel.md)

- **AC-40** **Only the user's preset actions write, once each, only that file (T1).** In the built app with `valid`, a tour of FR-SYN-06 AC-38's G1 steps plus: applying every preset and Default, `Revert`, switching `Graph` / `List` and back, every key of R120, hover and Off modes, opening and cancelling the Save dialog, the rename field and the delete confirm, and a relaunch leaves every vault file (`graph.yml` included) byte-, mtime- and inode-identical and creates nothing. Then `Save as`, `Update`, `Rename` and `Delete` each write exactly one file, `.tegg/graph.yml`, exactly once, and change only R118's lines; an `Update` with unchanged sets and a rename to the same name write nothing. *(L6; L5 counts `graph_presets_apply` calls and fake vault writes)* Test: `fr_syn_06_ac40_only_preset_actions_write_graph_yml`

### FR-FMT-07 Round-trip of `graph.yml` (adds to AC-1…AC-26)

- **AC-27** **Comments, unknown keys, order and style survive (T1; AP-921).** Starting from `unknown-keys`, `rename` `Bez štítků` → `Bez tagů`, `update` of `Lidé: schůzky`, `delete` of `Lidé: schůzky` and `save` of `Jen vztahy` each give exactly the matching `expected/unknown-keys-after-*.yml`. The CRLF copies keep CRLF on every line, new lines included; the copy without a final newline keeps it missing. Property test: for random `graph.yml` files (comments anywhere, unknown keys at both levels, flow and block lists, single- and double-quoted and plain names, CRLF, NFD names, no final newline) and a random operation, the result parses to the expected preset list, and every line outside the operated item (and outside the `presets: []` line when emptied) is byte-identical; reading and writing nothing changes no byte. *(L4; L2)* Test: `fr_fmt_07_ac27_graph_yml_minimal_patches`

### FR-FMT-12 NFC preset names (adds to AC-1…AC-6)

- **AC-7** **Names compare and are written as NFC (T2).** With the NFD runtime copy of `valid`: the menu shows `Bez štítků`, `Jen vztahy`, `Lidé a schůzky` in NFC; applying `Bez štítků` stores `preset` in NFC; saving `Bez štítků` typed in NFC (or in NFD, injected) is refused as taken; renaming the NFD `Lidé a schůzky` to `Lidé a porady` writes that line in NFC and leaves the other NFD names' bytes as they were. Matching never depends on the region (`cs`, `en-US`). *(L4; L5)* Test: `fr_fmt_12_ac7_preset_names_are_nfc`

### NFR-POR-01 Obsidian and other tools (adds to AC-1, AC-2)

- **AC-3** **`graph.yml` is plain YAML in a dot folder.** Every `graph.yml` written in the G3 suite parses with a standard YAML 1.2 parser (the `yaml` npm package) to the same presets Tegg lists; the file sits in `.tegg/`, which Obsidian doesn't index, and no G3 action writes outside `.tegg/graph.yml` (no note, no `.obsidian/` file). *(L4)* Test: `nfr_por_01_ac3_graph_yml_is_standard_yaml`

### FR-STO-06 Presets live in the vault (AR-01, AR-03)

- **AC-1** **Portable, and never only in the index (T2).** With `valid`, a copy of the vault folder opened in a second, empty Application Support lists the same three presets. Deleting the index directory and reopening lists the same presets and applies the same filters; the index database contains no preset name (a byte search of the SQLite files for `Jen vztahy` finds nothing). The parser and patcher live in a platform-neutral core module (no Tauri or desktop dependency; architecture-rules AR-03 check). *(L4; L0)* Test: `fr_sto_06_ac1_presets_are_a_vault_file_only`

### FR-LNK-12 The Object preview setting in the graph (adds to previews.md AC-1…AC-7)

- **AC-8** **Click mode stays as in G1 (R120).** With *Click to preview*, the graph behaves as FR-GRP-03 AC-1…AC-5, the hint reads `Click to preview · double-click to open`, and resting the pointer on a node for 2 s shows no ring and no preview (the hover highlight only). *(L5)* Test: `fr_lnk_12_ac8_graph_click_mode`
- **AC-9** **Hover: the ring, then the same preview (D-917, D-923; AP-942).** With *Hover to preview* and the delay 400 ms, resting the pointer on Rozpočet shows `[data-hover-ring]` around it at once, with one running animation of 400 ms (`getAnimations()`), and the preview column shows Rozpočet's preview (FR-GRP-06 AC-1's content, `data-preview-path="Projekty/Rozpočet 2027.md"`) 400 ms (± 50 ms, injected clock) after the pointer stopped, not before; no `embed_load` is sent before then. No node gets `data-selected`, the focus doesn't move, and the hint reads `Hover to preview · click to open`. Leaving Rozpočet before 400 ms removes the ring and shows nothing. With the delay 800 ms the preview comes at 800 ms. *(L5)* Test: `fr_lnk_12_ac9_graph_hover_ring_then_preview`
- **AC-10** **Hover: staying, replacing, hiding (D-942; AP-941).** With Rozpočet's hover preview shown: moving across the canvas to the column and into the preview keeps it; resting on Jana (depth 2) for the delay replaces it with Jana's; leaving the canvas and the column hides it 300 ms (± 50 ms) later, unless the pointer returns within that time; Esc, a click on empty canvas, a key press with the focus in the graph, a wheel or a pan hide it at once; the column then shows `Hover over a node to preview it` / `Its neighbours are highlighted; click opens the object.`. A click inside the hover preview's body makes it a clicked preview (the focus moves in) that stays until Esc. *(L5)* Test: `fr_lnk_12_ac10_graph_hover_stays_replaces_and_hides` *(changed by D-1165: a click inside the hover preview's body opens `note/Projekty/Rozpočet 2027.md` (one `nav_opened`), FR-GRP-06 AC-11)*
- **AC-11** **Hover: click opens.** In hover mode a click on Rozpočet opens `note/Projekty/Rozpočet 2027.md` with one `nav_opened` call and no preview; a click on `#nápad` opens `tag/nápad` and writes nothing; ⌘-click opens in place (D-925); ⏎ on the focused node opens; ⌥Space previews in the column. *(L5)* Test: `fr_lnk_12_ac11_graph_hover_click_opens`
- **AC-12** **Off (FR-LNK-12; AP-943).** With *Off: click opens*: a click opens (as AC-11); resting the pointer shows the hover highlight only (no ring, no preview, no `embed_load`); the hint reads `Click to open`; the column shows `Previews are off` / `Press ⌥Space on a focused node to preview it.`; ⌥Space on the focused node previews it in the column (D-928) and Esc closes it. *(L5)* Test: `fr_lnk_12_ac12_graph_off_click_opens`
- **AC-13** **A mode change applies at once.** Changing the mode with the palette (`Object preview: Hover to preview`) while the graph is shown changes the hint and the next pointer input without a reload; a shown preview closes; the delay setting change (Settings › Previews, 200 ms) applies to the next hover. *(L5)* Test: `fr_lnk_12_ac13_graph_follows_mode_changes`

### FR-UX-03 The graph by keyboard (adds to app-shell.md; AC-20 in part one, AC-21 in graph-panel.md)

- **AC-22** **Tab lands on the centre; one tab stop (D-916; AP-935).** On Plán's graph, Tab from the last control of the filter column focuses Plán's node; exactly one `[data-graph-node]` has `tabindex="0"` at any time (the others `-1`). After moving with the arrows to Rozpočet, Tab leaves the canvas to `Zoom in`; ⇧Tab back into the canvas lands on Plán again. When the focused node disappears in a redraw (filter or live update), the tab stop and, if it had the focus, the focus move to the centre. *(L5)* Test: `fr_ux_03_ac22_tab_lands_on_the_centre`
- **AC-23** **Arrows move to the nearest node in that direction (AP-934; T2).** The pure rule returns the R120 reference results (→ B, ↑ F, ↓ D, ← E, from B → none) (L1); on Plán's graph at depth 1, each arrow from Plán focuses exactly the node the rule picks from the drawn positions (the test computes it from the DOM's node centres), the focus ring is on it, and an arrow with no candidate leaves the focus and the route unchanged; the newly focused node lies fully inside the canvas with a 24 px margin after the move (zoomed to 400 %, moving off-screen pans). Moving the focus never selects, previews or writes. *(L1; L5; L2: for random positions every move ends on a candidate with the lowest score, and is deterministic)* Test: `fr_ux_03_ac23_arrow_keys_follow_the_direction_rule`
- **AC-24** **⏎, ⌘⏎, ⌘⇧⏎, ⌥Space (R120; D-929; AP-933).** With the focus on Rozpočet: in click mode ⏎ selects and previews it (as a click, `data-selected`, the column shows it) and the focus stays on the node; ⌘⏎ opens `note/Projekty/Rozpočet 2027.md` (one `nav_opened`); ⌘⇧⏎ does the same, in the current view, and creates no window or tab; ⌥Space previews in every mode. In hover and Off modes ⏎ opens. On `#nápad`, ⏎ in click mode previews and ⌘⏎ opens `tag/nápad`, writing nothing. *(L5)* Test: `fr_ux_03_ac24_return_keys_on_a_focused_node`
- **AC-25** **`C` and zoom keys (D-914, D-985).** With the focus on Rozpočet, `C` changes the route to `graph/Projekty/Rozpočet 2027.md` with a new history entry (Back returns to Plán's graph), nothing is selected, and the focus is on Rozpočet's node (now the centre, `tabindex="0"`); `C` on the centre, and on `#nápad`, does nothing (no history entry). From 100 %: `+` gives 125 %, `=` and keypad `+` the same; `−` (`-`, keypad `−`) 80 %; `0` (keypad `0`) fits as `Fit to screen`; the limits 25 % and 400 % hold. *(L5)* Test: `fr_ux_03_ac25_c_centres_and_zoom_keys`
- **AC-26** **Esc: the preview, then out of the graph (AP-936).** With Rozpočet selected and focused, Esc clears the selection (no `data-selected`, the column's empty state) and the focus stays on Rozpočet; a second Esc moves the focus to the `h1` `Local graph of Plán čtvrtletí · 10 objects`; the route stays. With the focus inside the preview column (on `Open`), Esc clears the selection and returns the focus to Rozpočet's node. In hover mode Esc with a hover preview shown hides it first. *(L5)* Test: `fr_ux_03_ac26_escape_closes_then_leaves`
- **AC-27** **Single keys only in the graph (D-916).** With the focus on a depth button, a type checkbox, the preset button, `Zoom in`, a button of the preview column, or in the Save dialog's `Name` field: `C`, `+`, `−`, `0` and the arrows do what that control does (typing `C+0` in `Name` gives the text `C+0`) and never centre, zoom or move between nodes. ⌘C, ⌘0 and ⌥← with the focus on a node are not taken by the graph. On a note route the keys do nothing graph-related. *(L5)* Test: `fr_ux_03_ac27_single_keys_only_with_focus_in_the_graph`
- **AC-28** **Palette commands (R123; D-918).** The registry gains R123's commands with their titles, section and ids, listed on `graph/<path>` and while the panel shows the Graph tab (R127, graph-panel-g3.md); `Graph: Show as list` is listed only in Graph and `Graph: Show as graph` only in List; the `aria-disabled` cases of R123 show their reason and don't run. `Graph: Apply preset…` opens the preset menu with the focus on the checked item; ⏎ on `Jen vztahy` applies it as FR-GRP-02 AC-12 and the focus returns where it was before the palette (D-139). FR-UX-03 AC-7 (no shortcut conflicts) still passes; FR-UX-03 AC-8 (every control is a command or reachable by keyboard) passes for R119's and R122's controls. *(L1 for the registry; L5)* Test: `fr_ux_03_ac28_graph_preset_and_view_commands`
- **AC-29** **Presets by keyboard.** Without the pointer: Tab to `Preset: Default`, ⏎ opens the menu, ↓ to `Save as new preset…`, ⏎, type `Bez štítků`, ⏎ saves; ⏎ on the button, ↓ to `Rename “Bez štítků”…`, ⏎, type, ⏎; then `Delete “…”…`, ⏎, Tab to `Delete`, ⏎. The focus after each closes returns to the preset button. *(L5)* Test: `fr_ux_03_ac29_presets_without_the_pointer`
- **AC-30** **The List by keyboard (R122; AP-939).** In List from Plán at depth 2, Tab lands on the `Plán čtvrtletí` row; ↓ moves to `Rozpočet 2027`, → to `Jana Nováková`, ← back to `Rozpočet 2027`, ← collapses it (`aria-expanded="false"`, its 3 children hidden), → expands it; End goes to `Zaplatit fakturu`, Home to `Plán čtvrtletí`; ⏎, ⌘⏎, ⌥Space, `C` and Esc act as on nodes (R120). *(L5)* Test: `fr_ux_03_ac30_list_tree_keyboard`

### FR-UX-08 Accessibility of the graph

- **AC-1** **What a node says (R121; D-916; T2).** On Plán's graph at depth 1, each node's accessible description is exactly: Plán `9 connections. Centre of the graph. 1 of 10.`; Rozpočet `6 connections. Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí. 2 of 10.`; `#účty` `3 connections. Tag of Plán čtvrtletí. 5 of 10.`; Úkol `1 connection. Embedded in Plán čtvrtletí · Links to Plán čtvrtletí by relation Source. 10 of 10.` (the `one` plural form). At depth 2, Jana: `3 connections. Linked from Rozpočet 2027 by relation Vlastník. 11 of 19.`. The names stay `<title>, <Type>` (G1). The positions follow R121 at depths 1 and 2 and after a filter change (with Tags hidden at depth 1, Den is `5 of 8`). *(L1 for the texts; L5 computed accessible descriptions)* Test: `fr_ux_08_ac1_node_descriptions_and_positions`
- **AC-2** **The canvas tells about the List.** The canvas group's description is `Use the arrow keys to move between nodes. Switch the view to List to read the same objects as a list.`; the R110 states keep G1's names. *(L5)* Test: `fr_ux_08_ac2_canvas_description`
- **AC-3** **A visible focus ring (D-129).** The focused node has a 2.5 px ring in `--focus` with a 3 px gap (board `GraphDetails` C), drawn also when the node is selected (both rings) or hovered; its contrast against `--canvas` and against each type fill is ≥ 3:1 in light and dark (token check, WCAG 1.4.11). Pointer clicks don't show it (`:focus-visible`). *(L1 tokens; L5)* Test: `fr_ux_08_ac3_node_focus_ring`
- **AC-4** **Reduce motion (D-913).** With `prefers-reduced-motion: reduce`, the hover ring is drawn full with no running animation, and panning to a focused node (FR-UX-03 AC-23) is instant; without it the pan takes ≤ 150 ms. *(L5)* Test: `fr_ux_08_ac4_reduce_motion_for_ring_and_pan`
- **AC-5** **The `Graph` / `List` switch, remembered per view (D-906, D-916; AP-940).** The toolbar has the `group` `View` with `Graph` (`aria-pressed="true"`) and `List` between the depth group and `Recenter`. `List` (or `Graph: Show as list`) replaces the canvas with the `tree` `Local graph as a list`, hides the zoom buttons and the hint, and sends one `ui_state_set` with `view: "list"` under `graph.full` (not `graph.panel`); the next graph opened, and a relaunch, start in List. A missing or unknown `view` reads as Graph and isn't rewritten. Rozpočet selected in Graph stays selected and previewed in List (its row `aria-selected="true"`), and back. No vault write. *(L5; L6 for the relaunch)* Test: `fr_ux_08_ac5_graph_list_switch_remembered`
- **AC-6** **The tree is the same neighbourhood (R122; AP-938; T2).** From Plán at depth 2 the tree is exactly R122's 19 rows: levels, order, parents, and the row texts given there (Rozpočet's and Jana's in full; every other row's phrase is its D-982 phrase to its parent, and its count its degree). The set of rows equals the canvas's node set at every depth 1–3 for Plán, `#účty`, Den and Osamělá, with every G1 filter scenario of the fixture README and with each preset of `valid`; on Rozcestník at depth 2 it shows the same 150 rows and the same banner, and `Show all` shows 161. *(L1 for `listTree`; L5; L2: every drawn node is one row, under a neighbour one step closer)* Test: `fr_ux_08_ac6_list_tree_matches_the_canvas`
- **AC-7** **List states and live updates.** The R110 states show the same texts in List as in Graph (No links on Osamělá: one row and `No links yet`; all hidden; loading after 300 ms; centre deleted). Another program adding `Viz [[Plán čtvrtletí]].` to Osamělá adds the row `Osamělá` under `Plán čtvrtletí` within 2 s without moving the focus off the focused row. *(L5)* Test: `fr_ux_08_ac7_list_states_and_live_updates`
- **AC-8** **List rows take the node inputs (R120, R122; AP-939).** In click mode a click on the `Rozpočet 2027` row previews it, a double-click opens it; in hover mode resting on the row for the delay previews it (no ring) and a click opens; in Off a click opens. *(L5)* Test: `fr_ux_08_ac8_list_rows_follow_the_preview_mode`
- **AC-9** [manual] **VoiceOver session.** With VoiceOver on in the built app, the owner tabs into Plán's graph, moves with the arrows, previews, opens, switches to List and back, and saves, renames and deletes a preset; each node is read as R121 says, the List is announced as a tree with levels, and every preset control and dialog is announced by name. Recorded in `qa/manual/`. *(manual)*

### FR-UX-05 Themes (adds to AC-15 above and AC-16 in graph-panel.md)

- **AC-17** **G3's parts in both themes.** The preset control in each state (Default, a preset, modified, unreadable), the open menu, the Save dialog with a message, the rename field, the delete confirm, the alert, the focus ring, the hover ring at 50 % and full, and the List view of Plán at depth 2, in light and dark: axe `color-contrast` zero violations; FR-UX-05 AC-5 (no colour leaks); `· modified` uses `--type-orange`, the ring `--hl`, the focus ring `--focus`, `Delete` `--danger` (boards `GraphDetails`, `GraphDetailsDark` B, C, D). *(L5)* Test: `fr_ux_05_ac17_presets_list_and_rings_in_both_themes`

### NFR-OTH-02 Strings (adds to AC-12 above and AC-13 in graph-panel.md)

- **AC-14** **Catalog only.** The catalog has exactly the R124 keys added by G3 with the texts given; `graph.connectionsCount` and the descriptions use `Intl.PluralRules` (the Czech test catalog shows them for 1, 3 and 5); with the pseudo-locale every visible text and accessible name or description of R119, R121, R122, R123 is inside `⟦ ⟧` except titles, type names, tag names, relation names and preset names (user content); no message concatenates a number with a word (D-133). *(L1; L5)* Test: `nfr_oth_02_ac14_g3_strings_in_the_catalog`

---

## Trace (G3): requirement → criteria

| Requirement | Criteria | Decisions |
| --- | --- | --- |
| FR-GRP-02 (presets) | AC-11…AC-25 (15, one manual) | D-906, D-907, D-977, D-988; AP-920…AP-931, AP-945 |
| FR-SYN-03 / NFR-REL-02 | AC-22…AC-24 (3) | D-175, D-84; AP-924, AP-925 |
| FR-SYN-02 | AC-8 (1) | D-906 |
| FR-SYN-06 | AC-40 (1) | D-906 |
| FR-FMT-07 | AC-27 (1) | D-230, D-235; AP-921 |
| FR-FMT-12 | AC-7 (1) | — |
| NFR-POR-01 | AC-3 (1) | D-05 |
| FR-STO-06, AR-01, AR-03 | FR-STO-06 AC-1 (1) | D-906 |
| FR-LNK-12 (graph) | AC-8…AC-13 (6) | D-917, D-923, D-925, D-928, D-942; AP-941…AP-943 |
| FR-UX-03 | AC-22…AC-30 (9) | D-139, D-916, D-918, D-929, D-970; AP-932…AP-936, AP-939 |
| FR-UX-08 | AC-1…AC-9 (9, one manual) | D-129, D-913, D-916; AP-937…AP-940 |
| FR-UX-05 | AC-17 (1) | — |
| NFR-OTH-02 | AC-14 (1) | D-133 |
| AR-07 | FR-GRP-02 AC-21 | D-235 |

**50 criteria** (48 automated, 2 manual). T1: FR-GRP-02 AC-14…AC-21, FR-SYN-03 AC-22…AC-24, FR-SYN-02 AC-8, FR-SYN-06 AC-40, FR-FMT-07 AC-27. Numbering follows G2's (graph-panel.md): FR-GRP-02 AC-7…AC-10, FR-SYN-06 AC-39, FR-UX-03 AC-21, FR-UX-05 AC-16 and NFR-OTH-02 AC-13 are G2's.

**App-shell and part-one changes in the commit that builds G3** (they need the `AC-Test-Change` approval of AP-944): R4 adds R123's commands; FR-UX-03 AC-20's sentence "`Graph: Apply preset…` and `Graph: Show as list` / `Show as graph` are not in the registry in G1" (test `fr_ux_03_ac20_graph_commands_and_shortcut`, `app/test/graph_catalog.ac.test.ts`) keeps only `Show local graph` (G2); FR-GRP-03 AC-4 (`fr_grp_03_ac4_g1_uses_click_mode_and_hover_highlights_*`, `app/webkit/graph.ac.test.ts`) keeps its hover-highlight part and its click-mode steps for *Click to preview* only, the hover and Off steps moving to FR-LNK-12 AC-11, AC-12; R109's row "No preset select (G3)" and D-989's "no `Graph` / `List` switch" become R119 and R122; NFR-OTH-02 AC-12's "exactly the R112 keys" reads "the R112 keys" if its test compares the whole catalog.

---

## Seams: what G3 leaves for G2

G3 builds each piece against the full view; G2 mounts or calls it in the panel. The shared list and the per-view rules are already in R119.

| Seam | G3 builds | G2 hooks up |
| --- | --- | --- |
| Preset list | `graph_presets_get` / `graph_presets_apply` (contract §16.2), one list for both views; `vault:changed` of `.tegg/graph.yml` reloads it | the panel's depth and filters popover (`GraphPanel` B) mounts `PresetControl` with `view="panel"` above its type list; the same menu, dialogs and alerts — **done** in "G3 in the panel" (graph-panel-g3.md) |
| View state | `view` and `preset` in `GraphViewStateDto` (§16.4), written for `graph.full` | the same keys under `graph.panel`; a Tegg rename and delete already update or clear `preset` in both (FR-GRP-02 AC-15, AC-16); the panel → full view hand-over passes depth only (D-905), not the preset or the view — **done** in "G3 in the panel" (graph-panel-g3.md) |
| `· modified` | `presets.isModified(view, preset)` per view | the panel shows its own `· modified`; `Update` from the panel makes the full view modified, not refiltered (AP-931) — **done** in "G3 in the panel" (graph-panel-g3.md) |
| List | `GraphList.tsx` and `graphModel.listTree(result)` | the panel toolbar's `Graph` / `List` switch (board B8) and the tree in the panel (cap 60, D-912) — **done** in "G3 in the panel" (graph-panel-g3.md) |
| Keyboard | `graph/keyboard.ts` (the arrow rule, R120's key table) and roving focus in `GraphCanvas.tsx` | the same on the panel canvas; what the second Esc does in the panel (proposal: the focus goes to the panel's `Graph` tab; G2 decides with the owner) — **done** in "G3 in the panel" (graph-panel-g3.md) |
| VoiceOver | `graphModel.nodeDescription(...)`, the canvas description | unchanged in the panel — **done** in "G3 in the panel" (graph-panel-g3.md) |
| Hover | `graph/hover.ts`: the ring and the delay for nodes; the column rule of AP-941 | the panel's preview popover (`host.placement = 'popover'`) with slice P's standard 300 ms grace (D-917, D-942), not the column rule — **done** in "G3 in the panel" (graph-panel-g3.md) |
| Commands | R123 on `graph/<path>` | the same ids listed while the panel shows the Graph tab, acting on the panel view (the full view has no panel, D-988, so the two never compete) — **done** in "G3 in the panel" (graph-panel-g3.md) |

---

## Decided points (G3): AP-920…AP-945 → D-1080…D-1105

Raised while writing these criteria. **Decided 2026-10-30: all accepted as proposed**, AP-920 → D-1080 … AP-945 → D-1105 (AP-n → D-(n+160)). Each criterion that depends on a point cites it.

| AP | Point | Proposal | Alternative |
| --- | --- | --- | --- |
| AP-920 | **The `graph.yml` format.** D-906 and D-907 name the file and what a preset holds, not its keys, version or identity. | R118: a header comment, `version: 1` (AR-07, as type files; missing = 1), `presets:` a list of `{ name, hidden-types, hidden-kinds }` with kebab-case keys as other vault YAML; a preset is identified by its name (no id), so the file stays readable by hand. Affects R118, FR-GRP-02 AC-11…AC-21 | A mapping keyed by name (`presets: { Bez štítků: { hidden-types: … } }`; easy to read, but a rename moves the key and YAML maps can't hold two case variants); or stable ids per preset |
| AP-921 | **How Tegg writes the file.** FR-FMT-07 and the type-file rule (types.md AR-07 AC-5) keep comments and unknown keys; the BRD says nothing for `graph.yml`. | Minimal line patches (R118 write rules): only the operated item's lines change; changed lists become one-line flow lists (a block list is replaced, a trailing comment on its line kept); types in D-977 order then unknown keys in their old order; kinds `link, relation, embed, tag`; line endings and the final newline as the file had them; the `vault.yml` quoting rule (D-230). Affects R118, FR-FMT-07 AC-27, FR-SYN-06 AC-40 | Re-serialize the whole file canonically on every write (simpler; drops comments and formatting) |
| AP-922 | **Unreadable files and bad entries.** D-907: an unreadable file gives only `Default` and is never rewritten "without a user change"; it doesn't say whether a user's `Save as` may then replace it, or what to do with single bad entries. | While the file is unreadable, every editing action is disabled with `Fix .tegg/graph.yml to save presets.`, so Tegg never replaces it; in a readable file, bad entries (no or blank or non-string name, `Default`, a case or NFC duplicate, a non-list `hidden-*`) are skipped and kept byte for byte; the first of duplicates wins. Affects R118, R119, FR-GRP-02 AC-19, AC-20 | Allow `Save as` on an unreadable file after a confirm that renames it to `.tegg/graph.yml.broken` first; or list bad entries greyed out with their problem |
| AP-923 | **A newer `version`.** Type files with a newer version are read-only (D-235); `graph.yml` has no rule. | Same as type files: presets are listed and can be applied; save, update, rename, delete are disabled with `Made by a newer version of Tegg. Read-only.`; the core refuses writes (`NewerVersion`). `0`, a string or a fraction makes the file unreadable (types.md AR-07 AC-4). Affects FR-GRP-02 AC-21 | Show only Default (treat as unreadable) |
| AP-924 | **What the user sees when a write meets an external change.** NFR-REL-02 forbids overwriting; the vault settings (D-235, `settings.vault.changedOutside`) refuse and reload. | Same pattern: the core refuses with `Conflict`, nothing is written, the menu reloads from disk, the alert `Presets changed outside Tegg. Your change wasn't saved.`; the Save dialog stays open with the typed name so a second `Save` succeeds on the new version; the view's filters never change. Affects R119, FR-SYN-03 AC-22, AC-24 | Re-apply the user's one operation on top of the new file automatically (a small merge: append, update, rename or delete by name), refusing only when the target preset is gone or the name is now taken |
| AP-925 | **Sync conflict copies of `graph.yml`.** Two Macs saving presets offline can leave `graph 2.yml` or `graph (conflicted copy).yml`; the Conflicts view (D-177) covers notes only. | Read only `.tegg/graph.yml`; never read, write, rename or delete a copy, and say nothing in G3 (the owner merges by hand, as for type files). Affects R118, FR-SYN-03 AC-23 | A notice in the preset menu `Another copy of the presets file exists.` with `Show in Finder`; or merge the copy's presets in |
| AP-926 | **Deleting the last preset, and creating the file.** D-906 writes "only when a preset is saved, updated, renamed or deleted"; it doesn't say whether an empty list deletes the file. | Never delete the file: the last delete leaves `presets: []` (comments and unknown keys stay); no file is created until the first `Save as`. Affects R118, FR-GRP-02 AC-14, AC-16 | Delete `graph.yml` when the list becomes empty and the file holds nothing else Tegg didn't write |
| AP-927 | **The preset control.** The full-view board (B9) draws a native `select`; `GraphDetails` D draws a menu with save, update, rename and delete, an inline rename field and dialogs. A `select` can't hold actions. | R119: a menu button `Preset: <name>` opening the `menu` `Presets` (radio items, separator, actions) as `GraphDetails` D1; `Update` and `Revert` beside it when modified (B9); rename in place (⏎ saves, Esc or blur cancels without a write); a non-modal `Save preset` dialog; an `alertdialog` for delete. Affects R119, FR-GRP-02 AC-11, AC-15, FR-UX-03 AC-29 | A native `select` for choosing plus a `More` button with the actions; or rename in a dialog like Save |
| AP-928 | **Name validation and messages.** D-907: unique (case-insensitive, NFC) and not empty; no length, character or message rules. | Trim, NFC; reject empty (`Enter a name.`), taken incl. `Default` (`A preset named “<existing>” already exists.`, naming the existing spelling), longer than 100 characters (`Use at most 100 characters.`), control characters (`Names can't contain control characters.`); any other character is allowed and quoted in YAML when needed. A case-only rename of the same preset is allowed. Affects R119, FR-GRP-02 AC-14, AC-15, FR-FMT-12 AC-7 | No length limit; names limited to the file-name rules of D-52 |
| AP-929 | **What `· modified` means.** Board D2: "any change after picking a preset marks it modified"; not defined for Default, for depth or size, for unknown keys, or when the preset itself changes on disk. | Compare this view's hidden type and kind keys with the preset's as NFC sets (unknown keys included); depth, size, `Show all` and the view don't count; Default can be `· modified` (with `Revert` only, no `Update`); a preset changed outside Tegg never refilters the view, it only makes it `· modified` (`Revert` applies the new content). Affects R119, FR-GRP-02 AC-13, AC-23 | Default is never modified (the label shows `Custom` instead); or an outside change re-applies the preset at once |
| AP-930 | **Which preset a view shows after rename or delete.** The board's delete text says "other graphs using it fall back to Default"; it doesn't say whether their filters change, or what happens on an outside rename. | The view's preset is stored by name; a Tegg rename updates every view's stored name; a Tegg delete clears it in every view, and every view keeps its filters (showing `Default · modified` when they differ); a name no longer in the file (outside rename or delete) reads as Default and is left stored until the user changes something. Affects R119, FR-GRP-02 AC-15, AC-16, AC-22 | Views using a deleted preset reset their filters to Default (all visible) |
| AP-931 | **`Update` and the other view.** One list for both views (D-907) and "picking one sets that view's filters only" (board); not covered: the other view showing the preset just updated. | It keeps its filters and becomes `· modified` (no redraw behind the user's back). Affects R119, Seams | `Update` refilters every view showing that preset |
| AP-932 | **The palette commands for presets.** D-918 names `Graph: Apply preset…` and `Graph: Show as list` / `Show as graph` only; saving, updating, reverting, renaming and deleting have no command, but FR-UX-03 wants every action in the palette. | R123: `Apply preset…` opens the preset menu (no second palette stage); add `Save as new preset…`, `Update preset`, `Revert preset`, `Rename preset…`, `Delete preset…`, each listed disabled with its reason when it can't run; `Show as list` / `Show as graph` listed only when they change something. Affects R123, FR-UX-03 AC-28 | One palette command per preset (`Graph: Apply preset “Bez štítků”`), like `Go to <type>`; no edit commands |
| AP-933 | **⌘⇧⏎ "in a new tab" before tabs.** D-916 maps ⌘⇧⏎ to a new tab; tabs aren't built (D-970), and the hover board's hint mentions ⌘-click in a new tab. | As D-925 and D-970: ⌘⇧⏎ opens in the current view like ⌘⏎ until tabs; hints don't mention tabs; the tabs slice changes both with its own AC-test change. Affects R120, FR-UX-03 AC-24 | ⌘⇧⏎ does nothing until tabs |
| AP-934 | **"Nearest node in that direction".** D-916 gives no rule; positions are seeded, so a rule makes the keys predictable and testable. | R120: candidates in the 90° cone of the arrow (|cross| ≤ primary, strictly ahead), lowest `primary + 2·|cross|`, ties by distance then sort key; none → the focus stays (no wrap); pan the focused node into view (24 px), zoom unchanged. Affects R120, FR-UX-03 AC-23 | Lowest straight-line distance in a ±45° cone; or arrows walk the result order (↓ next, ↑ previous) regardless of position |
| AP-935 | **The focus model.** D-916: "Tab lands on the centre node"; not said: whether Tab returns to the last focused node, whether focus highlights neighbours, where the focus is after ⏎ previews or after `C`, whether ⌥Space works on nodes. | Tab into the canvas always lands on the centre (one tab stop; the stop goes back to the centre when the focus leaves); the focused node highlights its neighbours as hover does (no selection); ⏎ in click mode selects and previews and leaves the focus on the node (so the arrows keep working; Tab reaches the column after the zoom buttons); after `C` the focus is on the new centre; ⌥Space previews on a focused node in every mode (D-928). Affects R120, FR-UX-03 AC-22…AC-26 | Roving tabindex remembers the last focused node; ⏎ moves the focus into the preview column (as D-924 does for popovers) |
| AP-936 | **What Esc "leaves the graph" means.** D-916: "Esc closes the preview, then leaves the graph". | In the full view the second Esc moves the focus out of the canvas to the page heading `h1` (D-130's focus target); the route doesn't change (Back stays ⌘[). G2 decides the panel's target. Affects R120, FR-UX-03 AC-26 | The second Esc goes Back (leaves the `graph/` route) |
| AP-937 | **VoiceOver text and position order.** D-916 lists what is read; the board reads `Q4 Budget, Project, 4 connections. Linked from … by relation Project. 2 of 9.` G1's tests fix the names as `<title>, <Type>`. | Keep the name; put `<n> connections. <D-982 phrase>. <i> of <N>.` in the description (`Centre of the graph` for the centre); `<i>` follows the result's node order (depth, degree, sort key), so the centre is 1 and the most connected come first. Affects R121, FR-UX-08 AC-1 | Everything in the name (changes G1's tests); positions in spatial order (clockwise from the top) |
| AP-938 | **The List tree.** D-916: "the same neighbourhood as an indented tree"; the board shows `+ 5 more · show` and short phrases (`relation Project · 4 links`). Not said: under which parent a node with several appears, child order, what a row shows, whether the cap and states apply, collapsing. | Each node once, under its first neighbour one step closer by sort key (the D-982 line-2 rule), children in the result order; rows show the title, the D-982 phrase to the parent and `<n> connections` (same strings as the preview); exactly the canvas's node set with its cap, banner and states; no `+ n more`; fully expanded, collapsible with ←/→, not remembered. Affects R122, FR-UX-08 AC-6, AC-7 | Children sorted by title (region collator, D-122); a node listed under every neighbour one step closer (repeated rows); the board's short phrases (new strings) |
| AP-939 | **Input on List rows.** D-929 makes ⏎ on a list row open in every mode; the List is the graph's text alternative, beside the preview column. | Rows take the node rules of R120 (click and ⏎ by mode, ⌥Space, `C`, Esc), so the List does exactly what the canvas does; the tree keys of WAI-ARIA (↑ ↓ ← → Home End); no hover ring on rows. Affects R122, FR-UX-03 AC-30, FR-UX-08 AC-8 | D-929's row rule: ⏎ opens in every mode, a click previews in click mode |
| AP-940 | **The switch and what it keeps.** The full-view board draws a `group` of two pressed buttons, `GraphDetails` C a `tablist`; not said: selection across the switch, zoom and hint in List, `Size nodes by links` in List. | A `group` `View` with `Graph` / `List` `aria-pressed` (as the depth group); the selection and preview stay across the switch; zoom buttons and hint hidden in List; `Size nodes by links` stays enabled (it applies to Graph). `view` stored per view, default Graph. Affects R122, FR-UX-08 AC-5 | A `tablist`; `Size nodes by links` disabled in List |
| AP-941 | **Hover with the preview in a column.** D-917's 300 ms grace assumes a popover beside the node; in the full view the column can be 600 px from the node, so the preview would hide before the pointer gets there. | In the full view a hover preview stays while the pointer is over the canvas or the column; another node's delay replaces it; it hides 300 ms after the pointer leaves both, on Esc, a click on empty canvas, a key in the graph, a wheel or a pan. The panel's popover keeps D-917 as written. Affects R120, FR-LNK-12 AC-10 | D-917 as written: hide 300 ms after leaving the node unless the pointer has reached the column |
| AP-942 | **The hover ring.** D-917 keeps "the ring fill during the hover delay" as drawn; size, colour, shape on tag pills and Reduce motion aren't defined (the board: "no ring animation" under Reduce motion). | R120: a 2.5 px `--hl` ring 5 px outside the node (a rounded rectangle 4 px outside a pill), filling clockwise from the top over the delay; under Reduce motion drawn full at once for the delay; hover never selects. Affects R120, FR-LNK-12 AC-9, FR-UX-08 AC-4 | No ring at all under Reduce motion |
| AP-943 | **Off in the graph.** FR-LNK-12 Off is "click opens"; the board's Off row: hover highlights, click opens, hint `Click to open`; the preview column has nothing to show by pointer. | As the board; the column stays with `Previews are off` / `Press ⌥Space on a focused node to preview it.` and ⌥Space previews there (D-928). The empty-column text in hover mode becomes `Hover over a node to preview it` / `Its neighbours are highlighted; click opens the object.`. Affects R119, R120, FR-LNK-12 AC-10, AC-12 | Hide the preview column in Off (a wider canvas) |
| AP-944 | **AC-test changes G3 needs.** G1's tests assert G1's interim state: `fr_ux_03_ac20_…` (no `Apply preset…` or `Show as list` in the registry), `fr_grp_03_ac4_…` (click mode in every setting, hint `Click to preview · double-click to open` in hover and Off), possibly `nfr_oth_02_ac12_…` (exactly the R112 keys). | Approve them now as listed under the trace table; each changes in G3's build commit with `AC-Test-Change: slice G3 replaces D-983 / D-989; approved-by: owner`. | Keep them; G3 can't merge until they are approved one by one |
| AP-945 | **The order of presets in the menu.** Not covered. | File order (a new preset last, a rename keeps its place), `Default` first; the user can reorder by editing the file. Affects R118, R119, FR-GRP-02 AC-11 | Sorted by name with the region's collator (D-122), so a rename can move it |

---
---

# Part three: v0.94 feedback (D-1164…D-1171)

The graph side of the owner's v0.94 feedback ([ms6-v094-graph-previews.md](../feedback/ms6-v094-graph-previews.md), F2, F4, F5), decided as D-1164…D-1171 (BRD v1.133), in the slice of D-1171 with [previews.md part three](previews.md#part-three-v094-feedback-d-1164d-1171). Here: **the hover ring fills over the new 1,000 ms default** (D-1164), **a click inside the graph's preview opens the object** (D-1165), **links inside it follow hover mode** (D-1170), **one edge style** (D-1167; board `Graph` `STY` changes with it) and **scrolling pans the graph** (D-1169), in the full view and in the panel. Horizontal scrolling never navigating anywhere is app-shell.md FR-NAV-03 AC-8…AC-10 (D-1168). Dots at scale (F6) waits for a design (D-1171).

**Status: approved, 2026-10-31.** The owner decided AP-1002…AP-1010 as D-1172…D-1180 (BRD v1.134). The AC-test changes are in previews.md part three's table (rows 16, 17, 25…28).

**Risk tiers.** The graph still writes nothing on these inputs (previews.md FR-SYN-06 AC-42). **T2**: an edge whose kinds are no longer told anywhere (they stay in words, AC-46), a wheel that zooms or scrolls the page instead of panning, a zoom that drifts away from the pointer.

**Test layers, clock and fixture** as parts one and two, with D-1164's test rule of previews.md part three (`preview.mode = click` stored unless a criterion says otherwise; "nothing stored" = no `preview` key). The full view is Plán (`Pages/Plán čtvrtletí.md`) at depth 1 on an 820 × 640 canvas at 100 %; the panel is as graph-panel.md's test clock (288 px, canvas 260 px). "On-screen centre" is the centre of a node's bounding client rect. Fixture `tests/fixtures/vaults/graph/` unchanged; no new file.

---

### FR-GRP-01 One edge style and wheel input (AC-1…AC-27 above, AC-28…AC-45 in graph-panel.md and graph-panel-g3.md)

- **AC-46** **Every edge is one 1.5 px solid `--muted` line (D-1167; T2).** In the full view of Plán at depth 2 (21 edges) every `[data-graph-edge]` has computed `stroke-width` 1.5 px (± 0.01), `stroke-dasharray` `none` (or empty), `stroke` equal to the theme's `--muted` in light and in dark, and no marker; this includes Plán–`#účty` and Rozpočet–`#účty` (tag), Plán–Shrnutí (embed and link), Plán–Rozpočet (link and relation), Rozpočet–Jana (relation), Plán–Den (a date link) and Zápis–Smlouva (an attachment embed). With `Relations` off (17 edges), with `Embeds` off, and with `Links` off, every edge still drawn is the same line; there is still exactly one `[data-graph-edge]` per pair. In the panel (Plán at depth 1, 11 edges) every edge has the same computed stroke, dash and colour (`stroke-width` 1.5 in the SVG's units). The kinds are still told in words: FR-GRP-06 AC-3's phrases, FR-UX-08 AC-1's descriptions and R122's List rows are unchanged (their tests pass as they are). Edges touching a selected, hovered or focused node per D-1178 (AP-1008, decided: `--hl`, 1.5 px, the others at 0.35 as today). *(L5 computed styles)* Test: `fr_grp_01_ac46_every_edge_one_solid_muted_line`
- **AC-47** **A plain wheel pans the full view (D-1169).** With the pointer over the empty canvas: a `wheel` of (0, 120) moves every node's on-screen centre by the same vector, per D-1180 (AP-1010, decided: (0, −120) ± 1 px, as a scrolled page), and changes no node's size (the centre's circle stays 68 px, so no zoom); (80, 0) moves them by (−80, 0); (60, −40) by (−60, +40); the same over a node (the pointer on Rozpočet), which is not selected, previewed or opened by it; at 250 % zoom the move is the same in screen pixels. Each such event is `defaultPrevented` and nothing behind the canvas scrolls (the window's and the centre pane's `scrollTop` / `scrollLeft` unchanged). A horizontal wheel of (−400, 0) pans and never goes Back: the route stays `graph/Pages/Plán čtvrtletí.md` and the history is unchanged (D-1168). Panning sends no `graph_neighbourhood` and no `ui_state_set` (the camera isn't stored, D-913) and keeps the selection and the column. Over the preview column the wheel scrolls the preview's body and doesn't pan; in the List view it scrolls the tree. *(L5)* Test: `fr_grp_01_ac47_wheel_pans_the_full_view`
- **AC-48** **⌘-wheel and pinch zoom around the pointer (D-1169).** With the pointer on Rozpočet's on-screen centre (not the canvas's centre): a `wheel` with `metaKey` and deltaY −120 zooms in by one step (× 1.25, per D-1179 (AP-1009)), deltaY +120 zooms out by one, and in both cases Rozpočet's on-screen centre stays under the pointer (± 1 px); 20 steps in end at 400 % and 30 out at 25 % (D-985), the point under the pointer still fixed. A trackpad pinch: WebKit on macOS delivers it to the page as `gesturestart`, `gesturechange` (with `scale`, relative to the start) and `gestureend` events, not as wheel events; Chromium and some mice send it as a `wheel` with `ctrlKey`. The canvas takes both: a synthesized `gesturestart` then `gesturechange` with `scale` 1.25 at the pointer's `clientX` / `clientY` zooms by × 1.25 around that point, and `scale` 0.8 back; a `wheel` with `ctrlKey` and deltaY −120 does what the ⌘-wheel does. Both are `defaultPrevented`, so WebKit doesn't zoom the page (`visualViewport.scale` stays 1). `Zoom in`, `Zoom out`, `Fit to screen` and `+` / `−` / `0` keep zooming around the canvas's centre (D-985, R120). A ⌘-wheel or a pinch hides a hover preview (AP-941). The label rules of AC-18 follow the new zoom. *(L5)* Test: `fr_grp_01_ac48_cmd_wheel_and_pinch_zoom_around_the_pointer`
- **AC-49** **The same in the panel; the note doesn't scroll (D-1169).** On `note/Pages/Plán čtvrtletí.md` with the panel on Graph (Plán at depth 1, first-paint scale `s`): a plain `wheel` of (0, 120), (80, 0) and (60, −40) over the panel's canvas pans as AC-47 at scale `s` (no zoom); a horizontal wheel never navigates; the tab panel's `scrollTop` stays 0 and the note's centre pane keeps its `scrollTop` and caret. A `wheel` with `metaKey` or `ctrlKey`, and a `gesturechange`, zoom around the pointer as AC-48 within 25–400 %. Any wheel over the canvas, plain included, hides a hover popover at once (R126, as changed). Neither sends `graph_neighbourhood` or writes. In List the wheel scrolls the tree inside the canvas's box (graph-panel-g3.md FR-UX-08 AC-12). *(L5)* Test: `fr_grp_01_ac49_wheel_pans_and_zooms_the_panel`
- **AC-50** [manual] **A real trackpad and mouse.** In the built app the owner checks, on Plán's full view and in the panel: a two-finger scroll pans in every direction, a pinch zooms around the fingers, ⌘ with a mouse wheel zooms around the pointer, a horizontal two-finger scroll never goes Back, and the note behind the panel doesn't scroll; recorded in `qa/manual/`. *(manual)*

### FR-GRP-02 Connections without samples (D-1167; AC-1…AC-34 above, in graph-panel.md and graph-panel-g3.md)

- **AC-35** **Checkbox and label only.** The full view's `Connections` fieldset holds exactly four `checkbox`es, `Links`, `Relations`, `Embeds`, `Tags`, each with its label and no line sample: the fieldset contains no `svg`, `line`, `path` or element with a border or background drawn as a line sample (computed check), in the filter column, in the `Filters` popover at 800 × 500 and in the panel's `Depth and filters` popover; the toggles hide and show as AC-3 and AC-8. *(L5)* Test: `fr_grp_02_ac35_connections_without_line_samples`

### FR-GRP-06 A click inside the graph's preview (D-1165, D-1170; AC-1…AC-10 above and in the panel files)

- **AC-11** **A click on the header, strip or body opens the node's object (previews.md R129).** In the full view (click mode), with Rozpočet selected, a primary click in the `Preview` column on the title `Rozpočet 2027`, on the line `Projekt · 6 connections`, on the connection line, on the strip's `Termín` `Dec 31, 2026`, or on the body `Rozpočet na příští rok.` (each from a fresh selection) opens `note/Projekty/Rozpočet 2027.md` with one `nav_opened`, the same open as `Open` (FR-GRP-03 AC-2); `Center graph here` and `Open` keep their jobs; with `#nápad` selected, a click on `2 objects` opens `tag/nápad` and writes nothing. In hover mode (400 ms stored), a click on the body of Rozpočet's hover preview in the column opens it the same way (no clicked-preview state; R120 as changed). In the panel (click mode), a click on the body of `Preview: Rozpočet 2027` opens Rozpočet in the centre pane as its `Open` does (FR-GRP-03 AC-7: the panel then shows Rozpočet's 7 nodes); `In full graph` keeps its job; on the centre node Plán's preview, a click on its body leaves the same route, history and `nav_opened` calls as its `Open` does. The exceptions of previews.md R129 (links, `Close preview`, Back, the resize handle, the scrollbar, a selecting drag, ⌘-click) keep their jobs in the column and the popover. *(L5)* Test: `fr_grp_06_ac11_a_click_inside_the_graphs_preview_opens`
- **AC-12** **Links inside the graph's preview in hover mode (D-1170).** With `hover` and 400 ms stored, in the full view with Rozpočet's hover preview in the column: resting on its strip chip `Jana Nováková` for 400 ms (± 50 ms) replaces the column's content with Jana's preview and `Back to Rozpočet 2027`, without changing the canvas's selection or highlight; a click on the chip opens `note/Osoby/Jana Nováková.md`. In the panel, the same in Rozpočet's hover popover (one popover, same place). In click mode a click on the chip replaces the content (D-932) as before. *(L5)* Test: `fr_grp_06_ac12_links_in_the_graphs_preview_follow_hover_mode`

### FR-LNK-12 The default in the graph (D-1164; AC-8…AC-13 above, AC-19, AC-20 in previews.md)

- **AC-21** **Hover with 1,000 ms in a new Application Support.** With nothing stored: the full view's hint reads `Hover to preview · click to open` and its empty column `Hover over a node to preview it` / `Its neighbours are highlighted; click opens the object.`; resting on Rozpočet shows `[data-hover-ring]` with one running animation whose duration is 1,000 ms (`getAnimations()`), and the column shows Rozpočet's preview 1,000 ms (± 50 ms) after the pointer stopped, not at 950 ms; a click on Rozpočet opens it. In the panel the footer reads `10 objects · hover to preview` (R128), the ring (44 px) animates over 1,000 ms and the popover opens at 1,000 ms (± 50 ms). With `prefers-reduced-motion: reduce` the ring is drawn full at once (FR-UX-08 AC-4). With `{ mode: "click" }` stored, the graph is in click mode (FR-LNK-12 AC-8) and nothing is rewritten. *(L5)* Test: `fr_lnk_12_ac21_graph_default_hover_with_1000_ms`

---

## Trace (part three): requirement → criteria

| Requirement | Criteria | Decisions and open points |
| --- | --- | --- |
| FR-GRP-01 | AC-46…AC-50 (5, one manual); AC-3 changed | D-1167, D-1168, D-1169, D-902, D-985; AP-1007…AP-1010 |
| FR-GRP-02 | AC-35 (1); AC-3, AC-12 changed (and graph-panel.md AC-8, graph-panel-g3.md AC-27) | D-1167; AP-1007 |
| FR-GRP-05 | AC-3 changed | D-1169 |
| FR-GRP-06 | AC-11, AC-12 (2) | D-1165, D-1170, D-932 |
| FR-GRP-08 | AC-1 changed | D-1167 |
| FR-LNK-12 (graph) | AC-21 (1); AC-10 changed, R120 changed | D-1164, D-1165, D-923 |
| FR-UX-05 | AC-15 changed (and graph-panel.md AC-16) | D-1167; AP-1008 |

**9 new criteria** (8 automated, 1 manual). Board `Graph` `STY` (edge styles) and the `Connections` samples on the boards `Graph`, `GraphPanel` B change with D-1167 (the owner's design update, not a test).

---
---

# Part four: slice GR-1, the redesign and the removals (D-2830…D-2846)

Slice **GR-1** of the graph redesign (plan `docs/archive/plans/gr-graph-redesign-plan.md`; owner decisions D-2830…D-2846, BRD v1.364). D-2846 splits slice GR: **GR-1** is the new look of the local graph in the full view and in the panel, with the List view and the connection kinds removed; **GR-2** is the Graph display on type-page views ([views.md part seven](views.md#part-seven-slice-gr-2-a-graph-display-on-type-page-views-d-2838d-2844)). Boards (`design/edit-note-page/`, commit d4a8bc1d): `GraphRedesign` / `GraphRedesignDark` B (rules), C1…C3 (full view), D1 (panel); `Graph`, `GraphDetails`, `GraphPanel`, `GraphStates` (+ dark), redrawn. Where a board and a decision differ, the decision wins; where neither decides, a point goes to the owner (end of this part) and the criterion names it.

**Status: approved, 2026-12-09.** The owner accepted AP-2260…AP-2271 (end of this part) as proposed: D-2847…D-2858 (BRD v1.365). Contract: `docs/contracts/v1-graph.md` §19 (approved: CP-1…CP-5 → D-2880…D-2884), which fixes the DOM attributes this part names; the contract's AC fixes AF-1…AF-3 (D-2885, BRD v1.366) are applied in R243 and FR-GRP-05 AC-10.

Decisions this part carries out:
- **D-2832**: icon tiles up to 14 drawn nodes, dots above; size by links on by default; labels by priority and overlap with a halo, cut at 22 or 18 characters; 1 px edges at 50 % or 22 %, the accent and 25 % dimming on hover and selection; no List view and no connection toggles, the walk follows every kind (D-904).
- **D-2831**: a preset's kinds key in `.tegg/graph.yml` is ignored on read and kept byte for byte on write; new presets hold only the hidden types (amends D-907).
- **D-2833**: no arrowheads (D-902 kept). **D-2834**: a dot never carries an icon. **D-2835**: up to 14 nodes depth 1 is on a ring; above 14 force-directed only, the centre pinned, seeded. **D-2836**: the panel uses the same label rules; the centre's label always shows. **D-2837**: no message about old kinds; tags are hidden only through the `Tags` type.
- **D-2845**: `graph_neighbourhood` loses its kinds argument.

These amend D-901, D-904, D-906, D-907, D-908, D-912, D-916, D-918, D-973, D-975, D-985 and D-1167.

**Scope.** FR-GRP-01 (edges, layout, the cap's labels, the walk without kinds, the panel), FR-GRP-02 (no connection filter; presets of types only), FR-GRP-03 (the highlight), FR-GRP-05 (tiles, dots, labels), FR-GRP-07 (on by default, new sizes), FR-GRP-08 (pills among tiles and dots), FR-LNK-12 (the hover ring on tiles and dots), and GR-1's pieces of FR-SYN-06, FR-FMT-07, FR-UX-03, FR-UX-05, FR-UX-08 and NFR-OTH-02. Reference tables R242…R246.

**Out of scope:** the Graph display on views (GR-2, views.md part seven); the Android graph (slice AND-5, D-2830, D-2833); the global graph (FR-GRP-04); tabs (D-970).

**Risk tiers.** GR-1 still writes only `.tegg/graph.yml` (on a user's preset action) and `ui-state.json`.
- **T1, data loss**: a preset write that drops, rewrites or adds a `hidden-kinds` line it didn't need to (D-2831), or any write to `graph.yml` because an old kinds key was read; a write when a stored `view` or `hiddenKinds` is read. Those criteria are marked **(T1)** and check bytes, mtime and inode.
- **T2, silently wrong data**: a walk that still drops a kind (a stored `hiddenKinds` honoured), a neighbour missing from the highlight, a node at the wrong size step, a label showing a cut that hides which object it is, a preset that applies other types than it names.

**Test layers, clock and fixtures** as parts one to three, with D-1164's rule (`preview.mode = click` stored unless a criterion says otherwise). "No stored state" now means **size by links on** (D-2832). The full view is Plán at depth 1 on the 820 × 640 canvas at 100 %; the panel is graph-panel.md's (288 px, canvas 260 px). New test files (proposal for the contract):

| Layer | Files |
| --- | --- |
| L1 | `app/test/graph_gr_model.ac.test.ts` (marks and sizes, the label plan, the cut, the ring, the edge tiers, the highlight sets), `app/test/graph_gr_catalog.ac.test.ts` |
| L2 | in `graph_gr_model.ac.test.ts`: the label-plan invariants on random positions and titles; in `crates/tegg-core/tests/ac_graph_presets_gr.rs`: the preset patcher keeps every `hidden-kinds` line |
| L4 | `crates/tegg-index/tests/ac_graph_gr.rs` (the walk without kinds), `crates/tegg-core/tests/ac_graph_presets_gr.rs` (bytes) |
| L5 | `app/webkit/graph_gr.ac.test.ts`, `app/webkit/graph_panel_gr.ac.test.ts` |
| L6 | `app/e2e/graph_gr.ac.test.ts` |

Fixtures:
- `tests/fixtures/vaults/graph/` unchanged, with its short names and runtime hub.
- Two runtime notes for the cut lengths (written into the temporary copy by the tests that name them, never committed): **Dvě otázky** `Pages/Dvě otázky před rozhodnutím o rozpočtu.md` (`type: page`, body `Souvisí s [[Plán čtvrtletí]].`; depth 1 from Plán) and **Krátké eseje** `Pages/Krátké eseje o učení a paměti.md` (`type: page`, body `Viz [[Rozpočet 2027]].`; depth 2 from Plán). With either one present Plán's counts change; only the criteria that name them use them.
- `tests/fixtures/graph-presets/` unchanged, plus the new folder `expected-gr/` (README section "Expected outputs after slice GR"): `created.yml`, `valid-after-update-jen-vztahy.yml`, `unknown-keys-after-update.yml`, `unknown-keys-after-save.yml`, `entries-after-update-bez-druhu.yml`.

Pixel and opacity rules are checked through the DOM, not screenshots: a mark's size is its `[data-node-mark]` element's `getBBox()` in the canvas's layout units (± 0.5, so the zoom doesn't change it); colours, opacities and widths are computed styles resolved against the theme's tokens; label overlap uses each label's `getBoundingClientRect()`.

---

## Reference tables (part four)

### R242. Node marks and sizes (FR-GRP-05, FR-GRP-07, FR-GRP-08; D-2832, D-2834; boards `GraphRedesign` B, C1, C3)

"Drawn nodes" is the number of `[data-graph-node]` elements the canvas draws, the centre and tag pills included (AP-2263). The same marks and sizes are drawn in the full view and in the panel (AP-2264).

| | Up to 14 drawn nodes | Above 14 drawn nodes, at any depth (D-2832) |
| --- | --- | --- |
| Object node | `data-shape="tile"`: a rounded square, fill `--type-<c>-bg`, border `--type-<c>`, the type icon (`[data-icon]`, R109's icons) inside | `data-shape="dot"`: a circle filled with `--type-<c>`; **no** `[data-icon]` inside, at any zoom (D-2834) |
| Sizes with `Size nodes by links` on (the default, D-2832) | `small` 28 px, `medium` 32 px, `large` 36 px (D-975's degree bands, R113) | `small` 10 px, `medium` 14 px, `large` 18 px |
| Sizes with it off | `default` 28 px | `default` 10 px |
| The centre | 38 px tile, `data-size-step="centre"`, with `[data-centre-ring]` in the accent (AP-2260); it doesn't grow with its degree | 16 px dot, `data-size-step="centre"`, with `[data-centre-ring]` |
| Tag node | a pill as R113 (26 px high in the full view, 22 px in the panel, R114), its colours unchanged (AP-2263) | the same pill (AP-2263) |
| Type in words | the tile's icon, the preview | the hover label's `[data-icon]` (R243) and the preview (D-2832) |

`data-size-step` keeps R113's values (`centre`, `small`, `medium`, `large`, `default`). Every mark is centred on its node's layout position.

### R243. Labels (FR-GRP-05; D-2832, D-2836; boards `GraphRedesign` B, C1, D1; AP-2261, AP-2262)

| Part | Rule |
| --- | --- |
| Element | Each object node holds one `[data-graph-label]`, an SVG `<g>` holding the label's `<text>` (and in dot mode, on hover or focus, the type's `[data-icon]` before it; D-2885), with `data-label-shown` (`true` / `false`) and `data-label-rank` (1 = highest). The label's `font-size`, `font-weight`, `fill`, `stroke`, `stroke-width` and `paint-order` are set on `[data-graph-label]` and inherited by its `<text>` (D-2885). A hidden label is laid out but not painted (`visibility: hidden`), so its box can be measured. A tag pill's text is part of its mark and isn't a label (AP-2263). |
| Text | The title (NFC). At depth 0 and 1: longer than 22 characters → its first 21 characters and `…` (22 in all); at depth ≥ 2: longer than 18 → its first 17 and `…` (18 in all). A character is a grapheme cluster of the NFC title (AP-2262). The node's accessible name keeps the full title (R109). |
| Style | `font-size` 11.5 px on screen at every zoom (AP-2261); depth 0–1 `--text`, `font-weight` 500; depth ≥ 2 `--muted`, 400; a halo: `stroke` `--canvas`, `stroke-width` 3.5 px, `paint-order: stroke` (board B). Below its mark, the label box's top ≥ the mark's bottom + 4 px (FR-GRP-05 AC-3). |
| Rank | 1 the centre; then the selected node and its neighbours; then the hovered or keyboard-focused node and its neighbours; then the other depth-1 nodes; then the rest. Within each step: vault-wide degree descending, then depth ascending, then the sort key (§1.6) (AP-2262). |
| Rule | Walk the labels by rank; a label is shown when its on-screen box doesn't intersect the box of a label already shown; the centre's label and the hovered or keyboard-focused node's label are always shown and placed first (D-2836, D-2883, D-2885). The rule runs again on every zoom, pan end, hover, focus, selection and redraw, at the current zoom (AP-2261). No rule by count: D-985's "all labels up to 60, none above" and D-912's "labels hidden" go. |
| Dots | In dot mode the hovered or keyboard-focused node's label is shown with its type's `[data-icon]` before the text (D-2832); no label carries an icon in tile mode. |
| Panel | The same rules (D-2836): depth-1 labels may give way, the centre's never (board D1). R114's 96 px cut goes. |

### R244. Edges and the highlight (FR-GRP-01, FR-GRP-03; D-2832, D-2833; board `GraphRedesign` B, C2; AP-2260)

| Part | Rule |
| --- | --- |
| Every edge | One `[data-graph-edge]` per pair (D-902), `stroke` `--muted`, `stroke-width` 1 in the canvas's units, no dash, no marker, no arrowhead (D-2833); every kind and every mix of kinds alike. `data-kinds` and `data-style` stay as data (D-1177). |
| Tiers | `data-edge-tier="spoke"` for an edge between the centre and a depth-1 node: `stroke-opacity` 0.5. Every other edge (between two depth-1 nodes, AP-2270, or reaching depth ≥ 2) `data-edge-tier="rest"`: `stroke-opacity` 0.22. |
| Highlight | While a node N is selected, or hovered or keyboard-focused with nothing selected (R120): each edge touching N has `data-highlighted="true"` and is drawn in the accent (AP-2260); every node other than N and its neighbours, with its label, and every edge not touching N, has `data-dimmed="true"` and computed `opacity` 0.25 (AP-2260). Nothing else changes; without a highlight no element has `data-dimmed` or `data-highlighted`. |

### R245. Layout (FR-GRP-01; D-913, D-2832, D-2835; boards `GraphRedesign` C1, C3, D1; AP-2265, AP-2266)

| Drawn nodes | Rule |
| --- | --- |
| Up to 14 | The depth-1 nodes sit on a circle around the centre: equal distance from the centre (± 1 px, layout units), in the result's node order (R121) clockwise from the top (−90°), evenly spaced at 360° / n (± 1°) (AP-2265). Depth-2 and depth-3 nodes, when the total is still 14 or fewer, are placed by the force layout with the ring held, each farther from the centre than the ring's radius (AP-2265). |
| Above 14 | Force-directed only (d3-force), the centre pinned at the canvas's centre, seeded (D-913): FR-GRP-01 AC-19's determinism and rest rules hold. The link distance and repulsion are the contract's (plan §1.1: longer links, stronger repulsion); no criterion fixes their values. |
| Always | No two node marks overlap: every pair of `[data-node-mark]` boxes is at least 2 px apart (AP-2266). The full view fits on the first paint when the graph is larger than the canvas (D-985, unchanged); the panel keeps its first-paint fit (graph-panel.md FR-GRP-01 AC-43). |

### R246. What goes, and strings (FR-GRP-02, FR-UX-03, FR-UX-08, NFR-OTH-02; D-2831, D-2832, D-2837, D-2845; AP-2268, AP-2269)

| Removed | Where |
| --- | --- |
| The `View` switch (`Graph` / `List`) and the `tree` `Local graph as a list` | the full view (R122) and the panel (R125) |
| The `Connections` fieldset (`Links`, `Relations`, `Embeds`, `Tags`) | the full view's filter column and its `Filters` popover (R109), the panel's `Depth and filters` popover (R114) |
| The all-hidden-by-filters state (`All <n> linked objects are hidden by the filters.`, `Show everything`) | R110, R115 (only types can hide everything now) |
| `Graph: Show as list`, `Graph: Show as graph` (`graph.view.list`, `graph.view.graph`) | R123, R127 |
| `hiddenKinds` in `GraphRequestDto` (D-2845), `hiddenKinds` and `view` in `GraphViewStateDto`, the kinds of `GraphPresetDto` | contract §1, §16 |

Stored state: a `view` or `hiddenKinds` key under `vaults[<path>].graph.full` or `.panel` is ignored; it is never read into the view and is dropped by that view's next `ui_state_set` (AP-2268). `sizeByLinks` missing reads as `true` (D-2832).

Strings removed: `graph.connections`, `graph.kind.links`, `graph.kind.relations`, `graph.kind.embeds`, `graph.kind.tags`, `graph.allHidden.filters`, `graph.showEverything`, `graph.view`, `graph.view.graph`, `graph.view.list`, `graph.list`, `cmd.graph.showList`, `cmd.graph.showGraph`.

Strings changed (AP-2269):
- `graph.canvas.help` `Use the arrow keys to move between nodes.`
- `graph.preset.saveNote` `Saves the hidden types. Depth is not part of a preset.`
- `graph.tooMany.showing` `Showing the {shown} most connected.`

No new key: the hover label's icon is the type icon, not text.

---

An error of `graph_neighbourhood` other than `Cancelled` and `NotReady` shows `graph.error` `Couldn't draw the graph. Try again.` as `role="alert"` in place of the canvas, in the full view and the panel; the key is added to the graph catalog's set (D-2903).

### FR-GRP-05 Tiles, dots and labels (adds to AC-1…AC-6 above and in graph-panel.md)

- **AC-7** **Icon tiles up to 14 drawn nodes (R242; D-2832; T2).** No stored state. Plán at depth 1 (10 nodes):
  1. Every object node has `data-shape="tile"` with one `[data-icon]` inside (FR-GRP-05 AC-1's icons) and the tile fill and border of its type colour.
  2. Mark sizes (± 0.5): Plán 38 (`centre`, with `[data-centre-ring]`); Rozpočet and Zápis 32 (`medium`, degree 6); Shrnutí, Graf, Úkol, Den, Recept 28 (`small`). `#účty` and `#nápad` are pills 26 px high.
  3. Depth 2 with the Tags type hidden (14 nodes, scenario b): every object node is a tile.
  4. Another program then adding `Viz [[Plán čtvrtletí]].` to Osamělá makes 15 drawn nodes: within 2 s **every** node is a dot (`data-shape="dot"`), Plán 16, Rozpočet and Zápis 14, the others 10.
  5. Depth 2 with every type (19 drawn: 14 object nodes and 5 pills, AP-2263) draws dots; depth 1 again draws tiles.

  *(L5; L1 for the mark model)* Test: `fr_grp_05_ac7_tiles_up_to_fourteen_nodes`
- **AC-8** **Dots carry no icon; the hover label and the preview do (R242, R243; D-2832, D-2834).** Plán at depth 2 (19 drawn, dot mode):
  1. Each dot's fill is its type's `--type-<c>` (Rozpočet orange, Zápis teal, Jana purple, Úkol blue, Recept gray), in light and dark.
  2. No dot contains a `[data-icon]` at 25 %, 100 %, 150 % and 400 % zoom.
  3. Hovering Jana shows her label with the `user` `[data-icon]` before `Jana Nováková`; leaving her removes the icon. Focusing Jana with the arrows does the same.
  4. A click on Jana shows the preview column with her type icon (FR-GRP-06 AC-2).
  5. In tile mode (depth 1) no `[data-graph-label]` contains a `[data-icon]`.

  *(L5)* Test: `fr_grp_05_ac8_dots_without_icons_hover_label_with_icon`
- **AC-9** **Label text, style and halo (R243; D-2832; AP-2262).** On Plán's graph:
  1. Every label is 11.5 px (computed `font-size` × the zoom's scale = 11.5 ± 0.1 on screen) at 50 %, 100 % and 250 % zoom (AP-2261).
  2. At depth 2: the labels of Plán and the depth-1 nodes have `fill` `--text` and `font-weight` 500; Jana's, Smlouva's and the other depth-2 labels `--muted` and 400.
  3. Every label has `stroke` `--canvas`, `stroke-width` 3.5 px and `paint-order` beginning with `stroke`, in light and dark.
  4. With the runtime **Dvě otázky** (depth 1) its label reads `Dvě otázky před rozho…` (22 characters); with **Krátké eseje** (depth 2, through Rozpočet) its label reads `Krátké eseje o uč…` (18). Titles of exactly 22 (depth 1) or 18 (depth 2) characters aren't cut (L1). The accessible names stay `Dvě otázky před rozhodnutím o rozpočtu, Page` and `Krátké eseje o učení a paměti, Page`.
  5. The same titles written in NFD (runtime renames) give the same NFC label text.

  *(L1 for the cut; L5)* Test: `fr_grp_05_ac9_label_text_style_and_halo`
- **AC-10** **Labels by priority, never overlapping (R243; D-2832, D-2836; AP-2261, AP-2262; T2).** For Plán at depths 1, 2 and 3, Rozcestník at depth 1 (41) and at depth 2 (150, the hub generated), each at zoom 50 %, 100 %, 150 % and 250 %:
  1. Plán's (the centre's) label is shown (`data-label-shown="true"`, rank 1).
  2. No two shown labels' `getBoundingClientRect()` boxes intersect, except the two always-shown labels (the centre's and the hovered or focused node's) with each other (D-2885).
  3. Every hidden label's box intersects the box of at least one shown label with a lower `data-label-rank` or of an always-shown label (D-2885).
  4. The ranks follow R243 (the test computes them from the result: depth, vault-wide degree, sort key).
  5. Hovering a node whose label is hidden shows it at once (± 1 frame), since the hovered node's label is always shown (D-2883); leaving restores the earlier set.
  6. Selecting Rozpočet gives Rozpočet rank 2 and its labelled neighbours the next ranks in R243's tie order: at depth 2 Zápis, Jana and Výdaje, ranks 3…5; at depth 1 Zápis, rank 3 (tag pills carry no label, AP-2263; D-2885). Each is shown unless it intersects a higher-ranked shown label.
  7. Rozcestník at depth 2 shows more than the centre's label (the count rule is gone), and the cap banner says nothing about labels (FR-GRP-01 AC-53).

  *(L1 for the label plan; L2: for random positions, titles and ranks, invariants 1…3 hold; L5)* Test: `fr_grp_05_ac10_labels_by_priority_never_overlap`
- **AC-11** [manual] **Design review.** The owner compares the built full view (Plán at depths 1, 2 and 3, a selection, a hover, Rozcestník at depth 2) and the panel at widths 240, 288 and 480 px with the boards `GraphRedesign` B, C1…C3, D1, `Graph`, `GraphPanel`, `GraphDetails` and `GraphStates` in light and dark, and records each deviation as an issue or accepts it. *(manual)*

### FR-GRP-07 Size by links on by default (D-2832; amends AC-1, AC-4)

- **AC-5** **On by default, the new steps (R242; D-975; T2).**
  1. With no stored state the full view's `Size nodes by links` is ticked, and so is the panel's. Nothing is written by reading the default.
  2. Paprsek 01 at depth 1 (5 nodes, tiles): Rozcestník 36 (`large`, degree 40), `Uzel 01-a` and `Uzel 01-b` 32 (`medium`, 16), `Uzel 01-c` 28 (`small`), Paprsek 01 38 (`centre`).
  3. Rozcestník at depth 1 (41 nodes, dots): Rozcestník 16 (`centre`, degree 40, not grown); every Paprsek 10 (`small`, degree 4). At depth 2 (150 dots) every `Uzel NN-a` and `Uzel NN-b` is 14 (`medium`).
  4. `List 01-a-01`'s graph at depth 1: Široký is `large` (degree 160), 36 px as a tile.
  5. Rozpočet is `medium` in every graph it is drawn in, at every depth, with the Tags type hidden too (FR-GRP-07 AC-3).

  *(L5; L4 for the degrees)* Test: `fr_grp_07_ac5_size_by_links_on_by_default`
- **AC-6** **Off when the user turns it off (D-906).** Unticking it in the full view writes `graph.full.sizeByLinks: false` once; every non-centre node is `default`: 28 px tiles at depth 1, 10 px dots at depth 2; the centre stays 38 / 16. A stored `sizeByLinks: false` is restored after a relaunch. The panel keeps its own value: `graph.panel` isn't written by the full view, and unticking in the panel writes only `graph.panel.sizeByLinks: false`. *(L5; L6 for the relaunch)* Test: `fr_grp_07_ac6_size_by_links_off_is_remembered_per_view`

### FR-GRP-08 Tag pills among tiles and dots (adds to AC-1…AC-6)

- ~~**AC-7** **Pills stay pills (R242; D-909; AP-2263).**~~ Retired by D-2981, D-2991 (slice GL): tags are nodes; its count and filter parts are in FR-GRP-08 AC-8 (6).

### FR-GRP-01 Edges, layout, the cap and the walk (adds to AC-1…AC-50)

- **AC-51** **Quiet edges in two tiers (R244; D-2832, D-2833; T2).** Plán at depth 2 (21 edges):
  1. Every `[data-graph-edge]` has computed `stroke` `--muted`, `stroke-width` 1 (± 0.01, canvas units), `stroke-dasharray` `none`, no marker; there is exactly one per pair and no arrowhead element in the canvas.
  2. E1…E9 (Plán to each depth-1 node) have `data-edge-tier="spoke"` and `stroke-opacity` 0.5; the other 12 (E10, E11, E12, E13, E14, E15, E16, E17, E18, E21, E22, E27) have `data-edge-tier="rest"` and 0.22. Zápis–Rozpočet (E16, both at depth 1) is `rest` (AP-2270).
  3. In the panel at depth 1: E1…E9 0.5, E12 and E16 0.22, the same stroke and width.
  4. `data-kinds` still lists each pair's kinds (Plán–Rozpočet `link relation`); the preview's connection line and the node descriptions still name the kinds in words (FR-GRP-06 AC-3, FR-UX-08 AC-1, unchanged).

  *(L5 computed styles; L1 for the tiers)* Test: `fr_grp_01_ac51_quiet_edges_in_two_tiers`
- **AC-52** **Depth 1 on a ring up to 14 nodes (R245; D-2835; AP-2265; T2).**
  1. Plán at depth 1 (10 nodes): the 9 depth-1 nodes' mark centres are at equal distance from Plán's (± 1 px, layout units), at −90° + k × 40° (± 1°) for k = 0…8 in R121's order: Rozpočet at the top, then Zápis, Shrnutí, `#účty`, Den, `#nápad`, Graf, Recept, Úkol clockwise.
  2. Plán at depth 2 with the Tags type hidden (14 nodes): the 7 depth-1 nodes are on a ring as in 1 (360° / 7); each of Jana, Výdaje, Petr, Smlouva, Bez hlavičky and Chybná is farther from Plán's centre than the ring's radius.
  3. Den at depth 1 (3 nodes): Plán and Nákup on a ring, 180° apart (± 1°).
  4. Above 14 (Plán at depth 2, 19 nodes): no ring is required; FR-GRP-01 AC-19 (seeded, the centre at the canvas's centre ± 0.5 px, at rest before the first paint) holds.
  5. Two page loads give the same positions (± 0.01 px) in every case.

  *(L1 with the real d3-force; L5)* Test: `fr_grp_01_ac52_depth_one_on_a_ring_up_to_fourteen`
- **AC-53** **The cap's banner no longer hides labels (D-912, D-2832; AP-2269).** With the hub generated, Rozcestník at depth 2 draws the same 150 nodes as FR-GRP-01 AC-15 (149 edges) and the banner `161 objects at depth 2.` `Showing the 150 most connected.` with `Depth 1 · 41`, `Filter types…` and `Show all`; labels follow R243 (FR-GRP-05 AC-10). Široký at depth 1 (161 drawn, no banner) labels the same way. *(L5)* Test: `fr_grp_01_ac53_cap_banner_without_hidden_labels`
- **AC-54** **No two marks overlap (R245; AP-2266).** For Plán at depths 1–3, `#účty` at depth 2, Rozcestník at depths 1 and 2 and Široký at depth 1, in the full view and (where the panel draws it) the panel: every pair of `[data-node-mark]` boxes is at least 2 px apart in layout units. *(L1 with the real d3-force; L5)* Test: `fr_grp_01_ac54_no_two_marks_overlap`
- **AC-55** **The walk follows every kind; old kinds are ignored (D-2832, D-2845, D-904; T2).**
  1. `graph_neighbourhood` has no kinds parameter: the request recorded by the fake core is `{ centre, depth, hiddenTypes, cap, showAll }` with no `hiddenKinds` key, in the full view and in the panel (`{ centre: "Pages/Plán čtvrtletí.md", depth: 1, hiddenTypes: [], cap: 60, showAll: false }`).
  2. Its results equal part one's "every kind visible" results for every centre and depth of the fixture README and for the type scenarios a, b, c, g and h (L4).
  3. With `graph.full` holding `hiddenKinds: ["relation"]` (scenario d's old filter), Plán at depth 2 draws 19 nodes and 21 edges (not 16 and 17), the depth group shows no `hidden` status, and Jana, Petr and Výdaje are drawn.
  4. With `graph.panel` holding `hiddenKinds: ["link", "embed", "tag"]`, the panel draws Plán's 10 nodes and 11 edges and the trigger reads `Depth 1`.
  5. FR-GRP-01 AC-8 (the same answer twice and after a rebuild) holds with the new signature.

  *(L4; L5)* Test: `fr_grp_01_ac55_walk_follows_every_kind`
- **AC-56** **The panel draws the same marks and labels (R242, R243; D-2836; AP-2264).** On Plán's note with the panel on Graph:
  1. At depth 1 (10 nodes): tiles of 38 / 32 / 28 px and pills 22 px high, as FR-GRP-05 AC-7 (layout units, before the first-paint scale).
  2. At depth 2 (19 nodes): dots of 16 / 14 / 10 px.
  3. At panel widths 240, 288 and 480 px and depths 1–3, Plán's label is shown; FR-GRP-05 AC-10's invariants 2 and 3 hold; no label is cut by width (R114's 96 px goes): Dvě otázky's label reads `Dvě otázky před rozho…`.
  4. Graph-panel.md FR-GRP-01 AC-43's first-paint fit (every node inside a 12 px margin, the centre at the canvas's centre ± 0.5 px, at most 100 %) still holds, and a width change sends no `graph_neighbourhood`.

  *(L5)* Test: `fr_grp_01_ac56_panel_draws_the_same_marks_and_labels`

### FR-GRP-03 The highlight (R244; amends AC-1, AC-6)

- **AC-10** **Selection and hover highlight in the accent, the rest at 25 % (D-2832; AP-2260; T2).**
  1. On Plán at depth 2, a click on Rozpočet: its 6 edges (E1, E10, E11, E12, E13, E16) have `data-highlighted="true"` and the accent stroke; Rozpočet, Plán, Jana, Výdaje, `#účty`, `#finance` and Zápis have no `data-dimmed`; the other 12 nodes and the other 15 edges have `data-dimmed="true"` and computed `opacity` 0.25, the dimmed nodes' labels with them.
  2. A click on empty canvas removes every `data-dimmed` and `data-highlighted`; every edge has its R244 tier opacity again.
  3. In hover mode (and in click mode with nothing selected), resting on Rozpočet gives the same sets without selecting; leaving removes them.
  4. In the panel at depth 1, a click on Rozpočet highlights E1, E12, E16, leaves Plán, Zápis and `#účty` undimmed and dims the other 6 nodes and 8 edges to 0.25.
  5. With the focus moved by the arrows to Jana (nothing selected), Jana's 2 drawn edges (E10, E14) are highlighted and Rozpočet and Zápis undimmed (AP-935 = D-1095).

  *(L5 computed styles; L1 for the sets)* Test: `fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter`

### FR-GRP-02 No connection filter; presets of types (D-2831, D-2832, D-2837; adds to AC-1…AC-35)

- **AC-36** **No connection toggles anywhere (R246).**
  1. The full view's filter column holds, in order, the preset control, the fieldset `Types`, and `Size nodes by links`; there is no fieldset `Connections` and no checkbox named `Links`, `Relations` or `Embeds`; the only checkbox for tags is the Tags type row (`Tags`, its count, the pill swatch).
  2. The same in the `Filters` popover at 800 × 500.
  3. The panel's `Depth and filters` popover holds, in order, the `Depth` radiogroup, the preset row, `Types`, `Size nodes by links` and the note.

  *(L5)* Test: `fr_grp_02_ac36_no_connection_toggles`
- **AC-37** **Only the type filter hides everything (R110, R115; D-2837).** From Plán, `None` gives `All 9 linked objects are hidden by the type filter.` and `Show all types` (full view and panel); at depth 2 `All 18 …`. No state of either view shows `All <n> linked objects are hidden by the filters.` or a `Show everything` button, also with a stored `hiddenKinds` covering every kind. *(L5)* Test: `fr_grp_02_ac37_only_types_hide_everything`
- **AC-38** **A preset applies its types only (D-2831; T2).** With `valid`:
  1. `Jen vztahy` (types `[]`, kinds `[link, embed, tag]`) draws Plán's 10 nodes and 11 edges and shows `Preset: Jen vztahy` without `· modified`; the one `ui_state_set` writes `graph.full` with `hiddenTypes: []` and `preset: "Jen vztahy"` and no `hiddenKinds` key.
  2. `Bez štítků` draws 8 nodes (scenario a), as before.
  3. `· modified` compares the hidden types only: after `Jen vztahy`, hiding Tags shows `· modified`; showing them again removes it.
  4. With `entries`, `Neznámé spoje` (kinds `[link, backlink]`) draws 10 nodes and `Bez druhů` hides Tasks (9 nodes).
  5. The same in the panel, writing `graph.panel` only.
  6. `.tegg/graph.yml` keeps its bytes, mtime and inode throughout.

  *(L5; L1 for the model)* Test: `fr_grp_02_ac38_presets_apply_types_only`
- **AC-39** **New presets don't write kinds (D-2831; T1).**
  1. With no `graph.yml`, Tags hidden, `Save as new preset…` › `Bez štítků` creates `.tegg/graph.yml` byte-identical to `expected-gr/created.yml` (no `hidden-kinds` line), from the full view and from the panel.
  2. With `unknown-keys`, saving `Jen vztahy` with no type hidden gives `expected-gr/unknown-keys-after-save.yml`: the two lines `  - name: Jen vztahy` and `    hidden-types: []` inserted after line 17, before `# konec`.
  3. The Save dialog's note reads `Saves the hidden types. Depth is not part of a preset.` (AP-2269).

  *(L4 for the bytes; L5)* Test: `fr_grp_02_ac39_new_presets_hold_types_only`
- **AC-40** **`Update` keeps the old kinds line byte for byte (D-2831; T1).**
  1. With `valid`, `Jen vztahy` applied, Tags hidden, `Update` writes once, byte-identical to `expected-gr/valid-after-update-jen-vztahy.yml`: only line 8 becomes `    hidden-types: [tag]`; line 9 `    hidden-kinds: [link, embed, tag]` stays.
  2. With `unknown-keys`, updating `Lidé: schůzky` to the types `[page, task, quick-note, tag]` gives `expected-gr/unknown-keys-after-update.yml`: lines 9…12 become one flow line; line 13 `    hidden-kinds: [embed]   # bez vložení` keeps its bytes, comment included.
  3. With `entries`, updating `Bez druhů` to `[page, task]` gives `expected-gr/entries-after-update-bez-druhu.yml`: line 25 changes, and no `hidden-kinds` line is added.
  4. `Bez štítků`'s update still gives part two's `expected/valid-after-update.yml` (its `hidden-kinds: []` line kept); rename and delete still give part two's `unknown-keys-after-rename.yml`, `unknown-keys-after-delete.yml` and `valid-after-deleting-all.yml` (a deleted item's kinds line goes with it).
  5. The same bytes from the panel.

  *(L4 for the bytes; L5)* Test: `fr_grp_02_ac40_update_keeps_the_kinds_line`
- **AC-41** **No message about old kinds (D-2837).** With `valid`, `unknown-keys` and `entries` in turn, opening the full view and the panel, opening the preset menu and applying each preset shows no alert, notice, `status` or description about kinds: the filter column, the popovers, the preset menu and its dialogs contain none of the words `Links`, `Relations`, `Embeds`, `kind`, `kinds` or `connections` (case-insensitive). *(L5)* Test: `fr_grp_02_ac41_no_message_about_old_kinds`

### FR-LNK-12 The hover ring on tiles and dots (adds to AC-8…AC-23)

- **AC-22** **The ring around the new marks (R120; D-917, D-1164; AP-2267).** In hover mode with nothing stored (1,000 ms): resting on Rozpočet at Plán's depth 1 shows `[data-hover-ring]` as a rounded square 5 px outside its 32 px tile (42 px ± 0.5), `--hl`, 2.5 px, with one running animation of 1,000 ms; at depth 2 around its 14 px dot as a circle 5 px outside it (24 px ± 0.5); on `#účty` a rounded rectangle 4 px outside the pill (R120). The same in the panel. Under Reduce motion the ring is drawn full at once (FR-UX-08 AC-4). *(L5)* Test: `fr_lnk_12_ac22_hover_ring_on_tiles_and_dots`

### FR-UX-08 Without the List (D-2832; adds to AC-1…AC-32)

- **AC-33** **No List view; a stored `view` is ignored (R246; AP-2268).**
  1. The full view's toolbar has no `group` `View` and no button named `Graph` or `List`; the panel's toolbar holds the trigger and `Open full view` only.
  2. No element with `role="tree"` appears on Plán's graph, in any R110 or R115 state, in either view.
  3. With `graph.full.view: "list"` and `graph.panel.view: "list"` stored, both views draw the canvas; opening them writes nothing. The next `ui_state_set` of a view (a depth change) holds no `view` key for that view and leaves the other view's entry as it was.
  4. The canvas's description is `Use the arrow keys to move between nodes.` (AP-2269).

  *(L5; L6 for the relaunch with a stored `view`)* Test: `fr_ux_08_ac33_no_list_view`
- **AC-34** **Dots are read like tiles (R121; D-916).** In dot mode (Plán at depth 2) every node's accessible name and description are exactly FR-UX-08 AC-1's (Jana `Jana Nováková, Osoba` / `3 connections. Linked from Rozpočet 2027 by relation Vlastník. 11 of 19.`); in the panel the same (graph-panel-g3.md FR-UX-08 AC-13). A cut label never changes the name. *(L5 computed accessible names and descriptions)* Test: `fr_ux_08_ac34_dots_are_read_like_tiles`
- **AC-35** [manual] **VoiceOver session without the List.** With VoiceOver on in the built app, the owner tabs into Plán's graph at depths 1 and 2 (tiles and dots) in the full view and the panel, moves with the arrows, previews, opens, and applies a preset; each node is read as R121 says, and nothing mentions a List or connection kinds. Recorded in `qa/manual/`. *(manual)*

### FR-UX-03 Commands and keys without the List (adds to AC-20…AC-63)

- **AC-64** **No List commands; Tab order without the switch (R246; D-918).**
  1. The registry has no `graph.view.list` or `graph.view.graph`; typing `Show as` in the palette on `graph/<path>` and on a note with the panel on Graph lists no graph command.
  2. R123's preset commands and `Graph: Depth 1…3`, `Graph: Recenter` are listed as before.
  3. In the panel, ⇧Tab from Plán's node focuses the `Depth and filters` trigger (the `View` switch is gone; Tab still skips `Open full view`, D-1156, D-1162).
  4. FR-UX-03 AC-7 and AC-8 pass on both views.

  *(L1 for the registry; L5)* Test: `fr_ux_03_ac64_no_list_commands`

### FR-SYN-06 GR-1 writes nothing new (adds to AC-38…AC-61)

- **AC-62** **Reading old state and old presets writes nothing (T1).** In the built app on a copy of the fixture with the hub generated, `unknown-keys` as `.tegg/graph.yml` and `ui-state.json` holding `graph.full` = `{ depth: 2, view: "list", hiddenKinds: ["relation"] }` and `graph.panel` = `{ view: "list", hiddenKinds: ["tag"] }`: a tour that opens the full view and the panel on Plán, Rozcestník and Osamělá, applies every preset and Default in both, hovers, selects, zooms to 150 % and 400 %, uses the arrows, and relaunches, leaves every vault file (`graph.yml` included) byte-, mtime- and inode-identical and creates nothing; `ui-state.json` is written only when the user changes depth, types, size or the preset. Then `Save as`, `Update`, `Rename` and `Delete` each write `.tegg/graph.yml` exactly once (FR-GRP-02 AC-39, AC-40). *(L6; L5 counts writes)* Test: `fr_syn_06_ac62_gr1_reads_old_state_without_writing`

### FR-FMT-07 Old kinds keys survive (adds to AC-1…AC-42)

- **AC-43** **Every `hidden-kinds` line outside a deleted item survives every write (D-2831; T1).** Property test: for random `graph.yml` files (part two's generator of FR-FMT-07 AC-27, with `hidden-kinds` in flow and block style, with trailing comments, CRLF, NFD, unknown kind values, missing in some items) and a random `save`, `update`, `rename` or `delete`, every `hidden-kinds` line (and block-list line under it) of an item that isn't deleted is byte-identical afterwards, no new `hidden-kinds` line appears, and the parsed presets' hidden types are the expected ones. *(L2; L4)* Test: `fr_fmt_07_ac43_kinds_lines_survive_every_write`

### FR-UX-05 Themes (adds to AC-15…AC-32)

- **AC-33** **The redesign in both themes.** In light and dark: Plán at depth 1 (tiles) and depth 2 (dots), each with Rozpočet selected and with Jana hovered, the panel at depth 1 and 2, and Rozcestník at depth 2: axe `color-contrast` zero violations outside `[data-dimmed="true"]` elements; FR-UX-05 AC-5 (no colour leaks); labels `--text` / `--muted` with the `--canvas` halo; edges `--muted`; the accent and the centre ring as AP-2260; each dot's fill against `--canvas` ≥ 3:1 (token check, WCAG 1.4.11) for the 9 type colours. *(L5; L1 tokens)* Test: `fr_ux_05_ac33_redesign_in_both_themes`

### NFR-OTH-02 Strings (adds to AC-12…AC-30)

- **AC-31** **R246's catalog changes.** The catalog has none of R246's removed keys and R246's changed texts; no new key; with the pseudo-locale every visible text and accessible name of both views is inside `⟦ ⟧` except titles, type names, tag names, relation names and preset names; plural forms still use `Intl.PluralRules`. *(L1; L5)* Test: `nfr_oth_02_ac31_gr1_strings`

---

## Real-app tests (part four; D-382)

`app/e2e/graph_gr.ac.test.ts`: FR-GRP-02 AC-40 (1) on the built app (bytes, mtime and inode of `.tegg/graph.yml`), FR-UX-08 AC-33 (3) and FR-GRP-07 AC-6 across a relaunch, FR-SYN-06 AC-62's tour. Keys go only to Tegg (D-799).

## Existing criteria GR-1 retires or changes (part four)

These criteria aren't edited here. Each test changes in the commit that builds GR-1, with the trailer `AC-Test-Change: slice GR-1 removes the List view and connection kinds and redraws the graph (D-2831…D-2837, D-2845); approved-by: owner` (AP-2271). Expected-file changes use a `Fixture-Change:` trailer. The test author confirms the list with `./verify coverage` before the build. "Retired" means the test is deleted; "changed" means it is kept with the change named.

| Criterion | Change | Replaced by |
| --- | --- | --- |
| R108 (kinds as toggles, strength as a style), R109 `Filter column` (`Connections`), nodes paragraph (68 / 44 / 38 px, 14 / 12 / 11 px labels, 0.3 / 0.35), R110 all-hidden by filters, R111 (unchanged), R112 removed keys, R113 sizes (36 / 44 / 56, 68), R114 panel scale and 96 px labels, R115 all-hidden by filters, R117 reused `graph.connections`, `graph.kind.*`, `graph.showEverything`, `graph.allHidden.filters` | read with R242…R246 | R242…R246 |
| R118 `hidden-kinds` row and write rules (kinds written by `save` and `update`), R119 Save note and "Modified" (kinds), R120 (unchanged), R121 canvas description, R122 (the List), R123 `graph.view.*` rows, R124 removed and changed keys, R125 View switch and Tree rows, R127 `graph.view.*` row, R128 reused List keys | read with R246 | R246, FR-GRP-02 AC-38…AC-40 |
| FR-GRP-01 AC-1, AC-4, AC-5 (`graph_neighbourhood(…, all kinds, …)`) | changed: the call has no kinds argument (D-2845); results unchanged | FR-GRP-01 AC-55 |
| FR-GRP-01 AC-3 | changed: one edge per pair and no arrowheads stay; the line is R244's | FR-GRP-01 AC-51 |
| FR-GRP-01 AC-8 ("the filter scenarios of the fixture README") | changed: type scenarios only (a, b, c, g, h) | FR-GRP-01 AC-55 |
| FR-GRP-01 AC-15, AC-16, AC-17 (banner text `…; labels hidden.`, "labels hidden") | changed: the banner reads `Showing the <n> most connected.`; labels per R243 | FR-GRP-01 AC-53, FR-GRP-05 AC-10 |
| FR-GRP-01 AC-18 (labels by count, 150 px cut, zoom 60 % / 150 %) | retired | FR-GRP-05 AC-9, AC-10 |
| FR-GRP-01 AC-19 | unchanged above 14 nodes; up to 14, the ring of R245 | FR-GRP-01 AC-52 |
| FR-GRP-01 AC-20 (Osamělá "within 100 px of Plán") | changed: Osamělá joins the ring of 10 depth-1 nodes (AP-2265), so the others move; "keep their positions" holds only above 14 nodes | FR-GRP-01 AC-52 |
| FR-GRP-01 AC-28 (panel request with `hiddenKinds: []`; "every label") | changed: no `hiddenKinds` in the request; labels per R243 | FR-GRP-01 AC-55, AC-56 |
| FR-GRP-01 AC-32 ("each with its label"), AC-43 (52 / 34 / 26 px, 96 px labels, "labels stay shown at every zoom") | changed: R242's sizes, R243's labels; the fit and width parts stand | FR-GRP-01 AC-56 |
| FR-GRP-01 AC-37 (`Show everything` in the panel) | changed: the kinds part goes | FR-GRP-02 AC-37 |
| FR-GRP-01 AC-45 (the panel's and the full view's `view`, List rows) | changed: depth, selection and preset parts stand; every `view` and List part goes | FR-UX-08 AC-33 |
| FR-GRP-01 AC-46 (1.5 px `--muted`, `Relations` / `Embeds` / `Links` off, 0.35) | changed: R244's 1 px and tiers; the toggle steps go | FR-GRP-01 AC-51 |
| FR-GRP-01 AC-47, AC-49 (their List steps: the wheel scrolls the tree) | changed: the List steps go | — |
| FR-GRP-02 AC-3 (connection toggles) | retired | FR-GRP-01 AC-55 |
| FR-GRP-02 AC-4 (all four kinds off, `Show everything`) | changed: the kinds part goes | FR-GRP-02 AC-37 |
| FR-GRP-02 AC-5 (`hiddenKinds: ["relation"]` stored) | changed: only `hiddenTypes` is stored | FR-GRP-02 AC-38 |
| FR-GRP-02 AC-6 ("type or kind") | changed: types only | — |
| FR-GRP-02 AC-7 (the panel popover with `Connections`) | changed: R246's order | FR-GRP-02 AC-36 |
| FR-GRP-02 AC-8 (`Relations` and `Links` off in the panel; requests with `hiddenKinds`) | changed: the kinds scenarios go | FR-GRP-01 AC-55 |
| FR-GRP-02 AC-10 (`hiddenKinds: ["relation"]` in the full view) | changed: a type stands in for the kind | — |
| FR-GRP-02 AC-12, AC-27 (`Jen vztahy` draws 3 nodes; `hiddenKinds: []` written) | changed: `Jen vztahy` draws 10; no `hiddenKinds` written | FR-GRP-02 AC-38 |
| FR-GRP-02 AC-13, AC-28 (`· modified` by types and kinds; "or the view") | changed: types only; the view part goes | FR-GRP-02 AC-38 |
| FR-GRP-02 AC-14, AC-29 (`expected/created.yml`), FR-UX-03 AC-38 (the file "as AC-29") | changed: `expected-gr/created.yml` | FR-GRP-02 AC-39 |
| FR-GRP-02 AC-16, AC-17, AC-29, AC-30 (`hiddenKinds: []` written by Default; `Jen vztahy` keeping 3 nodes after delete) | changed: no `hiddenKinds`; the kept filters are its types | FR-GRP-02 AC-38 |
| FR-GRP-02 AC-18, AC-21 ("`update` and `save` write the hidden keys", "the updated values") | changed: only `hidden-types` | FR-GRP-02 AC-40 |
| FR-GRP-02 AC-20 (`Neznámé spoje` unticks Links; `Bez druhů` update adds `hidden-kinds: []`) | changed | FR-GRP-02 AC-38, AC-40 |
| FR-GRP-02 AC-26 (the popover's order with `Connections`) | changed: R246's order | FR-GRP-02 AC-36 |
| FR-GRP-02 AC-32 (the panel's `view` stored) | changed: the view part goes | FR-UX-08 AC-33 |
| FR-GRP-02 AC-25, AC-34 [manual] (List and `View` switch in the review) | changed: the List and switch parts go | FR-GRP-05 AC-11 |
| FR-GRP-02 AC-35 (connections without samples) | retired | FR-GRP-02 AC-36 |
| FR-GRP-03 AC-1, AC-6 (0.3 / 0.35), FR-GRP-03 AC-4's hover-highlight values, FR-LNK-12 AC-14 ("the other 6 nodes at 0.3") | changed: 0.25 and R244's accent | FR-GRP-03 AC-10 |
| FR-GRP-05 AC-1 ("each object node shows its type's icon") | changed: up to 14 nodes; dots carry none | FR-GRP-05 AC-7, AC-8 |
| FR-GRP-05 AC-3 (14 / 650, 12, 11 px labels; "label rules by count") | changed: the 4 px gap and the zoom rules stand; R243's style | FR-GRP-05 AC-9 |
| FR-GRP-05 AC-4, AC-6 [manual] | changed: the boards of this part | FR-GRP-05 AC-11 |
| FR-GRP-06 AC-10 (the preview from List rows) | retired | — |
| FR-GRP-07 AC-1 (off by default; 44 / 38 / 68 px) | retired | FR-GRP-07 AC-5 |
| FR-GRP-07 AC-2 (ticking it; 36 / 44 / 56 px implied) | changed: on already; the degree steps stand | FR-GRP-07 AC-5 |
| FR-GRP-07 AC-3 ("Tags and Relations hidden") | changed: Tags only | — |
| FR-GRP-07 AC-4 (panel off by default; 26 / 34 / 44 / 52 px) | changed | FR-GRP-07 AC-5, AC-6 |
| FR-GRP-08 AC-1 (tag edges "1 px dotted", changed by D-1167) | changed: R244 | FR-GRP-01 AC-51 |
| FR-GRP-08 AC-2 (the `Tags` connection toggle; Faktury with `Tags` off) | changed: the toggle part goes | FR-GRP-08 AC-7 |
| FR-LNK-12 AC-9, AC-15, AC-21 (the ring as a circle 5 px outside; 44 px in the panel) | changed: R242's marks | FR-LNK-12 AC-22 |
| FR-LNK-12 AC-17 ("In List, rows follow…") | changed: the List sentence goes | — |
| FR-SYN-06 AC-38, AC-39 ("toggles every type and kind", `Show everything`) | changed: types only | FR-SYN-06 AC-62 |
| FR-SYN-06 AC-40, AC-41 ("switching `Graph` / `List`") | changed: that step goes | FR-SYN-06 AC-62 |
| FR-FMT-07 AC-27 (`update` of `Lidé: schůzky` with kinds `[embed, tag]`; `save` with three lines) | changed: `expected-gr/unknown-keys-after-update.yml`, `-after-save.yml` | FR-GRP-02 AC-39, AC-40 |
| FR-UX-03 AC-20 (`Graph: Show as list` / `Show as graph` not in G1) | changed: never in the registry | FR-UX-03 AC-64 |
| FR-UX-03 AC-21 (`Show everything` reachable) | changed: that control goes | — |
| FR-UX-03 AC-28 (`Show as list` / `Show as graph` listed; R122's controls) | changed: those parts go | FR-UX-03 AC-64 |
| FR-UX-03 AC-30 (the List by keyboard) | retired | — |
| FR-UX-03 AC-31 (⇧Tab from Plán to `List`; "In List, Tab…") | changed: ⇧Tab to the trigger | FR-UX-03 AC-64 |
| FR-UX-03 AC-35 ("on a List row"), AC-36 (the `View` switch), AC-37 (`Show as list`, the List), AC-38 (`List`, the tree steps) | changed: those parts go | FR-UX-03 AC-64 |
| FR-UX-08 AC-2, AC-13 (`Switch the view to List …`) | changed: R246's text | FR-UX-08 AC-33 |
| FR-UX-08 AC-5…AC-8, AC-10…AC-12 (the switch, the tree, List states and rows) | retired | FR-UX-08 AC-33 |
| FR-UX-08 AC-9, AC-15 [manual] (switching to List) | changed: that step goes | FR-UX-08 AC-35 |
| FR-UX-05 AC-15, AC-16, AC-17, AC-18 (`--edge`, the List, the `View` switch) | changed: those parts go | FR-UX-05 AC-33 |
| NFR-OTH-02 AC-12, AC-13, AC-14, AC-15 (exact key sets with the removed keys) | changed: R246's sets | NFR-OTH-02 AC-31 |
| Fixtures: `tests/fixtures/graph-presets/expected/created.yml`, `unknown-keys-after-update.yml`, `unknown-keys-after-save.yml`; the graph vault README's filter scenarios d, e, f | superseded by `expected-gr/` (the old files stay until the build commit removes them with `Fixture-Change:`); d, e, f describe no reachable state | FR-GRP-02 AC-39, AC-40 |

Expected not to change: FR-GRP-01 AC-2, AC-6, AC-7, AC-9…AC-14, AC-21…AC-27, AC-29…AC-31, AC-33…AC-36, AC-38…AC-42, AC-44, AC-48, AC-50; FR-GRP-02 AC-1, AC-2, AC-9, AC-11, AC-15, AC-19, AC-22…AC-24, AC-31, AC-33; FR-GRP-06 AC-1…AC-9, AC-11, AC-12; FR-GRP-08 AC-3…AC-6; FR-SYN-02 AC-8; FR-SYN-03 AC-22…AC-25; FR-UX-03 AC-22…AC-27, AC-29, AC-32…AC-34; FR-UX-08 AC-1, AC-3, AC-4, AC-14; NFR-PERF-11 AC-1…AC-3; NFR-POR-01 AC-3; FR-STO-06 AC-1; FR-FMT-12 AC-7.

## Trace (part four): requirement → criteria

| Requirement | Criteria | Decisions and open points |
| --- | --- | --- |
| FR-GRP-01 | AC-51…AC-56 (6) | D-2832, D-2833, D-2835, D-2836, D-2845, D-912, D-913; AP-2264…AP-2266, AP-2269 |
| FR-GRP-02 | AC-36…AC-41 (6) | D-2831, D-2832, D-2837; AP-2269 |
| FR-GRP-03 | AC-10 (1) | D-2832; AP-2260 |
| FR-GRP-05 | AC-7…AC-11 (5, one manual) | D-2832, D-2834, D-2836; AP-2261…AP-2263 |
| FR-GRP-07 | AC-5, AC-6 (2) | D-2832, D-975 |
| FR-GRP-08 | AC-7 (1) | D-909, D-2837; AP-2263 |
| FR-LNK-12 | AC-22 (1) | D-917, D-1164; AP-2267 |
| FR-UX-08 | AC-33…AC-35 (3, one manual) | D-2832, D-916; AP-2268, AP-2269 |
| FR-UX-03 | AC-64 (1) | D-918, D-2832 |
| FR-SYN-06 | AC-62 (1) | D-2831; AP-2268 |
| FR-FMT-07 | AC-43 (1) | D-2831 |
| FR-UX-05 | AC-33 (1) | AP-2260 |
| NFR-OTH-02 | AC-31 (1) | AP-2269 |

**30 new criteria** (28 automated, 2 manual). T1: FR-GRP-02 AC-39, AC-40, FR-SYN-06 AC-62, FR-FMT-07 AC-43.

## Points for the owner (part four; AP-2260…AP-2271)

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2260 | **The accent and "dim to 25 %".** D-2832 says hover or selection draws the node's edges "in the accent" and dims "everything else to 25 %". Board C2 draws highlighted edges in `--link` at 0.85 opacity and 1.4 px, and dimmed edges at about 0.07. D-1178 made the selection colour `--hl`. The centre's "accent ring" has no token either. | The accent is `--hl` (as D-1178 and the hover ring); highlighted edges `--hl`, `stroke-opacity` 0.85, 1.4 px (board C2); "25 %" is an element `opacity` of 0.25 on every dimmed node (with its label) and edge, on top of the edge's own tier opacity (so a dimmed `rest` edge shows at about 0.055, close to the board's 0.07); the centre ring is 1.5 px `--hl`. | `--link` as drawn; dimmed edges at a fixed 0.25 stroke opacity (brighter than the board); highlighted edges 1 px. | R242, R244, FR-GRP-03 AC-10, FR-UX-05 AC-33 |
| AP-2261 | **Labels and zoom.** D-2832: a hidden label "shows on hover or at zoom ≥ 150 %"; board C1: "Zoom ≥ 150 % shows every label that then fits". Whether label text scales with the zoom isn't said; if it scaled, zooming wouldn't make a label fit. | Labels keep 11.5 px on screen at every zoom; the overlap rule runs at the current zoom at every zoom, so zooming in reveals the labels that then fit (board C1). No separate 150 % switch. | At ≥ 150 % every label shows, overlapping or not; labels scale with the zoom and the rule runs once per layout. | R243, FR-GRP-05 AC-9, AC-10 |
| AP-2262 | **Rank details, the centre's cut, characters.** D-2832 orders "centre, selected and hovered with their neighbours, depth 1, then by degree" without the order between selected and hovered or ties, and cuts at 22 (depth 1) or 18 (deeper), not saying the centre's length or what a character is. | R243's ranks: centre; selected and its neighbours; hovered or focused and its neighbours; depth 1; the rest; ties by vault-wide degree, depth, sort key. The centre cuts at 22, as depth 1 (depth 0–1 share their style). A character is a grapheme cluster of the NFC title, so `é` written in NFD counts once. | The centre's label is never cut; hovered before selected; code points instead of grapheme clusters. | R243, FR-GRP-05 AC-9, AC-10 |
| AP-2263 | **Tag pills in the new rules.** The plan keeps pills (D-909); D-2832 says "every node a 10 px dot" above 14 and counts "drawn nodes". | Pills stay pills at every count with R113's / R114's heights and colours; they count toward the 14; their text is part of the mark, not a label, so the label rule doesn't hide it. | Above 14, tags become dots in their tag colour with the name in the hover label; pills don't count toward the 14. | R242, R243, FR-GRP-08 AC-7 |
| AP-2264 | **Sizes in the panel.** D-2832 gives one set of sizes; G2's panel had its own scale (D-1031: centre 52, 34 / 26 px). Board D1 draws the panel 340 px wide with the new marks. | The panel draws R242's sizes in layout units; its first-paint fit (scale ≤ 100 %, 12 px margin) stays, so a large graph is drawn smaller. R114's panel scale goes. | A panel scale of its own (for example 0.85 × R242). | R242, FR-GRP-01 AC-56 |
| AP-2265 | **The ring.** D-2835 puts depth 1 on a ring up to 14 nodes; the start, direction, order and the place of deeper nodes aren't said. | R121's node order (depth, degree descending, sort key), the first at the top, clockwise, evenly spaced; deeper nodes (when the total is ≤ 14) placed by the force layout outside the ring with the ring held. A live update that adds a depth-1 node re-spaces the ring (positions change; FR-GRP-01 AC-20's "keep their positions" holds only above 14). | Order by title or by type; deeper nodes on a second ring. | R245, FR-GRP-01 AC-20, AC-52 |
| AP-2266 | **Overlapping marks.** "More room" and stronger repulsion don't promise that marks never overlap; a test needs a rule. | No two marks closer than 2 px (a collide force in the layout). | No rule; overlaps allowed in dense graphs. | R245, FR-GRP-01 AC-54 |
| AP-2267 | **The hover ring on the new marks.** R120 draws a circle 5 px outside a node (a rounded rectangle 4 px outside a pill); tiles are rounded squares and dots are 10 px. | A tile gets a rounded square 5 px outside it; a dot a circle 5 px outside it; a pill unchanged; 2.5 px `--hl` and the animation as now. | A circle around every mark. | FR-LNK-12 AC-22 |
| AP-2268 | **Stored `view` and `hiddenKinds`.** D-2832 removes them; whether they are kept in `ui-state.json` isn't said. | Ignored on read and dropped by that view's next `ui_state_set`; reading them writes nothing. | Kept forever; removed at once on launch (one write). | R246, FR-UX-08 AC-33, FR-SYN-06 AC-62 |
| AP-2269 | **Texts that name the List, kinds or hidden labels.** `graph.canvas.help` points to the List; `graph.preset.saveNote` says "types and connection kinds"; the cap banner says "labels hidden". | `Use the arrow keys to move between nodes.`; `Saves the hidden types. Depth is not part of a preset.`; `Showing the {shown} most connected.` | Keep the banner's "labels hidden" when most labels are hidden; another help text. | R246, FR-GRP-01 AC-53, FR-GRP-02 AC-39, FR-UX-08 AC-33 |
| AP-2270 | **Edges between two depth-1 nodes.** D-2832: "centre ↔ depth 1 at 50 %, the rest 22 %". An edge such as Zápis–Rozpočet joins two depth-1 nodes. | It is "the rest": 22 %. | 50 %, as an edge inside the first ring. | R244, FR-GRP-01 AC-51 |
| AP-2271 | **AC-test changes for GR-1.** "Existing criteria GR-1 retires or changes" lists them. | Approve them as one decision; each changes in the build commit with the trailer named there. | Decide per test. | the listed tests |

---
---

# Part five: slice GP, graph polish (D-2911…D-2916)

Slice **GP** (plan `docs/archive/plans/gp-graph-polish-plan.md`; owner decisions D-2911…D-2916, BRD v1.388), the owner's feedback on 0.13.0's graph. Board `design/edit-note-page/GraphPanel.dc.html` A ("Depth in one click": `− Depth 1 +` and the filter button with the hidden-types count) and C (the node preview as a popover beside the panel). Where the board and a decision differ, the decision wins: board B still draws `Depth` and `Preset` in the popover, and every board draws a `Recenter` in the panel (AP-2296). Where neither decides, a point goes to the owner (end of this part) and the criterion names it.

**Status: approved, 2026-12-10.** The owner accepted AP-2293…AP-2299 and AP-2303…AP-2311 (end of this part) as recommended ("accepted"): D-2917…D-2932 (BRD v1.389). AC fixes AF-1…AF-3: D-2935 (BRD v1.390). AP-2300…AP-2302 are taken (D-2900…D-2902), so the numbering skips them. Criteria that depend on a point follow its recommendation and name it.

Decisions this part carries out:
- **D-2911**: the panel's toolbar reads `− Depth n +` and steps at once; a filter button with the hidden-types count opens a popover with the types and `Size nodes by links` only.
- **D-2912**: the layout fills the canvas (≥ 80 % of its width and height when the nodes need the room) and spaces nodes by their mark and label boxes; first-paint label targets.
- **D-2913**: no graph presets on the Mac or the phone; `.tegg/graph.yml` is never read or written and stays byte for byte; `graph_presets_get`, `graph_presets_apply` and the presets watcher event go.
- **D-2914**: each graph (panel, full view, phone) keeps its latest depth, hidden types and `Size nodes by links` on its machine, across restarts.
- **D-2915**: the full view's preview is the panel's popover beside the node, per the Object preview setting; no preview column, no narrow preview overlay; the canvas takes the column's width.

These withdraw D-907, D-1101, D-2831, D-3024, the preset rules of D-1080…D-1105 and the preset half of D-906, the preview column of D-988, and amend D-2835's spacing and R245's ring.

**Scope.** FR-GRP-01 (the panel's depth stepper, the layout, the full view's canvas), FR-GRP-02 (the panel's filters popover, no presets anywhere, `.tegg/graph.yml` left alone, the latest setup per graph), FR-GRP-03 and FR-GRP-06 (the full view's click and popover), FR-GRP-05 (the label targets), FR-LNK-12 (hover and Off in the full view), and GP's pieces of FR-SYN-03 / NFR-REL-02, FR-SYN-06, FR-FMT-07, FR-STO-07, AR-03, FR-UX-03, FR-UX-05, FR-UX-08 and NFR-OTH-02, on the Mac and, for the preset removal and the latest setup, on the phone (D-2916). Reference tables R252…R256.

**Out of scope:** the phone's layout targets and its preview sheet (AP-2299; the phone's layout follows the shared module, android-graph.md FR-GRP-01 AC-64); the Graph display on type pages (views.md part seven, AP-2299); the global graph (FR-GRP-04); tabs (D-970).

**Risk tiers.** GP removes the graph's only vault write.
- **T1, data loss:** any read-then-write, rewrite, rename, delete or creation of `.tegg/graph.yml` (or a temp file beside it) by any build of GP, also when the file is unreadable, newer, CRLF, NFD or changed by another program meanwhile; any other vault write from the graph. Criteria FR-GRP-02 AC-46, FR-FMT-07 AC-45, FR-SYN-06 AC-66, AC-67, FR-SYN-03 AC-50 are marked **(T1)** and check SHA-256, size, mtime and inode.
- **T2, silently wrong data:** a stepper that shows one depth and draws another; a count pill that counts something other than the listed hidden types; a latest setup restored into the wrong graph (panel into full view, one vault into another) or lost across a restart; a stored old preset that silently refilters; a popover that previews another node than the one selected or hovered.

**Test layers, clock and fixtures** as parts one to four, with D-1164's rule (`preview.mode = click` stored unless a criterion says otherwise) and "no stored state" meaning size by links on (D-2832).
- **Full view:** window 1,440 × 980 with the sidebar open. GP changes the canvas's width: it is no longer 820 px. "The canvas" is `W × 640` px, where `W` is the centre pane's content width minus the filter column's width and the gap between them, as measured from the DOM (FR-GRP-01 AC-73). The full view is Plán at depth 1 unless stated.
- **Panel:** graph-panel.md's test clock (panel 288 px, canvas 260 px wide and as tall as the tab panel leaves, ≥ 600 px at 1,440 × 980).
- **Phone:** android-graph.md's (L5p at 412 × 915 and 360 × 800; LA on the `pixel_7` AVD).
- **Measuring:** marks and labels as part four (`[data-node-mark]`, `[data-graph-label]`, `getBoundingClientRect()` on screen, `getBBox()` in layout units); "the first paint" is the `graph-ready` mark for a centre, depth or filter change, and "the first-paint scale" is the camera's scale at that mark.

| Layer | Files (proposal for the contract, `docs/contracts/v1-graph.md` §20) |
| --- | --- |
| L0 | a `tools/qa` source rule: no `graph.yml` and no `graph_presets` in product source (FR-GRP-02 AC-46) |
| L1 | `app/test/graph_gp_model.ac.test.ts` (the stepper's limits, the count pill, the fill measure, the ellipse, label footprints, the stored-state reader), `app/test/graph_gp_catalog.ac.test.ts` |
| L4 | `app/src-tauri/tests/ac_graph_gp_commands.rs` (the command sets without presets) |
| L5 | `app/webkit/graph_panel_gp.ac.test.ts` (stepper, filters popover, keys), `app/webkit/graph_gp_preview.ac.test.ts` (the full view's popover, hover, Off, hand-over), `app/webkit/graph_gp_layout.ac.test.ts` (fill, ring, labels, resize), `app/webkit/graph_gp_state.ac.test.ts` (no presets, `graph.yml`, latest setup) |
| L5p | `app/webkit/phone_graph_gp.ac.test.ts` |
| L6 | `app/e2e/graph_gp.ac.test.ts` |
| LA | `app/e2e-android/android_graph.ac.test.ts` (new cases) |

**Fixtures** (synthetic, D-50; nothing from a real vault, D-62):
- `tests/fixtures/vaults/graph/` unchanged, with its short names, the runtime hub and part four's runtime notes **Dvě otázky** and **Krátké eseje**.
- **Třicítka** (new runtime set, fixture README section "Třicítka (slice GP)"): `Pages/Třicítka/Třicítka.md` (title `Třicítka`) linking 29 runtime pages `Pages/Třicítka/Body porady o plánu NN.md` (`NN` = `01`…`29`, titles of exactly 22 characters, so none is cut). Třicítka at depth 1 draws exactly 30 nodes: the boundary of D-2912's full-view label target. Written into the temporary copy by the tests that name it, never committed.
- `tests/fixtures/graph-presets/` `valid.yml`, `unknown-keys.yml`, `entries.yml`, `invalid-yaml.yml`, `newer-version.yml` as inputs only: "with `valid`" means `valid.yml` copied to `.tegg/graph.yml` before the app opens the vault. The runtime variants of part two (a CRLF copy of `valid`, an NFD copy, a copy without the final newline, invalid UTF-8 bytes) and a 0-byte file are made the same way. Nothing in GP produces an expected output file (AP-2309).

---

## Reference tables (part five)

### R252. The panel's toolbar and filters popover (FR-GRP-01, FR-GRP-02; D-2911; board `GraphPanel` A; AP-2293…AP-2296, AP-2310)

Accessible names are catalog strings (R256) except type names (user content). Rows not listed are R114's (graph-panel.md) as changed by parts three and four.

| Part | Role / element | Name, content and rules |
| --- | --- | --- |
| Toolbar | the row above the canvas | in order: the depth stepper, the filter button, a spacer, `Open full view (⌘⇧G)` (D-1036). No `Recenter` (D-1035 kept, AP-2296). No element named `Depth and filters` |
| Depth stepper | `group` `Depth` (AP-2295) | `button` `Less depth` (a minus icon), the text `Depth <d>` in a `status` (`aria-live="polite"`), `button` `More depth` (a plus icon); tooltips equal to the names. At depth 1 `Less depth`, at depth 3 `More depth` is `aria-disabled="true"`, drawn with `--faint` and inert, and stays focusable (D-130). A press on an enabled button changes the depth by one at once: no popover, no dialog |
| Filter button | `button` `Filters` (`graph.filtersButton`), `aria-haspopup="dialog"`, `aria-expanded` | a funnel icon, then the **count pill** when `k` > 0 (AP-2293): `k`, the number of types in the popover's `Types` list that are unticked (unknown stored keys aren't counted, D-977), formatted with the region's grouping; `aria-description` `<k> types hidden` / `1 type hidden`; with `k` = 0 no pill and no description. Then a chevron. While open: `--link` border and `--hover` fill (board B) |
| Filters popover | `dialog` `Filters`, `aria-modal="false"`, 268 px wide (AP-2310) | in order: the fieldset `Types` (`All`, `None`, one `checkbox` per type as FR-GRP-02 AC-1, named `<Plural> <count>`), `checkbox` `Size nodes by links`, the note `Remembered for the panel; the full view keeps its own.`. No `Depth` radiogroup, no `Preset` row. Placed as R114's popover (right edge 8 px left of the panel's left edge, top at the button's top, 8 px inside the window). Focus on open: `All`. Esc or a click outside closes it and returns the focus to `Filters`. A change applies at once with the popover open |
| Hidden objects | — | The panel shows no `<n> hidden` objects count (AP-2294); the All hidden state keeps its texts (R115) |

### R253. The full view after GP (FR-GRP-01, FR-GRP-03, FR-GRP-06, FR-LNK-12; D-2915; AP-2297, AP-2303…AP-2308)

| Part | Rule |
| --- | --- |
| Columns | The filter column (R109) on the left, then the canvas to the centre pane's content edge. No `complementary` `Preview`, no element in the column's place, at any window width. Below 960 px of centre-pane width the `Filters` button and its popover stay (D-988); no preview overlays the canvas from the right |
| Toolbar | unchanged: the `Depth` group with `1`, `2`, `3` (AP-2297), the `<n> hidden` status, `Recenter`; zoom buttons and the hint line as before (R120's hints by mode) |
| Node preview | slice P's popover (`dialog` `Preview: <title>`, `host.placement = 'popover'`), the content of the panel's (graph-panel.md FR-GRP-06 AC-6, with slice OC's card), ending with `Center graph here` and `Open` (AP-2304; no `In full graph`). One preview at a time |
| Placement (AP-2305) | Beside the node: its box doesn't intersect the node's mark box; 8 px (± 1) between the mark's box and the popover on the side it opens; to the right of the mark when it fits, else to the left; its top at the mark's top, kept 8 px inside the window; slice P's standard size (380 px wide, content up to 480 px, or the stored size, D-922). While the camera pans or zooms the popover moves with its node (re-placed within one frame of each camera change, ± 1 px); when the node's mark leaves the canvas's visible rectangle, it closes and the selection clears |
| Opening, by mode | Click mode: a click on a node selects it (R244 highlight) and opens its popover. Hover mode: resting on a node for the delay (`preview.hoverDelay`, 1,000 ms with nothing stored) fills the ring (R120, part four's marks) and opens the popover with `origin: 'hover'` and no selection; a click opens the object. Off: a click opens; no hover popover. ⌥Space on the focused node opens it in every mode (D-928) |
| Closing | Esc, `Close preview`, a click outside the popover (empty canvas, filter column, toolbar, heading), a route change (`Open`, `Center graph here`, `Recenter`, Back), the node no longer drawn (a filter change, a live update): each closes it and clears the selection. A hover popover hides 300 ms after the pointer has left both its node and the popover, unless the pointer returns to either; at once on Esc, a click on empty canvas, a key press with the focus in the graph, any wheel or pinch over the canvas, or a drag pan (AP-2306: the panel's rule, R126; D-1101's canvas-and-column rule is withdrawn). A click inside its header, strip or body opens the object (D-1165) |
| Focus (AP-2308) | A click, ⏎ (click mode) or ⌥Space moves the focus into the popover (D-924, as the panel, D-1131); Esc returns it to the node with the selection cleared; a second Esc moves it to the `h1` (D-1096). Hover never moves the focus |
| Hand-over (AP-2307) | From the panel (`Open full view`, `In full graph`, ⌘⇧G with the panel on Graph): the handed-over node is selected and its popover opens beside it after the first paint, in every mode, as ⌥Space would; nothing is written (D-1037) |
| Canvas size changes (AP-2303) | A change of the canvas's size (window resize, sidebar toggle, panel width drag) keeps the positions on screen while it lasts; 150 ms after the last change the layout runs again for the new size (seeded, no `graph_neighbourhood`), the selection and an open popover stay (re-placed), the camera returns to the first-paint fit; nodes move to the new layout at once under Reduce motion, else over at most 300 ms |

### R254. The layout's room (FR-GRP-01, FR-GRP-05; D-2912, D-913, D-2835; AP-2298, AP-2299)

| Rule | What a test checks |
| --- | --- |
| Fill | With **5 or more** drawn nodes, at the first paint: the union of every `[data-node-mark]` box and every shown `[data-graph-label]` box is at least 80 % of the canvas's width and at least 80 % of its height, and lies inside the canvas with the view's fit margin (24 px full view, 12 px panel). Measured on screen, at the first-paint scale (AP-2298). In the panel below 288 px only the height binds (D-2937 BP-3); in the panel up to 288 px a ring-only graph (the centre and its depth-1 ring) needs at least 75 % of the width, its height still 80 % (D-2939). With 4 or fewer drawn nodes no fill is required; the ring's radii follow the same rule as with 5 (they depend on the canvas and the depth-1 footprints, not on the count; D-2935) |
| Ring (amends R245) | Up to 14 drawn nodes, the depth-1 marks sit on an **ellipse** centred on the centre's mark: mark centre k at (cx + rx·cos θk, cy + ry·sin θk) with θk = −90° + k·360°/n (k = 0 … n−1 in R121's order, clockwise from the top), one `rx` and one `ry` for all k (± 1 px, layout units). `rx` and `ry` follow the canvas's width and height less the widest depth-1 footprint (mark and label box), times a fixed share when deeper nodes are drawn; they don't depend on the count (AP-2298; D-2935). Deeper nodes (when the total is still ≤ 14) lie outside it: ((x−cx)/rx)² + ((y−cy)/ry)² > 1 |
| Above 14 | Force-directed (d3-force), the centre pinned at the canvas's centre (± 0.5 px), seeded (D-913); the forces use the canvas's size, so the fill rule holds |
| Label room | Each node's footprint for spacing is its mark box joined with its label box (the label laid out with R243's cut, shown or not); since slice GS, in dot mode a node other than the centre has its mark box alone (graph-spread.md R276, D-3401). At the first paint of a graph in R254's target lists, no shown label's box intersects another node's mark box, and no two shown labels intersect (R243) |
| Full-view label target | At 1,440 × 980, for each graph of **up to 30 drawn nodes** in this list, the first-paint scale is exactly 1 (100 %) and every `[data-graph-label]` has `data-label-shown="true"`: Plán at depths 1, 2, 3; Plán at depth 1 with Dvě otázky; Plán at depth 2 with Krátké eseje; `#účty` at depths 1, 2; Den at depths 1, 2; Rozpočet at depth 1; Paprsek 01 at depth 1; Uzel 01-a at depths 1 (17) and 2 (21); Třicítka at depth 1 (30) (AP-2299) |
| Panel label target | At 288 px (canvas 260 px), for each graph in this list, the first-paint scale is exactly 1 and every node with `data-depth="1"` has `data-label-shown="true"`: Plán at depths 1, 2, 3; Rozpočet at depth 1; `#účty` at depth 2; Den at depth 2; Paprsek 01 at depth 1; Uzel 01-a at depths 1 and 2 (AP-2299) |
| Too small | Outside those lists (Rozcestník, Široký, Třicítka in the panel, narrow windows) R243's priority rule decides, as part four |
| Stable | Two page loads at the same canvas size give the same positions (± 0.01 px). A live update keeps the other nodes' positions above 14 drawn nodes (FR-GRP-01 AC-20) and re-spaces the ring up to 14 (AP-2265); the fill rule is checked at first paints only |

### R255. What goes, and the stored state (FR-GRP-02, FR-STO-07, AR-03; D-2913, D-2914; AP-2309)

| Removed | Where |
| --- | --- |
| The preset control, its menu `Presets`, `Save as new preset…`, `Update`, `Revert`, `Rename…`, `Delete…`, the Save dialog, the rename field, the delete confirm, the alerts, `· modified` | the full view's filter column and `Filters` popover (R119), the panel (R125), the phone's `Depth and filters` sheet (RA28) |
| `Graph: Apply preset…`, `Graph: Save as new preset…`, `Graph: Update preset`, `Graph: Revert preset`, `Graph: Rename preset…`, `Graph: Delete preset…` (`graph.preset.*`) | the registry (R123, R127), the phone's command list (`PHONE_HIDDEN_COMMANDS` no longer needs them); the phone's `phone.graph.preset` and `phone.graph.preset:<n>` (D-2935) |
| The commands `graph_presets_get`, `graph_presets_apply`, the presets watcher event | every command set (macOS, Android, group O), capabilities and handlers |
| The panel's `Depth and filters` trigger and its `Depth` radiogroup | the panel (R114), replaced by R252 |
| The full view's `Preview` column, its empty states and the narrow preview overlay | the full view (R109), replaced by R253 |

**Stored state** under `vaults[<vault path, NFC>].graph`: `full` and `panel` on the Mac, `full` on the phone (D-3013); each holds at most `depth`, `hiddenTypes`, `sizeByLinks` (D-2914). A stored `preset` key (from G3) is ignored on read: the view shows its stored `hiddenTypes` as they are, and the view's next `ui_state_set` drops `preset` (AP-2309, as D-2855 did for `view` and `hiddenKinds`). Reading state writes nothing.

### R256. Strings (catalog keys, English text; NFR-OTH-02)

New keys:
- `graph.panel.lessDepth` `Less depth` · `graph.panel.moreDepth` `More depth`
- `graph.panel.depthValue` `Depth {depth}`
- `graph.panel.typesHidden` `{count} types hidden` (plural forms; `1 type hidden`)

Reused: `graph.depth` `Depth` (the stepper's group), `graph.filtersButton` `Filters` (the button and the popover's name), `graph.panel.filtersNote`, `graph.types`, `graph.types.all`, `graph.types.none`, `graph.sizeByLinks`, `graph.centerHere`, slice P's `Open` and `Close preview`, `graph.preview.connections`, the D-982 phrases.

Removed: every `graph.preset.*` key of R124 and part four, `cmd.graph.applyPreset`, `cmd.graph.savePreset`, `cmd.graph.updatePreset`, `cmd.graph.revertPreset`, `cmd.graph.renamePreset`, `cmd.graph.deletePreset`, `graph.panel.trigger`, `graph.panel.triggerHidden`, `graph.preview.empty`, `graph.preview.emptyNote`, `graph.preview.emptyHover`, `graph.preview.emptyHoverNote`, `graph.preview.emptyOff`, `graph.preview.emptyOffNote`, `cmd.phone.graph.preset` (D-2935). Kept for the phone: `graph.panel.filters` `Depth and filters` (its sheet), `graph.preview.label` `Preview` (its sheet).

---

### FR-GRP-01 Depth in one click, the room, the wider canvas (adds to AC-1…AC-66)

- **AC-67** **The panel's depth stepper (R252; D-2911; T2).** On Plán's note with the panel on Graph and no stored state:
  1. The toolbar holds, in order, the `group` `Depth` (`Less depth`, the status `Depth 1`, `More depth`), `Filters`, and `Open full view (⌘⇧G)`; there is no element named `Depth and filters`, no `radiogroup` `Depth` and no `Recenter` in the tab panel.
  2. `Less depth` is `aria-disabled="true"` with its icon in `--faint`; pressing it sends no `graph_neighbourhood` and no `ui_state_set`, and the status stays `Depth 1`.
  3. One press on `More depth`, with no dialog or popover appearing, shows `Depth 2`, sends exactly one request `{ centre: "Pages/Plán čtvrtletí.md", depth: 2, hiddenTypes: [], cap: 60, showAll: false }`, draws 19 nodes and 21 edges with the footer `19 objects · click a node to preview`, and writes `graph.panel.depth: 2` in one `ui_state_set`; `graph.full` is neither written nor created.
  4. A second press shows `Depth 3` (22 nodes, 25 edges) and makes `More depth` `aria-disabled`; a third press does nothing (no request, no write). Two presses on `Less depth` return to `Depth 1` (10 nodes).
  5. Three presses on `More depth` within 200 ms from depth 1 end on `Depth 3` with the depth-3 graph drawn; answers for depth 2 are dropped (FR-GRP-01 AC-9's rule); at most one `ui_state_set` per press that changed the depth.
  6. With the focus on Plán's node, `+` and `−` zoom the canvas (× 1.25, ÷ 1.25) and never change the depth (D-916); the status text is unchanged.
  7. On Rozcestník, `More depth` from depth 1 shows `Depth 2` and the Too many state (`161 objects at depth 2`, `Depth 1 · 41`); both stepper buttons are enabled there, and `Depth 1 · 41` sets the status to `Depth 1`.

  *(L5; L1 for the limits)* Test: `fr_grp_01_ac67_panel_depth_stepper`
- **AC-68** **The stepper and `Filters` in the panel's states (R115, R252).** `Less depth`, `More depth` and `Filters` are all `aria-disabled` on Osamělá (No links), on `new/page` and `daily/2026-10-30` (No file, with `Open full view` too, and no `graph_neighbourhood`), and after Plán is moved to `.trash/` (Deleted); they are enabled (within the depth limits) in the Graph, All hidden, Loading and Too many states. While loading (the fake core answers after 800 ms), `More depth` sends a new request and only its answer is drawn. When another program adds `[[Shrnutí]]` to Osamělá, the stepper and `Filters` are enabled within 2 s. *(L5)* Test: `fr_grp_01_ac68_stepper_and_filters_in_panel_states`
- **AC-69** **The drawing fills the canvas (R254; D-2912; AP-2298; T2).** At the first paint, the union of mark boxes and shown label boxes covers at least 80 % of the canvas's width and 80 % of its height, and lies inside it with the fit margin, for:
  1. the full view at 1,440 × 980: Plán at depths 1, 2, 3; `#účty` at depth 2; Den at depth 2; Rozpočet at depth 1; Paprsek 01 at depth 1; Uzel 01-a at depths 1 and 2; Třicítka at depth 1; Rozcestník at depths 1 and 2 (the hub generated);
  2. the panel at widths 240, 288 and 480 px: Plán at depths 1, 2, 3; Rozpočet at depth 1; Uzel 01-a at depths 1 and 2; Rozcestník at depth 1. Below 288 px only the height binds (≥ 80 %, inside the margin vertically; D-2937 BP-3). In the panel at 288 px wide, a ring-only graph (the centre and its depth-1 ring: Plán, Rozpočet, Uzel 01-a and Rozcestník at depth 1) needs at least 75 % of the width; its height stays at 80 % (D-2939). The full view keeps 80 % both ways.
  With 4 or fewer drawn nodes (Den at depth 1: 3; Graf at depth 1: 2) no fill is required, and the neighbours sit on the ellipse of AC-70 (one `rx`, one `ry`, ± 1 px) and the radii are those R254's ring rule gives for that canvas and those depth-1 footprints (the same rule as with 5 or more nodes; D-2935).

  *(L1 for the measure on the real layout; L5)* Test: `fr_grp_01_ac69_drawing_fills_the_canvas`
- **AC-70** **The ring follows the canvas's shape (R254; D-2912, D-2835; AP-2298).**
  1. Plán at depth 1 in the full view: the 9 depth-1 mark centres are at (cx + rx·cos θk, cy + ry·sin θk) with θk = −90° + k·40°, k = 0…8 in R121's order (Rozpočet at the top, then Zápis, Shrnutí, `#účty`, Den, `#nápad`, Graf, Recept, Úkol clockwise), one `rx` and one `ry` (± 1 px, layout units).
  2. In the panel at 288 px (canvas 260 px wide, ≥ 600 px tall) the same holds with `ry` > `rx`; in the full view, `rx` > `ry`.
  3. Plán at depth 2 with the Tags type hidden (14 nodes): the 7 depth-1 nodes are on an ellipse as in 1 (θk = −90° + k·360°/7), and Jana, Výdaje, Petr, Smlouva, Bez hlavičky and Chybná each give ((x−cx)/rx)² + ((y−cy)/ry)² > 1.
  4. Den at depth 1: Plán at θ = −90° and Nákup at θ = 90°.
  5. Another program adding `Viz [[Plán čtvrtletí]].` to Osamělá re-spaces the ring to 10 at 36° steps within 2 s, on the same `rx` and `ry`.

  *(L1 with the real d3-force; L5)* Test: `fr_grp_01_ac70_ring_on_an_ellipse`
- **AC-71** **Spacing leaves room for the labels (R254; D-2912; T2).** At the first paint of each graph in R254's two target lists (full view and panel): no shown label's `getBoundingClientRect()` box intersects the mark box of another node; no two shown labels intersect; no two marks are closer than 2 px (AP-2266). For Rozcestník at depth 2 in the full view (labels can't all fit), FR-GRP-05 AC-10's invariants 1…3 hold and the centre's label is shown. The centre's mark centre is at the canvas's centre (± 0.5 px) in every case. *(L1 for the footprints; L2: for random results of 5…30 nodes and random titles of 1…40 characters on a 900 × 640 canvas, no shown label meets another mark; L5)* Test: `fr_grp_01_ac71_spacing_leaves_room_for_labels`
- **AC-72** **Seeded for each canvas size; resizing re-lays out (R253, R254; D-913; AP-2303).**
  1. Plán at depth 2 rendered twice at the same canvas size, in two page loads, gives the same position for every node (± 0.01 px), in the full view and in the panel at 288 px.
  2. In the panel, dragging its width from 288 to 480 px: while the drag lasts no node's on-screen offset from the centre changes (± 0.5 px); 150 ms (± 50 ms) after the drag ends the nodes take the layout of a fresh render at 480 px (± 0.01 px, layout units), the first-paint fit applies, AC-69 holds at 480 px, and no `graph_neighbourhood` is sent.
  3. With Rozpočet selected and its popover open in the full view, resizing the window from 1,440 × 980 to 1,200 × 900 keeps Rozpočet selected and its popover open, re-placed beside it (R253).
  4. Under `prefers-reduced-motion: reduce` the new layout appears at once (`getAnimations()` empty); otherwise no node is still moving 300 ms after the relayout starts.
  5. Positions are stored nowhere (no key in `ui-state.json`, no file).

  *(L1; L5)* Test: `fr_grp_01_ac72_seeded_per_size_and_relaid_on_resize`
- **AC-73** **The full view's canvas takes the column's width (R253; D-2915).**
  1. At 1,440 × 980 on Plán's graph: no element with `role="complementary"` named `Preview` exists, before or after a node is selected or previewed; the canvas's right edge is the centre pane's content edge (± 1 px); its width is the centre pane's content width minus the filter column's width and the gap between them (± 1 px); its height is 640 px (± 1 px).
  2. The toolbar still holds the `Depth` group with `1`, `2`, `3` (AP-2297), the hidden status and `Recenter`; the zoom buttons sit at the canvas's bottom right and the hint at its bottom left.
  3. At 800 × 500: the filter column is hidden and the `Filters` button opens it as a popover (D-988, unchanged); the canvas takes the centre pane's full content width (± 1 px); a click on Rozpočet opens the popover of FR-GRP-06 AC-17 beside its node and no element slides in from the right edge; the canvas's size doesn't change when a node is selected.

  *(L5)* Test: `fr_grp_01_ac73_canvas_takes_the_column_width` *(changed by D-3155: no filter column, so the canvas takes the whole content width at every window width)*

### FR-GRP-02 The panel's filters, no presets, the latest setup (adds to AC-1…AC-43)

- **AC-44** **The filter button and its types-only popover (R252; D-2911; AP-2293, AP-2310; T2).** On Plán's note with the panel on Graph:
  1. With no hidden type, `Filters` shows no count pill and has no `aria-description`.
  2. Pressing it opens the `dialog` `Filters` left of the panel (right edge 8 px left of the panel's left edge ± 1 px, top at the button's top), with `aria-expanded="true"`, the focus on `All`, and in order: the `Types` fieldset with FR-GRP-02 AC-1's rows and depth-1 counts (`Pages 2`, `Tasks 1`, `Quick Notes 0`, `Daily Notes 1`, `Cesty 0`, `Osoby 0`, `Projekty 1`, `Schůzky 1`, `Images 1`, `PDFs 0`, `Tags 2`, `recept 1`), `Size nodes by links`, and the note `Remembered for the panel; the full view keeps its own.`. It holds no `radiogroup`, no element named `Depth`, no text starting with `Preset`.
  3. Unticking Tags redraws behind the open popover (8 nodes, 8 edges), shows the pill `1` and the description `1 type hidden`, and writes `graph.panel.hiddenTypes: ["tag"]` in one `ui_state_set`. Unticking Projekty too shows `2` and `2 types hidden`. The depth status stays `Depth 1`; no `<n> hidden` objects text appears in the panel (AP-2294).
  4. `None` shows the pill `12` (every listed type) and the All hidden state; `All` removes the pill.
  5. With `graph.panel.hiddenTypes: ["tag", "kniha"]` stored and no `kniha` type, the pill shows `1`; `kniha` stays in the stored list after the next change (FR-GRP-02 AC-5's rule). After creating `.tegg/types/kniha.yml` at runtime, the pill shows `2` within 2 s, with no write.
  6. Esc, or a click on the note, closes the popover and returns the focus to `Filters` (`aria-expanded="false"`).

  *(L5; L1 for the count)* Test: `fr_grp_02_ac44_filter_button_and_types_popover`
- **AC-45** **No presets anywhere on the Mac (R255; D-2913; T2).** With `valid` as `.tegg/graph.yml`:
  1. The full view's filter column holds exactly the fieldset `Types` and `Size nodes by links`, in that order; the `Filters` popover at 800 × 500 the same; the panel's `Filters` popover as AC-44. None of them, nor anything else on `graph/<path>` or the note page, holds a `Preset` label, a button whose name starts with `Preset:`, a `menu` `Presets`, a `menuitemradio`, the text `· modified`, `Update`, `Revert`, `Save as new preset…`, or a preset name from `valid` (`Bez štítků`, `Jen vztahy`, `Lidé a schůzky`).
  2. Hiding and showing types in either view never shows `modified` anywhere.
  3. The palette, on `graph/<path>` and on a note with the panel on Graph, lists no command whose title contains `preset` (case-insensitive); the registry has no id starting with `graph.preset.`.

  *(L1 for the registry; L5)* Test: `fr_grp_02_ac45_no_presets_on_the_mac`
- **AC-46** **`.tegg/graph.yml` is never read or written (R255; D-2913; T1).**
  1. **Source:** no file under `app/ui/src/`, `app/src-tauri/src/` or `crates/*/src/` contains the text `graph.yml` or `graph_presets`; `app/ui/src/graph/presets.ts` and `PresetControl.tsx` don't exist. *(L0)*
  2. **Commands:** `graph_presets_get` and `graph_presets_apply` are in no command set, capability or handler (AR-03 AC-18); invoking either from the main webview returns an unknown-command error and has no effect. *(L4; L5)*
  3. **Calls:** with each of `valid`, `unknown-keys`, `entries`, `invalid-yaml`, `newer-version` and with no file, opening the full view and the panel on Plán, changing depth and types in both, and previewing a node records no IPC call other than the graph's `graph_neighbourhood`, `embed_load`, `ui_state_get` and `ui_state_set` and the app's usual reads (the fake core's call log, compared with the same session without the file: equal). *(L5)*
  4. **Bytes:** in the built app, `.tegg/graph.yml` (`valid`) keeps its SHA-256, size, mtime and inode through that session and a relaunch; with no file, no `.tegg/graph.yml` and no `.graph.yml.*.tegg-tmp` exists at any point. *(L6)*

  Test: `fr_grp_02_ac46_graph_yml_never_read_or_written`
- **AC-47** **The phone's sheet without presets (R255; D-2913, D-3013; T1).** On the phone with `valid` as `.tegg/graph.yml`, on Plán's graph:
  1. `Filters` opens the `dialog` `Depth and filters` holding, in order, `Depth` (`1`, `2`, `3`), the fieldset `Types` (`All`, `None`, FR-GRP-02 AC-1's rows), `Size nodes by links`, and `Close` in its head; no preset row, no `button` named `Preset: …`, no `menu`, no text `· modified`.
  2. Unticking Tags shows the subtitle `Plán čtvrtletí · 8 objects · 2 hidden` and writes one `ui_state_set` with `graph.full.hiddenTypes: ["tag"]` and no `preset` key.
  3. System Back closes the sheet, then the preview sheet, then leaves the route (RA29 without the preset menu step).
  4. `__TEGG_TEST__.run('graph.preset.apply')` reports an unknown command and changes nothing.
  5. The fake core (L5p) and the IPC log (LA) record no `graph_presets_get` or `graph_presets_apply`; `.tegg/graph.yml` keeps its SHA-256, size, mtime and inode (LA).

  *(L5p; LA once for the file and the IPC log)* Test: `fr_grp_02_ac47_phone_sheet_without_presets`
- **AC-48** **Each graph keeps its latest setup, separately, across restarts (R255; D-2914, D-906, D-905, D-1037; AP-2309; T2).** In the built app, no stored state, the graph vault:
  1. On Plán's note, in the panel: `More depth` (depth 2), Tags unticked, `Size nodes by links` unticked. `graph.panel` = `{ depth: 2, hiddenTypes: ["tag"], sizeByLinks: false }`; no `graph.full` exists.
  2. With the panel closed, `Open graph` opens the full view at depth 1 with every type shown and size on; choosing `3` and unticking Projekty writes `graph.full` with `depth: 3`, `hiddenTypes: ["projekt"]`; `graph.panel` is unchanged.
  3. After quitting and relaunching on Plán's note: the panel shows `Depth 2`, the pill `1`, Tags hidden, sizes `default`; ⌘⇧G with the panel on Graph opens the full view at depth 2 (the hand-over, D-905) with Projekty hidden and Tags shown (its own filters); Back, then ⌘\ and `Open graph`, opens it at depth 3. The hand-over wrote nothing (D-1037).
  4. A second vault opened in the same app starts both views at depth 1 with no hidden type.
  5. With `graph.full` = `{ depth: 2, preset: "Bez štítků", hiddenTypes: ["tag", "kniha"] }` and `graph.panel` = `{ preset: "Jen vztahy" }` stored and `valid` present: the full view opens at depth 2 with Tags hidden (its stored types, not refiltered from any file) and the panel at depth 1 with nothing hidden; opening writes nothing; the first change in each view writes that view's entry without `preset` and leaves the other view's entry as it was.
  6. On the phone (LA): depth 2, Tags hidden and size off survive `am force-stop` and a cold start (android-graph.md FR-GRP-01 AC-61, FR-GRP-02 AC-42, FR-GRP-07 AC-7 hold), with no `preset` key stored.

  *(L5; L6 for the relaunch; LA for the cold start)* Test: `fr_grp_02_ac48_latest_setup_per_graph_across_restarts`

### FR-GRP-03 A click in the full view (adds to AC-1…AC-13)

- **AC-14** **Click selects, highlights and opens the popover (R253; D-2915).** In click mode, on Plán's full view at depth 2:
  1. A click on Rozpočet sets `data-selected`, gives FR-GRP-03 AC-10 (1)'s highlight, and opens `Preview: Rozpočet 2027` beside its node; no route change, no `nav_opened`, no write.
  2. A click on Jana moves the selection and the highlight and replaces the popover with `Preview: Jana Nováková` beside Jana's node (exactly one `dialog` whose name starts with `Preview:`).
  3. A click on empty canvas closes the popover and removes every `data-selected`, `data-dimmed` and `data-highlighted`.
  4. A double-click on Rozpočet opens `note/Projekty/Rozpočet 2027.md` with one `nav_opened`; Back shows the full view with nothing selected and no popover.
  5. A click on Plán (the centre) opens its popover with `Center graph here` `aria-disabled`; a double-click opens `note/Pages/Plán čtvrtletí.md`.

  *(L5)* Test: `fr_grp_03_ac14_full_view_click_selects_and_opens_the_popover`

### FR-GRP-05 Labels at the first paint (adds to AC-1…AC-12)

- **AC-13** **Every label up to 30 drawn nodes in the full view (R254; D-2912; AP-2299; T2).** At 1,440 × 980, for each graph of R254's full-view target list, the first-paint scale is exactly 1.000 and every `[data-graph-label]` has `data-label-shown="true"` (Třicítka: all 30, each reading `Body porady o plánu NN` uncut; Dvě otázky's `Dvě otázky před rozho…`). The same holds after `Fit to screen` and after a depth change that leads to a listed graph. *(L5)* Test: `fr_grp_05_ac13_every_label_up_to_thirty_nodes`
- **AC-14** **Every depth-1 label in the panel at 288 px (R254; D-2912; AP-2299; T2).** At the panel's default width (288 px, canvas 260 px), for each graph of R254's panel target list, the first-paint scale is exactly 1.000 and every node with `data-depth="1"` shows its label (for Uzel 01-a at depth 1, all 15 `List 01-a-NN` and Paprsek 01's). The centre's label is shown in every case. Except `#nápad` on Plán at depth 1 (D-2998): its label has no room beside Den's there, so R243's priority rule hides it; hovering or selecting the node shows it. *(L5)* Test: `fr_grp_05_ac14_every_depth_one_label_in_the_panel`
- **AC-15** [manual] **Design review.** The owner compares the built panel (the stepper at depths 1, 2 and 3, `Filters` with and without the pill, the popover open, a node popover) with board `GraphPanel` A and C, and the full view (the wider canvas, a click popover, a hover popover, Plán at depths 1 and 2, Třicítka) with boards `Graph` and `GraphRedesign`, in light and dark, and records each deviation as an issue or accepts it; and confirms that the labels can be read at the first paint. *(manual)*

### FR-GRP-06 The popover in the full view (adds to AC-1…AC-16)

- **AC-17** **The same popover as in the panel, beside the node (R253; D-2915; AP-2304, AP-2305).** In click mode, with Rozpočet selected on Plán's full view at depth 1:
  1. The `dialog` `Preview: Rozpočet 2027` (`data-preview-path="Projekty/Rozpočet 2027.md"`, not `aria-modal`) has the content of graph-panel.md FR-GRP-06 AC-6 (as slice OC left it): the type icon, the title, `Projekt · 6 connections`, `Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí`, the card's properties, the body `Rozpočet na příští rok.`, then `Center graph here` and `Open`; no `In full graph`. The content comes from `embed_load` (no `note_read`, no `nav_opened`).
  2. Its box doesn't intersect Rozpočet's mark box; the gap between them is 8 px (± 1) on the side it opens; it lies 8 px inside the window; it is 380 px wide (or the stored size, D-922).
  3. For a node in the canvas's right quarter (the test pans so that Rozpočet's mark is 100 px from the canvas's right edge), it opens on the left of the mark.
  4. `#účty`, `#nápad`, Den, Graf and Chybná preview with FR-GRP-06 AC-2's content in the popover; `#nápad` writes nothing.
  5. `Center graph here` centres as FR-GRP-01 AC-12 (a history entry, nothing selected, no popover); `Open` (or ⏎ in the popover) opens as FR-GRP-03 AC-2.

  *(L5)* Test: `fr_grp_06_ac17_full_view_popover_beside_the_node`
- **AC-18** **When the popover closes or moves (R253; D-1041, D-915; AP-2305).** With Rozpočet's popover open in the full view (click mode):
  1. Esc and `Close preview` close it, clear the selection and put the focus on Rozpočet's node; a click on the filter column, the toolbar or the heading closes it and clears the selection.
  2. Unticking Projekty closes it and clears the selection (Rozpočet is no longer drawn); a depth change that keeps Rozpočet drawn keeps it open, re-placed beside the node.
  3. A wheel of (0, 120) over the canvas pans it, and the popover moves with Rozpočet (its offset from the mark unchanged ± 1 px, within one frame); ⌘-wheel zoom keeps it beside the mark the same way; panning until Rozpočet's mark is outside the canvas's visible rectangle closes it and clears the selection.
  4. Another program changing Rozpočet's body to `Rozpočet na rok 2027.` updates it within 2 s; moving `Projekty/Rozpočet 2027.md` to `.trash/` closes it within 2 s and clears the selection.
  5. A route change (Back, `Recenter`, `Open graph` on another centre) closes it.

  *(L5)* Test: `fr_grp_06_ac18_full_view_popover_closes_and_follows_its_node`
- **AC-19** **The hand-over lands with the popover (R253; D-905, D-1037; AP-2307; T2).** On Plán's note with the panel at depth 1:
  1. In click mode, Rozpočet selected in the panel, `In full graph` opens `graph/Pages/Plán čtvrtletí.md` with Rozpočet `data-selected`, highlighted, and `Preview: Rozpočet 2027` open beside its node after the first paint; `Open full view` and ⌘⇧G do the same.
  2. In hover mode (400 ms stored), `In full graph` in Rozpočet's hover popover does the same (D-1143).
  3. `#nápad` selected: the full view selects the `#nápad` pill and opens its popover; nothing is written.
  4. With `graph.full.hiddenTypes: ["projekt"]`, the hand-over of Rozpočet selects nothing and opens no popover.
  5. Back returns to the note with the panel as it was, nothing selected; Forward shows the full view with Rozpočet selected and its popover open again. No hand-over writes `ui-state.json` (D-1037).

  *(L5)* Test: `fr_grp_06_ac19_hand_over_lands_with_the_popover`

### FR-LNK-12 Hover and Off in the full view (adds to AC-1…AC-23)

- **AC-24** **Hover: the ring, then the popover beside the node; the panel's grace (R253; D-917, D-1164; AP-2306).** With nothing stored (hover, 1,000 ms), on Plán's full view at depth 1:
  1. Resting the pointer on Rozpočet shows `[data-hover-ring]` around its tile with one running animation of 1,000 ms, and `Preview: Rozpočet 2027` opens beside its node 1,000 ms (± 50 ms, page clock) after the pointer stopped, not at 950 ms; no `embed_load` before then; no `data-selected`; the focus doesn't move; the hint reads `Hover to preview · click to open`.
  2. Moving from the node straight onto the popover within 300 ms keeps it; a click on its body opens `note/Projekty/Rozpočet 2027.md` (D-1165).
  3. Moving from the node onto empty canvas and resting there hides it 300 ms (± 50 ms) after the pointer left the node, unless it returns to the node or reaches the popover within that time.
  4. Resting on Zápis for the delay replaces it (one popover, beside Zápis).
  5. Esc, a click on empty canvas, a key press with the focus in the graph, a plain wheel, a ⌘-wheel, a pinch and a drag pan each hide it at once.
  6. With `{ mode: "hover", hoverDelay: 400 }` stored, the popover opens at 400 ms (± 50 ms).
  7. A click on Rozpočet opens its object (no popover, one `nav_opened`).

  *(L5)* Test: `fr_lnk_12_ac24_full_view_hover_popover_with_the_panels_grace`
- **AC-25** **Off and ⌥Space in the full view (R253; D-928; AP-943 = D-1103).** With `{ mode: "off" }` stored: a click on Rozpočet opens it; resting on it shows the hover highlight only (no ring, no popover, no `embed_load`); the hint reads `Click to open`; the full view shows no text `Previews are off` and no empty preview area. With the focus on Rozpočet's node, ⌥Space opens `Preview: Rozpočet 2027` beside it, with the footer `⌘↩ to open` (D-928), in Off, click and hover modes alike; Esc closes it and returns the focus to the node. *(L5)* Test: `fr_lnk_12_ac25_full_view_off_and_option_space`

### FR-SYN-03 / NFR-REL-02 Changes to `graph.yml` from outside (adds to AC-1…AC-49)

- **AC-50** **Nothing follows a change to `graph.yml` (D-2913; T1).** With Plán's full view open (and, in a second run, Plán's note with the panel on Graph) at depth 2 with Tags hidden: the helper process (L6) or the fake core with `vault:changed` (L5) in turn creates `.tegg/graph.yml` as `valid`, replaces it with `unknown-keys`, writes `invalid-yaml`, creates `.tegg/graph 2.yml`, and deletes `.tegg/graph.yml`. After each step, for 3 s: no `graph_neighbourhood` call is made, no node moves (± 0.01 px), the hidden types stay as they were, no alert, status or notice appears, and Tegg writes no file: after the run, each file holds exactly the helper's last bytes, mtime and inode, and the deleted one stays deleted. *(L5; L6 once with the helper process)* Test: `fr_syn_03_ac50_graph_yml_changes_from_outside_do_nothing`

### FR-SYN-06 GP writes nothing to the vault (adds to AC-1…AC-65)

- **AC-66** **The Mac's GP tour (T1).** In the built app on a copy of the graph vault with the hub and Třicítka generated, `unknown-keys` as `.tegg/graph.yml`, and `ui-state.json` holding `graph.full` = `{ depth: 2, preset: "Bez štítků", hiddenTypes: ["tag", "kniha"] }` and `graph.panel` = `{ preset: "Jen vztahy" }`, a tour that:
  - in the panel on Plán, Rozpočet, Osamělá and Rozcestník: steps the depth 1→2→3→2→1, opens `Filters`, toggles every type, `All`, `None`, `Show all types`, `Size nodes by links`, resizes the panel to 240 and 480 px;
  - hands over with `Open full view`, `In full graph` and ⌘⇧G, and goes Back;
  - in the full view: changes depth 1→2→3, toggles types, `Show all` on Rozcestník, previews every kind of node by click, by hover (1,000 ms), by ⌥Space in Off mode, clicks inside a popover, pans and zooms with a popover open, `Center graph here`, `Recenter`, `Open` and Back, resizes the window to 800 × 500 and back;
  - relaunches the app;

  leaves every vault file (`.tegg/graph.yml` included) byte-, mtime- and inode-identical and creates no file or folder (no `Tags/nápad.md`, no `Daily/2026-10-30.md`, no temp file). `ui-state.json` in the temporary Application Support is written only on a change of depth, types or size, never on opening a view, a hand-over or a relaunch, and always atomically (a new inode); the first write of each view drops its `preset`. A second run of the tour with no `.tegg/graph.yml` ends with none. *(L6; L5 counts write commands to the fake core: 0)* Test: `fr_syn_06_ac66_gp_tour_writes_nothing`
- **AC-67** **The phone's tour without presets (T1).** android-graph.md FR-SYN-06 AC-65's tour, without its preset steps, with `valid` and, in a second run, `unknown-keys` as `.tegg/graph.yml`, and a `ui-state.json` whose `graph.full` holds `{ depth: 2, preset: "Bez štítků", hiddenTypes: ["tag"] }`: the vault is untouched (`graph.yml` included), zero writes, no `graph_presets_get` or `graph_presets_apply` in the IPC log; `ui-state.json` is written only on a user change of depth, types or size, and its first write drops `preset`. *(L5p; LA)* Test: `fr_syn_06_ac67_phone_tour_without_presets`

### FR-STO-07 The latest setup is machine-local (adds to AC-1…AC-20)

- **AC-21** **Only depth, types and size, per view, outside the vault (R255; D-2914).**
  1. After FR-GRP-02 AC-48 (1)…(3), the temporary Application Support's `ui-state.json` holds under `vaults[<the vault's path, NFC>].graph` exactly the entries `full` and `panel`, each with only keys from `depth`, `hiddenTypes`, `sizeByLinks`; no key for a preset, the camera, the selection, the popover, the canvas size or the positions.
  2. No file under the vault holds any of it: `.tegg/vault.yml` is unchanged and no `.tegg/graph.yml` exists.
  3. Killing the app (`SIGKILL`) at 20 random moments during 50 alternating `More depth` / `Less depth` presses leaves `ui-state.json` valid JSON every time, and the next launch shows the depth of the last write that completed (old or new, never another).
  4. On the phone, the private `ui-state.json` holds `graph.full` with only those keys (android-graph.md FR-STO-07 AC-20 without `preset`).

  *(L5; L6 for the kill test; LA for the phone)* Test: `fr_sto_07_ac21_latest_setup_is_machine_local`

### FR-FMT-07 `graph.yml` stays byte for byte (adds to AC-1…AC-44)

- **AC-45** **Every kind of `graph.yml` survives GP (D-2913; T1).** For each of `valid`, `unknown-keys`, `entries`, `invalid-yaml`, `newer-version`, and the runtime variants (a CRLF copy of `valid`, an NFD copy with its preset names in NFD, a copy without the final newline, a copy with invalid UTF-8 bytes, a 0-byte file): after FR-SYN-06 AC-66's tour (Mac) and AC-67's (phone, `valid` and the CRLF copy), the file's SHA-256, size, mtime (ns) and inode are unchanged. The old expected outputs (`tests/fixtures/graph-presets/expected/`, `expected-gr/`) are never produced. *(L6; LA; L5 for the fake core's write log)* Test: `fr_fmt_07_ac45_graph_yml_survives_byte_for_byte`

### AR-03 The command sets without presets (adds to AC-1…AC-17)

- **AC-18** **`graph_presets_get` and `graph_presets_apply` are gone (R255; D-2913).** The host test of AR-03 AC-9 finds neither name in `commands::ALL`, the macOS set, `commands::ANDROID`, `ANDROID_ONLY` or group O, nor in any capability file or handler; `graph_neighbourhood` and `graph_among` keep their places; the `android-check` step compiles (XC). On the device, invoking `graph_presets_get` and `graph_presets_apply` returns an error with no effect (`.tegg/graph.yml` untouched, same pid). *(L4; XC; LA)* Test: `ar_03_ac18_no_preset_commands`

### FR-UX-03 The graph by keyboard after GP (adds to AC-1…AC-67)

- **AC-68** **Commands (R255; D-918).**
  1. The registry has no `graph.preset.*` id; the phone's command list has none and no `phone.graph.preset` or `phone.graph.preset:<n>` (D-2935).
  2. `Graph: Depth 1`, `Graph: Depth 2`, `Graph: Depth 3` are listed on `graph/<path>` and while the panel shows the Graph tab; in the panel they set the panel's depth as the stepper does (the status text follows, one `ui_state_set`), and `Graph: Depth 1` at depth 1 changes nothing.
  3. `Graph: Recenter` is listed only on `graph/<path>`.
  4. FR-UX-03 AC-7 passes; FR-UX-03 AC-8 passes on the panel with the `Filters` popover open and on the full view with a node popover open: every control is a registered command or reachable by Tab.

  *(L1 for the registry; L5)* Test: `fr_ux_03_ac68_graph_commands_after_gp`
- **AC-69** **The panel's toolbar and the full view's popover without the pointer (R252, R253; AP-2295, AP-2308).**
  1. `Show local graph` on Plán's note (panel closed) opens the panel on Graph with the focus on `More depth` (the stepper's first enabled button at depth 1; on `Less depth` when the stored depth is 2 or 3).
  2. Tab order in the panel: `Less depth`, `More depth`, `Filters`, then Plán's node (Tab skips `Open full view`, D-1156, D-1162); ⇧Tab from Plán's node focuses `Filters`.
  3. Space and ⏎ on a focused enabled stepper button step the depth and keep the focus on it; at the limit the button becomes `aria-disabled` and keeps the focus, and a further ⏎ does nothing. `+`, `−`, `0` and the arrows with the focus on a stepper button or on `Filters` don't zoom, don't step and don't move between nodes (FR-UX-03 AC-27's rule).
  4. ⏎ on `Filters` opens the popover with the focus on `All`; Tab moves through the type checkboxes and `Size nodes by links`; Esc closes it and returns the focus to `Filters`.
  5. In the full view (click mode), ⏎ on the focused Rozpočet selects it and opens its popover with the focus inside it; Tab reaches `Center graph here` and `Open`; Esc closes it, clears the selection and returns the focus to Rozpočet's node; a second Esc moves the focus to the `h1` (D-1096).

  *(L5; L6 once for 1…3, keys sent only to Tegg, D-799)* Test: `fr_ux_03_ac69_toolbar_and_popover_by_keyboard`

### FR-UX-08 Accessibility after GP (adds to AC-1…AC-40)

- **AC-41** **What the stepper, the filter button and the popover say (R252, R253, R256; AP-2295).**
  1. The stepper is a `group` named `Depth` holding `button`s named `Less depth` and `More depth` and a `status` whose text is `Depth 1`; after `More depth` the status reads `Depth 2` (one live announcement per step); at the limits the button has `aria-disabled="true"` and is still in the Tab order.
  2. `Filters` has `aria-haspopup="dialog"` and `aria-expanded`; with Tags hidden its accessible description is `1 type hidden`; the pill is `aria-hidden`.
  3. The full view's popover is a `dialog` named `Preview: <title>` without `aria-modal`; nothing behind it is `inert`.
  4. axe reports no violation on the panel with the popover open and on the full view with a node popover open.

  *(L5 computed accessible names)* Test: `fr_ux_08_ac41_stepper_filters_and_popover_are_named`
- **AC-42** [manual] **VoiceOver session after GP.** With VoiceOver on in the built app, the owner steps the panel's depth with the keyboard and hears `Depth 2`, `Depth 3`, opens `Filters` and hears the hidden types count, hides a type, then in the full view previews a node with ⏎ and ⌥Space, reads the popover, closes it with Esc, and confirms nothing mentions a preset. Recorded in `qa/manual/`. *(manual)*

### FR-UX-05 Themes (adds to AC-1…AC-36)

- **AC-37** **GP's parts in both themes.** In light and dark: the panel's toolbar at depths 1, 2 and 3 (one button greyed at each limit), `Filters` with no pill and with the pill `2`, the `Filters` popover open (and its button in the open state), the full view at 1,440 × 980 with a click popover and with a hover popover and its ring, and Třicítka's full view: axe `color-contrast` zero violations outside `[data-dimmed="true"]` and `aria-disabled` controls; FR-UX-05 AC-5 (no colour leaks); the greyed icon is `--faint`, the pill `--muted` on `--hover`, the open button's border `--link` (board `GraphPanel` A, B), the popover `--pop` with `--border` (board C). *(L5; L1 tokens)* Test: `fr_ux_05_ac37_gp_in_both_themes`

### NFR-OTH-02 Strings (adds to AC-1…AC-34)

- **AC-35** **R256's catalog changes.** The catalog has R256's new keys with their texts and none of its removed keys; `graph.panel.typesHidden` uses `Intl.PluralRules` (the Czech test catalog shows it for 1, 3 and 5); the pill's number uses the region's grouping. With the pseudo-locale, every visible text and accessible name or description of the stepper, `Filters`, its popover and the full view's popover is inside `⟦ ⟧` except titles, type names, tag names and relation names (user content). The phone's sheet and preview sheet keep `graph.panel.filters` and `graph.preview.label`. *(L1; L5; L5p for the phone keys)* Test: `nfr_oth_02_ac35_gp_strings`

---

## Real-app tests (part five; D-382)

- `app/e2e/graph_gp.ac.test.ts`: FR-GRP-02 AC-46 (4), AC-48 (the relaunch); FR-SYN-03 AC-50 (the helper process); FR-SYN-06 AC-66; FR-STO-07 AC-21 (3); FR-FMT-07 AC-45 (Mac); FR-UX-03 AC-69 (1…3). Keys go only to Tegg (D-799).
- `app/e2e-android/android_graph.ac.test.ts`: FR-GRP-02 AC-47 (5), AC-48 (6); FR-SYN-06 AC-67; FR-FMT-07 AC-45 (phone); AR-03 AC-18 (device).
- NFR-PERF-11 AC-1 and AC-3 run again on the reference machine with GP's layout; they are not changed (the label-aware spacing must stay inside 225 ms p95).

## Existing criteria GP retires or changes (part five)

These criteria aren't edited here. Each test changes in the commit that builds GP, with the trailer `AC-Test-Change: slice GP removes graph presets, puts the full view's preview in a popover and adds the panel's depth stepper (D-2911…D-2915); approved-by: owner` (AP-2311). Expected-file changes use a `Fixture-Change:` trailer. The test author confirms the list with `./verify coverage` before the build. "Retired" means the test is deleted; "changed" means it is kept with the change named.

**graph.md**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| R109 rows `Filter column` ("No preset select (G3)"), `Canvas` (width), `Hint`, `Preview column` | read with R253: no column; the canvas takes its width | D-2915 | R253 |
| R118 (`.tegg/graph.yml`), R119 (the preset control), R123 `graph.preset.*` rows, R124 `graph.preset.*` and `cmd.graph.*Preset` keys | retired | D-2913 | R255, R256 |
| R120 "Preview" (the column), the hover row and the paragraph "Hover in the full view" (AP-941), the Esc row's "clears the selection" for a hover preview | read with R253: the popover, the panel's grace | D-2915 (D-1101 withdrawn) | R253 |
| R245 row "Up to 14" (equal distance from the centre) | read with R254: an ellipse that follows the canvas | D-2912 | R254 |
| R246 `graph.preset.saveNote` (changed text) | the key goes | D-2913 | R256 |
| FR-GRP-01 AC-12 (`Center graph here` in the preview column) | changed: in the popover | D-2915 | FR-GRP-06 AC-17 |
| FR-GRP-01 AC-21 (the column's empty state after the selected node goes) | changed: the popover closes and the selection clears | D-2915 | FR-GRP-06 AC-18 |
| FR-GRP-01 AC-27 (the preview column over the canvas at 800 × 500) | changed: the `Filters` part stands; the overlay part goes | D-2915 | FR-GRP-01 AC-73 |
| FR-GRP-01 AC-47 ("keeps the selection and the column"; "over the preview column the wheel scrolls the preview's body") | changed: keeps the selection and the popover moves with its node (AP-2305); over the popover the wheel scrolls its body | D-2915 | FR-GRP-06 AC-18 |
| FR-GRP-01 AC-48 ("hides a hover preview (AP-941)") | changed: the reason is R253's grace rule | D-2915 | FR-LNK-12 AC-24 |
| FR-GRP-01 AC-20 (the ring of 10 after Osamělá joins: equal distance) | changed: on R254's ellipse, same `rx` and `ry` (± 1 px) | D-2912 (D-2935) | FR-GRP-01 AC-70 (5) |
| FR-GRP-01 AC-52 (1)…(3) (equal distance on a circle) | changed: an ellipse with one `rx` and one `ry` | D-2912 | FR-GRP-01 AC-70 |
| FR-GRP-01 AC-55 (4) ("the trigger reads `Depth 1`") | changed: the stepper's status reads `Depth 1` | D-2911 | FR-GRP-01 AC-67 |
| FR-GRP-01 AC-56 (4) ("a width change sends no `graph_neighbourhood`") | unchanged in wording; positions change after the drag (AP-2303) | D-2912 | FR-GRP-01 AC-72 |
| FR-GRP-02 AC-11…AC-24 (presets: control, apply, modified, save, rename, delete, Default, unknown keys, unreadable, skipped entries, versions, stored preset, outside changes, narrow popover) | retired | D-2913 | FR-GRP-02 AC-45, AC-46, FR-SYN-03 AC-50 |
| FR-GRP-02 AC-25 [manual] (the preset control in the review) | changed: the preset parts go; the focus ring and hover ring stay | D-2913 | FR-GRP-05 AC-15 |
| FR-GRP-02 AC-36 (1) ("the preset control, the fieldset `Types`…"), (3) ("the `Depth` radiogroup, the preset row, `Types`…") | changed: (1) `Types` and `Size nodes by links`; (3) R252's popover | D-2911, D-2913 | FR-GRP-02 AC-44, AC-45 |
| FR-GRP-02 AC-38, AC-39, AC-40, AC-41 (presets of types, new presets, `Update` keeping kinds, no message about kinds) | retired | D-2913 | FR-GRP-02 AC-45, FR-FMT-07 AC-45 |
| FR-GRP-03 AC-1 ("the preview column shows Rozpočet"), AC-5 (`Center graph here` for the centre in the column) | changed: the popover | D-2915 | FR-GRP-03 AC-14 |
| FR-GRP-05 AC-8 (4) ("the preview column with her type icon") | changed: the popover | D-2915 | FR-GRP-06 AC-17 |
| FR-GRP-06 AC-1 (the preview column; "no preview `dialog` at the same time") | retired | D-2915 | FR-GRP-06 AC-17 |
| FR-GRP-06 AC-2 ("Each replaces the previous preview"), AC-5 (updates the column) | changed: in the popover | D-2915 | FR-GRP-03 AC-14, FR-GRP-06 AC-18 |
| FR-GRP-06 AC-4 (`Open`, `Center graph here` and the column's empty state) | changed: the buttons are in the popover; the empty state goes | D-2915 | FR-GRP-06 AC-17 |
| FR-GRP-06 AC-11 (a click in the `Preview` column; the hover preview "in the column") | changed: in the full view's popover | D-2915 | FR-GRP-06 AC-17, FR-LNK-12 AC-24 |
| FR-GRP-06 AC-12 (the column's content replaced by Jana's) | changed: the popover's content | D-2915 | FR-LNK-12 AC-24 |
| FR-SYN-02 AC-8 (atomic `graph.yml` writes) | retired | D-2913 | FR-GRP-02 AC-46 |
| FR-SYN-03 AC-22, AC-23, AC-24 (`graph.yml` base, sync, first save) | retired | D-2913 | FR-SYN-03 AC-50 |
| FR-SYN-06 AC-40 (only preset actions write `graph.yml`) | retired | D-2913 | FR-SYN-06 AC-66 |
| FR-SYN-06 AC-62 ("applies every preset and Default in both"; the final `Save as`, `Update`, `Rename`, `Delete` writes) | changed: those steps go; nothing writes `graph.yml` | D-2913 | FR-SYN-06 AC-66 |
| FR-FMT-07 AC-27, AC-43 (`graph.yml` patches) | retired | D-2913 | FR-FMT-07 AC-45 |
| FR-FMT-12 AC-7 (NFC preset names) | retired | D-2913 | FR-FMT-07 AC-45 (the NFD copy) |
| NFR-POR-01 AC-3 (`graph.yml` is standard YAML) | retired | D-2913 | — |
| FR-STO-06 AC-1 (presets live in the vault) | retired | D-2913 | FR-STO-07 AC-21 |
| FR-LNK-12 AC-9 (the preview in the column after the delay) | changed: the popover beside the node | D-2915 | FR-LNK-12 AC-24 |
| FR-LNK-12 AC-10 (staying while over the canvas or the column, D-1101) | retired | D-2915 | FR-LNK-12 AC-24 |
| FR-LNK-12 AC-11 ("⌥Space previews in the column"), AC-12 (`Previews are off` in the column), AC-21 (the empty column's texts; "the column shows…") | changed: the popover; no empty-column texts | D-2915 | FR-LNK-12 AC-24, AC-25 |
| FR-UX-03 AC-20 ("the preview column's buttons") | changed: the popover's buttons | D-2915 | FR-UX-03 AC-68 |
| FR-UX-03 AC-24 (⏎ previews in the column, "the focus stays on the node") | changed: the focus moves into the popover (AP-2308) | D-2915 | FR-UX-03 AC-69 |
| FR-UX-03 AC-26 ("with the focus inside the preview column") | changed: inside the popover | D-2915 | FR-UX-03 AC-69 |
| FR-UX-03 AC-27 ("the preset button", "the Save dialog's `Name` field", "a button of the preview column") | changed: those controls go; a button of the popover stays | D-2913, D-2915 | FR-UX-03 AC-69 |
| FR-UX-03 AC-28 (R123's preset commands) | changed: the preset commands go (the view commands went with GR-1) | D-2913 | FR-UX-03 AC-68 |
| FR-UX-03 AC-29 (presets by keyboard) | retired | D-2913 | — |
| FR-UX-03 AC-64 (2) ("R123's preset commands … listed as before"), (3) (⇧Tab to the `Depth and filters` trigger) | changed: no preset commands; ⇧Tab to `Filters` | D-2911, D-2913 | FR-UX-03 AC-68, AC-69 |
| FR-UX-08 AC-9, AC-35 [manual] ("saves, renames and deletes a preset", "applies a preset") | changed: the preset steps go | D-2913 | FR-UX-08 AC-42 |
| FR-UX-05 AC-15 ("with Rozpočet selected": the column), AC-17 (the preset control in each state, the menu, dialogs, alert) | changed: AC-15 with the popover; AC-17's preset parts go, its focus ring and hover ring stay | D-2913, D-2915 | FR-UX-05 AC-37 |
| NFR-OTH-02 AC-12 (`graph.preview.label`, `.empty`, `.emptyNote`), AC-14 (R124's preset and empty-column keys), AC-31 (R246's changed `graph.preset.saveNote`) | changed: R256's removed keys | D-2913, D-2915 | NFR-OTH-02 AC-35 |

**graph-panel.md**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| R114 rows `Filter trigger`, `Filter popover` | read with R252 | D-2911 | R252 |
| R116 rule 3 ("selected in the full view and previewed in its column") | changed: selected, with its popover open beside it (AP-2307) | D-2915 | R253 |
| R117 `graph.panel.filters` (desktop), `graph.panel.trigger`, `graph.panel.triggerHidden` | read with R256 | D-2911 | R256 |
| FR-GRP-01 AC-28 ("the trigger `Depth 1`"), AC-31 (the popover's `Depth` radiogroup), AC-38 ("the trigger stays enabled; choosing depth 2 while loading") | changed: the stepper | D-2911 | FR-GRP-01 AC-67, AC-68 |
| FR-GRP-01 AC-35 ("the full view's `Preview` column showing Rozpočet"; "the column shows `Click a node to preview it`") | changed: Rozpočet's popover open beside it; no popover when hidden | D-2915 | FR-GRP-06 AC-19 |
| FR-GRP-01 AC-37, AC-42 ("the trigger `aria-disabled`") | changed: the stepper's buttons and `Filters` | D-2911 | FR-GRP-01 AC-68 |
| FR-GRP-01 AC-43 ("a width change keeps every node's offset from the centre") | changed: kept while the drag lasts, then a relayout (AP-2303) | D-2912 | FR-GRP-01 AC-72 |
| FR-GRP-02 AC-7 (the `Depth and filters` popover with the `Depth` radiogroup, focus on the checked radio) | changed: R252's `Filters` popover, focus on `All` | D-2911 | FR-GRP-02 AC-44 |
| FR-GRP-02 AC-8 (the trigger reads `Depth 1 · 2 hidden`, `Depth 2 · 5 hidden`, `Depth 2 · 3 hidden`) | changed: the stepper reads `Depth <d>`, `Filters` shows the hidden types count; no hidden objects count (AP-2294) | D-2911 | FR-GRP-02 AC-44 |
| FR-GRP-05 AC-6 [manual] ("the popover open") | changed: the stepper and the `Filters` popover | D-2911 | FR-GRP-05 AC-15 |
| FR-NAV-05 AC-2 ("puts the focus on `Depth and filters`") | changed: the focus on the stepper's first enabled button (AP-2295) | D-2911 | FR-UX-03 AC-69 |
| FR-UX-03 AC-21 (the trigger, radios) | changed: the stepper's buttons and `Filters` | D-2911 | FR-UX-03 AC-68, AC-69 |
| NFR-OTH-02 AC-13 (R117's set) | changed: R256 | D-2911 | NFR-OTH-02 AC-35 |

**graph-panel-g3.md**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| R125 `Preset row`; R126 hover row ("while `Depth and filters` or a preset layer is open"); R127 `graph.preset.*` row | R125's row and R127's row retired; R126 reads "while the `Filters` popover is open" | D-2911, D-2913 | R252 |
| FR-GRP-01 AC-45 (`preset: "Bez štítků"` in `graph.panel`, `Preset: Default` in the full view; "previewed in the column") | changed: the preset parts go; Rozpočet's popover opens in the full view | D-2913, D-2915 | FR-GRP-06 AC-19 |
| FR-GRP-02 AC-26…AC-33 (presets in the panel) | retired | D-2913 | FR-GRP-02 AC-45 |
| FR-GRP-02 AC-34 [manual] (the preset row in the review) | changed: the preset parts go | D-2913 | FR-GRP-05 AC-15 |
| FR-LNK-12 AC-16 ("the full view would keep it, FR-LNK-12 AC-10"; "While `Depth and filters` or a preset layer is open") | changed: the full view now has the same grace; "while the `Filters` popover is open" | D-2911, D-2915 | FR-LNK-12 AC-24 |
| FR-UX-03 AC-35 ("Esc with `Depth and filters` open"), AC-36 (the trigger, a `Depth` radio, the preset button, the Save dialog) | changed: `Filters` and its popover, the stepper's buttons | D-2911, D-2913 | FR-UX-03 AC-69 |
| FR-UX-03 AC-37 (R123's preset commands act on the panel) | changed: only `Graph: Depth 1…3` stay | D-2913 | FR-UX-03 AC-68 |
| FR-UX-03 AC-38 (the panel's presets without the pointer) | retired | D-2913 | FR-UX-03 AC-69 |
| FR-UX-08 AC-15 [manual] (presets from the popover) | changed: the preset steps go | D-2913 | FR-UX-08 AC-42 |
| FR-SYN-03 AC-25 (panel preset writes check the base) | retired | D-2913 | FR-SYN-03 AC-50 |
| FR-SYN-06 AC-41 (only the panel's preset actions write) | retired | D-2913 | FR-SYN-06 AC-66 |
| FR-UX-05 AC-18 (the panel's preset row in each state) | changed: the preset parts go | D-2913 | FR-UX-05 AC-37 |
| NFR-OTH-02 AC-15 ("preset row and its layers") | changed: those parts go | D-2913 | NFR-OTH-02 AC-35 |

**android-graph.md and the other Android files**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| android-graph.md intro bullets ("presets to choose only", "`graph_presets_get` registered"), RA28 row `Depth and filters sheet` (the preset row), RA29 Back row ("closes the preset menu, else…"), RA30's reused `graph.preset.*` keys | read with R255, R256: no preset row, menu or keys | D-2913 | FR-GRP-02 AC-47 |
| android-graph.md FR-GRP-02 AC-42 (the preset row `Preset: Default`, `Preset: Default · modified`) | changed: no preset row | D-2913 | FR-GRP-02 AC-47 |
| android-graph.md FR-GRP-02 AC-43 (presets: choose only) | retired | D-2913 | FR-GRP-02 AC-47 |
| android-graph.md FR-UX-04 AC-14 (each preset `menuitemradio`) | changed: that part goes | D-2913 | — |
| android-graph.md FR-UX-03 AC-67 (the preset button carries `graph.preset.apply`; `PHONE_HIDDEN_COMMANDS` keeps `graph.preset.*`) | changed: no preset command exists | D-2913 | FR-UX-03 AC-68 |
| android-graph.md AR-03 AC-17 (`graph_presets_get` in the Android set, `graph_presets_apply` in group O and refused on the device) | changed: both are gone | D-2913 | AR-03 AC-18 |
| android-graph.md FR-UX-05 AC-36, NFR-OTH-02 AC-34 ("the preset menu", "preset names") | changed: those parts go | D-2913 | FR-UX-05 AC-37, NFR-OTH-02 AC-35 |
| android-graph.md FR-SYN-06 AC-65 ("every preset and Default"; "written only on a user change of … or preset"; "no `graph_presets_apply`") | changed: the preset steps go | D-2913 | FR-SYN-06 AC-67 |
| android-graph.md FR-STO-07 AC-20 (the keys include `preset`) | changed: `depth`, `hiddenTypes`, `sizeByLinks` only | D-2914 | FR-STO-07 AC-21 |
| android-graph.md FR-SYN-03 AC-49 (third bullet: a `graph.yml` adding a preset is listed) | changed: a `graph.yml` change shows and redraws nothing | D-2913 | FR-SYN-03 AC-50 |
| android-shell.md RA2 group O (`graph_presets_apply`), AR-03 AC-9 (the host test's sets), AR-03 AC-10 (the refused list includes `graph_presets_apply`) | changed: the name leaves every set and the refused list | D-2913 | AR-03 AC-18 |
| android-edit.md AR-03 AC-15 (`graph_presets_get` in the Android set), FR-UX-03 AC-60 (the hidden set keeps `graph.preset.apply` offered) | changed: no preset command | D-2913 | AR-03 AC-18, FR-UX-03 AC-68 |
| android-phone.md RA11 row `Graph` ("the preset editing items") | changed: "the preset control" | D-2913 | R255 |

**Other files**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| previews.md FR-SYN-06 AC-42 (the write commands listed include `graph_presets_apply`) | changed: that name leaves the list | D-2913 | FR-SYN-06 AC-66 |
| previews.md FR-LNK-10 AC-18 ("the graph's preview column of Sněžka") | changed: the full view's popover | D-2915 | FR-GRP-06 AC-17 |
| README.md rows for graph.md, graph-panel-g3.md (descriptions naming presets and the preview column) | text only | D-2913, D-2915 | — |
| Fixtures: `tests/fixtures/graph-presets/expected/`, `expected-gr/` | removed with `Fixture-Change:`; the five input files stay as inputs (AP-2309) | D-2913 | FR-FMT-07 AC-45 |

Expected not to change (the test author confirms with `./verify coverage`): FR-GRP-01 AC-1…AC-11, AC-13…AC-20, AC-22…AC-26, AC-46, AC-49…AC-51, AC-53, AC-54, AC-57…AC-66 (the phone's layout criterion AC-64 compares with the shared layout function and so follows D-2912 without a wording change); FR-GRP-02 AC-1, AC-2, AC-4…AC-6, AC-9, AC-10, AC-37; FR-GRP-03 AC-2, AC-3, AC-6…AC-13; FR-GRP-05 AC-1, AC-3, AC-7, AC-9…AC-12; FR-GRP-06 AC-3, AC-6…AC-9, AC-13…AC-16; FR-GRP-07 AC-2…AC-7; FR-GRP-08 AC-1…AC-7; FR-LNK-12 AC-8, AC-13…AC-15, AC-17, AC-18, AC-22, AC-23; FR-SYN-06 AC-38, AC-39; NFR-PERF-11 AC-1…AC-5; views.md part seven (AP-2299).

## Trace (part five): requirement → criteria

| Requirement | Criteria | Decisions and open points |
| --- | --- | --- |
| FR-GRP-01 | AC-67…AC-73 (7) | D-2911, D-2912, D-2915, D-913, D-916, D-2835; AP-2295…AP-2298, AP-2303 |
| FR-GRP-02 | AC-44…AC-48 (5) | D-2911, D-2913, D-2914, D-906, D-905, D-1037, D-3013; AP-2293, AP-2294, AP-2309, AP-2310 |
| FR-GRP-03 | AC-14 (1) | D-2915 |
| FR-GRP-05 | AC-13…AC-15 (3, one manual) | D-2912; AP-2299 |
| FR-GRP-06 | AC-17…AC-19 (3) | D-2915, D-1041, D-1037, D-1143; AP-2304, AP-2305, AP-2307 |
| FR-LNK-12 | AC-24, AC-25 (2) | D-2915, D-917, D-928, D-1164; AP-2306 |
| FR-SYN-03 / NFR-REL-02 | AC-50 (1) | D-2913 |
| FR-SYN-06 | AC-66, AC-67 (2) | D-2913, D-2914; AP-2309 |
| FR-STO-07 | AC-21 (1) | D-2914 |
| FR-FMT-07 | AC-45 (1) | D-2913 |
| AR-03 | AC-18 (1) | D-2913 |
| FR-UX-03 | AC-68, AC-69 (2) | D-918, D-1156, D-1162, D-1096; AP-2295, AP-2308 |
| FR-UX-08 | AC-41, AC-42 (2, one manual) | D-130; AP-2295 |
| FR-UX-05 | AC-37 (1) | — |
| NFR-OTH-02 | AC-35 (1) | D-133 |

**33 new criteria** (31 automated, 2 manual). T1: FR-GRP-02 AC-46, AC-47, FR-SYN-03 AC-50, FR-SYN-06 AC-66, AC-67, FR-FMT-07 AC-45. T2: FR-GRP-01 AC-67, AC-69, AC-71, FR-GRP-02 AC-44, AC-45, AC-48, FR-GRP-05 AC-13, AC-14, FR-GRP-06 AC-19.

## Points for the owner (part five; AP-2293…AP-2299, AP-2303…AP-2311)

AP-2300…AP-2302 are taken (D-2900…D-2902).

| # | Issue | Recommendation | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2293 | **The filter button with no type hidden, and what the count counts.** D-2911 shows a count pill "when it isn't 0", but not what the button shows at 0, its accessible text, or whether a stored unknown type key (`kniha`, kept by D-977) or the Tags type counts. | At 0: the funnel and the chevron only, no pill and no description. The pill counts the types of the popover's `Types` list that are unticked (Tags and an undefined `type` value such as `recept` included; unknown stored keys not), formatted with the region's grouping; the description `<k> types hidden` / `1 type hidden`. | A `0` pill; a dot instead of a number; count unknown keys too. | R252, FR-GRP-02 AC-44, FR-UX-08 AC-41 |
| AP-2294 | **The hidden objects count leaves the panel.** The old trigger read `Depth 1 · 2 hidden` (objects removed by the filter, D-976). The board's toolbar has `Depth 1` and the types pill only. | The panel no longer shows the hidden objects count; the pill says types are hidden, the All hidden state keeps its count, and the full view keeps its `<n> hidden` status. No new string. | Add it to the footer: `8 objects · 2 hidden · click a node to preview` (three new footer strings, one per preview mode); or as the `Filters` button's description. | R252, FR-GRP-02 AC-44, graph-panel.md FR-GRP-02 AC-8 |
| AP-2295 | **The stepper's names, its announcement and where the keyboard lands.** Board A names the buttons `Less depth (−)` and `More depth (+)` and the group `Depth 1 of 3`, but the `+` / `−` keys zoom (D-916), so `(+)` would name a shortcut that doesn't exist. Not said: how a screen reader hears the new depth, and where `Show local graph` puts the focus now that the trigger is gone. | A `group` `Depth` with `Less depth` and `More depth` (tooltips the same, no `(−)` / `(+)`); the `Depth <d>` text is a polite `status`, so each step is announced once; at a limit the button is `aria-disabled`, greyed and focusable (D-130). `Show local graph` focuses the stepper's first enabled button (`More depth` at depth 1, else `Less depth`); Tab order `Less depth`, `More depth`, `Filters`, the centre node. | The board's names with `(−)` / `(+)` and the changing group name `Depth 1 of 3`; `Show local graph` focuses the centre node. | R252, R256, FR-UX-03 AC-69, FR-UX-08 AC-41, graph-panel.md FR-NAV-05 AC-2 |
| AP-2296 | **`Recenter` in the panel (a contradiction).** D-2911 and the plan say "Recenter and `Open full view` (⌘⇧G) stay top right", and board A draws a `Recenter` button, but the panel has no `Recenter` (D-1035, R114; the panel's centre is always the page, and `C` does nothing there, D-1132). There is nothing to "stay". | Keep D-1035: no `Recenter` in the panel; only `Open full view` sits top right. The board's `Recenter` is read as a drawing slip. | Add a panel `Recenter` that resets the camera to the first-paint fit (like `0`, D-1133), with the shortcut-less command `Graph: Fit panel`; or one that opens the full view centred on the selected node. | R252, FR-GRP-01 AC-67 |
| AP-2297 | **The full view's depth control.** D-2911 is about the panel; the full view's toolbar has the three buttons `1`, `2`, `3` (one click already reaches any depth). | Keep the full view's `1`, `2`, `3` buttons; the stepper is the panel's answer to its narrow width. | The same `− Depth n +` stepper in the full view, for one control everywhere (FR-GRP-01 AC-14's buttons and their tests change). | R253, FR-GRP-01 AC-73 |
| AP-2298 | **How the 80 % fill is measured, the ring's shape, and "when the nodes need the room".** D-2912 asks the drawing to cover 80 % of the canvas's width **and** height, and keeps "the ring up to 14 nodes … grown to the canvas". A circle (R245: equal distance) can't cover 80 % of both sides of a non-square canvas: in the panel (260 × ≥ 600 px) a circle reaches about 35 % of the height, in the full view about 75 % of the width. Also not said: what is measured (marks, labels), when (first paint, after live updates), and which graphs "need the room" (2 or 3 nodes can't span both directions). | Measure on screen at the first paint (`graph-ready`, after the fit) the union of the mark boxes and the shown label boxes; ≥ 80 % of the canvas's width and ≥ 80 % of its height, inside the fit margin. Required with 5 or more drawn nodes; with fewer, the ring keeps the radii it has with 5. The ring becomes an **ellipse** (one `rx`, one `ry` from the canvas's sides, equal angle steps in R121's order from the top), amending R245. Live updates keep positions (AC-20) and aren't measured. | Keep a circle and measure 80 % of the shorter side only (the panel stays a narrow band); measure marks only; require the fill from 3 nodes. | R254, FR-GRP-01 AC-69, AC-70, FR-GRP-01 AC-52 |
| AP-2299 | **"The reference fixtures" of the label targets, and where D-2912 applies.** D-2912's targets ("every label up to 30 drawn nodes" in the full view, "every depth-1 label" in the panel at 288 px) don't name the graphs, the window size, or whether they bind the phone (which uses the same layout module, android-graph.md FR-GRP-01 AC-64), the type-page Graph display (views.md R247, its own layout with no centre) or narrow windows. Some panel cases can't fit: Třicítka's 29 labels of 22 characters need about 675 px of height in a 260 px wide canvas. | The targets bind R254's two named lists at 1,440 × 980 (full view) and 288 px (panel), with the runtime **Třicítka** (30 nodes) as the full view's boundary case; elsewhere R243's priority rule decides. The phone gets the fill through the shared module, with no label target of its own; the Graph display on type pages is outside GP. | Bind every fixture graph up to 30 nodes in both views; add phone targets at 412 × 915; apply D-2912 to the Graph display too. | R254, FR-GRP-05 AC-13, AC-14, FR-GRP-01 AC-69 |
| AP-2303 | **Canvas size changes.** "The layout uses the canvas it is drawn in" means a new layout when the canvas changes size (panel drag, window resize, sidebar toggle, phone rotation), which part two's G2 criterion forbade ("a width change keeps every node's offset from the centre"). Re-laying out on every drag frame would make the graph jump. | Keep positions on screen while the size changes; 150 ms after the last change, run the seeded layout for the new size (no `graph_neighbourhood`), keep the selection and an open popover (re-placed), and fit the camera again; nodes glide over ≤ 300 ms, at once under Reduce motion. | Never re-lay out after the first paint (the fill is lost after a resize until the next centre or depth change); re-lay out on every frame. | R253, FR-GRP-01 AC-72, graph-panel.md FR-GRP-01 AC-43 |
| AP-2304 | **The full view's popover buttons.** D-2915 makes the full view's preview "the panel's popover", whose buttons are `In full graph` and `Open` (D-1034); the full view's column had `Center graph here` and `Open` (D-982). `In full graph` means nothing inside the full graph. | `Center graph here` and `Open`, as the column had; the rest of the content as the panel's popover. | `Open` only (centring stays with `Recenter` and `C`); the panel's two buttons with `In full graph` hidden. | R253, FR-GRP-06 AC-17 |
| AP-2305 | **Where the popover sits, and what pan and zoom do to it.** "Beside the node" isn't placed exactly, and the full view, unlike the panel, is panned and zoomed by the wheel (D-1169) while a clicked preview is open; the panel's rule (any close clears the selection, D-1041) would lose the selection on every scroll. | Beside the mark, 8 px from it, on the right when it fits, else on the left, top at the mark's top, 8 px inside the window, never covering the mark; while the camera moves, the popover moves with its node; it closes (clearing the selection) only when the node's mark leaves the visible canvas. | Any pan or zoom closes it and clears the selection (the panel's rule); or it stays fixed on screen while the node moves away. | R253, FR-GRP-06 AC-17, AC-18, FR-GRP-01 AC-47 |
| AP-2306 | **Hover dismissal in the full view.** D-2915 withdraws D-1101 (the full view's hover preview stayed while the pointer was anywhere over the canvas or the column). Its replacement isn't spelled out. | The panel's rule (R126, D-917's standard grace): hide 300 ms after the pointer has left both the node and the popover, unless it returns to either; at once on Esc, a click on empty canvas, a key press with the focus in the graph, any wheel or pinch over the canvas, or a drag pan; resting on another node for the delay replaces it. | Keep a hover popover until the pointer rests on another node or leaves the canvas (closer to D-1101). | R253, FR-LNK-12 AC-24 |
| AP-2307 | **The hand-over from the panel, and `In full graph`.** R116 rule 3 (D-1037) lands the handed-over node "selected in the full view and previewed in its column"; the column is gone. `In full graph` in the panel's popover stays (the plan doesn't change it). | Keep `In full graph`. The handed-over node is selected and highlighted, and its popover opens beside it after the first paint, in every preview mode (as ⌥Space would); Esc closes it and clears the selection; Back and Forward restore the hand-over as before; nothing is written. | The node is selected and highlighted without a popover (one click opens it); or `In full graph` goes from the panel's popover, leaving `Open full view` and ⌘⇧G. | R253, FR-GRP-06 AC-19, graph-panel.md R116, FR-GRP-01 AC-35 |
| AP-2308 | **The focus after a keyboard preview in the full view.** D-1095 kept the focus on the node after ⏎ (the column was reachable by Tab); the panel's D-1131 moves it into the popover (D-924), since a popover isn't in the canvas's Tab order. | The panel's rule in the full view too: ⏎ (click mode) and ⌥Space move the focus into the popover; Esc returns it to the node with the selection cleared, so the arrows work again; hover never moves the focus. | D-1095's rule: the focus stays on the node, the popover stays open while the arrows move, and Tab from the node reaches the popover's buttons. | R253, FR-UX-03 AC-69, graph.md FR-UX-03 AC-24, AC-26 |
| AP-2309 | **Old preset state and the preset fixtures.** D-2913 doesn't say what happens to a stored `preset` key in `ui-state.json` (G3 wrote it under `graph.full` and `graph.panel`, the phone under its `graph.full`), or to `tests/fixtures/graph-presets/`. | A stored `preset` is ignored on read; the view keeps its stored `hiddenTypes` (they are its latest setup) and its next `ui_state_set` drops `preset`, as D-2855 did for `view` and `hiddenKinds`; reading writes nothing. The five input files stay as "a `graph.yml` exists" inputs for GP's T1 checks; `expected/` and `expected-gr/` are removed with `Fixture-Change:`. | Remove `preset` from every view at the first launch (one write); reset a view that had a preset to no hidden types; delete the whole fixture folder. | R255, FR-GRP-02 AC-48, FR-SYN-06 AC-66, AC-67, FR-FMT-07 AC-45 |
| AP-2310 | **The panel's popover: its name, content and focus.** With Depth and presets gone, the popover's name `Depth and filters` is wrong, and the old focus target (the checked `Depth` radio) is gone. Board B still draws the old content. | `dialog` `Filters` (the existing `graph.filtersButton` text), holding `Types` (All, None, rows), `Size nodes by links` and the note `Remembered for the panel; the full view keeps its own.`; the focus on `All` when it opens; same place, width and closing as before. The phone's sheet keeps its name `Depth and filters` (it still holds Depth). | Name it `Types`; drop the note; focus the first type checkbox. | R252, R256, FR-GRP-02 AC-44 |
| AP-2311 | **AC-test changes for GP.** "Existing criteria GP retires or changes" lists them. | Approve them as one decision; each changes in the build commit with the trailer named there, citing D-2913 / D-2915 / D-2911 / D-2912 as listed. | Decide per test. | the listed tests |

# Part six: slice GL, the graph's layout (D-2944…D-2959)

Slice **GL** (plan `docs/archive/plans/gl-graph-layout-plan.md`; owner decisions D-2944…D-2946, and D-2947…D-2959 for AP-2312…AP-2324, BRD v1.401), the owner's feedback on 0.13.1's graph: a note with three neighbours is stretched over a tall panel, and heavy nodes clump at depth 2. GL changes where nodes are placed, not how they look, so it has no board. Where the decisions left a point open, it went to the owner (end of this part) and the criterion names it.

**Status: approved, 2026-12-11.** The owner accepted AP-2325…AP-2333 (end of this part) as recommended ("Accept all"): D-2960…D-2968 (BRD v1.402). Criteria that depend on a point follow its answer and name it. The contract (`docs/contracts/v1-graph.md` §21) fixes the names used here that §20 doesn't have (`heavyNodes`, the force configuration, the fallback flag, the forced-fallback test option).

**Added 2026-12-12: tags as nodes** (D-2981…D-2984, BRD v1.407, from the owner's L6 run of GL). The sub-section [Tags as nodes](#tags-as-nodes-d-2981d-2984) (R260, FR-GRP-08 AC-8…AC-11, FR-GRP-01 AC-85, FR-LNK-12 AC-26, FR-TAG-05 AC-10, FR-UX-05 AC-39) changes how tag nodes look in this slice, so the scope line "marks … unchanged" below no longer holds for tag nodes. **Status: approved, 2026-12-12**: the owner accepted AP-2334…AP-2340 as proposed (D-2985…D-2991, BRD v1.408). FR-GRP-01 AC-81…AC-84 are kept free for AND-6 (another branch).

Decisions this part carries out:
- **D-2944** small graphs keep a natural size, with **D-2947** (`ringMin` from the canvas), **D-2948** (8 px between ring footprints), **D-2949** (the aspect limit binds force layouts, with a fallback), **D-2950** (the full view too) and **D-2956** (below a 260 px canvas only the height binds).
- **D-2945** hubs keep apart, with **D-2951** (which nodes are heavy), **D-2952** (the hub forces), **D-2953** (heavy depth-1 nodes pinned on a hub ring), **D-2954** (hub mode is all or nothing) and **D-2957** (what "hubs far apart" means in a test).
- **D-2958** the ring on a live update; **D-2946**, **D-2955** the slice's scope; **D-2959** the AC-test changes.
- The answers to this part's points: **D-2960** (the aspect limit gives way to labels for rings, AP-2325), **D-2961** (the runtime set Přístav, AP-2326), **D-2962** (a live update's ring and deeper nodes, AP-2327), **D-2963** (where the hub checks bind, AP-2328), **D-2964** (label targets for the new rings, AP-2329), **D-2965** (the 0.13.1 forces and golden positions, AP-2330), **D-2966** (force layouts below a 260 px canvas, AP-2331), **D-2967** (the fill measure after the fallback, AP-2332), **D-2968** (the layout's 60 ms budget is a gate, AP-2333).

These reverse D-2935 (AF-2, radii independent of the count) and D-2939's 75 % width target for ring-only panels; amend D-2922 and D-2912 (the fill binds force layouts only), D-2852 / AP-2265 (the re-spaced ring "on the same `rx` and `ry`") and D-2835 (hub mode above 14 nodes); and keep D-913, D-2924, D-2937 BP-3, D-2940 and R243.

**Scope.** FR-GRP-01 (the layout in the panel, the full view and the phone's graph page, which share `graph/layout.ts` and `graph/room.ts`), FR-GRP-05 (the label targets on the new layout, the owner's check) and NFR-PERF-11 (the layout's time in hub mode). Reference tables R257…R259.

**Out of scope:** the type-page Graph display (`ViewGraph`, `graph/layoutAmong.ts`, views.md part seven; D-2955) and AND-5b; AND-6's phone Graph tab (another branch: it draws through the same `layout()`, and its tests compare with `layout()`, never with fixed positions, plan §7.6); marks, label text and ranks (R242, R243), edges, input, previews, filters, states and the stored state (unchanged); the global graph (FR-GRP-04).

**Risk tiers.** GL writes nothing: positions are computed and stored nowhere (FR-GRP-01 AC-72 (5)), so there is no T1 criterion. **T2, silently wrong data:** a ring that hides labels the target lists promise; a leaf drawn inside another hub's cluster, so it seems to belong to the wrong hub; a heavy set computed from the vault-wide degree or with the centre in it; a live update that ends in a picture no fresh layout would draw; the phone drawing another layout than the Mac's module. Those criteria are marked **(T2)**.

**Test layers, clock and fixtures** as part five (its full view, panel and phone sizes, its measuring rules, D-1164's `preview.mode = click`), plus:
- **The tall panel** (the owner's case): the panel at 400 px (canvas 372 px wide) in a viewport whose height makes the canvas 1,250 px tall (± 2). In L6, the tallest window the reference machine's screen allows; the rule is checked at the size reached and the size is printed.
- **Positions** are read from the DOM in layout units, as android-graph.md FR-GRP-01 AC-64 does: a node's position is its mark's centre in the canvas's coordinates at zoom 1. Ring radii `rx`, `ry` are fitted from the depth-1 mark centres and their angles θk (AC-70's formula, ± 1 px). Canvas sizes are read from the DOM; `ringMin`, the caps, the capped room, `HUB_ARC` and `distance` come from them by R257…R259. L5 and L5p may call the app's `layout()` in the page (the module joins the built bundle's `EXPOSED` list) to compare.
- **The label measure.** L1 measures labels at 0.55 em per UTF-16 unit and WebKit with the real font (D-2938 BP-21), so natural radii differ between layers. Every criterion states a rule evaluated with the measure in use; no radius is compared across layers, except where the rule's result is `ringMin`, which depends on the canvas alone.
- **Box gap** of two rectangles A and B: max(B.l − A.r, A.l − B.r, B.t − A.b, A.t − B.b). "Apart by 8 px" means a box gap ≥ 8 px: separated by 8 px on at least one axis.

| Layer | Files (`docs/contracts/v1-graph.md` §21.9) |
| --- | --- |
| L1 | `app/test/graph_gl_model.ac.test.ts` (the natural radius, caps and aspect, the heavy rule, the force configuration, the hub checks on the real d3-force at every view's size and options, the 0.13.1 golden), `app/test/graph_gl_perf.ac.test.ts` (NFR-PERF-11 AC-6) |
| L2 | the heavy-rule invariants on random models in `graph_gl_model.ac.test.ts`; the ring's on random footprints and canvases in `app/test/regress/bug_d3068_fr_grp_01_ring_within_caps.test.ts` (D-3068) |
| L5 | `app/webkit/graph_gl_layout.ac.test.ts` (full view, panel, tall panel) |
| L5p | `app/webkit/phone_graph_gl.ac.test.ts` |
| L6 | `app/e2e/graph_gl.ac.test.ts` |
| LA | `app/e2e-android/android_graph.ac.test.ts` (a new case) |

**Fixtures** (synthetic, D-50; every name invented, nothing from a real vault, D-62):
- `tests/fixtures/vaults/graph/` unchanged, with its short names, its runtime hub, Třicítka, Dvě otázky and Krátké eseje.
- The new overlay **`tests/fixtures/vaults/graph-hubs/`** (its README holds every expected count): a test that names it copies `graph/` (without its README), then this folder (without its README), then `new-empty/.tegg/`. It adds files only, and nothing in `graph/` links to them, so no count of `graph/`'s README changes.

| Short name | Path | Role |
| --- | --- | --- |
| Domácnost | `Pages/Domácnost/Domácnost.md` | the centre with hubs: links Zahrada, Dílna, Knihovna, Kuchyně, Garáž, Adresa, Klíče. Depth 1: 8 nodes, 9 edges, a ring, no heavy node. Depth 2 (and 3): 47 nodes, 52 edges, five heavy nodes |
| Zahrada, Dílna, Knihovna, Kuchyně, Garáž | `Pages/Domácnost/<name>.md` | the five hubs (drawn degrees at depth 2: 11, 11, 11, 9, 10), each linking its own leaves `<name> 01`… (8, 7, 9, 6, 6); hub–hub links Zahrada → Kuchyně, Dílna → Garáž |
| Bylinky, Nářadí, Katalog | `Pages/Domácnost/<name>.md` | shared leaves: linked from Zahrada and Kuchyně; from Dílna and Garáž; from Knihovna, Dílna and Garáž |
| Adresa, Klíče | `Pages/Domácnost/<name>.md` | the centre's own leaves |
| Tři sousedé | `Pages/Tři sousedé/Tři sousedé.md` | the owner's case: links Balkon, Půda, Sklep (each `Konec.`); 4 drawn nodes and 3 edges at every depth |
| Souhvězdí | `Pages/Souhvězdí/…`, written at runtime (README) | a centre, 10 hubs `Hvězda 01`…`10` with 13 leaves each and 9 leaves `Mlhovina NN` shared by neighbouring hubs: 150 nodes at depth 2, ten heavy (NFR-PERF-11 AC-6, FR-GRP-01 AC-77) |
| Přístav | `Pages/Přístav/…`, written at runtime (README; AP-2326) | a ring of 11 depth-1 nodes, two of them heavy (`Kotva`, `Maják`) (FR-GRP-01 AC-76) |

---

## Reference tables (part six)

### R257. The ring and the room after GL (FR-GRP-01, FR-GRP-05; D-2944, D-2947…D-2950, D-2956, D-2958; replaces R254's rows Fill, Ring and Above 14 and the ring clause of its row Stable)

Terms: **room** = the canvas less the view's margin (24 px full view and phone, 12 px panel); **capped room** = the room centred on the canvas, its longer side cut to 1.4 × its shorter side; **footprint** = a node's mark box joined with its label box (R254's Label room: R243's cut, shown or not; a tag node's too, R260), except a dot other than the centre, whose footprint is its mark box (graph-spread.md R276, D-3401); **drawn degree** = the node's edges in the drawn model (after the type filter and the cap); **`ringMin`** = clamp(0.25 × the canvas's shorter side, 90, 140) px (D-2947).

| Rule | What a test checks |
| --- | --- |
| Ring: when | Up to 14 drawn nodes (tile mode, R242), in every view (D-2950): the depth-1 nodes on an ellipse around the centre, mark centre k at (cx + rx·cos θk, cy + ry·sin θk), θk = −90° + k·360°/n, one `rx` and one `ry` (± 1 px, layout units). |
| Natural radius | `r` is the smallest radius at or above `ringMin` (and at or above h · `HUB_ARC` / 2π when h ≥ 2 depth-1 nodes are heavy, R258) at which, with the depth-1 nodes on a circle at the θk, every two adjacent depth-1 footprints are 8 px apart and every depth-1 footprint is 8 px apart from the centre's footprint (D-2948). A test checks it with the measure in use: at `r` every such gap is ≥ 8 px (± 0.5); when `r` is above its lower bounds, at `r − 1` at least one gap is below 8 px. `r` depends on the count and the footprints; the canvas enters only through `ringMin` and the caps. |
| Caps | `capX` and `capY` are 0.13.1's `ringRadii` values: half the room's width less the widest half-footprint across, and half the room's height less the deepest footprint below or above the mark's centre, each × 0.75 (`RING_SHARE`) when a depth-2 or depth-3 node is drawn. `rx = min(r, capX)`, `ry = min(r, capY)`. Below a 260 px canvas width `capX` doesn't apply: the ring keeps its natural width and only the height binds (D-2956). |
| Aspect | max(rx, ry) ≤ 1.4 × min(rx, ry) (± 1 px), reached by shortening the longer radius, **except** (AP-2325) when a cap shortened one radius and adjacent depth-1 footprints would then be less than 8 px apart: the other radius then grows to the smallest value at which they are 8 px apart (± 1 px), up to its own cap, past 1.4 if it must. Beyond the caps R243's priority rule hides labels, as before. Without a cap, `rx = ry = r`: a circle. |
| Order | R121's order clockwise from the top. With h ≥ 2 heavy depth-1 nodes (R258), the heavy ones take slots ⌊j·n/h⌋ (j = 0…h−1, in R121's order, so the first heavy node is at the top) and the others fill the remaining slots in R121's order. With 0 or 1 heavy node, R121's order unchanged. Two depth-1 nodes linked to each other take slots 0 and 1 of three (D-3600). |
| Deeper nodes | (up to 14 drawn) each outside the ellipse: ((x−cx)/rx)² + ((y−cy)/ry)² > 1; placed by the forces of R258 (hub mode when a node is heavy). |
| No fill for rings | Up to 14 drawn nodes no fill is required (D-2950): the ring sits around the centre at the canvas's centre and leaves the space it doesn't need empty. |
| Above 14 | d3-force, the centre pinned at the canvas's centre (± 0.5 px), seeded (D-913), with R258's forces; then the **fill step** stretches the free nodes (and a hub ring) about the centre per half-axis until the union of footprints reaches the **capped room's** edge; if `settle` then has to fall back to mark-only room for any node (a label would lose its room), the fill step is redone against the room (D-2949, the **fallback**). `settle` always searches the room. Below a 260 px canvas width: AP-2331. |
| Fill (replaces R254's row) | Above 14 drawn nodes, at the first paint, on screen at the first-paint scale: **without the fallback**, the union of every `[data-node-mark]` box and every shown `[data-graph-label]` box lies inside the capped room (± 0.5 px) and covers at least 80 % of its width and 80 % of its height; **with the fallback**, part five's measure (at least 80 % of the canvas's width and height, inside the canvas with the margin) (AP-2332). Up to 14 drawn nodes no fill is measured. |
| Room and camera | Every footprint lies inside the room (§20.4.3 rule 3, kept), so the first-paint scale is 100 % in every view; below a 260 px canvas width only the height binds the camera (D-2937 BP-3, D-2956). |
| Live updates (replaces R254's ring clause) | A depth-1 node added or removed re-spaces the ring on the radii, order and slots a fresh layout of the new result gives (± 1 px; D-2958; AP-2327 for the deeper nodes); above 14 drawn nodes the kept nodes keep their positions (FR-GRP-01 AC-20), whatever the hub mode becomes. |
| Kept | R254's rows Label room, the two label targets (with AP-2329's additions, FR-GRP-05 AC-16) and Too small; seeded and stable at one canvas size (D-913); the relayout 150 ms after a size change (D-2924); the centre's frame (D-2940). |

### R258. Heavy nodes and hub mode (FR-GRP-01; D-2945, D-2951…D-2954)

N is the number of drawn nodes, the centre included; `distance` and `charge` are the view's base values (contract §20.4.2: the full view's and the phone's defaults, the panel's own); R121's order is the result's node order (depth, vault-wide degree descending, sort key).

| Rule | What a test checks |
| --- | --- |
| Heavy | A non-centre node with drawn degree ≥ 6 that is among the first q = max(1, ⌈0.1 × (N − 1)⌉) non-centre nodes ordered by drawn degree descending, ties by R121's order (D-2951). The centre is never heavy and takes no place in q. Computed on the drawn model: a hidden type, the cap and a live update change it; the vault-wide degree (R121, D-975) doesn't. |
| Hub mode | On exactly when at least one node is heavy (D-2954). Off: the forces are 0.13.1's (every link `distance` at strength 0.6, every node `charge`, collide and ticks unchanged), so positions equal 0.13.1's for the same input on a canvas whose room is no more than 1.4 times as long as it is wide (AP-2330). |
| Repulsion (hub mode) | Every node's many-body strength is `charge` × min(4, √d), where d is its drawn degree and a degree of 0 counts as 1 (D-2952). |
| Link lengths (hub mode) | A link between two heavy nodes, or between the centre and a heavy node: 2.5 × `distance`, strength 0.6. A link to a node of drawn degree 1: 0.6 × `distance`, strength 0.9. Every other link: `distance`, strength 0.6 (D-2952). |
| Hub ring (above 14) | With h ≥ 2 heavy depth-1 nodes, those nodes are pinned during the simulation on a circle of radius R_h = max(`ringMin`, h × `HUB_ARC` / 2π), cut to fit 0.75 × the capped room, at equal steps from the top in R121's order; the fill step then scales them with the free nodes and `settle` keeps them fixed (D-2953). Heavy depth-2 and depth-3 nodes are not pinned. What a test sees after the first paint: the first heavy depth-1 node in R121's order is directly above the centre (\|x − cx\| ≤ 1 px, y < cy), and the heavy depth-1 nodes' angles around the centre run in R121's order clockwise. |
| Ring (up to 14) | The heavy slots of R257's Order row; the natural radius is at least h × `HUB_ARC` / 2π. |
| Determinism | The same seeded LCG (0x7e99) and the centre's frame (D-2940), no new randomness: two page loads at one canvas size give the same positions (± 0.01 px). |

### R259. Tunables (D-2947…D-2953; plan §2.4)

A change of a value is a code change with its tests; the criteria check the rules with these values.

| Constant | Value | Full view (`distance` 140) | Panel (`distance` 72) | Phone (the full view's options, D-2923) |
| --- | --- | --- | --- | --- |
| `ringMin` | clamp(0.25 × the canvas's shorter side, 90, 140) | 140 (canvas W × 640) | 90 at 240 and 288 px (canvas 212 and 260 px wide); 93 in the tall panel (372 × 1,250); 113 at 480 px (452) | 103 at 412 × 915; 90 at 360 × 800 and in landscape (915 × 412) |
| `LABEL_CLEAR` | 8 px | | | |
| `ASPECT_MAX` | 1.4 | capped room in the full view: (1.4 × 592) × 592 when the room is wider than that | 236 × 330 at 288 px; 348 × 487 in the tall panel | 364 × 509 at 412 px (room 364 px wide) |
| `RING_SHARE` | 0.75, a cap | | | |
| `HEAVY_MIN_LINKS`, `HEAVY_SHARE` | 6, 0.10 | | | |
| `CHARGE_MAX` | 4 (reached at drawn degree 16) | | | |
| `HUB_LINK`, `LEAF_LINK`, `LEAF_STRENGTH` | 2.5, 0.6, 0.9 | 350 and 84 px | 180 and 43.2 px | 350 and 84 px |
| `HUB_ARC` | 2.2 × `distance` | 308 px | 158.4 px | 308 px |
| R_h for h = 5 / 10, before the cut | max(`ringMin`, h × `HUB_ARC` / 2π) | 245.1 / 490.2 px | 126.1 / 252.1 px | 245.1 / 490.2 px |
| D-2957's 1.5 × `distance` | | 210 px | 108 px | 210 px |

---

### FR-GRP-01 The natural ring, the aspect limit, hubs apart (adds to AC-1…AC-73)

- **AC-74** **Small graphs keep a natural size (R257; D-2944, D-2947, D-2948, D-2950; T2).**
  1. Tři sousedé at depth 1 (4 nodes), in the tall panel (canvas 372 × 1,250), the panel at 288 px (260 × ≥ 600), the full view at 1,440 × 980 (W × 640) and on the phone at 412 × 915 and 360 × 800: Balkon, Půda and Sklep's mark centres lie on one circle around Tři sousedé's (`rx` = `ry` ± 1 px) at θ = −90°, 30° and 150° (± 1°), in that order (R121), with radius `ringMin` for that canvas (± 1 px): 93, 90, 140, 103 and 90. Their labels need less, so the natural radius is `ringMin`.
  2. In the tall panel the three mark centres span 1.5 × 93 = 139.5 px vertically (± 2), Tři sousedé's mark centre is at the canvas's centre (± 0.5 px), and nothing is drawn in the canvas's top or bottom 500 px (0.13.1 spread these marks over about 850 px). No fill is measured. Depths 2 and 3 draw the same 4 nodes and the same picture.
  3. For every ring graph of AC-75 (1), at each of its sizes, the radii follow R257's natural-radius rule with the measure in use: where neither cap shortened a radius, `rx` = `ry` = `r` (± 1 px); every two adjacent depth-1 footprints, and every depth-1 footprint and the centre's, are at least 8 px apart (± 0.5); and when `r` is above `ringMin`, at `r − 1` some such gap is below 8 px.
  4. **Growth** (L1, hand-built models): a centre (title `Střed`) with n = 1…13 depth-1 nodes titled `Bod číslo 01`, `Bod číslo 02`, … (12 characters each, degree 1), on a 900 × 640 canvas with the full view's options and on 260 × 600 with the panel's: `r(n)` never decreases by more than 3 px from one n to the next (D-2974: 12 slots clear their labels slightly tighter than 11); it equals `ringMin` for n = 1 and 2; and on 900 × 640, `r(13)` is above 140 (the ring grows with the count).
  5. Plán at depth 1 in the full view (9 depth-1 nodes): a circle of the natural radius (`rx` = `ry` ± 1 px), Rozpočet at the top and R121's order clockwise, and `r` below `capY` (the ring no longer reaches the canvas's top and bottom); at the first paint the scale is exactly 1.

  *(L1 with the real d3-force for 3…5; L5 for 1, 2, 5; L5p for 1; L6 once for 1 in the panel)* Test: `fr_grp_01_ac74_small_graphs_keep_a_natural_size`
- **AC-75** **The 1.4 aspect limit, for rings and force layouts (R257; D-2944, D-2949, D-2956; AP-2325, AP-2331, AP-2332; T2).**
  1. **Rings.** For Plán at depth 1, Plán at depth 2 with the Tags type hidden (14), `#účty` at depths 1 and 2, Den at depths 1 and 2, Rozpočet at depth 1, Paprsek 01 at depth 1, Domácnost at depth 1, Tři sousedé at depth 1 and Přístav at depth 1 (AP-2326), on the canvases 372 × 1,250, 260 × 600, 452 × 600, 212 × 600, the full view's W × 640 and the phone canvases at 412 × 915 and 360 × 800: either max(rx, ry) ≤ 1.4 × min(rx, ry) (± 1 px), or (AP-2325) the shorter radius equals its cap (± 1 px) and the longer one is the smallest at which adjacent depth-1 footprints are 8 px apart (± 1 px). `rx` ≤ `capX` and `ry` ≤ `capY` (± 1 px) in every case, except `rx` on the 212 px canvas, which has no width cap (D-2956).
  2. In the panel at 288 px, Plán and Rozpočet at depth 1 are capped across (`rx` = `capX` ± 1 px) and taller than 1.4 × `rx`, and every depth-1 label is shown at the first paint at scale 1 (FR-GRP-05 AC-14; AP-2325), except `#nápad` on Plán (D-2998).
  3. **Force layouts.** For Rozcestník at depths 1 and 2 (the hub generated), Uzel 01-a at depths 1 and 2, Třicítka at depth 1, Plán at depths 2 and 3, Domácnost at depth 2 and Souhvězdí at depth 2, in the full view, the tall panel, the panel at 288 and 480 px (where the panel draws them, ≤ 60 nodes) and on the phone at 412 × 915, R257's Fill row holds, and the layout reports whether the fallback ran (the contract's flag). The fallback runs only when it must: in L1, the same layout forced to stay in the capped room (the contract's test option) gives at least one node whose label box meets another node's mark box or leaves the capped room.
  4. In the tall panel, Rozcestník at depth 1 (41 dots): unless the fallback ran, the drawing is at most 487 px tall (1.4 × the room's 348 px width, ± 1) and centred vertically on the canvas's centre (± 0.5 px); 0.13.1 spread it over the panel's full height.
  5. **Below a 260 px canvas** (the panel at 240 px, canvas 212 × ≥ 600; AP-2331): for force layouts the width doesn't bind: the capped room is the room's height tall and that height ÷ 1.4 wide, centred, and may run past the canvas's sides; only the height is measured (≥ 80 % of the capped room's height, inside it vertically) and the camera fits the height (D-2937 BP-3). For rings, (1) holds without the width cap.
  6. In every case of (1)…(4) every footprint lies inside the room (± 0.5 px) and the first-paint scale is exactly 1.

  *(L1 with the real d3-force; L5; L5p for the phone sizes)* Test: `fr_grp_01_ac75_aspect_limit_for_rings_and_force_layouts`
- **AC-76** **Heavy nodes and hub mode (R258; D-2951, D-2952, D-2954; AP-2326; T2).**
  1. The pure rule (`heavyNodes(model)`, contract §21) on the fixture's drawn models, every type shown unless stated:

     | Graph | N | q | Heavy |
     | --- | --- | --- | --- |
     | Domácnost at depth 1 | 8 | 1 | none (drawn degrees at most 2) |
     | Domácnost at depth 2 | 47 | 5 | Zahrada, Dílna, Knihovna, Garáž, Kuchyně (11, 11, 11, 10, 9) |
     | Tři sousedé at depths 1…3 | 4 | 1 | none |
     | Plán at depth 1 | 10 | 1 | none (Rozpočet has the most drawn links, 3) |
     | Plán at depth 2 | 19 | 2 | Rozpočet, Zápis (6 each) |
     | Plán at depth 3 | 22 | 3 | Rozpočet, Zápis (the third, Shrnutí, has 4) |
     | Plán at depth 2, Tags hidden | 14 | 2 | none: Rozpočet 4, Zápis 5 (their vault-wide 6 doesn't count) |
     | `#účty` at depth 2 | 14 | 2 | Plán (9), Rozpočet (6) |
     | Den at depth 1 / depth 2 | 3 / 11 | 1 / 1 | none / Plán (9) |
     | Rozcestník at depths 1 and 2, Široký at depth 1, Uzel 01-a at depths 1 and 2, Paprsek 01 at depth 1, Třicítka at depth 1 | — | — | none (the centre never counts) |
     | Souhvězdí at depth 1 / depth 2 | 11 / 150 | 1 / 15 | none / Hvězda 01…10 (15 or 16 each; the Mlhovina have 2) |
     | Přístav at depth 1 (AP-2326) | 12 | 2 | Kotva (7), Maják (6) |

  2. **Hand-built models** (L1 table): q is 1 for N = 2 and 11, 2 for N = 12 and 21, 3 for N = 22, 15 for N = 150. With N = 32 (q = 4) and non-centre drawn degrees 9, 8, 7, 7, 7 for the nodes a, b, c, d, e (in R121's order) and at most 2 for the rest: heavy = a, b, c, d (e loses the tie by R121's order). A node inside the quota with 5 drawn links isn't heavy; with 6 it is. A centre with drawn degree 30 is never heavy and takes no place in q.
  3. **Hub mode** is on exactly for the graphs of (1) with a heavy node (Domácnost at depth 2, Plán at depths 2 and 3, `#účty` at depth 2, Den at depth 2, Souhvězdí at depth 2, Přístav at depth 1) and off for the others; the force configuration says so (L1).
  4. **The forces in hub mode** (L1, from the force configuration of Domácnost at depth 2, with the full view's options and with the panel's): each node's strength is the view's `charge` × min(4, √d): × √11 ≈ 3.317 for Zahrada, Dílna and Knihovna, × √10 ≈ 3.162 for Garáž, × 3 for Kuchyně, × √7 ≈ 2.646 for Domácnost, × √3 for Katalog, × √2 for Bylinky and Nářadí, × 1 for every leaf; the links Domácnost–each hub, Zahrada–Kuchyně and Dílna–Garáž are 2.5 × `distance` (350 / 180 px) at strength 0.6; the links to `Zahrada 01`…, Adresa and Klíče (drawn degree 1) are 0.6 × `distance` (84 / 43.2 px) at strength 0.9; the links to Bylinky, Nářadí and Katalog are `distance` at 0.6.
  5. **Rings with two heavy depth-1 nodes.** Přístav at depth 1 (12 drawn nodes, tiles; AP-2326) in the full view and the panel at 288 px: Kotva at −90°, Maják in slot ⌊11/2⌋ = 5 (θ ≈ 73.6°), Bóje 1…4 in slots 1…4 and Bóje 5…9 in slots 6…10, clockwise (± 1°); R121's order alone would put Maják in slot 1. `#účty` at depth 2 (n = 3, h = 2): Plán at −90°, Rozpočet at 30°, Faktury at 150° (slots 0 and ⌊3/2⌋ = 1 for the heavy nodes, the same as R121's order). With one heavy node the order is R121's: Den at depth 2 has Plán at −90° and Nákup at 90°.
  6. **Hub room** (L1, hand-built): two heavy depth-1 nodes with 1-character titles on a 360 × 540 canvas with the full view's options: `r` ≥ 2 × 308 / 2π = 98.0 (± 0.5), although `ringMin` is 90 and the labels need less.
  7. **L2:** for random drawn models of 2…150 nodes with random degrees and a random R121 order, the heavy set has at most q nodes, each with drawn degree ≥ 6, never the centre, and no non-heavy, non-centre node comes before a heavy one in the order (drawn degree descending, then R121's).

  *(L1; L2; L5 for 5)* Test: `fr_grp_01_ac76_heavy_nodes_and_hub_mode`
- **AC-77** **Hubs keep apart (R258; D-2945, D-2953, D-2957; AP-2328; T2).** Domácnost at depth 2 (47 nodes, five heavy), at the first paint, positions in layout units, `distance` the view's (140 in the full view and on the phone, 72 in the panel):
  1. **(a) Apart:** every two of Zahrada, Dílna, Knihovna, Kuchyně and Garáž are at least 1.5 × `distance` apart (210 px; 108 px), in the full view at 1,440 × 980 and in the tall panel (AP-2328: not in the 288 px panel or on the phone, where the canvas can't hold it).
  2. **(b) Own clusters:** each of the 36 leaves of a single hub (`Zahrada 01`…`08`, `Dílna 01`…`07`, `Knihovna 01`…`09`, `Kuchyně 01`…`06`, `Garáž 01`…`06`) is nearer its own hub than any other of the five.
  3. **(c) Shared leaves between:** Bylinky is nearer Zahrada, and nearer Kuchyně, than Zahrada is to Kuchyně; Nářadí likewise with Dílna and Garáž; Katalog is nearer each of Knihovna, Dílna and Garáž than the closest two of these three are to each other.

     (b) and (c) hold in the full view, the tall panel, the panel at 288 px and on the phone at 412 × 915 and 360 × 800, except Katalog's three-hub rule in the tall panel and the panel at 288 px, which is printed, not required (D-2975: the fallback stretches the hub ring there so far that no place meets it).
  4. **The hub ring:** Dílna (the first in R121's order) is directly above Domácnost (|x − cx| ≤ 1 px, y < cy), and the five hubs' angles around the centre run Dílna, Knihovna, Zahrada, Garáž, Kuchyně clockwise. Domácnost's mark centre is at the canvas's centre (± 0.5 px); every pair of marks is at least 2 px apart (AC-54).
  5. Souhvězdí at depth 2 in the full view (150 nodes, ten heavy): Hvězda 02 directly above the centre and the ten hubs clockwise in R121's order (02…09, 01, 10); AC-54 holds; (a)…(c) for its hubs, leaves and Mlhovina are printed, not required.
  6. Two page loads give the same positions (± 0.01 px) for Domácnost at depth 2 at each size of (3) (D-913).

  *(L1 with the real d3-force at every view's size and options; L5; L5p for the phone; L6 once in the full view, from the nodes' accessibility frames)* Test: `fr_grp_01_ac77_hubs_keep_apart`
- **AC-78** **Without a heavy node, 0.13.1's forces (R258; D-2954; AP-2330; T2).**
  1. For every graph of AC-76 (1) with no heavy node and more than 14 drawn nodes (Rozcestník at depths 1 and 2, Široký at depth 1, Uzel 01-a at depths 1 and 2, Třicítka at depth 1), the force configuration is 0.13.1's: every link at `distance` and strength 0.6, every node's strength `charge`, the collide radii and the tick count unchanged.
  2. On canvases whose capped room equals the room (820 × 640 with the full view's options: room 772 × 592; 300 × 340 with the panel's: room 276 × 316), the positions of those graphs equal the positions 0.13.1's `layout()` gives for the same input and size (± 0.01 px), recorded from 0.13.1's `graph/layout.ts` and `graph/room.ts` (main at 700f9ec9, before GL changes them) into `tests/fixtures/vaults/graph-hubs/expected/layout-0131.json` by the generator contract §21 names (AP-2330, D-2965).
  3. In hub mode only R258's rules change the forces: on Plán at depth 2 the link Plán–Shrnutí (neither end heavy, Shrnutí has 4 drawn links) stays at `distance` and 0.6.

  *(L1)* Test: `fr_grp_01_ac78_no_heavy_node_keeps_the_old_forces`
- **AC-79** **Live updates and size changes on the new layout (R257, R258; D-2958, D-2924, D-913; AP-2327; T2).**
  1. Domácnost at depth 1, in the full view and in the panel at 288 px: another program adding `Viz [[Domácnost]].` to `Pages/Tři sousedé/Sklep.md` adds Sklep within 2 s, and the ring re-spaces to 8 at 45° steps in the order Dílna, Knihovna, Zahrada, Garáž, Kuchyně, Sklep, Adresa, Klíče (Sklep's vault-wide degree is now 2), on the radii a fresh layout of the new result gives at that canvas size (± 1 px; the test compares with `layout()` of the new result and with a reload of the route). Removing the line again re-spaces to 7 on a fresh layout's radii. The centre stays at the canvas's centre (± 0.5 px).
  2. Plán at depth 1: AC-20's edit (Osamělá links Plán) re-spaces the ring to 10 at 36° steps on the radii a fresh layout gives for those 10 (± 1 px), in the full view and in the panel (graph-panel.md FR-GRP-01 AC-39); this replaces AC-70 (5)'s "same `rx` and `ry`".
  3. Den at depth 2 (a ring of 2 and 8 deeper nodes, hub mode on through Plán): another program adding `Viz [[2026-10-07]].` to Osamělá makes Osamělá a depth-1 node within 2 s; the ring becomes Plán, Nákup, Osamělá at −90°, 30°, 150° on a fresh layout's radii; every deeper node is outside the new ellipse and no two marks are closer than 2 px; a deeper node that was outside the new ellipse and at least 8 px from every ring footprint keeps its position (± 0.5 px), and one that wasn't is placed as a new node is, next to its first kept neighbour and outside the ring (AP-2327).
  4. **The hub mode switch keeps the picture above 14.** With the hub generated, Rozcestník at depth 1 in the full view (41 dots, hub mode off): another program adding ` [[Paprsek 02]] [[Paprsek 03]] [[Paprsek 04]] [[Paprsek 05]] [[Paprsek 06]]` to the end of `Pages/Hub/Paprsek 01.md`'s body adds 5 edges within 2 s and makes Paprsek 01 heavy (6 drawn links, q = 4): hub mode turns on, and every node keeps its position (± 0.5 px; AC-20). A reload of the route then draws the fresh hub-mode layout: positions equal `layout()` of that result (± 0.01 px) and differ from those before the edit.
  5. **Size changes:** in the panel, Tři sousedé's ring 150 ms (± 50 ms) after a width drag from 288 to 480 px is a fresh layout's for the 452 px canvas: radius `ringMin` = 113 (± 1 px). In the full view, resizing the window from 1,440 × 980 to 1,200 × 900 lays Domácnost at depth 2 out fresh for the new canvas (positions equal `layout()` at the new size, ± 0.01 px), and AC-77 (b), (c) and (4) hold there.

  *(L1 for the fresh radii; L5; L6 once for 1 with the helper process)* Test: `fr_grp_01_ac79_live_updates_and_resizes_on_the_new_layout`
- **AC-80** **The phone draws the Mac's new layout (R257, R258; D-2947, D-913; T2).** On the phone at 412 × 915, 360 × 800 and in landscape at 915 × 412, for Tři sousedé at depth 1, Domácnost at depths 1 and 2, Plán at depths 1 and 2 and Přístav at depth 1: the node positions (layout units, read from the DOM) equal `layout(buildModel(result, { sizeByLinks: true, scale: 'full' }), size)` called with the phone canvas's size and no phone-only option (± 0.01), as android-graph.md FR-GRP-01 AC-64 (D-2947); no test compares with fixed positions. On that layout: Tři sousedé's three marks are on a circle of radius `ringMin` for the canvas (103, 90, 90; ± 1 px); AC-77 (b), (c) and (4) hold for Domácnost at depth 2 at 412 × 915 and 360 × 800; at the first paint every node lies inside the canvas with a 24 px margin at a scale of at most 100 % (D-3027). A rotation still lays out at once with `previous` and refits (D-3014, D-3026). *(L1; L5p; LA once on the `pixel_7` AVD: positions read over CDP, `layout()` run in the test runner for the reported canvas size)* Test: `fr_grp_01_ac80_phone_draws_the_new_layout`

### FR-GRP-05 Labels on the new layout, and the owner's check (adds to AC-1…AC-15)

- **AC-16** **Every label of the new small rings at the first paint (R254, R257; D-2912, D-2923; AP-2329; T2).** Tři sousedé, Domácnost and Přístav (AP-2326), each at depth 1: in the full view at 1,440 × 980 every `[data-graph-label]` has `data-label-shown="true"`; in the panel at 288 px and in the tall panel every node with `data-depth="1"` does; in each the first-paint scale is exactly 1.000 and no label is cut (every title is at most 22 characters). These graphs join R254's two target lists, and the tall panel joins the panel list's sizes. FR-GRP-05 AC-13 and AC-14 keep their graphs and hold on GL's layout (for Plán and Rozpočet at depth 1 in the panel, through AP-2325). *(L5)* Test: `fr_grp_05_ac16_every_label_of_the_new_small_rings`
- **AC-17** [manual] **The owner's check on 0.14.0 (D-2946).** On the released 0.14.0 build, the owner opens his own vault and looks, in light and dark, at his tall right panel, the full view and the phone's graph page for two notes with several heavy neighbours at depth 2 and one note with a few neighbours at depth 1. He records in `qa/manual/gl.md`, without titles from his vault (D-62), whether small graphs sit mid-canvas at a natural size, whether the hubs are apart with their own leaves around them, and whether labels can be read at the first paint; each deviation becomes an issue or is accepted. Slice GL is done only after this check (D-2946). *(manual)*

### NFR-PERF-11 The layout's time in hub mode (adds to AC-1…AC-5)

- **AC-6** **A 150-node layout stays fast with hubs (plan §6; D-2952, D-2953, D-2940; AP-2333).**
  1. In L1 on the reference machine (D-59), `layout()` alone (no query, no paint) on a 900 × 640 canvas with the full view's options, 3 warm-up runs and then 20 timed runs for each of: Rozcestník at depth 2 (150 nodes, the hub generated, no heavy node); Souhvězdí at depth 2 (150 nodes, ten heavy, the hub ring); and Souhvězdí at depth 2 with the fallback forced (the contract's test option, so the fill step and `settle` run twice). Each p95 is at most **60 ms** (about 40 ms before GL, D-2940). The three numbers are printed with NFR-PERF-11 AC-2's report. It runs in the nightly gate (D-3151, as D-2972 allows).
  2. NFR-PERF-11 AC-1 and AC-3 (L6, the generated vault, depth 2, 225 ms) and AC-5 (LA nightly) run again with GL's layout, unchanged; their p95 values go into the build's decision. Souhvězdí at depth 2 in the built app's full view (from `graph-request` to `graph-ready`, 20 runs) is reported with them, without a target.

  *(L1 benchmark; L6 and LA reported)* Test: `nfr_perf_11_ac6_layout_time_in_hub_mode`

---

## Tags as nodes (D-2981…D-2984)

The owner's L6 run of GL (2026-12-12): "display tags in the graph as object (nods or dot) and colored name below it", "Like other objects", "The tag's own colour", "`#name`", "In slice GL". The pill of R113, R242 and FR-GRP-08 AC-7 goes in the full view, the panel and the phone (D-2981); a tag node is drawn by R242's tile and dot rules with the Tag type's icon (D-2982), in the tag's own colour or grey (D-2983), with the label `#name` below it under R243 (D-2984). Because the label is part of the node's footprint (§20.4.1, §21.2), GL's ring, room and fill rules now count it. These criteria amend D-909, D-2850 (AP-2263; its count rule kept: tag nodes still count toward the 14) and D-2854's pill row.

**Risk tier T2** (no vault write): a tag drawn in the Tag type's colour (green in the fixture's `tag.yml`) instead of its own or grey; a label that hides which tag it is (the cut, the `#`); a ring whose spacing ignores tag labels, so they collide; ranks that skip tags, so a tag's label hides an object's it should yield to, or the reverse.

**Fixtures.** `tests/fixtures/vaults/graph/` unchanged: its tags cover every colour case (`#Účty` blue, `#Finance` orange, `#Zdraví` green, `#Archiv` no colour, `#Cestování` the unknown `magenta`, `#nápad` virtual); `new-empty/.tegg/types/tag.yml` gives the Tag type `icon: hash` and `color: green`, so a tag drawn in the type's colour is caught. One runtime note, written into the temporary copy by the tests that name it (never committed): **Dlouhý štítek** `Pages/Dlouhý štítek.md` (`type: page`, frontmatter `tags: [rozpočtové-plánování-na-rok-2027]`, body `Souvisí s [[Plán čtvrtletí]].`); with it Plán has 11 objects at depth 1 and the virtual tag `#rozpočtové-plánování-na-rok-2027` is at depth 2 from Plán and depth 1 from Dlouhý štítek (3 nodes). A variant writes the same `tags:` value in NFD bytes.

**Test files** (proposal for the contract): L1 `app/test/graph_gl_tags.ac.test.ts`; L5 `app/webkit/graph_gl_tags.ac.test.ts`; L5p `app/webkit/phone_graph_gl_tags.ac.test.ts`; L6 a new case in `app/e2e/graph_gl.ac.test.ts`; LA a new case in `app/e2e-android/android_graph.ac.test.ts`.

### R260. Tag nodes (FR-GRP-05, FR-GRP-07, FR-GRP-08, FR-TAG-05; D-2981…D-2984; replaces R242's row Tag node, R113's Tag pill, R243's sentence "A tag pill's text is part of its mark and isn't a label")

| Part | Rule |
| --- | --- |
| Shape | As an object node (R242): `data-shape="tile"` up to 14 drawn nodes, `data-shape="dot"` above; never `pill`. Tag nodes still count toward the 14 (D-2850's count). The same in the full view, the panel and the phone (D-2981). |
| Size | R242's sizes by `data-size-step` from the tag's vault-wide degree (D-975): with `Size nodes by links` on `small` 28 / 10, `medium` 32 / 14, `large` 36 / 18; off `default` 28 / 10; a tag as the centre 38 / 16 with `[data-centre-ring]`, not grown with its degree. No panel size of its own (D-2851; R114's 22 px pill goes). |
| Icon | A tile holds one `[data-icon]`: the Tag type's icon as FR-GRP-05 AC-1 takes every type's (`hash` in the fixture), 16 px, 20 px in the centre. A dot holds none (D-2834). |
| Colour | c = the tag's colour token (one of the eight, D-707). Tile: fill `--type-<c>-bg`, 1.5 px border and icon `--type-<c>`; dot: fill `--type-<c>`. **Neutral** (no colour, an unknown value, a virtual tag): tile fill `--hover`, border and icon `--muted`; dot fill `--muted` (AP-2335). The Tag type's own `color` is never used (D-2983). |
| Label | One `[data-graph-label]` per tag node, as R243's for objects: the text `#` and the display name (D-711), NFC; cut by R243 with the `#` counted (AP-2334); 11.5 px on screen, weight 500 at depth 0–1 and 400 deeper; fill `--type-<c>` (neutral: `--muted`) at every depth (AP-2336); halo `stroke` `--canvas` 3.5 px, `paint-order: stroke`; the box's top ≥ the mark's bottom + 4 px. In dot mode the hovered or keyboard-focused tag's label holds the Tag type's `[data-icon]` before the text, in the label's colour (AP-2337). |
| Rank and plan | Tag labels take R243's ranks like object labels (ties: vault-wide degree descending, depth ascending, sort key `tag:<key>`) and follow its overlap rule; a tag centre's label and a hovered or focused tag's label are always shown. |
| Rings | The selection ring, the keyboard focus ring, the centre ring and the hover ring of an object node of the same shape: a rounded square 5 px outside a tile, a circle 5 px outside a dot (D-2854's tile and dot rows; its pill row goes). |
| Highlight | R244 unchanged: a dimmed tag node is dimmed with its label. |
| Name | Accessible name and description unchanged (`#Účty, Tag`, R121; android-graph.md FR-UX-08 AC-39 on the phone); a cut label never changes the name. |
| DOM | `g[data-graph-node]` keeps `data-type="tag"`, `data-tag-key="<key>"` (NFC), no `data-path`, and `data-node-key`, `data-size-step`, `data-mode`; `data-shape` is `tile` or `dot`. `[data-node-mark]` is an object's (a `g` holding the `rect` and the icon for a tile, a `circle` for a dot); `[data-graph-label]` carries `data-label-shown` and `data-label-rank`, with `data-user-content` on its `<text>`. No canvas holds an element of class `graph-pill` or `graph-pill-text` or a `data-shape="pill"`. |
| Footprint | An object node's (§20.4.1, §21.2): the mark box (with the centre ring for a centre) joined with the label box below it (`lw` the label's width with its halo, `lbelow` R243's gap and line), so R257's natural radius, caps, aspect, fill and room count tag labels (D-2982). |
| Legend | The Types filter's Tag row swatch: AP-2338. |
| Not here | The Graph display on views draws no tag nodes (D-2841), unchanged. |

### FR-GRP-08 Tags as tiles and dots with a coloured `#name` (adds to AC-1…AC-7)

- **AC-8** **A tag's mark is an object's mark (R260; D-2981, D-2982; T2).** No stored state.
  1. Plán at depth 1 (10 drawn, tiles): `#účty` and `#nápad` have `data-shape="tile"`, `data-size-step="small"` (degree 3 and 2) and a 28 px square `[data-node-mark]` (± 0.5) holding exactly one `[data-icon]`, `hash`, 16 px. Rozpočet at depth 1: `#účty` and `#finance` the same.
  2. Plán at depths 2 (19 drawn) and 3 (22): every tag node (`#účty`, `#nápad`, `#finance`, `#cestování`, `#archiv`; at depth 3 also `#zdraví`) has `data-shape="dot"`, a 10 px circle and no `[data-icon]`, at 25 %, 100 % and 400 % zoom.
  3. `#účty` as the centre at depth 1 (4 nodes) and depth 2 (14): a 38 px tile with `data-size-step="centre"`, `[data-centre-ring]` and a 20 px `hash` icon; its neighbours tiles.
  4. With `Size nodes by links` unticked: every tag node `default`, 28 px tiles at depth 1, 10 px dots at depth 2. L1 (hand-built models): a tag of vault-wide degree 5 is `medium` (32 / 14) and of degree 20 `large` (36 / 18), as an object node of that degree.
  5. With `icon: bookmark` written into the copy's `.tegg/types/tag.yml` before opening, every tag tile holds `bookmark` instead of `hash`.
  6. Tags still count toward the 14: Plán at depth 2 (14 object nodes, 5 tag nodes) draws dots; `#účty` at depth 2 (14 drawn) draws tiles. Hiding the Tags type hides every tag node; there is no other way (D-2837).
  7. In no graph of this criterion does any `[data-graph-node]` have `data-shape="pill"` or any canvas element the class `graph-pill` or `graph-pill-text`; every tag node keeps `data-type="tag"` and `data-tag-key` (`účty`, `nápad`, …) and has no `data-path`.
  8. The panel at 288 px draws (1)…(3) with the same shapes, sizes and icons.
  9. In the built app (L6 once), Plán at depth 1 in the full view: the accessibility frame of `#Účty, Tag` has the height of Shrnutí's frame (± 3 px; both a 28 px tile and a one-line label below it); a pill's frame was 26 px high with no label.

  *(L1 for `shapeOf`, `markBox` and the sizes; L5; L6 once)* Test: `fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot`
- **AC-9** **The tag's own colour, grey without one (R260; D-2983, D-707; AP-2335; T2).** Computed styles, light and dark:
  1. **Tiles:** `#Účty` (Plán at depth 1) fill `--type-blue-bg`, border and icon `--type-blue`; `#Finance` (Rozpočet at depth 1) orange; `#Zdraví` (Petr at depth 1) green; `#Archiv` (Shrnutí at depth 1, no colour), `#Cestování` (Zápis at depth 1, `magenta`) and `#nápad` (Plán at depth 1, virtual): fill `--hover`, border and icon `--muted`.
  2. **Dots** (Plán at depth 3): `#účty` `--type-blue`, `#finance` `--type-orange`, `#zdraví` `--type-green`; `#archiv`, `#cestování`, `#nápad` `--muted`.
  3. **Never the Tag type's colour:** no neutral tag node's mark, icon or label resolves to `--type-green` or `--type-green-bg` (the fixture's `tag.yml` says `color: green`); with `color: red` written into the copy's `tag.yml` before opening, every tag node's colours are those of (1) and (2).
  4. **Live** (FR-GRP-08 AC-5's steps): another program changing `color: blue` to `color: green` in `Tags/Účty.md` turns `#Účty`'s tile, icon and label (Plán at depth 1) and its dot and label (depth 2) green within 2 s; removing `color` makes them neutral within 2 s; choosing `Green` on `tag/účty` and going Back shows them green. The graph writes nothing.
  5. The panel at 288 px at depths 1 and 3: the same colours.

  *(L1 for the colour choice; L5 computed styles)* Test: `fr_grp_08_ac9_tag_colour_or_grey`
- **AC-10** **The label `#name` below the mark (R260, R243; D-2984; AP-2334, AP-2336, AP-2337; T2).**
  1. Every tag node holds exactly one `[data-graph-label]`; its `<text>` (with `data-user-content`) reads `#Účty`, `#Finance`, `#Zdraví`, `#Archiv`, `#Cestování`, `#nápad` (`#` and the display name, D-711, NFC); its box's top is ≥ the mark's bottom + 4 px. The accessible name stays `#Účty, Tag` and the description is unchanged.
  2. **Style:** 11.5 px on screen at 50 %, 100 % and 250 % zoom; weight 500 at depth 0–1 and 400 at depth ≥ 2; `fill` the tag's colour at every depth (`--type-blue` for `#Účty`, `--type-orange` for `#Finance` at depth 2, `--muted` for `#Archiv`, `#Cestování`, `#nápad`; AP-2336); `stroke` `--canvas`, `stroke-width` 3.5 px, `paint-order` beginning with `stroke`; light and dark.
  3. **The cut** (AP-2334), with the runtime Dlouhý štítek: centred on Dlouhý štítek (depth 1) the tag's label reads `#rozpočtové-plánování…` (22 characters, the `#` counted); from Plán at depth 2 it reads `#rozpočtové-pláno…` (18). Its accessible name keeps `#rozpočtové-plánování-na-rok-2027, Tag`. The NFD variant gives the same NFC label and name. L1: a `#` and name of exactly 22 (depth 1) or 18 (depth 2) characters isn't cut.
  4. **Ranks:** `labelRanks` gives every node a rank, tag nodes included (L1). Selecting Rozpočet on Plán's graph gives, at depth 2, Zápis 3, `#účty` 4, Jana 5, Výdaje 6, `#finance` 7 (vault-wide degree 6, 3, 3, 1, 1; `#účty` before Jana by depth; Výdaje before `#finance` by sort key); at depth 1, Zápis 3, `#účty` 4. FR-GRP-05 AC-10's invariants 1…3 hold with the tag labels, for its graphs and zooms. On `#účty`'s graph its own label has rank 1 and is shown. Hovering or focusing a tag whose label is hidden shows it at once (± 1 frame); leaving restores the earlier set.
  5. **Dot mode** (Plán at depth 2): hovering `#účty` shows its label with the `hash` `[data-icon]` before `#Účty`, the icon in `--type-blue` (AP-2337); leaving removes it; focusing it with the arrows does the same. In tile mode no tag label holds an icon.
  6. **Highlight:** selecting Rozpočet on Plán's graph at depth 2 dims `#nápad`, `#cestování` and `#archiv` with their labels (computed `opacity` 0.25) and leaves `#účty`, `#finance` and their labels undimmed (FR-GRP-03 AC-10 (1)'s sets).
  7. The panel at 288 px: (1), (2) and (4)'s ranks the same.

  *(L1 for the text, the cut and the ranks; L2: FR-GRP-05 AC-10's invariants on random models with tag nodes; L5)* Test: `fr_grp_08_ac10_tag_label_hash_name_below`
- **AC-11** **Tags as nodes on the phone (R260; D-2981; T2).** At 412 × 915 and 360 × 800:
  1. Plán at depth 1: `#účty` a 28 px tile in `--type-blue-bg` / `--type-blue` with `hash`, its label `#Účty` in `--type-blue` shown below it; `#nápad` a neutral tile with the label `#nápad` in `--muted`. At depth 2: 10 px dots in the colours of AC-9 (2), no icon.
  2. Label ranks on the phone (no hover step, android-graph.md FR-GRP-05 AC-12): selecting Rozpočet at depth 2 gives Zápis 3, `#účty` 4, Jana 5, Výdaje 6, `#finance` 7; that criterion's invariants hold with the tag labels at both widths.
  3. A tap within 24 px of `#účty`'s tile selects it and shows its sheet (`Tag · 3 connections`); its TalkBack name is still `#Účty, Tag, 3 connections, 1 step from the centre`.
  4. No canvas element has the class `graph-pill`; FR-GRP-01 AC-80's positions (equal to `layout()`, with the tag footprints of AC-85) hold.
  5. **LA once** on the `pixel_7` AVD: over CDP, Plán's graph at depth 1 has `[data-tag-key="účty"][data-shape="tile"]` holding a shown `[data-graph-label]` that reads `#Účty`.

  *(L5p; LA once)* Test: `fr_grp_08_ac11_tags_as_nodes_on_the_phone`

### FR-GRP-01 The layout counts a tag's label (adds to AC-1…AC-80; AC-81…AC-84 are AND-6's)

- **AC-85** **Tag footprints carry their label (R257, R260; D-2982; T2).**
  1. L1: for every tag node of Plán at depths 1…3, `#účty` at depths 1 and 2 and Rozpočet and Zápis at depth 1, with both scales, `footprint(n)` equals that of an object node with the same mark, depth and label text: `lw` = the label's width + 2 × 3.5 > 0, `lbelow` = `LABEL_BELOW`; `labelRect` is not empty and lies below the mark; for `#účty` as the centre, `w`, `top` and `bottom` include the centre ring (3 + 1.5 px).
  2. With those footprints R257 holds for every ring graph with a tag node (Plán, Rozpočet, Zápis, Shrnutí, Petr and Dlouhý štítek at depth 1; `#účty` at depths 1 and 2; Den at depth 2): AC-74 (3)'s natural-radius rule (adjacent depth-1 footprints, tag labels included, and each with the centre's at least 8 px apart; at `r − 1` some gap below 8 px when `r` is above its bounds), AC-75 (1)'s aspect rule and (6)'s room; and for force layouts with tag nodes (Plán at depths 2 and 3) R257's Fill row and AC-75 (6).
  3. L5, the full view at 1,440 × 980 and the panel at 288 px: at the first paint of Plán at depth 1 and `#účty` at depth 1, no shown tag label's box intersects another node's mark box or another shown label (R254 Label room), and every tag label at depth 1 is shown (AP-2339), except `#nápad` on Plán in the panel (D-2998).
  4. Unchanged by this sub-section: AC-78's golden positions (`layout-0131.json` holds no tag node), AC-76's heavy sets (drawn degrees), AC-76 (5)'s slots on `#účty` at depth 2 (Plán −90°, Rozpočet 30°, Faktury 150°) and AC-80 (the phone equals `layout()`).
  5. Another program changing `title: Účty` to `title: ÚČTY` in `Tags/Účty.md` (the same tag: another name would make it another tag's file, tags.md FR-TAG-02 AC-3; D-2999) changes the label to `#ÚČTY` within 2 s with every position kept (± 0.5 px; FR-GRP-01 AC-13's rule for a drawn node's rename); a reload of the route then draws positions equal to `layout()` of the new result (± 0.01 px).

  *(L1 with the real d3-force; L5)* Test: `fr_grp_01_ac85_layout_counts_the_tag_label`

### FR-LNK-12 The rings on tag nodes (adds to AC-1…AC-25)

- **AC-26** **Hover, selection and focus rings as on objects (R260; D-2854, D-917, D-1164).** In hover mode with nothing stored (1,000 ms): resting on `#účty` at Plán's depth 1 shows `[data-hover-ring]` as a rounded square 5 px outside its 28 px tile (38 px ± 0.5), `--hl`, 2.5 px, one running animation of 1,000 ms; at depth 2 a circle 5 px outside its 10 px dot (20 px ± 0.5). In click mode a click on `#účty` gives it `[data-selection-ring]` 3 px outside the mark (a rounded square around a tile, a circle around a dot, `--hl` 1.5 px) as on Rozpočet; the keyboard focus ring (Tab and the arrows) lies 5.5 px outside the mark as on an object of that shape. The same in the panel. Under Reduce motion the hover ring is drawn full at once. L1: `hoverRing` takes `tile` or `dot` only. *(L1; L5)* Test: `fr_lnk_12_ac26_rings_on_tag_nodes`

### FR-TAG-05 Contrast of tag nodes (adds to AC-1…AC-9; replaces AC-9's pill checks)

- **AC-10** **Tag colours on the canvas (D-709, D-129, D-2983).** Token check for the eight colours and the neutral case, light and dark: the label colour (`--type-<c>`, neutral `--muted`) on `--canvas` ≥ 4.5:1; the tile's icon on its fill (`--type-<c>` on `--type-<c>-bg`, `--muted` on `--hover`) ≥ 3:1; the dot's fill on `--canvas` ≥ 3:1 (WCAG 1.4.11). axe `color-contrast` reports no violation outside `[data-dimmed="true"]` on Plán's graph at depths 1 and 3, with `účty` set in turn to each colour, in the full view and the panel, light and dark. *(L1 tokens; L5)* Test: `fr_tag_05_ac10_tag_nodes_contrast`

### FR-UX-05 Tag nodes in both themes (adds to AC-1…AC-38)

- **AC-39** **No leaks, the halo, the phone.** In light and dark: Plán at depths 1 and 3 with `#účty` selected and with `#účty` hovered, `#účty`'s own graph at depth 1, the panel at depth 1, and the phone at 412 × 915 at depths 1 and 2: FR-UX-05 AC-5 holds for every tag mark, icon and label (no value from the other theme); each tag label's halo is that theme's `--canvas`; FR-UX-05 AC-33's and android-graph.md FR-UX-05 AC-36's rules hold with the tag nodes included (the dots' check covers the tag colours and `--muted`). *(L5; L5p)* Test: `fr_ux_05_ac39_tag_nodes_in_both_themes`

---

## Real-app tests (part six; D-382)

- `app/e2e/graph_gl.ac.test.ts`: FR-GRP-01 AC-74 (1) in the panel (Tři sousedé in a window as tall as the screen allows) and in the full view, AC-77 in the full view (Domácnost at depth 2, positions from the nodes' accessibility frames), AC-79 (1) with the helper process; NFR-PERF-11 AC-6 (2)'s Souhvězdí report. The overlay is copied over the graph vault in the temporary copy; keys go only to Tegg (D-799).
- `app/e2e-android/android_graph.ac.test.ts`: FR-GRP-01 AC-80 once on the `pixel_7` AVD. GL's LA run goes with AND-5a's first emulator run (plan §4).
- NFR-PERF-11 AC-1, AC-3 and AC-5 run again on the reference machine and the emulator (AC-6 (2)).
- The L6 and LA tests listed below whose helpers drive the layout run again in the build (D-2941's lesson).
- Tags as nodes: `app/e2e/graph_gl.ac.test.ts` gains FR-GRP-08 AC-8 (9) (the `#Účty, Tag` frame in the full view); `app/e2e-android/android_graph.ac.test.ts` gains FR-GRP-08 AC-11 (5). Both run with GL's L6 and LA runs.

## Existing criteria GL retires or changes (part six)

These criteria aren't edited here. They are approved as one decision (D-2959, as D-2932 did for GP), and each test changes in a build commit with the trailer `AC-Test-Change: slice GL sizes rings by their nodes, caps the aspect at 1.4 and keeps hubs apart (D-2944…D-2958); approved-by: owner` (D-2959). A new expected file uses a `Fixture-Change:` trailer. The test author confirms both lists with `./verify coverage` before the build. "Retired" means the test is deleted; "changed" means it is kept with the change named; "re-run" means its wording and assertions stay but it must pass on the new positions, and the build may fix how it finds a point to click, tap or hover (with the same trailer).

**Criteria**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| R254 rows Fill, Ring, Above 14 (and R245's row "Up to 14", read with R254) | rewritten: R257's Ring, Natural radius, Caps, Aspect, Order, No fill for rings, Above 14 and Fill rows | D-2944, D-2949, D-2950 | R257 |
| R254 row Stable ("re-spaces the ring up to 14 (AP-2265)") | changed: on a fresh layout's radii, order and slots | D-2958 | R257 Live updates |
| R254 rows Label room, Full-view label target, Panel label target, Too small | unchanged; the target lists gain FR-GRP-05 AC-16's graphs (AP-2329) | D-2944 (targets kept) | FR-GRP-05 AC-16 |
| graph.md FR-GRP-01 AC-69 (the fill, "4 or fewer", the ring-only 75 % rule) | changed: no fill is measured up to 14 drawn nodes (Plán and Rozpočet at depth 1, `#účty` and Den at depth 2, Paprsek 01 at depth 1, Den and Graf at depth 1 leave its lists' measure); above 14 (Plán at depths 2 and 3, Uzel 01-a at depths 1 and 2, Třicítka, Rozcestník at depths 1 and 2) R257's Fill row: the capped room, or part five's measure after the fallback (AP-2332); below 288 px AP-2331; the 75 % rule and the "4 or fewer" sentence go | D-2944, D-2949, D-2950 (D-2935, D-2939 reversed) | FR-GRP-01 AC-74, AC-75 |
| FR-GRP-01 AC-70 (1), (3), (4) | changed: the same angles and order; the radii by R257 (a circle where no cap binds); (3) with `RING_SHARE` as a cap | D-2944 | FR-GRP-01 AC-74 |
| FR-GRP-01 AC-70 (2) ("`ry` > `rx` in the panel, `rx` > `ry` in the full view") | retired | D-2944 | FR-GRP-01 AC-75 |
| FR-GRP-01 AC-70 (5) (re-spaced "on the same `rx` and `ry`") | changed: on the radii a fresh layout gives for 10 | D-2958 | FR-GRP-01 AC-79 (2) |
| FR-GRP-01 AC-52 (1)…(3) (part four's ring, already read with R254) | changed: read with R257 | D-2944 | FR-GRP-01 AC-74 |
| FR-GRP-01 AC-20 (the ring of 10 after Osamělá joins, per AF-3) | changed: on a fresh layout's radii; Osamělá in its ring slot | D-2958 | FR-GRP-01 AC-79 (2) |
| graph-panel.md FR-GRP-01 AC-39 ("the other nodes keep their positions", "Osamělá starts within 100 px of Plán") | changed: the ring re-spaces on a fresh layout's radii; the centre stays | D-2958 | FR-GRP-01 AC-79 (2) |
| graph-panel.md FR-GRP-01 AC-43 (the fit at 240 px) | unchanged wording; read with D-2956 (only the height binds below 260 px) | D-2956 | FR-GRP-01 AC-75 (5) |
| android-graph.md FR-GRP-01 AC-64 ("the same module and constants") | unchanged wording (D-2947: no phone-only constant); its "R245 holds" reads with R257 | D-2947 | FR-GRP-01 AC-80 |
| android-graph.md FR-GRP-01 AC-66 ("still tiles on a re-spaced ring") | unchanged wording; read with D-2958 | D-2958 | FR-GRP-01 AC-79 |
| FR-GRP-01 AC-19, AC-54, AC-71, AC-72; FR-GRP-05 AC-10, AC-13, AC-14 | unchanged wording; they must pass on GL's layout (AC-72 (2)'s "AC-69 holds at 480 px" reads AC-69 as changed above; AC-14 through AP-2325) | D-2944, D-2945 | — |
| NFR-PERF-11 AC-2 | unchanged; reports GL's layout time | — | NFR-PERF-11 AC-6 |
| Contract §20.4.3 rules 4, 6, 7, 10 | rewritten in §21 (the contract, not a criterion) | D-2944, D-2945 | R257, R258 |

**Tests** (D-2941: every test whose assertions or drive helpers depend on positions, by layer)

| Layer | File | Cases | Change |
| --- | --- | --- | --- |
| L1 | `app/test/graph_gp_model.ac.test.ts` | `fr_grp_01_ac69_…` (the fill measure on rings, the ring-only 0.75) | changed per AC-69's row |
| L1 | same | `fr_grp_01_ac70_…` (hand `ringRadii` values 376 × 262, count independence, `RING_SHARE` as a share) | changed: natural radius, caps and aspect; (2) deleted; (5) per D-2958 |
| L1 | same | `fr_grp_01_ac71_…`, `fr_grp_01_ac72_…` | re-run |
| L1 | `app/test/graph_gr_model.ac.test.ts` | `fr_grp_01_ac52_…` (the ellipse fitted by R254's radii) | changed: R257 |
| L1 | same | `fr_grp_01_ac54_…`, `fr_grp_05_ac10_…` | re-run |
| L1 | `app/test/graph_layout.ac.test.ts` | `fr_grp_01_ac20_…_layout_keeps_positions` (the ellipse fit, Osamělá ≤ 210 px) | changed: a fresh layout's radii for 10 |
| L1 | same | `fr_grp_01_ac19_…`, `fr_grp_01_ac13_…_layout_keeps_the_place`, `nfr_perf_11_ac2_…` (report) | re-run |
| L1 | `app/test/graph_panel_model.ac.test.ts` | `fr_grp_01_ac43_…` (the fit at 240 px) | re-run, read with D-2956 |
| L1 | `app/test/phone_graph.ac.test.ts` | `fr_grp_01_ac64_…` (the `layout()` call and its options), `fr_grp_01_ac63_…`, `fr_grp_03_ac12_…` (points chosen from positions) | re-run; AC-64's call keeps no phone option (D-2947) |
| L1 | — | golden inputs `tests/fixtures/vaults/graph-golden/expected.json` | unchanged (results, not positions) |
| L5 | `app/webkit/graph_gp_layout.ac.test.ts` | all ten: AC-69 ×2, AC-70, AC-71 ×2, AC-72 ×2, FR-GRP-05 AC-13 ×2, AC-14 | AC-69, AC-70 changed; the rest re-run |
| L5 | `app/webkit/graph_gr.ac.test.ts` | AC-52, AC-54 ×2, FR-GRP-05 AC-10 ×3, AC-7 | AC-52 changed; the rest re-run |
| L5 | `app/webkit/graph_live.ac.test.ts` | AC-20, AC-13 ("keeps its place") | AC-20 changed; AC-13 re-run |
| L5 | `app/webkit/graph_panel_live.ac.test.ts` | AC-39 ×3 | changed per graph-panel.md AC-39's row |
| L5 | `app/webkit/graph.ac.test.ts` | AC-19, FR-GRP-02 AC-6, FR-GRP-03 AC-2 ("keeps positions"), FR-GRP-05 AC-3 | re-run |
| L5 | `app/webkit/graph_keyboard.ac.test.ts`, `graph_panel_keyboard.ac.test.ts` | FR-UX-03 AC-23, AC-32 (the expected focus sequence computed from positions) | re-run; the expected sequences are recomputed from the new positions by the arrow rule |
| L5 | `app/webkit/graph_hover.ac.test.ts`, `graph_panel_hover.ac.test.ts`, `graph_gp_preview.ac.test.ts` | every case that hovers or clicks a node after a preview opened (FR-GRP-03 AC-14, FR-GRP-06 AC-17 (3) "pans so Rozpočet's mark is 100 px from the right edge", AC-18, AC-19, FR-LNK-12 AC-24, AC-25, FR-UX-03 AC-69 (5)) | re-run; a popover beside a node of a compact ring covers its neighbours more often, so a test closes it before the next node (D-2937 BP-12) |
| L5 | `app/webkit/graph_panel.ac.test.ts` | FR-GRP-01 AC-43 ×2, FR-GRP-03 AC-6…AC-9, FR-GRP-06 AC-6…AC-8, FR-GRP-08 AC-6, FR-SYN-06 AC-39 (clicks and hovers at node centres) | re-run |
| L5 | `app/webkit/graph_panel_gr.ac.test.ts` | FR-GRP-01 AC-54, AC-56 ×2, FR-GRP-03 AC-10, FR-LNK-12 AC-22 | re-run |
| L5 | `app/webkit/graph_v094.ac.test.ts` | FR-GRP-01 AC-47…AC-49 (wheels at node centres and at an empty point), FR-GRP-06 AC-11, AC-12, FR-LNK-12 AC-21 (hover at node centres) | re-run |
| L5 | `app/webkit/graph_gp_state.ac.test.ts`, `graph_panel_gp.ac.test.ts`, `bug_qag2_graph_panel.test.ts` | FR-SYN-06 AC-66 (the tour previews every kind of node), FR-UX-03 AC-69 (Tab to Plán's node), both bug cases (a click on a neighbour) | re-run |
| L5 | `app/webkit/graph_themes.ac.test.ts`, `graph_panel_themes.ac.test.ts`, `graph_panel_themes_g3.ac.test.ts` | FR-UX-05 AC-15, AC-16, AC-18, FR-TAG-05 AC-9 (axe contrast over a new picture) | re-run |
| L5 | `app/webkit/bug_112g_fr_grp_01_panel_graph_is_never_drawn_at_a_stale_height.test.ts` | its height and fit check | re-run |
| L5 | helpers `app/webkit/graph-helpers.ts`, `graph-panel-helpers.ts` | node-point and empty-point finders | changed if a finder assumed the canvas filled |
| L5p | `app/webkit/phone_graph_touch.ac.test.ts` | AC-63, AC-64 (with D-2938 BP-18's tolerance), FR-GRP-03 AC-11…AC-13, FR-GRP-06 AC-13, FR-UX-04 AC-14 | re-run |
| L5p | `app/webkit/phone_graph.ac.test.ts` | AC-62, AC-66 | re-run; AC-66 read with D-2958 |
| L5p | `app/webkit/phone_graph_sheets.ac.test.ts` | FR-GRP-06 AC-14, AC-15, FR-GRP-07 AC-7 (taps a node the sheet may cover, D-3036 BP-4) | re-run |
| L5p | `app/webkit/phone_graph_quality.ac.test.ts`, `phone_graph_gp.ac.test.ts` | FR-GRP-05 AC-12, FR-SYN-06 AC-65's tour; FR-GRP-02 AC-47 | re-run |
| L5p | helper `app/webkit/phone-graph-helpers.ts` | tap points | changed if needed |
| L6 | `app/e2e/graph.ac.test.ts` | FR-SYN-06 AC-38 (clicks five nodes by element in turn; popovers on a compact ring), FR-GRP-01 AC-20 (an external edit re-spaces the ring) | re-run; AC-20 changed with its criterion |
| L6 | `app/e2e/graph_panel.ac.test.ts` | FR-SYN-06 AC-39 (clicks every kind of node by element), FR-GRP-01 AC-39 | re-run |
| L6 | `app/e2e/graph_gp.ac.test.ts`, `graph_gr.ac.test.ts` | FR-SYN-06 AC-66, FR-UX-03 AC-69; FR-SYN-06 AC-62 | re-run |
| L6 | `app/e2e/nfr_perf_11_graph.ac.test.ts`, `nfr_perf_11_graph_panel.ac.test.ts` | NFR-PERF-11 AC-1, AC-3 (layout time) | re-run, reported (AC-6 (2)) |
| LA | `app/e2e-android/android_graph.ac.test.ts` | FR-GRP-01 AC-63 (the swipe's start and the pinch's centre on the canvas, "every mark moves"), FR-GRP-06 AC-15 and FR-NAV-03 AC-20 (`tapNode` at the mark's on-screen centre: Rozpočet, Jana), FR-GRP-07 AC-7 | re-run |
| LA | `app/e2e-android/android_graph_sync.ac.test.ts`, `android_graph_gp.ac.test.ts` | FR-SYN-06 AC-65 (taps six nodes then Jana; the preview sheet covers the canvas's lower part); FR-GRP-02 AC-47 (taps Rozpočet) | re-run |
| LA | `app/e2e-android/nightly_android_graph.ac.test.ts` | NFR-PERF-11 AC-5 | re-run, reported |

Expected not to change (the test author confirms with `./verify coverage`): FR-GRP-01 AC-1…AC-18, AC-21…AC-51, AC-53, AC-55…AC-68, AC-73 apart from the re-runs above; FR-GRP-02, -03, -06, -07, -08 and FR-LNK-12 criteria apart from the re-runs above; views.md part seven, `views_graph*.ac.test.ts`, `nfr_perf_11_views_graph.ac.test.ts` and NFR-PERF-11 AC-4 (`layoutAmong`, D-2955).

### Tags as nodes: criteria and tests it changes (D-2981…D-2984)

Not edited here, as above. Proposed as one decision (AP-2340); each test changes in a build commit with the trailer `AC-Test-Change: slice GL draws tags as tiles and dots with a coloured #name (D-2981…D-2984); approved-by: owner`. The test author confirms both lists with `./verify coverage` before the build.

**Criteria**

| Criterion | Change | Reason | Replaced by |
| --- | --- | --- | --- |
| R109 nodes paragraph ("A tag node is a 26 px high pill"), R113 Tag pill bullet, graph-panel.md R114 panel scale ("tag pills 22 px high, 11 px / 600") | read with R260: tiles and dots, the label below | D-2981…D-2984 | R260 |
| R242 row Tag node ("a pill as R113 … the same pill (AP-2263)"); its sentence "the centre and tag pills included" | changed: R242's tile and dot rules; tag nodes still count toward the 14 | D-2981, D-2982 (D-2850's pill parts reversed, its count kept) | R260, FR-GRP-08 AC-8 |
| R243 row Element ("Each object node holds one `[data-graph-label]` …"; "A tag pill's text is part of its mark and isn't a label (AP-2263)") | changed: every node, tag nodes included, holds one label; the pill sentence goes | D-2984 | R260, FR-GRP-08 AC-10 |
| R257 Terms ("a tag pill's footprint is its mark") | changed: mark and label, as every node | D-2982 | FR-GRP-01 AC-85 |
| graph.md part two R120 and graph-panel-g3.md R125 Canvas row ("on a pill a rounded rectangle 4 px outside it"); D-2854's pill row | changed: a tile's or a dot's ring | D-2982 | FR-LNK-12 AC-26 |
| FR-GRP-05 AC-7 (2) ("`#účty` and `#nápad` are pills 26 px high"), (5) ("14 object nodes and 5 pills") | changed: 28 px tiles; 5 tag dots (the count of 19 stands) | D-2982 | FR-GRP-08 AC-8 |
| FR-GRP-05 AC-10 (6) ("tag pills carry no label"; Zápis, Jana, Výdaje ranks 3…5; Zápis rank 3) | changed: ranks 3…7 with `#účty` and `#finance`; at depth 1 Zápis 3, `#účty` 4; invariants 1…3 include tag labels | D-2984 | FR-GRP-08 AC-10 (4) |
| FR-GRP-05 AC-13, AC-14, AC-16 and R254's two target lists ("every `[data-graph-label]`", "every node with `data-depth="1"`") | unchanged wording; tag labels now count (AP-2339) | D-2984 | FR-GRP-01 AC-85 (3) |
| FR-GRP-05 AC-17 [manual] (the owner's check on 0.14.0) | changed: the owner also checks tag nodes (shape, colour, `#name`) in light and dark | D-2981 | — |
| FR-GRP-05 AC-2, FR-GRP-02 AC-1, AC-36 (1), graph-panel.md R114 popover row and FR-GRP-02 AC-7 (the Tag row's pill swatch) | per AP-2338 | — | — |
| FR-GRP-08 AC-1 (pills in tag colours, "the neutral chip", the pill's text) | changed: tiles, dots and labels in the tag's colour or grey | D-2983, D-2984 | FR-GRP-08 AC-9, AC-10 |
| FR-GRP-08 AC-2 ("still shows as a pill") | changed: "as a tag node" | D-2981 | — |
| FR-GRP-08 AC-5 ("the `#Účty` pill green") | changed: tile or dot, icon and label green; neutral without `color` | D-2983 | FR-GRP-08 AC-9 (4) |
| FR-GRP-08 AC-7 (pills stay pills, 26 / 22 px) | retired; its count and filter parts move | D-2981 | FR-GRP-08 AC-8 (6) |
| graph-panel.md FR-GRP-08 AC-6 (panel pills 22 px, the neutral chip) | retired | D-2981 | FR-GRP-08 AC-8 (8), AC-9 (5) |
| graph-panel.md FR-GRP-01 AC-43 ("tag pills 22 px high"; already read with AC-56) and FR-GRP-01 AC-56 (1) ("pills 22 px high") | changed: 28 px tiles | D-2982 | FR-GRP-08 AC-8 (8) |
| graph-panel.md FR-GRP-01 AC-35 ("selects the `#nápad` pill"), FR-UX-05 AC-16 ("the tag pills") | unchanged behaviour; "pill" reads "tag node" | D-2981 | — |
| FR-LNK-12 AC-22 ("on `#účty` a rounded rectangle 4 px outside the pill"), graph-panel-g3.md FR-LNK-12 AC-15 (the same in the panel) | changed | D-2982 | FR-LNK-12 AC-26 |
| FR-TAG-05 AC-9 (pill text on the pill fill and on `--canvas`) | retired | D-2983 | FR-TAG-05 AC-10 |
| FR-UX-05 AC-15, AC-33 ("the tag pills"; the dots' 3:1 check over the 9 type colours) | changed: tag nodes; the dots' check adds the tag colours and `--muted` | D-2983 | FR-UX-05 AC-39 |
| android-graph.md FR-GRP-05 AC-12 ("`#účty`, `#nápad` pills 26 px high"; ranks without tags) | changed | D-2981, D-2984 | FR-GRP-08 AC-11 |
| android-graph.md FR-UX-04 AC-14 and android-phone.md FR-UX-04 AC-5 ("graph nodes and tag pills are exempt") | unchanged rule; "and tag pills" goes (tag nodes are graph nodes) | D-2981 | — |
| android-graph.md FR-GRP-03 AC-12 (the L1 table's "a point inside a pill 40 px from its centre") | unchanged: a pure rule on rectangles; no pill is drawn | — | — |
| android-graph.md FR-UX-05 AC-36 (dots against `--canvas`) | changed: tag dots included | D-2983 | FR-UX-05 AC-39 |
| Contract `docs/contracts/v1-graph.md` §12 (D-1002 "pills `rect`"), §19.4.1 (`Shape` with `pill`, `PILL_HEIGHT`, `pillOf`, `HOVER_RING.pill`, `shapeOf`, `markBox`), §19.4.2 (`labelRanks` "of every object node"), §19.4.4, §19.4.5 (`PANEL_SCALE.pill`), §19.7, §20.4.1 (`footprint` "0 for a tag pill"), §20.4.2 (`scale` "pill heights"), §21.6 ("No change to … marks") | rewritten by the contract (not a criterion) | D-2981…D-2984 | R260 |

**Tests**

| Layer | File | Cases | Change |
| --- | --- | --- | --- |
| L1 | `app/test/graph_gr_model.ac.test.ts` | `fr_grp_05_ac7_tiles_up_to_fourteen_nodes` (`shapeOf` = `pill`, `PILL_HEIGHT`, "5 pills"), `fr_grp_05_ac10_labels_by_priority_never_overlap` ("tag pills have none": 14 ranks), `fr_grp_01_ac54_no_two_marks_overlap` (pill boxes exempt from R242's sizes) | changed |
| L1 | `app/test/graph_gp_model.ac.test.ts` | `fr_grp_01_ac71_spacing_leaves_room_for_labels` (a pill's `lw` 0 and empty `labelRect`; "a tag centre is a pill and has no label", D-2937 BP-2) | changed |
| L1 | `app/test/graph_catalog.ac.test.ts` | `fr_tag_05_ac9_graph_tag_pills_contrast` | replaced by `fr_tag_05_ac10_…` |
| L1 | `app/test/graph_gl_model.ac.test.ts` | the ring and fill cases with tag nodes (Plán, `#účty`, Den, Rozpočet) | re-run (rules, not positions) |
| L5 | `app/webkit/graph.ac.test.ts` | `fr_grp_08_ac1_tag_pills_in_tag_colours` (changed), `fr_grp_08_ac2_…` (wording), `fr_grp_05_ac2_filter_list_is_the_legend`, `fr_grp_02_ac1_…` (swatch, per AP-2338), `fr_grp_05_ac3_…` (skips tag nodes; may stop skipping) | as named |
| L5 | `app/webkit/graph_gr.ac.test.ts` | `fr_grp_05_ac7_…` (2), (5), `fr_grp_08_ac7_tag_pills_stay_pills` (retired), `fr_grp_05_ac10_…` (ranks), `fr_lnk_12_ac22_hover_ring_on_tiles_and_dots` | changed |
| L5 | `app/webkit/graph_panel_gr.ac.test.ts` | `fr_grp_01_ac56_…` (1) (22 px pills), `fr_grp_08_ac7_tag_pills_stay_pills` (retired), `fr_lnk_12_ac22_…` | changed |
| L5 | `app/webkit/graph_panel.ac.test.ts` | `fr_grp_08_ac6_panel_tag_pills` (retired), `fr_grp_01_ac43_panel_canvas_size_scale_and_labels` (pill 22 px), `fr_grp_02_ac7_panel_depth_and_filters_popover` (swatch, per AP-2338) | as named |
| L5 | `app/webkit/graph_panel_hover.ac.test.ts` | `fr_lnk_12_ac15_panel_hover_ring_then_popover_centre_and_tag` (4 px on a pill) | changed |
| L5 | `app/webkit/graph_live.ac.test.ts` | `fr_grp_08_ac5_tag_colour_changes_are_live` | changed |
| L5 | `app/webkit/graph_themes.ac.test.ts`, `graph_panel_themes.ac.test.ts` | `fr_tag_05_ac9_graph_tag_pills_contrast_<theme>` (replaced by `fr_tag_05_ac10_…`), FR-UX-05 AC-15, AC-16 (svg leaks over tag nodes) | as named |
| L5 | `app/webkit/graph_gp_layout.ac.test.ts` | `fr_grp_01_ac70_ring_on_an_ellipse` ("a tag centre is a pill without a label", D-2937 BP-2), `fr_grp_05_ac14_every_depth_one_label_in_the_panel` ("`tag:` nodes are left out", D-2938 BP-22) | changed (AC-14 per AP-2339) |
| L5 | `app/webkit/graph_gp_preview.ac.test.ts`, `graph_panel.ac.test.ts` `fr_grp_01_ac35_…` | messages naming "the pill" | wording only |
| L5 | `app/webkit/graph_gl_layout.ac.test.ts` | the ring and label-target cases with tag nodes | re-run |
| L5p | `app/webkit/phone_graph_quality.ac.test.ts` | `fr_grp_05_ac12_marks_and_labels_on_the_phone` (26 px pills; "tag pills have no rank", D-3036 BP-6), `fr_ux_05_ac36_graph_on_the_phone_in_both_themes` (dots `:not([data-tag-key])`) | changed |
| L5p | `app/webkit/phone_graph_gl.ac.test.ts`, `phone_graph_touch.ac.test.ts` | FR-GRP-01 AC-80; FR-GRP-03 AC-12 (taps near `#účty`) | re-run |
| L5p, L1 | `app/test/phone_graph.ac.test.ts` | `fr_grp_03_ac12_…` (the pure hit table with a pill-sized rectangle) | unchanged |
| L6, LA | `app/e2e/graph_gl.ac.test.ts`, `app/e2e-android/android_graph.ac.test.ts`, their helpers | positions keyed `tag:<data-tag-key>` | re-run (the key stays) |

Expected not to change: FR-GRP-08 AC-3, AC-4; FR-GRP-06 (the preview of a tag is slice P's tag tile); FR-UX-08 AC-34, android-graph.md FR-UX-08 AC-39 (names); FR-GRP-01 AC-76, AC-78 and the golden file; views.md part seven (no tag nodes, D-2841).

## Trace (part six): requirement → criteria

| Requirement | Criteria | Decisions and points |
| --- | --- | --- |
| FR-GRP-01 | AC-74…AC-80 (7) | D-2944…D-2958, D-2960…D-2963, D-2965…D-2967, D-913, D-2924, D-2940; AP-2325…AP-2328, AP-2330…AP-2332 |
| FR-GRP-05 | AC-16, AC-17 (2, one manual) | D-2912, D-2923, D-2946, D-2960, D-2961, D-2964; AP-2325, AP-2326, AP-2329 |
| NFR-PERF-11 | AC-6 (1) | D-2952, D-2953, D-2940, D-59, D-2968; AP-2333 |
| FR-GRP-08 (tags as nodes) | AC-8…AC-11 (4) | D-2981…D-2984, D-707, D-711, D-975, D-2834, D-2850 (count kept); AP-2334…AP-2337, AP-2339 |
| FR-GRP-01 (tags as nodes) | AC-85 (1) | D-2982, D-2944, D-2948; AP-2339 |
| FR-LNK-12 | AC-26 (1) | D-2854, D-917, D-1164 |
| FR-TAG-05 | AC-10 (1) | D-2983, D-709, D-129; AP-2335 |
| FR-UX-05 | AC-39 (1) | D-2983; AP-2335 |

**10 new criteria** (9 automated, 1 manual). T2: FR-GRP-01 AC-74…AC-80, FR-GRP-05 AC-16. No T1: GL writes nothing.

**Tags as nodes: 8 new criteria** (all automated; approved, D-2985…D-2991). T2: FR-GRP-08 AC-8…AC-11, FR-GRP-01 AC-85. No T1: nothing is written.

## Points for the owner (part six; AP-2325…AP-2333)

All accepted as recommended on 2026-12-11 ("Accept all"): AP-2325…AP-2333 are D-2960…D-2968 in order (BRD v1.402).

| # | Issue | Recommendation | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2325 | **The 1.4 aspect limit against the panel's label target (a contradiction).** D-2944 caps the ring at 1.4 : 1 and keeps the label targets (D-2912, D-2923); plan §2.1.4 lets a capped ring's other radius grow only "up to its own cap and the aspect limit". In the 288 px panel the width cap is about 66 px for Plán's depth-1 labels (up to 16 characters), so the ring could be at most about 66 × 92 px, and two neighbouring labels (`Rozpočet 2027`, `Zápis z porady`) would then meet: FR-GRP-05 AC-14 (every depth-1 label shown for Plán and Rozpočet at depth 1) would fail. 0.13.1 met it with a tall ring (`ry` about 255 px). The same happens on a 360 px phone, which has no target. | The aspect limit gives way to labels for rings, as D-2949 lets it for force layouts: when a cap shortened one radius and adjacent depth-1 footprints would be less than 8 px apart, the other radius grows to the smallest value that keeps them 8 px apart, up to its own cap, past 1.4 if it must. Small rings (the owner's case) are unaffected: their natural radius is below every cap. | Keep 1.4 as a hard limit and take Plán and Rozpočet at depth 1 off the panel's label target (FR-GRP-05 AC-14 changes; D-2923 amended); their labels give way by R243's priority rule. | R257 Aspect, FR-GRP-01 AC-75, FR-GRP-05 AC-14, AC-16 |
| AP-2326 | **No fixture tests the ring's heavy slots.** Plan §2.1.5 puts h ≥ 2 heavy depth-1 nodes at slots ⌊j·n/h⌋. A ring has at most 14 drawn nodes, so h ≤ 2, and only when N is 12…14; the only such committed graph, `#účty` at depth 2 (n = 3), gives the same order as R121's. Domácnost at depth 1 has no heavy node. | A runtime set **Přístav** in the `graph-hubs` README, written by the tests that name it (like Třicítka): `Přístav` linking `Kotva`, `Maják`, `Bóje 1`…`Bóje 9`; Kotva links Bóje 1…5 and Maják; Maják links Bóje 6…9. Depth 1: 12 nodes, Kotva (7) and Maják (6) heavy, Maják in slot 5 instead of 1. | Test the slots in L1 on a hand-built model only (no fixture; FR-GRP-01 AC-76 (5), AC-80 and FR-GRP-05 AC-16 drop Přístav). | R258, FR-GRP-01 AC-75, AC-76, AC-80, FR-GRP-05 AC-16, fixture README |
| AP-2327 | **The ring on a live update: order, slots and the deeper nodes.** D-2958 re-spaces the ring "on the radii a fresh layout gives for the new count", but not in which order (a new node's R121 place, or a heavy slot) and not what happens to the kept deeper nodes when the ring grows: a deeper node kept in place can end up inside the new ellipse, against R257's "deeper nodes outside". | The ring takes exactly a fresh layout's ring (radii, order and heavy slots). A kept deeper node that is still outside the new ellipse and at least 8 px from every ring footprint keeps its position; one that isn't is placed as a new node is (next to its first kept neighbour, outside the ring). Above 14 nothing changes (AC-20). | A change in the ring's count lays the whole graph out afresh and glides to it in ≤ 300 ms, as after a resize (D-2924): simpler, but every deeper node moves on each such edit. | R257 Live updates, FR-GRP-01 AC-79, graph-panel.md AC-39, android-graph AC-66 |
| AP-2328 | **D-2957's "1.5 × `distance`" doesn't fit narrow canvases.** The three hub checks bind "in each view". The phone uses the full view's `distance` 140 (D-2923, D-2947), so five hubs must be 210 px apart around a centre on a room only 364 px wide (412 px phone): the hub ring is cut to about 136 px and adjacent hubs end about 160 px apart. In the 288 px panel (`distance` 72) adjacent hubs come to about 104 of the 108 px needed. Also not said: which panel and phone sizes "each view" means. | Check (a) "apart" in the full view at 1,440 × 980 and in the tall panel (400 × 1,250), where the room holds it; check (b) "own clusters" and (c) "shared leaves between" in the full view, the tall panel, the 288 px panel and on the phone at 412 × 915 and 360 × 800. Below 288 px (BP-3) none is required. | Keep (a) everywhere and let the phone pass the panel's `distance` 72 and `charge` −150 (android-graph AC-64's "same constants" changes; D-2947's no-phone-constant rule stays for `ringMin`), with the 288 px panel tuned by `HUB_ARC` until it holds. | FR-GRP-01 AC-77, AC-80, R259 |
| AP-2329 | **Label targets for the new graphs.** D-2944 keeps R254's label targets but adds no graph; the owner's case (Tři sousedé) and the new ring Domácnost at depth 1 aren't in either list, and the tall panel isn't a target size. | Add Tři sousedé, Domácnost and Přístav, each at depth 1, to both lists, and the tall panel to the panel list's sizes (FR-GRP-05 AC-16): all are rings of short titles. Domácnost at depth 2 (47 nodes) stays out (R243 decides). | No new targets; GL's ACs check positions only. | R254, FR-GRP-05 AC-16 |
| AP-2330 | **How a test proves "exactly 0.13.1's forces".** D-2954 promises identical positions without a heavy node, but the fill step now aims at the capped room, so final positions change wherever the room is more than 1.4 : 1. | Two checks: the force configuration equals 0.13.1's (every link `distance` at 0.6, every node `charge`), and on canvases where the capped room equals the room (820 × 640 full, 300 × 340 panel) the positions of the non-hub force graphs equal a golden file the test author records from 0.13.1's `layout()` with the red tests (`tests/fixtures/vaults/graph-hubs/expected/layout-0131.json`, a `Fixture-Change:` trailer). | The force configuration only, without golden positions. | R258 Hub mode, FR-GRP-01 AC-78 |
| AP-2331 | **Force layouts below a 260 px canvas.** D-2956 keeps BP-3 ("only the height binds the camera") for every layout, but the capped room is defined from the shorter side: in the 240 px panel (room 188 px wide) it would be only 263 px tall, a small crowded drawing in a 576 px tall room. | Below a 260 px canvas width the width doesn't bind: the capped room is the room's height tall and that height ÷ 1.4 wide, centred, and may run past the canvas's sides; the fill measure checks the height only (≥ 80 %); the camera fits the height. | Cut the capped room from the narrow width (at most 1.4 × the width tall), labels hidden by the priority rule. | R257 Above 14, FR-GRP-01 AC-75 (5), graph-panel.md AC-43 |
| AP-2332 | **The fill measure after the fallback.** Plan §3 states AC-69's new measure ("≥ 80 % of the capped room both ways") but not what is measured when the fill fell back to the room (D-2949). | After the fallback, part five's measure: at least 80 % of the canvas's width and height, inside it with the margin (below 260 px the height only); the layout reports which room it used (a flag the contract names), so the test knows which measure applies. | After the fallback only "inside the room", no coverage measured. | R257 Fill, FR-GRP-01 AC-69, AC-75 (3) |
| AP-2333 | **NFR-PERF-11's budget for the layout alone.** Plan §6 sets "≤ 60 ms p95 in L1" for a 150-node layout (hub mode and the fallback included), but no decision says whether it fails a gate; AC-2 only reports the layout time. | Enforced: NFR-PERF-11 AC-6 fails the gate when a p95 is above 60 ms on the reference machine; the L6 and LA benchmarks stay as AC-1, AC-3 and AC-5 (225 ms, 1,500 ms), re-run and reported in the build's decision. | Report-only, like AC-2, with the numbers in the build's decision. | NFR-PERF-11 AC-6 |

## Points for the owner (part six, tags as nodes; AP-2334…AP-2340)

Decided 2026-12-12: the owner accepted every point as recommended (D-2985…D-2991, BRD v1.408). D-2981…D-2984 settle the shape, the colour and the label text; these points are what they leave open.

| # | Issue | Recommendation | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-2334 | **The cut and the `#`.** D-2984 puts `#name` "under R243's label rules (cut …)"; R243 cuts a title at 22 (depth 0–1) or 18 (deeper) characters. Whether the `#` counts toward the 22 / 18 isn't said. The runtime tag `rozpočtové-plánování-na-rok-2027` shows the difference. | The whole label `#name` is cut, the `#` counted: a tag label is never longer than an object's (22 / 18), so R243's overlap rule and the footprints treat both alike. Depth 1: `#rozpočtové-plánování…`; depth 2: `#rozpočtové-pláno…`. | Cut the name by R243, then put `#` before it (labels up to 23 / 19 characters: `#rozpočtové-plánování-…`). | R260 Label, FR-GRP-08 AC-10 (3) |
| AP-2335 | **The exact grey of a tag without a colour.** D-2983 says "grey (`--muted`), as the pill is today". Today's neutral pill is fill `--hover`, border and text `--muted`; a tile also needs a fill and an icon colour, and a dot one fill. The type palette has its own grey (`--type-gray`, `--type-gray-bg`), which Pages and undefined types use. | Today's neutral pill tokens: tile fill `--hover`, border and icon `--muted`; dot fill `--muted`; label `--muted`. A grey tag then can't be taken for a Page (gray tile with a `file-text` icon). | `--type-gray-bg` fill with `--type-gray` border, icon, dot and label (the palette's grey; close to a Page's look). | R260 Colour, FR-GRP-08 AC-9, AC-11, FR-TAG-05 AC-10, FR-UX-05 AC-39 |
| AP-2336 | **The label colour at depth ≥ 2.** R243 draws deeper labels in `--muted` at weight 400 to quiet them; D-2984 puts the tag label "in the tag's colour". For a deep coloured tag the two rules disagree. | The tag's colour at every depth; the weight follows R243 (500 at depth 0–1, 400 deeper). The colour is what tells tags apart, which the owner asked for. | `--muted` at depth ≥ 2 for every label, tags included (the colour shows only in the mark there). | R260 Label, FR-GRP-08 AC-10 (2) |
| AP-2337 | **The hover label's icon in dot mode.** R243 puts the type's icon before the hovered or focused node's label when nodes are dots, so the type stays readable. For a tag the label already starts with `#`, and the Tag type's icon is `hash`, so it would read as two hash signs. | As every node (D-2982 "like other objects"): the Tag type's icon before `#name`, in the tag's colour (neutral: `--muted`). One rule for every node; a changed Tag type icon (`bookmark`) shows there too. | No icon before a tag's label: the `#` already says what it is. | R260 Label, FR-GRP-08 AC-10 (5) |
| AP-2338 | **The legend's Tag swatch.** The Types filter is the legend (D-910, FR-GRP-05 AC-2); its Tag row shows a pill swatch (`data-swatch="pill"`), in the full view's column, the panel's and the phone's popovers and sheets. With no pill left in the canvas, it describes a mark that is no longer drawn. | The Tag row gets a type swatch like the other rows: the Tag type's icon (`hash`) on the neutral colours of AP-2335 (tags carry their own colours, so no one colour stands for them); `data-swatch="pill"` goes. FR-GRP-02 AC-1, AC-36 (1), FR-GRP-05 AC-2 and graph-panel.md FR-GRP-02 AC-7 change their swatch wording. | Keep the pill swatch (the legend says "tags", not how they look); or the type swatch in the Tag type's own colour (green in the fixture), which no tag node uses. | R260 Legend, FR-GRP-02 AC-1, AC-36, FR-GRP-05 AC-2, graph-panel.md R114, FR-GRP-02 AC-7 |
| AP-2339 | **Label targets now include tag labels.** R254's targets (FR-GRP-05 AC-13: "every `[data-graph-label]`" in the full view up to 30 nodes; AC-14: every depth-1 node in the 288 px panel; AC-16) were met without tag labels. With D-2984 every tag node has a label, so the same words now promise `#Účty`, `#nápad` and, at Plán's depth 3, six tag labels more. Whether every listed graph still shows them all at the first paint is not known before the build. | Tag labels count, with no change of wording: the targets keep their graphs and must hold with the tag labels (GL's natural radius sizes rings by the labels, D-2982). If a listed graph can't show them all, the build stops and reports it as a build point with the measured overlaps rather than dropping the graph silently. | Targets count object labels only; tag labels give way by R243's priority rule wherever they don't fit. | R254, FR-GRP-05 AC-13, AC-14, AC-16, FR-GRP-01 AC-85 (3) |
| AP-2340 | **AC-test changes for tags as nodes.** The table "Tags as nodes: criteria and tests it changes" lists them (pill criteria in graph.md, graph-panel.md, graph-panel-g3.md and android-graph.md). | Approve them as one decision, as D-2959 did for GL; each changes in a build commit with the trailer named there. | Decide per test. | the listed criteria and tests |



# Part seven: slice GT, the graph goes through tags and draws everything (D-3140…D-3144)

Status: **approved** (owner, 2026-12-12). Plan `docs/archive/plans/gt-graph-through-tags-plan.md`; contract
`docs/contracts/v1-graph.md` §22. The Graph display of type-page views (`graph_among`, D-2841) isn't part of it.

## Reference (part seven)

**R261. The walk through tags (D-3140).** R110's walk expands every node except a Daily Note that isn't the centre. A tag
is expanded whether or not it has a file in `Tags/`. A hidden type is still not entered, so unticking `Tags` stops the
walk at them. Changes D-903 and D-974 for tags.

**R262. How many are drawn (D-3141).** The full view, the panel, the phone's Graph tab and the phone's full-screen graph
ask with a cap of 1,000 and draw all of them up to it. Above 1,000, D-978's rule keeps: the centre, depth 1 (at most
1,000), then depth by depth, the most connected first, each with a drawn neighbour one step closer. The line
`Showing <shown> of <total> · most connected first` (role `status`) shows only then. Gone: `Show all`, `Showing all …`,
the panel's `Too many to show here` state with its offers.

**R263. The drawing area (D-3143).** With n drawn nodes on a canvas w × h: up to 150, the area is the canvas. Above 150 both
sides are multiplied by k = max(1, √(1,500·n / (w·h))), about the canvas's centre. The first camera and `Fit` show the
whole drawing. Zooming out stops at 25 %, or at the fit's zoom when that is lower.

## Criteria (part seven)

- **FR-GRP-01 AC-86** **The walk goes through tags (D-3140, R261; T2).** From Plán: depth 1 = 10 nodes and 11 edges; depth
  2 = 21 and 24 (now with Faktury through `#účty` and Výlet through `#nápad`, which has no file); depth 3 = 23 and 26
  (Beta and `#zdraví` at depth 3). Nákup is never reached (only through Den). From Faktury: 2, 4, 14 nodes and 1, 4, 16
  edges at depths 1, 2, 3. From Výlet: 3, 6, 16 nodes and 2, 6, 19 edges. Property (random vaults): a node's depth is its
  shortest distance in the graph where only Daily Notes other than the centre have no way out; the fake core gives the
  same JSON as the core. *(L4; L2; L5, L5p: Plán at depth 2 draws Faktury and Výlet)*
  Test: `fr_grp_01_ac86_walk_goes_through_tags`
- **FR-GRP-01 AC-87** **Every object is drawn, up to 1,000 (D-3141, R262; T2).** With the hub generated, Rozcestník at depth 2
  draws 161 nodes and 160 edges in the full view, the panel, the phone's Graph tab and its full-screen page, with no
  `status` line, no `Show all` and no `Too many to show here`; Široký at depth 1 draws 161 in the panel. Each request has
  `cap: 1000` and `showAll: false`. *(L4; L5; L5p)* Test: `fr_grp_01_ac87_every_object_is_drawn`
- **FR-GRP-01 AC-88** **Above 1,000 (D-3141, R262; T2).** Rozcestník at depth 3 (1,361 objects) draws exactly 1,000: all 161
  of depths 0…2, and 839 `List`: first the `List` of degree 2 (`-a-01`, `-a-02`, `-b-01`, `-b-02`; 160), then the others by
  path. The line reads `Showing 1,000 of 1,361 · most connected first` in the full view, the panel and the phone's
  full-screen page. The full view offers `Depth 2 · 161` and `Filter types…`, the panel `Depth 2 · 161`; pressing it draws
  the 161 and the line goes. *(L4; L5; L5p)* Test: `fr_grp_01_ac88_above_a_thousand`
- **FR-GRP-01 AC-89** **A large graph gets a larger drawing area (D-3143, R263; T3).** For Rozcestník at depth 2 (161) and depth
  3 (1,000) in the full view, the panel (320 px) and the phone (412 × 915): after the first paint every mark lies inside
  the canvas; no two marks overlap; the centre is at the canvas's centre ± 2 px (on the phone, where `Fit` centres the
  whole drawing, D-3014: the drawing is centred in the canvas ± 24 px); after zooming in, `Fit` gives the first
  camera's zoom again (± 0.01); the same graph opened twice has the same positions. At 150 nodes and below the layout
  gets the canvas's own size, so its positions are part six's. *(L1; L5; L5p)*
  Test: `fr_grp_01_ac89_large_graph_drawing_area`
- **FR-GRP-02 AC-49** **Unticking `Tags` gives the graph without them (D-3140; T2).** With Tags hidden, Plán draws 8, 14, 16 nodes
  and 8, 15, 17 edges at depths 1, 2, 3, with 2, 7, 7 hidden; Faktury draws itself alone at every depth. *(L4; L5)*
  Test: `fr_grp_02_ac49_hidden_tags_stop_the_walk`
- **NFR-PERF-11 AC-8** **1,000 objects (D-3144).** (1) `layout()` on R263's area for 1,000 nodes: p95 ≤ 1,000 ms in the full
  view (900 × 640) and the panel (320 × 700) on the reference Mac, in the push step `app-ui-perf`. (2) Rozcestník at depth
  3 from request to drawn: p95 < 1,500 ms in the full view and the panel (L6, with the owner's OK). (3) The phone's time is
  reported, with no limit (LA). *(L1; L6; LA)* Test: `nfr_perf_11_ac8_a_thousand_objects`

## Existing criteria to change (D-3142)

| Criterion | Change |
| --- | --- |
| graph.md FR-GRP-01 AC-3, AC-4, AC-5, AC-7 | the counts of AC-86; tags no longer leaves |
| graph.md FR-GRP-02 AC-1, AC-2 | type counts at depths 2 and 3; `hidden` with Tags or Projekty hidden |
| graph.md FR-GRP-01 AC-55 (GR) | the same counts |
| graph.md R111, AC-9, AC-15, AC-16, AC-17 | the cap is 1,000; no `Show all` |
| graph-panel.md FR-GRP-01 AC-32, AC-33 | Plán 10 / 21 / 23; Rozcestník, Uzel 01-a, Paprsek 01 and Široký are drawn whole; no Too many state, no offers below 1,000 |
| android-graph.md FR-GRP-01 AC-62 | 161 drawn at depth 2, 1,000 at depth 3 |
| FR-GRP-08 AC-4 and `tests/fixtures/vaults/graph/README.md` | walks, counts and golden scenarios |
| UI tests | every WebKit, phone and real-app test that opens Plán at depth 2 or 3 and expects 19 / 22 nodes or 21 / 25 edges: 21 / 23 and 24 / 26. In a trial run stopped after 294 of 492 tests, 34 failed; most open such a graph. The red-test step goes through all of them and lists each one; a test that fails for another reason than a changed count or D-3141 comes back to the owner |
| `bug_d2943_…` (two tests) | the Too many state is gone: they check that a large graph in the panel marks `graph-ready` once |
| `bug_112g_…the_graph_after_loading…` | the count only |

The Mac real-app graph tests (L6) and the Android ones (LA) are adjusted where they name a changed count and only run
after the owner's OK.

Every changed test carries `AC-Test-Change: slice GT walks through tags and draws every object up to 1,000 (D-3140…D-3143); approved-by: owner`; a changed fixture README or golden file carries `Fixture-Change:`.

## Part eight: the full view's filters behind the button (D-3155)

The owner, 2026-12-13: "one more small change on fullscreen graph on desktop - make object filters hidden under the filter
icon by default (the same as in the right panel) so both views are consistent".

- **FR-GRP-02 AC-51** **The full view's filters open from `Filters`, as the panel's (D-3155; adds to AC-44).** On Plán's graph, at
  1,440 × 980 and at 800 × 500:
  1. No `complementary` `Graph filters`; the filters are closed. Right after the `Depth` group stands the panel's `Filters`
     button (funnel, chevron, no text), `aria-expanded="false"`. The canvas takes the page's whole content width.
  2. Pressing it opens the `dialog` `Filters`, 8 px under the button and inside the window, with the focus on `All`; it holds
     `Types` and `Size nodes by links`. The canvas keeps its size.
  3. Unticking Tags redraws (8 nodes) behind the open popover and shows the pill `1` with the description `1 type hidden`.
     `<n> hidden` in the toolbar stays.
  4. Esc closes it wherever the focus is, also on a node, and puts the focus on `Filters`; a click on the canvas closes it and the
     focus goes to `Filters`.
  5. With no links, and when the object was deleted, `Filters` is `aria-disabled` and doesn't open; open filters close then, and a
     focus inside them goes to `Filters`.
  6. While the filters are open, resting on a node shows no preview and no ring (as the panel's, AP-970).

  *(L5)* Test: `fr_grp_02_ac51_full_view_filters_behind_the_button_1440`, `…_800`, `fr_grp_02_ac51_filters_are_off_without_links`, `…_esc_closes_the_filters_with_the_focus_on_a_node`,
  `…_filters_close_when_the_object_is_deleted`, `…_no_hover_preview_while_the_filters_are_open`

Read with it: "filter column" in the parts above is this popover; FR-UX-03 AC-22's Tab into the canvas starts from `Filters`;
FR-GRP-01 AC-22 and AC-23 check `Filters` instead of the type checkboxes.
