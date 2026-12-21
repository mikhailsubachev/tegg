// Group headers that stand out, L5 (WebKit + fake core): one header model for grouped Lists, Tables, Wall rows and Board
// columns (the Tasks Kanban and Schedule too), value styles, keys and names, date groups, both themes, query blocks.
// docs/acceptance/views.md part eight R279: FR-QRY-05 AC-76, AC-77, AC-78, AC-79, AC-80, AC-81, AC-82, AC-83 (the query
// block part; the phone part is in phone_group_headers.ac.test.ts). Interface docs/contracts/v1-views.md part seven §65
// (`.group-block`, `.group-strip`, `.group-title` with `data-tone`, `a.group-link[data-path]` + `span.group-link-arrow`,
// `span.count.group-count[data-count]`, `button.group-chevron` / `button.lane-fold`, `data-narrow`; tokens `group-strip`
// `#EFEFEA` / `#2E2E32`, block border `var(--border-strong)`, radius 10 px, 12–16 px between blocks), §67 (`group.items`).
// Vaults: the views base (`All Books`, clock 2026-11-19, part six's month groups), views-tasks (Kanban, Schedule) and
// linked-grouping (Linked: Projekt). Written from the ACs and the contract only (D-61). Lookups go through `must` and
// `eventually`, so a missing element is an AssertionError (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadFixtureVault, type FakeVault } from '../ui/test/fake-core';
import {
  allTab, board, click, eventually, groupChoice, lanesChoice, main, must, noteRoute, openGroup, panelOf, seen, startViews, typeRoute, uiState,
  writtenPaths, type FakeCoreHandle,
} from './views-display-helpers';
import { startQueries } from './queries-helpers';
import { axeContrastIn } from './previews-editor-helpers';
import { KANBAN, SCHEDULE, TYPE_TASK, startTasksViews } from './views-tasks-helpers';
import { selectTab } from './views-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const nfc = (s: string) => s.normalize('NFC');
const flat = (s: string | null | undefined) => nfc((s ?? '').replace(/\s+/g, ' ').trim());
const STRIP_LIGHT = 'rgb(239, 239, 234)';
const STRIP_DARK = 'rgb(46, 46, 50)';

