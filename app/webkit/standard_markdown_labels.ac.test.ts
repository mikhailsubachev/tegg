// Slice SM-1, L5 (WebKit, fake core): FR-FMT-14 AC-7 (callout labels), AC-8 (mindmap labels), AC-9 (editing keeps the
// form) of docs/acceptance/standard-markdown.md; contract docs/contracts/standard-markdown.md §2, §5, §6, §7. Written
// from the ACs and the contract only (D-61). RT-52 ("looks like") is in standard-markdown-helpers.ts.
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  calloutTypeItem, calloutTypeItems, click, editorBody, eventually, figure, figures, fileWhen, flat, focusNode, layoutOf, layoutWhen, listBtn, main, mapArea,
  must, mustBeSaved, mustCaret, needFigure, needTree, noModified, openMm, radioRight, radioSpider, seen, sides, sleep, swap, treeItems, treeNames, vaultWrites, writes,
  type FakeCoreHandle,
} from './mindmap-helpers';
import { NOW, SM, WORDS, lookDiff, looks, original, smVault } from './standard-markdown-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const callouts = (page: Page) => main(page).locator('[data-callout]');
const open = (page: Page, path: string, readView = false) => openMm(page, path, { vault: smVault(), now: NOW, readView });

// ------------------------------------------------------------------------------------------------ AC-7

test('fr_fmt_14_ac7_callout_labels', async ({ page }) => {
  for (const readView of [true, false]) {
    const where = readView ? 'read view' : 'editor';
    const core = await open(page, SM.popisky, readView);
    const n = await eventually(() => callouts(page).count(), (c) => c === 52, 4000);
    assert.equal(n, 52, `${where}: 13 types, label and [!type], with and without a title`);
    const types = await callouts(page).evaluateAll((l) => l.map((e) => e.getAttribute('data-callout')));
    assert.deepEqual(types, WORDS.flatMap((w) => Array(4).fill(w.toLowerCase())), `${where}: each has its type`);
    await sleep(300);
    const l = await looks(callouts(page));
    assert.equal(l.length, 52, `${where}: no callout inside another`);
    const bad: string[] = [];
    for (let i = 0; i < 52; i += 2) {
      const d = lookDiff(l[i], l[i + 1]);
      if (d) bad.push(`${types[i]} ${i % 4 ? 'without' : 'with'} a title: ${d}`);
    }
    assert.deepEqual(bad, [], `${where}: each label looks like its [!type] form`);
    const first = flat(await callouts(page).first().innerText());
    assert.ok(first.includes('Žluťoučký nadpis') && !first.includes('Note:') && !first.includes('**'), `${where}: the title without the label: "${first}"`);
    assert.deepEqual(await vaultWrites(core), [], `${where}: nothing is written`);
  }
});

test('fr_fmt_14_ac7_near_misses_stay_quotes', async ({ page }) => {
  for (const readView of [true, false]) {
    const where = readView ? 'read view' : 'editor';
    await open(page, SM.citace, readView);
    const n = await eventually(() => callouts(page).count(), (c) => c === 1, 3000);
    assert.equal(n, 1, `${where}: only the real label is a callout`);
    assert.ok(flat(await callouts(page).first().innerText()).includes('Opravdový popisek'), `${where}: the one with the label Tip`);
    const quotes = (await main(page).locator('blockquote').evaluateAll((l) => l.filter((e) => !e.closest('[data-callout]')).map((e) => (e as HTMLElement).innerText))).map(flat);
    assert.deepEqual(quotes, ['Important tohle je jen citace s tučným začátkem.', 'Note: a a ještě něco', 'note: malé písmeno', 'Poznámka: české slovo'], `${where}: the others stay quotes`);
    const p = await must(main(page).locator('p').filter({ hasText: /^\s*Note: mimo citaci\s*$/ }), `${where}: the label outside a quote is a paragraph`);
    assert.equal(await p.evaluate((e) => !!e.closest('blockquote, [data-callout]')), false, `${where}: outside any quote`);
  }
});

