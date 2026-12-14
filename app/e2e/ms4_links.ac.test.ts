// MS4 slice 4A real-app tests (L6, Appium mac2 on the built test app): docs/acceptance/backlinks.md FR-SYN-06 AC-9
// (a keyboard tour writes nothing, then one Create adds exactly one file), FR-LNK-04 AC-5 once (bytes, mtime and inode of
// the other files) and AC-12 once (opening and closing offers writes nothing), FR-LNK-01 AC-10 once (an own link shows
// in the target's panel). Interface: docs/contracts/ms3-shell.md §1, §6, §13.4 and docs/contracts/ms4-links.md §4, §5
// (TEGG_TEST, TEGG_APP_SUPPORT, TEGG_VAULT, TEGG_ROUTE, TEGG_PERF_LOG; marks `route-ready:<route>`, `note-ready`;
// `ui-state.json` in Application Support). Written from the ACs and contracts only (D-61). Always TEGG_TEST=1 with a
// temporary Application Support and a temporary copy of the synthetic fixture (D-62). The helpers are copied from
// ms3_types_followup.ac.test.ts (existing AC test files are not changed, TS-I3).
//
// Prerequisites as in ms3_shell.ac.test.ts: `npm run app:build`, `npm run e2e:setup`, Accessibility permission.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { osa as guardedOsa } from './helpers/osa.ts';

const REPO = resolve(import.meta.dirname, '../..');
const APP = resolve(import.meta.dirname, '../src-tauri/target/release/bundle/macos/Tegg.app');
const EXE = join(APP, 'Contents/MacOS/tegg');
const BUNDLE_ID = 'app.tegg.desktop';
const PORT = Number(process.env.APPIUM_PORT ?? 4726);
const APPIUM_HOME = process.env.APPIUM_HOME ?? resolve(import.meta.dirname, '.appium');
const FX = join(REPO, 'tests/fixtures/vaults');
const MARK_TIMEOUT = 20_000;

// ---------------------------------------------------------------- setup helpers (no AC assertions)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tmp = (name: string) => mkdtempSync(join(tmpdir(), `tegg-ms4-4a-${name}-`));

/** A temp copy of tests/fixtures/vaults/backlinks (without its README.md) plus new-empty/.tegg. */
function linksCopy(base: string): string {
  const v = join(base, 'Odkazy');
  cpSync(join(FX, 'backlinks'), v, { recursive: true, filter: (src) => relative(join(FX, 'backlinks'), src) !== 'README.md' });
  cpSync(join(FX, 'new-empty/.tegg'), join(v, '.tegg'), { recursive: true });
  return v;
}
/** Application Support with the Context panel open on Backlinks (ui-state.json, ms3-shell §2). */
function support(base: string, ui: Record<string, unknown> = {}): string {
  const s = join(base, 'support');
  mkdirSync(s, { recursive: true });
  writeFileSync(join(s, 'ui-state.json'), JSON.stringify({ version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: true, tab: 'backlinks' }, ...ui }));
  return s;
}

type Entry = { sha: string; mtimeMs: number; ino: number } | 'dir';
function tree(root: string): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      const st = lstatSync(p);
      const rel = relative(root, p).normalize('NFC');
      if (st.isDirectory()) { out[`${rel}/`] = 'dir'; walk(p); }
      else out[rel] = { sha: createHash('sha256').update(readFileSync(p)).digest('hex'), mtimeMs: st.mtimeMs, ino: st.ino };
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}
const changedPaths = (a: Record<string, Entry>, b: Record<string, Entry>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();

function marks(file: string): string[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { mark: string }).mark);
}
async function waitMark(file: string, mark: string, ms = MARK_TIMEOUT): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (marks(file).includes(mark)) return true;
    await sleep(50);
  }
  return false;
}

