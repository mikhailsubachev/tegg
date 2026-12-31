// FR-ATT-02 AC-1…AC-5, L5 (WebKit + fake core): the pages of a PDF on its object page, docs/acceptance/trash-media.md
// R76, D-3606. Interface docs/contracts/ms6-trash-media.md §13 (`The pages of a PDF`): the region, the scroller, the
// pages, the zoom buttons, `pdf-ready:<path>`, one `fetch` of `mediaUrl(path)`. The fake serves the file at
// `__TEGG_MEDIA_BASE__` (§3.6). Written from the ACs and the contract only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { theme } from './helpers';
import { changedKeys, click, editorBody, eventually, flat, main, must, nfc, openTM, sleep, snapshot, tmVault, vaultWrites6a } from './trash-media-helpers';
import {
  FAILED, LOCKED, NOTE_TEXT, PDF_FILE, PDF_OBJ, buildPdf, cardOf, centreOn, checkLongPdf, checkPagesShow, checkZoom, countDrawings, damagedPdf, fileLine,
  mustBeDrawn, needRegion, pageImg, regionOf, withPdf, zoomBtn,
} from './pdf-pages-helpers';

test.use({ timezoneId: 'Europe/Prague' });

for (const mode of ['light', 'dark'] as const) {
  test(`fr_att_02_ac1_the_pages_show_${mode}`, async ({ page }) => {
    const core = await openTM(page, PDF_OBJ, 'Rozpočet', { vault: tmVault(withPdf()), theme: mode });
    assert.equal(await theme(page), mode, `the ${mode} theme`);
    await checkPagesShow(page, editorBody(page), main(page).getByText(NOTE_TEXT, { exact: true }), mode);
    const mark = `pdf-ready:${nfc(PDF_FILE)}`;
    const marks = await eventually(async () => (await core.perfMarks()).map((m) => m.name), (l) => l.includes(mark), 2000);
    assert.ok(marks.includes(mark), `the mark ${mark} (${marks})`);
  });
}

test('fr_att_02_ac2_long_pdf', async ({ page }) => {
  await countDrawings(page);
  await openTM(page, PDF_OBJ, 'Rozpočet', { vault: tmVault(withPdf(buildPdf(60), 60)) });
  await checkLongPdf(page, 'Mac');
});

test('fr_att_02_ac3_zoom', async ({ page }) => {
  await openTM(page, PDF_OBJ, 'Rozpočet', { vault: tmVault(withPdf()) });
  await checkZoom(page, (dir) => click(zoomBtn(page, dir), `button "Zoom ${dir}"`), 'Mac');
});

for (const [name, bytes, state, message] of [
  ['damaged', damagedPdf(), 'failed', FAILED],
  ['password', buildPdf(2, { password: 'tajne' }), 'locked', LOCKED],
] as const) {
  test(`fr_att_02_ac4_${name}_pdf`, async ({ page }) => {
    await openTM(page, PDF_OBJ, 'Rozpočet', { vault: tmVault(withPdf(bytes)) });
    const region = await needRegion(page);
    const said = await eventually(async () => flat((await region.getByRole('status').allInnerTexts()).join(' | ')), (t) => t === message, 10_000);
    assert.equal(said, message, 'the message, as status in the region');
    assert.equal(await region.getAttribute('data-pdf-state'), state, 'data-pdf-state');
    assert.equal(await region.getByRole('img').count(), 0, 'no page');
    assert.equal(await region.locator('.pdf-page, canvas').count(), 0, 'no page element');
    assert.equal(await region.getByRole('button').count(), 0, 'no zoom button');
    await must(cardOf(page), 'the PDF card');
    await must(fileLine(page), 'the file line');
    for (const b of ['Open in Preview', 'Reveal in Finder']) await must(main(page).getByRole('button', { name: b, exact: true }), `button "${b}"`);
    await must(main(page).getByText(NOTE_TEXT, { exact: true }), "the note's text");
  });
}

test('fr_att_02_ac5_nothing_written_no_request_no_script', async ({ page }) => {
  const requests: string[] = [];
  const dialogs: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('websocket', (w) => requests.push(w.url()));
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
  const script = "globalThis.__pdfScript = 1; app.alert('skript'); app.launchURL('http://pdf-script.invalid/'); this.submitForm('http://pdf-script.invalid/');";
  const core = await openTM(page, PDF_OBJ, 'Rozpočet', { vault: tmVault(withPdf(buildPdf(12, { script }), 12)) });
  const before = await snapshot(core);
  await needRegion(page);
  await must(pageImg(page, 1, 12), 'Page 1 of 12', 10_000);
  await mustBeDrawn(page, 1, 'shown');
  const origin = new URL(page.url()).origin;
  const fetched = () => requests.filter((u) => /\.pdf([?#]|$)/i.test(u)).map((u) => decodeURIComponent(u).normalize('NFC'));
  const url = nfc(`${origin}/__media/${PDF_FILE}`);
  assert.ok(fetched().length >= 1 && fetched().every((u) => u === url), `the file comes through the media URL only (${fetched()})`);
  const loads = fetched().length;
  const wide = () => pageImg(page, 1, 12).evaluate((e) => e.getBoundingClientRect().width);
  const base = await wide();
  await click(zoomBtn(page, 'in'), 'button "Zoom in"');
  await eventually(wide, (w) => Math.abs(w / base - 1.5) <= 0.01, 3000);
  await centreOn(page, 12, 0.5, 0.4);
  await mustBeDrawn(page, 12, 'scrolled and zoomed');
  await click(zoomBtn(page, 'out'), 'button "Zoom out"');
  await eventually(wide, (w) => Math.abs(w / base - 1) <= 0.01, 3000);
  await mustBeDrawn(page, 12, 'zoomed out');
  await sleep(1500); // fixed-wait: a write, a request or a script would come late; nothing may happen
  assert.equal(fetched().length, loads, 'scrolling and zooming load the file no second time');
  // The nightly run on Vite's dev server has its own socket to that server (D-1882).
  assert.deepEqual(requests.filter((u) => !u.startsWith(`${origin}/`) && !u.startsWith(`${origin.replace(/^http/, 'ws')}/`) && !/^(data|blob):/.test(u)), [], 'no request outside the app');
  assert.deepEqual(dialogs, [], "the PDF's script shows no alert");
  assert.equal(await page.evaluate(() => (globalThis as any).__pdfScript ?? null), null, "the PDF's script didn't run");
  assert.equal(await regionOf(page).count(), 1, 'the page is still there');
  assert.deepEqual(await core.writesTo(), [], 'nothing written');
  assert.deepEqual(await vaultWrites6a(core), [], 'no write command');
  assert.deepEqual(changedKeys(before, await snapshot(core)), [], 'every vault file is unchanged');
});
