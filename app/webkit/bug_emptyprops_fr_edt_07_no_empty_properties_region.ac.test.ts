// The owner's feedback on 0.17.0 (FR-EDT-07 AC-33, D-3322): since tags and dates left the panel (slice NH), a note whose
// type has no properties showed the link `Properties` with nothing under it. L5 (WebKit, the fake core).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { start } from './helpers';
import { eventually, main, must, nonReadCalls, otherProps, props, typeFile, typesVault } from './types-helpers';

const PATH = 'Pages/Prostá.md';
const note = (line = '') => `---\nid: 01JB0T0000000000000000N777\ntype: page\ntitle: Prostá\n${line}tags: [x]\ncreated: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-01T08:00:00+02:00\n---\nText.\n`;

async function open(page: Page, typeLine: string, noteLine = '') {
  const vault = typesVault((f) => {
    const p = typeFile('page');
    assert.match(f[p], /^attributes: \[\]$/m, 'setup: Page has no own properties');
    f[p] = f[p].replace(/^attributes:/m, `${typeLine}attributes:`);
    f[PATH] = note(noteLine);
  });
  await page.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, `note/${PATH}`);
  const core = await start(page, { vault, last: null });
  await must(main(page).getByRole('textbox', { name: 'Note body', exact: true }), 'the note is open', 8000);
  return core;
}

test('fr_edt_07_ac33_no_properties_region_without_rows', async ({ page }) => {
  const core = await open(page, 'removed: [aliases, source]\n');
  const n = await eventually(() => props(page).count(), (c) => c === 0, 2000);
  assert.equal(n, 0, 'no region Properties');
  assert.equal(await otherProps(page).count(), 0, 'no Other properties button');
  // ⏎ in the title still leads to the body, and typing there works.
  await (await must(main(page).getByRole('textbox', { name: 'Title', exact: true }), 'the title')).click();
  await page.keyboard.press('Enter');
  const inBody = await eventually(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''), (a) => a === 'Note body', 2000);
  assert.equal(inBody, 'Note body', '⏎ in the title goes to the body');
  assert.deepEqual(await nonReadCalls(core), [], 'nothing is written');
  // With another value or a row the region is there as before.
  const other = await page.context().newPage();
  await open(other, 'removed: [aliases, source]\n', 'nálada: dobrá\n');
  await must(props(other), 'region Properties');
  assert.equal((await (await must(otherProps(other), 'Other properties (n)')).innerText()).trim(), 'Other properties (1)');
  const second = await page.context().newPage();
  await open(second, '');
  await must(props(second), 'region Properties with Aliases and Source');
});
