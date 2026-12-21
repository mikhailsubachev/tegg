// FR-CAP-04 AC-11 at L5 (docs/acceptance/capture.md): a runtime `quick-note.yml` saying `review: locked` counts as on.
// This behaviour already holds before the slice, so the file is kept out of the red commit (TS-I1) and committed with the
// implementation. Interface docs/contracts/ms5-capture.md §18. Written from the ACs and the contract only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { creates, inboxVault, seen, sleep, startCapture, typeInCapture } from './capture-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const QN_YML = '.tegg/types/quick-note.yml';
const setReview = (text: string | undefined, v: string) => {
  assert.ok(text && /^review: .*$/m.test(text), 'setup: the type file has a review line');
  return text!.replace(/^review: .*$/m, `review: ${v}`);
};
async function saveWithKeys(page: import('@playwright/test').Page) {
  await page.keyboard.press('Meta+Enter');
  await sleep(250);
}
test('fr_cap_04_ac11_locked_counts_as_on', async ({ page }) => {
  const core = await startCapture(page, { vault: inboxVault((f) => { f[QN_YML] = setReview(f[QN_YML], 'locked'); }) });
  await typeInCapture(page, 'Zamčená poznámka');
  assert.ok(await seen(page.getByText('Lands in the Inbox · unreviewed', { exact: true }), 1000), '`Lands in the Inbox · unreviewed`');
  await saveWithKeys(page);
  const c = await creates(core);
  assert.equal(c.length, 1, 'one capture_create');
  assert.match(c[0].text, /^review: unreviewed {0,2}$/m, 'review: unreviewed (a new header\'s lines end with two spaces, standard-markdown-writing §2)');
  assert.ok(!(await core.writesTo()).includes(QN_YML), 'quick-note.yml is not written');
});
