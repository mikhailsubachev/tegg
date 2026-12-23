// Slice EX-1, L1: the export model (`app/ui/src/export/model.ts` `buildExport`, `exportFileName`; docs/contracts/
// v1-export.md §1): the targets of links and files, embeds after the embed tree, query snapshots and properties.
// FR-EXP-02 AC-1, AC-3, AC-4, AC-11, FR-EXP-03 AC-1…AC-4, FR-EXP-04 AC-2, AC-4 (docs/acceptance/export.md). The fixture is
// tests/fixtures/vaults/export/; `embedNotes` and `queryRun` are in-memory twins (app/ui/test/). The writers are
// packages/doc/test/export.ac.test.ts. Written from the ACs and the contract only (D-61); the module is loaded inside each
// test (TS-I1).
import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as docModule from '@tegg/doc';
import { cardsFor } from '../ui/test/fake-cards';
import { objects, resolver } from '../ui/test/fake-links';
import { queryRun } from '../ui/test/fake-queries';
import { listTypes } from '../ui/test/fake-schema';
import { REPO, catalog, load, need } from './read-helpers';

const VAULTS = join(REPO, 'tests/fixtures/vaults');
const ENV = { today: '2026-12-22', zone: 'Europe/Prague', weekStart: 1, locale: 'cs' };
type Files = Record<string, string>;

/** The fixture with `new-empty/.tegg/`, as the README says: text files, and the paths of the others. */
function vault(edit: Files = {}): { files: Files; bin: string[] } {
  const files: Files = {};
  const bin: string[] = [];
  const walk = (root: string, prefix: string, d = root) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { walk(root, prefix, p); continue; }
      const rel = (prefix + relative(root, p)).normalize('NFC');
      if (rel === 'README.md') continue;
      if (/\.(md|yml)$/.test(rel)) files[rel] = readFileSync(p, 'utf8');
      else bin.push(rel);
    }
  };
  walk(join(VAULTS, 'new-empty/.tegg'), '.tegg/');
  walk(join(VAULTS, 'export'), '');
  return { files: { ...files, ...edit }, bin };
}

/** The media rules of ms6-trash-media §3.2 the fixture needs: a path from the note, an exact path, then the file's name. */
function media(bin: string[], from: string, target: string): string | null {
  const t = target.normalize('NFC');
  if (/^\.\.?\//.test(t)) {
    const at = join(from, '..', t);
    return bin.find((b) => b === at) ?? null;
  }
  return bin.find((b) => b === t) ?? bin.find((b) => b.split('/').pop() === t) ?? null;
}

type Host = { source: { kind: string; body?: string }; host: string | null; env: unknown };
/** `buildExport` on a note of the fixture. `queryRun` answers every result, as the core does (D-1451); `embedNotes`
 *  resolves files too (`embed_load` with `media: true`). */
async function build(path: string, o: { edit?: Files } = {}) {
  const m = await need('../ui/src/export/model.ts', 'buildExport', 'exportFileName');
  const { linkTargets } = await need('../ui/src/read/ReadView.tsx', 'linkTargets');
  const { files, bin } = vault(o.edit);
  const objs = await objects(files);
  const find = resolver(objs);
  const linksOf = (from: string, text: string) => (linkTargets(text) as string[]).map((target) => {
    const f = media(bin, from, target);
    if (f) return { target, kind: 'media', path: f, title: f.split('/').pop()!, type: f.endsWith('.pdf') ? 'pdf' : 'image', object: null };
    const r = find(from, target);
    const hit = objs.find((x) => x.path === r.path);
    return { target, kind: r.kind, path: r.path, title: hit?.title ?? null, type: hit?.type ?? null };
  });
  const loads: string[][] = [];
  const runs: Host[] = [];
  const types = listTypes(files, {});
  const deps = {
    embedNotes: async (paths: string[]) => {
      loads.push([...paths]);
      return paths.map((p) => {
        const text = p.startsWith('.trash/') ? undefined : files[p];
        return text === undefined ? { path: p, state: 'missing', text: null, version: null, utf8: true, links: [], card: null }
          : { path: p, state: 'ok', text, version: { mtimeNs: '1', size: text.length, hash: 'h' }, utf8: true, links: linksOf(p, text), card: cardsFor(files, [p], { bin })[p] ?? null };
      });
    },
    queryRun: async (source: any, host: string | null, env: any) => {
      runs.push({ source, host, env });
      return queryRun(source, host, env, files, types, { bin });
    },
  };
  assert.ok(files[path] !== undefined, `setup: ${path} is in the fixture`);
  const doc = await m.buildExport({ path, text: files[path], links: linksOf(path, files[path]) }, types, ENV, deps);
  return { doc: doc as any, loads, runs, files };
}
const shown = (b: any): string => b.text.slice(b.from, b.to);
const expected = (name: string) => readFileSync(join(VAULTS, 'export-expected', name), 'utf8');
const markdown = (doc: unknown) => {
  const f = (docModule as unknown as Record<string, unknown>).exportMarkdown;
  assert.equal(typeof f, 'function', '@tegg/doc exports exportMarkdown (v1-export §1)');
  return (f as (d: unknown, o: { properties: boolean }) => { text: string; files: unknown[]; missing: string[] })(doc, { properties: true });
};

