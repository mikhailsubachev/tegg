# QA review: Computers in the Drive chooser (claude/drive-computers)

Reviewed head 9182bf46 (tree bd5cc8b7), `./verify push` PASS on that tree; reviewer: qa-reviewer agent, 2026-12-08.
Scope: FR-VLT-01 AC-33, AC-34 (D-2821, D-2824, D-2825; BRD v1.362, v1.363), contract android-sync §26 and §8.1, board
MobileSync A1 chooser fixes, board updates.

**Verdict: approve (ready with notes).** No blockers, no T1 findings.

## Sync correctness (D-2825)
Without `restrictToMyDrive` the changes feed carries shared and parentless entries. `changes_view` keeps only folders
reachable from the pairing's folder and files under them (`engine/scan.rs`), so those rows are read and dropped, as My
Drive rows outside the vault were before. A computer's ancestor chain ends at the computer; `reread_chain_from` and
`setup::folder_path` both give `My Mac/Trezor`.

## Notes (all minor, left for later; none changes behaviour required by the ACs)
1. `DriveRemote::computers` lists every owned folder (1,000 per page) to find the parentless ones; on a Drive with many
   folders the chooser's first page waits for N/1000 requests. The query is OC-5's and §26.1's. Possible follow-up: load
   the Computers section after My Drive's folders, or cache it for the setup.
2. A failing `computers()` fails the whole first page. Showing My Drive's folders without the section would degrade more
   gracefully; not specified by the contract.
3. An orphaned owned folder (its shared parent removed) also has no parent and would be listed under Computers. Pairing
   inside it still syncs correctly; only the label is off.
4. `MemRemote::changes` doesn't model `restrictToMyDrive`; D-2825's guard is the URL assertion in
   `fr_syn_20_ac4_change_pages_parse`.
5. No L4s test feeds foreign change rows (a parentless folder, a file under a foreign folder) through the engine. The
   filter is unchanged; such a test would back D-2825's sentence.
6. The board A1 chooser fixes (`Tegg's own storage`, the path placeholder) are in contract §26.3 but have no AC test.
7. The L5p half of AC-34 sets `folderPath` on the fake; the derivation is covered by `setup_folder_path.rs` and the L4s test.

Info: the `AC-Test-Change` trailer on `fr_syn_20_ac4` is present (`ac-test-protection` passed) and the change strengthens
the test; test data is synthetic (D-62); new strings are in the catalog; `folder_path` moved into the platform-neutral
`tegg-sync` (AR-03).
