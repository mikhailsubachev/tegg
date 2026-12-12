// QA review of the phone's Menu page (2026-12-12, docs/acceptance/android-menu.md): regressions found before the merge.
// - FR-HIS-01 AC-16: after `Move to trash` the app leaves the note also when Back would first retrace a tab.
// - FR-NAV-03 AC-22 (D-3121): the Menu page is the root also when the user navigates before the last note is restored.
// - FR-NAV-03 AC-23 (D-3123): an outline jump that Back undid doesn't move the Note tab's place later.
// - FR-SRC-03 AC-23: the Tags sheet lists every tag, and removing one doesn't bring the keyboard up.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { addHromada, pageVault } from './search-page-helpers';
import { PE, PH, barButton, backButton, bottomBar, editVault, EDIT_NOW, eventually, mainName, moreButton, must, needBody, sleep, startPhone, systemBack } from './phone-helpers';
import { openNote, outlineItems, panelScroll, scrollPanel, selectedIs, startTabs, tapTab } from './phone-tabs-helpers';

const isMenu = async (page: Parameters<typeof mainName>[0]) => (await eventually(() => mainName(page), (n) => n === 'Menu', 3000)) === 'Menu';

test('bug_menuqa_fr_his_01_trash_leaves_the_note_after_tab_steps', async ({ page }) => {
  await startPhone(page, { vault: editVault(), route: `note/${PE.psani}`, now: EDIT_NOW });
  await needBody(page, 'Psaní');
  await tapTab(page, 'links');
  await tapTab(page, 'note');
  await (await must(moreButton(page), 'More actions')).click();
  await (await must(page.getByRole('menuitem', { name: 'Move to trash' }), 'Move to trash')).click();
  assert.ok(await isMenu(page), 'the trashed note is left, not its Links tab shown');
});

test('bug_menuqa_fr_nav_03_menu_is_the_root_after_an_early_navigation', async ({ page }) => {
  await startPhone(page, {
    last: { path: PH.mapa, id: null },
    wait: 'none',
    beforeGoto: async () => {
      await page.addInitScript(() => {
        const x = (window as any).__teggFake;
        if (!x) return;
        const answer = x.handlers.vault_last;
        x.handlers.vault_last = (a: unknown) => new Promise((r) => setTimeout(() => r(answer(a)), 1500));
      });
    },
  });
  await must(bottomBar(page), 'the bottom bar before the last note is restored', 5000);
  await (await must(barButton(page, 'Today'), 'Today')).click();
  await sleep(2500);
  await must(backButton(page), 'Back on the page opened early');
  assert.equal(await systemBack(page), 'handled', 'one Back');
  assert.ok(await isMenu(page), 'shows the Menu page');
  assert.equal(await systemBack(page), 'background', 'and the next leaves the app');
});

test('bug_menuqa_fr_nav_03_undone_outline_jump_keeps_the_note_place', async ({ page }) => {
  await startTabs(page, { fixture: 'outline', route: 'search' });
  await openNote(page, 'Plán offsitu 2026');
  await scrollPanel(page, 'note', { to: 40 });
  await tapTab(page, 'links');
  await tapTab(page, 'outline');
  await (await must(outlineItems(page).filter({ hasText: /^Den 2$/ }).first(), 'the row Den 2')).click();
  assert.ok(await selectedIs(page, 'note'), 'the jump selects Note');
  await sleep(300);
  await systemBack(page);
  assert.ok(await selectedIs(page, 'outline'), 'Back: Outline');
  await systemBack(page);
  assert.ok(await selectedIs(page, 'links'), 'Back: Links');
  await tapTab(page, 'note');
  const there = await scrollPanel(page, 'note', { to: 200 });
  assert.ok(there > 100, `setup: scrolled on (${there})`);
  await sleep(200);
  await tapTab(page, 'graph');
  await systemBack(page);
  assert.ok(await selectedIs(page, 'note'), 'Back: Note');
  await sleep(300);
  const got = await panelScroll(page, 'note');
  assert.ok(Math.abs(got - there) <= 1, `the Note tab where it was left (${there}, got ${got})`);
});

test('bug_menuqa_fr_src_03_tags_sheet_lists_all_tags_without_the_keyboard', async ({ page }) => {
  const names = Array.from({ length: 20 }, (_, i) => `štítek${String(i + 1).padStart(2, '0')}`);
  const vault = pageVault((f) => { addHromada(f); f['Pages/Štítky.md'] = `---\nid: 01JA0S0000000000000000S0Q1\ntype: page\ntitle: Štítky\ntags: [${names.join(', ')}]\n---\nText.\n`; });
  await startPhone(page, { vault, route: 'search', now: '2026-10-14T12:00:00+02:00' });
  await (await must(page.locator('[data-command="search.tags"]'), 'the chip Tags')).click();
  const sheet = await must(page.getByRole('dialog', { name: 'Tags' }), 'the sheet Tags');
  const options = await eventually(() => sheet.getByRole('option').count(), (n) => n >= 20, 2000);
  assert.ok(options >= 20, `every tag is listed (${options})`);
  await sheet.getByRole('option').first().click();
  const inField = () => sheet.getByRole('combobox').evaluate((e) => e === document.activeElement);
  assert.equal(await inField(), false, 'choosing a tag leaves the field unfocused');
  await sheet.locator('.tf-chip-remove').first().click();
  assert.equal(await inField(), false, 'removing one too');
});
