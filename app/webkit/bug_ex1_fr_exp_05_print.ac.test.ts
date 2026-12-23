// Slice EX-1 (FR-EXP-05 AC-3, AC-4): two faults seen in the first PDFs. A code block that went on over a page began with an empty
// line there, and a table with one long cell squeezed its short column until the heading broke between letters.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { noteOf, openPrint, paper } from './export-helpers';

test('bug_ex1_fr_exp_05_code_goes_on_without_an_empty_line', async ({ page }) => {
  const code = Array.from({ length: 150 }, (_, i) => (i % 7 === 3 ? '' : `řádek ${i + 1}`)).join('\n');
  await openPrint(page, noteOf(`\`\`\`txt\n${code}\n\`\`\`\n`));
  const parts = await paper(page).locator('pre').evaluateAll((l) => l.map((e) => e.textContent ?? ''));
  assert.ok(parts.length > 2, `setup: over several pages: ${parts.length}`);
  assert.equal(parts.join(''), code, 'nothing is lost or added');
  for (const p of parts.slice(0, -1)) assert.ok(p.endsWith('\n'), 'the line break stays with its line');
});

test('bug_ex1_fr_exp_05_a_short_column_keeps_its_words', async ({ page }) => {
  await openPrint(page, noteOf(`| Klíč | Text |\n| --- | --- |\n| a | ${Array.from({ length: 200 }, (_, i) => `slovo${i}`).join(' ')} |\n`));
  const lines = await paper(page).locator('th').first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; });
  assert.equal(lines, 1, 'the heading is on one line');
});
