// The window's size and position, real-app tests (L6 on the built test app, macOS): docs/acceptance/app-shell.md FR-UX-02
// AC-27, AC-29 and the vault part of AC-30 (D-3618). Interface: docs/contracts/ms3-shell.md §12.7 (`window-state.json` in
// the Application Support root). AC-28 and the file itself are L4: app/src-tauri/tests/ac_window_frame.rs. Written from
// the ACs and the contract only (D-61).
//
// The app is started directly (`spawnApp`): no element is looked for, and a test needs the process to end it without a
// quit. The window is moved and read through System Events, no keys are sent (D-799). Always TEGG_TEST=1 with a temporary
// Application Support and a temporary copy of the synthetic `inbox` fixture (D-62). Frames fit a 1440 × 900 display.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUNDLE_ID, inboxCopy, marks, osa, ready, sleep, spawnApp, support, testEnv, tmp, tree, waitExit, waitFor, waitMark } from './helpers/capture.ts';

type Box = { x: number; y: number; width: number; height: number };
type Ctx = { base: string; vault: string; sup: string; file: string; n: number; child?: ChildProcess };

const A: Box = { x: 90, y: 70, width: 1000, height: 700 };
const B: Box = { x: 210, y: 60, width: 1100, height: 720 };
const KEYS = ['x', 'y', 'width', 'height'] as const;

// ------------------------------------------------------------------------------------------------ helpers

function fresh(name: string): Ctx {
  const base = tmp(`okno-${name}`);
  const sup = support(base);
  return { base, vault: inboxCopy(base), sup, file: join(sup, 'window-state.json'), n: 0 };
}
async function launch(c: Ctx, what: string) {
  c.n += 1;
  const log = join(c.base, `perf-${c.n}.jsonl`);
  c.child = spawnApp(testEnv(c.sup, log, { TEGG_VAULT: c.vault, TEGG_ROUTE: 'inbox' }));
  assert.ok(await waitMark(log, 'route-ready:inbox'), `${what}: the app shows the Inbox (marks: ${marks(log).join(', ')})`);
  assert.ok(await waitFor(() => box() !== null, 5000), `${what}: the main window is on the screen`);
}
/** A normal quit (the Quit Apple Event). No SIGTERM here, unlike `quitApp`: it could cut off what the quit stores. */
async function quit(c: Ctx) {
  try {
    execFileSync('osascript', ['-e', `tell application id "${BUNDLE_ID}" to quit`], { stdio: 'ignore', timeout: 10_000 });
  } catch { /* the app may end before it answers; the exit code is checked below */ }
  await waitExit(c.child!);
  assert.notEqual(c.child!.exitCode, null, 'setup: the app ended by the quit, not by a signal');
  c.child = undefined;
}
async function cleanup(c: Ctx) {
  if (c.child && c.child.exitCode === null && c.child.signalCode === null) {
    c.child.kill('SIGKILL');
    await waitExit(c.child);
  }
  rmSync(c.base, { recursive: true, force: true });
}

const PROC = `(first process whose bundle identifier is "${BUNDLE_ID}")`;
const tell = (what: string) => osa(`tell application "System Events" to tell ${PROC} to ${what}`).trim();
/** The window's frame, or null when the app shows no window. */
function box(): Box | null {
  try {
    const [x, y, width, height] = tell('get {position, size} of window 1').split(/,\s*/).map(Number);
    return [x, y, width, height].every(Number.isFinite) ? { x, y, width, height } : null;
  } catch { return null; }
}
const near = (got: Box | null, want: Box, by = 1) => got !== null && KEYS.every((k) => Math.abs(got[k] - want[k]) <= by);
const show = (b: Box | null) => (b ? `${b.width} × ${b.height} at ${b.x}, ${b.y}` : 'no window');
async function expectBox(want: Box, what: string) {
  await waitFor(() => near(box(), want), 3000);
  const got = box();
  assert.ok(near(got, want), `${what}: the window is ${show(got)}, expected ${show(want)} (±1 pt)`);
}
async function setBox(want: Box) {
  tell(`set position of window 1 to {${want.x}, ${want.y}}`);
  tell(`set size of window 1 to {${want.width}, ${want.height}}`);
  assert.ok(await waitFor(() => near(box(), want), 3000), `setup: the window moved to ${show(want)}, it is ${show(box())}`);
}
function stored(c: Ctx): Box | null {
  try { return JSON.parse(readFileSync(c.file, 'utf8')) as Box; } catch { return null; }
}
const fullScreen = () => tell('get value of attribute "AXFullScreen" of window 1');

