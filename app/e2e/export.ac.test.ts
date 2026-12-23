// Slice EX-1 real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/export.md, the criteria whose
// layers name L6: FR-EXP-01 AC-3 (the newest text), AC-4 (saving, `Show in Finder`), AC-5 (the vault doesn't change);
// FR-EXP-02 AC-6 (a real document), AC-7 (no print dialog, no window), AC-8 (never incomplete), AC-12 (no network);
// FR-EXP-03 AC-5 (75 rows), AC-6 (a map on one page); FR-EXP-05 AC-1 (page size), AC-2 (always light), AC-3 (page breaks),
// AC-4 (wide content). Interface docs/contracts/v1-export.md §5…§7. Four launches make every export, and the tests read
// their results: `everything()` (light theme: each fixture note in each format, with a cancel, a folder in the vault and a
// folder that isn't there on the way), `darkRun()` (dark theme, the plants' query with limit 200, text typed before the
// export), `notReady()` (AC-7, AC-8: the print page is never ready) and the one of AC-7's typing, whose PDF is held
// (`TEGG_TEST_EXPORT_HOLD_MS`). PDFs are read with helpers/pdfinfo.swift. Always TEGG_TEST=1 with a temporary copy of the
// synthetic fixture (D-62). Keys go only to Tegg (D-799). Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FX, NetMonitor, appiumDown, need, nfc, marks, press, ready, shown, support, tree, typeAscii, waitFile, type Driver } from './helpers/capture.ts';
import {
  EXT, MARGIN, cleanupExport, dropPdfTool, firstOutOfOrder, freshExport, goToNote, launchExport, markAfter, needFile, overMargins, pdfInfo, pdfText, rowsOf, solid, startExport, textShown, vaultChanges,
  type Format, type Pdf,
} from './helpers/export.ts';

after(() => { appiumDown(); dropPdfTool(); });
process.on('exit', appiumDown);

const LONG = { timeout: 1_800_000 };
const PLAN = 'Pages/Plán zahrady.md';
const DLOUHA = 'Pages/Dlouhá.md';
/** The fixture's notes (docs/acceptance/export.md "Fixture"), with the extension of their Markdown export. */
const NOTES: [string, 'md' | 'zip'][] = [
  [PLAN, 'zip'], ['Pages/Jen text.md', 'md'], ['Pages/Vložení.md', 'zip'], ['Pages/Dotazy.md', 'md'], ['Pages/Široká mapa.md', 'md'], [DLOUHA, 'zip'],
  ['Pages/Chybí obrázek.md', 'md'], ['Pages/Rozbitá hlavička.md', 'md'],
];
const FORMATS: Format[] = ['Markdown', 'Plain text', 'PDF'];
const stem = (path: string) => path.split('/').pop()!.replace(/\.md$/, '');
const expected = (name: string) => readFileSync(join(FX, 'export-expected', name), 'utf8');

// ------------------------------------------------------------------------------------------------ the launch in light

type Everything = {
  /** The exported files by name. */
  files: Record<string, Buffer>;
  pdfs: Record<string, Pdf>;
  /** What changed in the vault after each step; only steps that changed something. */
  changes: Record<string, string[]>;
  /** What was seen on the way, by name. */
  seen: Record<string, boolean>;
  reveal: string | null;
  exported: string;
  leftovers: string[];
  sockets: string[];
};
let light: Promise<Everything> | undefined;
const everything = () => (light ??= runEverything());

