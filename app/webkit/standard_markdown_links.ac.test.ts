// Slice SM-1, L5 (WebKit, fake core): FR-FMT-14 AC-3 (links to days), AC-5 (images), AC-6 (PDF links) of
// docs/acceptance/standard-markdown.md; contract docs/contracts/standard-markdown.md §3, §5, §6. Written from the ACs
// and the contract only (D-61). Readings (reported): RT-50 "opens the PDF" inside a sentence = the PDF's object page,
// as the card does (trash-media.md R77), not macOS Preview; RT-51 and RT-52 are in standard-markdown-helpers.ts.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { setPreviewMode } from '../ui/test/fake-core';
import { virtualMarker } from './daily-helpers';
import {
  callsOf, click, editorBody, fileWhen, main, must, mustBeOn, mustBeSaved, mustCaret, noModified, openMm, seen, sleep, swap, vaultWrites, watchNetwork, writes,
} from './mindmap-helpers';
import { pdfCard } from './trash-media-helpers';
import { NOW, SM, checkImages, lookDiff, looks, original, smVault } from './standard-markdown-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const off = setPreviewMode('off');

test('fr_fmt_14_ac3_relative_day_links', async ({ page }) => {
  for (const readView of [true, false]) {
    const where = readView ? 'read view' : 'editor';
    for (const [text, day, kind] of [['čtvrtek', '2026-10-15', 'daily'], ['pátek', '2026-10-16', 'date-missing']] as const) {
      const core = await openMm(page, SM.dny, { ...off, vault: smVault(), now: NOW, readView });
      const scope = readView ? main(page) : editorBody(page);
      const link = await must(scope.locator('a, [role="link"], [data-link-kind]').filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) }), `${where}: the link "${text}"`);
      if (readView) {
        assert.equal(await link.getAttribute('data-link-kind'), kind, `${where}: "${text}" is a ${kind} link`);
        if (kind === 'date-missing') {
          const wiki = await must(scope.locator('[data-link-kind]').filter({ hasText: /^\s*2026-10-16\s*$/ }), `${where}: [[2026-10-16]]`);
          assert.equal(await wiki.getAttribute('data-link-kind'), kind, `${where}: as [[2026-10-16]] is`);
        }
      }
      await click(link, `${where}: "${text}"`);
      await mustBeOn(page, day, `${where}: a click on "${text}" opens the day`);
      assert.equal(await seen(virtualMarker(page), kind === 'date-missing' ? 2000 : 300), kind === 'date-missing', `${where}: ${day} ${kind === 'date-missing' ? 'has no file yet' : 'is the existing note'}`);
      if (kind === 'daily') assert.ok((await main(page).innerText()).includes('Zápis ze čtvrtka.'), `${where}: with its text`);
      assert.deepEqual(await vaultWrites(core), [], `${where}: opening writes nothing`);
    }
  }
});

test('fr_fmt_14_ac5_standard_images_are_shown', async ({ page }) => {
  const hits = watchNetwork(page);
  const core = await openMm(page, SM.obrazky, { vault: smVault(), now: NOW, readView: true });
  await checkImages(main(page), 'read view');
  await sleep(500);
  assert.deepEqual(hits, [], 'no request leaves the Mac (NFR-SEC-01)');
  assert.deepEqual(await vaultWrites(core), [], 'showing writes nothing');
});

test('fr_fmt_14_ac5_standard_images_in_the_editor_open_their_object', async ({ page }) => {
  const hits = watchNetwork(page);
  const core = await openMm(page, SM.obrazky, { vault: smVault(), now: NOW, panel: true });
  await checkImages(editorBody(page), 'editor');
  assert.deepEqual(await vaultWrites(core), [], 'showing writes nothing');
  // Typing beside an inline picture keeps the picture's source bytes (contract §6).
  await mustCaret(editorBody(page), 'vpravo', 'in the line with the picture');
  await page.keyboard.type(' dole');
  const want = swap(original(SM.obrazky), ' vpravo.', ' vpravo dole.');
  const t = await fileWhen(core, SM.obrazky, (x) => noModified(x) === noModified(want));
  assert.equal(noModified(t), noModified(want), 'only the typed word changes');
  await mustBeSaved(page);
  for (const [name, what] of [['Věž celá', 'alone in its paragraph'], ['Věž v řádku', 'inside a line']]) {
    if (what === 'inside a line') await openMm(page, SM.obrazky, { vault: smVault(), now: NOW, panel: true });
    await (await must(editorBody(page).getByRole('img', { name, exact: true }), `the picture ${what}`)).dblclick();
    await mustBeOn(page, 'Věž', `a double-click on the picture ${what} opens its image object`);
    await must(page.getByRole('tabpanel', { name: 'Backlinks' }).getByRole('article', { name: 'Obrázky', exact: true }), 'its Backlinks list the note');
  }
  assert.deepEqual(hits, [], 'no request leaves the Mac (NFR-SEC-01)');
});

test('fr_fmt_14_ac6_standard_pdf_links', async ({ page }) => {
  for (const readView of [true, false]) {
    const where = readView ? 'read view' : 'editor';
    const core = await openMm(page, SM.rozpocty, { ...off, vault: smVault(), now: NOW, readView });
    const cards = pdfCard(main(page), 'Rozpočet akce');
    await must(cards, `${where}: the card of ![[Rozpočet akce.pdf]]`);
    await sleep(300);
    const l = await looks(cards);
    assert.equal(l.length, 2, `${where}: the link alone in its paragraph is a card too`);
    assert.equal(lookDiff(l[0], l[1]), null, `${where}: both cards look the same`);
    await click(cards.last(), `${where}: the link's card`);
    await mustBeOn(page, 'Rozpočet akce', `${where}: a click on the card opens the PDF object`);

    const again = await openMm(page, SM.rozpocty, { ...off, vault: smVault(), now: NOW, readView });
    const link = await must(main(page).getByRole('link', { name: 'tabulce nákladů', exact: true }), `${where}: the link inside the sentence`);
    await click(link, `${where}: "tabulce nákladů"`);
    await mustBeOn(page, 'Rozpočet akce', `${where}: a click inside the sentence opens the PDF`);
    for (const c of [core, again]) {
      assert.deepEqual(await callsOf(c, 'open_external'), [], `${where}: not opened as a web address`);
      assert.deepEqual(await writes(c), [], `${where}: nothing is written`);
    }
  }
});