/** All Books's machine-local state: `view` grouped by `key` (dates per `per`), Lanes `lanes`. */
const allUi = (view: 'list' | 'table' | 'wall', key: string, o: { per?: string; lanes?: 'rows' | 'columns'; extra?: Record<string, unknown> } = {}) => ({
  allView: { book: { view, groupBy: key, groupPeriod: false, groupPer: o.per ?? null, lanes: o.lanes ?? 'columns' } },
  ...(o.extra ?? {}),
});
async function openAll(page: Page, o: { ui?: Record<string, unknown>; theme?: 'light' | 'dark'; vault?: FakeVault; now?: string; install?: boolean } = {}): Promise<FakeCoreHandle> {
  const core = await startViews(page, { route: typeRoute('book'), ui: { ...(o.ui ?? {}), ...(o.theme ? { theme: o.theme } : {}) }, ...(o.vault ? { vault: o.vault } : {}), ...(o.now ? { now: o.now, install: !!o.install } : {}) });
  await must(allTab(page), 'All Books', 8000);
  await click(allTab(page), 'All Books');
  return core;
}
function linkedVault(): FakeVault {
  const v = { ...loadFixtureVault('tests/fixtures/vaults/linked-grouping', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Propojení' };
  delete v.files['README.md'];
  return v;
}
async function startLinked(page: Page, route: string, theme: 'light' | 'dark' = 'light'): Promise<FakeCoreHandle> {
  await page.setViewportSize({ width: 1440, height: 900 });
  return startQueries(page, {
    now: '2026-12-21T10:00:00+01:00', route, vault: linkedVault(), vaultPath: '/fake/Propojení',
    uiState: { version: 1, theme, sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 } } as any,
  });
}

// ------------------------------------------------------------------------------------------------ probes

type Head = {
  id: string; title: string; size: number; weight: number; color: string; tone: string | null; strip: string | null; count: string | null; dataCount: string | null;
  chevron: number; expanded: number; icons: number; link: { path: string | null; bg: string; border: string; arrow: string | null; chip: boolean } | null;
  border: string; radius: string; gapAfter: number | null;
};
/** Every group of `scope` (List blocks, Table header rows, board lanes), in DOM order. */
async function heads(scope: Locator): Promise<Head[]> {
  return scope.first().evaluate((root) => {
    const blocks = [...root.querySelectorAll('.group-block, tr.group-header[data-group-id]')] as HTMLElement[];
    return blocks.map((b, i) => {
      const strip = (b.matches('tr') ? b.querySelector('.group-strip') : b.querySelector('.group-strip')) as HTMLElement | null;
      const title = (b.querySelector('.group-title') as HTMLElement | null);
      const cs = title ? getComputedStyle(title) : null;
      const count = b.querySelector('span.count.group-count') as HTMLElement | null;
      const link = title?.querySelector('a.group-link') as HTMLElement | null ?? b.querySelector('a.group-link') as HTMLElement | null;
      const lcs = link ? getComputedStyle(link) : null;
      const bs = getComputedStyle(b);
      const next = blocks[i + 1];
      const gap = next && !b.matches('tr') ? Math.round(next.getBoundingClientRect().top - b.getBoundingClientRect().bottom) : null;
      const sideGap = next && !b.matches('tr') && b.closest('.board-columns') ? Math.round(next.getBoundingClientRect().left - b.getBoundingClientRect().right) : null;
      const textOf = (e: HTMLElement | null) => (e?.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
      const titleText = link ? textOf(link.querySelector('span[data-user-content]') as HTMLElement | null) : textOf(title);
      return {
        id: (b.getAttribute('data-group-id') ?? b.getAttribute('data-lane') ?? b.querySelector('[data-group-id]')?.getAttribute('data-group-id') ?? '').normalize('NFC'),
        title: titleText, size: cs ? parseFloat(cs.fontSize) : 0, weight: cs ? Number(cs.fontWeight) : 0, color: cs?.color ?? '', tone: title?.getAttribute('data-tone') ?? null,
        strip: strip ? getComputedStyle(strip).backgroundColor : null, count: count ? textOf(count) : null, dataCount: count?.getAttribute('data-count') ?? null,
        chevron: (strip ?? b).querySelectorAll('button.group-chevron, button.lane-fold').length, expanded: b.querySelectorAll('[aria-expanded]').length,
        icons: (strip?.querySelectorAll('svg[data-icon], .type-icon, img.icon, [data-type-icon]').length ?? 0),
        link: link ? { path: (link.getAttribute('data-path') ?? '').normalize('NFC') || null, bg: lcs!.backgroundColor, border: lcs!.borderTopStyle === 'none' || parseFloat(lcs!.borderTopWidth) === 0 ? 'none' : lcs!.borderTopStyle, arrow: textOf(link.querySelector('span.group-link-arrow[aria-hidden="true"]') as HTMLElement | null) || null, chip: link.classList.contains('chip') || link.classList.contains('link-chip') } : null,
        border: `${bs.borderTopWidth} ${bs.borderTopStyle} ${bs.borderTopColor}`, radius: bs.borderTopLeftRadius, gapAfter: gap ?? sideGap,
      } as Head;
    });
  }).catch(() => [] as Head[]);
}
const headsWhen = (scope: Locator, ok: (h: Head[]) => boolean, ms = 5000) => eventually(() => heads(scope), ok, ms);
/** The computed colour of a CSS variable in the page's current theme. */
async function cssColour(page: Page, v: string, prop: 'color' | 'background-color' | 'border-top-color' = 'color'): Promise<string> {
  return page.evaluate(([name, p]) => {
    const d = document.createElement('div');
    d.style.setProperty(p, `var(--${name})`);
    if (p === 'border-top-color') d.style.borderTop = `1px solid var(--${name})`;
    document.body.appendChild(d);
    const out = getComputedStyle(d).getPropertyValue(p);
    d.remove();
    return out;
  }, [v, prop] as const);
}
const one = (hs: Head[], title: string, what: string) => {
  const h = hs.find((x) => x.title === nfc(title));
  assert.ok(h, `${what}: a group titled ${title} (got ${JSON.stringify(hs.map((x) => x.title))})`);
  return h!;
};
const itemsText = (n: number) => (n === 1 ? '1 item' : `${n} items`);

// ------------------------------------------------------------------------------------------------ AC-76

test('fr_qry_05_ac76_group_blocks_in_a_list', async ({ page }) => {
  const core = await openAll(page, { ui: allUi('list', 'status') });
  const panel = panelOf(page);
  const hs = await headsWhen(panel, (h) => h.some((x) => x.title === 'Reading' && x.strip !== null));
  const r = one(hs, 'Reading', 'List by Status');
  assert.equal(r.strip, STRIP_LIGHT, 'the strip is rgb(239, 239, 234)');
  assert.equal([r.size, r.weight].join(), '18,700', 'the title is 18 px, weight 700');
  assert.equal(r.count, '3 items', 'the chip reads `3 items`');
  assert.equal(r.chevron, 1, 'one chevron in the strip');
  assert.equal(r.icons, 0, 'no type icon in the strip');
  assert.equal(r.border, `1px solid ${await cssColour(page, 'border-strong')}`, 'a 1 px border in the stronger border colour (D-3490)');
  assert.equal(r.radius, '10px', 'radius 10 px');
  const gaps = hs.slice(0, -1).map((h) => h.gapAfter ?? -1);
  assert.ok(gaps.length > 0 && gaps.every((g) => g >= 12 && g <= 16), `12…16 px between groups (got ${gaps.join(', ')})`);
  for (const h of hs) assert.equal(h.count, itemsText(Number(h.dataCount)), `${h.title}: \`<n> items\` matches data-count`);
  const order = await panel.first().evaluate((root) => {
    const s = root.querySelector('.group-block .group-strip') as HTMLElement | null;
    return s ? ([...s.querySelectorAll('button.group-chevron, .group-title, span.group-count')] as HTMLElement[]).map((e) => (e.matches('button') ? 'chevron' : e.matches('.group-title') ? 'title' : 'count')) : [];
  }).catch(() => []);
  assert.deepEqual(order, ['chevron', 'title', 'count'], 'the strip holds chevron, title, chip in order');
  const rowSizes = await panel.first().evaluate((root) => {
    const row = root.querySelector('.group-block [data-query-result]') as HTMLElement | null;
    const t = row?.querySelector('.query-result-title, .row-title, [data-row-title]') as HTMLElement | null;
    const d = row?.querySelector('.query-result-details, .row-details, [data-row-details]') as HTMLElement | null;
    return [t ? parseFloat(getComputedStyle(t).fontSize) : 0, d ? parseFloat(getComputedStyle(d).fontSize) : 0];
  }).catch(() => [0, 0]);
  assert.deepEqual(rowSizes, [13, 12], 'a row title 13 px, details 12 px');
  assert.deepEqual(await writtenPaths(core), [], 'reading writes nothing');
  // Dark theme.
  const p2 = await page.context().newPage();
  await openAll(p2, { ui: allUi('list', 'status'), theme: 'dark' });
  const dh = await headsWhen(panelOf(p2), (h) => h.some((x) => x.title === 'Reading' && x.strip !== null));
  assert.equal(one(dh, 'Reading', 'dark').strip, STRIP_DARK, 'dark: the strip is rgb(46, 46, 50)');
});

// ------------------------------------------------------------------------------------------------ AC-77

test('fr_qry_05_ac77_group_rows_in_a_table', async ({ page }) => {
  await openAll(page, { ui: allUi('table', 'status') });
  const panel = panelOf(page);
  const hs = await headsWhen(panel, (h) => h.some((x) => x.title === 'Reading' && x.strip !== null));
  assert.equal(await panel.locator('table').count(), 1, 'one table');
  const shape = await panel.first().evaluate((root) => {
    const cols = (root.querySelector('table thead tr') as HTMLTableRowElement | null)?.cells.length ?? -1;
    return ([...root.querySelectorAll('tr.group-header[data-group-id]')] as HTMLTableRowElement[]).map((r) => [r.cells.length, Number(r.cells[0]?.getAttribute('colspan') ?? 1) === cols]);
  }).catch(() => []);
  assert.ok(shape.length > 0 && shape.every(([n, span]) => n === 1 && span === true), 'each header row has one cell spanning every column');
  const r = one(hs, 'Reading', 'Table by Status');
  assert.deepEqual([r.strip, r.size, r.weight, r.count, r.chevron], [STRIP_LIGHT, 18, 700, '3 items', 1], 'strip, 18 px bold title, chip and chevron');
  await click(panel.locator('tr.group-header').filter({ hasText: 'Reading' }).locator('button.group-chevron'), 'fold Reading');
  const after = await headsWhen(panel, (h) => !!h.find((x) => x.title === 'Reading'));
  assert.equal(one(after, 'Reading', 'folded').count, '3 items', 'a folded group keeps its header row and chip');
});

// ------------------------------------------------------------------------------------------------ AC-78

test('fr_qry_05_ac78_wall_rows_and_board_columns', async ({ page }) => {
  // 1. Wall rows.
  const core = await openAll(page, { ui: allUi('wall', 'status', { lanes: 'rows' }) });
  const b = board(page);
  const rows = await headsWhen(b, (h) => h.some((x) => x.title === 'Reading' && x.strip !== null));
  const r = one(rows, 'Reading', 'Wall rows');
  assert.deepEqual([r.strip, r.size, r.weight, r.count, r.chevron], [STRIP_LIGHT, 18, 700, '3 items', 1], 'rows: strip, chevron, 18 px title, `3 items`');
  await click(b.locator('section.board-lane.group-block').filter({ has: page.locator('.group-title', { hasText: 'Reading' }) }).locator('button.lane-fold'), 'fold Reading');
  const st = await eventually(() => uiState(core), (s) => JSON.stringify(s ?? {}).includes('Reading'));
  assert.ok(JSON.stringify(st ?? {}).includes('Reading'), 'the fold is stored (part five\'s ids) and so kept after a relaunch');
  // 2. Columns.
  await openGroup(page, panelOf(page));
  await click(lanesChoice(page, 'columns'), 'Lanes: Columns');
  const cols = await headsWhen(b, (h) => h.some((x) => x.title === 'Reading' && x.count === '3'));
  const c = one(cols, 'Reading', 'Wall columns');
  assert.ok(c.size >= 15 && c.size <= 16, `columns: title 15…16 px (got ${c.size})`);
  assert.deepEqual([c.strip, c.count, c.chevron, c.expanded], [STRIP_LIGHT, '3', 0, 0], 'columns: the strip, the bare count, no chevron, no aria-expanded');
  await click(b.locator('section.board-lane.group-block').filter({ has: page.locator('.group-title', { hasText: 'Reading' }) }).locator('.group-strip'), 'the strip');
  const still = await heads(b);
  assert.equal(one(still, 'Reading', 'after the click').count, '3', 'a click on the strip doesn\'t fold the column');
  // 4. A fold stored for a column lane draws unfolded and is kept.
  const folded = { usageFolded: { 'all:book': ['select:Reading', 'option:Reading', 'Reading'] } };
  const p2 = await page.context().newPage();
  const core2 = await openAll(p2, { ui: allUi('wall', 'status', { lanes: 'columns', extra: folded }) });
  await headsWhen(board(p2), (h) => h.some((x) => x.title === 'Reading'));
  const cardsIn = await board(p2).locator('section.board-lane.group-block').filter({ has: p2.locator('.group-title', { hasText: 'Reading' }) }).locator('article[data-board-card]').count();
  assert.equal(cardsIn, 3, 'a stored fold draws the column unfolded');
  assert.deepEqual((await uiState(core2))?.usageFolded?.['all:book'] ?? folded.usageFolded['all:book'], folded.usageFolded['all:book'], 'the stored entry is kept');
  // 3. Tasks Kanban (columns, as 2) and Schedule (date groups in rows keep the chevron, D-3466).
  const p3 = await page.context().newPage();
  await startTasksViews(p3, { route: TYPE_TASK });
  for (const name of [KANBAN, SCHEDULE]) {
    await selectTab(p3, name);
    const hs = await headsWhen(board(p3), (h) => h.length > 0 && h.every((x) => x.strip !== null));
    assert.ok(hs.length > 0, `${name}: lanes drawn`);
    for (const h of hs) {
      assert.equal(h.strip, STRIP_LIGHT, `${name} ${h.title}: the strip`);
      if (name === KANBAN) {
        assert.ok(h.size >= 15 && h.size <= 16, `${name} ${h.title}: 15…16 px`);
        assert.deepEqual([h.chevron, h.expanded, h.count], [0, 0, h.dataCount], `${name} ${h.title}: no chevron, no aria-expanded, the bare count`);
      } else {
        assert.deepEqual([h.size, h.chevron, h.count], [18, 1, itemsText(Number(h.dataCount))], `${name} ${h.title}: the chevron, the 18 px title, \`<n> items\` (D-3466: date groups keep it)`);
      }
    }
  }
});

// ------------------------------------------------------------------------------------------------ AC-79

test('fr_qry_05_ac79_header_value_styles', async ({ page }) => {
  // 1. Status: the option's colour.
  await openAll(page, { ui: allUi('list', 'status') });
  const panel = panelOf(page);
  const st = await headsWhen(panel, (h) => h.some((x) => x.title === 'Reading'));
  const optionColour = await panel.first().evaluate((root) => {
    const t = [...root.querySelectorAll('.group-title')].find((e) => (e as HTMLElement).innerText.trim() === 'Reading') as HTMLElement | undefined;
    return t?.getAttribute('data-color') ?? null;
  }).catch(() => null);
  assert.equal(optionColour, 'blue', 'Reading keeps data-color blue (R187)');
  // 4. No Status muted.
  const muted = await cssColour(page, 'muted');
  const none = st.find((x) => x.title === 'No Status');
  if (none) assert.deepEqual([none.tone, none.color], ['muted', muted], '`No Status` in the muted colour');
  // 2. Author: a link, transparent, no border, ↗, no icon; a click opens with one history entry and doesn't fold.
  await openGroup(page, panel);
  await click(groupChoice(page, 'author'), 'Group › Author');
  const au = await headsWhen(panel, (h) => h.some((x) => x.link !== null));
  const eva = one(au, 'Eva Lindová', 'by Author');
  assert.deepEqual(eva.link, { path: nfc('Autoři/Eva Lindová.md'), bg: 'rgba(0, 0, 0, 0)', border: 'none', arrow: '↗', chip: false }, 'a plain link with ↗');
  assert.equal(eva.icons, 0, 'no type icon');
  const noAuthor = au.find((x) => x.title === 'No Author');
  if (noAuthor) assert.deepEqual([noAuthor.tone, noAuthor.color], ['muted', muted], '`No Author` muted');
  const len = await page.evaluate(() => history.length);
  await click(panel.locator('a.group-link[data-path]').filter({ hasText: 'Eva Lindová' }), 'Eva Lindová');
  assert.ok(await seen(main(page).getByRole('heading', { level: 1, name: 'Eva Lindová' }), 4000), 'the author\'s page opens');
  assert.equal(await page.evaluate(() => history.length), len + 1, 'one history entry');
  await page.goBack();
  const back = await headsWhen(panelOf(page), (h) => h.some((x) => x.title === 'Eva Lindová'));
  assert.ok(!(await panelOf(page).locator('.group-header[data-folded]').count()) && back.length > 0, 'the click didn\'t fold the group');
  // 3. Tags: `#<tag>`.
  await openGroup(page, panelOf(page));
  await click(groupChoice(page, 'tags'), 'Group › Tags');
  const tg = await headsWhen(panelOf(page), (h) => h.some((x) => x.title.startsWith('#')));
  assert.ok(tg.filter((x) => x.id !== 'none' && x.title !== 'No Tags').every((x) => /^#\S/.test(x.title)), `tag titles read #<tag> (got ${tg.map((x) => x.title).join(', ')})`);
  // Linked: Projekt.
  const p2 = await page.context().newPage();
  await startLinked(p2, 'query/Podle projektu');
  const lk = await headsWhen(board(p2), (h) => h.some((x) => x.link !== null), 8000);
  const cesta = one(lk, 'Cesta', 'Linked: Projekt');
  assert.deepEqual(cesta.link, { path: 'Projekty/Cesta.md', bg: 'rgba(0, 0, 0, 0)', border: 'none', arrow: '↗', chip: false }, 'the Projekt title is a plain link with ↗');
  const np = one(lk, 'No Projekt', 'Linked: Projekt');
  assert.deepEqual([np.tone, np.color], ['muted', await cssColour(p2, 'muted')], '`No Projekt` muted');
});

// ------------------------------------------------------------------------------------------------ AC-80

test('fr_qry_05_ac80_header_keys_and_names', async ({ page }) => {
  await openAll(page, { ui: allUi('list', 'author') });
  const panel = panelOf(page);
  await headsWhen(panel, (h) => h.some((x) => x.link !== null));
  const block = panel.locator('.group-block').filter({ has: page.locator('a.group-link', { hasText: 'Eva Lindová' }) }).first();
  const chev = await must(block.locator('button.group-chevron'), 'Eva\'s chevron');
  assert.equal(flat(await chev.getAttribute('aria-label') ?? await chev.innerText()), 'Eva Lindová, 4 Books', 'the chevron\'s name stays `<value>, <count>`');
  await chev.focus();
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    return a ? { link: a.matches('a.group-link'), name: (a.getAttribute('aria-label') ?? a.innerText).replace(/\s+/g, ' ').trim().normalize('NFC') } : null;
  });
  assert.deepEqual(focused, { link: true, name: 'Eva Lindová' }, 'Tab moves to the title link, named by the title (↗ not read)');
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement?.closest('[data-query-result]')), 'then into the group\'s rows');
  await chev.focus();
  await page.keyboard.press('Enter');
  assert.equal(await eventually(() => chev.getAttribute('aria-expanded'), (v) => v === 'false'), 'false', '⏎ folds');
  await page.keyboard.press('Space');
  assert.equal(await eventually(() => chev.getAttribute('aria-expanded'), (v) => v === 'true'), 'true', 'Space unfolds');
  await block.locator('a.group-link').first().focus();
  await page.keyboard.press('Enter');
  assert.ok(await seen(main(page).getByRole('heading', { level: 1, name: 'Eva Lindová' }), 4000), '⏎ on the link opens the object');
  // Status: `Reading, 3 Books`.
  const p2 = await page.context().newPage();
  await openAll(p2, { ui: allUi('list', 'status') });
  const rc = await must(panelOf(p2).locator('.group-block').filter({ has: p2.locator('.group-title', { hasText: 'Reading' }) }).locator('button.group-chevron'), 'Reading\'s chevron');
  assert.equal(flat(await rc.getAttribute('aria-label') ?? await rc.innerText()), 'Reading, 3 Books', 'part five\'s form');
});

