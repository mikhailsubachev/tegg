// #189 (D-2800): fr_ux_04_ac9 flaked under the push gate's load at "the caret's line stays above the panel". The Link
// suggestions panel's rows arrive after it opens, so it grows; the caret was moved above it by a ResizeObserver, which
// fires only at the next rendering step, and a read in between saw the caret behind the panel. The caret now moves in
// the commit that adds the rows.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { PH, needBody, noteBody, phoneVault, setCaret, sleep, startPhone, tapToEdit } from './phone-helpers';
import { ime } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

test('bug_189_fr_ux_04_the_caret_is_above_the_panel_when_its_rows_are_drawn', async ({ page }) => {
  await startPhone(page, { vault: phoneVault(), route: `note/${PH.dlouha}` });
  await needBody(page, 'Dlouhá poznámka');
  const last = await noteBody(page).locator('p').last().innerText();
  await tapToEdit(page, last.trim().split(/\s+/)[0]);
  await setCaret(page, last.trim(), 'end');
  // The caret low in the band, right above the formatting bar.
  for (let n = 1; n <= 12; n++) { await ime(page, [{ enter: true, via: '229' }, { text: `Řádek ${n}` }]); await sleep(40); }
  // Once a commit adds a panel's rows, before the next frame: the caret against the panel's top.
  await page.evaluate(() => {
    const w = window as any;
    w.__seen = [];
    new MutationObserver(() => {
      const p = document.querySelector('.phone-panel');
      if (!p || !p.querySelector('[role="option"]')) return;
      const s = getSelection();
      if (!s || !s.rangeCount) return;
      w.__seen.push({ caret: s.getRangeAt(0).getBoundingClientRect().bottom, panel: p.getBoundingClientRect().top });
    }).observe(document.body, { childList: true, subtree: true });
  });
  await ime(page, [{ text: ' [[' }]);
  await sleep(500);
  const seen: { caret: number; panel: number }[] = await page.evaluate(() => (window as any).__seen);
  assert.ok(seen.length > 0, 'the panel showed its rows');
  const behind = seen.filter((x) => x.caret > x.panel + 0.5);
  assert.deepEqual(behind, [], `the caret's line is above the panel whenever its rows change: ${JSON.stringify(seen)}`);
});
