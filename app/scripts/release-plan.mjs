// Slice AND-1 (docs/contracts/android-shell.md §10.1; AR-08 AC-1…AC-3, AC-6; D-2011, D-2021, D-2022; RA7): the pure
// parts of `npm run app:release`: the version code, the signing config and the ordered steps. release.mjs runs them.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

/** RA7: MAJOR·10⁶ + MINOR·10³ + PATCH; MINOR and PATCH at most 999. */
export function versionCode(v) {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(v ?? ''));
  if (!m) throw new RangeError(`not a MAJOR.MINOR.PATCH version: ${v}`);
  const [maj, min, pat] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (min > 999 || pat > 999) throw new RangeError(`MINOR and PATCH must be at most 999 (versionCode): ${v}`);
  return maj * 1_000_000 + min * 1_000 + pat;
}

/**
 * Slice AND-3 (docs/contracts/android-edit.md §4.6, §16.1; AR-08 AC-7, D-2522): the CLI's arguments. One
 * MAJOR.MINOR.PATCH version; the APK is built unless `--no-apk`; `--apk` is accepted and changes nothing. Anything else
 * (an unknown flag, no version, two versions, a version that isn't MAJOR.MINOR.PATCH) is `{ usage: true }`.
 */
export function parseReleaseArgs(argv) {
  let version = null;
  let apk = true;
  for (const a of argv) {
    if (a === '--apk') continue;
    if (a === '--no-apk') { apk = false; continue; }
    if (a.startsWith('-') || version !== null) return { usage: true };
    version = a;
  }
  if (version === null) return { usage: true };
  try { versionCode(version); } catch { return { usage: true }; }
  return { version, apk };
}

/**
 * Slice AND-3 (§4.6; CP-11 → D-2537): the owner's GitHub release step, printed by release.mjs and not run by it:
 * `gh release create v<v> --target <sha> --title "Tegg <v>"` with `releasePlan`'s outputs (DMG, zip, then the APK when
 * built). `sha` must be a full 40-character commit id.
 */
export function githubRelease({ version, sha, outputs }) {
  versionCode(version);
  if (!/^[0-9a-f]{40}$/.test(String(sha ?? ''))) throw new RangeError(`not a full commit sha: ${sha}`);
  return { cmd: 'gh', args: ['release', 'create', `v${version}`, '--target', sha, '--title', `Tegg ${version}`, ...outputs] };
}

/** The signing config (D-2021): `~/.config/tegg/android-signing.properties` unless `TEGG_ANDROID_SIGNING` names another. */
export function defaultSigningPath(env = process.env) {
  return env.TEGG_ANDROID_SIGNING || join(homedir(), '.config/tegg/android-signing.properties');
}

/** Reads the signing properties; throws a one-line Error for a missing file or a key store inside the repository. */
export function signingConfig(path, repo) {
  if (!path || !existsSync(path)) throw new Error(`release: no Android signing config at ${path} (D-2021)`);
  const props = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = /^\s*([A-Za-z]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) props[m[1]] = m[2];
  }
  for (const k of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) {
    if (!props[k]) throw new Error(`release: ${k} is missing in ${path} (D-2021)`);
  }
  const store = isAbsolute(props.storeFile) ? props.storeFile : resolve(path, '..', props.storeFile);
  const rel = relative(resolve(repo), store);
  if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error(`release: the key store ${store} is inside the repository (D-2021)`);
  return { ...props, storeFile: store };
}

/**
 * Slice AND-4 (docs/contracts/android-sync.md §15.1; AR-08 AC-8, D-2701): the OAuth client ID's file,
 * `~/.config/tegg/google-oauth.properties` unless `TEGG_GOOGLE_OAUTH` names another. Never in the repository.
 */
export function defaultOauthPath(env = process.env) {
  return env.TEGG_GOOGLE_OAUTH || join(homedir(), '.config/tegg/google-oauth.properties');
}

/** `p` with symlinks resolved; for a path that doesn't exist, its nearest existing parent's real path plus the rest. */
function realPath(p) {
  const abs = resolve(p);
  try { return realpathSync(abs); } catch {
    const up = dirname(abs);
    return up === abs ? abs : join(realPath(up), basename(abs));
  }
}

/** Reads `clientId=` from the OAuth file; throws a one-line Error naming the file when it is missing, has no client ID,
 * lies inside the repository (symlinks resolved) or can be read by anyone but its owner (mode 600; AR-08 AC-8, D-2796).
 * The value is never printed. */
