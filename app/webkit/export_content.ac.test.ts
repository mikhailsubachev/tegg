// Slice EX-1, L5 (WebKit + fake core): what the app gives `export_write` and `export_pdf` for the fixture's notes,
// docs/acceptance/export.md FR-EXP-02 AC-3, AC-5 (through the dialog), AC-13 (an Image or PDF object), FR-EXP-03 AC-1 (embeds), AC-3, AC-4 (queries),
// AC-5 (no rows lost), AC-6 (maps in text), FR-EXP-04 AC-1, AC-2 (properties), AC-4 (a broken header). The expected texts are
// tests/fixtures/vaults/export-expected/; the writers' details are packages/doc/test/export.ac.test.ts, the model's
// app/test/export_model.ac.test.ts. Interface docs/contracts/v1-export.md §1…§3, §5, §7.
// Written from the ACs and the contract only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { EX, MEDIA, PLANTS, PLANTS_YML, expectedFile, exportAs, exportVault, main, must, nfc, openNoteAt, startAt, swap, vaultFile } from './export-helpers';
import { mustBeOn } from './helpers';

test.use({ timezoneId: 'Europe/Prague' });

const file = (name: string) => ({ path: `_attachments/${name}`, name });

test('fr_exp_02_ac3_the_zip_of_a_note_with_files', async ({ page }) => {
  const core = await openNoteAt(page, EX.plan);
  const { id: _, ...args } = await exportAs(page, core, 'Markdown');
  assert.deepEqual(args, { note: 'Plán zahrady.md', text: expectedFile('Plán zahrady.md'), files: [file('Záhon.png'), file('Řeka č. 2 (1)#.png'), file('Rozpočet.pdf')] });
});

test('fr_exp_02_ac5_plain_text_of_the_note', async ({ page }) => {
  const core = await openNoteAt(page, EX.plan);
  const args = await exportAs(page, core, 'Plain text');
  assert.equal(args.text, expectedFile('Plán zahrady.txt'));
  assert.deepEqual(args.files, [], 'no files with plain text');
});

for (const { path, title, name, markdown, plain } of MEDIA) {
  test(`fr_exp_02_ac13_an_objects_file_comes_first (${title})`, async ({ page }) => {
    const header = vaultFile(path);
    assert.ok(header.includes(`\nfile: "[[${name}]]"\n`) && header.endsWith('\n---\n'), 'setup: the note has a file and no text');
    const core = await startAt(page, `note/${path}`, { vault: exportVault((f) => { f[nfc(path)] = `${header}Popis souboru.\n`; }) });
    await mustBeOn(page, title, 'setup: the note', 8000);
    const md = await exportAs(page, core, 'Markdown');
    assert.deepEqual([md.note, md.text, md.files], [`${title}.md`, `${header}${markdown}\n\nPopis souboru.\n`, [file(name)]], 'Markdown: the file after the header, and in the zip');
    const off = await exportAs(page, core, 'Markdown', { properties: false });
    assert.deepEqual([off.text, off.files], [`# ${title}\n\n${markdown}\n\nPopis souboru.\n`, [file(name)]], 'Markdown without properties: after the title');
    const txt = await exportAs(page, core, 'Plain text');
    assert.deepEqual([txt.text, txt.files], [`${title}\n\n${plain}\n\nPopis souboru.\n`, []], 'plain text: its name');
    const { doc } = await exportAs(page, core, 'PDF');
    assert.deepEqual(doc.file, { name, target: { kind: 'file', path: `_attachments/${name}` } }, 'PDF: the print page gets the file');
  });
}
test('fr_exp_02_ac13_an_object_without_a_text_has_its_file', async ({ page }) => {
  for (const { path, title, name, plain } of MEDIA) {
    const p = await page.context().newPage();
    const core = await startAt(p, `note/${path}`);
    await mustBeOn(p, title, 'setup: the note', 8000);
    assert.deepEqual((await exportAs(p, core, 'Markdown')).files, [file(name)], `${title}: the zip has the file`);
    assert.equal((await exportAs(p, core, 'Plain text')).text, `${title}\n\n${plain}\n`, `${title}: plain text`);
    await p.close();
  }
});
test('fr_exp_02_ac13_an_ordinary_note_has_no_file_of_its_own', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen);
  assert.equal((await exportAs(page, core, 'PDF')).doc.file, null);
});