const dates = async () => (await load('../ui/src/i18n/dates.ts'))!;
beforeEach(async () => {
  await catalog();
  (await load('../ui/src/i18n/collate.ts'))!.setCollationLocale('cs-CZ');
  (await dates()).setDateTimeSetting({ date: 'iso', time: '24', week: 'monday' });
});
afterEach(async () => { vi.useRealTimers(); (await dates()).setDateTimeSetting(undefined); });

// ------------------------------------------------------------------------------------------------ FR-EXP-02

test('fr_exp_02_ac1_file_names_of_an_export', async () => {
  const { exportFileName } = await need('../ui/src/export/model.ts', 'exportFileName');
  for (const ext of ['md', 'zip', 'txt', 'pdf']) {
    assert.equal(exportFileName('Pages/Plán zahrady.md', ext), `Plán zahrady.${ext}`);
    assert.equal(exportFileName('Pages/Plán zahrady.md'.normalize('NFD'), ext), `Plán zahrady.${ext}`, 'NFC');
  }
  assert.equal(exportFileName('Poznámka.md', 'txt'), 'Poznámka.txt', 'a note in the root');
  assert.equal(exportFileName('Pages/Verze 1.2.md', 'pdf'), 'Verze 1.2.pdf', 'only `.md` goes');
  assert.equal(exportFileName('Pages/Úkoly (2).md', 'zip'), 'Úkoly (2).zip');
});

test('fr_exp_02_ac1_the_model_of_a_note_without_files', async () => {
  const { doc, loads, runs, files } = await build('Pages/Jen text.md');
  assert.deepEqual([doc.path, doc.title, doc.broken], ['Pages/Jen text.md', 'Jen text', false]);
  assert.equal(doc.text, files['Pages/Jen text.md'], 'the whole file');
  assert.equal(shown(doc), files['Pages/Jen text.md'].split('\n---\n')[1], 'the body');
  assert.deepEqual([doc.links, doc.embeds, doc.queries], [{}, [], []]);
  assert.deepEqual([loads.flat(), runs], [[], []], 'nothing is asked');
});

test('fr_exp_02_ac3_targets_of_notes_and_files', async () => {
  const { doc } = await build('Pages/Plán zahrady.md');
  assert.deepEqual(doc.links['Záhon.png'], { kind: 'file', path: '_attachments/Záhon.png' });
  assert.deepEqual(doc.links['../_attachments/Řeka č. 2 (1)#.png'], { kind: 'file', path: '_attachments/Řeka č. 2 (1)#.png' });
  assert.deepEqual(doc.links['Rozpočet.pdf'], { kind: 'file', path: '_attachments/Rozpočet.pdf' });
  assert.deepEqual([doc.links['Nákup sazenic'], doc.links['./Nákup sazenic.md']], [{ kind: 'note' }, { kind: 'note' }]);
  assert.deepEqual([doc.linkTitles['Nákup sazenic'], doc.linkTitles['./Nákup sazenic.md']], ['Nákup sazenic', 'Nákup sazenic']);
  assert.deepEqual([doc.embeds, doc.queries], [[], []], 'an embedded file is not an embedded note');
});

test('fr_exp_02_ac2_a_link_to_a_day_is_its_date_as_in_the_note', async () => {
  // D-320: the note shows a day as `YYYY-MM-DD`, whatever the date format and the title in the day's file.
  (await dates()).setDateTimeSetting({ date: 'long', time: '24', week: 'monday' });
  const text = '---\ntitle: Dny\n---\nViz [[2026-12-24]] a [[2026-12-25]].\n';
  const day = '---\nid: 01JBEX10000000000000000098\ntype: daily-note\ntitle: Štědrý den\ndate: 2026-12-24\n---\nKapr.\n';
  const { doc } = await build('Pages/Dny.md', { edit: { 'Pages/Dny.md': text, 'Daily/2026-12-24.md': day } });
  assert.equal(markdown(doc).text, text.replaceAll('[[', '').replaceAll(']]', ''), 'one day has a note, the other has none');
});

test('fr_exp_02_ac3_files_of_an_embedded_note', async () => {
  const { doc } = await build('Pages/Vložení.md');
  assert.deepEqual(doc.embeds[0]?.body?.links['Konev.png'], { kind: 'file', path: '_attachments/Konev.png' });
});

test('fr_exp_02_ac4_two_files_of_one_name_keep_their_paths', async () => {
  const { doc } = await build('Pages/Dvě schémata.md');
  assert.deepEqual([doc.links['_attachments/a.png'], doc.links['_attachments/2026/a.png']], [{ kind: 'file', path: '_attachments/a.png' }, { kind: 'file', path: '_attachments/2026/a.png' }]);
});

test('fr_exp_02_ac11_a_file_that_is_not_there', async () => {
  const { doc } = await build('Pages/Chybí obrázek.md');
  assert.deepEqual(doc.links['Ztracený obrázek.png'], { kind: 'missing' });
});

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-13

