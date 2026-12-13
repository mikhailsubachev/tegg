# GL owner check (graph layout, tags as nodes)

slice: GL
checked by: owner (not yet run)

Run on the released 0.14.0 build, in your own vault. It comes from `docs/acceptance/graph.md` FR-GRP-05 AC-17 (D-2946).
Slice GL is done only after this check. Don't write titles from your vault here (D-62): "note 1", "a hub" is enough.
Below each item record pass, or each deviation as an issue number or "accepted".

Look at two notes with several heavy neighbours at depth 2, and one note with a few neighbours at depth 1. Do it in
light and in dark, in three places: the tall right panel, the full view, and the phone's graph page.

## Layout

- [ ] Small graphs sit mid-canvas at a natural size, not stretched to the window
- [ ] Heavy nodes are far from each other, each with its own leaves around it
- [ ] Labels can be read at the first paint, without zooming

## Tags as nodes (D-2981…D-2999)

- [ ] A tag is a tile with the Tag icon in a small graph (up to 14 nodes), a dot in a larger one
- [ ] `#name` is below it, in the tag's own colour; a tag with no colour is grey
- [ ] Changing a tag's colour changes its mark and label in an open graph, and no node moves
- [ ] A narrow panel can hide a tag's label when there is no room (D-2998); hovering the node shows it

Deviations:
