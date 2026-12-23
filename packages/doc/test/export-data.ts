// Slice EX-1, L1: the fixture vault tests/fixtures/vaults/export/ as `ExportDoc` values (docs/contracts/v1-export.md §1),
// written by hand from the notes' text, and the expected files next to it. Used by export*.ac.test.ts. The types are the
// contract's: nothing is imported from the code under test (TS-I1). No AC assertions here except `writers`, which turns a
// missing function into an assertion failure.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type ExportTarget = { kind: 'note' } | { kind: 'file'; path: string } | { kind: 'missing' }
export type ExportProperty = { name: string; value: string }
export type ExportBody = {
  path: string; title: string; text: string; from: number; to: number; broken: boolean
  links: Record<string, ExportTarget>; linkTitles: Record<string, string>; embeds: ExportEmbed[]; queries: ExportQuery[]
}
export type ExportEmbed = { value: string; line: number; show: 'full' | 'part' | 'card' | 'title'; title: string; properties: ExportProperty[]; body: ExportBody | null }
export type ExportRow = { path: string; cells: string[] }
export type ExportQuery = {
  title: string; display: 'table' | 'list'; columns: string[]; groups: { name: string | null; rows: ExportRow[] }[]; more: string | null; message: string | null
}
export type ExportDoc = ExportBody & { properties: ExportProperty[]; file: { name: string; target: ExportTarget } | null }
export type ExportOut = { text: string; files: { path: string; name: string }[]; missing: string[] }
export type Writers = {
  exportMarkdown(doc: ExportDoc, opts: { properties: boolean }): ExportOut
  exportText(doc: ExportDoc, opts: { properties: boolean; strings: ExportStrings }): ExportOut
}
export type ExportStrings = { image: string; pdf: string; callout: Record<string, string> }
/** §1: the catalog's English texts; a callout's label by its type (Obsidian's 13 types). */
export const STRINGS: ExportStrings = {
  image: '[Image: {name}]', pdf: '[PDF: {name}]',
  callout: Object.fromEntries(['Note', 'Abstract', 'Info', 'Todo', 'Tip', 'Success', 'Question', 'Warning', 'Failure', 'Danger', 'Bug', 'Example', 'Quote'].map((l) => [l.toLowerCase(), l])),
}

const VAULTS = fileURLToPath(new URL('../../../tests/fixtures/vaults/', import.meta.url))
export const vaultFile = (rel: string): string => readFileSync(join(VAULTS, 'export', rel), 'utf8')
export const expectedFile = (name: string): string => readFileSync(join(VAULTS, 'export-expected', name), 'utf8')

/** The two writers of `@tegg/doc`; a missing one fails an assertion. */
export async function writers(): Promise<Writers> {
  const m = (await import('../src/index.js')) as unknown as Record<string, unknown>
  for (const k of ['exportMarkdown', 'exportText']) assert.equal(typeof m[k], 'function', `@tegg/doc exports ${k} (v1-export §1)`)
  return m as unknown as Writers
}

const note: ExportTarget = { kind: 'note' }
const missing: ExportTarget = { kind: 'missing' }
const file = (path: string): ExportTarget => ({ kind: 'file', path })

/** The offset of the body: after the line that closes the header, 0 without one. */
export function bodyAt(text: string): number {
  const m = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text)
  return m ? m[0].length : 0
}
export function docOf(path: string, title: string, text: string, o: Partial<ExportDoc> = {}): ExportDoc {
  return { path, title, text, from: bodyAt(text), to: text.length, broken: false, links: {}, linkTitles: {}, embeds: [], queries: [], properties: [], file: null, ...o }
}
const page = (title: string, o: Partial<ExportDoc> = {}) => docOf(`Pages/${title}.md`, title, vaultFile(`Pages/${title}.md`), o)
/** The part of a note from the end of `after` to the start of `until` (the end of the file without it). */
function part(title: string, after: string, until: string | null, o: Partial<ExportDoc>): ExportDoc {
  const d = page(title, o)
  const from = d.text.indexOf(after) + after.length
  const to = until === null ? d.text.length : d.text.indexOf(until, from)
  assert.ok(from >= after.length && to >= from, `setup: ${title} holds ${JSON.stringify(after)} and ${JSON.stringify(until)}`)
  return { ...d, from, to }
}

export const planZahrady = () => page('Plán zahrady', {
  links: {
    'Nákup sazenic': note, './Nákup sazenic.md': note, '2026-12-24': note,
    'Záhon.png': file('_attachments/Záhon.png'), '../_attachments/Řeka č. 2 (1)#.png': file('_attachments/Řeka č. 2 (1)#.png'), 'Rozpočet.pdf': file('_attachments/Rozpočet.pdf'),
  },
  linkTitles: { 'Nákup sazenic': 'Nákup sazenic', './Nákup sazenic.md': 'Nákup sazenic', '2026-12-24': '2026-12-24' },
})
export const jenText = () => page('Jen text')
export const dveSchemata = () => page('Dvě schémata', { links: { '_attachments/a.png': file('_attachments/a.png'), '_attachments/2026/a.png': file('_attachments/2026/a.png') } })
export const chybiObrazek = () => page('Chybí obrázek', { links: { 'Ztracený obrázek.png': missing } })
export const sirokaMapa = () => page('Široká mapa')
export const rozbita = () => { const t = vaultFile('Pages/Rozbitá hlavička.md'); return docOf('Pages/Rozbitá hlavička.md', 'Rozbitá hlavička', t, { broken: true, from: 0 }) }

