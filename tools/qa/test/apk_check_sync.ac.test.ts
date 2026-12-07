// Slice AND-4, APK layer rules (unit-tested on given facts): docs/acceptance/android-sync.md NFR-SEC-01 AC-6
// "`INTERNET` in the release APK only", FR-SYN-20 AC-13's APK part (nothing runs while the app is closed), AR-08 AC-8's
// APK part (the client ID only in the release) and AR-08 AC-9's (the fake remote only in the test APK), through
// docs/contracts/android-sync.md §15.3: `checkApk(facts, expect)` → one failure string each.
//
// Red-test readings (reported, RT): §16 puts these in `tools/qa/test/apk_check.ac.test.ts`, an existing AC test file this
// slice may not change (TS-I3), so they are a new file. `ApkFacts` gains (names proposed here) `receivers: { name, actions
// }[]` (the manifest's receivers with their intent-filter actions), `libHasClientId: boolean` (a
// `.apps.googleusercontent.com` string in lib/arm64-v8a/libtegg_app_lib.so) and `libHasTestRemote: boolean` (the bytes
// `TEGG_TEST_REMOTE` there); `services` and `dexClasses` are AND-3's (D-2547).
// Written from the ACs and the contract only (D-61). The module loads inside the tests (TS-I1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

type Facts = {
  package: string; versionName: string; versionCode: number; minSdk: number; targetSdk: number; label: string; debuggable: boolean;
  permissions: string[]; allowBackup: boolean | null; dataExtractionRules: { cloudBackup: string[]; deviceTransfer: string[] } | null;
  signers: { subject: string; sha256: string }[]; schemes: number[]; entries: string[]; libHasTestEnv: boolean;
  dexClasses: string[]; services: Service[]; receivers: { name: string; actions: string[] }[];
  libHasClientId: boolean; libHasTestRemote: boolean;
};
type Service = { name: string; actions: string[]; exported?: boolean | null; foregroundServiceType?: string | null };
type Expect = { kind: 'release' | 'test'; version?: string; signerSha256?: string };
type Check = (facts: Facts, expect: Expect) => string[];

async function checker(): Promise<Check> {
  const path = '../src/apk-check.ts';
  let m: Record<string, unknown> | null = null;
  try { m = (await import(path)) as Record<string, unknown>; } catch { m = null; }
  assert.ok(m, 'tools/qa/src/apk-check.ts loads');
  assert.equal(typeof m!.checkApk, 'function', 'apk-check.ts exports checkApk(facts, expect)');
  return m!.checkApk as Check;
}

const OWNER = 'a1'.repeat(32);
const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
const LIBS = ['lib/arm64-v8a/libtegg_app_lib.so', 'lib/arm64-v8a/libc++_shared.so'];
/** D-2810: the sync service's three permissions, in both APKs. */
const SERVICE_PERMS = ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_DATA_SYNC', 'POST_NOTIFICATIONS'].map((p) => `android.permission.${p}`);
const SYNC_SERVICE = (): Service => ({ name: 'app.tegg.android.SyncService', actions: [], exported: false, foregroundServiceType: 'dataSync' });
const DEX = ['app/tegg/preview/MainActivity', 'app/tegg/android/TeggStoragePlugin', 'androidx/browser/customtabs/CustomTabsIntent'];

function release(): Facts {
  return {
    package: 'app.tegg.preview', versionName: '0.6.0', versionCode: 6000, minSdk: 30, targetSdk: 35, label: 'Tegg', debuggable: false,
    permissions: ['android.permission.MANAGE_EXTERNAL_STORAGE', 'android.permission.INTERNET', ...SERVICE_PERMS, 'app.tegg.preview.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'],
    allowBackup: false, dataExtractionRules: { cloudBackup: [...DOMAINS], deviceTransfer: [...DOMAINS] },
    signers: [{ subject: 'CN=Tegg, O=Tegg', sha256: OWNER }], schemes: [2, 3],
    entries: ['AndroidManifest.xml', 'classes.dex', 'assets/index.html', ...LIBS], libHasTestEnv: false,
    dexClasses: [...DEX], services: [SYNC_SERVICE()], receivers: [], libHasClientId: true, libHasTestRemote: false,
  };
}
function testApk(): Facts {
  return {
    ...release(), package: 'app.tegg.desktop', versionName: '0.0.1', versionCode: 1, debuggable: true, libHasTestEnv: true,
    permissions: ['android.permission.MANAGE_EXTERNAL_STORAGE', ...SERVICE_PERMS, 'app.tegg.desktop.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'],
    signers: [{ subject: 'CN=Tegg test key', sha256: 'b2'.repeat(32) }],
    dexClasses: DEX.map((c) => c.replace('app/tegg/preview/', 'app/tegg/desktop/')), libHasClientId: false, libHasTestRemote: true,
  };
}
const REL: Expect = { kind: 'release', version: '0.6.0', signerSha256: OWNER };
const TEST: Expect = { kind: 'test' };

function fails(check: Check, facts: Facts, expect: Expect, re: RegExp, what: string): void {
  const out = check(facts, expect);
  assert.ok(Array.isArray(out), `${what}: checkApk returns an array`);
  assert.ok(out.some((f) => re.test(f)), `${what}: a failure matching ${re}; got ${JSON.stringify(out)}`);
}
const both = [['release', release, REL], ['test', testApk, TEST]] as const;

