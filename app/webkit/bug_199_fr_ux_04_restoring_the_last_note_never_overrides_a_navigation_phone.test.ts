// Bug #199 (LA fr_syn_07_ac4, about 1 run in 3, on 0.11.0 too): on a cold start the phone app reopened the last open
// note (`vault_last`, ms3-shell §2, AP-76; the phone lands as the desktop, AP-2057) after the user had already tapped
// Search, so the Search page was replaced and its query lost. Rule: restoring the last note never overrides a
// navigation the user has already made (FR-SYN-07, FR-UX-04). L5p (phone-webkit, phone-chromium): the fake core holds
// `vault_last`'s answer for 1.5 s, the test taps Search in the meantime and types a query; when the answer arrives,
// the Search page and its query stay.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { PH, barButton, bottomBar, h1Text, must, searchField, sleep, startPhone } from './phone-helpers';

const HOLD_MS = 1500;

test('bug_199_fr_ux_04_restoring_the_last_note_never_overrides_a_navigation', async ({ page }) => {
  await startPhone(page, {
    last: { path: PH.mapa, id: null },
    wait: 'none',
    beforeGoto: async () => {
      await page.addInitScript((ms) => {
        const x = (window as any).__teggFake;
        if (!x) return;
        const answer = x.handlers.vault_last;
        (window as any).__teggLastAsked = 0;
        x.handlers.vault_last = (a: unknown) => {
          (window as any).__teggLastAsked++;
          return new Promise((r) => setTimeout(() => r(answer(a)), ms));
        };
      }, HOLD_MS);
    },
  });
  await must(bottomBar(page), 'the phone frame (navigation "Main") before the last note is restored', 5000);
  assert.ok(await page.evaluate(() => (window as any).__teggLastAsked > 0), 'setup: the start asked vault_last for the last opened note');
  await (await must(barButton(page, 'Search'), 'the bottom bar\'s Search')).click();
  const q = await must(searchField(page), 'Search query');
  await q.fill('výlet');
  // The held answer arrives (1.5 s after the start), and the UI has time to act on it.
  await sleep(HOLD_MS + 1000);
  const field = searchField(page);
  assert.equal(await field.count(), 1, `the Search page stays after the last note's restore arrives (title now "${await h1Text(page)}")`);
  assert.equal(await field.first().inputValue(), 'výlet', 'and its query is kept');
  assert.notEqual(await h1Text(page), 'Mapa výletu', 'the last note (Mapa výletu) didn\'t replace the Search page');
});
