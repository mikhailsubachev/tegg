// QA review of D-3327…D-3332: typing inside a drawn `file:` link changes only the typed text (FR-FMT-07), and a Long
// text with more lines than its field can be read to its end while it shows links (FR-EDT-07 AC-35).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { caretIn, editorBody } from './editor-helpers';
import { control, eventually, fileText, must, noModified, openTypes, props, typesVault } from './types-helpers';

const PAGE = 'Pages/Psaní v odkazu.md';
const LONGTEXT = 'Projekty/Dlouhá poznámka.md';
const head = (type: string, title: string, more = '') => `---\nid: 01JB0Z00000000000000000097\ntype: ${type}\ntitle: ${title}\n${more}created: 2026-10-05T08:00:00+02:00\nmodified: 2026-10-05T08:00:00+02:00\n---\n`;

test('bug_d3327_fr_fmt_07_typing_inside_a_file_link', async ({ page }) => {
  const text = `${head('page', 'Psaní v odkazu')}Viz file:///Users/test/mapa dál.\n\nDruhý file:///Users/test/x konec.\n`;
  const core = await openTypes(page, PAGE, { vault: typesVault((f) => { f[PAGE] = text; }) });
  const link = editorBody(page).locator('a[data-file-url]');
  await must(link, 'the links', 5000);
  await caretIn(page, 1, 'mapa');
  for (const c of ['-', 'č', 'ř', 'a']) await page.keyboard.insertText(c);
  let want = text.replace('mapa dál', 'mapa-čřa dál');
  assert.equal(noModified(await eventually(() => fileText(core, PAGE), (t) => !!t?.includes('mapa-čřa'), 3000)), noModified(want), 'only the typed characters');
  assert.equal(await link.first().getAttribute('data-file-url'), 'file:///Users/test/mapa-čřa', 'the link follows the text');
  // the whole link's text is deleted, then something else is typed there
  await caretIn(page, 2, 'test/x');
  for (let i = 0; i < 'file:///Users/test/x'.length; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('nic');
  want = want.replace('file:///Users/test/x konec', 'nic konec');
  assert.equal(noModified(await eventually(() => fileText(core, PAGE), (t) => !!t?.includes('nic konec'), 3000)), noModified(want), 'no link is left behind');
});

test('bug_d3329_fr_edt_07_long_text_with_a_url_scrolls', async ({ page }) => {
  const lines = Array.from({ length: 14 }, (_, i) => (i === 13 ? '  Poslední https://example.com/konec' : `  Řádek ${i + 1}`)).join('\n');
  await openTypes(page, LONGTEXT, { vault: typesVault((f) => { f[LONGTEXT] = `${head('projekt', 'Dlouhá poznámka', `stav: Běží\npoznámka: |-\n${lines}\n`)}Tělo.\n`; }) });
  const field = control(page, 'textbox', 'Poznámka');
  const l = await must(props(page).getByRole('link', { name: 'https://example.com/konec', exact: true }), 'the link', 5000);
  await field.evaluate((e) => { e.scrollTop = e.scrollHeight; });
  const hit = () => l.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e; });
  assert.equal(await eventually(hit, (x) => x, 1000), true, 'scrolled to the end, the last line\'s link can be clicked');
});
