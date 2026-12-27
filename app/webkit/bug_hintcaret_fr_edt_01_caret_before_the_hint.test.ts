// Owner's report of 2026-12-27 (Mac): after the text of a paragraph is deleted, the caret is drawn after the hint
// `Type here` instead of at the start of the empty line (FR-EDT-01 AC-9). The hint comes into the paragraph after the
// deletion, and WebKit keeps drawing the caret at the paragraph's line break, which the hint had pushed to the right.
// The page's selection reads the same in both cases, so the test looks at the drawn caret, painted red.
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { E, block, editorBody, eventually, must, openEditor } from './editor-helpers';

test.use({ timezoneId: 'Europe/Prague' });

/** The drawn caret's distance in CSS px from the left edge of `p`; null while it isn't drawn (it blinks). */
async function drawnCaret(page: Page, p: Locator): Promise<number | null> {
  const box = (await p.boundingBox())!;
  const left = Math.floor(box.x) - 4;
  const png = await page.screenshot({ caret: 'initial', scale: 'css', clip: { x: left, y: box.y, width: 300, height: box.height } });
  const x = await page.evaluate(async (bytes) => {
    const img = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < c.width; i++) for (let j = 0; j < c.height; j++) {
      const k = (j * c.width + i) * 4;
      if (d[k] > 200 && d[k + 1] < 90 && d[k + 2] < 90) return i;
    }
    return null;
  }, [...png]);
  return x === null ? null : left + x - box.x;
}

async function mustDrawAtStart(page: Page, n: number, what: string) {
  const p = await must(block(page, n), `block ${n}`);
  assert.ok(await eventually(() => p.getByText('Type here').count(), (c) => c === 1, 2000), `${what}: the hint is shown`);
  const x = await eventually(() => drawnCaret(page, p), (v) => v !== null, 3000);
  assert.ok(x !== null, `${what}: the caret is drawn`);
  assert.ok(Math.abs(x!) <= 3, `${what}: the caret is at the start of the line, not after the hint (${x} px from it)`);
}

test('bug_hintcaret_fr_edt_01_deleting_a_paragraphs_text_leaves_the_caret_before_the_hint', async ({ page }) => {
  await openEditor(page, E.prazdna);
  await page.addStyleTag({ content: '.ProseMirror { caret-color: rgb(255, 0, 0) !important; }' });
  await editorBody(page).first().click();
  await page.keyboard.type('První');
  await page.keyboard.press('Enter');
  await mustDrawAtStart(page, 2, 'a new paragraph');
  await page.keyboard.type('ab');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await mustDrawAtStart(page, 2, 'after Backspace');
});

test('bug_hintcaret_fr_edt_01_deleting_the_whole_note_leaves_the_caret_before_the_hint', async ({ page }) => {
  await openEditor(page, E.prazdna);
  await page.addStyleTag({ content: '.ProseMirror { caret-color: rgb(255, 0, 0) !important; }' });
  await editorBody(page).first().click();
  await page.keyboard.type('První');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await mustDrawAtStart(page, 1, 'after ⌘A ⌫');
});
