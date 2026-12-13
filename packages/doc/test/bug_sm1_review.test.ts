// Slice SM-1, QA review (qa/reviews/slice-sm1-build.md): what the review found, each failing before its fix.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { conversionUnit, decodePath, objectFromUnit, parse, replaceUnitWithEmbed, transform, undocs } from '../src/index.js'

const FM = '---\nid: 01JBSM00000000000000000F01\ntype: page\ntitle: Z\n---\n'
const NOW = '2026-12-13T10:00:00+01:00'
const run = (source: string, text: string, ops: any[]) => { const r = transform(source, text, ops); return r.kind === 'bytes' ? r.text : text }

function converted(body: string) {
  const text = FM + body
  const at = text.indexOf('> **')
  const u = (conversionUnit as any)(text, at, at)
  assert.ok(u && !('reason' in u), JSON.stringify(u))
  return { object: (objectFromUnit as any)(text, u, (t: string) => t), host: (replaceUnitWithEmbed as any)(text, u, 'Nový').text as string }
}

test('bug_sm1_fr_cnv_03_a_labelled_callout_keeps_its_title_when_converted', () => {
  const a = converted('> **Note: Důležité**\n> Koupit mléko\n').object
  assert.deepEqual([a.title, a.body], ['Koupit mléko', '> **Note: Důležité**\n'])
  const b = converted('> **Tip: Jen titulek**\n').object
  assert.match(b.title + b.body, /Jen titulek/, 'a title alone')
  const c = converted('> **Note: Důležité**\n>\n> Koupit mléko\n>\n> Chléb\n').object
  assert.equal(c.title, 'Koupit mléko', 'the empty quote line is no text')
  assert.match(c.body, /Důležité[^]*Chléb/)
  const d = converted('> **Note**\n> Koupit mléko\n').object
  assert.deepEqual([d.title, d.body], ['Koupit mléko', ''], 'a label without a title is only a marker')
})

test('bug_sm1_fr_fmt_14_ac10_a_merge_cleans_every_note', () => {
  const docs = '---\n\nid: 01JBSM00000000000000000F02\n\ntype: tag\n\ntitle: Účty\n\ncolor: "\\#aabbcc"\n\naliases: \\["fin"\\]\n\n---\n\nViz \\[\\[Alfa\\]\\] a \\#platby.\n'
  assert.notEqual(undocs(docs), docs, 'setup: Docs saved it')
  const keep = '---\nid: 01JBSM00000000000000000F03\ntype: tag\ntitle: účty\n---\nText.\n'
  const out = run('Tags/účty.md', keep, [{ op: 'merge-into', others: [{ path: 'Tags/Účty (2).md', title: 'Účty', text: docs }], now: NOW }])
  assert.match(out, /Viz \[\[Alfa\]\] a #platby\./)
  assert.match(out, /\ncolor: "#aabbcc"\n/)
  assert.ok(String(parse(out).frontmatter!.data!.aliases).includes('fin'), out)
})

test('bug_sm1_fr_fmt_14_ac12_a_link_that_works_is_not_rewritten', () => {
  const text = FM + '[a](../Pages/A.md)\n'
  const paths = ['Pages/Z.md', 'Pages/A.md', 'Pages/B.md']
  assert.equal(run('Pages/Z.md', text, [{ op: 'relink', moves: [{ from: 'Pages/B.md', to: 'Books/B.md' }], paths }]), text)
})

test('bug_sm1_fr_fmt_14_ac12_a_percent_in_a_name_is_written_so_that_it_reads_back', () => {
  for (const url of ['Alfa.md', '<Alfa.md>', './Alf%61.md']) {
    const text = FM + `[a](${url})\n`
    const out = run('Pages/Z.md', text, [{ op: 'retarget-links', fromPath: 'Pages/Alfa.md', fromStem: 'Alfa', fromTitle: 'Alfa', toStem: 'Sleva 5%cena', toPath: 'Pages/Sleva 5%cena.md', toTitle: 'Sleva 5%cena', paths: ['Pages/Z.md', 'Pages/Alfa.md'] }])
    const written = /\]\(<?([^>)]*)>?\)/.exec(out)![1]
    assert.equal(decodePath(written), './Sleva 5%cena.md', out)
  }
})

test('bug_sm1_fr_lnk_14_the_linking_notes_folder_comes_first_as_in_the_index', () => {
  const text = FM + '[x](../Tasks/A.md)\n'
  const out = run('Pages/Z.md', text, [{ op: 'retarget-links', fromPath: 'Pages/A.md', fromStem: 'A', fromTitle: 'A', toStem: 'C', toPath: 'Pages/C.md', toTitle: 'C', paths: ['A.md', 'Pages/A.md', 'Pages/Z.md'] }])
  assert.match(out, /\[x\]\(\.\/C\.md\)/)
})

test('bug_sm1_fr_fmt_14_a_picture_of_a_note_is_no_embed_block', () => {
  for (const p of ['![x](./A.md)', '![x](A)']) assert.equal(parse(p + '\n').blocks[0].kind, 'paragraph', p)
  assert.equal(parse('![x](../_attachments/a.png)\n').blocks[0].kind, 'embed')
})

test('bug_sm1_fr_fmt_14_ac10_escaped_equals_signs_stay_text', () => {
  const t = '---\n\ntitle: Z\n\n---\n\nText\n\\=====\n'
  assert.match(undocs(t), /Text\n\\=====\n$/)
})
