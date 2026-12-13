// The full view's filters behind the `Filters` button, as in the right panel (graph.md FR-GRP-02 AC-51; D-3155; layer L5).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  P, absent, canvas, clickEmpty, depthGroup, eventually, filters, filtersBtn, flat, focused, hoverRing, isDisabled, must, nfc, nodeOf, openGraph, pointAt, previewDialogs, seen,
  sleep, textOf, typesGroup, waitDrawn,
} from './graph-helpers';
import { axeContrast, colourLeaks } from './read-helpers';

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
    assert.ok(await seen(filters(page)), '(2) the button opens the filters');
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
    assert.ok(await seen(filters(page)), 'open again');
    await clickEmpty(page);
    assert.ok(await absent(filters(page), 1000), '(4) a click on the canvas closes it');
    assert.equal(await eventually(() => active(page), (x) => x === 'Filters', 1000), 'Filters', '(4) and the focus is on `Filters`');
  });
}

test('fr_grp_02_ac51_filters_are_off_without_links', async ({ page }) => {
  await openGraph(page, P.osamela);
  await waitDrawn(page, 1);
  assert.equal(await isDisabled(filtersBtn(page)), true, '(5) `Filters` is aria-disabled');
  await filtersBtn(page).click({ force: true });
  assert.equal(await seen(filters(page), 300), false, '(5) and doesn\'t open');
});

test('fr_grp_02_ac51_esc_closes_the_filters_with_the_focus_on_a_node', async ({ page }) => {
  await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  await filtersBtn(page).click();
  assert.ok(await seen(filters(page)), 'the filters are open');
  await nodeOf(page, P.plan).first().evaluate((e) => ((e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as SVGElement).focus());
  assert.equal((await focused(page)).key, nfc(P.plan), 'the focus on Plán\'s node');
  assert.ok(await seen(filters(page), 300), 'still open');
  await page.keyboard.press('Escape');
  assert.ok(await absent(filters(page), 1000), '(4) Esc closes them');
  assert.equal(await active(page), 'Filters', '(4) the focus on `Filters`, not on the heading');
});

test('fr_grp_02_ac51_filters_close_when_the_object_is_deleted', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  await filtersBtn(page).click();
  assert.equal(await eventually(() => active(page), (x) => x === 'All', 1000), 'All', 'the focus inside');
  await core.renameFile(P.plan, '.trash/Pages/Plán čtvrtletí.md');
  await must(page.getByText('This object was deleted', { exact: true }), 'the deleted state', 4000);
  assert.ok(await absent(filters(page), 1000), '(5) the filters close');
  assert.equal(await isDisabled(filtersBtn(page)), true, '(5) `Filters` is aria-disabled');
  assert.equal(await eventually(() => active(page), (x) => x === 'Filters', 1000), 'Filters', '(5) the focus goes to `Filters`');
});

test('fr_grp_02_ac51_no_hover_preview_while_the_filters_are_open', async ({ page }) => {
  await openGraph(page, P.plan, { previewMode: 'hover', hoverDelay: 400 });
  await waitDrawn(page, 10);
  await filtersBtn(page).click();
  assert.ok(await seen(filters(page)), 'the filters are open');
  await pointAt(page, P.zapis);
  await sleep(900);
  assert.equal(await previewDialogs(page).count(), 0, '(6) no preview');
  assert.equal(await hoverRing(page).count(), 0, '(6) no ring');
  await page.keyboard.press('Escape');
  await page.mouse.move(3, 3);
  await pointAt(page, P.zapis);
  assert.ok(await seen(hoverRing(page), 1000) || await seen(previewDialogs(page), 1500), '(6) with the filters closed it previews');
});

for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac15_full_view_filters_in_light_and_dark_${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openGraph(page, P.plan, { theme });
    await waitDrawn(page, 10);
    await filtersBtn(page).click();
    assert.ok(await seen(filters(page)), 'the filters are open');
    assert.deepEqual(await axeContrast(page), [], `${theme}: axe color-contrast`);
    assert.deepEqual(await colourLeaks(page, theme), [], `${theme}: only theme tokens`);
  });
}
