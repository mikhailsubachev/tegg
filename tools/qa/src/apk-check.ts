// Slice AND-1 (docs/contracts/android-shell.md §10.4; NFR-SEC-01 AC-1, FR-STO-07 AC-14, AR-08 AC-2…AC-5; RA1, RA7):
// checks a built APK. `checkApk(facts, expect)` holds the rules over parsed facts; the CLI reads the facts from the APK
// with the SDK's `aapt2`, `apksigner` and the zip listing:
//   node tools/qa/src/apk-check.ts <apk> --expect release|test [--version <v>] [--signer-sha256 <hex>] [--json]
// Exit 1 with one failure per line; 0 when the APK passes.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type ApkFacts = {
  package: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  label: string;
  debuggable: boolean;
  permissions: string[];
  allowBackup: boolean | null;
  /** The domains each section of the data-extraction rules excludes; null without rules. */
  dataExtractionRules: { cloudBackup: string[]; deviceTransfer: string[] } | null;
  signers: { subject: string; sha256: string }[];
  /** The APK signature schemes that verified. */
  schemes: number[];
  entries: string[];
  /** The bytes `test-env.json` are in lib/arm64-v8a/libtegg_app_lib.so (D-2032). */
  libHasTestEnv: boolean;
  /** Slice AND-3 (red-test decision D-2547): the classes the dex files define, as descriptors (`app/tegg/android/X`). */
  dexClasses?: string[];
  /** Slice AND-3 (D-2547): the manifest's services with their intent-filter actions; from 0.11.1 (D-2812, D-2815 RT-1)
   *  also `exported` (null when not set) and `foregroundServiceType` by flag name (`dataSync`, `a|b`; null when not set). */
  services?: ApkService[];
  /** Slice AND-4 (D-2768): the manifest's receivers with their intent-filter actions. */
  receivers?: { name: string; actions: string[] }[];
  /** Slice AND-4 (D-2768, AR-08 AC-8): a `.apps.googleusercontent.com` string is in lib/arm64-v8a/libtegg_app_lib.so. */
  libHasClientId?: boolean;
  /** Slice AND-4 (D-2768, AR-08 AC-9): the bytes `TEGG_TEST_REMOTE` are in lib/arm64-v8a/libtegg_app_lib.so. */
  libHasTestRemote?: boolean;
  /** Slice SH (FR-CAP-08 AC-1; android-share §12.3): the intent filters of the manifest's `…MainActivity`. */
  shareFilters?: IntentFilter[];
  /** Slice SH: those of `…SelectionActivity`, the text selection menu's entry. */
  selectionFilters?: IntentFilter[];
};

export type IntentFilter = { actions: string[]; categories: string[]; mimeTypes: string[] };

export type ApkService = { name: string; actions: string[]; exported?: boolean | null; foregroundServiceType?: string | null };

export type ApkExpect = { kind: 'release' | 'test'; version?: string; signerSha256?: string };

