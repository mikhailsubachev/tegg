// Regression tests for the QA review of slices SM-2 and SM-3 (qa/reviews/slice-sm2-build.md; FR-FMT-14 AC-18, AC-22, AC-24).
import { describe, expect, test } from 'vitest'
import { moveText, parse, setValue, standardize, standardHeader, transform, type Transformed } from '../src/index.js'
import { removeAttribute, setAttribute } from '../src/edit.js'
import { fixDailyTitle } from '../src/daily.js'

const textOf = (before: string, r: Transformed) => (r.kind === 'unchanged' ? before : r.text)

describe('bug_sm2_fr_fmt_14_headers', () => {
  test('1_a_header_that_cannot_be_converted_is_written_the_old_way', () => {
    const nfd = '---\npopis: |\n  Řádek\n  dva\ntitle: A\n---\n'.replace('Řádek', 'Řádek'.normalize('NFD'))
    expect(setValue(parse(nfd), 'stav', 'Nový')).toBe(nfd.replace('title: A\n', 'title: A\nstav: Nový\n'))
    expect(standardHeader(nfd)).toBe('---\npopis: "Řádek\\ndva\\n"  \ntitle: A  \n\n---\n')
    // Refused: `? key` and a comment on a list.
    for (const h of ['---\ntitle: A\nmapa:\n  a: 1\n---\n', '---\n? a\n: 1\ntitle: B\n---\n']) {
      const out = setValue(parse(h), 'stav', 'Nový')
      expect(parse(out).frontmatter?.data).toEqual({ ...(parse(h).frontmatter?.data as object), stav: 'Nový' })
    }
  })

  test('2_the_header_keeps_its_own_line_endings', () => {
    const t = '---\nid: 1  \n\n---\nA\r\nB\r\nC\r\nD\r\nE\r\nF\r\nG\r\n'
    expect(setValue(parse(t), 'stav', 'x')).toBe(t.replace('id: 1  \n', 'id: 1  \nstav: x  \n'))
  })

  const list = '---\nid: 1  \ntags:\n- a\n\n---\n'
  test('3_the_closing_empty_line_stays', () => {
    expect(setValue(parse(list), 'tags', null)).toBe('---\nid: 1  \n\n---\n')
    expect(removeAttribute(parse(list), 'tags')).toBe('---\nid: 1  \n\n---\n')
    expect(setAttribute(parse(list), 'tags', 'b')).toBe('---\nid: 1  \ntags: b  \n\n---\n')
    expect(setValue(parse('---\nid: 1  \ntags: []  \n\n---\n'), 'tags', ['a'])).not.toMatch(/\n\n\n/)
    expect(setValue(parse('---\na:\n- x\n\ntags:\n- a\n\n---\n'), 'tags', null)).toBe('---\na:\n- x\n\n---\n')
    expect(setValue(parse('---\na:\n- x\n\nid: 1  \n\n---\n'), 'id', null)).toBe('---\na:\n- x\n\n---\n')
  })

  test('4_removing_the_first_list_never_makes_the_google_docs_mark', () => {
    const body = '\\#x\n'
    const del = (t: string) => textOf(t, transform('Pages/A.md', t, [{ op: 'remove-tag', key: 'a' }]))
    expect(del(`---\ntags:\n- a\n\nid: X  \n\n---\n${body}`)).toBe(`---\nid: X  \n\n---\n${body}`)
    expect(del(`---\ntitle: T  \ntags:\n- a\n\nid: X  \n\n---\n${body}`)).toBe(`---\ntitle: T  \nid: X  \n\n---\n${body}`)
    expect(del(`---\ntags:\n  - a\n\nid: X\n---\n${body}`)).toBe(`---\nid: X\n---\n${body}`)
    const key = `---\nštítky:\n- a\n\nid: X  \n\n---\n${body}`
    expect(textOf(key, transform('Pages/A.md', key, [{ op: 'remove-key', key: 'štítky' } as never]))).toBe(`---\nid: X  \n\n---\n${body}`)
  })

  test('9_a_repaired_daily_title_keeps_the_layout', () => {
    expect(fixDailyTitle('---\ntitle: Pátek  \ndate: 2026-10-16  \n\n---\n')).toBe('---\ntitle: "2026-10-16"  \ndate: 2026-10-16  \n\n---\n')
    expect(fixDailyTitle('---\ntype: daily-note  \ndate: 2026-10-16  \n\n---\n')).toBe('---\ntype: daily-note  \ntitle: "2026-10-16"  \ndate: 2026-10-16  \n\n---\n')
  })
})

describe('bug_sm2_fr_fmt_14_text', () => {
  test('7_moved_addresses_are_read_as_markdown_reads_them', () => {
    const mv = (t: string) => moveText(t, 'Pages/A.md', 'Tasks/B.md')
    expect(mv('[x](./Plan\\_2.md)')).toBe('[x](../Pages/Plan_2.md)')
    expect(mv('[x](./A&amp;B.md#C&amp;D)')).toBe('[x](../Pages/A&B.md#C&D)')
    expect(mv('[a]\n\n[a]: ./b.md "T"\n')).toBe('[a]\n\n[a]: ../Pages/b.md "T"\n')
  })

  test('18_an_image_title_that_ends_like_a_width', () => {
    expect(standardize('Pages/A.md', '![[f.png]]', () => ({ path: '_attachments/f.png', title: 'Graf |300', kind: 'file' }))).toBe('![f](../_attachments/f.png)')
  })

  test('21_a_heading_keeps_the_text_its_links_use', () => {
    const t = '## [[my-task]]\n\n[[my-task]]\n'
    const to = (title: string) => () => ({ path: 'Tasks/my-task.md', title, kind: 'note' as const })
    expect(standardize('Pages/A.md', t, to('Můj úkol'))).toBe('## [[my-task]]\n\n[Můj úkol](../Tasks/my-task.md)\n')
    expect(standardize('Pages/A.md', t, to('my-task'))).toBe('## [my-task](../Tasks/my-task.md)\n\n[my-task](../Tasks/my-task.md)\n')
    expect(standardize('Pages/A.md', '## [[my-task|Úkol]]\n', to('T'))).toBe('## [Úkol](../Tasks/my-task.md)\n')
  })

  test('5_6_links_within_the_note_can_stay', () => {
    const at = () => ({ path: 'Pages/B.md', title: 'B', kind: 'note' as const })
    expect(standardize('Pages/x.md', '[[#Plan]] a [[B]]', at, { self: false })).toBe('[[#Plan]] a [B](./B.md)')
  })
})
