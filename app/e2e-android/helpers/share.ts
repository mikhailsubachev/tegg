// Slice SH, LA helpers (docs/contracts/android-share.md §12): the test sender app `app.tegg.testshare`
// (tools/android/test-share/, built into .verify/android/test-share.apk), the pending shares in the test APK's private
// storage, the log lines of §3.1 and §6, and the sheet over CDP. Test infrastructure only (TS-I1); written from the
// contract only (D-61).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  adb, appops, clearPrivate, eventually, fileState, forceStop, foregroundPackage, install, pidOf, pushVault, quote, REPO, requireDevice, runAs, sh, start, TEST_APK, TEST_ID,
  uiDump, webview, writeShared, writeTestEnv, type WebView,
} from './device.ts';
import { FRAME, logcatSince } from './phone.ts';

export const SENDER = 'app.tegg.testshare';
export const SENDER_APK = resolve(REPO, '.verify/android/test-share.apk');

let installed = false;
/** Every test starts with it: emulator, test APK, sender app. */
export function ready(): void {
  requireDevice();
  if (installed) return;
  install(TEST_APK);
  assert.ok(existsSync(SENDER_APK), `the sender app is built: ${SENDER_APK} (sh tools/android/test-share.sh build)`);
  install(SENDER_APK);
  installed = true;
}

/** A fresh copy of `new-empty` + `share/vault` as `Zahrada` in shared storage. */
export const pushShareVault = () => pushVault(['tests/fixtures/vaults/new-empty', 'tests/fixtures/share/vault'], 'Zahrada');

/** Fresh private storage pointing at `vault`, Tegg not running. */
export function prepare(vault: string | null, env: Record<string, string> = {}): void {
  forceStop(TEST_ID);
  forceStop(SENDER);
  clearPrivate(TEST_ID);
  appops(TEST_ID, 'allow');
  writeTestEnv(TEST_ID, { ...(vault ? { TEGG_VAULT: vault } : {}), TEGG_IPC_LOG: `/data/user/0/${TEST_ID}/files/ipc.jsonl`, ...env });
}
/** Starts Tegg on the prepared vault and waits for the phone frame. */
export async function openTegg(views: WebView[]): Promise<WebView> {
  start(TEST_ID);
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens on the phone layout');
  return v;
}

export const media = (name: string) => readFileSync(resolve(REPO, 'tests/fixtures/media', name));
/** Puts a file into the sender's `files/`. */
export function senderFile(name: string, bytes: Buffer): void {
  const tmp = `/data/local/tmp/tegg-share-${Math.random().toString(36).slice(2, 10)}`;
  const r = adb(['shell', `cat > ${quote(tmp)} && chmod 644 ${quote(tmp)}`], bytes);
  assert.equal(r.status, 0, `write ${tmp}: ${r.stderr}`);
  runAs(SENDER, `mkdir -p files && cp ${quote(tmp)} ${quote(`files/${name}`)}`);
  sh(`rm ${quote(tmp)}`);
}
/** A file of `size` zero bytes after `head` in the sender's `files/` (for the 200 MB rules). */
export function senderBigFile(name: string, head: Buffer, size: number): void {
  senderFile(name, head);
  runAs(SENDER, `truncate -s ${size} ${quote(`files/${name}`)}`);
}

export type Spec = {
  action: string; type: string; text?: string; subject?: string; title?: string; processText?: string; editable?: boolean;
  /** Start a `SEND` or `SEND_MULTIPLE` for a result (`PROCESS_TEXT` always is). */
  forResult?: boolean;
  files?: { file: string; name: string | null }[];
};
export const SEND = 'android.intent.action.SEND';
export const SEND_MULTIPLE = 'android.intent.action.SEND_MULTIPLE';
export const PROCESS_TEXT = 'android.intent.action.PROCESS_TEXT';
export const textSpec = (text: string, extra: Partial<Spec> = {}): Spec => ({ action: SEND, type: 'text/plain', text, ...extra });

/** `am start -n app.tegg.testshare/.Send --es spec <base64>`: the sender comes to the front and sends to Tegg. */
export function send(spec: Spec): void {
  const b64 = Buffer.from(JSON.stringify({ target: TEST_ID, ...spec }), 'utf8').toString('base64');
  sh(`am start -W -n ${SENDER}/.Send -f 0x10008000 --es spec ${b64}`);
}
/** Stops the sender (`am force-stop`), which takes its URI grant with it. */
export const stopSender = () => forceStop(SENDER);

// ------------------------------------------------------------------------------------------------ what LA reads (§12.2)

