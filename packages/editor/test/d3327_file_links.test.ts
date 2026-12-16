// D-3327 (FR-EDT-02 AC-28, FR-FMT-07): a local `file:` URL is drawn as a link only; an edit of its own block keeps every
// form of it byte for byte.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, open, type } from './helpers'

const FM = '---\nid: 01JB0Z00000000000000000098\ntype: page\ntitle: Soubory\ncreated: 2026-10-13T09:00:00+02:00\nmodified: 2026-10-13T09:00:00+02:00\n---\n'
for (const src of [
  'Viz <file:///Users/test/mapa.pdf> zítra.\n',
  'Viz [podklady](file:///Users/test/Podklady%20k%20v%C3%BDletu/) zítra.\n',
  'Viz file:///Users/test/a_b_c/Jaro%202027/, strana 2 zítra.\n',
  '- [x](file://server/share) zítra\n- <file:///Users/test/a.pdf>\n',
]) {
  test(`d3327_fr_fmt_07_file_links_keep_their_bytes: ${src.trim()}`, async () => {
    const ed = await open(FM + src)
    const untouched = await ed.save()
    assert.ok(untouched === null || untouched === FM + src, 'untouched')
    let pos = -1
    ed.view.state.doc.descendants((n: any, p: number) => { if (pos < 0 && n.isText && n.text.includes('zítra')) pos = p + n.text.indexOf('zítra') + 5; return pos < 0 })
    assert.ok(pos > 0, 'zítra is text')
    const Sel = ed.view.state.selection.constructor as any
    ed.view.dispatch(ed.view.state.tr.setSelection(Sel.near(ed.view.state.doc.resolve(pos))))
    type(ed, 'X')
    const out = await ed.save()
    assert.equal(await body(out!), src.replace('zítra', 'zítraX'))
    ed.destroy()
  })
}
