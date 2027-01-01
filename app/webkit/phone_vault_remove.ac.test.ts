// D-3609, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-phone.md FR-VLT-01 AC-41 (removing a
// vault from the list in the menu `Vaults`, from the Menu page and from `Switch vault…` on settings/vault) and AC-42 (on
// the chooser). Contract docs/contracts/ms3-shell.md §12.6. Synced vaults: phone_sync_vault_remove.ac.test.ts. Written
// from the ACs and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { absent } from './helpers';
import { chooser, S, SHARED } from './android-helpers';
import { eventually, loadVault, longPressOn, main, must, openMenu, phonePage, rect, startPhone, tap, vaultSwitcher, type PhoneHandle, type PhoneOptions } from './phone-helpers';
import { actionItem, argsOf, flat, lines, linesSoon, listed, listedSoon, looks, opens, removals, removeButton, removeName, textUnder, undoButton, vaultRadio, vaultsMenu } from './vault-remove';

const at = (name: string) => `${SHARED}/Documents/${name}`;
const [KNIHOVNA, CTENI, SMAZANY, STARY] = ['Knihovna', 'Čtení', 'Smazaný', 'Starý'];
const ALL = [KNIHOVNA, CTENI, SMAZANY, STARY];
const MISSING = [SMAZANY, STARY];
const entry = (name: string) => ({ name, path: at(name), exists: !MISSING.includes(name) });
const cteni = () => loadVault(CTENI, ['read-view', 'new-empty/.tegg']);
const opts = (o: PhoneOptions = {}): PhoneOptions => ({ recent: ALL.map(entry), dirs: { [at(CTENI)]: cteni() }, ...o });
const removed = (n: string) => [`Removed “${n}” from the list`];
const LINE2 = ['Removed 2 vaults from the list'];

/** The × of `name` in `scope`: shown without a pointer or a focus, 48 × 48 px, over no text of its row, and hit at its centre. */
async function needRemove(scope: Locator, name: string): Promise<Locator> {
  const x = await must(removeButton(scope, name), `the button "${removeName(name)}"`);
  assert.equal(await x.getAttribute('data-command'), 'vault.remove', `${name}: its data-command`);
  const r = (await rect(x))!;
  assert.ok(r.width >= 47.5 && r.height >= 47.5, `${name}: the button is at least 48 × 48 px (${r.width} × ${r.height})`);
  assert.deepEqual(await textUnder(x), [], `${name}: the button overlaps no text of its row, and no shortcut is drawn over it`);
  assert.equal(await x.evaluate((b) => {
    const q = b.getBoundingClientRect();
    const hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
    return !!hit && b.contains(hit);
  }), true, `${name}: a tap at its centre reaches the button`);
  return x;
}
const WAYS: [string, PhoneOptions, (page: Page) => Promise<Locator>][] = [
  ['the Menu page', {}, async (page) => { await openMenu(page); return vaultSwitcher(page); }],
  ['settings/vault', { route: 'settings/vault' }, async (page) => main(page).getByRole('button', { name: 'Switch vault…' })],
];

// ------------------------------------------------------------------------------------------------ AC-41

