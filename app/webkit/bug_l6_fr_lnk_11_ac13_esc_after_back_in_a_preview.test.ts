// The real-app run of 2026-12-19 (fr_syn_06_ac37; FR-LNK-11 AC-2, AC-10, AC-13): Back inside a preview removes its own
// button, which had the focus. The focus went to the page body, so Esc no longer closed the preview.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { PV, ZONE, backBtn, chipNamed, content, focusInside, main, need, needClosed, needOdkazyLink, needPreview, resizeHandle, startPreviews } from './previews-helpers';

test.use({ timezoneId: ZONE });

for (const how of ['click', 'enter', 'click_then_resize'] as const) {
  test(`bug_l6_fr_lnk_11_ac13_esc_closes_a_preview_after_back_by_${how}`, async ({ page }) => {
    await startPreviews(page, { at: PV.odkazy, mode: 'click' });
    await (await needOdkazyLink(page, 'Hlavní')).click();
    const first = await needPreview(page, 'Rozpočet 2027', 'a click previews Rozpočet');
    await (await need(chipNamed(content(first, 'Rozpočet 2027'), 'Jana Nováková'), 'the chip Jana Nováková inside')).click();
    const jana = await needPreview(page, 'Jana Nováková', 'a click on the link inside replaces the content');
    const back = await need(backBtn(jana, 'Rozpočet 2027'), 'Back to Rozpočet 2027');
    if (how === 'enter') { await back.focus(); await page.keyboard.press('Enter'); } else await back.click();
    const again = await needPreview(page, 'Rozpočet 2027', 'Back restores Rozpočet');
    if (how === 'click_then_resize') {
      const b = (await resizeHandle(again).boundingBox())!;
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 32, y + 16, { steps: 6 });
      await page.mouse.up();
    }
    assert.ok(await focusInside(again), 'the focus stays in the preview');
    await page.keyboard.press('Escape');
    await needClosed(page, 'Esc closes the preview after Back');
  });
}

// QA review: with deeper history the Back button stays, so ⏎ on it goes back again instead of opening the note; a held ⏎
// that outlives the button opens nothing.
test('bug_l6_fr_lnk_11_ac13_enter_on_back_twice_goes_back_twice', async ({ page }) => {
  await startPreviews(page, { at: PV.odkazy, mode: 'click' });
  await (await need(chipNamed(main(page), '2026-10-07'), 'the link 2026-10-07 in Odkazy')).click();
  const a = await needPreview(page, '2026-10-07', 'a click previews the daily note');
  await (await need(chipNamed(content(a, '2026-10-07'), 'Rozpočet 2027'), 'Rozpočet inside the daily note')).click();
  const b = await needPreview(page, 'Rozpočet 2027', 'Rozpočet replaces the daily note');
  await (await need(chipNamed(content(b, 'Rozpočet 2027'), 'Jana Nováková'), 'Jana inside Rozpočet')).click();
  const c = await needPreview(page, 'Jana Nováková', 'Jana replaces Rozpočet');
  await (await need(backBtn(c, 'Rozpočet 2027'), 'Back to Rozpočet')).focus();
  await page.keyboard.press('Enter');
  await needPreview(page, 'Rozpočet 2027', 'the first ⏎ goes back to Rozpočet');
  await page.keyboard.down('Enter');
  const last = await needPreview(page, '2026-10-07', 'the second ⏎ goes back to the daily note');
  await page.keyboard.down('Enter'); // the key repeats
  await page.keyboard.up('Enter');
  await page.waitForTimeout(200);
  assert.ok(await last.isVisible(), 'a held ⏎ does not open the note');
  await page.keyboard.press('Escape');
  await needClosed(page, 'Esc closes the preview');
});