async function runEverything(): Promise<Everything> {
  await ready();
  const c = freshExport('all');
  const net = new NetMonitor();
  const out = (name: string) => join(c.out, name);
  const r: Everything = { files: {}, pdfs: {}, changes: {}, seen: {}, reveal: null, exported: out('Plán zahrady.zip'), leftovers: [], sockets: [] };
  // The save dialog's answers, in the order of the steps below.
  const picks = ['', out('Plán zahrady.zip'), join(c.vault, 'Pages/Plán zahrady.txt'), out('Plán zahrady.txt'), join(c.out, 'neni', 'Plán zahrady.pdf'), out('Plán zahrady.pdf')];
  for (const [path, md] of NOTES.slice(1)) {
    for (const f of FORMATS) picks.push(out(`${stem(path)}.${f === 'Markdown' ? md : EXT[f]}`));
    if (path === DLOUHA) picks.push(out('Dlouhá Letter.pdf'));
  }
  try {
    net.start();
    const before = tree(c.vault);
    const d = await launchExport(c, PLAN, picks);
    const check = (step: string) => { const x = vaultChanges(c, before); if (x.length) r.changes[step] = x; };
    const save = async (name: string, from: number) => {
      const mark = `export-done:${name.split('.').pop()}`;
      assert.ok(await markAfter(c, mark, from, 60_000), `${name} is exported (${mark})`);
      r.files[name] = await needFile(out(name), 1000);
      check(name);
    };
    /** Clicks a button; returns the number of marks before the click. */
    const press1 = async (label: string) => { const b = await need(d, label, 5000); const from = marks(c.log).length; await b.click(); return from; };
    check('opening the note');

    // Markdown: cancelled in the save dialog, then saved.
    let from = await startExport(c, 'Markdown');
    r.seen['a cancelled save dialog (export-cancelled)'] = await markAfter(c, 'export-cancelled', from, 15_000);
    r.seen['after a cancel the dialog is there'] = await shown(d, 'Include properties', 2000);
    r.seen['after a cancel nothing is saved'] = readdirSync(c.out).length === 0;
    check('cancelled');
    from = await press1('Export…');
    await save('Plán zahrady.zip', from);
    r.seen['the message Exported to Plán zahrady.zip'] = await textShown(d, 'Exported to Plán zahrady.zip', 8000);
    await press1('Show in Finder');
    r.reveal = await waitFile(c.reveal, (t) => !!t && t.includes('reveal '), 5000);

    // Plain text: a folder in the vault, then another.
    await startExport(c, 'Plain text');
    r.seen['a folder in the vault: the message'] = await textShown(d, 'Choose a folder outside the vault.', 8000);
    check('a folder in the vault');
    from = await press1('Choose again…');
    await save('Plán zahrady.txt', from);

    // PDF: a folder that isn't there; the dialog has closed, so it starts anew.
    from = await startExport(c, 'PDF');
    r.seen['a missing folder (export-failed:Io)'] = await markAfter(c, 'export-failed:Io', from, 40_000);
    r.seen['a missing folder: the message'] = await textShown(d, 'The note couldn\'t be exported.', 5000);
    check('a missing folder');
    await save('Plán zahrady.pdf', await startExport(c, 'PDF'));

    for (const [path, md] of NOTES.slice(1)) {
      await goToNote(c, path);
      for (const f of FORMATS) {
        await save(`${stem(path)}.${f === 'Markdown' ? md : EXT[f]}`, await startExport(c, f));
      }
      if (path !== DLOUHA) continue;
      await save('Dlouhá Letter.pdf', await startExport(c, 'PDF', { letter: true }));
    }
    r.leftovers = readdirSync(c.out).map(nfc).filter((n) => !(n in r.files));
    for (const name of Object.keys(r.files)) if (name.endsWith('.pdf')) r.pdfs[name] = pdfInfo(out(name));
  } finally {
    r.sockets = net.stop().sockets;
    await cleanupExport(c);
  }
  return r;
}

// ------------------------------------------------------------------------------------------------ the launch in dark

type Dark = { plan: Pdf; plants: Pdf; typed: string; note: string };
let dark: Promise<Dark> | undefined;
const darkRun = () => (dark ??= runDark());
const TYPED = 'Dopsano tesne pred exportem.';

