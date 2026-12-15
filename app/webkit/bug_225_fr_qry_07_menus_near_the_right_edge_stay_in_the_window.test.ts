// Issue 225 (FR-QRY-07 AC-19's rule, D-1848; found by FR-QRY-06 AC-6 in the real app): menus opened from a button near the
// window's right edge reached up to 200 px past it, because only the menus of views asked for in-window placement.
// 1280 × 800 is the app's default window.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { startQueries } from './queries-helpers';
import { misfit } from './views-usage-helpers';

test.use({ timezoneId: 'Europe/Prague' });

async function open(page: Page, route: string, button: string | RegExp) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startQueries(page, { route });
  const b = page.getByRole('main').or(page.locator('body')).last().getByRole('button', { name: button }).and(page.locator('[aria-haspopup="menu"]')).first();
  await b.waitFor({ timeout: 8000 });
  await b.hover();
  await b.click();
  await page.getByRole('menu').waitFor({ timeout: 3000 });
}

for (const [what, route, button] of [
  ['query_actions', 'query/Projekty v běhu', 'Query actions'],
  ['query_row_actions', 'queries', 'Query actions'],
  ['queries_sort', 'queries', /^(Created|Updated|Title)/],
  ['tag_actions', 'tag/offsite', 'Tag actions'],
  ['tag_grouping', 'tag/offsite', /^No grouping/],
  ['tags_sort', 'tags', /^Most used/],
  ['type_columns', 'type/projekt', 'Columns'],
] as const) {
  test(`bug_225_fr_qry_07_the_${what}_menu_stays_in_the_window`, async ({ page }) => {
    await open(page, route, button);
    assert.deepEqual(await misfit(page.getByRole('menu'), what), [], 'the menu is inside the window and every item can be clicked');
  });
}