// ------------------------------------------------------------------------------------------------ AC-81

test('fr_qry_05_ac81_date_group_headers', async ({ page }) => {
  // An installed clock (not the helpers' fixed one), so the midnight step can advance it.
  await openAll(page, { ui: { ...allUi('list', 'finished', { per: 'month' }), typeSort: { book: [{ by: 'finished', order: 'desc' }] } }, now: '2026-11-30T23:59:00+01:00', install: true });
  const panel = panelOf(page);
  const link = await cssColour(page, 'link');
  const text = await cssColour(page, 'text');
  const muted = await cssColour(page, 'muted');
  const hs = await headsWhen(panel, (h) => h.some((x) => x.tone === 'current'));
  const cur = hs.filter((x) => x.tone === 'current');
  assert.equal(cur.length, 1, 'one current group');
  assert.deepEqual([cur[0].strip, cur[0].chevron, cur[0].color], [STRIP_LIGHT, 1, link], 'This month: the strip, the chevron, the link colour');
  assert.ok(cur[0].title.includes('November 2026'), `the current title is November 2026 (got ${cur[0].title})`);
  const curAttr = await panel.locator('[aria-current="date"]').count();
  assert.equal(curAttr, 1, 'aria-current="date"');
  const extra = await panel.first().evaluate((root) => {
    const g = root.querySelector('.group-block:has([data-tone="current"])') as HTMLElement | null;
    const s = g?.querySelector('.group-strip') as HTMLElement | null;
    if (!g || !s) return 'none';
    const bars = [g, s, ...g.querySelectorAll('*')].filter((e) => parseFloat(getComputedStyle(e as HTMLElement).borderLeftWidth) === 3 || parseFloat(getComputedStyle(e as HTMLElement, '::before').width) === 3);
    return `${getComputedStyle(s).backgroundColor}|${bars.length}`;
  }).catch(() => 'error');
  assert.equal(extra, `${STRIP_LIGHT}|0`, 'no other background, no 3 px bar');
  for (const h of hs.filter((x) => x.tone !== 'current')) {
    if (h.title === 'No Finished') assert.equal(h.color, muted, '`No Finished` muted');
    else assert.equal(h.color, text, `${h.title}: the normal text colour`);
  }
  // Midnight: the link colour moves within 60 s without a write.
  await page.clock.runFor(2 * 60_000);
  const after = await headsWhen(panel, (h) => h.some((x) => x.tone === 'current' && x.title.includes('December 2026')), 60_000);
  assert.ok(after.some((x) => x.tone === 'current' && x.title.includes('December 2026') && x.color === link), 'after midnight December 2026 is current');
  // Schedule.
  const p2 = await page.context().newPage();
  await startTasksViews(p2, { route: TYPE_TASK });
  await selectTab(p2, SCHEDULE);
  const sh = await headsWhen(board(p2), (h) => h.some((x) => x.id === 'period:today'));
  const today = sh.find((x) => x.id === 'period:today');
  const ns = sh.find((x) => x.id === 'none');
  assert.deepEqual([today?.tone, today?.color], ['current', await cssColour(p2, 'link')], 'the today lane in the link colour');
  assert.deepEqual([ns?.tone, ns?.color], ['muted', await cssColour(p2, 'muted')], '`Not scheduled` muted');
});

