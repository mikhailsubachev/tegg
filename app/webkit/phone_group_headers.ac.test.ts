// Linked grouping and group headers on the phone, L5p (412 px, WebKit and Chromium projects, fake core):
// docs/acceptance/views.md part eight FR-QRY-05 AC-75 (Podle projektu as a Wall in Rows and Columns: AC-64's lanes, R279's
// header, a tap on a lane title opens the Projekt, a card drag scrolls and writes nothing, no `+` tiles or grips, reading
// writes nothing) and the phone part of AC-83 (the grouped List and Wall in rows draw the strip, chevron, title and chip
// at the narrow size, D-3475; a tap on the chevron folds, kept per usage on this phone; a tap on a linked title opens it).
// Interface docs/contracts/v1-views.md part seven §65 and android-phone.md FR-QRY-05 AC-48, AC-49. Fixture
// tests/fixtures/vaults/linked-grouping/ with new-empty/.tegg; clock 2026-12-21T10:00:00+01:00. Written from the ACs and
// the contract only (D-61). Lookups go through `must` and `eventually` (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, eventually, loadVault, main, must, rect, seen, startPhone, tap, touchDrag, ui, type PhoneHandle } from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const NOW = '2026-12-21T10:00:00+01:00';
const nfc = (s: string) => s.normalize('NFC');
const STRIP_LIGHT = 'rgb(239, 239, 234)';
type GLane = { id: string; paths: string[] };
const CORPUS = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/queries-files/expected-linked-groups.json'), 'utf8')) as { cases: { name: string; lanes: GLane[] }[] };
const golden = (name: string) => CORPUS.cases.find((c) => c.name === name)!.lanes.map((l) => ({ id: l.id, paths: l.paths }));
const QUERY = 'Podle projektu';
const QFILE = `.tegg/queries/${QUERY}.yml`;

function vault(lanes: 'rows' | 'columns', view = 'wall') {
  return loadVault('Propojení', ['linked-grouping', 'new-empty/.tegg'], (f) => {
    delete f['README.md'];
    f[QFILE] = f[QFILE].replace('view: wall\n', view === 'wall' ? `view: wall\nlanes: ${lanes}\n` : `view: ${view}\n`);
  });
}
async function open(page: Page, lanes: 'rows' | 'columns', view = 'wall'): Promise<PhoneHandle> {
  return startPhone(page, { route: `query/${nfc(QUERY)}`, vault: vault(lanes, view), now: NOW, uiState: ui() });
}
async function boardLanes(scope: Locator): Promise<GLane[]> {
  return scope.first().evaluate((el) => ([...el.querySelectorAll('section[role="region"][data-lane]')] as HTMLElement[]).map((s) => ({
    id: (s.getAttribute('data-lane') ?? '').normalize('NFC'),
    paths: ([...s.querySelectorAll('article[data-board-card]')] as HTMLElement[]).map((c) => (c.getAttribute('data-board-card') ?? '').normalize('NFC')),
  }))).catch(() => []);
}
async function headOf(scope: Locator, title: string) {
  return scope.first().evaluate((root, t) => {
    const block = ([...root.querySelectorAll('.group-block')] as HTMLElement[]).find((b) => ((b.querySelector('.group-title span[data-user-content], .group-title') as HTMLElement | null)?.innerText ?? '').trim().normalize('NFC') === t);
    if (!block) return null;
    const strip = block.querySelector('.group-strip') as HTMLElement | null;
    const title = block.querySelector('.group-title') as HTMLElement | null;
    return {
      strip: strip ? getComputedStyle(strip).backgroundColor : null, size: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
      chevron: block.querySelectorAll('button.group-chevron, button.lane-fold').length, count: (block.querySelector('span.count.group-count') as HTMLElement | null)?.innerText.trim() ?? null,
      link: block.querySelector('a.group-link[data-path]')?.getAttribute('data-path')?.normalize('NFC') ?? null,
    };
  }, nfc(title)).catch(() => null);
}
const writes = (core: PhoneHandle) => core.writesTo();

test('fr_qry_05_ac75_linked_grouping_on_the_phone', async ({ page }) => {
  const core = await open(page, 'rows');
  const b = main(page).locator('div.board').first();
  const want = golden('podle-projektu');
  assert.deepEqual(await eventually(() => boardLanes(b), (l) => JSON.stringify(l) === JSON.stringify(want), 8000), want, 'Rows: AC-64\'s lanes stacked in order');
  const tops = await b.evaluate((el) => ([...el.querySelectorAll('section[role="region"][data-lane]')] as HTMLElement[]).map((s) => Math.round(s.getBoundingClientRect().top)));
  assert.ok(tops.every((t, i) => i === 0 || t > tops[i - 1]), 'stacked top to bottom');
  const h = await headOf(b, 'Cesta');
  assert.deepEqual([h?.strip, h?.chevron, h?.count, h?.link], [STRIP_LIGHT, 1, '3 items', 'Projekty/Cesta.md'], 'R279\'s header with the linked title');
  assert.equal(await b.locator('button[data-command="board.newIn"], [role="button"][data-command="board.laneDrag"]').count(), 0, 'no `+` tiles or grips');
  // A card drag scrolls and writes nothing.
  const cardBox = await rect(b.locator(`article[data-board-card="${nfc('Zprávy/Nabídka.md')}"]`).first());
  assert.ok(cardBox, 'Nabídka has a box');
  await touchDrag(page, { x: cardBox!.x + 20, y: cardBox!.y + 10 }, 0, -200);
  assert.deepEqual(await writes(core), [], 'a card drag writes nothing');
  // A tap on a lane title opens the Projekt.
  await tap(page, b.locator(`a.group-link[data-path="${nfc('Projekty/Cesta.md')}"]`), 'the Cesta title');
  assert.ok(await seen(main(page).getByRole('heading', { level: 1, name: 'Cesta' }), 4000), 'the Projekt opens');
  assert.deepEqual(await writes(core), [], 'reading writes nothing');
  // Columns scroll sideways.
  const p2 = await page.context().newPage();
  const core2 = await open(p2, 'columns');
  const b2 = main(p2).locator('div.board').first();
  await eventually(() => boardLanes(b2), (l) => l.length === 4, 8000);
  const side = await b2.evaluate((el) => {
    const s = [...el.querySelectorAll('section[role="region"][data-lane]')] as HTMLElement[];
    return s.length > 1 && Math.round(s[1].getBoundingClientRect().left) > Math.round(s[0].getBoundingClientRect().left) && el.scrollWidth > el.clientWidth;
  }).catch(() => false);
  assert.equal(side, true, 'Columns: the lanes sit side by side and scroll sideways');
  assert.deepEqual(await writes(core2), [], 'nothing written');
});

test('fr_qry_05_ac83_group_headers_in_blocks_and_on_the_phone', async ({ page }) => {
  // The grouped List.
  const core = await open(page, 'rows', 'list');
  const list = main(page).locator('.query-grouped-list').first();
  await must(list, 'the grouped List', 8000);
  assert.equal(await list.getAttribute('data-narrow') !== null, true, 'the List is narrow on the phone (D-3475)');
  const h = await eventually(() => headOf(list, 'Cesta'), (x) => !!x?.strip, 5000);
  assert.ok(h && h.size >= 15 && h.size <= 16, `title 15…16 px (got ${h?.size})`);
  assert.deepEqual([h?.strip, h?.chevron, h?.count], [STRIP_LIGHT, 1, '3 items'], 'strip, chevron, chip');
  // A tap on the chevron folds, kept per usage on this phone.
  const block = list.locator('.group-block').filter({ has: page.locator(`a.group-link[data-path="${nfc('Projekty/Cesta.md')}"]`) }).first();
  await tap(page, block.locator('button.group-chevron'), 'Cesta\'s chevron');
  assert.equal(await eventually(() => block.locator('button.group-chevron').first().getAttribute('aria-expanded'), (v) => v === 'false'), 'false', 'a tap folds');
  const st: any = await eventually(async () => (await core.uiState()) as any, (s) => JSON.stringify(s?.usageFolded ?? {}).includes(nfc('linked:Projekty/Cesta.md')));
  assert.ok(JSON.stringify(st?.usageFolded ?? {}).includes(nfc('linked:Projekty/Cesta.md')), 'the fold is stored per usage (ui-state)');
  // A tap on a linked title opens it.
  await tap(page, block.locator('a.group-link'), 'the Cesta title');
  assert.ok(await seen(main(page).getByRole('heading', { level: 1, name: 'Cesta' }), 4000), 'the linked title opens');
  // The Wall in rows.
  const p2 = await page.context().newPage();
  await open(p2, 'rows');
  const b = main(p2).locator('div.board').first();
  const w = await eventually(() => headOf(b, 'Cesta'), (x) => !!x?.strip, 8000);
  assert.equal(await b.getAttribute('data-narrow') !== null, true, 'the Wall is narrow on the phone');
  assert.ok(w && w.size >= 15 && w.size <= 16, `Wall rows: title 15…16 px (got ${w?.size})`);
  assert.deepEqual([w?.strip, w?.chevron, w?.count], [STRIP_LIGHT, 1, '3 items'], 'Wall rows: strip, chevron, chip');
});
