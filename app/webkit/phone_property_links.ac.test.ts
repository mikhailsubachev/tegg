// docs/acceptance/property-links.md (RL1; D-3328, D-3329, D-3331), L5p (projects `phone-webkit`, `phone-chromium`): file:
// links are text in note text on the phone (FR-EDT-02 AC-28), URLs on the Properties tab (FR-EDT-07 AC-35, AC-36), links
// in the phone's tables (FR-QRY-05 AC-58). `http(s)` links go through `android_open_url` (docs/contracts/android-phone.md
// §4.4), which the phone harness records; `open_external` is never called there. The values are added at runtime to the
// fixtures' copies. Written from the ACs and the contracts only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { typeFile } from './types-helpers';
import { B as VB, P26_ROWS, panelRowsAre, tab } from './views-helpers';
import {
  assertZeroWrites, eventually, fileStateOf, flat, main, mainName, must, needBody, nfc, noteBody, phoneVault, PH, rect, sleep, startPhone, tap, textRect,
  withoutModified, type PhoneHandle,
} from './phone-helpers';
import { needTabs, panelOf, propRow, startTabs, tapTab } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const fm = (id: string, type: string, title: string, lines: string[], body = '') =>
  `---\nid: 01JB0T0000000000000000K${id}\ntype: ${type}\ntitle: ${title}\n${lines.map((l) => `${l}\n`).join('')}created: 2026-10-05T08:00:00+02:00\nmodified: 2026-10-05T08:00:00+02:00\n---\n${body}`;
const linkNamed = (scope: Locator, name: string) => scope.getByRole('link', { name, exact: true });
/** Calls that open something outside the app, as `<command> <url>`. */
const openCalls = async (core: PhoneHandle) => (await core.calls()).filter((c) => ['open_external', 'android_open_url'].includes(c.cmd)).map((c) => `${c.cmd} ${String((c.args as any)?.url)}`);
/** Asserts that the open calls since `from` settle at exactly `want` (URLs through `android_open_url`). */
async function opens(core: PhoneHandle, from: number, want: string[], what: string) {
  await eventually(() => openCalls(core), (c) => c.length >= from + want.length, 2000);
  await sleep(250);
  assert.deepEqual((await openCalls(core)).slice(from), want.map((u) => `android_open_url ${u}`), what);
}

const F_SLOZKA = 'file:///Users/test/Podklady%20k%20v%C3%BDletu/';
const F_MAPA = 'file:///Users/test/mapa.pdf';
const F_JARO = 'file:///Users/test/Projekty/Jaro%202027/';

// ------------------------------------------------------------------------------------------------ FR-EDT-02 AC-28

