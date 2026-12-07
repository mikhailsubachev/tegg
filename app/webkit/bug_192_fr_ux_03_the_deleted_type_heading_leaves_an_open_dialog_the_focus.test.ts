// Issue 192 (D-2807): type_deletes fr_ux_05_ac13 failed once in a push gate with the page still dark after
// `Theme: Light`. Type settings focus the deleted-type heading (R99 F2) once the type reads back as gone; under load
// that read answered after the command palette had opened, the heading took the focus from the palette's field, and
// Enter never ran the command. A late read now leaves the focus in an open dialog.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { M, jobStatus, main, must, openMoves, sleep } from './type-moves-helpers';
import { gotoSettings, section } from './types-helpers';

test('bug_192_fr_ux_03_a_late_deleted_type_read_leaves_the_palette_the_focus', async ({ page }) => {
  await openMoves(page, { at: M.odkazy, tidy: false });
  await gotoSettings(page, 'Schůzky', 'Schůzka');
  await (await must(section(page, 'Delete type').getByRole('button', { name: 'Delete Schůzka type…', exact: true }), 'Delete Schůzka type…')).click();
  const d = await must(page.getByRole('dialog', { name: 'Delete type "Schůzka"?', exact: true }).or(page.getByRole('alertdialog', { name: 'Delete type "Schůzka"?', exact: true })), 'the dialog');
  // From here every type read answers late, as under load.
  await page.evaluate(() => {
    const I = (window as any).__TAURI_INTERNALS__;
    const orig = I.invoke.bind(I);
    I.invoke = (c: string, a: unknown, o: unknown) => {
      const r = orig(c, a, o);
      return c === 'type_get' ? r.then((v: unknown) => new Promise((res) => setTimeout(() => res(v), 1200)), (e: unknown) => new Promise((_res, rej) => setTimeout(() => rej(e), 1200))) : r;
    };
  });
  await (await must(d.getByRole('button', { name: 'Delete type and trash 3 schůzky', exact: true }), 'Delete type and trash 3 schůzky')).click();
  await must(jobStatus(page, 'Deleted Schůzka · 3 schůzky in the trash'), 'the status strip', 5000);
  await page.keyboard.press('Meta+k');
  const field = page.getByRole('combobox', { name: 'Command query' });
  await must(field, 'the palette\'s field');
  await must(main(page).getByText('This type no longer exists.', { exact: true }), 'the deleted-type view (the late read is in)', 5000);
  await sleep(200);
  assert.equal(await field.evaluate((el) => el === document.activeElement), true, 'the palette\'s field keeps the focus');
});
