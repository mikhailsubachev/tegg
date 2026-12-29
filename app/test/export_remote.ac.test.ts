// Slice EX-P, L1: files that are only on Google Drive (`app/ui/src/export/remote.ts` `withoutRemote`; docs/contracts/
// android-export.md §4 "Files only on Drive"), docs/acceptance/export.md FR-EXP-02 AC-16: such a file is written by its
// name, as a missing one is, in the note, its embeds at any depth and the object's own file. The documents are the export
// fixture's (packages/doc/test/export-data.ts); the texts come from the shared writers. The page's side (the sync state,
// the message) is app/webkit/phone_export.ac.test.ts. Written from the AC and the contract only (D-61); the module is
// loaded inside each test (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { STRINGS, docOf, planZahrady, vaultFile, vlozeni, writers, type ExportBody, type ExportDoc } from '../../packages/doc/test/export-data';
import { need } from './read-helpers';

const ZAHON = '_attachments/Záhon.png';
const REKA = '_attachments/Řeka č. 2 (1)#.png';
const ROZPOCET = '_attachments/Rozpočet.pdf';
const KONEV = '_attachments/Konev.png';
const missing = { kind: 'missing' };

async function without(doc: ExportDoc, ...paths: string[]): Promise<ExportDoc> {
  const { withoutRemote } = await need('../ui/src/export/remote.ts', 'withoutRemote');
  return withoutRemote(doc, paths.map((path) => ({ path, size: 41_000 }))) as ExportDoc;
}
/** Every target of a body and its embeds, by the title of its note and the written name. */
function targets(b: ExportBody, out: [string, string, unknown][] = []): [string, string, unknown][] {
  for (const [k, t] of Object.entries(b.links)) out.push([b.title, k, t]);
  for (const e of b.embeds) if (e.body) targets(e.body, out);
  return out;
}

test('fr_exp_02_ac16_a_file_only_on_drive_is_missing_in_the_note', async () => {
  const doc = planZahrady();
  const got = await without(doc, ZAHON);
  assert.deepEqual(got, { ...planZahrady(), links: { ...planZahrady().links, 'Záhon.png': missing } }, 'only the target of that file changes');
  assert.deepEqual(doc, planZahrady(), 'the given document isn\'t changed');
});

test('fr_exp_02_ac16_the_written_text_has_its_name', async () => {
  const w = await writers();
  const got = await without(planZahrady(), ZAHON, ROZPOCET);
  const md = w.exportMarkdown(got, { properties: true });
  assert.deepEqual(md.files, [{ path: REKA, name: 'Řeka č. 2 (1)#.png' }], 'Markdown: the zip gets only the file that is on the phone');
  assert.deepEqual(md.missing, ['Záhon.png', 'Rozpočet.pdf'], 'Markdown: both are counted as missing');
  assert.ok(md.text.includes('\n\nZáhon.png\n\n') && md.text.includes('\n\nRozpočet.pdf\n\n'), 'Markdown: their names are in their places');
  assert.ok(!md.text.includes('attachments/Z') && !md.text.includes('attachments/Rozp'), 'Markdown: no link to a file that isn\'t in the zip');
  const txt = w.exportText(got, { properties: false, strings: STRINGS });
  assert.deepEqual(txt.missing, ['Záhon.png', 'Rozpočet.pdf'], 'plain text: both are counted as missing');
});

test('fr_exp_02_ac16_embeds_at_any_depth', async () => {
  const doc = vlozeni();
  // `Hloubka 3` is the third level of the embeds; it shows the image too.
  const deep = doc.embeds[6].body!.embeds[0].body!.embeds[0].body!;
  assert.equal(deep.title, 'Hloubka 3', 'setup: the third level');
  deep.links['Konev.png'] = { kind: 'file', path: KONEV };
  const before = JSON.parse(JSON.stringify(doc));
  const got = await without(doc, KONEV);
  const want = targets(before).map(([note, key, t]) => [note, key, (t as { path?: string }).path === KONEV ? missing : t]);
  assert.equal(want.filter(([, , t]) => t === missing).length, 4, 'setup: the image is in the full embed, two parts and the third level');
  assert.deepEqual(targets(got), want, 'every one of them is missing, the rest is as it was');
  assert.deepEqual(doc, before, 'the given document isn\'t changed, nor its embeds');
});

test('fr_exp_02_ac16_the_objects_own_file', async () => {
  const image = docOf('Images/Záhon.md', 'Záhon', vaultFile('Images/Záhon.md'), { file: { name: 'Záhon.png', target: { kind: 'file', path: ZAHON } } });
  assert.deepEqual((await without(image, ZAHON)).file, { name: 'Záhon.png', target: missing }, 'the file is missing, its name stays');
  assert.deepEqual((await without(image, KONEV)).file, image.file, 'another file on Drive changes nothing');
  const { files, missing: names } = (await writers()).exportMarkdown(await without(image, ZAHON), { properties: true });
  assert.deepEqual([files, names], [[], ['Záhon.png']], 'the writer counts it');
});

test('fr_exp_02_ac16_paths_are_compared_in_nfc', async () => {
  const nfd = ZAHON.normalize('NFD');
  assert.notEqual(nfd, ZAHON, 'setup: another spelling');
  assert.deepEqual((await without(planZahrady(), nfd)).links['Záhon.png'], missing, 'a decomposed path from the sync state');
  const doc = planZahrady();
  doc.links['Záhon.png'] = { kind: 'file', path: nfd };
  assert.deepEqual((await without(doc, ZAHON)).links['Záhon.png'], missing, 'a decomposed path in the document');
});

test('fr_exp_02_ac16_only_the_same_path_counts', async () => {
  assert.deepEqual(await without(planZahrady()), planZahrady(), 'nothing is only on Drive: the same document');
  assert.deepEqual(await without(vlozeni()), vlozeni(), 'the same with embeds');
  assert.deepEqual(await without(planZahrady(), 'Záhon.png', '_attachments/2026/Záhon.png', '_attachments/záhon.png', '_attachments', 'Pages/Nákup sazenic.md'), planZahrady(),
    'a file of the same name elsewhere, a folder or a note doesn\'t count');
});
