// Slice EX-1, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/export.md FR-EXP-01 AC-6, no `Export…` on the
// phone (D-3521). The same note on the Mac's layout has it, asserted first, so the absence means something (TS-I1).
// Interface docs/contracts/v1-export.md §6.1. Written from the AC and the contract only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { desktopPage, flat, loadVault, main, moreButton, moreMenu, must, needBody, rx, startDesktop, startPhone, tap } from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const vault = () => loadVault('Zahrada', ['new-empty/.tegg', 'export']);
const ROUTE = 'note/Pages/Plán zahrady.md';

test('fr_exp_01_ac6_no_export_on_the_phone', async ({ page, browser }) => {
  const mac = await desktopPage(browser);
  try {
    await startDesktop(mac.page, { vault: vault(), route: ROUTE });
    await (await must(main(mac.page).getByRole('button', { name: 'More', exact: true }), 'the Mac: button "More"', 8000)).click();
    await must(mac.page.getByRole('menu', { name: 'More', exact: true }).getByRole('menuitem', { name: 'Export…', exact: true }), 'the Mac: More has "Export…"');
  } finally {
    await mac.context.close();
  }
  await startPhone(page, { vault: vault(), route: ROUTE });
  await needBody(page, 'Plán zahrady', 8000);
  await tap(page, moreButton(page), 'More actions');
  await must(moreMenu(page), 'menu "More actions"');
  const items = (await moreMenu(page).getByRole('menuitem').allInnerTexts()).map(flat);
  assert.ok(items.length > 0, 'the phone\'s menu has its items');
  assert.deepEqual(items.filter((t) => /export/i.test(t)), [], 'no Export… in the phone\'s menu');
  assert.equal(await page.locator('[data-command="note.export"]').count(), 0, 'no control runs note.export');
  assert.equal(await page.getByRole('button', { name: rx('Export…') }).count(), 0, 'no button Export…');
});
