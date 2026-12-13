// Helpers of the SM-1 browser tests (docs/acceptance/standard-markdown.md, FR-FMT-14; contract
// docs/contracts/standard-markdown.md). Fixture: tests/fixtures/vaults/standard-markdown-ui/ (its README.md).
// Written from the ACs and the contract only (D-61); every missing element fails an assertion (TS-I1).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FakeVault } from '../ui/test/fake-core';
import { eventually, must } from './helpers';
import { loadVault } from './phone-helpers';

export const SM = {
  dny: 'Pages/Odkazy na dny.md', obrazky: 'Pages/Obrázky.md', rozpocty: 'Pages/Rozpočty.md', popisky: 'Pages/Popisky.md', citace: 'Pages/Obyčejné citace.md',
  mapy: 'Pages/Mapy.md', nejsou: 'Pages/Nejsou mapy.md', upravy: 'Pages/Úpravy.md', hostitel: 'Pages/Hostitel.md', docs: 'Pages/Výlet z Dokumentů.md',
} as const;
export const NOW = '2026-10-22T10:00:00+02:00';
/** SM1's 13 words. */
export const WORDS = ['Note', 'Abstract', 'Info', 'Todo', 'Tip', 'Success', 'Question', 'Warning', 'Failure', 'Danger', 'Bug', 'Example', 'Quote'];

export const smVault = (edit?: (files: Record<string, string>) => void): FakeVault => loadVault('Standardní', ['standard-markdown-ui', 'new-empty/.tegg'], edit);
export const original = (path: string) => smVault().files[path.normalize('NFC')];
/** A captured Google Docs fixture (tests/fixtures/format/google-docs/), byte-exact. */
export const captured = (name: string, kind: 'before' | 'docs') => readFileSync(resolve(import.meta.dirname, `../../tests/fixtures/format/google-docs/${name}.${kind}.md`), 'utf8');

/** `Výlet z Dokumentů.md` without Docs' additions, by hand from the contract's rules H1…H5 and B1…B5 (§1). What
 *  Docs wrote and the rules don't name stays: the empty line before the closing `---`, the spaces at the end of
 *  header lines, label lines and body list items, and the missing last line break. */
export const CLEAN = `---
id: 01JBSM10000000000000000S14  
type: page  
title: Výlet z Dokumentů  
created: 2026-10-20T09:00:00+02:00  
modified: 2026-10-20T09:00:00+02:00  
můj_klíč: a_b  
zdroj: "[[Telč]]"  
tags:
- památky
- výlet

---

Obyčejná věta.

Odkaz [[Telč]] a štítek #cesta_dolů, ==důležitý den== konec.

https://example.com/a_b je tady.

> **Note: Dvě části**  
> První část.
>
> Druhá část.

**Mindmap: spider**

- Telč  
  - Náměstí  
  - Zámek

Poslední řádek.`;

const flat = (s: string) => s.replace(/\s+/g, ' ').trim().normalize('NFC');

/** Checks the pictures of `Obrázky.md` inside `scope` (AC-5): names, loaded files, widths, the inline one, the web one. */
export async function checkImages(scope: Locator, where: string) {
  const sizes: [string, number, number][] = [['Věž celá', 64, 48], ['Věž úzká', 32, 24], ['Věž po Dokumentech', 32, 24], ['Věž v řádku', 32, 24]];
  for (const [name, w, h] of sizes) {
    const img = await must(scope.getByRole('img', { name, exact: true }), `${where}: the picture "${name}" (its name is the text without the width)`);
    const s = await eventually(() => img.evaluate((e) => {
      const i = e as HTMLImageElement, r = i.getBoundingClientRect();
      return { natural: i.naturalWidth, src: decodeURIComponent(i.currentSrc || i.src || ''), w: Math.round(r.width), h: Math.round(r.height) };
    }), (x) => x.natural > 0 && x.w === w, 2000);
    assert.deepEqual([s.natural, s.w, s.h], [64, w, h], `${where}: "${name}" is loaded (64 px wide file) and shown ${w} × ${h}`);
    assert.ok(s.src.normalize('NFC').endsWith('_attachments/Věž z náměstí.png'), `${where}: "${name}" shows the vault's file: ${s.src}`);
  }
  // Inside a line: left text, picture, right text, all on one line.
  const row = await scope.getByRole('img', { name: 'Věž v řádku', exact: true }).first().evaluate((img) => {
    const block = img.closest('p');
    if (!block) return null;
    const rectOf = (word: string) => {
      const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
        const i = t.data.indexOf(word);
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(t, i); r.setEnd(t, i + word.length);
        return r.getBoundingClientRect();
      }
      return null;
    };
    const a = rectOf('Vlevo'), b = rectOf('vpravo'), m = img.getBoundingClientRect();
    if (!a || !b) return null;
    return { order: a.right <= m.left + 1 && m.right <= b.left + 1, line: a.bottom > m.top && a.top < m.bottom && Math.abs(a.top - b.top) <= 1 };
  });
  assert.deepEqual(row, { order: true, line: true }, `${where}: the picture stands inside its line, between "Vlevo" and "vpravo"`);
  // RT-51: "shows no picture" = no `img` with a web source, and the description is shown as text.
  const web = await scope.evaluate((root) => [...root.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '').filter((s) => s.includes('example.com')));
  assert.deepEqual(web, [], `${where}: the web image isn't loaded`);
  assert.equal(await scope.getByRole('img', { name: 'Věž z webu', exact: true }).count(), 0, `${where}: no picture for the web address`);
  assert.ok(flat(await scope.innerText()).includes('Věž z webu'), `${where}: the web image stays its description`);
}

