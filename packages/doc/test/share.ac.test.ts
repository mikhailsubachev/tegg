// Slice SH, L1: docs/acceptance/android-share.md (FR-CAP-08) through docs/contracts/android-share.md §8 (`shareState`,
// `shareBody`, `shareUrl`, `shareCanSave`, `shareNote`, `captureParts`' options). Cases and expected bytes:
// tests/fixtures/share/shares.json. Written from the ACs and the contract only (D-61). The module loads inside each
// test (TS-I1).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const REPO = resolve(import.meta.dirname, '../../..')
const CASES = JSON.parse(readFileSync(resolve(REPO, 'tests/fixtures/share/shares.json'), 'utf8')).cases as Record<string, any>
const NOW = '2026-12-23T10:15:00+01:00'
const ID = '01JSH000000000000000000001'
const SEND = 'android.intent.action.SEND'
const MULTI = 'android.intent.action.SEND_MULTIPLE'
const PROCESS = 'android.intent.action.PROCESS_TEXT'

type Mod = Record<string, any>
type ShareFile = { index: number; name: string; mediaType: string | null; size: number; pages: number | null; error: string | null }
type State = { kind: string; title: string; text: string; tags: string[]; files: ShareFile[]; refused: ShareFile[] }
async function doc(): Promise<Mod> {
  const m = (await import(/* @vite-ignore */ String('../src/index.ts'))) as Mod
  for (const k of ['shareState', 'shareBody', 'shareUrl', 'shareCanSave', 'shareNote', 'captureParts']) assert.equal(typeof m[k], 'function', `@tegg/doc exports ${k} (android-share §8)`)
  return m
}
const state = async (input: Record<string, unknown>): Promise<State> => (await doc()).shareState(input) as State
const sendText = (text: string, extra: Record<string, unknown> = {}) => state({ action: SEND, text, ...extra })

