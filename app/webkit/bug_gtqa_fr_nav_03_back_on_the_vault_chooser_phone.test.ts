// QA review of the phone's Back (D-3153, D-3154): with a vault open, Back on the vault chooser returns to the vault. Only
// with no vault open does Back leave the app (docs/contracts/android-menu.md §4).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { PH, appBar, eventually, mainName, must, openMenu, startPhone, systemBack } from './phone-helpers';

for (const [entry, form] of [['Open folder as vault…', false], ['Create new vault…', true]] as const) {
  test(`bug_gtqa_fr_nav_03_back_on_the_vault_chooser_returns_to_the_vault ${entry}`, async ({ page }) => {
    await startPhone(page, { route: `note/${PH.mapa}` });
    await openMenu(page);
    await (await must(appBar(page).getByRole('button', { name: /^Vault: .*Switch vault$/ }), 'the vault switcher')).click();
    await (await must(page.getByRole('menu', { name: 'Vaults' }), 'menu "Vaults"')).getByRole('menuitem', { name: entry }).click();
    await must(form ? page.getByRole('form', { name: 'New vault' }) : page.getByRole('main', { name: 'Choose a vault' }), `${entry}: its screen`, 3000);
    assert.equal(await systemBack(page), 'handled', `${entry}: Back stays in the app`);
    assert.equal(await eventually(() => mainName(page), (n) => n === 'Menu', 3000), 'Menu', `${entry}: Back returns to the open vault's Menu page`);
    assert.equal(await systemBack(page), 'handled', 'and Back there stays too');
    assert.equal(await mainName(page), 'Menu', 'on the Menu page');
  });
}
