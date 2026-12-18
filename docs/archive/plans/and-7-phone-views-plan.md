# Slice AND-7: views on the phone, sort and link chips

Status: plan, owner decisions taken 2026-12-18 (D-3380…D-3385). Next: ACs, contract, red tests, build, QA.

Source: design canvas `Tegg – Edit note page`, page `Android`, board `Mobile.dc.html` sections N3, N3a, N3b and
board `Mobile2.dc.html` (saved query page), as changed by the owner on 2026-12-18.

Runs beside slice VG (the graph of the vault, branch `claude/vault-graph`). Numbers kept apart: VG has D-3350…D-3379 and
AP-2710…AP-2719; this slice has D-3380…D-3399 and AP-2720…AP-2739. VG merges first; this branch rebases on main after.

## What changes

1. **List as link chips (D-3380).** A List on the phone shows each object as its link chip, as on the desktop: type
   icon and title, one per row, the chip's own look (not a full-width bar row). The touch target stays at least 44 px
   high (FR-UX-08). Everywhere a List is shown on the phone: type-page tabs, query pages, query blocks, tag pages.
2. **The sort sheet (D-3381…D-3384).** On a type page the sort line under the tabs is a button. A tap opens the
   desktop's sort popover as a sheet (`Sort` / `Sort of this page on this phone`): `Sort by` and `then by` levels
   (property, order), a grip to reorder, `×` to remove, `+ Add sort`, `Clear` (N3a). A chooser opens its list in place:
   the type's properties, Title, Created, Modified; the order chooser offers the orders of that kind (N3b).
   - Kept per view tab, on this phone only, in private storage (D-3381). `All <plural>` uses its existing
     machine-local sort (`typeSort`); a saved view tab gets a new `ui_state` field. Never written to the vault.
   - Type pages only; query pages and query blocks stay as saved (D-3382).
   - Table rows and the cards inside each board lane follow it; Table headers show its arrows; a tap on a header still
     does nothing; lanes keep their order (D-3383).
   - The line shows the sort in force, without `View only on the phone`; `Clear` drops the phone sort and the view's
     saved sort applies again (`All <plural>`: Modified, Newest first) (D-3384).
3. **D-2006 amended (D-3385).** Views stay read-only on the phone except this sort: no columns, grouping, filters,
   lanes, display or tab changes, and nothing is written to `.tegg/queries/` or a type file.

## Unchanged

Query pages, query blocks and the Queries page (Mobile2: one line saying what the view shows, no controls). The view
tabs as chips. Board drags stay off (D-2006). Graph tabs (AND-5b, VG).

## Parts

- UI: `app/ui/src/phone/sortLine.ts` (the line, no view-only suffix on type pages), a `PhoneSortSheet` on
  `phone/Sheet.tsx` reusing `queries/SortPopover`'s level editor, `views/ViewPanel.tsx` and `views/AllDisplay.tsx`
  (effective sort = phone sort ?? saved), `phone/phone.css` (List chips).
- Shell: `app/src-tauri/src/dto.rs` `UiStateDto.phone_view_sort: Option<BTreeMap<String, Vec<SortDto>>>`, keyed
  `tab:<type>/<name key>` as `tag_filter` (machine-local, FR-STO-07). The core's query run already takes a sort.
- Strings: new catalog keys for the sheet's title and subtitle (NFR-OTH-02).
- Commands: `Sort this view…` on the phone's command set for type pages (FR-UX-03).

## Tests

ACs in `docs/acceptance/android-views.md` (new), changing FR-TYP-09 AC-38, FR-QRY-05 AC-50 and RA11 of
`android-phone.md` where they say `View only on the phone` or "a tap on the sort line does nothing". L5p WebKit tests
at phone width (`app/webkit/phone_views_*.ac.test.ts`), a Rust test that the new `ui_state` field round-trips and is
never in the vault, and one LA run on the emulator (with the owner's OK, as always).

## Open points for the ACs

Raised by the AC author as AP-2720 and later.