const INTERNET = 'android.permission.INTERNET';
/** NFR-SEC-01 AC-6 (contract android-sync §15.3): never in either APK. */
const NETWORK = ['ACCESS_NETWORK_STATE', 'ACCESS_WIFI_STATE', 'CHANGE_NETWORK_STATE', 'GET_ACCOUNTS', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION'].map((p) => `android.permission.${p}`);
/** FR-SYN-20 AC-13 (contract android-sync §15.3): nothing runs while the app is closed. */
const BACKGROUND = ['RECEIVE_BOOT_COMPLETED', 'SCHEDULE_EXACT_ALARM', 'USE_EXACT_ALARM', 'WAKE_LOCK'].map((p) => `android.permission.${p}`);
/** D-2812 (contract android-sync §15.3, §24.1): the sync service's permissions, in both APKs. */
const SERVICE_PERMS = ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_DATA_SYNC', 'POST_NOTIFICATIONS'].map((p) => `android.permission.${p}`);
const isBackground = (p: string) => BACKGROUND.includes(p) || p.startsWith('android.permission.FOREGROUND_SERVICE');
const SYNC_SERVICE = 'app.tegg.android.SyncService';
const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
const ID = { release: 'app.tegg.preview', test: 'app.tegg.desktop' } as const;
/** android-share §2 (D-3544, D-3546): what Tegg offers to take, per action, and on which activity; nothing more. */
const SHARE_TYPES: [string, 'MainActivity' | 'SelectionActivity', string[]][] = [
  ['SEND', 'MainActivity', ['text/plain', 'image/*', 'application/pdf']],
  ['SEND_MULTIPLE', 'MainActivity', ['image/*', 'application/pdf']],
  ['PROCESS_TEXT', 'SelectionActivity', ['text/plain']],
];

/** RA7: MAJOR·10⁶ + MINOR·10³ + PATCH. */
export function versionCode(v: string): number {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(v);
  if (!m) throw new RangeError(`not MAJOR.MINOR.PATCH: ${v}`);
  const [maj, min, pat] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (min > 999 || pat > 999) throw new RangeError(`MINOR and PATCH must be at most 999: ${v}`);
  return maj * 1_000_000 + min * 1_000 + pat;
}

/** The failures of `f` against RA1 for its kind; empty when the APK is as it should be. */
export function checkApk(f: ApkFacts, e: ApkExpect): string[] {
  const out: string[] = [];
  const id = ID[e.kind];
  if (f.package !== id) out.push(`package is ${f.package}, expected ${id} (RA1)`);
  // NFR-SEC-01 AC-1, AC-6: exactly MANAGE_EXTERNAL_STORAGE, the sync service's three (D-2812), the app's own
  // namespace and, in the release APK only, INTERNET (built-in Google Drive sync, D-2704).
  for (const p of f.permissions) {
    if (p === INTERNET) { if (e.kind !== 'release') out.push(`network permission ${p} in the test APK (NFR-SEC-01 AC-6, D-2704)`); }
    else if (SERVICE_PERMS.includes(p)) continue;
    else if (NETWORK.includes(p)) out.push(`network permission ${p} (NFR-SEC-01 AC-6, D-2002)`);
    else if (isBackground(p)) out.push(`background permission ${p}: nothing runs while Tegg is closed (FR-SYN-20 AC-13)`);
    else if (p !== 'android.permission.MANAGE_EXTERNAL_STORAGE' && !p.startsWith(`${id}.`)) out.push(`unexpected permission ${p}`);
  }
  if (!f.permissions.includes('android.permission.MANAGE_EXTERNAL_STORAGE')) out.push('missing permission android.permission.MANAGE_EXTERNAL_STORAGE (D-2003)');
  if (e.kind === 'release' && !f.permissions.includes(INTERNET)) out.push(`missing permission ${INTERNET} in the release APK (NFR-SEC-01 AC-6, D-2704)`);
  for (const p of SERVICE_PERMS) if (!f.permissions.includes(p)) out.push(`missing permission ${p} for the sync service (FR-SYN-20 AC-13, D-2812)`);
  // FR-SYN-20 AC-13: no boot receiver, no WorkManager; exactly one service of Tegg's own code, the sync service
  // (exported="false", foregroundServiceType="dataSync"; D-2812).
  for (const r of f.receivers ?? []) {
    if (r.actions.includes('android.intent.action.BOOT_COMPLETED')) out.push(`the manifest declares the receiver ${r.name} for BOOT_COMPLETED (FR-SYN-20 AC-13)`);
  }
  if (f.services !== undefined) {
    const own = f.services.filter((s) => s.name.startsWith('app.tegg.'));
    for (const s of own) if (s.name !== SYNC_SERVICE) out.push(`the manifest declares Tegg's service ${s.name}; only ${SYNC_SERVICE} is allowed (FR-SYN-20 AC-13, D-2812)`);
    const sync = own.filter((s) => s.name === SYNC_SERVICE);
    if (sync.length !== 1) out.push(`the manifest declares ${sync.length} ${SYNC_SERVICE} services, expected exactly one (FR-SYN-20 AC-13, D-2812)`);
    for (const s of sync) {
      if (s.exported !== false) out.push(`${SYNC_SERVICE} has android:exported ${s.exported === true ? '"true"' : 'not set'}, expected "false" (D-2812)`);
      if (s.foregroundServiceType !== 'dataSync') out.push(`${SYNC_SERVICE} has android:foregroundServiceType ${s.foregroundServiceType ?? 'not set'}, expected dataSync (D-2812)`);
    }
  }
  if ((f.dexClasses ?? []).some((c) => c.startsWith('androidx/work/'))) out.push('the dex files hold WorkManager classes under androidx/work/ (FR-SYN-20 AC-13)');
  // AR-08 AC-8, AC-9: the OAuth client ID only in the release, the fake remote only in the test APK.
  if (f.libHasClientId !== undefined) {
    if (e.kind === 'release' && !f.libHasClientId) out.push('the release library holds no OAuth client ID (.apps.googleusercontent.com, AR-08 AC-8)');
    if (e.kind === 'test' && f.libHasClientId) out.push('the test library holds an OAuth client ID (.apps.googleusercontent.com, AR-08 AC-8)');
  }
  if (f.libHasTestRemote !== undefined) {
    if (e.kind === 'release' && f.libHasTestRemote) out.push('the release library holds TEGG_TEST_REMOTE (the fake remote, AR-08 AC-9)');
    if (e.kind === 'test' && !f.libHasTestRemote) out.push('the test library lacks TEGG_TEST_REMOTE (the fake remote, AR-08 AC-9)');
  }
  // FR-STO-07 AC-14.
  if (f.allowBackup !== false) out.push(`android:allowBackup is ${f.allowBackup === null ? 'not set (on by default)' : 'true'}, expected false (D-2030)`);
  if (!f.dataExtractionRules) out.push('no dataExtractionRules (D-2030)');
  else {
    for (const d of DOMAINS) {
      if (!f.dataExtractionRules.cloudBackup.includes(d)) out.push(`data extraction rules: cloud backup keeps the ${d} domain`);
      if (!f.dataExtractionRules.deviceTransfer.includes(d)) out.push(`data extraction rules: device transfer keeps the ${d} domain`);
    }
  }
  // AR-08 AC-2 (RA7).
  const version = e.kind === 'test' ? '0.0.1' : e.version;
  if (version) {
    if (f.versionName !== version) out.push(`versionName is ${f.versionName}, expected ${version}`);
    let code: number | null = null;
    try { code = versionCode(version); } catch { out.push(`bad expected version ${version}`); }
    if (code !== null && f.versionCode !== code) out.push(`versionCode is ${f.versionCode}, expected ${code} (RA7)`);
  }
  // AR-08 AC-3.
  if (f.signers.length === 0) out.push('the APK is not signed');
  if (!f.schemes.some((s) => s >= 2)) out.push(`signature scheme v2 or later did not verify (schemes: ${f.schemes.join(', ') || 'none'})`);
  if (e.kind === 'release') {
    for (const s of f.signers) if (/CN=Android Debug/.test(s.subject)) out.push(`signed with the Android Debug key (${s.subject})`);
    if (e.signerSha256 && !f.signers.some((s) => s.sha256.toLowerCase() === e.signerSha256!.toLowerCase())) {
      out.push(`signer certificate SHA-256 is ${f.signers.map((s) => s.sha256).join(', ') || 'none'}, expected ${e.signerSha256}`);
    }
  }
  // AR-08 AC-4.
  if (f.minSdk !== 30) out.push(`minSdkVersion is ${f.minSdk}, expected 30 (D-2020)`);
  if (f.targetSdk !== 35) out.push(`targetSdkVersion is ${f.targetSdk}, expected 35 (D-2020)`);
  for (const abi of ['armeabi-v7a', 'x86', 'x86_64']) if (f.entries.some((x) => x.startsWith(`lib/${abi}/`))) out.push(`native code for lib/${abi}/ (arm64-v8a only)`);
  if (!f.entries.some((x) => x.startsWith('lib/arm64-v8a/'))) out.push('no native library under lib/arm64-v8a/');
  if (e.kind === 'release' && f.debuggable) out.push('the release APK is debuggable');
  if (e.kind === 'test' && !f.debuggable) out.push('the test APK is not debuggable (CP-6, D-2041)');
  if (f.label !== 'Tegg') out.push(`application label is ${f.label}, expected Tegg`);
  // AR-08 AC-5.
  if (e.kind === 'release' && f.libHasTestEnv) out.push('the release library contains test-env.json (test hooks, D-2032)');
  if (e.kind === 'test' && !f.libHasTestEnv) out.push('the test library lacks test-env.json (test hooks, D-2032)');
  // FR-CAP-08 AC-1 (android-share §12.3): the share and selection-menu filters, and no test sender in a product APK.
  if (f.shareFilters !== undefined) {
    const filters = { MainActivity: f.shareFilters, SelectionActivity: f.selectionFilters ?? [] };
    for (const [name, activity, types] of SHARE_TYPES) {
      const action = `android.intent.action.${name}`;
      const other = activity === 'MainActivity' ? 'SelectionActivity' : 'MainActivity';
      // A selection-menu start stays in the source app's task, so MainActivity must not be its entry (AC-7).
      if (filters[other].some((x) => x.actions.includes(action))) out.push(`${other} declares an intent filter for ${action}; it belongs to ${activity} (FR-CAP-08 AC-1)`);
      const hits = filters[activity].filter((x) => x.actions.includes(action));
      if (hits.length !== 1) {
        out.push(`${activity} declares ${hits.length} intent filters for ${action}, expected one (FR-CAP-08 AC-1)`);
        continue;
      }
      const [hit] = hits;
      if (!hit.categories.includes('android.intent.category.DEFAULT')) out.push(`the filter for ${action} lacks CATEGORY_DEFAULT (FR-CAP-08 AC-1)`);
      const got = [...hit.mimeTypes].sort().join(', ');
      const want = [...types].sort().join(', ');
      if (got !== want) out.push(`the filter for ${action} takes ${got || 'no type'}, expected ${want} (FR-CAP-08 AC-1)`);
    }
  }
  for (const c of f.dexClasses ?? []) if (c.startsWith('app/tegg/testshare/')) out.push(`the dex files hold the test sender class ${c} (testshare, FR-CAP-08 AC-1)`);
  // android-edit §16.3 (D-2519): the test input method never ships in a product APK, release or test.
  for (const c of f.dexClasses ?? []) if (c.startsWith('app/tegg/testime/')) out.push(`the dex files hold the test input method class ${c} (testime, D-2519)`);
  for (const s of f.services ?? []) {
    if (s.actions.includes('android.view.InputMethod')) out.push(`the manifest declares the input method service ${s.name} (android.view.InputMethod, D-2519)`);
  }
  return out;
}

// ---------------------------------------------------------------- reading an APK

function sdkTool(name: string): string {
  const home = process.env.ANDROID_HOME ?? '/opt/homebrew/share/android-commandlinetools';
  return join(home, 'build-tools/36.0.0', name);
}

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** The domains excluded under `<tag>` in the data-extraction rules XML tree dump. */
function excluded(tree: string, tag: string): string[] {
  const at = tree.indexOf(`E: ${tag}`);
  if (at < 0) return [];
  const rest = tree.slice(at + 3 + tag.length);
  const end = rest.search(/\n\s{0,4}E: (cloud-backup|device-transfer)/);
  const body = end < 0 ? rest : rest.slice(0, end);
  return [...body.matchAll(/A: domain="([^"]+)"/g)].map((m) => m[1]);
}

/** android-edit §16.3: the classes one dex file defines (class_defs → type_ids → string_ids), as `a/b/C` descriptors. */
export function dexClassNames(dex: Buffer): string[] {
  if (dex.length < 0x70 || dex.toString('latin1', 0, 4) !== 'dex\n') return [];
  const u32 = (at: number) => dex.readUInt32LE(at);
  const stringIdsOff = u32(0x3c);
  const typeIdsOff = u32(0x44);
  const [classDefsSize, classDefsOff] = [u32(0x60), u32(0x64)];
  const str = (idx: number) => {
    let at = u32(stringIdsOff + idx * 4);
    while (dex[at] & 0x80) at++; // the uleb128 length (in UTF-16 units)
    at++;
    const end = dex.indexOf(0, at);
    return dex.toString('utf8', at, end < 0 ? dex.length : end); // MUTF-8; class names are ASCII here
  };
  const out: string[] = [];
  for (let i = 0; i < classDefsSize; i++) {
    const d = str(u32(typeIdsOff + u32(classDefsOff + i * 32) * 4));
    out.push(d.startsWith('L') && d.endsWith(';') ? d.slice(1, -1) : d);
  }
  return out;
}

/** android-edit §16.3: the `service` elements of an `aapt2 dump xmltree` manifest, with their intent-filter actions. */
export function manifestServices(tree: string): ApkService[] {
  return manifestComponents(tree, 'service');
}

/** android:foregroundServiceType's flags (android.R.attr), by name (D-2815 RT-1). */
const FGS_TYPES: [number, string][] = [
  [0x1, 'dataSync'], [0x2, 'mediaPlayback'], [0x4, 'phoneCall'], [0x8, 'location'], [0x10, 'connectedDevice'],
  [0x20, 'mediaProjection'], [0x40, 'camera'], [0x80, 'microphone'], [0x100, 'health'], [0x200, 'remoteMessaging'],
  [0x400, 'systemExempted'], [0x800, 'shortService'], [0x1000, 'fileManagement'], [0x2000, 'mediaProcessing'],
  [0x40000000, 'specialUse'],
];

/** An `aapt2 dump xmltree` value of android:foregroundServiceType as flag names joined by `|`. */
export function fgsTypeNames(value: string): string {
  const m = /0x([0-9a-f]+)\s*$/i.exec(value.trim());
  if (!m) return value.replace(/^"|"$/g, '');
  let n = parseInt(m[1], 16);
  const names: string[] = [];
  for (const [bit, name] of FGS_TYPES) if (n & bit) { names.push(name); n &= ~bit; }
  if (n) names.push(`0x${n.toString(16)}`);
  return names.join('|');
}

/** android-share §12.3: the intent filters of the `activity` whose `android:name` is `activity`, in manifest order (an
 *  `activity-alias` is not an `activity`). */
export function manifestIntentFilters(tree: string, activity: string): IntentFilter[] {
  const lines = tree.split('\n');
  const indent = (l: string) => l.length - l.trimStart().length;
  const out: IntentFilter[] = [];
  for (const block of activityBlocks(lines)) {
    if (block.name !== activity) continue;
    let filter: IntentFilter | null = null;
    let base = 0;
    let child = '';
    for (const l of block.body) {
      const element = /^\s*E: ([\w-]+)/.exec(l)?.[1];
      if (element === 'intent-filter') {
        filter = { actions: [], categories: [], mimeTypes: [] };
        base = indent(l);
        child = '';
        out.push(filter);
      } else if (!filter || (l.trim() !== '' && indent(l) <= base)) {
        filter = null;
      } else if (element !== undefined) {
        child = element;
      } else if (child === 'action' || child === 'category') {
        const name = /:name\([^)]*\)="([^"]*)"/.exec(l)?.[1];
        if (name !== undefined) (child === 'action' ? filter.actions : filter.categories).push(name);
      } else if (child === 'data') {
        const type = /:mimeType\([^)]*\)="([^"]*)"/.exec(l)?.[1];
        if (type !== undefined) filter.mimeTypes.push(type);
      }
    }
  }
  return out;
}

