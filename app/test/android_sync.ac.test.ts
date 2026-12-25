// Slice AND-4, L1 and L0 (Vitest, Node): docs/acceptance/android-sync.md, through docs/contracts/android-sync.md §12:
// - RA24 / FR-UX-07 AC-19 (L1 part): `statusView` (§12.1) gives each status's card title, extra text, status line and
//   button (no line while files move, D-3593); AC-20 (L1 part): `filesMoving` says when a note shows `Syncing` (D-3592);
// - FR-SYN-04 AC-17 (L1 part): `phoneConflictRows` lists the engine's rows first in `foundAt` order, then the index's
//   pairs without the ones an engine row already covers; the count is the list's;
// - FR-ATT-01 AC-18, FR-VLT-03 AC-7 (L1 parts): `attachmentLabel` and `formatSize` (base 1,000);
// - FR-UX-03 AC-63 (L1): RA26's control ids are registered commands on Android (`commands(ctx)`), none on the Mac;
// - NFR-OTH-02 AC-30 (L0, L1): RA27's and §12.9's keys and texts in the catalog; the Czech test catalog picks three
//   forms for 1, 3, 5; no UI literal in the AND-4 components (§1).
// Red-test reading (reported): `phoneConflictRows`'s `ConflictRow` shape isn't in the contract, so rows are compared by
// the vault paths they name, in order. Written from the ACs and the contract only (D-61). Modules load inside the
// tests (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';

type Mod = Record<string, any>;
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
const SRC = resolve(import.meta.dirname, '../ui/src');
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(() => { if (hadWindow) g.window = savedWindow; else delete g.window; });

const STATE = {
  route: 'builtIn', status: 'upToDate', remaining: 0, lastSynced: '2026-10-14T11:58:00+02:00', files: 23, notDownloaded: 0, skipped: 0, pending: 0,
  account: 'test@example.invalid', folderPath: 'My Drive/Tegg/sync', auto: true, allAttachments: false, conflicts: [], skippedItems: [], remoteOnly: [],
};

// ------------------------------------------------------------------------------------------------ RA24 (statusView)

test('fr_ux_07_ac19_status_view', async () => {
  const m = await load('../ui/src/phone/sync.ts');
  assert.ok(m && typeof m.statusView === 'function', 'app/ui/src/phone/sync.ts exports statusView (contract §12.1)');
  const want: [string, number, { title: string; text: string | null; line: string | null; action: 'signIn' | null }][] = [
    ['upToDate', 0, { title: 'Up to date', text: null, line: null, action: null }],
    ['syncing', 12, { title: 'Syncing 12 files…', text: null, line: null, action: null }],
    ['syncing', 1, { title: 'Syncing 1 file…', text: null, line: null, action: null }],
    ['offline', 0, { title: 'Offline', text: 'Changes stay on this phone until Tegg can reach Google Drive.', line: null, action: null }],
    ['retrying', 0, { title: 'Google Drive is busy. Tegg will try again.', text: null, line: null, action: null }],
    ['paused', 0, { title: 'Automatic sync is off', text: null, line: null, action: null }],
    ['needsSignIn', 0, { title: 'Sign in to Google again', text: null, line: 'Sign in to Google again', action: 'signIn' }],
    ['folderGone', 0, { title: "The vault's Drive folder can't be found", text: null, line: "The vault's Drive folder can't be found", action: null }],
    ['driveFull', 0, { title: 'Google Drive is full', text: 'Changes stay on this phone until there is space on Google Drive.', line: 'Google Drive is full', action: null }],
    ['signedOut', 0, { title: 'Signed out', text: null, line: null, action: 'signIn' }],
  ];
  for (const [status, remaining, v] of want) {
    assert.deepEqual(m!.statusView({ ...STATE, status, remaining }), v, `statusView(${status}, remaining ${remaining})`);
  }
});

