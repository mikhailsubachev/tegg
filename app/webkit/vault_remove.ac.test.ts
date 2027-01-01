// D-3609, L5 (WebKit + fake core): FR-VLT-01 AC-36 (× takes one vault off the list), AC-37 (Undo), AC-38 (all vaults not
// found), AC-39 (from the keyboard): docs/acceptance/app-shell.md "Removing vaults from the list". The L6 line of AC-36
// is app/e2e/vault_remove.ac.test.ts; AC-40 is L4 (Rust). Contract docs/contracts/ms3-shell.md §12.5, §12.6. Written
// from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { newEmptyVault, type FakeOptions, type RecentVaultDto } from '../ui/test/fake-core';
import { absent, eventually, must, mustBeOn, paletteDialog, paletteOptions, runCommand, seen, settled, start, type FakeCoreHandle } from './helpers';
import {
  actionItem, argsOf, flat, lines, linesSoon, listed, listedSoon, looks, opens, removals, removeButton, removeWithMouse, undoButton, vaultRadio, vaultsMenu,
} from './vault-remove';

const at = (name: string) => `/Users/test/${name}`;
const [TREZOR, KNIHOVNA, ARCHIV, CTENI, ZKOUSKA] = ['Trezor', 'Knihovna', 'Archiv starých poznámek', 'Čtení', 'Zkouška importu'];
const ALL = [TREZOR, KNIHOVNA, ARCHIV, CTENI, ZKOUSKA];
const MISSING = [ARCHIV, ZKOUSKA];
const RECENT: RecentVaultDto[] = ALL.map((name) => ({ name, path: at(name), exists: !MISSING.includes(name) }));
const SWITCHER = `Vault: ${TREZOR}. Switch vault`;
const sorted = (names: string[]) => names.map(at).sort();

const open = (page: Page, o: FakeOptions = {}): Promise<FakeCoreHandle> =>
  start(page, { vaultPath: at(TREZOR), recent: RECENT, dirs: { [at(KNIHOVNA)]: newEmptyVault(KNIHOVNA), [at(CTENI)]: newEmptyVault(CTENI) }, ...o });