test('fr_exp_03_ac1_embedded_notes', async ({ page }) => {
  const core = await openNoteAt(page, EX.vlozeni);
  const md = await exportAs(page, core, 'Markdown');
  assert.equal(md.text, expectedFile('Vložení.md'));
  assert.deepEqual(md.files, [file('Konev.png')], 'the embedded note\'s image, once');
  assert.equal((await exportAs(page, core, 'Plain text')).text, expectedFile('Vložení.txt'));
  const { doc } = await exportAs(page, core, 'PDF');
  assert.deepEqual(doc.embeds.map((e: any) => [e.title, e.show]), [
    ['Postup zalévání', 'full'], ['Postup zalévání', 'part'], ['Postup zalévání', 'part'], ['Jana Zahradníková', 'card'], ['Nákup sazenic', 'title'], ['Kruh', 'full'],
    ['Hloubka 1', 'full'], ['Neexistující poznámka', 'title'], ['Stará zahrada', 'title'],
  ], 'PDF: the same embeds');
});

test('fr_exp_03_ac3_query_blocks', async ({ page }) => {
  const core = await openNoteAt(page, EX.dotazy);
  assert.equal((await exportAs(page, core, 'Markdown')).text, expectedFile('Dotazy.md'));
  assert.equal((await exportAs(page, core, 'Plain text')).text, expectedFile('Dotazy.txt'));
  const { doc } = await exportAs(page, core, 'PDF');
  const table = doc.queries[1];
  assert.deepEqual([table.display, table.columns, table.more], ['table', ['Title', 'Světlo', 'Výška'], '25 more not shown']);
  assert.deepEqual(table.groups.flatMap((g: any) => g.rows.map((r: any) => r.cells[0])), PLANTS.slice(0, 50), 'PDF: the first 50, in order');
});

test('fr_exp_03_ac3_results_at_the_time_of_the_export', async ({ page }) => {
  const core = await openNoteAt(page, EX.dotazy);
  await must(main(page).getByText('Severní záhon').first(), 'setup: the list is drawn', 8000);
  await core.setFile('Záhony/Alejový záhon.md', vaultFile('Záhony/Severní záhon.md').replaceAll('Severní záhon', 'Alejový záhon').replace(/^id: .*$/m, 'id: 01JBEX1ZAH0000000000000099'));
  const { text } = await exportAs(page, core, 'Plain text');
  assert.ok(text.includes('Záhony podle názvu\n\n- Alejový záhon\n- Jižní záhon\n'), `the new note is in the list: ${text.slice(0, 200)}`);
});

test('fr_exp_03_ac4_groups_and_messages_reach_the_pdf', async ({ page }) => {
  const core = await openNoteAt(page, EX.dotazy);
  const { doc } = await exportAs(page, core, 'PDF');
  const groups = (q: any) => q.groups.map((g: any) => [g.name, g.rows.map((r: any) => r.cells[0])]);
  const byLight = [['Slunce', ['Jižní záhon', 'U plotu']], ['Polostín', ['Pod ořechem']], ['Stín', ['Severní záhon']], ['No Světlo', ['Za domem']]];
  const all = [[null, ['Jižní záhon', 'Pod ořechem', 'Severní záhon', 'U plotu', 'Za domem']]];
  assert.deepEqual(doc.queries.slice(2, 7).map((q: any) => [q.display, groups(q), q.message]), [['list', byLight, null], ['table', byLight, null], ['list', all, null], ['list', byLight, null], ['list', all, null]]);
  assert.deepEqual(doc.queries.slice(7).map((q: any) => [groups(q), q.message]), [[[], 'No objects match.'], [[], 'The query “Neexistující dotaz” doesn\'t exist.']]);
});

test('fr_exp_03_ac5_seventy_five_rows_reach_the_pdf', async ({ page }) => {
  const core = await openNoteAt(page, EX.dotazy, { vault: exportVault((f) => swap(f, PLANTS_YML, '\nlimit: 50\n', '\nlimit: 200\n')) });
  const { doc } = await exportAs(page, core, 'PDF');
  assert.deepEqual(doc.queries[1].groups.flatMap((g: any) => g.rows.map((r: any) => r.cells[0])), PLANTS, 'all 75, in order');
  assert.equal(doc.queries[1].more, null, 'nothing is left out');
});

test('fr_exp_03_ac6_a_map_is_its_list_in_text', async ({ page }) => {
  const core = await openNoteAt(page, 'Pages/Široká mapa.md');
  assert.equal((await exportAs(page, core, 'Markdown')).text, vaultFile('Pages/Široká mapa.md'), 'Markdown: the label and the list as written');
  assert.equal((await exportAs(page, core, 'Plain text')).text, expectedFile('Široká mapa.txt'));
});

// ------------------------------------------------------------------------------------------------ FR-EXP-04