type Env = Record<string, string>;
function testEnv(appSupport: string, perfLog: string, extra: Env = {}): Env {
  // D-835: the tidy job (D-805) is off in real-app tests; this fixture keeps objects outside their type's folder.
  return { TEGG_TEST: '1', TEGG_APP_SUPPORT: appSupport, TEGG_PERF_LOG: perfLog, TEGG_TEST_TIDY: '0', ...extra };
}
function spawnApp(env: Env): ChildProcess {
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) if (k.startsWith('TEGG_')) delete clean[k];
  return spawn(EXE, [], { env: { ...clean, ...env }, stdio: 'ignore' });
}
function quitApp(child?: ChildProcess) {
  try { execFileSync('osascript', ['-e', `tell application id "${BUNDLE_ID}" to quit`], { stdio: 'ignore', timeout: 5000 }); } catch { /* not running */ }
  if (child && child.exitCode === null) child.kill('SIGTERM');
}
async function waitExit(child: ChildProcess, ms = 10_000) {
  const end = Date.now() + ms;
  while (child.exitCode === null && child.signalCode === null && Date.now() < end) await sleep(50);
}

const KEY: Record<string, number> = { a: 0, f: 3, v: 9, k: 40, o: 31, n: 45, backslash: 42, lbracket: 33, enter: 36, escape: 53, tab: 48, space: 49, down: 125, end: 119 };
const osa = guardedOsa; // D-758: ⌘Q/⌘W only while Tegg is frontmost
function press(key: keyof typeof KEY | string, mods: ('command' | 'shift' | 'control' | 'option')[] = []) {
  osa(`tell application "System Events" to key code ${KEY[key]}${mods.length ? ` using {${mods.map((m) => `${m} down`).join(', ')}}` : ''}`);
}
function paste(text: string) {
  execFileSync('pbcopy', { input: text, env: { ...process.env, LANG: 'en_US.UTF-8' } });
  press('v', ['command']);
}

// ---------------------------------------------------------------- Appium
let appium: ChildProcess | undefined;
async function appiumUp() {
  if (appium) return;
  appium = spawn('npx', ['appium', '--port', String(PORT), '--log-level', 'error'], { cwd: import.meta.dirname, env: { ...process.env, APPIUM_HOME }, stdio: 'ignore', detached: true });
  appium.unref();
  const end = Date.now() + 30_000;
  while (Date.now() < end) {
    if (await fetch(`http://127.0.0.1:${PORT}/status`).then((r) => r.ok, () => false)) return;
    await sleep(200);
  }
  assert.fail(`Appium did not start on port ${PORT} (run npm run e2e:setup)`);
}
function appiumDown() {
  if (appium?.pid) {
    try { process.kill(-appium.pid, 'SIGTERM'); } catch { /* already gone */ }
  }
  appium = undefined;
}
after(appiumDown);
process.on('exit', appiumDown);

type Driver = Awaited<ReturnType<typeof import('webdriverio').remote>>;
async function session(env: Env): Promise<Driver> {
  await appiumUp();
  const { remote } = await import('webdriverio');
  return remote({
    hostname: '127.0.0.1', port: PORT, logLevel: 'error',
    capabilities: {
      platformName: 'mac', 'appium:automationName': 'Mac2', 'appium:bundleId': BUNDLE_ID, 'appium:appPath': APP,
      'appium:environment': env, 'appium:newCommandTimeout': 300,
    } as any,
  });
}
async function end(d: Driver | undefined) {
  await d?.execute('macos: terminateApp', { bundleId: BUNDLE_ID }).catch(() => {});
  await d?.deleteSession().catch(() => {});
}
async function firstShown(d: Driver, label: string): Promise<any | null> {
  const l = label.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const q = `(label == "${l}" OR title == "${l}" OR value == "${l}")`;
  for (const sel of [`-ios predicate string:elementType IN {9, 10, 12, 17, 41, 42, 80} AND ${q}`, `-ios predicate string:${q}`]) {
    for (const e of await d.$$(sel).catch(() => [] as any[])) {
      if (await e.isDisplayed().catch(() => false)) return e;
    }
  }
  return null;
}
async function shown(d: Driver, label: string, ms = 3000): Promise<boolean> {
  const endAt = Date.now() + ms;
  while (Date.now() < endAt) {
    if (await firstShown(d, label)) return true;
    await sleep(100);
  }
  return false;
}

