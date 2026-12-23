// Slice EX-1, L1: the Markdown and plain-text writers of `@tegg/doc` (docs/acceptance/export.md FR-EXP-02 AC-1…AC-5,
// AC-11, FR-EXP-03 AC-1…AC-4, AC-6, FR-EXP-04 AC-1, AC-2, AC-4; docs/contracts/v1-export.md §1…§3). Whole files are
// compared with tests/fixtures/vaults/export-expected/, written by hand from EX1. Building the model is
// app/test/export_model.ac.test.ts. Written from the ACs and the contract only (D-61). 
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  chybiObrazek, docOf, dotazy, dveSchemata, expectedFile, jenText, planZahrady, QUERIES, rozbita, sirokaMapa, STRINGS, vlozeni, writers,
  type ExportDoc, type ExportOut, type ExportTarget,
} from './export-data.js'

const ON = { properties: true }
const OFF = { properties: false }
const markdown = async (d: ExportDoc, o = ON) => (await writers()).exportMarkdown(d, o)
const plain = async (d: ExportDoc, properties = false) => (await writers()).exportText(d, { properties, strings: STRINGS })
/** Every address in `attachments/` of an exported text, decoded, in order. */
const attachments = (text: string) => [...text.matchAll(/\]\(attachments\/([^)\s]+)\)/g)].map((m) => decodeURIComponent(m[1]))
const file = (path: string): ExportTarget => ({ kind: 'file', path })
const small = (body: string, o: Partial<ExportDoc> = {}) => docOf('Pages/Malá.md', 'Malá', body, o)
/** A line that must be in the text exactly once. */
const once = (text: string, line: string) => assert.equal(text.split('\n').filter((l) => l === line).length, 1, `one line ${JSON.stringify(line)}`)

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-1

test('fr_exp_02_ac1_a_note_without_files_is_its_own_text', async () => {
  const d = jenText()
  assert.deepEqual(await markdown(d), { text: d.text, files: [], missing: [] } satisfies ExportOut)
})

test('fr_exp_02_ac1_line_endings_stay_and_the_bom_goes', async () => {
  const crlf = jenText().text.replaceAll('\n', '\r\n')
  assert.equal((await markdown(docOf('Pages/Jen text.md', 'Jen text', crlf))).text, crlf, 'CRLF stays')
  assert.equal((await markdown(docOf('Pages/Jen text.md', 'Jen text', `\uFEFF${crlf}`))).text, crlf, 'no BOM')
  const cut = crlf.slice(0, -2)
  assert.equal((await markdown(docOf('Pages/Jen text.md', 'Jen text', cut))).text, cut, 'no line break is added at the end')
})

test('fr_exp_02_ac1_an_added_title_has_the_notes_line_endings', async () => {
  const d = docOf('Pages/Jen text.md', 'Jen text', jenText().text.replaceAll('\n', '\r\n'))
  assert.equal((await markdown(d, OFF)).text, `# Jen text\r\n\r\n${d.text.slice(d.from)}`)
})

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-2

test('fr_exp_02_ac2_only_the_blocks_ex1_changes_differ', async () => {
  const d = planZahrady()
  assert.equal((await markdown(d)).text, expectedFile('Plán zahrady.md'))
})

test('fr_exp_02_ac2_marks_in_code_stay', async () => {
  const t = '```md\n![[Záhon.png]] %%ne%% [[Cíl]]\n```\n\nText `[[Cíl]] %%ne%%` a $x$.\n'
  const links = { 'Záhon.png': file('_attachments/Záhon.png'), Cíl: { kind: 'note' } } as Record<string, ExportTarget>
  assert.deepEqual(await markdown(small(t, { links, linkTitles: { Cíl: 'Cíl' } })), { text: t, files: [], missing: [] })
})

test('fr_exp_02_ac2_a_links_title_is_escaped_and_its_own_text_is_not', async () => {
  const d = small('Viz [[Cena]] a [[Cena|*vlastní* text]] a [**tučný** odkaz](Cena.md).\n', {
    links: { Cena: { kind: 'note' }, 'Cena.md': { kind: 'note' } }, linkTitles: { Cena: 'Cena [návrh] *2026*', 'Cena.md': 'Cena [návrh] *2026*' },
  })
  assert.equal((await markdown(d)).text, 'Viz Cena \\[návrh\\] \\*2026\\* a *vlastní* text a **tučný** odkaz.\n')
})

test('fr_exp_02_ac2_a_link_to_a_heading_names_it', async () => {
  const d = small('Viz [[Cíl#Večer]], [[Cíl#^ranni]], [[Cíl#Večer|večer]] a [[2026-12-24#Ráno]].\n', {
    links: { Cíl: { kind: 'note' }, '2026-12-24': { kind: 'note' } }, linkTitles: { Cíl: 'Cíl cesty', '2026-12-24': '2026-12-24' },
  })
  const want = 'Viz Cíl cesty › Večer, Cíl cesty, večer a 2026-12-24 › Ráno.\n'
  assert.equal((await markdown(d)).text, want)
  assert.equal((await plain(d)).text, `Malá\n\n${want}`, 'plain text: the same (FR-EXP-02 AC-5)')
})

test('fr_exp_02_ac2_a_link_inside_the_note_is_the_heading', async () => {
  const d = small('Viz [[#Večer]] a [[#Večer|níž]].\n\n## Večer\n')
  assert.equal((await markdown(d)).text, 'Viz Večer a níž.\n\n## Večer\n')
  assert.equal((await plain(d)).text, 'Malá\n\nViz Večer a níž.\n\nVečer\n', 'plain text: the same (FR-EXP-02 AC-5)')
})

test('fr_exp_02_ac2_a_missing_note_keeps_the_links_text', async () => {
  const d = small('Viz [[Nikde|tahle stránka]].\n', { links: { Nikde: { kind: 'missing' } } })
  const out = await markdown(d)
  assert.equal(out.text, 'Viz tahle stránka.\n')
  assert.deepEqual(out.missing, [], 'only files are reported')
})

