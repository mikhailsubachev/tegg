// "Convert to object" dropped an image, and the address of a web link, when they stood in the line that becomes the
// title. D-491: that line is then also the body's first paragraph, so nothing is lost. FR-CNV-02.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { conversionUnit, objectFromUnit } from '../src/index.js'

for (const [name, text, title, body] of [
  ['an_image', '- ![foto](./a.png) text\n', 'text', '![foto](./a.png) text\n'],
  ['an_embedded_file', 'Plán ![[plan.png]] domu\n', 'Plán plan.png domu', 'Plán ![[plan.png]] domu\n'],
  ['a_web_link', '- [web](https://x.cz)\n', 'web', '[web](https://x.cz)\n'],
  ['a_web_link_in_bold', 'Viz **[web](https://x.cz)**\n', 'Viz web', 'Viz **[web](https://x.cz)**\n'],
  ['a_bare_address', 'Viz https://x.cz\n', 'Viz https://x.cz', ''],
] as const) {
  test(`bug_v0191_fr_cnv_02_the_title_line_keeps_${name}`, () => {
    const o = objectFromUnit(text, conversionUnit(text, 0, 0)!, () => null)
    assert.deepEqual({ title: o.title.trim(), body: o.body }, { title, body })
  })
}