test('fr_exp_02_ac13_the_file_of_an_image_or_pdf_object', async () => {
  for (const [path, name, link] of [['Images/Záhon.md', 'Záhon.png', '![Záhon.png](attachments/Záhon.png)'], ['PDFs/Rozpočet.md', 'Rozpočet.pdf', '[Rozpočet.pdf](attachments/Rozpočet.pdf)']]) {
    const text = `${vault().files[path]}Popis.\n`;
    const { doc } = await build(path, { edit: { [path]: text } });
    assert.deepEqual(doc.file, { name, target: { kind: 'file', path: `_attachments/${name}` } }, path);
    assert.deepEqual(markdown(doc), { text: text.replace(/Popis\.\n$/, `${link}\n\nPopis.\n`), files: [{ path: `_attachments/${name}`, name }], missing: [] }, `${path}: the header is as in the file`);
  }
});

test('fr_exp_02_ac13_the_properties_of_an_image_or_pdf_object', async () => {
  // Without `File`: the file itself is there. `Size` as the note shows it.
  const image = vault().files['Images/Záhon.md'];
  assert.ok(image.includes('\nsize: 151\n'), 'setup');
  const { doc } = await build('Images/Záhon.md', { edit: { 'Images/Záhon.md': image.replace('size: 151', 'size: 1234') } });
  assert.deepEqual(doc.properties, [{ name: 'Media type', value: 'image/png' }, { name: 'Size', value: '1.2 KB' }, { name: 'Width', value: '64' }, { name: 'Height', value: '48' }]);
  assert.deepEqual((await build('PDFs/Rozpočet.md')).doc.properties, [{ name: 'Media type', value: 'application/pdf' }, { name: 'Size', value: '844 bytes' }, { name: 'Pages', value: '2' }]);
});

test('fr_exp_02_ac13_an_object_whose_file_is_missing', async () => {
  const text = vault().files['Images/Záhon.md'].replaceAll('Záhon', 'Ztracená') + 'Popis.\n';
  const { doc } = await build('Images/Ztracená.md', { edit: { 'Images/Ztracená.md': text } });
  assert.deepEqual(doc.file, { name: 'Ztracená.png', target: { kind: 'missing' } });
  assert.deepEqual(markdown(doc), { text: text.replace(/Popis\.\n$/, 'Ztracená.png\n\nPopis.\n'), files: [], missing: ['Ztracená.png'] });
});

test('fr_exp_02_ac13_only_an_image_or_pdf_object_has_a_file', async () => {
  for (const path of ['Pages/Jen text.md', 'Pages/Plán zahrady.md', 'Projekty/Nový plot.md']) assert.equal((await build(path)).doc.file, null, path);
});

test('fr_exp_02_ac13_an_embedded_image_object_is_a_card', async () => {
  const text = '---\ntitle: Album\n---\nPřed.\n\n![[Images/Záhon]]\n';
  const { doc } = await build('Pages/Album.md', { edit: { 'Pages/Album.md': text } });
  assert.deepEqual([doc.file, doc.embeds.map((e: any) => [e.value, e.show, e.title, e.body])], [null, [['Images/Záhon', 'card', 'Záhon', null]]]);
  const out = markdown(doc);
  assert.deepEqual([out.files, out.missing], [[], []], 'the picture isn’t exported');
  assert.ok(out.text.startsWith('---\ntitle: Album\n---\nPřed.\n\n**Záhon**\n'), out.text);
});

// ------------------------------------------------------------------------------------------------ FR-EXP-03 AC-1, AC-2

test('fr_exp_03_ac1_each_embed_in_its_display_mode', async () => {
  const { doc, files } = await build('Pages/Vložení.md');
  assert.deepEqual(doc.embeds.map((e: any) => [e.value, e.show, e.title]), [
    ['Postup zalévání', 'full', 'Postup zalévání'], ['Postup zalévání#Večer', 'part', 'Postup zalévání'], ['Postup zalévání#^ranni', 'part', 'Postup zalévání'],
    ['Jana Zahradníková', 'card', 'Jana Zahradníková'], ['Nákup sazenic|link', 'title', 'Nákup sazenic'], ['Kruh', 'full', 'Kruh'], ['Hloubka 1', 'full', 'Hloubka 1'],
    ['Neexistující poznámka', 'title', 'Neexistující poznámka'], ['Stará zahrada', 'title', 'Stará zahrada'],
  ]);
  const lines = files['Pages/Vložení.md'].split('\n');
  assert.deepEqual(doc.embeds.map((e: any) => lines[e.line - 1]), doc.embeds.map((e: any) => `![[${e.value}]]`), 'the line of each');
  const [full, section, block] = doc.embeds;
  assert.equal(shown(full.body), files['Pages/Postup zalévání.md'].split('\n---\n')[1], 'full: the body without its header');
  assert.equal(shown(section.body).trim(), 'Zalít záhony u plotu.\n\n![[Konev.png]]', 'a section: only that part');
  assert.equal(shown(block.body).trim(), 'Konev naplnit večer předem. ^ranni', 'a block: only that block');
  assert.deepEqual(doc.embeds.filter((e: any) => e.show === 'card' || e.show === 'title').map((e: any) => e.body), [null, null, null, null], 'no text with a card or a title');
});

