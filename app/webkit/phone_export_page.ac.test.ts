// Slice EX-P (docs/contracts/android-export.md §3; FR-EXP-02 AC-18): the print page in the phone's own WebView, where
// `window.TeggExport` stands in for the two commands and nothing of Tauri is there. In Chromium, Android's engine, the
// document is also printed with the paper and margins Kotlin asks for, so a page that runs over shows as one too many.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { dlouha, dotazy, eventually, planZahrady, sirokaMapa, vlozeni, type ExportDoc } from './export-helpers';

/** `PdfPage.MARGIN`, in thousandths of an inch. */
const MARGIN = `${780 / 1000}in`;
const DOCS: [string, () => ExportDoc][] = [['Plán zahrady', planZahrady], ['Vložení', vlozeni], ['Dotazy', dotazy], ['Široká mapa', sirokaMapa], ['Dlouhá', dlouha]];

for (const size of ['a4', 'letter'] as const) {
  for (const [name, doc] of DOCS) {
    test(`fr_exp_02_ac18_the_page_answers_the_phone (${name}, ${size})`, async ({ page, browserName }) => {
      const asked: string[] = [];
      await page.route(/tegg-media\.localhost/, async (r) => { asked.push(r.request().url()); await r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#0b7564"/></svg>' }); });
      await page.addInitScript((input) => {
        const w = window as any;
        w.TeggExport = { input: () => input, ready: (ok: boolean) => { w.__ready = [...(w.__ready ?? []), ok]; } };
      }, JSON.stringify({ doc: doc(), properties: true, page: size }));
      await page.goto('/export.html');
      const ready = await eventually(() => page.evaluate(() => (window as any).__ready ?? []), (r: boolean[]) => r.length > 0, 15_000);
      assert.deepEqual(ready, [true], 'ready once');
      assert.ok(asked.every((u) => u.startsWith('http://tegg-media.localhost/_attachments/')), `images come from the app's own handler: ${asked}`);
      if (name === 'Plán zahrady') assert.equal(asked.length, 2, 'both images are asked for');
      if (browserName !== 'chromium') return;
      const pages = 1 + await page.locator('[data-page-start]').count();
      const pdf = await page.pdf({ format: size === 'a4' ? 'A4' : 'Letter', margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN }, printBackground: true });
      const count = [...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b(?!s)/g)].length;
      assert.equal(count, pages, 'the PDF breaks where the page broke itself, with no page more');
    });
  }
}