// ---------------------------------------------------------------- preflight (fails fast on an assertion)
let pre: Promise<string | null> | undefined;
function preflight(): Promise<string | null> {
  pre ??= (async () => {
    if (!existsSync(EXE)) return `app not built: ${EXE} (cd app && npm run app:build)`;
    const base = tmp('preflight');
    const log = join(base, 'perf.jsonl');
    const mark = 'route-ready:note/Pages/Cíl.md';
    const child = spawnApp(testEnv(support(base), log, { TEGG_VAULT: linksCopy(base), TEGG_ROUTE: 'note/Pages/Cíl.md', TEGG_EXIT_AFTER: mark }));
    const ok = await waitMark(log, mark);
    quitApp(child);
    await waitExit(child);
    rmSync(base, { recursive: true, force: true });
    return ok ? null : 'the app does not open note/Pages/Cíl.md (route-ready mark missing)';
  })();
  return pre;
}
async function ready() {
  const why = await preflight();
  assert.equal(why, null, why ?? '');
}

async function paletteRun(d: Driver, command: string) {
  press('k', ['command']);
  assert.ok(await shown(d, 'Command palette'), `palette for ${command}`);
  paste(command);
  await sleep(300);
  press('enter');
  await sleep(500);
}
async function openByTitle(d: Driver, title: string) {
  press('f', ['command', 'shift']); // D-760: ⇧⌘F and the Search page's Go to list replace ⌘O
  assert.ok(await shown(d, 'Search query'), `switcher for ${title}`);
  paste(title);
  await sleep(300);
  press('enter');
  await sleep(600);
}
async function waitFile(path: string, ok: (t: string | null) => boolean, ms: number): Promise<string | null> {
  const endAt = Date.now() + ms;
  let t: string | null = null;
  while (Date.now() < endAt) {
    t = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (ok(t)) return t;
    await sleep(50);
  }
  return t;
}

const TITLES = [
  'Cíl', 'Odkazy v textu', 'Rozbité odkazy', 'Markdown odkaz', 'Neplatná hlavička', 'Rychlá poznámka', '2026-10-07', '2026-10-08 Porada',
  'Starší porada', 'Porada s chybou', 'Bez typu s vlastností', 'Jana Nováková', 'Osamělá', 'Dvojník', 'Rychlý dvojník', 'Z rychlých', 'Ze stránek', 'Z kořene',
  'Senior Product Manager', 'SPM Alfa', 'SPM velkými', 'Odkaz na SPM', 'Čtení', 'Čtení podruhé', 'Cteni', 'Plán', 'Další rozbitý',
];
// `![[Chybí]]` is an R5 embed placeholder, not a chip (AP point in the red-commit report).
// D-615, D-628 (6A): `[[Smazaná]]` resolves to the trash, so it is a trashed chip, not a broken one.
const BROKEN = ['Neexistuje', 'neexistuje', 'Neexistuje › Kapitola', 'jiný popis', 'Q3: plán?', 'Projekty/Alfa', 'Osoby/Eva Malá', 'Šablona'];

// ---------------------------------------------------------------- tests

