# OC-4: the Drive API check before slice AND-4

slice: AND-4 (prerequisite, D-2700; AND-1's `qa/manual/and-1-checklist.md` OC-4)
checked by: owner (steps A…G done 2026-12-05/06; H, the 8-day sign-in check, not yet run)

This check answers D-2700's nine questions about Google Drive before the AND-4 contract and red tests are written. It
needs your Google account, your Mac with Google Drive for desktop, and about an hour, plus one more minute 8 days later.
Everything runs on a **test folder with a generated vault**, never your real vault (D-62).

The helper `tools/oc4/drive-check.mjs` does the API calls. It is a manual tool only: no gate runs it and the app never
uses it. It talks only to `www.googleapis.com` and `oauth2.googleapis.com`. It keeps its settings and the sign-in
token in `~/.config/tegg/` (mode 600) and never prints the token.

**Keep these to yourself:** the token files in `~/.config/tegg/`, and the `app.tegg.preview:/oauth2redirect?…` address
from step B3, which holds a one-time code. The client ID is not secret, but it stays out of the repository (D-2701).
Everything else the helper prints is the generated vault's synthetic names and counts, so it is fine to share.

Run the commands from the repository folder in your own terminal.

## A. The Google Cloud project (free, no billing account)

1. Open <https://console.cloud.google.com>, create a project named `Tegg`.
2. **APIs & Services › Library:** find **Google Drive API** and click **Enable**.
3. **Google Auth Platform** (the OAuth consent screen):
   - **Branding:** app name `Tegg`, your email as the support and developer contact.
   - **Audience:** user type **External**. Leave the status at **Testing** for now (step H changes it). Under **Test users**, add your Google account.
   - **Data access:** **Add or remove scopes**, add `https://www.googleapis.com/auth/drive` (it is listed as a restricted scope).
4. **Clients › Create client › Android:**
   - Package name: `app.tegg.preview`.
   - SHA-1 certificate fingerprint of the release key. In your terminal, type the key's password when asked:

     ```bash
     keytool -list -v -keystore ~/.config/tegg/tegg-release.jks
     ```

     Copy the `SHA1:` line's value.
   - After creating it, open the client. If there is an **Advanced settings › Enable custom URI scheme** box, tick it
     and save. **Record** in item 1 whether the box exists.
5. Save the client ID for the helper, replacing `PASTE-CLIENT-ID`:

   ```bash
   umask 077; mkdir -p ~/.config/tegg; printf '{ "androidClientId": "%s" }\n' 'PASTE-CLIENT-ID' > ~/.config/tegg/oc4.json
   ```

   AND-4's release build will read the same ID from `~/.config/tegg/google-oauth.properties` (D-2701). You can create it now:

   ```bash
   umask 077; printf 'clientId=%s\n' 'PASTE-CLIENT-ID' > ~/.config/tegg/google-oauth.properties
   ```

## B. Item 1: sign-in with the Android client (and items 2, 3)

This tries the route D-2702 chose: the system browser, PKCE, and a redirect back to `app.tegg.preview`.

1. In Chrome on the Mac, open a new tab and the developer tools (⌥⌘I). In the **Network** tab, tick **Preserve log**.
2. Run the following and open the address it prints in that tab:

   ```bash
   node tools/oc4/drive-check.mjs signin
   ```

   Sign in with your test-user account. Google warns that it hasn't verified the app: choose **Continue**. Allow access to Google Drive.
   - **If Google shows an error page instead** (for example "Custom scheme URIs are not allowed" or `invalid_request`):
     copy the error text into item 1, stop the helper (⌃C), and go to step B4.
3. After you allow access, the page seems to do nothing: Chrome can't open `app.tegg.preview:`. In the Network tab, type
   `oauth2redirect` in the filter box and click the request that appears. Copy its **Request URL** (it starts with
   `app.tegg.preview:/oauth2redirect?`). If no request appears, clear the filter, click the last request with status
   `302`, and copy the **location** response header. Paste it into the terminal.
   - The helper then prints the scope granted, whether a refresh token came back, `refresh_token_expires_in`, and the access token's `expires_in`.
   - **Record** these in items 1, 2 and 3.
4. **Only if step 2 or 3 failed:**
   - Create a second client: **Clients › Create client › Desktop app**.
   - Add its ID and secret to `~/.config/tegg/oc4.json` as `"desktopClientId"` and `"desktopClientSecret"`.
   - Run `node tools/oc4/drive-check.mjs signin --desktop`; it opens a local address for the redirect by itself.
   - This doesn't answer item 1 (D-2702's fallback, Play services' Authorization API, needs the app). It only lets you run steps C…G.
   - **Record** in item 1 that the Android route failed, with the error.

## C. A test vault on Drive

1. Google Drive for desktop must be signed in with the same account. In its settings (gear › Preferences › Google
   Drive), note whether **My Drive** is set to **Stream files** or **Mirror files**: record it under "Setup".
2. Generate a small vault straight into My Drive (this takes a minute; the upload takes a few more):

   ```bash
   cargo run --release --manifest-path tools/gen-vault/Cargo.toml -- --seed 4 --notes 300 --images 20 --small-images --out ~/Library/CloudStorage/GoogleDrive-*/"My Drive"/Tegg-OC4
   ```

   Wait until the Drive icon in the menu bar says everything is synced.
3. Open <https://drive.google.com>, open the folder `Tegg-OC4`. Its **folder ID** is the last part of the address,
   after `/folders/`. The commands below call it `FOLDER`.
4. Run:

   ```bash
   node tools/oc4/drive-check.mjs audit --folder FOLDER
   ```

   **Record** in items 6 and 9, and under "Setup", whether the hidden folders (`.tegg/`, `.trash/`) reached Drive.

## D. Items 4 and 5: how Drive reports changes made on the Mac

Open `Tegg-OC4` as a vault in Tegg on the Mac. For **each** row below:

1. Run `node tools/oc4/drive-check.mjs mark`.
2. Do the action.
3. Wait until the Drive menu-bar icon says synced (usually under a minute).
4. Run `node tools/oc4/drive-check.mjs changes --folder FOLDER`.
5. Copy the printed table into item 4 or 5.

| Step | Action | Answers |
| --- | --- | --- |
| D1 | In Tegg, type one word into a note and wait 3 s | item 5: one Tegg save (update, delete + create, or temp rename) |
| D2 | In Tegg, create a new Page with a title | item 5 |
| D3 | In Tegg, move a note to the trash | item 4: a move into `.trash/` |
| D4 | In Tegg, change a note's title (its file is renamed) | item 4: a rename |
| D5 | In Finder, drag a note from one type folder to another | item 4: a move |
| D6 | On drive.google.com, move a note to Drive's trash; then check that it disappears in Finder | item 4: a Drive trash |

If D1 shows a delete and a create, repeat D1 twice more: D-2717's 2-minute wait depends on how far apart they land.

## E. Item 6: temporary files

Check whether a `.tegg-tmp` name appeared in any of D1…D4's tables, and whether `audit` (step C4, run it again now)
finds any. **Record** in item 6.

## F. Item 8: revisions

```bash
node tools/oc4/drive-check.mjs revisions --folder FOLDER --path "Pages/<the note from D1>.md"
```

Use the note's path as Drive shows it. **Record** in item 8 whether it worked and how many revisions it lists.

## G. Item 7: two files with one name

1. Pick any note, then run:

   ```bash
   node tools/oc4/drive-check.mjs dup --folder FOLDER --path "Pages/<a note>.md"
   ```

   This uploads a second file with the same name into the same Drive folder, which Drive allows.
2. Wait a minute, then look at that folder in Finder on the Mac. **Record** in item 7 what you see: one file, two files,
   and the second one's name.
3. On drive.google.com, delete the duplicate (it holds the text "Duplicate for OC-4").

## H. Item 2: how long the sign-in lasts

1. **8 days after step B**, run `node tools/oc4/drive-check.mjs refresh`. In **Testing** status, Google is expected to
   end the sign-in after 7 days (`invalid_grant`). **Record** what you get.
2. Then change the status: **Google Auth Platform › Audience › Publish app** (In production; Google doesn't need to
   verify an app used by fewer than 100 people, it only shows the warning). Run `signin` again (step B), and after
   another 8 days run `refresh`. **Record** in item 2.

You can tell me the results of steps A…G as soon as you have them; the contract can start before step H ends.

## I. Clean up

```bash
node tools/oc4/drive-check.mjs signout
```

This revokes and deletes the token. Delete `Tegg-OC4` from Drive when the AND-4 work no longer needs it. Keep the
project, the Android client and `~/.config/tegg/google-oauth.properties`: AND-4's release build uses them.

## Results

Setup: My Drive mode (Stream / Mirror): ___; hidden folders on Drive: **yes**, `.tegg/` uploaded (2026-12-05: a 541-file vault, `--seed 4 --notes 300 --images 20 --small-images`, fully on Drive in about 1.5 minutes: 16 folders, 541 files)

1. **OAuth client type and redirect on Android** (D-2702): Android client, custom URI scheme box present: **yes**
   (under Advanced settings, marked "not recommended for Android clients"; enabled); sign-in route worked: **yes**
   (2026-12-05, PKCE, redirect `app.tegg.preview:/oauth2redirect`, scope `drive` granted, refresh token received). On
   the Mac, Chrome lands on google.com after the consent; the code is read from the redirect in the developer tools.
2. **Consent screen status and refresh-token lifetime:** Testing: `refresh_token_expires_in` **604799** (7 days), `refresh` after 8 days: ___;
   In production: `refresh` after 8 days: ___
3. **Access token lifetime** (`expires_in`): **3599** s
4. **Change list** (D3…D6 tables: how trashes, moves and renames appear):

   - **D4, a title rename in Tegg** (2026-12-05; done as the first edit: `Articles/Jídlo rozpočet kůň.md` → `… kůň 1.md`,
     with 6 backlinks rewritten): the renamed note appears as **a new Drive file** (new id, `createdTime` of the rename)
     **plus the old file trashed** (`trashed: true`, old id), not as a move; the create was listed 3 s before the trash.
     The 6 notes whose links were rewritten appear as **updates in place** (same id, original `createdTime`, new md5).
     The three parent folders appear as changes too (no md5). The local `.DS_Store` never reached Drive.
   - **D3, Move to trash in Tegg** (2026-12-06, `Pages/New page.md`): **a move of the same Drive file** (same id, same
     md5, new parent `.trash/Pages/`); the new folders `.trash/` and `.trash/Pages/` appear first. Not a Drive trash
     (`trashed: false`). So the Mac client keeps the id when only the path changes, and makes a new file when the name
     and the content change together (D4).
   - **D5, a Finder move** (2026-12-06, `Pages/Budget book school.md` → `Ideas/`): **a move of the same Drive file**
     (same id, same md5, original `createdTime`), plus both folders as changes.
   - **D6, Move to trash on drive.google.com** (2026-12-06, `Pages/Ďábelské na.md`): **the same file with `trashed: true`**
     (same id, same md5, parent still `Pages/`), not `removed`. On the Mac the file is simply gone from `Pages/`; it is
     not moved into the vault's `.trash/`.

5. **A Tegg save on the Mac as Drive sees it** (D1, D2 tables; update / delete + create / temp file renamed):

   - From D4's rewritten backlinks: a Tegg save of an existing note (temp file renamed over it) is **an update in
     place**: same id, new md5, `version` raised. No `.tegg-tmp` name appeared in the change list.
   - **D1, a body edit in Tegg** (2026-12-05, `Articles/Jídlo rozpočet kůň 1.md`): confirmed, **an update in place**
     (same id, new md5); the only other change is its folder (no md5). Two autosaves 10 s apart became two Drive
     revisions, listed in the change list as one change.
   - **D2, a new Page in Tegg** (2026-12-06, `Pages/New page.md`): **one new Drive file** (new id); the edits after the
     create are updates of that file (one change, `version` 5). No temp file or second file appeared.

6. **`.tegg-tmp` files uploaded by the Mac client:** at rest after generating: **0** (Tegg's own saves: see D1…D4)
7. **Two Drive files with one name, as the Mac shows them:** **two local files**, `Kámen hora.md` and `Kámen hora (1).md` (2026-12-06; the Mac client adds ` (1)` locally, D-757's pattern; Drive keeps both names identical)
8. **`revisions.list` on `.md` files:** works: **yes**; after D1, 3 revisions of `Articles/Jídlo rozpočet kůň 1.md`, each with its own `md5Checksum` (so D-2720's check can tell which revision is whose)
9. **`md5Checksum` on every `.md`:** `.md` without it: **0 of 520**