// D-3513 (T2: private text). Both writers; the text of every comment is TAJNÉ.
const COMMENTS: [name: string, text: string, md: string, txt: string][] = [
  ['in a paragraph', 'Před%%TAJNÉ%% a po.\n', 'Před a po.\n', 'Před a po.\n'],
  ['in a list item', '- Jedna%%TAJNÉ%%\n- Dvě\n  - Tři%%TAJNÉ%%\n', '- Jedna\n- Dvě\n  - Tři\n', '- Jedna\n- Dvě\n  - Tři\n'],
  ['in a checklist item', '- [ ] Jedna%%TAJNÉ%%\n', '- [ ] Jedna\n', '[ ] Jedna\n'],
  ['in a heading', '## Nadpis%%TAJNÉ%%\n\nText.\n', '## Nadpis\n\nText.\n', 'Nadpis\n\nText.\n'],
  ['in a table cell', '| A%%TAJNÉ%% | B |\n| --- | --- |\n| č | d%%TAJNÉ%% |\n', '| A | B |\n| --- | --- |\n| č | d |\n', 'A | B\nč | d\n'],
  ['in a quote', '> Citát%%TAJNÉ%%.\n', '> Citát.\n', '  Citát.\n'],
  ['in a callout', '> [!tip] Rada\n> Text%%TAJNÉ%%.\n', '> [!tip] Rada\n> Text.\n', 'Tip: Rada\n  Text.\n'],
  ['in a callout’s title', '> [!tip] Rada%%TAJNÉ%%\n> Text.\n', '> [!tip] Rada\n> Text.\n', 'Tip: Rada\n  Text.\n'],
  ['in a mindmap', '> [!mindmap]\n> - Kořen%%TAJNÉ%%\n>   - List\n', '> [!mindmap]\n> - Kořen\n>   - List\n', '- Kořen\n  - List\n'],
  ['a block of two lines', 'Před.\n\n%%TAJNÉ\nTAJNÉ%%\n\nPo.\n', 'Před.\n\nPo.\n', 'Před.\n\nPo.\n'],
  ['a block', 'Před.\n\n%%TAJNÉ%%\n\nPo.\n', 'Před.\n\nPo.\n', 'Před.\n\nPo.\n'],
  ['a block over empty lines, headings and lists', 'Před.\n\n%%\nTAJNÉ\n\n# TAJNÉ\n\n- TAJNÉ\n\n> [!note] TAJNÉ\n\n%%\n\n## Po\n', 'Před.\n\n## Po\n', 'Před.\n\nPo\n'],
  ['a block holding code', 'Před.\n\n%%\n```js\nTAJNÉ\n```\n%%\n\nPo.\n', 'Před.\n\nPo.\n', 'Před.\n\nPo.\n'],
  ['unclosed', 'Sleva 5 %% z ceny.\n\nPo.\n', 'Sleva 5 %% z ceny.\n\nPo.\n', 'Sleva 5 %% z ceny.\n\nPo.\n'],
  // Rule 7: the note shows these, so the export has them.
  ['begun in a paragraph and closed on a later line', 'Před%%a\nb%% po.\n', 'Před%%a\nb%% po.\n', 'Před%%a\nb%% po.\n'],
  ['closed right after a quote', '%%\n\n> Citát.\n%%\n\nPo.\n', '%%\n\n> Citát.\n%%\n\nPo.\n', '%%\n\n  Citát.\n  %%\n\nPo.\n'],
  ['unclosed on a line of its own', 'Před.\n\n%%\n\nPo.\n', 'Před.\n\n%%\n\nPo.\n', 'Před.\n\n%%\n\nPo.\n'],
]
test('fr_exp_02_ac2_comments_are_in_neither_format', async () => {
  for (const [name, text, md, txt] of COMMENTS) {
    assert.deepEqual(await markdown(small(text)), { text: md, files: [], missing: [] }, `Markdown, ${name}`)
    assert.deepEqual(await plain(small(text)), { text: `Malá\n\n${txt}`, files: [], missing: [] }, `plain text, ${name}`)
  }
})

test('fr_exp_02_ac2_comments_of_an_embedded_note_are_in_neither_format', async () => {
  for (const [name, text, md, txt] of COMMENTS) {
    const d = small('Úvod.\n\n![[Cíl]]\n\nKonec.\n', {
      links: { Cíl: { kind: 'note' } }, linkTitles: { Cíl: 'Cíl' },
      embeds: [{ value: 'Cíl', line: 3, show: 'full', title: 'Cíl', properties: [], body: docOf('Pages/Cíl.md', 'Cíl', text) }],
    })
    assert.equal((await markdown(d)).text, `Úvod.\n\n**Cíl**\n\n${md}\nKonec.\n`, `Markdown, ${name}`)
    assert.equal((await plain(d)).text, `Malá\n\nÚvod.\n\nCíl\n\n${txt}\nKonec.\n`, `plain text, ${name}`)
  }
})