test('fr_edt_02_ac28_file_links_are_text_on_the_phone', async ({ page }) => {
  const path = 'Pages/Odkazy na soubory.md';
  const text = fm('001', 'page', 'Odkazy na soubory', [], [
    'Kontrola: [web](https://example.com/kontrola).', '', `[podklady](${F_SLOZKA})`, '', `<${F_MAPA}>`, '', `Viz ${F_JARO}, strana 2.`, '',
  ].join('\n'));
  const core = await startTabs(page, { fixture: 'types', edit: (f) => { f[path] = text; }, route: `note/${path}` });
  await needTabs(page, 'Odkazy na soubory');
  const before = await fileStateOf(core);
  const body = await needBody(page);
  await must(linkNamed(body, 'web'), 'control: the https link is a link');
  assert.deepEqual((await body.getByRole('link').allInnerTexts()).map(flat), ['web'], 'no file: URL is a link');
  for (const t of ['podklady', F_MAPA, F_JARO]) {
    const r = await textRect(page, t);
    assert.ok(r, `"${t}" is shown as written`);
    await page.touchscreen.tap(r!.x + Math.min(r!.width / 2, 60), r!.y + Math.min(r!.height / 2, 10));
    await sleep(200);
    assert.equal(await mainName(page), 'Odkazy na soubory', `a tap on "${t}" stays on the note`);
  }
  assert.deepEqual(await openCalls(core), [], 'a tap calls neither open_external nor android_open_url');
  await tap(page, linkNamed(noteBody(page), 'web'), 'the https link');
  await opens(core, 0, ['https://example.com/kontrola'], 'control: the https link goes through android_open_url');
  await assertZeroWrites(core, before, 'opening and tapping');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-35, AC-36

const SRC = 'https://example.com/browse/ABC-1';
const A_URL = 'https://example.com/a';
const WEB = 'https://example.com/rozpocet';
const MISTO = `viz ${A_URL}, strana 2`;
const LONG = `https://example.com/velmi/${'dlouha-cesta/'.repeat(30)}konec`;
const V = 'Projekty/Výlet s odkazy.md';
const VF = 'Projekty/Výlet se soubory.md';
const VL = 'Projekty/Výlet s dlouhým odkazem.md';
const withLinks = (f: Record<string, string>) => {
  f[typeFile('projekt')] = `${f[typeFile('projekt')]}  - key: místo\n    name: Místo\n    type: text\n`;
  f[V] = fm('011', 'projekt', 'Výlet s odkazy', ['stav: Běží', `web: ${WEB}`, `místo: ${MISTO}`, `source: ${SRC}`], 'Tělo.\n');
  f[VF] = fm('013', 'projekt', 'Výlet se soubory', ['stav: Běží', 'místo: javascript:alert(1)', `source: ${F_SLOZKA}`], 'Tělo.\n');
  f[VL] = fm('014', 'projekt', 'Výlet s dlouhým odkazem', ['stav: Běží', `web: ${LONG}`, `místo: ${MISTO}`], 'Tělo.\n');
};

test('fr_edt_07_ac35_urls_on_the_phones_properties_tab', async ({ browser }) => {
  let page = await browser.newPage();
  let core = await startTabs(page, { fixture: 'types', edit: withLinks, route: `note/${V}` });
  await needTabs(page, 'Výlet s odkazy');
  const before = await fileStateOf(core);
  await tapTab(page, 'properties');
  for (const [key, url] of [['source', SRC], ['místo', A_URL], ['web', WEB]] as const) {
    const row = await must(propRow(page, key), `the row ${key}`);
    const l = await must(linkNamed(row, url), `${key}: a link named ${url}`);
    assert.equal(await row.getByRole('link').count(), 1, `${key}: one link`);
    assert.equal(await l.getAttribute('data-link-kind'), 'external', `${key}: external`);
    const n = (await openCalls(core)).length;
    await tap(page, l, `${key}: the link`);
    await opens(core, n, [url], `${key}: a tap goes through android_open_url, once`);
  }
  await assertZeroWrites(core, before, 'showing and tapping links');
  await page.close();

  page = await browser.newPage();
  core = await startTabs(page, { fixture: 'types', edit: withLinks, route: `note/${VF}` });
  await needTabs(page, 'Výlet se soubory');
  await tapTab(page, 'properties');
  const row = await must(propRow(page, 'source'), 'the row source');
  const name = await must(row.getByText('↗ Podklady k výletu', { exact: true }), 'source shows "↗ Podklady k výletu"');
  assert.equal(await row.getByRole('link').count(), 0, 'and is no link');
  assert.equal(await propRow(page, 'místo').getByRole('link').count(), 0, 'javascript: is no link');
  await tap(page, name, 'the folder\'s name');
  await opens(core, 0, [], 'a tap on it opens nothing');
  await page.close();
});

/** A point inside `field` where a tap doesn't hit a link, or null (scans the field's box, the right end first). */
async function besideLink(field: Locator): Promise<{ x: number; y: number } | null> {
  await field.scrollIntoViewIfNeeded();
  return field.evaluate((e) => {
    const r = e.getBoundingClientRect();
    for (let y = r.top + r.height / 2; y < r.bottom - 1; y += 4) for (let x = r.right - 4; x > r.left + 2; x -= 4) {
      const t = document.elementFromPoint(x, y);
      if (t && !t.closest('a, [role="link"], button')) return { x, y };
    }
    return null;
  });
}

/** The caret at the end of a focused field (the keys for it differ between engines). */
const caretToEnd = (field: Locator) => field.evaluate((e) => { const f = e as HTMLInputElement | HTMLTextAreaElement; f.setSelectionRange(f.value.length, f.value.length); });

test('fr_edt_07_ac36_a_linked_value_is_still_editable_on_the_phone', async ({ page }) => {
  const core = await startTabs(page, { fixture: 'types', edit: withLinks, route: `note/${VL}` });
  await needTabs(page, 'Výlet s dlouhým odkazem');
  const original = (await core.files())[nfc(VL)]!;
  await tapTab(page, 'properties');
  const field = (name: string) => panelOf(page, 'properties').getByRole('textbox', { name, exact: true });
  const focused = (f: Locator) => f.evaluate((e) => document.activeElement === e);
  for (const [name, key, value, url] of [['Web', 'web', LONG, LONG], ['Místo', 'místo', MISTO, A_URL]] as const) {
    const f = field(name);
    const l = await must(linkNamed(propRow(page, key), url), `${name}: its link`);
    await must(f, `${name}: keeps its textbox`);
    assert.equal(await f.inputValue(), value, `${name}: the textbox holds the whole value`);
    const pt = await besideLink(f);
    assert.ok(pt, `${name}: there is room beside the link to tap`);
    await page.touchscreen.tap(pt!.x, pt!.y);
    assert.equal(await eventually(() => focused(f), (x) => x, 1000), true, `${name}: a tap beside the link focuses the field`);
    assert.equal(await eventually(() => l.isVisible(), (v) => !v, 1000), false, `${name}: the focused field shows plain text`);
    assert.equal(await f.inputValue(), value, `${name}: the same text`);
    await f.evaluate((e) => (e as HTMLElement).blur());
    await must(l, `${name}: the link is back after leaving`);
  }
  await sleep(1500);
  assert.deepEqual(await openCalls(core), [], 'no tap beside a link opened it');
  assert.equal((await core.calls()).filter((c) => c.cmd === 'note_write').length, 0, 'leaving without a change writes nothing');
  const again = await besideLink(field('Místo'));
  assert.ok(again, 'Místo: room beside the link again');
  await page.touchscreen.tap(again!.x, again!.y);
  await caretToEnd(field('Místo'));
  await page.keyboard.type(' dole');
  await page.keyboard.press('Enter');
  const t = await eventually(async () => (await core.files())[nfc(VL)], (x) => !!x?.includes('dole'), 3000);
  await sleep(1300);
  assert.equal((await core.calls()).filter((c) => c.cmd === 'note_write').length, 1, 'one note_write');
  assert.equal(withoutModified(t), withoutModified(original.replace(`místo: ${MISTO}\n`, `místo: ${MISTO} dole\n`)), 'only místo (and modified) differs');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-58

const CAJ = VB('Kniha o čaji');
const TICHE = VB('Tiché město');
const U_CAJ = 'https://www.example.com/knihy/caj';
/** Book gains a Source column on `All Books` and on the view `Přečtené 2026`; two books get a URL in it. */
const tableVault = () => phoneVault((f) => {
  const put = (path: string, from: string, to: string) => { assert.ok(f[nfc(path)]?.includes(from), `setup: ${path} has ${from}`); f[nfc(path)] = f[nfc(path)]!.replace(from, to); };
  put(PH.book, 'columns: [author, rating, status, modified]', 'columns: [author, source, status, modified]');
  put('.tegg/queries/Přečtené 2026.yml', 'columns: [author, rating, finished]', 'columns: [author, source, finished]');
  put(CAJ, 'finished: 2026-06-19\n', `finished: 2026-06-19\nsource: ${U_CAJ}\n`);
  put(TICHE, 'finished: 2026-03-11\n', `finished: 2026-03-11\nsource: ${F_SLOZKA}\n`);
});
/** The table row of `path`. */
const rowOf = (page: Page, path: string) => main(page).getByRole('row').filter({ hasText: nfc(path.split('/').pop()!.replace(/\.md$/, '')) }).first();
/** Brings `loc` to the middle of the table's and the page's view. */
const centre = async (loc: Locator) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center' })); await sleep(200); };
/** The vertical extent around the middle of `link` where a tap hits it, and whether it stays inside its row. */
async function hitHeight(link: Locator): Promise<{ height: number; inRow: boolean }> {
  return link.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const row = e.closest('[role="row"], tr')!.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const hit = (y: number) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
    const mid = r.top + r.height / 2;
    if (!hit(mid)) return { height: 0, inRow: false };
    let top = mid, bottom = mid;
    while (hit(top - 0.5)) top -= 0.5;
    while (hit(bottom + 0.5)) bottom += 0.5;
    return { height: bottom - top, inRow: top >= row.top - 1 && bottom <= row.bottom + 1 };
  });
}

test('fr_qry_05_ac58_links_in_phone_tables', async ({ browser }) => {
  test.setTimeout(150_000);
  const vault = tableVault();
  for (const where of ['type page', 'view'] as const) {
    const page = await browser.newPage();
    const core = await startPhone(page, { route: 'type/book', vault });
    const before = await fileStateOf(core);
    const show = async () => {
      await must(main(page).getByRole('table'), `${where}: the table`, 5000);
      if (where === 'view') { await (await must(tab(page, 'Přečtené 2026'), 'the tab Přečtené 2026')).click(); await panelRowsAre(page, P26_ROWS); }
      await must(rowOf(page, CAJ), `${where}: the row Kniha o čaji`);
    };
    const isOn = async (name: string, what: string) => assert.equal(await eventually(() => mainName(page), (n) => n === name, 3000), name, `${where}: ${what}`);
    // The table comes back with the next tap's target where the last tap was: a pause, so the two aren't a double-tap (D-1674).
    const backToTable = async () => { await page.evaluate(() => (window as any).__TEGG_TEST__.systemBack()); await isOn('Books', 'Back shows the table'); await show(); await sleep(700); };
    await show();

    // an http(s) URL: android_open_url, the page stays
    const url = linkNamed(rowOf(page, CAJ), 'example.com/caj');
    await must(url, `${where}: the URL is a link "example.com/caj"`);
    await centre(url);
    assert.deepEqual([await url.getAttribute('data-link-kind'), await url.getAttribute('title')], ['external', U_CAJ], `${where}: external, the URL as the tooltip`);
    const uh = await hitHeight(url);
    assert.ok(uh.height >= 39.5 && uh.inRow, `${where}: the URL's hit area is at least 40 px high and stays in its row (${JSON.stringify(uh)})`);
    await tap(page, url, `${where}: the URL`);
    await opens(core, 0, [U_CAJ], `${where}: a tap on the URL goes through android_open_url, once`);
    await isOn('Books', 'the tap on the URL keeps the page');

    // a relation chip opens its object
    const chip = linkNamed(rowOf(page, CAJ), 'Marek Sova');
    await must(chip, `${where}: the relation chip is a link "Marek Sova"`);
    await centre(chip);
    const ch = await hitHeight(chip);
    assert.ok(ch.height >= 39.5 && ch.inRow, `${where}: the chip's hit area is at least 40 px high and stays in its row (${JSON.stringify(ch)})`);
    await tap(page, chip, `${where}: the chip`);
    await isOn('Marek Sova', 'a tap on the chip opens its object, not the row\'s');
    await backToTable();

    // a file: URL is text: a tap on it opens the row
    const name = await must(rowOf(page, TICHE).getByText('↗ Podklady k výletu', { exact: true }), `${where}: the file: value shows "↗ Podklady k výletu"`);
    assert.equal(await rowOf(page, TICHE).getByRole('link').filter({ hasText: 'Podklady' }).count(), 0, `${where}: and is no link`);
    await centre(name);
    await tap(page, name, `${where}: the folder's name`);
    await isOn('Tiché město', 'a tap on it opens the row\'s object');
    await backToTable();

    // anywhere else on the row: the row's object
    const other = await must(rowOf(page, CAJ).getByText(where === 'view' ? /19\. ?6\. ?2026/ : 'Read'), `${where}: another cell of the row`);
    await centre(other);
    const r = await rect(other);
    await page.touchscreen.tap(r!.x + r!.width / 2, r!.y + r!.height / 2);
    await isOn('Kniha o čaji', 'a tap elsewhere on the row opens the row\'s object');
    assert.deepEqual(await openCalls(core), [`android_open_url ${U_CAJ}`], `${where}: nothing else was opened outside`);
    await assertZeroWrites(core, before, where);
    await page.close();
  }
});