test('fr_syn_06_ac9_keyboard_tour_writes_nothing_then_one_create', { timeout: 900_000 }, async () => {
  await ready();
  const base = tmp('syn06ac9');
  const vault = linksCopy(base);
  const log = join(base, 'perf.jsonl');
  const before = tree(vault);
  let d: Driver | undefined;
  let afterTour: Record<string, Entry> = {};
  try {
    // D-943 (previews.md "AC-test changes"): the tour runs with Object preview Off (ui-state.json before launch); a
    // click-mode leg follows the panel's chips with ⌘↩ (a click and ⏎ preview there).
    d = await session(testEnv(support(base, { preview: { mode: 'off' } }), log, { TEGG_VAULT: vault, TEGG_ROUTE: 'note/Pages/Cíl.md' }));
    assert.ok(await waitMark(log, 'route-ready:note/Pages/Cíl.md'), 'Cíl shown');
    assert.ok(await shown(d, '9 objects link here', 5000), "Cíl's Backlinks panel (FR-LNK-01 AC-1)");
    // Every fixture note opened with the panel open; every Show <n> more on Cíl.
    for (const t of TITLES) await openByTitle(d, t);
    await openByTitle(d, 'Cíl');
    for (let i = 0; i < 2; i++) {
      const more = await firstShown(d, 'Show 2 more');
      if (more) await more.click();
    }
    // Every group collapsed and expanded with the keyboard (⏎ on its header). The headers are buttons; the sidebar's
    // type rows (`Daily Notes, 1`) carry the same labels.
    for (const g of ['Pages, 4', 'Quick Notes, 1', 'Daily Notes, 1', 'Schůzky, 2', 'neznámý, 1']) {
      let h: any = null;
      for (const e of await d.$$(`-ios predicate string:elementType == 9 AND (label == "${g}" OR title == "${g}")`).catch(() => [] as any[])) {
        if (await e.isDisplayed().catch(() => false)) { h = e; break; }
      }
      assert.ok(h, `group header ${g}`);
      await h.click();
      await h.click();
    }
    // Every excerpt of Cíl's panel followed and Back.
    for (const title of ['Odkazy v textu', 'Rozbité odkazy', 'Markdown odkaz', 'Neplatná hlavička', 'Rychlá poznámka']) {
      const e = await firstShown(d, title);
      if (e) { await e.click(); await sleep(500); press('lbracket', ['command']); await sleep(500); }
    }
    await paletteRun(d, 'Go to Broken links');
    assert.ok(await shown(d, 'Broken links', 5000), 'Broken links page');
    await paletteRun(d, 'Go to Duplicate titles');
    assert.ok(await shown(d, 'Duplicate titles', 5000), 'Duplicate titles page');
    for (const q of ['senior', 'čtení']) {
      press('f', ['command', 'shift']); // D-760: ⇧⌘F and the Search page's Go to list replace ⌘O
      paste(q);
      await sleep(500);
      press('escape');
    }
    // Click mode (D-943): every chip of Cíl's panel previewed by a click, closed with Esc, followed with ⌘↩, and Back.
    await paletteRun(d, 'Object preview: Click to preview');
    await openByTitle(d, 'Cíl');
    for (const title of ['Odkazy v textu', 'Rozbité odkazy', 'Markdown odkaz', 'Neplatná hlavička', 'Rychlá poznámka']) {
      const e = await firstShown(d, title);
      if (!e) continue;
      await e.click();
      await sleep(400);
      press('escape');
      await sleep(200);
      press('enter', ['command']);
      await sleep(500);
      press('lbracket', ['command']);
      await sleep(500);
    }
    // Every broken chip's offer opened and cancelled (FR-LNK-04 AC-12).
    await openByTitle(d, 'Rozbité odkazy');
    for (const label of BROKEN) {
      // A subpath chip may read `Neexistuje › Kapitola` (D-156) or `Neexistuje#Kapitola` in the editor.
      const c = (await firstShown(d, label)) ?? (label.includes(' › ') ? await firstShown(d, label.replace(' › ', '#')) : null);
      assert.ok(c, `broken chip ${label}`);
      await c.click();
      assert.ok(await shown(d, 'Create note', 2000), `offer for ${label}`);
      press('escape');
      await sleep(200);
    }
    afterTour = tree(vault);
    assert.deepEqual(changedPaths(before, afterTour), [], 'the tour leaves every file’s bytes, mtime and inode unchanged and creates nothing');
    // One Create "Neexistuje" (FR-LNK-04 AC-5 once).
    const c = await firstShown(d, 'Neexistuje');
    assert.ok(c, 'chip Neexistuje');
    await c.click();
    const create = await firstShown(d, 'Create "Neexistuje"');
    assert.ok(create, 'button Create "Neexistuje"');
    await create.click();
    const t = await waitFile(join(vault, 'Quick Notes/Neexistuje.md'), (x) => x !== null, 3000);
    assert.ok(t && /^title: Neexistuje {2}$/m.test(t) && /^type: quick-note {2}$/m.test(t), 'Quick Notes/Neexistuje.md written');
  } finally {
    await end(d);
  }
  assert.deepEqual(changedPaths(afterTour, tree(vault)), ['Quick Notes/Neexistuje.md'], 'exactly one file added; Rozbité odkazy and Další rozbitý keep bytes, mtime and inode');
  rmSync(base, { recursive: true, force: true });
});

