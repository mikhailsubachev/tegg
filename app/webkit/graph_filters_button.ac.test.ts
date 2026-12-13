// The full view's filters behind the `Filters` button, as in the right panel (graph.md FR-GRP-02 AC-51; D-3155; layer L5).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  P, absent, canvas, clickEmpty, depthGroup, eventually, filters, filtersBtn, flat, isDisabled, must, openGraph, seen, textOf, typesGroup, waitDrawn,
} from './graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

const active = (page: import('@playwright/test').Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');

for (const [w, h] of [[1440, 980], [800, 500]] as const) {
  test(`fr_grp_02_ac51_full_view_filters_behind_the_button_${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await openGraph(page, P.plan);
    await waitDrawn(page, 10);
    // (1) closed at first: the button only
    assert.equal(await page.getByRole('complementary', { name: 'Graph filters' }).count(), 0, '(1) no filter column');
    assert.equal(await seen(typesGroup(page), 300), false, '(1) the filters are closed');
    const btn = await must(filtersBtn(page), '(1) `Filters`');
    assert.equal(await btn.locator('svg').count(), 2, '(1) the funnel and the chevron');
    assert.equal(flat(await btn.innerText()), '', '(1) no text and no pill');
    assert.equal(await btn.getAttribute('aria-expanded'), 'false', '(1) aria-expanded');
    const dg = (await depthGroup(page).boundingBox())!, bb = (await btn.boundingBox())!;
    assert.ok(bb.x >= dg.x + dg.width && bb.x - (dg.x + dg.width) <= 16, '(1) right after the Depth group');
    const c0 = await canvas(page).boundingBox();
    // (2) the popover
    await btn.click();
    const pop = (await (await must(filters(page), '(2) the dialog `Filters`')).boundingBox())!;
    assert.equal(await btn.getAttribute('aria-expanded'), 'true', '(2) aria-expanded');
    assert.equal(await eventually(() => active(page), (x) => x === 'All', 1000), 'All', '(2) the focus on `All`');
    assert.ok(Math.abs(pop.y - (bb.y + bb.height + 8)) <= 1, `(2) 8 px under the button: ${pop.y} vs ${bb.y + bb.height}`);
    assert.ok(pop.x >= 8 && pop.x + pop.width <= w - 7 && pop.y + pop.height <= h - 7, `(2) inside the window: ${JSON.stringify(pop)}`);
    assert.deepEqual(await canvas(page).boundingBox(), c0, '(2) the canvas keeps its size');
    // (3) the count pill
    const tags = typesGroup(page).getByRole('checkbox', { name: /^Tags\b/ });
    await tags.click();
    await waitDrawn(page, 8);
    assert.equal(flat(await textOf(btn.locator('[data-graph-filter-count]'))), '1', '(3) the pill');
    assert.equal(await btn.getAttribute('aria-description'), '1 type hidden', '(3) its description');
    assert.ok(await seen(filters(page), 300), '(3) the popover stays open');
    // (4) Esc, a click outside
    await page.keyboard.press('Escape');
    assert.ok(await absent(filters(page), 1000), '(4) Esc closes it');
    assert.equal(await active(page), 'Filters', '(4) the focus on `Filters`');
    await btn.click();
    await must(filters(page), 'open again');
    await clickEmpty(page);
    assert.ok(await absent(filters(page), 1000), '(4) a click on the canvas closes it');
  });
}

test('fr_grp_02_ac51_filters_are_off_without_links', async ({ page }) => {
  await openGraph(page, P.osamela);
  await waitDrawn(page, 1);
  assert.equal(await isDisabled(filtersBtn(page)), true, '(5) `Filters` is aria-disabled');
  await filtersBtn(page).click({ force: true });
  assert.equal(await seen(filters(page), 300), false, '(5) and doesn\'t open');
});
