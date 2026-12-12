// D-3072 (FR-TSK-02 AC-2, FR-TSK-03 AC-2): ⌥↑ pressed quickly on a Task option moves it one place per press. Each step was
// worked out from the options on screen, which changed only once the file was written, so presses before that were lost
// (the flaky `fr_tsk_03_ac2_priority_options`). The presses here come right after each other, before a write can answer.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { O, click, eventually, fileWhen, main, must, mustBeOn, runCommand, seen, startTasksPage } from './tasks-helpers';

test.use({ timezoneId: 'Europe/Prague' });

test('bug_d3072_fr_tsk_03_quick_option_moves_keep_every_step', async ({ page }) => {
  const core = await startTasksPage(page);
  await runCommand(page, 'Go to type: Tasks');
  await mustBeOn(page, 'Tasks', 'type page Tasks', 5000);
  await click(main(page).getByRole('button', { name: 'Type settings', exact: true }), 'Type settings');
  const g = await must(main(page).getByRole('region', { name: 'Properties', exact: true }).getByRole('group', { name: 'Status', exact: true }), 'Status', 5000);
  const edit = g.getByRole('button', { name: 'Edit Status', exact: true });
  if (await seen(edit, 500)) await edit.click();
  await must(g.getByRole('button', { name: 'Drag to reorder Done', exact: true }), 'the handle of Done');
  const labels = () => g.locator('[data-option-handle]').evaluateAll((l) => l.map((e) => (e.getAttribute('aria-label') ?? '').replace('Drag to reorder ', '')));
  const before = await labels();
  const at = before.indexOf('Done');
  assert.ok(at >= 2, `setup: Done has two options above it (${before.join(', ')})`);
  await page.evaluate(async (n) => {
    const handle = () => document.querySelector('[data-option-handle="status:Done"]') as HTMLElement;
    handle().focus();
    for (let i = 0; i < n; i++) {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 0)); // each key press is an event of its own; the write takes longer
    }
  }, at);
  const want = ['Done', ...before.filter((l) => l !== 'Done')];
  assert.deepEqual(await eventually(labels, (l) => l[0] === 'Done', 2000), want, 'one place per press');
  const order = (t: string) => want.map((l) => t.indexOf(`label: ${l},`));
  const text = await fileWhen(core, O.taskYml, (t) => !!t && order(t).every((x, i, a) => x >= 0 && (i === 0 || x > a[i - 1])));
  assert.ok(text && order(text).every((x, i, a) => x >= 0 && (i === 0 || x > a[i - 1])), 'the file has that order');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-option-handle')), 'status:Done', 'the handle keeps the focus');
});