test('nfr_sec_01_ac6_internet_only_in_the_release_apk', async () => {
  const check = await checker();
  assert.deepEqual(check(release(), REL), [], 'the release APK: MANAGE_EXTERNAL_STORAGE, INTERNET, the sync service\'s three and its own namespace pass');
  assert.deepEqual(check(testApk(), TEST), [], 'the test APK: AND-1\'s list with the sync service\'s three, no INTERNET, passes');
  for (const [name, base, exp] of both) {
    for (const p of SERVICE_PERMS) {
      const f = base();
      f.permissions = f.permissions.filter((x) => x !== p);
      fails(check, f, exp, new RegExp(`${p.replace(/\./g, '\\.')}\\b`), `${name} without ${p} (exactly these entries, D-2810)`);
    }
  }
  const noNet = release();
  noNet.permissions = noNet.permissions.filter((p) => !p.endsWith('.INTERNET'));
  fails(check, noNet, REL, /INTERNET/, 'release without INTERNET (exactly these entries)');
  const net = testApk();
  net.permissions.push('android.permission.INTERNET');
  fails(check, net, TEST, /android\.permission\.INTERNET\b/, 'the test APK with INTERNET');
  const forbidden = ['ACCESS_NETWORK_STATE', 'ACCESS_WIFI_STATE', 'CHANGE_NETWORK_STATE', 'GET_ACCOUNTS', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION'];
  for (const [name, base, exp] of both) {
    for (const p of forbidden) {
      const f = base();
      f.permissions.push(`android.permission.${p}`);
      fails(check, f, exp, new RegExp(`android\\.permission\\.${p}\\b`), `${name} with ${p}`);
    }
  }
  const other = release();
  other.permissions.push('android.permission.CAMERA');
  fails(check, other, REL, /android\.permission\.CAMERA/, 'release: any other permission is refused');
});

test('fr_syn_20_ac13_nothing_runs_while_closed_apk', async () => {
  const check = await checker();
  for (const [name, base, exp] of both) {
    assert.deepEqual(check(base(), exp), [], `${name}: the sync service (exported="false", dataSync) and its three permissions pass (D-2810)`);
    const forbidden = ['RECEIVE_BOOT_COMPLETED', 'SCHEDULE_EXACT_ALARM', 'USE_EXACT_ALARM', 'WAKE_LOCK', 'FOREGROUND_SERVICE_LOCATION', 'FOREGROUND_SERVICE_SPECIAL_USE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'FOREGROUND_SERVICE_CONNECTED_DEVICE'];
    for (const p of forbidden) {
      const f = base();
      f.permissions.push(`android.permission.${p}`);
      fails(check, f, exp, new RegExp(`android\\.permission\\.${p}\\b`), `${name} with ${p}`);
    }
    const boot = base();
    boot.receivers = [{ name: 'app.tegg.android.BootReceiver', actions: ['android.intent.action.BOOT_COMPLETED'] }];
    fails(check, boot, exp, /BOOT_COMPLETED/, `${name}: a receiver for BOOT_COMPLETED`);
    const none = base();
    none.services = [];
    fails(check, none, exp, /app\.tegg\.android\.SyncService/, `${name}: no SyncService (exactly one service of Tegg's own code)`);
    const second = base();
    second.services = [...second.services, { name: 'app.tegg.android.OtherService', actions: [], exported: false, foregroundServiceType: 'dataSync' }];
    fails(check, second, exp, /app\.tegg\.android\.OtherService/, `${name}: a second service of Tegg's own code`);
    const renamed = base();
    renamed.services = [{ ...SYNC_SERVICE(), name: 'app.tegg.android.SyncWorker' }];
    fails(check, renamed, exp, /app\.tegg\.android\.SyncWorker|app\.tegg\.android\.SyncService/, `${name}: Tegg's one service under another name`);
    for (const exported of [true, null]) {
      const f = base();
      f.services = [{ ...SYNC_SERVICE(), exported }];
      fails(check, f, exp, /exported/, `${name}: SyncService with exported ${exported === null ? 'missing' : '"true"'}`);
    }
    for (const type of ['location', 'dataSync|location', 'specialUse', null]) {
      const f = base();
      f.services = [{ ...SYNC_SERVICE(), foregroundServiceType: type }];
      fails(check, f, exp, /foregroundServiceType|dataSync/, `${name}: SyncService with foregroundServiceType ${type ?? 'missing'}`);
    }
    const work = base();
    work.dexClasses = [...work.dexClasses, 'androidx/work/WorkManager'];
    fails(check, work, exp, /androidx\/work/, `${name}: WorkManager in the dex files`);
    const ok = base();
    ok.services = [...ok.services, { name: 'androidx.browser.customtabs.PostMessageService', actions: [] }];
    assert.deepEqual(check(ok, exp), [], `${name}: a library's own service (not app.tegg.*) is allowed beside SyncService`);
  }
});

test('ar_08_ac8_oauth_client_id_in_the_release_apk_only', async () => {
  const check = await checker();
  const noId = release();
  noId.libHasClientId = false;
  fails(check, noId, REL, /client ID|googleusercontent/i, 'release without the client ID');
  const withId = testApk();
  withId.libHasClientId = true;
  fails(check, withId, TEST, /client ID|googleusercontent/i, 'the test APK with a client ID');
});

test('ar_08_ac9_fake_remote_only_in_the_test_apk', async () => {
  const check = await checker();
  const rel = release();
  rel.libHasTestRemote = true;
  fails(check, rel, REL, /TEGG_TEST_REMOTE/, 'release holding TEGG_TEST_REMOTE');
  const t = testApk();
  t.libHasTestRemote = false;
  fails(check, t, TEST, /TEGG_TEST_REMOTE/, 'the test APK without TEGG_TEST_REMOTE');
});
