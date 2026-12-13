// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md RA25:
// - FR-SYN-04 AC-17 (L5p: `conflicts` lists the engine's rows with RA25's second lines; the app bar's `{count} notes
//   need a choice` and the Menu page's count equal the list's; the footer);
// - FR-SYN-04 AC-18 (L5p: `Keep` and `Move to trash` on D7 / D9 rows, `Keep this version` on a settings copy);
// - FR-SYN-03 AC-47 (L5p: an edit flushed before a run, then the banner `Changed outside Tegg` with
//   `phone.conflict.syncText`; `Keep mine`, `Keep theirs`, `Keep both`);
// FR-SYN-20 AC-4's L5p reload is in phone_sync_reload.ac.test.ts: it is AND-3's behaviour and passes before the build.
// Contract docs/contracts/android-sync.md §10.3 (`sync:flush`, `sync:conflict`), §12.1, §12.7, §13.2. Red-test readings
// (reported): `{time}` on a both-changed row is checked as the found time `12:00` in the Date & time setting's default;
// the conflict copies exist in the fake vault as the engine leaves them. Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  appBar, editorText, eventually, flat, main, mergeBanner, must, needBody, nfc, openMenu, setCaret, sleep, writeCalls,
} from './phone-helpers';
import { P, startSyncPhone, syncFake, syncVault, T, type SyncConflictDto } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const STAMP = '2026-10-14 12-00';
const FOUND = '2026-10-14T12:00:00+02:00';
const COPY = `Pages/Výlet (conflict ${STAMP}).md`;
const BEZ_COPY = `Pages/Bez id (conflict ${STAMP}).md`;
const PNG_COPY = `_attachments/mapa (conflict ${STAMP}).png`;
const PINS_COPY = `.tegg/conflicts/${STAMP}/pinned.yml`;
const ZAPIS = 'Pages/Zápis.md';
const ZAPIS_COPY = `Pages/Zápis (conflict ${STAMP}).md`;
const vylet = (line: string) => `---\nid: 01JBAN4000000000000000S001\ntype: page\ntitle: Výlet\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\n${line}\n`;

const vault = () => syncVault((files, bin) => {
  files[COPY] = vylet('Plán cesty z Macu.');
  files[BEZ_COPY] = `${files[P.bezId] ?? ''}Řádek z Macu.\n`;
  bin[PNG_COPY] = bin[P.png];
  files[PINS_COPY] = `${files[P.pins] ?? ''}  - query: Mac\n`;
  files[ZAPIS] = 'Zápis A.\n';
  files[ZAPIS_COPY] = 'Zápis B.\n';
  files['Pages/Smazaná na Macu.md'] = 'Upraveno na telefonu.\n';
  files['Pages/Smazaná tady.md'] = 'Upraveno na Macu.\n';
});
/** AC-17's seven rows: D5 on Výlet, Bez id, pinned.yml and mapa.png; D7; D9; AC-5's duplicate. */
const ROWS: SyncConflictDto[] = [
  { kind: 'both', path: P.vylet, copy: COPY, foundAt: FOUND },
  { kind: 'both', path: P.bezId, copy: BEZ_COPY, foundAt: FOUND },
  { kind: 'settings', path: P.pins, copy: PINS_COPY, foundAt: FOUND },
  { kind: 'both', path: P.png, copy: PNG_COPY, foundAt: FOUND },
  { kind: 'deletedHere', path: 'Pages/Smazaná tady.md', copy: null, foundAt: FOUND },
  { kind: 'deletedElsewhere', path: 'Pages/Smazaná na Macu.md', copy: null, foundAt: FOUND },
  { kind: 'both', path: ZAPIS, copy: ZAPIS_COPY, foundAt: FOUND },
];
const bodyText = async (page: Page) => flat(await page.locator('body').innerText());
const has = async (page: Page, s: string, ms = 3000) => (await eventually(() => bodyText(page), (t) => t.includes(nfc(s)), ms)).includes(nfc(s));

