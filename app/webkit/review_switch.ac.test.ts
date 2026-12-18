// The review state follows the type, L5 (WebKit + fake core over mocked IPC, real @tegg/doc). docs/acceptance/types.md
// FR-TYP-12 AC-1 (no object would change: no dialog, only the type file), AC-7 (the dialog on and off, Cancel, Esc),
// AC-8 (one zip, the status with Undo, the palette command, Backups label, cancel while writing, a failed backup);
// docs/acceptance/type-moves.md FR-STO-04 AC-15, AC-16 (a type change to a type without / with the workflow) and
// FR-INB-02 AC-21 (an Inbox convert to either kind of type, one at a time and in bulk).
// Interface docs/contracts/ms4-jobs.md §15.4, §15.5 (IPC `review_switch_start(type, on)`, then `job_plan`; `files > 0`
// opens the dialog, `files == 0` cancels the job and sends `type_patch [{ op: 'review', on }]`; `job_confirm`,
// `job_cancel`, `job_undo`), §11 (`holdJob`, `failBackups`, `backups`, `jobs`). Written from the ACs and the contract
// only (D-61). Every lookup goes through `must`/node:assert, so a missing element fails an assertion (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { focused } from './helpers';
import {
  P, append, callsOf, eventually, fileText, fileWhen, flatText, gotoSettings, main, must, nfc, openTypes, original, runCommand, section, seen, swap, typeFile,
  typesVault, type FakeCoreHandle,
} from './review-switch-helpers';
import {
  M, changeTo, choose, jobStatus, mappingDialog, mapsTo, movesVault, noModified, openMoves, original as movesOriginal, typeMoveCall, args,
} from './type-moves-helpers';
import { cardAt, cardNamed, click, gotoInbox, liveSays, openTriage } from './capture-helpers';
import { backupRows } from './tags-helpers';
import type { FakeVault } from '../ui/test/fake-core';

test.use({ timezoneId: 'Europe/Prague' });

const THREE = [P.porada, P.prazdna, P.veStrankach] as const;
const ON = 'Turn on review for Schůzky?';
const OFF = 'Turn off review for Nápady?';
const ON_DONE = 'Review turned on · 3 notes marked Reviewed';
const OFF_DONE = 'Review turned off · removed from 1 note';
const schuzkaOn = () => swap(original(typeFile('schůzka')), '\nreview: false\n', '\nreview: true\n');
const napadOff = () => swap(original(typeFile('nápad')), '\nreview: true\n', '\nreview: false\n');

const dlg = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true }).or(page.getByRole('alertdialog', { name, exact: true }));
const reviewSwitch = (page: Page) => section(page, 'Review workflow').getByRole('switch', { name: 'Review workflow' });
const btn = (d: Locator, name: string) => d.getByRole('button', { name, exact: true });
/** Vault files that differ from `vault` (changed, new or gone). */
async function differs(core: FakeCoreHandle, vault: FakeVault): Promise<string[]> {
  const now = await core.files();
  return Object.keys({ ...now, ...vault.files }).filter((p) => now[p] !== vault.files[p]).sort();
}
/** Type settings of `name`, then a click on the switch. */
async function toggle(page: Page, plural: string, name: string): Promise<Locator> {
  await gotoSettings(page, plural, name);
  const sw = await must(reviewSwitch(page), 'switch "Review workflow"');
  await sw.click();
  return sw;
}
async function turnOn(page: Page) {
  await toggle(page, 'Schůzky', 'Schůzka');
  const d = await must(dlg(page, ON), `dialog "${ON}"`);
  await (await must(btn(d, 'Turn on'), 'button "Turn on"')).click();
}
async function turnOff(page: Page) {
  await toggle(page, 'Nápady', 'Nápad');
  const d = await must(dlg(page, OFF), `dialog "${OFF}"`);
  await (await must(btn(d, 'Turn off'), 'button "Turn off"')).click();
}

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-1

