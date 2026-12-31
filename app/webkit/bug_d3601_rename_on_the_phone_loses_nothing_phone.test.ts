// QA review of D-3601 (renaming a note on the phone; qa/reviews/phone-rename-build.md), each finding with its regression
// test. L5p (phone-webkit, phone-chromium). Contract docs/contracts/android-sync.md §27.
// - B1 (FR-EDT-08 AC-7): text typed while the rename runs was dropped when the note was left before the rename's end.
// - M1 (NFR-REL-02): an edit Drive brought just before the commit was overwritten by the renamed note's next save.
// - M3 (FR-LNK-03): a refused Finish or Undo of an interrupted rename took its banner away.
// - M4 (FR-EDT-08 AC-17): edits kept in the background during a rename stayed at the note's old path.
// - M5: an interrupted rename was offered before the vault's first run had finished.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { absent } from './helpers';
import { VAULT_PATH, barButton, eventually, mergeBanner, must, needBody, nfc, setCaret, sleep, systemBack, tap, titleField, visibility, type RecoveryDto } from './phone-helpers';
import { ime } from './phone-ime';
import { P, startSyncPhone, syncFake, syncVault, type SyncHandle } from './phone-sync';
import { needTabs, routeNow } from './phone-tabs-helpers';
import { callsOf, fileEventually } from './rename-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const RIP = 'Pages/Cesta na Říp.md';

async function open(page: Page, o: Record<string, unknown> = {}): Promise<SyncHandle> {
  const core = await startSyncPhone(page, { vault: syncVault(), route: `note/${P.vylet}`, ...o });
  await needTabs(page, P.vylet);
  return core;
}
async function typeTitle(page: Page, title: string) {
  const f = await must(titleField(page), 'the textbox "Title"', 4000);
  await tap(page, f, 'the textbox "Title"');
  await f.evaluate((e) => { if (e instanceof HTMLTextAreaElement || e instanceof HTMLInputElement) e.select(); else getSelection()!.selectAllChildren(e); });
  await ime(page, [{ text: title }]);
}
const enter = (page: Page) => ime(page, [{ enter: true, via: '229' }]);

for (const how of ['Back', 'Search', 'Search at once'] as const) {
  test(`bug_d3601_fr_edt_08_text_typed_during_a_rename_survives_leaving_by_${how.toLowerCase().replace(/ /g, '_')}`, async ({ page }) => {
    const core = await open(page);
    await needBody(page);
    const release = await core.holdJob('writing');
    await typeTitle(page, 'Cesta na Říp');
    await enter(page);
    await ime(page, [{ text: 'Hned. ' }]);
    if (how !== 'Search at once') await eventually(() => callsOf(core, 'note_rename'), (c) => c.length === 1, 3000);
    if (how === 'Back') await systemBack(page); else await tap(page, barButton(page, 'Search'), 'Search');
    await sleep(700); // fixed-wait: the rename is still held, as a job with many links runs on after the tap
    await release();
    const text = await fileEventually(core, RIP, (t) => (t ?? '').includes('Hned.'), 5000);
    assert.ok((text ?? '').includes('Hned. Plán cesty.'), `the text typed during the rename is in the renamed note: ${text}`);
    assert.match(text ?? '', /^title: Cesta na Říp\s*$/m, 'with the new title');
    assert.equal((await core.files())[P.vylet], undefined, 'nothing is written at the old path');
    if (how !== 'Back') assert.equal(await eventually(() => routeNow(page, core), (r) => r === 'search', 3000), 'search', 'the page is left in the end');
  });
}

test('bug_d3601_fr_edt_08_leaving_a_saved_note_does_not_wait_for_its_rename', async ({ page }) => {
  const core = await open(page);
  await needBody(page);
  const release = await core.holdJob('writing');
  await typeTitle(page, 'Cesta na Říp');
  await enter(page);
  await eventually(() => callsOf(core, 'note_rename'), (c) => c.length === 1, 3000);
  await tap(page, barButton(page, 'Search'), 'Search');
  assert.equal(await eventually(() => routeNow(page, core), (r) => r === 'search', 2000), 'search', 'Search opens while the rename runs');
  await release();
  assert.ok(await fileEventually(core, RIP, (t) => t !== undefined, 5000), 'the rename ends on its own');
});

test('bug_d3601_nfr_rel_02_an_edit_from_drive_before_the_commit_is_not_overwritten', async ({ page }) => {
  const core = await open(page);
  await needBody(page);
  await core.writeControl({ hold: true });
  await typeTitle(page, 'Cesta na Říp');
  const drive = (await core.files())[P.vylet]!.replace('Plán cesty.', 'Plán cesty. Z Macu.');
  await core.setFile(P.vylet, drive, { silent: true }); // the watcher hasn't told the page yet
  await enter(page);
  await core.writeControl({ hold: false });
  await core.release();
  await must(mergeBanner(page), 'the merge banner', 5000);
  await sleep(600); // fixed-wait: no rename and no write may follow under the banner
  assert.deepEqual(await callsOf(core, 'note_rename'), [], 'nothing is renamed under the merge banner');
  assert.equal((await core.files())[P.vylet], drive, 'the edit from Drive is on disk, untouched');
});