// ------------------------------------------------------------------------------------------------ FR-SYN-04 AC-17 (L5p)

test('fr_syn_04_ac17_every_sync_pair_is_listed', async ({ page }) => {
  await startSyncPhone(page, { vault: vault(), route: 'inbox', sync: syncFake({ conflicts: ROWS }) });
  const d = await openMenu(page);
  const entry = await must(d.locator('[data-command="goto.conflicts"]'), 'the Menu page\'s entry Conflicts');
  assert.match(flat(await entry.innerText()), /Conflicts\s*7$/, 'the Menu page\'s Conflicts count is 7');
  await entry.click();
  assert.ok(await eventually(async () => flat(await appBar(page).innerText()), (t) => t.includes(T.conflictsCount(7)), 3000).then((t) => t.includes(T.conflictsCount(7))), `the app bar: "${T.conflictsCount(7)}"`);
  const list = await must(main(page).getByRole('list', { name: 'Conflicts' }), 'list "Conflicts"');
  const rows = (await list.getByRole('listitem').allInnerTexts()).map(flat);
  assert.equal(rows.length, 7, `seven rows: ${rows.join(' | ')}`);
  assert.equal(rows.filter((r) => /Changed on this phone and elsewhere · .*12[:.]00/.test(r)).length, 4, 'four both-changed rows with the time they were found');
  assert.equal(rows.filter((r) => r.includes(T.settings)).length, 1, `one "${T.settings}" row`);
  assert.equal(rows.filter((r) => r.includes(T.deletedHere)).length, 1, `one "${T.deletedHere}" row`);
  assert.equal(rows.filter((r) => r.includes(T.deletedElsewhere)).length, 1, `one "${T.deletedElsewhere}" row`);
  assert.ok(await has(page, T.footer), `the footer "${T.footer}"`);
  assert.equal(rows.filter((r) => /\b(Mac|Android|Pixel|iPhone|device)\b/i.test(r.replace(/Smazaná na Macu/g, ''))).length, 0, 'no row text names a device (D-2510)');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-04 AC-18 (L5p)

test('fr_syn_04_ac18_resolving_sync_conflicts', async ({ page }) => {
  const core = await startSyncPhone(page, { vault: vault(), route: 'conflicts', sync: syncFake({ conflicts: ROWS }) });
  const list = await must(main(page).getByRole('list', { name: 'Conflicts' }), 'list "Conflicts"', 5000);
  // D9: Keep → sync_conflict_keep { path }
  const d9 = list.getByRole('listitem').filter({ hasText: 'Smazaná na Macu' }).first();
  await (await must(d9.locator('[data-command^="phone.conflict.keepFile:"]'), 'Keep (phone.conflict.keepFile:<n>)')).click();
  const keep = await eventually(async () => (await core.syncCalls()).filter((c) => c.cmd === 'sync_conflict_keep').map((c) => c.args), (x) => x.length > 0, 2000);
  assert.deepEqual(keep, [{ path: 'Pages/Smazaná na Macu.md' }], 'Keep: sync_conflict_keep { path } (Keep::Row)');
  assert.equal(await eventually(() => list.getByRole('listitem').filter({ hasText: 'Smazaná na Macu' }).count(), (n) => n === 0, 2000), 0, 'the row goes');
  // D7: Move to trash → object_trash with the file's version as base
  const d7 = list.getByRole('listitem').filter({ hasText: 'Smazaná tady' }).first();
  const n = (await core.calls()).length;
  await (await must(d7.locator('[data-command^="phone.conflict.trashFile:"]'), 'Move to trash (phone.conflict.trashFile:<n>)')).click();
  const trash = await eventually(async () => (await core.calls()).slice(n).filter((c) => c.cmd === 'object_trash').map((c) => c.args as any), (x) => x.length > 0, 2000);
  assert.equal(trash.length, 1, 'one object_trash');
  assert.equal(nfc(String(trash[0]?.path ?? '')), 'Pages/Smazaná tady.md', 'object_trash on the file');
  assert.ok(trash[0]?.base, 'with the file\'s version as base');
  // the settings row: Keep this version on the copy → sync_conflict_keep { path: copy, version: 'copy' }
  const set = list.getByRole('listitem').filter({ hasText: T.settings }).first();
  await set.click();
  const keepCopy = await must(page.getByRole('button', { name: 'Keep this version' }).last(), 'Keep this version (the copy)');
  await keepCopy.click();
  const calls = await eventually(async () => (await core.syncCalls()).filter((c) => c.cmd === 'sync_conflict_keep').map((c) => c.args), (x) => x.length > 1, 2000);
  assert.deepEqual(calls[1], { path: PINS_COPY, version: 'copy' }, 'the settings copy kept: sync_conflict_keep { path: copy, version: "copy" }');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-03 AC-47 (L5p)

test('fr_syn_03_ac47_open_note_when_both_changed', async ({ page }) => {
  for (const choice of ['Keep mine', 'Keep theirs', 'Keep both'] as const) {
    const p = choice === 'Keep mine' ? page : await page.context().newPage();
    const core = await startSyncPhone(p, { vault: vault(), route: `note/${P.vylet}` });
    await needBody(p, 'Výlet');
    await setCaret(p, 'Plán cesty.', 'end');
    await p.keyboard.type(' Vlakem.');
    await sleep(100);
    const n = (await core.calls()).length;
    // the run first flushes the edit (one note_write), then writes the copy
    const r = await core.run('full', {
      before: async () => {
        await core.setFile(COPY, vylet('Plán cesty z Macu.'), { silent: true });
        await core.emitSync('sync:conflict', { path: P.vylet, copy: COPY, kind: 'both' });
      },
    });
    assert.equal(r.flushed, true, `${choice}: the page answers sync:flush`);
    const writes = await writeCalls(core, n);
    assert.deepEqual(writes.filter((w) => w.cmd === 'note_write'), [{ cmd: 'note_write', path: P.vylet }], `${choice}: the flush is one note_write of Výlet`);
    const flushAt = (await core.calls()).slice(n).find((c) => c.cmd === 'sync_signal' && (c.args as any)?.signal === 'flushed');
    const writeAt = (await core.calls()).slice(n).find((c) => c.cmd === 'note_write');
    assert.ok(flushAt && writeAt && (writeAt.endSeq ?? 0) <= (flushAt.seq ?? 0), `${choice}: the write ends before the page says flushed`);
    const banner = await must(mergeBanner(p), `${choice}: the banner "Changed outside Tegg" within 2 s`, 2000);
    assert.ok(flat(await banner.innerText()).includes(T.syncText), `${choice}: "${T.syncText}"`);
    const m = (await core.calls()).length;
    await (await must(banner.getByRole('button', { name: choice, exact: true }), choice)).click();
    await sleep(600);
    const after = (await core.calls()).slice(m).map((c) => ({ cmd: c.cmd, path: nfc(String((c.args as any)?.path ?? '')) })).filter((c) => ['note_write', 'object_trash', 'sync_conflict_keep'].includes(c.cmd));
    if (choice === 'Keep mine') assert.deepEqual(after, [{ cmd: 'object_trash', path: COPY }], 'Keep mine: the copy goes to .trash/');
    if (choice === 'Keep theirs') {
      assert.deepEqual(after, [{ cmd: 'note_write', path: P.vylet }, { cmd: 'object_trash', path: COPY }], 'Keep theirs: the copy\'s text into Výlet, then the copy to .trash/');
      assert.ok(((await editorText(p)) ?? '').includes('Plán cesty z Macu.'), 'Keep theirs: Výlet shows the other version');
    }
    if (choice === 'Keep both') {
      assert.deepEqual(after, [], 'Keep both: nothing is written or trashed');
      assert.equal(await mergeBanner(p).count(), 0, 'Keep both: the banner closes');
    }
    if (p !== page) await p.close();
  }
});
