# Grouping by linked object, review in query views, Inbox membership in queries

Status: accepted by the owner, 2026-12-21: AP-A0…AP-A6 → D-3453…D-3458, AP-B1…AP-B3 → D-3459, AP-C1 option (a) → D-3460; group headers → D-3461, D-3466; review on Quick and Daily Notes → D-3462…D-3465.
Scope (owner, 2026-12-21): everything below except step 4 in one slice, the full process (ACs, contract, red tests, build, QA, PR).
Requirements touched: FR-QRY-01, FR-QRY-02, FR-QRY-05, FR-INB-01, FR-INB-02, FR-TYP-12, FR-DLY-05, FR-CAP-04.

## Why

The Inbox (FR-INB-01, D-554, D-555) and a saved query `review is unreviewed` show almost the same objects, but:

- the Inbox can review, convert, append and link, while a query card can't change `review` (the pill is static, D-600);
- a query can group, while the Inbox groups only by date (D-555);
- the query misses Quick Notes and Daily Notes with no `review` value, which the Inbox lists (D-554, D-330);
- grouping by a relation over several types works only when every type has the same key with the same kind (D-1807), so
  Coms and Tasks that link to a Project through differently named properties can't be grouped by Project.

The owner wants an inbox that groups by linked object. Steps 1–3 give queries what they lack; step 4 (the Inbox page
itself) is left for later.

## Already decided

- **AP-A0 (owner, 2026-12-21: "count body links too").** "Linked" means the same links as the `links_to` filter: body
  links, embeds, relation values and links inside property text; not tags (queries.md R-filters, FR-LNK-01).

## Step 1: group by linked type

- **AP-A1 What it is.** A query can be grouped by `Linked: <Type>`. Each lane is one object of that type that a
  result item links to (AP-A0), whatever property or body text the link is in. It works over one type, several types and
  all types, because it doesn't read the result types' properties (no D-1807 check).
- **AP-A2 Lanes.** Like relation lanes (D-1791, D-1769): one lane per linked object, ordered by title (collation); an item
  that links to two such objects is in both lanes; items that link to none go to a `No <Type>` lane, always last, shown
  only when it has cards. A lane header is the object's link chip and opens it. Counts per lane.
  - Proposed: links that resolve to nothing, links to objects in `.trash/` or `_templates/`, and an item's link to itself
    make no lane (unlike D-1805, because an unresolved link has no type).
- **AP-A3 No dragging, no `+`.** Lanes aren't drop targets and have no `+`: a drop wouldn't know which property or which
  place in the body to change. (Alternative to decide later: a drop adds a body link `[[lane]]` at the end, as Inbox
  `Link to…` does.)
- **AP-A4 Menu.** The toolbar Group menu (D-2194) gets one **Linked object** item after the properties, opening a submenu of types with a filter field (D-3456), listing every type
  except Image and PDF; Daily Note is included. It is offered for every query, including multi-type ones, where the menu
  today has only None, Tags, Created and Modified (`app/ui/src/views/display.ts:119`).
- **AP-A5 File format.** `group_by: { linked: <type key> }` in the query file and in a usage's settings. A mapping, so it
  can't clash with a property key; an older build reads it as a broken `group_by` and shows the view ungrouped with the
  D-1807 notice, so nothing is lost. A type key that no longer exists is a broken `group_by` too. A type rename patches
  it like the other type keys in query files.
- **AP-A6 Displays.** Works in List, Table and Wall, like every grouping (D-2172…D-2186); on the phone as the phone
  shows other groupings (FR-QRY-05 phone ACs).
- **Not proposed:** grouping by objects that link *to* the item (backlinks), and grouping by "any linked object" (too
  many lanes).
- **Decided (D-3456):** the Group menu lists every type except Image and PDF.

## Step 2: review from a query card

- **AP-B1 The pill becomes a control.** On a Wall card (query page or query block; not List chips or Table rows, D-3459), the `Unreviewed` pill is
  a button: click or `R` on the focused card writes `review: reviewed` (one write, FR-SYN-06), as the Inbox checkbox does
  (FR-INB-02). Changes D-600 for query cards only; link chips stay static.
- **AP-B2 The card stays.** If the query filters on `review`, the reviewed card stays in place dimmed, with a `Reviewed`
  pill that undoes it, until the view is left or its filters change (as D-556). Counts update at once.
- **AP-B3 Palette.** The existing `Mark reviewed` / `Mark unreviewed` commands (D-562) act on the focused card in a view.
- **Decided (D-3459):** no bulk `Mark all reviewed` in query views.

## Step 3: Inbox membership in a query

- **AP-C1 Option (a), proposed.** `review is unreviewed` matches what the Inbox lists: also Quick Notes and Daily Notes
  whose `review` is missing or not `reviewed` (D-554, D-330). Virtual Daily Notes never. Existing queries may gain those
  items, which is what D-330 already says a missing value means.
- **AP-C1 Option (b).** Keep the filter as it is and add a filter `in inbox` (`inbox: true`), matching D-554 exactly.
  Clearer, but a second way to say almost the same thing.

## Step 5: group headers (D-3461, D-3466)

Every grouping in List, Table, Wall, Board and Schedule (date groups included) on the query page, the type page, query
blocks and the phone: groups as bordered blocks, a tinted header strip with chevron, 18 px bold title, count chip
(`N items`); a linked object's title is a link without fill with ↗ that opens it; no type icon; current period in the
link colour, Overdue in the danger colour, `No <attribute>` muted. Board columns: the strip without a chevron. Replaces
the current group's tint and bar (D-2183-style `group-current`). Design: board pages `Linked grouping & review`, `Views`,
`Tasks · Schedule`, `Tasks · Kanban`.

## Step 6: review on Quick and Daily Notes can be switched (D-3462…D-3465)

- `Review::Locked` goes; `review: locked` is read as on; new vaults write `review: true` (`crates/tegg-vault/src/new_vault.rs`).
- Inbox membership is `review: unreviewed` only, for every type (core `inbox5b.rs` `member`, UI `review.ts`); D-3460
  then holds trivially.
- New Quick Notes (capture included) and Daily Notes write `review: unreviewed` while the type's review is on.
- One-off backfill job per vault (D-3464) with a restore point and a machine-local done mark.
- Type settings: the review switch is enabled for both; switching uses the D-3338…D-3341 job.
- While off: no `Mark reviewed` in the Daily header or palette for it, no Inbox hint in the capture window.

## Step 4 (later, not for now)

Whether the Inbox page becomes a built-in query (the D-554 membership, the D-555 date groups as its default grouping)
with the triage keys (C, A, L, #, bulk) on top. That would give it Linked grouping for free, but reopens D-555, D-556,
D-561 and the phone Inbox (D-2403, D-2515).

## Where the work is

- Core: `crates/tegg-core/src/queries_q.rs` (`group_attr` :2718, relation lanes :2903, `links_to` :2269); query file
  read/write per `docs/contracts/v1-views.md` §1.6 and the `ORDER` rules.
- UI: `app/ui/src/views/display.ts`, `ViewPanel.tsx`, `QueryBlock.tsx`, `app/ui/src/cards/CardPill.tsx:114`.
- ACs: new sections in `docs/acceptance/views.md` (FR-QRY-05) and `queries.md` (FR-QRY-02 for AP-C1), then a contract
  section, red tests, build (the usual slice order).