// QA review of the 0.25.0 release set (B2): the same with the title autosaved already, so the commit has nothing to save
// that would find the other edit.
test('bug_d3601_nfr_rel_02_an_edit_from_drive_after_the_title_was_saved_is_not_overwritten', async ({ page }) => {
  const core = await open(page);
  await needBody(page);
  await typeTitle(page, 'Cesta na Říp');
  const saved = await fileEventually(core, P.vylet, (t) => /^title: Cesta na Říp\s*$/m.test(t ?? ''), 3000);
  assert.match(saved ?? '', /^title: Cesta na Říp\s*$/m, 'the typed title is saved before the commit');
  await must(page.getByRole('status', { name: 'Save state' }).filter({ hasText: 'Saved' }).first(), 'Saved', 3000);
  const drive = saved!.replace('Plán cesty.', 'Plán cesty. Z Macu.');
  assert.notEqual(drive, saved, 'the edit from Drive changes the body');
  await core.setFile(P.vylet, drive, { silent: true }); // the watcher hasn't told the page yet
  await enter(page);
  await must(mergeBanner(page), 'the merge banner', 5000);
  await sleep(600); // fixed-wait: no rename and no write may follow under the banner
  assert.deepEqual(await callsOf(core, 'note_rename'), [], 'nothing is renamed under the merge banner');
  assert.equal((await core.files())[P.vylet], drive, 'the edit from Drive is on disk, untouched');
});

test('bug_d3601_fr_edt_08_edits_kept_in_the_background_follow_the_rename', async ({ page }) => {
  const core = await open(page);
  await needBody(page);
  const release = await core.holdJob('writing');
  await typeTitle(page, 'Cesta na Říp');
  await enter(page);
  await eventually(() => callsOf(core, 'note_rename'), (c) => c.length === 1, 3000);
  await ime(page, [{ text: 'Hned. ' }]);
  await visibility(page, 'hidden');
  const kept = await eventually(() => core.recoveries(), (r) => r.length === 1, 1500);
  assert.equal(kept.length, 1, 'the unsaved edits are kept while the rename runs');
  await visibility(page, 'visible');
  await release();
  const text = await fileEventually(core, RIP, (t) => (t ?? '').includes('Hned.'), 5000);
  assert.ok((text ?? '').includes('Hned. Plán cesty.'), 'the edits are saved at the new path');
  assert.deepEqual(await eventually(() => core.recoveries(), (r) => r.length === 0, 2000), [], 'and no copy is left at the old path');
});

test('bug_d3601_fr_edt_08_a_kept_copy_is_offered_at_the_new_path', async ({ page }) => {
  // The app was stopped after the rename and before the edits were saved: the copy names the old path.
  const vault = syncVault((f) => { f[RIP] = f[P.vylet].replace(/^title: .*$/m, 'title: Cesta na Říp'); delete f[P.vylet]; });
  const text = (vault.files as Record<string, string>)[RIP];
  const id = /^id: (.*)$/m.exec(text)![1];
  const rec: RecoveryDto = { vault: VAULT_PATH, path: P.vylet, id, title: 'Cesta na Říp', text: text.replace('Plán cesty.', 'Hned. Plán cesty.'), base: null, savedAt: '2026-10-14T12:00:00+02:00' };
  const core = await startSyncPhone(page, { vault, route: `note/${RIP}`, recoveries: [rec] });
  await must(page.getByRole('alert').filter({ hasText: 'Your version' }).or(page.getByRole('button', { name: /Keep mine|Use my|Restore|your version/i })).first(), 'the banner that offers the kept edits', 5000);
  const now = await core.recoveries();
  assert.deepEqual(now.map((r) => nfc(r.path)), [nfc(RIP)], 'the copy moved to the new path');
});

const LEFT = { jobId: 41, kind: 'rename', title: 'Rozpočet výletu', from: P.rozpocet, to: 'Pages/Náklady výletu.md', done: 1, total: 2 };
/** The vault opens with an interrupted rename; `job_resolve_interrupted` fails with `fail`, if given. */
const interrupted = (page: Page, o: { fail?: string; canRename?: boolean }) => startSyncPhone(page, {
  vault: syncVault(), route: 'inbox', sync: syncFake({ canRename: o.canRename ?? true }),
  beforeGoto: async () => { await page.addInitScript(([i, fail]) => {
    const h = (window as any).__teggFake?.handlers;
    if (!h) return;
    const { vault_current: current, vault_start: start } = h;
    const withIt = (v: any) => (v ? { ...v, interrupted: [i] } : v);
    h.vault_current = async (a: unknown) => withIt(await current(a));
    h.vault_start = async (a: unknown) => { const s = await start(a); return { ...s, vault: withIt(s.vault) }; };
    h.job_resolve_interrupted = () => { if (fail) throw { kind: fail, message: 'fake' }; return { jobId: (i as any).jobId }; };
  }, [LEFT, o.fail ?? null] as const); },
});
const banner = (page: Page) => page.getByText('Renaming "Rozpočet výletu" was interrupted: 1 of 2 links updated');

test('bug_d3601_fr_lnk_03_a_refused_finish_keeps_the_banner', async ({ page }) => {
  const core = await interrupted(page, { fail: 'Unsupported' });
  await must(banner(page), 'the banner', 5000);
  await tap(page, page.getByRole('button', { name: 'Finish' }), 'Finish');
  await eventually(() => callsOf(core, 'job_resolve_interrupted'), (c) => c.length === 1, 2000);
  await sleep(500); // fixed-wait: the banner must stay
  assert.ok(await banner(page).isVisible(), 'the banner stays: the links are still not updated');
});

test('bug_d3601_fr_lnk_03_no_interrupted_rename_before_the_first_run_ends', async ({ page }) => {
  await interrupted(page, { canRename: false });
  await must(barButton(page, 'Menu'), 'the phone frame', 5000);
  assert.ok(await absent(banner(page), 2000), 'nothing is offered while notes are still on their way');
});