test('fr_vlt_01_ac41_remove_from_the_list_on_the_phone', async ({ browser }) => {
  for (const [way, o, opener] of WAYS) {
    const page = await phonePage(browser);
    const core: PhoneHandle = await startPhone(page, opts(o));
    const show = async () => { await tap(page, await opener(page), `${way}: the button that opens the switcher`); await must(vaultsMenu(page), `${way}: menu "Vaults"`); };
    await show();
    assert.deepEqual(await listedSoon(page, ALL, ALL), ALL, `${way}: the four vaults`);
    for (const n of [CTENI, SMAZANY, STARY]) await needRemove(vaultsMenu(page), n);
    assert.deepEqual((await looks(page)).map((l) => l.x), [false, true, true, true], `${way}: every × but the open vault's shows at once`);
    assert.equal(await removeButton(page, KNIHOVNA).count(), 0, `${way}: the open vault has no such button`);
    // a long press does nothing: the menu and the list are as they were, and no call comes before the ones below
    await longPressOn(page, vaultRadio(page, CTENI), `${way}: the row of ${CTENI}`);
    assert.deepEqual(await listed(page, ALL), ALL, `${way}: after a long press every row is there`);
    // the ×, one after the other
    await tap(page, removeButton(vaultsMenu(page), CTENI), `the × of ${CTENI}`);
    const a = [KNIHOVNA, SMAZANY, STARY];
    assert.deepEqual(await listedSoon(page, ALL, a), a, `${way}: ${CTENI} goes, the menu stays open`);
    assert.equal(await page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: CTENI }).count(), 0, `${way}: without a question`);
    assert.deepEqual(await linesSoon(vaultsMenu(page), removed(CTENI)), removed(CTENI), `${way}: the line`);
    await tap(page, removeButton(vaultsMenu(page), SMAZANY), `the × of ${SMAZANY}`);
    assert.deepEqual(await linesSoon(vaultsMenu(page), removed(SMAZANY)), removed(SMAZANY), `${way}: one line, naming the latest`);
    assert.deepEqual(await argsOf(core, 'vault_recent_remove'), [{ paths: [at(CTENI)] }, { paths: [at(SMAZANY)] }], `${way}: one vault_recent_remove per tap, none for the long press`);
    const undo = await must(undoButton(vaultsMenu(page)), `${way}: Undo`);
    assert.ok((await rect(undo))!.height >= 47.5, `${way}: Undo is at least 48 px high (${(await rect(undo))!.height})`);
    await tap(page, undo, 'Undo');
    assert.deepEqual(await listedSoon(page, ALL, a), a, `${way}: Undo takes back the latest removal only`);
    assert.deepEqual(await linesSoon(vaultsMenu(page), []), [], `${way}: then no line`);
    assert.equal(await undoButton(page).count(), 0, `${way}: and no Undo`);
    // all vaults not found
    await tap(page, actionItem(page, 'Remove 2 vaults not found'), 'Remove 2 vaults not found');
    assert.deepEqual(await listedSoon(page, ALL, [KNIHOVNA]), [KNIHOVNA], `${way}: both vaults not found go`);
    assert.deepEqual(await linesSoon(vaultsMenu(page), LINE2), LINE2, `${way}: the line counts them`);
    assert.deepEqual((await removals(core)).slice(2), [MISSING.map(at).sort()], `${way}: one vault_recent_remove with exactly those two`);
    assert.equal(await actionItem(page, 'Remove 2 vaults not found').count(), 0, `${way}: the item is gone`);
    await tap(page, undoButton(vaultsMenu(page)), 'Undo');
    assert.deepEqual(await listedSoon(page, ALL, a), a, `${way}: Undo brings both back in their places`);
    assert.deepEqual(await opens(core), [], `${way}: nothing was opened`);
    await page.close();

    // the rest of a row still opens the vault
    const p2 = await phonePage(browser);
    const c2 = await startPhone(p2, opts(o));
    await tap(p2, await opener(p2), `${way}: the button that opens the switcher`);
    await tap(p2, vaultRadio(p2, CTENI), `${way}: the row of ${CTENI}`);
    assert.deepEqual(await eventually(() => opens(c2), (v) => v.length > 0, 3000), [at(CTENI)], `${way}: a tap on the rest of the row opens the vault`);
    assert.ok(await absent(vaultsMenu(p2), 3000), `${way}: and closes the menu`);
    assert.deepEqual(await removals(c2), [], `${way}: and removes nothing`);
    await p2.close();
  }
});

// ------------------------------------------------------------------------------------------------ AC-42