test('fr_exp_02_ac2_files_embeds_and_queries_in_a_comment_count_for_nothing', async () => {
  const embed = { value: 'Cíl', line: 9, show: 'full' as const, title: 'Cíl', properties: [], body: docOf('Pages/Cíl.md', 'Cíl', 'Obsah.\n') }
  const d = small('Text.%%![[Záhon.png]] [[Rozpočet.pdf]] ![[Pryč.png]] ![[Cíl]]%%\n\n%%\n![[Záhon.png]]\n\n![[Pryč.png]]\n%%\n\n![[Cíl]]\n', {
    links: { 'Záhon.png': file('_attachments/Záhon.png'), 'Rozpočet.pdf': file('_attachments/Rozpočet.pdf'), 'Pryč.png': { kind: 'missing' }, Cíl: { kind: 'note' } },
    linkTitles: { Cíl: 'Cíl' }, embeds: [embed],
  })
  assert.deepEqual(await markdown(d), { text: 'Text.\n\n**Cíl**\n\nObsah.\n', files: [], missing: [] })
  assert.deepEqual(await plain(d), { text: 'Malá\n\nText.\n\nCíl\n\nObsah.\n', files: [], missing: [] })
  const [a, b] = [{ ...QUERIES()[7], title: 'První' }, { ...QUERIES()[7], title: 'Druhý' }]
  const q = small('```query\nsaved: a\n```\n\n%%\n```query\nsaved: skrytý\n```\n%%\n\nMezi.\n\n```query\nsaved: b\n```\n', { queries: [a, b] })
  assert.equal((await markdown(q)).text, '**První**\n\nNo objects match.\n\nMezi.\n\n**Druhý**\n\nNo objects match.\n')
  assert.equal((await plain(q)).text, 'Malá\n\nPrvní\n\nNo objects match.\n\nMezi.\n\nDruhý\n\nNo objects match.\n')
})

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-3, AC-4

test('fr_exp_02_ac3_exactly_the_files_the_text_shows', async () => {
  const out = await markdown(planZahrady())
  assert.deepEqual(out.files, [
    { path: '_attachments/Záhon.png', name: 'Záhon.png' },
    { path: '_attachments/Řeka č. 2 (1)#.png', name: 'Řeka č. 2 (1)#.png' },
    { path: '_attachments/Rozpočet.pdf', name: 'Rozpočet.pdf' },
  ])
  assert.deepEqual(out.missing, [])
  assert.deepEqual(attachments(out.text), out.files.map((f) => f.name), 'every link leads to a file')
})

test('fr_exp_02_ac3_files_of_embedded_notes_are_included_once', async () => {
  const out = await markdown(vlozeni())
  assert.deepEqual(out.files, [{ path: '_attachments/Konev.png', name: 'Konev.png' }])
  assert.deepEqual(attachments(out.text), ['Konev.png', 'Konev.png'])
})

test('fr_exp_02_ac3_a_linked_file_is_in_the_zip', async () => {
  const d = small('Viz [[Rozpočet.pdf|rozpočet]].\n', { links: { 'Rozpočet.pdf': file('_attachments/Rozpočet.pdf') } })
  const out = await markdown(d)
  assert.equal(out.text, 'Viz [rozpočet](attachments/Rozpočet.pdf).\n')
  assert.deepEqual(out.files, [{ path: '_attachments/Rozpočet.pdf', name: 'Rozpočet.pdf' }])
})

test('fr_exp_02_ac4_special_characters_in_a_file_name', async () => {
  const out = await markdown(planZahrady())
  once(out.text, '![Řeka u plotu](attachments/Řeka%20č.%202%20%281%29%23.png)')
  const bare = small('![](../_attachments/%C5%98eka%20%C4%8D.%202%20%281%29%23.png)\n', { links: { '../_attachments/Řeka č. 2 (1)#.png': file('_attachments/Řeka č. 2 (1)#.png') } })
  assert.equal((await markdown(bare)).text, '![Řeka č. 2 (1)#.png](attachments/Řeka%20č.%202%20%281%29%23.png)\n', 'without a text: the file name')
})

test('fr_exp_02_ac4_same_name_from_two_folders_and_a_file_shown_twice', async () => {
  const out = await markdown(dveSchemata())
  assert.equal(out.text, expectedFile('Dvě schémata.md'))
  assert.deepEqual(out.files, [{ path: '_attachments/a.png', name: 'a.png' }, { path: '_attachments/2026/a.png', name: 'a (2).png' }])
})

test('fr_exp_02_ac4_names_are_nfc_and_compared_without_case', async () => {
  const nfd = 'Černá.png'.normalize('NFD')
  const d = small('![[x/1]]\n\n![[y/2]]\n\n![[z/3]]\n'.replace('x/1', 'x/Černá.png').replace('y/2', 'y/ČERNÁ.png').replace('z/3', 'z/černá.png'), {
    links: { 'x/Černá.png': file(`x/${nfd}`), 'y/ČERNÁ.png': file('y/ČERNÁ.png'), 'z/černá.png': file('z/černá.png') },
  })
  const out = await markdown(d)
  assert.deepEqual(out.files.map((f) => f.name), ['Černá.png', 'ČERNÁ (2).png', 'černá (3).png'])
  assert.deepEqual(attachments(out.text), ['Černá.png', 'ČERNÁ (2).png', 'černá (3).png'], 'each linked from its own place')
})

test('fr_exp_02_ac4_a_numbered_name_never_hits_another_files_name', async () => {
  // Rule 5 for each file in turn: its own name, else the first free number.
  const cases: [string[], string[]][] = [
    [['a.png', 'x/a.png', 'y/a (2).png'], ['a.png', 'a (2).png', 'a (2) (2).png']],
    [['y/a (2).png', 'a.png', 'x/a.png'], ['a (2).png', 'a.png', 'a (3).png']],
  ]
  for (const [paths, names] of cases) {
    const out = await markdown(small(paths.map((n) => `![[${n}]]`).join('\n\n') + '\n', { links: Object.fromEntries(paths.map((n) => [n, file(n)])) }))
    assert.deepEqual(out.files, paths.map((path, i) => ({ path, name: names[i] })))
    assert.deepEqual(attachments(out.text), names)
  }
})

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-5

test('fr_exp_02_ac5_plan_zahrady_as_plain_text', async () => {
  assert.deepEqual(await plain(planZahrady()), { text: expectedFile('Plán zahrady.txt'), files: [], missing: [] })
})

test('fr_exp_02_ac5_characters_that_look_like_markdown', async () => {
  const d = small('5 * 3 = 15, snake_case, \\#, \\*hvězdy\\*, 1\\. bod, R&amp;D a cena 5 $.\n')
  assert.equal((await plain(d)).text, 'Malá\n\n5 * 3 = 15, snake_case, #, *hvězdy*, 1. bod, R&D a cena 5 $.\n')
})

