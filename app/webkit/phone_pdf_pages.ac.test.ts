// FR-ATT-02 AC-1, AC-2, AC-3, AC-6, L5p (projects `phone-webkit`, `phone-chromium`, 412 × 915): the pages of a PDF on its
// object page on the phone, docs/acceptance/trash-media.md, D-3606. Interface docs/contracts/ms6-trash-media.md §13
// (`The pages of a PDF`), android-phone.md §10 (registered commands), §13.2 (`__TEGG_TEST__.run(id)`, `commands()`),
// android-sync.md §10.1, §10.3 (`sync_fetch`, `sync:fetched`). Written from the ACs and the contracts only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { theme } from './helpers';
import { eventually, FRAME, h1Is, hitArea, loadVault, main, must, nfc, rect, startPhone, tap, ui } from './phone-helpers';
import { startSyncPhone, syncFake } from './phone-sync';
import { registry, runId } from './phone-views-helpers';
import {
  MISSING, NOTE_TEXT, PDF_FILE, PDF_OBJ, buildPdf, cardOf, checkLongPdf, checkPagesShow, checkZoom, countDrawings, mustBeDrawn, needRegion, pageImg, regionOf,
  withPdf, zoomBtn,
} from './pdf-pages-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const NOW = '2026-10-22T10:00:00+02:00';
const vault = (edit = withPdf()) => loadVault('Zahrada', ['trash-media', 'new-empty/.tegg'], edit);
const route = `note/${PDF_OBJ}`;

for (const mode of ['light', 'dark'] as const) {
  test(`fr_att_02_ac1_the_pages_show_on_the_phone_${mode}`, async ({ page }) => {
    await startPhone(page, { vault: vault(), route, now: NOW, uiState: ui({ theme: mode }) });
    assert.ok(await h1Is(page, 'Rozpočet', 5000), 'the PDF page opens');
    assert.equal(await theme(page), mode, `the ${mode} theme`);
    await checkPagesShow(page, main(page), main(page).getByText(NOTE_TEXT, { exact: true }), `phone, ${mode}`);
    const r = await rect(regionOf(page));
    assert.ok(r && r.left >= 0 && r.right <= FRAME.width, `the region is within the window (${JSON.stringify(r)})`);
  });
}

test('fr_att_02_ac2_long_pdf_on_the_phone', async ({ page }) => {
  await countDrawings(page);
  await startPhone(page, { vault: vault(withPdf(buildPdf(60), 60)), route, now: NOW });
  await checkLongPdf(page, 'phone');
});

test('fr_att_02_ac3_zoom_on_the_phone', async ({ page }) => {
  await startPhone(page, { vault: vault(), route, now: NOW });
  await checkZoom(page, (dir) => tap(page, zoomBtn(page, dir), `button "Zoom ${dir}"`), 'phone');
});

test('fr_att_02_ac3_zoom_hit_area_and_commands_on_the_phone', async ({ page }) => {
  await startPhone(page, { vault: vault(), route, now: NOW });
  await needRegion(page);
  await must(pageImg(page, 1, 2), 'Page 1 of 2', 10_000);
  const width = () => pageImg(page, 1, 2).evaluate((e) => e.getBoundingClientRect().width);
  const base = await width();
  const commands = await registry(page);
  for (const [dir, id] of [['in', 'media.pdf.zoomIn'], ['out', 'media.pdf.zoomOut']] as const) {
    const b = await must(zoomBtn(page, dir), `button "Zoom ${dir}"`);
    await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const a = await hitArea(b);
    assert.ok(a.width >= 48 && a.height >= 48, `Zoom ${dir}: a hit area of at least 48 × 48 px (${JSON.stringify(a)})`);
    assert.equal(await b.getAttribute('data-command'), id, `Zoom ${dir}: data-command`);
    assert.ok(commands.has(id), `${id} is a registered command`);
  }
  for (const [id, want] of [['media.pdf.zoomIn', 1.5], ['media.pdf.zoomOut', 1]] as const) {
    assert.equal(await runId(page, id), 'ok', `${id} runs`);
    const w = await eventually(width, (x) => Math.abs(x / base - want) <= 0.01, 3000);
    assert.ok(Math.abs(w / base - want) <= 0.01, `${id} does what the tap does (${w}, ${want} × ${base})`);
  }
});

test('fr_att_02_ac6_a_pdf_only_on_google_drive', async ({ page }) => {
  const file = nfc(PDF_FILE);
  const bytes = buildPdf(2);
  // `media.missing` at any time since the page loaded.
  await page.addInitScript((text) => {
    const w = window as any;
    w.__missing = 0;
    new MutationObserver(() => { if (document.body?.innerText.includes(text)) w.__missing++; }).observe(document, { childList: true, subtree: true, characterData: true });
  }, MISSING);
  const core = await startSyncPhone(page, {
    vault: vault((files, bin) => { withPdf(bytes)(files, bin); delete bin[file]; }), route, now: NOW,
    sync: syncFake({ remoteOnly: [{ path: file, size: bytes.length }], holdFetch: [file] }),
  });
  assert.ok(await h1Is(page, 'Rozpočet', 5000), 'the PDF page opens');
  const placeholder = main(page).locator('figure[aria-label="Rozpočet.pdf, not downloaded"]');
  await must(placeholder, 'the placeholder "Rozpočet.pdf, not downloaded"', 5000);
  assert.equal(await regionOf(page).count(), 0, 'no pages while the file is only on Drive');
  const fetches = async () => (await core.syncCalls()).filter((c) => c.cmd === 'sync_fetch' && nfc(String(c.args?.path)) === file).length;
  assert.ok((await eventually(fetches, (n) => n >= 1, 2000)) >= 1, 'showing the page asks for the file');
  const reads = async () => (await core.calls()).filter((c) => c.cmd === 'note_read').length;
  const before = await reads();

  await core.setFile(file, new Uint8Array(bytes), { silent: true });
  await core.releaseFetch(file);
  await needRegion(page);
  await must(pageImg(page, 1, 2), 'Page 1 of 2', 10_000);
  await must(pageImg(page, 2, 2), 'Page 2 of 2');
  await mustBeDrawn(page, 1, 'after the download');
  await must(cardOf(page), 'the PDF card');
  assert.equal(await placeholder.count(), 0, 'the placeholder is gone');
  assert.equal(await reads(), before, 'without opening the note again');
  assert.equal(await page.evaluate(() => (window as any).__missing), 0, `"${MISSING} …" never shows`);
});
