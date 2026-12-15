// Slice SM-2: the expected bytes of a NEW file in the standard header's layout (docs/acceptance/standard-markdown-writing.md
// SM4; D-3206, D-3211). Written from SM4 and not with the product's `standardHeader`. No AC assertions here.
import assert from 'node:assert/strict'

/** `text`, spelled with a plain header (`key: value` lines, lists as `  - item`), with that header as SM4 writes it: two
 *  spaces end each `key: value` line, list items have no indent and an empty line after them, and one empty line precedes
 *  the closing `---`. A header SM4 writes in another way (a backslash, several lines) must be spelled out in the test. */
export function sm4(text: string): string {
  const end = text.indexOf('\n---\n', 3)
  assert.ok(text.startsWith('---\n') && end > 0, `setup: a header: ${JSON.stringify(text)}`)
  const lines = text.slice(4, end).split('\n')
  const item = (l: string | undefined) => l !== undefined && /^ {2}- \S/.test(l)
  const out: string[] = []
  lines.forEach((l, i) => {
    assert.ok(/\S$/.test(l) && !l.includes('\\'), `setup: a plain header line: ${JSON.stringify(l)}`)
    if (item(l)) out.push(l.slice(2), ...(item(lines[i + 1]) ? [] : ['']))
    else if (item(lines[i + 1])) out.push(l)
    else {
      assert.match(l, /^[^\s#-].*: \S/, 'setup: a `key: value` line')
      out.push(`${l}  `)
    }
  })
  if (out[out.length - 1] !== '') out.push('')
  return `---\n${out.join('\n')}${text.slice(end)}`
}