test('fr_exp_03_ac1_a_card_has_its_card_properties', async () => {
  const { doc } = await build('Pages/Vložení.md');
  assert.deepEqual(doc.embeds.map((e: any) => e.properties), doc.embeds.map((e: any) => (e.show === 'card' ? [{ name: 'Firma', value: 'Zahrady Kopretina' }, { name: 'Město', value: 'Říčany' }] : [])));
});

test('fr_exp_03_ac1_an_embed_that_is_not_alone_is_a_title', async () => {
  // D-419, also with a display mode of its own.
  const text = '---\ntitle: Místa\n---\nV textu ![[Jen text]].\n\n- ![[Jen text|full]]\n\n> ![[Jen text]]\n\n> [!tip] Rada\n> ![[Jen text|card]]\n\n| A |\n| --- |\n| ![[Jen text]] |\n\n![[Jen text]]\n';
  const { doc } = await build('Pages/Místa.md', { edit: { 'Pages/Místa.md': text } });
  assert.deepEqual(doc.embeds.map((e: any) => [e.value, e.line, e.show, e.title, e.body === null]), [
    ['Jen text', 4, 'title', 'Jen text', true], ['Jen text|full', 6, 'title', 'Jen text', true], ['Jen text', 8, 'title', 'Jen text', true],
    ['Jen text|card', 11, 'title', 'Jen text', true], ['Jen text', 15, 'title', 'Jen text', true], ['Jen text', 17, 'full', 'Jen text', false],
  ]);
});

test('fr_exp_03_ac1_titles_are_the_notes_titles_not_their_file_names', async () => {
  const { files } = vault();
  const named = (path: string, title: string) => ({ [path]: files[path].replace(/^title: .*$/m, `title: ${title}`) });
  const edit = {
    ...named('Pages/Nákup sazenic.md', 'Seznam na sobotu'), ...named('Pages/Postup zalévání.md', 'Jak zalévat'),
    ...named('Osoby/Jana Zahradníková.md', 'Ing. Jana'), ...named('Záhony/U plotu.md', 'Záhon u vrat'),
  };
  const plan = (await build('Pages/Plán zahrady.md', { edit })).doc;
  assert.deepEqual([plan.linkTitles['Nákup sazenic'], plan.linkTitles['./Nákup sazenic.md']], ['Seznam na sobotu', 'Seznam na sobotu'], 'a linked note');
  const { embeds } = (await build('Pages/Vložení.md', { edit })).doc;
  assert.deepEqual([embeds[0].title, embeds[0].body.title, embeds[3].title, embeds[4].title], ['Jak zalévat', 'Jak zalévat', 'Ing. Jana', 'Seznam na sobotu'], 'embeds: full, card and link');
  const { properties } = (await build('Projekty/Nový plot.md', { edit })).doc;
  assert.deepEqual(properties.find((p: any) => p.name === 'Vedoucí'), { name: 'Vedoucí', value: 'Ing. Jana' }, 'a relation');
  const { queries } = (await build('Pages/Dotazy.md', { edit })).doc;
  assert.deepEqual(queries[0].groups[0].rows.find((x: any) => x.path === 'Záhony/U plotu.md'), { path: 'Záhony/U plotu.md', cells: ['Záhon u vrat'] }, 'a query row');
});

test('fr_exp_03_ac1_card_properties_follow_the_types_card', async () => {
  const [TYPE, JANA] = ['.tegg/types/osoba.yml', 'Osoby/Jana Zahradníková.md'];
  const { files } = vault();
  const type = files[TYPE].replace('card: [firma, město]', 'card: [body, město, description, firma]');
  const card = async (jana: string) => (await build('Pages/Vložení.md', { edit: { [TYPE]: type, [JANA]: jana } })).doc.embeds[3];
  const jana = files[JANA].replace('firma:', 'description: Zná každou růži\nfirma:');
  assert.deepEqual((await card(jana))?.properties, [{ name: 'Město', value: 'Říčany' }, { name: 'Firma', value: 'Zahrady Kopretina' }], 'the card’s order, without the text and the description');
  assert.deepEqual((await card(jana.replace(/^firma:.*\n/m, '')))?.properties, [{ name: 'Město', value: 'Říčany' }], 'nothing without a value');
});

test('fr_exp_03_ac1_a_card_with_tags_and_dates', async () => {
  const [TYPE, JANA] = ['.tegg/types/osoba.yml', 'Osoby/Jana Zahradníková.md'];
  const { files } = vault();
  const { noteDateText } = await need('../ui/src/types/noteDates.ts', 'noteDateText');
  // The dates as the note's `⋯` menu shows them; `now` is any later day, so neither is `Today`.
  const date = (raw: string) => { assert.ok(files[JANA].includes(`: ${raw}\n`), 'setup'); return noteDateText(raw, Date.parse('2026-12-22T12:00:00Z')) as string; };
  const edit = {
    [TYPE]: files[TYPE].replace('card: [firma, město]', 'card: [tags, město, created, modified]'),
    [JANA]: files[JANA].replace('firma:', 'tags:\n  - růže\n  - Zahradníci\nfirma:'),
  };
  assert.deepEqual((await build('Pages/Vložení.md', { edit })).doc.embeds[3]?.properties, [
    { name: 'Tags', value: 'růže, Zahradníci' }, { name: 'Město', value: 'Říčany' },
    { name: 'Created', value: date('2026-12-01T09:00:00+01:00') }, { name: 'Modified', value: date('2026-12-10T18:30:00+01:00') },
  ]);
});