test('fr_typ_12_ac1_no_dialog_when_no_object_would_change', async ({ page }) => {
  // Every Schůzka is already reviewed, so turning the workflow on changes none of them (AC-5).
  const vault = typesVault((f) => { for (const p of THREE) f[nfc(p)] = append(f[nfc(p)], 'review: reviewed\n'); });
  const core = await openTypes(page, undefined, { vault });
  const sw = await toggle(page, 'Schůzky', 'Schůzka');
  assert.equal(await fileWhen(core, typeFile('schůzka'), (t) => !!t?.includes('review: true')), schuzkaOn(), 'only `review: true` in the type file');
  assert.equal(await seen(page.getByRole('dialog').or(page.getByRole('alertdialog')), 300), false, 'no dialog');
  assert.deepEqual(await differs(core, vault), [typeFile('schůzka')], 'no object is written');
  assert.deepEqual(await core.backups(), [], 'no backup');
  assert.equal(await eventually(() => sw.isChecked(), (c) => c), true, 'the switch is on');
  assert.deepEqual((await callsOf(core, 'review_switch_start')).map((c) => c.args), [{ type: 'schůzka', on: true }], 'the core was asked for the count (ms4-jobs §15.5)');
  assert.deepEqual((await callsOf(core, 'type_patch')).map((c) => (c.args as { ops?: unknown }).ops), [[{ op: 'review', on: true }]], 'then one type_patch');
  assert.ok((await callsOf(core, 'job_cancel')).length === 1, 'and the empty job is cancelled');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-7

test('fr_typ_12_ac7_turning_it_on_asks_with_the_count', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  await toggle(page, 'Schůzky', 'Schůzka');
  const d = await must(dlg(page, ON), `dialog "${ON}"`);
  const t = await flatText(d);
  assert.ok(t.includes('Marks 3 schůzky as Reviewed. New ones start as Unreviewed and show in the Inbox.'), `what it does, with the count: ${t}`);
  assert.ok(t.includes('A backup is made first.'), `the backup: ${t}`);
  await must(btn(d, 'Turn on'), 'button "Turn on"');
  await must(btn(d, 'Cancel'), 'button "Cancel"');
  assert.equal((await focused(page)).label, 'Cancel', 'Cancel has the focus');
  assert.deepEqual((await callsOf(core, 'review_switch_start')).map((c) => c.args), [{ type: 'schůzka', on: true }], 'review_switch_start(type, on)');
  assert.deepEqual(await callsOf(core, 'job_confirm'), [], 'nothing confirmed yet');
  assert.deepEqual(await differs(core, vault), [], 'nothing is written before the dialog is confirmed');
  assert.deepEqual(await core.backups(), [], 'and no backup made');
});

test('fr_typ_12_ac7_turning_it_off_asks_with_the_count', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  await toggle(page, 'Nápady', 'Nápad');
  const d = await must(dlg(page, OFF), `dialog "${OFF}"`);
  const t = await flatText(d);
  assert.ok(t.includes('Removes the review state from 1 nápad.'), `what it does, with the count: ${t}`);
  assert.ok(t.includes('A backup is made first.'), `the backup: ${t}`);
  await must(btn(d, 'Turn off'), 'button "Turn off"');
  assert.equal((await focused(page)).label, 'Cancel', 'Cancel has the focus');
  assert.deepEqual((await callsOf(core, 'review_switch_start')).map((c) => c.args), [{ type: 'nápad', on: false }], 'review_switch_start(type, on)');
  assert.deepEqual(await differs(core, vault), [], 'nothing is written before the dialog is confirmed');
});

test('fr_typ_12_ac7_the_count_is_the_objects_that_change', async ({ page }) => {
  // One Schůzka is already reviewed and one Nápad has no state: neither counts.
  const vault = typesVault((f) => {
    f[nfc(P.prazdna)] = append(f[nfc(P.prazdna)], 'review: reviewed\n');
    f['Nápady/Hotový.md'] = '---\nid: 01JB0T0000000000000000RV01\ntype: nápad\ntitle: Hotový\nreview: reviewed\n---\n';
    f['Nápady/Bez stavu.md'] = '---\nid: 01JB0T0000000000000000RV02\ntype: nápad\ntitle: Bez stavu\n---\n';
  });
  await openTypes(page, undefined, { vault });
  await toggle(page, 'Schůzky', 'Schůzka');
  const on = await must(dlg(page, ON), `dialog "${ON}"`);
  assert.ok((await flatText(on)).includes('Marks 2 schůzky as Reviewed.'), 'two of the three change');
  await btn(on, 'Cancel').click();
  await toggle(page, 'Nápady', 'Nápad');
  const off = await must(dlg(page, OFF), `dialog "${OFF}"`);
  assert.ok((await flatText(off)).includes('Removes the review state from 2 nápady.'), 'the two with an entry');
});

