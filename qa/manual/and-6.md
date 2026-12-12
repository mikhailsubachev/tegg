# AND-6 owner checks (note tabs on the phone)

slice: AND-6
checked by: owner (not yet run)

These need the owner's phone, so Claude could not run them (D-62: Claude uses generated vaults only). They come from
`docs/acceptance/android-note-tabs.md` FR-UX-01 AC-13 and § "Owner checks", and run on an AND-6 test build (D-2042) with a
copy of a generated vault, never the real vault. Record the results below each item: pass, or each deviation as an
issue number or "accepted".

## FR-UX-01 AC-13: design review on the phone

Compare with board `MobileGraph` section 1 (V1…V5, 1b, 1c) and the redrawn N6, N15 of `Mobile` (D-3047), in light and
in dark, at the phone's widest and a 360 dp display size, with gesture navigation and with three-button navigation:

- [ ] A note with each of the five tabs selected (the selected tab's name shown only when it fits, D-3049)
- [ ] A long Properties tab with an open editor
- [ ] The Outline tab's jump and its flash on the Note tab
- [ ] Links with Backlinks and Related, and an empty state
- [ ] The Graph tab with a selection and its sheet; `Full screen` and Back
- [ ] The four-item bottom bar (Menu, Search, New, Today)

The build chose these details with no board or decision behind them (D-3066); accept or note each:

- [ ] The Links badge's place (8 px offset, 3 px padding) and `99+`
- [ ] 40vh of empty room below the Links lists
- [ ] The Note tab scrolling 70vh past its end (as the Mac, D-140)
- [ ] The Graph tab's count line (`<n> objects · <k> hidden`)

Deviations:

## OC-17: one-handed tabs

Reach and hit every tab with the thumb; the selected tab's name, the badge; no accidental `Back` or `⋯` taps
(FR-UX-04 AC-16).

Result:

## OC-18: TalkBack through a note

Swipe through the tablist, hear each tab's name and the Links description, activate `Outline`, jump, Back
(FR-UX-08 AC-43, AC-44).

Result:

## Keyboard after the outline jump (QA review of AND-6, finding 3)

On a note in the editor, open `Outline` and tap a heading: the Note tab shows the heading with its flash and **no
keyboard** appears (FR-EDT-11 AC-23, D-3056). The LA test `android_note_tabs.ac.test.ts` checks the same on the
emulator.

Result:
