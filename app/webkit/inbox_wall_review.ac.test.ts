// Review from a Wall card, L5 (WebKit + fake core): the Wall card's review pill is a button on query pages and query
// blocks; R and the palette act on the focused card; kept cards stay dimmed while the view filters on review; nowhere
// else; failures. docs/acceptance/inbox.md FR-INB-02 AC-22, AC-23, AC-24, AC-25, AC-26, AC-27. Interface
// docs/contracts/v1-views.md part seven §66 (`button.card-unreviewed.card-review[data-review][data-command="card.review"]
// [aria-pressed]`, names `Mark "<title>" reviewed` / `Mark "<title>" unreviewed`, texts `Unreviewed` / `Reviewed`,
// `data-review-kept`, `aria-disabled` + `This note can't be edited here.`), §67. Fixture tests/fixtures/vaults/inbox/ with
// new-empty/.tegg, the backfill's done mark set (the fake's default, ms5-capture §18). The bytes follow AC-1's rule
// (`reviewedText`). Written from the ACs and the contract only (D-61). Lookups go through `must` and `eventually` (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  I, click, eventually, fileText, flat, inboxVault, main, must, nfc, original, reviewedText, runCommand, seen, sidebarCount, sleep, startMain, type FakeCoreHandle,
} from './capture-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const KK = 'Ke kontrole';
const KK_FILE = `.tegg/queries/${KK}.yml`;
const query = (title: string, types: string, filters: string, view = 'wall') =>
  `# Tegg saved query (FR-QRY-03). Edit it in Tegg or by hand.\nversion: 1\ntitle: ${title}\ntypes: ${types}\nmatch: all\nfilters:${filters}\nsort:\n  - modified: desc\nlimit: 50\nview: ${view}\n`;
const KK_YML = query(KK, '[]', '\n  - review: unreviewed');
const RP = 'Rychlé poznámky';
const RP_YML = query(RP, '[quick-note]', ' []');
const ELEVEN = 11;

async function startOn(page: Page, route: string, edit?: (f: Record<string, string>) => void): Promise<FakeCoreHandle> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, nfc(route));
  return startMain(page, { vault: inboxVault((f) => { f[KK_FILE] = KK_YML; f[`.tegg/queries/${RP}.yml`] = RP_YML; edit?.(f); }) });
}
const wallCard = (scope: Locator, path: string) => scope.locator(`article[data-board-card="${nfc(path)}"]`);
const pill = (card: Locator) => card.locator('button.card-review[data-command="card.review"]');
const resultsCount = async (page: Page) => {
  const t = flat(await main(page).getByText(/^⟦?\d+ results?⟧?$/).first().innerText({ timeout: 2000 }).catch(() => ''));
  return /(\d+)/.exec(t)?.[1] ?? '';
};
const liveText = (page: Page) => main(page).getByRole('status').allInnerTexts().then((x) => flat(x.join(' '))).catch(() => '');
const Q1T = 'Koupit mléko';
const Q2T = 'Nápad na článek';
async function cards(page: Page): Promise<string[]> {
  return main(page).locator('article[data-board-card]').evaluateAll((els) => els.map((e) => (e.getAttribute('data-board-card') ?? '').normalize('NFC'))).catch(() => []);
}

// ------------------------------------------------------------------------------------------------ AC-22

test('fr_inb_02_ac22_wall_card_pill_is_a_button', async ({ page }) => {
  const core = await startOn(page, `query/${KK}`);
  const m = main(page);
  assert.equal((await eventually(() => cards(page), (c) => c.length === ELEVEN, 8000)).length, ELEVEN, '11 cards (FR-INB-01 AC-17)');
  const q1 = wallCard(m, I.Q1);
  const b = await must(pill(q1), 'Q1\'s pill is a button (§66)');
  assert.deepEqual([await b.getAttribute('aria-label') ?? flat(await b.innerText()), flat(await b.innerText()), await b.getAttribute('aria-pressed')], [`Mark "${Q1T}" reviewed`, 'Unreviewed', 'false'], 'name, text, aria-pressed');
  const before = await cards(page);
  await click(b, 'Unreviewed');
  assert.equal(await eventually(() => fileText(core, I.Q1), (t) => t === reviewedText(I.Q1), 2000), reviewedText(I.Q1), '1. only review and modified change');
  // 2. Kept in place, dimmed, Reviewed.
  await sleep(1000);
  assert.deepEqual(await cards(page), before, 'the card stays in place after the next run');
  assert.equal(await q1.first().getAttribute('data-review-kept') !== null, true, 'dimmed (data-review-kept)');
  const rb = await must(pill(q1), 'the Reviewed pill');
  assert.deepEqual([flat(await rb.innerText()), await rb.getAttribute('aria-pressed'), await rb.getAttribute('aria-label')], ['Reviewed', 'true', `Mark "${Q1T}" unreviewed`], 'a Reviewed button, pressed');
  assert.equal(await eventually(() => resultsCount(page), (n) => n === '10'), '10', '`10 results`');
  assert.equal(await eventually(() => sidebarCount(page), (n) => n === '10'), '10', 'the sidebar count 10');
  assert.ok((await eventually(() => liveText(page), (t) => t.includes(`Marked "${Q1T}" reviewed`))).includes(`Marked "${Q1T}" reviewed`), 'the live region');
  // 3. Back.
  await click(rb, 'Reviewed');
  const back = reviewedText(I.Q1).replace('review: reviewed', 'review: unreviewed');
  assert.equal(await eventually(() => fileText(core, I.Q1), (t) => t === back, 2000), back, '3. review: unreviewed back by the same rule');
  assert.equal(await eventually(() => resultsCount(page), (n) => n === '11'), '11', 'the counts return to 11');
  // 5. Link chips inside a card stay static.
  assert.equal(await m.locator('article[data-board-card] button.link-chip, article[data-board-card] .link-chip button').count(), 0, 'link chips inside cards are not buttons');
  // 4. Marked again, leave and come back: gone.
  await click(pill(q1), 'Unreviewed again');
  await eventually(() => fileText(core, I.Q1), (t) => !!t?.includes('review: reviewed'), 2000);
  await runCommand(page, 'Go to Inbox');
  await page.goBack();
  assert.equal((await eventually(() => cards(page), (c) => c.length === 10, 4000)).includes(nfc(I.Q1)), false, 'after leaving and coming back Q1\'s card is gone');
});

// ------------------------------------------------------------------------------------------------ AC-23

test('fr_inb_02_ac23_wall_card_review_keys', async ({ page }) => {
  const core = await startOn(page, `query/${KK}`);
  const q2 = wallCard(main(page), I.Q2);
  await must(q2, 'Q2\'s card', 8000);
  await q2.first().focus();
  await page.keyboard.press('r');
  assert.equal(await eventually(() => fileText(core, I.Q2), (t) => t === reviewedText(I.Q2), 2000), reviewedText(I.Q2), 'R writes as AC-22 step 1');
  await q2.first().focus();
  await page.keyboard.press('r');
  const back = reviewedText(I.Q2).replace('review: reviewed', 'review: unreviewed');
  assert.equal(await eventually(() => fileText(core, I.Q2), (t) => t === back, 2000), back, 'R again writes it back');
  await q2.first().focus();
  await runCommand(page, 'Mark reviewed');
  assert.equal((await eventually(() => fileText(core, I.Q2), (t) => !!t?.includes('review: reviewed'), 2000))?.includes('review: reviewed'), true, 'the palette\'s Mark reviewed acts on the focused card');
  await q2.first().focus();
  await runCommand(page, 'Mark unreviewed');
  assert.equal((await eventually(() => fileText(core, I.Q2), (t) => !!t?.includes('review: unreviewed'), 2000))?.includes('review: unreviewed'), true, 'Mark unreviewed too');
  const writesBefore = (await core.writesTo()).length;
  const filter = await must(main(page).getByRole('searchbox').first(), 'the view\'s text filter');
  await filter.focus();
  await page.keyboard.press('r');
  await sleep(300);
  assert.equal(await filter.inputValue(), 'r', 'R types `r`');
  assert.equal((await core.writesTo()).length, writesBefore, 'and writes nothing');
});

// ------------------------------------------------------------------------------------------------ AC-24

test('fr_inb_02_ac24_pill_without_a_review_filter', async ({ page }) => {
  const core = await startOn(page, `query/${RP}`);
  const q1 = wallCard(main(page), I.Q1);
  const b = await must(pill(q1), 'Q1\'s pill', 8000);
  const n = await eventually(() => resultsCount(page), (x) => x !== '');
  await click(b, 'Unreviewed');
  assert.equal(await eventually(() => fileText(core, I.Q1), (t) => t === reviewedText(I.Q1), 2000), reviewedText(I.Q1), 'writes as AC-22 step 1');
  assert.equal(await eventually(() => pill(q1).count(), (c) => c === 0), 0, 'the card has no pill then');
  assert.equal(await q1.first().getAttribute('data-review-kept'), null, 'undimmed');
  assert.equal(await resultsCount(page), n, '`<n> results` unchanged');
});

// ------------------------------------------------------------------------------------------------ AC-25

test('fr_inb_02_ac25_pill_in_a_query_block', async ({ page }) => {
  const HOST = 'Pages/Kontrola.md';
  const host = '---\nid: 01JB5B0000000000000000F099\ntype: page\ntitle: Kontrola\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nCo zkontrolovat:\n\n```query\nsaved: Ke kontrole\n```\n';
  const core = await startOn(page, `note/${HOST}`, (f) => { f[nfc(HOST)] = host; });
  const fig = main(page).locator('figure[data-query-block]').first();
  const q1 = wallCard(fig, I.Q1);
  await click(pill(q1), 'Q1\'s pill in the block');
  assert.equal(await eventually(() => fileText(core, I.Q1), (t) => t === reviewedText(I.Q1), 2000), reviewedText(I.Q1), 'only Q1 is written');
  await sleep(1500);
  assert.equal(await fileText(core, HOST), host, 'the host note keeps its bytes (no autosave)');
  assert.deepEqual((await core.writesTo()).map(nfc), [nfc(I.Q1)], 'one write');
  assert.equal(await q1.first().getAttribute('data-review-kept') !== null, true, 'the card stays dimmed');
});