export function oauthConfig(path, repo) {
  const rel = path ? relative(realPath(repo), realPath(path)) : '..';
  if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error(`release: the OAuth config ${path} is inside the repository (D-2701)`);
  if (!path || !existsSync(path)) throw new Error(`release: no Google OAuth config at ${path} (D-2701)`);
  if (process.platform !== 'win32' && (statSync(path).mode & 0o077) !== 0) {
    throw new Error(`release: the OAuth config ${path} can be read by others; run chmod 600 on it (D-2701)`);
  }
  let clientId = '';
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = /^\s*clientId\s*=\s*(.*?)\s*$/.exec(line);
    if (m) clientId = m[1];
  }
  if (!clientId) throw new Error(`release: clientId is missing in ${path} (D-2701)`);
  return { clientId };
}

/**
 * CP-6 (D-2705): Gradle project properties (`-Pname=value`) as the environment Gradle reads them
 * (`ORG_GRADLE_PROJECT_name=value`): `tauri android build` passes its trailing arguments to Cargo, not to Gradle.
 */
export function gradleEnv(gradleArgs = []) {
  const env = {};
  for (const a of gradleArgs) {
    const m = /^-P([^=]+)=(.*)$/.exec(a);
    if (!m) throw new RangeError(`not a Gradle project property: ${a}`);
    env[`ORG_GRADLE_PROJECT_${m[1]}`] = m[2];
  }
  return env;
}

/** The ordered steps of a release. `apk: false` is `--no-apk` (the Mac app only, as before AND-1). */
export function releasePlan({ version, apk = true, signing, oauth = defaultOauthPath(), repo }) {
  versionCode(version);
  // AR-08 AC-8 (§15.1): without the client ID the release stops before building anything.
  const clientId = apk ? oauthConfig(oauth, repo).clientId : null;
  const app = join(repo, 'app');
  const bundle = join(app, 'src-tauri/target/release/bundle');
  const out = join(bundle, 'release');
  const apkOut = join(out, `Tegg-${version}.apk`);
  const steps = [];
  if (apk) steps.push({ id: 'check-signing', cmd: 'node', args: ['-e', 'check-signing', signing], env: {} });
  if (apk) steps.push({ id: 'check-oauth', cmd: 'node', args: ['-e', 'check-oauth', oauth], env: {} });
  steps.push({
    id: 'build-app', cmd: 'npx',
    args: ['tauri', 'build', '--bundles', 'app,dmg', '--features', 'preview', '--config', 'src-tauri/tauri.preview.conf.json', '--config', JSON.stringify({ version })],
    env: { TEGG_VERSION: version },
  });
  if (apk) {
    // The Tauri identifier stays app.tegg.desktop (the Kotlin package the generated project was made for); the APK's
    // application id is app.tegg.preview, set in the Gradle project (D-2019).
    steps.push({
      id: 'build-apk', cmd: 'npx',
      args: ['tauri', 'android', 'build', '--apk', '--target', 'aarch64', '--features', 'preview', '--config', JSON.stringify({ version })],
      // §15.1, CP-6: the client ID is compiled into the release (`env!`), and only the release declares INTERNET.
      gradleArgs: ['-Ptegg.internet=true'],
      env: { TEGG_VERSION: version, TEGG_ANDROID_SIGNING: signing, TEGG_ANDROID_APP_ID: 'app.tegg.preview', TEGG_GOOGLE_CLIENT_ID: clientId },
    });
  }
  steps.push({ id: 'copy-mac', cmd: 'copy', args: [join(bundle, 'dmg'), join(out, `Tegg-${version}.dmg`), join(out, `Tegg-${version}.zip`)], env: {} });
  if (apk) {
    steps.push({ id: 'copy-apk', cmd: 'copy', args: [join(app, 'src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk'), apkOut], env: {} });
    steps.push({ id: 'apk-check', cmd: 'node', args: [join(repo, 'tools/qa/src/apk-check.ts'), apkOut, '--expect', 'release', '--version', version], env: {} });
  }
  // D-2227: the app is installed into /Applications, the one place the owner opens it from.
  steps.push({ id: 'install-app', cmd: 'ditto', args: [join(bundle, 'macos/Tegg.app'), '/Applications/Tegg.app'], env: {} });
  const outputs = [join(out, `Tegg-${version}.dmg`), join(out, `Tegg-${version}.zip`), ...(apk ? [apkOut] : [])];
  return { steps, outputs };
}
