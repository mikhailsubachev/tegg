// The Daily Note's day buttons on the phone, L5p: docs/acceptance/android-phone.md FR-DLY-03 AC-9 (owner, 2026-12-15).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadVault, main, must, phonePage, rect, sidewaysOverflow, SMALL, startPhone, ui } from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague' });

test('fr_dly_03_ac9_day_buttons_on_one_line', async ({ browser }) => {
  for (const viewport of [SMALL, { width: 412, height: 915 }]) for (const theme of ['light', 'dark'] as const) {
    const how = `${viewport.width} px, ${theme}`;
    const page = await phonePage(browser);
    await startPhone(page, { vault: loadVault('Deník', ['daily', 'new-empty/.tegg']), route: 'daily/2026-10-07', now: '2026-10-14T12:00:00+02:00', viewport, uiState: ui({ theme }) });
    const names = ['Previous day', 'Next day', 'Today', 'Pick date'];
    const boxes = [];
    for (const name of names) {
      const b = main(page).getByRole('button', { name, exact: true });
      await must(b, `${how}: ${name}`);
      boxes.push((await rect(b))!);
    }
    for (const [i, r] of boxes.entries()) {
      assert.ok(Math.abs(r.top - boxes[0].top) <= 0.5 && Math.abs(r.height - boxes[0].height) <= 0.5, `${how}: ${names[i]} is level with ${names[0]} (top ${r.top} and ${boxes[0].top}, height ${r.height} and ${boxes[0].height})`);
      if (i > 0) assert.ok(r.left - boxes[i - 1].right >= 4, `${how}: a gap before ${names[i]} (${r.left - boxes[i - 1].right} px)`);
      assert.ok(r.left >= 0 && r.right <= viewport.width, `${how}: ${names[i]} is inside the screen`);
    }
    const pick = main(page).getByRole('button', { name: 'Pick date', exact: true });
    const icon = (await rect(pick.locator('svg').first()))!, text = (await rect(pick.locator('span').last()))!;
    assert.ok(text.left - icon.right >= 4, `${how}: a gap between Pick date's icon and text (${text.left - icon.right} px)`);
    const side = await sidewaysOverflow(page);
    assert.ok(side.scrollWidth <= side.innerWidth, `${how}: no sideways scroll`);
    await page.close();
  }
});
