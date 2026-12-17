// "Convert to object" did nothing on a list item without text: reading its bare marker threw. The title is empty, for
// the user to type (D-495), and what the item holds is the new object's body. FR-CNV-01, FR-CNV-02.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { conversionUnit, objectFromUnit } from '../src/index.js'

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
  ['a_quote', '- > q\n  > r\n', 0, { title: '', body: '> q\n> r\n', checked: null }],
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