test('fr_exp_02_ac5_line_endings_and_the_end_of_the_file', async () => {
  const want = expectedFile('Plán zahrady.txt')
  const lf = planZahrady()
  const crlf = lf.text.replaceAll('\n', '\r\n')
  assert.equal((await plain({ ...docOf(lf.path, lf.title, crlf), links: lf.links, linkTitles: lf.linkTitles })).text, want, 'CRLF becomes LF')
  assert.equal((await plain(small('Text.'))).text, 'Malá\n\nText.\n', 'without a line break at the end')
  assert.equal((await plain(small('Text.\n\n\n\n'))).text, 'Malá\n\nText.\n', 'with several')
})

test('fr_exp_02_ac5_callout_labels_come_from_the_strings', async () => {
  const d = small('> [!tip] Zálivka\n> Ráno.\n\n> [!WARNING]\n> Pozor na mráz.\n')
  assert.equal((await plain(d)).text, 'Malá\n\nTip: Zálivka\n  Ráno.\n\nWarning:\n  Pozor na mráz.\n')
  const strings = { ...STRINGS, callout: { ...STRINGS.callout, tip: 'Rada', warning: 'Varování' } }
  assert.equal((await writers()).exportText(d, { properties: false, strings }).text, 'Malá\n\nRada: Zálivka\n  Ráno.\n\nVarování:\n  Pozor na mráz.\n', 'no label of its own')
})

test('fr_exp_02_ac5_callout_aliases_and_unknown_types', async () => {
  // As in the note (read-view.md FR-EDT-02 AC-3): an alias has its type's label, an unknown type is its own label.
  const t = '> [!hint] Zálivka\n> Ráno.\n\n> [!caution]\n> Mráz.\n\n> [!Rozpočet] Peníze\n> Málo.\n\n> [!rozpočet]\n> Nic.\n'
  assert.equal((await plain(small(t))).text, 'Malá\n\nTip: Zálivka\n  Ráno.\n\nWarning:\n  Mráz.\n\nRozpočet: Peníze\n  Málo.\n\nrozpočet:\n  Nic.\n')
  assert.equal((await markdown(small(t))).text, t, 'Markdown: as written')
})

test('fr_exp_02_ac5_a_foldable_callout_is_an_ordinary_one', async () => {
  const t = '> [!tip]- Rada\n> Text.\n\n> [!note]+\n> Další.\n\n> [!tip]-\n> Poslední.\n'
  assert.equal((await plain(small(t))).text, 'Malá\n\nTip: Rada\n  Text.\n\nNote:\n  Další.\n\nTip:\n  Poslední.\n')
  assert.equal((await markdown(small(t))).text, t, 'Markdown: as written')
})

test('fr_exp_02_ac5_empty_lines_in_quotes_callouts_and_lists_stay_empty', async () => {
  const d = small('> Jedna.\n>\n> Dvě.\n\n> [!tip] Rada\n> Tři.\n>\n> Čtyři.\n\n- položka\n\n  ```txt\n  a\n\n  b\n  ```\n')
  assert.equal((await plain(d)).text, 'Malá\n\n  Jedna.\n\n  Dvě.\n\nTip: Rada\n  Tři.\n\n  Čtyři.\n\n- položka\n\n  a\n\n  b\n')
})

test('fr_exp_02_ac5_a_linked_file_is_its_text_or_its_name', async () => {
  const d = small('Viz [[Rozpočet.pdf|náš rozpočet]], [[Rozpočet.pdf]] a [plánek](../_attachments/Z%C3%A1hon.png).\n', {
    links: { 'Rozpočet.pdf': file('_attachments/Rozpočet.pdf'), '../_attachments/Záhon.png': file('_attachments/Záhon.png') },
  })
  assert.deepEqual(await plain(d), { text: 'Malá\n\nViz náš rozpočet, Rozpočet.pdf a plánek.\n', files: [], missing: [] })
})

test('fr_exp_02_ac5_a_first_heading_that_is_the_title_is_not_repeated', async () => {
  assert.equal((await plain(small('# Malá\n\nText.\n'))).text, 'Malá\n\nText.\n')
  assert.equal((await plain(small('# Jiná\n\nText.\n'))).text, 'Malá\n\nJiná\n\nText.\n', 'another heading stays')
})

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-11

test('fr_exp_02_ac11_a_missing_image_leaves_its_name', async () => {
  assert.deepEqual(await markdown(chybiObrazek()), { text: expectedFile('Chybí obrázek.md'), files: [], missing: ['Ztracený obrázek.png'] })
})

test('fr_exp_02_ac11_a_missing_image_in_plain_text', async () => {
  assert.deepEqual(await plain(chybiObrazek()), { text: 'Chybí obrázek\n\nPřed obrázkem.\n\nZtracený obrázek.png\n\nZa obrázkem.\n', files: [], missing: ['Ztracený obrázek.png'] })
})

test('fr_exp_02_ac11_a_file_missing_twice_is_reported_once', async () => {
  const d = small('![[Pryč.png]]\n\n![[Pryč.png|200]]\n', { links: { 'Pryč.png': { kind: 'missing' } } })
  assert.deepEqual((await markdown(d)).missing, ['Pryč.png'])
})