test('fr_exp_03_ac1_a_missing_section_or_block_is_the_title', async () => {
  const text = '---\ntitle: Části\n---\n![[Postup zalévání#Poledne]]\n\n![[Postup zalévání#^neni]]\n';
  const { doc } = await build('Pages/Části.md', { edit: { 'Pages/Části.md': text } });
  assert.deepEqual(doc.embeds.map((e: any) => [e.value, e.show, e.title, e.properties, e.body]), [
    ['Postup zalévání#Poledne', 'title', 'Postup zalévání', [], null], ['Postup zalévání#^neni', 'title', 'Postup zalévání', [], null],
  ]);
});

test('fr_exp_03_ac2_a_circle_and_the_fourth_level_are_titles', async () => {
  const { doc, loads } = await build('Pages/Vložení.md');
  const kruh = doc.embeds.find((e: any) => e.value === 'Kruh');
  assert.deepEqual(kruh?.body?.embeds.map((e: any) => [e.value, e.show, e.title, e.body]), [['Vložení', 'title', 'Vložení', null]], 'the circle ends');
  const chain: unknown[] = [];
  for (let e = doc.embeds.find((x: any) => x.value === 'Hloubka 1'); e; e = e.body?.embeds[0]) chain.push([e.title, e.show]);
  assert.deepEqual(chain, [['Hloubka 1', 'full'], ['Hloubka 2', 'full'], ['Hloubka 3', 'full'], ['Hloubka 4', 'title']]);
  assert.ok(!loads.flat().some((p) => p.startsWith('.trash/')), 'a trashed note is not read');
});

test('fr_exp_03_ac1_embeds_from_the_vault_to_markdown', async () => {
  const out = markdown((await build('Pages/Vložení.md')).doc);
  assert.equal(out.text, expected('Vložení.md'));
  assert.deepEqual(out.files, [{ path: '_attachments/Konev.png', name: 'Konev.png' }]);
});

// ------------------------------------------------------------------------------------------------ FR-EXP-03 AC-3, AC-4

test('fr_exp_03_ac3_a_table_with_its_columns_and_the_first_fifty', async () => {
  const { doc } = await build('Pages/Dotazy.md');
  const q = doc.queries[1];
  assert.deepEqual([q?.title, q?.display, q?.columns, q?.message], ['Všechny rostliny', 'table', ['Title', 'Světlo', 'Výška'], null]);
  assert.deepEqual(q.groups.map((g: any) => [g.name, g.rows.length]), [[null, 50]]);
  assert.deepEqual([q.groups[0].rows[0], q.groups[0].rows[49]], [
    { path: 'Rostliny/Rostlina 01.md', cells: ['Rostlina 01', 'Slunce', '10'] }, { path: 'Rostliny/Rostlina 50.md', cells: ['Rostlina 50', 'Polostín', '59'] },
  ]);
  assert.equal(q.more, '25 more not shown');
});

const PLANTS = '.tegg/queries/Všechny rostliny.yml';
/** A note with one block of the 75 plants, and what its query file's limit is. */
async function plants(usage: string, limit = 50) {
  const file = vault().files[PLANTS];
  assert.ok(file.includes('\nlimit: 50\n'), 'setup: the limit');
  const text = `---\ntitle: Přehled\n---\n\`\`\`query\nsaved: Všechny rostliny\n${usage}\`\`\`\n`;
  const { doc } = await build('Pages/Přehled.md', { edit: { 'Pages/Přehled.md': text, [PLANTS]: file.replace('\nlimit: 50\n', `\nlimit: ${limit}\n`) } });
  const q = doc.queries[0];
  return { display: q?.display, groups: q?.groups.map((g: any) => [g.name, g.rows.length]), more: q?.more };
}
test('fr_exp_03_ac3_the_limit_holds_for_an_ungrouped_list_and_table', async () => {
  assert.deepEqual(await plants(''), { display: 'table', groups: [[null, 50]], more: '25 more not shown' });
  assert.deepEqual(await plants('view: list\n'), { display: 'list', groups: [[null, 50]], more: '25 more not shown' });
  assert.deepEqual(await plants('', 74), { display: 'table', groups: [[null, 74]], more: '1 more not shown' });
  for (const n of [75, 200]) assert.deepEqual(await plants('', n), { display: 'table', groups: [[null, 75]], more: null }, `limit ${n}: every row`);
});

test('fr_exp_03_ac4_groups_walls_and_graphs_have_every_result', async () => {
  const thirds = [['Slunce', 25], ['Polostín', 25], ['Stín', 25]];
  assert.deepEqual(await plants('group_by: světlo\n'), { display: 'table', groups: thirds, more: null }, 'a grouped table');
  assert.deepEqual(await plants('view: list\ngroup_by: světlo\n'), { display: 'list', groups: thirds, more: null }, 'a grouped list');
  assert.deepEqual(await plants('view: wall\n'), { display: 'list', groups: [[null, 75]], more: null }, 'a wall');
  assert.deepEqual(await plants('view: wall\ngroup_by: světlo\n'), { display: 'list', groups: thirds, more: null }, 'a grouped wall');
  assert.deepEqual(await plants('view: graph\n'), { display: 'list', groups: [[null, 75]], more: null }, 'a graph');
});