/** The published entries of the pending-share store (`files/share/`), ascending. */
export function pendingIds(): string[] {
  return runAs(TEST_ID, 'ls files/share 2>/dev/null || true', false).split('\n').map((l) => l.trim()).filter((l) => /^\d{10}$/.test(l)).sort();
}
/** Every file left under `files/share` except the `seq` counter. */
export function shareFiles(): string[] {
  return runAs(TEST_ID, 'cd files/share 2>/dev/null && find . -type f || true', false).split('\n').map((l) => l.trim()).filter((l) => l && l !== './seq');
}
/**
 * A mark for `logcatSince`, to the millisecond. phone.ts's mark is cut to the whole second, so the lines of the step
 * before (a toast a moment earlier) would be counted again.
 */
export const logcatMark = () => sh("date '+%m-%d %H:%M:%S.%3N'").trim();
export const shareLog = (mark: string) => logcatSince(mark, /tegg: share /).map((l) => /tegg: (share [a-z]+)/.exec(l)?.[1] ?? l);

/** The vault's files: NFC relative path → SHA-256. */
export function tree(vault: string): Record<string, string> {
  return Object.fromEntries(Object.entries(fileState(vault)).map(([k, v]) => [k.normalize('NFC'), v.sha256]));
}
/** Paths added, removed or changed. */
export function changed(a: Record<string, string>, b: Record<string, string>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
}
export const readVault = (vault: string, rel: string) => sh(`cat ${quote(`${vault}/${rel}`)}`);

// ------------------------------------------------------------------------------------------------ the sheet (§10)

