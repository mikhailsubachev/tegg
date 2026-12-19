// The flake of fr_lnk_11_ac11_changing_jana_role… (2026-12-09, 2026-12-19): an open preview missed a change that came
// before its own `vault:changed` listener was registered (registering is a call to the core), and stayed stale.
// Registering takes 600 ms here, as on a loaded machine.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { PV, ZONE, clickToPreview, eventually, fileText, flat, needOdkazyLink, startPreviews, swap } from './previews-helpers';

test.use({ timezoneId: ZONE });

test('bug_flake_fr_lnk_11_ac11_a_change_right_after_the_preview_opens_updates_it', async ({ page }) => {
  const core = await startPreviews(page, { at: PV.odkazy });
  const link = await needOdkazyLink(page, 'Osoby', 0);
  await page.evaluate(() => {
    const i = (window as any).__TAURI_INTERNALS__;
    const invoke = i.invoke;
    i.invoke = async (cmd: string, args: any, o: any) => {
      if (cmd === 'plugin:event|listen' && args?.event === 'vault:changed') await new Promise((r) => setTimeout(r, 600));
      return invoke(cmd, args, o);
    };
  });
  const dlg = await clickToPreview(page, link, 'Jana Nováková', 'Jana');
  await core.setFile(PV.jana, swap(await fileText(core, PV.jana), 'role: Analytička', 'role: Vedoucí analytička'));
  const t = await eventually(async () => flat(await dlg.innerText().catch(() => '')), (x) => x.includes('Role Vedoucí analytička'), 2500);
  assert.ok(t.includes('Role Vedoucí analytička'), `the role updates: ${t}`);
});