// ------------------------------------------------------------------------------------------------ AC-8

/** Every node's box relative to the map area. */
async function boxes(fig: Locator): Promise<[string, number[]][]> {
  return mapArea(fig).first().evaluate((area) => {
    const a = area.getBoundingClientRect();
    return [...area.querySelectorAll('[role="treeitem"]')].map((e) => {
      const r = e.getBoundingClientRect();
      return [e.getAttribute('data-node') ?? '', [r.left - a.left + area.scrollLeft, r.top - a.top + area.scrollTop, r.width, r.height]] as [string, number[]];
    });
  });
}

test('fr_fmt_14_ac8_mindmap_labels', async ({ page }) => {
  for (const readView of [true, false]) {
    const where = readView ? 'read view' : 'editor';
    const core = await open(page, SM.mapy, readView);
    const n = await eventually(() => figures(page).count(), (c) => c === 4, 4000);
    assert.equal(n, 4, `${where}: two labelled maps and two old ones`);
    for (const [i, layout, what] of [[0, 'spider', 'the spider'], [2, 'right', 'the numbered list']] as const) {
      const [a, b] = [figures(page).nth(i), figures(page).nth(i + 1)];
      for (const f of [a, b]) await must(f.getByRole('tree'), `${where}: ${what}'s map`);
      assert.deepEqual([await layoutOf(a), await layoutOf(b)], [layout, layout], `${where}: ${what}: both are drawn as ${layout}`);
      const items = await treeItems(a);
      assert.equal(items.length, i === 0 ? 7 : 5, `${where}: ${what}: every item is a node`);
      assert.deepEqual(items, await treeItems(b), `${where}: ${what}: the same nodes as the old form`);
      assert.deepEqual(await sides(a), await sides(b), `${where}: ${what}: on the same sides`);
      const [ba, bb] = [await boxes(a), await boxes(b)];
      assert.deepEqual(ba.map((x) => x[0]), bb.map((x) => x[0]), `${where}: ${what}: the same boxes`);
      const off = ba.filter(([, box], k) => box.some((v, j) => Math.abs(v - bb[k][1][j]) > 1)).map(([id]) => id);
      assert.deepEqual(off, [], `${where}: ${what}: every box within 1 px of the old form's`);
    }
    // Several items at the top take the note's title as their root (contract §2).
    assert.deepEqual(await treeNames(figures(page).nth(2)), ['Mapy', 'Ráno', 'Snídaně', 'Vlak', 'Večer'], `${where}: the numbered map`);
    assert.ok(!(await main(page).innerText()).includes('Mindmap: spider'), `${where}: the label isn't shown as text`);
    assert.deepEqual(await vaultWrites(core), [], `${where}: nothing is written`);
  }
});

test('fr_fmt_14_ac8_near_misses_stay_paragraphs', async ({ page }) => {
  for (const readView of [true, false]) {
    const where = readView ? 'read view' : 'editor';
    await open(page, SM.nejsou, readView);
    const fig = await needFigure(page, null);
    assert.deepEqual(await treeNames(fig), ['Kořen', 'Větev'], `${where}: the real map`);
    assert.equal(await figures(page).count(), 1, `${where}: the only one`);
    for (const t of ['Mindmap', 'Mindmap a další text']) await must(main(page).locator('p').filter({ hasText: new RegExp(`^\\s*${t}\\s*$`) }), `${where}: "${t}" is a paragraph`);
    await must(main(page).locator('li').filter({ hasText: 'první položka' }), `${where}: its list stays a list`);
  }
});

// ------------------------------------------------------------------------------------------------ AC-9

/** Waits for exactly `want` (but `modified`) in `Úpravy.md`. */
async function saved(page: Page, core: FakeCoreHandle, want: string, what: string) {
  const t = await fileWhen(core, SM.upravy, (x) => noModified(x) === noModified(want));
  assert.equal(noModified(t), noModified(want), what);
  await mustBeSaved(page);
}

