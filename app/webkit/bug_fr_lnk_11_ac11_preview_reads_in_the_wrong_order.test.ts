// QA review of the live-update fix (R1, R2): an open preview stayed wrong when two changes came close together, or when
// its first read answered after a newer one.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { PV, ZONE, clickToPreview, eventually, fileText, flat, needOdkazyLink, nfc, previewPath, previews, sleep, startPreviews, swap } from './previews-helpers';

test.use({ timezoneId: ZONE });

const janaRole = async (page: Page) => flat(await previews(page).first().innerText().catch(() => ''));

test('bug_fr_lnk_11_ac11_a_rename_is_followed_when_a_type_file_changes_right_after_it', async ({ page }) => {
  const core = await startPreviews(page, { at: PV.odkazy });
  await clickToPreview(page, await needOdkazyLink(page, 'Hlavní'), 'Rozpočet 2027', 'a click on Rozpočet 2027');
  const type = '.tegg/types/page.yml';
  const text = await fileText(core, type);
  assert.ok(text, `setup: ${type}`);
  await core.renameFile(PV.rozpocet, 'Pages/Rozpočet 2028.md');
  await core.setFile(type, `${text!.trimEnd()}\n# poznámka\n`);
  const want = nfc('Pages/Rozpočet 2028.md');
  await eventually(() => previewPath(previews(page)), (x) => x === want, 3000);
  await sleep(700);
  assert.equal(await previewPath(previews(page)), want, 'the preview follows the renamed file');
  assert.ok(!(await janaRole(page)).includes('moved or deleted'), 'and is not shown as gone');
});

test('bug_fr_lnk_11_ac11_a_late_first_read_never_replaces_a_newer_one', async ({ page }) => {
  const core = await startPreviews(page, { at: PV.odkazy });
  const link = await needOdkazyLink(page, 'Osoby', 0);
  await page.evaluate((jana) => {
    const i = (window as any).__TAURI_INTERNALS__;
    const invoke = i.invoke;
    let held = false;
    i.invoke = async (cmd: string, args: any, o: any) => {
      const r = invoke(cmd, args, o);
      if (cmd === 'embed_load' && !held && JSON.stringify(args).normalize('NFC').includes(jana)) { held = true; await r; await new Promise((f) => setTimeout(f, 1800)); (window as any).__LATE__ = true; }
      return r;
    };
  }, nfc(PV.jana));
  await link.click();
  await sleep(500);
  await core.setFile(PV.jana, swap(await fileText(core, PV.jana), 'role: Analytička', 'role: Vedoucí analytička'));
  await eventually(() => page.evaluate(() => (window as any).__LATE__ === true), (x) => x, 5000);
  await sleep(400);
  const t = await janaRole(page);
  assert.ok(t.includes('Role Vedoucí analytička'), `the newer role stays: ${t}`);
});
