// Android v0.14.0 feedback, LA (the test APK on the arm64 emulator `tegg-and-35`; adb + CDP): the device parts of
// docs/acceptance/android-menu.md: FR-NAV-03 AC-22 (the Menu page is the root), AC-23 (Back retraces the tabs: the first
// and the last-but-two step with KEYCODE_BACK), FR-NAV-04 AC-17 (the Inbox count once), FR-HOM-04 AC-2 (the landing).
// Contract docs/contracts/android-menu.md §1…§5, §8. The L5p parts are in app/webkit/phone_menu.ac.test.ts.
// Each test pushes a fresh fixture copy to shared storage (D-62) and starts with `ready()` (requireDevice): without an
// emulator it fails, never skips.
// Red-test reading (reported): "the first and the last-but-two step" of AC-23 is read on its first bullet's trail
// (Links → Graph → Links, four Backs): Back 1 (Graph) and Back 2 (Links) go through KEYCODE_BACK; Back 3 and 4, through
// the edge gesture, finish the sequence.
// Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adb, appops, back, clearPrivate, eventually, fileState, forceStop, foregroundPackage, install, pidOf, pushVault, quote, requireDevice, resume, sh, sleep,
  start, TEST_APK, TEST_ID, webview, writeShared, writeTestEnv, type WebView,
} from './helpers/device.ts';
import { caretIn, edgeBack, FRAME, imeShown, ipcLog, ipcLogPath, ipcWrites, launchPhone, MENU, menuGo, menuShown, openMenu, pushPhone, title, titleIs } from './helpers/phone.ts';
import { clickTab, needTabs, openResult, panelScroll, pushLinks, routeIs, scrollPanel, selectedIs, shownH1Is } from './helpers/tabs.ts';

const views: WebView[] = [];
let installed = false;
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
after(() => {
  for (const v of views) v.close();
  adb(['shell', 'rm -rf /storage/emulated/0/Documents/tegg-la-*']);
});
const MAPA = 'Pages/Mapa výletu.md';
const changed = (a: Record<string, unknown>, b: Record<string, unknown>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
/** A start of the installed app that keeps its private storage (the last note, the vault). */
async function restart(how: string): Promise<{ pid: number; v: WebView }> {
  forceStop(TEST_ID);
  const pid = start(TEST_ID);
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), `${how}: the vault opens on the phone layout`);
  return { pid, v };
}
async function inBackground(pid: number, how: string) {
  assert.notEqual(await eventually(() => foregroundPackage(), (p) => p !== TEST_ID, 4000, 200), TEST_ID, `${how}: the app moves to the background`);
  assert.equal(pidOf(TEST_ID), pid, `${how}: the same process`);
}

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-22

