// Slice SM-1, L5 (WebKit, fake core): FR-FMT-14 AC-10 (a note saved by Google Docs) of
// docs/acceptance/standard-markdown.md; contract docs/contracts/standard-markdown.md §1. The expected bytes (`CLEAN`)
// are written by hand from the contract's rules. Written from the ACs and the contract only (D-61). Readings
// (reported): RT-53 a conflict compares the two cleaned texts, so Docs' own additions are never shown as differences;
// RT-54 the captured files are compared with their `before` files by the text, links and blocks the read view shows.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { compareRegion, mergeDialog } from './editor-helpers';
import { frame, sourceRegion, TOGGLE_SOURCE } from './embeds-helpers';
import {
  absent, editorBody, eventually, fileText, fileWhen, flat, gotoNote, main, must, mustBeSaved, mustCaret, noModified, openMm, sleep, startMm, swap,
  vaultWrites, writes, type FakeCoreHandle,
} from './mindmap-helpers';
import { CLEAN, NOW, SM, captured, checkDocsNote, original, smVault } from './standard-markdown-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const open = (page: Page, path: string = SM.docs) => openMm(page, path, { vault: smVault(), now: NOW });
const EDITED = swap(CLEAN, 'Obyčejná věta.', 'Obyčejná věta navíc.');
async function typeInNote(page: Page) {
  await mustCaret(editorBody(page), 'Obyčejná věta', 'in the first paragraph');
  await page.keyboard.type(' navíc');
}

test('fr_fmt_14_ac10_docs_saved_note_reads_whole', async ({ page }) => {
  const core = await open(page);
  await checkDocsNote(page, editorBody(page), 'editor');
  await page.keyboard.press(TOGGLE_SOURCE);
  const src = (await (await must(sourceRegion(page), 'the source view')).innerText()).normalize('NFC');
  for (const line of ['můj_klíč: a_b', 'zdroj: "[[Telč]]"', 'Odkaz [[Telč]] a štítek #cesta_dolů, ==důležitý den== konec.']) assert.ok(src.includes(line), `the source view shows the cleaned text: ${line}`);
  assert.ok(!src.includes('\\'), 'and no backslash of Docs');
  await page.keyboard.press(TOGGLE_SOURCE);
  await must(editorBody(page), 'the editor again');
  await gotoNote(page, 'Telč');
  await sleep(1500);
  assert.deepEqual(await vaultWrites(core), [], 'opening and leaving it writes nothing');
  assert.equal(await fileText(core, SM.docs), original(SM.docs), 'the file keeps every byte');
});

test('fr_fmt_14_ac10_the_first_edit_writes_the_cleaned_note_once', async ({ page }) => {
  const core = await open(page);
  await must(editorBody(page), 'the editor');
  const base = await core.version(SM.docs);
  await typeInNote(page);
  const t = await fileWhen(core, SM.docs, (x) => x !== original(SM.docs));
  await mustBeSaved(page);
  await sleep(1500);
  assert.equal(noModified(t), noModified(EDITED), 'the note without Docs\' additions, the edit included');
  const w = await writes(core);
  assert.equal(w.length, 1, 'in one write');
  assert.deepEqual((w[0].args as any)?.base, base, 'against the version of the file itself');
  assert.equal(w[0].ok, true, 'accepted');
  // It reads the same afterwards and isn't written again.
  await gotoNote(page, 'Telč');
  await gotoNote(page, 'Výlet z Dokumentů');
  await checkDocsNote(page, editorBody(page), 'reopened');
  await sleep(1200);
  assert.equal((await writes(core)).length, 1, 'no further write');
});

// What the read view shows of a captured file. `before` and `docs` differ by the typed ` EDITED` and, in header-values,
// by text escaped by hand (D-3161), which is put in one form here.
async function shown(page: Page, text: string): Promise<{ core: FakeCoreHandle; read: () => Promise<{ text: string; links: string[]; callouts: string[]; maps: number }> }> {
  const path = 'Pages/Zachycená.md';
  const core = await startMm(page, { vault: smVault((f) => { f[path] = text; }), at: path, now: NOW, readView: true });
  const one = (s: string) => flat(s).replace(' EDITED', '').replace('[[not a link]]', 'not a link').replace('==not==', 'not').replace('\\#no', '#no');
  const read = async () => {
    const art = main(page).getByRole('article').first();
    if (!(await art.count())) return { text: '', links: [], callouts: [], maps: 0 };
    const links = (await art.locator('[data-link-kind]').allInnerTexts()).map(flat).filter((l) => l !== 'not a link');
    return {
      text: one(await art.innerText()), links,
      callouts: await art.locator('[data-callout]:not([data-mindmap])').evaluateAll((l) => l.map((e) => e.getAttribute('data-callout') ?? '')),
      maps: await art.locator('[data-mindmap]').count(),
    };
  };
  return { core, read };
}

