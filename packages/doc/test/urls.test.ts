// RL1 (docs/acceptance/property-links.md): which URLs in a text are links, and where each ends.
import { expect, test } from 'vitest'
import { localFilePath, urlKind, urlParts } from '../src/index.js'

const urls = (s: string) => urlParts(s).flatMap((p) => ('url' in p ? [p.url] : []))

test('a URL ends before the punctuation of its sentence', () => {
  expect(urls('viz https://example.com/a, strana 2')).toEqual(['https://example.com/a'])
  expect(urls('(https://example.com/a) [https://example.com/b].')).toEqual(['https://example.com/a', 'https://example.com/b'])
  expect(urls('https://example.com/A_(b)?')).toEqual(['https://example.com/A_(b)'])
  expect(urls('<https://example.com/a> "http://x.cz/b"')).toEqual(['https://example.com/a', 'http://x.cz/b'])
  expect(urls('Viz file:///Users/test/Jaro%202027/, dál')).toEqual(['file:///Users/test/Jaro%202027/'])
})

test('a very long run of brackets is quick', () => {
  const t = Date.now()
  expect(urls(`file:///a${')'.repeat(200_000)}`)).toEqual(['file:///a'])
  expect(Date.now() - t).toBeLessThan(500)
})

test('joining the parts gives the text back', () => {
  for (const s of ['', 'nic', 'a https://x.cz/b. c file:///d, file://server/e', 'https://x.cz']) {
    expect(urlParts(s).map((p) => ('url' in p ? p.url : p.text)).join('')).toBe(s)
  }
})

test('other schemes, hosts and bytes are text', () => {
  for (const s of ['javascript:alert(1)', 'file://server/share', 'file:/x', 'file:///%FF', 'file:///a%00', 'https://', 'xhttps://a.cz', 'ftp://a.cz/b']) expect(urls(s), s).toEqual([])
  expect(urlKind('https://a.cz b')).toBe(null)
})

test('the path of a local file URL', () => {
  expect(localFilePath('FILE://localhost/Users/test/U%CC%81c%CC%8Cty/?a#b')).toBe('/Users/test/Účty/')
  expect(localFilePath('file://localhost.example.com/a')).toBe(null)
})