test('fr_fmt_14_ac9_edited_labels_keep_their_form_callout', async ({ page }) => {
  const core = await open(page, SM.upravy);
  const c = await must(callouts(page), 'the labelled callout');
  let want = original(SM.upravy);
  await mustCaret(c, 'Kam zajít', 'in the title');
  await page.keyboard.type(' dnes');
  want = swap(want, '> **Tip: Kam zajít**', '> **Tip: Kam zajít dnes**');
  await saved(page, core, want, 'a changed title rewrites the first line only');
  await mustCaret(c, 'Druhý odstavec', 'in the body');
  await page.keyboard.type(' navíc');
  want = swap(want, '> Druhý odstavec.', '> Druhý odstavec navíc.');
  await saved(page, core, want, 'a changed paragraph rewrites its line only');
  await calloutTypeItems(page);
  await click(calloutTypeItem(page, 'warning'), 'Callout type › Warning');
  want = swap(want, '> **Tip: ', '> **Warning: ');
  await saved(page, core, want, 'a changed type changes the word only (contract §7)');
  assert.equal(await callouts(page).first().getAttribute('data-callout'), 'warning', 'and is shown');
});

test('fr_fmt_14_ac9_edited_labels_keep_their_form_mindmap', async ({ page }) => {
  const core = await open(page, SM.upravy);
  const fig = await needFigure(page, null);
  await needTree(fig, null);
  let want = original(SM.upravy);

  await focusNode(fig, 'Muzeum');
  await page.keyboard.press('F2');
  await page.keyboard.type(' umění');
  await page.keyboard.press('Enter');
  want = swap(want, '  - Muzeum\n', '  - Muzeum umění\n');
  await saved(page, core, want, 'a changed node changes its line only');

  await focusNode(fig, 'Večer');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Návrat');
  await page.keyboard.press('Enter');
  want = swap(want, '  - Večer\n', '  - Večer\n  - Návrat\n');
  await saved(page, core, want, 'a new node adds its line only');

  await focusNode(fig, 'Muzeum umění');
  await page.keyboard.press('Alt+ArrowDown');
  want = swap(want, '  - Muzeum umění\n  - Oběd\n    - Svíčková\n', '  - Oběd\n    - Svíčková\n  - Muzeum umění\n');
  await saved(page, core, want, 'a moved node moves its line only');

  const n = (await writes(core)).length;
  await focusNode(fig, 'Oběd');
  await page.keyboard.press(' ');
  const folded = await eventually(() => treeNames(fig), (l) => !l.includes('Svíčková'), 2000);
  assert.ok(!folded.includes('Svíčková'), 'Space folds the node');
  await page.keyboard.press(' ');
  await sleep(1500);
  assert.equal((await writes(core)).length, n, 'folding writes nothing');

  await click(radioRight(fig), 'Branches to the right');
  want = swap(want, '**Mindmap: spider**', '**Mindmap**');
  await saved(page, core, want, 'the layout right takes the layout name away, nothing else (contract §7)');
  assert.equal(await layoutWhen(fig, 'right'), 'right', 'and is shown');
  await click(radioSpider(fig), 'Spider');
  want = swap(want, '**Mindmap**', '**Mindmap: spider**');
  await saved(page, core, want, 'the layout spider is written back into the label');

  await click(listBtn(fig), 'List');
  await mustCaret(fig.locator('li').filter({ hasText: 'Svíčková' }).last(), 'Svíčková', 'in the list');
  await page.keyboard.type(' s knedlíkem');
  want = swap(want, '    - Svíčková\n', '    - Svíčková s knedlíkem\n');
  await saved(page, core, want, 'an edit in the List view changes its line only');
  assert.ok(await seen(figure(page, null), 500), 'it is still a mindmap');
  assert.ok(await seen(editorBody(page), 500), 'in the editor');
});
