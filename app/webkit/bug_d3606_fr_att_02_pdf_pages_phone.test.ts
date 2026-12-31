// D-3606, FR-ATT-02 (docs/acceptance/trash-media.md): what the QA review of the PDF pages found, on the phone's layout.
// - AC-3: the place in the PDF stays when the width changes (the phone is turned), not only on zoom;
// - AC-4: a PDF whose worker can't start says so instead of `Opening the PDF…` for ever, and one broken page doesn't
//   take the others with it.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { buildPdf, centreOn, mustBeDrawn, pageImg, regionOf, scrollerOf, withPdf } from './pdf-pages-helpers';
import { eventually, must, startPhone } from './phone-helpers';
import { NOW, tmVault } from './trash-media-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const open = (page: Page, bytes: Buffer, count: number) => startPhone(page, { vault: tmVault(withPdf(bytes, count)), route: 'note/PDFs/Rozpočet.md', now: NOW });
const middle = (page: Page) => scrollerOf(page).evaluate((s) => {
  const b = s.getBoundingClientRect();
  const y = b.top + s.clientTop + s.clientHeight / 2;
  const p = [...s.querySelectorAll('.pdf-page')].find((e) => { const r = e.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
  const r = p?.getBoundingClientRect();
  return r ? { page: Number(p!.getAttribute('data-page')), part: (y - r.top) / r.height } : null;
});

test('bug_d3606_fr_att_02_turning_the_phone_keeps_the_place', async ({ page }) => {
  await open(page, buildPdf(30), 30);
  await must(pageImg(page, 1, 30), 'Page 1 of 30', 10_000);
  await mustBeDrawn(page, 1, 'at the start');
  await centreOn(page, 20, 0.5, 0.4);
  await mustBeDrawn(page, 20, 'scrolled');
  const width = () => pageImg(page, 20, 30).evaluate((e) => e.getBoundingClientRect().width);
  const first = await width();
  for (const [size, wider] of [[{ width: 600, height: 915 }, true], [{ width: 412, height: 915 }, false]] as const) {
    const was = await width();
    await page.setViewportSize(size);
    await eventually(width, (w) => (wider ? w > was + 50 : Math.abs(w - first) < 2), 3000);
    const near = (m: Awaited<ReturnType<typeof middle>>) => m?.page === 20 && Math.abs(m.part - 0.4) <= 0.05;
    const m = await eventually(() => middle(page), near, 3000);
    assert.ok(near(m), `${size.width} px wide: page 20 stays in the middle (${JSON.stringify(m)})`);
  }
});

test('bug_d3606_fr_att_02_a_worker_that_cannot_start_shows_the_message', async ({ page }) => {
  await page.route(/pdfWorker/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'this is no script' }));
  await open(page, buildPdf(2), 2);
  await must(regionOf(page).getByRole('status').filter({ hasText: "Tegg can't show this PDF." }), 'the message', 10_000);
});

test('bug_d3606_fr_att_02_a_broken_page_leaves_the_others', async ({ page }) => {
  // The page tree names an object for page 2 that isn't there (same length, so the PDF's table of objects stays right).
  const bytes = Buffer.from(buildPdf(3).toString('latin1').replace('/Kids [4 0 R 6 0 R 8 0 R]', '/Kids [4 0 R 6 9 R 8 0 R]'), 'latin1');
  await open(page, bytes, 3);
  await must(pageImg(page, 1, 3), 'Page 1 of 3', 10_000);
  await mustBeDrawn(page, 1, 'beside a broken page');
  await centreOn(page, 3, 0.5, 0.2);
  await mustBeDrawn(page, 3, 'beside a broken page');
});
