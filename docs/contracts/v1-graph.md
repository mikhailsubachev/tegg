# Contract: local graph, core and full view (v1.0 slice G1)

Public interfaces of slice G1, for the test author (D-61) and the build. ACs: `docs/acceptance/graph.md` (R108…R113,
FR-GRP-01…03, -05…08, FR-TAG-05 AC-9, NFR-PERF-11, FR-SYN-06 AC-38, FR-UX-03 AC-20, FR-UX-05 AC-15, NFR-OTH-02 AC-12).
Decisions: D-900…D-920 (BRD v1.109), D-970…D-993 (BRD v1.111). Layout and rendering: ADR 0004 (D-913). Boards:
`design/edit-note-page/Graph.dc.html`, `GraphDark`, `GraphStates`(`Dark`), `GraphDetails`(`Dark`) A. Fixture:
`tests/fixtures/vaults/graph/` (its README has every expected count). G2 (panel) and G3 (presets, keyboard, List)
build on the seams in §9.

G1 **writes nothing to the vault**. The only file it writes is `ui-state.json` in Application Support (§5).

## 1. The neighbourhood query (`tegg-index`, D-911, AR-03)

A new module `crates/tegg-index/src/graph.rs`, plain Rust over the index's link and tag tables, with no Tauri or
desktop dependency (architecture-rules AR-03 check). It reads only the index: no vault file, no recency (D-138).

```rust
pub enum EdgeKind { Link, Relation, Embed, Tag }        // strength order: Embed > Relation > Link > Tag (D-902)

pub struct GraphRequest {
    pub centre: String,                 // vault path, NFC (D-914)
    pub depth: u8,                      // 1..=3; anything else → InvalidDepth
    pub hidden_types: Vec<String>,      // type keys, `tag` for tag nodes; unknown keys are ignored (D-977)
    pub hidden_kinds: Vec<EdgeKind>,
    pub cap: usize,                     // 150 in the full view (D-912); G2 passes 60
    pub show_all: bool,                 // D-979: draw the whole walk up to 1,000
}

pub struct GraphResult {
    pub nodes: Vec<GraphNode>,          // the kept nodes, in walk order: depth, then degree desc, then path (R111)
    pub edges: Vec<GraphEdge>,          // every edge among kept nodes with a visible kind (D-974, D-973)
    pub total: usize,                   // filtered walk at this depth, centre included
    pub unfiltered: usize,              // the walk with no filter, centre included
    pub hidden: usize,                  // unfiltered − total (D-976)
    pub truncated: bool,                // the cap dropped nodes
    pub type_counts: Vec<(String, usize)>, // every type key of the vault (§1.7) with its count in the unfiltered walk, centre included (D-976); order §1.6
}

pub struct GraphNode {
    pub id: NodeId,                     // Path(String) for objects, Tag(key) for tag nodes
    pub object_id: Option<String>,      // the frontmatter `id` (NFC), if any; tag nodes: the winning Tag file's id
    pub path: Option<String>,           // NFC; None for a virtual tag (D-694); the winning Tag file for a tag with a file
    pub title: String,                  // title, else the stem (D-103, D-990); a tag: its display name (D-711)
    pub type_key: String,               // `tag` for tag nodes; the raw value for an undefined type (D-121)
    pub depth: u8,
    pub degree: usize,                  // vault-wide, D-975
    pub tag_key: Option<String>,
    pub color: Option<String>,          // tag nodes: one of the eight tokens, else None (D-707)
}

pub struct GraphEdge {
    pub a: NodeId, pub b: NodeId,       // a < b by sort key (§1.6)
    pub ways: Vec<EdgeWay>,             // every way the pair is joined, visible or not; order §1.6
    pub style: EdgeKind,                // the strongest **visible** kind (D-973); data only since D-1177 (§18.1)
}
pub struct EdgeWay {
    pub kind: EdgeKind,
    pub from: NodeId,                   // the object that holds the reference
    pub key: Option<String>,            // the frontmatter key for a Relation (D-971)
}

pub enum GraphError { CentreNotFound, CentreInTrash { title: String }, InvalidDepth, Cancelled, NotReady }

impl Index {
    pub fn graph_neighbourhood(&self, req: &GraphRequest, cancel: &CancelFlag) -> Result<GraphResult, GraphError>;
    /// Vault-wide degree of one object (D-975); the same number as `GraphNode.degree`.
    pub fn graph_degree(&self, id: &NodeId) -> usize;
}
```

### 1.1 Edges (R108; D-900, D-971, D-972, D-974)

Derived at query time from what the index already stores; no new extraction and no new table.

| Kind | From the index |
| --- | --- |
| Embed | link rows with `OccurrenceKind::Embed`, resolved (ms4-links §1); an attachment embed through its Image or PDF object (FR-ATT-07) |
| Relation | link rows with `OccurrenceKind::Attribute`, every key except `file`, `icon`, `cover` (D-971) |
| Link | link rows with `OccurrenceKind::Body`, `#Heading` and `#^block` targets as the object; `[[YYYY-MM-DD]]` resolving to an existing Daily Note (D-972) |
| Tag | tag occurrences (`tags:`, inline `#tag`) to the node of their tag key; a Body or Attribute link to a winning Tag file reaches the same node (D-974) |

Excluded: unresolved targets, self-references (also through the object's own `file:`), sources and targets under
`_templates/` or `.trash/`, losing duplicate Tag files (D-694). One `GraphEdge` per unordered pair (D-902).

### 1.2 The walk (D-903, D-904, D-974)

Breadth-first from the centre over edges whose kinds are not all hidden, both directions. The centre is always entered
and expanded, also when its type is hidden or it is a leaf (D-974). A centre path that is a winning Tag file starts at
that tag's `Tag(key)` node; a losing duplicate Tag file as the centre answers `CentreNotFound` (it is not a node, D-694).
A node of a hidden type is not entered. Tag nodes and Daily Notes other than the centre are entered but not expanded. A node's depth is its
first-reached distance. `unfiltered` is the same walk with no hidden types or kinds.

### 1.3 The cap (R111, D-978, D-979)

1. `total ≤ cap`, or `show_all` and `total ≤ 1000`: keep everything.
2. Otherwise keep the centre and every depth-1 node (the 1,000 highest by rule 3 if depth 1 is larger).
3. Fill up to `cap` depth by depth; within a depth by `degree` descending, then path in NFC code-point order (tag
   nodes by `tag:<key>`). Only nodes with a kept neighbour one step closer are eligible.
4. `truncated` is true when rule 3 dropped any node. `show_all` above 1,000 is ignored (rule 2 and 3 apply).

### 1.4 Degree (D-975)

The number of distinct nodes joined to the object by any edge of §1.1, over the whole vault, independent of the request.
Read from the in-memory vault-wide graph (`GraphData`), which is derived from the index on first use and dropped on every
index change; nothing is stored, so a rebuild gives the same numbers (AR-01).

### 1.5 Cancellation and determinism (D-911, AR-01)

- `CancelFlag` is an `Arc<AtomicBool>` checked between BFS levels and every 256 rows; set → `Err(Cancelled)`.
- `tegg-core` keeps one in-flight graph request per window: a new `graph_neighbourhood` sets the previous flag first.
- Same index → same result, byte for byte in its JSON form (order §1.6). Locale never takes part.
- While the first index build runs → `Err(NotReady)` (D-990); the UI shows the loading state and asks again on
  `index:progress` `state: 'done'` (D-1005).
- Test hook (L4 only, `#[cfg(any(test, feature = "test-hooks"))]`): `GraphRequest` may carry a pause callback run after
  each BFS level, so tests set the flag or start a second request at a known point (FR-GRP-01 AC-9).

### 1.6 Order of everything in the result (AR-01, D-911)

- **Sort key** of a node: its path (NFC) for objects, `tag:<key>` for tag nodes; compared by Unicode code points.
- `nodes`: depth ascending, then degree descending, then sort key (R111).
- `edges`: by `(a, b)` sort keys, where `a` is the smaller sort key of the pair.
- `ways` inside an edge: kind strength (Embed, Relation, Link, Tag), then `from`'s sort key, then `key` (none first).
- `type_counts`: the D-977 list order (system and user types in D-121 order, then `tag`, then undefined type values by
  code point).
- JSON field order is the struct order above (serde default); `NodeId` serializes as `{"path": …}` or `{"tag": …}`.

### 1.7 Type keys of the vault (D-977)

`type_counts` lists every defined type (from `.tegg/types/`), `tag`, and every distinct `type` value without a
definition found in the index outside `_templates/` and `.trash/` (raw, NFC), each with its count in the unfiltered walk
(0 when absent). The filter column renders this list, so no other read is needed for undefined types.

## 2. IPC

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `graph_neighbourhood` | `req: GraphRequestDto` | `GraphResultDto` | Read-only, no recency. Errors `CentreNotFound`, `CentreInTrash { title }`, `InvalidDepth`, `Cancelled`, `NotReady`. A new call from the same window cancels the running one. |
| `index_path_by_id` | unchanged (v1-previews §2) | | Follows an external rename of the centre (D-914). |

```ts
type EdgeKindDto = 'link' | 'relation' | 'embed' | 'tag';
type NodeIdDto = { path: string } | { tag: string };   // serde: externally tagged enum, `#[serde(rename_all = "lowercase")]`
type GraphRequestDto = { centre: string; depth: 1 | 2 | 3; hiddenTypes: string[]; hiddenKinds: EdgeKindDto[];
                         cap: number; showAll: boolean };
type GraphNodeDto = { id: NodeIdDto; objectId: string | null; path: string | null; title: string; typeKey: string; depth: number;
                      degree: number; tagKey: string | null; color: string | null };
type GraphEdgeDto = { a: NodeIdDto; b: NodeIdDto; style: EdgeKindDto;
                      ways: { kind: EdgeKindDto; from: NodeIdDto; key: string | null }[] };
type GraphResultDto = { nodes: GraphNodeDto[]; edges: GraphEdgeDto[]; total: number; unfiltered: number;
                        hidden: number; truncated: boolean; typeCounts: [string, number][] };
```

Generated from Rust like the other DTOs (architecture §6). No new event.

## 3. Route, opening and history (D-914, D-970, D-987, D-988)

- `graph/<path>` in the route registry (app-shell R1; `RouteDef` built, no longer TBD). `parseRoute` normalizes the
  path to NFC. Page `app/ui/src/graph/GraphPage.tsx`. Title `Graph · <title>` (`graph.tabTitle`) for the title bar's
  tab and the window. `route-ready:graph/<path>` is written once the first graph (or state) has painted.
- No right panel on this route (D-988): `Frame` hides it and ⌘\ is a no-op there. Below 960 px of centre-pane width the
  filter column collapses into a `Filters` popover button and the preview column overlays the canvas.
- Opened by `graph.open` (⌘⇧G, palette `Open graph`) from `note/<path>`, `daily/<date>` with a file, `tag/<key>` with
  a Tag file (the winning file's path) and media notes; disabled elsewhere (D-987). Until tabs (D-970) it pushes a
  history entry in the current view.
- Centring (`Center graph here`, `Recenter` = the selected node, D-984) pushes `graph/<new path>`. A rename of the
  centre replaces the current entry: Tegg's rename through the job's path map; an external rename through the centre's
  `objectId` from the last result. On `CentreNotFound` the page first calls `index_path_by_id(objectId)`; a path →
  replace the route and ask again; `null` → the gone state. A centre without an `id` (Bez hlavičky) shows the gone
  state after an external rename (D-981 can't follow it).
- Errors map to R110: `CentreInTrash` → the trash text; `CentreNotFound` → the gone text (title from the last result, or
  the path's stem). A later `vault:changed` re-asks, so a restore brings the graph back (D-981).

## 4. UI modules (`app/ui/src/graph/`)

| Module | Owns |
| --- | --- |
| `graphModel.ts` | Pure: `GraphResultDto` → view model (node sizes per R113 and D-975 steps, label rules D-985, the connection phrases of D-982 from `ways`, heading and banner texts). L1-tested without the DOM. |
| `layout.ts` | Pure over d3-force (ADR 0004): `layout(model, size, previous?) → Map<NodeKey, {x, y}>`, where `NodeKey` is `objectId` when present, else the sort key (§1.6), so a renamed node keeps its place and its selection (FR-GRP-01 AC-13). Seeded, centre pinned at the canvas centre, run to rest synchronously (no rAF ticks); with `previous`, surviving nodes are fixed at their old positions and new ones start next to their first kept neighbour (D-913). |
| `GraphPage.tsx` | The route: request lifecycle (§6), state (§5), the 300 ms loading rule (D-912), R110 states, history. |
| `GraphCanvas.tsx` | SVG `role="group"`: one `<g data-graph-node tabindex="-1">` per node (G3 adds roving focus), one `<line data-graph-edge>` per edge (R109 data attributes; one line style since D-1167, §18.1), zoom and pan (D-985; wheel and pinch, §18.2), selection and hover highlight (D-983), fades per D-992 (none under Reduce motion). |
| `GraphFilters.tsx` | `complementary` `Graph filters`: Types (`All`, `None`, one checkbox per type in D-121 order then Tag then undefined types, D-977), Connections, `Size nodes by links`. Slot above Types for G3's preset select. |

Commands (`shell/commands.ts`, section `navigate`, `needsVault: true`): `graph.open` (⌘⇧G), `graph.depth1`…`depth3`,
`graph.recenter`; the last four are registered with `when: route is graph/*`. Strings: every R112 key in the English
catalog, plurals per D-133.

## 5. Machine-local state (D-906, D-993)

```ts
type UiStateDto = {
  // … as before (version stays 1) …
  /** G1 (D-993): per-vault state, keyed by the vault's absolute path, NFC. */
  vaults?: Record<string, { graph?: { full?: GraphViewStateDto; panel?: GraphViewStateDto /* G2 */ } }>;
};
type GraphViewStateDto = {
  depth?: 1 | 2 | 3;            // missing or invalid → 1 (D-905)
  hiddenTypes?: string[];       // unknown keys kept on write (D-977)
  hiddenKinds?: EdgeKindDto[];  // unknown values dropped on read, kept on write
  sizeByLinks?: boolean;        // missing → false (D-908)
  // G3 adds: view?: 'graph' | 'list'; preset?: string
};
```

- The Rust `UiState` carries `vaults` in its flattened map of other fields (kept on write), so no typed field is needed.
- Written through `ui_state_set` once per committed change (a depth, a filter click, `All`/`None`, `Show all types`,
  `Show everything`, `Size nodes by links`); never on open, never for `Show all` (D-979).
- An invalid stored value is read as its default and left as is until the user changes that value.

## 6. Requests, live updates and timing (D-911, D-912, D-980, D-992)

- Every depth, filter, centre or `Show all` change calls `graph_neighbourhood`; the UI also aborts its own wait and
  drops a late answer whose request id isn't the latest.
- `vault:changed` (any paths) → debounced 300 ms → re-query with the same request; if the result equals the drawn one
  (deep equality of nodes, edges and counts) nothing is redrawn; otherwise the layout runs with `previous` (D-980).
  `index:progress` `done` after `NotReady` → re-query (D-1005).
- A selected node missing from the new result clears the selection and the column's preview (D-915).
- `Show all` stays on across live updates while centre, depth and filters stay (D-979).
- Loading state only when no answer arrived 300 ms after the request; controls stay enabled.
- Marks: `perfMark('graph-request')` when the request is sent; `perfMark('graph-ready')` after the next animation frame
  once nodes and edges are painted at rest. NFR-PERF-11 (D-986) measures between them.

## 7. The preview seam, widened (D-982; amends v1-previews §7)

G1's build changes slice P's `show` signature in one commit with both slices' tests green:

```ts
show(target, anchor, origin: PreviewOrigin, host?: PreviewHost, extraLines?: string[],
     extraAction?: { label: string; run: () => void; disabled?: boolean }): void