async function runDark(): Promise<Dark> {
  await ready();
  const c = freshExport('dark');
  try {
    support(c.base, { ui: { theme: 'dark' } });
    const yml = join(c.vault, '.tegg/queries/Všechny rostliny.yml');
    const text = readFileSync(yml, 'utf8');
    assert.ok(text.includes('\nlimit: 50\n'), 'setup: the limit of the query');
    writeFileSync(yml, text.replace('\nlimit: 50\n', '\nlimit: 200\n'));
    const files = ['Plán zahrady.pdf', 'Dotazy.pdf', 'Jen text.md'].map((n) => join(c.out, n));
    const d = await launchExport(c, PLAN, files, { TEGG_THEME: 'dark' });
    const pdf = async (path: string) => { assert.ok(await markAfter(c, 'export-done:pdf', await startExport(c, 'PDF'), 60_000), 'the PDF is made (export-done:pdf)'); await needFile(path, 1000); };
    await pdf(files[0]);
    await goToNote(c, 'Pages/Dotazy.md');
    await pdf(files[1]);
    await goToNote(c, 'Pages/Jen text.md');
    await (await need(d, 'Note body', 8000)).click();
    press('down', ['command']);
    press('enter');
    typeAscii(TYPED);
    assert.ok(await markAfter(c, 'export-done:md', await startExport(c, 'Markdown'), 30_000), 'the note is exported (export-done:md)');
    const typed = (await needFile(files[2])).toString('utf8');
    return { plan: pdfInfo(files[0]), plants: pdfInfo(files[1]), typed, note: readFileSync(join(c.vault, 'Pages/Jen text.md'), 'utf8') };
  } finally {
    await cleanupExport(c);
  }
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01

// The palette takes longer than the autosave may, so this shows only that the newest text is exported from the real app. That
// `Export…` itself saves first is proved on L5 (export_dialog.ac.test.ts, FR-EXP-01 AC-3).
test('fr_exp_01_ac3_text_typed_just_before_is_exported', LONG, async () => {
  const r = await darkRun();
  assert.ok(r.typed.includes(TYPED), 'the text typed right before Export… is in the export');
  assert.equal(r.typed, r.note, 'the note was saved first: the export is its file');
});

test('fr_exp_01_ac4_saving_and_show_in_finder', LONG, async () => {
  const r = await everything();
  assert.deepEqual(r.seen, {
    'a cancelled save dialog (export-cancelled)': true, 'after a cancel the dialog is there': true, 'after a cancel nothing is saved': true, 'the message Exported to Plán zahrady.zip': true,
    'a folder in the vault: the message': true, 'a missing folder (export-failed:Io)': true, 'a missing folder: the message': true,
  });
  assert.equal(nfc(r.reveal ?? '').trim(), `reveal ${nfc(r.exported)}`, 'Show in Finder selects the exported file');
  assert.deepEqual(r.leftovers, [], 'no other file is left where the exports are');
  assert.equal(r.files['Jen text.md']?.toString('utf8'), readFileSync(join(FX, 'export/Pages/Jen text.md'), 'utf8'), 'Jen text.md is the note, byte for byte');
  for (const name of ['Plán zahrady.txt', 'Vložení.txt', 'Dotazy.txt', 'Dotazy.md', 'Chybí obrázek.md']) assert.equal(r.files[name]?.toString('utf8'), expected(name), `${name} is as expected`);
  for (const name of ['Plán zahrady.zip', 'Vložení.zip', 'Dlouhá.zip']) assert.equal(r.files[name]?.subarray(0, 4).toString('latin1'), 'PK\u0003\u0004', `${name} is a zip`);
});

test('fr_exp_01_ac5_the_vault_does_not_change', LONG, async () => {
  const r = await everything();
  assert.equal(Object.keys(r.files).length, NOTES.length * FORMATS.length + 1, 'every fixture note was exported in every format');
  assert.deepEqual(r.changes, {}, 'no vault file is added, removed or touched by an export, a cancel or a failure (bytes, mtime, inode)');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-02

const PLAN_TEXT = [
  'Plán zahrady', 'Úvodní odstavec o záhonech, trávníku, plotu, slunci a kódu.', 'Jarní práce', 'Přečíst Nákup sazenic, druhý odkaz, seznam nákupů a Štědrý den, štítek #zahrada.',
  'Katalog semen', 'Úkoly', 'Vyčistit jezírko', 'popínavá', 'Změřit záhon', 'Koupit hlínu', 'rašelina', 'Objednat sazenice', 'Natřít plot', 'Rostlina', 'Šalvěj', 'Růže', 'Zálivka',
  'Zalévat ráno, viz Nákup sazenic.', 'Hadice je ve sklepě.', 'Kdo sází stromy,', 'sází budoucnost.', 'const počet = 5 * 3 // %%tohle zůstane%%', 'Rozpočet.pdf',
  'https://example.com/mapa.png', 'https://example.com/bez-popisu.png', 'Kompost je hotový.', 'Cena je 5 * 3 = 15, proměnná snake_case a znak # zůstávají.', 'První řádek', 'druhý řádek',
  'třetí řádek', 'Pozemek měří 400 metrů.', 'Důležitý odstavec.', 'Podle katastru.',
];
test('fr_exp_02_ac6_the_pdf_is_a_real_document', LONG, async () => {
  const pdf = (await everything()).pdfs['Plán zahrady.pdf'];
  assert.ok(pdf && pdf.pages.length >= 1, 'it opens');
  assert.equal(pdf.title, 'Plán zahrady', 'its title is the note\'s');
  const text = pdfText(pdf);
  assert.equal(firstOutOfOrder(pdf, PLAN_TEXT), null, 'its text has every part of the note, in order');
  for (const node of ['Květiny', 'Zelenina']) assert.ok(text.includes(node), `the map's node ${node} is text`);
  for (const hidden of ['nikdo nemá vidět', 'Skrytá poznámka', '01JBEX', 'dulezite']) assert.ok(!text.includes(solid(hidden)), `not in it: ${hidden}`);
  const images = pdf.pages.flatMap((p) => p.images.map((m) => `${m.pw} × ${m.ph}`));
  for (const size of ['64 × 48', '48 × 32']) assert.equal(images.filter((x) => x === size).length, 1, `the image of ${size} px is in it once: ${images.join(', ')}`);
  assert.ok(pdf.pages.some((p) => p.links.includes('https://example.com/semena?a=1')), 'the web link can be clicked');
});

/** The windows and sheets on screen, and a print dialog's buttons. */
async function windows(d: Driver): Promise<{ count: number; print: boolean }> {
  let count = 0;
  for (const w of await d.$$('-ios predicate string:elementType IN {4, 5}').catch(() => [] as any[])) if (await w.isDisplayed().catch(() => false)) count++;
  const print = await d.$$('-ios predicate string:elementType == 9 AND (title == "Print" OR label == "Print")').catch(() => [] as any[]);
  return { count, print: print.length > 0 };
}
/** One launch whose print page is never ready (25 s instead of 30), so its hidden window is there for a while. */
type NotReady = { before: number; during: { count: number; print: boolean }[]; running: boolean; failed: boolean; message: boolean; dialog: boolean; files: string[]; changes: string[] };
let stuck: Promise<NotReady> | undefined;
const notReady = () => (stuck ??= (async () => {
  await ready();
  const c = freshExport('stuck');
  try {
    const vault = tree(c.vault);
    const d = await launchExport(c, PLAN, [join(c.out, 'Plán zahrady.pdf')], { TEGG_TEST_EXPORT_NOT_READY: '1', TEGG_TEST_EXPORT_TIMEOUT_MS: '25000' });
    const before = (await windows(d)).count;
    const from = await startExport(c, 'PDF');
    assert.ok(await markAfter(c, 'export-running', from, 15_000), 'the PDF is being made (export-running)');
    const during: NotReady['during'] = [];
    for (let i = 0; i < 2; i++) during.push(await windows(d));
    const running = !marks(c.log).slice(from).some((m) => m.startsWith('export-failed'));
    const failed = await markAfter(c, 'export-failed:Timeout', from, 40_000);
    const message = await textShown(d, 'The note couldn\'t be exported.', 5000);
    return { before, during, running, failed, message, dialog: await shown(d, 'Include properties', 500), files: readdirSync(c.out), changes: vaultChanges(c, vault) };
  } finally {
    await cleanupExport(c);
  }
})());

test('fr_exp_02_ac7_no_print_dialog_and_no_other_window', LONG, async () => {
  const r = await notReady();
  assert.equal(r.before, 1, 'setup: one window');
  assert.equal(r.running, true, 'setup: the PDF was still being made when the windows were counted');
  assert.deepEqual(r.during, Array(2).fill({ count: 1, print: false }), 'while the PDF is made there is still one window, no sheet and no print dialog');
  assert.ok((await everything()).files['Plán zahrady.pdf']?.length > 1000, 'and a PDF is saved without one');
});

// The hold comes after the print page is ready, right before the print operation (v1-export §7), so the export's hidden window
// exists and is loaded while the note is typed in. The print operation itself, under a second, is not covered.
test('fr_exp_02_ac7_the_main_window_accepts_typing_meanwhile', LONG, async () => {
  await ready();
  const c = freshExport('held');
  const path = 'Pages/Jen text.md';
  const typed = 'Dopsano behem exportu.';
  try {
    const original = readFileSync(join(c.vault, path), 'utf8');
    const target = join(c.out, 'Jen text.pdf');
    const d = await launchExport(c, path, [target], { TEGG_TEST_EXPORT_HOLD_MS: '20000' });
    const from = await startExport(c, 'PDF');
    assert.ok(await markAfter(c, 'export-running', from, 15_000), 'a place is chosen (export-running)');
    assert.ok(await textShown(d, 'Exporting…', 3000), 'the status "Exporting…"');
    await (await need(d, 'Note body', 5000)).click();
    press('down', ['command']);
    press('enter');
    typeAscii(typed);
    const saved = await waitFile(join(c.vault, path), (t) => !!t && t.includes(typed), 8000);
    assert.ok(saved?.includes(typed), 'what is typed is in the note and saved');
    assert.ok(!marks(c.log).slice(from).some((m) => /^export-(done|failed)/.test(m)), 'setup: the PDF was still being made');
    assert.ok(await markAfter(c, 'export-done:pdf', from, 60_000), 'the export finishes (export-done:pdf)');
    const text = pdfText(pdfInfo(target));
    assert.ok(!original.includes(typed) && !text.includes(solid(typed)), 'the PDF has the text of the moment Export… was pressed');
    assert.ok(text.startsWith(solid('Jen text')) && text.length > 50, `and all of it: ${text.length} letters`);
  } finally {
    await cleanupExport(c);
  }
});

test('fr_exp_02_ac8_no_file_when_the_page_is_not_ready', LONG, async () => {
  const r = await notReady();
  assert.equal(r.failed, true, 'it ends with export-failed:Timeout');
  assert.equal(r.message, true, '`The note couldn\'t be exported.` shows');
  assert.equal(r.dialog, false, 'in the window: the dialog is closed');
  assert.deepEqual(r.files, [], 'no file is written, no temporary one is left');
  assert.deepEqual(r.changes, [], 'the vault is as before');
});

test('fr_exp_02_ac12_no_connection_is_opened', LONG, async () => {
  const r = await everything();
  for (const name of ['Plán zahrady.zip', 'Plán zahrady.txt', 'Plán zahrady.pdf']) assert.ok(r.files[name]?.length > 0, `${name} was exported (it has images from the web)`);
  assert.deepEqual(r.sockets, [], 'NFR-SEC-01: no internet socket of the app or its web views during any export');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-03

test('fr_exp_03_ac5_all_rows_are_in_the_pdf', LONG, async () => {
  const text = (await darkRun()).plants.pages.map((p) => p.text).join('\n');
  const got = [...text.matchAll(/Rostlina\s*(\d\d)/g)].map((m) => m[1]);
  assert.deepEqual(got, Array.from({ length: 75 }, (_, i) => String(i + 1).padStart(2, '0')), 'the 75 rows, once each, in order');
  assert.ok(!solid(text).includes(solid('more not shown')), 'nothing is left out');
});

test('fr_exp_03_ac6_a_wide_map_is_whole_on_one_page', LONG, async () => {
  const pdf = (await everything()).pdfs['Široká mapa.pdf'];
  assert.ok(pdf, 'the PDF is saved');
  const nodes = readFileSync(join(FX, 'export/Pages/Široká mapa.md'), 'utf8').split('\n').flatMap((l) => /^> +- (.*)$/.exec(l)?.[1] ?? []);
  assert.equal(nodes.length, 61, 'setup: the nodes of the fixture');
  // The order of the text in a drawing is PDFKit's guess, so the letters are counted: a missing node leaves too few.
  const count = (s: string) => { const m: Record<string, number> = {}; for (const ch of solid(s)) m[ch] = (m[ch] ?? 0) + 1; return m; };
  const want = count(nodes.join(''));
  const pages = pdf.pages.filter((p) => { const have = count(p.text); return Object.entries(want).every(([ch, n]) => (have[ch] ?? 0) >= n); });
  assert.equal(pages.length, 1, 'one page has the text of every node');
  for (const word of ['úrovně', 'Rozvržení']) assert.ok(solid(pages[0].text).includes(word), `readable text: ${word}`);
  assert.deepEqual(overMargins(pdf), [], 'nothing is cut off or over the margins');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-05

test('fr_exp_05_ac1_page_sizes_and_margins', LONG, async () => {
  const { pdfs } = await everything();
  assert.equal(Object.keys(pdfs).length, NOTES.length + 1, 'every PDF');
  for (const [name, pdf] of Object.entries(pdfs)) {
    const [w, h] = name.includes('Letter') ? [612, 792] : [595.28, 841.89];
    assert.ok(pdf.pages.length > 0, `${name} has pages`);
    assert.deepEqual(pdf.pages.filter((p) => Math.abs(p.width - w) > 1 || Math.abs(p.height - h) > 1).map((p) => [p.width, p.height]), [], `${name}: every page is ${w} × ${h} pt`);
    assert.deepEqual(overMargins(pdf), [], `${name}: 20 mm margins`);
    const left = Math.min(...pdf.pages.flatMap((p) => p.lines.map((l) => l.x)));
    assert.ok(Math.abs(left - MARGIN) < 2, `${name}: the text starts at the margin: ${left} pt`);
  }
});

test('fr_exp_05_ac2_the_same_pdf_with_the_dark_theme', LONG, async () => {
  const day = (await everything()).pdfs['Plán zahrady.pdf'];
  const night = (await darkRun()).plan;
  assert.ok(day, 'the PDF is saved');
  assert.deepEqual(night.pages.map((p) => p.text), day.pages.map((p) => p.text), 'the same text on the same pages');
  assert.deepEqual(night.pages.map((p) => p.render), day.pages.map((p) => p.render), 'the same pixels');
  for (const p of night.pages) {
    assert.deepEqual(p.corner, [255, 255, 255], 'white paper');
    assert.ok(p.ink > 0 && p.ink < 0.3, `dark text on it: ${p.ink}`);
  }
});

/** The headings and paragraphs of the fixture `Dlouhá`: its lines of prose, not the line of code. Paragraphs repeat, so the
 *  headings between them keep a lost one from being taken for a later copy. */
const PROSE = readFileSync(join(FX, 'export', DLOUHA), 'utf8').split(/^---$/m)[2].split('\n').filter((l) => /^(## )?\p{L}/u.test(l) && !l.startsWith('zahrada-')).map((l) => l.replace(/^## /, ''));
for (const name of ['Dlouhá.pdf', 'Dlouhá Letter.pdf']) {
  test(`fr_exp_05_ac3_page_breaks (${name})`, LONG, async () => {
    const pdf = (await everything()).pdfs[name];
    assert.ok(pdf, 'the PDF is saved');
    assert.ok(pdf.pages.length > 10, `over 10 pages: ${pdf.pages.length}`);
    // Something cut by a page's edge is drawn on both pages, or over the margin.
    assert.deepEqual(overMargins(pdf), [], 'nothing reaches over the edge of its page');
    const text = pdf.pages.map((p) => p.text).join('\n');
    const rows = [...text.matchAll(/Řádek\s*(\d+)\s*tabulky/g)].map((m) => Number(m[1]));
    assert.deepEqual(rows, Array.from({ length: 120 }, (_, i) => i + 1), 'every row of the table once');
    const chapters = [...text.matchAll(/Kapitola\s*(\d+)/g)].map((m) => Number(m[1]));
    assert.deepEqual(chapters, Array.from({ length: 40 }, (_, i) => i + 1), 'every heading once');
    assert.equal(PROSE.length, 40 * 3, 'setup: a heading and two paragraphs in each of the 40 chapters');
    assert.equal(firstOutOfOrder(pdf, PROSE), null, 'every paragraph is whole, in order, also over a break');
    const images = pdf.pages.flatMap((p) => p.images.map((m) => `${m.pw} × ${m.ph}`)).sort();
    assert.deepEqual(images, ['1200 × 400', '300 × 900', '64 × 48'], 'every image once');
    const lined = pdf.pages.map(rowsOf);
    assert.deepEqual(lined.map((l) => l.at(-1) ?? '').filter((l) => /^Kapitola\s*\d+$/.test(l)), [], 'no heading is the last line of a page');
    const row = /Řádek\s*\d+\s*tabulky/;
    const tabled = lined.filter((l) => l.some((x) => row.test(x)));
    assert.ok(tabled.length >= 3, `the table runs over pages: ${tabled.length}`);
    for (const lines of tabled) {
      const first = lines.findIndex((x) => row.test(x));
      assert.equal(solid(lines[first - 1] ?? ''), 'DenPrácePoznámka', 'its header is above the first row on each of its pages');
    }
  });
}

test('fr_exp_05_ac4_wide_content_fits', LONG, async () => {
  for (const name of ['Dlouhá.pdf', 'Dlouhá Letter.pdf']) {
    const pdf = (await everything()).pdfs[name];
    assert.ok(pdf, `${name} is saved`);
    const wide = pdf.pages.flatMap((p) => p.images.filter((m) => m.pw === 1200).map((m) => ({ ...m, area: p.width - 2 * MARGIN })));
    assert.equal(wide.length, 1, `${name}: the wide image`);
    assert.ok(wide[0].w <= wide[0].area + 1.5, `${name}: it is no wider than the text area: ${wide[0].w} of ${wide[0].area} pt`);
    assert.ok(Math.abs(wide[0].w / wide[0].h - 3) < 0.05, `${name}: it keeps its proportions`);
    const code = pdf.pages.flatMap((p) => p.lines.filter((l) => /^[zahrd-]{20,}$/.test(l.text.trim())));
    assert.ok(code.length > 1, `${name}: the long code line wraps`);
    const source = /```txt\n(.*)\n```/.exec(readFileSync(join(FX, 'export/Pages/Dlouhá.md'), 'utf8'))![1];
    // A hyphen at the end of a line can be lost in PDFKit's text.
    const bare = (s: string) => s.replace(/[-\u00AD\u2010]/g, '');
    assert.ok(bare(pdfText(pdf)).includes(bare(solid(source))), `${name}: and is complete`);
    assert.deepEqual(overMargins(pdf), [], `${name}: nothing is over the margins`);
  }
});
