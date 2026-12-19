// Issue #107, the other half: ⌘↓ was still left to WebKit, so right after a focus ProseMirror could put the caret back
// where it was (seen as the flake of fr_lnk_01_ac10). The key is sent here in the same task as the focus; WebKit moves no
// caret for a script's key event, so only the editor's own handling can.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { B, editorBody, eventually, fileText, linksVault, must, openLinks } from './links-helpers';

test.use({ timezoneId: 'Europe/Prague' });

test('bug_107_fr_edt_01_cmd_down_right_after_the_focus_goes_to_the_end', async ({ page }) => {
  const core = await openLinks(page, B.osamela);
  const body = editorBody(page);
  await must(body.getByText('Na tuto stránku nic neodkazuje.'), 'the paragraph', 5000);
  const before = (await fileText(core, B.osamela)) ?? '';
  await body.evaluate((el: HTMLElement) => {
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', metaKey: true, bubbles: true, cancelable: true }));
  });
  await page.keyboard.type('X');
  const t = (await eventually(() => fileText(core, B.osamela), (x) => (x ?? '').includes('X'), 4000)) ?? '';
  const bodyOf = (x: string) => x.split('---\n').slice(2).join('---\n').trimEnd(); // saving stamps `modified`
  assert.equal(bodyOf(t), `${bodyOf(before)}X`, 'X is typed at the end of the note');
});

test('bug_107_fr_edt_01_cmd_down_stays_out_of_a_folded_callout_at_the_end', async ({ page }) => {
  const vault = linksVault();
  vault.files[B.osamela] = `${vault.files[B.osamela].trimEnd()}\n\n> [!tip]- Sbalený\n> Skrytý text.\n`;
  const core = await openLinks(page, B.osamela, { vault });
  // The caret of a note just opened is at its end, which opens the callout (D-1660): fold it with the caret elsewhere.
  await (await must(editorBody(page).getByText('Na tuto stránku nic neodkazuje.'), 'the paragraph', 5000)).click();
  await (await must(page.getByRole('button', { name: 'Collapse Sbalený', exact: true }), 'the fold button')).click();
  await must(page.getByRole('button', { name: 'Expand Sbalený', exact: true }), 'setup: the callout is folded');
  await editorBody(page).focus();
  await page.keyboard.press('Meta+ArrowDown');
  await page.keyboard.type('X');
  const t = (await eventually(() => fileText(core, B.osamela), (x) => (x ?? '').includes('X'), 4000)) ?? '';
  assert.ok(t.includes('Skrytý text.\n') && !t.includes('Skrytý text.X'), `the hidden text is untouched: ${t.slice(-80)}`);
  assert.ok(t.includes('> [!tip]- SbalenýX\n'), `the caret is at the end of the last text that is shown, the title: ${t.slice(-80)}`);
  assert.ok(await page.getByRole('button', { name: 'Expand SbalenýX', exact: true }).isVisible(), 'and the callout stays folded');
});
