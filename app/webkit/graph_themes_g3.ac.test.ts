// Slice G3, L5 (WebKit + fake core): G3's parts in both themes and in the pseudo-locale (docs/acceptance/graph.md part
// two; boards GraphDetails / GraphDetailsDark B, C, D): FR-UX-05 AC-17 (the preset control in each state, the open
// menu, the Save dialog with a message, the rename field, the delete confirm, the alert, the focus ring, the hover
// ring (the List view went with GR-1, D-2830), light and dark: axe `color-contrast` with zero violations, only theme tokens (FR-UX-05 AC-5),
// `· modified` in --type-orange, the hover ring --hl, the focus ring --focus, `Delete` --danger) and NFR-OTH-02 AC-14
// (every visible text and accessible name or description of R119, R121, R123 inside ⟦ ⟧ except user content; R122's
// List went with GR-1).
// Written from the ACs and the contracts only (D-61); every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { axeContrast, colourLeaks } from './read-helpers';
import { pseudoLocale } from './helpers';
import {
  P, focused, hoverRing, must, nodeOf, openGraph, pointAt, presetsText, presetsVault, sleep, tokenColour, typeBox, uiG3,
} from './graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

// GR-1 (D-2830, D-2855): the view state holds no kinds.
const BEZ = { hiddenTypes: ['tag', 'kniha'], preset: 'Bez štítků' };

async function check(page: Page, theme: 'light' | 'dark', what: string) {
  assert.deepEqual(await axeContrast(page), [], `${theme}, ${what}: axe color-contrast`);
  assert.deepEqual(await colourLeaks(page, theme), [], `${theme}, ${what}: only theme tokens (FR-UX-05 AC-5)`);
}

// Slice GP (FR-UX-05 AC-17 changed; D-2913; AC-Test-Change approved by the owner): the preset parts go; the focus ring
// and the hover ring stay. A leftover `.tegg/graph.yml` (`valid`, `invalid-yaml`) changes nothing.
for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac17_presets_list_and_rings_in_both_themes_${theme}`, async ({ page }) => {
    await openGraph(page, P.plan, { theme, vault: presetsVault(presetsText('valid')), uiState: uiG3({ theme, full: BEZ }) });
    assert.equal(await page.getByRole('button', { name: /^Preset: / }).count(), 0, 'no preset control (GP)');
    await check(page, theme, 'the graph');
    await nodeOf(page, P.plan).first().evaluate((e) => ((e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as SVGElement | null)?.focus());
    await page.keyboard.press('ArrowRight');
    assert.ok((await focused(page)).key, 'a node has the keyboard focus');
    await check(page, theme, 'the focus ring');
  });

  test(`fr_ux_05_ac17_presets_list_and_rings_in_both_themes_${theme}_unreadable_and_hover`, async ({ page }) => {
    await openGraph(page, P.plan, { theme, vault: presetsVault(presetsText('invalid-yaml')), previewMode: 'hover', hoverDelay: 800, realTime: true });
    assert.equal(await page.getByRole('button', { name: /^Preset: / }).count(), 0, 'no preset control and no unreadable state (GP)');
    await pointAt(page, P.rozpocet);
    const ring = await must(hoverRing(page), 'the hover ring', 1000);
    await sleep(400);
    assert.equal(await ring.evaluate((e) => getComputedStyle(e.matches('circle, rect, path') ? e : (e.querySelector('circle, rect, path') ?? e)).stroke), await tokenColour(page, 'hl'), 'the ring in --hl');
    await check(page, theme, 'the hover ring at 50 %');
    await sleep(500);
    await check(page, theme, 'the hover ring full');
  });
}

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-14 (L5)

async function leaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const user = (e: Element | null) => !!e?.closest('[data-user-content]');
    const out: string[] = [];
    const roots = [...document.querySelectorAll('main, [role="menu"], [role="dialog"], [role="alertdialog"], [role="tree"]')];
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = (n.textContent ?? '').trim();
        if (!t || user(n.parentElement) || /^[\d\s.,·:#%×↩]+$/.test(t)) continue;
        if (!/^⟦[\s\S]*⟧$/.test(t)) out.push(t);
      }
      for (const e of root.querySelectorAll('[aria-label], [aria-description]')) {
        for (const a of ['aria-label', 'aria-description']) {
          const l = e.getAttribute(a) ?? '';
          if (l && !user(e) && !l.includes('⟦')) out.push(`${a}: ${l}`);
        }
      }
    }
    return [...new Set(out)];
  });
}

const ps = (t: string) => new RegExp(`^⟦?${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}⟧?$`);

// Slice GP (NFR-OTH-02 AC-14 changed; D-2913; AC-Test-Change approved by the owner): no preset menu or Save dialog.
test('nfr_oth_02_ac14_g3_strings_in_the_catalog', async ({ page }) => {
  await openGraph(page, P.plan, { prelude: pseudoLocale, vault: presetsVault(presetsText('valid')), uiState: uiG3({ full: { ...BEZ, hiddenTypes: ['kniha'] } }) });
  // D-2938 BP-23: under the pseudo-locale the group is `⟦Types⟧`; find it by a pseudo-locale-tolerant name.
  assert.deepEqual(await leaks(page), [], 'the graph with its filters closed');
  await (await must(page.getByRole('button', { name: ps('Filters') }), '`Filters`')).click();
  await must(page.getByRole('group', { name: ps('Types') }).getByRole('checkbox', { name: /^Pages\b/ }), 'the filters');
  assert.deepEqual(await leaks(page), [], 'the graph: every text, name and description in ⟦ ⟧ except user content');
  assert.equal(await page.getByRole('button', { name: ps('Preset: Default') }).count() + await page.getByRole('button', { name: /^⟦?Preset: / }).count(), 0, 'no preset control (GP)');
});
