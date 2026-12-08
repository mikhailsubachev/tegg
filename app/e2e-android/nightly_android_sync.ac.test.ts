// Slice AND-4, LA nightly (the test APK on the emulator with `DirRemote`; contract docs/contracts/android-sync.md §9.3,
// §10.10, §13.3): docs/acceptance/android-sync.md
// - FR-SYN-02 AC-19 (LA nightly part): 10 cycles of `kill -9` at a random moment 0–3 s into a run that downloads 200
//   files; after each, every vault file equals its Drive bytes or its previous bytes; the final state equals Drive;
// - NFR-PERF-08 AC-3 (report-only bounds, D-2010): on the generated vault (`tools/gen-vault --seed 1 --small-images`,
//   attachments on demand) `sync-run` with no change p95 ≤ 2,000 ms over 10 runs; `sync-uploaded` p95 ≤ 7,000 ms over
//   10 saves; `sync-paired` ≤ 600 s; CPU in 60 s idle in the foreground ≤ 3 s;
// - FR-SYN-20 AC-13 (LA nightly part, D-2778; moved from android_sync.ac.test.ts, AC-Test-Change D-2784, approved by
//   the owner): HOME with an upload pending uploads and downloads nothing, then no request for 10 minutes.
// Every test starts with `ready()` (requireDevice): without an emulator it fails, never skips. The kill moments come
// from a seeded generator (seed printed). Red-test readings (reported): each cycle's run is the start's `Opened` run after
// every one of the 200 files was rewritten on "Drive"; the generated vault is the Drive folder `Tegg/Generovaný`.
// Written from the ACs and the contract only (D-61).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  adbRoot, appops, clearPrivate, cpuTicks, eventually, forceStop, home, install, perfMarks, REPO, requireDevice, runAs, sh, sleep, start, TEST_APK, TEST_ID,
  webview, writeTestEnv, type Mark, type WebView,
} from './helpers/device.ts';
import { caretIn, FRAME, ipcLogPath, ipcWrites, titleIs } from './helpers/phone.ts';
import { driveInit, driveRequests, pairVault, REMOTE, REMOTE_ABS, shaTree, SYNC_FIXTURE, syncService, waitSynced, writeRequests } from './helpers/drive.ts';

