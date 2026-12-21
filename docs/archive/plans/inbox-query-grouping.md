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
- Contract: `docs/contracts/v1-views.md` part seven §62–§69 (linked grouping, IPC, Group menu, group headers, Wall-card
  review, strings, tests, CP-L1…CP-L4); `ms4-jobs.md` §16 (`Review` without `Locked`, the switch on Quick/Daily Notes,
  the `review-backfill` job, its mark and `review_backfill_start`); `ms5-capture.md` §18 (membership, captures, Inbox
  text, CP-R1…CP-R3); `ms4-daily.md` §14 (first write and header follow the switch).

## Open points from the ACs

Found while writing the criteria (2026-12-21): views.md part eight (FR-QRY-05 AC-63…AC-85, NFR-PERF-07 AC-10),
inbox.md (FR-INB-01 AC-17…AC-22, FR-INB-02 AC-22…AC-27), queries.md FR-QRY-02 AC-10, types.md FR-TYP-12 AC-12…AC-18,
daily-notes.md FR-DLY-05 AC-6…AC-8, capture.md FR-CAP-04 AC-10, AC-11; fixture `tests/fixtures/vaults/linked-grouping/`.
Accepted by the owner as proposed, 2026-12-21: AP-D1 → D-3467, AP-D2 → D-3468, AP-D3 → D-3469, AP-D4 → D-3470, AP-D5 → D-3471, AP-D6 → D-3472, AP-D7 → D-3473, AP-D8 → D-3474, AP-D9 → D-3475, AP-D10 → D-3476, AP-D11 → D-3477, AP-D12 → D-3478, AP-D13 → D-3479, AP-D14 → D-3480, AP-D15 → D-3481, AP-D16 → D-3482, AP-D17 → D-3483, AP-D18 → D-3484, AP-D19 → D-3485, AP-D20 → D-3486, AP-D21 → D-3487.