test('fr_exp_04_ac1_markdown_with_and_without_properties', async ({ page }) => {
  const core = await openNoteAt(page, EX.plot);
  const note = vaultFile(EX.plot);
  assert.equal((await exportAs(page, core, 'Markdown')).text, note, 'on at first: the header as it is');
  assert.equal((await exportAs(page, core, 'Markdown', { properties: false })).text, '# Nový plot\n\nPlot kolem celé zahrady.\n', 'off: the title instead');
});

test('fr_exp_04_ac1_the_title_is_not_repeated', async ({ page }) => {
  const text = '---\ntitle: Nadpis\n---\n# Nadpis\n\nŽivý plot.\n';
  const core = await openNoteAt(page, 'Pages/Nadpis.md', { vault: exportVault((f) => { f['Pages/Nadpis.md'] = text; }) });
  assert.equal((await exportAs(page, core, 'Markdown', { properties: false })).text, '# Nadpis\n\nŽivý plot.\n');
});

const PROPERTIES = [['Stav', 'Aktivní'], ['Začátek', '2027-03-08'], ['Stavební povolení', 'Yes'], ['Pronájem strojů', 'No'], ['Vedoucí', 'Jana Zahradníková'], ['Řemesla', 'Tesař, Natěrač'], ['Počet dnů', '14']];
test('fr_exp_04_ac2_plain_text_and_pdf_with_and_without_properties', async ({ page }) => {
  const core = await openNoteAt(page, EX.plot);
  assert.equal((await exportAs(page, core, 'Plain text')).text, 'Nový plot\n\nPlot kolem celé zahrady.\n', 'off at first');
  assert.equal((await exportAs(page, core, 'Plain text', { properties: true })).text, `Nový plot\n\n${PROPERTIES.map(([n, v]) => `${n}: ${v}\n`).join('')}\nPlot kolem celé zahrady.\n`, 'on: the properties the note shows');
  assert.equal((await exportAs(page, core, 'PDF')).properties, false, 'PDF: off at first');
  const pdf = await exportAs(page, core, 'PDF', { properties: true });
  assert.equal(pdf.properties, true);
  assert.deepEqual(pdf.doc.properties, PROPERTIES.map(([name, value]) => ({ name, value })));
});

test('fr_exp_04_ac2_tags_first_and_nothing_the_note_does_not_show', async ({ page }) => {
  const TYPE = '.tegg/types/projekt.yml';
  // The type hides `dny` and doesn't know `barva`: both are under `Other properties` (D-3523).
  const vault = exportVault((f) => {
    swap(f, TYPE, 'preview: [stav]\n', 'preview: [stav]\nhidden: [dny]\n');
    swap(f, EX.plot, 'dny: 14\n', 'dny: 14\nbarva: Zelenkavá\ntags: [zahrada, dřevo]\n');
  });
  const core = await openNoteAt(page, EX.plot, { vault });
  const want = [['Tags', 'zahrada, dřevo'], ...PROPERTIES.filter(([n]) => n !== 'Počet dnů')];
  assert.equal(want.length, PROPERTIES.length, 'setup: one more, one less');
  const { text } = await exportAs(page, core, 'Plain text', { properties: true });
  assert.equal(text, `Nový plot\n\n${want.map(([n, v]) => `${n}: ${v}\n`).join('')}\nPlot kolem celé zahrady.\n`, 'plain text: Tags first; no hidden or unknown property, no Created, no Modified');
  const { doc } = await exportAs(page, core, 'PDF', { properties: true });
  assert.deepEqual(doc.properties, want.map(([name, value]) => ({ name, value })), 'PDF: the same');
  assert.equal((await exportAs(page, core, 'Markdown', { properties: true })).text, vault.files[nfc(EX.plot)], 'Markdown keeps the whole header');
});

test('fr_exp_04_ac4_a_broken_header', async ({ page }) => {
  const file = vaultFile(EX.rozbita);
  const core = await startAt(page, `note/${nfc(EX.rozbita)}`);
  await mustBeOn(page, 'Rozbitá hlavička', 'setup: the note', 8000);
  const md = await exportAs(page, core, 'Markdown');
  assert.deepEqual([md.text, md.files], [file, []], 'Markdown with properties: the file as it is');
  assert.equal((await exportAs(page, core, 'Markdown', { properties: false })).text, `# Rozbitá hlavička\n\n${file}`, 'Markdown without: the title, then the text');
  assert.equal((await exportAs(page, core, 'Plain text')).text, `Rozbitá hlavička\n\n${file}`, 'plain text: the title, then what the source view shows');
  const { doc } = await exportAs(page, core, 'PDF');
  assert.deepEqual([doc.broken, doc.text], [true, file], 'PDF: the whole source');
});
