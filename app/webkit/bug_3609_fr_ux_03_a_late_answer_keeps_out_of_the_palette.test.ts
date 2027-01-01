// Found by FR-UX-03 AC-2 once D-3609 added a command: an action that finishes late took the focus from the palette opened
// after it, so ⏎ in the palette did nothing (`Show related`), and `Remove vaults not found` would open its menu over it.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, must, openNote, paletteDialog, start } from './helpers';
import { runCommand } from './helpers';

for (const [title, cmd] of [['Show related', 'index_related'], ['Remove vaults not found', 'vault_recent']] as const) {
  test(`bug_3609_fr_ux_03_late_answer_leaves_the_palette_its_keys: ${title}`, async ({ page }) => {
    const core = await start(page);
    await openNote(page, '2026-10-07 Porada');
    const before = (await core.calls()).filter((c) => c.cmd === cmd).length;
    await core.delayCommand(cmd, 700);
    await runCommand(page, title);
    await page.keyboard.press('Meta+k');
    await must(paletteDialog(page), 'the palette');
    await eventually(async () => (await core.calls()).filter((c) => c.cmd === cmd && c.ok !== undefined).length, (n) => n > before, 4000);
    // Two frames for what the page does with the answer.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    assert.ok(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), 'the focus is still in the palette');
    assert.equal(await page.getByRole('menu', { name: 'Vaults' }).count(), 0, 'no menu opens over it');
  });
}
