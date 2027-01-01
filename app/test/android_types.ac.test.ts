// D-3615, L1 (Vitest, Node): docs/acceptance/android-types.md AR-03 AC-22, the TypeScript half: the client refuses none of
// the seven type commands on Android and still refuses the rest of RA2's groups J and V (docs/contracts/android-types.md
// §2, §3). The shell's half (commands::ANDROID, the handler, the capability) is app/src-tauri/tests/ac_android_commands.rs;
// that ANDROID_EXCLUDED equals the shell's list is AR-03 AC-11 (android_platform.ac.test.ts).
// Written from the ACs and the contract only (D-61). Modules load inside the test (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Mod = Record<string, any>;
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
const w = ((globalThis as any).window ??= globalThis) as any;
afterEach(() => { delete w.__TEGG_PLATFORM__; delete w.__TAURI_INTERNALS__; });

const BASE = { mtimeNs: '1', size: 1, hash: 'a' };
/** AC-22's seven commands: the client's call and the arguments the shell gets. */
const TYPES: [string, (ipc: any) => Promise<unknown>][] = [
  ['type_create', (i) => i.typeCreate('Čajovna', 'Čajovny')],
  ['type_patch', (i) => i.typePatch('čajovna', BASE, [{ op: 'set', field: 'color', value: 'teal' }])],
  ['type_delete', (i) => i.typeDelete('čajovna', BASE)],
  ['folder_move_preview', (i) => i.folderMovePreview('čajovna', 'Čaj')],
  ['value_remove_start', (i) => i.valueRemoveStart('čajovna', 'adresa')],
  ['review_switch_start', (i) => i.reviewSwitchStart('čajovna', true)],
  ['type_delete_start', (i) => i.typeDeleteStart('čajovna')],
];
/** The rest of RA2's groups J and V (android-shell.md RA2). */
const STILL = [
  'convert_check', 'convert_dismiss', 'vault_convert', 'tag_rename', 'tag_delete', 'merge_start', 'type_move_plan', 'type_move', 'tidy_now', 'inbox_bulk', 'starter_add', 'backup_restore',
  'query_apply', 'query_revert', 'query_create', 'query_duplicate', 'query_rename', 'query_trash', 'query_restore', 'task_views_restore',
];

test('ar_03_ac22_type_commands_on_android', async () => {
  const a = await load('../ui/src/ipc/android.ts');
  assert.ok(a, 'app/ui/src/ipc/android.ts loads');
  const excluded = (a!.ANDROID_EXCLUDED ?? []) as string[];
  assert.deepEqual(TYPES.map(([c]) => c).filter((c) => excluded.includes(c)), [], 'ANDROID_EXCLUDED has none of the seven');
  assert.deepEqual(STILL.filter((c) => !excluded.includes(c)), [], 'the rest of groups J and V stays excluded');
  assert.ok(!new Set<string>(a!.ANDROID_HIDDEN_COMMANDS).has('type.new'), 'ANDROID_HIDDEN_COMMANDS loses type.new');

  const cap = JSON.parse(readFileSync(resolve(import.meta.dirname, '../src-tauri/capabilities/android.json'), 'utf8')) as { permissions: string[] };
  const allow = (c: string) => `allow-${c.replaceAll('_', '-')}`;
  assert.deepEqual(TYPES.map(([c]) => allow(c)).filter((p) => !cap.permissions.includes(p)), [], 'the Android capability allows the seven');
  assert.deepEqual(STILL.map(allow).filter((p) => cap.permissions.includes(p)), [], 'and nothing of the rest');

  // the client sends them on Android
  const invoked: string[] = [];
  w.__TEGG_PLATFORM__ = 'android';
  w.__TAURI_INTERNALS__ = { invoke: async (cmd: string) => { invoked.push(cmd); return null; }, transformCallback: () => 0 };
  const c = await load('../ui/src/ipc/client.ts');
  assert.ok(c && c.ipc, 'the ipc client loads');
  for (const [cmd, call] of TYPES) {
    const got: string = await Promise.resolve().then(() => call(c!.ipc)).then(() => 'sent', (e: any) => String(e?.kind ?? e));
    assert.equal(got, 'sent', `${cmd} isn't refused by the client`);
  }
  assert.deepEqual(invoked, TYPES.map(([cmd]) => cmd), 'each was sent once');
  // and refuses the others without an invoke
  for (const [cmd, call] of [['type_move', () => c!.ipc.typeMove(['Pages/Cesta.md'], 'book', [], false)], ['tidy_now', () => c!.ipc.tidyNow()], ['starter_add', () => c!.ipc.starterAdd()]] as const) {
    assert.equal(await Promise.resolve().then(call).then(() => 'sent', (e: any) => String(e?.kind ?? e)), 'Unsupported', `${cmd} is refused`);
  }
  assert.equal(invoked.length, TYPES.length, 'no invoke of a refused command');
});
