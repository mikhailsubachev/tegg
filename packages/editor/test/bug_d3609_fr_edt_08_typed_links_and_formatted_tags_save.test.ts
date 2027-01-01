// A bare web address typed into a note, or a tag typed in bold, left the note unsaved (VerifyError): the address reads
// back as a GFM autolink, and `**#tag**` isn't a tag by the dialect (§5). Data loss (T1, D-62). FR-EDT-08, FR-FMT-07,
// FR-FMT-10, D-3609.
import { describe, test } from 'vitest'
import assert from 'node:assert/strict'
import { body, editorNote, open, press, type, type TeggEditor } from './helpers'

type Mark = 'bold' | 'italic' | 'strike' | 'highlight' | 'code'
type Step = string | [Mark | Mark[], string] | { key: string; shift?: boolean }

async function write(steps: Step[], text = editorNote('Prázdná')): Promise<TeggEditor> {
  const ed = await open(text)
  ;(ed as any).editor.commands.focus('end')
  for (const s of steps) {
    if (typeof s === 'string') type(ed, s)
    else if ('key' in s) press(ed, s.key, { shift: s.shift })
    else {
      const marks = Array.isArray(s[0]) ? s[0] : [s[0]]
      for (const m of marks) ed.commands.toggleMark(m)
      type(ed, s[1])
      for (const m of marks) ed.commands.toggleMark(m)
    }
  }
  return ed
}
const tagsOf = (ed: TeggEditor) => {
  const out: string[] = []
  ed.view.state.doc.descendants((n: any) => { if (n.type.name === 'tag') out.push(n.attrs.value) })
  return out
}

/** Saves, compares the body, and checks that the file reads back with the same text and tags and then isn't written again. */
async function saves(ed: TeggEditor, expected: string) {
  let out: string | null = null
  let err: unknown = null
  try { out = await ed.save() } catch (e) { err = e }
  assert.equal(err, null, `the save is verified, not refused: ${String(err)}`)
  assert.equal(await body(out!), `${expected}\n`)
  const again = await open(out!)
  assert.equal(again.view.state.doc.textContent, ed.view.state.doc.textContent, 'the same text')
  assert.deepEqual(again.readonlyBlocks(), [], 'still editable')
  assert.deepEqual(tagsOf(again), tagsOf(ed), 'the same tags')
}