const lineOf = (text: string, s: string) => text.slice(0, text.indexOf(s)).split('\n').length
function embed(host: string, value: string, show: ExportEmbed['show'], title: string, o: Partial<ExportEmbed> = {}): ExportEmbed {
  const text = vaultFile(host)
  assert.ok(text.includes(`![[${value}]]`), `setup: ${host} embeds ${value}`)
  return { value, line: lineOf(text, `![[${value}]]`), show, title, properties: [], body: null, ...o }
}
export function vlozeni(): ExportDoc {
  const H = 'Pages/Vložení.md'
  const postup = { links: { 'Jen text': note, 'Konev.png': file('_attachments/Konev.png') }, linkTitles: { 'Jen text': 'Jen text' } }
  const [h1, h2, h3] = [1, 2, 3].map((n) => `Pages/Hloubka ${n}.md`)
  const to = (t: string) => ({ links: { [t]: note }, linkTitles: { [t]: t } })
  const three = page('Hloubka 3', { ...to('Hloubka 4'), embeds: [embed(h3, 'Hloubka 4', 'title', 'Hloubka 4')] })
  const second = page('Hloubka 2', { ...to('Hloubka 3'), embeds: [embed(h2, 'Hloubka 3', 'full', 'Hloubka 3', { body: three })] })
  const first = page('Hloubka 1', { ...to('Hloubka 2'), embeds: [embed(h1, 'Hloubka 2', 'full', 'Hloubka 2', { body: second })] })
  const T = ['Postup zalévání', 'Jana Zahradníková', 'Nákup sazenic', 'Kruh', 'Hloubka 1']
  return page('Vložení', {
    links: { ...Object.fromEntries(T.map((t) => [t, note])), 'Neexistující poznámka': missing, 'Stará zahrada': missing },
    linkTitles: Object.fromEntries(T.map((t) => [t, t])),
    embeds: [
      embed(H, 'Postup zalévání', 'full', 'Postup zalévání', { body: page('Postup zalévání', postup) }),
      embed(H, 'Postup zalévání#Večer', 'part', 'Postup zalévání', { body: part('Postup zalévání', '## Večer\n', null, postup) }),
      embed(H, 'Postup zalévání#^ranni', 'part', 'Postup zalévání', { body: part('Postup zalévání', '## Ráno\n\n', '\n\n## Večer', postup) }),
      embed(H, 'Jana Zahradníková', 'card', 'Jana Zahradníková', { properties: [{ name: 'Firma', value: 'Zahrady Kopretina' }, { name: 'Město', value: 'Říčany' }] }),
      embed(H, 'Nákup sazenic|link', 'title', 'Nákup sazenic'),
      embed(H, 'Kruh', 'full', 'Kruh', { body: page('Kruh', { ...to('Vložení'), embeds: [embed('Pages/Kruh.md', 'Vložení', 'title', 'Vložení')] }) }),
      embed(H, 'Hloubka 1', 'full', 'Hloubka 1', { body: first }),
      embed(H, 'Neexistující poznámka', 'title', 'Neexistující poznámka'),
      embed(H, 'Stará zahrada', 'title', 'Stará zahrada'),
    ],
  })
}

const ZAHONY: [string, string][] = [['Jižní záhon', '12'], ['Pod ořechem', '6'], ['Severní záhon', '8'], ['U plotu', '20'], ['Za domem', '15']]
const zahon = (i: number, table = false): ExportRow => ({ path: `Záhony/${ZAHONY[i][0]}.md`, cells: table ? [...ZAHONY[i]] : [ZAHONY[i][0]] })
const all = () => [{ name: null, rows: [0, 1, 2, 3, 4].map((i) => zahon(i)) }]
const grouped = (table = false) => ([['Slunce', [0, 3]], ['Polostín', [1]], ['Stín', [2]], ['No Světlo', [4]]] as [string, number[]][]).map(([name, ix]) => ({ name, rows: ix.map((i) => zahon(i, table)) }))
const plant = (i: number): ExportRow => {
  const title = `Rostlina ${String(i + 1).padStart(2, '0')}`
  return { path: `Rostliny/${title}.md`, cells: [title, ['Slunce', 'Polostín', 'Stín'][i % 3], String(10 + i)] }
}
const query = (title: string, o: Partial<ExportQuery> = {}): ExportQuery => ({ title, display: 'list', columns: [], groups: [], more: null, message: null, ...o })
/** The snapshots of the nine blocks of `Dotazy`, in the note's order. */
export const QUERIES = (): ExportQuery[] => [
  query('Záhony podle názvu', { groups: all() }),
  query('Všechny rostliny', { display: 'table', columns: ['Title', 'Světlo', 'Výška'], groups: [{ name: null, rows: Array.from({ length: 50 }, (_, i) => plant(i)) }], more: '25 more not shown' }),
  query('Záhony podle světla', { groups: grouped() }),
  query('Tabulka podle světla', { display: 'table', columns: ['Title', 'Plocha'], groups: grouped(true) }),
  query('Zeď záhonů', { groups: all() }),
  query('Zeď podle světla', { groups: grouped() }),
  query('Graf záhonů', { groups: all() }),
  query('Obří záhony', { message: 'No objects match.' }),
  query('Neexistující dotaz', { message: 'The query “Neexistující dotaz” doesn\'t exist.' }),
]
export const dotazy = () => page('Dotazy', { queries: QUERIES() })
