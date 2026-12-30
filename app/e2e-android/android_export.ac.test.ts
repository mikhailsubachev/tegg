// Slice EX-P, LA (the test APK on the arm64 emulator; contract docs/contracts/android-export.md §3, §5): export of one note
// with Android's own share sheet and file window. docs/acceptance/export.md FR-EXP-01 AC-11 (Share…), AC-12 (Save…, Open),
// AC-13 (the vault doesn't change; T1), FR-EXP-02 AC-15 (not into the vault; T1), AC-17 (a failed copy; T1), AC-18 (the PDF).
// Fixtures: new-empty + export, a copy per test. The test app `app.tegg.testshare` (`Tegg test receiver`) takes what is
// shared. Every test starts with `ready()` (requireDevice: fails, never skips, without an emulator).
// Red-test readings (reported): "another spelling" is the root Downloads, whose documents have ids of their own
// (`msf:…`, `raw:…`), beside the phone's storage; a failed copy is a disk filled up while the file window is open; "the app
// can be used meanwhile" is a page that answers while the PDF of the long note is made, and a sheet that can be closed.
// Written from the ACs and the contract only (D-61). It has not run yet: the environment it was written in has no emulator.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { adb, eventually, fileState, forceStop, foregroundPackage, quote, runAs, sh, SHARED, sleep, TEST_ID, writeShared, type WebView } from './helpers/device.ts';
import { dialogShown, press, ready, SENDER } from './helpers/share.ts';
import {
  JEN, PLAN, SHEET, chooseReceiver, chooserLabels, dropPdfTool, emptyDisk, expected, fillDisk, firstOutOfOrder, fixture, goTo, leave, leaveChooser, listed, noticeText, openNote,
  openSheet, outside, pdfInfo, pdfText, pickerComes, pickerName, pull, pushExport, save, saveHere, saved, says, share, sheetGone, sheetSays, solid, teggComes, unzipped,
  vaultChanges, type Format, type Pdf,
} from './helpers/export.ts';