test('fr_vlt_01_ac42_remove_on_the_chooser', async ({ browser }) => {
  const DENIK = 'Deník z cest';
  const found = [{ name: CTENI, path: at(CTENI), rel: `Documents/${CTENI}` }, { name: 'Recepty', path: at('Recepty'), rel: 'Documents/Recepty' }];
  const rows = (page: Page) => chooser(page).locator('[data-command="vault.openRecent"]');
  const names = async (page: Page) => (await rows(page).allInnerTexts()).map((t) => [CTENI, DENIK, KNIHOVNA].find((n) => flat(t).startsWith(n)) ?? flat(t));
  const namesSoon = (page: Page, want: string[]) => eventually(() => names(page), (v) => v.join('|') === want.join('|'), 3000);
  const foundRow = (page: Page, name: string) => chooser(page).locator('[data-command="vault.openFound"]').filter({ hasText: name });
  /** What of the section's heading, the line and the next section's heading comes first. */
  const sections = (page: Page) => chooser(page).evaluate((c, [recent, next]) => {
    const out: string[] = [];
    const walk = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = (n.textContent ?? '').trim();
      if (t === recent || t === next) out.push(t);
      else if (t && n.parentElement?.closest('[role="status"]') && out[out.length - 1] !== 'line' && /Removed/.test(n.parentElement.closest('[role="status"]')!.textContent ?? '')) out.push('line');
    }
    return out;
  }, [S.recent, S.found] as const);

  for (const recent of [[DENIK, CTENI], [CTENI]]) {
    const how = recent.length === 1 ? 'the only recent vault' : 'one of two';
    const page = await phonePage(browser);
    const core = await startPhone(page, { vault: null, start: { state: 'none' }, wait: 'chooser', recent: recent.map(entry), found, dirs: { [at(CTENI)]: cteni() } });
    assert.deepEqual(await namesSoon(page, recent), recent, `${how}: the recent vaults`);
    await must(foundRow(page, CTENI), `${how}: ${CTENI} under "${S.found}"`);
    for (const n of recent) await needRemove(chooser(page), n);
    await tap(page, removeButton(chooser(page), CTENI), `the × of ${CTENI}`);
    const rest = recent.filter((n) => n !== CTENI);
    assert.deepEqual(await namesSoon(page, rest), rest, `${how}: its row goes`);
    assert.deepEqual(await linesSoon(chooser(page), removed(CTENI)), removed(CTENI), `${how}: the line`);
    assert.deepEqual(await sections(page), [S.recent, 'line', S.found], `${how}: the line is in the section "${S.recent}", which stays`);
    assert.equal(await foundRow(page, CTENI).count(), 1, `${how}: ${CTENI} stays listed under "${S.found}"`);
    assert.deepEqual(await argsOf(core, 'vault_recent_remove'), [{ paths: [at(CTENI)] }], `${how}: one vault_recent_remove`);
    const undo = await must(undoButton(chooser(page)), `${how}: Undo`);
    assert.ok((await rect(undo))!.height >= 47.5, `${how}: Undo is at least 48 px high`);
    await tap(page, undo, 'Undo');
    assert.deepEqual(await namesSoon(page, recent), recent, `${how}: Undo puts it back in its place`);
    assert.deepEqual(await linesSoon(chooser(page), []), [], `${how}: the line goes`);
    assert.deepEqual(await argsOf(core, 'vault_recent_restore'), [{ entries: [{ path: at(CTENI), index: recent.indexOf(CTENI) }] }], `${how}: one vault_recent_restore`);
    assert.deepEqual(await opens(core), [], `${how}: nothing was opened`);
    // the rest of the row opens it
    await tap(page, rows(page).filter({ hasText: CTENI }), `the row of ${CTENI}`);
    assert.deepEqual(await eventually(() => opens(core), (v) => v.length > 0, 3000), [at(CTENI)], `${how}: a tap on the rest of the row opens the vault`);
    await page.close();
  }

  // The chooser over an open vault (`Open folder as vault…`): no × for the open one.
  const page = await phonePage(browser);
  await startPhone(page, opts({ found }));
  await openMenu(page);
  await tap(page, vaultSwitcher(page), 'the switcher');
  await tap(page, actionItem(page, 'Open folder as vault…'), 'Open folder as vault…');
  await must(chooser(page), 'the chooser');
  await needRemove(chooser(page), CTENI);
  assert.equal(await removeButton(chooser(page), KNIHOVNA).count(), 0, 'the open vault has no such button on the chooser');
  assert.deepEqual(await lines(chooser(page)), [], 'no line before a removal');
  await page.close();
});