describe('bug_d3609_fr_edt_08_ac19_typed_web_address_saves', () => {
  for (const s of [
    'https://example.com', 'http://example.com', 'www.example.com', 'HTTPS://EXAMPLE.com', '(https://example.com)',
    'https://example.com.', 'Viz https://example.com/a_b_c?x=1&y=2 a dál', 'https://example.com/a*b*c',
    'https://example.com/~x_', 'https://cs.wikipedia.org/wiki/Příklad', 'https://example.com/#tag', 'https://a.cz/a_(b)',
    'https://a.cz/$x$', 'https://a.cz/@jan', 'https://a.cz/x|y', '#tag https://a.cz a www.b.cz #x',
  ]) test(`as typed: ${s}`, async () => saves(await write([s]), s))

  // What follows would be read as part of the address, so the address is written `<…>`.
  test('text in italics right after an address', async () => saves(await write(['https://a.cz/', ['italic', 'x']]), '<https://a.cz/>*x*'))
  test('an address in bold, with text right after it', async () => saves(await write([['bold', 'https://a.cz'], 'cd']), '**<https://a.cz>**&#x63;d'))
  for (const [m, sign] of [['bold', '**'], ['italic', '*'], ['strike', '~~'], ['highlight', '==']] as const) {
    test(`in ${m}`, async () => saves(await write(['ab ', [m, 'https://a.cz/x_y'], ' cd']), `ab ${sign}https://a.cz/x_y${sign} cd`))
  }
  test('inside a longer bold text, an e-mail address too', async () => {
    await saves(await write([['bold', 'viz https://a.cz a www.b.cz dál']]), '**viz https://a.cz a www.b.cz dál**')
    await saves(await write([['bold', 'na eva@example.com a dál']]), '**na eva@example.com a dál**')
  })
  test('before and after a line break', async () => saves(await write(['https://a.cz/x_y', { key: 'Enter', shift: true }, 'https://b.cz/x_y']), '<https://a.cz/x_y>\\\nhttps://b.cz/x_y'))
  // QA review of D-3609.
  const br = { key: 'Enter', shift: true }
  for (const [steps, expected] of [
    [['Viz https://a.cz.', br, 'dál'], 'Viz <https://a.cz>.\\\ndál'],
    [['(https://a.cz)', br, 'x'], '(<https://a.cz>)\\\nx'],
    [['https://a.cz.', ['italic', 'x']], '<https://a.cz>.*x*'],
    [['https://a.cz', ['bold', '. dál']], '<https://a.cz>**. dál**'],
    [[['bold', 'Pozor.'], 'https://a.cz/a*b*c'], '**Pozor.**<https://a.cz/a*b*c>'],
    [[['highlight', 'https://a.cz/?q=']], '==<https://a.cz/?q=>=='],
    [['https://_dmarc.example.com a http://-a.cz/x'], 'https://_dmarc.example.com a http://-a.cz/x'],
    [['"www.a.cz" a „www.b.cz“, Web:www.c.cz/x_y'], '"www.a.cz" a „www.b.cz“, Web:www.c.cz/x_y'],
  ] as [Step[], string][]) test(`next to signs and breaks: ${expected}`, async () => saves(await write(steps), expected))
  test('www. with a sign and a break after it', async () => {
    const out = await (await write(['www.a.cz.', br, 'x'])).save()
    assert.equal((await open(out!)).view.state.doc.textContent, 'www.a.cz.x')
  })
  test('notes with unusual addresses stay editable', async () => {
    for (const t of ['Viz https://_dmarc.example.com dál\n', 'Viz [www.a.cz](www.a.cz) dál\n', 'Viz <http://localhost:3000> dál\n']) {
      const ed = await open(t)
      assert.deepEqual(ed.readonlyBlocks(), [], t)
      ;(ed as any).editor.commands.focus('end')
      type(ed, '!')
      assert.equal(await body((await ed.save())!), t.replace('\n', '!\n'))
    }
  })
  test('in a list, a heading and a checklist', async () => {
    await saves(await write(['- https://a.cz/x_y']), '- https://a.cz/x_y')
    await saves(await write(['## https://a.cz/x_y']), '## https://a.cz/x_y')
    await saves(await write(['[] https://a.cz/x_y']), '- [ ] https://a.cz/x_y')
  })
  test('in a table cell, with a pipe', async () => {
    const ed = await open('| a |\n| - |\n| b |\n')
    ;(ed as any).editor.commands.focus('end')
    type(ed, ' https://a.cz/x|y')
    const out = await ed.save()
    assert.ok(out!.includes('| b https\\://a.cz/x\\|y |'), out!)
    assert.equal((await open(out!)).view.state.doc.textContent, 'ab https://a.cz/x|y')
  })
  test('text typed at the end of an address the note has', async () => saves(await write(['/další_x'], 'Viz https://a.cz\n'), 'Viz https://a.cz/další_x'))
})

describe('bug_d3609_fr_edt_08_ac19_tag_typed_in_bold_saves', () => {
  for (const [m, s] of [['bold', '**'], ['italic', '*'], ['strike', '~~']] as const) {
    test(`${m}: a tag that starts the run is written before it`, async () => {
      await saves(await write([[m, '#štítek']]), '#štítek')
      await saves(await write(['ab ', [m, '#štítek'], ' cd']), 'ab #štítek cd')
      await saves(await write([[m, '#štítek dál']]), `#štítek ${s}dál${s}`)
      await saves(await write([[m, '#štítek, dál']]), `#štítek, ${s}dál${s}`)
      await saves(await write([[m, '#a #b']]), '#a #b')
    })
    test(`${m}: a tag inside the run keeps it`, async () => {
      await saves(await write([[m, 'a #štítek b']]), `${s}a #štítek b${s}`)
      await saves(await write([[m, 'a #štítek'], ' cd']), `${s}a #štítek${s} cd`)
      await saves(await write([[m, '(#štítek)']]), `${s}(#štítek)${s}`)
    })
  }
  test('a tag after a line break', async () => saves(await write(['a', { key: 'Enter', shift: true }, '#b c']), 'a\\\n#b c'))
  test('bold and italic', async () => {
    await saves(await write([['bold', 'a '], [['bold', 'italic'], '#b c']]), '**a #b *c***')
    await saves(await write([[['bold', 'italic'], 'a '], ['italic', '#b c']]), '**_a_** #b *c*')
  })
  test('a # in a highlight right after a word is not a tag', async () => saves(await write(['ab', ['highlight', '#x'], ' cd']), 'ab==\\#x== cd'))
})