for (const [name, callouts, maps] of [
  ['standard-forms', ['note', 'warning'], 1],
  ['standard-forms-2', ['note', 'tip', 'warning', 'note', 'note'], 2],
  ['header-values', ['note'], 0],
] as [string, string[], number][]) {
  test(`fr_fmt_14_ac10_captured_${name.replace(/-/g, '_')}_shows_the_same_as_before`, async ({ page }) => {
    const b = await shown(page, captured(name, 'before'));
    const want = await eventually(b.read, (s) => s.callouts.length === callouts.length && s.maps === maps, 4000);
    assert.deepEqual([want.callouts, want.maps], [callouts, maps], 'the file before Docs: its callouts and maps');
    const docs = captured(name, 'docs');
    const d = await shown(page, docs);
    const got = await eventually(d.read, (s) => JSON.stringify(s) === JSON.stringify(want), 4000);
    assert.deepEqual(got, want, 'the file Docs saved shows the same');
    await sleep(1200);
    assert.deepEqual(await vaultWrites(d.core), [], 'opening it writes nothing');
    assert.equal(await fileText(d.core, 'Pages/Zachycená.md'), docs, 'the file keeps every byte');
  });
}

// ------------------------------------------------------------------------------------------------ conflicts

const THEIRS = () => swap(original(SM.docs), 'Poslední řádek.', 'Poslední řádek z Dokumentů.');
async function conflict(page: Page): Promise<FakeCoreHandle> {
  const core = await open(page);
  await must(editorBody(page), 'the editor');
  await core.setFile(SM.docs, THEIRS(), { silent: true });
  await typeInNote(page);
  await must(mergeDialog(page), 'the dialog "Note changed outside Tegg"', 4000);
  assert.equal(await fileText(core, SM.docs), THEIRS(), 'the save didn\'t overwrite the change from Docs');
  return core;
}

test('fr_fmt_14_ac10_a_conflict_compares_the_cleaned_texts', async ({ page }) => {
  const core = await conflict(page);
  await mergeDialog(page).getByRole('button', { name: 'Compare', exact: true }).click();
  const r = await must(compareRegion(page), 'region "Compare versions"');
  const text = (await r.innerText()).normalize('NFC');
  assert.ok(!text.includes('\\'), 'neither side shows a backslash of Docs');
  assert.ok(text.includes('Poslední řádek z Dokumentů.') && text.includes('Obyčejná věta navíc.'), 'both changes are shown');
  const changed = (await r.locator('[data-diff="changed"]').allInnerTexts()).map(flat).filter((l) => l !== '' && !l.includes('modified:'));
  assert.ok(changed.length > 0, 'the differing lines are marked');
  assert.deepEqual(changed.filter((l) => !/Obyčejná věta|Poslední řádek/.test(l)), [], 'and only those');
  const base = await core.version(SM.docs);
  const n = (await writes(core)).length;
  await page.getByRole('button', { name: 'Keep mine', exact: true }).first().click();
  const w = await eventually(async () => (await writes(core)).slice(n), (x) => x.length > 0);
  await sleep(1200);
  assert.equal((await writes(core)).length, n + 1, 'Keep mine is one write');
  assert.deepEqual((w[0].args as any)?.base, base, 'against the version on disk');
  assert.equal(noModified(await fileText(core, SM.docs)), noModified(EDITED), 'of the cleaned note with the edit');
});

test('fr_fmt_14_ac10_keep_theirs_and_a_reload_show_the_cleaned_text', async ({ page }) => {
  const core = await conflict(page);
  const n = (await writes(core)).length;
  await mergeDialog(page).getByRole('button', { name: 'Keep theirs', exact: true }).click();
  assert.ok(await absent(mergeDialog(page)), 'the dialog closes');
  const has = async (s: string) => (await eventually(() => editorBody(page).first().innerText().catch(() => ''), (t) => t.normalize('NFC').includes(s), 3000)).normalize('NFC');
  let t = await has('Poslední řádek z Dokumentů.');
  assert.ok(t.includes('Poslední řádek z Dokumentů.') && !t.includes('navíc'), 'the version from Docs is shown');
  await checkDocsNote(page, editorBody(page), 'Keep theirs');
  // Another change from Docs while nothing is unsaved: the note reloads, cleaned again.
  const next = swap(original(SM.docs), 'Poslední řádek.', 'Poslední řádek podruhé.');
  await core.setFile(SM.docs, next);
  t = await has('Poslední řádek podruhé.');
  assert.ok(t.includes('Poslední řádek podruhé.'), 'the new version is shown');
  await checkDocsNote(page, editorBody(page), 'reloaded');
  await sleep(1200);
  assert.equal((await writes(core)).length, n, 'nothing is written');
  assert.equal(await fileText(core, SM.docs), next, 'the file keeps the bytes from Docs');
});

// ------------------------------------------------------------------------------------------------ embeds

test('fr_fmt_14_ac10_an_embedded_docs_note_is_cleaned_too', async ({ page }) => {
  const core = await open(page, SM.hostitel);
  const f = await must(frame(main(page), 'Výlet z Dokumentů'), 'the embedded note', 5000);
  await checkDocsNote(page, f, 'embed');
  assert.deepEqual(await vaultWrites(core), [], 'showing it writes nothing');
  const base = await core.version(SM.docs);
  await mustCaret(f, 'Obyčejná věta', 'in the embed');
  await page.keyboard.type(' navíc');
  const t = await fileWhen(core, SM.docs, (x) => x !== original(SM.docs));
  await sleep(1500);
  assert.equal(noModified(t), noModified(EDITED), 'an edit in the embed writes the cleaned note');
  const w = await writes(core);
  assert.equal(w.length, 1, 'in one write');
  assert.deepEqual((w[0].args as any)?.base, base, 'against the version of the file itself');
  assert.equal(await fileText(core, SM.hostitel), original(SM.hostitel), 'the host note is unchanged');
});