const views: WebView[] = [];
let installed = false;
let local = '';
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
before(() => { local = mkdtempSync(join(tmpdir(), 'tegg-la-sync-n-')); });
after(() => {
  for (const v of views) v.close();
  if (local) rmSync(local, { recursive: true, force: true });
});
const CHOOSER = 'main[aria-label="Choose a vault"]';
async function launch(o: { keepPrivate?: boolean; drive?: string[]; folder?: string; env?: Record<string, string> } = {}): Promise<{ pid: number; v: WebView }> {
  forceStop(TEST_ID);
  if (!o.keepPrivate) {
    clearPrivate(TEST_ID);
    driveInit(o.drive ?? SYNC_FIXTURE, o.folder);
  }
  appops(TEST_ID, 'allow');
  writeTestEnv(TEST_ID, { TEGG_TEST_REMOTE: REMOTE_ABS, TEGG_IPC_LOG: ipcLogPath(), ...(o.env ?? {}) });
  const pid = start(TEST_ID);
  const v = await webview(TEST_ID);
  views.push(v);
  return { pid, v };
}
/** mulberry32 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const p95 = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };
function kill9() {
  adbRoot();
  const pid = sh(`pidof ${TEST_ID}`, false).trim().split(/\s+/)[0];
  assert.ok(pid, 'the app runs at the kill');
  sh(`kill -9 ${pid}`, false);
}

// ------------------------------------------------------------------------------------------------ FR-SYN-02 AC-19 (LA nightly)

test('fr_syn_02_ac19_killed_between_download_and_rename', { timeout: 3_600_000 }, async () => {
  ready();
  const seed = Number(process.env.QA_SEED ?? Date.now() % 1_000_000);
  console.log(`fr_syn_02_ac19 seed = ${seed}`);
  const next = rng(seed);
  const extra = join(local, 'dvesta');
  mkdirSync(join(extra, 'Pages'), { recursive: true });
  for (let i = 1; i <= 200; i++) writeFileSync(join(extra, 'Pages', `Záznam ${String(i).padStart(3, '0')}.md`), `Záznam ${i}, verze 0.\n${'ěščřžýáíé '.repeat(2000)}\n`);
  const { v } = await launch({ drive: [...SYNC_FIXTURE, extra] });
  assert.ok(await v.waitFor(CHOOSER, 30_000), 'the chooser');
  await pairVault(v);
  await waitSynced(v);
  const vault = 'files/synced/sync';
  for (let cycle = 1; cycle <= 10; cycle++) {
    const previous = shaTree(vault);
    forceStop(TEST_ID);
    runAs(TEST_ID, `cd ${REMOTE}/drive/Tegg/sync/Pages && for f in Záznam*.md; do printf 'Záznam %s, verze ${cycle}.\\n' "$f" > "$f.n" && cat "$f.n" > "$f" && rm "$f.n"; done`);
    const driveNow = shaTree(`${REMOTE}/drive/Tegg/sync`);
    const at = Math.floor(next() * 3000);
    start(TEST_ID);
    await sleep(at);
    kill9();
    const now = shaTree(vault);
    const bad = Object.entries(now).filter(([p, sha]) => sha !== driveNow[p] && sha !== previous[p]).map(([p]) => p);
    assert.deepEqual(bad, [], `cycle ${cycle} (kill at ${at} ms): every vault file equals its Drive bytes or its previous bytes`);
  }
  const last = await launch({ keepPrivate: true });
  assert.ok(await last.v.waitFor(FRAME, 120_000), 'the vault opens after the last kill');
  await waitSynced(last.v, 300_000);
  const local2 = shaTree(vault);
  const drive = Object.fromEntries(Object.entries(shaTree(`${REMOTE}/drive/Tegg/sync`)).filter(([p]) => p !== '_attachments/mapa.png'));
  assert.deepEqual(Object.keys(drive).filter((p) => local2[p] !== drive[p]), [], 'the final state equals Drive');
  assert.equal(runAs(TEST_ID, `find ${vault} -name '*.tegg-tmp' -mmin +1`, false).trim(), '', 'no temp file older than 1 minute is left');
});

// ------------------------------------------------------------------------------------------------ NFR-PERF-08 AC-3

test('nightly_nfr_perf_08_ac3_sync_on_the_emulator', { timeout: 3_600_000 }, async () => {
  ready();
  const out = join(local, 'Generovaný');
  const g = spawnSync('cargo', ['run', '--release', '--quiet', '--manifest-path', join(REPO, 'tools/gen-vault/Cargo.toml'), '--', '--seed', '1', '--small-images', '--out', out], { encoding: 'utf8', timeout: 900_000 });
  assert.equal(g.status, 0, `tools/gen-vault runs: ${g.stderr?.slice(-400)}`);
  const { v } = await launch({ drive: [out, 'tests/fixtures/vaults/new-empty/.tegg'], folder: 'Tegg/Generovaný' });
  assert.ok(await v.waitFor(CHOOSER, 30_000), 'the chooser');
  await pairVault(v, { path: ['Tegg', 'Generovaný'], openMs: 900_000 });
  await waitSynced(v, 900_000);
  const paired = perfMarks(TEST_ID).filter((m) => m.mark === 'sync-paired');
  // sync-run with no change, 10 runs
  const m0 = perfMarks(TEST_ID).length;
  for (let i = 0; i < 10; i++) { await v.invoke('sync_now'); await waitSynced(v); }
  const runs = perfMarks(TEST_ID).slice(m0).filter((m: Mark) => m.mark === 'sync-run' && Number(m.transfers ?? 0) === 0).map((m) => m.ms);
  // a note saved to its upload done, 10 saves
  const m1 = perfMarks(TEST_ID).length;
  const page = Object.keys(shaTree('files/synced/Generovaný')).find((p) => p.startsWith('Pages/') && p.endsWith('.md'));
  assert.ok(page, 'a page of the generated vault');
  const title = page!.slice('Pages/'.length, -'.md'.length);
  await v.click(`${FRAME} [data-command="goto.search"]`);
  await v.eval(`(() => { const i = document.querySelector('header[role="banner"] [role="search"] input'); i.focus(); i.select(); return true; })()`);
  await v.type(title);
  await sleep(700);
  await v.key('Enter');
  await titleIs(v, title, 5000);
  for (let i = 0; i < 10; i++) {
    const n = ipcWrites().length;
    await caretIn(v, title.slice(0, 1), 0).catch(async () => { await v.eval(`document.querySelector('[role="textbox"][aria-label="Note body"]')?.focus()`); });
    await v.type(` úprava ${i}`);
    await eventually(() => ipcWrites().length, (x) => x > n, 8000);
    await eventually(() => perfMarks(TEST_ID).slice(m1).filter((m) => m.mark === 'sync-uploaded').length, (x) => x > i, 20_000, 250);
  }
  const uploads = perfMarks(TEST_ID).slice(m1).filter((m) => m.mark === 'sync-uploaded').map((m) => m.ms);
  // CPU in 60 s idle in the foreground
  await waitSynced(v);
  const pid = Number(sh(`pidof ${TEST_ID}`).trim().split(/\s+/)[0]);
  const c0 = cpuTicks(pid);
  await sleep(60_000);
  const c1 = cpuTicks(pid);
  const cpu = (c1.ticks - c0.ticks) / c0.hz;
  console.log(`NFR-PERF-08 AC-3 (report-only): sync-run p95 ${p95(runs)} ms over ${runs.length}; sync-uploaded p95 ${p95(uploads)} ms over ${uploads.length}; sync-paired ${paired[0]?.ms} ms; idle CPU ${cpu.toFixed(2)} s in 60 s`);
  assert.equal(paired.length, 1, 'one sync-paired mark');
  assert.ok(paired[0].ms <= 600_000, `the first pairing until the vault opens ≤ 600 s (${paired[0].ms} ms)`);
  assert.ok(runs.length >= 10 && p95(runs) <= 2000, `sync-run with no change p95 ≤ 2,000 ms (${p95(runs)} over ${runs.length})`);
  assert.ok(uploads.length >= 10 && p95(uploads) <= 7000, `sync-uploaded p95 ≤ 7,000 ms (${p95(uploads)} over ${uploads.length})`);
  assert.ok(cpu <= 3, `CPU in 60 s idle ≤ 3 s (${cpu.toFixed(2)} s)`);
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-13 (LA nightly)

test('fr_syn_20_ac13_when_sync_runs', { timeout: 1_200_000 }, async () => {
  ready();
  const { v } = await launch();
  assert.ok(await v.waitFor(CHOOSER, 30_000), 'the chooser');
  await pairVault(v);
  await waitSynced(v);
  await v.click(`${FRAME} [data-command="goto.search"]`);
  await v.eval(`(() => { const i = document.querySelector('header[role="banner"] [role="search"] input'); i.focus(); i.select(); return true; })()`);
  await v.type('Výlet');
  await sleep(700);
  await v.key('Enter');
  assert.equal((await titleIs(v, 'Výlet', 5000)).normalize('NFC'), 'Výlet', 'Výlet opens');
  const w = ipcWrites().length;
  await caretIn(v, 'Plán cesty.', 'end');
  await v.type(' Před odchodem.');
  assert.ok((await eventually(() => ipcWrites().length, (x) => x > w, 8000)) > w, 'the edit saves');
  const n = driveRequests().length;
  home();
  const since = () => driveRequests().slice(n);
  const up = await eventually(() => writeRequests(since()), (x) => x.some((r) => /^update/i.test(r.op)), 30_000, 500);
  assert.ok(up.some((r) => /^update/i.test(r.op)), 'HOME with an upload pending: the upload-only run uploads Výlet');
  assert.deepEqual(since().filter((r) => /^download/i.test(r.op)), [], 'and downloads nothing');
  await sleep(5000);
  const m = driveRequests().length;
  await sleep(600_000);
  assert.deepEqual(driveRequests().slice(m), [], 'after HOME and 10 minutes, no request after the upload-only run ended');
  assert.equal(syncService().listed, false, 'and no sync service (FR-SYN-20 AC-17, D-2812; RT-9 → D-2815)');
});
