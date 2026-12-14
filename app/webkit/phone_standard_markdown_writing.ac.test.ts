// Slices SM-2 and SM-3, L5p (projects `phone-webkit`, `phone-chromium`): FR-FMT-14 AC-17 (new text), AC-18 (old text keeps
// its form) and AC-29 (no conversion on the phone) of docs/acceptance/standard-markdown-writing.md; contract
// docs/contracts/standard-markdown-writing.md §4…§6. Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { noModified, swap } from './mindmap-helpers';
import { assertZeroWrites, eventually, fileStateOf, h1Is, main, must, needBody, panel, savedText, setCaret, sleep, startPhone, tap, tapToEdit, type PhoneOptions } from './phone-helpers';
import { ime } from './phone-ime';
import { COMMAND, NOW, PSANI, W, headerFault, needsConvert, oldText, oldVault } from './standard-writing-helpers';

test.use({ timezoneId: 'Europe/Prague' });

/** Types `text` one key at a time, as a keyboard without suggestions sends it. */
const keys = (page: Page, text: string) => ime(page, [...text].map((c) => ({ text: c })));

async function open(page: Page, path: string, title: string, o: Partial<PhoneOptions> = {}) {
  const core = await startPhone(page, { vault: oldVault(), route: `note/${path}`, now: NOW, ...o });
  assert.ok(await h1Is(page, title, 5000), `${title} opens`);
  await needBody(page);
  return core;
}

test('fr_fmt_14_ac17_new_text_uses_standard_forms_on_the_phone', async ({ page }) => {
  for (const [what, text, tapRow, want] of [
    ['[[ and a tap', ' [[Čajo', /^Čajovna/, ' [Čajovna](./Čajovna.md)'],
    ['[[…]] typed in full', ' [[Koupit lístky|nákup]]', null, ' [nákup](../Tasks/Koupit%20lístky.md)'],
    ['a day without a note', ' [[2026-12-20]]', null, ' [2026-12-20](../Daily/2026-12-20.md)'],
  ] as const) {
    const core = await open(page, W.psani, 'Psaní');
    await tapToEdit(page, 'První');
    await setCaret(page, 'První věta.', 'end');
    await keys(page, text);
    if (tapRow) await tap(page, panel(page, 'Link suggestions').getByRole('option').filter({ hasText: tapRow }).first(), `${what}: the row`);
    const want2 = noModified(swap(PSANI, 'První věta.', `První věta.${want}`));
    await savedText(core, W.psani, 4000);
    const t = await eventually(async () => noModified((await core.files())[W.psani.normalize('NFC')]), (x) => x === want2, 3000);
    assert.equal(t, want2, what);
  }
});

test('fr_fmt_14_ac17_a_callout_on_the_phone', async ({ page }) => {
  const core = await open(page, W.psani, 'Psaní');
  await tapToEdit(page, 'Poslední');
  await setCaret(page, 'Poslední věta.', 'end');
  await ime(page, [{ enter: true }, { text: '/callout' }]);
  await tap(page, panel(page, 'Insert block').getByRole('option').filter({ hasText: /^Callout/ }).first(), 'the row Callout');
  await ime(page, [{ text: 'Důležité' }]);
  const want = noModified(PSANI + '\n> **Note: Důležité**  \n');
  const t = await eventually(async () => noModified((await core.files())[W.psani.normalize('NFC')]), (x) => x === want, 5000);
  assert.equal(t, want, 'a callout in the new form');
  assert.equal(headerFault((await core.files())[W.psani.normalize('NFC')]), null, 'the header keeps SM4\'s layout, `modified` too');
});

test('fr_fmt_14_ac18_editing_keeps_the_old_form_on_the_phone', async ({ page }) => {
  const core = await open(page, W.vylet, 'Výlet do Brna');
  await tapToEdit(page, 'Vyzvednout');
  await setCaret(page, 'Vyzvednout', 'end');
  await keys(page, ' určitě [[Zahrada]]');
  const want = noModified(swap(oldText(W.vylet), 'Vyzvednout', 'Vyzvednout určitě [Zahrada](./Zahrada.md)'));
  const t = await eventually(async () => noModified((await core.files())[W.vylet.normalize('NFC')]), (x) => x === want, 5000);
  assert.equal(t, want, 'the typed word and a new link; the callout, the old link beside it, every other block and the header stay');
});

test('fr_fmt_14_ac29_no_question_on_the_phone', async ({ page }) => {
  const core = await open(page, W.vylet, 'Výlet do Brna', { vaultConvert: needsConvert() } as Partial<PhoneOptions>);
  const before = await fileStateOf(core);
  await sleep(5000);
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'no question, whatever the core answers');
  await assertZeroWrites(core, before, 'opening the vault');
  const { desktop, hidden } = await page.evaluate(async () => {
    const phone = await import(/* @vite-ignore */ String('/src/phone/commands.ts'));
    const registry = await import(/* @vite-ignore */ String('/src/shell/registry.ts'));
    const ids = Object.values(registry).flatMap((v) => (Array.isArray(v) ? v : [])).map((c: any) => c?.id);
    return { desktop: ids.includes('vault.convertMarkdown'), hidden: phone.phoneHidden('vault.convertMarkdown') as boolean };
  });
  assert.equal(hidden, true, `the phone hides the command "${COMMAND}" (in the desktop's registry: ${desktop})`);
  await startPhone(page, { vault: oldVault(), route: 'settings/vault', now: NOW });
  await must(main(page), 'the page');
  await sleep(500);
  assert.equal(await page.getByText(COMMAND.replace('…', '')).count(), 0, 'no row in the settings');
});
