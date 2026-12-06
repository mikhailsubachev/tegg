// Slice AND-4, L1 and L0 (Vitest, Node): docs/acceptance/android-sync.md AR-08 AC-8 "The OAuth client ID comes from
// outside the repository" (AP-2201 → D-2701), through docs/contracts/android-sync.md §15.1, §15.4:
// `app/scripts/release-plan.mjs` exports `oauthConfig(path, repo) → { clientId }` (reads `clientId=`; throws one line
// naming the file when it is missing, has no `clientId`, or lies inside the repository); the plan gains `check-oauth`
// before `build-app` (only with the APK); `build-apk` gets `TEGG_GOOGLE_CLIENT_ID=<id>` in its environment and
// `-Ptegg.internet=true`; `--no-apk` needs no client ID.
// Red-test readings (reported, RT): the contract's §16 puts this in `release_plan.ac.test.ts`, an existing AC test file
// this slice may not change (TS-I3), so it is a new file; `releasePlan` takes the properties file as `oauth` (next to
// `signing`); the L0 grep looks for a real client ID or secret (`<digits>-<32 letters or digits>.apps.googleusercontent.com`,
// `GOCSPX-` + 20 or more characters), since the ACs and the contract name the bare suffixes in their text. The fake
// client ID is built at run time, so this file holds none.
// Written from the ACs and the contract only (D-61). The module loads inside the tests (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

type Mod = Record<string, any>;
type Step = { id: string; cmd: string; args: string[]; env?: Record<string, string> };
const APP = resolve(import.meta.dirname, '..');
const REPO = resolve(APP, '..');
const CLIENT_ID = ['123456789012', '-', 'tegg0test0client0id0abcdefghijk'.padEnd(32, '0'), '.apps.googleusercontent', '.com'].join('');

async function plan(): Promise<Mod> {
  const path = '../scripts/release-plan.mjs';
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, 'app/scripts/release-plan.mjs loads');
  for (const f of ['releasePlan', 'signingConfig', 'oauthConfig']) assert.equal(typeof m![f], 'function', `release-plan.mjs exports ${f}() (contract §15.1)`);
  return m!;
}
function signingFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tegg-signing-'));
  const store = join(dir, 'tegg-release.jks');
  writeFileSync(store, 'throwaway key store stand-in');
  const file = join(dir, 'android-signing.properties');
  writeFileSync(file, `storeFile=${store}\nstorePassword=heslo-úložiště\nkeyAlias=tegg\nkeyPassword=heslo-klíče\n`, { mode: 0o600 });
  return file;
}
function oauthFile(body = `clientId=${CLIENT_ID}\n`): string {
  const dir = mkdtempSync(join(tmpdir(), 'tegg-oauth-'));
  const file = join(dir, 'google-oauth.properties');
  writeFileSync(file, body, { mode: 0o600 });
  return file;
}
const oneLineNaming = (path: string) => (e: unknown) => e instanceof Error && e.message.includes(path) && !e.message.includes('\n');

test('ar_08_ac8_oauth_client_id_from_outside_the_repo', async () => {
  const m = await plan();
  // oauthConfig
  const file = oauthFile();
  assert.deepEqual(m.oauthConfig(file, REPO), { clientId: CLIENT_ID }, 'oauthConfig reads clientId');
  const missing = join(mkdtempSync(join(tmpdir(), 'tegg-oauth-')), 'google-oauth.properties');
  assert.throws(() => m.oauthConfig(missing, REPO), oneLineNaming(missing), 'a missing file: one line naming it');
  const empty = oauthFile('# no client id here\n');
  assert.throws(() => m.oauthConfig(empty, REPO), oneLineNaming(empty), 'no clientId: one line naming the file');
  const inside = join(REPO, 'app/src-tauri/gen/android/google-oauth.properties');
  assert.throws(() => m.oauthConfig(inside, REPO), (e: unknown) => e instanceof Error && !e.message.includes('\n') && (/inside the repository/.test(e.message) || e.message.includes(inside)), 'a file inside the repository is refused');
  // the plan with the APK
  const signing = signingFile();
  const p = m.releasePlan({ version: '0.6.0', apk: true, signing, oauth: file, repo: REPO }) as { steps: Step[] };
  const ids = p.steps.map((s) => s.id);
  assert.ok(ids.includes('check-oauth'), `the plan checks the OAuth file: ${ids.join(', ')}`);
  assert.ok(ids.indexOf('check-oauth') < ids.indexOf('build-app'), 'check-oauth comes before build-app');
  const apk = p.steps.find((s) => s.id === 'build-apk');
  assert.ok(apk, 'the plan builds the APK');
  assert.equal(apk!.env?.TEGG_GOOGLE_CLIENT_ID, CLIENT_ID, 'build-apk gets TEGG_GOOGLE_CLIENT_ID');
  assert.ok(JSON.stringify(apk).includes('-Ptegg.internet=true'), 'build-apk passes -Ptegg.internet=true (CP-6)');
  for (const s of p.steps.filter((x) => x.id !== 'build-apk')) assert.ok(!JSON.stringify(s).includes(CLIENT_ID), `only build-apk carries the client ID (${s.id})`);
  // without the file, the release stops before building
  assert.throws(() => m.releasePlan({ version: '0.6.0', apk: true, signing, oauth: missing, repo: REPO }), oneLineNaming(missing), 'no OAuth file: the plan stops, naming the file');
  // --no-apk needs no client ID
  const mac = m.releasePlan({ version: '0.6.0', apk: false, signing, oauth: missing, repo: REPO }) as { steps: Step[] };
  assert.ok(!mac.steps.some((s) => s.id === 'check-oauth' || JSON.stringify(s).includes('TEGG_GOOGLE_CLIENT_ID')), '--no-apk: no OAuth check and no client ID');
  // L0: no tracked file holds a client ID or secret; the commit gate runs the same grep (oauth-id-check)
  const grep = spawnSync('git', ['grep', '-I', '-n', '-E', '[0-9]+-[a-z0-9]{32}[.]apps[.]googleusercontent[.]com|GOCSPX-[A-Za-z0-9_-]{20,}'], { cwd: REPO, encoding: 'utf8' });
  assert.equal(grep.status, 1, `no tracked file holds a Google OAuth client ID or secret:\n${grep.stdout}`);
  const steps = JSON.parse(readFileSync(join(REPO, 'qa.config.json'), 'utf8')).steps as { id: string; level: string }[];
  assert.equal(steps.find((s) => s.id === 'oauth-id-check')?.level, 'commit', 'qa.config.json has the commit-level step oauth-id-check (§15.4)');
});
