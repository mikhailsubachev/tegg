// Issue #107, QA review of the ⌘↓ fix: a note that ends in blocks without text, and one with no text shown at all.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { B, editorBody, eventually, fileText, linksVault, must, openLinks, sleep } from './links-helpers';

test.use({ timezoneId: 'Europe/Prague' });

test('bug_107_fr_edt_01_cmd_down_scrolls_to_the_end_of_a_note_that_ends_in_dividers', async ({ page }) => {
  const vault = linksVault();
  vault.files[B.osamela] = `${vault.files[B.osamela].trimEnd()}\n${'\n---\n'.repeat(80)}`;
  await openLinks(page, B.osamela, { vault });
  const body = editorBody(page);
  await (await must(body.getByText('Na tuto stránku nic neodkazuje.'), 'the paragraph', 5000)).click();
  const last = body.locator('hr').last();
  const inView = () => last.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; });
  assert.equal(await inView(), false, 'setup: the end of the note is below the window');
  await page.keyboard.press('Meta+ArrowDown');
  assert.equal(await eventually(inView, (x) => x, 2000), true, 'the end of the note is in view');
});

test('bug_107_fr_edt_01_cmd_down_never_enters_the_hidden_list_of_a_mindmap', async ({ page }) => {
  const vault = linksVault();
  const head = vault.files[B.osamela].split('---\n').slice(0, 2).join('---\n');
  vault.files[B.osamela] = `${head}---\n> [!mindmap] Mapa\n> - Jedna\n> - Dvě\n`;
  const core = await openLinks(page, B.osamela, { vault });
  const body = editorBody(page);
  await must(body.locator('.mindmap-block.mm-view-map'), 'setup: the map view', 5000);
  await body.focus();
  await page.keyboard.press('Meta+ArrowDown');
  await page.keyboard.type('X');
  await sleep(1500);
  const t = (await fileText(core, B.osamela)) ?? '';
  assert.ok(t.includes('> [!mindmap] Mapa\n> - Jedna\n> - Dvě\n'), `the hidden list is untouched: ${t.slice(-80)}`);
});
