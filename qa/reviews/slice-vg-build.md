# QA review: slice VG (the graph of the vault, no titles on dots)

Branch `claude/vault-graph`, merged as mikhailsubachev/tegg#239 (merge 61611a69, 2026-12-18). Two reviews by the
`qa-reviewer` agent; the full reports stayed in the build session, this file keeps their findings and outcomes.

## First review (before the WebKit run)

Findings fixed in a26f9681 (D-3362, D-3365):
- `graph_vault` was missing from the Tauri command list, its permission file and the Mac and Android capabilities.
- Back and Forward re-asked and refitted the vault graph; the answer and camera are now kept per vault for the session
  (`app/ui/src/graph/vaultKept.ts`, R273).
- The phone subtitle's `<m> links` counted the filtered edges; the core now returns `linksUnfiltered` (D-3365).
- `goto.graph` and the phone's `graph.vault` command were hidden by the shell and phone command lists.
- Contract §24.2…§24.6 aligned with the build (edges are one tier, §24.4).

## Second review (head 7f5dd84c, push gate passing)

Verdict: not ready, one major finding; no data-safety issue.
- **Major, fixed:** Back could restore an out-of-date vault graph after the vault changed while another page was shown
  (R273 allows the kept answer only for an unchanged vault; D-3361). A session-long change counter now invalidates the
  kept record. Regression test `app/webkit/bug_vgqa2_fr_nav_03_back_after_a_change_asks_again.test.ts` (red eda673d6,
  fix 8fcd2a8f).
- Minor, fixed (8fcd2a8f, 77a74156): the kept record is keyed by the vault's NFC path, not its name; the phone's vault
  graph lists its controls as commands (FR-UX-03); the unfiltered link count comes from the same index read as the
  answer (`graph_vault_counted`); `vault()`'s doc comment; contract §24.4 says `graph.vault` holds exactly
  `{ hiddenTypes, sizeByLinks }` (R273).
- Minor, kept: the `one` form of `graphVault.allHidden` ("All 1 objects …") is the text the owner approved in D-3369
  and matches the local graph's `graph.allHidden.types`.
- Minor, deferred: graph headers join their parts with a hard-coded ` · ` (NFR-OTH-02); `docs/plans/open-items.md`
  item 13.
- Noted as decided: D-3378 relaxes R257's fill checks; spreading the dots is slice GS (open-items item 12).

Every changed existing AC test is covered by an owner-approved decision: D-3363, D-3372…D-3379, D-3400.