test('fr_nav_03_ac22_menu_is_the_root', async () => {
  ready();
  const vault = pushPhone();
  const before = fileState(vault);
  for (const how of ['KEYCODE_BACK', 'the edge gesture'] as const) {
    const press = how === 'KEYCODE_BACK' ? back : edgeBack;
    // Mapa výletu becomes the last note, then a cold start
    const first = await launchPhone(vault, {}, views);
    await openMenu(first.v);
    await first.v.click(`${MENU} .sidebar-pinned [data-pinned-row="0"]`);
    assert.equal(await titleIs(first.v, 'Mapa výletu'), 'Mapa výletu', `${how}: setup, the pin opens Mapa výletu`);
    await sleep(1000);
    const { pid, v } = await restart(how);
    assert.equal(await titleIs(v, 'Mapa výletu', 20_000), 'Mapa výletu', `${how}: the cold start shows Mapa výletu`);
    assert.ok(await v.waitFor('header[role="banner"] button[data-command="nav.back"]', 3000), `${how}: with Back in the app bar`);
    press();
    assert.ok(await menuShown(v), `${how}: one Back shows the Menu page`);
    assert.equal(foregroundPackage(), TEST_ID, `${how}: in the app`);
    press();
    await inBackground(pid, `${how}, from the Menu page`);
    resume(TEST_ID);
    assert.ok(await menuShown(v), `${how}: returning shows the Menu page`);
    // menu → Books → Mapa bez severu → Back → Back
    const openBook = async () => {
      await menuGo(v, 'goto.type:book');
      assert.equal(await titleIs(v, 'Books'), 'Books', `${how}: Books`);
      assert.ok(await v.waitFor('main [data-query-result="Books/Mapa bez severu.md"]', 10_000), `${how}: the row Mapa bez severu`);
      await v.click('main [data-query-result="Books/Mapa bez severu.md"]');
      assert.equal(await titleIs(v, 'Mapa bez severu'), 'Mapa bez severu', `${how}: the row opens the book`);
    };
    await openBook();
    press();
    assert.equal(await titleIs(v, 'Books'), 'Books', `${how}: Back from the book shows Books`);
    press();
    assert.ok(await menuShown(v), `${how}: then the Menu page`);
    // Books → Mapa bez severu → Menu → Back leaves the app
    await openBook();
    await openMenu(v);
    press();
    await inBackground(pid, `${how}, after a tap on Menu`);
    resume(TEST_ID);
    assert.ok(await menuShown(v), `${how}: returning shows the Menu page again`);
    // a tap on Menu while it shows: to the top, nothing added
    await v.eval(`(() => { const m = document.querySelector('${MENU}').closest('main'); m.scrollTop = 40; return true; })()`);
    await v.click(`${FRAME} [data-command="phone.menu"]`);
    assert.equal(await eventually(() => v.eval<number>(`document.querySelector('${MENU}').closest('main').scrollTop`), (y) => y === 0, 2000), 0, `${how}: Menu again scrolls to the top`);
    press();
    await inBackground(pid, `${how}, after Menu twice`);
  }
  assert.deepEqual(ipcWrites(), [], 'no write command');
  assert.deepEqual(changed(before, fileState(vault)), [], 'the vault is untouched');

  // text typed right before Back is saved once (T1)
  const { v } = await launchPhone(vault, { TEGG_ROUTE: 'note/Books/Mapa bez severu.md' }, views);
  assert.equal(await titleIs(v, 'Mapa bez severu', 20_000), 'Mapa bez severu', 'the book');
  await caretIn(v, 'krásně napsaná.', 'end');
  const from = ipcLog().length;
  await v.type(' Žluťoučký kůň.');
  for (let i = 0; i < 2 && !(await menuShown(v, 1500)); i++) { // the keyboard, when shown, goes first
    if (i > 0) assert.equal(imeShown(), false, 'the first Back only hid the keyboard');
    back();
  }
  assert.ok(await menuShown(v), 'Back after typing shows the Menu page');
  await sleep(2000);
  assert.equal(ipcLog().slice(from).filter((x) => x.cmd === 'note_write').length, 1, 'the text is saved by exactly one note_write');
  assert.equal(sh(`cat ${quote(`${vault}/Books/Mapa bez severu.md`)}`).split('Žluťoučký kůň.').length - 1, 1, 'the file holds it once');
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-23

test('fr_nav_03_ac23_back_retraces_tabs', async () => {
  ready();
  const vault = pushLinks();
  const before = fileState(vault);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: 'search' }, views);
  await openResult(v, 'Cíl');
  await needTabs(v, 'Cíl');
  await eventually(() => imeShown(), (s) => !s, 3000);
  await clickTab(v, 'links');
  await sleep(500);
  const pos = await scrollPanel(v, 'links', 80);
  await clickTab(v, 'graph');
  await clickTab(v, 'links');
  back();
  assert.ok(await selectedIs(v, 'graph'), 'Back 1 (KEYCODE_BACK): Graph');
  assert.ok(await shownH1Is(v, 'Cíl'), 'Back 1: still on Cíl');
  back();
  assert.ok(await selectedIs(v, 'links'), 'Back 2 (KEYCODE_BACK): Links');
  const got = await eventually(() => panelScroll(v, 'links'), (y) => Math.abs(y - pos) <= 1, 1000);
  assert.ok(Math.abs(got - pos) <= 1, `Back 2: with its scroll position (${pos}, got ${got})`);
  edgeBack();
  assert.ok(await selectedIs(v, 'note'), 'Back 3 (the edge gesture): Note');
  assert.ok(await shownH1Is(v, 'Cíl'), 'Back 3: still on Cíl');
  edgeBack();
  assert.ok(await routeIs(v, 'search'), 'Back 4 (the edge gesture): search');
  assert.equal(foregroundPackage(), TEST_ID, 'the app stays in front');
  assert.deepEqual(ipcWrites(), [], 'no write command');
  assert.deepEqual(fileState(vault), before, 'the vault is untouched');
});