// ------------------------------------------------------------------------------------------------ AC-26

test('fr_inb_02_ac26_no_review_control_elsewhere', async ({ page }) => {
  for (const view of ['list', 'table']) {
    const p = await page.context().newPage();
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, nfc(`query/${KK}`));
    await startMain(p, { vault: inboxVault((f) => { f[KK_FILE] = KK_YML.replace('view: wall', `view: ${view}`); }) });
    await must(main(p).locator('[data-query-result]'), `${view}: rows`, 8000);
    assert.equal(await main(p).locator('button.card-review, [data-command="card.review"]').count(), 0, `${view}: no review button`);
    assert.equal(await main(p).getByRole('button', { name: 'Mark all reviewed' }).count(), 0, `${view}: no Mark all reviewed`);
    await p.close();
  }
  await startOn(page, `query/${KK}`);
  await must(main(page).locator('article[data-board-card]'), 'the Wall', 8000);
  assert.equal(await main(page).getByRole('button', { name: 'Mark all reviewed' }).count(), 0, 'no Mark all reviewed on the Wall');
  await page.keyboard.press('Meta+k');
  await page.keyboard.type('Mark all reviewed');
  await sleep(300);
  assert.equal(await page.getByRole('option', { name: /Mark all reviewed/ }).count(), 0, 'nor in the palette');
});

// ------------------------------------------------------------------------------------------------ AC-27

test('fr_inb_02_ac27_wall_card_review_failures', async ({ page }) => {
  const core = await startOn(page, `query/${KK}`);
  const q1 = wallCard(main(page), I.Q1);
  await must(pill(q1), 'Q1\'s pill', 8000);
  const theirs = original(I.Q1).replace('Polotučné, 2 litry.', 'Polotučné, 3 litry.');
  await core.setFile(I.Q1, theirs, { silent: true });
  await click(pill(q1), 'Unreviewed');
  assert.ok(await seen(page.getByRole('alert').filter({ hasText: `"${Q1T}" changed outside Tegg. Your change wasn't saved.` }), 2000), 'the alert (as AC-3)');
  assert.equal(await fileText(core, I.Q1), theirs, 'nothing written');
  assert.ok(await eventually(async () => flat(await q1.first().innerText().catch(() => '')).includes('3 litry'), (x) => x, 2000), 'the card reloads within 2 s');
  // Io.
  const p2 = await page.context().newPage();
  const core2 = await startOn(p2, `query/${KK}`);
  const c2 = wallCard(main(p2), I.Q1);
  await must(pill(c2), 'Q1\'s pill', 8000);
  await core2.writeControl({ fail: 'Io', path: I.Q1 });
  await click(pill(c2), 'Unreviewed');
  const alert = await must(p2.getByRole('alert').filter({ hasText: 'Try again' }), 'the alert with Try again', 2000);
  assert.equal(flat(await pill(c2).first().innerText()), 'Unreviewed', 'the pill returns to Unreviewed');
  await core2.writeControl({ fail: null, path: null });
  await click(alert.getByRole('button', { name: 'Try again', exact: true }), 'Try again');
  assert.equal(await eventually(() => fileText(core2, I.Q1), (t) => t === reviewedText(I.Q1), 2000), reviewedText(I.Q1), 'Try again writes');
  // Invalid UTF-8.
  const p3 = await page.context().newPage();
  await p3.setViewportSize({ width: 1440, height: 900 });
  await p3.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, nfc(`query/${KK}`));
  const bad = 'Quick Notes/Rozbitá kopie.md';
  const v = inboxVault((f) => { f[KK_FILE] = KK_YML; });
  const bytes = new TextEncoder().encode(original(I.Q1).replace('title: Koupit mléko', 'title: Rozbitá kopie').replace(/^id: .*\n/m, ''));
  const broken = new Uint8Array([...bytes.slice(0, bytes.length - 2), 0xff, ...bytes.slice(bytes.length - 2)]);
  const core3 = await startMain(p3, { vault: v });
  await core3.setFile(bad, broken);
  const c3 = wallCard(main(p3), bad);
  const pb = await must(pill(c3), 'the broken copy\'s pill', 8000);
  assert.equal(await pb.getAttribute('aria-disabled'), 'true', 'aria-disabled');
  assert.equal(await pb.getAttribute('aria-description'), 'This note can\'t be edited here.', 'with `This note can\'t be edited here.`');
  await pb.click({ force: true });
  await sleep(500);
  assert.ok(!(await core3.writesTo()).map(nfc).includes(nfc(bad)), 'never written');
});
