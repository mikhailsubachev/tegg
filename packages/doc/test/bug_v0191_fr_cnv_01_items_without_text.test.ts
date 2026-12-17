// "Convert to object" did nothing on a list item without text: reading its bare marker threw. The title is empty, for
// the user to type (D-495), and what the item holds is the new object's body. FR-CNV-01, FR-CNV-02.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { conversionUnit, objectFromUnit, replaceUnitWithEmbed } from '../src/index.js'

const made = (text: string, at: number) => {
  const unit = conversionUnit(text, at, at)
  assert.ok(unit, 'a unit')
  const o = objectFromUnit(text, unit, () => null)
  return { title: o.title, body: o.body, checked: o.checked }
}
for (const [name, text, at, want] of [
  ['a_bare_marker_with_items', '-\n  - C\n    - D\n- y\n', 0, { title: '', body: '- C\n  - D\n', checked: null }],
  ['a_bare_number_with_items', '2.\n   1. C\n', 0, { title: '', body: '1. C\n', checked: null }],
  ['a_bare_marker_alone', 'a\n\n-\n- y\n', 3, { title: '', body: '', checked: null }],
  ['an_empty_box_with_items', '- [ ]\n  - [ ] C\n', 0, { title: '', body: '- [ ] C\n', checked: false }],
  ['a_checked_empty_box', '- [x] \n- y\n', 0, { title: '', body: '', checked: true }],
  ['a_marker_then_a_list', '- - C\n- y\n', 0, { title: '', body: '- C\n', checked: null }],
  ['a_quote', '- > q\n  > r\n', 0, { title: 'q', body: '> r\n', checked: null }],
  ['a_bare_marker_over_a_quote', '-\n  > q\n  > r\n', 0, { title: 'q', body: '> r\n', checked: null }],
  ['a_callout', '- > [!note] T\n  > b\n', 0, { title: '', body: '> [!note] T\n> b\n', checked: null }],
  ['a_heading', '- # Nadpis\n  b\n', 0, { title: 'Nadpis', body: 'b\n', checked: null }],
  ['a_quote_that_opens_with_code', '- > ```js\n  > x\n  > ```\n', 0, { title: '', body: '> ```js\n> x\n> ```\n', checked: null }],
  ['a_quote_that_opens_with_a_table', '- > | a |\n  > | - |\n  > | b |\n', 0, { title: '', body: '> | a |\n> | - |\n> | b |\n', checked: null }],
  ['a_quote_with_code_outside_a_list', '> ```js\n> x\n> ```\n', 0, { title: '', body: '> ```js\n> x\n> ```\n', checked: null }],
  ['a_quote_that_opens_with_a_list', '> - Koupit\n> - Prodat\n', 0, { title: 'Koupit', body: '> - Prodat\n', checked: null }],
  ['an_underlined_heading_of_two_lines', 'A\nB\n===\n', 0, { title: 'A', body: 'B\n', checked: null }],
  ['a_quote_with_a_list_that_opens_with_code', '> - ```js\n>   x\n>   ```\n', 0, { title: '', body: '> - ```js\n>   x\n>   ```\n', checked: null }],
  ['a_quote_in_a_quote', '> > Citace\n', 0, { title: 'Citace', body: '', checked: null }],
  ['an_underlined_heading_that_opens_with_a_tag', '#nápad A\nB\n===\n', 0, { title: '#nápad A', body: 'B\n', checked: null }],
  ['an_item_with_such_a_heading', '- #nápad A\n  ---\n', 0, { title: '#nápad A', body: '', checked: null }],
  ['an_underlined_heading', '- Nadpis\n  ---\n  b\n', 0, { title: 'Nadpis', body: 'b\n', checked: null }],
  ['indented_code', '-     code\n        more\n', 0, { title: '', body: '    code\n      more\n', checked: null }],
  ['items_on_one_line_the_outer', '- - C\n  - D\n- y\n', 0, { title: '', body: '- C\n- D\n', checked: null }],
  ['items_on_one_line_the_inner', '- - C\n    - E\n  - D\n- y\n', 2, { title: 'C', body: '- E\n', checked: null }],
  ['a_box_in_an_item_on_one_line', '- - [x] C\n', 0, { title: '', body: '- [x] C\n', checked: null }],
  ['code', '- ```js\n  if (a)\n    b\n  ```\n', 0, { title: '', body: '```js\nif (a)\n  b\n```\n', checked: null }],
  ['text_on_the_next_line', '-\n  a\n  b\n\n  - C\n', 0, { title: 'a', body: 'b\n\n- C\n', checked: null }],
  ['a_box_with_text_on_the_next_line', '- [ ]\n  a\n', 0, { title: 'a', body: '', checked: false }],
  ['a_box_over_a_spaced_paragraph', '- [ ]\n\n  b\n', 0, { title: '', body: 'b\n', checked: false }],
  ['crlf', '-\r\n  - C\r\n', 0, { title: '', body: '- C\n', checked: null }],
] as const) {
  test(`bug_v0191_fr_cnv_01_an_item_without_text_converts_${name}`, () => {
    assert.deepEqual(made(text, at), want)
  })
}
test('bug_v0191_fr_cnv_01_items_with_text_are_as_before', () => {
  assert.deepEqual(made('- a\n  b\n  - C\n', 0), { title: 'a', body: 'b\n\n- C\n', checked: null })
  assert.deepEqual(made('- [x] a\n', 0), { title: 'a', body: '', checked: true })
})

// The embed takes the item's place; the creation never fails after the new object was made.
for (const [name, text, at, want] of [
  ['a_bare_nested_marker', '- a\n  - b\n  -\n- y\n', 10, '- a\n  - b\n  - ![[T]]\n- y\n'],
  ['a_bare_nested_marker_over_a_quote', '- a\n  - b\n  -\n    > q\n', 10, '- a\n  - b\n  - ![[T]]\n'],
  ['a_nested_empty_box', '- a\n  - [ ]\n', 4, '- a\n  - ![[T]]\n'],
  ['a_nested_number', '1. a\n   2)\n', 5, null],
  ['an_item_on_its_parents_line', '- - C\n  - D\n- y\n', 2, '- - ![[T]]\n  - D\n- y\n'],
] as const) {
  test(`bug_v0191_fr_cnv_03_the_embed_replaces_${name}`, () => {
    const unit = conversionUnit(text, at, at)!
    const out = replaceUnitWithEmbed(text, unit, 'T').text
    if (want !== null) assert.equal(out, want)
    else assert.ok(out.includes('![[T]]'))
  })
}
