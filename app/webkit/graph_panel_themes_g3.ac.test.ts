// Slice "G3 in the panel", L5 (WebKit + fake core): the panel's G3 parts in both themes and in the pseudo-locale
// (docs/acceptance/graph-panel-g3.md R125, R128; boards GraphPanel / GraphPanelDark A, B, B8, GraphDetails /
// GraphDetailsDark B, C, D): FR-UX-05 AC-18 (the preset row in each state with the popover open, the menu, the Save
// dialog with a message, the rename field, the delete confirm, the alert, the `View` switch with each button pressed,
// the List of Plán at depth 2, the focus ring and the hover ring at 50 % and full: axe `color-contrast` with zero
// violations after slice P's fade-in (D-1055), only theme tokens (FR-UX-05 AC-5), `· modified` in --type-orange, the
// rings --hl and --focus, `Delete` --danger, the pressed switch button --bg on --hover) and NFR-OTH-02 AC-15 (L5: every
// visible text, accessible name and description of the panel's switch, preset row and layers, tree, node descriptions
// and footer in each mode inside ⟦ ⟧ except user content). Written from the ACs and the contracts only (D-61); every
// lookup goes through `must`/`seen` and node:assert (TS-I1). Slice GR-1 removes the `View` switch, the List and the
// kinds (D-2831, D-2832, graph.md R246): those steps go (docs/contracts/v1-graph.md §19.11).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { axeContrast, colourLeaks } from './read-helpers';
import { pseudoLocale } from './helpers';
import {
  P, click, must, presetsText, runCommand, sleep, tokenColour,
} from './graph-helpers';
import {
  GP, VIEWPORT, closePopover, graphPanel, openPanel, openPopover, pCanvas, pFocusNode, pFocused, pHoverRing, pPointAt, pTypeBox, popover,
} from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

// Slice GR-1: the view state holds no `hiddenKinds` (D-2831, D-2845, graph.md R246).
const BEZ = { hiddenTypes: ['tag', 'kniha'], preset: 'Bez štítků' };

async function check(page: Page, theme: 'light' | 'dark', what: string) {
  // D-1055: after slice P's fade-in and any other transition, except the hover ring's own fill (it runs over the delay).
  await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running' || !!((x.effect as KeyframeEffect | null)?.target as Element | null)?.closest?.('[data-hover-ring]')), undefined, { timeout: 3000 });
  assert.deepEqual(await axeContrast(page), [], `${theme}, ${what}: axe color-contrast`);
  assert.deepEqual(await colourLeaks(page, theme), [], `${theme}, ${what}: only theme tokens (FR-UX-05 AC-5)`);
}

// Slice GP (FR-UX-05 AC-18 changed; D-2913; AC-Test-Change approved by the owner): the preset row's parts go; the
// `Filters` popover, the focus ring and the hover ring stay. A leftover `.tegg/graph.yml` changes nothing.
for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac18_panel_presets_list_and_rings_in_both_themes_${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openPanel(page, P.plan, { theme, presets: presetsText('valid'), panel: { ...BEZ } });
    await openPopover(page);
    await must(pTypeBox(page, 'Pages'), 'the `Filters` popover');
    assert.equal(await popover(page).getByRole('button', { name: /^Preset: / }).count(), 0, 'no preset row (GP)');
    await check(page, theme, 'the `Filters` popover');
    await closePopover(page);
    await must(pCanvas(page), 'the canvas');
    await pFocusNode(page, P.plan);
    await page.keyboard.press('ArrowRight');
    assert.ok((await pFocused(page)).key, 'a panel node has the keyboard focus');
    await check(page, theme, 'the focus ring');
  });

  test(`fr_ux_05_ac18_panel_presets_list_and_rings_in_both_themes_${theme}_list_unreadable_and_hover`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openPanel(page, P.plan, { theme, presets: presetsText('invalid-yaml'), previewMode: 'hover', hoverDelay: 800, realTime: true, panel: { depth: 2 } });
    await openPopover(page);
    assert.equal(await popover(page).getByRole('button', { name: /^Preset: / }).count(), 0, 'no preset row and no unreadable state (GP)');
    await closePopover(page);
    await must(page.locator('[data-graph-state="settled"]'), 'the final picture, so the node stays under the pointer', 8000);
    await pPointAt(page, P.rozpocet);
    const ring = await must(pHoverRing(page), 'the panel\'s hover ring', 1000);
    await sleep(400);
    assert.equal(await ring.evaluate((e) => getComputedStyle(e.matches('circle, rect, path') ? e : (e.querySelector('circle, rect, path') ?? e)).stroke), await tokenColour(page, 'hl'), 'the ring in --hl');
    await check(page, theme, 'the hover ring at 50 %');
    await sleep(500);
    await check(page, theme, 'the hover ring full');
    await page.mouse.move(5, 5);
  });
}

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-15 (L5)

async function leaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const user = (e: Element | null) => !!e?.closest('[data-user-content]');
    const out: string[] = [];
    const roots = [...document.querySelectorAll('[role="tabpanel"], [role="menu"], [role="dialog"], [role="alertdialog"], [role="tree"]')];
    if (roots.length === 0) return ['no tab panel'];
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
// D-1161: each mode's own footer, `graph.panel.footerHover` / `graph.panel.footerOff` in the pseudo-locale.
const FOOTER = { 'Hover to preview': /^⟦\d+ objects? · hover to preview⟧$/, Off: /^⟦\d+ objects? · click to open⟧$/ } as const;
const footer = (page: Page, mode: keyof typeof FOOTER) => graphPanel(page).getByText(FOOTER[mode]);

test('nfr_oth_02_ac15_panel_g3_strings_in_the_catalog', async ({ page }) => {
  await openPanel(page, P.plan, { prelude: pseudoLocale, presets: presetsText('valid'), panel: { ...BEZ, hiddenTypes: ['kniha'] } });
  // Slice GR-1 removes the `View` switch and the List (D-2832, graph.md R246; NFR-OTH-02 AC-15's switch and tree parts go).
  await must(pCanvas(page), 'the canvas');
  assert.deepEqual(await leaks(page), [], 'the Graph tab: the node descriptions, the canvas help and the footer');
  // Slice GP (NFR-OTH-02 AC-15 changed; D-2911, D-2913; AC-Test-Change approved by the owner): `Filters` and its popover,
  // no preset row or its layers.
  await click(GP(page).getByRole('button', { name: ps('Filters') }), '`Filters`');
  await must(page.getByRole('dialog', { name: ps('Filters') }), 'the popover');
  assert.equal(await page.getByRole('button', { name: /^⟦?Preset: / }).count(), 0, 'no preset row');
  assert.deepEqual(await leaks(page), [], 'the `Filters` popover');
  await page.keyboard.press('Escape');
  for (const mode of ['Hover to preview', 'Off'] as const) {
    await runCommand(page, `Object preview: ${mode}`);
    await sleep(400);
    await must(footer(page, mode), `the footer of ${mode} (D-1161)`);
    assert.deepEqual(await leaks(page), [], `the footer in ${mode}`);
  }
});
