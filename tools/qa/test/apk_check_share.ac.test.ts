// Slice SH, APK layer rules (unit-tested on given facts): docs/acceptance/android-share.md FR-CAP-08 AC-1's APK part
// (both APKs declare the share filters on the main activity and the selection-menu filter on `…SelectionActivity`, which
// the main activity doesn't have; no test sender class in them) and
// AC-44 (no new permission), through docs/contracts/android-share.md §12.3: `manifestIntentFilters(tree, activity)`
// over `aapt2 dump xmltree`, `ApkFacts.shareFilters` (the main activity's) and `ApkFacts.selectionFilters`
// (`…SelectionActivity`'s), `checkApk(facts, expect)`.
//
// Red-test readings (reported): `manifestIntentFilters`' `activity` is the activity's full class name as the manifest
// holds it. Written from the ACs and the contract only (D-61). The module loads inside the tests (TS-I1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

type Filter = { actions: string[]; categories: string[]; mimeTypes: string[] };
type Mod = Record<string, any>;
async function mod(): Promise<Mod> {
  const path = '../src/apk-check.ts';
  return (await import(path)) as Mod;
}

const NS = 'http://schemas.android.com/apk/res/android';
const attr = (name: string, v: string) => `A: ${NS}:${name}(0x01010003)="${v}" (Raw: "${v}")`;
function filterTree(f: Filter): string[] {
  return [
    '              E: intent-filter (line=20)',
    ...f.actions.flatMap((a) => ['                  E: action (line=21)', `                    ${attr('name', a)}`]),
    ...f.categories.flatMap((a) => ['                  E: category (line=22)', `                    ${attr('name', a)}`]),
    ...f.mimeTypes.flatMap((a) => ['                  E: data (line=23)', `                    ${attr('mimeType', a)}`]),
  ];
}
const DEFAULT = 'android.intent.category.DEFAULT';
/** On `…MainActivity`. */
const SHARE: Filter[] = [
  { actions: ['android.intent.action.SEND'], categories: [DEFAULT], mimeTypes: ['text/plain', 'image/*', 'application/pdf'] },
  { actions: ['android.intent.action.SEND_MULTIPLE'], categories: [DEFAULT], mimeTypes: ['image/*', 'application/pdf'] },
];
/** On `…SelectionActivity`. */
const SELECTION: Filter = { actions: ['android.intent.action.PROCESS_TEXT'], categories: [DEFAULT], mimeTypes: ['text/plain'] };
const LAUNCHER: Filter = { actions: ['android.intent.action.MAIN'], categories: ['android.intent.category.LAUNCHER'], mimeTypes: [] };
const OTHER: Filter = { actions: ['android.intent.action.VIEW'], categories: [DEFAULT], mimeTypes: [] };

test('fr_cap_08_ac1_manifest_intent_filters_are_read', async () => {
  const m = await mod();
  assert.equal(typeof m.manifestIntentFilters, 'function', 'apk-check.ts exports manifestIntentFilters(tree, activity)');
  const tree = [
    'N: android=http://schemas.android.com/apk/res/android (line=2)',
    '  E: manifest (line=2)',
    '      E: application (line=10)',
    '          E: activity (line=12)',
    `            ${attr('name', 'app.tegg.desktop.SelectionActivity')}`,
    ...filterTree(SELECTION),
    '          E: activity (line=15)',
    `            ${attr('name', 'app.tegg.desktop.MainActivity')}`,
    ...filterTree(LAUNCHER),
    ...SHARE.flatMap(filterTree),
    '          E: provider (line=40)',
    `            ${attr('name', 'androidx.core.content.FileProvider')}`,
  ].join('\n');
  assert.deepEqual(m.manifestIntentFilters(tree, 'app.tegg.desktop.MainActivity'), [LAUNCHER, ...SHARE], 'that activity\'s filters only, in order');
  assert.deepEqual(m.manifestIntentFilters(tree, 'app.tegg.desktop.SelectionActivity'), [SELECTION], 'the selection activity\'s filter');
});

