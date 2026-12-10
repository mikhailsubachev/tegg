# AND-5a owner checks (the local graph on the phone)

slice: AND-5a
checked by: owner (not yet run)

These need the owner's phone, so Claude could not run them (D-62: Claude uses generated vaults only). They come from
`docs/acceptance/android-graph.md` FR-UX-01 AC-12 and § "Owner checks", and run on an AND-5a test build (D-2042) with a
copy of a generated vault, never the real vault. Record the results below each item: pass, or each deviation as an
issue number or "accepted".

## FR-UX-01 AC-12: design review on the phone

Compare with board `MobileGraph` G1…G5 and the five-item bars of `Mobile`, `Mobile2` and `MobileSync`, in light and in
dark, with gesture navigation and with three-button navigation:

- [ ] The bottom bar with `Graph` on several routes
- [ ] Plán's graph at depth 1 and depth 2
- [ ] A selection with its preview sheet
- [ ] The `Depth and filters` sheet
- [ ] Rozcestník with its banner (the 60-node cap)
- [ ] The empty graph page

Deviations:

## OC-15: touch on a real phone

One-finger pan, pinch around the fingers, one-handed `+`, `−`, `Fit`; taps on 10 px dots near each other select the dot
under the finger; a double-tap does nothing; the sheet's body scrolls without moving the graph (FR-GRP-01 AC-63,
FR-GRP-03 AC-11…AC-13, FR-GRP-06 AC-13).

Result:

## OC-16: TalkBack through a graph

Swipe through the nodes of a depth-2 graph, hear each node's name with its connections and depth, double-tap to
select, the sheet's heading read next, `Open`, Back (FR-UX-08 AC-39, AC-40; D-3010).

Result:
