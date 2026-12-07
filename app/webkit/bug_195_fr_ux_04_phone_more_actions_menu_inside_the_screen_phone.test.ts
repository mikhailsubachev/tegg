// Bug #195 (owner, 0.11.0 on the phone): the app bar's `More actions` menu opened with its left edge at the ⋯ button's
// left, so most of it ran off the right edge of the screen. android-phone contract §8: menus (`PopupMenu`) are placed
// inside the viewport and the insets. FR-UX-04. L5p (phone-webkit, phone-chromium).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, PE, editVault, moreButton, moreMenu, must, needBody, startPhone } from './phone-helpers';

test('bug_195_fr_ux_04_phone_more_actions_menu_inside_the_screen', async ({ page }) => {
  await startPhone(page, { vault: editVault(), route: `note/${PE.psani}`, now: EDIT_NOW });
  await needBody(page, PE.psani);
  await (await must(moreButton(page), 'More actions')).click();
  const menu = await must(moreMenu(page), 'menu "More actions"');
  // Let the placement settle (it runs again on the next frame).
  await page.waitForTimeout(150);
  const box = await menu.boundingBox();
  const vw = await page.evaluate(() => window.innerWidth);
  assert.ok(box, 'the menu has a box');
  assert.ok(box!.x >= 0, `the menu starts inside the screen: left ${box!.x}`);
  assert.ok(box!.x + box!.width <= vw, `the menu ends inside the screen: right ${box!.x + box!.width} > ${vw}`);
  // Every item is fully on screen, so each can be tapped.
  for (const item of await menu.getByRole('menuitem').all()) {
    const b = await item.boundingBox();
    assert.ok(b && b.x >= 0 && b.x + b.width <= vw, `item ${await item.innerText()} is inside the screen`);
  }
});