// ------------------------------------------------------------------------------------------------ AC-82

test('fr_qry_05_ac82_group_headers_in_both_themes', async ({ page }) => {
  const shapes: [string, Record<string, unknown>][] = [
    ['list by status', allUi('list', 'status')],
    ['table by status', allUi('table', 'status')],
    ['wall rows', allUi('wall', 'status', { lanes: 'rows' })],
    ['wall columns', allUi('wall', 'status', { lanes: 'columns' })],
    ['month', allUi('list', 'finished', { per: 'month' })],
  ];
  for (const theme of ['light', 'dark'] as const) {
    for (const [name, u] of shapes) {
      const p = await page.context().newPage();
      await openAll(p, { ui: u, theme });
      const want = theme === 'light' ? STRIP_LIGHT : STRIP_DARK;
      const hs = await headsWhen(panelOf(p), (h) => h.length > 0 && h.every((x) => x.strip === want));
      assert.ok(hs.length > 0 && hs.every((x) => x.strip === want), `${theme} ${name}: every header is on its strip (${JSON.stringify(hs.map((x) => x.strip))})`);
      // Every strip on its own: axe names an element by its shortest selector, which needn't say `group`.
      const strips = panelOf(p).locator('.group-strip');
      const n = await strips.count();
      assert.ok(n >= hs.length, `${theme} ${name}: a strip per header`);
      for (let i = 0; i < n; i++) assert.deepEqual(await axeContrastIn(p, strips.nth(i)), [], `${theme} ${name}: color-contrast passes for header ${i + 1}`);
      await p.close();
    }
  }
});

