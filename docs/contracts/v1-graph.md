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
  filter column collapses into a `Filters` popover button and the preview column overlays the canvas *(superseded: §20.3.1,
  §23)*.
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
- Loading state only when no answer arrived 300 ms after the request; controls stay enabled. A live re-query of the request
  whose answer is on screen never shows it, nor when it ends in `NotReady`: the picture stays until the next answer (D-3594).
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
9. **D-1002** DOM: type checkbox name `<Plural> <count>`; tag node name `#<name>, Tag`; `data-swatch="pill"` on the Tag row; labels are SVG `<text>`; objects `circle`, pills `rect`; `data-icon` on the node or a descendant. *(Superseded for tag nodes by §21.12 (D-2981…D-2991): no pill and no `data-swatch="pill"`, §21.12.4, §21.12.6.)*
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
- Loading only when no answer arrived 300 ms after the request, and never for a live re-query of the request whose answer is
  on screen (§6, D-3594); the panel's loading has no animation at all.
- Marks: `perfMark('graph-request')` / `perfMark('graph-ready')` as §6, for NFR-PERF-11 AC-3, without a `detail`
  (the IPC `perf_mark` takes a name only): the panel and the full view are never shown together (D-988), so the marks
  of a run are the shown view's.
- (D-2943) The Too many state marks `graph-ready` too: once it is shown for a result, after the next two animation
  frames, as after a layout; so AC-3's Too many report measures request to the painted message.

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
(plan `docs/archive/plans/gr-graph-redesign-plan.md`, BRD v1.364) and D-2847…D-2858 (BRD v1.365). Boards `GraphRedesign` /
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

*Superseded for tag nodes by §21.12 (D-2981…D-2991): `Shape` loses `'pill'`, `PILL_HEIGHT`, `pillOf` and `HOVER_RING.pill` go, `shapeOf` returns the mode for
every node, `markBox` is the R242 size for every node, `hoverRing` takes `tile` or `dot` only; `tagColour`, `markPaint`
are new (§21.12.2).*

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

*Superseded for tag nodes by §21.12 (D-2981…D-2991): `labelRanks` ranks every node, tag nodes included; `labelText(node)` is the label's text for every node
(`#name` for a tag, cut with the `#` counted) (§21.12.3).*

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

*Superseded for tag nodes by §21.12 (D-2981…D-2991): no pill; a tag node is drawn by the tile and dot rules above in its own colour or neutral, with a
`[data-graph-label]` reading `#name`; `scale` stays for the panel's chrome only (§21.12.4, §21.12.5).*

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

*Superseded for tag nodes by §21.12 (D-2981…D-2991): `PANEL_SCALE` is removed; `GraphFilters.tsx`'s Tag row draws a type swatch (§21.12.6, §21.12.10).*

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

*Superseded for tag nodes by §21.12 (D-2981…D-2991): `data-shape` is `tile` or `dot` only, `[data-node-mark]` a tile's `g` or a dot's `circle` for every node,
and every node, tag nodes included, holds one `[data-graph-label]` (§21.12.4).*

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

## 20. Slice GP: graph polish

Interfaces of slice GP for the test author (D-61) and the build. ACs: `docs/acceptance/graph.md` part five (R252…R256;
FR-GRP-01 AC-67…AC-73, FR-GRP-02 AC-44…AC-48, FR-GRP-03 AC-14, FR-GRP-05 AC-13…AC-15, FR-GRP-06 AC-17…AC-19,
FR-LNK-12 AC-24, AC-25, FR-SYN-03 AC-50, FR-SYN-06 AC-66, AC-67, FR-STO-07 AC-21, FR-FMT-07 AC-45, AR-03 AC-18,
FR-UX-03 AC-68, AC-69, FR-UX-08 AC-41, AC-42, FR-UX-05 AC-37, NFR-OTH-02 AC-35, and the table "Existing criteria GP
retires or changes"). Decisions: D-2911…D-2916 (plan `docs/archive/plans/gp-graph-polish-plan.md`, BRD v1.388) and
D-2917…D-2932 (BRD v1.389). Boards `GraphPanel` A, C; `Graph`, `GraphRedesign` (+ dark). Fixtures
`tests/fixtures/vaults/graph/` (unchanged) with the runtime set **Třicítka** (§20.9), and the five input files of
`tests/fixtures/graph-presets/` (inputs only, D-2930).

**Status: approved, 2026-12-10.** The owner accepted CP-1 (a) → D-2933, CP-2 (a) → D-2934 (§20.12) and the AC fixes
AF-1…AF-3 as proposed → D-2935 (§20.13; applied to graph.md part five), BRD v1.390. Where this section and the ACs
disagree, the ACs win and this section is corrected first.

GP adds **no IPC command and no event**; it removes two commands (`graph_presets_get`, `graph_presets_apply`) and the
core's report of `.tegg/graph.yml` changes. After GP the graph writes **no vault file at all**: its only write is
`ui_state_set` (`ui-state.json`, machine-local, FR-STO-07). No restore point, no migration: a stored `preset` key is
ignored on read and dropped by the view's next own write (D-2930); reading state writes nothing.

### 20.1 What this section supersedes

| Place | Now |
| --- | --- |
| §5, §15.3, §16.4, §19.5 `GraphViewStateDto.preset`; §16.4 / §17.2 "a Tegg rename or delete changes `preset` in every view" (`onViews`) | §20.6: no `preset` in the type; `nextGraphState` drops it; `onViews` removed |
| §9 "Filter column: G3 preset select (`.tegg/graph.yml`, D-907)"; §16 entirely (presets module §16.1, IPC §16.2, `PresetControl` and `presets.ts` §16.3, the preset commands, §16.6 `fake-presets.ts`); §17.3; §17.5's preset routing; §19.3's `graph_presets_*` rows; §19.6; §19.9's `fake-presets.ts` bullet | §20.7: removed |
| §6 "`vault:changed` … re-query" and android-graph §3 "not for a change of `.tegg/graph.yml` alone" | §20.4.6: a change whose every path is under `.tegg/` but not `.tegg/types/` re-asks nothing |
| §7, §9 "Preview: `host.placement = 'column'`"; §14 "The preview column is inlined in `GraphPage.tsx`"; §16.5 and §18.3's column parts; D-1027's column attribute | §20.3: the full view's preview is the popover beside the node; the `'column'` host stays in slice P for FR-LNK-10 AC-16 only |
| `hover.ts` `grace: 'column'` and `area('canvas' \| 'column')` in the full view (D-1101) | §20.3.4: the full view uses `grace: 'popover'`, as the panel (D-2927) |
| §15.2 the panel's `Depth and filters` trigger and `triggerText`; §19.4.5 `GraphFilters` popover variant "`Depth`, preset row, `Types`, …" | §20.2: the depth stepper, the `Filters` button and its types-only popover |
| §4 `layout.ts`; §19.4.3's circle (`ringRadius` as the layout's ring); §15.11 / D-1031 `bounds` and `squeeze` as the panel's rule | §20.4: one room rule for every view, an ellipse up to 14 drawn nodes, label-aware spacing, the fill step; `ringRadius` stays exported for `layoutAmong` (GR-2) |
| §15.2 / D-1031 `panelFit` "the panel's first-paint fit" | §20.4.5: the first-paint camera of both views (margin 24 in the full view, 12 in the panel) |
| §15.7, graph-panel.md FR-GRP-01 AC-43 "a width change keeps every offset" | §20.4.7: kept while the size changes, then a relayout 150 ms after the last change (D-2924) |
| android-graph.md §2.1's command lists, §3's `graph_presets_get` row, the sheet's preset row and `phone.graph.preset*` (§11.2) | §20.7 |

### 20.2 The panel's toolbar, the stepper and `Filters` (R252; D-2911, D-2917…D-2920, D-2931)

#### 20.2.1 DOM and accessibility

Every name is a catalog string (§20.8). Order inside `.graph-panel-toolbar`: the stepper group, `Filters`, the spacer,
`Open full view (⌘⇧G)` (unchanged, D-1036). Nothing in the tab panel is named `Depth and filters`, no `radiogroup`
`Depth`, no `Recenter` (D-2920).

| Element | Role, name, attributes |
| --- | --- |
| Stepper | `div[role="group"][aria-label="Depth"][data-graph-stepper]` (`graph.depth`) |
| `Less depth` | `button[type="button"][data-command="graph.panel.lessDepth"]`, `aria-label` and `title` `Less depth` (`graph.panel.lessDepth`); content a `minus` icon (`aria-hidden`). `tabindex="0"` always. `aria-disabled="true"` at depth 1 and in the states of §20.2.2; the icon's colour `--faint` while `aria-disabled` |
| Status | `span[role="status"][aria-live="polite"][data-graph-depth-status]`, text `Depth <d>` (`graph.panel.depthValue`); `<d>` is the depth drawn or being asked for (the stored depth, §20.6) |
| `More depth` | `button[type="button"][data-command="graph.panel.moreDepth"]`, `aria-label` / `title` `More depth`, a `plus` icon; `aria-disabled="true"` at depth 3 and in §20.2.2's states |
| `Filters` | `button[type="button"][data-command="graph.filters"][data-graph-filters-button]`, `aria-label` and `title` `Filters` (`graph.filtersButton`), `aria-haspopup="dialog"`, `aria-expanded="true\|false"`; content: a `filter` (funnel) icon, the pill, a `chevron-down` icon (icons `aria-hidden`). With k > 0 hidden types (§20.2.3): `aria-description` `<k> types hidden` / `1 type hidden` (`graph.panel.typesHidden`) and the pill `span[data-graph-filter-count][aria-hidden="true"]` holding `fmt(k)` (`viewState.fmt`, the region's grouping); with k = 0 neither (no attribute, no element). While open the button has `--link` border and `--hover` fill (CSS on `[aria-expanded="true"]`). `aria-disabled` per §20.2.2 |
| Popover | `div[role="dialog"][aria-modal="false"][aria-label="Filters"][data-graph-filters-popover]`, class `graph-filters graph-panel-popover`, 268 px wide, placed by today's `placePopover` (right edge 8 px left of the panel's left edge, top at the button's top, 8 px inside the window). Content: `GraphFilters` variant `popover` (§20.2.4): the fieldset `Types` (`All`, `None`, the rows), `Size nodes by links`, the note `graph.panel.filtersNote` |

`data-command` values on the stepper's buttons are control ids, not registry ids (FR-UX-03 AC-8 needs a non-empty
`data-command` on every control; `graph.type`, `graph.types.all` are the same kind). `graph.filters` is reused: the full
view's `Filters` button already carries it (at every width since §23), and the panel never shows on `graph/<path>` (D-988).

#### 20.2.2 Behaviour

