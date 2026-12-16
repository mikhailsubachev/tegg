// The Daily Note's day buttons on the Mac, L5: docs/acceptance/daily-notes.md FR-DLY-03 AC-10 (owner, 2026-12-15).
import { test, type Locator } from '@playwright/test';
import assert from 'node:assert/strict';
import { gotoDaily, main, must, nextDay, pickDate, prevDay, startDaily, todayBtn, ui } from './daily-helpers';

const box = async (l: Locator) => l.first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, mid: r.top + r.height / 2 }; });

for (const theme of ['light', 'dark'] as const) test(`fr_dly_03_ac10_day_buttons_on_one_line_on_the_mac: ${theme}`, async ({ page }) => {
  await startDaily(page, { uiState: { ...ui(), theme } });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `the ${theme} theme`);
  await gotoDaily(page, '2026-10-07');
  const review = main(page).getByRole('checkbox', { name: /^(Reviewed|Mark reviewed)$/ });
  await must(review, 'the review control');
  for (const width of [1440, 1000]) {
    await page.setViewportSize({ width, height: 900 });
    const how = `${width} px, ${theme}`;
    const all: [string, Locator][] = [['Previous day', prevDay(page)], ['Next day', nextDay(page)], ['Today', todayBtn(page)], ['Pick date', pickDate(page)], ['the review control', review]];
    const at = [];
    for (const [name, l] of all) { await must(l, `${how}: ${name}`); at.push(await box(l)); }
    for (const [i, r] of at.entries()) {
      assert.ok(Math.abs(r.mid - at[0].mid) <= 1, `${how}: ${all[i][0]} is centred on the line (${r.mid} and ${at[0].mid})`);
      if (i > 0) assert.ok(r.left - at[i - 1].right >= 4, `${how}: a gap before ${all[i][0]} (${r.left - at[i - 1].right} px)`);
    }
    const line = await box(main(page).locator('.daily-nav'));
    assert.ok(Math.abs(at[4].right - line.right) <= 1, `${how}: the review control ends the line (${at[4].right} and ${line.right})`);
    const icon = await box(pickDate(page).locator('svg')), text = await box(pickDate(page).locator('span').last());
    assert.ok(text.left - icon.right >= 4, `${how}: a gap between Pick date's icon and text (${text.left - icon.right} px)`);
  }
});