test('fr_ux_07_ac20_files_moving', async () => {
  const m = await load('../ui/src/phone/sync.ts');
  assert.equal(typeof m?.filesMoving, 'function', 'app/ui/src/phone/sync.ts exports filesMoving (contract §12.1)');
  assert.equal(m!.filesMoving(null), false, 'no sync state yet');
  assert.equal(m!.filesMoving({ route: 'builtIn', status: 'syncing', remaining: 12 }), true, 'syncing, 12 files left');
  assert.equal(m!.filesMoving({ route: 'builtIn', status: 'syncing', remaining: 1 }), true, 'syncing, 1 file left');
  assert.equal(m!.filesMoving({ route: 'builtIn', status: 'syncing', remaining: 0 }), false, 'a run that moves nothing');
  assert.equal(m!.filesMoving({ route: 'shared', status: 'syncing', remaining: 12 }), false, 'a shared-storage vault');
  for (const status of ['upToDate', 'offline', 'retrying', 'paused', 'needsSignIn', 'folderGone', 'driveFull', 'signedOut', 'deletionsHeld']) {
    assert.equal(m!.filesMoving({ route: 'builtIn', status, remaining: 4 }), false, `${status} with files left`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-04 AC-17 (L1)

/** The vault paths a row names, in the order they appear in its JSON. */
const pathsOf = (row: unknown): string[] => [...JSON.stringify(row).matchAll(/"((?:[^"\\]|\\.)*?\.(?:md|yml|png))"/g)].map((x) => JSON.parse(`"${x[1]}"`));

test('fr_syn_04_ac17_phone_conflict_rows', async () => {
  const m = await load('../ui/src/phone/sync.ts');
  assert.ok(m && typeof m.phoneConflictRows === 'function', 'app/ui/src/phone/sync.ts exports phoneConflictRows (contract §12.1)');
  const copy = 'Pages/Výlet (conflict 2026-10-14 12-00).md';
  const sync = [
    { kind: 'both', path: 'Pages/Výlet.md', copy, foundAt: '2026-10-14T12:00:00+02:00' },
    { kind: 'deletedElsewhere', path: 'Pages/Bez id.md', copy: null, foundAt: '2026-10-14T11:00:00+02:00' },
    { kind: 'settings', path: '.tegg/pinned.yml', copy: '.tegg/conflicts/2026-10-14 12-00/pinned.yml', foundAt: '2026-10-14T11:30:00+02:00' },
    { kind: 'deletedHere', path: 'Pages/Rozpočet výletu.md', copy: null, foundAt: '2026-10-14T11:45:00+02:00' },
  ];
  const index = [
    { kind: 'duplicateId', primary: 'Pages/Výlet.md', others: [copy], versions: {} },
    { kind: 'possibleCopy', primary: 'Pages/Řeka.md', others: ['Pages/Řeka (1).md'], versions: {} },
  ];
  const rows = m!.phoneConflictRows(index, sync) as unknown[];
  assert.ok(Array.isArray(rows), 'phoneConflictRows returns a list');
  const firsts = rows.map((r) => pathsOf(r)[0] ?? '');
  assert.deepEqual(firsts, ['Pages/Bez id.md', '.tegg/pinned.yml', 'Pages/Rozpočet výletu.md', 'Pages/Výlet.md', 'Pages/Řeka.md'], 'the engine rows in foundAt order, then the index pairs; the duplicate-id pair of the conflict copy is not listed twice');
  assert.equal(rows.length, 5, 'the count (drawer and app bar) is the list\'s: 5');
  assert.ok(pathsOf(rows[3]).includes(copy), 'the both-changed row names its copy');
  assert.deepEqual(m!.phoneConflictRows([], []), [], 'nothing to choose: no rows');
});

// ------------------------------------------------------------------------------------------------ FR-ATT-01 AC-18, FR-VLT-03 AC-7 (L1)

test('fr_att_01_ac18_attachment_label_and_size', async () => {
  const m = await load('../ui/src/phone/sync.ts');
  assert.ok(m && typeof m.attachmentLabel === 'function' && typeof m.formatSize === 'function', 'sync.ts exports attachmentLabel and formatSize (contract §12.1)');
  for (const [bytes, s] of [[41_000, '41 KB'], [3_000_000, '3 MB'], [120_000_000, '120 MB']] as const) assert.equal(m!.formatSize(bytes), s, `formatSize(${bytes})`);
  assert.equal(m!.attachmentLabel('mapa.png', 41_000, false), 'mapa.png · 41 KB · Not downloaded', 'online: name · size · Not downloaded');
  assert.equal(m!.attachmentLabel('mapa.png', 41_000, true), 'Available when online', 'offline: Available when online');
  assert.equal(m!.attachmentLabel('Výlet do hor.png', 120_000_000, false), 'Výlet do hor.png · 120 MB · Not downloaded', 'a 120 MB file');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-63 (L1)

const RA26 = ['sync.now', 'sync.signIn', 'sync.signOut', 'sync.auto', 'sync.allAttachments', 'sync.skipped', 'sync.remove', 'sync.open', 'sync.setup', 'sync.useFolder', 'sync.start'];
const RA26_N = ['attachment.download', 'phone.conflict.keepFile', 'phone.conflict.trashFile'];

test('fr_ux_03_ac63_sync_controls_are_commands', async () => {
  const listFor = async (platform: 'android' | 'macos', route: { id: string; path?: string }) => {
    g.window = {
      __TEGG_PLATFORM__: platform, innerWidth: platform === 'android' ? 412 : 1280,
      __TAURI_INTERNALS__: { invoke: async () => null, transformCallback: () => 0 },
      addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
    };
    const cmd = await load('../ui/src/shell/commands.ts');
    assert.ok(cmd && typeof cmd.commands === 'function', 'shell/commands.ts loads');
    const actions = new Proxy({}, { get: () => () => undefined });
    return (cmd!.commands({ vault: { name: 'sync', path: '/data/user/0/app.tegg.desktop/files/synced/sync' }, types: [], counts: {}, actions, route }) as { id: string }[]).map((c) => c.id);
  };
  const ids = new Set([
    ...(await listFor('android', { id: 'settings/sync' })),
    ...(await listFor('android', { id: 'sync/setup' })),
    ...(await listFor('android', { id: 'conflicts' })),
    ...(await listFor('android', { id: 'note/<path>', path: 'Pages/Výlet.md' })),
  ]);
  const stem = (id: string) => id.split(':')[0];
  const stems = new Set([...ids].map(stem));
  assert.deepEqual(RA26.filter((id) => !ids.has(id)), [], 'every RA26 control id is a registered command on Android');
  assert.deepEqual(RA26_N.filter((id) => !stems.has(id)), [], 'the numbered ids (attachment.download:<n>, phone.conflict.keepFile:<n>, phone.conflict.trashFile:<n>) are registered');
  assert.ok(ids.has('goto.settings/sync'), 'goto.settings/sync opens Settings › Sync');
  const mac = new Set(await listFor('macos', { id: 'settings' }));
  assert.deepEqual([...mac].filter((id) => /^sync\./.test(id) || id === 'goto.settings/sync'), [], 'the Mac registers no sync command');
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-30 (L0, L1)

/** RA27 and §12.9: key → English text, with `{count}` = 5, `{time}` = 11:58, `{name}` = mapa.png, `{size}` = 41 KB. */
const RA27: Record<string, string> = {
  'sync.title': 'Sync', 'sync.setup': 'Sync a vault from Google Drive', 'sync.signIn': 'Sign in to Google', 'sync.chooseFolder': "Choose the vault's folder on Google Drive",
  'sync.teggVault': 'Tegg vault', 'sync.useFolder': 'Use this folder', 'sync.vaultName': 'Vault name', 'sync.start': 'Sync',
  'sync.firstRun': '5 files will be downloaded. Attachments download when a note that shows them opens.',
  'sync.upToDate': 'Up to date', 'sync.syncing': 'Syncing 5 files…', 'sync.short': 'Syncing', 'sync.offline': 'Offline', 'sync.offlineText': 'Changes stay on this phone until Tegg can reach Google Drive.',
  'sync.retrying': 'Google Drive is busy. Tegg will try again.', 'sync.paused': 'Automatic sync is off', 'sync.signInAgain': 'Sign in to Google again',
  'sync.folderGone': "The vault's Drive folder can't be found", 'sync.full': 'Google Drive is full', 'sync.fullText': 'Changes stay on this phone until there is space on Google Drive.',
  'sync.signedOut': 'Signed out', 'sync.last': 'Last synced at 11:58', 'sync.files': '5 files', 'sync.notDownloaded': '5 attachments not downloaded',
  'sync.skippedCount': "5 items Tegg doesn't sync", 'sync.pending': "5 changes aren't on Google Drive yet", 'sync.now': 'Sync now', 'sync.account': 'Google Drive',
  'sync.folder': 'Drive folder', 'sync.auto': 'Sync on start and after saving', 'sync.allAttachments': 'Download all attachments',
  'sync.explain': 'Attachments download when a note that shows them opens. Sync runs only while Tegg is open. Tegg talks only to Google Drive.',
  'sync.signOut': 'Sign out of Google', 'sync.signOutConfirm': 'Sign out of Google? This phone keeps the vault. Sync stops until you sign in again.',
  'sync.remove': 'Remove from this phone', 'sync.removeConfirm': 'Remove “mapa.png” from this phone? The vault stays on Google Drive.',
  'sync.removeRefused': "5 changes aren't on Google Drive yet. Sync first.",
  'sync.sharedVault': 'Built-in sync works for vaults that Tegg keeps in its own storage. Set one up from Google Drive in the vault chooser.',
  'sync.privateNote': "This vault lives in Tegg's own storage. Uninstalling Tegg or clearing its data removes it from this phone.",
  'attachment.notDownloaded': 'mapa.png · 41 KB · Not downloaded', 'attachment.download': 'Download', 'attachment.downloadSize': 'Download (41 KB)', 'attachment.offline': 'Available when online',
  'conflicts.count': '5 notes need a choice', 'conflicts.footer': 'Nothing was overwritten. Open a note to compare the two versions and keep one, or both.',
  'conflicts.sync.both': 'Changed on this phone and elsewhere · 11:58', 'conflicts.sync.deletedElsewhere': 'Deleted elsewhere, changed on this phone · kept',
  'conflicts.sync.deletedHere': 'Changed elsewhere, deleted on this phone · kept', 'conflicts.sync.settings': 'Settings file changed on this phone and elsewhere',
  'conflicts.keep': 'Keep', 'conflicts.trash': 'Move to trash', 'phone.conflict.syncText': 'This note changed on this phone and elsewhere. Both versions are kept until you choose.',
  'sync.kind.doc': 'Google Doc', 'sync.kind.sheet': 'Google Sheet', 'sync.kind.slides': 'Google Slides', 'sync.kind.form': 'Google Form', 'sync.kind.drawing': 'Google Drawing',
  'sync.kind.shortcut': 'Shortcut', 'sync.kind.googleOther': 'Google Drive item', 'sync.kind.name': 'Name not allowed on the phone', 'sync.mark': 'Google Drive',
};
const PLURALS = ['sync.syncing', 'sync.files', 'sync.notDownloaded', 'sync.skippedCount', 'sync.pending', 'conflicts.count'];
const ATTRS = new Set(['aria-label', 'aria-description', 'title', 'placeholder', 'alt', 'label']);
function literals(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const shown = (s: string) => /\p{L}/u.test(s);
  const visit = (n: ts.Node) => {
    if (ts.isJsxText(n) && shown(n.getText().trim())) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.getText().trim()}`);
    if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText()) && n.initializer) {
      const i = n.initializer;
      const lit = ts.isStringLiteral(i) ? i.text : ts.isJsxExpression(i) && i.expression && (ts.isStringLiteral(i.expression) || ts.isNoSubstitutionTemplateLiteral(i.expression)) ? i.expression.text : null;
      if (lit && shown(lit)) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.name.getText()}="${lit}"`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

test('nfr_oth_02_ac30_strings_of_and4', async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  assert.ok(cat, 'the catalog loads');
  const en = cat!.en as Record<string, unknown>;
  cat!.setCatalog(en, 'en');
  const vars = { count: 5, time: '11:58', name: 'mapa.png', size: '41 KB' };
  const missing = Object.keys(RA27).filter((k) => !(k in en));
  assert.deepEqual(missing, [], 'every RA27 and §12.9 key is in the catalog');
  const wrong = Object.entries(RA27).filter(([k, v]) => cat!.t(k, vars) !== v).map(([k, v]) => `${k}: ${JSON.stringify(cat!.t(k, vars))} ≠ ${JSON.stringify(v)}`);
  assert.deepEqual(wrong, [], 'every key has RA27\'s English text');
  for (const k of PLURALS) assert.equal(typeof en[k], 'object', `${k} has plural forms (D-133)`);
  assert.equal(cat!.t('sync.syncing', { count: 1 }), 'Syncing 1 file…', 'sync.syncing: the one form');
  // the Czech test catalog: three forms for 1, 3, 5
  const cs: Record<string, unknown> = { ...en };
  for (const k of PLURALS) cs[k] = { one: `${k} {count} jeden`, few: `${k} {count} několik`, other: `${k} {count} mnoho` };
  cat!.setCatalog(cs, 'cs');
  const forms = PLURALS.map((k) => [1, 3, 5].map((n) => cat!.t(k, { count: n })));
  cat!.setCatalog(en, 'en');
  assert.deepEqual(forms, PLURALS.map((k) => [`${k} 1 jeden`, `${k} 3 několik`, `${k} 5 mnoho`]), 'the Czech test catalog picks three forms for 1, 3 and 5');
  // L0: no UI literal in AND-4's components (§1)
  const comps = ['SyncSettings.tsx', 'SyncSetup.tsx', 'SyncStatusLine.tsx', 'SyncMark.tsx', 'AttachmentPlaceholder.tsx'].map((f) => join(SRC, 'phone', f));
  assert.deepEqual(comps.filter((f) => !existsSync(f)).map((f) => f.slice(SRC.length + 1)), [], 'AND-4\'s components exist (contract §1)');
  const found = comps.flatMap((f) => literals(f.slice(SRC.length + 1), readFileSync(f, 'utf8')));
  assert.deepEqual(found, [], 'no UI string literal in AND-4\'s components (NFR-OTH-02 AC-1\'s rule)');
});