test('fr_lnk_01_ac10_an_own_link_shows_in_the_targets_panel', { timeout: 300_000 }, async () => {
  await ready();
  const base = tmp('lnk01ac10');
  const vault = linksCopy(base);
  const log = join(base, 'perf.jsonl');
  let d: Driver | undefined;
  try {
    d = await session(testEnv(support(base), log, { TEGG_VAULT: vault, TEGG_ROUTE: 'note/Pages/Osamělá.md' }));
    assert.ok(await waitMark(log, 'route-ready:note/Pages/Osamělá.md'), 'Osamělá shown');
    assert.ok(await shown(d, 'No backlinks yet', 5000), "Osamělá's empty panel (FR-LNK-01 AC-13)");
    press('end', ['command']);
    paste(' [[Cíl');
    assert.ok(await shown(d, 'Link suggestions', 3000), 'Link suggestions');
    press('enter');
    const t = await waitFile(join(vault, 'Pages/Osamělá.md'), (x) => (x ?? '').includes('[Cíl](./Cíl.md)'), 5000);
    assert.ok((t ?? '').includes('[Cíl](./Cíl.md)'), 'saved with the link');
    await openByTitle(d, 'Cíl');
    assert.ok(await shown(d, '10 objects link here', 1000), "Osamělá in Cíl's panel within 1 s");
    assert.ok(await firstShown(d, 'Osamělá'), 'entry Osamělá');
  } finally {
    await end(d);
  }
  rmSync(base, { recursive: true, force: true });
});

// ---------------------------------------------------------------- FR-LNK-04 AC-5 and AC-12 on their own (L6 once)
// Added with `AC-Test-Change: dedicated L6 tests for FR-LNK-04 AC-5 and AC-12; approved-by: owner`; the tests above
// are unchanged. Atomicity is observed from another process (e2e/helpers/external.ts `poll`, ms3-shell §13.6): a
// reader never sees a partial `Quick Notes/Neexistuje.md`.
const EXTERNAL = resolve(import.meta.dirname, 'helpers/external.ts');
const countMark = (file: string, mark: string) => marks(file).filter((m) => m === mark).length;
async function waitMarkCount(file: string, mark: string, n: number, ms = MARK_TIMEOUT): Promise<boolean> {
  const endAt = Date.now() + ms;
  while (Date.now() < endAt) {
    if (countMark(file, mark) >= n) return true;
    await sleep(50);
  }
  return false;
}
async function gone(d: Driver, label: string, ms = 2000): Promise<boolean> {
  const endAt = Date.now() + ms;
  while (Date.now() < endAt) {
    if (!(await firstShown(d, label))) return true;
    await sleep(100);
  }
  return false;
}
type Read = { t: number; sha?: string; text?: string; error?: string };
function readsOf(file: string): Read[] {
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Read) : [];
}