export type Look = { css: string[]; geo: number[][] };
/** RT-52: how an element looks: for it and every shown element in it the own text, role, name, colours, borders and
 *  font, and its place and size relative to the element. One `Look` per outermost match, in document order. */
export async function looks(loc: Locator): Promise<Look[]> {
  return loc.evaluateAll((els) => els.filter((e) => !els.some((o) => o !== e && o.contains(e))).map((root) => {
    const r0 = root.getBoundingClientRect();
    const css: string[] = [], geo: number[][] = [];
    for (const e of [root, ...root.querySelectorAll('*')]) {
      if (e.getClientRects().length === 0) continue;
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').replace(/\s+/g, ' ').trim();
      css.push([e.tagName, own, e.getAttribute('role'), s.color, s.backgroundColor, s.borderTop, s.borderLeft, s.borderRadius, s.fontSize, s.fontWeight, s.fontStyle, s.textDecorationLine, s.opacity].join(' | '));
      geo.push([r.left - r0.left, r.top - r0.top, r.width, r.height]);
    }
    return { css, geo };
  }));
}
/** The first difference between two looks (± 1 px), or null. */
export function lookDiff(a: Look, b: Look): string | null {
  for (let i = 0; i < Math.max(a.css.length, b.css.length); i++) {
    if (a.css[i] !== b.css[i]) return `element ${i}: "${a.css[i]}" vs "${b.css[i]}"`;
    if (a.geo[i].some((v, k) => Math.abs(v - b.geo[i][k]) > 1)) return `element ${i} (${a.css[i]}): box ${a.geo[i].join(', ')} vs ${b.geo[i].join(', ')}`;
  }
  return null;
}

/** Checks that `scope` shows the Docs-saved note without Docs' additions (AC-10). */
export async function checkDocsNote(page: Page, scope: Locator, where: string) {
  const callouts = scope.locator('[data-callout]:not([data-mindmap])');
  const n = await eventually(() => callouts.count(), (c) => c === 1, 4000);
  assert.equal(n, 1, `${where}: the two quotes are one callout`);
  assert.equal(await callouts.first().getAttribute('data-callout'), 'note', `${where}: of type note`);
  const c = flat(await callouts.first().innerText());
  assert.ok(c.includes('Dvě části') && c.includes('První část.') && c.includes('Druhá část.'), `${where}: the callout holds its title and both parts: "${c}"`);
  const fig = await must(scope.getByRole('figure', { name: 'Mindmap', exact: true }), `${where}: the mindmap`);
  const nodes = await fig.getByRole('treeitem').evaluateAll((l) => l.map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().normalize('NFC')));
  assert.deepEqual(nodes, ['Telč', 'Náměstí', 'Zámek'], `${where}: the map's nodes`);
  assert.equal(await fig.getAttribute('data-layout'), 'spider', `${where}: the map's layout`);
  const text = flat(await scope.innerText());
  assert.ok(!text.includes('\\'), `${where}: no backslash of Docs is shown: "${text.slice(0, 300)}"`);
  assert.ok(text.includes('#cesta_dolů'), `${where}: the tag #cesta_dolů`);
  assert.ok(text.includes('https://example.com/a_b je tady.'), `${where}: the bare address`);
  await must(scope.locator('[data-link-kind="note"]').filter({ hasText: /^\s*Telč\s*$/ }), `${where}: [[Telč]] is a link to the note`);
  await must(scope.locator('mark').filter({ hasText: /^důležitý den$/ }), `${where}: ==důležitý den== is highlighted`);
}