```

- Only the last argument of slice P's signature changes: `extraLine?: string` becomes `extraLines?: string[]` (D-982),
  and `extraAction` is added. `origin` and `host` stay as slice P defines them. Each line renders after the type name, in
  order (previews.md FR-LNK-10 AC-16 keeps passing with one line).
- `extraAction` renders before `Open` (`Center graph here`, disabled for the centre and virtual tags, D-987).
- The graph passes line 1 `<Type> · <n> connections` (`graph.preview.connections`, n = `degree`) and, except for the
  centre, line 2 from `graphModel.connectionPhrase(node, result)` (D-982). A relation is named by the property's Name
  from the source's type; the reserved keys `source` and `description` by the catalog (`graph.relKey.*`); any other
  undefined key by its raw key (D-971).

## 8. Fake core and test hooks

- `app/ui/test/fake-graph.ts`, installed by `installFakeCore`: `graph_neighbourhood` as a TypeScript reference walk of
  §1 over the fake's files, with the real `@tegg/doc` extraction and the ms3-shell §11.1 resolution rules; tag keys and
  colours as `fake-tags.ts`. It is checked against the Rust query on the fixture (same JSON for every centre, depth and
  filter scenario of the fixture README; L4 test reads a golden file the L1 test also reads).
- Handle additions: `graphDelay(ms)` (answers after `ms`, cancellable), `graphNotReady(on)`, `graphCalls()` (requests
  in order). Existing `setFile`, `rename`, `trash`, `restore` emit `vault:changed` as before.
- `ui_state_get/set` keep `vaults`. `writes()` counts vault writes: 0 for every graph test (FR-SYN-06 AC-38).
- Hub: `tests/fixtures/vaults/graph/make-hub.mjs` (G1 red-test commit) writes the hub files of the fixture README into
  a temporary vault copy; L4 tests use a Rust twin in `crates/tegg-index/tests/support/hub.rs`.
- L6 (`TEGG_TEST=1`): `TEGG_ROUTE=graph/<path>`; `route-ready:graph/<path>` and the perf marks; the window is sized
  1,440 × 980.

## 9. Seams for G2 and G3

| Seam | G1 | Later |
| --- | --- | --- |
| Query | `cap` and `show_all` are parameters | G2 calls with `cap: 60`, `showAll: false`; R111 keeps depth 1 whole, so the panel checks `total > 60` and shows the lower-depth / full-view offer instead of drawing (D-912) |
| State | `vaults[path].graph.full` | G2 `graph.panel`; G3 `view`, `preset` |
| Filter column | slot above Types | G3 preset select (`.tegg/graph.yml`, D-907) |
| Toolbar | depth, `<n> hidden`, Recenter | G3 `Graph` / `List` switch (D-916) |
| Preview | `host.placement = 'column'`, `extra` | G2 `'popover'`; G3 hover mode |
| Nodes | SVG `<g>` with accessible names, `tabindex="-1"` | G3 roving tabindex, keys, VoiceOver position |
| Input | click mode in every setting (D-983) | G3 follows FR-LNK-12 |

## 10. Test layout

| Layer | Files |
| --- | --- |
| L0 | AR-03 check covers `tegg-index` (unchanged rule) |
| L1 | `app/test/graph_model.ac.test.ts` (counts, sizes, labels, phrases, texts), `graph_layout.ac.test.ts` (seed, centre, rest, `previous`), `graph_catalog.ac.test.ts`, `graph_reference.ac.test.ts` (reference walk vs golden) |
| L2 | `crates/tegg-index/tests/ac_graph_props.rs` (walk invariants, exclusions), fast-check twin in `app/test/graph_props.ac.test.ts` |
| L4 | `crates/tegg-index/tests/ac_graph.rs` (fixture counts, shape, cap, degree, rebuild, cancel), `crates/tegg-core/tests/ac_graph.rs` (one in-flight request, `NotReady`) |
| L5 | `app/webkit/graph.ac.test.ts` (route, states, filters, selection, preview column, history), `graph_live.ac.test.ts`, `graph_themes.ac.test.ts` |
| L6 | `app/e2e/graph.ac.test.ts` (relaunch state, external edit and rename, FR-SYN-06 AC-38), `app/e2e/nfr_perf_11_graph.ac.test.ts` (outside the push run, report-only until the v1.0 release gate) |

## 11. Contract choices (no owner decision needed)

1. The query takes hidden, not visible, types and kinds, so the UI's stored state maps one to one (D-977).
2. Degree is computed per query rather than stored: one grouped read per result, and nothing to keep in step on writes.
3. Cancellation is a flag checked by the query, not a dropped thread: SQLite reads stay on the index's pool.
4. `NodeId` separates tag nodes from object nodes, so a virtual tag and a Tag file share one node by key (D-974).
5. The layout is synchronous and pure; the page never animates the simulation itself, only CSS fades (D-992).

## 12. Red-test decisions (D-994…D-1009, BRD v1.114; red tests 6313cbd)

Owner, 2026-10-29, AP-851…AP-866 as proposed. They amend the sections above where they differ:

1. **D-994** `GraphRequest.type_order: Vec<String>` from `tegg-core` (the index doesn't read `.tegg/types/`); `type_counts` follow it (§1.7).
2. **D-995** `Core::graph_neighbourhood(&self, window: &str, req: GraphRequest)` and `Core::graph_degree(&self, id)`.
3. **D-996** `GraphRequest.pause: Option<PauseHook>`, `PauseHook(Arc<dyn Fn(u8) + Send + Sync>)`, called after each BFS level, `test-hooks` feature only (§1.5).
4. **D-997** `GraphError::NotImplemented` is stub-only; the build removes it.
5. **D-998** `graphModel.ts`: `sortKey`, `nodeKey`, `sizeStep`, `buildModel(result, { sizeByLinks })`, `labelVisible`, `headingCount`, `hiddenText`, `connectionPhrase(node, result, types)` (relation Names from the type definitions, §7).
6. **D-999** `GraphResult.depth_totals: Vec<usize>` / `depthTotals: number[]`: the filtered total per depth, centre included, for `Depth <d−1> · <m>`.
7. **D-1000** `CentreInTrash`'s title travels in `IpcError.name`.
8. **D-1001** `data-a` / `data-b` are sort keys (§1.6); `data-kinds` is space-separated.
9. **D-1002** DOM: type checkbox name `<Plural> <count>`; tag node name `#<name>, Tag`; `data-swatch="pill"` on the Tag row; labels are SVG `<text>`; objects `circle`, pills `rect`; `data-icon` on the node or a descendant.
10. **D-1003** the test build writes `graph-centre:<path>` for the NFR-PERF-11 centre; the L1 layout bench uses a 150-node hub-shaped result.
11. **D-1004** FR-GRP-01 AC-13's external renames change the title (centre) or rewrite the links (drawn node).
12. **D-1005** `index:progress` ends with `state: 'done'` (ms2-shell), not `ready`.
13. **D-1006**, **D-1007** FR-SYN-06 AC-38: `#nápad` is selected and previewed, not centred; only the graph's own write (`ui-state.json`) is checked in Application Support.
14. **D-1008** a note with unreadable frontmatter has `objectId: null`.
15. **D-1009** the window title is checked in L6; L5 checks the title bar's tab.

## 13. Build decisions (D-1021…D-1027, BRD v1.115)

Owner, 2026-10-30, as proposed:

1. **D-1021** `d3-force` 3.0.0 and its dependencies are the one exception to FR-FMT-05 AC-6's d3 ban (ADR 0004).
2. **D-1022** the AC-test changes of the build (app-shell R1/R4 rows, the R2 tab staying TBD, FR-GRP-06 AC-2, FR-GRP-01 AC-13, AC-20, FR-GRP-08 AC-5).
3. **D-1023** `Open graph` disabled reason: `cmd.needsObject` (`Open an object first`).
4. **D-1024** slice P's ↩ after `Open` is `preview.openKey`.
5. **D-1025** first paint at 100 % (amends D-985).
6. **D-1026** fade-in only (amends D-992).
7. **D-1027** the column's `data-preview-path` is empty for a virtual tag.

## 14. Build notes (QA review of the G1 build)

- The preview column is inlined in `GraphPage.tsx` (no `GraphPreviewColumn.tsx`).
- The type order is built from the core's cached type definitions and the graph's cached type keys: no file listing per
  request (NFR-PERF-11).
- `graph-request` is marked when the request is sent; the NFR-PERF-11 benchmark estimates the centre from the vault's files
  (`app/e2e/perf_graph.ts`), so the test build writes no `graph-centre:` mark (D-1003's mark is unused; open point for the
  owner).
- A trashed centre is found at `.trash/<same path>` only; a centre the trash renamed on a name clash shows as gone
  (follow-up).
- The DTOs in `ui/src/graph/types.ts` are hand-written beside `shellg1.rs` (not generated yet; follow-up).

## 15. Slice G2: the graph in the right panel

Interfaces of slice G2 for the test author (D-61) and the build. ACs: `docs/acceptance/graph-panel.md` (R114…R117,
FR-GRP-01 AC-28…AC-44, FR-GRP-02 AC-7…AC-10, FR-GRP-03 AC-6…AC-9, FR-GRP-05 AC-5, AC-6, FR-GRP-06 AC-6…AC-9,
FR-GRP-07 AC-4, FR-GRP-08 AC-6, FR-NAV-05 AC-1 (changed, inbox.md), AC-2, AC-3, NFR-PERF-11 AC-3, FR-SYN-06 AC-39,
FR-UX-03 AC-21, FR-UX-05 AC-16, NFR-OTH-02 AC-13). Open points D-1030…D-1043 (→ D-1030…D-1043); this section follows
their proposals and is amended where a decision differs. Boards: `GraphPanel`(`Dark`) A, B, C, `GraphStates`(`Dark`)
panel variants. G2 adds **no IPC command, no event and no Rust code**; it writes nothing to the vault. G3 appends §16
(presets, keyboard, List; it adds `view` and `preset` to `GraphViewStateDto` and the `.tegg/graph.yml` store, which
this section does not define).

### 15.1 The request (§1, §2; D-912, R116)

The panel calls the existing `graph_neighbourhood` with:

```ts
const req: GraphRequestDto = { centre, depth: panel.depth ?? 1, hiddenTypes: panel.hiddenTypes ?? [],
                               hiddenKinds: panel.hiddenKinds ?? [], cap: 60, showAll: false };
```

- `centre`: the page's object path, NFC: `note/<path>` → `<path>`; `daily/<date>` → the day's file (`daily_view`'s
  `path`, as `objectPathOf` for `graph.open`). `new/<type>`, a virtual day, and a page whose file is gone send **no**
  request (R115 No file, Deleted).
- `total > 60` → the Too many state, nothing drawn; the result's `nodes` are not used. Otherwise every node of the
  result is drawn (`truncated` is false then, because R111 keeps everything when `total ≤ cap`).
- Lower depth (D-1033): `lowerDepthOffer(depthTotals, depth, 60)` = the largest `d' < depth` with
  `depthTotals[d'-1] <= 60`, or `null`.
- Errors as §3: `CentreInTrash` / `CentreNotFound` → the panel's Deleted state (after `index_path_by_id(objectId)` as
  the full view does); `NotReady` → Loading; `Cancelled` → ignored (a newer request is running).
- Requests are sent only while the panel is shown **and** its tab is `graph` (FR-GRP-01 AC-40). One in-flight graph
  request per window (§1.5) still holds: the panel and the full view are never shown together (D-988).

### 15.2 Modules (`app/ui/src/graph/`)

| Module | Owns |
| --- | --- |
| `panelModel.ts` | Pure, L1: `lowerDepthOffer(depthTotals, depth, cap)`; `panelState(input) → 'graph' \| 'noLinks' \| 'allHidden' \| 'loading' \| 'tooMany' \| 'noFile' \| 'deleted'`; `triggerText(depth, hidden)`; `footerText(count)`; `panelFit(positions, nodeBoxes, size, margin = 12) → scale` (≤ 1, ≥ 0.25, centre pinned; D-1031); `PANEL_SCALE` (R114 sizes). |
| `GraphPanel.tsx` | The `tabpanel` `Graph`: request lifecycle (§6 rules: 300 ms loading, latest-request-wins, debounced re-query), R115 states, selection, the popover hand-over (§15.4), the trigger and its popover, `Open full view`. |
| `GraphFilters.tsx` | Gains `variant: 'column' \| 'popover'`; the popover variant renders the `Depth` `radiogroup` first, then Types, Connections, `Size nodes by links` and `graph.panel.filtersNote`, with a slot after `Depth` for G3's preset row. |
| `GraphCanvas.tsx` | Gains `scale: 'full' \| 'panel'` (R114 sizes and the label width 96 px; panel: no zoom buttons, no hint, labels always shown, fit per `panelFit`) and `onSelect(node \| null)`, `onOpen(node)`, `selected` as controlled props (unchanged semantics). |

```ts
// GraphPanel.tsx
export function GraphPanel(props: {
  /** The page's object; null path = no file (new/<type>, a virtual day) → R115 No file. */
  centre: { path: string | null; title: string; objectId: string | null };
  vaultPath: string;                                   // NFC; the `vaults` key (D-993)
  state: GraphViewStateDto;                            // vaults[vaultPath].graph.panel, defaults applied by the reader
  onState(next: GraphViewStateDto): void;              // one ui_state_set per committed change (§15.3)
  onOpen(node: GraphNodeDto): void;                    // double-click / `Open`: the shell's open (route + nav_opened)
  onOpenFull(handover: GraphHandover): void;           // `Open full view`, `In full graph`, ⌘⇧G (§15.5)
  refresh: number;                                     // the shell's refresh tick (own saves, type changes)
  width: number;                                       // the panel's drawn width; canvas = width − 28
  types: TypeDefDto[];                                 // type order, names, icons (D-994 via the core, D-998 phrases)
}): JSX.Element;
```

`ContextPanel` (`shell/Frame.tsx`) renders `<GraphPanel>` for `tab === 'graph'` when `PANEL_TABS`' `graph` row is built,
the same way it renders `BacklinksPanel`; the Backlinks badge keeps counting (`BadgeCount`).

### 15.3 Machine-local state (§5; D-906, D-993)

```ts
type UiStateDto = {
  // … as before …
  vaults?: Record<string, { graph?: { full?: GraphViewStateDto; panel?: GraphViewStateDto } }>;
};
// GraphViewStateDto is §5's type, unchanged: { depth?, hiddenTypes?, hiddenKinds?, sizeByLinks? }.
```

- `graph.panel` is written only by the panel, `graph.full` only by the full view (FR-GRP-02 AC-10). Written through
  `ui_state_set` once per committed change: a depth radio, a palette `Graph: Depth n` while the panel shows Graph, the
  offer `Depth <d'> · <m>`, a type or kind checkbox, `All`, `None`, `Show all types`, `Show everything`, `Size nodes by
  links`. Never on open, never on a hand-over (D-1037).
- Missing or invalid values read as the defaults and are left as they are until the user changes that value (§5).
- `rightPanel.tab: 'graph'` and `rightPanel.open` are the existing fields (ms3-shell §2); `Show local graph` sets both in
  one write.

### 15.4 The node preview in the panel (§7; D-917, D-982; D-1034, D-1041)

```ts
preview.show(
  { path: node.path ?? '', fragment: null, kind: node.tagKey ? 'tag' : 'note', key: node.tagKey ?? undefined },
  { el: nodeElement },                       // the node's <g>, inside `.context-panel[data-preview-side="left"]`
  'click',
  { placement: 'popover' },
  graphLines(node, result, types),           // line 1 `<Type> · <n> connections`; line 2 the D-982 phrase, none for the centre
  { label: t('graph.panel.inFullGraph'), run: () => onOpenFull({ depth, select: node.id }) },
);
```

- Placement and size are slice P's for panel references (v1-previews §3.3, `data-preview-side="left"`: left of the
  panel, top at the anchor's top, the stored or default size); no new placement code.
- `GraphPanel` watches `usePreview().current`: when it no longer targets the selected node (any close reason, or another
  surface's preview), the selection clears. A selected node missing from a new result closes the preview
  (`close('outside')`) and clears the selection (D-915; the slice P `gone` state is not shown for graph nodes).
- The panel never shows `Center graph here`.

### 15.5 To the full view (D-905, D-970; R116; D-1036, D-1037)

```ts
type GraphHandover = { depth: 1 | 2 | 3; select: NodeIdDto | null };
// shell/history.ts
export type HistoryEntry = { route: Route; scrollTop: number; graph?: GraphHandover };
// App.tsx: go(route, opts?: { graph?: GraphHandover })  → push(route) with the hand-over on the new entry
```

- `Open full view` and `In full graph` call `onOpenFull`; the shell pushes `graph/<centre path>` (NFC) with the
  hand-over on the new entry. The node selected when the toolbar button's `pointerdown` arrived is handed over (the
  outside-click close comes after it is read).