const switcher = (page: Page) => page.getByRole('button', { name: SWITCHER, exact: true });
async function openMenu(page: Page) {
  await (await must(switcher(page), `title bar button "${SWITCHER}"`)).click();
  await must(vaultsMenu(page), 'menu "Vaults"');
}
/** Opens the menu with the keyboard, so that the pointer is on no row; the focus is on the open vault. */
async function openMenuByKey(page: Page) {
  await (await must(switcher(page), `title bar button "${SWITCHER}"`)).focus();
  await page.keyboard.press('Enter');
  await must(vaultsMenu(page), 'menu "Vaults"');
  await focusOn(page, TREZOR, 'the menu opens with the focus on the open vault');
}
async function closeMenu(page: Page) {
  await page.keyboard.press('Escape');
  assert.ok(await absent(vaultsMenu(page), 1500), 'Esc closes the menu');
}
/** The focused element: a vault row by its name, `role:text` for anything else. */
const focusName = (page: Page) => page.evaluate((names) => {
  const a = document.activeElement as HTMLElement | null;
  const role = a?.getAttribute('role') ?? a?.tagName.toLowerCase() ?? '';
  const text = (a?.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
  return role === 'menuitemradio' ? (names.find((n) => text.startsWith(n)) ?? text) : `${role}:${text.replace(/\s*[⌃⌥⇧⌘].*$/, '')}`; // without a shortcut shown beside it
}, ALL);
async function focusOn(page: Page, want: string, how: string) {
  assert.equal(await eventually(() => focusName(page), (f) => f === want, 1500), want, how);
}

// ------------------------------------------------------------------------------------------------ AC-36

test('fr_vlt_01_ac36_remove_one_vault', async ({ browser }) => {
  const keys = ['⌃⌘1', '⌃⌘2', '⌃⌘3', '⌃⌘4'];
  for (const name of [CTENI, ARCHIV]) {
    const page = await browser.newPage();
    const core = await open(page);
    await runCommand(page, 'Go to Inbox');
    await mustBeOn(page, 'Inbox', 'setup');
    await openMenu(page);
    assert.deepEqual(await listedSoon(page, ALL, ALL), ALL, 'setup: the five vaults');
    await removeWithMouse(page, name);
    const rest = ALL.filter((n) => n !== name);
    assert.deepEqual(await listedSoon(page, ALL, rest), rest, `${name} goes, the others keep their order`);
    assert.deepEqual(await argsOf(core, 'vault_recent_remove'), [{ paths: [at(name)] }], `one vault_recent_remove with the path of ${name} alone`);
    assert.ok(await seen(vaultsMenu(page), 500), 'the menu stays open');
    await page.mouse.move(5, 895); // off the rows: each shows its shortcut, but for one that has the focus
    const shown = await eventually(() => looks(page), (ls) => ls.every((l, i) => l.x || l.key === keys[i]), 1500);
    assert.deepEqual(shown.map((l, i) => (l.x ? keys[i] : l.key)), keys, `the shortcuts are numbered anew: ${JSON.stringify(shown)}`);
    await closeMenu(page);
    await openMenu(page);
    assert.deepEqual(await listedSoon(page, ALL, rest), rest, 'the menu, opened again, has the shortened list');
    await closeMenu(page);
    assert.deepEqual(await opens(core), [], 'no vault is opened');
    await mustBeOn(page, 'Inbox', 'the route is unchanged');
    assert.equal(await core.writes(), 0, 'no vault write');
    await page.close();
  }
  // ⌃⌘<n> and the palette's command: without the third vault, `Čtení` is the third.
  for (const how of ['⌃⌘3', 'the palette'] as const) {
    const page = await browser.newPage();
    const core = await open(page);
    await openMenu(page);
    await removeWithMouse(page, ARCHIV);
    await listedSoon(page, ALL, ALL.filter((n) => n !== ARCHIV));
    await closeMenu(page);
    if (how === '⌃⌘3') await page.keyboard.press('Meta+Control+3');
    else await runCommand(page, 'Open recent vault 3');
    await must(page.getByRole('button', { name: `Vault: ${CTENI}. Switch vault`, exact: true }), `${how} opens ${CTENI}`);
    assert.deepEqual(await opens(core), [at(CTENI)], `${how}: one vault_open, of the third vault of the shortened list`);
    await page.close();
  }
});

test('fr_vlt_01_ac36_button_shows_with_the_pointer_or_the_focus_in_place_of_the_shortcut', async ({ page }) => {
  await open(page);
  await openMenuByKey(page);
  const key = (i: number) => `⌃⌘${i + 1}`;
  const rest = ALL.map((_, i) => ({ x: false, key: key(i) }));
  const withX = (n: number) => ALL.map((_, i) => (i === n ? { x: true, key: null } : { x: false, key: key(i) }));
  const same = (want: unknown) => (v: unknown) => JSON.stringify(v) === JSON.stringify(want);
  // the focus, with the pointer on no row
  await page.keyboard.press('ArrowDown');
  await focusOn(page, KNIHOVNA, '↓');
  assert.deepEqual(await eventually(() => looks(page), same(withX(1)), 1500), withX(1), 'the row with the focus shows its × in place of ⌃⌘2; no other row does');
  await must(removeButton(vaultsMenu(page), KNIHOVNA), `the button of ${KNIHOVNA}, by its name`);
  await page.keyboard.press('ArrowUp');
  await focusOn(page, TREZOR, '↑');
  assert.deepEqual(await eventually(() => looks(page), same(rest), 1500), rest, 'the open vault has no ×, also with the focus, and every shortcut shows');
  // the pointer; the row under it may take the focus or not, no second × shows
  for (const n of [CTENI, ARCHIV]) {
    await vaultRadio(page, n).hover();
    const i = ALL.indexOf(n);
    assert.deepEqual(await eventually(() => looks(page), same(withX(i)), 1500), withX(i), `the pointer on ${n}: its × shows in place of ${key(i)}; no other row's does`);
  }
  await vaultRadio(page, TREZOR).hover();
  await eventually(async () => (await looks(page))[0], same(rest[0]), 1500);
  assert.deepEqual((await looks(page))[0], rest[0], 'the pointer on the open vault: no ×, the shortcut shows');
  assert.equal(await removeButton(page, TREZOR).count(), 0, 'no button removes the open vault');
});

test('fr_vlt_01_ac36_a_refused_removal_keeps_the_row', async ({ page }) => {
  const core = await open(page, { recentRemoveError: { kind: 'Io', message: 'fake: the list can\'t be written' } });
  await openMenu(page);
  await removeWithMouse(page, CTENI);
  const answers = await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_recent_remove').map((c) => c.ok), (v) => v.length > 0 && v.every((ok) => ok !== undefined), 2000);
  assert.deepEqual(answers, [false], 'the core is asked once and refuses');
  // A later removal is refused too, so the page has handled the first refusal by then.
  if (!(await seen(vaultsMenu(page), 300))) await openMenu(page);
  await removeWithMouse(page, KNIHOVNA);
  await eventually(() => removals(core), (v) => v.length === 2, 2000);
  assert.deepEqual(await removals(core), [sorted([CTENI]), sorted([KNIHOVNA])], 'the next removal is asked for');
  assert.deepEqual(await listed(page, ALL), ALL, 'every row stays');
  assert.deepEqual(await lines(vaultsMenu(page)), [], 'no line is shown');
  assert.equal(await undoButton(page).count(), 0, 'no Undo');
});

// ------------------------------------------------------------------------------------------------ AC-37

test('fr_vlt_01_ac37_undo_the_latest_removal', async ({ browser }) => {
  const removed = (n: string) => [`Removed “${n}” from the list`];
  {
    const page = await browser.newPage();
    const core = await open(page);
    await openMenu(page);
    await removeWithMouse(page, CTENI);
    assert.deepEqual(await linesSoon(vaultsMenu(page), removed(CTENI)), removed(CTENI), 'the line after the removal');
    const order = await vaultsMenu(page).evaluate((m) => [...m.querySelectorAll('[role="menuitemradio"], [role="status"], [role="separator"], hr, [role="menuitem"]')]
      .filter((e) => e.getAttribute('role') !== 'status' || e.textContent?.trim()).map((e) => e.getAttribute('role') ?? 'separator'));
    assert.deepEqual(order.slice(0, 6), [...Array(4).fill('menuitemradio'), 'status', 'separator'], `the line is under the vaults, before the separator: ${order}`);
    const undo = await must(undoButton(vaultsMenu(page)), 'the button "Undo" in the menu');
    assert.equal(await undo.getAttribute('data-command'), 'vault.undoRemove', 'its data-command');
    await undo.click();
    assert.deepEqual(await listedSoon(page, ALL, ALL), ALL, `${CTENI} is back between its old neighbours`);
    assert.deepEqual(await linesSoon(vaultsMenu(page), []), [], 'the line goes');
    assert.equal(await undoButton(page).count(), 0, 'Undo goes with it');
    assert.deepEqual(await argsOf(core, 'vault_recent_restore'), [{ entries: [{ path: at(CTENI), index: 3 }] }], 'one vault_recent_restore with what was removed');
    assert.deepEqual(await opens(core), [], 'no vault is opened');
    assert.equal(await core.writes(), 0, 'no vault write');
    await page.close();
  }
  {
    const page = await browser.newPage();
    const core = await open(page);
    await openMenu(page);
    await removeWithMouse(page, CTENI);
    await linesSoon(vaultsMenu(page), removed(CTENI));
    await removeWithMouse(page, KNIHOVNA);
    assert.deepEqual(await linesSoon(vaultsMenu(page), removed(KNIHOVNA)), removed(KNIHOVNA), 'one line, naming the latest');
    assert.equal(await undoButton(page).count(), 1, 'one Undo');
    await undoButton(page).click();
    const want = ALL.filter((n) => n !== CTENI);
    assert.deepEqual(await listedSoon(page, ALL, want), want, `Undo brings back ${KNIHOVNA} only, in its place`);
    assert.deepEqual(await linesSoon(vaultsMenu(page), []), [], 'no line for the earlier removal');
    assert.equal(await undoButton(page).count(), 0, 'then there is no Undo');
    assert.deepEqual(await argsOf(core, 'vault_recent_restore'), [{ entries: [{ path: at(KNIHOVNA), index: 1 }] }], 'one vault_recent_restore, of the latest');
    await page.close();
  }
  {
    const page = await browser.newPage();
    const core = await open(page);
    await openMenu(page);
    await removeWithMouse(page, CTENI);
    assert.deepEqual(await linesSoon(vaultsMenu(page), removed(CTENI)), removed(CTENI), 'the line before closing');
    await closeMenu(page);
    await openMenu(page);
    const want = ALL.filter((n) => n !== CTENI);
    assert.deepEqual(await listedSoon(page, ALL, want), want, 'opened again: the shortened list');
    assert.deepEqual(await lines(vaultsMenu(page)), [], 'opened again: no line');
    assert.equal(await undoButton(page).count(), 0, 'opened again: no Undo');
    assert.deepEqual(await argsOf(core, 'vault_recent_restore'), [], 'closing restores nothing');
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ AC-38

const TWO = 'Remove 2 vaults not found';
const LINE2 = ['Removed 2 vaults from the list'];
const FOUND = [TREZOR, KNIHOVNA, CTENI];
const actions = async (page: Page) => (await vaultsMenu(page).getByRole('menuitem').allInnerTexts()).map((t) => flat(t).replace(/\s*⌘.*$/, ''));
const ACTIONS = ['Open folder as vault…', 'Create new vault…', 'Vault settings…'];

test('fr_vlt_01_ac38_remove_all_vaults_not_found', async ({ browser }) => {
  const page = await browser.newPage();
  const core = await open(page);
  await openMenu(page);
  const item = await must(actionItem(page, TWO), `menuitem "${TWO}"`);
  assert.deepEqual(await actions(page), [TWO, ...ACTIONS], 'it is the first of the actions');
  assert.equal(await item.getAttribute('data-command'), 'vault.removeMissing', 'its data-command');
  await item.click();
  assert.deepEqual(await listedSoon(page, ALL, FOUND), FOUND, 'both go');
  assert.deepEqual(await removals(core), [sorted(MISSING)], 'one vault_recent_remove with exactly those two paths');
  assert.deepEqual(await linesSoon(vaultsMenu(page), LINE2), LINE2, 'the menu stays open with the line');
  assert.deepEqual(await actions(page), ACTIONS, 'with none not found there is no such item');
  await (await must(undoButton(vaultsMenu(page)), 'Undo')).click();
  assert.deepEqual(await listedSoon(page, ALL, ALL), ALL, 'Undo brings both back in their places');
  assert.deepEqual(await linesSoon(vaultsMenu(page), []), [], 'the line goes');
  assert.equal((await argsOf(core, 'vault_recent_restore')).length, 1, 'one vault_recent_restore');
  assert.deepEqual(await opens(core), [], 'no vault is opened');
  await page.close();

  const one = await browser.newPage();
  await open(one, { recent: RECENT.filter((r) => r.name !== ZKOUSKA) });
  await openMenu(one);
  const four = ALL.filter((n) => n !== ZKOUSKA);
  assert.deepEqual(await listedSoon(one, ALL, four), four, 'setup: one vault not found');
  assert.deepEqual(await actions(one), ACTIONS, 'with one not found there is no such item');
  await one.close();
});

test('fr_vlt_01_ac38_palette_command_removes_the_vaults_not_found', async ({ browser }) => {
  const COMMAND = 'Remove vaults not found';
  const run = async (page: Page) => {
    await page.keyboard.press('Meta+k');
    await must(paletteDialog(page), 'Command palette');
    await page.getByRole('combobox', { name: 'Command query' }).fill(COMMAND);
    await settled(page, 'Commands', COMMAND);
    const first = flat((await paletteOptions(page))[0]);
    assert.ok(first.startsWith(COMMAND), `the palette's first result is "${COMMAND}": ${first}`);
    await page.keyboard.press('Enter');
    await must(vaultsMenu(page), 'the command opens the menu "Vaults"');
  };
  const page = await browser.newPage();
  const core = await open(page);
  await run(page);
  assert.deepEqual(await listedSoon(page, ALL, FOUND), FOUND, 'the menu opens without the vaults not found');
  assert.deepEqual(await linesSoon(vaultsMenu(page), LINE2), LINE2, 'with the same line');
  assert.deepEqual(await removals(core), [sorted(MISSING)], 'one vault_recent_remove with exactly those two paths');
  await (await must(undoButton(vaultsMenu(page)), 'Undo')).click();
  assert.deepEqual(await listedSoon(page, ALL, ALL), ALL, 'and its Undo brings both back');
  await page.close();

  const none = await browser.newPage();
  const c2 = await open(none, { recent: RECENT.filter((r) => r.exists) });
  await run(none);
  assert.deepEqual(await listedSoon(none, ALL, FOUND), FOUND, 'none not found: the menu shows every vault');
  // a removal after it is the only one the core is asked for, and its line the only one
  await removeWithMouse(none, CTENI);
  const line = [`Removed “${CTENI}” from the list`];
  assert.deepEqual(await linesSoon(vaultsMenu(none), line), line, 'the line of the later removal only');
  assert.deepEqual(await removals(c2), [sorted([CTENI])], 'none not found: the command removes nothing');
  await none.close();
});

// ------------------------------------------------------------------------------------------------ AC-39

test('fr_vlt_01_ac39_remove_from_the_keyboard', async ({ page }) => {
  const core = await open(page);
  await openMenuByKey(page);
  // ↑ and ↓ stop on a vault that is not found; ⏎ there does nothing (the menu is still open for the next key)
  for (const n of [KNIHOVNA, ARCHIV]) { await page.keyboard.press('ArrowDown'); await focusOn(page, n, `↓ goes to ${n}`); }
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await focusOn(page, CTENI, `⏎ on ${ARCHIV} leaves the menu open and the focus there, so ↓ goes to ${CTENI}`);
  await page.keyboard.press('ArrowUp');
  await focusOn(page, ARCHIV, `↑ stops on ${ARCHIV} too`);
  assert.deepEqual(await opens(core), [], '⏎ on a vault not found opens nothing');
  // on the open vault and on an action ⌫ and ⌦ do nothing: the calls below are the only ones
  for (const n of [CTENI, ZKOUSKA]) { await page.keyboard.press('ArrowDown'); await focusOn(page, n, `↓ goes to ${n}`); }
  for (const a of [TWO, ACTIONS[0]]) {
    await page.keyboard.press('ArrowDown');
    await focusOn(page, `menuitem:${a}`, `↓ goes to "${a}"`);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await focusOn(page, `menuitem:${a}`, `⌫ and ⌦ leave the focus on "${a}"`);
  }
  await closeMenu(page);
  await openMenuByKey(page);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  for (const n of [KNIHOVNA, ARCHIV, CTENI]) { await page.keyboard.press('ArrowDown'); await focusOn(page, n, `after ⌫ and ⌦ on the open vault, ↓ goes to ${n}`); }
  // ⌫ in the middle, ⌦ on the last
  await page.keyboard.press('Backspace');
  const a = [TREZOR, KNIHOVNA, ARCHIV, ZKOUSKA];
  assert.deepEqual(await listedSoon(page, ALL, a), a, `⌫ removes ${CTENI}`);
  await focusOn(page, ZKOUSKA, 'the focus goes to the vault that takes its place');
  await page.keyboard.press('Delete');
  const b = [TREZOR, KNIHOVNA, ARCHIV];
  assert.deepEqual(await listedSoon(page, ALL, b), b, `⌦ removes ${ZKOUSKA}`);
  await focusOn(page, ARCHIV, 'it was the last, so the focus goes to the one before');
  assert.deepEqual(await removals(core), [sorted([CTENI]), sorted([ZKOUSKA])], 'one vault_recent_remove per key on a vault, none for the open vault or an action');
  const line = [`Removed “${ZKOUSKA}” from the list`];
  assert.deepEqual(await linesSoon(vaultsMenu(page), line), line, 'the same line as with the ×');
  // ⇥ to Undo
  await page.keyboard.press('Tab');
  await focusOn(page, 'button:Undo', '⇥ from a vault goes to Undo');
  await page.keyboard.press('Enter');
  assert.deepEqual(await listedSoon(page, ALL, a), a, `Undo brings back ${ZKOUSKA}`);
  await focusOn(page, ZKOUSKA, 'after Undo the focus is on the vault that came back');
  // two at once: the first of them
  await (await must(actionItem(page, TWO), `menuitem "${TWO}"`)).focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await linesSoon(vaultsMenu(page), LINE2), LINE2, 'both vaults not found go');
  await vaultRadio(page, KNIHOVNA).focus();
  await page.keyboard.press('Tab');
  await focusOn(page, 'button:Undo', '⇥ from another vault goes to Undo');
  await page.keyboard.press('Enter');
  assert.deepEqual(await listedSoon(page, ALL, a), a, 'Undo brings both back');
  await focusOn(page, ARCHIV, 'the focus is on the first of the two');
  assert.deepEqual(await opens(core), [], 'no vault was opened');
  assert.equal(await core.writes(), 0, 'no vault write');
});