export const dialogSel = (name = 'Save to Tegg') => `[role="dialog"][aria-label="${name}"]`;
/** The dialog named `name` (by `aria-label` or `aria-labelledby`), as a page expression. */
const find = (name: string) => `[...document.querySelectorAll('[role="dialog"]')].find((d) => ((d.getAttribute('aria-label') ?? document.getElementById(d.getAttribute('aria-labelledby') ?? '')?.innerText ?? '').trim()) === ${JSON.stringify(name)})`;
export const dialogCount = (v: WebView, name = 'Save to Tegg') => v.eval<number>(`(${find(name)}) ? 1 : 0`);
export async function dialogShown(v: WebView, name = 'Save to Tegg', ms = 20_000): Promise<void> {
  assert.equal(await eventually(() => dialogCount(v, name).catch(() => 0), (n) => n === 1, ms, 200), 1, `the dialog "${name}" shows`);
}
export async function dialogGone(v: WebView, name = 'Save to Tegg', ms = 10_000): Promise<void> {
  assert.equal(await eventually(() => dialogCount(v, name).catch(() => 1), (n) => n === 0, ms, 200), 0, `the dialog "${name}" is gone`);
}
export const dialogText = (v: WebView, name = 'Save to Tegg') => v.eval<string>(`((${find(name)})?.innerText ?? '').normalize('NFC')`);
/** Every task's activities (`dumpsys activity activities`): package, activity and the task they are in. */
export function activities(): { pkg: string; name: string; task: string }[] {
  return [...sh('dumpsys activity activities', false).matchAll(/Hist +#\d+: ActivityRecord\{\w+ u\d+ ([\w.]+)\/([\w.$]+) t(\d+)/g)].map((m) => ({ pkg: m[1], name: m[2], task: m[3] }));
}
/** The `img` elements in the sheet (its picture previews); -1 without a sheet. */
export const previewCount = (v: WebView) => v.eval<number>(`((${find('Save to Tegg')})?.querySelectorAll('img').length ?? -1)`);
export type Values = { title: string | null; text: string | null; tags: string[]; files: string[] };
export const values = (v: WebView) => v.eval<Values | null>(`(() => {
  const d = ${find('Save to Tegg')};
  if (!d) return null;
  const field = (n) => { const e = [...d.querySelectorAll('input, textarea, [role="textbox"]')].find((x) => x.getAttribute('aria-label') === n || x.getAttribute('placeholder') === n); return e ? (e.value ?? e.innerText).normalize('NFC') : null; };
  const removes = [...d.querySelectorAll('button[aria-label^="Remove "]')].map((b) => b.getAttribute('aria-label').slice(7).normalize('NFC'));
  return { title: field('Title'), text: field('Text'), tags: removes.filter((n) => n.startsWith('#')).map((n) => n.slice(1)), files: removes.filter((n) => !n.startsWith('#')) };
})()`);
/** Waits for the sheet to hold `title`. */
export async function sheetWith(v: WebView, title: string, ms = 20_000): Promise<Values> {
  await dialogShown(v, 'Save to Tegg', ms);
  const got = await eventually(() => values(v), (x) => x?.title === title.normalize('NFC'), ms, 200);
  assert.equal(got?.title, title.normalize('NFC'), 'the sheet holds the share');
  return got!;
}
/** Clicks the button whose text or label is `text` in the dialog. */
export async function press(v: WebView, text: string, name = 'Save to Tegg'): Promise<void> {
  const ok = await v.eval<boolean>(`(() => { const d = ${find(name)}; const b = d && [...d.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') ?? x.innerText).trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);
  assert.ok(ok, `the button "${text}" of "${name}"`);
}
/** Replaces the value of the field named `field` by typing `text`. */
export async function typeInto(v: WebView, field: 'Title' | 'Text', text: string): Promise<void> {
  const ok = await v.eval<boolean>(`(() => { const d = ${find('Save to Tegg')}; const e = d && [...d.querySelectorAll('input, textarea')].find((x) => x.getAttribute('aria-label') === ${JSON.stringify(field)} || x.getAttribute('placeholder') === ${JSON.stringify(field)}); if (!e) return false; e.focus(); e.select(); return true; })()`);
  assert.ok(ok, `the field ${field}`);
  await v.type(text);
}
/** Waits until the pending share's stored draft holds `text` (the 500 ms draft of §9.3). */
export async function draftStored(id: string, text: string): Promise<void> {
  const got = await eventually(() => runAs(TEST_ID, `cat files/share/${id}/draft.json 2>/dev/null || true`, false), (s) => s.includes(text), 10_000, 200);
  assert.ok(got.includes(text), `draft.json of ${id} holds ${text}: ${got}`);
}
/** Waits for the app's process to be gone. */
export async function processGone(ms = 5000): Promise<void> {
  assert.equal(await eventually(() => pidOf(TEST_ID), (p) => p === null, ms), null, 'Tegg is not running');
}

// ------------------------------------------------------------------------------------------------ vault files

/** Writes a text file into a pushed vault, making its folder first (a pushed fixture may not have it). */
export function seed(path: string, text: string): void {
  sh(`mkdir -p ${quote(path.slice(0, path.lastIndexOf('/')))}`);
  writeShared(path, text);
}

// ------------------------------------------------------------------------------------------------ what a failure prints

const quiet = (cmd: string) => { try { return sh(cmd, false); } catch (e) { return String(e); } };
/** The activity manager's last task and activity events (the history of what moved where). */
export function wmEvents(lines = 60): string {
  return quiet('logcat -b events -d').split('\n').filter((l) => /(wm_(task|create|destroy|finish|focused|moved|new|relaunch|resume|restart|pause|stop))|am_(crash|anr|kill|proc_died)/.test(l)).slice(-lines).join('\n');
}
/** The task stack: what is resumed, what lies under it, and how it got there. */
export function stackState(): string {
  return [
    `resumed: ${foregroundPackage()}`, '--- am stack list', quiet('am stack list'), '--- dumpsys activity activities',
    quiet('dumpsys activity activities | grep -E "ResumedActivity|\\* Task|Hist |mLaunchedFromPackage|resultTo"'), '--- events', wmEvents(),
  ].join('\n');
}
/** The nodes of `uiautomator dump` that have a text, a content description or a resource id. */
export function uiNodes(): string {
  const attr = (n: string, a: string) => new RegExp(` ${a}="([^"]*)"`).exec(n)?.[1] ?? '';
  return [...uiDump().matchAll(/<node [^>]*>/g)].map(([n]) => [attr(n, 'text'), attr(n, 'content-desc'), attr(n, 'resource-id'), attr(n, 'class'), attr(n, 'bounds')])
    .filter(([t, d, id]) => t || d || id).map(([t, d, id, c, b]) => `text="${t}" desc="${d}" id=${id} ${c} ${b}`).slice(0, 120).join('\n');
}
/** Why a share didn't reach the sheet: process, copies, disk, the page's dialogs and the log since `mark`. */
export async function shareState(mark: string, v: WebView | null): Promise<string> {
  let dialogs = 'no WebView';
  if (v) {
    try { dialogs = await v.eval<string>(`JSON.stringify([...document.querySelectorAll('[role="dialog"]')].map((d) => d.innerText.slice(0, 500)))`); }
    catch (e) { dialogs = `the WebView doesn't answer: ${String(e)}`; }
  }
  return [
    `tegg pid: ${pidOf(TEST_ID)}, resumed: ${foregroundPackage()}`, '--- files/share', runAs(TEST_ID, 'ls -lR files/share 2>&1', false),
    '--- df', quiet('df -h /data'), '--- dialogs', dialogs,
    '--- logcat', logcatSince(mark, /tegg|AndroidRuntime|FATAL|OutOfMemory|lmkd|lowmemorykiller|ANR in|ENOSPC|chromium|Console|SIGABRT|SIGSEGV/i).slice(-80).join('\n'),
    '--- meminfo', quiet(`dumpsys meminfo ${TEST_ID}`), '--- events', wmEvents(30),
  ].join('\n');
}
/** Runs `step`; when it fails, prints what `capture` reads from the device and fails as before. */
export async function withDiagnostics<T>(step: () => Promise<T>, capture: () => string | Promise<string>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    try { console.error(`--- diagnostics\n${await capture()}`); } catch (d) { console.error(`diagnostics failed: ${String(d)}`); }
    throw e;
  }
}