test('fr_lnk_04_ac5_create_writes_one_file_atomically_on_the_real_core', { timeout: 300_000 }, async () => {
  await ready();
  const base = tmp('lnk04ac5');
  const vault = linksCopy(base);
  const log = join(base, 'perf.jsonl');
  const reads = join(base, 'reads.jsonl');
  const target = join(vault, 'Quick Notes/Neexistuje.md');
  const source = 'note/Pages/Rozbité odkazy.md';
  const before = tree(vault);
  let d: Driver | undefined;
  let poller: ChildProcess | undefined;
  try {
    d = await session(testEnv(support(base), log, { TEGG_VAULT: vault, TEGG_ROUTE: source }));
    assert.ok(await waitMark(log, `route-ready:${source}`), 'Rozbité odkazy shown');
    const chip = await firstShown(d, 'Neexistuje');
    assert.ok(chip, 'broken chip Neexistuje');
    await chip.click();
    assert.ok(await shown(d, 'Create note', 2000), 'the offer Create note (AC-4)');
    assert.ok(await shown(d, 'No note named "Neexistuje"', 1000), 'offer text');
    assert.equal(existsSync(target), false, 'nothing written while the offer is open');
    poller = spawn(process.execPath, [EXTERNAL, 'poll', target, '2', '6000', reads], { stdio: 'ignore' });
    await sleep(200);
    const create = await firstShown(d, 'Create "Neexistuje"');
    assert.ok(create, 'button Create "Neexistuje"');
    await create.click();
    const t = await waitFile(target, (x) => x !== null, 3000);
    assert.ok(t !== null, 'Quick Notes/Neexistuje.md written');
    assert.match(t!, /^---\nid: [0-9A-HJKMNP-TV-Z]{26} {2}\n/, 'starts with frontmatter and a new id');
    assert.match(t!, /^type: quick-note {2}$/m, 'the default type Quick Note');
    assert.match(t!, /^title: Neexistuje {2}$/m, 'title from the link');
    assert.ok(await waitMark(log, 'route-ready:note/Quick Notes/Neexistuje.md', 5000), 'the route becomes the new note');
    await new Promise((r) => poller!.on('exit', r));
    poller = undefined;
    const seen = readsOf(reads);
    const final = readFileSync(target, 'utf8');
    const bad = seen.filter((r) => (r.error !== undefined ? !r.error.includes('ENOENT') : r.text !== final));
    assert.ok(seen.some((r) => r.text === final), 'the reader saw the created file');
    assert.deepEqual(bad, [], 'a reader in another process sees either no file or the complete file (temp + rename, FR-SYN-02)');
    press('lbracket', ['command']);
    // route-ready is written once per route per process (ms3-shell §1), so Back is checked by a chip only Rozbité odkazy has.
    assert.ok(await shown(d, 'Q3: plán?', 5000), 'Back returns to Rozbité odkazy');
    await sleep(1500);
  } finally {
    poller?.kill('SIGTERM');
    await end(d);
  }
  assert.deepEqual(changedPaths(before, tree(vault)), ['Quick Notes/Neexistuje.md'],
    'exactly one file added and no temp file left; Rozbité odkazy, Další rozbitý and every other file keep bytes, mtime and inode');
  rmSync(base, { recursive: true, force: true });
});

test('fr_lnk_04_ac12_opening_and_closing_offers_writes_nothing', { timeout: 600_000 }, async () => {
  await ready();
  const base = tmp('lnk04ac12');
  const vault = linksCopy(base);
  const log = join(base, 'perf.jsonl');
  const source = 'note/Pages/Rozbité odkazy.md';
  const before = tree(vault);
  // Every broken chip of Rozbité odkazy, the R5 embed placeholder's `Chybí` chip included (D-310).
  const chips = [...BROKEN, 'Chybí'];
  let d: Driver | undefined;
  try {
    d = await session(testEnv(support(base), log, { TEGG_VAULT: vault, TEGG_ROUTE: source }));
    assert.ok(await waitMark(log, `route-ready:${source}`), 'Rozbité odkazy shown in the editor');
    for (const [i, label] of chips.entries()) {
      const c = (await firstShown(d, label)) ?? (label.includes(' › ') ? await firstShown(d, label.replace(' › ', '#')) : null);
      assert.ok(c, `broken chip ${label}`);
      await c.click();
      assert.ok(await shown(d, 'Create note', 2000), `offer for ${label}`);
      if (i % 2 === 0) press('escape');
      else {
        const cancel = await firstShown(d, 'Cancel');
        assert.ok(cancel, `Cancel in the offer for ${label}`);
        await cancel.click();
      }
      assert.ok(await gone(d, 'Create note', 2000), `the offer for ${label} closes (${i % 2 === 0 ? 'Esc' : 'Cancel'})`);
    }
    // Longer than an autosave delay, so a write caused by the offers would have happened.
    await sleep(3000);
  } finally {
    await end(d);
  }
  assert.deepEqual(changedPaths(before, tree(vault)), [], 'every vault file keeps bytes, mtime and inode; nothing created');
  rmSync(base, { recursive: true, force: true });
});