- `graph.open` (⌘⇧G, `Open graph`): when the panel is shown with tab `graph` and a centre path, it runs the same
  hand-over (the panel's depth and current selection); otherwise unchanged (§3, the full view's own depth).
  `Open full view` carries `data-command="graph.open"`; `aria-disabled` with `cmd.needsObject` where `graph.open` is
  disabled (D-1023).
- `GraphPage` reads `entry.graph` first: `depth` overrides `graph.full.depth` for that entry only (not written);
  `select` is applied after the first result when that node is drawn, and the column previews it. Back / Forward to the
  entry restore its hand-over. A depth change in the full view writes `graph.full` as before and updates the entry's
  `graph.depth`, so Back / Forward show what was last seen.
- Back from the full view shows the note with the panel as it was (`graph.panel` unchanged; no selection).

### 15.6 Commands and registry

| Id | Title (R117) | Section | Listed / enabled | Runs |
| --- | --- | --- | --- | --- |
| `panel.graph` | `cmd.graph.showLocal` `Show local graph` | `view` | on `note/<path>`, `daily/<date>`, `new/<type>` (as `panel.backlinks`) | opens the panel on `graph` (one `ui_state_set`), focus on `Depth and filters` |
| `graph.depth1`…`depth3` | R112 | `navigate` | also while the panel is shown with tab `graph` (D-1035) | sets the panel's depth there; the full view's on `graph/<path>` |
| `graph.recenter` | R112 | `navigate` | only on `graph/<path>` (unchanged) | — |
| `graph.open` | R112 | `navigate` | unchanged (§3) | §15.5 |

- `PANEL_TABS` row `graph` becomes `status: { built: true, due: { milestone: 'v1.0' } }`, `reqs: ['FR-GRP-01',
  'FR-NAV-05']` (app-shell R2, in the commit that builds G2). The tab keeps `data-command="panel.graph"`, now a
  registered command.
- No new shortcut (R4 unchanged). Strings: every R117 key in the English catalog, plurals per D-133.

### 15.7 Live updates and timing (§6; D-980, D-1026)

- While the Graph tab is shown: `vault:changed` (any paths) or a `refresh` tick → debounced 300 ms → the same request;
  equal result → nothing redrawn; otherwise the layout runs with `previous` (surviving nodes fixed, new ones next to a
  kept neighbour, 150 ms fade-in, none under Reduce motion).
- A centre change (navigation, rename) → a new request with no `previous` (a fresh seeded layout) and no selection; a
  rename keeps the layout when `objectId` is unchanged (node keys, §4).
- Loading only when no answer arrived 300 ms after the request; the panel's loading has no animation at all.
- Marks: `perfMark('graph-request')` / `perfMark('graph-ready')` as §6, for NFR-PERF-11 AC-3, without a `detail`
  (the IPC `perf_mark` takes a name only): the panel and the full view are never shown together (D-988), so the marks
  of a run are the shown view's.

### 15.8 Fake core and test hooks

- No new handle. `graphCalls()` (§8) records the panel's requests (with `cap: 60`); `graphDelay`, `graphNotReady`,
  `setFile`, `rename`, `trash`, `restore` as G1. `uiState()` exposes `vaults[…].graph.panel` and `rightPanel`.
- L5 start option `rightPanel: { open: true, tab: 'graph', width }` through `__TEGG_UI_STATE__`.
- L6: `TEGG_ROUTE=note/<path>` with a seeded `ui-state.json` (`rightPanel.tab: 'graph'`); `route-ready:note/<path>` then
  `perfMark('graph-ready')` for the panel.

### 15.9 Test layout

| Layer | Files |
| --- | --- |
| L1 | `app/test/graph_panel_model.ac.test.ts` (`lowerDepthOffer`, `panelState`, texts, `panelFit`), `graph_panel_catalog.ac.test.ts` (R117) |
| L5 | `app/webkit/graph_panel.ac.test.ts` (tab, routes, depth, cap, filters, selection, preview, hand-over, ⌘⇧G, states), `graph_panel_live.ac.test.ts` (live, renames, deleted, requests only while shown), `graph_panel_themes.ac.test.ts`; `app/webkit/sidebar_5b.ac.test.ts` (FR-NAV-05 AC-1, changed with the trailer) |
| L6 | `app/e2e/graph_panel.ac.test.ts` (relaunch, ⌘⇧G, external edit and trash, FR-SYN-06 AC-39), `app/e2e/nfr_perf_11_graph_panel.ac.test.ts` (outside the push run, report-only until the v1.0 release gate) |

### 15.10 Contract choices (no owner decision needed)

