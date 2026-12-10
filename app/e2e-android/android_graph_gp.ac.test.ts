// Slice GP, LA (the test APK on the arm64 emulator `tegg-and-35`; adb + CDP): docs/acceptance/graph.md part five
// "Real-app tests" — FR-GRP-02 AC-47 (5) (the IPC log, `.tegg/graph.yml`'s bytes), AC-48 (6) (cold start, no `preset`
// key); FR-SYN-06 AC-67 (the phone's tour without presets); FR-FMT-07 AC-45 (phone: `valid` and its CRLF copy); AR-03
// AC-18 (device: both preset commands return an error with no effect, same pid). Each test pushes a fresh copy of the
// graph fixture with a presets file (D-62) and starts the test APK with `test-env.json`. Every test starts with
// `ready()` (requireDevice): without an emulator it fails, never skips. Written from the ACs and the contract only (D-61).
//
// RT: the part-five LA cases are in this new file rather than added to android_graph.ac.test.ts (§20.10 names that
// file); its preset cases are changed or deleted there in the change commit. A seeded `ui-state.json` holding `preset` is
// written over the app's private file through `run-as` after a first launch and `am force-stop`.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHARED, TEST_APK, TEST_ID, adb, eventually, fileState, forceStop, install, pidOf, requireDevice, runAs, sleep, start, webview, writeShared, writeTestEnv,
  type WebView,
} from './helpers/device.ts';
import { FRAME, ipcLog, ipcLogPath, ipcWrites, launchPhone } from './helpers/phone.ts';
import { P, clickDepth, nodeKeys, pushGraphVault, uiStateGraph } from './helpers/graph.ts';

const views: WebView[] = [];
let installed = false;
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
after(() => {
  for (const v of views) v.close();
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});

