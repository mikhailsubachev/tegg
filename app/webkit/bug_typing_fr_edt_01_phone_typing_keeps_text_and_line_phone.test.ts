// The owner's recording of 2026-12-25 (Android, 0.23.0), two bugs of the phone's editor (FR-EDT-01 AC-16, AC-19; T1):
// - The first word of a paragraph, replaced by the keyboard (autocorrect on Space), was lost and the keyboard closed.
//   When a composition is emptied for a moment, the paragraph is empty and its hint `Type here` was put into it while
//   Chrome was still handling the input; Chrome then dropped the page's selection, so the replacement had nowhere to go
//   (or went to the start of the note).
// - A tap in the gap between two blocks put the editor's selection between them, outside any text: the hint was missing,
//   and the next Backspace selected the whole block above.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, bodyFocused, caretInfo, editVault, eventually, isChromium, keyboard, needBody, noteBody, savedText, setCaret, sleep, startPhone, type PhoneHandle } from './phone-helpers';
import { ime, type ImeStep } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

const PATH = 'Pages/Rychlá.md';
const HEAD = '---\nid: 01JBAN3000000000000000Q001\ntype: page\ntitle: Rychlá\ncreated: 2026-10-14T08:00:00+02:00\nmodified: 2026-10-14T08:00:00+02:00\n---\n';
const open = async (page: Page, body: string): Promise<PhoneHandle> => {
  const core = await startPhone(page, { vault: editVault((f) => { f[PATH] = HEAD + body; }), route: `note/${PATH}`, now: EDIT_NOW });
  await needBody(page, 'Rychlá');
  return core;
};
const bodyOf = (t: string | null) => (t ?? '').split('---\n').slice(2).join('---\n');
const hint = (page: Page) => noteBody(page).getByText('Type here');
/** The page's selection is inside the body (Android closes the keyboard when it isn't). */
const selectionInBody = (page: Page) => page.evaluate(() => {
  const s = getSelection();
  const body = document.querySelector('[role="textbox"][aria-label="Note body"]');
  return !!s && s.rangeCount > 0 && !!body && body.contains(s.focusNode);
});

const REPLACED: { what: string; steps: ImeStep[]; empty: number }[] = [
  { what: 'the composition emptied, then committed', steps: [{ compose: 'V' }, { compose: 'Ve' }, { compose: 'Veh' }, { compose: '' }, { commit: 'Běh ' }], empty: 4 },
  { what: 'the word deleted, then inserted', steps: [{ compose: 'Veh' }, { finish: true }, { deleteSurrounding: { before: 3, after: 0 } }, { text: 'Běh ' }], empty: 3 },
];
for (const [i, c] of REPLACED.entries()) {
  test(`bug_typing_fr_edt_01_a_replaced_first_word_is_kept_${i + 1}`, async ({ page }) => {
    const core = await open(page, 'První\n\nDruhý\n');
    await setCaret(page, 'Druhý', 'end');
    await keyboard(page, true);
    await ime(page, [{ enter: true }]);
    assert.ok(await eventually(() => hint(page).count(), (n) => n === 1, 1000), `${c.what}: the hint in the new paragraph`);
    await ime(page, c.steps.slice(0, c.empty));
    assert.ok(await selectionInBody(page), `${c.what}: the emptied paragraph keeps the page's selection`);
    assert.ok(await bodyFocused(page), `${c.what}: the body keeps the focus`);
    // Chrome ends a composition that is emptied; WebKit's emulated one stays open, and the hint waits for its end.
    if (isChromium(page)) assert.ok(await eventually(() => hint(page).count(), (n) => n === 1, 1000), `${c.what}: the hint is back in the emptied paragraph`);
    assert.ok(await selectionInBody(page), `${c.what}: the hint's return keeps the selection`);
    await ime(page, c.steps.slice(c.empty));
    assert.equal(bodyOf(await savedText(core, PATH)), 'První\n\nDruhý\n\nBěh\n', `${c.what}: the replacement is saved where the word was`);
    const caret = await caretInfo(page);
    assert.equal(caret.block, 'Běh', `${c.what}: the caret is in that paragraph (${JSON.stringify(caret)})`);
  });
}

