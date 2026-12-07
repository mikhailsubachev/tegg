// #157 (D-2803): fr_ux_08_ac16 flaked under the push gate's load at "unpinned announced". ⌥⌘↓ moves the focused pin;
// its row's element is replaced (the row's key holds its index), and the moved row was focused a frame later, so the
// focus was on the page in between and the test's Tab and Space (a keyboard user's next keys) went elsewhere. The
// moved row now takes the focus in the commit that draws the new order.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { VALID_ROWS, liveSays, must, openPinned, rowAt, rowsAre, section } from './pinned-helpers';

test('bug_157_fr_ux_08_a_moved_pin_has_the_focus_when_the_new_order_is_drawn', async ({ page }) => {
  await openPinned(page, { pins: 'valid.yml', route: 'inbox' });
  await rowsAre(page, VALID_ROWS);
  await (await must(rowAt(page, 1), 'row Lisabon')).focus();
  // Where the focus is once each change to the section's rows has been drawn (a mutation's callback runs after the
  // commit, before the next frame).
  await section(page).evaluate((s) => {
    const w = window as any;
    w.__focusAt = [];
    new MutationObserver(() => {
      const a = document.activeElement as HTMLElement | null;
      w.__focusAt.push(a && s.contains(a) ? `row ${a.getAttribute('data-pinned-row')}` : (a?.tagName ?? 'none'));
    }).observe(s, { childList: true, subtree: true });
  });
  await page.keyboard.press('Alt+Meta+ArrowDown');
  assert.ok(await liveSays(page, 'Moved to position 3 of'), 'the move is announced');
  const at: string[] = await page.evaluate(() => (window as any).__focusAt);
  assert.ok(at.length > 0, 'the rows were drawn again');
  assert.deepEqual(at.filter((x) => !x.startsWith('row ')), [], `the focus never leaves the section while the rows change: ${at.join(', ')}`);
  assert.equal(at[at.length - 1], 'row 2', 'the moved row has the focus');
});