const views: WebView[] = [];
after(() => {
  emptyDisk();
  for (const v of views) v.close();
  dropPdfTool();
  forceStop(SENDER);
  forceStop(TEST_ID);
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-* ${SHARED}/Download/tegg-la-*`]);
});

/** Each format of `Plán zahrady`, and a note without files. */
const FILES: [string, string, Format, string, string][] = [
  ['zip', PLAN, 'md', 'Plán zahrady.zip', 'application/zip'], ['txt', PLAN, 'txt', 'Plán zahrady.txt', 'text/plain'], ['pdf', PLAN, 'pdf', 'Plán zahrady.pdf', 'application/pdf'],
  ['md', JEN, 'md', 'Jen text.md', 'text/markdown'],
];
/** The bytes of an exported file are what the Mac's tests expect (tests/fixtures/vaults/export-expected/). */
function assertContent(ext: string, bytes: Buffer, what: string) {
  if (ext === 'txt') assert.equal(bytes.toString('utf8'), expected('Plán zahrady.txt').toString('utf8'), `${what}: the text`);
  else if (ext === 'md') assert.ok(bytes.equals(fixture(JEN)), `${what}: the note, byte for byte`);
  else if (ext === 'pdf') assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-', `${what}: a PDF`);
  else {
    const got = unzipped(bytes);
    const files = ['Záhon.png', 'Řeka č. 2 (1)#.png', 'Rozpočet.pdf'];
    assert.deepEqual(Object.keys(got).sort(), ['Plán zahrady.md', ...files.map((f) => `attachments/${f}`)].sort(), `${what}: what is in the zip`);
    assert.equal(got['Plán zahrady.md'].toString('utf8'), expected('Plán zahrady.md').toString('utf8'), `${what}: the note`);
    for (const f of files) assert.ok(got[`attachments/${f}`].equals(fixture(`_attachments/${f}`)), `${what}: ${f}, byte for byte`);
  }
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-11

for (const [ext, path, format, name, type] of FILES) {
  test(`fr_exp_01_ac11_the_share_sheet_gets_the_file (${ext})`, async () => {
    ready();
    const v = await openNote(pushExport(), path, views);
    await openSheet(v, format);
    await share(v);
    const labels = await chooserLabels();
    assert.ok(!labels.includes('Tegg'), `Tegg isn't among the targets: ${labels.join(' | ')}`);
    const { info, bytes } = await chooseReceiver();
    assert.deepEqual([info.name.normalize('NFC'), info.type, info.error], [name, type, undefined], 'its name and media type');
    assert.deepEqual([info.write, info.beside, info.folder], ['SecurityException', 'SecurityException', 'SecurityException'], 'read access to that one file, and to nothing else');
    assertContent(ext, bytes, 'what the other app reads');
    await leave((p) => p === SENDER);
    await sheetGone(v);
    assert.ok(!(await noticeText(v)).includes('Exported to'), 'no "Exported to…"');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-12

for (const [ext, path, format, name] of FILES) {
  test(`fr_exp_01_ac12_the_file_window_saves_it (${ext})`, async () => {
    ready();
    const vault = pushExport();
    const out = outside();
    const v = await openNote(vault, path, views);
    await openSheet(v, format);
    await save(v);
    assert.equal(await pickerName(), name, 'the same name is filled in');
    await goTo(out);
    await saveHere();
    await teggComes();
    await says(v, `Exported to ${name}`);
    await sheetGone(v);
    assert.deepEqual(listed(out), [name], 'the file is there, and nothing else');
    assertContent(ext, await saved(`${out}/${name}`), 'the saved file');
  });
}

test('fr_exp_01_ac12_the_message_has_the_name_the_file_got', async () => {
  ready();
  const out = outside();
  writeShared(`${out}/Jen text.md`, 'Starý soubor.\n');
  const v = await openNote(pushExport(), JEN, views);
  await openSheet(v, 'md');
  await save(v);
  await pickerName();
  await goTo(out);
  // The name is taken: Android gives the new file another one.
  await saveHere();
  await teggComes();
  await says(v, 'Exported to Jen text');
  const added = listed(out).filter((n) => n !== 'Jen text.md');
  assert.equal(added.length, 1, `one new file: ${listed(out).join(', ')}`);
  assert.ok((await noticeText(v)).includes(`Exported to ${added[0]}`), `the message names ${added[0]}: ${await noticeText(v)}`);
  assertContent('md', await saved(`${out}/${added[0]}`), 'the saved file');
  assert.equal(pull(`${out}/Jen text.md`).toString('utf8'), 'Starý soubor.\n', 'the file that was there is as before');
});

test('fr_exp_01_ac12_cancelling_writes_nothing_and_returns_to_the_sheet', async () => {
  ready();
  const vault = pushExport();
  const v = await openNote(vault, PLAN, views);
  const before = fileState(vault);
  await openSheet(v, 'pdf', { letter: true });
  await save(v);
  await pickerComes();
  await leave();
  await dialogShown(v, SHEET);
  for (const cmd of ['phone.export.format:pdf', 'phone.export.page:letter']) assert.ok(await v.waitFor(`[data-command="${cmd}"][aria-checked="true"]:not([aria-disabled="true"])`), `${cmd} is still chosen`);
  assert.equal(await noticeText(v), '', 'no message');
  assert.deepEqual(vaultChanges(vault, before), [], 'nothing in the vault');
});

test('fr_exp_01_ac12_open_shows_it_in_the_phones_viewer', async () => {
  ready();
  const vault = pushExport();
  const out = outside();
  const v = await openNote(vault, PLAN, views);
  await openSheet(v, 'txt');
  await save(v);
  await pickerName();
  await goTo(out);
  await saveHere();
  await teggComes();
  await says(v, 'Exported to Plán zahrady.txt');
  await v.click('[data-command="phone.export.open"]');
  const front = await eventually(() => foregroundPackage(), (p) => p !== TEST_ID && p !== '', 20_000, 300);
  assert.notEqual(front, TEST_ID, 'another app is in front');
  assert.match(sh('dumpsys activity activities', false), /act=android\.intent\.action\.VIEW[^\n]*typ=text\/plain/, 'it was asked to show a text file');
});

test('fr_exp_01_ac12_no_app_opens_a_markdown_file', async () => {
  ready();
  const viewers = sh('cmd package query-activities --brief -a android.intent.action.VIEW -c android.intent.category.DEFAULT -d content://app.tegg/x -t text/markdown', false);
  assert.ok(!/\w+\/[\w.]+/.test(viewers.replace(/^priority=.*$/gm, '')), `setup: no app on the emulator shows Markdown: ${viewers}`);
  const v = await openNote(pushExport(), JEN, views);
  await openSheet(v, 'md');
  await save(v);
  await pickerName();
  await goTo(outside());
  await saveHere();
  await teggComes();
  await says(v, 'Exported to Jen text.md');
  await v.click('[data-command="phone.export.open"]');
  const text = await eventually(() => v.eval<string>('document.body.innerText'), (t) => t.includes('No app on this phone opens this file.'), 10_000, 200);
  assert.ok(text.includes('No app on this phone opens this file.'), 'the message says so');
  assert.equal(foregroundPackage(), TEST_ID, 'Tegg stays in front');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-13

for (const format of ['md', 'txt', 'pdf'] as const) {
  test(`fr_exp_01_ac13_the_vault_doesnt_change (${format})`, async () => {
    ready();
    const vault = pushExport();
    const out = outside();
    const v = await openNote(vault, PLAN, views);
    const before = fileState(vault);
    const same = (what: string) => assert.deepEqual(vaultChanges(vault, before), [], `${what}: every vault file has the same bytes and none was added`);
    await openSheet(v, format);
    await share(v);
    await chooserLabels();
    await leaveChooser();
    await sheetGone(v);
    same('shared');
    await openSheet(v, format);
    await save(v);
    await pickerComes();
    await leave();
    await dialogShown(v, SHEET);
    same('cancelled');
    await save(v);
    await pickerName();
    // The made file goes while the window is open: there is nothing to copy.
    runAs(TEST_ID, 'rm -rf cache/export/*');
    await goTo(out);
    await saveHere();
    await teggComes();
    await says(v, 'The note couldn\'t be exported.', 'alert');
    same('failed');
    assert.deepEqual(listed(out), [], 'and the new empty file is removed');
    await openSheet(v, format);
    await save(v);
    await pickerName();
    await goTo(out);
    await saveHere();
    await teggComes();
    await says(v, 'Exported to Plán zahrady.');
    same('saved');
    assert.equal(listed(out).length, 1);
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-15

for (const where of ['Documents', 'Download'] as const) {
  test(`fr_exp_02_ac15_a_place_in_the_vault_is_refused (${where})`, async () => {
    ready();
    const vault = pushExport(where);
    writeShared(`${vault}/Pages/Plán zahrady.txt`, 'Starý export.\n');
    const v = await openNote(vault, PLAN, views);
    const before = fileState(vault);
    await openSheet(v, 'txt');
    await save(v);
    await pickerName();
    // A new file in the vault.
    await goTo(vault);
    await saveHere();
    await teggComes();
    await sheetSays(v, 'Choose a folder outside the vault.');
    assert.deepEqual(vaultChanges(vault, before), [], 'the empty file Android made there is removed');
    // A file that was there before.
    await press(v, 'Choose again…', SHEET);
    await pickerName();
    await goTo(`${vault}/Pages`);
    await saveHere({ replace: 'Plán zahrady.txt' });
    await teggComes();
    await sheetSays(v, 'Choose a folder outside the vault.');
    assert.deepEqual(vaultChanges(vault, before).filter((p) => p.normalize('NFC') !== 'Pages/Plán zahrady.txt'), [], 'nothing else changed');
    assert.equal(pull(`${vault}/Pages/Plán zahrady.txt`).toString('utf8'), 'Starý export.\n', 'the file keeps its bytes');
    // Then a place outside.
    const out = outside(where);
    await press(v, 'Choose again…', SHEET);
    await pickerName();
    await goTo(out);
    await saveHere();
    await teggComes();
    await says(v, 'Exported to Plán zahrady.txt');
    assertContent('txt', await saved(`${out}/Plán zahrady.txt`), 'the saved file');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-17

for (const kind of ['a new file is removed', 'a replaced file has its old bytes'] as const) {
  test(`fr_exp_02_ac17_a_failed_copy_leaves_no_damage (${kind})`, async () => {
    ready();
    const vault = pushExport();
    // 40 MB that don't compress, so the copy can't fit where 3 MB are left.
    sh(`dd if=/dev/urandom of=${quote(`${vault}/_attachments/Záhon.png`)} bs=1048576 count=40 2>/dev/null`);
    const out = outside();
    const old = Buffer.from('Starý export.\n'.repeat(2000), 'utf8');
    const replace = kind === 'a replaced file has its old bytes';
    if (replace) writeShared(`${out}/Plán zahrady.zip`, old);
    const v = await openNote(vault, PLAN, views);
    const before = fileState(vault);
    await openSheet(v, 'md');
    await save(v);
    await pickerName();
    await goTo(out);
    try {
      // The file is made already; now the disk fills up.
      fillDisk(3);
      await saveHere(replace ? { replace: 'Plán zahrady.zip' } : {});
      await teggComes();
      await says(v, 'The note couldn\'t be exported.', 'alert');
    } finally {
      emptyDisk();
    }
    await sheetGone(v);
    if (replace) assert.ok(pull(`${out}/Plán zahrady.zip`).equals(old), 'the replaced file has its old bytes');
    assert.deepEqual(listed(out), replace ? ['Plán zahrady.zip'] : [], replace ? 'and nothing else is there' : 'the new file is removed');
    assert.deepEqual(vaultChanges(vault, before), [], 'the vault is as before');
    await sleep(25_000); // fixed-wait: the message must stay longer than the 20 s of a success
    await says(v, 'The note couldn\'t be exported.', 'alert');
  });
}

// Found by the QA review: a longer file is replaced whole, with none of its old end left.
test('fr_exp_02_ac17_a_longer_file_is_replaced_whole', async () => {
  ready();
  const vault = pushExport();
  const out = outside();
  const v = await openNote(vault, PLAN, views);
  const name = 'Plán zahrady.txt';
  writeShared(`${out}/${name}`, Buffer.from('Starý export.\n'.repeat(20_000), 'utf8'));
  await openSheet(v, 'txt');
  await save(v);
  await pickerName();
  await goTo(out);
  await saveHere({ replace: name });
  await teggComes();
  await says(v, 'Exported to');
  const text = pull(`${out}/${name}`).toString('utf8');
  assert.ok(text.includes('Plán zahrady'), 'the note is in it');
  assert.ok(!text.includes('Starý export.'), 'nothing of the old file is left');
  assert.deepEqual(listed(out), [name], 'and nothing else is there');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-18

/** The visible text of `Plán zahrady`, in order. */
const PLAN_TEXT = [
  'Plán zahrady', 'Úvodní odstavec o záhonech, trávníku, plotu, slunci a kódu.', 'Jarní práce', 'Přečíst Nákup sazenic, druhý odkaz, seznam nákupů a Štědrý den, štítek #zahrada.',
  'Katalog semen', 'Úkoly', 'Vyčistit jezírko', 'popínavá', 'Změřit záhon', 'Koupit hlínu', 'rašelina', 'Objednat sazenice', 'Natřít plot', 'Rostlina', 'Šalvěj', 'Růže', 'Zálivka',
  'Zalévat ráno, viz Nákup sazenic.', 'Hadice je ve sklepě.', 'Kdo sází stromy,', 'sází budoucnost.', 'const počet = 5 * 3 // %%tohle zůstane%%', 'Rozpočet.pdf',
  'https://example.com/mapa.png', 'https://example.com/bez-popisu.png', 'Kompost je hotový.', 'Cena je 5 * 3 = 15, proměnná snake_case a znak # zůstávají.', 'První řádek', 'druhý řádek',
  'třetí řádek', 'Pozemek měří 400 metrů.', 'Důležitý odstavec.', 'Podle katastru.',
];
const MM = 72 / 25.4;
const MARGIN = 20 * MM;
const HALF_MM = 0.5 * MM;

async function savedPdf(v: WebView, path: string, o: { letter?: boolean } = {}): Promise<Pdf> {
  const out = outside();
  await openSheet(v, 'pdf', o);
  await save(v);
  // Until the file window comes, Tegg is in front: no print dialog.
  const fronts = new Set<string>();
  await eventually(() => { const p = foregroundPackage(); fronts.add(p); return p; }, (p) => /documentsui$/.test(p), 60_000, 200);
  assert.deepEqual([...fronts].filter((p) => p !== '' && p !== TEST_ID && !/documentsui$/.test(p)), [], 'no print dialog, and no other screen, appears');
  await pickerName();
  await goTo(out);
  await saveHere();
  await teggComes();
  const name = `${path.split('/').pop()!.slice(0, -3)}.pdf`;
  await says(v, `Exported to ${name}`);
  return pdfInfo(await saved(`${out}/${name}`));
}

for (const [size, theme, w, h] of [['A4', 'light', 595.28, 841.89], ['Letter', 'dark', 612, 792]] as const) {
  test(`fr_exp_02_ac18_the_pdf_is_a_real_document (${size}, ${theme} theme)`, async () => {
    ready();
    const v = await openNote(pushExport(), PLAN, views, { TEGG_THEME: theme });
    const pdf = await savedPdf(v, PLAN, { letter: size === 'Letter' });
    assert.ok(pdf.pages.length >= 1, 'it opens');
    assert.equal(firstOutOfOrder(pdf, PLAN_TEXT), null, 'its text has every part of the note, in order');
    const text = pdfText(pdf);
    for (const node of ['Květiny', 'Zelenina']) assert.ok(text.includes(node), `the map's node ${node}`);
    for (const hidden of ['nikdo nemá vidět', 'Skrytá poznámka', '01JBEX']) assert.ok(!text.includes(solid(hidden)), `not in it: ${hidden}`);
    const images = pdf.pages.flatMap((p) => p.images.map((m) => `${m.pw} × ${m.ph}`));
    for (const px of ['64 × 48', '48 × 32']) assert.equal(images.filter((x) => x === px).length, 1, `the image of ${px} px is in it once: ${images.join(', ')}`);
    assert.deepEqual(pdf.pages.filter((p) => Math.abs(p.width - w) > 1 || Math.abs(p.height - h) > 1).map((p) => [p.width, p.height]), [], `every page is ${w} × ${h} pt`);
    const left = Math.min(...pdf.pages.flatMap((p) => p.lines.map((l) => l.x)));
    assert.ok(Math.abs(left - MARGIN) <= HALF_MM, `the left margin is 20 mm ± 0.5 mm: ${left / MM} mm`);
    for (const [i, p] of pdf.pages.entries()) {
      assert.ok(solid(p.text) !== '' || p.images.length > 0, `page ${i + 1} isn't empty`);
      // A line's box can be 4 pt taller than the line (PDFKit), so its top and bottom have that much more room.
      const over = [...p.lines.map((l) => ({ ...l, v: 4 })), ...p.images.map((m) => ({ ...m, v: HALF_MM, text: `image ${m.pw} × ${m.ph}` }))]
        .filter((b) => b.x < MARGIN - HALF_MM || b.x + b.w > p.width - MARGIN + HALF_MM || b.y < MARGIN - b.v || b.y + b.h > p.height - MARGIN + b.v);
      assert.deepEqual(over.map((b) => b.text), [], `page ${i + 1}: nothing is over the margins`);
      assert.deepEqual(p.corner, [255, 255, 255], `page ${i + 1}: white paper`);
      assert.ok(p.ink > 0 && p.ink < 0.3, `page ${i + 1}: dark text on it: ${p.ink}`);
    }
  });
}

test('fr_exp_02_ac18_the_app_can_be_used_meanwhile', async () => {
  ready();
  const v = await openNote(pushExport(), 'Pages/Dlouhá.md', views);
  await openSheet(v, 'pdf');
  await save(v);
  const state = () => v.eval<string>('[...document.querySelectorAll(\'[role="status"]\')].map((e) => e.innerText).join(\' | \')');
  assert.ok((await eventually(state, (s) => s.includes('Exporting…'), 5000, 50)).includes('Exporting…'), 'the PDF of the long note is being made');
  await press(v, 'Close', SHEET);
  await sheetGone(v, 3000);
  const moved = await v.eval<boolean>('(() => { const s = [...document.querySelectorAll(\'main, main *\')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 200); if (!s) return false; s.scrollTop = 150; return s.scrollTop > 0; })()');
  assert.ok(moved, 'the note scrolls');
  await sleep(8000); // fixed-wait: the file window must not come for the export that was closed
  assert.equal(foregroundPackage(), TEST_ID, 'the closed export doesn\'t open the file window');
  // Another one works.
  await openSheet(v, 'pdf');
  await save(v);
  assert.equal(await pickerName(), 'Dlouhá.pdf');
  await leave();
});

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-19

for (const format of ['md', 'pdf'] as const) {
  test(`fr_exp_02_ac19_the_next_export_removes_old_files (${format})`, async () => {
    ready();
    const v = await openNote(pushExport(), JEN, views);
    runAs(TEST_ID, 'mkdir -p cache/export/900 cache/export/901 && echo a > cache/export/900/old.txt && echo b > cache/export/901/new.txt && touch -d "$(date -d @$(($(date +%s) - 172800)) +%Y-%m-%dT%H:%M:%S)" cache/export/900');
    await openSheet(v, format);
    await share(v);
    await chooserLabels();
    await leaveChooser();
    const left = runAs(TEST_ID, 'ls cache/export').split(/\s+/);
    assert.deepEqual([left.includes('900'), left.includes('901')], [false, true], `only the folder older than a day is gone: ${left.join(', ')}`);
  });
}
