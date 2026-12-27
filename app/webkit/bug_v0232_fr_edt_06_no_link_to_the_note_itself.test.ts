// The owner, 2026-12-27: "when using @ the object should not offer to link to itself" (FR-EDT-06 AC-1, AC-8, AC-11; D-3595).
// With an empty query the note just edited is the most recent one, so the list started with the open note itself.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { E, caretIn, linkSuggestions, must, openEditor } from './editor-helpers';
import { P, control, eventually, openTypes } from './types-helpers';

/** The titles listed once the row `wait` shows (the list keeps the last query's rows until the new answer comes). */
async function rows(page: Page, wait: string): Promise<string[]> {
  const lb = await must(linkSuggestions(page), 'listbox "Link suggestions"');
  const read = async () => (await lb.getByRole('option').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  const got = await eventually(read, (o) => o.some((x) => x.startsWith(wait)), 2000);
  assert.ok(got.some((x) => x.startsWith(wait)), `the row ${wait} shows: ${got.join(' | ')}`);
  return got;
}

for (const [name, trigger] of [['at', '@'], ['brackets', '[[']] as const) {
  test(`bug_v0232_fr_edt_06_ac8_${name}_does_not_list_the_open_note`, async ({ page }) => {
    await openEditor(page, E.dvojnikP);
    await caretIn(page, 0);
    await page.keyboard.press('Enter');
    await page.keyboard.type(trigger);
    // An empty query lists every note by recency: the other Dvojník is there, the open one (a Page) isn't.
    const all = (await rows(page, 'Dvojník')).filter((x) => x.startsWith('Dvojník'));
    assert.deepEqual(all.map((x) => x.includes('Quick Note')), [true], `only the other Dvojník: ${all.join(' | ')}`);
    await page.keyboard.type('Dvojník');
    const named = (await rows(page, 'Create "Dvojník"')).filter((x) => x.startsWith('Dvojník'));
    assert.deepEqual(named.map((x) => x.includes('Quick Note')), [true], `only the other Dvojník by name: ${named.join(' | ')}`);
  });
}

test('bug_v0232_fr_edt_06_ac11_a_text_property_does_not_list_its_own_note', async ({ page }) => {
  await openTypes(page, P.porada);
  const f = await must(control(page, 'textbox', 'Místo'), 'panel textbox Místo');
  await f.click();
  await page.keyboard.type('@Porada');
  const got = await rows(page, 'Create "Porada"');
  assert.ok(!got.some((x) => x.startsWith('2026-10-07 Porada')), `the note itself isn't listed: ${got.join(' | ')}`);
});