const SERVICE_PERMS = ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_DATA_SYNC', 'POST_NOTIFICATIONS'].map((p) => `android.permission.${p}`);
const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
const DEX = ['app/tegg/preview/MainActivity', 'app/tegg/android/TeggStoragePlugin', 'androidx/browser/customtabs/CustomTabsIntent'];
function facts(kind: 'release' | 'test'): Record<string, any> {
  const rel = kind === 'release';
  const id = rel ? 'app.tegg.preview' : 'app.tegg.desktop';
  return {
    package: id, versionName: rel ? '0.6.0' : '0.0.1', versionCode: rel ? 6000 : 1, minSdk: 30, targetSdk: 35, label: 'Tegg', debuggable: !rel,
    permissions: ['android.permission.MANAGE_EXTERNAL_STORAGE', ...(rel ? ['android.permission.INTERNET'] : []), ...SERVICE_PERMS, `${id}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`],
    allowBackup: false, dataExtractionRules: { cloudBackup: [...DOMAINS], deviceTransfer: [...DOMAINS] },
    signers: [{ subject: rel ? 'CN=Tegg, O=Tegg' : 'CN=Tegg test key', sha256: (rel ? 'a1' : 'b2').repeat(32) }], schemes: [2, 3],
    entries: ['AndroidManifest.xml', 'classes.dex', 'assets/index.html', 'lib/arm64-v8a/libtegg_app_lib.so', 'lib/arm64-v8a/libc++_shared.so'],
    libHasTestEnv: !rel, dexClasses: DEX.map((c) => (rel ? c : c.replace('app/tegg/preview/', 'app/tegg/desktop/'))),
    services: [{ name: 'app.tegg.android.SyncService', actions: [], exported: false, foregroundServiceType: 'dataSync' }], receivers: [],
    libHasClientId: rel, libHasTestRemote: !rel, shareFilters: [LAUNCHER, ...SHARE, OTHER].map((f) => structuredClone(f)),
    selectionFilters: [structuredClone(SELECTION)],
  };
}
const EXPECT = { release: { kind: 'release', version: '0.6.0', signerSha256: 'a1'.repeat(32) }, test: { kind: 'test' } } as const;

async function failsWith(edit: (f: Record<string, any>) => void, re: RegExp, what: string) {
  const m = await mod();
  for (const kind of ['release', 'test'] as const) {
    const f = facts(kind);
    edit(f);
    const out = m.checkApk(f, EXPECT[kind]) as string[];
    assert.ok(out.some((x) => re.test(x)), `${kind}, ${what}: a failure matching ${re}; got ${JSON.stringify(out)}`);
  }
}

test('fr_cap_08_ac1_apk_without_a_share_filter_fails', async () => {
  const m = await mod();
  for (const kind of ['release', 'test'] as const) assert.deepEqual(m.checkApk(facts(kind), EXPECT[kind]), [], `${kind}: the three filters pass`);
  const cases = [...SHARE.map((want) => ({ want, list: 'shareFilters' })), { want: SELECTION, list: 'selectionFilters' }];
  for (const { want, list } of cases) {
    const full = want.actions[0];
    const action = full.slice('android.intent.action.'.length);
    const re = new RegExp(`${action}\\b`);
    const its = (f: Record<string, any>) => f[list].find((x: Filter) => x.actions[0] === full) as Filter;
    await failsWith((f) => { f[list] = f[list].filter((x: Filter) => x.actions[0] !== full); }, re, `no ${action} filter`);
    await failsWith((f) => { its(f).categories = []; }, re, `${action} without DEFAULT`);
    for (const type of want.mimeTypes) await failsWith((f) => { const x = its(f); x.mimeTypes = x.mimeTypes.filter((t) => t !== type); }, re, `${action} without ${type}`);
  }
  await failsWith((f) => { delete f.selectionFilters; }, /PROCESS_TEXT\b/, 'no selection activity at all');
  await failsWith((f) => { f.shareFilters.push(structuredClone(SELECTION)); }, /PROCESS_TEXT\b/, 'PROCESS_TEXT on the main activity too');
  await failsWith((f) => { f.shareFilters.push(structuredClone(SELECTION)); f.selectionFilters = []; }, /PROCESS_TEXT\b/, 'PROCESS_TEXT on the main activity instead');
  await failsWith((f) => { f.shareFilters.find((x: Filter) => x.actions[0] === 'android.intent.action.SEND').mimeTypes.push('*/*'); }, /SEND\b/, 'SEND offered for anything');
});

test('fr_cap_08_ac1_no_test_sender_class_in_the_product', async () => {
  await failsWith((f) => { f.dexClasses.push('app/tegg/testshare/Send'); }, /testshare/, 'the test sender app\'s class');
});

test('fr_cap_08_ac44_no_new_permission', async () => {
  const m = await mod();
  assert.equal(typeof m.manifestIntentFilters, 'function', 'the slice\'s apk-check (its filters) is there');
  for (const kind of ['release', 'test'] as const) assert.deepEqual(m.checkApk(facts(kind), EXPECT[kind]), [], `${kind}: the permissions of before pass`);
  for (const p of ['READ_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'SYSTEM_ALERT_WINDOW']) {
    await failsWith((f) => { f.permissions.push(`android.permission.${p}`); }, new RegExp(p), p);
  }
});