test('fr_exp_02_ac11_every_kind_of_missing_file_is_its_name', async () => {
  const gone: ExportTarget = { kind: 'missing' }
  const d = small('![[Smlouva.pdf]]\n\nViz [[Výkres.pdf|výkres]].\n\n![popis](../_attachments/pry%C4%8D.png)\n\n![[Cíl]]\n', {
    links: { 'Smlouva.pdf': gone, 'Výkres.pdf': gone, '../_attachments/pryč.png': gone, Cíl: { kind: 'note' } }, linkTitles: { Cíl: 'Cíl' },
    embeds: [{ value: 'Cíl', line: 7, show: 'full', title: 'Cíl', properties: [], body: docOf('Pages/Cíl.md', 'Cíl', '![[Uvnitř.png]]\n\n![[Smlouva.pdf]]\n', { links: { 'Uvnitř.png': gone, 'Smlouva.pdf': gone } }) }],
  })
  const missing = ['Smlouva.pdf', 'Výkres.pdf', 'pryč.png', 'Uvnitř.png']
  assert.deepEqual(await markdown(d), { text: 'Smlouva.pdf\n\nViz Výkres.pdf.\n\npryč.png\n\n**Cíl**\n\nUvnitř.png\n\nSmlouva.pdf\n', files: [], missing })
  assert.deepEqual(await plain(d), { text: 'Malá\n\nSmlouva.pdf\n\nViz Výkres.pdf.\n\npryč.png\n\nCíl\n\nUvnitř.png\n\nSmlouva.pdf\n', files: [], missing })
})

test('fr_exp_02_ac11_a_missing_note_is_not_a_missing_file', async () => {
  const d = small('Viz [[Nikde]].\n\n![[Taky nikde]]\n', {
    links: { Nikde: { kind: 'missing' }, 'Taky nikde': { kind: 'missing' } }, embeds: [{ value: 'Taky nikde', line: 3, show: 'title', title: 'Taky nikde', properties: [], body: null }],
  })
  assert.deepEqual(await markdown(d), { text: 'Viz Nikde.\n\nTaky nikde\n', files: [], missing: [] })
  assert.deepEqual(await plain(d), { text: 'Malá\n\nViz Nikde.\n\nTaky nikde\n', files: [], missing: [] })
})

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-13

/** An Image or PDF object: its file, a header with the `file:` line, and a body. */
function mediaDoc(name: string, body: string, o: Partial<ExportDoc> = {}): ExportDoc {
  const type = name.endsWith('.pdf') ? 'pdf' : 'image'
  const title = 'Moje příloha'
  const text = `---\nid: 01JBEX10000000000000000096\ntype: ${type}\ntitle: ${title}\nfile: "[[${name}]]"\n---\n${body}`
  const target = file(`_attachments/${name}`)
  return docOf(`Images/${title}.md`, title, text, { links: { [name]: target }, file: { name, target }, ...o })
}
const MEDIA: [name: string, md: string, txt: string][] = [
  ['Záhon.png', '![Záhon.png](attachments/Záhon.png)', '[Image: Záhon.png]'],
  ['Rozpočet.pdf', '[Rozpočet.pdf](attachments/Rozpočet.pdf)', '[PDF: Rozpočet.pdf]'],
]
test('fr_exp_02_ac13_an_image_or_pdf_objects_file_comes_first', async () => {
  for (const [name, md, txt] of MEDIA) {
    const d = mediaDoc(name, 'Popis.\n\nDalší.\n', { properties: [{ name: 'Tags', value: 'růže' }] })
    const files = [{ path: `_attachments/${name}`, name }]
    const header = d.text.slice(0, d.from)
    assert.ok(header.endsWith(`file: "[[${name}]]"\n---\n`), 'setup: the header')
    assert.deepEqual(await markdown(d, ON), { text: `${header}${md}\n\nPopis.\n\nDalší.\n`, files, missing: [] }, `${name}: after the header, which is as in the file`)
    assert.deepEqual(await markdown(d, OFF), { text: `# Moje příloha\n\n${md}\n\nPopis.\n\nDalší.\n`, files, missing: [] }, `${name}: after the added title`)
    assert.deepEqual(await plain(d), { text: `Moje příloha\n\n${txt}\n\nPopis.\n\nDalší.\n`, files: [], missing: [] }, `${name}: plain text`)
    assert.equal((await plain(d, true)).text, `Moje příloha\n\nTags: růže\n\n${txt}\n\nPopis.\n\nDalší.\n`, `${name}: after the properties`)
  }
})

test('fr_exp_02_ac13_an_object_without_a_text_has_its_file', async () => {
  for (const [name, md, txt] of MEDIA) {
    const d = mediaDoc(name, '')
    const files = [{ path: `_attachments/${name}`, name }]
    assert.deepEqual(await markdown(d, ON), { text: `${d.text}${md}\n`, files, missing: [] })
    assert.deepEqual(await markdown(d, OFF), { text: `# Moje příloha\n\n${md}\n`, files, missing: [] })
    assert.equal((await plain(d)).text, `Moje příloha\n\n${txt}\n`)
  }
})

test('fr_exp_02_ac13_the_file_comes_after_a_heading_that_is_the_title', async () => {
  for (const [name, md, txt] of MEDIA) {
    const d = mediaDoc(name, '# Moje příloha\n\nPopis.\n')
    const body = `# Moje příloha\n\n${md}\n\nPopis.\n`
    assert.equal((await markdown(d, OFF)).text, body)
    assert.equal((await markdown(d, ON)).text, d.text.slice(0, d.from) + body)
    assert.equal((await plain(d)).text, `Moje příloha\n\n${txt}\n\nPopis.\n`)
    const other = mediaDoc(name, '# Jiný nadpis\n\nPopis.\n')
    assert.equal((await markdown(other, OFF)).text, `# Moje příloha\n\n${md}\n\n# Jiný nadpis\n\nPopis.\n`, 'another heading is part of the text')
    assert.equal((await plain(other)).text, `Moje příloha\n\n${txt}\n\nJiný nadpis\n\nPopis.\n`)
  }
})

