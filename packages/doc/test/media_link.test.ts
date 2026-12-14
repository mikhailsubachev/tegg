// Slice SM-2 (FR-FMT-14 AC-17): the links `tegg_format::standard::media_link` writes for a capture's files are the ones
// `standardLink` writes; both follow tests/fixtures/format/standard/media-links.json.
import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { standardLink } from '../src/index.js'

test('fr_fmt_14_ac17_media_link_twin', () => {
  const cases = JSON.parse(readFileSync(new URL('../../../tests/fixtures/format/standard/media-links.json', import.meta.url), 'utf8')) as { source: string; file: string; title: string; want: string }[]
  for (const c of cases) assert.equal(standardLink(c.source, { path: c.file, title: c.title, kind: 'file' }, { embed: true }), c.want)
})