test('bug_typing_fr_edt_01_a_replaced_first_word_of_an_empty_note_is_kept', async ({ page }) => {
  const core = await open(page, '');
  const box = (await noteBody(page).boundingBox())!;
  await page.touchscreen.tap(box.x + 20, box.y + 10);
  assert.ok(await eventually(() => bodyFocused(page), (v) => v, 1000), 'a tap places the caret');
  await keyboard(page, true);
  await ime(page, [{ compose: 'Veh' }, { compose: '' }]);
  assert.ok(await selectionInBody(page), 'the emptied note keeps the page\'s selection');
  await ime(page, [{ commit: 'Běh ' }]);
  assert.equal(bodyOf(await savedText(core, PATH)), 'Běh\n', 'the replacement is saved');
});

// A reload (sync brought a newer version) makes the editor's plugins anew, after the phone's own input listeners, which
// stop the events they handle: the hint must still wait then (QA review of 2026-12-25). The event is dispatched, as the
// test IME sends a Backspace key in Chromium.
test('bug_typing_fr_edt_01_the_hint_waits_after_a_reload', async ({ page }) => {
  const core = await open(page, 'První\n\nDruhý\n');
  await core.setFile(PATH, `${HEAD}Běh\n`);
  assert.ok(await eventually(() => noteBody(page).innerText(), (t) => t.trim() === 'Běh', 5000), 'the note is reloaded');
  await setCaret(page, 'Běh', 'end');
  await keyboard(page, true);
  const saw = await noteBody(page).evaluate((d) => {
    getSelection()!.selectAllChildren(d.querySelector('p')!);
    const kept = d.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true, composed: true }));
    return { handled: !kept, text: d.querySelector('p')!.textContent, hints: d.querySelectorAll('.editor-hint').length };
  });
  assert.deepEqual(saw, { handled: true, text: '', hints: 0 }, 'the word is deleted, and no hint is drawn while the keyboard\'s event is handled');
  assert.ok(await eventually(() => hint(page).count(), (n) => n === 1, 1000), 'the hint comes after it');
  assert.ok(await selectionInBody(page), 'the page\'s selection stays in the body');
  await ime(page, [{ text: 'Skok ' }]);
  assert.equal(bodyOf(await savedText(core, PATH)), 'Skok\n', 'the replacement is saved');
});

test('bug_typing_fr_edt_01_a_tap_between_blocks_puts_the_caret_into_text', async ({ page }) => {
  const core = await open(page, 'První\n\nDruhý\n\nTřetí\n');
  const rects = await noteBody(page).locator('p').evaluateAll((ps) => ps.map((p) => { const r = p.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom }; }));
  const gap = rects[1].top - rects[0].bottom;
  assert.ok(gap >= 4, `the blocks have a gap (${gap} px)`);
  for (let y = 1; y < gap; y++) {
    await page.touchscreen.tap(rects[0].left + 20, rects[0].bottom + y);
    await sleep(700); // fixed-wait: two taps closer than this are a double tap, which selects a word
    const caret = await caretInfo(page);
    assert.ok(caret.inBody && caret.collapsed, `${y} px into the gap: a caret (${JSON.stringify(caret)})`);
    // What the editor itself holds, not only what the browser draws.
    const parent = await noteBody(page).evaluate((d) => { const s = (d as any).editor.state.selection; return { inText: s.$from.parent.isTextblock, empty: s.empty }; });
    assert.deepEqual(parent, { inText: true, empty: true }, `${y} px into the gap: the editor's caret is inside a block's text`);
  }
  await setCaret(page, 'Třetí', 'end');
  await sleep(700); // fixed-wait: not a double tap with the last one
  await page.touchscreen.tap(rects[0].left + 20, (rects[0].bottom + rects[1].top) / 2);
  await sleep(200); // fixed-wait: the tap's correction has run
  const before = await caretInfo(page);
  await keyboard(page, true);
  await ime(page, [{ backspace: true }]);
  const after = await noteBody(page).evaluate((d) => (d as any).editor.state.selection.empty);
  assert.equal(after, true, 'Backspace selects no block');
  const want = before.offset === 0 ? 'PrvníDruhý\n\nTřetí\n' : `${'První'.slice(0, before.offset - 1)}${'První'.slice(before.offset)}\n\nDruhý\n\nTřetí\n`;
  assert.equal(bodyOf(await savedText(core, PATH)), want, `Backspace acts at the caret (${JSON.stringify(before)})`);
});
