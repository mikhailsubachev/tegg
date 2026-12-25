// Found while reading the code for pull request 271 (FR-FMT-09 AC-4, FR-DLY-08 AC-1, AC-3; D-3225): in a vault whose daily
// notes have another file name (`daily-format: DD.MM.YYYY`), the `@` list wrote `[2026-10-20](../Daily/2026-10-20.md)` for
// a day without a note, a path that note would never get. The link has to stay `[[2026-10-20]]`, as a typed one does.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { D, caretAtEnd, dailyVault, eventually, fileWhen, flat, linkSuggestions, longDate, must, mustBeOn, startDaily, swap } from './daily-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const FORMAT = (f: Record<string, string>) => { f['.tegg/vault.yml'] = swap(f['.tegg/vault.yml'], 'daily-format: YYYY-MM-DD', 'daily-format: DD.MM.YYYY'); };
const START = 'Kolize [[2026-10-16]]. ';

async function open(page: Page, edit: (f: Record<string, string>) => void) {
  const core = await startDaily(page, { vault: dailyVault(edit), at: D.zminky, region: 'en' });
  await mustBeOn(page, 'Zmínky', 'landing', 5000);
  return core;
}
async function mention(page: Page, query: string) {
  await caretAtEnd(page);
  await page.keyboard.type(` @${query}`);
  const rows = async () => (await (await must(linkSuggestions(page), 'listbox "Link suggestions"')).getByRole('option').allInnerTexts()).map(flat);
  assert.ok((await eventually(rows, (o) => o.length > 0, 1500)).length > 0, 'the list has rows');
}
type Core = Awaited<ReturnType<typeof startDaily>>;
async function savedAs(core: Core, link: string) {
  const t = await fileWhen(core, D.zminky, (x) => !!x && !x.includes('@') && x.split(START)[1]?.startsWith('['), 3000);
  assert.equal(t?.split(START)[1]?.split('\n')[0], link, 'the inserted link');
}

test('bug_ac271_fr_fmt_09_ac4_a_typed_date_without_a_note_stays_a_wikilink', async ({ page }) => {
  const core = await open(page, FORMAT);
  await mention(page, '2026-10-20');
  await page.keyboard.press('Enter');
  await savedAs(core, '[[2026-10-20]]');
});

test('bug_ac271_fr_fmt_09_ac4_a_picked_date_without_a_note_stays_a_wikilink', async ({ page }) => {
  const core = await open(page, FORMAT);
  await mention(page, 'Ko');
  await (await must(linkSuggestions(page).getByRole('option', { name: 'Pick a date…', exact: true }), 'row Pick a date…')).click();
  const picker = page.getByRole('dialog', { name: 'Pick date', exact: true });
  await (await must(picker.getByRole('grid').getByRole('button', { name: longDate('2026-10-20', 'en'), exact: true }), 'day 20')).click();
  await savedAs(core, '[[2026-10-20]]');
});

test('bug_ac271_fr_fmt_09_ac4_a_day_with_a_note_gets_that_notes_path', async ({ page }) => {
  const core = await open(page, (f) => {
    FORMAT(f);
    f['Daily/20.10.2026.md'] = '---\nid: 01JBAC271000000000000000D1\ntype: daily-note\ntitle: "2026-10-20"\ndate: 2026-10-20\ncreated: 2026-10-10T08:00:00+02:00\nmodified: 2026-10-10T08:00:00+02:00\n---\nText.\n';
  });
  await mention(page, '2026-10-20');
  await page.keyboard.press('Enter');
  await savedAs(core, '[2026-10-20](../Daily/20.10.2026.md)');
});

test('bug_ac271_fr_dly_08_ac1_the_usual_file_name_keeps_the_standard_link', async ({ page }) => {
  const core = await open(page, () => {});
  await mention(page, '2026-10-20');
  await page.keyboard.press('Enter');
  await savedAs(core, '[2026-10-20](../Daily/2026-10-20.md)');
});