/** The main display: the whole of it, and without the menu bar and the Dock. Points from its top left. */
function mainDisplay(): { bounds: Box; work: Box } {
  const js = `ObjC.import('AppKit'); const s = $.NSScreen.screens.objectAtIndex(0), f = s.frame, v = s.visibleFrame;
    JSON.stringify({ bounds: { x: 0, y: 0, width: f.size.width, height: f.size.height },
      work: { x: v.origin.x, y: f.size.height - v.origin.y - v.size.height, width: v.size.width, height: v.size.height } });`;
  return JSON.parse(execFileSync('osascript', ['-l', 'JavaScript', '-e', js], { encoding: 'utf8', timeout: 10_000 }));
}
/** 1280 × 800, limited to and centred in the main display's work area (§12.7). */
async function expectDefault(what: string) {
  const { work } = mainDisplay();
  const width = Math.min(1280, work.width), height = Math.min(800, work.height);
  await expectBox({ x: work.x + (work.width - width) / 2, y: work.y + (work.height - height) / 2, width, height }, what);
}

// ------------------------------------------------------------------------------------------------ AC-27

test('fr_ux_02_ac27_window_comes_back_after_a_quit_without_drift', { timeout: 240_000 }, async () => {
  await ready();
  const c = fresh('ac27');
  try {
    await launch(c, 'first launch');
    await setBox(A);
    await quit(c); // right after the move: the quit stores the frame
    await launch(c, 'relaunch');
    await expectBox(A, 'relaunch');
    await quit(c);
    await launch(c, 'second relaunch');
    await expectBox(A, 'second relaunch, the window untouched');

    // Closed (hidden) before the quit.
    await setBox(B);
    tell('perform action "AXPress" of (value of attribute "AXCloseButton" of window 1)');
    assert.ok(await waitFor(() => box() === null, 5000), 'setup: the close button hides the window');
    await quit(c);
    await launch(c, 'relaunch after closing');
    await expectBox(B, 'relaunch after the window was closed');
  } finally { await cleanup(c); }
});

test('fr_ux_02_ac27_window_comes_back_after_the_app_was_killed', { timeout: 180_000 }, async () => {
  await ready();
  const c = fresh('ac27-kill');
  try {
    await launch(c, 'first launch');
    await setBox(A);
    // fixed-wait: the AC's own time, 2 s between the last move and the end without a quit
    await sleep(2000);
    c.child!.kill('SIGKILL');
    await waitExit(c.child!);
    assert.equal(c.child!.signalCode, 'SIGKILL', 'setup: the app was killed');
    await launch(c, 'relaunch');
    await expectBox(A, 'relaunch after a kill');
  } finally { await cleanup(c); }
});

test('fr_ux_02_ac27_no_or_unreadable_frame_opens_1280_by_800_centred', { timeout: 180_000 }, async () => {
  await ready();
  const c = fresh('ac27-default');
  try {
    assert.equal(existsSync(c.file), false, 'setup: no stored frame');
    await launch(c, 'first launch');
    await expectDefault('first launch');
    await setBox(A);
    await quit(c);
    assert.ok(near(stored(c), A), `setup: the quit stored the frame: ${JSON.stringify(stored(c))}`);
    writeFileSync(c.file, '{"x": 90, "y": 70, "wid');
    await launch(c, 'broken file');
    await expectDefault('broken window-state.json');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ AC-29

test('fr_ux_02_ac29_full_screen_is_not_stored', { timeout: 180_000 }, async () => {
  await ready();
  const c = fresh('ac29');
  try {
    await launch(c, 'first launch');
    await setBox(A);
    assert.ok(await waitFor(() => near(stored(c), A), 3000), `the frame is stored while the app runs: ${JSON.stringify(stored(c))}`);
    tell('set frontmost to true');
    tell('set value of attribute "AXFullScreen" of window 1 to true');
    const { bounds } = mainDisplay();
    const filled = () => { const b = box(); return b !== null && b.width === bounds.width && b.height > A.height; };
    assert.ok(await waitFor(() => { try { return fullScreen() === 'true' && filled(); } catch { return false; } }, 10_000), `setup: the window is in full screen (${show(box())})`);
    // fixed-wait: nothing may be stored in full screen; a running app stores a resize within 1 s
    await sleep(2000);
    assert.ok(near(stored(c), A), `in full screen nothing is stored: ${JSON.stringify(stored(c))}`);
    await quit(c);
    assert.ok(near(stored(c), A), `a quit in full screen stores nothing: ${JSON.stringify(stored(c))}`);
    await launch(c, 'relaunch');
    await expectBox(A, 'relaunch after a quit in full screen');
    assert.equal(fullScreen(), 'false', 'the relaunch is not in full screen');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ AC-30

test('fr_ux_02_ac30_moving_the_window_leaves_the_vault_untouched', { timeout: 180_000 }, async () => {
  await ready();
  const c = fresh('ac30');
  try {
    const before = tree(c.vault);
    await launch(c, 'first launch');
    await setBox(A);
    assert.ok(await waitFor(() => near(stored(c), A), 3000), `the frame is stored in Application Support: ${JSON.stringify(stored(c))}`);
    await setBox(B);
    await quit(c);
    assert.ok(near(stored(c), B), `the quit stores the last frame: ${JSON.stringify(stored(c))}`);
    await launch(c, 'relaunch');
    await expectBox(B, 'relaunch');
    await quit(c);
    assert.deepEqual(tree(c.vault), before, 'every file of the vault has the same bytes, mtime and inode, and none was added');
  } finally { await cleanup(c); }
});