1. The panel reuses `graph_neighbourhood` with `cap: 60` and decides Too many from `total`, so the core has no
   panel-specific parameter (§9's seam).
2. `GraphFilters` and `GraphCanvas` take a variant instead of being copied, so the panel and the full view can't drift.
3. The hand-over lives on the history entry, not in the route string: `graph/<path>` stays the one route form (D-914)
   and no view state reaches the URL or `ui-state.json`.
4. The panel queries nothing while its Graph tab is hidden; switching to it asks once.
5. `panel.graph` is both the tab's command and `Show local graph`, as `panel.backlinks` is for `Show backlinks`.


### 15.11 Build notes and open points of the G2 build (AP-900 → D-1050…AP-905 → D-1055, for the owner)

Build notes (no decision needed):

- The panel's layout keeps every free node's box inside the canvas with the 12 px margin and pulls nodes towards the
  vertical centre line (`layout(…, { bounds, squeeze })`), so `panelFit` gives 100 % whenever the graph fits (Plán up to
  depth 3 at 260 px); `buildModel(result, { sizeByLinks, scale: 'panel' })` and `GraphCanvas scale="panel"` carry R114's
  sizes. A width change moves no node and re-centres (no re-layout, no request).
- The panel re-asks after the page's own save (`NotePage onWritten` → the `refresh` tick), since the watcher doesn't
  report Tegg's own writes.
- Back returns to a note with its caret (graph.md FR-GRP-01 AC-11, AC-34 here): the history entry keeps the editor's
  selection (`HistoryEntry.caret`, `NotePageApi.caret`, `NotePage restoreCaret`).
- `ShellActions.showLocalGraph` runs `panel.graph`; `GraphPanel` exposes `commandRef` (depth, hand-over) for
  `Graph: Depth n` and ⌘⇧G while the panel shows the Graph tab (D-1035, D-1036).

Open points:

| AP | Point | Proposal |
| --- | --- | --- |
| AP-900 → D-1050 | Test defect: `graph-panel-helpers.ts` `graphPanel` names the tab panel `'Graph'` with `exact: true`, which the pseudo-locale (`⟦Graph⟧`) never matches, so `nfr_oth_02_ac13_panel_graph_strings_in_the_catalog` (WebKit) fails in `openPanel` before its checks. | `name: /^⟦?Graph⟧?$/` (as `graphTab`); a corrected copy passes. |
| AP-901 → D-1051 | Test defect: `fr_grp_01_ac28_panel_graph_tab_on_a_note` counts every `nav_opened`, including the landing route's own (D-138 records opening `note/<path>`), so it reads 1. | Count from after `openPanel` (`navCount` delta); a corrected copy passes. |
| AP-902 → D-1052 | Test defect: the 800 × 500 part of `fr_grp_06_ac7_panel_preview_opens_left_of_the_panel` starts with `sidebarOpen: false`, but `start` waits for the Sidebar (not drawn when closed) and `startPanel` resets the viewport to 1,440 × 980. | `startPanel(…, { sidebarOpen: false, frame: 'none' })`, then `setViewportSize(800 × 500)`; a corrected copy passes. |
| AP-903 → D-1053 | Test defect: L1 `fr_ux_03_ac21_panel_graph_commands` gives the daily route as `id: 'daily/<date>'` (the contract's notation); the registry's route id is `daily/YYYY-MM-DD`, so `panel.graph` (listed like `panel.backlinks`) isn't found there. | `id: 'daily/YYYY-MM-DD'` in the test; a corrected copy passes all three L1 checks. |
| AP-904 → D-1054 | A rename moves the file, then rewrites links in steps (4C); a query in between draws a neighbourhood missing the not-yet-rewritten linkers (FR-GRP-01 AC-41 "keeps the 10 nodes"). | While a `note-rename` job (4C) reports `job:progress` without an end phase, a centre change (shown as Loading) and live re-asks wait for its end (at most 5 s), then ask once. |
| AP-905 → D-1055 | Test timing: `fr_ux_05_ac16_panel_graph_in_light_and_dark_light` runs axe right after the preview popover appears, during slice P's 120 ms fade-in; about 1 run in 4 reports `color-contrast` on the popover's text. | Wait until the popover is fully shown (or emulate Reduce motion) before axe, as the R115 states part does with `sleep(200)`. |

## 16. Slice G3: presets, keyboard, List

Public interfaces of slice G3, for the test author (D-61) and the build. ACs: `docs/acceptance/graph.md` part two
(R118…R124; FR-GRP-02 AC-11…AC-25, FR-SYN-03 AC-22…AC-24, FR-SYN-02 AC-8, FR-SYN-06 AC-40, FR-FMT-07 AC-27,
FR-FMT-12 AC-7, NFR-POR-01 AC-3, FR-STO-06 AC-1, FR-LNK-12 AC-8…AC-13, FR-UX-03 AC-22…AC-30, FR-UX-08 AC-1…AC-9,
FR-UX-05 AC-17, NFR-OTH-02 AC-14). Decisions: D-906, D-907, D-916…D-918, D-923, D-925, D-928, D-929, D-942, D-970;
AP-920…AP-945, accepted as proposed: D-1080…D-1105 (BRD v1.119). Fixtures:
`tests/fixtures/vaults/graph/` and `tests/fixtures/graph-presets/`. §15 is slice G2's.

G3 is the first graph slice that **writes a vault file**: `.tegg/graph.yml`, only on `save`, `update`, `rename` and
`delete` (D-906). Everything else it stores is machine-local (`ui-state.json`, §16.4).

### 16.1 The presets module (`tegg-core`, AR-03)

A new module `crates/tegg-core/src/graph_presets.rs`, platform-neutral (no Tauri or desktop dependency; it reads and
writes through `Vault`, like `settings5b.rs` and `types3d.rs`). Nothing about presets is in the index (AR-01).

```rust
pub const GRAPH_YML: &str = ".tegg/graph.yml";
pub const PRESETS_VERSION: u32 = 1;

pub struct GraphPreset {
    pub name: String,                 // NFC, trimmed, as listed
    pub hidden_types: Vec<String>,    // raw keys, NFC, file order; unknown keys kept (D-907)
    pub hidden_kinds: Vec<String>,    // raw values; only link/relation/embed/tag take effect
}

pub enum PresetsState { Missing, Ok, Newer { version: u64 }, Unreadable { line: Option<u32>, reason: String } }

pub struct GraphPresets {
    pub version: Option<FileVersion>, // the file's version as read; None when Missing
    pub state: PresetsState,
    pub presets: Vec<GraphPreset>,    // listed presets in file order (R118 read rules); empty when Unreadable
}

pub enum PresetOp {
    Save { name: String, hidden_types: Vec<String>, hidden_kinds: Vec<String> },
    Update { name: String, hidden_types: Vec<String>, hidden_kinds: Vec<String> },
    Rename { from: String, to: String },
    Delete { name: String },
}

pub enum PresetError { NameEmpty, NameTaken { existing: String }, NameTooLong, NameControl, NoSuchPreset, NewerVersion, Unreadable }

impl Core {
    /// Reads `.tegg/graph.yml`; never writes, never creates.
    pub fn graph_presets(&self) -> GraphPresets;
    /// One operation = at most one atomic write (FR-SYN-02). `base` is `GraphPresets.version` as last read.
    /// Errors: `Vault(Conflict { disk })` when the disk content differs from `base` (D-175: size + hash), also when
    /// `base` is None and the file exists (created with RENAME_EXCL semantics); `Vault(Gone)` when `base` is Some and
    /// the file is missing; `Preset(PresetError)`; `NotUtf8`; `Io`. An operation whose result equals the disk bytes
    /// writes nothing and returns Ok.
    pub fn graph_presets_apply(&self, base: Option<FileVersion>, op: PresetOp) -> Result<GraphPresets, CoreError>;
}
```

- **Parsing** with `yaml_rust2` for values plus a line scanner for positions (the `settings5b.rs` approach), so a patch
  knows each item's line range. `Unreadable.line` is the parser's 1-based line, when it gives one.
- **Validation** (AP-928): names trimmed and NFC; `NameEmpty`, `NameTaken { existing }` (case-insensitive after NFC,
  against listed presets and `Default`; a rename to a case variant of its own name is allowed), `NameTooLong` (> 100
  characters, counted as Unicode scalar values), `NameControl` (any `Cc` character). `NoSuchPreset` when `Update`,
  `Rename` or `Delete` names a preset not listed (the UI treats it like a conflict: reload, alert).
- **Writing** by R118's write rules (AP-921). The type order for `hidden-types` is the core's cached type order (D-994:
  system and user types in D-121 order, `tag`, then undefined keys as found), then keys not in it in their previous
  order. Quoting by `settings5b::scalar` (moved to a shared helper). New file: the header comment line of
  `expected/created.yml`, `version: 1`, `presets:`, the item, LF.
- **Refusals**: `Newer` → `PresetError::NewerVersion` for every op; `Unreadable` → `PresetError::Unreadable` for every
  op (AP-922): the file is never replaced.
- **Watcher**: `vault:changed` already carries `.tegg/…` paths (ms3-shell §3); the core drops its cached presets when
  `.tegg/graph.yml` is named. Other files in `.tegg/` (sync conflict copies) are ignored by this module (AP-925).

### 16.2 IPC

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `graph_presets_get` | — | `GraphPresetsDto` | `Core::graph_presets`. Read-only. |
| `graph_presets_apply` | `base: VersionDto \| null`, `op: PresetOpDto` | `GraphPresetsDto` (the new state) | `Core::graph_presets_apply`. Errors below. Calls are serialized in the UI (one in flight). |

```ts
type GraphPresetDto = { name: string; hiddenTypes: string[]; hiddenKinds: string[] };
type GraphPresetsDto = {
  version: VersionDto | null;
  state: 'missing' | 'ok' | 'newer' | 'unreadable';
  error: { line: number | null; reason: string } | null;   // only for 'unreadable'
  presets: GraphPresetDto[];
};
type PresetOpDto =
  | { op: 'save'; name: string; hiddenTypes: string[]; hiddenKinds: string[] }
  | { op: 'update'; name: string; hiddenTypes: string[]; hiddenKinds: string[] }
  | { op: 'rename'; from: string; to: string }
  | { op: 'delete'; name: string };
// IpcError.kind: 'Conflict' (payload `disk: GraphPresetsDto`), 'Gone', 'NameEmpty', 'NameTaken' (`existing`),
// 'NameTooLong', 'NameControl', 'NoSuchPreset', 'NewerVersion', 'Unreadable', 'NotUtf8', 'Io'.
```

UI handling (AP-924): `Conflict`, `Gone`, `NoSuchPreset` → load the returned or re-read state, show
`graph.preset.changedOutside`, keep the Save dialog or rename field open with the typed text; name errors → the R119
message under the field; `Io` → `graph.preset.saveFailed`. No error changes the view's filters.

### 16.3 UI modules (`app/ui/src/graph/`)

| Module | Owns |
| --- | --- |
| `presets.ts` | Pure: `currentPreset(view, presets)` (NFC, case-insensitive name match; dangling → Default, AP-930), `isModified(view, preset)` (NFC set comparison, AP-929), `validateName(name, presets, renaming?)` (mirrors §16.1, for live messages), `applyPreset(view, preset)` → the next `GraphViewStateDto`. L1-tested. |
| `PresetControl.tsx` | R119: the label, `Preset: <name>` button, the modified row, the `Presets` menu, the Save dialog, the rename field, the delete `alertdialog`, the alert. Props `{ view: 'full' \| 'panel'; state; onState }`, so G2 mounts it in the panel. Mounted in `GraphFilters.tsx`'s slot above `Types`. Holds the last `GraphPresetsDto` and re-reads it on `vault:changed` naming `.tegg/graph.yml`. |
| `keyboard.ts` | Pure: `nearestInDirection(positions, from, dir, sortKeys)` (R120 rule, AP-934), `graphKeyAction(event, mode, target)` → `'focusDir' \| 'preview' \| 'open' \| 'centre' \| 'zoomIn' \| 'zoomOut' \| 'fit' \| 'escape' \| null` (R120's table; null with ⌘/⌃/⌥ except ⌘⏎, ⌘⇧⏎, ⌥Space). |
| `hover.ts` | The hover controller for nodes and List rows (D-942 cancel rules, `usePreview().hoverDelay`), the ring's start and stop, the column rule of AP-941 (keeps the preview while the pointer is over canvas or column; 300 ms grace after leaving both). |
| `GraphCanvas.tsx` | Adds roving focus (`tabindex="0"` on one node, the centre by default, AP-935), the `--focus` ring (`:focus-visible`), `[data-hover-ring]`, key handling through `keyboard.ts`, panning a focused node into view, the canvas `aria-description` (`graph.canvas.help`). |
| `GraphList.tsx` | R122: `tree` `Local graph as a list`, roving `treeitem`s, WAI-ARIA tree keys, the same inputs through `keyboard.ts` and `hover.ts`; collapse state in memory only. |
| `graphModel.ts` | Adds `nodeDescription(node, result, types, index)` (R121), `positionOrder(result)` (the result's node order), `listTree(result)` → `{ key, parentKey, level, children }[]` (AP-938). |
| `GraphPage.tsx` | The `View` switch (`group` `View`, `Graph` / `List`), the hint per mode, the column's empty texts per mode (AP-943), passing `onView` writes. |

Commands (`shell/commands.ts`): R123's ids, registered with the G1 graph-route rule; `graphCommand` widens to
`'depth1' | 'depth2' | 'depth3' | 'recenter' | 'preset.apply' | 'preset.save' | 'preset.update' | 'preset.revert' |
'preset.rename' | 'preset.delete' | 'view.list' | 'view.graph'`, and commands get `disabled()` reasons
(`graph.preset.notModified`, `graph.preset.fixFile`, `graph.preset.newer`, a new `graph.preset.isDefault`
`Default can't be changed.`). Strings: every R124 key in the English catalog, plurals per D-133.

### 16.4 Machine-local state (§5 amended)

```ts
type GraphViewStateDto = {
  depth?: 1 | 2 | 3; hiddenTypes?: string[]; hiddenKinds?: EdgeKindDto[]; sizeByLinks?: boolean;  // G1
  view?: 'graph' | 'list';   // G3: missing or unknown → 'graph', not rewritten (D-906, AP-940)
  preset?: string;           // G3: the current preset's name, NFC; missing → Default; a name not listed → Default
                             //     label, kept until the next change (AP-930)
};
```

- One `ui_state_set` per committed change, as G1: applying a preset or Default (filters and `preset` together),
  `Revert`, a successful `save` (`preset` = the new name), the `View` switch. A Tegg `rename` updates `preset` in every
  view under the vault that named the old name, and a Tegg `delete` removes it there, in one `ui_state_set` after the
  file write succeeded. A filter change keeps `preset` (the view becomes modified).
- `hiddenKinds` may now hold values from a preset that aren't kinds (`backlink`): kept on write, ignored on read (§5).

### 16.5 Keyboard, focus and hover details

- Key handling is on the canvas `svg` and the `tree` (one `keydown` listener each); single keys never act from other
  elements (FR-UX-03 AC-27). `+` matches `+`, `=` and `NumpadAdd`; `−` matches `-`, `−` and `NumpadSubtract`; `0`
  matches `0` and `Numpad0`.
- ⏎ in click mode calls the G1 select-and-preview path with `origin: 'key'` and keeps the focus on the node (AP-935);
  in hover and Off it opens. ⌘⏎ and ⌘⇧⏎ open in the current view (AP-933). ⌥Space calls `show(…, 'key', column)`.
- The second Esc focuses the page's `h1` (`tabindex="-1"`, as D-130).
- Hover: `pointermove` over a node restarts the delay; the ring is an SVG element with a CSS animation of
  `stroke-dashoffset` lasting `hoverDelay` ms (none under `prefers-reduced-motion`); at the end the page calls
  `show(target, anchor, 'hover', { placement: 'column', container })` with the D-982 lines.

### 16.6 Fake core and test hooks

- `app/ui/test/fake-presets.ts`, installed by `installFakeCore`: `graph_presets_get` and `graph_presets_apply` over the
  fake's `.tegg/graph.yml`, a TypeScript twin of §16.1's parser and patcher. It is checked against the Rust module on
  every `tests/fixtures/graph-presets/` input and `expected/` output (the L4 and L1 tests read the same files).
- Handle additions: `presetCalls()` (ops in order with their bases), `presetsFail(kind)` (the next apply fails with
  `Io`, `Conflict`, …), and the existing `setFile('.tegg/graph.yml', text, { silent: true })` to make a
  base stale (D-1110) (FR-SYN-03 AC-22). `writes()` counts `graph.yml` writes as vault writes.
- L6: the helper process of ms3-shell §13.6 replaces, deletes and copies `.tegg/graph.yml` (FR-GRP-02 AC-19, AC-23,
  FR-SYN-03 AC-23); the data-safety AC-3 kill harness gains a `graph-presets` mode (FR-SYN-02 AC-8).

### 16.7 Test layout

| Layer | Files |
| --- | --- |
| L0 | AR-03 check covers `graph_presets.rs` (unchanged rule) |
| L1 | `app/test/graph_presets.ac.test.ts` (model, validation, the TS patcher vs `expected/`), `graph_keyboard.ac.test.ts` (R120 reference cases, key table), `graph_a11y.ac.test.ts` (R121 texts, `listTree`), `graph_catalog.ac.test.ts` (R123, R124) |
| L2 | `crates/tegg-core/tests/ac_graph_presets_props.rs` (patch invariants), fast-check twins for the patcher and `nearestInDirection` |
| L4 | `crates/tegg-core/tests/ac_graph_presets.rs` (read rules, every `expected/` file, conflicts, `Gone`, RENAME_EXCL, atomic writes, NFC, index-free) |
| L5 | `app/webkit/graph_presets.ac.test.ts`, `graph_keyboard.ac.test.ts`, `graph_list.ac.test.ts`, `graph_hover.ac.test.ts`, `graph_themes.ac.test.ts` (G3 states) |
| L6 | `app/e2e/graph_presets.ac.test.ts` (FR-SYN-06 AC-40 tour, external and synced changes, relaunch, kill harness) |

### 16.8 Contract choices (no owner decision needed)

1. One `graph_presets_apply` command with an op enum, not four commands: one place for the base check and the patcher.
2. The core validates names again even though the UI does (the UI's check is for live messages only).
3. Presets are re-read on `vault:changed` of `.tegg/graph.yml`, not pushed by a new event.
4. The NFC, case-insensitive name match is done in both the core and `presets.ts` from the same rule; neither depends
   on the region (FR-FMT-12 AC-7).

### 16.9 Red-test decisions (D-1106…D-1119, BRD v1.120; red tests b3eee45)

Owner, 2026-10-30, as proposed:

- **D-1106** graphModel signatures: `nodeDescription(node, result, types, index)` takes the 1-based `<i>`; `null` leaves the position out (List rows); `positionOrder` returns node keys; `listTree` returns rows in pre-order with `level` = depth (0 for the centre), `parentKey` null for the centre, `children` as node keys in result order.
- **D-1107** keyboard.ts signatures: `nearestInDirection(Map<NodeKey, Point>, from, 'left'|'right'|'up'|'down', Map<NodeKey, string>)` → `NodeKey | null`; `graphKeyAction(KeyLike, 'click'|'hover'|'off', 'node'|'row')`; plain Space, Tab and other letters → `null`; ⇧C still centres; the List handles the tree keys (↑ ↓ ← → Home End) itself.
- **D-1108** presets.ts return shapes: `currentPreset` returns `null` for Default; `validateName` returns `{ kind: 'NameEmpty' | 'NameTaken' (existing) | 'NameTooLong' | 'NameControl' } | null`, as the core; `applyPreset(view, null)` removes `preset` and keeps depth, `sizeByLinks` and `view`.
- **D-1109** The TypeScript twin's entry points: `presetsRead(text | null, utf8)` and `presetsPatch(text | null, op, typeOrder, utf8)` → `{ text, presets } | { error }` in `app/ui/test/fake-presets.ts`.
- **D-1110** Fake-core hook name: §16.6's `setFile(…, { event: false })` is the existing `{ silent: true }`.
- **D-1111** FR-LNK-12 AC-8 in the red commit: Its test first requires G3's hover ring in hover mode, then switches to click mode by the palette and checks G1's behaviour, so it is red before the build.
- **D-1112** FR-UX-08 AC-3 token contrast: The token part already holds; the contrast is computed in the L5 test after the ring checks.
- **D-1113** FR-SYN-02 AC-8 kill harness: At L4, re-running the test binary on a minimal vault (as `tegg-vault/tests/ac_crash.rs`), alternating `[kniha]` and `[tag, kniha]`; temp files are recognised by their `.tegg-tmp` suffix; no L6 harness mode.
- **D-1114** An update with unchanged sets: Writes nothing, even when a `hidden-*` key is missing in the entry (FR-SYN-06 AC-40); AC-20's update of `Bez druhů` is tested with a real change.
- **D-1115** Name rules in detail: `NameTaken.existing` is `Default` for Default; U+0085 is a control character; length counts Unicode scalar values (100 × `ř` allowed, 101 refused).
- **D-1116** Unreadable files: An unreadable existing file has `version: Some`; a save with no base onto it may answer `Preset(Unreadable)` or `Conflict`.
- **D-1117** List row text: The centre row reads `<title> · <n> connections` (no phrase); a row's own text excludes its children; the row description keeps its final period.
- **D-1118** Hover tests and the clock: FR-LNK-12 AC-13's delay change goes `Go to Settings: Previews` → Home on the slider → ⌘[ and is checked by the ring animation's duration; the hover controller's timers run on the page clock (`page.clock.install`).
- **D-1119** L6 scope: The synced atomic replace uses the existing helper's `rename` from a temp file; FR-GRP-02 AC-19's L6 test covers `invalid-yaml` only.

### 16.10 Build decisions (D-1120…D-1127, BRD v1.121)

Owner, 2026-10-30, as proposed:

- **D-1120** Unreadable line of an unclosed flow collection: When the YAML error falls inside a `[` or `{` still open, `Unreadable.line` is the line where the outermost one opened (`invalid-yaml.yml` → line 5); otherwise the parser's 1-based line.
- **D-1121** Empty presets files: An empty file, a comments-only file, or `presets:` with no value (null) read as `ok` with no presets, not as unreadable.
- **D-1122** Files that can't be patched by lines: A readable file whose presets can't be located line by line (a non-empty flow `presets: [...]`, a `- {name: x}` item, a quoted key the scanner can't find, items that don't line up with the parsed YAML) lists its presets but every write is refused with `Unreadable`, so the file is never rewritten.
- **D-1123** Name check order: `NameControl` on the raw input (any Cc character, so a leading or trailing tab is refused), then trimming of Unicode White_Space (not U+FEFF), NFC, `NameEmpty`, `NameTooLong` (> 100 scalar values), `NameTaken`; matching compares `nfc(trim(s))` lower-cased.
- **D-1124** Indentation of new items and the version line: A saved item copies the last existing item's dash and key indentation (2 / 4 spaces when there is none); a missing `version: 1` goes after the leading run of comment lines and is added only by an operation that changes the file.
- **D-1125** A rename that meets an external change: The rename field closes and the alert shows (FR-SYN-03 AC-22); the Save dialog still stays open with the typed name. Amends contract §16.2.
- **D-1126** G3 red-test corrections: `graph-helpers.ts` `menuRadio` matches the name up to a space or the end (`(?=\s|$)`, as JavaScript's `\b` fails after `ů`, `í`); FR-UX-03 AC-27's last step uses a fresh page; FR-UX-03 AC-23 and AC-25 wait for the graph to be ready before reading the route marks. Applied with the `AC-Test-Change` trailer.
- **D-1127** When `route-ready:graph/<path>` is marked: In the same commit that first shows the result (a layout effect), not after the next frame; `graph-ready` keeps its frame wait. Amends contract §3.

- **D-1128** AR-03 list in the presets test: the forbidden strings are built from parts, so the repository's AR-03
  scan of test files doesn't flag the test itself.

- **D-1129** Comments, safe writes and unpatchable files in `graph.yml`: Comment and blank lines never end a preset or a value range, at any column: a preset runs from its `- ` line to its last content line (comments inside it go with it on delete, comments after it stay); a block value runs over its deeper lines and compact `- ` lines, and comments between them are replaced on update. Before every write the new text is parsed back and must give exactly the expected presets and other keys, else the write is refused with `Unreadable`. A leading BOM stays first; `version: 1` goes after leading comments, `%` directives and the first `---`. A file with several YAML documents or a flow item (`- {…}`) lists its presets but is never written; an item that defines an anchor used elsewhere can't be deleted or updated (D-1122).

### 16.11 Build notes (no owner decision)

- **Merged after G2 (ff1e8f7).** The right panel's graph (`GraphPanel.tsx`) mounts the shared `GraphCanvas` without G3's
  keyboard props, so the panel has no tab stop, focus ring, hover ring, keyboard map or preset control yet; the G3
  canvas props are optional for that reason. Hooking G3 up in the panel (the "Seams: what G3 leaves for G2" table of
  graph.md part two: `PresetControl view="panel"`, `graph.panel.view` / `.preset`, the List switch, the keys, the hover
  popover) is a follow-up slice.
- No presets cache in the core: every call reads `.tegg/graph.yml`, so `vault:changed` needs no invalidation. `scalar`
  and `top` moved to `crates/tegg-core/src/yaml_text.rs` (shared with `settings5b.rs`).
- `IpcError` gains a flattened `presets` extra (`#[ts(skip)]`): `Conflict` carries `disk: GraphPresetsDto`, `NameTaken`
  carries `existing`. The generated TS type still names `disk?: TypeDto`; the UI casts it (follow-up: generate it).
- WebKit moves the focus to `<body>` when Tab leaves a focused SVG `<g>`, so `GraphCanvas` handles Tab and ⇧Tab itself
  (next or previous tab stop outside the canvas).
- In List view the tree comes before the filter column in the DOM (CSS `order` keeps the column on the left), so Tab
  from the `View` switch reaches the tree first; Graph view keeps G1's order.
- A pointer press hides the node focus ring (`data-pointer` on the SVG) until the next key (FR-UX-08 AC-3).
- List rows' descriptions drop the position (D-1106); `· modified` shows once, in the button, and the row under it holds
  `Update` / `Revert`; panning a focused node into view is instant in every motion setting; the hover ring stays full
  while its preview is shown.

## 17. G3 in the panel

Interfaces of the follow-up slice "G3 in the panel" for the test author (D-61) and the build. ACs:
`docs/acceptance/graph-panel-g3.md` (R125…R128; FR-GRP-01 AC-45, FR-GRP-02 AC-26…AC-34, FR-GRP-06 AC-10, FR-LNK-12
AC-14…AC-18, FR-UX-03 AC-31…AC-38, FR-UX-08 AC-10…AC-15, FR-SYN-03 AC-25, FR-SYN-06 AC-41, FR-UX-05 AC-18,
NFR-OTH-02 AC-15). AP-960…AP-974 were accepted as proposed: D-1130…D-1144 (BRD v1.129). It hooks up §16's pieces in §15's panel ("Merged after G2", §16.11). **No IPC command, no event, no
Rust change**: the panel uses `graph_neighbourhood` (§15.1, unchanged), `graph_presets_get` / `graph_presets_apply`
(§16.2) and `ui_state_set`. The only vault file it can write is `.tegg/graph.yml`, through `PresetControl`.

### 17.1 Modules touched (`app/ui/src/graph/`, `app/ui/src/App.tsx`, `shell/`)

| Module | Change |
| --- | --- |
| `GraphPanel.tsx` | Holds `presets: GraphPresetsDto \| null` (read on mount, again each time the popover opens, and on `vault:changed` naming `.tegg/graph.yml`); passes `<PresetControl view="panel" …>` into `GraphFilters`' popover slot after `Depth` (§15.2); renders the `View` switch (R125) and, for `view === 'list'`, `GraphList` in the canvas's box; owns `focusKey`, the hover controller (§17.4), the ring, the key handler (`keyboard.ts`), `describe` / `help` (R121) and passes them to `GraphCanvas` as `GraphPage` does; the footer per mode; the panel's commands and status (§17.5). Its outside-click and Esc handlers of the popover ignore events inside `[data-preset-layer]` (R125, FR-GRP-02 AC-33). |
| `GraphCanvas.tsx` | No new prop. The panel now passes `onKey`, `focusKey`, `onFocusKey`, `describe`, `help`, `ring`, `onNodePointer`, `onPan`; the "no tab stop without `onKey`" branch stays for other callers. |
| `GraphList.tsx` | Gains `variant?: 'full' \| 'panel'` (default `'full'`): the panel's row layout (AP-967: 12 px indent per level, title cut with `…`, phrase and count wrapped) and its own scroll container; rows carry `data-graph-row="<node key>"` (the popover's anchor). Inputs unchanged. |
| `PresetControl.tsx` | No API change. `view="panel"` renders the label and the button on one row (board `GraphPanel` B); every layer it opens carries `data-preset-layer`. |
| `hover.ts` | `graphHover(host, opts?: { grace: 'column' \| 'popover' })`, default `'column'` (§16.3, AP-941). `'popover'` (the panel): the hover preview hides 300 ms after the pointer has left both the node it shows and the popover (`area('popover', inside)`); the empty canvas counts as outside (D-917, D-923). The cancel rules of D-942 are the same. |
| `panelModel.ts` | `footerText(count, mode: 'click' \| 'hover' \| 'off' = 'click')` (R128; the default keeps G2's L1 test as it is). |
| `GraphFilters.tsx` | No change (the popover slot exists, §15.2). |
| `App.tsx`, `shell/commands.ts` | Commands routing (§17.5). `GraphPanelProps` gains `onViews` (as `GraphPage`, §16.4: a Tegg rename or delete changes `preset` in both views in one `ui_state_set`) and `onFocusTab(): void` (AP-960: the second Esc focuses the `Context panel`'s `tab` `Graph`). |

```ts
// GraphPanel.tsx (additions to §15.2's props)
export type GraphPanelProps = {
  // … §15.2 …
  onViews(f: (g: { full?: GraphViewStateDto; panel?: GraphViewStateDto }) =>
                 { full?: GraphViewStateDto; panel?: GraphViewStateDto }): void;
  onFocusTab(): void;
};
export type GraphPanelCommands = {
  depth(d: 1 | 2 | 3): void;            // G2, unchanged
  openFull(): void;                     // G2, unchanged (R116 rule 3)
  command(id: GraphCommandId): void;    // R127: 'preset.*', 'view.list', 'view.graph' (and 'depth1'…'depth3')
  status(): GraphStatus;                // { view, stored, modified, file } of graph.panel and the panel's presets
  state(): 'graph' | 'noLinks' | 'allHidden' | 'loading' | 'tooMany' | 'noFile' | 'deleted' | null;  // AP-972
};
```

### 17.2 Machine-local state (§15.3, §16.4)

- `graph.panel` gains §16.4's `view` and `preset`; the type `GraphViewStateDto` is unchanged. Written only by the panel
  (and by a Tegg rename or delete of a preset, in both views, §16.4), once per committed change: applying a preset or
  Default (filters and `preset` together), `Revert`, a successful `save`, the `View` switch, plus G2's changes.
- Missing or invalid `view` / `preset` read as Graph / Default and are left as they are (§16.4).
- The hand-over (§15.5) is unchanged: `GraphHandover = { depth, select }`; the panel's `preset` and `view` are never
  copied to the full view, and the hand-over writes nothing (D-905, D-1037; FR-GRP-01 AC-45). `select` is the selected
  node, or the previewed node for `In full graph` from a hover or ⌥Space preview (AP-973).

### 17.3 Presets in the panel (§16.1–§16.3)

- The panel's `PresetControl` gets `state={presets}`, `onState={setPresets}`, `graph={state}`, `onApply={onState}`,
  `onRenamed` (both views through `onViews`, as `GraphPage.onRenamed`).
- Every write passes the version of the panel's last read as base (§16.1). Because Tegg's own writes produce no
  `vault:changed` (§15.11), the panel re-reads `graph_presets_get` when it mounts and each time the popover opens, so a
  write made in the full view before is never the panel's stale base (FR-SYN-03 AC-25's last case; a stale base would
  only give a false `Conflict`, never an overwrite, since the core checks it).
- `isModified(graph.panel, current)` per view (AP-929, AP-931): an `Update` in either view writes the file and leaves
  the other view's filters as they are.

### 17.4 Keyboard, focus and hover in the panel (§16.5)

- Keys: one `keydown` handler for the canvas (`GraphCanvas onKey`) and one for the tree (`GraphList onKey`), mapped by
  `graphKeyAction(event, mode, 'node' | 'row')` (§16.3); R126's panel differences: `'centre'` does nothing (AP-962);
  `'zoomIn'` / `'zoomOut'` multiply the view's zoom by `ZOOM_STEP` within `ZOOM_MIN`…`ZOOM_MAX`, `'fit'` sets
  `panelFit(…)` with the centre pinned (AP-963); `'open'` on the centre does nothing (D-1042); `'escape'`: closes the
  preview if one is shown (or hides a hover preview), else calls `onFocusTab()` (AP-960).
- ⏎ in click mode and ⌥Space call `preview.show(target, { el }, 'key', { placement: 'popover' }, lines, inFullGraph)`;
  slice P moves the focus into the popover (D-924, AP-961) and its Esc returns it to the anchor (the node's `<g>` or the
  row).
- Arrows: `nearestInDirection(positions, focusKey, dir, sortKeys)` on the panel's layout positions; the panel pans the
  newly focused node into view with a 24 px margin (as `GraphPage.panInto`).
- Hover: `graphHover(host, { grace: 'popover' })`; `ring` only on canvas nodes; nothing starts while the filters
  popover or a `[data-preset-layer]` is open (AP-970); a mode change cancels it (FR-LNK-12 AC-18).
- Clicks per mode (R126): click mode → select and preview (G2); hover and Off → `onOpen(node)` unless the node is the
  centre (D-1042).
- The `View` switch closes a shown node preview (`close('outside')`) and clears the selection (AP-969).

### 17.5 Commands routing (R127; §15.6, §16.3)

```ts
// App.tsx (sketch)
graphCommand: (id) => {
  if (route?.id === 'graph/<path>') graphCommand.current?.(id);           // the full view, unchanged
  else if (panelShowsGraph.current && id !== 'recenter') panelGraph.current?.command(id);
},
graphStatus: () => {
  if (route?.id === 'graph/<path>') return /* §16.3, with graph.full.view */;
  if (panelShowsGraph.current && panelGraph.current) {
    const st = panelGraph.current.status();
    const v = uiRef.current?.vaults?.[vaultKey]?.graph?.panel?.view;      // the stored view leads the palette's list
    return { ...st, view: v === 'list' ? 'list' : 'graph' };
  }
  return null;
},
```

- `shell/commands.ts` keeps the listing rule `r?.id === 'graph/<path>' || panelGraph` (already merged); the `disabled()`
  reasons read `graphStatus()` and, for the panel, `panelGraph.current.state()`: `noFile` / `deleted` (and a pending
  day) → `cmd.needsObject` for the preset and view commands; `noLinks` → `graph.noLinks` for the preset commands
  (AP-972). The memo of `commands(ctx)` also depends on `graph.panel.view`.
- `graph.preset.*` from the palette (after the palette gave the focus back, D-139): open the popover, then the layer
  (`PresetActions` of the panel's control); a popover opened this way closes with that layer and the focus returns to
  the element focused before the palette (AP-968 c).
- No new command id, no shortcut (R4 unchanged except the "while the right panel shows the Graph tab" note on R123's
  rows).

### 17.6 Strings

R128: `graph.panel.footerHover`, `graph.panel.footerOff` (plurals, D-133), only if AP-964 is accepted as proposed;
everything else reuses R112, R117, R124.

### 17.7 Fake core and test hooks

- No new fake-core handle: `graphCalls()`, `presetCalls()`, `presetsFail(kind)`, `setFile(…, { silent: true })`
  (D-1110), `writes()`, `writesTo()`, `uiState()` as §15.8, §16.6.
- `app/webkit/graph-panel-helpers.ts` gains, without changing existing exports: `StartPanel.presets?: string | null`
  (text of `.tegg/graph.yml`, via `presetsVault`), `StartPanel.hoverDelay?: number`, `GraphState` with `view` and
  `preset`; panel-scoped locators `pViewGroup`, `pViewBtn(page, 'Graph' | 'List')`, `pListTree`, `pTreeRows`,
  `pRows(page)` (as `rows`, inside the tab panel), `pTabStops(page)`, `pFocused(page)`, `pHoverRing(page)`,
  `pFooterText(page)` (matching every R128 / R117 footer). G3's `presetBtn`, `presetMenu`, `menuRadio`, `saveDialog`,
  `deleteConfirm`, `presetState`, `choosePreset`, `saveAs` are page-scoped already and are reused.
- L6: the ms3-shell §13.6 helper process replaces `.tegg/graph.yml` before a panel `Save` (FR-SYN-03 AC-25); the
  relaunch reads the seeded `ui-state.json` with `graph.panel.view` and `.preset`.

### 17.8 Test layout

| Layer | Files |
| --- | --- |
| L1 | `app/test/graph_panel_g3.ac.test.ts` (`footerText` per mode, R128 keys and plurals, R127 listing with `panel: { open: true, tab: 'graph' }`, the AP-972 reasons) |
| L5 | `app/webkit/graph_panel_presets.ac.test.ts` (FR-GRP-02 AC-26…AC-33, FR-SYN-03 AC-25, FR-GRP-01 AC-45), `graph_panel_keyboard.ac.test.ts` (FR-UX-03 AC-31…AC-38), `graph_panel_list.ac.test.ts` (FR-UX-08 AC-10…AC-13, FR-GRP-06 AC-10), `graph_panel_hover.ac.test.ts` (FR-LNK-12 AC-14…AC-18, FR-UX-08 AC-14), `graph_panel_themes_g3.ac.test.ts` (FR-UX-05 AC-18, NFR-OTH-02 AC-15) |
| L6 | `app/e2e/graph_panel_g3.ac.test.ts` (graph-panel-g3.md "Real-app tests") |

### 17.9 Contract choices (no owner decision needed)

1. The panel mounts G3's modules (`PresetControl`, `GraphList`, `keyboard.ts`, `hover.ts`, `graphModel`'s descriptions)
   instead of copies, so panel and full view can't drift; differences are options (`grace`, `variant`) or the panel's
   own key handler.
2. The panel keeps its own `GraphPresetsDto` and re-reads it on mount and popover open rather than sharing a store with
   the full view: the two are never shown together (D-988), and the core's base check stays the only guard.
3. Commands keep their ids; `App.tsx` routes them to whichever graph is shown (R127).

### 17.10 Red-test decisions (D-1145…D-1153, BRD v1.130; red tests 1d3bae0)

Owner, 2026-10-30, as proposed:

- **D-1145** `GraphStatus` gains an optional `state` (the panel's `noFile` / `deleted` / `pending` / `noLinks` / `ready`), filled by `App.graphStatus` from the panel graph, so R123's commands give the D-1142 reasons.
- **D-1146** FR-UX-03 AC-38 starts with `graph.panel = { depth: 2, hiddenTypes: ['tag'] }` in `ui-state.json`; the `.tegg/graph.yml` it writes must equal `tests/fixtures/graph-presets/expected/created.yml` byte for byte.
- **D-1147** `aria-disabled` menu items stay focusable (WAI-ARIA): in the preset menu `Rename…` is ↓3 and `Delete…` ↓4; `Graph` and `List` are separate tab stops.
- **D-1148** The focus ring's contrast is computed inside the L5 test; no L1 test (it would pass before the build).
- **D-1149** Each such test first requires a feature only this slice adds, as D-1111.
- **D-1150** Unreachable from the panel (disabled while the filters match); the tours test a rename to the same name instead, and the L4 tests keep covering D-1114.
- **D-1151** The L6 test asserts the safe outcome (no lost external change) whether the watcher reloads before `Save` or a Conflict appears; the strict Conflict check stays in L5.
- **D-1152** By the ring element's bounding box without stroke: 10 px wider than a circle node, 8 px wider than a tag pill.
- **D-1153** The pressed button's background is `--bg`; the `View` group's background is `--hover`.

### 17.11 Build decisions (D-1154…D-1160, BRD v1.131; build 879c9d8)

Owner, 2026-10-30, as proposed:

- **D-1154** The title bar's current-page tab always shows the open title, so the L5 check "no tab named Rozpočet" after ⌘⇧⏎ becomes "one title-bar tab" (`[role="tab"][data-command="tab.current"]`), as G3's own check; the panel's own tabs don't count (AC-test change).
- **D-1155** ⌘⏎ / ⌘⇧⏎ from the graph focuses the page heading `h1` (`tabindex="-1"`, D-130); a click open keeps the caret in the body (D-247, D-255).
- **D-1156** Not a tab stop, as in G2: Tab from `List` lands on the tree's first row (AC-38); the button stays reachable by ⌘⇧G and the palette.
- **D-1157** The preset error alert is a preset layer (`data-preset-layer`): Esc closes it first, one layer at a time, in the panel and the full view.
- **D-1158** The node keeps its focus ring (`data-focus-held`) until the focus comes back to the graph or moves elsewhere (FR-UX-08 AC-14 with D-1131).
- **D-1159** The canvas is the window's last tab stop: Tab wraps to the window's first tab stop and ⇧Tab from there returns to the canvas.
- **D-1160** Dropped: R4 has no R123 rows; contract §17.5 already states that R123's commands act on the panel while it shows the Graph tab.

### 17.12 QA decisions (D-1161…D-1163, BRD v1.132)

Owner, 2026-10-30, from the QA review of G3 in the panel:

- **D-1161** `nfr_oth_02_ac15_panel_g3_strings_in_the_catalog` runs `Object preview: Hover to preview` and `Object preview: Off` without `.catch`, so a failed mode switch fails the test, and finds the footer by each mode's own pseudo-locale text (`graph.panel.footerHover`, `graph.panel.footerOff`), not by any `⟦…objects…⟧` text.
- **D-1162** `tabNeighbour` on the panel's canvas skips a button without an explicit `tabindex`, as WebKit's own Tab: ⇧Tab from Plán focuses `List`, the last `View` button, and `Open full view` stays out of the tab order (D-1156). The full view's canvas keeps its toolbar buttons as neighbours (FR-UX-03 AC-22).
- **D-1163** The catalog key `graph.a11y.name` `{title}, {type}` names a canvas node (`[data-graph-node]`) and a List `treeitem`. `data-user-content` sits only on the row title and the node label `<text>`, so the pseudo-locale check (NFR-OTH-02 AC-15) covers the rows' and nodes' catalog texts and `aria-description`.

## 18. v0.94: one edge style, wheel and pinch, clicks inside the preview

The graph side of the v0.94 feedback (graph.md part three; D-1164…D-1171, D-1177…D-1180, D-1189). The full view and
the panel alike; nothing here writes (previews.md FR-SYN-06 AC-42).

### 18.1 One edge style (R108; D-1167, D-1177, D-1178)

- Every `[data-graph-edge]` is one 1.5 px solid line in `--muted` (`stroke-width: 1.5`, no `stroke-dasharray`, no
  marker), whatever its kinds; still one line per pair (D-902). The `--edge` token is gone.
- The edges of the selected, hovered or focused node are `--hl` at 1.5 px and the others go to 0.35 opacity, as before
  (D-1178).
- `GraphEdge.style` (§1) and the DOM's `data-style` stay as data: the strongest visible kind, which orders the kinds in
  the connection phrases (D-982). Nothing draws from them (D-1177). `data-kinds` lists the visible kinds.
- `GraphFilters.tsx`: `Connections` holds the four checkboxes with their labels and no line sample.

### 18.2 Wheel and pinch (`graph/canvasInput.ts`; D-1169, D-1179, D-1180)

One module installs the window listeners for both views (`installCanvasInput({ box, setView, onInput })`):

| Input over the canvas `svg` | Effect |
| --- | --- |
| `wheel` without ⌘ / ⌃ | pans by (−deltaX, −deltaY) screen pixels at any zoom, no limit (line and page deltas converted to pixels) |
| `wheel` with `metaKey` or `ctrlKey` | zoom × 1.25^(−deltaY ⁄ 120) around the pointer (a 120 px notch is one × 1.25 step) |
| `gesturestart` / `gesturechange` / `gestureend` (WebKit pinch) | zoom = the zoom at `gesturestart` × the event's `scale`, around its `clientX` / `clientY` |

- Zoom stays within `ZOOM_MIN`…`ZOOM_MAX` (25–400 %, D-985); "around the pointer" keeps the drawing's point under the
  pointer in place (`zoomAround`). `Zoom in`, `Zoom out` and `+` / `−` zoom × 1.25 around the canvas's centre
  (`zoomCentre`); `Fit to screen` / `0` as before.
- Every such event is `preventDefault`ed: the page, the tab panel and the note behind don't scroll, and WebKit doesn't
  zoom the page. A horizontal wheel never navigates (D-1168, ms3-shell §12.2).
- Any wheel or pinch whose target is inside the canvas's box calls `onInput` (it hides a hover preview, AP-941); in
  List the box holds the tree, which scrolls as a list (no pan, no zoom).
- Panning sends no `graph_neighbourhood` and no `ui_state_set` (the camera isn't stored, D-913).

### 18.3 The preview (v1-previews §3.3, §7; D-1164, D-1165, D-1170, D-1189)

- With nothing stored the graph is in hover mode: the hint `graph.hint.hover`, the ring filling over 1,000 ms.
- A click on the column's or the panel popover's header, strip or body opens the node's object as its `Open` does
  (previews.md R129); `Center graph here`, `In full graph` and `Open` keep their jobs.
- The strip's relation chips are references (`types/cell.tsx` with `refs`): in click mode a click replaces the
  content with `Back to <title>` (D-932, the bug of D-1189 a), in hover mode resting on one does and a click opens it.

## 19. Slice GR-1: the redesign, no List, no kinds

Interfaces of slice GR-1 for the test author (D-61) and the build. ACs: `docs/acceptance/graph.md` part four (R242…R246;
FR-GRP-01 AC-51…AC-56, FR-GRP-02 AC-36…AC-41, FR-GRP-03 AC-10, FR-GRP-05 AC-7…AC-11, FR-GRP-07 AC-5, AC-6, FR-GRP-08
AC-7, FR-LNK-12 AC-22, FR-UX-08 AC-33…AC-35, FR-UX-03 AC-64, FR-SYN-06 AC-62, FR-FMT-07 AC-43, FR-UX-05 AC-33,
NFR-OTH-02 AC-31, and the table "Existing criteria GR-1 retires or changes"). Decisions: D-2830…D-2837, D-2845
(plan `docs/plans/gr-graph-redesign-plan.md`, BRD v1.364) and D-2847…D-2858 (BRD v1.365). Boards `GraphRedesign` /
`GraphRedesignDark` B, C1…C3, D1; `Graph`, `GraphDetails`, `GraphPanel`, `GraphStates` (+ dark). Fixtures
`tests/fixtures/vaults/graph/` (unchanged), `tests/fixtures/graph-presets/` with `expected-gr/`. Slice GR-2 (the Graph
display on type-page views) is `docs/contracts/v1-views.md` part six; it reuses §19.4's modules.

**Status: approved, 2026-12-09.** Contract points CP-1…CP-5 accepted by the owner as recommended, D-2880…D-2884
(§19.12); the AC fixes AF-1…AF-3 are D-2885 (§19.13), applied to `docs/acceptance/graph.md` part four (BRD v1.366).
Where this section and the ACs disagree, the ACs win and this section is corrected first.

GR-1 adds **no IPC command and no event**. It changes one command's request (`graph_neighbourhood`), the presets DTOs and
the machine-local state type. The only vault file it writes is still `.tegg/graph.yml`, on `Save as`, `Update`,
`Rename`, `Delete` (G3); `ui-state.json` as before. No restore point, no migration: nothing is rewritten in bulk, and
opening a vault, reading an old preset or an old `ui-state.json` writes nothing (FR-SYN-06 AC-62).

### 19.1 What this section supersedes

| Place | Now |
| --- | --- |
| §1 `GraphRequest.hidden_kinds`; §1.2 "edges whose kinds are not all hidden"; §1 `GraphResult.edges` "with a visible kind"; `GraphEdge.style` "strongest **visible** kind"; §11 choice 1 "and kinds" | §19.2: no kinds in the request; the walk follows every edge; `style` is the strongest kind of the pair |
| §2 `GraphRequestDto.hiddenKinds`; §15.1's request literal | §19.3 |
| §4 `graphModel.ts` "node sizes per R113 … label rules D-985"; `labelVisible`; §15.2 `PANEL_SCALE`, `GraphCanvas scale` sizes and 96 px labels | §19.4: `graph/marks.ts`, `graph/labels.ts` |
| §4 `layout.ts` force settings; §15.11's `bounds` / `squeeze` as the only panel rule | §19.4.3: ring up to 14 drawn nodes, longer links and stronger repulsion above, collide 2 px; `bounds` kept for the panel's force-placed nodes |
| §4 `GraphFilters.tsx` "Connections"; §15.2 popover variant "Types, Connections, …"; §18.1 last bullet | §19.4.5: no Connections fieldset |
| §5, §15.3, §16.4 `GraphViewStateDto.hiddenKinds`, `.view`, `sizeByLinks` "missing → false" | §19.5 |
| §16.1 `GraphPreset.hidden_kinds`, `PresetOp::Save` / `Update` kinds; §16.2 `GraphPresetDto.hiddenKinds`, `PresetOpDto` kinds; R118's `hidden-kinds` write rules | §19.6 |
| §16.3 `GraphList.tsx`, `graphModel.listTree`, `keyboard.ts` target `'row'`, `hover.ts` rows, `GraphPage` `View` switch; §17.1 `GraphList variant`, the panel's `View` switch; §17.5 `'view.list' \| 'view.graph'`, `GraphStatus.view` | §19.4.6: removed |
| §16.3 commands `graph.view.list`, `graph.view.graph`; R123 / R127 rows | §19.8: removed |
| §16.5 "Key handling is on the canvas `svg` and the `tree`"; "The second Esc focuses the page's `h1`" | the canvas only; the `h1` rule unchanged |
| §18.1 "1.5 px solid line in `--muted`", "`--hl` at 1.5 px and the others go to 0.35 opacity" | §19.4.4: 1 px, two tiers, the accent at 1.4 px and 0.85, the rest at element opacity 0.25 (D-2847) |
| §18.2 "in List the box holds the tree, which scrolls as a list" | no List: the box always holds the canvas |

### 19.2 The neighbourhood query (`tegg-index`; D-2845, D-904, AR-03)

```rust
pub struct GraphRequest {
    pub centre: String,
    pub depth: u8,
    pub hidden_types: Vec<String>,
    // `hidden_kinds` is removed (D-2845).
    pub cap: usize,
    pub show_all: bool,
    pub type_order: Vec<String>,                          // D-994, unchanged
    #[cfg(any(test, feature = "test-hooks"))]
    pub pause: Option<PauseHook>,                         // D-996, unchanged
}
// GraphResult, GraphNode, GraphEdge, EdgeWay, NodeId, EdgeKind, GraphError: unchanged types.
impl Index {
    pub fn graph_neighbourhood(&self, req: &GraphRequest, cancel: &CancelFlag) -> Result<GraphResult, GraphError>; // signature unchanged
}
```

- **The walk** (§1.2): breadth-first over **every** edge of §1.1, both directions; a node of a hidden type is not entered;
  tag nodes and Daily Notes other than the centre are entered but not expanded; the centre always. `unfiltered` is the
  walk with no hidden types. `hidden` = `unfiltered − total` counts only what the type filter removed (D-976, D-2837).
- **Edges**: every edge of §1.1 among the kept nodes, one per pair (D-902). `GraphEdge.ways` lists every way; `style` is
  the strongest kind of the pair (Embed > Relation > Link > Tag); both stay data (`data-kinds`, `data-style`, D-1177).
- The cap (§1.3), degree (§1.4), cancellation and determinism (§1.5), order (§1.6), type keys (§1.7) and `depth_totals`
  (D-999) are unchanged. FR-GRP-01 AC-8 holds with the new request: same answer twice and after a rebuild.
- `GraphData::walk(&self, centre, depth, hidden_types: Option<&HashSet<String>>, cancel, req)`: the kinds half of the
  filter goes; `query` drops `kinds`, `visible` and the `style` filter.
- `Core::graph_neighbourhood(window, req)` (D-995) and `Core::graph_degree` unchanged.

### 19.3 IPC

| Command | Change |
| --- | --- |
| `graph_neighbourhood` | `GraphRequestDto` loses `hiddenKinds`. A request that still carries `hiddenKinds` (an old UI build) is accepted and the key ignored (serde ignores unknown fields; no `deny_unknown_fields`). Result unchanged. |
| `graph_presets_get` | `GraphPresetDto` loses `hiddenKinds` (§19.6). |
| `graph_presets_apply` | `PresetOpDto` `save` / `update` lose `hiddenKinds`. A call that still carries it is accepted and the key ignored. Errors unchanged (§16.2). |
| `ui_state_get` / `ui_state_set` | unchanged; `GraphViewStateDto` is a TS type only (the Rust side keeps `vaults` in its flattened map, §5). |

```ts
type GraphRequestDto = { centre: string; depth: 1 | 2 | 3; hiddenTypes: string[]; cap: number; showAll: boolean };
type GraphPresetDto = { name: string; hiddenTypes: string[] };
type PresetOpDto =
  | { op: 'save'; name: string; hiddenTypes: string[] }
  | { op: 'update'; name: string; hiddenTypes: string[] }
  | { op: 'rename'; from: string; to: string }
  | { op: 'delete'; name: string };
// EdgeKindDto stays: GraphEdgeDto.style and ways[].kind use it.
```

Rust: `app/src-tauri/src/shellg1.rs` (`GraphRequestDto` without `hidden_kinds`; `kind_in` removed), `shellg3.rs`
(`GraphPresetDto`, `PresetOpDto`, `op_from`). TS: `app/ui/src/graph/types.ts`. The fake core records the request as the
UI sends it, so FR-GRP-01 AC-55 (1) reads `{ centre, depth, hiddenTypes, cap, showAll }` with no `hiddenKinds` key.

### 19.4 UI modules (`app/ui/src/graph/`)

#### 19.4.1 New pure module `graph/marks.ts` (L1; R242, R244; D-2832, D-2834, D-2847, D-2850, D-2851, D-2853, D-2854)

```ts
export type MarkMode = 'tile' | 'dot';
export type Shape = 'tile' | 'dot' | 'pill';
export const MARK_MODE_LIMIT = 14;                               // D-2832: tiles up to 14 drawn nodes
export const TILE = { centre: 38, small: 28, medium: 32, large: 36, default: 28 } as const;   // px, layout units
export const DOT  = { centre: 16, small: 10, medium: 14, large: 18, default: 10 } as const;
export const PILL_HEIGHT = { full: 26, panel: 22 } as const;     // R113 / R114 heights kept (D-2850)
export const CENTRE_RING = { gap: 3, width: 1.5 } as const;      // CP-2; stroke `--hl` (D-2847)
export const HOVER_RING = { tile: 5, dot: 5, pill: 4, width: 2.5 } as const;  // D-2854, R120
export const EDGE = { width: 1, spoke: 0.5, rest: 0.22, hlWidth: 1.4, hlOpacity: 0.85 } as const; // D-2832, D-2847
export const DIM_OPACITY = 0.25;                                  // D-2847: element opacity
export const MARK_GAP = 2;                                        // D-2853

/** "Drawn nodes" counts every drawn node, the centre and tag pills included (D-2850). */
export function markMode(drawn: number): MarkMode;               // drawn <= 14 ? 'tile' : 'dot'
export function shapeOf(node: GraphNodeDto, mode: MarkMode): Shape;   // tag nodes 'pill' at every count
/** R242: the mark's width and height in layout units; a pill's width from its text (as today's `pillOf`). */
export function markSize(step: SizeStep, mode: MarkMode): number;
export function markBox(n: ModelNode, scale: 'full' | 'panel'): { w: number; h: number };
/** The circumscribed radius + MARK_GAP / 2: the collide radius of §19.4.3. */
export function collideRadius(n: ModelNode, scale: 'full' | 'panel'): number;
/** D-2854: the hover ring's shape and box: a rounded square (tile), a circle (dot), a rounded rectangle (pill). */
export function hoverRing(shape: Shape, box: { w: number; h: number }): { kind: 'rect' | 'circle'; w: number; h: number; rx: number };
/** R244 tiers (D-2857): `spoke` between the centre and a depth-1 node, else `rest`. */
export function edgeTier(e: GraphEdgeDto, depthOf: (id: NodeIdDto) => number): 'spoke' | 'rest';
/** R244: the highlight of node `n` (selected, else hovered or focused, R120): its edges and its neighbours; null = none. */
export function highlightSets(n: NodeKey | null, model: GraphModel): { nodes: Set<NodeKey>; edges: Set<string /* `${a}|${b}` sort keys */> } | null;
```

`graphModel.buildModel(result, { sizeByLinks, scale })` keeps its signature; `ModelNode` gains `shape: Shape` and
`mode: MarkMode`, and `size` comes from `markSize(step, markMode(result.nodes.length))` (no more depth-based sizes, no
panel scale: D-2851). `sizeStep(degree)` (D-975 bands) is unchanged. `labelVisible` is removed.

#### 19.4.2 New pure module `graph/labels.ts` (L1, L2; R243; D-2832, D-2836, D-2848, D-2849)

```ts
export const LABEL = { font: 11.5, weightNear: 500, weightFar: 400, halo: 3.5, gap: 4 } as const;  // px on screen
export const LABEL_CUT = { near: 22, far: 18 } as const;          // depth 0–1, depth ≥ 2 (D-2849)
/** NFC, then grapheme clusters (`Intl.Segmenter(undefined, { granularity: 'grapheme' })`): longer than `max` → its
 *  first `max − 1` clusters and `…`. */
export function cutTitle(title: string, depth: number): string;
export type RankInput = {
  model: GraphModel; centre: NodeKey | null;
  selected: NodeKey | null; hovered: NodeKey | null;            // hovered or keyboard-focused, R120
  order: (a: ModelNode, b: ModelNode) => number;                 // ties: vault-wide degree desc, depth asc, sort key (§1.6)
};
/** R243 ranks (1 = highest) of every object node; tag pills have none (D-2850). Steps: the centre; the selected node,
 *  then its neighbours; the hovered or focused node, then its neighbours; the other depth-1 nodes; the rest. */
export function labelRanks(input: RankInput): Map<NodeKey, number>;
/** R243 rule: walk by rank; a label is shown when its box doesn't intersect a shown one; `always` are shown first
 *  (the centre, D-2836; see CP-4 for the hovered node). Boxes are on-screen rectangles. */
export function labelPlan(items: { key: NodeKey; rank: number; box: Rect }[], always: NodeKey[]): Set<NodeKey>;
```

The canvas measures each label's box with `getBBox()` while every label is laid out (`visibility: hidden` for hidden
ones, R243), converts it to screen space with the current zoom, runs `labelPlan`, and sets `data-label-shown`. The plan
runs again after every zoom step, pan end, hover change, focus change, selection change and redraw (AP-2261); it is
synchronous and runs before the frame is painted (a layout effect), so a hover shows its label in the same frame
(FR-GRP-05 AC-10 (5), ± 1 frame). Bucketed by a 64 px screen grid, so 1,000 labels stay linear in practice.

Font size and the halo stay 11.5 px and 3.5 px **on screen**: `font-size` and `stroke-width` of a label are set to
`11.5 / zoom` and `3.5 / zoom` layout units (the content group is scaled by the zoom), so FR-GRP-05 AC-9 (1) reads
`font-size × zoom = 11.5`. The gap below the mark is `4 / zoom` (4 px on screen; FR-GRP-05 AC-3's rule kept).

#### 19.4.3 `layout.ts` (R245; D-2835, D-2852, D-2853; D-913)

```ts
export type LayoutOpts = {
  distance?: number;   // default 140 (was 110): longer links above 14 drawn nodes (plan §1.1)
  charge?: number;     // default −520 (was −260): stronger repulsion
  bounds?: …;          // G2's panel rule, unchanged, applied to force-placed nodes only
  ringRadius?: (n: number, maxDiameter: number) => number;   // default `ringRadius` below
};
export const RING_MIN = 110;
/** The ring's radius for n depth-1 nodes: max(RING_MIN, (maxDiameter + MARK_GAP) / (2·sin(π / n))) (n ≥ 2); RING_MIN for n = 1. */
export function ringRadius(n: number, maxDiameter: number): number;
export function layout(model: GraphModel, size, previous?, opts?): Map<NodeKey, Point>;  // signature unchanged
```

- **Up to 14 drawn nodes** (`markMode(nodes) === 'tile'`): the centre pinned at the canvas centre; the depth-1 nodes, in
  `positionOrder(result)` (R121: depth, degree desc, sort key), are fixed on a circle of `ringRadius(n, d)` (`d` = the
  largest circumscribed diameter among them, pills included) at angle −90° + k·360°/n, k = 0…n−1, clockwise on screen
  (y down). Depth-2 and depth-3 nodes are free: seeded d3-force with the ring fixed and, after every tick, each free
  node clamped to a distance ≥ R + 24 from the centre (outside the ring, FR-GRP-01 AC-52 (2)). `previous` is ignored for
  ring nodes (a new depth-1 node re-spaces the ring, D-2852); free nodes keep `previous` as before.
- **Above 14**: G1's seeded force layout with the new `distance` / `charge`, the centre pinned, `previous` as D-913.
- **Always**: `forceCollide(collideRadius)` with strength 1 and 3 iterations, then, after the last tick, a deterministic
  separation pass over pairs in sort-key order that pushes free nodes apart along their centre line until every pair of
  circumscribed circles is ≥ `MARK_GAP` apart (fixed nodes never move; at most 50 passes). Circumscribed circles at least
  2 px apart keep the axis-aligned mark boxes at least 2 px apart (FR-GRP-01 AC-54).
- Crossing the 14-node limit in either direction lays out fresh (CP-3).
- Constants are the contract's; no criterion fixes `distance`, `charge`, `RING_MIN` (R245); the build may tune them in
  this section without an owner decision as long as R245's rules hold.

#### 19.4.4 `GraphCanvas.tsx` (R242…R244; DOM in §19.7)

- Draws each node by `shape`: tile `rect` (rx 7, fill `--type-<c>-bg`, stroke `--type-<c>` 1.5) with the type icon
  (`[data-icon]`, 16 px; 20 px in the centre); dot `circle` filled `--type-<c>`, no icon (D-2834); pill as today. The
  shape element carries `[data-node-mark]`; the centre gets `[data-centre-ring]` (CP-2).
- Labels per §19.4.2: `[data-graph-label]` per object node (§19.7, AF-1), `--text` / 500 at depth 0–1, `--muted` / 400
  deeper, halo `stroke: var(--canvas)`, `paint-order: stroke`; in dot mode the hovered or focused node's label holds its
  type icon before the text (D-2832); in tile mode no label holds an icon.
- Edges per R244: `stroke: var(--muted)`, `stroke-width: 1`, `stroke-opacity` by tier; highlighted edges `--hl`, 1.4,
  0.85; `data-dimmed` elements get `opacity: 0.25` (on top of the tier opacity). Without a highlight no element carries
  `data-dimmed` or `data-highlighted`.
- `scale: 'full' | 'panel'` stays for the pill height (26 / 22) and the panel's chrome (no zoom buttons); it no longer
  changes mark sizes, label width or fonts (D-2851). `labelMax`, `fontOf`, `PANEL_LABEL_MAX`, `LABEL_MAX` go.
- The hover ring per `hoverRing(shape, box)`: `rect[data-hover-ring]` for tiles and pills, `circle[data-hover-ring]` for
  dots, `stroke: var(--hl)`, 2.5 px, `pathLength=100`, the existing animation (FR-LNK-12 AC-22).

#### 19.4.5 `GraphFilters.tsx`, `GraphPage.tsx`, `GraphPanel.tsx`, `PresetControl.tsx`, `presets.ts`, `viewState.ts`

| Module | Change |
| --- | --- |
| `GraphFilters.tsx` | No `Connections` fieldset; props `hiddenKinds`, `onKind` removed. Column order: preset slot, `Types`, `Size nodes by links` (FR-GRP-02 AC-36 (1)); popover variant: `Depth`, preset row, `Types`, `Size nodes by links`, `graph.panel.filtersNote` (AC-36 (3)). |
| `GraphPage.tsx` | No `View` switch, no `GraphList`, no `viewMode`; the all-hidden state only for types (`graph.allHidden.types`, `graph.showAllTypes`; FR-GRP-02 AC-37); `sizeByLinks = view.sizeByLinks !== false`; writes through `nextGraphState` (§19.5); hint per mode unchanged; the canvas description `graph.canvas.help` (new text). |
| `GraphPanel.tsx` | The same removals; toolbar: the `Depth and filters` trigger and `Open full view` only (FR-UX-08 AC-33 (1)); ⇧Tab from the canvas's tab stop goes to the trigger (FR-UX-03 AC-64 (3)); footer per mode unchanged. |
| `PresetControl.tsx` | `save` / `update` ops send `hiddenTypes` only. |
| `presets.ts` | `isModified(view, preset)` compares hidden types only (FR-GRP-02 AC-38 (3)); `applyPreset(view, preset)` returns `{ …view without hiddenKinds and view, hiddenTypes, preset }` (Default: `hiddenTypes: []`, no `preset`). |
| `viewState.ts` | `KIND_KEYS`, `kindsOf` removed; `nextGraphState(prev, patch)` added (§19.5). |
| `panelModel.ts` | `PANEL_SCALE` keeps only `pill: 22`, `pillFont: 11`; `panelState` drops nothing (its `allHidden` is the type case); `panelFit` unchanged (12 px margin, ≤ 100 %, ≥ 25 %). |

#### 19.4.6 Removed

`GraphList.tsx`; `graphModel.listTree`, `ListRow`; `keyboard.ts`'s `'row'` target (`graphKeyAction(event, mode)` keeps
one target; a second argument `'node'` is accepted and ignored so existing L1 callers compile); `hover.ts`'s row
handling; the `View` switch in both views; `GraphStatus.view`; the List-only CSS. `nodeDescription(node, result, types,
index)` stays (FR-UX-08 AC-34); its `index: null` form (List rows) is no longer called.

### 19.5 Machine-local state (§5, §15.3, §16.4 amended; D-2832, D-2855)

```ts
type GraphViewStateDto = {
  depth?: 1 | 2 | 3;
  hiddenTypes?: string[];
  sizeByLinks?: boolean;   // missing or not a boolean → true (D-2832); `false` only when the user unticked it
  preset?: string;
};
/** D-2855: the next stored state of one view: `prev` without `view` and `hiddenKinds`, then `patch`. */
export function nextGraphState(prev: Record<string, unknown> | undefined, patch: Partial<GraphViewStateDto>): GraphViewStateDto;
```

- Reading: a stored `view` or `hiddenKinds` under `vaults[<path>].graph.full` or `.panel` is never read into the view
  (FR-GRP-01 AC-55 (3), (4); FR-UX-08 AC-33 (3)). Reading writes nothing (FR-SYN-06 AC-62).
- Writing: every committed change of one view (depth, a type, `All`, `None`, `Show all types`, `Size nodes by links`, a
  preset or Default, `Revert`, a successful `Save`) sends one `ui_state_set` whose entry for **that** view is
  `nextGraphState(stored, patch)`; the other view's entry is passed through unchanged, its `view` / `hiddenKinds` kept
  (FR-UX-08 AC-33 (3)). A Tegg preset rename or delete that touches both views (§16.4) passes both through
  `nextGraphState`.
- Unknown keys other than `view` and `hiddenKinds` are kept (§5's rule).

### 19.6 Presets (`tegg-core::graph_presets`; D-2831, D-2837; R118 amended)

```rust
pub struct GraphPreset {
    pub name: String,
    pub hidden_types: Vec<String>,
    // `hidden_kinds` is removed from the public struct.
}
pub enum PresetOp {
    Save { name: String, hidden_types: Vec<String> },
    Update { name: String, hidden_types: Vec<String> },
    Rename { from: String, to: String },
    Delete { name: String },
}
```

- **Read**: `hidden-kinds` is not interpreted. Its lines are located by the line scanner (as every preset key, D-1129) so
  that writes keep them; its value is not checked (CP-1). Every other R118 read rule stands.
- **Save** writes `  - name: <name>` and `    hidden-types: [<keys>]` (D-1124's indentation), no `hidden-kinds` line
  (`expected-gr/created.yml`, `unknown-keys-after-save.yml`).
- **Update** replaces only the `hidden-types` value range of the item (G3's insertion rule when the key is missing:
  after the item's `name` line); every `hidden-kinds` line, with its comment and style, keeps its bytes; no
  `hidden-kinds` line is added (`expected-gr/valid-after-update-jen-vztahy.yml`, `unknown-keys-after-update.yml`,
  `entries-after-update-bez-druhu.yml`). An update whose hidden types equal the item's (NFC sets) writes nothing
  (D-1114, now types only).
- **Rename** and **Delete** are unchanged; a deleted item's `hidden-kinds` line goes with it.
- **Read-back check** (D-1129): the new text parsed again must give the expected presets (names, hidden types), the
  same other keys, **and** every `hidden-kinds` line of every item that isn't deleted byte-identical to before (FR-FMT-07
  AC-43); otherwise the write is refused with `Unreadable`.
- `kind_order` and the kinds half of `ordered(…)` go; `KINDS` stays only if the fake twin needs it for nothing else
  (the build removes it if unused).

### 19.7 DOM (R242…R246; adds to R109's and R121's attributes)

| Element | Attributes |
| --- | --- |
| `g[data-graph-node]` | as before (`data-path`, `data-type`, `data-depth`, `data-size-step`, `data-node-key`, `data-selected`, `role="img"`, name and description per R121) plus `data-shape="tile\|dot\|pill"`; `data-dimmed="true"` when dimmed (`opacity: 0.25`) |
| `[data-node-mark]` | the shape element inside the node: `rect` (tile, pill) or `circle` (dot), centred on the node's position; its `getBBox()` is the mark size (R242) |
| `[data-icon]` | inside a tile's `g` (one, the type icon); never inside a dot; in dot mode inside the hovered or focused node's `[data-graph-label]` |
| `[data-centre-ring]` | the centre's ring (`rect` around a tile, `circle` around a dot), `fill: none`, `stroke: var(--hl)`, 1.5 px (D-2847, CP-2) |
| `[data-graph-label]` | one per object node: an SVG `g` holding the label's `<text>` (and in dot mode, on hover or focus, the icon) (AF-1); `data-label-shown="true\|false"`, `data-label-rank="<n>"`; the label's `font-size`, `font-weight`, `fill`, `stroke`, `stroke-width`, `paint-order` set on this element and inherited by its `<text>`; `visibility: hidden` when not shown; `data-user-content` stays on the `<text>` (D-1163) |
| `line[data-graph-edge]` | as before (`data-a`, `data-b`, `data-kinds`, `data-style`) plus `data-edge-tier="spoke\|rest"`; `data-highlighted="true"` or `data-dimmed="true"` while a highlight is shown |
| `[data-hover-ring]` | per §19.4.4 |

Removed: `group` `View` and its buttons, `tree` `Local graph as a list` and every `treeitem` / `data-graph-row`, the
`Connections` fieldset and its checkboxes (`data-command="graph.kind.*"`).

### 19.8 Commands and strings (R246; FR-UX-03 AC-64, NFR-OTH-02 AC-31)

- `shell/commands.ts`, `shell/registry.ts`: `graph.view.list` and `graph.view.graph` removed; `graphCommand`'s union
  loses `'view.list' | 'view.graph'`; `GraphStatus` loses `view`; `App.tsx`'s `graphStatus()` no longer reads
  `graph.full.view` / `graph.panel.view`, and the `commands(ctx)` memo drops `graphView` and `panelView`. R123's preset
  commands, `graph.depth1…3`, `graph.recenter`, `graph.open`, `panel.graph` unchanged.
- Catalog (`app/ui/src/i18n/catalog.ts`): R246's removed keys (`graph.connections`, `graph.kind.links`,
  `graph.kind.relations`, `graph.kind.embeds`, `graph.kind.tags`, `graph.allHidden.filters`, `graph.showEverything`,
  `graph.view`, `graph.view.graph`, `graph.view.list`, `graph.list`, `cmd.graph.showList`, `cmd.graph.showGraph`) go;
  R246's three changed texts; no new key. The pseudo-locale check of NFR-OTH-02 AC-31 covers both views.

### 19.9 Fake core and test hooks

- `app/ui/test/fake-graph.ts`: the reference walk of §19.2 (no kinds); the request is recorded as sent.
  `tests/fixtures/vaults/graph-golden/expected.json` loses the kinds scenarios `plan-d-relations-off-d2`,
  `plan-e-tags-kind-off-d1`, `plan-f-links-off-d1`, `plan-every-kind-off-d1` and its scenarios' `hiddenKinds`
  (`Fixture-Change:`); the type scenarios a, b, c, g, h stay (FR-GRP-01 AC-8, AC-55 (2)).
- `app/ui/test/fake-presets.ts`: `presetsRead` / `presetsPatch` follow §19.6 (no kinds in ops; kinds lines kept; the
  read-back check); checked against Rust on every `expected/` file still valid after GR and every `expected-gr/` file.
- No new fake-core handle: `graphCalls()`, `presetCalls()`, `uiState()`, `writes()`, `writesTo()`, `setFile(…, { silent:
  true })` cover GR-1. L5 start options may seed `vaults[…].graph.full` / `.panel` with `view` and `hiddenKinds`.
- L1 layout tests call `layout(buildModel(result, …), size)` with the real d3-force on results from the golden file.
- L6 (`TEGG_TEST=1`): the seeded `ui-state.json` of FR-SYN-06 AC-62 and FR-UX-08 AC-33 (3); `unknown-keys.yml` as
  `.tegg/graph.yml`; bytes, mtime and inode by `app/e2e/helpers/external.ts`; keys only to Tegg (D-799).
- Runtime notes Dvě otázky and Krátké eseje are written into the temporary copy by the tests that name them (graph.md
  part four "Fixtures"); a helper `writeCutNotes(dir)` in `app/webkit/graph-helpers.ts` and `app/test/graph-data.ts`.

### 19.10 Test layout (one file per layer; part four's proposal)

| Criterion | L1 / L2 | L4 | L5 | L6 |
| --- | --- | --- | --- | --- |
| FR-GRP-05 AC-7, AC-8 | `app/test/graph_gr_model.ac.test.ts` (`markMode`, `shapeOf`, `markSize`) | | `app/webkit/graph_gr.ac.test.ts` | |
| FR-GRP-05 AC-9 | `graph_gr_model` (`cutTitle`, NFD) | | `graph_gr` | |
| FR-GRP-05 AC-10 | `graph_gr_model` (`labelRanks`, `labelPlan`; L2 fast-check invariants 1…3) | | `graph_gr` | |
| FR-GRP-05 AC-11 | manual (`qa/manual/`) | | | |
| FR-GRP-07 AC-5 | | `crates/tegg-index/tests/ac_graph_gr.rs` (degrees) | `graph_gr`, `app/webkit/graph_panel_gr.ac.test.ts` | |
| FR-GRP-07 AC-6 | | | `graph_gr`, `graph_panel_gr` | `app/e2e/graph_gr.ac.test.ts` |
| FR-GRP-08 AC-7 | | | `graph_gr`, `graph_panel_gr` | |
| FR-GRP-01 AC-51 | `graph_gr_model` (`edgeTier`) | | `graph_gr`, `graph_panel_gr` | |
| FR-GRP-01 AC-52, AC-54 | `graph_gr_model` (real d3-force: ring angles and radii, ≥ 2 px, determinism) | | `graph_gr` (AC-54 also `graph_panel_gr`) | |
| FR-GRP-01 AC-53 | | | `graph_gr` | |
| FR-GRP-01 AC-55 | | `ac_graph_gr` (no kinds; golden results; rebuild) | `graph_gr`, `graph_panel_gr` | |
| FR-GRP-01 AC-56 | | | `graph_panel_gr` | |
| FR-GRP-03 AC-10 | `graph_gr_model` (`highlightSets`) | | `graph_gr`, `graph_panel_gr` | |
| FR-GRP-02 AC-36, AC-37, AC-41 | | | `graph_gr`, `graph_panel_gr` | |
| FR-GRP-02 AC-38 | `graph_gr_model` (`isModified`, `applyPreset`) | | `graph_gr`, `graph_panel_gr` | |
| FR-GRP-02 AC-39, AC-40 | | `crates/tegg-core/tests/ac_graph_presets_gr.rs` (every `expected-gr/` file) | `graph_gr`, `graph_panel_gr` | AC-40 (1): `graph_gr` |
| FR-FMT-07 AC-43 | L2: `ac_graph_presets_gr.rs` (proptest) and a fast-check twin in `graph_gr_model` (the TS patcher) | `ac_graph_presets_gr` | | |
| FR-LNK-12 AC-22 | | | `graph_gr`, `graph_panel_gr` | |
| FR-UX-08 AC-33 | | | `graph_gr`, `graph_panel_gr` | `graph_gr` (relaunch) |
| FR-UX-08 AC-34 | | | `graph_gr`, `graph_panel_gr` | |
| FR-UX-08 AC-35 | manual | | | |
| FR-UX-03 AC-64 | `app/test/graph_gr_catalog.ac.test.ts` (registry) | | `graph_gr`, `graph_panel_gr` | |
| FR-SYN-06 AC-62 | | | `graph_gr` (write counts) | `graph_gr` |
| FR-UX-05 AC-33 | `graph_gr_catalog` (token contrast of the 9 dot colours) | | `graph_gr`, `graph_panel_gr` | |
| NFR-OTH-02 AC-31 | `graph_gr_catalog` | | `graph_gr`, `graph_panel_gr` (pseudo-locale) | |

Helpers: `app/webkit/graph-helpers.ts` and `graph-panel-helpers.ts` gain, without changing existing exports used by
kept tests: `markBox(page, title)`, `labelOf(page, title)` (`[data-graph-label]` with shown and rank), `edgeTier(page,
a, b)`, `ringCentre(page)`; the List locators (`viewGroup`, `viewBtn`, `listTree`, `treeRows`, `rows`, `pViewGroup`,
`pViewBtn`, `pListTree`, `pTreeRows`, `pRows`) are removed in the build commit with the tests that used them. No new
`qa.config.json` step (the files fall under the existing app, webkit, e2e and cargo steps).

### 19.11 Existing tests GR-1 changes or deletes

Each change is made in the build commit(s) of GR-1 with the trailer (D-2858, AP-2271):

`AC-Test-Change: slice GR-1 removes the List view and connection kinds and redraws the graph (D-2831…D-2837, D-2845); approved-by: owner`

Fixture changes use `Fixture-Change: slice GR-1 supersedes the kinds expectations (D-2831, D-2845)`. The test author
confirms the list with `./verify coverage` before the build. Per graph.md part four's table, by file:

| File | Delete (retired criteria) | Change |
| --- | --- | --- |
| `app/webkit/graph_list.ac.test.ts` | the whole file (FR-UX-03 AC-30, FR-UX-08 AC-5…AC-8; every test in it is retired) | — |
| `app/webkit/graph_panel_list.ac.test.ts` | every test but `fr_ux_08_ac13_panel_node_descriptions` (FR-UX-08 AC-10…AC-12, FR-GRP-06 AC-10) | `fr_ux_08_ac13_panel_node_descriptions` (R246's canvas description) |
| `app/webkit/graph.ac.test.ts` | `fr_grp_01_ac18_*`, `fr_grp_02_ac3_*`, `fr_grp_07_ac1_*` | FR-GRP-01 AC-3, AC-15…AC-17, AC-19, AC-20; FR-GRP-02 AC-4…AC-6; FR-GRP-03 AC-1, AC-4; FR-GRP-05 AC-1, AC-3; FR-GRP-07 AC-2, AC-3; FR-GRP-08 AC-1, AC-2; FR-SYN-06 AC-38; FR-UX-03 AC-20; NFR-OTH-02 AC-12 |
| `app/webkit/graph_panel.ac.test.ts` | — | FR-GRP-01 AC-28, AC-32, AC-37, AC-43; FR-GRP-02 AC-7, AC-8, AC-10; FR-GRP-03 AC-6; FR-GRP-07 AC-4; FR-SYN-06 AC-39; FR-UX-03 AC-21; NFR-OTH-02 AC-13 |
| `app/webkit/graph_presets.ac.test.ts` | — | FR-GRP-02 AC-12…AC-14, AC-16…AC-18, AC-20, AC-21; FR-SYN-06 AC-40; FR-FMT-07 AC-27; FR-UX-03 AC-28 |
| `app/webkit/graph_panel_presets.ac.test.ts` | — | FR-GRP-01 AC-45; FR-GRP-02 AC-26…AC-30, AC-32; FR-SYN-06 AC-41 |
| `app/webkit/graph_keyboard.ac.test.ts`, `graph_panel_keyboard.ac.test.ts` | — | FR-UX-08 AC-2; FR-UX-03 AC-31, AC-35…AC-38 (List and `View` steps go) |
| `app/webkit/graph_hover.ac.test.ts`, `graph_panel_hover.ac.test.ts` | — | FR-LNK-12 AC-9, AC-14, AC-15, AC-17 |
| `app/webkit/graph_v094.ac.test.ts` | `fr_grp_02_ac35_*` | FR-GRP-01 AC-46, AC-47, AC-49; FR-LNK-12 AC-21 |
| `app/webkit/graph_live.ac.test.ts` | — | FR-GRP-01 AC-20 |
| `app/webkit/graph_themes.ac.test.ts`, `graph_panel_themes.ac.test.ts`, `graph_themes_g3.ac.test.ts`, `graph_panel_themes_g3.ac.test.ts` | — | FR-UX-05 AC-15…AC-18; NFR-OTH-02 AC-14, AC-15 |
| `app/test/graph_model.ac.test.ts` | `fr_grp_01_ac18_*`, `fr_grp_07_ac1_*` | FR-GRP-01 AC-15; FR-GRP-07 AC-2 (sizes now from `marks.ts`) |
| `app/test/graph_layout.ac.test.ts` | — | FR-GRP-01 AC-19 (above 14 nodes), AC-20 (ring) |
| `app/test/graph_panel_model.ac.test.ts` | — | FR-GRP-01 AC-28, AC-32, AC-37, AC-43; FR-GRP-02 AC-8 (`PANEL_SCALE` sizes go) |
| `app/test/graph_a11y.ac.test.ts` | `fr_ux_08_ac6_*` (`listTree`) | — |
| `app/test/graph_catalog.ac.test.ts`, `graph_panel_catalog.ac.test.ts`, `graph_catalog_g3.ac.test.ts`, `graph_panel_g3.ac.test.ts` | `fr_ux_08_ac10_*`, `fr_ux_08_ac11_*` (in `graph_panel_g3`) | FR-UX-03 AC-20, AC-21, AC-28, AC-37, AC-38; NFR-OTH-02 AC-12…AC-15 (R246's sets); FR-GRP-02 AC-27, AC-32; FR-SYN-06 AC-41 |
| `app/test/graph_presets.ac.test.ts` | — | FR-GRP-02 AC-13, AC-14, AC-16…AC-18, AC-20, AC-21; FR-FMT-07 AC-27 (twin vs `expected-gr/`) |
| `app/test/graph_reference.ac.test.ts`, `graph_props.ac.test.ts` | — | FR-GRP-01 AC-4, AC-8 (no kinds; type scenarios) |
| `crates/tegg-index/tests/ac_graph.rs` | `fr_grp_02_ac3_*` | FR-GRP-01 AC-1, AC-3…AC-5, AC-8, AC-15…AC-17; FR-GRP-07 AC-2, AC-3; FR-SYN-06 AC-38 (no `hidden_kinds` field; kinds scenarios dropped) |
| `crates/tegg-index/tests/ac_graph_props.rs`, `ac_graph_panel.rs`, `support/mod.rs` | — | FR-GRP-01 AC-4, AC-32 (type-only: `GraphRequest` literals without `hidden_kinds`) |
| `crates/tegg-core/tests/ac_graph_presets.rs`, `ac_graph_presets_props.rs`, `graph_presets_setup/mod.rs` | — | FR-GRP-02 AC-13, AC-14, AC-16…AC-18, AC-20, AC-21; FR-FMT-07 AC-27 (ops without kinds; `expected-gr/` where part four names it) |
| `app/e2e/graph.ac.test.ts`, `graph_panel.ac.test.ts`, `graph_panel_g3.ac.test.ts` | — | FR-SYN-06 AC-38…AC-41 and their relaunch steps (no `Graph` / `List`, no kinds) |

Regression tests that only spell the removed fields (`app/test/regress/bug_qag3_fake_presets.test.ts`,
`app/webkit/bug_qag3_fr_grp_02_rename_matches_by_name_key.test.ts`,
`app/webkit/bug_qag3p_fr_ux_03_alert_expiry_keeps_the_users_focus.test.ts`, `crates/tegg-core/tests/bug_qag3_graph_yml.rs`)
change type-only in the same commit and trailer. Fixtures: `tests/fixtures/graph-presets/expected/created.yml`,
`unknown-keys-after-update.yml`, `unknown-keys-after-save.yml` are removed; the graph vault README's filter scenarios
d, e, f and the golden file's kinds scenarios are removed (`Fixture-Change:`).

### 19.12 Contract points (GR-1; accepted, D-2880…D-2884)

| # | Question | Options | Recommendation |
| --- | --- | --- | --- |
| CP-1 → D-2880 | **A preset whose `hidden-kinds` isn't a list of strings.** R118's read rules skip such an entry (not listed, kept). D-2831 says the key "is no longer read"; no fixture has such an entry. | (a) The shape check goes with the key: the entry is listed if the rest is valid; its `hidden-kinds` bytes are kept on every write. (b) Keep the shape check: the entry stays skipped, as before GR. | **(a)**: "no longer read" holds literally, and the key never takes effect anyway. |
| CP-2 → D-2881 | **The centre's ring geometry.** D-2847 fixes 1.5 px `--hl`; the gap between mark and ring isn't fixed. | (a) 3 px outside the mark: a rounded square around the tile (44 px), a circle around the dot (22 px). (b) 4 px outside. (c) The tile's own border drawn in `--hl` (no separate element, so no `[data-centre-ring]`). | **(a)**, as board C1 draws it. |
| CP-3 → D-2882 | **Crossing the 14-node limit on a live update** (FR-GRP-05 AC-7 (4)). Tiles on a ring become dots in a force layout, or back. | (a) Lay out fresh (seeded, no `previous`) whenever `markMode` changes; `previous` otherwise. (b) Always pass `previous` (ring positions become the force layout's start). | **(a)**: the result is the same picture a fresh open gives, and determinism (FR-GRP-01 AC-52 (5)) is easy to state. |
| CP-4 → D-2883 | **The hovered or focused node's own label** (FR-GRP-05 AC-10 (5)) when its box intersects the centre's or the selected node's shown label: R243's rank rule would keep it hidden. | (a) The hovered or focused node's label is always shown, as the centre's (`always = [centre, hovered]`); invariant 2 then holds for every pair except those two. (b) It stays hidden in that case (the rank rule only). | **(a)**, with AF-2 to state it in R243. |
| CP-5 → D-2884 | **The ring in the panel** (D-2851). The ring radius (≥ 110) plus labels is wider than the 260 px canvas, so the first-paint fit draws Plán's depth 1 at about 70 %. | (a) Same radius rule in the panel; the fit scales (AC-56 (4): ≤ 100 %). (b) A panel radius minimum of 80 px, so depth 1 fits closer to 100 %. | **(a)**: one layout for both views (AP-2264's intent); labels keep 11.5 px on screen. |

Contract choices (no owner decision needed): the kinds go from the Rust request and from the presets' public types
rather than being kept and always empty (D-2845); `EdgeKind`, `ways` and `style` stay as data; the label plan is a pure
function over measured boxes so L1 and L2 test it without the DOM; the layout constants live in `layout.ts` and are
this section's, not the ACs'; `scale` stays on the canvas only for the pill height and the panel chrome.

### 19.13 AC fix points (GR-1; D-2885, applied to the ACs)

| # | Where | Problem | Fix |
| --- | --- | --- | --- |
| AF-1 | graph.md R243 "Element", FR-GRP-05 AC-8 (3), (5) | `[data-graph-label]` is named a `<text>`, but in dot mode it must contain the type's `[data-icon]`, and an SVG `<text>` can't hold an icon (only text and `tspan`). | `[data-graph-label]` is an SVG `g` holding the label's `<text>` (and, in dot mode on hover or focus, the icon before it); the label's style (font, fill, halo) is set on the `g` and inherited by the text, so AC-9's computed-style checks read the same on `[data-graph-label]`. |
| AF-2 | graph.md R243 "Rule", FR-GRP-05 AC-10 (2), (5) | (5) "Hovering a node whose label is hidden shows it at once", while the rule keeps a label hidden when it intersects a higher-ranked shown one (the centre or the selected node outrank the hovered one). | Per CP-4 (a): "the centre's label and the hovered or focused node's label are always shown"; invariant 2 "except between the two always-shown labels". |
| AF-3 | graph.md FR-GRP-05 AC-10 (6) | "ranks 2…8" for Rozpočet and its neighbours: at depth 2 its drawn neighbours are Plán (rank 1), Zápis, Jana, Výdaje and two pills, which carry no label (AP-2263), so the step has 4 labels; at depth 1 it has 2. | "Selecting Rozpočet gives Rozpočet rank 2 and its labelled neighbours the next ranks in R243's tie order (depth 2: Zápis, Jana, Výdaje, ranks 3…5; depth 1: Zápis, rank 3)". The test computes them by R243 as item 4 says. |

### 19.14 Red-test decisions (D-2896, BRD v1.367; red tests 6b9c9e42)

- `ac_graph_gr.rs` (FR-GRP-01 AC-55, FR-GRP-07 AC-5's degrees) was green before the build: committed with `Red-First-Exempt` (RT-1).
- FR-UX-05 AC-33's ≥ 3:1 check of the dot colours on `--canvas` runs in the L5 test, over the **8** type-colour tokens (not 9) (RT-2).
- The GR-1 helpers in `app/webkit/graph-helpers.ts` and `graph-panel-helpers.ts` take node keys (paths), not titles (RT-4).
- The existing-test changes of §19.11's Change column go with the build commits, under §19.11's trailer (RT-7).

### 19.15 Build decisions (D-2897, BRD v1.368)

- §19.6: `hidden-types` is appended at the end of its item, as G3 (BP-1).
- §19.4.3: the collide radius is `MARK_GAP/√2`, followed by a separation pass over the marks' boxes, so no two marks are closer than 2 px (BP-2).
- Above 14 nodes an unlinked node may sit up to 210 px from the centre (BP-3).
- The handed-back focus after a preview closes lights no highlight until the focus moves (BP-5).
- Test readings: FR-GRP-05 AC-10's hub picks its hidden label at 100 % (BP-6); FR-GRP-02 AC-41 leaves out `Size nodes by links` (BP-7); FR-GRP-08 AC-7 in the panel expects `spoke` and `rest` (BP-8).