test('fr_exp_03_ac4_an_ignored_filter_gives_the_message_and_the_rows', async () => {
  const file = vault().files[PLANTS];
  const text = '---\ntitle: Přehled\n---\n```query\nsaved: Všechny rostliny\n```\n';
  const { doc } = await build('Pages/Přehled.md', { edit: { 'Pages/Přehled.md': text, [PLANTS]: file.replace('filters: []', 'filters:\n  - vůně: silná') } });
  const q = doc.queries[0];
  assert.deepEqual([q?.title, q?.display, q?.groups.map((g: any) => [g.name, g.rows.length]), q?.more, q?.message],
    ['Všechny rostliny', 'table', [[null, 50]], '25 more not shown', "The filter vůně uses an attribute the Rostlina type doesn't have, so it is ignored."]);
});

test('fr_exp_03_ac4_a_trashed_and_an_unreadable_query_give_only_the_message', async () => {
  const file = vault().files[PLANTS];
  const text = '---\ntitle: Přehled\n---\n```query\nsaved: Smazaný dotaz\n```\n\n```query\nsaved: Nečitelný dotaz\n```\n';
  const { doc } = await build('Pages/Přehled.md', { edit: {
    'Pages/Přehled.md': text, '.trash/.tegg/queries/Smazaný dotaz.yml': file.replaceAll('Všechny rostliny', 'Smazaný dotaz'), '.tegg/queries/Nečitelný dotaz.yml': file.replace('version: 1', 'version: 0').replaceAll('Všechny rostliny', 'Nečitelný dotaz'),
  } });
  assert.deepEqual(doc.queries.map((q: any) => [q.title, q.groups, q.more, q.message]), [
    ['Smazaný dotaz', [], null, 'The query “Smazaný dotaz” is in the trash.'], ['Nečitelný dotaz', [], null, "This query can't be read (line 2)."],
  ]);
});

const PLOT = 'Projekty/Nový plot.md';
/** The groups of one block over a query of the test's own. */
async function groupsOf(query: string, edit: Files = {}) {
  const { doc } = await build('Pages/Přehled.md', { edit: { 'Pages/Přehled.md': '---\ntitle: Přehled\n---\n```query\nsaved: Zkouška\n```\n', '.tegg/queries/Zkouška.yml': `version: 1\ntitle: Zkouška\nfilters: []\nsort: { by: title, order: asc }\n${query}`, ...edit } });
  return doc.queries[0]?.groups.map((g: any) => [g.name, g.rows.map((r: any) => r.cells[0])]);
}
test('fr_exp_03_ac4_a_row_in_two_groups_is_in_both', async () => {
  const plot = vault().files[PLOT];
  const other = plot.replaceAll('Nový plot', 'Altán').replace(/^id: .*$/m, 'id: 01JBEX10000000000000000097').replace('  - Tesař\n', '');
  assert.deepEqual(await groupsOf('types: [projekt]\nview: list\ngroup_by: řemesla\n', { 'Projekty/Altán.md': other }), [['Tesař', ['Nový plot']], ['Natěrač', ['Altán', 'Nový plot']]]);
});

test('fr_exp_03_ac4_an_empty_group_only_where_the_note_shows_it', async () => {
  const edit = { 'Záhony/Pod ořechem.md': vault().files['Záhony/Pod ořechem.md'].replace('světlo: Polostín', 'světlo: Stín') };
  const by = (view: string) => groupsOf(`types: [záhon]\nview: ${view}\ngroup_by: světlo\n`, edit);
  const [sun, shade, none] = [['Slunce', ['Jižní záhon', 'U plotu']], ['Stín', ['Pod ořechem', 'Severní záhon']], ['No Světlo', ['Za domem']]];
  assert.deepEqual(await by('wall'), [sun, ['Polostín', []], shade, none], 'a wall has a lane for every option (R187)');
  assert.deepEqual(await by('list'), [sun, shade, none], 'a list has only groups with rows (D-2184)');
  // Contract §1: a group's name is without the current period's badge (`This year`).
  const years = await groupsOf('types: [projekt]\nview: list\ngroup_by: { začátek: year }\n');
  assert.deepEqual(years?.map(([name, rows]: any) => [name, rows]), [['2027', ['Nový plot']], ['2026', []]], 'and the current period (D-2682)');
});

