// Android v0.14.0 feedback F1 (D-3120): AND-5a's five-column grid stayed after AND-6 removed the bottom bar's `Graph`
// item (D-3041), so the four items sat in the left four fifths; the note's tabs sat at the left of the app bar.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { pageVault } from './search-page-helpers';
import { bottomBar, must, rect, startPhone } from './phone-helpers';

const SIZES = [{ width: 360, height: 800 }, { width: 412, height: 915 }, { width: 915, height: 412 }];
const NOTE = 'Pages/Čtení knih.md';

test('bug_d3120_fr_ux_04_bottom_bar_and_note_tabs_are_centred', async ({ page }) => {
  await startPhone(page, { vault: pageVault(), route: `note/${NOTE}`, now: '2026-10-14T12:00:00+02:00' });
  await must(page.getByRole('tablist', { name: 'Note views' }), 'the note\'s tabs');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(200);
    const how = `${size.width}×${size.height}`;
    const buttons = await bottomBar(page).getByRole('button').all();
    assert.equal(buttons.length, 4, `${how}: four items`);
    for (const [i, b] of buttons.entries()) {
      const r = await rect(b);
      assert.ok(r && Math.abs(r.left + r.width / 2 - ((i + 0.5) * size.width) / 4) <= 1, `${how}: item ${i + 1} is centred in its quarter (${r?.left}, ${r?.width})`);
    }
    for (const name of ['Note', 'Properties', 'Outline', 'Links', 'Graph']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await page.waitForTimeout(50);
      const g = await page.evaluate(() => {
        const q = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
        const tabs = [...document.querySelectorAll('.phone-note-tabs [role="tab"]')].map((e) => e.getBoundingClientRect());
        const back = q('.phone-appbar .phone-back');
        const row = document.querySelector('.phone-appbar-row')!;
        const left = back ? back.right : row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingLeft);
        return { left, right: q('.phone-appbar .phone-more')!.left, first: tabs[0].left, last: tabs[tabs.length - 1].right };
      });
      assert.ok(Math.abs((g.first + g.last) / 2 - (g.left + g.right) / 2) <= 1, `${how}, ${name}: the tabs are centred (${JSON.stringify(g)})`);
    }
  }
});