| # | Issue | Proposal | Alternatives | Affects |
| --- | --- | --- | --- | --- |
| AP-D1 | **D-3460's wording and letter case.** D-3460 says `review is unreviewed` also matches Quick and Daily Notes whose `review` is missing or not `reviewed`; D-3463 then made Inbox membership `review: unreviewed` only. And the filter's `is` folds case and diacritics (AP-1302), while the Inbox compares exactly: `review: Unreviewed` would match the query but not the Inbox. | Record that D-3463 supersedes D-3460's Quick/Daily clause, and let `review is unreviewed` use the Inbox's exact rule (after NFC and trimming), so the two never differ. | Keep the folding: `Unreviewed` is in the query, not the Inbox. | FR-QRY-02 AC-10 |
| AP-D2 | **The Inbox page itself.** D-3461 covers view displays; the Inbox's own groups (Today, Yesterday, …) aren't one. Its empty text says `New Quick Notes and daily notes land here until you mark them reviewed.`, untrue once their review can be off. | Inbox groups unchanged in this slice (plan step 4); the empty text becomes `New items land here until you mark them reviewed.` | Give the Inbox groups R279's headers too. | inbox.md R60, R63 |
| AP-D3 | **Where `Linked object` sits in the Group menu.** D-3456: "after the properties"; the menu also has `Tags` and the `Dates` group. | Right after the single type's properties, before `Tags`; in a multi-type menu right after `None`. | Last, after `Dates`. | R277, FR-QRY-05 AC-63 |
| AP-D4 | **Order of the submenu's types.** | The sidebar's order (D-121): Page, Task, Quick Note, Daily Note, then Tag, then user types by name (D-122). | All by name. | R277, FR-QRY-05 AC-63 |
| AP-D5 | **Strings and names.** | Button `Linked: <Type>` (singular name), tooltip and name `Group by Linked: <Type>`; lane `No <Type>`; Type settings `<Display> · by Linked: <Type>`; the filter field's placeholder `Filter types`; the Wall pill buttons named `Mark "<title>" reviewed` / `Mark "<title>" unreviewed` (visible text `Unreviewed` / `Reviewed`). | `Linked <Plural>`; `No linked <Type>`. | R277, FR-QRY-05 AC-63, AC-70, AC-84, FR-INB-02 AC-22 |
| AP-D6 | **A link to a day without a Daily Note file** (`[[2026-12-24]]`, a virtual note) in `Linked: Daily Note`. | No lane: there is no object (as an unresolved link). | A lane for the day, opening the virtual note. | R277, FR-QRY-05 AC-65 |
| AP-D7 | **Lane ties, `lane_order` and grips.** D-3454 orders lanes by collation; part five lets relation groups be reordered by a header drag (`lane_order`). | Equal titles by NFC path; `lane_order` ignored and kept; no grip (as period groups, D-2681). | Allow reordering with `lane_order` as relation lanes. | R277, FR-QRY-05 AC-64, AC-68 |
| AP-D8 | **`group_by: { linked: image }` or `pdf` written by hand.** The menu never offers them (D-3456). | A broken `group_by` with the notice. | Valid: lanes of Image objects. | R278, FR-QRY-05 AC-72 |
| AP-D9 | **"Narrow places" and "view 20 px"** (D-3461). | Narrow = query blocks in a note's column and the phone (group title 16 px); the view title = the heading of the page or block holding the view (query page title, type page title, block title). | Narrow = Board columns only. | R279, FR-QRY-05 AC-76, AC-83 |
| AP-D10 | **"Overdue in the danger colour."** Views have no Overdue group: the Schedule's lane is `Today & overdue` (R203; Q2-T removed the old sub-groups). | No new group in this slice; the today lane's title is in the link colour as the current period; the danger colour is used where an Overdue heading exists. | Split the lane into `Overdue` and `Today` as the `TasksQSchedule` board may show (a lane change for its own decision). | R279, FR-QRY-05 AC-81 |
| AP-D11 | **What the backfill shows** (D-3464 names no label or message). | Backup label `Give Quick Notes and Daily Notes a review state`; a non-modal status `Marked <n> notes Unreviewed so they stay in the Inbox` with `Show`, no Undo (restore from Settings › Backups). | Ask first with a dialog and the count. | FR-INB-01 AC-19 |
| AP-D12 | **A run that finds nothing.** | No backup and no message when nothing would be written (first run included), as D-3340 has no dialog then. | Always a backup. | FR-INB-01 AC-20, AC-21 |
| AP-D13 | **Skipped and online-only files** (T2). A file changed between plan and write, or online-only in iCloud, is skipped; once the done mark is set it is never backfilled and silently leaves the Inbox. | Set the mark only when every target was written or found valid; list skips with `Retry` (as FR-TYP-12 AC-9), and rerun at the next open for those left. | Set the mark anyway and list the skips once. | FR-INB-01 AC-22 |
| AP-D14 | **The phone.** Bulk jobs are refused there (D-2007, FR-TYP-12 AC-10). A phone that opens a synced vault first would show a smaller Inbox until a Mac runs the job. | The phone doesn't run the job; the Mac's writes reach it through sync. | Run it on the phone, without a backup zip. | FR-INB-01 AC-22 |
| AP-D15 | **R on a Wall card with no pill** (reviewed, in a query that doesn't filter on `review`). | Nothing; `Mark unreviewed` in the palette still works. | R toggles as in the Inbox. | FR-INB-02 AC-23 |
| AP-D16 | **"If the query filters on review"** (D-3459). | Any filter item whose attribute is `review`, at any level, with any operator. | Only a top-level `review is unreviewed`. | FR-INB-02 AC-22, AC-24 |
| AP-D17 | **Wall cards on a type page tab and on `All <plural>`.** D-3459 names query pages and query blocks. | The same button there (they are the same views). | Static pills there. | FR-INB-02 AC-26 |
| AP-D18 | **Wall cards on the phone.** | Static pills (phone views stay read-only; review from the note, android-edit.md FR-INB-02 AC-18). | A tap writes, as on the Mac. | FR-INB-02 AC-26 |
| AP-D19 | **A template with a `review:` key while the type's review is off** (daily template, Quick Note template). | No `review` key is written (the system value wins, D-325; matches `capture_create`'s refusal, D-604). | The template's value is copied. | FR-TYP-12 AC-16, FR-DLY-05 AC-6 |
| AP-D20 | **A Daily Note with an explicit `review` while Daily Note's review is off** (another program wrote `review: unreviewed`). It is an Inbox member (D-3463), but D-3465 removes the header button; other types show the control on an explicit value (D-591, inbox.md FR-INB-03 AC-7). | Show the header control while the note has a `review` value, as other types; hide it only when there is none. | No control while off, whatever the note says. | FR-DLY-05 AC-7 |
| AP-D21 | **Previews on a header's link.** Part five's relation group header was a chip that previews (D-1164). | The new title link previews like any reference (FR-LNK-12), hover or click per Settings. | No preview: it only opens. | R279, FR-QRY-05 AC-79, AC-80 |