test('fr_exp_02_ac13_a_file_the_text_shows_too_is_included_once', async () => {
  const other = file('_attachments/2026/Záhon.png')
  const d = mediaDoc('Záhon.png', '![[2026/Záhon.png]]\n\n![[Záhon.png]]\n')
  d.links['2026/Záhon.png'] = other
  assert.deepEqual(await markdown(d, OFF), {
    text: '# Moje příloha\n\n![Záhon.png](attachments/Záhon.png)\n\n![Záhon.png](attachments/Záhon%20%282%29.png)\n\n![Záhon.png](attachments/Záhon.png)\n',
    files: [{ path: '_attachments/Záhon.png', name: 'Záhon.png' }, { path: '_attachments/2026/Záhon.png', name: 'Záhon (2).png' }], missing: [],
  }, 'the object’s own file has the first name')
})

test('fr_exp_02_ac13_a_missing_file_is_its_name', async () => {
  for (const [name] of MEDIA) {
    const gone: ExportTarget = { kind: 'missing' }
    const d = mediaDoc(name, 'Popis.\n', { links: { [name]: gone }, file: { name, target: gone } })
    assert.deepEqual(await markdown(d, ON), { text: `${d.text.slice(0, d.from)}${name}\n\nPopis.\n`, files: [], missing: [name] })
    assert.deepEqual(await plain(d), { text: `Moje příloha\n\n${name}\n\nPopis.\n`, files: [], missing: [name] })
  }
})

test('fr_exp_02_ac13_the_added_file_has_the_notes_line_endings', async () => {
  const d = endings(mediaDoc('Záhon.png', 'Popis.\n'), '\r\n', false)
  assert.equal((await markdown(d, ON)).text, `${d.text.slice(0, d.from)}![Záhon.png](attachments/Záhon.png)\r\n\r\nPopis.\r\n`)
})

// ------------------------------------------------------------------------------------------------ FR-EXP-03 AC-1, AC-2

test('fr_exp_03_ac1_embeds_in_markdown', async () => {
  assert.equal((await markdown(vlozeni())).text, expectedFile('Vložení.md'))
})

test('fr_exp_03_ac1_embeds_in_plain_text', async () => {
  assert.equal((await plain(vlozeni())).text, expectedFile('Vložení.txt'))
})

test('fr_exp_03_ac1_headers_and_a_cards_text_are_never_exported', async () => {
  for (const [name, out] of [['md', await markdown(vlozeni(), OFF)], ['txt', await plain(vlozeni())]] as const) {
    assert.ok(out.text.includes('Zalít záhony u plotu.'), `${name}: the embedded text is there`)
    assert.ok(!/01JBEX1|created:|firma:/.test(out.text), `${name}: no header line`)
    assert.ok(!out.text.includes('Text osoby'), `${name}: not the card's body`)
  }
})

test('fr_exp_03_ac2_circular_deep_missing_and_trashed_embeds_are_titles', async () => {
  for (const [name, out] of [['md', await markdown(vlozeni())], ['txt', await plain(vlozeni())]] as const) {
    // `Vložení` ends the circle; in plain text it is the first line too.
    assert.equal(out.text.split('\n').filter((l) => l === 'Vložení').length, name === 'txt' ? 2 : 1, `${name}: the circle ends with the title`)
    for (const t of ['Hloubka 4', 'Neexistující poznámka', 'Stará zahrada']) once(out.text, t)
    assert.ok(!out.text.includes('![['), `${name}: no embed is left`)
  }
})

test('fr_exp_03_ac2_an_embed_in_a_line_of_text_is_its_title', async () => {
  const d = small('Podle ![[Cíl]] a dál.\n', {
    links: { Cíl: { kind: 'note' } }, linkTitles: { Cíl: 'Cíl' }, embeds: [{ value: 'Cíl', line: 1, show: 'title', title: 'Cíl', properties: [], body: null }],
  })
  assert.equal((await markdown(d)).text, 'Podle Cíl a dál.\n')
  assert.equal((await plain(d)).text, 'Malá\n\nPodle Cíl a dál.\n')
})

test('fr_exp_03_ac1_an_embed_that_is_not_alone_is_its_title', async () => {
  // D-419: only an embed alone at the top level is written out.
  const d = small('V textu ![[Cíl]].\n\n- ![[Cíl]]\n\n> ![[Cíl]]\n\n> [!tip] Rada\n> ![[Cíl]]\n\n| A |\n| --- |\n| ![[Cíl]] |\n', {
    links: { Cíl: { kind: 'note' } }, linkTitles: { Cíl: 'Cíl' }, embeds: [1, 3, 5, 8, 12].map((line) => ({ value: 'Cíl', line, show: 'title', title: 'Cíl', properties: [], body: null })),
  })
  assert.equal((await markdown(d)).text, 'V textu Cíl.\n\n- Cíl\n\n> Cíl\n\n> [!tip] Rada\n> Cíl\n\n| A |\n| --- |\n| Cíl |\n')
  assert.equal((await plain(d)).text, 'Malá\n\nV textu Cíl.\n\n- Cíl\n\n  Cíl\n\nTip: Rada\n  Cíl\n\nA\nCíl\n')
})

test('fr_exp_03_ac1_a_missing_section_is_the_title', async () => {
  const d = small('Před.\n\n![[Cíl#Nikde]]\n\nPo.\n', {
    links: { Cíl: { kind: 'note' } }, linkTitles: { Cíl: 'Cíl' }, embeds: [{ value: 'Cíl#Nikde', line: 3, show: 'title', title: 'Cíl', properties: [], body: null }],
  })
  assert.equal((await markdown(d)).text, 'Před.\n\nCíl\n\nPo.\n')
  assert.equal((await plain(d)).text, 'Malá\n\nPřed.\n\nCíl\n\nPo.\n')
})

// ------------------------------------------------------------------------------------------------ FR-EXP-03 AC-3, AC-4

test('fr_exp_03_ac3_query_snapshots_in_markdown', async () => {
  assert.equal((await markdown(dotazy())).text, expectedFile('Dotazy.md'))
})

test('fr_exp_03_ac3_query_snapshots_in_plain_text', async () => {
  assert.equal((await plain(dotazy())).text, expectedFile('Dotazy.txt'))
})

