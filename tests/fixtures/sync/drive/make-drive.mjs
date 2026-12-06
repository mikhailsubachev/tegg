#!/usr/bin/env node
// Writes the synthetic Drive API v3 replies of slice AND-4 (docs/contracts/android-sync.md §14.2) byte-exact. Shapes
// follow Drive's published v3 resources and what OC-4 saw (qa/manual/and-4-oc4-guide.md § Results, 2026-12-05/06).
// Every id is `TEST-<name>`, every name and text is invented (D-50, D-62), the tokens are the obviously fake
// `ya29.TEST-ACCESS` and `1//TEST-REFRESH`. The `md5Checksum` and `size` of a file of the `sync/` overlay are those of
// its bytes in tests/fixtures/vaults/sync/, so a test can serve them. Run: `node tests/fixtures/sync/drive/make-drive.mjs`.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const HERE = import.meta.dirname;
const VAULT = resolve(HERE, '../../vaults/sync');
const md5 = (b) => createHash('md5').update(b).digest('hex');
const FOLDER = 'application/vnd.google-apps.folder';
const T0 = '2026-10-14T07:00:00.000Z';

function folder(id, name, parent, created = T0) {
  return { id, name, mimeType: FOLDER, parents: [parent], trashed: false, createdTime: created, modifiedTime: created };
}
function file(id, name, parent, bytes, o = {}) {
  const ext = name.split('.').pop();
  const mimeType = o.mimeType ?? (ext === 'md' ? 'text/markdown' : ext === 'yml' ? 'application/x-yaml' : ext === 'png' ? 'image/png' : 'application/octet-stream');
  return {
    id, name, mimeType, md5Checksum: md5(bytes), size: String(bytes.length), parents: [parent], trashed: o.trashed ?? false,
    createdTime: o.created ?? T0, modifiedTime: o.modified ?? o.created ?? T0,
  };
}
function google(id, name, parent, kind, extra = {}) {
  return { id, name, mimeType: `application/vnd.google-apps.${kind}`, parents: [parent], trashed: false, createdTime: T0, modifiedTime: T0, ...extra };
}
const change = (f, o = {}) => ({ kind: 'drive#change', changeType: 'file', removed: false, fileId: f.id, time: o.time ?? f.modifiedTime, file: f });
const ok = (body, headers = { 'content-type': 'application/json; charset=UTF-8' }) => ({ status: 200, headers, body });
const err = (status, reason, message, extra = {}) => ({
  status, headers: { 'content-type': 'application/json; charset=UTF-8' },
  body: { error: { code: status, message, errors: [{ domain: extra.domain ?? 'global', reason, message, ...(extra.location ? { locationType: 'parameter', location: extra.location } : {}) }] } },
});
function out(name, value) {
  writeFileSync(join(HERE, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
  process.stdout.write(`${name}.json\n`);
}

const vylet = readFileSync(join(VAULT, 'Pages/Výlet.md'));
const rozpocet = readFileSync(join(VAULT, 'Pages/Rozpočet výletu.md'));
const bezId = readFileSync(join(VAULT, 'Pages/Bez id.md'));
const pinned = readFileSync(join(VAULT, '.tegg/pinned.yml'));
// One Mac save of Výlet (OC-4 D1): the same note with `Plán cesty z Macu.`.
const vyletMac = Buffer.from(vylet.toString('utf8').replace('Plán cesty.', 'Plán cesty z Macu.'), 'utf8');
// A Mac title rename (OC-4 D4): the note under the title `Výlet 2`, and the pins file naming the new path.
const vylet2 = Buffer.from(vylet.toString('utf8').replace('title: Výlet\n', 'title: Výlet 2\n'), 'utf8');
const pinned2 = Buffer.from(pinned.toString('utf8').replace('path: Pages/Výlet.md', 'path: Pages/Výlet 2.md'), 'utf8');

const V = 'TEST-vault';
const PAGES = 'TEST-pages';
const at = (min, sec = 0) => `2026-10-14T09:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.000Z`;

out('about', ok({ user: { kind: 'drive#user', displayName: 'Test', emailAddress: 'test@example.invalid', permissionId: 'TEST-PERM', me: true } }));
out('root', ok({ id: 'TEST-root' }));
out('start-page-token', ok({ kind: 'drive#startPageToken', startPageToken: '100' }));

// The vault folder `My Drive/Tegg/sync` (TEST-vault, in TEST-tegg) lists its ten folders over two pages.
const top = [
  folder('TEST-tegg-dir', '.tegg', V), folder('TEST-trash-dir', '.trash', V), folder(PAGES, 'Pages', V), folder('TEST-images', 'Images', V),
  folder('TEST-attachments', '_attachments', V), folder('TEST-quick', 'Quick Notes', V), folder('TEST-tasks', 'Tasks', V),
  folder('TEST-recepty', 'Recepty', V), folder('TEST-schuzky', 'Schůzky', V), folder('TEST-templates', '_templates', V),
];
out('list-page-1', ok({ kind: 'drive#fileList', nextPageToken: 'TEST-PAGE-2', files: top.slice(0, 5) }));
out('list-page-2', ok({ kind: 'drive#fileList', files: top.slice(5) }));

// FR-SYN-20 AC-4: one Mac save of Pages/Výlet.md in each shape.
const vyletEntry = (o = {}) => file('TEST-vylet', 'Výlet.md', PAGES, vylet, o);
out('changes-a-update', ok({ kind: 'drive#changeList', newStartPageToken: '101', changes: [change(file('TEST-vylet', 'Výlet.md', PAGES, vyletMac, { modified: at(59) }))] }));
out('changes-b-trash-and-new', ok({
  kind: 'drive#changeList', newStartPageToken: '101',
  changes: [change(vyletEntry({ trashed: true, modified: at(59) })), change(file('TEST-vylet-b', 'Výlet.md', PAGES, vyletMac, { created: at(59, 1) }))],
}));
out('changes-d-temp-1', ok({ kind: 'drive#changeList', newStartPageToken: '101', changes: [change(file('TEST-vylet-tmp', '.Výlet.md.tegg-tmp', PAGES, vyletMac, { created: at(59) }))] }));
out('changes-d-temp-2', ok({
  kind: 'drive#changeList', newStartPageToken: '102',
  changes: [change(file('TEST-vylet-tmp', 'Výlet.md', PAGES, vyletMac, { created: at(59), modified: at(59, 1) })), change(vyletEntry({ trashed: true, modified: at(59, 1) }))],
}));
// OC-4 D4: the create first (3 s before the old id's trash); the pins file updated in place.
out('changes-e-title-rename', ok({
  kind: 'drive#changeList', newStartPageToken: '101',
  changes: [
    change(file('TEST-vylet2', 'Výlet 2.md', PAGES, vylet2, { created: at(59, 0) })),
    change(file('TEST-pinned', 'pinned.yml', 'TEST-tegg-dir', pinned2, { modified: at(59, 1) })),
    change(vyletEntry({ trashed: true, modified: at(59, 3) })),
  ],
}));
// OC-4 D3 / D5: the same id and md5, a new parent; `Pages` renamed `Stránky`.
out('changes-move', ok({ kind: 'drive#changeList', newStartPageToken: '101', changes: [change(file('TEST-rozpocet', 'Rozpočet výletu.md', 'TEST-trash-pages', rozpocet, { modified: at(58) }))] }));
out('changes-folder-rename', ok({ kind: 'drive#changeList', newStartPageToken: '101', changes: [change({ ...folder(PAGES, 'Stránky', V), modifiedTime: at(58) })] }));
// OC-4 D6: a drive.google.com trash is `trashed: true` on the same id and parent (never `removed`).
out('changes-drive-trash', ok({ kind: 'drive#changeList', newStartPageToken: '101', changes: [change(file('TEST-bezid', 'Bez id.md', PAGES, bezId, { trashed: true, modified: at(57) }))] }));

// FR-SYN-20 AC-11, RA20: Drive-only items and names a phone file can't have.
const longName = `${'Velmi dlouhý název poznámky '.repeat(9)}${'a'.repeat(18)}.md`; // 300 UTF-8 bytes
out('children-unsyncable', ok({
  kind: 'drive#fileList',
  files: [
    google('TEST-doc', 'Zápis z porady', V, 'document'),
    google('TEST-sheet', 'Rozpočet tabulka', V, 'spreadsheet'),
    google('TEST-shortcut', 'Zkratka', V, 'shortcut', { shortcutDetails: { targetId: 'TEST-outside', targetMimeType: FOLDER } }),
    file('TEST-slash', 'a/b.md', V, Buffer.from('Lomítko v názvu.\n', 'utf8')),
    file('TEST-long', longName, V, Buffer.from('Dlouhý název.\n', 'utf8')),
  ],
}));
if (Buffer.byteLength(longName, 'utf8') !== 300) throw new Error(`the long name has ${Buffer.byteLength(longName, 'utf8')} bytes, not 300`);
// FR-SYN-20 AC-5, FR-FMT-12 AC-20: names that are one key.
const zapisA = Buffer.from('Zápis A.\n', 'utf8');
const zapisB = Buffer.from('Zápis B.\n', 'utf8');
out('children-same-name', ok({
  kind: 'drive#fileList',
  files: [file('TEST-zapis-a', 'Zápis.md', PAGES, zapisA, { created: '2026-10-10T08:00:00.000Z' }), file('TEST-zapis-b', 'Zápis.md', PAGES, zapisB, { created: '2026-10-12T08:30:00.000Z' })],
}));
const nfd = 'Poznámka.md'.normalize('NFD');
out('children-nfd', ok({
  kind: 'drive#fileList',
  files: [file('TEST-pozn-nfc', 'Poznámka.md', PAGES, Buffer.from('NFC.\n'), { created: '2026-10-10T08:00:00.000Z' }), file('TEST-pozn-nfd', nfd, PAGES, Buffer.from('NFD.\n'), { created: '2026-10-11T08:00:00.000Z' })],
}));
out('children-case', ok({
  kind: 'drive#fileList',
  files: [file('TEST-plan-upper', 'Plán.md', PAGES, Buffer.from('Velké P.\n', 'utf8'), { created: '2026-10-10T08:00:00.000Z' }), file('TEST-plan-lower', 'plán.md', PAGES, Buffer.from('Malé p.\n', 'utf8'), { created: '2026-10-11T08:00:00.000Z' })],
}));

// Upload and metadata replies.
const nakup = Buffer.from('Mléko, chléb.\n', 'utf8');
const rozpocet450 = Buffer.from(rozpocet.toString('utf8').replace('Vlak 400 Kč.', 'Vlak 450 Kč.'), 'utf8');
out('create', ok(file('TEST-new', 'Nákup.md', 'TEST-quick', nakup, { created: '2026-10-14T10:00:00.000Z' })));
out('update', ok(file('TEST-rozpocet', 'Rozpočet výletu.md', PAGES, rozpocet450, { modified: '2026-10-14T10:00:00.000Z' })));
out('move', ok(file('TEST-rozpocet', 'Rozpočet výletu.md', 'TEST-trash-pages', rozpocet, { modified: '2026-10-14T10:00:00.000Z' })));
out('trash', ok(file('TEST-bezid', 'Bez id.md', PAGES, bezId, { trashed: true, modified: '2026-10-14T10:00:00.000Z' })));
out('folder-create', ok(folder('TEST-projekty', 'Projekty', V, '2026-10-14T10:00:00.000Z')));
// A > 5 MiB upload (CP-10): the session, one chunk acknowledged, the file.
const big = 6 * 1024 * 1024;
out('resumable-start', { status: 200, headers: { location: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=TEST-UPLOAD' }, body: {} });
out('resumable-308', { status: 308, headers: { range: 'bytes=0-8388607' }, bodyText: '' });
out('resumable-done', ok({ id: 'TEST-big', name: 'velký.bin', mimeType: 'application/octet-stream', md5Checksum: '0'.repeat(32), size: String(big), parents: ['TEST-attachments'], trashed: false, createdTime: '2026-10-14T10:00:00.000Z', modifiedTime: '2026-10-14T10:00:00.000Z' }));

// FR-SYN-20 AC-10 (CP-9): revisions with md5; the record's (r1), an unexpected one (r2x), ours (r3).
const rev = (id, bytes, modified) => ({ kind: 'drive#revision', id, mimeType: 'text/markdown', modifiedTime: modified, md5Checksum: md5(bytes), size: String(bytes.length) });
const vlakem = Buffer.from(vylet.toString('utf8').replace('Plán cesty.', 'Plán cesty vlakem.'), 'utf8');
out('revisions', ok({ kind: 'drive#revisionList', revisions: [rev('TEST-r0', vylet, '2026-10-14T07:00:00.000Z'), rev('TEST-r1', vyletMac, '2026-10-14T09:59:00.000Z'), rev('TEST-r3', vlakem, '2026-10-14T10:00:00.000Z')] }));
const autem = Buffer.from(vylet.toString('utf8').replace('Plán cesty.', 'Plán cesty autem.'), 'utf8');
out('revisions-extra', ok({
  kind: 'drive#revisionList',
  revisions: [rev('TEST-r0', vylet, '2026-10-14T07:00:00.000Z'), rev('TEST-r2x', autem, '2026-10-14T09:59:30.000Z'), rev('TEST-r3', vlakem, '2026-10-14T10:00:00.000Z')],
}));

// OAuth (D-2701…D-2703): an Android client, no client secret.
const tokens = { access_token: 'ya29.TEST-ACCESS', expires_in: 3599, scope: 'https://www.googleapis.com/auth/drive', token_type: 'Bearer' };
out('token-exchange', ok({ ...tokens, refresh_token: '1//TEST-REFRESH', refresh_token_expires_in: 604799 }));
out('token-refresh', ok({ ...tokens, refresh_token_expires_in: 604799 }));

// §8.4's errors.
out('error-401', err(401, 'authError', 'Request had invalid authentication credentials.', { location: 'Authorization' }));
out('error-403-rate', err(403, 'rateLimitExceeded', 'Rate Limit Exceeded', { domain: 'usageLimits' }));
out('error-403-quota', err(403, 'storageQuotaExceeded', 'The user\'s Drive storage quota has been exceeded.', { domain: 'usageLimits' }));
out('error-404', err(404, 'notFound', 'File not found: TEST-gone.', { location: 'fileId' }));
out('error-429', err(429, 'rateLimitExceeded', 'Rate Limit Exceeded', { domain: 'usageLimits' }));
out('error-500', err(500, 'backendError', 'Backend Error'));
out('error-invalid-page-token', err(400, 'invalid', 'Invalid Value', { location: 'pageToken' }));
out('error-invalid-grant', { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' }, body: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } });
out('revoke', { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' }, body: {} });