/** The `activity` elements of an `aapt2 dump xmltree` manifest: the name and the lines inside. */
function activityBlocks(lines: string[]): { name: string; body: string[] }[] {
  const indent = (l: string) => l.length - l.trimStart().length;
  const out: { name: string; body: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*E: activity(?![\w-])/.test(lines[i])) continue;
    const base = indent(lines[i]);
    const block = { name: '', body: [] as string[] };
    for (let j = i + 1; j < lines.length && (lines[j].trim() === '' || indent(lines[j]) > base); j++) {
      block.body.push(lines[j]);
      if (!block.name && indent(lines[j]) === base + 2) block.name = /^\s*A: .*:name\([^)]*\)="([^"]*)"/.exec(lines[j])?.[1] ?? '';
    }
    out.push(block);
  }
  return out;
}

/** android-sync §15.3: the `receiver` elements, with their intent-filter actions. */
export function manifestReceivers(tree: string): { name: string; actions: string[] }[] {
  return manifestComponents(tree, 'receiver');
}

function manifestComponents(tree: string, tag: string): ApkService[] {
  const lines = tree.split('\n');
  const indent = (l: string) => l.length - l.trimStart().length;
  const nameOf = (l: string) => /:name\([^)]*\)="([^"]*)"/.exec(l)?.[1];
  const out: ApkService[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!new RegExp(`^\\s*E: ${tag}\\b`).test(lines[i])) continue;
    const base = indent(lines[i]);
    const svc: ApkService = { name: '', actions: [] as string[] };
    if (tag === 'service') { svc.exported = null; svc.foregroundServiceType = null; }
    let inAction = -1;
    for (let j = i + 1; j < lines.length && (lines[j].trim() === '' || indent(lines[j]) > base); j++) {
      const l = lines[j];
      if (/^\s*E: /.test(l)) inAction = /^\s*E: action\b/.test(l) ? indent(l) : -1;
      else if (/^\s*A: /.test(l)) {
        if (tag === 'service' && indent(l) === base + 2) {
          const ex = /:exported\([^)]*\)=(.+)$/.exec(l);
          if (ex) {
            const v = ex[1].trim();
            const hex = /0x([0-9a-f]+)$/i.exec(v);
            svc.exported = v === 'true' ? true : v === 'false' ? false : hex ? parseInt(hex[1], 16) !== 0 : null;
          }
          const ft = /:foregroundServiceType\([^)]*\)=(.+)$/.exec(l);
          if (ft) svc.foregroundServiceType = fgsTypeNames(ft[1]);
        }
        const n = nameOf(l);
        if (n === undefined) continue;
        if (indent(l) === base + 2 && !svc.name) svc.name = n;
        else if (inAction >= 0 && indent(l) > inAction) svc.actions.push(n);
      }
    }
    out.push(svc);
  }
  return out;
}