const FILTERS = '[role="dialog"][aria-label="Depth and filters"]';
const presetCalls = () => ipcLog().filter((x) => /^graph_presets_/.test(x.cmd)).map((x) => x.cmd);
async function coldStart(vault: string, route?: string): Promise<WebView> {
  forceStop(TEST_ID);
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath(), ...(route ? { TEGG_ROUTE: route } : {}) });
  start(TEST_ID, { cold: true, wait: true });
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens on the phone layout');
  return v;
}
/** Writes `full` as `vaults[<vault>].graph.full` into the app's private `ui-state.json` (app stopped). */
function seedFull(vault: string, full: Record<string, unknown>) {
  forceStop(TEST_ID);
  const path = runAs(TEST_ID, 'find files -name ui-state.json 2>/dev/null | head -n 1', false).trim() || 'files/ui-state.json';
  const cur = (() => { try { return JSON.parse(runAs(TEST_ID, `cat ${path}`, false) || '{}'); } catch { return {}; } })();
  cur.vaults = { ...(cur.vaults ?? {}), [vault.normalize('NFC')]: { graph: { full } } };
  const b64 = Buffer.from(JSON.stringify(cur)).toString('base64');
  runAs(TEST_ID, `echo ${b64} | base64 -d > ${path}`);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-47 (5)

test('fr_grp_02_ac47_phone_sheet_without_presets', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const yml = fileState(`${vault}/.tegg/graph.yml`);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await v.click('[data-command="phone.graph.filters"]');
  assert.ok(await v.waitFor(FILTERS, 3000), 'the sheet');
  const hasPreset = await v.eval<boolean>(`!!document.querySelector('${FILTERS} [data-command="graph.preset.apply"], [role="menu"][aria-label="Presets"]')`);
  assert.equal(hasPreset, false, 'no preset row, no menu');
  await v.click(`${FILTERS} [data-command="phone.graph.type:tag"]`);
  await sleep(600);
  assert.deepEqual(presetCalls(), [], '(5) the IPC log has no graph_presets_get or graph_presets_apply');
  assert.deepEqual(fileState(`${vault}/.tegg/graph.yml`), yml, '(5) .tegg/graph.yml keeps its SHA-256, size, mtime and inode');
  assert.deepEqual(ipcWrites(), [], 'zero writes');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-48 (6)

test('fr_grp_02_ac48_latest_setup_per_graph_across_restarts', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await clickDepth(v, 2);
  await eventually(() => nodeKeys(v), (k) => k.length === 19, 5000);
  await v.click('[data-command="phone.graph.filters"]');
  await v.waitFor(FILTERS, 3000);
  await v.click(`${FILTERS} [data-command="phone.graph.type:tag"]`);
  await sleep(300);
  await v.click(`${FILTERS} [data-command="phone.graph.sizeByLinks"]`);
  await sleep(600);
  const c = await coldStart(vault, `graph/${P.plan}`);
  await eventually(() => nodeKeys(c), (k) => k.length === 14, 8000);
  const full = uiStateGraph(vault)?.full;
  assert.deepEqual(full, { depth: 2, hiddenTypes: ['tag'], sizeByLinks: false }, `(6) depth 2, Tags hidden, size off survive a cold start, no preset key: ${JSON.stringify(full)}`);
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-67, FR-FMT-07 AC-45 (phone)

async function phoneTour(name: string, bytes: Buffer) {
  const vault = pushGraphVault({ presets: 'valid', name: `gp-${name}` });
  writeShared(`${vault}/.tegg/graph.yml`, bytes);
  await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  seedFull(vault, { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag'] });
  const before = fileState(vault);
  const v = await coldStart(vault, `graph/${P.plan}`);
  await eventually(() => nodeKeys(v), (k) => k.length === 14, 8000);
  const ui0 = JSON.stringify(uiStateGraph(vault));
  await sleep(500);
  assert.equal(JSON.stringify(uiStateGraph(vault)), ui0, `${name}: opening writes no ui-state.json`);
  for (const d of [1, 3, 2] as const) { await clickDepth(v, d); await sleep(400); }
  await v.click('[data-command="phone.graph.filters"]');
  await v.waitFor(FILTERS, 3000);
  for (const t of ['page', 'projekt']) { await v.click(`${FILTERS} [data-command="phone.graph.type:${t}"]`); await sleep(200); await v.click(`${FILTERS} [data-command="phone.graph.type:${t}"]`); await sleep(200); }
  await sleep(600);
  assert.deepEqual(fileState(vault), before, `${name}: the vault is untouched (graph.yml included)`);
  assert.deepEqual(ipcWrites(), [], `${name}: zero writes`);
  assert.deepEqual(presetCalls(), [], `${name}: no graph_presets_* in the IPC log`);
  const full = uiStateGraph(vault)?.full;
  assert.ok(full && !('preset' in full), `${name}: ui-state.json's first write drops preset: ${JSON.stringify(full)}`);
}

test('fr_syn_06_ac67_phone_tour_without_presets', async () => {
  ready();
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const fx = (n: string) => readFileSync(join(import.meta.dirname, '../../tests/fixtures/graph-presets', `${n}.yml`));
  await phoneTour('valid', fx('valid'));
  await phoneTour('unknown-keys', fx('unknown-keys'));
});

test('fr_fmt_07_ac45_graph_yml_survives_byte_for_byte', async () => {
  ready();
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const valid = readFileSync(join(import.meta.dirname, '../../tests/fixtures/graph-presets/valid.yml'));
  await phoneTour('valid', valid);
  await phoneTour('crlf', Buffer.from(valid.toString('utf8').replace(/\r?\n/g, '\r\n')));
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-18 (device)

test('ar_03_ac18_no_preset_commands', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const yml = fileState(`${vault}/.tegg/graph.yml`);
  const { v, pid } = await launchPhone(vault, { TEGG_ROUTE: 'inbox' }, views);
  await sleep(1500);
  for (const [cmd, args] of [['graph_presets_get', {}], ['graph_presets_apply', { op: { kind: 'save', name: 'X', state: { hiddenTypes: [] } } }]] as const) {
    let failed = false;
    try { failed = !(await v.invoke<{ ok: boolean }>(cmd, args as Record<string, unknown>)).ok; } catch { failed = true; } // D-2941: {ok:false} is the error
    assert.ok(failed, `${cmd} returns an error on the device`);
  }
  assert.deepEqual(fileState(`${vault}/.tegg/graph.yml`), yml, '.tegg/graph.yml untouched');
  assert.equal(pidOf(TEST_ID), pid, 'same pid');
});