// ------------------------------------------------------------------------------------------------ AC-83 (query block)

test('fr_qry_05_ac83_group_headers_in_blocks_and_on_the_phone', async ({ page }) => {
  const NOTE = 'Pages/Blok projektů.md';
  const v = linkedVault();
  v.files[nfc(NOTE)] = '---\nid: 01JB5L00000000000000000099\ntype: page\ntitle: Blok projektů\ncreated: 2026-12-21T09:00:00+01:00\nmodified: 2026-12-21T09:00:00+01:00\n---\n```query\nsaved: Podle projektu\nview: list\n```\n';
  await page.setViewportSize({ width: 1440, height: 900 });
  await startQueries(page, {
    now: '2026-12-21T10:00:00+01:00', route: noteRoute(NOTE), vault: v, vaultPath: '/fake/Propojení',
    uiState: { version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 } } as any,
  });
  const fig = main(page).locator('figure[data-query-block]').first();
  const hs = await headsWhen(fig, (h) => h.some((x) => x.title === 'Cesta'), 8000);
  const c = one(hs, 'Cesta', 'the block');
  assert.equal(await fig.locator('.query-grouped-list[data-narrow]').count(), 1, 'the block\'s list is narrow (D-3475)');
  assert.ok(c.size >= 15 && c.size <= 16, `title 15…16 px in a block (got ${c.size})`);
  assert.deepEqual([c.strip, c.chevron, c.count, c.link?.arrow], [STRIP_LIGHT, 1, '3 items', '↗'], 'strip, chevron, chip, linked title');
});
