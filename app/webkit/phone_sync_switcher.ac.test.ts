// FR-VLT-01 AC-35 (D-2910), L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md. The vault
// switcher's menu `Vaults` shows a synced vault with the mark `Google Drive` and `Tegg's own storage` instead of its
// private path; a shared-storage vault keeps its path and has no mark. Contract docs/contracts/android-sync.md §26.3
// (the vault chooser's note, D-2910). Written from the AC and the contract only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { appBar, bottomBar, eventually, flat, must, openMenu } from './phone-helpers';
import { startSyncPhone, SYNCED_PATH, T } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

test('fr_vlt_01_ac35_synced_vault_in_the_switcher', async ({ page }) => {
  const OWN = "Tegg's own storage"; // `chooser.android.ownStorage`
  const KNIHOVNA = '/storage/emulated/0/Documents/Knihovna';
  await startSyncPhone(page, {
    start: { state: 'open' },
    recent: [{ name: 'sync', path: SYNCED_PATH, exists: true, synced: true } as any, { name: 'Knihovna', path: KNIHOVNA, exists: true, synced: false } as any],
  });
  await must(bottomBar(page), 'the synced vault opens', 8000);
  await openMenu(page);
  await (await must(appBar(page).getByRole('button', { name: 'Vault: sync. Switch vault', exact: true }), 'the vault switcher in the Menu page\'s app bar')).click();
  const menu = await must(page.getByRole('menu', { name: 'Vaults' }), 'menu "Vaults"');
  const rows = menu.locator('[role^="menuitem"]');
  const texts = (await eventually(() => rows.allInnerTexts(), (t) => t.length >= 2, 3000)).map(flat);
  const sync = texts.find((t) => t.startsWith('sync'));
  const knihovna = texts.find((t) => t.startsWith('Knihovna'));
  assert.ok(sync !== undefined && knihovna !== undefined, `rows "sync" and "Knihovna" in the menu: ${texts.join(' | ')}`);
  assert.ok(sync.includes(T.mark), `the synced vault carries "${T.mark}": ${sync}`);
  assert.ok(sync.includes(OWN), `the synced vault reads "${OWN}": ${sync}`);
  assert.ok(!sync.includes(SYNCED_PATH), `the synced vault's private path is not shown: ${sync}`);
  assert.ok(knihovna.includes(KNIHOVNA), `a shared-storage vault shows its path: ${knihovna}`);
  assert.ok(!knihovna.includes(T.mark), `a shared-storage vault has no mark: ${knihovna}`);
});