const MEDIA: Record<string, string> = { jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', heic: 'image/heic' }
const file = (name: string, index: number, o: Partial<ShareFile> = {}): ShareFile => ({
  index, name, mediaType: MEDIA[name.split('.').pop()!.toLowerCase()] ?? null, size: 100, pages: name.endsWith('.pdf') ? 3 : null, error: null, ...o,
})
/** The `ShareInput` of a shares.json case (files as the core classifies them: the refused ones carry `error`). */
function input(name: string): Record<string, unknown> {
  const c = CASES[name]
  assert.ok(c, `setup: case ${name}`)
  const refused: string[] = c.sheet.refused ?? []
  return {
    action: c.intent.action, text: c.intent.text ?? null, subject: c.intent.subject ?? null, title: c.intent.title ?? null, processText: c.intent.processText ?? null,
    files: (c.files ?? []).map((f: any, i: number) => file(f.name, i, refused.includes(f.name) ? { error: 'unsupported', mediaType: null } : {})),
  }
}
/** What the sheet shows, in shares.json's form. */
const sheetOf = (s: State) => ({ title: s.title, text: s.text, tags: s.tags, files: s.files.map((f) => f.name) })
async function sheet(name: string): Promise<State> {
  const s = await state(input(name))
  const { refused, ...want } = CASES[name].sheet
  assert.deepEqual(sheetOf(s), want, `${name}: the sheet`)
  assert.deepEqual(s.refused.map((f) => f.name), refused ?? [], `${name}: refused`)
  assert.equal(s.kind, 'sheet', `${name}: kind`)
  return s
}

const TYPES: Record<string, Record<string, unknown>> = {
  'Quick Note': { key: 'quick-note', review: 'locked', attributes: [] },
  Odkaz: { key: 'odkaz', review: 'off', attributes: [{ key: 'url', type: 'url' }] },
}
const TASK = {
  key: 'task', review: 'off',
  attributes: [
    { key: 'status', type: 'select', options: [{ label: 'To do', color: 'gray', state: 'open' }, { label: 'Done', color: 'green', state: 'done' }] },
    { key: 'priority', type: 'select', options: [{ label: 'High', color: null }, { label: 'None', color: null }] },
    { key: 'due', type: 'date' }, { key: 'completed', type: 'date-time' }, { key: 'recurrence', type: 'recurrence' },
  ],
}
async function bytes(o: { type?: Record<string, unknown>; title: string; text: string; tags?: string[]; now?: string; body?: string }): Promise<string> {
  const m = await doc()
  return m.shareNote({ type: o.type ?? TYPES['Quick Note'], title: o.title, text: o.text, tags: o.tags ?? [], template: null, now: o.now ?? NOW, newId: () => ID, ...(o.body !== undefined ? { body: o.body } : {}) }) as string
}
const expected = (name: string, now = NOW) => CASES[name].expected.bytes.replace('{ID}', ID).replaceAll('{NOW}', now) as string

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-3

test('fr_cap_08_ac3_text_to_title_body_tags', async () => {
  const want = sheetOf(await sheet('text'))
  const raw: string = CASES.text.intent.text
  for (const [what, text] of [['CRLF', raw.replace(/\n/g, '\r\n')], ['NFD', raw.normalize('NFD')], ['CR CRLF NFD', raw.normalize('NFD').replace(/\n/g, '\r\n')]]) {
    assert.deepEqual(sheetOf(await sendText(text)), want, `${what}: the same values in LF and NFC`)
  }
  for (const marked of ['## Seznam na **sobotu**', '> Seznam na _sobotu_', '- Seznam na sobotu', '* Seznam na sobotu', '+ Seznam na sobotu', '- [ ] Seznam na sobotu', '- [x] Seznam na sobotu']) {
    const s = await sendText(`${marked}\nmléko`)
    assert.deepEqual({ title: s.title, text: s.text }, { title: 'Seznam na sobotu', text: 'mléko\n' }, `${marked}: marker and formatting are dropped`)
  }
  const linked = await sendText('- [Návod na truhlík](https://zahradnik.example/truhlik)\ndalší řádek')
  assert.equal(linked.title, 'Návod na truhlík', 'the link becomes its text in the title')
  assert.equal(linked.text, '[Návod na truhlík](https://zahradnik.example/truhlik)\n\ndalší řádek\n', 'and the line stays as the first paragraph of the text (capture.md R57)')
  // AP-SH19: digits followed by . or ) are not a marker for shared content.
  for (const line of ['12. prosince začíná trh', '12) prosince začíná trh']) {
    assert.equal((await sendText(line)).title, line, `${line}: the number stays`)
  }
  // Without the option captureParts behaves as before (Quick Capture is unchanged).
  const m = await doc()
  assert.equal(m.captureParts('12. prosince začíná trh', () => null).title, 'prosince začíná trh', 'captureParts without options')
  assert.equal(m.captureParts('12. prosince začíná trh', () => null, { numbered: false }).title, '12. prosince začíná trh', 'numbered: false')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-4

test('fr_cap_08_ac4_page_title_and_link', async () => {
  await sheet('page')
  const s = await sendText('Poznámka #štítek\nhttps://zahradnik.example/a', { subject: 'Bylinky #zahrada' })
  assert.deepEqual(sheetOf(s), { title: 'Bylinky #zahrada', text: 'Poznámka #štítek\nhttps://zahradnik.example/a', tags: [], files: [] }, 'no tag from a shared title or its text; the text byte for byte')
  const t = await state({ action: SEND, text: 'https://zahradnik.example/a', subject: '   ', title: 'Jen EXTRA_TITLE' })
  assert.equal(t.title, 'Jen EXTRA_TITLE', 'a blank EXTRA_SUBJECT counts as none (RSH1)')
  const u = await state({ action: SEND, text: 'https://zahradnik.example/a', subject: 'Předmět', title: 'Titulek' })
  assert.equal(u.title, 'Předmět', 'EXTRA_SUBJECT comes first')
  const v = await sendText('https://zahradnik.example/a', { subject: ' Dva\nřádky ' })
  assert.equal(v.title, 'Dva řádky', 'trimmed, line breaks as spaces')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-5

test('fr_cap_08_ac5_title_with_a_link_is_not_used', async () => {
  await sheet('highlight')
  await sheet('highlight-https-title')
  await sheet('page-node')
  const url = 'https://zahradnik.example/a#:~:text=x'
  for (const [subject, quote, title] of [
    ['Z www.zahradnik.example', '“Sázejte ji.”', 'Sázejte ji.'],
    ['Z HTTP://jinde.example', '„Sázejte ji.”', 'Sázejte ji.'],
    ['Text ze stránky Zahradnik.Example', '„Sázejte ji.“', 'Sázejte ji.'],
    ['Text ze stránky zahradnik.example', '„Máta roste\ndo všech stran.“', 'Máta roste'],
    ['Text ze stránky zahradnik.example', 'Máta bez uvozovek', 'Máta bez uvozovek'],
    ['Text ze stránky zahradnik.example', '- [ ] **ne** #štítek', '- [ ] **ne** #štítek'],
  ]) {
    const text = `${quote}\n${url}`
    const s = await sendText(text, { subject })
    assert.deepEqual({ title: s.title, text: s.text, tags: s.tags }, { title, text, tags: [] }, `${subject} / ${quote}`)
  }
  const lone = await sendText(url, { subject: 'Z zahradnik.example' })
  assert.equal(lone.title, 'zahradnik.example', 'a first line that is one link gives its host')
  const none = await sendText('„Sázejte ji do květináče.“')
  assert.equal(none.title, '„Sázejte ji do květináče.“', 'without a shared title the quote marks stay (D-3585)')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-6

test('fr_cap_08_ac6_long_first_line_is_cut_and_kept', async () => {
  const s = await sheet('long-line')
  assert.equal([...CASES['long-line'].intent.text].length, 118, 'setup: 118 characters')
  assert.ok([...s.title].length <= 80 && !s.title.endsWith('…'), 'cut at a space within 80, no ellipsis')
  const exact = `${'abcdefghi '.repeat(7)}abcdefghij`
  assert.equal([...exact].length, 80, 'setup: 80 code points')
  const e = await sendText(exact)
  assert.deepEqual({ title: e.title, text: e.text }, { title: exact, text: '' }, 'exactly 80 code points is the title; the text stays empty')
  const word = 'ž'.repeat(100)
  const w = await sendText(word)
  assert.deepEqual({ title: w.title, text: w.text }, { title: 'ž'.repeat(80), text: `${word}\n` }, 'a single word is cut at 80 and kept whole in the text')
  const astral = '𝔸'.repeat(100)
  const a = await sendText(astral)
  assert.equal(a.title, '𝔸'.repeat(80), 'code points, no split character')
  const at81 = `${'a'.repeat(80)} konec`
  assert.equal((await sendText(at81)).title, 'a'.repeat(80), 'a space at index 80 ends the title there')
  const long = 'Velmi dlouhý titulek stránky '.repeat(5).trim()
  const p = await sendText('https://zahradnik.example/a', { subject: long })
  assert.equal(p.title, long, 'a shared page title is never cut')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-7, AC-8

test('fr_cap_08_ac7_selection_passes_words_and_changes_nothing', async () => {
  const s = await sheet('selection')
  assert.doesNotMatch(s.title + s.text, /https?:/, 'no link')
  const t = await state({ action: PROCESS, processText: 'Sázejte ji #doma', text: 'jiný text', subject: 'Titulek' })
  assert.deepEqual(sheetOf(t), { title: 'Sázejte ji', text: '', tags: ['doma'], files: [] }, 'processText is the source; PROCESS_TEXT has no shared title')
})

test('fr_cap_08_ac8_bare_link_is_kept_in_the_text', async () => {
  await sheet('bare-link')
  const s = await sendText('http://uzivatel@zahradnik.example:8080/cesta?q=1#x')
  assert.deepEqual({ title: s.title, text: s.text }, { title: 'zahradnik.example', text: 'http://uzivatel@zahradnik.example:8080/cesta?q=1#x\n' }, 'the host without scheme, user, port, path, query and fragment')
  const more = await sendText('\nhttps://zahradnik.example/a\n\ndalší poznámka\n\n')
  assert.deepEqual({ title: more.title, text: more.text }, { title: 'zahradnik.example', text: 'https://zahradnik.example/a\n\ndalší poznámka\n' }, 'CP-SH5: the whole text is kept')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-9, AC-10

test('fr_cap_08_ac9_files_without_text', async () => {
  await sheet('pictures')
  await sheet('pdf')
  await sheet('heic')
  const one = (name: string, extra: Record<string, unknown> = {}) => state({ action: SEND, files: [file(name, 0)], ...extra })
  for (const generic of ['document.pdf', 'scan.pdf', '20261223.pdf']) assert.equal((await one(generic)).title, '', `${generic}: a generic name (R73) gives no title`)
  assert.equal((await state({ action: MULTI, files: [file('Rozpočet.pdf', 0), file('Plán.pdf', 1)] })).title, '', 'two PDFs: empty')
  assert.equal((await state({ action: MULTI, files: [file('Rozpočet.pdf', 0), file('foto.jpg', 1)] })).title, '', 'a PDF with a picture: empty')
  assert.equal((await one('Záhon.jpg')).title, '', 'one picture: empty')
  assert.equal((await one('foto.jpg', { subject: 'Ze záhonu' })).title, 'Ze záhonu', 'a shared title without a link is used (D-3583)')
  assert.equal((await one('foto.jpg', { subject: 'Z https://zahradnik.example' })).title, '', 'one with a link is not')
  assert.equal((await one('Rozpočet.pdf', { subject: 'Ze záhonu' })).title, 'Ze záhonu', 'the shared title comes before the PDF\'s name')
})

test('fr_cap_08_ac10_text_with_picture_is_one_note', async () => {
  const s = await sheet('text-and-picture')
  assert.equal(s.files.length, 1)
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-28, AC-30

test('fr_cap_08_ac28_partial_refusal', async () => {
  const s = await sheet('one-unsupported')
  assert.deepEqual(s.files.map((f) => f.index), [0, 1, 2, 3], 'the accepted files keep their share index')
  assert.deepEqual(s.refused.map((f) => [f.index, f.error]), [[4, 'unsupported']])
})

test('fr_cap_08_ac30_unsupported_content_message', async () => {
  const bad = file('zpráva.txt', 0, { error: 'unsupported', mediaType: null })
  for (const [what, inp] of [
    ['only a refused file', { action: SEND, files: [bad] }],
    ['a refused file with blank text', { action: SEND, text: '  \n ', files: [bad] }],
    ['neither text nor a file', { action: SEND }],
    ['blank text', { action: SEND, text: ' \n\n', subject: 'Titulek' }],
    ['a blank selection', { action: PROCESS, processText: '   ' }],
  ] as const) {
    const s = await state(inp as Record<string, unknown>)
    assert.deepEqual({ kind: s.kind, title: s.title, text: s.text, files: s.files.length }, { kind: 'nothing', title: '', text: '', files: 0 }, what)
  }
  const kept = await state({ action: SEND, text: 'Poznámka', files: [bad] })
  assert.deepEqual({ kind: kept.kind, refused: kept.refused.length }, { kind: 'sheet', refused: 1 }, 'with text the rest can be saved')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-15, AC-18

test('fr_cap_08_ac18_save_disabled_when_nothing_is_left', async () => {
  const m = await doc()
  for (const [t, x, n, want] of [['', '', 0, false], ['  ', ' \n\t', 0, false], ['a', '', 0, true], ['', 'a', 0, true], ['', '', 1, true]] as const) {
    assert.equal(m.shareCanSave(t, x, n), want, JSON.stringify([t, x, n]))
  }
})

test('fr_cap_08_ac15_edits_are_saved_as_shown', async () => {
  const m = await doc()
  assert.equal(m.shareBody(''), '')
  assert.equal(m.shareBody(' \n \n'), '', 'blank is empty')
  assert.equal(m.shareBody('a'), 'a\n')
  assert.equal(m.shareBody('a\n\n'), 'a\n\n', 'nothing else changes')
  assert.equal(m.shareBody('a \r\nb'.normalize('NFD')), 'a \nb\n', 'LF')
  assert.equal(m.shareBody('Č'.normalize('NFD')), 'Č\n', 'NFC')
  const head = `---\nid: ${ID}  \ntype: quick-note  \ntitle: `
  const tail = `review: unreviewed  \ncreated: ${NOW}  \nmodified: ${NOW}  \n\n---\n`
  assert.equal(await bytes({ title: '  ', text: 'první řádek\ndruhý' }), `${head}Untitled  \n${tail}první řádek\ndruhý\n`, 'an emptied title is Untitled; the first line isn\'t taken a second time (AP-SH18)')
  assert.equal(await bytes({ title: '  Zalít mátu #slovo ', text: '' }), `${head}"Zalít mátu #slovo"  \n${tail}`, 'the title is trimmed and not parsed again: no tags (AP-SH17)')
  assert.equal(await bytes({ title: 'T', text: 'a', tags: ['zahrádka', 'Zahrádka'.normalize('NFD'), 'zahrádka'.normalize('NFD'), 'doma'.normalize('NFD')] }), `${head}T  \ntags: [zahrádka, doma]  \n${tail}a\n`, 'chips as tags:, no duplicate by case or NFC')
  assert.equal(await bytes({ title: 'T', text: 'pole', body: 'převedené tělo\n' }), `${head}T  \n${tail}převedené tělo\n`, 'a given body (converted links, D-3216) is used')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-14

test('fr_cap_08_ac14_removed_tag_is_not_written', async () => {
  const s = await sheet('text')
  const kept = await bytes({ title: s.title, text: s.text, tags: [] })
  assert.doesNotMatch(kept, /^tags:/m, 'a removed chip is not written')
  assert.doesNotMatch(kept, /#zahrada/, 'and the tag is not put back into the note')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-12

test('fr_cap_08_ac12_type_default_and_change', async () => {
  const got = await bytes({ type: TASK, title: 'Koupit květináč tomorrow !high', text: '' })
  assert.equal(got, `---\nid: ${ID}  \ntype: task  \ntitle: Koupit květináč tomorrow !high  \nstatus: To do  \ncreated: ${NOW}  \nmodified: ${NOW}  \n\n---\n`, 'the title as typed, status: To do, no due or priority')
})

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-21…AC-23

async function fromCase(name: string, type: string, now = NOW) {
  const s = await state(input(name))
  return bytes({ type: TYPES[type], title: s.title, text: s.text, tags: s.tags, now })
}

test('fr_cap_08_ac21_text_note_bytes', async () => {
  assert.equal(await fromCase('text', 'Quick Note'), expected('text'), 'the bytes of shares.json')
  const ny = '2026-12-23T04:15:00-05:00'
  assert.equal(await fromCase('text', 'Quick Note', ny), expected('text', ny), 'America/New_York')
  const nfd = await state({ action: SEND, text: CASES.text.intent.text.normalize('NFD') })
  assert.equal(await bytes({ title: nfd.title, text: nfd.text, tags: nfd.tags }), expected('text'), 'NFD in, NFC bytes')
})

test('fr_cap_08_ac22_url_attribute_and_body', async () => {
  assert.equal(await fromCase('page', 'Odkaz'), expected('page'))
  assert.equal(await fromCase('highlight', 'Odkaz'), expected('highlight'), 'url: with its #:~:text= fragment unchanged')
  for (const name of ['page', 'highlight']) {
    const q = await fromCase(name, 'Quick Note')
    assert.doesNotMatch(q, /^url:/m, `${name} as Quick Note: no url key`)
    assert.equal(q.slice(q.indexOf('\n---\n') + 5), expected(name).slice(expected(name).indexOf('\n---\n') + 5), `${name}: the same body`)
  }
  assert.doesNotMatch(await fromCase('link-in-sentence', 'Odkaz'), /^url:/m, 'a link inside a sentence writes no url (AP-SH15)')
  const m = await doc()
  assert.equal(m.shareUrl('https://a.example/1\ntext\n  https://b.example/2  \nkonec'), 'https://b.example/2', 'the last line that is one URL')
  assert.equal(m.shareUrl('text https://a.example/1'), null)
  assert.equal(m.shareUrl('www.a.example'), null, 'only http and https')
  assert.equal(m.shareUrl('https://a.example/1 https://b.example/2'), null, 'two URLs on a line')
  assert.doesNotMatch(await bytes({ type: { key: 'kniha', review: 'off', attributes: [{ key: 'url', type: 'text' }] }, title: 'T', text: 'https://a.example' }), /^url:/m, 'only an attribute of type url')
})

test('fr_cap_08_ac23_selection_note_bytes', async () => {
  const got = await fromCase('selection', 'Quick Note')
  assert.equal(got, expected('selection'))
  assert.ok(got.endsWith('---\n'), 'ending ---\\n')
})