// ------------------------------------------------------------------------------------------------ FR-NAV-04 AC-17

test('fr_nav_04_ac17_menu_counts_follow_files', async () => {
  ready();
  const vault = pushVault(['tests/fixtures/vaults/inbox', 'tests/fixtures/vaults/new-empty/.tegg'], 'Doručené');
  sh(`rm -f ${quote(`${vault}/README.md`)}`, false);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: 'menu' }, views);
  assert.ok(await menuShown(v, 20_000), 'the start route: the Menu page');
  const count = () => v.eval<string>(`(document.querySelector('${MENU} [data-command="goto.inbox"]')?.innerText ?? '').replace(/\\D/g, '')`);
  assert.equal(await eventually(count, (c) => c === '13', 30_000, 250), '13', 'Inbox 13');
  // a sync app's write: a temporary file beside it, then a rename
  const q1 = `${vault}/Quick Notes/Koupit mléko.md`;
  const tmp = `${vault}/Quick Notes/.sync-q1.tmp`;
  writeShared(tmp, sh(`cat ${quote(q1)}`).replace('review: unreviewed', 'review: reviewed'));
  sh(`mv ${quote(tmp)} ${quote(q1)}`);
  assert.equal(await eventually(count, (c) => c === '12', 2000, 100), '12', 'an external review shows 12 within 2 s, while the page shows');
  assert.ok(await menuShown(v, 200), 'the Menu page still shows');
  assert.deepEqual(ipcWrites(), [], 'no write command');
});

// ------------------------------------------------------------------------------------------------ FR-HOM-04 AC-2

test('fr_hom_04_ac2_landing_or_menu', async () => {
  ready();
  const vault = pushPhone();
  const before = fileState(vault);
  forceStop(TEST_ID);
  clearPrivate(TEST_ID);
  appops(TEST_ID, 'allow');
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath() });
  let v = (await restart('the first start')).v;
  assert.ok(await menuShown(v, 20_000), 'no note was ever opened: the Menu page');
  await v.click(`${MENU} .sidebar-pinned [data-pinned-row="0"]`);
  assert.equal(await titleIs(v, 'Mapa výletu'), 'Mapa výletu', 'the pin opens Mapa výletu');
  await sleep(1000);
  v = (await restart('after Mapa výletu')).v;
  assert.equal(await titleIs(v, 'Mapa výletu', 20_000), 'Mapa výletu', 'a cold start shows the last opened note');
  forceStop(TEST_ID);
  sh(`rm ${quote(`${vault}/${MAPA}`)}`);
  v = (await restart('with Mapa výletu gone')).v;
  assert.ok(await menuShown(v, 20_000), 'the last note\'s file is gone: the Menu page');
  assert.notEqual(await title(v), 'Inbox', 'not the Inbox');
  assert.equal(await v.eval<number>(`document.querySelectorAll('[role="alert"]').length`), 0, 'with no error');
  assert.deepEqual(changed(before, fileState(vault)), [MAPA], 'no start writes to the vault (only the test\'s removal differs)');
});