test('fr_exp_03_ac3_each_result_is_under_its_own_block', async () => {
  const block = (name: string, mark = '') => ['```query', `saved: ${name}`, '```'].map((l) => mark + l).join('\n');
  const text = `---\ntitle: Přehled\n---\n> [!note] V rámečku\n${block('Obří záhony', '> ')}\n\n%%\n${block('Zeď záhonů')}\n%%\n\nNahoře:\n\n${block('Záhony podle názvu')}\n`;
  const { doc, runs } = await build('Pages/Přehled.md', { edit: { 'Pages/Přehled.md': text } });
  assert.deepEqual(doc.queries.map((q: any) => q.title), ['Obří záhony', 'Záhony podle názvu'], 'not the one in the comment');
  assert.equal(runs.length, 2, 'nor is it run');
  assert.equal(markdown(doc).text, '---\ntitle: Přehled\n---\n> [!note] V rámečku\n> **Obří záhony**\n>\n> No objects match.\n\nNahoře:\n\n**Záhony podle názvu**\n\n- Jižní záhon\n- Pod ořechem\n- Severní záhon\n- U plotu\n- Za domem\n');
});

test('fr_exp_03_ac3_a_list_in_the_blocks_order', async () => {
  const { doc } = await build('Pages/Dotazy.md');
  assert.equal(doc.queries.length, 9, 'one per block, in file order');
  const q = doc.queries[0];
  assert.deepEqual([q.title, q.display, q.more, q.message], ['Záhony podle názvu', 'list', null, null]);
  assert.deepEqual(q.groups, [{ name: null, rows: ['Jižní záhon', 'Pod ořechem', 'Severní záhon', 'U plotu', 'Za domem'].map((t) => ({ path: `Záhony/${t}.md`, cells: [t] })) }]);
});

test('fr_exp_03_ac3_each_block_runs_for_the_note_it_is_in', async () => {
  const fence = '```query\nsaved: Záhony podle názvu\n```';
  const kruh = vault().files['Pages/Kruh.md'];
  const { doc, runs } = await build('Pages/Vložení.md', { edit: { 'Pages/Kruh.md': `${kruh}\n${fence}\n` } });
  assert.deepEqual(runs.map((r) => [r.source.kind, r.source.body?.trim(), r.host]), [['fence', 'saved: Záhony podle názvu', 'Pages/Kruh.md']]);
  assert.deepEqual(runs[0]?.env, ENV, 'the environment as given');
  assert.deepEqual([doc.queries, doc.embeds[5]?.body?.queries.map((q: any) => q.title)], [[], ['Záhony podle názvu']]);
});

test('fr_exp_03_ac3_a_block_follows_its_own_display_and_sort', async () => {
  const text = '---\ntitle: Vlastní\n---\n```query\nsaved: Záhony podle názvu\nview: table\ncolumns: [plocha]\nsort: [{ by: plocha, order: desc }]\n```\n';
  const { doc } = await build('Pages/Vlastní.md', { edit: { 'Pages/Vlastní.md': text } });
  const q = doc.queries[0];
  assert.deepEqual([q?.display, q?.columns], ['table', ['Title', 'Plocha']]);
  assert.deepEqual(q.groups[0].rows.map((r: any) => r.cells), [['U plotu', '20'], ['Za domem', '15'], ['Jižní záhon', '12'], ['Severní záhon', '8'], ['Pod ořechem', '6']]);
});

test('fr_exp_03_ac4_groups_with_their_names', async () => {
  const { doc } = await build('Pages/Dotazy.md');
  const names = (q: any) => q.groups.map((g: any) => [g.name, g.rows.map((r: any) => r.cells[0])]);
  const want = [['Slunce', ['Jižní záhon', 'U plotu']], ['Polostín', ['Pod ořechem']], ['Stín', ['Severní záhon']], ['No Světlo', ['Za domem']]];
  assert.deepEqual([doc.queries[2].display, names(doc.queries[2])], ['list', want], 'a grouped list');
  assert.deepEqual([doc.queries[3].display, doc.queries[3].columns, names(doc.queries[3])], ['table', ['Title', 'Plocha'], want], 'a grouped table');
  assert.deepEqual(doc.queries[3].groups[0].rows.map((r: any) => r.cells), [['Jižní záhon', '12'], ['U plotu', '20']]);
  assert.deepEqual([doc.queries[5].display, names(doc.queries[5])], ['list', want], 'a grouped wall');
});

test('fr_exp_03_ac4_a_wall_and_a_graph_are_lists', async () => {
  const { doc } = await build('Pages/Dotazy.md');
  const all = [[null, ['Jižní záhon', 'Pod ořechem', 'Severní záhon', 'U plotu', 'Za domem']]];
  for (const [i, title] of [[4, 'Zeď záhonů'], [6, 'Graf záhonů']] as const) {
    const q = doc.queries[i];
    assert.deepEqual([q.title, q.display, q.groups.map((g: any) => [g.name, g.rows.map((r: any) => r.cells[0])]), q.message], [title, 'list', all, null]);
  }
});

test('fr_exp_03_ac4_empty_and_broken_queries_give_the_notes_message', async () => {
  const { doc } = await build('Pages/Dotazy.md');
  const of = (q: any) => [q.title, q.groups, q.more, q.message];
  assert.deepEqual(of(doc.queries[7]), ['Obří záhony', [], null, 'No objects match.']);
  assert.deepEqual(of(doc.queries[8]), ['Neexistující dotaz', [], null, 'The query “Neexistující dotaz” doesn\'t exist.']);
});

test('fr_exp_03_ac3_queries_from_the_vault_to_markdown', async () => {
  assert.equal(markdown((await build('Pages/Dotazy.md')).doc).text, expected('Dotazy.md'));
});

