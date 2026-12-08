# OC-5: Drive's Computers section, before the chooser offers it

slice: AND-4 follow-up (D-2821, BRD v1.359; prerequisite for its ACs and contract)
checked by: owner (not run yet)

D-2821 makes the phone's Drive chooser offer the folders that Google Drive for desktop syncs from a computer: Drive's
**Computers** section (`My Mac`, `My Laptop`). Google doesn't document how the Drive API lists them. This check finds
out on your account before anything is specified. It takes about 15 minutes. It uses OC-4's helper and sign-in
(`qa/manual/and-4-oc4-guide.md`, steps A and B), and **a test folder with a generated vault**, never your real vault
(D-62).

Run the commands from the repository folder in your own terminal.

## A. A test vault under Computers

1. Make a small generated vault outside My Drive, for example in `~/Documents/OC5 vault`:

   ```bash
   cargo run --release --manifest-path tools/gen-vault/Cargo.toml -- --seed 5 --notes 50 --small-images --out ~/Documents/"OC5 vault"
   ```

2. In Google Drive for desktop: **Settings (gear) › Preferences › My Mac › Add folder**. Choose `OC5 vault` and pick
   **Sync with Google Drive**. Wait until Drive shows it uploaded.
3. On drive.google.com, check that `OC5 vault` shows under **Computers › My Mac** (or your Mac's name).

## B. What the API shows

1. If OC-4's sign-in has expired, sign in again:

   ```bash
   node tools/oc4/drive-check.mjs signin
   ```

2. List the top folders outside My Drive:

   ```bash
   node tools/oc4/drive-check.mjs computers
   ```

   **Record** for item 1:
   - whether your computer (`My Mac`) is listed, and whether its `parents` are `none`;
   - whether `OC5 vault` appears among the folders in it.
3. Copy `OC5 vault`'s id from that output and check that the walk works under a computer:

   ```bash
   node tools/oc4/drive-check.mjs audit --folder <OC5 vault's id>
   ```

   **Record** for item 2: the counts, and whether `.md` files have an `md5Checksum` (item 9 of OC-4).
4. Check that changes reach the changes feed (item 3):

   ```bash
   node tools/oc4/drive-check.mjs mark
   ```

   Edit one note in `~/Documents/OC5 vault` on the Mac, and wait until Drive shows it uploaded. Then run:

   ```bash
   node tools/oc4/drive-check.mjs changes --folder <OC5 vault's id>
   ```

   **Record** whether the edited note is listed, with a new md5.

## C. Clean up

Remove `OC5 vault` from Google Drive for desktop's synced folders, and delete it on drive.google.com (Computers ›
My Mac). Delete the local folder.

## Results

| Item | Question | Result |
| --- | --- | --- |
| 1 | Is each computer a folder with no parents, and are its synced folders inside it? | |
| 2 | Does the walk (`'<id>' in parents`) work under a computer, with `md5Checksum` on `.md` files? | |
| 3 | Do edits under a computer reach `changes.list` with the default `spaces=drive`? | |

When items 1…3 hold, the ACs (`docs/acceptance/android-sync.md`) and the contract (`docs/contracts/android-sync.md`)
for D-2821 can be written. If one fails, the chooser keeps My Drive only, and the workaround stays: move the vault into
the My Drive folder on the Mac.