- A press (click, Space, ⏎) on an enabled stepper button calls the panel's `setDepth(stepDepth(depth, ±1))` at once:
  one `graph_neighbourhood` (`cap: 60`, §15.1), one `ui_state_set` of `graph.panel` (§20.6), the status text updated in
  the same commit; the focus stays on the button (also when it turns `aria-disabled` at the limit). A press on an
  `aria-disabled` button does nothing: no request, no write. Presses while a request is out each send a request; only
  the latest answer is drawn (§6, FR-GRP-01 AC-9's rule).
- `+`, `−`, `0`, the arrows with the focus on a stepper button or on `Filters` do nothing graph-wise (the canvas's key
  map is on the `svg`, §16.5; FR-UX-03 AC-69 (3)).
- Disabled states (FR-GRP-01 AC-68): `Less depth`, `More depth` and `Filters` are `aria-disabled` in the panel states
  No links, No file, Deleted and while a day is pending (today's `triggerOff`); enabled (within the depth limits) in
  Graph, All hidden, Loading, Too many and the error state of D-2903. Turning disabled with the focus inside the popover
  closes it and puts the focus on `Filters` (AP-968 (b), as today with the trigger).
- `Show local graph` (`focusTrigger`, the prop keeps its name) focuses the stepper's first enabled button: `More depth`
  at depth 1, else `Less depth` (D-2919). Tab order in the tab panel: `Less depth`, `More depth`, `Filters`, the
  canvas's tab stop; `Open full view` keeps no tab stop (D-1156, D-1162); ⇧Tab from the canvas's tab stop focuses
  `Filters` (was the trigger, §19.4.5).
- `Filters` toggles the popover. On open the focus goes to `All` (`allRef`, D-2931). Esc or a pointer-down outside the
  popover and the button closes it and returns the focus to `Filters`. A change inside applies at once with the
  popover open. `loadPresets()` on open goes (§20.7). The R126 rule "resting on a node only highlights it while the
  layer is open" now reads `filtersOpenRef.current` only (no `[data-preset-layer]`).
- The panel shows no hidden-objects count (D-2918): `triggerText` goes; the All hidden state keeps R115's texts.

#### 20.2.3 Pure helpers (`graph/panelModel.ts`; L1)

```ts
/** D-2911: the depth one step down (−1) or up (+1), or null at the limit (1 or 3). */
export function stepDepth(depth: 1 | 2 | 3, dir: -1 | 1): 1 | 2 | null | 3;
/** D-2917: k = the number of keys of `typeCounts` (the popover's `Types` rows, Tags and undefined `type` values
 *  included) whose NFC form is in `hiddenTypes` (NFC); stored keys that aren't rows (`kniha`, D-977) don't count. */
export function hiddenTypeCount(typeCounts: [string, number][], hiddenTypes: string[]): number;
```

The panel passes `res?.typeCounts ?? lastCounts`, so the pill keeps its number while loading. `triggerText` and the
keys it used (`graph.panel.trigger`, `graph.panel.triggerHidden`) are removed.

#### 20.2.4 `GraphFilters.tsx`

`FilterProps` loses `preset`, `depth`, `onDepth`, `radioRef`; `DepthRadios` is removed (the phone's sheet has its own
`DepthGroup`, `phone/GraphFiltersSheet.tsx`). Variants: `column` (the full view's filter column and its narrow
`Filters` popover: `Types`, `Size nodes by links`, FR-GRP-02 AC-45 (1)) and `popover` (the panel: the same, then the
note). The phone's sheet passes no variant and keeps its `Depth` group and its name `Depth and filters` (D-2931).

### 20.3 The full view: the canvas takes the column, the popover beside the node (R253; D-2915, D-2921, D-2924…D-2929)

#### 20.3.1 Layout and DOM

- `GraphPage.tsx` renders no preview column: `columnEl`, `.graph-preview-column`, `.graph-overlay`,
  `.graph-preview-host`, the empty texts, `pendingShow`, the narrow "keep the selected node left of the overlay"
  effect and the `columnBox` area listeners go. No `complementary` named `Preview` exists at any width.
- *(The filter column and the 960 px rule: superseded by §23.)* `.graph-body` is the filter column
  (`aside.graph-filters.side`, `complementary` `Graph filters`, unchanged) then
  `.graph-canvas-wrap` to the page's content edge: the page keeps its 20 px side padding (D-2937 BP-8); below 960 px of
  page width the column hides and `Filters` opens it as a popover (D-988, unchanged). The canvas box `.graph-canvas` gets
  `data-graph-canvas` (the phone's canvas has it already) and `data-preview-side="beside"`; it fills the window's height
  below the heading and the toolbar, down to the page's bottom padding (D-2937 BP-8; was a fixed 640 px).
- The toolbar is unchanged: the `group` `Depth` with `1`, `2`, `3` (`data-command="graph.depth<n>"`, D-2921), the
  `<n> hidden` status, `Recenter`, the narrow `Filters`; zoom buttons and the hint per mode (R120) as before.
- The canvas `svg[role="group"]` (both views and the phone) gains `data-zoom="<camera zoom>"` (a number, as
  `String(view.zoom)`) and `data-layout-size="<w>x<h>"` (the canvas size, in CSS px, the drawn positions were laid out
  for). Tests read the first-paint scale from `data-zoom`.

#### 20.3.2 The preview (slice P's popover)

The full view shows a node's preview with the store's `show` (`preview/store.ts`), not `usePreview().show`, because it
passes `ShowOpts`:

```ts
show(targetOf(n.node), { el: markOf(n.key) }, origin, { placement: 'popover' }, lines(n),
     { returnFocus: () => elementOf(n.key)?.focus({ preventScroll: true }), relocate: () => markOf(n.key) },
     { label: t('graph.centerHere'), disabled: !centreable(n), run: () => { if (centreable(n)) p.nav.centre(n.node.path!); } });
```

- **Anchor**: the node's `[data-node-mark]` element (not the node's `g`, whose box holds the label and the rings), so
  the 8 px gap and "top at the mark's top" are measured from the mark (D-2926).
- **Placement**: `PreviewPopover`'s existing `data-preview-side="beside"` rule (GR-2's CP-3, D-2888): left edge 8 px
  right of the mark when `mark.right + 8 + w ≤ innerWidth − 8`, else right edge 8 px left of the mark when that leaves
  ≥ 8 px; top `max(8, min(mark.top, innerHeight − 8 − h))`; `w` the standard 380 px or the stored size (D-922).
  When neither side has room for `w` (D-2933): the popover opens on the side with more room, narrowed to that room
  (8 px from the mark and 8 px from the window), never below 280 px; when even 280 px doesn't fit, it keeps 380 px
  (or the stored width) clamped 8 px inside the window and may cover the mark. The narrowing is per placement and
  never changes the stored width.
- **Content**: unchanged from the column (D-982 lines, slice OC's card, `Center graph here` then `Open`); no
  `In full graph` (D-2925). `data-preview-path` as slice P (D-1027 for a virtual tag). The dialog is
  `[data-preview-popover][role="dialog"][aria-modal="false"]` named `Preview: <title>`; buttons
  `[data-command="preview.extraAction"]` (`Center graph here`), `[data-command="preview.open"]` (`Open <title>`),
  `[data-command="preview.close"]` (`Close preview`).
- **One preview at a time** is the store's (v1-previews §3). `PreviewHost`'s `'column'` variant stays in slice P
  (FR-LNK-10 AC-16 tests it) but nothing in the graph uses it.

#### 20.3.3 Following the camera, closing (D-2926, D-1041)

New store export (`preview/store.ts`), set by the mounted popover:

```ts
/** Re-runs the open popover's placement against its anchor's current box (no-op without a popover). */
export function repositionPreview(): void;
```

- `GraphPage` calls `repositionPreview()` in a layout effect after every camera change (`view`), after every glide
  frame (§20.4.7) and after a redraw, so the popover moves with its node within the frame (± 1 px). While a link inside
  has replaced the content (D-932, D-1170) the popover keeps its place, as today.
- In the same effect, when the open preview's anchor mark no longer intersects the canvas's visible rectangle
  (`[data-graph-canvas]`'s client rect), `GraphPage` calls `clearSelection()` (which closes it with `'outside'`).
- Closing clears the selection (the existing "preview closed by itself" effect): Esc and `Close preview` return the
  focus to the node's `g` (`returnFocus`); a pointer-down outside (filter column, toolbar, heading, empty canvas) closes
  it and the clicked control acts (slice P AC-11); a filter or live update that removes the node closes it (§6,
  D-915); `GraphPage` closes a preview it opened when it unmounts or its centre changes (route change, AC-18 (5)).

#### 20.3.4 Opening by mode, hover and focus (D-2927…D-2929)

- Click mode: a click selects (R244) and shows with `origin: 'click'`. Hover mode: `graphHover(host, { grace:
  'popover' })` as the panel, `show(..., 'hover')`, no selection; the popover area is tracked by a document
  `pointermove` on `[data-preview-popover]` (as `GraphPanel`, `hover.area('popover', …)`); a click opens. Off: a click
  opens. ⌥Space and ⏎ (click mode) select and show with `origin: 'key'`. Any wheel or pinch over the canvas, a drag
  pan, a key with the focus in the graph, Esc and a click on empty canvas call `hover.cancel()` (unchanged).
- Focus: `origin` `click` and `key` move the focus into the popover (the popover's own rule, D-924; GraphPage passes
  no `keepFocus`); hover never does. Esc in the popover → node; a second Esc → `h1` (D-1096, unchanged).
- Hand-over (D-2928): once the handed-over node is drawn (the existing `handed` effect), `GraphPage` selects it and
  shows its popover with `origin: 'key'` in every preview mode; nothing is written. The `history` entry keeps
  `handover`, so Forward does it again. A node that isn't drawn (a hidden type) selects nothing.
- `graphHover`'s `'column'` grace and `area('canvas' | 'column')` have no caller left; the build removes them unless a
  kept test needs them.

### 20.4 The layout (`graph/layout.ts`, new `graph/room.ts`; R254; D-2912, D-2922…D-2924, D-913)

#### 20.4.1 New pure module `graph/room.ts` (L1, L2)

```ts
export const ROOM_MARGIN = { full: 24, panel: 12 } as const;  // R254's fit margins
export const FILL_MIN = 0.8;          // D-2912
export const FILL_FROM = 5;           // D-2922: drawn nodes from which the fill is required
export const RING_SHARE = 0.75;       // the ring's share of the room when deeper nodes are drawn (≤ 14); tunable (D-2937)
export const RELAYOUT_DELAY = 150;    // D-2924, ms after the last size change
export const GLIDE_MS = 240;          // ≤ 300 (D-2924)
export type Rect = { l: number; t: number; r: number; b: number };
/** The node's footprint at 100 % (layout units = px): today's `nodeBox(n, scale)` with `lw` and `lbelow` always set.
 *  `w`, `top`, `bottom`: the mark with the centre ring; `lw`: the label's width (R243's cut, halo included, shown or
 *  not; 0 for a tag pill); `lbelow`: gap + line height below the mark. */
export type Footprint = { w: number; top: number; bottom: number; lw: number; lbelow: number };
export function footprint(n: ModelNode, scale: 'full' | 'panel'): Footprint;
export function markRect(p: Point, f: Footprint): Rect;
export function labelRect(p: Point, f: Footprint): Rect;   // empty (l = r) for a pill
export function footRect(p: Point, f: Footprint): Rect;    // markRect ∪ labelRect
/** The canvas less `margin` on each side, in the canvas's coordinates (0,0 top left). */
export function roomOf(size: { width: number; height: number }, margin: number): Rect;
/** §20.4.3: the ellipse's radii for the depth-1 footprints `ring` (AF-2). */
export function ringRadii(room: Rect, ring: Footprint[], deeper: boolean): { rx: number; ry: number };
/** R254's measure: the union of `boxes` as fractions of the canvas's width and height, and whether it lies inside the
 *  canvas less `margin` (± 0.5 px). */
export function fillOf(boxes: Rect[], canvas: Rect, margin: number): { width: number; height: number; inside: boolean };
/** §20.4.7: ease-out position between `from` and `to` at `ms` after the start; `to` at `ms ≥ GLIDE_MS`. */
export function glide(from: Point, to: Point, ms: number): Point;
```

`footprint` measures the label with the same `textWidth` as the canvas (an offscreen canvas 2D context with the
label's font in a browser; `0.55 em` per UTF-16 unit without a DOM), so layout and drawing agree. `GraphCanvas.tsx`
keeps exporting `nodeBox`, `screenExtent` and `shapeHalf` (android-graph's FR-GRP-01 AC-64 test imports them); `nodeBox`
becomes `footprint` re-exported under its old name.

*Superseded for tag nodes by §21.12 (D-2981…D-2991): a tag's footprint is an object's, its `lw` from `labelText` (§21.12.7); no footprint has `lw` 0.*

#### 20.4.2 `layout()`

```ts
export type LayoutOpts = {
  distance?: number;              // default 140 (§19.4.3); the panel passes 72 (D-1031)
  charge?: number;                // default −520; the panel −150
  scale?: 'full' | 'panel';       // marks' scale (pill heights); default 'full'
  margin?: number;                // the room's margin; default ROOM_MARGIN[scale]
  // removed: `bounds` (with `squeeze`) and `ringRadius`: the room rule below holds in every view.
};
export function layout(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>,
  opts?: LayoutOpts): Map<NodeKey, Point>;   // positional signature unchanged; positions in canvas coordinates
// Unchanged exports for `layoutAmong.ts` (GR-2, views part seven): `ringRadius`, `RING_MIN`, `seeded`, `separate`, `Point`, `SimNode`.
```

*Superseded for tag nodes by §21.12 (D-2981…D-2991): `scale` sets the room's margin only; marks are the same at both scales (§21.12.1).*

Callers: `GraphPage` `layout(model, size, keep, {})` (full, margin 24); `GraphPanel` `layout(model, size, keep,
{ distance: 72, charge: -150, scale: 'panel' })` (margin 12); the phone `layout(model, size, keep)` unchanged (it gets
the fill with the full view's defaults, D-2923; no label target).

#### 20.4.3 Rules, and what an L1 test may assert

With `room = roomOf(size, margin)`, `F(n) = footprint(n, scale)`, `c = (W/2, H/2)`, and positions from a call
**without** `previous` unless stated:

1. **Centre**: the centre at `c` (± 0.5).
2. **Determinism**: two calls with equal inputs give equal maps (± 0.01); a different `size` may give other positions,
   the same size always the same (FR-GRP-01 AC-72 (1)).
3. **Room**: every node's `footRect` lies inside `room` (± 0.5), for any count. Consequence: the first-paint camera of
   §20.4.5 is 100 % for every graph, in both views.
4. **Ring (≤ 14 drawn nodes, `markMode === 'tile'`)**: the depth-1 nodes, in R121's order, at
   `c + (rx·cos θk, ry·sin θk)`, θk = −90° + k·360°/n, one `(rx, ry) = ringRadii(room, F(depth-1 nodes), deeper)` (± 1 px;
   `deeper` = a depth-2 or depth-3 node is drawn). `ringRadii` (AF-2): `rx = (room.w/2 − max lw-or-w half-width)`,
   `ry = room.h/2 − max(top, bottom + lbelow)` over the ring's footprints, each times `RING_SHARE` when `deeper`; never
   smaller than the radius that keeps adjacent ring marks `MARK_GAP` apart. The radii don't depend on the count n.
   A live update keeps the radii and re-spaces the ring (AP-2265; FR-GRP-01 AC-70 (5)).
5. **Deeper nodes (≤ 14)**: each outside the ellipse, `((x−cx)/rx)² + ((y−cy)/ry)² > 1`.
6. **Above 14**: d3-force with the opts' `distance` / `charge`, the centre pinned, seeded (D-913), then the fill step
   and the separation pass below.
7. **Fill step** (fresh layouts only; ≥ `FILL_FROM` drawn nodes; free nodes only): positions are stretched about `c`
   separately to the left, right, top and bottom (a piecewise-linear scale per half-axis) until the union of footRects
   reaches the room's edge on each side that has a node, then clamped into the room (rule 3).
8. **Separation** (after the forces, after the fill step): a deterministic pass in sort-key order over free nodes
   pushes pairs apart until no node's `labelRect` intersects another node's `markRect`, no two `labelRect`s intersect
   where the room allows it, and every pair of `markRect`s is ≥ `MARK_GAP` apart (FR-GRP-01 AC-54); bucketed by a
   64 px grid (NFR-PERF-11, ≤ 1,000 drawn nodes); at most 50 passes; fixed nodes (the centre, the ring, kept nodes)
   never move.
9. **Labels clear of marks** (L1 and L2): for 5…30 drawn nodes and titles of 1…40 graphemes on a 900 × 640 canvas
   (full), no `labelRect` meets another node's `markRect`; for the graphs of R254's two target lists (with the L1
   fallback measure), no two `labelRect`s of object nodes intersect.
10. **Fill** (L1, on the golden results with the real d3-force): with ≥ 5 drawn nodes, `fillOf` over every `markRect`
    and the `labelRect`s that `labelPlan` shows (ranks from `labelRanks`, `always = [centre]`, boxes at zoom 1) is
    ≥ 0.8 in both directions and `inside` with the view's margin. In the panel below 288 px (canvas < 260 px) only the
    height binds, inside the margin vertically (D-2937 BP-3); in the panel at 288 px, a ring-only graph (the centre
    and its depth-1 ring) needs ≥ 0.75 of the width and ≥ 0.8 of the height (D-2939). The full view keeps 0.8 both ways.
11. **Previous** (D-913, FR-GRP-01 AC-19, AC-20): nodes kept from `previous` keep their positions (± 0.01), the fill
    step doesn't move them, and a layout of a result from its own positions moves nothing.

The constants `RING_SHARE`, `distance`, `charge`, the fill step's and the separation's details are the contract's and
may be tuned in this section without an owner decision as long as rules 1…11 hold.

#### 20.4.4 Labels on the canvas

`labels.ts` and R243's rule are unchanged (FR-GRP-05 AC-10 holds as is): the label plan hides only labels that meet a
shown label. Labels clear of marks come from the layout (rule 8), not from the plan.

#### 20.4.5 The first-paint camera (both views)

`panelFit(positions, boxes, size, margin)` (§15.2) is the first-paint camera of both views: `{ zoom: panelFit(…,
ROOM_MARGIN[view]), panX: 0, panY: 0 }` (the centre at the canvas's centre, FR-GRP-01 AC-71). With rule 3 it is
`zoom = 1` for every fresh layout. `GraphPage` sets it on a centre, depth or filter change and after a resize relayout
(as the panel, D-1031), not on a live update. The full view's `Fit to screen` (and `0`) returns to this camera, as the panel's `0` does
(D-2934): D-985's fit up to 400 % goes. `perfMark('graph-ready')` stays
where it is (two frames after the positions commit, §6, D-1127), so a test that sees the mark reads the first-paint
camera from `data-zoom`.

#### 20.4.6 Live updates that don't concern the graph

```ts
/** `viewState.ts`: false when every path is under `.tegg/` and none under `.tegg/types/`. */
export function graphRelevant(paths: string[]): boolean;
```

`useGraphQuery` (full view, phone) and `GraphPanel` re-ask only when `graphRelevant(paths)`; the `GRAPH_YML` constants
and their special cases go. A type file still re-asks (a new type is a new `Types` row, FR-GRP-02 AC-44 (5)). With the
core no longer reporting `.tegg/graph.yml` (§20.7), FR-SYN-03 AC-50 holds in L6 by the core and in L5 by this rule
(the fake core emits `vault:changed` for any path it changes).

#### 20.4.7 Canvas size changes (D-2924)

- While the canvas's size changes (window resize, sidebar toggle, the panel's `Resize panel` drag), the drawn
  positions stay as they are (relative to the centre, zoom unchanged); a `ResizeObserver` restarts a
  `RELAYOUT_DELAY` timer (window `setTimeout`) on each change.
- When it fires: a fresh `layout(model, newSize)` (no `previous`, no `graph_neighbourhood`), then
  `perfMark('graph-relayout')`, then the first-paint camera (§20.4.5); the nodes glide from the old to the new positions
  with `glide()` on `requestAnimationFrame` (edges follow their nodes each frame); under `prefers-reduced-motion:
  reduce` the new positions are set at once (no Web Animation, so `getAnimations()` is empty either way). Selection and
  an open popover stay; the popover follows each frame (§20.3.3). `data-layout-size` changes when the relayout commits.
- The full view's session cache `placed` (Back shows the picture it left) is keyed by centre, depth, mark mode **and**
  `WxH`; an entry laid out for another size is laid out fresh.
- `GraphPanel`'s layout effect gains the size dependency through this rule (it ran only on the first size before).
- The phone keeps its rotation rule (D-3014, D-3026: a new size lays out at once with `previous` and refits); GP doesn't
  change it.

### 20.5 Commands (R255; D-918)

- `shell/commands.ts`: `GraphCommandId = 'depth1' | 'depth2' | 'depth3' | 'recenter'`; `GraphStatus = { state?: … }`
  (no `stored`, `modified`, `file`); the `graph.preset.*` block and its reasons go. `graph.depth1…3` stay listed on
  `graph/<path>` and while the panel shows Graph; `graph.recenter` only on the route (FR-UX-03 AC-68).
- `GraphPanelCommands.command` handles `depth1…3` only; `status()` returns `{ state }`; `presetCommand`, `cmdLayer`
  and `noAutoFocus` go. `App.tsx`'s `graphStatus()` no longer reads presets; `onViews` goes from both views' props.
- Phone (`phone/commands.ts`): `PHONE_GRAPH` = `['graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter']`;
  `PHONE_GRAPH_TITLES` loses `graph.preset.apply`; `GRAPH_BARE` loses `phone.graph.preset`; `graphCommands` emits no
  `phone.graph.preset:<n>`; `phoneGraphStatus` returns `{ types: string[] }` (ShellContext and `App.tsx` too).
  `__TEGG_TEST__.run('graph.preset.apply')` then finds no command (FR-GRP-02 AC-47 (4)).

### 20.6 Machine-local state (R255; D-2914, D-2930; amends §19.5)

```ts
type GraphViewStateDto = { depth?: 1 | 2 | 3; hiddenTypes?: string[]; sizeByLinks?: boolean };
/** D-2855, D-2930: `prev` without `view`, `hiddenKinds` and `preset` (other unknown keys kept, §5), then `patch`. */
export function nextGraphState(prev: Record<string, unknown> | undefined,
  patch: Partial<Pick<GraphViewStateDto, 'depth' | 'hiddenTypes' | 'sizeByLinks'>>): GraphViewStateDto;
```

| View | Key in `ui-state.json` |
| --- | --- |
| Mac, right panel | `vaults[<vault path, NFC>].graph.panel` |
| Mac, full view | `vaults[<vault path, NFC>].graph.full` (a hand-over's depth lives in the history entry only, D-1037) |
| Phone, graph page | `vaults[<vault path, NFC>].graph.full` in the phone's private `ui-state.json` (D-3013) |

- Reading: `validDepth`, `strings(hiddenTypes)`, `sizeOn` as today; a stored `preset` (and `view`, `hiddenKinds`) is
  never read into the view. Reading writes nothing.
- Writing: each committed change of one view (a stepper press, a depth button or radio, a type, `All`, `None`,
  `Show all types`, `Size nodes by links`) sends one `ui_state_set` whose entry for that view is
  `nextGraphState(stored, patch)`; the other view's entry is passed through as stored (its `preset` too, FR-GRP-02
  AC-48 (5)). Nothing else is stored: no camera, selection, popover, canvas size or positions.
- No `.tegg/graph.yml` access anywhere: no read, no write, no stat, no watcher special case (§20.7).

### 20.7 Removals (R255; D-2913)

| Where | What goes |
| --- | --- |
| `app/ui/src/graph/` | `PresetControl.tsx`, `presets.ts` (files deleted); `types.ts`: `GraphPresetDto`, `GraphPresetsDto`, `PresetOpDto`; `useGraphQuery.ts`: `presets`, `presetState`, `loadPresets`, `GRAPH_YML`; `GraphPage.tsx` / `GraphPanel.tsx`: the preset slots, `sideActions`, `popActions`, `presetActions`, `onRenamed`, `onViews`, the `[data-preset-layer]` checks, `GRAPH_YML` |
| `app/ui/src/phone/` | `GraphFiltersSheet.tsx`: the preset row and its props (`presets`, `onPresets`, `onApply`, `actionsRef`); `PhoneGraphPage.tsx`: `applyPreset`, `presetActions`, the `phone.graph.preset*` and `graph.preset.apply` handling; `commands.ts` per §20.5 |
| `app/ui/src/ipc/client.ts` | `graphPresetsGet`, `graphPresetsApply` and their type imports |
| `app/ui/src/ipc/android.ts` | `ANDROID_EXCLUDED`'s group O row becomes `'index_related', 'trash_delete', 'trash_empty'` (its comment loses `graph_presets_get`); GR-2's `graph_among` row unchanged |
| `app/ui/src/i18n/catalog.ts` | R256's removed keys (§20.8) |
| `app/src-tauri/src/shellg3.rs` | the file and `mod shellg3` |
| `app/src-tauri/src/lib.rs` | `shellg3::graph_presets_get`, `shellg3::graph_presets_apply` in the desktop `generate_handler!`; `shellg3::graph_presets_get` in the mobile one |
| `app/src-tauri/src/commands.rs` | both names from `DESKTOP`; `graph_presets_get` from `ANDROID` |
| `app/src-tauri/src/mobilesync.rs` | `graph_presets_apply` from `WRITE_COMMANDS` |
| `app/src-tauri/src/dto.rs` | `IpcError.presets` (`PresetsErrorExtra`) |
| `app/src-tauri/build.rs` | both names and their comment |
| `app/src-tauri/capabilities/default.json`, `android.json` | `allow-graph-presets-get`, `allow-graph-presets-apply` / `allow-graph-presets-get` |
| `app/src-tauri/permissions/autogenerated/` | `graph_presets_get.toml`, `graph_presets_apply.toml` (deleted) |
| `crates/tegg-core/src/` | `graph_presets.rs` (`GraphPreset`, `GraphPresets`, `PresetError`, `PresetOp`, `PresetsState`, `GRAPH_YML`, `PRESETS_VERSION`, `Core::graph_presets`, `Core::graph_presets_apply`), `CoreError::Preset`, the re-exports, the watcher's `.tegg/graph.yml` report in `apply_paths` (the "presets watcher event"). Its YAML line scanner (`blank`, `comment`, `content`, `indent`, `join`, `key_at`, `open_flow_line`, `split`, `Line`, `closing_quote`, `dash_at`, `file_eol`, `flow_end`, `insert_after`, `prelude`, `several_documents`) moves unchanged to a crate-private `yaml_lines.rs`, used by `pinned.rs` and `queries_q.rs`; `yaml_text.rs`'s header comment stops naming the file |
| tests and fakes | `app/ui/test/fake-presets.ts` (deleted); `fake-core.ts`: the `graph_presets_get` / `graph_presets_apply` handlers, the read-only list entry, `__teggPresets`, the handle's `presetCalls()` and `presetsFail()`; `app/ui/test/phone-writes.ts`: both names; `tests/fixtures/graph-presets/expected/`, `expected-gr/` and the README's expected-file rows (`Fixture-Change:`, D-2930) |

After GP, the Android command list: `commands::ANDROID` = AND-5a's list without `graph_presets_get`; RA2 group O
(not in this version) = `graph_among`, `index_related`, `trash_delete`, `trash_empty`; neither preset name is in
`DESKTOP`, `ANDROID`, `ANDROID_ONLY`, any group, the refused list, `WRITE_COMMANDS`, a capability or a handler. Invoking
either from a webview answers Tauri's "command not found" error (the fake core: `Io`, `fake core: unknown command …`).

### 20.8 Strings (R256; NFR-OTH-02 AC-35)

- New: `graph.panel.lessDepth` `Less depth`; `graph.panel.moreDepth` `More depth`; `graph.panel.depthValue`
  `Depth {depth}`; `graph.panel.typesHidden` `{ one: '{count} type hidden', other: '{count} types hidden' }` (plural
  by `Intl.PluralRules`, D-133; `{count}` formatted with the region's grouping).
- Reused: `graph.depth`, `graph.filtersButton`, `graph.panel.filtersNote`, `graph.types*`, `graph.sizeByLinks`,
  `graph.centerHere`, slice P's `preview.open`, `preview.close`, `graph.preview.connections`, the D-982 phrases.
- Removed: every `graph.preset.*` key, `cmd.graph.applyPreset`, `cmd.graph.savePreset`, `cmd.graph.updatePreset`,
  `cmd.graph.revertPreset`, `cmd.graph.renamePreset`, `cmd.graph.deletePreset`, `graph.panel.trigger`,
  `graph.panel.triggerHidden`, `graph.preview.empty`, `graph.preview.emptyNote`, `graph.preview.emptyHover`,
  `graph.preview.emptyHoverNote`, `graph.preview.emptyOff`, `graph.preview.emptyOffNote`, and `cmd.phone.graph.preset`
  (AF-1). Kept: `graph.panel.filters` `Depth and filters` (the phone's sheet), `graph.preview.label` `Preview` (the
  phone's preview sheet).

### 20.9 Fake core, test hooks and fixtures

- **Canvas size.** Window: `page.setViewportSize` (1,440 × 980; 1,200 × 900; 800 × 500). Sidebar: the
  `view.toggleSidebar` control. Panel: drag the `separator` `Resize panel` (`.panel-resizer`; FR-UX-02 AC-19), its
  ←/→ keys (16 px steps), or the start option's stored `rightPanel.width` (`panelUi({ width })`). The canvas's box is
  `[data-graph-canvas]` (full view `.graph-canvas`, panel `.graph-panel-canvas`, phone `.phone-graph-canvas`).
- **Layout reading.** `[data-node-mark]`, `[data-graph-label][data-label-shown="true"]` and `[data-graph-canvas]` by
  `getBoundingClientRect()` (screen); layout units from each `g[data-graph-node]`'s `translate(x y)` inside the content
  group (centre at (0, 0)); the camera from `svg[data-zoom]`; the laid-out size from `svg[data-layout-size]`.
- **Marks.** `core.perfMarks()`: `graph-ready` (first paint, §20.4.5) and the new `graph-relayout` (§20.4.7). Both are
  in the panel, the full view and (`graph-ready` only) the phone.
- **Timing.** The relayout timer, the hover delay and grace are window timers and the glide uses
  `requestAnimationFrame` / `performance.now()`, so Playwright's `page.clock` drives them; Reduce motion by
  `page.emulateMedia({ reducedMotion: 'reduce' })`.
- **No `graph.yml` access (L5).** `core.calls()` (every IPC call with its arguments), `core.writes()`,
  `core.writesTo()`, `core.files()['.tegg/graph.yml']`, `core.uiState()`; AC-46 (3) compares the `cmd` sequence of a
  session with each fixture file against the same session without one. `core.setFile('.tegg/graph.yml', …)` and
  `setFile('.tegg/graph 2.yml', …)` emit `vault:changed` as for any path (FR-SYN-03 AC-50).
- **Unknown command.** `page.evaluate(() => window.__TAURI_INTERNALS__.invoke('graph_presets_get'))` (L5, the fake's
  `invoke`) rejects; on the device (LA) through the APK's test bridge as AR-03 AC-10 does.
- **Helpers** (`app/webkit/graph-helpers.ts`, `graph-panel-helpers.ts`; kept exports unchanged): `stepper(page)`,
  `lessBtn(page)`, `moreBtn(page)`, `depthStatus(page)`, `filtersBtn` (panel scope), `filtersPill(page)`,
  `filtersDialog(page)`, `previewDialog(page)` (`dialog` named `/^Preview: /`), `canvasBox(page, at?)`,
  `zoomOf(page, at?)`, `fillOnScreen(page, at?)`, `writeTricitka(files)`; removed: `expectedText`, `expectedGrText`,
  `presetWrites`, the `trigger` / `depthRadios` / `depthRadio` locators (with the tests that used them). `presetsText`,
  `presetsVault`, `GRAPH_YML`, `graphYml` stay (inputs of the T1 checks; test code isn't product source).
- **Třicítka** (graph.md part five): `writeTricitka` adds `Pages/Třicítka/Třicítka.md` (title `Třicítka`, a body
  linking the 29 pages) and `Pages/Třicítka/Body porady o plánu NN.md` (`NN` = `01`…`29`, each title exactly 22
  graphemes) to the vault's files; `app/test/graph-data.ts` gains the same for L1 and a directory writer for L6. Never
  committed; the fixture README gets the section "Třicítka (slice GP)".
- **L6** (`TEGG_TEST=1`): `ui-state.json` seeded with `graph.full` / `graph.panel` holding `preset`; `.tegg/graph.yml`
  copied from an input; SHA-256, size, mtime (ns) and inode by `app/e2e/helpers/external.ts`; the helper process for
  outside changes as part two; keys only to Tegg (D-799).

### 20.10 Test layout (graph.md part five's proposal)

| Layer | File | Criteria |
| --- | --- | --- |
| L1 (static) | `app/test/graph_gp_static.ac.test.ts` | FR-GRP-02 AC-46 (1): no `graph.yml` and no `graph_presets` in any file under `app/ui/src/`, `app/src-tauri/src/`, `crates/*/src/`; `presets.ts`, `PresetControl.tsx` absent |
| L1 / L2 | `app/test/graph_gp_model.ac.test.ts` | FR-GRP-01 AC-67 (`stepDepth`), AC-69 and AC-70 (`layout`, `ringRadii`, `fillOf` with the real d3-force on the golden results and Třicítka), AC-71 (footprints; L2 fast-check of §20.4.3 rule 9), AC-72 (1) (determinism per size; `glide`, `RELAYOUT_DELAY`, `GLIDE_MS`); FR-GRP-02 AC-44 (`hiddenTypeCount`), AC-48 (5) (`nextGraphState` drops `preset`); FR-SYN-03 AC-50 (`graphRelevant`) |
| L1 | `app/test/graph_gp_catalog.ac.test.ts` | NFR-OTH-02 AC-35 (keys, plurals, the Czech test catalog); FR-UX-03 AC-68 (1)…(3) and FR-GRP-02 AC-45 (3) (the registry; the phone's list); FR-UX-05 AC-37 (tokens) |
| L4 | `app/src-tauri/tests/ac_graph_gp_commands.rs` | AR-03 AC-18; FR-GRP-02 AC-46 (2) (the lists of §20.7, both handlers, `build.rs`, the capability files) |
| L5 | `app/webkit/graph_panel_gp.ac.test.ts` | FR-GRP-01 AC-67, AC-68; FR-GRP-02 AC-44, AC-45 (panel); FR-UX-03 AC-68 (2), (4), AC-69 (1)…(4); FR-UX-08 AC-41 (1), (2), (4); FR-UX-05 AC-37, NFR-OTH-02 AC-35 (panel parts) |
| L5 | `app/webkit/graph_gp_preview.ac.test.ts` | FR-GRP-01 AC-73; FR-GRP-03 AC-14; FR-GRP-06 AC-17…AC-19; FR-LNK-12 AC-24, AC-25; FR-UX-03 AC-69 (5); FR-UX-08 AC-41 (3), (4); FR-UX-05 AC-37, NFR-OTH-02 AC-35 (full-view parts) |
| L5 | `app/webkit/graph_gp_layout.ac.test.ts` | FR-GRP-01 AC-69…AC-72; FR-GRP-05 AC-13, AC-14 |
| L5 | `app/webkit/graph_gp_state.ac.test.ts` | FR-GRP-02 AC-45 (full view), AC-46 (2), (3), AC-48 (1), (2), (4), (5); FR-SYN-03 AC-50; FR-SYN-06 AC-66 (write count 0); FR-STO-07 AC-21 (1), (2); FR-FMT-07 AC-45 (the fake's write log) |
| L5p | `app/webkit/phone_graph_gp.ac.test.ts` | FR-GRP-02 AC-47 (1)…(5); FR-SYN-06 AC-67; FR-UX-03 AC-68 (1) (phone); NFR-OTH-02 AC-35 (phone keys) |
| L6 | `app/e2e/graph_gp.ac.test.ts` | FR-GRP-02 AC-46 (4), AC-48 (relaunch); FR-SYN-03 AC-50 (helper process); FR-SYN-06 AC-66; FR-STO-07 AC-21 (3); FR-FMT-07 AC-45 (Mac); FR-UX-03 AC-69 (1)…(3) |
| LA | `app/e2e-android/android_graph.ac.test.ts` (new cases) | FR-GRP-02 AC-47 (5), AC-48 (6); FR-SYN-06 AC-67; FR-STO-07 AC-21 (4); FR-FMT-07 AC-45 (phone); AR-03 AC-18 (device) |
| XC | the existing `android-check` step | AR-03 AC-18 (compiles) |
| manual | `qa/manual/` | FR-GRP-05 AC-15, FR-UX-08 AC-42 |

Part five proposed the L0 rule as a `tools/qa` check; the repo's source rules are static L1 tests
(`app/test/static_*.ac.test.ts`, run by `app-ui-test`), so `graph_gp_static` needs no new gate step and no
`tools/qa/CONTRACT.md` change. No new `qa.config.json` step: every file falls under the app, webkit, e2e, android-e2e
and cargo steps.

### 20.11 Existing tests GP changes or deletes

Each change goes in a build commit with the trailer (D-2932):

`AC-Test-Change: slice GP removes graph presets, puts the full view's preview in a popover and adds the panel's depth stepper (D-2911…D-2915); approved-by: owner`

Fixture changes use `Fixture-Change: slice GP no longer reads or writes .tegg/graph.yml (D-2913, D-2930)`. The test
author confirms the list with `./verify coverage` before the build. By file (graph.md part five's table):

| File | Delete (retired criteria) | Change |
| --- | --- | --- |
| `app/webkit/graph_presets.ac.test.ts` | the file: FR-GRP-02 AC-11…AC-24, FR-SYN-03 AC-22, AC-24, FR-SYN-06 AC-40, FR-FMT-12 AC-7, FR-UX-03 AC-29 | `fr_ux_03_ac28_*` moves to `app/webkit/graph_keyboard.ac.test.ts` (depth and `Recenter` commands only) |
| `app/webkit/graph_panel_presets.ac.test.ts` | the file: FR-GRP-02 AC-26…AC-33, FR-SYN-03 AC-25, FR-SYN-06 AC-41 | `fr_grp_01_ac45_*` moves to `app/webkit/graph_panel.ac.test.ts` (no preset; the popover in the full view) |
| `app/test/graph_presets.ac.test.ts`, `app/e2e/graph_presets.ac.test.ts`, `app/e2e/graph_panel_g3.ac.test.ts` | the files (every test retired) | — |
| `crates/tegg-core/tests/ac_graph_presets.rs`, `ac_graph_presets_gr.rs`, `ac_graph_presets_props.rs`, `graph_presets_setup/mod.rs` | the files (FR-GRP-02 AC-13…AC-21, AC-39, AC-40, FR-SYN-02 AC-8, FR-SYN-03 AC-22…AC-24, FR-FMT-07 AC-27, AC-43, FR-FMT-12 AC-7, NFR-POR-01 AC-3, FR-STO-06 AC-1) | — |
| `crates/tegg-core/tests/bug_qag3_graph_yml.rs`, `bug_l6_fr_grp_02_external_graph_yml_change_is_reported.rs`, `app/test/regress/bug_qag3_fake_presets.test.ts`, `app/webkit/bug_qag3_fr_grp_02_rename_matches_by_name_key.test.ts` | the files (regressions of removed code) | `app/webkit/bug_108_fr_grp_02_preset_click_right_after_pointer_move.test.ts` deleted too; `bug_qag3p_fr_ux_03_alert_expiry_keeps_the_users_focus.test.ts`: deleted if it only drives the preset alert, else its preset steps go; `bug_qag3p_fr_grp_01_hover_hand_over_uses_current_centre.test.ts`, `bug_qag3p_nfr_oth_02_list_rows_checked_in_pseudo_locale.test.ts`: kept unchanged (they use no preset, column or trigger locator) |
| `app/test/graph_preview.ac.test.ts`, `app/webkit/graph.ac.test.ts` | `fr_grp_06_ac1_*` | `graph.ac.test.ts`: FR-GRP-01 AC-12, AC-27; FR-GRP-03 AC-1, AC-5; FR-GRP-06 AC-2, AC-4; FR-UX-03 AC-20; NFR-OTH-02 AC-12 (the popover, no column) |
| `app/test/graph_gr_model.ac.test.ts`, `app/webkit/graph_gr.ac.test.ts`, `graph_panel_gr.ac.test.ts`, `app/e2e/graph_gr.ac.test.ts` | `fr_grp_02_ac38_*`…`fr_grp_02_ac41_*`, `fr_fmt_07_ac43_*` | FR-GRP-01 AC-52 (ellipse), AC-55 (4), AC-56; FR-GRP-02 AC-36; FR-GRP-05 AC-8 (4); FR-SYN-06 AC-62; FR-UX-03 AC-64; NFR-OTH-02 AC-31 |
| `app/test/graph_layout.ac.test.ts` | — | FR-GRP-01 AC-20's ring check (AF-3) |
| `app/webkit/graph_live.ac.test.ts`, `graph_v094.ac.test.ts`, `graph_hover.ac.test.ts`, `graph_keyboard.ac.test.ts`, `app/test/graph_keyboard.ac.test.ts` | `fr_lnk_12_ac10_*` | FR-GRP-01 AC-21, AC-47, AC-48; FR-GRP-06 AC-5, AC-11, AC-12; FR-LNK-12 AC-9, AC-11, AC-12, AC-21; FR-UX-03 AC-24, AC-26, AC-27 |
| `app/webkit/graph_panel.ac.test.ts`, `graph_panel_live.ac.test.ts`, `app/test/graph_panel_model.ac.test.ts`, `app/e2e/graph_panel.ac.test.ts` | — | FR-GRP-01 AC-28, AC-31, AC-35, AC-37, AC-38, AC-42, AC-43; FR-GRP-02 AC-7, AC-8; FR-NAV-05 AC-2; FR-UX-03 AC-21; NFR-OTH-02 AC-13 (graph-panel.md) |
| `app/webkit/graph_panel_hover.ac.test.ts`, `graph_panel_keyboard.ac.test.ts`, `app/test/graph_panel_g3.ac.test.ts`, `graph_panel_catalog.ac.test.ts` | `fr_ux_03_ac38_*` | FR-LNK-12 AC-16; FR-UX-03 AC-35…AC-37; NFR-OTH-02 AC-15 (graph-panel-g3.md) |
| `app/webkit/graph_themes.ac.test.ts`, `graph_themes_g3.ac.test.ts`, `graph_panel_themes_g3.ac.test.ts`, `app/test/graph_catalog.ac.test.ts`, `graph_catalog_g3.ac.test.ts`, `graph_gr_catalog.ac.test.ts` | — | FR-UX-05 AC-15, AC-17, AC-18; FR-UX-03 AC-20, AC-28; NFR-OTH-02 AC-12, AC-14, AC-15, AC-31 |
| `app/webkit/phone_graph.ac.test.ts`, `phone_graph_sheets.ac.test.ts`, `phone_graph_quality.ac.test.ts`, `phone_graph_touch.ac.test.ts`, `app/test/phone_graph.ac.test.ts` | android-graph.md FR-GRP-02 AC-43 | android-graph.md FR-GRP-02 AC-42, FR-UX-04 AC-14, FR-UX-03 AC-67, AR-03 AC-17, FR-UX-05 AC-36, NFR-OTH-02 AC-34, FR-SYN-06 AC-65, FR-STO-07 AC-20 |
| `app/e2e-android/android_graph.ac.test.ts`, `android_graph_sync.ac.test.ts`, `android_shell.ac.test.ts`, `app/src-tauri/tests/ac_android_graph.rs`, `ac_android_commands.rs`, `app/test/android_platform.ac.test.ts`, `android_edit.ac.test.ts`, `android_phone.ac.test.ts`, `app/webkit/phone_edit_quality.ac.test.ts`, `phone_quality.ac.test.ts` | — | android-graph.md AR-03 AC-17, FR-SYN-06 AC-65, FR-STO-07 AC-20, FR-SYN-03 AC-49; android-shell.md AR-03 AC-9, AC-10; android-edit.md AR-03 AC-15, FR-UX-03 AC-60 (names leave the lists) |
| `app/webkit/previews_v094_default.ac.test.ts`, `previews_cards.ac.test.ts`, `app/e2e/previews_v094.ac.test.ts`, `app/webkit/bug_112b_…` | — | previews.md FR-SYN-06 AC-42 (`graph_presets_apply` leaves the write list), FR-LNK-10 AC-18 (the full view's popover) |

### 20.12 Contract points (GP; decided D-2933, D-2934, BRD v1.390)

| # | Question | Options | Recommendation |
| --- | --- | --- | --- |
| CP-1 | **The full view's popover when neither side of the mark has 380 px** (D-2926 says "never covering the mark"; at 800 × 500 with the sidebar closed, a node near the canvas's middle has about 360 px on each side). | (a) Open on the side with more room, narrowed to that room (8 px from the mark and from the window), never below 280 px; below that, clamp 8 px inside the window (it may then cover the mark). (b) Keep slice P's clamp: 380 px, shifted inside the window, covering the mark. (c) Narrow down to any width. | **(a)**: the mark stays visible at every supported window size, and the stored width (D-922) isn't changed by it. **Decided (a), D-2933** (§20.3.2). |
| CP-2 | **`Fit to screen` in the full view.** D-985's fit zooms up to 400 % to fit the drawing; with GP's layout the drawing already fills the room at 100 %, so Fit gives 100…104 % depending on the labels, and FR-GRP-05 AC-13 asks for exactly 100 % "after `Fit to screen`". | (a) `Fit to screen` returns to the first-paint camera (§20.4.5: ≤ 100 %, the centre at the canvas's centre), as the panel's `0` (D-1133). (b) Keep D-985's fit; AC-13's "after `Fit to screen`" clause is dropped. | **(a)**: one meaning of "fit" in both views, and it is what AC-13 asks. **Decided (a), D-2934** (§20.4.5). |

Contract choices (no owner decision needed): the full view anchors the popover to the mark and reuses GR-2's `beside`
placement rather than a new mode; slice P keeps its `'column'` host for FR-LNK-10 AC-16; `repositionPreview` is one new
store export; the layout's room rule replaces the panel's `bounds` / `squeeze` in every view, so the first-paint camera
is 100 % by construction; the camera resets on a centre, depth or filter change in the full view as in the panel; live
updates ignore `.tegg/` paths outside `.tegg/types/`; the core's YAML line scanner keeps its code under a new module
name; the L0 rule is a static L1 test; the stepper's `data-command`s are control ids.

### 20.13 AC fix points (GP; accepted as proposed, D-2935, BRD v1.390; applied to graph.md part five)

| # | Where | Problem | Proposed wording |
| --- | --- | --- | --- |
| AF-1 | graph.md R255 (commands row), R256 (removed keys), FR-UX-03 AC-68 (1) | The phone's own preset commands `phone.graph.preset` and `phone.graph.preset:<n>` (title key `cmd.phone.graph.preset`, `Graph: Choose a preset`) aren't named; "no `graph.preset.*` id" doesn't cover them. | R255: "… `graph.preset.*`; the phone's `phone.graph.preset` and `phone.graph.preset:<n>`"; R256 removed keys add `cmd.phone.graph.preset`; AC-68 (1): "The registry has no `graph.preset.*` id; the phone's command list has none and no `phone.graph.preset` or `phone.graph.preset:<n>`." |
| AF-2 | graph.md R254 "Ring", FR-GRP-01 AC-69 (last sentence), FR-GRP-05 AC-14 | With `rx`, `ry` from the canvas only, `rx` must leave room for the widest possible label (22 graphemes, about 140 px), so in the panel's 236 px room `rx` ≈ 48 px. Plán's ring then puts Zápis z porady and Zaplatit fakturu (k = 1 and 8, ±50° from the top) on one row about 62 px apart, while their labels need about 85 px: one hides, and AC-14 (every depth-1 label at 288 px) fails. Radii from the ring's own footprints give `rx` ≈ 75 px (about 96 px apart), which fits. | R254 Ring: "`rx` and `ry` follow the canvas's width and height less the widest depth-1 footprint (mark and label box), times a fixed share when deeper nodes are drawn; they don't depend on the count". AC-69 last sentence: "… the neighbours sit on the ellipse of AC-70 (one `rx`, one `ry`, ± 1 px) and the radii are those `ringRadii` gives for that canvas and those footprints (the same rule as with 5 or more nodes)". D-2922's "keeps the radii it would have with 5" holds: the count is not an input. |
| AF-3 | graph.md part five, "Existing criteria GP retires or changes" | FR-GRP-01 AC-20 is listed as not changing, but its L1 test (`app/test/graph_layout.ac.test.ts`) checks the re-spaced ring of 10 by equal distance from the centre (R245's circle), which R254's ellipse breaks. | Add a row: "FR-GRP-01 AC-20 (the ring of 10 after Osamělá joins: equal distance) — changed: on R254's ellipse, same `rx` and `ry` (± 1 px) — D-2912 — FR-GRP-01 AC-70 (5)". |

## 21. Slice GL: the graph's layout

Interfaces of slice GL for the test author (D-61) and the build. ACs: `docs/acceptance/graph.md` part six (R257…R259;
FR-GRP-01 AC-74…AC-80, FR-GRP-05 AC-16, AC-17, NFR-PERF-11 AC-6, and the table "Existing criteria GL retires or
changes"). Decisions: D-2944…D-2946 (plan `docs/archive/plans/gl-graph-layout-plan.md`), D-2947…D-2959 (BRD v1.401),
D-2960…D-2968 (BRD v1.402). No board: GL changes where nodes are placed, not how they look. Fixtures
`tests/fixtures/vaults/graph/` (unchanged), the overlay `tests/fixtures/vaults/graph-hubs/` with its runtime sets
**Souhvězdí** and **Přístav** (its README), and the golden file of §21.8.

**Status: approved** (CP-1…CP-4 → D-2969…D-2972, BRD v1.403, owner 2026-12-11: "Accept all"); before: CP-1…CP-4 (§21.11) open; each section that depends on one follows its recommendation and names
it. **§21.12** (tags as nodes, D-2981…D-2991, added 2026-12-12) is approved (CP-5…CP-7 → D-2992…D-2994); it changes how tag
nodes look, so "no board … not how they look" and §21.6's "no change to … marks" hold for object nodes only. Where this section and the ACs disagree, the ACs win and this section is corrected first.

GL adds **no IPC command, no event, no string and no stored state**, and writes nothing: positions are computed and
stored nowhere (FR-GRP-01 AC-72 (5)). It changes two pure modules (`graph/room.ts`, `graph/layout.ts`), one data
attribute pair on the canvas, and the built bundle's `EXPOSED` list. The panel, the full view and the phone's graph
page call `layout()` as before; the type-page Graph display (`ViewGraph`, `graph/layoutAmong.ts`) is untouched
(D-2955): `ringRadius`, `RING_MIN`, `seeded`, `separate`, `Point` and `SimNode` keep their meaning for it.

### 21.1 What this section supersedes

| Place | Now |
| --- | --- |
| §20.4.1 `ringRadii(room, ring, deeper)` and its comment "the radii don't depend on the count" (AF-2, D-2935) | §21.2: `ringRadii(room, ring, deeper, o)` returns the natural radius, the caps and the capped, aspect-limited radii (D-2944, D-2960) |
| §20.4.3 rule 4 (the ring from the canvas's sides; a live update keeps `rx`, `ry`) | §21.4.2 (natural radius, caps, aspect, heavy slots) and §21.4.6 (a live update takes a fresh layout's ring, D-2958, D-2962) |
| §20.4.3 rule 6 (d3-force with the opts' `distance` / `charge`) | §21.3, §21.4.3: 0.13.1's forces without a heavy node, R258's forces in hub mode (D-2951…D-2954) |
| §20.4.3 rule 7 (the fill step to the room) | §21.4.4: to the capped room, with the fallback to the room (D-2949, D-2966, D-2967) |
| §20.4.3 rule 10 (the fill measure with ≥ 5 nodes; the 288 px ring-only 0.75 width rule, D-2939) | §21.4.5: no fill measured up to 14 drawn nodes; above 14 R257's Fill row |
| §20.4.3's closing paragraph ("`RING_SHARE`, `distance`, `charge` … may be tuned in this section") | §21.5: R259's tunables are named constants; a change is a code change with its tests (R259) |

§20.4.3 rules 1…3, 5, 8, 9 and 11, §20.4.4…§20.4.7 hold unchanged, read with the room of §21.4.4 (below a 260 px canvas
width rule 3 binds the height only, D-2956, D-2966).

### 21.2 `graph/room.ts` (pure; L1, L2)

New exports, and the changed `ringRadii`. All lengths are layout units (px at 100 %); rectangles are in the frame they
are given in (the layout passes the centre's frame, D-2940).

```ts
/** R259, D-2947: ringMin = clamp(RING_MIN_SHARE × the canvas's shorter side, RING_MIN_LO, RING_MIN_HI). */
export const RING_MIN_SHARE = 0.25;
export const RING_MIN_LO = 90;
export const RING_MIN_HI = 140;
/** R259, D-2948: the box gap between adjacent depth-1 footprints and between each and the centre's. */
export const LABEL_CLEAR = 8;
/** R259, D-2944, D-2949: the longer side (or radius) at most ASPECT_MAX × the shorter. */
export const ASPECT_MAX = 1.4;
/** D-2956, D-2966: below this canvas width (px) the width doesn't bind. */
export const NARROW_WIDTH = 260;
// RING_SHARE = 0.75 is kept (R259): now the caps' share when deeper nodes are drawn, not the ring's size.

/** ringMin for a canvas (D-2947): 90 at 260 × 600, 93 at 372 × 1,250, 113 at 452 × 600, 140 at 900 × 640, 103 at
 *  412 × 915 (R259). */
export function ringMin(size: { width: number; height: number }): number;

/** The box gap of two rectangles (graph.md part six): max(b.l − a.r, a.l − b.r, b.t − a.b, a.t − b.b). */
export function boxGap(a: Rect, b: Rect): number;

/** R257's capped room for a room of a canvas of `size`: centred on the room's centre, its longer side cut to
 *  ASPECT_MAX × its shorter side. When the room's longer side is already ≤ ASPECT_MAX × its shorter, it returns `room`
 *  itself (the same numbers: §21.8's golden positions depend on it). Below NARROW_WIDTH (`size.width < 260`): the
 *  room's height tall and that height ÷ ASPECT_MAX wide, centred, wider than the room when the room is narrower
 *  (D-2966). */
export function cappedRoom(room: Rect, size: { width: number; height: number }): Rect;

/** Whether, with the depth-1 footprints `ring` at angles θk = −90° + k·360°/n on the ellipse (rx, ry) around the
 *  centre at (0, 0), every two adjacent footRects (k, k+1 mod n; for n = 2 the one pair) have a box gap ≥ LABEL_CLEAR
 *  (− 0.01), and, when `centre` is given, every footRect has a box gap ≥ LABEL_CLEAR from the centre's footRect at
 *  (0, 0). `ring` is in slot order (§21.4.2 step 1). */
export function ringClear(ring: Footprint[], rx: number, ry: number, centre?: Footprint): boolean;

/** The natural radius (R257, D-2944, D-2948): the smallest r ≥ `lower` with ringClear(ring, r, r, centre). `lower` is
 *  max(ringMin, h × HUB_ARC / 2π) (§21.4.2). Found by doubling from `lower` (at most to 100,000) and bisecting to
 *  0.01 px; ringClear is monotone in r (the offsets between boxes grow linearly with r). */
export function naturalRadius(ring: Footprint[], centre: Footprint, lower: number): number;

export type RingRadii = {
  r: number;      // the natural radius
  capX: number;   // Infinity below NARROW_WIDTH (D-2956)
  capY: number;
  rx: number;     // the radii the layout uses
  ry: number;
};
/** R257's Ring, Natural radius, Caps and Aspect rows for the depth-1 footprints `ring` in slot order (§21.4.2).
 *  `room` is the room (not the capped room). Replaces §20.4.1's signature; GP's floor `grow()` on marks goes (its job is
 *  done by the natural radius on footprints). */
export function ringRadii(room: Rect, ring: Footprint[], deeper: boolean,
  o: { centre: Footprint; lower: number; size: { width: number; height: number } }): RingRadii;
```

`ringRadii` computes, in this order (± 0.01 px):

1. `r = naturalRadius(ring, o.centre, o.lower)`.
2. **Caps**, 0.13.1's values: `capX = (room width / 2 − max over ring of max(w, lw) / 2) × s`, `capY = (room height / 2 −
   max over ring of max(top, bottom + lbelow)) × s`, with `s = RING_SHARE` when `deeper`, else 1; each at least 0.
   `capX = Infinity` when `o.size.width < NARROW_WIDTH` (D-2956).
3. `rx = min(r, capX)`, `ry = min(r, capY)`. Neither cap shortened a radius → a circle, done.
4. **Aspect**: the longer of `rx`, `ry` becomes min(itself, `ASPECT_MAX` × the shorter).
5. **Labels first** (D-2960): if a cap shortened a radius in step 3 and `ringClear(ring, rx, ry)` (adjacent pairs only,
   no centre) is false, the **other** radius (the one no cap shortened; if both were capped, the one step 4 shortened)
   grows to the smallest value in [its step-4 value, its cap] at which `ringClear(ring, rx, ry)` holds (bisection to
   0.01 px; monotone in that radius), or to its cap if none does (then R243's priority rule hides labels). It may pass
   `ASPECT_MAX`.

Kept: `ROOM_MARGIN`, `FILL_MIN`, `FILL_FROM`, `RING_SHARE`, `RELAYOUT_DELAY`, `GLIDE_MS`, `Rect`, `Footprint`,
`textWidth`, `LABEL_BELOW`, `footprint`, `markRect`, `labelRect`, `footRect`, `roomOf`, `fillOf`, `glide`, with their
§20.4.1 meaning. `fillOf(boxes, canvas, margin)` measures against any rectangle: a test passes the capped room (moved
to the canvas's coordinates) with margin 0 for R257's Fill row without the fallback, the canvas with the view's margin
after it.

### 21.3 `graph/layout.ts`: heavy nodes and the force configuration (pure; L1, L2)

```ts
/** R259, D-2951: heavy = drawn degree ≥ HEAVY_MIN_LINKS and among the first max(1, ⌈HEAVY_SHARE × (N − 1)⌉). */
export const HEAVY_MIN_LINKS = 6;
export const HEAVY_SHARE = 0.1;
/** R259, D-2952: repulsion × min(CHARGE_MAX, √d) in hub mode. */
export const CHARGE_MAX = 4;
/** R259, D-2952: link length factors and strengths in hub mode; LINK_STRENGTH is 0.13.1's strength of every link. */
export const HUB_LINK = 2.5;
export const LEAF_LINK = 0.6;
export const LEAF_STRENGTH = 0.9;
export const LINK_STRENGTH = 0.6;
/** R259, D-2953: HUB_ARC = HUB_ARC_SHARE × distance per heavy depth-1 node (308 px full view, 158.4 px panel). */
export const HUB_ARC_SHARE = 2.2;

/** Each drawn node's drawn degree: the model's edges whose both ends are drawn nodes (one per pair, D-902), counted at
 *  both ends. Not the vault-wide `node.degree` (R121, D-975). */
export function drawnDegrees(model: GraphModel): Map<NodeKey, number>;

/** R258 Heavy (D-2951): the non-centre nodes sorted by drawn degree descending, ties by R121's order (depth, vault-wide
 *  degree descending, sort key); the first q = max(1, ⌈HEAVY_SHARE × (N − 1)⌉) of them (N = model.nodes.length, the
 *  centre included); of those, the ones with drawn degree ≥ HEAVY_MIN_LINKS. Returned in that sorted order. The centre
 *  is never in it and takes no place in q. Empty for N ≤ 1. */
export function heavyNodes(model: GraphModel): NodeKey[];

export type ForceLink = { a: NodeKey; b: NodeKey; distance: number; strength: number };
/** The simulation's settings for a model and options (R258; FR-GRP-01 AC-76 (3), (4), AC-78 (1), (3)). */
export type ForceConfig = {
  hubMode: boolean;                 // heavyNodes(model).length > 0 (D-2954)
  heavy: NodeKey[];                 // heavyNodes(model)
  distance: number;                 // the view's base (opts.distance ?? 140)
  charge: number;                   // the view's base (opts.charge ?? −520)
  strength: Map<NodeKey, number>;   // many-body strength per node
  links: ForceLink[];               // in the model's edge order, `a`/`b` as the edge's ends
  collide: Map<NodeKey, number>;    // collide radius per node: collideRadius(n, scale), unchanged
  ticks: number;                    // ticksFor(N), unchanged
};
export function forceConfig(model: GraphModel, opts?: LayoutOpts): ForceConfig;
```

`forceConfig`'s values:
- **Hub mode off**: every `strength` = `charge`; every link `distance`, `LINK_STRENGTH`. This is 0.13.1's simulation
  (D-2954).
- **Hub mode on**: `strength(n) = charge × min(CHARGE_MAX, √max(1, d(n)))`; a link whose two ends are heavy, or the
  centre and a heavy node: `HUB_LINK × distance`, `LINK_STRENGTH`; else a link with an end of drawn degree 1:
  `LEAF_LINK × distance`, `LEAF_STRENGTH`; else `distance`, `LINK_STRENGTH`. (A heavy node has degree ≥ 6, so the two
  special cases never meet.)
- The simulation of §21.4.3 is built from exactly this object (`forceManyBody().strength(n => strength.get(n.key))`,
  `forceLink(...).distance(l => …).strength(l => …)`, `.distanceMax(500)`, collide `strength(1).iterations(3)`), so a
  test of `forceConfig` tests what runs. d3 reads the accessors once at initialisation (no per-tick cost, plan §6).

### 21.4 `layout()` (L1 with the real d3-force; L5, L5p, L6, LA through the views)

#### 21.4.1 Signature and the report

```ts
export type LayoutOpts = {
  distance?: number;               // default 140; the panel 72
  charge?: number;                 // default −520; the panel −150
  scale?: 'full' | 'panel';        // default 'full'
  margin?: number;                 // default ROOM_MARGIN[scale]
  /** Tests only (FR-GRP-01 AC-75 (3), NFR-PERF-11 AC-6): 'auto' (default) runs the fallback when §21.4.4 says so;
   *  'never' keeps the capped room even when a label loses its room; 'always' runs the fill step and `settle` a second
   *  time against the room even when not needed. No product caller passes it. */
  fallback?: 'auto' | 'never' | 'always';
};
/** Which room the fill step used (R257 Fill, D-2967): 'none' when no fill step ran (≤ 14 drawn nodes, fewer than
 *  FILL_FROM, or a layout with `previous` that keeps a node); 'capped' when it filled the capped room and kept it;
 *  'room' when the fallback re-filled against the room. */
export type LayoutFill = 'none' | 'capped' | 'room';
export type LayoutInfo = {
  fill: LayoutFill;
  hubMode: boolean;
  heavy: NodeKey[];                               // heavyNodes(model)
  ring: (RingRadii & { slots: NodeKey[] }) | null; // ≤ 14 drawn nodes with a depth-1 node: the radii and the slot order
  hubRing: { radius: number; slots: NodeKey[] } | null; // > 14, fresh, h ≥ 2 heavy depth-1 nodes: before the fill step
};
export function layoutWithInfo(model: GraphModel, size: { width: number; height: number },
  previous?: Map<NodeKey, Point>, opts?: LayoutOpts): { positions: Map<NodeKey, Point>; info: LayoutInfo };
/** Unchanged signature: `layoutWithInfo(…).positions`. */
export function layout(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>,
  opts?: LayoutOpts): Map<NodeKey, Point>;
```

`GraphPage`, `GraphPanel` and `PhoneGraphPage` call `layoutWithInfo` (same arguments as their `layout` calls today, no
new option; the phone passes none, D-2947) and draw `info` on the canvas's `svg` (through `GraphCanvas`'s `svgAttrs`):
`data-layout-fill="none|capped|room"` and `data-hub-mode="on|off"`, both for the positions currently drawn (set when the
positions commit, with `data-layout-size`). Rings and positions are in canvas coordinates; `info.ring` and
`info.hubRing` radii are lengths.

#### 21.4.2 Up to 14 drawn nodes (the ring; R257, R258)

With N ≤ 14 (`markMode(N) === 'tile'`), in the centre's frame (D-2940):
1. **Slots** (R257 Order): the depth-1 nodes in R121's order; with `h` ≥ 2 heavy depth-1 nodes (`heavyNodes` ∩ depth 1,
   in R121's order) they take slots ⌊j·n/h⌋, j = 0…h−1, and the others fill the free slots in R121's order; with h ≤ 1
   R121's order. Slot k is at θk = −90° + k·360°/n.
   Slice GC (D-3444): when links cross in that order, `uncrossed` swaps and moves single nodes while each step leaves fewer
   crossings (a link between two ring nodes also crosses the centre's links on its shorter side; one between opposite slots runs
   through the centre and counts as crossing them); the result is the slot order. Of its turns and mirror images, which cross as
   little, the one is taken in which the most names show (R243's plan at scale 1, D-3404's shift) and none covers a mark, then
   one clearly smaller; else R121's first node stays at the top, clockwise. While a name would stay hidden, two nodes also change
   places or one moves, where that crosses no more links. Without crossing links R121's order stays as it is.
   D-3590: when links still cross in that order, `belowLines` (`graph/untie.ts`) moves each ring note whose link to the centre is
   crossed towards the centre, within 0.45 of a slot of its direction, below the line; then also the line's ends along the
   ring. Tried for up to three orders with few crossings (`sinkable`; the usual one among them where it is as good), each turned and mirrored, on the ring
   and on one 1.25, 1.5 and 1.8 times as large (within its caps and `ASPECT_MAX`; on a narrow canvas up to 2.4 times as tall
   as wide): RING_PLANS of them with a little work, the RING_AGAIN best with more. The one with the fewest crossings and lines over marks, then
   with the most names shown, is taken, if it has fewer than the ring (at most half where no drawing without crossings exists) no more names under marks
   than the ring and, round a centre, at most a third of the notes (rounded up) clearly inside. D-3591: where that leaves fewer than `LARGER.from` crossings (but some) and a
   drawing without any exists, the links to the notes further out included, the rings of `RING_LARGER` (1.35, 1.8 and 2.4 times as
   large, within the same limits but up to `LARGER.tall` = 5 times as tall as wide) are tried too, the best order turned `LARGER.turns` ways and the next ones,
   `LARGER.tries` on each size, and the best of each size again with more work; one is taken only when nothing crosses and no line runs over a mark in it. The work is counted, not timed, so the result
   is the same on every machine: `RING_WORK`, `ORDER_WORK` and `LARGER` here, `UNTIE.work` in rule 3, each shared among the graph's links (NFR-PERF-11: the
   UI thread waits about 0.1 s at most on the reference machine). `info.ring` reports
   the ellipse and the slots; a note below a line isn't on it.
   D-3600: two depth-1 nodes linked to each other, round a centre, take slots 0 and 1 of three, with `pairRadii`'s radii: `ringRadii`'s,
   but as wide as the second note's name allows and, up to `capY`, as tall as the names need. The same nodes keep their places
   (§21.12.8) unless that link would then lie behind the centre's mark. Only where a very wide second name would leave their link less than 2 px beside the centre's mark is `rx` larger (up to the natural radius); the first view may then be a little under 100 %.
2. **Radii**: `ringRadii(room, slot footprints, deeper, { centre: footprint(centre), lower, size })` with
   `lower = max(ringMin(size), h ≥ 2 ? h × HUB_ARC_SHARE × distance / 2π : 0)` (R258 Ring).
3. Depth-1 node k pinned at `(rx·cos θk, ry·sin θk)`, or at its place below a line (rule 1); deeper nodes simulated with `forceConfig`'s forces (hub mode when
   a node is heavy), kept outside the ellipse grown by `RING_CLEAR` (24 px) as in 0.13.1, then `settle` (§20.4.3 rule 8)
   against the room with the ellipse rule. No fill step (D-2950): `info.fill = 'none'`. Where their links cross others or run over a
   mark, `untie` then looks for better places for the deeper nodes, over the room outside the ellipse; no more names lie under marks than before (D-3589).

#### 21.4.3 Above 14 drawn nodes (forces; R257, R258)

_No view uses §21.4.3 and §21.4.4 above 14 nodes any more: §27 (slice GC)._

1. The centre pinned at (0, 0); the simulation from `forceConfig(model, opts)`; seeded LCG 0x7e99, `ticksFor(N)` ticks,
   new nodes started as in 0.13.1 (next to their first placed neighbour, else on a ring by depth).
2. **Hub ring** (fresh layouts only, h ≥ 2 heavy depth-1 nodes; D-2953): those nodes, in R121's order, pinned during the
   simulation at `(R·cos φj, R·sin φj)`, φj = −90° + j·360°/h, with `R = min(R_h, capX', capY')`,
   `R_h = max(ringMin(size), h × HUB_ARC_SHARE × distance / 2π)`, and `capX'`, `capY'` the caps of §21.2 step 2
   computed on the **capped room** for the hub nodes' footprints with the share `RING_SHARE` (CP-3). A circle.
   `info.hubRing = { radius: R, slots }`. Heavy depth-2 and depth-3 nodes are not pinned. On a layout with `previous`
   that keeps a node, no hub ring is applied (kept nodes stay, FR-GRP-01 AC-20, AC-79 (4)).
3. Then §21.4.4.

#### 21.4.4 The fill step, the fallback and `settle`

For a fresh layout with N ≥ `FILL_FROM` above 14 drawn nodes (`room` = `roomOf(size, margin)`, `capped` =
`cappedRoom(room, size)`, both in the centre's frame):
1. Snapshot the positions after the simulation.
2. **Fill** to `capped`: 0.13.1's fill step (per half-axis, never shrinks) over the free nodes **and the hub ring's
   nodes** (they scale with the free nodes; the centre and kept nodes don't move), then every free node's footRect is
   clamped into `capped` (`inRoom(n, capped)`; 0.13.1 clamped into the room).
3. `settle` over the room (D-2949: it always searches the room), the hub ring's nodes fixed like the centre. `settle`
   now returns how many free nodes it could not give footprint room (`footFree` failed: they took the mark-only search).
   **Hub mode (D-3069):** a node whose drawn links all go to heavy nodes looks for a place in its own cluster first:
   linked to one heavy node, nearer it than any other; linked to several, nearer each of them than the closest two of
   them are to each other. The order: a place there with footprint room, within `SEARCH` (200 px; `SEARCH_HUB` = 120 px
   above `TICKS_UP_TO` drawn nodes); one there with mark room (its label is left to R243's plan, and it counts as a node
   without footprint room in step 4 (a)); a place with footprint room outside the cluster; then the plain search.
4. **Fallback** (`opts.fallback` 'auto'): runs when `capped` differs from `room` **and** (a) `settle` reported at least
   one such node, or (b) a free node's footRect after step 3 leaves `capped` (± 0.5) (CP-1). It restores step 1's
   snapshot, fills to `room` and clamps into `room` (0.13.1's step), and runs `settle` again. `info.fill = 'room'`.
   Otherwise `info.fill = 'capped'`. 'never' skips step 4 (`'capped'`); 'always' runs it whatever (a)/(b) say
   (`'room'`).
5. **Below `NARROW_WIDTH`** (`size.width < 260`; D-2966; CP-2): `capped` is wider than the room, so steps 2 and 3 use
   `capped` for the clamp **and** for `settle`'s search, the fallback never runs, `info.fill = 'capped'`, and the drawing
   may run past the canvas's sides (rule 3 binds the height only; the camera fits the height, D-2937 BP-3).

A layout with `previous` that keeps a node, or with N < `FILL_FROM`: no fill step; free nodes clamped into the room;
`settle` over the room; `info.fill = 'none'` (0.13.1's behaviour).

**Without a heavy node and with `capped` = `room`** (the room no more than 1.4 times as long as wide), steps 1…4 are
0.13.1's code path exactly, so positions equal 0.13.1's (± 0.01 px; D-2954, D-2965; §21.8).

#### 21.4.5 What an L1 test may assert (in addition to §20.4.3 rules 1…3, 5, 8, 9, 11)

With `positions` from a call without `previous` unless stated, in canvas coordinates, `c = (W/2, H/2)`:
1. **Ring** (N ≤ 14): depth-1 node in slot k at `c + (rx·cos θk, ry·sin θk)` (± 1 px), `rx`, `ry` = `info.ring`'s, which
   equal `ringRadii(...)` of §21.4.2 for the same footprints (± 0.01); a fitted ellipse (AC-70's least squares, D-2936
   RT-9) gives them back (± 1 px). Where links cross in the ring's order (D-3590), a note below a line lies inside the ellipse, and the
   ring may be larger and taller than here and in items 2 and 3 (§21.4.2 rule 1).
2. **Natural radius**: `ringClear(slots, r, r, centre)` holds and, when `r > lower + 0.5`, `ringClear(slots, r − 1, r − 1,
   centre)` doesn't (FR-GRP-01 AC-74 (3)).
3. **Aspect**: `max(rx, ry) ≤ ASPECT_MAX × min(rx, ry) + 1`, or the shorter radius equals its cap (± 1) and the longer is
   the smallest that keeps adjacent footprints `LABEL_CLEAR` apart (± 1) (D-2960; AC-75 (1)).
4. **Heavy and forces**: `heavyNodes`, `drawnDegrees`, `forceConfig` as §21.3 (AC-76, AC-78 (1), (3)).
5. **Fill** (N > 14, fresh): with `info.fill === 'capped'`, `fillOf(boxes, capped in canvas coordinates, 0)` is ≥ 0.8
   both ways and `inside` (below 260 px: the height only); with `'room'`, part five's measure with the view's margin
   (D-2967; AC-75 (3)). With `fallback: 'never'` on a layout whose 'auto' run reports `'room'`, at least one node's
   labelRect meets another node's markRect or its footRect leaves `capped` (AC-75 (3)).
6. **Hub ring**: with `info.hubRing`, its first slot is directly above `c` (|x − cx| ≤ 1, y < cy) after the fill step,
   and the hub nodes' angles around `c` run in slot order clockwise (AC-77 (4)).
7. **Determinism** (D-913): two calls with equal inputs give equal maps (± 0.01), in hub mode too.

#### 21.4.6 Live updates (D-2958, D-2962; FR-GRP-01 AC-79)

With `previous` (the drawn positions, canvas coordinates) and N ≤ 14:
- The ring is **always** a fresh layout's ring for the new model: slots, `ringRadii` and pins as §21.4.2, whatever
  `previous` holds (a depth-1 node's old position is ignored, as today).
- A deeper node in `previous` **keeps** its position (pinned) when its mark centre is outside the new ellipse
  (`((x−cx)/rx)² + ((y−cy)/ry)² > 1`) and its footRect has a box gap ≥ `LABEL_CLEAR` from every ring node's footRect;
  otherwise it is placed as a new node is (next to its first placed neighbour, then outside the ellipse grown by
  `RING_CLEAR`) and simulated.
- The re-spaced ring gets no glide of its own beyond what the views do today for a live update.

With N > 14: unchanged (kept nodes keep their positions, new nodes start next to a kept neighbour; no fill step and no
hub ring), whatever the hub mode becomes (AC-79 (4)). A later fresh layout (centre, depth or filter change, reload,
resize relayout of §20.4.7) draws the new mode's picture.

### 21.5 Tunables (R259)

| Constant | Module | Value |
| --- | --- | --- |
| `RING_MIN_SHARE`, `RING_MIN_LO`, `RING_MIN_HI` | `room.ts` | 0.25, 90, 140 |
| `LABEL_CLEAR` | `room.ts` | 8 |
| `ASPECT_MAX` | `room.ts` | 1.4 |
| `NARROW_WIDTH` | `room.ts` | 260 |
| `RING_SHARE` | `room.ts` | 0.75 (now a cap share) |
| `HEAVY_MIN_LINKS`, `HEAVY_SHARE` | `layout.ts` | 6, 0.1 |
| `CHARGE_MAX` | `layout.ts` | 4 |
| `HUB_LINK`, `LEAF_LINK`, `LEAF_STRENGTH`, `LINK_STRENGTH` | `layout.ts` | 2.5, 0.6, 0.9, 0.6 |
| `HUB_ARC_SHARE` | `layout.ts` | 2.2 |

Changing a value is a code change with its tests (R259); the criteria check rules with these values, and L1 tests import
the constants rather than repeating numbers where a criterion states a rule. Unexported details that stay the
contract's (tunable without an owner decision as long as §21.4.5 holds): `RING_CLEAR` (24), `TICKS`, `TICKS_UP_TO`,
`MIN_TICKS`, `PASSES`, `settle`'s `STEP`, `ARC`, `SEARCH`, `SEARCH_HUB`, `CELL`, the bisection tolerances.

### 21.6 Views, DOM and the built bundle

- **Canvas attributes** (§21.4.1): `svg[data-layout-fill]`, `svg[data-hub-mode]` in the full view, the panel and the
  phone, next to `data-layout-size` and `data-zoom`. A Too many, empty or loading state has neither.
- **First-paint camera**: §20.4.5 unchanged; with rule 3 it is `zoom = 1` for every fresh layout at or above a 260 px
  canvas width; below it the camera fits the height (D-2937 BP-3, D-2956).
- **`EXPOSED`** (`app/webkit/serve-built.ts`) gains `src/graph/graphModel.ts`, `src/graph/layout.ts` and
  `src/graph/room.ts`, so L5 and L5p tests call `buildModel` and `layoutWithInfo` in the page with the real font
  (graph.md part six "Positions"); `TEGG_WEBKIT_DEV=1` serves them from the dev server as before.
- **The tall panel** (L5): the viewport and stored panel width that make the panel 400 px and its canvas 372 × 1,250
  (± 2), read from `[data-graph-canvas]`; the test prints the size reached. L6 uses the tallest window the screen allows.
- **No change** to `labels.ts`, marks, edges, input, previews, filters, states, `viewState.ts`, `ui-state.json`,
  commands, strings, `GraphCanvas`'s exports (`nodeBox`, `screenExtent`, `shapeHalf`), the phone's rotation rule
  (D-3014, D-3026) or `layoutAmong.ts`. *Superseded for tag nodes by §21.12 (D-2981…D-2991): `labels.ts`, `marks.ts`, the tag nodes' marks and labels, the
  Types legend's Tag row and `EXPOSED` change (§21.12.10); the rest of this bullet holds.*

### 21.7 Fixtures and test hooks

- **Overlay** `tests/fixtures/vaults/graph-hubs/` (README: files, ids, counts, degrees, R121 order, angles, per-view
  numbers). L1: `app/test/graph-data.ts` gains `hubsFiles()` (the overlay without its README, NFC paths → text, read
  from disk like `graphFiles()`), `souhvezdiFiles()` and `pristavFiles()` (the README's runtime sets, byte for byte).
  L5 / L5p: `app/webkit/graph-helpers.ts` gains `withHubs(files)`, `writeSouhvezdi(files)`, `writePristav(files)` (the
  same texts, into the fake core's files), and `layoutInPage(page, result, size, view)` (calls the exposed
  `buildModel` and `layoutWithInfo`, returns positions and `info`); `ringFit(positions, centre, slots)` (AC-70's
  least-squares radii). L6: a directory writer for the overlay and both sets in `app/e2e/helpers/` (into the temporary
  copy before indexing). Never committed: Souhvězdí, Přístav, the hub, Třicítka.
- **External edits** (AC-79): L5 by `core.setFile(path, text)` (emits `vault:changed`), L6 by the helper process as
  part two; the edits are the README's ("Made at runtime").
- **Hand-built L1 models** (AC-74 (4), AC-76 (2), (6)): `GraphResultDto`s built in the test (`Střed` and `Bod číslo NN`;
  the quota and tie tables), through `buildModel(result, { sizeByLinks: true, scale })`.
- **Forced fallback**: `layoutWithInfo(model, size, undefined, { ...viewOpts, fallback: 'never' | 'always' })` (L1 only).

### 21.8 The golden file of 0.13.1's positions (D-2965; FR-GRP-01 AC-78 (2)): removed

Slice GC removed `expected/layout-0131.json` and its generator `gen-layout-0131.mjs` with the layout they described: graphs above
14 nodes are laid out by §27 (D-3423, D-3440).

### 21.9 Test layout (graph.md part six)

| Layer | File | Criteria |
| --- | --- | --- |
| L1 / L2 | `app/test/graph_gl_model.ac.test.ts` | FR-GRP-01 AC-74 (3), (4) (`naturalRadius`, `ringRadii`, `ringClear` on the fixture's rings and the hand-built `Střed` models; L2: ring invariants on random footprints), AC-75 (1)…(3), (5), (6) (rings and force layouts at every view's size with the real d3-force; the forced fallback), AC-76 (1)…(4), (6), (7) (`drawnDegrees`, `heavyNodes`, `forceConfig`; L2: the heavy rule on random models), AC-77 (1)…(4), (6) (hub checks at every view's size and options), AC-78 (the golden file, the force configuration), AC-79 (1)…(3), (5) (fresh radii and kept deeper nodes with `previous`), AC-80 (L1 positions with the phone's sizes and no option); FR-GRP-01 AC-74 (5) |
| L1 | `app/test/graph_gl_perf.ac.test.ts` | NFR-PERF-11 AC-6 (1) (three p95 values ≤ 60 ms, printed with AC-2's report; CP-4) |
| L5 | `app/webkit/graph_gl_layout.ac.test.ts` | FR-GRP-01 AC-74 (1), (2), (5), AC-75 (1)…(6), AC-76 (5), AC-77 (1)…(6), AC-79 (1)…(5) in the full view, the panel at 240, 288 and 480 px and the tall panel; FR-GRP-05 AC-16 |
| L5p | `app/webkit/phone_graph_gl.ac.test.ts` | FR-GRP-01 AC-74 (1), AC-75 (phone sizes), AC-77 (b), (c), (4), AC-80 |
| L6 | `app/e2e/graph_gl.ac.test.ts` | FR-GRP-01 AC-74 (1) (panel, full view), AC-77 (full view, from the accessibility frames), AC-79 (1) (helper process); NFR-PERF-11 AC-6 (2) (Souhvězdí reported) |
| LA | `app/e2e-android/android_graph.ac.test.ts` (a new case) | FR-GRP-01 AC-80 on the `pixel_7` AVD (built as the new file `app/e2e-android/android_graph_gl.ac.test.ts`) |
| L1…LA | tags as nodes | §21.12.11: `app/test/graph_gl_tags.ac.test.ts`, `app/webkit/graph_gl_tags.ac.test.ts`, `app/webkit/phone_graph_gl_tags.ac.test.ts`, `app/e2e/graph_gl_tags.ac.test.ts`, `app/e2e-android/android_graph_gl_tags.ac.test.ts` (CP-7) |
| manual | `qa/manual/gl.md` | FR-GRP-05 AC-17 (the owner's check on 0.14.0) |

Every file falls under an existing step (`app-ui-test`, `app-webkit`, `app-e2e`, the Android e2e step) except as CP-4
proposes for the perf test. No new fixture step; `tools/qa/CONTRACT.md` unchanged. NFR-PERF-11 AC-1, AC-3 and AC-5 are
re-run unchanged and reported in the build's decision.

### 21.10 Modules and existing tests

| Module | Change |
| --- | --- |
| `app/ui/src/graph/room.ts` | §21.2: new constants and functions, `ringRadii`'s new signature and result |
| `app/ui/src/graph/layout.ts` | §21.3, §21.4: heavy rule, `forceConfig`, `layoutWithInfo`, the ring of §21.4.2, the hub ring, the capped fill and the fallback, `settle` reporting nodes without footprint room, the live-update rule; `layout()` a wrapper |
| `app/ui/src/graph/GraphPage.tsx`, `GraphPanel.tsx`, `app/ui/src/phone/PhoneGraphPage.tsx` | call `layoutWithInfo`; pass `data-layout-fill`, `data-hub-mode` through `svgAttrs` |
| `app/ui/src/graph/GraphCanvas.tsx` | none beyond the attributes it already forwards |
| `app/webkit/serve-built.ts` | `EXPOSED` gains three graph modules (§21.6) |
| `app/test/graph-data.ts`, `app/webkit/graph-helpers.ts`, `app/e2e/helpers/` | §21.7 helpers |
| `app/scripts/gen-layout-0131.mjs` | new, §21.8 (committed with this contract) |
| `qa.config.json`, `app/vitest.config.ts` | only if CP-4 is decided (a) |
| unchanged | `layoutAmong.ts`, `ViewGraph.tsx`, `labels.ts`, `marks.ts`, `graphModel.ts`, `viewState.ts`, `panelModel.ts`, the Rust core (for tags as nodes: `labels.ts`, `marks.ts`, `panelModel.ts`, `GraphCanvas.tsx`, `GraphFilters.tsx` change, §21.12.10) |

Existing tests change per graph.md part six's table "Existing criteria GL retires or changes" (tests by layer), each in
a build commit with the trailer (D-2959):

`AC-Test-Change: slice GL sizes rings by their nodes, caps the aspect at 1.4 and keeps hubs apart (D-2944…D-2958); approved-by: owner`

Calls of the old `ringRadii(room, ring, deeper)` in `graph_gp_model.ac.test.ts` (AC-70) move to the new signature with
that trailer. The test author confirms the list with `./verify coverage` before the build.

### 21.11 Contract points (GL; accepted 2026-12-11: CP-1…CP-4 → D-2969…D-2972)

| # | Question | Options | Recommendation |
| --- | --- | --- | --- |
| CP-1 | **When the fallback runs.** D-2949 runs it when "a label then loses its room" while `settle` always searches the full room; but R257's Fill row (D-2967) requires the drawing to lie **inside the capped room** without the fallback. `settle` can move a node out of the capped room into the rest of the room and still give its label room, so neither the fallback nor the criterion would fire, and the test fails. | (a) The fallback also runs when a settled footRect leaves the capped room (§21.4.4 step 4 (b)); `settle` keeps searching the full room. (b) The first `settle` searches only the capped room; the fallback runs when it can't give a label room (settle "always the full room" then holds only for the fallback's pass). (c) R257's Fill row checks "inside the room" without the fallback (an AC change). | **(a)**: it keeps D-2949's wording for `settle`, the ACs unchanged, and the fallback still runs only when the capped room didn't hold the drawing with every label. |
| CP-2 | **Force layouts below a 260 px canvas.** D-2966 makes the capped room the room's height tall and height ÷ 1.4 wide, wider than the room, and lets the drawing run past the canvas's sides; it doesn't say where `settle` searches or whether the fallback exists (the room is narrower than the capped room, so "re-fill against the room" would shrink it). | (a) Below 260 px the capped room is the clamp, the fill target and `settle`'s search area; no fallback; `info.fill = 'capped'` (§21.4.4 step 5). (b) Fill to the capped room, then clamp and `settle` in the room (the sides fit the canvas again; the height-only camera then never needs to pan). | **(a)**: it is what D-2966 describes ("may run past the canvas's sides", "the camera fits the height") and keeps one rule for the measure (AC-75 (5)). |
| CP-3 | **The hub ring's cut.** D-2953 puts the hub ring "within the capped room × 0.75" but not how a circle is cut to a rectangle. | (a) A circle of radius `min(R_h, capX', capY')`, the caps of §21.2 step 2 on the capped room for the hub nodes' footprints, × `RING_SHARE` (§21.4.3 step 2). (b) An ellipse: each axis cut on its own (`rx = min(R_h, capX')`, `ry = min(R_h, capY')`). | **(a)**: equal arcs between hubs, so the narrow side doesn't put two hubs closer than the others; the fill step then stretches it to the canvas's shape anyway. |
| CP-4 | **Where NFR-PERF-11 AC-6's 60 ms gate runs** (D-2968: it fails the gate). `app-ui-test` runs vitest with 2 workers in the browser lane, beside other test files and the cargo lane's builds, so a 60 ms p95 there measures load as much as the layout. | (a) `app/vitest.config.ts` excludes `test/graph_gl_perf.ac.test.ts`, and a new push step `app-ui-perf` (lane `browser`, right after `app-ui-test`, `inputs` as `app-ui-test`) runs it alone: `npx vitest run test/graph_gl_perf.ac.test.ts --maxWorkers 1` with its own JUnit file. (b) Keep it in `app-ui-test` and accept the noise. (c) Run it in the nightly gate only. | **(a)**: the push gate enforces the budget, as D-2968 asks, with the layout timed alone in its lane; a one-line config change. |

Contract choices (no owner decision needed): `layout()` keeps its signature and `layoutWithInfo` adds the report, so no
caller or existing test changes for the flag; the flag is the fill room actually used (`'none' | 'capped' | 'room'`),
which is what R257's Fill row needs to choose its measure; heavy rule and forces live in `layout.ts`, the ring and room
geometry in `room.ts`, as plan §2.4 places the constants (no new module); `forceConfig` is the single source of the
simulation's settings; `cappedRoom` returns the room itself when the room is within 1.4 : 1, so the no-heavy-node path
is 0.13.1's bit for bit; GP's ring floor `grow()` (marks `MARK_GAP` apart) is replaced by the natural radius on
footprints, which implies it; in D-2960's growth step the radius that grows is the one no cap shortened (if both were
capped, the one the aspect step shortened); a kept deeper node's "8 px from every ring footprint" is the footRect box
gap; the hub ring isn't applied on a layout that keeps nodes; the golden file is generated from a pinned commit by a
committed script rather than recorded by hand, and is committed with this contract rather than with the red tests.

### 21.12 Tags as nodes (R260; D-2981…D-2991, BRD v1.407, v1.408)

Interfaces of GL's "tags as nodes" for the test author (D-61) and the build. ACs: `docs/acceptance/graph.md` part six,
sub-section "Tags as nodes (D-2981…D-2984)": R260, FR-GRP-08 AC-8…AC-11, FR-GRP-01 AC-85, FR-LNK-12 AC-26, FR-TAG-05
AC-10, FR-UX-05 AC-39, and the table "Tags as nodes: criteria and tests it changes" (D-2991). Decisions: D-2981…D-2984
(the owner's L6 run of GL), D-2985…D-2991 (AP-2334…AP-2340). No new board: a tag node is drawn as boards
`GraphRedesign` C1…C3 draw an object node. Fixture `tests/fixtures/vaults/graph/` (unchanged) and the runtime note
**Dlouhý štítek** (§21.12.9).

**Status: approved, 2026-12-12**: the owner accepted CP-5…CP-7 as recommended (D-2992…D-2994, BRD v1.409) (§21.12.12). Each part that depends on one follows its recommendation and names
it. Where this section and the ACs disagree, the ACs win and this section is corrected first.

Tags as nodes add **no IPC command, no event, no string, no stored state and no vault write**. The index, the result
(`GraphNodeDto.color`, `tagKey`, `title`, `degree`) and the accessible names and descriptions (R121, FR-UX-08 AC-34,
android-graph.md FR-UX-08 AC-39) are unchanged. They change three pure modules (`graph/marks.ts`, `graph/labels.ts`,
`graph/room.ts`), the canvas (`GraphCanvas.tsx`), the legend (`GraphFilters.tsx`), CSS, and the built bundle's
`EXPOSED` list. The full view, the panel and the phone draw tags through the same `GraphCanvas`, so one change covers
all three (D-2981); `PhoneGraphPage.tsx`, `GraphSheet.tsx`, `graphTouch.ts` and `graphNames.ts` don't change. The
type-page Graph display draws no tag nodes (D-2841): `ViewGraph.tsx`, `layoutAmong.ts` unchanged.

#### 21.12.1 What this section supersedes

| Place | Now |
| --- | --- |
| §12 item 9 (D-1002) "`data-swatch="pill"` on the Tag row", "pills `rect`" | §21.12.6: no `data-swatch="pill"`; every row's swatch `data-swatch="type"`; a tag's mark is a tile's `g` or a dot's `circle` |
| §17.10 D-1152 "8 px wider than a tag pill" | §21.12.5: the hover ring on a tag node is an object's (10 px wider than its tile or dot) |
| §19.4.1 `Shape` with `'pill'`, `PILL_HEIGHT`, `HOVER_RING.pill`, `shapeOf` "tag nodes `'pill'` at every count", `markSize` / `markBox` "a pill's width from its text", `hoverRing` "a rounded rectangle (pill)"; `marks.ts`'s `pillOf` | §21.12.2 |
| §19.4.2 `labelRanks` "of every object node; tag pills have none (D-2850)" | §21.12.3: every node, tag nodes included; `labelText` |
| §19.4.3 `ringRadius` "pills included" | read without pills (`layoutAmong.ts` only; no tag nodes there) |
| §19.4.4 "pill as today", "`[data-graph-label]` per object node", "`scale` … stays for the pill height (26 / 22)", the hover ring "for tiles and pills" | §21.12.4, §21.12.5 |
| §19.4.5 `panelModel.ts` "`PANEL_SCALE` keeps only `pill: 22`, `pillFont: 11`"; `GraphFilters.tsx`'s Tag row | §21.12.6, §21.12.10: `PANEL_SCALE` removed; the Tag row's type swatch |
| §19.7 `data-shape="tile\|dot\|pill"`, `[data-node-mark]` "`rect` (tile, pill)", `[data-graph-label]` "one per object node" | §21.12.4 |
| §19.12 CP-2's closing sentence "`scale` stays on the canvas only for the pill height and the panel chrome" | `scale` stays for the panel chrome and the room's margin only |
| §20.4.1 `Footprint.lw` "0 for a tag pill", `labelRect` "empty (l = r) for a pill" | §21.12.7: a tag's footprint is an object's |
| §20.4.2 `LayoutOpts.scale` "marks' scale (pill heights)" | the room's margin (`ROOM_MARGIN[scale]`) only; marks are the same at both scales (D-2851, D-2982) |
| §21.6 "No change to `labels.ts`, marks, …" | §21.12.10: `labels.ts`, `marks.ts`, `room.ts`'s `footprint` and `GraphCanvas.tsx`'s tag branch change; the rest of §21.6 holds |
| §21.9 LA row "`app/e2e-android/android_graph.ac.test.ts` (a new case)"; graph.md part six "Real-app tests", last bullet, and "Test files" (L6, LA as new cases in existing files) | §21.12.11 (CP-7): new files |
| android-graph.md §4.2 "tag pills included" (the hit marks) and §8.3 "pills 26 px" | every node's `[data-node-mark]`, tag tiles and dots included; no pill (the hit rule and HIT_RADIUS unchanged) |

#### 21.12.2 `graph/marks.ts` (pure; L1)

```ts
export type MarkMode = 'tile' | 'dot';
export type Shape = 'tile' | 'dot';                                  // 'pill' goes (D-2981)
export const HOVER_RING = { tile: 5, dot: 5, width: 2.5 } as const;  // `pill: 4` goes (FR-LNK-12 AC-26)
/** D-707: the eight colour keys a tag may carry (the type palette's keys). */
export const TAG_COLOURS = ['gray', 'blue', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'] as const;
export type TagColour = (typeof TAG_COLOURS)[number];

/** Every node follows the mode, tag nodes included (R260 Shape): `mode` itself. Signature kept. */
export function shapeOf(node: GraphNodeDto, mode: MarkMode): Shape;
/** R242 for every node: `{ w: n.size, h: n.size }`. `scale` is kept in the signature and has no effect (D-2851). */
export function markBox(n: ModelNode, scale: 'full' | 'panel'): { w: number; h: number };
/** Unchanged rule, now on a tag's tile or dot too: a dot's radius, a tile's circumscribed radius, + MARK_GAP / √2. */
export function collideRadius(n: ModelNode, scale: 'full' | 'panel'): number;
/** D-2854 without the pill row: a rounded square (rx TILE_RADIUS + 5) around a tile, a circle around a dot.
 *  Any other `shape` value throws a `RangeError` (FR-LNK-12 AC-26's L1 "takes `tile` or `dot` only"). */
export function hoverRing(shape: Shape, box: { w: number; h: number }): { kind: 'rect' | 'circle'; w: number; h: number; rx: number };

/** R260 Colour (D-2983, D-2986): the tag's colour key when `node.color` is exactly one of TAG_COLOURS, else null
 *  (no colour, an unknown value such as `magenta`, a virtual tag). Never the Tag type's `color`. null for an object. */
export function tagColour(node: GraphNodeDto): TagColour | null;

/** The CSS values a node is drawn with, as `var(--…)` strings (FR-UX-05 AC-5: tokens only). */
export type MarkPaint = {
  tileFill: string;    // tile `rect` fill
  tileStroke: string;  // tile `rect` stroke (1.5 px)
  icon: string;        // the tile's icon colour, and the hover label's icon colour in dot mode
  dot: string;         // dot `circle` fill
  label: string;       // `[data-graph-label]` fill at the node's depth
};
/** R242, R243, R260. An object: c = `typeColour` (the caller passes it); `--type-<c>-bg`, `--type-<c>` ×3; label
 *  `--text` at depth 0–1, `--muted` deeper. A tag with c = tagColour(node): `--type-<c>-bg`, `--type-<c>` ×3, label
 *  `--type-<c>` at every depth (D-2987); neutral (c null): `--hover`, `--muted` ×3, label `--muted` (D-2986).
 *  For a tag `typeColourKey` is ignored (FR-GRP-08 AC-9 (3): the Tag type's `color: green` or `red` never shows). */
export function markPaint(node: GraphNodeDto, typeColourKey: string): MarkPaint;
```

- **Removed**: `PILL_HEIGHT`, `pillOf`, the `'pill'` member of `Shape` and `HOVER_RING.pill`.
- **Unchanged**: `MARK_MODE_LIMIT`, `TILE`, `DOT`, `CENTRE_RING`, `EDGE`, `DIM_OPACITY`, `MARK_GAP`, `TILE_RADIUS`,
  `markMode` (tag nodes still count toward the 14, D-2850's count, FR-GRP-08 AC-8 (6)), `markSize`, `edgeTier`,
  `edgeKey`, `highlightSets`.
- `graphModel.buildModel` keeps its signature; a tag node's `step` and `size` follow the object rule (R260 Size: the
  centre `centre`, else `sizeStep(degree)` with `Size nodes by links` on, `default` off; D-975 on the tag's vault-wide
  degree), so a tag of degree 5 is `medium` (32 / 14) and of degree 20 `large` (36 / 18) (FR-GRP-08 AC-8 (4)).
  `ModelNode`'s comments lose the pill.
- An explicit `color: gray` is one of the eight (D-707): `--type-gray-bg` / `--type-gray`, not neutral. D-2986's
  neutral tokens are for a tag without a usable colour only.

#### 21.12.3 `graph/labels.ts` (pure; L1, L2)

```ts
/** R243 Text for every node (D-2984, D-2985): cutTitle(displayTitle(node), node.depth): an object's title, a tag's
 *  `#` + display name (D-711), NFC, cut as a whole with the `#` counted (22 clusters at depth 0–1, 18 deeper). */
export function labelText(node: GraphNodeDto): string;
/** R243 ranks (1 = highest) of every node, tag nodes included (R260 Rank and plan). Steps and ties unchanged:
 *  vault-wide degree descending, depth ascending, sort key (`tag:<key>` for a tag, §1.6). */
export function labelRanks(input: RankInput): Map<NodeKey, number>;
```

- `cutTitle`, `LABEL`, `LABEL_CUT`, `tieOrder`, `labelPlan`, `RankInput` unchanged. `labelRanks` drops its
  `typeKey !== 'tag'` filter; nothing else changes, so FR-GRP-08 AC-10 (4)'s order (Zápis 3, `#účty` 4, Jana 5,
  Výdaje 6, `#finance` 7) follows from the existing ties.
- The canvas's `always` set stays `[centre, hovered or focused]` (D-2883), so a tag centre's label and a hovered or
  focused tag's label are always shown (FR-GRP-08 AC-10 (4)).
- L1 and L2 call `labelText` for the expected text and cut; `displayTitle` (graphModel.ts) is unchanged.

#### 21.12.4 DOM of a tag node (full view, panel, phone; R260 DOM; replaces §19.7's pill parts)

One `GraphCanvas` branch draws every node; a tag node differs from an object node only in the attributes and paint
below.

| Element | Tag node |
| --- | --- |
| `g[data-graph-node]` | `data-type="tag"`, `data-tag-key="<key>"` (NFC, as today), **no** `data-path` (even when the tag has a Tag file), `data-node-key` (as today: the Tag file's `id`, else `tag:<key>`), `data-depth`, `data-size-step` (`centre\|small\|medium\|large\|default`), `data-shape="tile\|dot"`, `data-mode="tile\|dot"`, `data-selected`, `data-dimmed`, `role`, `aria-label` (`#Účty, Tag`), `aria-description` unchanged |
| `[data-node-mark]` (tile) | `g.graph-mark-tile` holding `rect` (centred, `w` = `h` = the R242 size, `rx` 7, `fill` `tileFill`, `stroke` `tileStroke`, `stroke-width` 1.5) and one icon group (`color` `icon`) holding one `[data-icon="<Tag type icon>"]` (`chipIcon('tag')`: the Tag type's `icon`, `hash` in the fixture, `bookmark` after FR-GRP-08 AC-8 (5)'s edit), 16 px, 20 px for the centre |
| `[data-node-mark]` (dot) | `circle.graph-mark-dot`, `r` = size / 2, `fill` `dot`, no icon |
| `[data-centre-ring]` | on a tag centre, as on an object centre (`rect` around a tile, 3 px outside, `rx` 10; `circle` around a dot) |
| `[data-selection-ring]`, focus ring, `[data-hover-ring]` | §21.12.5 |
| `[data-graph-label]` | one per tag node: `g.graph-label` with `data-label-key`, `data-label-rank`, `data-label-shown`; `transform` below the mark as an object's (the mark's bottom, with the centre ring for a centre, + 4 px on screen); `font-size` 11.5 / zoom, `font-weight` 500 at depth 0–1, 400 deeper, `fill` = `label` (the tag's `--type-<c>` or `--muted` at every depth), `stroke` `var(--canvas)`, `stroke-width` 3.5 (the `<text>` 3.5 / zoom), `paint-order: stroke`; its `<text data-user-content>` reads `labelText(node)`. In dot mode on the hovered or keyboard-focused tag (never on touch: no pointer, `pointed` is null), an icon group (`color` = `icon`, `stroke: none`) with the Tag type's `[data-icon]`, 12 px on screen, before the text (D-2988); none in tile mode |

Gone from every canvas: `rect.graph-pill`, `text.graph-pill-text`, `data-shape="pill"`, the pill's own
`cutToWidth` text and its 26 / 22 px heights. CSS: `.graph-pill`, `.graph-pill-text`, `.graph-swatch.pill` and
`.graph-swatch.pill::before` are removed from `styles.css`.

#### 21.12.5 Rings on a tag node (FR-LNK-12 AC-26; D-2854's tile and dot rows)

Exactly an object node's of the same shape: `[data-hover-ring]` from `hoverRing(shape, box)` (a `rect` 5 px outside a
tile, `rx` 12; a `circle` 5 px outside a dot; `--hl`, 2.5 px, `pathLength=100`, the existing animation, drawn full at
once under Reduce motion); `[data-selection-ring]` 3 px outside the mark (`rect` `rx` 10 or `circle`, `--hl` 1.5 px; not
on the centre, whose `[data-centre-ring]` marks it); the keyboard focus ring 5.5 px outside the mark (plus the centre
ring's 3 px on the centre). The pill branch's own rings go.

#### 21.12.6 The legend's Tag row (`GraphFilters.tsx`; D-2989; CP-6)

Every row of the Types fieldset (full view column, panel popover, phone sheet) draws one swatch
`span.graph-swatch[data-swatch="type"][aria-hidden="true"]` holding the type's `[data-icon]` (12 px). The Tag row's is
the same element with the icon `chipIcon('tag')` (CP-6) on D-2986's neutral colours: `background` `var(--hover)`,
`color` and `border-color` `var(--muted)`. No element has `data-swatch="pill"` or the class `pill`. The rows' order,
names (`Tags <n>`), checkboxes and commands are unchanged.

#### 21.12.7 `graph/room.ts` (pure; L1; FR-GRP-01 AC-85)

`footprint(n, scale)` has one rule for every node (the tag branch goes): `b = markBox(n, scale)`; `ring` = 3 + 1.5 for
the centre, else 0; `w = b.w + 2·ring`, `top = bottom = b.h / 2 + ring`; `lw = textWidth(labelText(n.node), LABEL.font,
depth ≤ 1 ? 500 : 400) + 2 × LABEL.halo` (> 0 for a tag); `lbelow = LABEL_BELOW`. So `labelRect` is never empty for a
node with a title, and `footRect` = `markRect` ∪ `labelRect` for tags too. Every user of footprints (`ringRadii`,
`naturalRadius`, `ringClear`, the caps, `cappedRoom`'s fill, `settle`, `keepable`, the hub ring, `nodeBox`,
`screenExtent`, `fitCamera`, `panelFit`) then counts tag labels with no change of its own. The comments "0 for a tag
pill" and "empty (l = r) for a pill" go; `labelRect`'s empty case stays for `lw ≤ 0` (no caller produces it after
this change). `textWidth`, `LABEL_BELOW` and the rest of §20.4.1 / §21.2 unchanged.

Consequences the tests rely on: FR-GRP-01 AC-78's golden file is unchanged (it holds no tag node); AC-76's heavy sets
(drawn degrees) are unchanged; positions of graphs with tag nodes change, and every test that compares with
`layout()` computes it on the new footprints (AC-80, AC-85 (2), (5)).

#### 21.12.8 Live updates (FR-GRP-08 AC-9 (4), FR-GRP-01 AC-85 (5); CP-5)

- A tag's colour or title change reaches the graph as today (`vault:changed` for `Tags/<name>.md`, re-query, FR-GRP-08
  AC-5): the new result's `color` and `title` give the new paint and label; the graph writes nothing.
- **Label-only updates keep positions (CP-5)**: `layoutWithInfo(model, size, previous)` keeps **every** position of
  `previous` (± 0.01 px; no ring re-spacing, no simulation, `info` as for the previous positions' layout with
  `fill: 'none'`) when the new model has exactly `previous`'s node keys, each at the same depth. Any other change keeps
  §21.4.6's rule (a fresh ring for the new set, D-2958). A reload, a centre, depth, filter or size change lays out fresh
  (AC-85 (5)'s "a reload … equal to `layout()` of the new result"); a filter or `Size nodes by links` change and a phone
  rotation keep §21.4.6's rule. `previous` holds positions only, so the views tell the layout (D-2999 BP-8): each keeps
  its last picture (`drawnOf(model, positions, size, filters)`: positions, depths, canvas size, filters; a resize
  glide's target while it runs) and passes `LayoutOpts.sameDrawing = sameDrawing(drawn, model, size, filters)`; `false`
  turns the rule off, absent means the node keys alone decide (L1). The same rule gives FR-GRP-01 AC-13's "Shrnutí →
  `Souhrn` … its position stays".

#### 21.12.9 Fixtures and test hooks

- **Dlouhý štítek** (graph.md "Fixtures"; never committed): `Pages/Dlouhý štítek.md`, bytes (LF, one final newline):

  ```
  ---
  type: page
  tags: [rozpočtové-plánování-na-rok-2027]
  ---
  Souvisí s [[Plán čtvrtletí]].
  ```

  The NFD variant writes the `tags:` line's value in NFD bytes, the rest unchanged. Helpers: `app/test/graph-data.ts`
  `dlouhyStitekFiles({ nfd?: boolean })` (path → text); `app/webkit/graph-helpers.ts` `writeDlouhyStitek(files, { nfd?
  })` (into the fake core's files before the route opens); `app/webkit/phone-graph-helpers.ts` re-exports it for L5p.
- **Tag type edits** (FR-GRP-08 AC-8 (5), AC-9 (3)): `setTagType(files, { icon?, color? })` in `graph-data.ts` and
  `graph-helpers.ts` rewrites the `icon:` / `color:` line of `.tegg/types/tag.yml` in the copy (the fixture's file from
  `new-empty`) before the vault opens.
- **Tag colour edits** (AC-9 (4), AC-85 (5)): L5 `core.setFile('Tags/Účty.md', text)` (emits `vault:changed`), from the
  fixture's text with only the `color:` or `title:` line changed or removed; `Green` on `tag/účty` through the tag
  page's colour popover (`app/webkit/tags-helpers.ts` `swatch`).
- **Node lookup**: `tagNode(page, key)` in `graph-helpers.ts` (`[data-graph-node][data-tag-key="<NFC key>"]`, scoped
  to the full view or the panel like the existing finders), `tagLabel(page, key)` (its `[data-graph-label]` with shown,
  rank, text and computed style), `tagMark(page, key)` (its `[data-node-mark]` box and computed fill / stroke). Existing
  `markBox(page, title)` and `labelOf(page, title)` keep working for objects. Expected colours compare against
  `src/theme/tokens.ts`'s values for the current theme (exposed), not literals.
- **L6** (`TEGG_TEST=1`): the graph fixture as GL's L6 tests copy it; the `#Účty, Tag` and `Shrnutí, Page` frames from
  the accessibility tree (keys only to Tegg, D-799).
- **LA**: CDP on the `pixel_7` AVD as `android_graph_gl.ac.test.ts` does; no new helper beyond a selector.

#### 21.12.10 Modules and the built bundle

| Module | Change |
| --- | --- |
| `app/ui/src/graph/marks.ts` | §21.12.2: `Shape` without `pill`; `shapeOf`, `markBox`, `hoverRing` without the pill; `TAG_COLOURS`, `TagColour`, `tagColour`, `MarkPaint`, `markPaint` new; `PILL_HEIGHT`, `pillOf`, `HOVER_RING.pill` removed |
| `app/ui/src/graph/labels.ts` | §21.12.3: `labelText` new; `labelRanks` ranks tag nodes |
| `app/ui/src/graph/room.ts` | §21.12.7: `footprint` without the tag branch |
| `app/ui/src/graph/graphModel.ts` | comments only (no pill) |
| `app/ui/src/graph/GraphCanvas.tsx` | the `isTag` branch, `TAG_COLORS` and `cutToWidth` go; one branch draws every node with `markPaint` (objects: `markPaint(node, colourOf(typeKey))`) and `labelText`; tag nodes add `data-tag-key` and omit `data-path`; `CanvasScale`'s comment: the panel's chrome only. Exports (`nodeBox`, `screenExtent`, `shapeHalf`, `CanvasScale`, `View`, `NodeBox`, `GraphCanvas`) keep their signatures |
| `app/ui/src/graph/layout.ts` | §21.12.8's label-only rule (CP-5) in `layoutWithInfo`; `Drawn`, `drawnOf`, `sameDrawing`, `LayoutOpts.sameDrawing` new (D-2999 BP-8) |
| `GraphPage.tsx`, `GraphPanel.tsx`, `app/ui/src/phone/PhoneGraphPage.tsx` | keep the last picture and pass `sameDrawing` (§21.12.8; D-2999 BP-8) |
| `app/ui/src/graph/GraphFilters.tsx` | §21.12.6 |
| `app/ui/src/graph/panelModel.ts` | `PANEL_SCALE` removed (no reader is left; android-graph's and the panel's tests don't import it) |
| `app/ui/src/styles.css` | `.graph-pill`, `.graph-pill-text`, `.graph-swatch.pill`, `.graph-swatch.pill::before` removed |
| `app/webkit/serve-built.ts` | `EXPOSED` gains `src/graph/labels.ts` and `src/graph/marks.ts` (L5 and L5p call `labelText`, `markPaint`, `tagColour` in the page; `graphModel.ts`, `layout.ts`, `room.ts`, `theme/tokens.ts`, `theme/contrast.ts` are already there) |
| unchanged | the rest of `app/ui/src/phone/*` (`GraphSheet.tsx`, `GraphFiltersSheet.tsx`, `graphTouch.ts`, `graphNames.ts`), `layoutAmong.ts`, `ViewGraph.tsx`, `viewState.ts`, `hover.ts`, `keyboard.ts`, `canvasInput.ts`, the catalog, the Rust core |

#### 21.12.11 Test layout (graph.md part six, tags as nodes; CP-7)

| Layer | File | Criteria |
| --- | --- | --- |
| L1 / L2 | `app/test/graph_gl_tags.ac.test.ts` | FR-GRP-08 AC-8 (1)…(4), (6) on the fixture's results and hand-built models (`shapeOf`, `markBox`, `markSize`, `buildModel` steps for degree 5 and 20), AC-9 (1)…(3) (`tagColour`, `markPaint`; the Tag type's colour ignored), AC-10 (1), (3) (`labelText`, the exact 22 / 18 cases, NFD), (4) (`labelRanks` with tags; L2: FR-GRP-05 AC-10's invariants on random models with tag nodes); FR-GRP-01 AC-85 (1), (2) (footprints; R257 on the listed rings and force layouts with the real d3-force), (5)'s L1 part (CP-5: a label-only `previous` keeps every position); FR-LNK-12 AC-26's L1 (`hoverRing`); FR-TAG-05 AC-10's token check (`theme/tokens.ts`, `theme/contrast.ts`) |
| L5 | `app/webkit/graph_gl_tags.ac.test.ts` | FR-GRP-08 AC-8 (1)…(8), AC-9 (1)…(5), AC-10 (1)…(7), FR-GRP-01 AC-85 (3), (5), FR-LNK-12 AC-26, FR-TAG-05 AC-10 (axe, full view and panel), FR-UX-05 AC-39 (the full view and the panel) |
| L5p | `app/webkit/phone_graph_gl_tags.ac.test.ts` | FR-GRP-08 AC-11 (1)…(4), FR-UX-05 AC-39 (the phone at 412 × 915) |
| L6 | `app/e2e/graph_gl_tags.ac.test.ts` (new file, CP-7) | FR-GRP-08 AC-8 (9) |
| LA | `app/e2e-android/android_graph_gl_tags.ac.test.ts` (new file, CP-7) | FR-GRP-08 AC-11 (5) |

Every file falls under an existing step (`app-ui-test`, `app-webkit`, `app-e2e`, the Android e2e step: they list
`*.ac.test.ts` by glob); no `qa.config.json` change, `tools/qa/CONTRACT.md` unchanged. Test names are the ACs' (one
test per criterion and layer, e.g. `fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot` in L1 and L5). Each red test first
requires something only this change adds (a tag node with `data-shape="tile"` or a `[data-graph-label]`, or
`labelText` / `markPaint` exported), as D-1111.

Existing tests change per graph.md part six's table "Tags as nodes: criteria and tests it changes", each in a build
commit with the trailer (D-2991):

`AC-Test-Change: slice GL draws tags as tiles and dots with a coloured #name (D-2981…D-2984); approved-by: owner`

The test author confirms the list with `./verify coverage` before the build. Two details of listed tests:
`app/test/graph_gr_model.ac.test.ts` `fr_grp_05_ac7_…` imports `PILL_HEIGHT`, which goes (§21.12.2); and
`app/webkit/graph.ac.test.ts` `fr_grp_05_ac2_filter_list_is_the_legend` lists the Types group's `[data-icon]` values,
to which the Tag row now adds its icon at the Tag row's place.

#### 21.12.12 Contract points (tags as nodes; accepted 2026-12-12: CP-5…CP-7 → D-2992…D-2994)

| # | Issue | Options | Recommendation |
| --- | --- | --- | --- |
| CP-5 | **A label-only live update and the ring.** FR-GRP-01 AC-85 (5) wants every position kept (± 0.5 px) when `#Účty`'s title becomes `Účty a platby` (Plán at depth 1, a ring of 10), and FR-GRP-01 AC-13 the same for Shrnutí → `Souhrn`. But §21.4.6 (D-2958, D-2962) gives a live update up to 14 drawn nodes **always** a fresh layout's ring, and the natural radius now depends on the tag's label width (§21.12.7), so a longer `#Účty a platby` can change `r` and move every ring node; AC-85 (5)'s "a reload then draws `layout()` of the new result" would then differ from the kept positions only through that radius. | (a) When the new model has exactly `previous`'s node keys at the same depths (only texts, colours, degrees or edges changed), every position of `previous` is kept; any change of the node set keeps §21.4.6 (§21.12.8). Labels that now meet are hidden by R243's rule until a fresh layout. (b) Keep §21.4.6 for every live update: the ring is re-spaced on the new labels' radius; AC-85 (5) and AC-13's "position stays" change to "equal to `layout()` of the new result" (an AC change). | **(a)**: it is what both criteria say, D-2958 speaks of a ring "for the new count", and a rename shouldn't move the whole picture. |
| CP-6 | **The legend's Tag swatch icon.** D-2989 says "the `hash` icon … like the other type rows"; the other rows draw their type's `icon` (`chipIcon(key)`), and FR-GRP-08 AC-8 (5) changes the Tag type's icon to `bookmark`, after which the tiles show `bookmark`. | (a) The Tag type's icon (`chipIcon('tag')`), `hash` by default and in the fixture, `bookmark` after AC-8 (5)'s edit: the legend matches the tiles. (b) Always `hash`, whatever the Tag type's `icon`. | **(a)**: "like the other type rows", and a legend that shows what the canvas draws. |
| CP-7 | **Where the L6 and LA cases live.** graph.md part six ("Test files", "Real-app tests") puts FR-GRP-08 AC-8 (9) into `app/e2e/graph_gl.ac.test.ts` and AC-11 (5) into `app/e2e-android/android_graph.ac.test.ts`; both are committed AC test files, so a new case there is an AC-test change, and D-2991's list doesn't name those cases. GL's own LA case (FR-GRP-01 AC-80) lives in `android_graph_gl.ac.test.ts`, not in `android_graph.ac.test.ts` as §21.9 says. | (a) New files `app/e2e/graph_gl_tags.ac.test.ts` and `app/e2e-android/android_graph_gl_tags.ac.test.ts`, run in the same `app-e2e` and Android e2e steps as GL's; no existing file changes. (b) New cases in the named files, under D-2991's trailer. | **(a)**: red tests stay additions, as the other layers' new files, and no AC-test change is needed for them. |

Contract choices (no owner decision needed): one canvas branch for every node, so a tag node can't drift from an
object node's DOM; `markPaint` and `tagColour` are the single source of a node's colours, pure, so FR-GRP-08 AC-9 has
an L1 part; `labelText` is the single source of a label's text, used by the canvas and `footprint`, so layout and
drawing agree; `shapeOf`, `markBox`, `collideRadius`, `footprint` keep their `scale` parameter without effect so callers
and kept tests compile; `hoverRing` throws on a removed shape; `data-swatch="type"` on every Types row (one selector for
the legend's swatches, the Tag row found by its checkbox's name); an explicit `color: gray` tag is drawn in the type
palette's grey (D-707's eight colours), D-2986's neutral tokens being for tags without a usable colour; `PANEL_SCALE`
is removed rather than left empty.

## 22. Slice GT: through tags, every object drawn (D-3140…D-3144)

1. **Walk (replaces §1.2's leaf rule).** Only Daily Notes other than the centre are entered but not expanded. Tag nodes,
   virtual ones too, are expanded. `unfiltered`, `type_counts` and `depth_totals` follow the same walk.
2. **Cap.** §1.3 is unchanged in the core. Every caller of `graph_neighbourhood` (full view, panel, phone tab, phone page)
   sends `cap: 1000, showAll: false`, from one constant `GRAPH_DRAWN_MAX = 1000` in `app/ui/src/graph/graphModel.ts`.
   `showAll` stays on the wire, unused by the UI.
3. **States.** `panelState` no longer answers `'tooMany'`; `PANEL_CAP`, `lowerDepthOffer` and the panel's `Too many` markup
   go, with the keys `graph.panel.tooMany`, `graph.panel.tooManyCount`. The line is one `role="status"` element
   (`data-graph-capped`) with the text key `graph.capped` `Showing {shown} of {count} · most connected first` (the phone's
   `phone.graph.capped` text), shown when `truncated`. Its buttons: full view `graph.lowerDepth` (depth − 1) and
   `graph.filterTypes`; panel `graph.lowerDepth`; phone page as before. The `graph.showAll` command stays for view graphs only.
4. **Drawing area.** `app/ui/src/graph/room.ts` exports `LARGE_FROM = 150`, `AREA_PER_NODE = 1500` and
   `drawingArea(n: number, size: Size): Size`: `size` itself for n ≤ 150 or k ≤ 1, else both sides × k rounded to whole
   pixels, k = √(AREA_PER_NODE·n / (w·h)). Each view calls `layout(model, drawingArea(n, size), …)` and shifts the result by
   `(size − area) / 2`, so positions stay in canvas coordinates about the same centre (`layoutOnArea` in `layout.ts`, used by
   every local graph view). `data-layout-size` stays the canvas's size. With more than `LARGE_FROM` nodes on less than
   2 × `AREA_PER_NODE` px² each, or more than 300 nodes on any canvas (`marksOnly`), the layout gives room to the marks only (no label boxes) and its collision pass searches at
   most 48 px in a node's own cluster; the label plan (R243) still hides names that would meet (D-3145). Where the forces
   reach past such a drawing's room, `spread` draws them into the room's ellipse: each free node in its own direction, in the
   order of its distance, with even density, so nothing piles up at the edges (D-3148). A drawing above
   `LARGE_FROM` nodes and one below never keep each other's places: the layout is fresh; above it a filter change lays out fresh
   too (`keptDrawing`; a live update keeps the places), and a relayout doesn't glide (D-3146).
5. **Camera.** Above `LARGE_FROM` nodes `panelFit` and the phone's `fitCamera` may return less than 0.25 (not below `LEAST_LARGE`
   0.01) when the drawing needs it; a marks-only drawing is fitted by its marks (`fitBoxes`), not its names. The Graph
   display of views keeps 25 % (v1-views §57.4): `panelFit`'s lower limit is a parameter, 0.25 by default. The zoom's
   lower limit is then that fit (`View.min`), else 0.25 (D-3147). On the phone a new depth or filter fits the
   camera again when either drawing is above `LARGE_FROM` (D-3146).
6. **Fake core.** `app/ui/test/fake-graph.ts` follows 1.
7. **Performance.** `graph-ready` marks every drawn result once, as now.

## 23. The full view's filters behind `Filters` (D-3155)

Replaces the filter column of §4, §15 and §20.3.1 (`aside.graph-filters.side`) and the 960 px switch (D-988).

- `graph/FilterButton.tsx` is the button of §20.2.1 (`data-graph-filters-button`, the pill, the chevron), used by
  `GraphPanel.tsx` and `GraphPage.tsx`. In the full view it follows the `Depth` group.
- The full view's popover is `div[role="dialog"][aria-label="Filters"][data-graph-filters-popover]`, 268 px wide, 8 px under
  the button, inside the window; it holds `GraphFilters` without the panel's note. Opening puts the focus on `All`.
  `Filter types` in the cap's banner opens it.
- `aria-disabled` without links and for a deleted object; the popover closes when it turns so, and a focus inside it goes to
  the button.
- Esc closes it first wherever the focus is, also on a node. A pointer-down outside closes it; the focus goes to the button
  unless the press focused something else. While it is open, resting on a node opens no preview (AP-970).
- Open or closed is never stored: the filters are closed whenever the page opens.

## 24. Slice VG: the graph of the vault (FR-GRP-04; D-3350…D-3353, D-3358…D-3362)

Criteria: `docs/acceptance/graph-vault.md`. Plan: `docs/archive/plans/vg-vault-graph-plan.md`. Mac and phone.

### 24.1 The query (`crates/tegg-index/src/graph.rs`)

```rust
#[derive(Debug, Clone, Default)]
pub struct VaultRequest {
    /// As `GraphRequest.hidden_types`: type keys, `tag` for tag nodes; unknown keys ignored (D-977).
    pub hidden_types: Vec<String>,
    /// As `GraphRequest.type_order` (D-994), filled by the core.
    pub type_order: Vec<String>,
    /// Called with 1 after the nodes are chosen, 2 after the edges (L4 cancellation).
    #[cfg(any(test, feature = "test-hooks"))]
    pub pause: Option<PauseHook>,
}
impl GraphData { pub fn vault(&self, req: &VaultRequest, cancel: &CancelFlag) -> Result<GraphResult, GraphError>; }
impl Index { pub fn graph_vault(&self, req: &VaultRequest, cancel: &CancelFlag) -> Result<GraphResult, GraphError>; }
```

1. **Nodes.** Every node of `GraphData` (D-3359): every indexed object of every type, Daily Notes, Images and PDFs
   included, and one node per tag (D-3140, virtual tags too, a tag with a file as its winning file). `GraphData` already
   leaves out `_templates/` (FR-TPL-07) and `.trash/`; the query adds no rule of its own. A node whose `type_key` is in
   `hidden_types` is left out. No cap (D-3352): `MAX_DRAWN` doesn't apply.
2. **Shape.** A `GraphResult` as §1, read without a centre: every node has `depth: 1`; the order is vault-wide degree
   descending, then sort key (§1.6). `total` = the nodes returned, `unfiltered` = every node, `hidden` = the difference,
   `truncated: false`, `type_counts` over every node in `type_order` then by code point (§1.7), `depth_totals: [total]`.
3. **Edges.** Every pair of returned nodes joined by any way, one `GraphEdge` per pair with every way and the strongest
   kind as `style` (D-902, §19.2); in §1.6's order.
4. **Errors.** `NotReady` before the first index; `Cancelled` as §1.5 (checked every 256 nodes and every 256 rows of
   edges). No centre errors.
5. **Core wrapper.** `crates/tegg-core/src/graphg1.rs`: `graph_vault(&self, window: &str, req: VaultRequest)`, the request by value. It shares
   the window's cancel slot with `graph_neighbourhood`: a new request of either kind from the same window cancels the running one.

### 24.2 IPC

- `graph_vault(req: GraphVaultRequestDto) -> GraphResultDto` in `app/src-tauri/src/shellg1.rs`, registered for the
  desktop **and** Android (`lib.rs`, `commands.rs` allowlists; not in `ANDROID_EXCLUDED`; `build.rs` `COMMANDS`,
  `permissions/autogenerated/graph_vault.toml` and `allow-graph-vault` in `capabilities/default.json` and `android.json`).
  Errors as `graph_neighbourhood`. Its answer alone carries `linksUnfiltered` (`GraphResultDto.links_unfiltered:
  Option<u32>`, skipped when `None`): the vault's links with no filter, one per pair (D-3365), from
  `GraphData::vault_links()` / `Core::graph_vault_links()`; the other graph commands leave it out.
- `app/ui/src/graph/types.ts`: `export type GraphVaultRequestDto = { hiddenTypes: string[] };`; `GraphResultDto` gains
  `linksUnfiltered?: number`.
- `app/ui/src/ipc/client.ts`: `graphVault(req: GraphVaultRequestDto): Promise<GraphResultDto>`.
- Fake core (`app/ui/test/fake-graph.ts`): `graph_vault` answers from the same fake vault by 24.1, and `graphCalls()`
  records it with `{ cmd: 'graph_vault', req }`.

### 24.3 Route, opening and history (D-3362)

- `shell/registry.ts`: `{ id: 'graph', name: 'route.graphVault', purpose: 'purpose.graphVault', reqs: ['FR-GRP-04'],
  design: 'GraphVault' }`. `shell/routes.ts`: a bare `graph` parses to `{ id: 'graph' }`; `graph/<path>` is unchanged.
- The tab title and the window title are `Graph of the vault`. The route goes into history like any page; Back from a
  `graph/<path>` opened from it shows it with its camera and filters as left and sends no new `graph_vault`
  (`graph/vaultKept.ts`: the last answer, camera and filters per vault, in memory; App's `byHistory` tells the page it was
  reached by Back or Forward; a fresh open asks again and fits). The phone page keeps its drawing too, used when the
  canvas has the same size.
- `ipc.perfMark('route-ready:graph')` once the first result or state has painted; `graph-ready` per drawn result as §22.7.
- Opening: `go({ id: 'graph' })` from the sidebar entry, the command and the phone's Menu page.

### 24.4 The desktop page

- `GraphPage` takes `path: string | null`; `null` is the vault graph. `useGraphQuery` takes
  `req: GraphRequestDto | GraphVaultRequestDto` and calls `ipc.graphVault` when `!('centre' in req)`; with no centre there
  is no title callback, rename or deleted state.
- The page is `[data-graph-page][data-graph-scope="vault"]` (`"local"` on `graph/<path>`). Header: `h1` `Graph of the vault`
  (`graphVault.title`), then `· <vault name> · <n> objects` (`graphVault.count`; `<n>` = `unfiltered`, D-3365); the toolbar's
  `<k> hidden` as the full view's (`graph.hidden`).
  No `Depth` group, no `Recenter`, no `Fit to centre`; `Fit`, the zoom buttons and `Filters` as the full view's (§23).
- The model is `buildModel(result, …)`: with no depth-0 node `centre` is `null`; marks per R242 (tiles up to 14, dots above).
- The layout is `layoutOnArea(model, size, previous, { scale: 'full' })`; `layoutWithInfo` already runs without a
  centre (no pin, the ring of depth-1 nodes in tile mode). Unlinked nodes are placed by the forces with the rest (D-3353,
  D-3367): no extra rule, not `layoutAmong`. The first paint fits the whole drawing (`fitBoxes` on marks above `LARGE_FROM`, §22.5).
- Live updates keep the places (`previous`, D-3361); a filter change lays out fresh at any size (D-3366): the page passes
  no `previous` when the filters differ from the drawn ones. Every edge is drawn as the centreless model's
  `data-edge-tier="spoke"`, at `stroke-opacity` 0.5 (D-3371); no vault-only style. Loading after `LOADING_AFTER` (D-3358).
- The empty vault: `graphVault.empty` (`role="status"`), `Filters` `aria-disabled`; every type hidden: `graphVault.allHidden`
  with `Show all types` (D-3369).
- The preview (click, FR-GRP-06): the same popover; its actions are `Local graph` (`graphVault.localGraph`, opens
  `graph/<path>` of the node; for a tag node `tag/<key>`'s graph is its winning file's path, a virtual tag has no `Local graph`)
  and the popover's own `Open`. No `Center graph here`.
- Stored state (D-3360): `vaults[<vault>].graph.vault`, a `GraphViewStateDto` without `depth`, read with §5's rules
  (`strings`, `sizeOn`), written as exactly `{ hiddenTypes, sizeByLinks }` (R273: at most these two keys; no
  `nextGraphState`, so a key stored there by an older or newer build is not carried; QA review).

### 24.5 Sidebar and commands

- `shell/Frame.tsx`: `SidebarGraph` after `SidebarQueries`, on the Mac and on the Menu page (`variant="page"`): an `a.entry`
  with `data-command="graph.vault"`, the icon `network` (Lucide, `[data-icon="graph"]`), the label `Graph`
  (`nav.graph`), no count; `.current` and `aria-current="page"` while the route is `graph`.
- `shell/commands.ts`: `{ id: 'graph.vault', title: 'cmd.graph.openVault' ("Open graph of the vault"), section: 'navigate',
  needsVault: true, run: go({ id: 'graph' }) }`, no shortcut (⇧⌘G stays `graph.open`). On the phone it is in the Android
  command list (`ipc/android.ts`). On `graph` the commands follow D-3368: `graph.open` disabled with `cmd.needsObject`,
  `Graph: Depth n` and `Graph: Recenter` not listed.

### 24.6 The phone

- `phone/routes.ts`: `graph` leaves `PHONE_NOT_OFFERED`. `PhoneGraphPage` takes `path: string | null`; `null` is the vault
  graph: app bar Back and `Filters` (the Types sheet, `GraphFiltersSheet`, without depth), title `Graph of the vault`,
  subtitle `<n> objects · <m> links` (`graphVault.count`, `graphVault.links`; `unfiltered` and `linksUnfiltered`, then ` · <k> hidden`, D-3365).
- A tap on a dot selects it (R244 highlight, D-3354 labels) and opens `GraphSheet` with `Local graph`
  (`go({ id: 'graph/<path>' })`) and `Open`; no `Center`. A tap on empty canvas or Back closes the sheet and clears it.
- Stored state: `vaults[<vault>].graph.vault`, as 24.4. One finger pans, two zoom (`graphTouch.ts`).

### 24.7 Strings (`app/ui/src/i18n/catalog.ts`)

The keys of graph-vault.md R275 with D-3369's texts: `graphVault.title`, `graphVault.count`, `graphVault.links`,
`graphVault.canvas`, `graphVault.localGraph`, `graphVault.a11y.node`, `graphVault.empty` `There are no objects in this vault
yet.`, `graphVault.allHidden` `All {count} objects are hidden by the type filter.`, `nav.graph`, `cmd.graph.openVault`,
`phone.graph.vaultNodeName`, `route.graphVault` (= `Graph of the vault`) and `purpose.graphVault` `Every object of the vault
and its links.`. Plural forms as the catalog's other counts.

## 25. No titles at rest on dots (D-3354…D-3357)

Replaces R243's "Rule" for dot mode in every view that draws through `GraphCanvas` (full view, panel, phone tab and page,
vault graph) and in `views/ViewGraph.tsx`.

1. `graph/labels.ts` exports `labelCandidates(model: GraphModel, at: { centre: NodeKey | null; selected: NodeKey | null;
   pointed: NodeKey | null }): Set<NodeKey> | null`: `null` (every label a candidate) in tile mode; in dot mode the centre,
   `selected` and its neighbours, `pointed` (hovered or keyboard-focused) and its neighbours.
2. `GraphCanvas` passes only the candidates' items to `labelPlan`; every other label has `data-label-shown="false"` and is
   laid out but not painted, as now. `always` stays the centre and `pointed` (D-2883). Ranks are unchanged (R243).
3. At rest (nothing selected or pointed) a dot-mode graph shows the centre's label alone in a local graph (D-3355) and none
   in the vault graph or a view's Graph display; zoom adds none (D-3356).
4. A selection lasts until Esc, a click or tap on empty canvas, or a new selection (D-3357), as R244's highlight.
5. `room.ts`'s footprints are unchanged; since slice GS the layout gives a dot other than the centre no room for its
   hidden label (§26).

## 26. Slice GS: dots take room for their mark only (D-3401…D-3404; `docs/acceptance/graph-spread.md` R276)

1. **Footprints** (`graph/layout.ts`). In `layoutWithInfo` the footprint map gives a node `{ ...footprint(n, scale), lw: 0,
   lbelow: 0 }` when the graph is `marksOnly` (§22.4, as before) **or** `n.mode === 'dot' && !n.centre`; every other node
   keeps `footprint(n, scale)`. Every step that reads the map (the room clamp, the hub ring's `half`/`down`, the fill step,
   `settle`) follows. `fitBoxes(m, size, box)` drops `lw` and `lbelow` under the same condition, so the first camera fits
   the same boxes. `room.footprint`, `markRect`, `labelRect` are unchanged. Tile mode and the centre are unchanged.
2. **Fill** (D-3378 reversed). `fillOnScreen(page, margin, at?)` in `app/webkit/graph-helpers.ts` counts the marks and
   the shown labels only; the `laid` parameter is removed.
3. **Names at the edge** (`graph/labels.ts`). New exports:
   ```ts
   export const LABEL_EDGE = 4; // px on screen a shown label keeps inside the canvas (D-3404)
   /** Where a label box goes so it stays inside `canvas` (all on screen): `dx` moves it sideways so that it lies at least
    *  LABEL_EDGE inside the left and right edges (centred on the canvas when it is wider than the canvas less
    *  2 × LABEL_EDGE); when its bottom would pass `canvas.bottom - LABEL_EDGE` it goes above the mark: `above` is true and
    *  `dy` puts its bottom LABEL.gap above `mark.top`. A box that fits gives { dx: 0, dy: 0, above: false }. */
   export function labelShift(label: Rect, mark: Rect, canvas: Rect): { dx: number; dy: number; above: boolean };
   ```
4. **`GraphCanvas`**. Each label's contents sit in an inner `<g data-label-shift="">` whose `transform` React never sets.
   In R243's layout effect the canvas measures each label's box with no shift (the inner group's transform cleared), the
   node's `[data-node-mark]` box and the `<svg>`'s box, applies `labelShift`, and sets the inner group's transform to
   `translate(dx / zoom, dy / zoom)` (empty when both are 0) and `data-label-above="true"` on the label group when
   `above`; `labelPlan` gets the moved boxes. It runs on the same dependencies as R243's pass; a pan keeps the plan as now
   (§22.4), so a label moved at the edge may leave the canvas during a drag until the next pass.


## 27. Slice GC: graphs show clusters (D-3423…D-3440; `docs/acceptance/graph-clusters.md` R277…R281)

Above 14 drawn nodes (`model.nodes.length > MARK_MODE_LIMIT`) every caller of `layoutOnArea` (`GraphPage`, `GraphPanel`,
`PhoneGraphPage`, the phone's Graph tab) uses this section instead of §20.4, §21.4, §22.4 and §26.1–2. Up to 14 nodes
`layoutWithInfo` stays but for the ring's order (§21.4.2, D-3444), and so does `layoutAmong.ts`.

1. **`app/ui/src/graph/clusters.ts`** (new, pure, no DOM; runs in a worker). Exports:
   ```ts
   /** The whole input (D-3430): no view name, distance or charge. `size` is the dot's diameter in px at 100 %. */
   export type ClusterInput = {
     nodes: { key: NodeKey; size: number }[];
     edges: [NodeKey, NodeKey][];               // one per linked pair, both ends in `nodes`
     canvas: { width: number; height: number };
     centre: NodeKey | null;
   };
   /** Node centres in drawing units (px at 100 %); the centre, when there is one, is at (0, 0). Already scaled up (R278). */
   export type Positions = Map<NodeKey, Point>;
   export const SPACING = { crossing: 1, length: 0.25, gap: 2, want: 30, least: 8, angle: 3, line: 1 } as const; // D-3431
   export const ROUNDS = 40;
   export function clusterInput(model: GraphModel, canvas: { width: number; height: number }): ClusterInput;
   /** Cluster number per node, from the links alone; the centre is left out (not in the map). */
   export function clustersOf(input: ClusterInput): Map<NodeKey, number>;
   /** R278: the factor (≥ 1, both axes) of `scaleUp`, which multiplies every position about (0, 0) with it. The layouts
    *  return scaled positions; scaling those again gives 1 (± 0.1 %). */
   export function scaleFactor(input: ClusterInput, positions: Positions): number;
   export function scaleUp(input: ClusterInput, positions: Positions): Positions;
   export const LINK_MAX: number;             // the mean link length that stops the scaling; the owner sets it (D-3435)
   /** The forces' picture, outer ring included. */
   export function quickLayout(input: ClusterInput): Positions;
   /** The final pass in slices: each `next()` does a bounded piece of work and the return value is the result. */
   export function finalSteps(input: ClusterInput, quick: Positions): Generator<void, Positions, void>;
   /** `finalSteps` run to its end. */
   export function finalLayout(input: ClusterInput, quick: Positions): Positions;
   /** Live update (D-980): nodes of `kept` stay where they are; each new node gets a free place near its first kept neighbour. */
   export function placeNew(input: ClusterInput, kept: Positions): Positions;
   ```
   Equal input gives identical positions, whatever the order of `nodes` and `edges` (they are sorted by key inside). A
   link from a node to itself, a repeated pair or an end missing from `nodes` is ignored. An empty graph gives an empty map.
2. **`app/ui/src/graph/layoutJob.ts`** (new):
   ```ts
   export type LayoutJob = { cancel(): void };
   /** `quick` then `final`, each once, both asynchronous; nothing after `cancel()`. */
   export function runLayout(input: ClusterInput, on: { quick(p: Positions): void; final(p: Positions): void }): LayoutJob;
   ```
   It runs `clusters.ts` in a module worker (`layoutWorker.ts`). If the worker can't start, fails, or gives no first answer
   within 1 s, the same functions run on this thread (later jobs too after a failure or two late starts in a row), `finalSteps` in slices of at most 12 ms with a task break between
   them; the result is identical. Module workers are not verified in the packaged app (`jobs/bridge.ts`), so the build
   checks that first; if they don't run there, the slices are the product path and NFR-PERF-11 AC-12 holds for them.
   Build notes: the worker posts `{what: 'started'}` as its first answer; `quickSteps(input)` (a generator, beside
   `quickLayout`) is what the slices run; `geometry.ts` holds `Point`, `seeded` and the zoom limits, so that the worker
   imports no DOM code. `quickLayout` first places the clusters as discs (10 seeded tries, the one with the fewest crossing
   links is kept); the final pass adds penalties for a dot touching another note's line and for gaps under 8 px.
3. **Camera.** `fitDrawing(positions: Positions, sizes: Map<NodeKey, number>, canvas): DrawingView` (`GraphCanvas`'s `View`) in `clusters.ts`: the box round
   all marks centred on the canvas (D-3432), zoom at most 1, margin `FIT_MARGIN` = 24 in every view (D-3435), `min` set when the
   zoom is below `ZOOM_MIN` as §22.5. *Fit to screen* uses it too. Scaling up (`quickLayout`, `finalLayout`) is one factor ≥ 1 for
   both axes, limited by the canvas less the margin and by `LINK_MAX`, the mean link length (its value from pictures, D-3435).
   The final pass ends with up to 10 rounds of `clearMarks` and the scaling: it moves dots that nearly touch, that lie under the
   centre's name (a fixed room `NAME`, 124 × 21 px on screen under the centre's mark, so that `ClusterInput` stays the same for every
   view) and, where at most `FEW` = 40 are left, dots on other notes' lines or under 8 px apart. `MOST_WORK` ends the pass early in a
   graph that is one tangle (about 10 s on the reference Mac); graphs in clusters stay well under it.
4. **Marks.** `dotSize(degree: number): number` in `marks.ts` = 10 + 8 · √(min(degree, 20) / 20), with the vault-wide degree
   (D-3434). In dot mode `buildModel` gives a non-centre node this size with *Size nodes by links* on, else 10; the centre 16.
   `data-size-step` keeps its value on every node (the D-975 step names; a dot's drawn size no longer follows it); dots also carry
   `data-node-size="<px>"`. `GraphCanvas` draws a dot
   max(size · zoom, `DOT_MIN_SCREEN` = 4) px wide on screen. Link opacities above 14 nodes: `CLUSTER_EDGE.spoke` 0.3,
   `CLUSTER_EDGE.rest` 0.2; without a centre every link 0.2. Type pages' display keeps its sizes and opacities.
5. **Two steps in a view.** A fresh layout: `runLayout`; on `quick` the nodes are drawn with `fitDrawing`'s camera, the
   canvas `svg` gets `data-graph-state="quick"` and `graph-ready` is marked after two frames as now. On `final` the nodes
   glide from the quick to the final positions in `GLIDE_MS` (240 ms), the camera with them, unless the user panned,
   zoomed or selected since `quick`: then the camera stays, also after a vault change in between. *Fit to screen* and a selection the
   app makes itself aren't the user's in this sense. A vault change during the glide puts nodes and camera at its end at once. At the end `data-graph-state="settled"` and the new mark
   `graph-settled` (after two frames); the `svg` then has `data-graph-pass="run"` (the pass always runs; `MOST_WORK` and `MOST_CLEARING` may end it early). Under Reduce motion both are set at once. Up to 14 nodes, and after `placeNew`, both
   marks come together, with `data-graph-state="settled"`.
6. **When it is fresh.** A first paint, a depth change, a filter change (D-3436), a canvas size change (D-2924's delay) and
   crossing 14 nodes. A vault change uses `placeNew` on the final positions, or on the quick ones when it arrives before
   `final`; then the running job is cancelled and a new one starts. A new job always cancels the old one.
   A new node linked to nothing drawn goes into a free corner of the box round the drawing, which the camera shows, else outside it.
   A filter or depth whose picture is kept from this session, at the same size, shows that picture again (Back, a depth shown before).
7. **Not used** above 14 nodes any more: the hub ring, `fill`, `spread`, `settle`, `drawingArea`, `marksOnly`, `keptDrawing`'s size
   rule and the panel's `distance`/`charge`. `spread`, `marksOnly`, `keptDrawing` and `LEAST_LARGE` are removed. `layout()` itself
   still answers above 14 nodes, and `layoutOnArea` and `drawingArea` are still exported, as older tests call or load them.
   Build note: the three views share `useClusterDrawing.ts` (positions, camera, marks and the `svg`'s attributes). Until the
   quick picture is there the previous picture stays on screen, unless the centre changed.
8. **Tests.** `webkit/serve-built.ts` `EXPOSED` gains `src/graph/clusters.ts` and `src/graph/layoutJob.ts`. R281's generators
   live in `app/test/graph-clusters-data.ts`. Position-reading helpers wait for `[data-graph-state="settled"]`. To hold the final
   result back (FR-GRP-01 AC-102), the page reads `window.__TEGG_TEST_HOLD_FINAL__` (a promise) before it applies `final`.
9. **Links that needn't cross (D-3589).** `finalSteps` returns today's picture when no link crosses in it, or when more cross than
   there are links. Else two more ways, each on the groups that still have crossings: *again*, `tune` from round 20 with 8 for a
   crossing, and *anew*, `uncrossed`: `graph/planar.ts` finds an embedding (`embed`, `isPlanar`), draws it with straight lines
   (`arrange`, `straight`), opens it (`spread`), turns it to fit the canvas, and `tune` runs with a crossing at 1e5. A group of up to 200 notes that has to
   keep crossings is drawn without the links crossed most, which are put back; a larger one, or one of more than 1,500, isn't
   drawn anew. *Again* comes first. *Anew* comes first for a group of more than 200 notes that can be drawn without crossings, and where every group
   that crosses can be and more than a quarter as many crossings as links are left (`UNCROSS.many`); it is left out where some crossings
   have to stay, for a group of more than 60 notes (`UNCROSS.few`) with more than a third as many crossings as links (`UNCROSS.hard`): it takes longest there and gains least.
   It is given up early when the opened drawing would be shown at less than 0.4 of today's zoom (`UNCROSS.hopeless`; 0.55 above 200 notes, `UNCROSS.slow`). Where only the clearing of the
   marks made the crossings, *again* repeats the clearing alone with a crossing at 400. A picture is
   taken when it has fewer faults (crossings, and dots on lines), at most 0.1 more of its dots have less than half the wanted gap, and its first camera
   zooms to at least 0.6 of today's. The values are in `UNCROSS`.