// ------------------------------------------------------------------------------------------------ FR-EXP-04

test('fr_exp_04_ac2_dates_of_today_and_yesterday_are_written_as_dates', async () => {
  // Today for `env` and for the clock: neither may give `Today` or `Yesterday` (v1-export §1).
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-22T12:30:00Z') });
  const [TYPE, JANA, PLOT] = ['.tegg/types/osoba.yml', 'Osoby/Jana Zahradníková.md', 'Projekty/Nový plot.md'];
  const { files } = vault();
  const [created, modified] = ['2026-12-21T13:00:00+01:00', '2026-12-22T13:00:00+01:00'];
  const { noteDateText } = await need('../ui/src/types/noteDates.ts', 'noteDateText');
  const later = (raw: string) => noteDateText(raw, Date.parse('2027-01-10T12:00:00Z')) as string;
  assert.match(later(modified), /^2026-12-2\d \d\d:\d\d$/, 'setup: a date and a time in the ISO format');
  const edit = {
    [TYPE]: files[TYPE].replace('card: [firma, město]', 'card: [created, modified]'),
    [JANA]: files[JANA].replace(/^created: .*$/m, `created: ${created}`).replace(/^modified: .*$/m, `modified: ${modified}`),
    [PLOT]: files[PLOT].replace('začátek: 2027-03-08', 'začátek: 2026-12-22'),
  };
  assert.deepEqual((await build('Pages/Vložení.md', { edit })).doc.embeds[3]?.properties, [{ name: 'Created', value: later(created) }, { name: 'Modified', value: later(modified) }], 'a card');
  assert.deepEqual((await build(PLOT, { edit })).doc.properties.find((p: any) => p.name === 'Začátek'), { name: 'Začátek', value: '2026-12-22' }, 'the note’s own property');
});

test('fr_exp_04_ac2_the_properties_the_note_shows', async () => {
  const { doc } = await build('Projekty/Nový plot.md');
  assert.deepEqual(doc.properties, [
    { name: 'Stav', value: 'Aktivní' }, { name: 'Začátek', value: '2027-03-08' }, { name: 'Stavební povolení', value: 'Yes' }, { name: 'Pronájem strojů', value: 'No' },
    { name: 'Vedoucí', value: 'Jana Zahradníková' }, { name: 'Řemesla', value: 'Tesař, Natěrač' }, { name: 'Počet dnů', value: '14' },
  ], 'the type’s order and names; no id, no empty Poznámka');
});

test('fr_exp_04_ac2_dates_as_in_the_note', async () => {
  (await dates()).setDateTimeSetting({ date: 'long', time: '24', week: 'monday' });
  const { doc } = await build('Projekty/Nový plot.md');
  assert.deepEqual(doc.properties.find((p: any) => p.name === 'Začátek'), { name: 'Začátek', value: '8 March 2027' }, 'the date format of the settings');
});

test('fr_exp_04_ac4_a_broken_header', async () => {
  const { doc, files } = await build('Pages/Rozbitá hlavička.md');
  assert.deepEqual([doc.broken, doc.title, doc.properties], [true, 'Rozbitá hlavička', []]);
  assert.equal(doc.text, files['Pages/Rozbitá hlavička.md']);
  assert.equal(markdown(doc).text, files['Pages/Rozbitá hlavička.md'], 'exported unchanged');
});

test('fr_exp_04_ac4_nothing_is_converted_under_a_broken_header', async () => {
  const text = '---\ntitle: "Rozbitá\n---\nViz [[Nákup sazenic]].%%komentář%%\n\n![[Záhon.png]]\n';
  const { doc } = await build('Pages/Rozbitá.md', { edit: { 'Pages/Rozbitá.md': text } });
  assert.equal(doc.broken, true);
  assert.deepEqual(markdown(doc), { text, files: [], missing: [] });
});

test('fr_exp_04_ac2_tags_first_without_other_properties_and_dates', async () => {
  // D-3523: `dny` is hidden by the type and `barva` isn't in it: both are under `Other properties`. D-3524: tags, dates.
  const TYPE = '.tegg/types/projekt.yml';
  const { files } = vault();
  const text = files[PLOT].replace('dny: 14\n', 'dny: 14\nbarva: červená\ntags:\n  - růže\n  - Zahradníci\n');
  const edit = { [TYPE]: files[TYPE].replace('preview: [stav]\n', 'preview: [stav]\nhidden: [dny]\n'), [PLOT]: text };
  assert.ok(text !== files[PLOT] && edit[TYPE] !== files[TYPE], 'setup');
  const { doc } = await build(PLOT, { edit });
  assert.deepEqual(doc.properties, [
    { name: 'Tags', value: 'růže, Zahradníci' }, { name: 'Stav', value: 'Aktivní' }, { name: 'Začátek', value: '2027-03-08' }, { name: 'Stavební povolení', value: 'Yes' },
    { name: 'Pronájem strojů', value: 'No' }, { name: 'Vedoucí', value: 'Jana Zahradníková' }, { name: 'Řemesla', value: 'Tesař, Natěrač' },
  ]);
  assert.equal(markdown(doc).text, text, 'Markdown keeps the whole header');
});
