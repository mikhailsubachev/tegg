// Owner report on 0.21.1 (FR-QRY-05 AC-76, AC-77, AC-78; R279, D-3461): in a Table the group header is cut (its cell is
// as wide as its own text, not the table), and in a List and a Wall in rows the count chip sits at the right edge
// instead of right after the title.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadFixtureVault } from '../ui/test/fake-core';
import { click, displayButton, eventually, lanesChoice, main, openGroup, queryRoute } from './views-display-helpers';
import { startQueries } from './queries-helpers';

test.use({ timezoneId: 'Europe/Prague' });

async function start(page: Page): Promise<void> {
  const v = { ...loadFixtureVault('tests/fixtures/vaults/linked-grouping', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Propojení' };
  delete v.files['README.md'];
  await page.setViewportSize({ width: 1440, height: 900 });
  await startQueries(page, {
    now: '2026-12-21T10:00:00+01:00', route: queryRoute('Podle projektu'), vault: v, vaultPath: '/fake/Propojení',
    uiState: { version: 1, theme: 'dark', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 } } as any,
  });
}

type Head = { gap: number; short: number };
/** Per group header: the space between the title (with its ↗) and the count chip, and how much narrower the header
 *  strip is than the block or table it heads. */
async function heads(page: Page): Promise<Head[]> {
  return main(page).first().evaluate((root) =>
    ([...root.querySelectorAll('.group-strip')] as HTMLElement[]).map((s) => {
      const count = s.querySelector('span.count.group-count')!.getBoundingClientRect();
      const title = s.querySelector('.group-value, h2')!.getBoundingClientRect();
      const whole = s.closest('table') ?? s.closest('.group-block')!;
      return { gap: Math.round(count.left - title.right), short: Math.round(whole.getBoundingClientRect().width - s.getBoundingClientRect().width) };
    }));
}

for (const d of ['wall', 'list', 'table'] as const) {
  test(`bug_v0211_fr_qry_05_ac76_group_header_spans_and_count_follows_the_title_${d}`, async ({ page }) => {
    await start(page);
    if (d !== 'wall') await displayButton(main(page), d).click();
    else { await openGroup(page, main(page)); await click(lanesChoice(page, 'rows'), 'Lanes: rows'); }
    const hs = await eventually(() => heads(page), (x) => x.length > 1, 8000);
    assert.ok(hs.length > 1, `${d}: the group headers are shown`);
    for (const h of hs) {
      assert.ok(h.short <= 2, `${d}: the header strip spans its group (${h.short} px short)`);
      assert.ok(h.gap >= 0 && h.gap <= 12, `${d}: the count chip follows the title (${h.gap} px away)`);
    }
  });
}

// The Table's header row can't paint the drag's drop line itself (R225), so its strip does. The class is the one a grip
// drag sets on the header.
test('bug_v0211_fr_qry_05_ac77_table_group_header_shows_the_drop_line', async ({ page }) => {
  await start(page);
  await displayButton(main(page), 'table').click();
  await eventually(() => heads(page), (x) => x.length > 1, 8000);
  for (const side of ['before', 'after']) {
    const shadow = await main(page).first().evaluate((root, cls) => {
      const row = root.querySelector('tr.group-header')!;
      row.classList.add(cls);
      const out = getComputedStyle(row.querySelector('.group-strip')!).boxShadow;
      row.classList.remove(cls);
      return out;
    }, `group-drop-${side}`);
    assert.match(shadow, /inset/, `the drop line ${side} the group is drawn on the strip`);
  }
});
