# Drive API replies (slice AND-4)

Synthetic Google Drive API v3 and OAuth replies for the Drive adapter's L1d tests (`docs/acceptance/android-sync.md`,
`docs/contracts/android-sync.md` §8, §9.2, §14.2). `StubTransport::fixture(name)` reads `<name>.json`. Written by
`make-drive.mjs` (Node, no dependencies; run it again after changing it and commit the output). Every id is
`TEST-<name>`; every name and text is invented (D-50, D-62). The tokens are the obviously fake `ya29.TEST-ACCESS` and
`1//TEST-REFRESH`. The shapes follow Drive's published v3 resources and what OC-4 recorded
(`qa/manual/and-4-oc4-guide.md` § Results, 2026-12-05/06): a Tegg save on the Mac is an update of the same id (D1), a
move or Tegg's trash keeps the id and md5 (D3, D5), a title rename is a new id plus the old one trashed, the create
about 3 s first (D4), a drive.google.com trash is `trashed: true` on the same id (D6). Nothing about resumable uploads,
an invalid change token or Drive's 403 reasons was checked by OC-4; those follow the published shapes.

Each file is a reply envelope `{ "status": <code>, "headers": { … }, "body": <JSON> }`, or `"bodyText"` for a text body.
A file of the `sync/` overlay keeps the `md5Checksum` and `size` of its bytes in `tests/fixtures/vaults/sync/`.

The vault folder is `My Drive/Tegg/sync` (`TEST-vault` in `TEST-tegg` in `TEST-root`); its folders are `TEST-tegg-dir`
(`.tegg`), `TEST-trash-dir` (`.trash`), `TEST-pages`, `TEST-images`, `TEST-attachments`, `TEST-quick`, `TEST-tasks`,
`TEST-recepty`, `TEST-schuzky`, `TEST-templates`; `.trash/Pages` is `TEST-trash-pages`.

| File | Shape |
| --- | --- |
| `about.json` | `user.emailAddress` `test@example.invalid`, `permissionId` `TEST-PERM` |
| `root.json`, `start-page-token.json` | `{ "id": "TEST-root" }`; `{ "startPageToken": "100" }` |
| `list-page-1.json`, `list-page-2.json` | the vault folder's ten folders over two pages (`nextPageToken` `TEST-PAGE-2`) |
| `changes-a-update.json` | (a) one Mac save of `Pages/Výlet.md` (`TEST-vylet`): the same id, a new `md5Checksum` (`Plán cesty z Macu.`) |
| `changes-b-trash-and-new.json` | (b) `TEST-vylet` `trashed: true` and `TEST-vylet-b` `Výlet.md` with the new bytes, one page |
| `changes-d-temp-1.json`, `changes-d-temp-2.json` | (d) `TEST-vylet-tmp` `.Výlet.md.tegg-tmp` created (cursor 100 → 101); then renamed `Výlet.md` with `TEST-vylet` trashed (101 → 102) |
| `changes-e-title-rename.json` | (e) OC-4 D4: `TEST-vylet2` `Výlet 2.md` created at 09:59:00Z, `.tegg/pinned.yml` (`TEST-pinned`) updated in place to the new path, `TEST-vylet` trashed at 09:59:03Z |
| `changes-move.json`, `changes-folder-rename.json` | `TEST-rozpocet` moved to `.trash/Pages` (same id and md5); `TEST-pages` renamed `Stránky` |
| `changes-drive-trash.json` | `TEST-bezid` `trashed: true`, same parent (never `removed`) |
| `children-unsyncable.json` | a Doc `Zápis z porady`, a Sheet `Rozpočet tabulka`, a shortcut `Zkratka` (target `TEST-outside`), `a/b.md`, a 300-byte name |
| `children-same-name.json`, `children-nfd.json`, `children-case.json` | two `Zápis.md` (A 2026-10-10T08:00Z, B 2026-10-12T08:30Z); `Poznámka.md` in NFC and in NFD bytes; `Plán.md` and `plán.md` |
| `create.json`, `update.json`, `move.json`, `trash.json`, `folder-create.json` | upload and metadata replies |
| `resumable-start.json`, `resumable-308.json`, `resumable-done.json` | a > 5 MiB upload: the session's `location`, a `308` with `range`, the file |
| `revisions.json`, `revisions-extra.json` | three revisions with md5 (the record's, a Mac save, ours); the same with an unexpected revision `TEST-r2x` (`Plán cesty autem.`) between the record's and ours |
| `token-exchange.json`, `token-refresh.json` | `access_token` `ya29.TEST-ACCESS`, `expires_in` 3599; the exchange also `refresh_token` `1//TEST-REFRESH`; `refresh_token_expires_in` 604799 |
| `error-401.json`, `error-403-rate.json`, `error-403-quota.json`, `error-404.json`, `error-429.json`, `error-500.json`, `error-invalid-page-token.json`, `error-invalid-grant.json`, `revoke.json` | §8.4's errors: `authError`, `rateLimitExceeded`, `storageQuotaExceeded`, `notFound`, 429, `backendError`, 400 `invalid` at `pageToken` (CP-11), the token endpoint's `invalid_grant`, the revoke's 200 |
