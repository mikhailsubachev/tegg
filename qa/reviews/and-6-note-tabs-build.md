<!-- Saved by the lead from the read-only `qa-reviewer` agent's report, 2026-12-12. -->

## Follow-up (2026-12-12, owner: "continue with the QA fixes"; D-3067)

- Finding 1 (no passing gate on the head tree): `./verify push` runs again after the fixes below.
- Finding 2 (stale local `main` in review-prep): the review was done against `origin/main` 700f9ec9; the diff for the
  record is `700f9ec9..HEAD`.
- Finding 3 (the outline jump focuses a heading inside the editor; the keyboard may show on the device): kept until
  LA and the owner's check (`qa/manual/and-6.md`) show whether the keyboard appears.
- Finding 4 (T1, a typed property value lost when the merge banner or the deleted alert shows): fixed; the field
  commits first on the phone (merge banner, deleted alert, sync copy, type move); regression tests `bug_and6qa_…`.
- Finding 5 (AC-68's tour can skip steps): every step is mandatory now (`AC-Test-Change`, D-3067).
- Minor findings:
  - Navigation by any control commits a typed property value (`go`, Back and Forward in App), not only system Back.
  - Weak outline assertions made unconditional.
  - A rotation anchors in the shown tab's panel.
  - The retired strip's and sheet's CSS was removed, and so was `App.tsx`'s unused `pendingTabs`.
  - `qa/manual/and-6.md` written, and the CLAUDE.md status entry added.
  - AC-31's test change was counted under D-3065.
  - The D-3066 visual details are listed for the owner's design review.
- Accepted as they are (D-3067):
  - the tab commands listed on a deleted note's route (they do nothing there);
  - `OutlineTab` feeding the tree to `outlinePageRows` (same rows);
  - `PhoneProperties.tsx` kept as a re-export (D-3066).
- Still open: LA on the emulator (FR-UX-08 AC-44 and FR-SYN-03 AC-51 are LA only), the owner checks.

# QA review: claude/android-search-design-e8e7a1 (slice AND-6, note tabs on the phone)
Head: 40d1abd80b9f6c4272ab628311fe41ef2f6a1055  Tree: 38a91e008391c00613d7b86f2d155a502dd96af3  Verify: fail (bc9c44ee99, not the head tree)
Verdict: **not ready**

The DOM, the commands, the catalog keys, the removed items and the Android command set match the contract. Not ready
because the last `./verify push` did not pass on this tree, and because of three major findings, two of which only LA
on the emulator can confirm.

## Findings

1. **[blocker]** `.verify/review/context.md:7`: the last `./verify push` failed, on tree `bc9c44ee…`, not on the head
   tree.
2. **[major]** review-prep used a stale local `main` (`130aaff7`; `origin/main` is `700f9ec9`), so `diff.patch`
   carried about 150 merged commits. The AND-6 files were reviewed in the tree.
3. **[major]** `app/ui/src/pages/NotePage.tsx:1674-1680`: the Outline jump focuses the heading inside the
   ProseMirror editing host (`tabindex=-1`, `focus()`). On the Android WebView this is likely to give the editor the
   focus and show the keyboard, against FR-EDT-11 AC-23 (D-3056, D-3062). The L5p test only checks the fake IME calls,
   so only LA (`android_note_tabs.ac.test.ts:109`) covers it.
4. **[major, T1]** `NotePage.tsx:1837` with `:931`, `:941`: under the merge banner or the deleted alert the Properties
   tab turns read-only, replacing a focused field before it commits; `mine: ed.text()` is taken without it, so the
   typed text is lost silently (FR-EDT-07 AC-28, NFR-REL-02).
5. **[major]** `app/webkit/phone_tabs.ac.test.ts:875-921` (`tourNote`, FR-SYN-06 AC-68, T1): the tour does less than
   the AC (no date picker, the folded-callout jump not guaranteed, steps wrapped in `.catch` or `if (await seen(…))`),
   so the zero-writes assertions may guard actions that never ran (TS-I5).
6. **[minor]** `app/ui/src/phone/back.ts:38`, `PhoneFrame.tsx:220`, `:246-249`: only system Back calls
   `commitFocusedProperty()`; the app bar's Back, the bottom bar and chips or links rely on the tapped control taking
   the focus. No test covers it.
7. **[minor]** `app/webkit/phone_tabs_outline.ac.test.ts:168`, `:175`: a conditional `dirty()` assertion and an
   unasserted `selectedIs(page, 'note')` (TS-I5).
8. **[minor]** `PhoneFrame.tsx:132-135`: hidden panels are `visibility: hidden` with `display: block`, so
   `getClientRects()` is always non-empty and rotation always anchors in the Note panel.
9. **[minor]** `app/ui/src/phone/commands.ts:155`: `hasFile` is `!!r?.param` for `note/<path>`, so the tab commands
   are listed on a deleted note, where there are no tabs.
10. **[minor]** `app/ui/src/phone/OutlineTab.tsx:18`: the tree is passed to `outlinePageRows`, which takes headings;
    the output is the same.
11. **[minor]** Dead code: `App.tsx:971` `pendingTabs`; `PhoneProperties.tsx` (a re-export nothing imports);
    `phone.css:372-387` rules of the retired strip and sheet.
12. **[minor]** D-3066 recorded visible choices no board or owner decided (40vh below the Links lists, 70vh past the
    Note tab's end, the badge offset, the `phone.properties` alias, `phone.graph.tabCount`); `qa/manual/and-6.md` and
    the CLAUDE.md status entry were missing.
13. **[minor]** 40d1abd8 changes FR-LNK-01 AC-31's test under D-3065's trailer, which doesn't name it (the assertion
    is not weaker).
14. **[note]** Only the head commit's trailer could be read; the push gate's trailer check confirms the others.

## What checks out

- The tablist, tabs and tabpanels follow §4.1 and §5; the §8.1 commands are present and `phone.graph` is gone; the
  §10 catalog keys are present and the removed ones are gone.
- `lastNote.ts`, `android_last_note_*`, `PhonePropertiesView` and the `graph` route are removed; `index_related` is in
  `ANDROID`.
- The tab state lives only on the in-memory history entry; no new write path.
- Leaving Note flushes the composition, blurs and hides the keyboard with the editor kept mounted; leaving Properties
  blurs the field; HOME's `flushHidden` finds the tab's `[data-attribute-panel]`.
- One backlinks read feeds the badge and the list; Related and Graph mount only while shown.
- AR-03 and the desktop: no regression found; each shared change is chosen by `isPhone()` or keeps its default, and
  the `serve-built.ts` redirect (965f2dd8) is test tooling only.

## AC coverage

Every AND-6 AC has its named test (L5p `app/webkit/phone_tabs*.ac.test.ts`, LA `app/e2e-android/android_note_tabs*`,
L1 `app/test/phone_tabs.ac.test.ts`, host `ac_android_commands.rs`). LA only: FR-UX-08 AC-44, FR-SYN-03 AC-51. LA parts:
FR-UX-04 AC-19 (keyboard, rotation), FR-EDT-07 AC-28 (HOME), FR-EDT-11 AC-23 (keyboard), FR-LNK-15 AC-37 (cold start),
FR-NAV-03 AC-21 (`KEYCODE_BACK`), FR-SYN-06 AC-68 (background, cold start), AC-69 (HOME + `am kill`), FR-STO-07 AC-22
(`run-as cat`), AR-03 AC-19 (XC and device). Manual: FR-UX-01 AC-13 (`qa/manual/and-6.md`). The retired criteria's tests
are deleted and the changed criteria's tests follow them.
