// Owner report on 0.21.0 (FR-QRY-05 AC-75, D-3461, D-3487): a linked group's title was cut to `CDU file previ…` on a
// Wall in rows although the header strip had room, and in a List or Table it lost 4 px and was 13 px instead of D-3461's
// 18 px. A title is cut only when the strip is too narrow for it.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadFixtureVault } from '../ui/test/fake-core';
import { click, displayButton, eventually, lanesChoice, main, openGroup, queryRoute } from './views-display-helpers';
import { startQueries } from './queries-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const NOW = '2026-12-21T10:00:00+01:00';
const LONG = 'Cesta po Česku s náhledy souborů a plánem';

async function start(page: Page): Promise<void> {
  const v = { ...loadFixtureVault('tests/fixtures/vaults/linked-grouping', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Propojení' };
  delete v.files['README.md'];
  const p3 = 'Projekty/Cesta.md'.normalize('NFC');
  v.files[p3] = v.files[p3].replace('title: Cesta\n', `title: ${LONG}\n`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await startQueries(page, {
    now: NOW, route: queryRoute('Podle projektu'), vault: v, vaultPath: '/fake/Propojení',
    uiState: { version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 } } as any,
  });
}

/** The linked title's text, its visible width and its full width. */
async function title(page: Page): Promise<{ text: string; client: number; scroll: number; size: number } | null> {
  return main(page).first().evaluate((root, want) => {
    const s = [...root.querySelectorAll('a.group-link span[data-user-content]')].find((e) => (e.textContent ?? '').normalize('NFC') === want) as HTMLElement | undefined;
    return s ? { text: s.textContent ?? '', client: s.clientWidth, scroll: s.scrollWidth, size: parseFloat(getComputedStyle(s).fontSize) } : null;
  }, LONG.normalize('NFC'));
}

for (const d of ['wall', 'list', 'table'] as const) {
  test(`bug_v0210_fr_qry_05_ac75_a_linked_title_is_shown_whole_when_it_fits_${d}`, async ({ page }) => {
    await start(page);
    if (d !== 'wall') await displayButton(main(page), d).click();
    else { await openGroup(page, main(page)); await click(lanesChoice(page, 'rows'), 'Lanes: rows'); }
    const t = await eventually(() => title(page), (x) => !!x && x.client > 0, 8000);
    assert.ok(t, `${d}: the linked title is shown`);
    assert.equal(t!.size, 18, `${d}: the linked title is 18 px, as every group title (D-3461)`);
    assert.ok(t!.scroll <= t!.client + 1, `${d}: "${LONG}" is not cut (visible ${t!.client} px of ${t!.scroll} px)`);
  });
}
