// Regression tests for the QA review of slice EX-1 (qa/reviews/slice-ex-1-build.md; FR-EXP-02 AC-2, AC-3, AC-5, AC-11).
import { expect, test } from 'vitest'
import { exportBlocks, exportMarkdown, exportText, type ExportDoc, type ExportTarget } from '../src/index.js'
import { docOf, STRINGS } from './export-data.js'

const file = (path: string): ExportTarget => ({ kind: 'file', path })
const small = (body: string, links: Record<string, ExportTarget> = {}): ExportDoc => docOf('Pages/Malá.md', 'Malá', body, { links })
const md = (d: ExportDoc) => exportMarkdown(d, { properties: true })
const txt = (d: ExportDoc) => exportText(d, { properties: false, strings: STRINGS })

// GFM ends a cell at a bare `|`, so the comment was cut in two and nothing removed it (T2, D-3513).
test('bug_ex1_fr_exp_02_a_comment_with_a_pipe_in_a_table_cell_never_gets_out', () => {
  const links = { 'tajne.png': file('_attachments/tajne.png'), Tajný: { kind: 'note' } as ExportTarget, 'Záhon.png': file('_attachments/Záhon.png'), Cíl: { kind: 'note' } as ExportTarget }
  for (const secret of ['![[tajne.png|300]]', '[[Tajný|tajné]]', 'a [[Tajný|tajné]] b ![[tajne.png|300]]']) {
    for (const [name, from, to] of [
      ['a row', `| A | B |\n| --- | --- |\n| c%%${secret}%% | d |\n`, '| A | B |\n| --- | --- |\n| c | d |\n'],
      ['the last cell', `| A | B |\n| --- | --- |\n| c | d%%${secret}%% |\n`, '| A | B |\n| --- | --- |\n| c | d |\n'],
      ['a quote', `> | A | B |\n> | --- | --- |\n> | c%%${secret}%% | d |\n`, '> | A | B |\n> | --- | --- |\n> | c | d |\n'],
      ['CRLF', `| A | B |\r\n| --- | --- |\r\n| c%%${secret}%% | d |\r\n`, '| A | B |\r\n| --- | --- |\r\n| c | d |\r\n'],
      ['the header', `| A%%${secret}%% | B |\n| --- | --- |\n| c | d |\n`, '| A | B |\n| --- | --- |\n| c | d |\n'],
    ]) expect(md(small(from, links)), `${name}: ${secret}`).toEqual({ text: to, files: [], missing: [] })
  }
  // Around it, what is no comment is converted as before.
  const out = md(small('| A | B |\n| --- | --- |\n| ![[Záhon.png|300]]%%![[tajne.png|300]]%% | [[Cíl|tam]] |\n', links))
  expect(out).toEqual({ text: '| A | B |\n| --- | --- |\n| ![Záhon.png\\|300](attachments/Záhon.png) | tam |\n', files: [{ path: '_attachments/Záhon.png', name: 'Záhon.png' }], missing: [] })
})

// The note shows this as a table; plain text and the PDF had its bars.
test('bug_ex1_fr_exp_02_a_link_with_a_pipe_in_the_header_keeps_the_table', () => {
  const d = small('Text.\n\n| [[Cíl|tam]] | B |\n| --- | --- |\n| c | ![[Záhon.png|300]] |\n', { Cíl: { kind: 'note' }, 'Záhon.png': file('_attachments/Záhon.png') })
  expect(md(d).text).toBe('Text.\n\n| tam | B |\n| --- | --- |\n| c | ![Záhon.png\\|300](attachments/Záhon.png) |\n')
  expect(txt(d).text).toBe('Malá\n\nText.\n\ntam | B\nc | [Image: Záhon.png]\n')
  expect(exportBlocks(d).blocks.map((x) => x.k)).toEqual(['paragraph', 'table'])
})

// `![text][label]`: the file was neither in the zip nor named as missing, and the address led nowhere.
test('bug_ex1_fr_exp_02_reference_style_files_and_links_are_exported', () => {
  const links = { '../_attachments/Záhon.png': file('_attachments/Záhon.png'), '../_attachments/Plán.pdf': file('_attachments/Plán.pdf'), 'Cíl.md': { kind: 'note' } as ExportTarget }
  const body = '![záhon|200][z] a [**cíl**][c], [plán][], [web][w].\n\n![Z]\n\n[z]: ../_attachments/Záhon.png "Titulek"\n[c]: Cíl.md\n[plán]: <../_attachments/Plán.pdf>\n[w]: https://example.com/a\n'
  const d = small(body, links)
  expect(md(d)).toEqual({
    text: '![záhon|200](attachments/Záhon.png) a **cíl**, [plán](attachments/Plán.pdf), [web][w].\n\n![Z](attachments/Záhon.png)\n\n[w]: https://example.com/a\n',
    files: [{ path: '_attachments/Záhon.png', name: 'Záhon.png' }, { path: '_attachments/Plán.pdf', name: 'Plán.pdf' }], missing: [],
  })
  expect(txt(d).text).toBe('Malá\n\n[Image: záhon] a cíl, plán, web.\n\n[Image: Z]\n\n[w]: https://example.com/a\n')
  const blocks = exportBlocks(d).blocks
  expect(JSON.stringify(blocks)).not.toContain('_attachments/Záhon.png \\"')
  expect((blocks[0] as any).kids[0]).toEqual({ k: 'image', path: '_attachments/Záhon.png', name: 'Záhon.png', text: 'záhon', width: '200' })
  expect((blocks[0] as any).kids.find((k: any) => k.k === 'link')).toEqual({ k: 'link', url: 'https://example.com/a', kids: [{ k: 'text', text: 'web' }] })
})

test('bug_ex1_fr_exp_02_a_reference_style_image_that_is_gone_is_missing', () => {
  const d = small('Tady ![popis][p] byl.\n\n[p]: ../_attachments/pryč.png\n', { '../_attachments/pryč.png': { kind: 'missing' } })
  expect(md(d)).toEqual({ text: 'Tady pryč.png byl.\n', files: [], missing: ['pryč.png'] })
  expect(txt(d)).toEqual({ text: 'Malá\n\nTady pryč.png byl.\n', files: [], missing: ['pryč.png'] })
  expect(exportBlocks(d).missing).toEqual(['pryč.png'])
})

test('bug_ex1_fr_exp_02_references_to_the_web_or_to_nothing_stay_as_written', () => {
  const body = 'Viz [web][w], ![mapa][m] a [nic][x].\n\n[w]: https://example.com/a\n[m]: https://example.com/m.png\n'
  expect(md(small(body))).toEqual({ text: body, files: [], missing: [] })
})