test('fr_typ_12_ac7_cancel_and_esc_write_nothing', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  for (const [plural, name, title, checked] of [['Schůzky', 'Schůzka', ON, false], ['Nápady', 'Nápad', OFF, true]] as const) {
    for (const how of ['Cancel', 'Esc'] as const) {
      const before = (await callsOf(core, 'job_cancel')).length;
      const sw = await toggle(page, plural, name);
      const d = await must(dlg(page, title), `dialog "${title}" (${how})`);
      if (how === 'Cancel') await btn(d, 'Cancel').click(); else await page.keyboard.press('Escape');
      assert.equal(await eventually(() => dlg(page, title).count(), (n) => n === 0, 2000), 0, `${how} closes the dialog`);
      assert.equal(await sw.isChecked(), checked, `${how}: the switch is as it was`);
      assert.equal((await eventually(() => callsOf(core, 'job_cancel'), (c) => c.length > before, 2000)).length, before + 1, `${how} cancels the waiting job, so it never holds the queue`);
    }
  }
  assert.deepEqual(await differs(core, vault), [], 'nothing is written');
  assert.deepEqual(await core.backups(), [], 'no backup');
  assert.deepEqual(await callsOf(core, 'type_patch'), [], 'the type files are not sent');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-8

test('fr_typ_12_ac8_turn_on_marks_the_notes_and_undo_restores_them', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  await turnOn(page);
  const st = await must(jobStatus(page, ON_DONE), `status "${ON_DONE}"`, 5000);
  for (const p of THREE) assert.equal(await fileText(core, p), append(original(p), 'review: reviewed\n'), `${p}: one line, modified unchanged`);
  assert.equal(await fileText(core, typeFile('schůzka')), schuzkaOn(), 'schůzka.yml: review: true');
  assert.deepEqual(await differs(core, vault), [...THREE.map(nfc), typeFile('schůzka')].sort(), 'nothing else');
  // D-3420: the switch follows the type file once its change event arrives; under a gate that can take a moment.
  assert.equal(await eventually(() => reviewSwitch(page).isChecked(), (on) => on, 3000), true, 'the switch is on');
  assert.deepEqual((await core.backups()).map((b) => b.kind), ['review-switch'], 'one backup');
  assert.equal((await callsOf(core, 'job_confirm')).length, 1, 'one job, confirmed by the dialog');
  await (await must(btn(st, 'Undo'), 'Undo in the status')).click();
  assert.deepEqual(await eventually(() => differs(core, vault), (x) => x.length === 0, 3000), [], 'Undo restores the exact bytes of the notes and the type file');
  assert.equal(await eventually(() => reviewSwitch(page).isChecked(), (c) => !c, 2000), false, 'the switch is off again');
});

test('fr_typ_12_ac8_turn_off_and_the_palette_undo', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  await turnOff(page);
  await must(jobStatus(page, OFF_DONE), `status "${OFF_DONE}"`, 5000);
  assert.equal(await fileText(core, P.napadKOvereni), swap(original(P.napadKOvereni), 'review: unreviewed\n', ''), 'the review line is gone, modified unchanged');
  assert.equal(await fileText(core, typeFile('nápad')), napadOff(), 'nápad.yml: review: false');
  await runCommand(page, 'Undo review workflow change');
  assert.deepEqual(await eventually(() => differs(core, vault), (x) => x.length === 0, 3000), [], '`Undo review workflow change` restores everything');
  assert.equal((await callsOf(core, 'job_undo')).length, 1, 'one job_undo');
});

test('fr_typ_12_ac8_the_backups_are_listed_by_what_was_done', async ({ page }) => {
  await openTypes(page);
  await turnOn(page);
  await must(jobStatus(page, ON_DONE), `status "${ON_DONE}"`, 5000);
  await turnOff(page);
  await must(jobStatus(page, OFF_DONE), `status "${OFF_DONE}"`, 5000);
  await runCommand(page, 'Go to Settings: Backups');
  await must(main(page).getByRole('heading', { level: 1, name: 'Backups', exact: true }), 'heading "Backups"');
  const rows = await backupRows(page);
  for (const label of ['Turn on review for Schůzky', 'Turn off review for Nápady']) assert.ok(rows.some((r) => r.includes(label)), `Settings › Backups lists "${label}": ${rows.join(' | ')}`);
});