test('fr_exp_03_ac3_fifty_rows_then_the_rest_as_a_count', async () => {
  const lines = (await markdown(dotazy())).text.split('\n')
  assert.equal(lines.filter((l) => l.startsWith('| Rostlina ')).length, 50)
  assert.equal(lines[lines.findIndex((l) => l.startsWith('| Rostlina 50 ')) + 2], '25 more not shown')
})

test('fr_exp_03_ac3_a_query_block_keeps_its_place_in_callouts_and_lists', async () => {
  const q = { ...QUERIES()[2], title: 'Podle světla', groups: QUERIES()[2].groups.slice(1, 3) }
  const cases: [string, string, string][] = [
    ['a callout', '> [!note] Přehled\n> ```query\n> saved: x\n> ```\n>\n> Konec.\n', '> [!note] Přehled\n> **Podle světla**\n>\n> **Polostín**\n>\n> - Pod ořechem\n>\n> **Stín**\n>\n> - Severní záhon\n>\n> Konec.\n'],
    ['a list item', '- ```query\n  saved: x\n  ```\n\nKonec.\n', '- **Podle světla**\n\n  **Polostín**\n\n  - Pod ořechem\n\n  **Stín**\n\n  - Severní záhon\n\nKonec.\n'],
    ['text right after the block', '```query\nsaved: x\n```\nKonec.\n', '**Podle světla**\n\n**Polostín**\n\n- Pod ořechem\n\n**Stín**\n\n- Severní záhon\n\nKonec.\n'],
  ]
  for (const [name, text, want] of cases) assert.equal((await markdown(small(text, { queries: [q] }))).text, want, name)
})

test('fr_exp_03_ac4_a_message_with_rows_and_a_group_without', async () => {
  const [list, table] = [QUERIES()[2], QUERIES()[1]]
  const queries = [
    { ...table, groups: [{ name: null, rows: table.groups[0].rows.slice(0, 1) }], message: 'Část se nepoužije.' },
    { ...list, groups: [list.groups[0], { name: 'Prázdná', rows: [] }, list.groups[1]] },
  ]
  const d = small('```query\nsaved: a\n```\n\n```query\nsaved: b\n```\n', { queries })
  assert.equal((await markdown(d)).text, '**Všechny rostliny**\n\nČást se nepoužije.\n\n| Title | Světlo | Výška |\n| --- | --- | --- |\n| Rostlina 01 | Slunce | 10 |\n\n25 more not shown\n\n'
    + '**Záhony podle světla**\n\n**Slunce**\n\n- Jižní záhon\n- U plotu\n\n**Prázdná**\n\n**Polostín**\n\n- Pod ořechem\n')
  assert.equal((await plain(d)).text, 'Malá\n\nVšechny rostliny\n\nČást se nepoužije.\n\nTitle | Světlo | Výška\nRostlina 01 | Slunce | 10\n\n25 more not shown\n\n'
    + 'Záhony podle světla\n\nSlunce\n\n- Jižní záhon\n- U plotu\n\nPrázdná\n\nPolostín\n\n- Pod ořechem\n')
})

/** The same model with other line endings in its text; `embedded`: in the embedded notes too. */
function endings(d: ExportDoc, eol: string, embedded: boolean): ExportDoc {
  const to = (t: string) => t.replaceAll('\n', eol)
  return { ...d, text: to(d.text), from: to(d.text.slice(0, d.from)).length, to: to(d.text.slice(0, d.to)).length,
    embeds: d.embeds.map((e) => (embedded && e.body ? { ...e, body: endings({ ...e.body, properties: [], file: null }, eol, true) } : e)) }
}
test('fr_exp_02_ac1_everything_added_has_the_notes_line_endings', async () => {
  const crlf = (name: string) => expectedFile(name).replaceAll('\n', '\r\n')
  for (const embedded of [false, true]) assert.equal((await markdown(endings(vlozeni(), '\r\n', embedded))).text, crlf('Vložení.md'), `embeds in a CRLF note, themselves ${embedded ? 'CRLF' : 'LF'}`)
  assert.equal((await markdown(endings(dotazy(), '\r\n', false))).text, crlf('Dotazy.md'), 'queries in a CRLF note')
  const d = vlozeni()
  const inner = { ...d, embeds: d.embeds.map((e) => (e.body ? { ...e, body: endings({ ...e.body, properties: [], file: null }, '\r\n', true) } : e)) }
  assert.equal((await markdown(inner)).text, expectedFile('Vložení.md'), 'CRLF embeds in an LF note')
  assert.equal((await plain(endings(vlozeni(), '\r\n', true))).text, expectedFile('Vložení.txt'), 'plain text is always LF')
})

test('fr_exp_03_ac3_cells_are_escaped', async () => {
  const q = QUERIES()[3]
  const d = small('```query\nsaved: Tabulka\n```\n', { queries: [{ ...q, title: 'A *b*', groups: [{ name: null, rows: [{ path: 'x.md', cells: ['Levá | pravá', '[x]'] }] }] }] })
  assert.equal((await markdown(d)).text, '**A \\*b\\***\n\n| Title | Plocha |\n| --- | --- |\n| Levá \\| pravá | \\[x\\] |\n')
})

