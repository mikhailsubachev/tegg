// The owner's feedback on 0.17.1 (FR-EDT-07 AC-34, D-3325; docs/acceptance/note-header.md): on the Mac the review state
// has its control at the top of the note, so the Properties have no `Review` row. L5 (WebKit, the fake core).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { start } from './helpers';
import { eventually, main, must, nonReadCalls, otherProps, props, typeFile, typesVault } from './types-helpers';

const PATH = 'Pages/Prostá.md';

async function open(page: Page, typeLine: string, noteLine: string) {
  const vault = typesVault((f) => {
    const p = typeFile('page');
    assert.match(f[p], /^attributes: \[\]$/m, 'setup: Page has no own properties');
    f[p] = f[p].replace(/^attributes:/m, `${typeLine}attributes:`);
    f[PATH] = `---\nid: 01JB0T0000000000000000N778\ntype: page\ntitle: Prostá\n${noteLine}created: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-01T08:00:00+02:00\n---\nText.\n`;
  });
  await page.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, `note/${PATH}`);
  const core = await start(page, { vault, last: null });
  await must(main(page).getByRole('textbox', { name: 'Note body', exact: true }), 'the note is open', 8000);
  return core;
}
const onTop = (page: Page, name: string) => main(page).getByRole('checkbox', { name, exact: true });
const reviewRow = (page: Page) => props(page).getByRole('combobox', { name: 'Review', exact: true });

test('fr_edt_07_ac34_no_review_row_beside_the_control_on_top', async ({ page }) => {
  const core = await open(page, '', 'review: reviewed\n');
  await must(onTop(page, 'Reviewed'), 'the review control at the top');
  await must(props(page), 'region Properties (Aliases, Source)');
  assert.equal(await eventually(() => reviewRow(page).count(), (n) => n === 0, 2000), 0, 'no Review row');
  assert.equal(await otherProps(page).count(), 0, 'and not under Other properties');
  assert.deepEqual(await nonReadCalls(core), [], 'nothing is written');
  // Hidden on the type, as the owner had it: no `Other properties (1)`, and no empty Properties link either (AC-33).
  const hidden = await page.context().newPage();
  await open(hidden, 'hidden: [review]\nremoved: [aliases, source]\n', 'review: unreviewed\n');
  await must(onTop(hidden, 'Mark reviewed'), 'the review control at the top');
  assert.equal(await eventually(() => props(hidden).count(), (n) => n === 0, 2000), 0, 'no region Properties');
  // A value the control can't show stays visible.
  const odd = await page.context().newPage();
  await open(odd, '', 'review: maybe\n');
  const text = (await (await must(props(odd), 'region Properties')).innerText()).replace(/\s+/g, ' ');
  assert.ok(text.includes('Review') && text.includes('maybe'), `an unknown value keeps its row: ${text}`);
});