test('fr_typ_12_ac8_cancel_while_writing_restores_everything', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  const release = await core.holdJob('writing');
  await turnOn(page);
  await (await must(page.getByRole('status').getByRole('button', { name: 'Cancel', exact: true }), 'Cancel in the status while it writes', 5000)).click();
  await release();
  const phase = async () => (await core.jobs()).find((j) => j.kind === 'review-switch')?.phase;
  assert.equal(await eventually(phase, (p) => p !== undefined, 5000), 'cancelled', 'the job is cancelled');
  assert.deepEqual(await eventually(() => differs(core, vault), (x) => x.length === 0, 3000), [], 'what was written is restored');
  assert.equal(await reviewSwitch(page).isChecked(), false, 'the switch stays off');
});

test('fr_typ_12_ac8_a_failed_backup_writes_nothing', async ({ page }) => {
  const vault = typesVault();
  const core = await openTypes(page, undefined, { vault });
  await core.failBackups(true);
  await turnOn(page);
  const phase = async () => (await core.jobs()).find((j) => j.kind === 'review-switch')?.phase;
  assert.equal(await eventually(phase, (p) => p !== undefined, 5000), 'failed', 'the job fails');
  assert.deepEqual(await differs(core, vault), [], 'nothing is written');
  assert.equal(await reviewSwitch(page).isChecked(), false, 'the switch stays off');
});

// ------------------------------------------------------------------------------------------------ FR-STO-04 AC-15, AC-16

/** The type-moves fixture with Schůzka's workflow on. */
const schuzkaReviewed = (edit?: (f: Record<string, string>) => void) => movesVault((f) => {
  const yml = nfc('.tegg/types/schůzka.yml');
  f[yml] = swap(f[yml], '\nreview: false\n', '\nreview: true\n');
  edit?.(f);
});
const withReview = (path: string, value: string) => swap(movesOriginal(path), 'created:', `review: ${value}\ncreated:`);

test('fr_sto_04_ac15_a_change_to_a_type_without_the_workflow_drops_the_state', async ({ page }) => {
  const core = await openMoves(page, { at: M.plan, tidy: false });
  await changeTo(page, 'Kniha');
  assert.equal(args(await typeMoveCall(core)).review, false, 'a plain type change');
  const t = await fileWhen(core, 'Knihy/Plán.md', (x) => x !== undefined, 3000);
  assert.ok(t?.includes('\ntype: kniha\n'), 'a Kniha now');
  assert.ok(!/^review:/m.test(t ?? ''), `no review line (Kniha has no workflow):\n${t}`);
  await must(jobStatus(page, 'Now a Kniha'), 'status "Now a Kniha"');
  assert.equal(await seen(main(page).getByRole('checkbox', { name: /^(Reviewed|Mark reviewed)$/ }), 300), false, 'and no review control on the page');
});

test('fr_sto_04_ac16_a_change_to_a_type_with_the_workflow_is_unreviewed', async ({ page }) => {
  // Duna has a leftover `review: reviewed` (Kniha has no workflow).
  const vault = schuzkaReviewed((f) => { f[M.duna] = withReview(M.duna, 'reviewed'); });
  const core = await openMoves(page, { vault, at: M.duna, tidy: false });
  await changeTo(page, 'Schůzka');
  await must(mappingDialog(page), 'the mapping dialog');
  await choose(page, mapsTo(page, 'Vydáno'), 'Datum');
  await btn(mappingDialog(page), 'Change type').click();
  const t = await fileWhen(core, 'Schůzky/Duna.md', (x) => x !== undefined, 3000);
  assert.deepEqual(t?.match(/^review:.*$/gm), ['review: unreviewed'], `the leftover state becomes unreviewed:\n${t}`);
  await gotoInbox(page);
  await must(cardAt(page, 'Schůzky/Duna.md'), 'Duna is in the Inbox');
});

test('fr_sto_04_ac16_a_page_changed_to_a_quick_note_is_unreviewed', async ({ page }) => {
  const core = await openMoves(page, { at: M.clanek, tidy: false });
  await changeTo(page, 'Quick Note');
  const to = 'Quick Notes/Článek.md';
  const t = await fileWhen(core, to, (x) => x !== undefined, 3000);
  const want = append(swap(movesOriginal(M.clanek), 'type: page\n', 'type: quick-note\n'), 'review: unreviewed\n');
  assert.equal(noModified(t), noModified(want), 'type, modified and the appended state (always on counts as on)');
  await gotoInbox(page);
  await must(cardAt(page, to), 'Článek is in the Inbox');
});

// ------------------------------------------------------------------------------------------------ FR-INB-02 AC-21