test('fr_exp_03_ac4_groups_walls_graphs_and_messages', async () => {
  const at = (text: string, q: string, next: string | null) => { const i = text.indexOf(q); assert.ok(i >= 0, `${q} is there`); return text.slice(i, next === null ? undefined : text.indexOf(next, i)) }
  const text = (await markdown(dotazy())).text
  const groups = '**Slunce**\n\n- Jižní záhon\n- U plotu\n\n**Polostín**\n\n- Pod ořechem\n\n**Stín**\n\n- Severní záhon\n\n**No Světlo**\n\n- Za domem\n\n'
  const list = '- Jižní záhon\n- Pod ořechem\n- Severní záhon\n- U plotu\n- Za domem\n\n'
  assert.equal(at(text, '**Záhony podle světla**', 'Seskupená tabulka:'), `**Záhony podle světla**\n\n${groups}`)
  assert.equal(at(text, '**Zeď záhonů**', 'Seskupená zeď:'), `**Zeď záhonů**\n\n${list}`)
  assert.equal(at(text, '**Zeď podle světla**', 'Graf:'), `**Zeď podle světla**\n\n${groups}`)
  assert.equal(at(text, '**Graf záhonů**', 'Bez výsledků:'), `**Graf záhonů**\n\n${list}`)
  assert.equal(at(text, '**Obří záhony**', 'Rozbitý:'), '**Obří záhony**\n\nNo objects match.\n\n')
  assert.equal(at(text, '**Neexistující dotaz**', null), "**Neexistující dotaz**\n\nThe query “Neexistující dotaz” doesn't exist.\n")
})

// ------------------------------------------------------------------------------------------------ FR-EXP-03 AC-6

test('fr_exp_03_ac6_a_mindmap_stays_a_list', async () => {
  const d = sirokaMapa()
  assert.equal((await markdown(d)).text, d.text, 'Markdown: its label and list as written')
  assert.equal((await plain(d)).text, expectedFile('Široká mapa.txt'), 'plain text: an indented list with every node')
})

// ------------------------------------------------------------------------------------------------ FR-EXP-04

test('fr_exp_04_ac1_the_header_byte_for_byte_or_a_title', async () => {
  const d = jenText()
  assert.equal((await markdown(d, ON)).text.slice(0, d.from), d.text.slice(0, d.from), 'on: the header')
  assert.equal((await markdown(d, OFF)).text, `# Jen text\n\n${d.text.slice(d.from)}`, 'off: the title instead')
})

test('fr_exp_04_ac1_a_first_heading_with_the_title_is_enough', async () => {
  const head = '---\ntitle: Malá\n---\n'
  assert.equal((await markdown(small(`${head}# Malá\n\nText.\n`), OFF)).text, '# Malá\n\nText.\n')
  assert.equal((await markdown(small(`${head}## Malá\n\nText.\n`), OFF)).text, '# Malá\n\n## Malá\n\nText.\n', 'a level 2 heading is not the title')
  assert.equal((await markdown(small(`${head}Text.\n\n# Malá\n`), OFF)).text, '# Malá\n\nText.\n\n# Malá\n', 'a later heading is not the title')
})

test('fr_exp_04_ac1_the_title_is_escaped', async () => {
  const d = docOf('Pages/Cena.md', 'Cena [návrh] *2026*', 'Text.\n')
  assert.equal((await markdown(d, OFF)).text, '# Cena \\[návrh\\] \\*2026\\*\n\nText.\n')
})

test('fr_exp_04_ac2_properties_follow_the_title_in_plain_text', async () => {
  const head = '---\nid: 01JBEX10000000000000000099\ntitle: Malá\nstav: Aktivní\n---\n'
  const d = small(`${head}Text.\n`, { properties: [{ name: 'Stav', value: 'Aktivní' }, { name: 'Vedoucí', value: 'Jana Zahradníková' }] })
  assert.equal((await plain(d, true)).text, 'Malá\n\nStav: Aktivní\nVedoucí: Jana Zahradníková\n\nText.\n', 'on')
  assert.equal((await plain(d, false)).text, 'Malá\n\nText.\n', 'off')
  assert.equal((await plain({ ...d, properties: [] }, true)).text, 'Malá\n\nText.\n', 'on, but the note has none')
})

test('fr_exp_04_ac4_a_broken_header', async () => {
  const d = rozbita()
  assert.deepEqual(await markdown(d, ON), { text: d.text, files: [], missing: [] }, 'with properties: the file’s text')
  assert.equal((await markdown(d, OFF)).text, `# Rozbitá hlavička\n\n${d.text}`, 'without: the title, then the text')
  assert.equal((await plain(d)).text, `Rozbitá hlavička\n\n${d.text}`, 'plain text: what the source view shows')
})

test('fr_exp_04_ac4_nothing_is_converted_under_a_broken_header', async () => {
  const text = '---\ntitle: "Rozbitá\n---\nViz [[Cíl]] a ![[Záhon.png]] a ![[Pryč.png]].%%komentář%%\n'
  const d = docOf('Pages/Rozbitá.md', 'Rozbitá', text, { broken: true, from: 0, links: { Cíl: { kind: 'note' }, 'Záhon.png': file('_attachments/Záhon.png'), 'Pryč.png': { kind: 'missing' } }, linkTitles: { Cíl: 'Jiný název' } })
  assert.deepEqual(await markdown(d, ON), { text, files: [], missing: [] })
  assert.deepEqual(await markdown(d, OFF), { text: `# Rozbitá\n\n${text}`, files: [], missing: [] })
  assert.deepEqual(await plain(d), { text: `Rozbitá\n\n${text}`, files: [], missing: [] })
})

test('fr_exp_04_ac2_tags_first_and_the_whole_header_in_markdown', async () => {
  // D-3523, D-3524: the model leaves things out of `properties`; Markdown keeps the header whatever the model has.
  const text = '---\nid: 01JBEX10000000000000000095\ntype: projekt\ntitle: Malá\ntags: [růže, Zahradníci]\nstav: Aktivní\nbarva: červená\ncreated: 2026-12-01T09:00:00+01:00\nmodified: 2026-12-10T18:30:00+01:00\n---\nText.\n'
  const d = small(text, { properties: [{ name: 'Tags', value: 'růže, Zahradníci' }, { name: 'Stav', value: 'Aktivní' }] })
  assert.equal((await markdown(d, ON)).text, text)
  assert.equal((await plain(d, true)).text, 'Malá\n\nTags: růže, Zahradníci\nStav: Aktivní\n\nText.\n')
  assert.equal((await plain(d)).text, 'Malá\n\nText.\n')
})