export function readApk(apk: string): ApkFacts {
  const aapt2 = sdkTool('aapt2');
  const badging = run(aapt2, ['dump', 'badging', apk]);
  const manifest = run(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk]);
  const pick = (re: RegExp, s = badging) => re.exec(s)?.[1] ?? '';
  const boolAttr = (name: string): boolean | null => {
    const m = new RegExp(`android:${name}\\([^)]*\\)=(true|false|0x[0-9a-f]+)`).exec(manifest);
    if (!m) return null;
    return m[1] === 'true' || (m[1].startsWith('0x') && m[1] !== '0x0');
  };
  const entries = run('unzip', ['-Z1', apk]).split('\n').filter(Boolean);
  // The rules file: resolve the resource through the resources table dump.
  let rules: ApkFacts['dataExtractionRules'] = null;
  if (/android:dataExtractionRules/.test(manifest)) {
    const file = entries.find((x) => /^res\/.*data_extraction_rules\.xml$/.test(x)) ?? entries.find((x) => /^res\/[^/]+\.xml$/.test(x) && run(aapt2, ['dump', 'xmltree', '--file', x, apk]).includes('cloud-backup'));
    if (file) {
      const tree = run(aapt2, ['dump', 'xmltree', '--file', file, apk]);
      rules = { cloudBackup: excluded(tree, 'cloud-backup'), deviceTransfer: excluded(tree, 'device-transfer') };
    }
  }
  const verify = (() => { try { return run(sdkTool('apksigner'), ['verify', '--print-certs', '-v', apk]); } catch (err) { return String((err as { stdout?: string }).stdout ?? ''); } })();
  const schemes = [...verify.matchAll(/Verified using v(\d+(?:\.\d+)?) scheme \(APK Signature Scheme v\d+(?:\.\d+)?\): true/g)].map((m) => Math.floor(Number(m[1])));
  const signers = [...verify.matchAll(/Signer #\d+ certificate DN: (.+)\nSigner #\d+ certificate SHA-256 digest: ([0-9a-f]+)/g)].map((m) => ({ subject: m[1].trim(), sha256: m[2] }));
  const lib = 'lib/arm64-v8a/libtegg_app_lib.so';
  const libBytes = entries.includes(lib) ? execFileSync('unzip', ['-p', apk, lib], { maxBuffer: 512 * 1024 * 1024 }) : Buffer.alloc(0);
  const libHasTestEnv = libBytes.includes(Buffer.from('test-env.json'));
  const libHasClientId = libBytes.includes(Buffer.from('.apps.googleusercontent.com'));
  const libHasTestRemote = libBytes.includes(Buffer.from('TEGG_TEST_REMOTE'));
  const dexClasses = entries.filter((x) => /^classes\d*\.dex$/.test(x)).flatMap((x) => dexClassNames(execFileSync('unzip', ['-p', apk, x], { maxBuffer: 512 * 1024 * 1024 })));
  // The classes stay in app.tegg.desktop whatever the application id is (the release adds only an alias).
  const activities = activityBlocks(manifest.split('\n')).map((a) => a.name);
  const filtersOf = (cls: string) => {
    const name = activities.find((a) => a.endsWith(`.${cls}`));
    return name === undefined ? [] : manifestIntentFilters(manifest, name);
  };
  return {
    package: pick(/package: name='([^']+)'/),
    versionName: pick(/versionName='([^']*)'/),
    versionCode: Number(pick(/versionCode='(\d+)'/)),
    minSdk: Number(pick(/minSdkVersion:'(\d+)'/) || pick(/sdkVersion:'(\d+)'/)),
    targetSdk: Number(pick(/targetSdkVersion:'(\d+)'/)),
    label: pick(/application-label:'([^']*)'/),
    debuggable: /application-debuggable/.test(badging),
    permissions: [...badging.matchAll(/uses-permission: name='([^']+)'/g)].map((m) => m[1]),
    allowBackup: boolAttr('allowBackup'),
    dataExtractionRules: rules,
    signers,
    schemes,
    entries,
    libHasTestEnv,
    dexClasses,
    services: manifestServices(manifest),
    receivers: manifestReceivers(manifest),
    libHasClientId,
    libHasTestRemote,
    shareFilters: filtersOf('MainActivity'),
    selectionFilters: filtersOf('SelectionActivity'),
  };
}

function main(argv: string[]): number {
  const apk = argv[0];
  const opt = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const kind = opt('--expect');
  if (!apk || (kind !== 'release' && kind !== 'test')) {
    console.error('usage: apk-check <apk> --expect release|test [--version <v>] [--signer-sha256 <hex>] [--json]');
    return 2;
  }
  readFileSync(apk); // fails clearly when the file is missing
  const facts = readApk(apk);
  if (argv.includes('--json')) console.log(JSON.stringify(facts, null, 2));
  const failures = checkApk(facts, { kind, version: opt('--version'), signerSha256: opt('--signer-sha256') });
  for (const f of failures) console.error(f);
  if (failures.length === 0) console.log(`apk-check: ${apk} passes (${kind})`);
  return failures.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) process.exitCode = main(process.argv.slice(2));