async function convertFromInbox(page: Page, title: string, to: string) {
  const menu = await openTriage(page, title);
  await click(menu.getByRole('group', { name: 'Convert to', exact: true }).getByRole('menuitem', { name: new RegExp(`^${to}`) }), `Convert to › ${to}`);
}

test('fr_inb_02_ac21_a_convert_to_a_type_with_the_workflow_is_reviewed', async ({ page }) => {
  // Článek: an unreviewed Page, so its type has no workflow; Plán: a Quick Note.
  const vault = schuzkaReviewed((f) => { f[M.clanek] = withReview(M.clanek, 'unreviewed'); });
  const core = await openMoves(page, { vault, at: M.odkazy, tidy: false });
  await gotoInbox(page);
  for (const [title, from, to] of [['Plán', M.plan, 'Schůzky/Plán.md'], ['Článek', M.clanek, 'Schůzky/Článek.md']] as const) {
    await convertFromInbox(page, title, 'Schůzka');
    const t = await fileWhen(core, to, (x) => x !== undefined, 3000);
    assert.deepEqual(t?.match(/^(type|review):.*$/gm), ['type: schůzka', 'review: reviewed'], `${title}: reviewed`);
    assert.ok(await liveSays(page, `Converted "${title}" to Schůzka`), 'live region');
    assert.equal(await eventually(() => cardAt(page, from).count(), (n) => n === 0, 2000), 0, `${title} left the Inbox`);
  }
  await page.keyboard.press('Meta+d');
  await gotoInbox(page);
  for (const to of ['Schůzky/Plán.md', 'Schůzky/Článek.md']) assert.equal(await cardAt(page, to).count(), 0, `${to} is not an Inbox item`);
});

test('fr_inb_02_ac21_a_convert_to_a_type_without_the_workflow_removes_the_state', async ({ page }) => {
  const core = await openMoves(page, { at: M.odkazy, tidy: false });
  await gotoInbox(page);
  await convertFromInbox(page, 'Plán', 'Kniha');
  assert.equal(args(await typeMoveCall(core)).review, true, 'an Inbox convert');
  const t = await fileWhen(core, 'Knihy/Plán.md', (x) => x !== undefined, 3000);
  assert.deepEqual(t?.match(/^(type|review):.*$/gm), ['type: kniha'], `no review line:\n${t}`);
  assert.equal(await eventually(() => cardAt(page, M.plan).count(), (n) => n === 0, 2000), 0, 'Plán left the Inbox');
  await page.keyboard.press('Meta+d');
  await gotoInbox(page);
  assert.equal(await cardAt(page, 'Knihy/Plán.md').count(), 0, 'and is not an Inbox item');
});

for (const [name, dir, want, how] of [['Kniha', 'Knihy', [], 'removes'], ['Schůzka', 'Schůzky', ['review: reviewed'], 'writes']] as const) {
  test(`fr_inb_02_ac21_a_bulk_convert_${how}_the_state_and_undoes_it`, async ({ page }) => {
    const vault = schuzkaReviewed((f) => { f[M.naSesit] = withReview(M.naSesit, 'unreviewed'); });
    const core = await openMoves(page, { vault, at: M.odkazy, tidy: false });
    await gotoInbox(page);
    for (const n of ['Quick Note: Plán', 'Quick Note: Odkaz na sešit']) {
      await (await must(cardNamed(page, n), n)).focus();
      await page.keyboard.press('Space');
    }
    await click(main(page).getByRole('toolbar', { name: '2 selected', exact: true }).getByRole('button', { name: 'Convert to…', exact: true }), 'Convert to…');
    const item = new RegExp(`^${name}`);
    await click(page.getByRole('menuitem', { name: item }).or(page.getByRole('menuitemradio', { name: item })), name);
    for (const file of ['Plán.md', 'Odkaz na sešit.md']) {
      const t = await fileWhen(core, `${dir}/${file}`, (x) => x !== undefined, 3000);
      assert.ok(t !== undefined, `${name}: ${dir}/${file}`);
      assert.deepEqual(t.match(/^review:.*$/gm) ?? [], [...want], `${name}: the state of ${file}`);
    }
    await click(page.getByRole('status').getByRole('button', { name: 'Undo', exact: true }), 'Undo');
    assert.deepEqual(await eventually(() => differs(core, vault), (x) => x.length === 0, 3000), [], `${name}: Undo restores every item and its links`);
  });
}
