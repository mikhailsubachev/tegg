// Review on Quick Notes and Daily Notes can be switched, L5 (WebKit + fake core): one Inbox membership rule (counts),
// live membership and the Unreviewed marks, the Type settings switch of Quick Note and Daily Note (enabled; the off/on
// dialogs; `review: locked` read as on), new notes following the switch, Daily Notes' first write and header control,
// and the capture window. docs/acceptance/inbox.md FR-INB-01 AC-17 (the counts), AC-18; types.md FR-TYP-12 AC-12, AC-13
// (the dialog), AC-14, AC-15, AC-16 (capture and ⌘N paths); daily-notes.md FR-DLY-05 AC-6, AC-7, AC-8; capture.md
// FR-CAP-04 AC-10 (AC-11 is green today: app/webkit/review_locked_capture.ac.test.ts, held out of the red commit). Interface docs/contracts/ms5-capture.md §18, ms4-jobs.md §16, ms4-daily.md §14. Fixtures
// tests/fixtures/vaults/inbox/ and daily/ with new-empty/.tegg; the backfill's done mark is set (the fake's default,
// ms5-capture §18). Written from the ACs and the contract only (D-61). Lookups go through `must` and `eventually`, so a
// missing element is an AssertionError (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  CARD, I, cardAt, cardNamed, click, creates, eventually, fileText, filterBtn, flat, gotoInbox, inboxVault, main, must, nfc, original, runCommand, seen, sidebarCount,
  sleep, startCapture, startInbox, startMain, tagInput, typeInCapture, type FakeCoreHandle,
} from './capture-helpers';
import { dailyVault, gotoDaily, editorBody, reviewToggle, startDaily } from './daily-helpers';
import { gotoSettings, section } from './review-switch-helpers';
import { pressNewObject, titleState } from './helpers';

test.use({ timezoneId: 'Europe/Prague' });

const QN_YML = '.tegg/types/quick-note.yml';
const DN_YML = '.tegg/types/daily-note.yml';
const setReview = (text: string | undefined, v: string) => {
  assert.ok(text && /^review: .*$/m.test(text), 'setup: the type file has a review line');
  return text!.replace(/^review: .*$/m, `review: ${v}`);
};
const dropReview = (text: string | undefined) => {
  assert.ok(text && /^review: .*\r?\n/m.test(text), 'setup: the note has a review line');
  return text!.replace(/^review: .*\r?\n/m, '');
};
const dlg = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true }).or(page.getByRole('alertdialog', { name, exact: true }));
const reviewSwitch = (page: Page) => section(page, 'Review workflow').getByRole('switch', { name: 'Review workflow' });
const btn = (d: Locator, name: string) => d.getByRole('button', { name, exact: true });
const masked = (t: string) => t.replace(/^id: \S+/m, 'id: <ULID>');
const keysOf = (t: string) => (/^---\n([\s\S]*?)\n---/.exec(t)?.[1] ?? '').split('\n').map((l) => /^([a-z-]+):/.exec(l)?.[1]).filter(Boolean);
async function saveWithKeys(page: Page) {
  await page.keyboard.press('Meta+Enter');
  await sleep(250);
}
const filterText = async (page: Page, key: string) => flat(await filterBtn(page, key).first().innerText({ timeout: 2000 }).catch(() => ''));

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-17 (counts)

test('fr_inb_01_ac17_membership_is_the_same_for_every_type', async ({ page }) => {
  await startInbox(page);
  assert.equal(await eventually(() => sidebarCount(page), (n) => n === '11', 4000), '11', 'the sidebar count is 11');
  const want: [string, string][] = [['all', 'All 11'], ['page', 'Pages 1'], ['task', 'Tasks 1'], ['quick-note', 'Quick Notes 5'], ['daily-note', 'Daily Notes 2'], ['nápad', 'Nápady 1'], ['schůzka', 'Schůzky 1']];
  for (const [k, text] of want) assert.equal(await eventually(() => filterText(page, k), (t) => t === text), text, `the type filter reads ${text}`);
  for (const k of ['Q4', 'Q5'] as const) assert.equal(await cardAt(page, I[k]).count(), 0, `${k} is not listed`);
});

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-18

test('fr_inb_01_ac18_membership_live_and_marks', async ({ page }) => {
  const LINKS = 'Pages/Odkazy.md';
  const links = '---\nid: 01JB5B0000000000000000F098\ntype: page\ntitle: Odkazy\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\n[[Bez stavu]] a [[Koupit mléko]]\n';
  const core = await startInbox(page, { vault: inboxVault((f) => { f[nfc(LINKS)] = links; }) });
  await must(cardNamed(page, CARD.Q1), 'Q1', 4000);
  await core.setFile(I.Q1, dropReview(original(I.Q1)));
  assert.equal(await eventually(() => cardAt(page, I.Q1).count(), (n) => n === 0, 2000), 0, 'removing Q1\'s review line removes its card');
  assert.equal(await eventually(() => sidebarCount(page), (n) => n === '10', 2000), '10', 'the sidebar count drops to 10');
  const q4 = original(I.Q4).replace(/^modified: /m, 'review: unreviewed\nmodified: ');
  await core.setFile(I.Q4, q4);
  assert.equal(await eventually(() => cardAt(page, I.Q4).count(), (n) => n === 1, 2000), 1, 'adding review: unreviewed to Q4 lists it');
  assert.deepEqual(await core.writesTo(), [], 'no write by Tegg');
  // The marks: a fresh start with Q1 unreviewed and Q4 without review.
  const p2 = await page.context().newPage();
  await p2.addInitScript(() => { (window as any).__TEGG_ROUTE__ = 'note/Pages/Odkazy.md'; });
  await startMain(p2, { vault: inboxVault((f) => { f[nfc(LINKS)] = links; }), at: LINKS });
  const chip = (title: string) => main(p2).locator('a[data-path], [data-link-kind="note"]').filter({ hasText: title }).first();
  await must(chip('Bez stavu'), 'the chip to Q4', 5000);
  // The chip's mark is `data-review="unreviewed"` with the `.chip-unrev` dot; its description also holds the preview hint.
  const mark = (l: Locator) => l.evaluate((e) => ({ unreviewed: e.matches('[data-unreviewed], [data-review="unreviewed"], .unreviewed') || !!e.querySelector('[data-unreviewed], .unreviewed-dot, .chip-unrev'), desc: e.getAttribute('aria-description') ?? '' })).catch(() => null);
  const q4m = await mark(chip('Bez stavu'));
  assert.deepEqual([q4m?.unreviewed, /Unreviewed/.test(q4m?.desc ?? '')], [false, false], 'Q4\'s chip: no ring or dot, no Unreviewed description');
  const q1 = await mark(chip('Koupit mléko'));
  assert.equal(q1?.unreviewed && /Unreviewed/.test(q1.desc), true, 'Q1\'s chip shows both');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-12

test('fr_typ_12_ac12_quick_and_daily_notes_can_be_switched', async ({ page }) => {
  for (const [label, edit] of [['review: locked (new-empty)', undefined], ['review: true', (f: Record<string, string>) => { f[QN_YML] = setReview(f[QN_YML], 'true'); f[DN_YML] = setReview(f[DN_YML], 'true'); }]] as const) {
    const p = await page.context().newPage();
    await startMain(p, { vault: inboxVault(edit as any) });
    for (const [plural, name] of [['Quick Notes', 'Quick Note'], ['Daily Notes', 'Daily Note']]) {
      await gotoSettings(p, plural, name);
      const sw = await must(reviewSwitch(p), `${name}: switch "Review workflow"`);
      assert.equal(await sw.isChecked(), true, `${label} ${name}: checked`);
      assert.equal(await sw.getAttribute('aria-disabled'), null, `${label} ${name}: no aria-disabled`);
      assert.equal(await p.getByText('Always on for Quick Notes and Daily Notes').count(), 0, `${label} ${name}: no "Always on" text`);
    }
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-13 (the dialog)

test('fr_typ_12_ac13_turning_quick_note_review_off', async ({ page }) => {
  const core = await startMain(page);
  await gotoSettings(page, 'Quick Notes', 'Quick Note');
  await click(reviewSwitch(page), 'switch "Review workflow"');
  const d = await must(dlg(page, 'Turn off review for Quick Notes?'), 'dialog "Turn off review for Quick Notes?"');
  assert.ok(flat(await d.innerText()).includes('Removes the review state from 8 quick notes.'), 'with the count of 8');
  await click(btn(d, 'Turn off'), 'Turn off');
  assert.equal(await eventually(() => fileText(core, QN_YML), (t) => !!t?.includes('review: false'), 4000), setReview(original(QN_YML), 'false'), 'quick-note.yml gets review: false in place');
  for (const k of ['Q1', 'Q2', 'Q3', 'Q5', 'Q6', 'Q7', 'Q8', 'DQ'] as const) {
    assert.equal(await fileText(core, I[k]), dropReview(original(I[k])), `${k}: only the review entry is removed`);
  }
  await gotoInbox(page);
  assert.equal(await eventually(() => sidebarCount(page), (n) => n === '6', 2000), '6', 'within 2 s the sidebar count is 6');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-14

test('fr_typ_12_ac14_locked_reads_as_on', async ({ page }) => {
  const core = await startMain(page, { vault: inboxVault((f) => { f[QN_YML] = setReview(f[QN_YML], 'locked'); }) });
  await gotoSettings(page, 'Quick Notes', 'Quick Note');
  assert.equal(await (await must(reviewSwitch(page), 'the switch')).isChecked(), true, 'locked reads as on');
  await page.keyboard.press('Escape');
  await sleep(300);
  assert.equal((await core.writesTo()).length, 0, 'opening and closing Type settings writes nothing');
  await gotoInbox(page);
  assert.equal(await eventually(() => sidebarCount(page), (n) => n === '11'), '11', 'the Inbox treats it as on');
  await gotoSettings(page, 'Quick Notes', 'Quick Note');
  await click(reviewSwitch(page), 'switch');
  const d = await must(dlg(page, 'Turn off review for Quick Notes?'), 'the off dialog');
  await click(btn(d, 'Turn off'), 'Turn off');
  assert.equal(await eventually(() => fileText(core, QN_YML), (t) => !!t?.includes('review: false'), 4000), setReview(original(QN_YML), 'false'), 'from locked, review: false in its place');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-15

test('fr_typ_12_ac15_turning_daily_note_review_off_and_on', async ({ page }) => {
  const core = await startMain(page);
  await gotoSettings(page, 'Daily Notes', 'Daily Note');
  await click(reviewSwitch(page), 'switch');
  const off = await must(dlg(page, 'Turn off review for Daily Notes?'), 'the off dialog');
  assert.ok(flat(await off.innerText()).includes('Removes the review state from 3 daily notes.'), 'off: 3 daily notes');
  await click(btn(off, 'Turn off'), 'Turn off');
  for (const k of ['D1', 'D2', 'D3'] as const) assert.equal(await eventually(() => fileText(core, I[k]), (t) => t === dropReview(original(I[k])), 4000), dropReview(original(I[k])), `${k}: review removed`);
  await click(reviewSwitch(page), 'switch again');
  const on = await must(dlg(page, 'Turn on review for Daily Notes?'), 'the on dialog');
  assert.ok(flat(await on.innerText()).includes('Marks 3 daily notes as Reviewed. New ones start as Unreviewed and show in the Inbox.'), 'on: 3 daily notes');
  await click(btn(on, 'Turn on'), 'Turn on');
  assert.equal(await eventually(() => fileText(core, DN_YML), (t) => !!t?.includes('review: true'), 4000), setReview(original(DN_YML), 'true'), 'daily-note.yml gets review: true');
  for (const k of ['D1', 'D2', 'D3'] as const) {
    const t = await fileText(core, I[k]);
    assert.match(t ?? '', /\nreview: reviewed\n---\n/, `${k}: review: reviewed appended as the last entry`);
  }
  await gotoInbox(page);
  for (const k of ['D1', 'D3'] as const) assert.equal(await cardAt(page, I[k]).count(), 0, `${k} is not in the Inbox`);
  assert.ok(!(await core.writesTo()).some((p) => /^Daily\/2026-10-14\.md$/.test(p)), 'a virtual Daily Note is never written');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-16

test('fr_typ_12_ac16_new_notes_follow_the_switch', async ({ page }) => {
  for (const v of ['false', 'true'] as const) {
    const p = await page.context().newPage();
    const core = await startCapture(p, { vault: inboxVault((f) => { f[QN_YML] = setReview(f[QN_YML], v); }) });
    await typeInCapture(p, `Nová poznámka ${v}`);
    await saveWithKeys(p);
    const c = await creates(core);
    assert.equal(c.length, 1, `${v}: one capture_create`);
    assert.equal(/^review: unreviewed {0,2}$/m.test(c[0].text), v === 'true', `capture with review ${v}: ${v === 'true' ? 'review: unreviewed' : 'no review key'}`);
    await p.close();
  }
  // The ⌘N draft's first write.
  for (const v of ['false', 'true'] as const) {
    const p = await page.context().newPage();
    const core = await startMain(p, { vault: inboxVault((f) => { f[QN_YML] = setReview(f[QN_YML], v); }) });
    await pressNewObject(p, '⌘N', 'Quick Note'); // waits for the type picker (D-1431) before choosing
    await eventually(() => titleState(p), (x) => x.focused, 3000);
    await p.keyboard.insertText(`Rychlá ${v}`);
    await p.keyboard.press('Enter');
    await p.keyboard.insertText('text');
    const path = await eventually(async () => (await core.writesTo()).find((x) => x.startsWith('Quick Notes/')), (x) => !!x, 4000);
    assert.ok(path, `${v}: the ⌘N draft is written on its first edit`);
    assert.equal(/^review: unreviewed {0,2}$/m.test((await fileText(core, path!)) ?? ''), v === 'true', `⌘N with review ${v}`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-DLY-05 AC-6

test('fr_dly_05_ac6_first_write_follows_the_switch', async ({ page }) => {
  const texts: Record<string, string> = {};
  for (const v of ['true', 'locked', 'false'] as const) {
    const p = await page.context().newPage();
    const core = await startDaily(p, { vault: dailyVault((f) => { f[DN_YML] = setReview(f[DN_YML], v); }) });
    await gotoDaily(p, '2026-10-14');
    await (await must(editorBody(p), 'the body')).focus();
    await p.keyboard.insertText('Dnešek');
    texts[v] = (await eventually(() => fileText(core, 'Daily/2026-10-14.md'), (t) => !!t, 4000)) ?? '';
    await p.close();
  }
  assert.match(texts.true, /^review: unreviewed {0,2}$/m, 'on: review: unreviewed'); // a new header's lines end with two spaces (standard-markdown-writing §2)
  assert.equal(masked(texts.locked), masked(texts.true), 'locked reads as on');
  assert.equal(masked(texts.false), masked(texts.true).replace(/^review: unreviewed {0,2}\n/m, ''), 'off: no review line, every other line the same');
});

// ------------------------------------------------------------------------------------------------ FR-DLY-05 AC-7

test('fr_dly_05_ac7_no_review_control_while_off', async ({ page }) => {
  const D3 = I.D3;
  const core = await startMain(page, { vault: inboxVault((f) => { f[DN_YML] = setReview(f[DN_YML], 'false'); f[nfc(D3)] = dropReview(f[nfc(D3)]); }), at: D3 });
  await sleep(500);
  assert.equal(await main(page).getByRole('button', { name: /^(Reviewed|Mark reviewed)$/ }).or(main(page).getByRole('checkbox', { name: /^(Reviewed|Mark reviewed)$/ })).count(), 0, 'no review control in the header');
  await page.keyboard.press('Meta+k');
  await page.keyboard.type('Mark');
  await sleep(300);
  assert.equal(await page.getByRole('option', { name: /^Mark (un)?reviewed/ }).count(), 0, 'the palette lists neither command');
  await page.keyboard.press('Escape');
  assert.deepEqual(await core.writesTo(), [], 'opening it writes nothing');
});

// ------------------------------------------------------------------------------------------------ FR-DLY-05 AC-8

test('fr_dly_05_ac8_no_value_means_not_in_the_inbox', async ({ page }) => {
  const D8 = 'Daily/2026-10-08.md';
  const D6 = 'Daily/2026-10-06.md';
  const daily = (date: string, extra: string) => `---\ntype: daily-note\ntitle: ${date}\n${extra}created: ${date}T08:00:00+02:00\nmodified: ${date}T08:00:00+02:00\n---\nZápis.\n`;
  const core = await startMain(page, { vault: inboxVault((f) => { f[D8] = daily('2026-10-08', ''); f[D6] = daily('2026-10-06', 'review: maybe\n'); }), at: D8 });
  const ctl = await must(reviewToggle(page).or(main(page).getByRole('checkbox', { name: 'Mark reviewed' })), 'Mark reviewed on 2026-10-08', 5000);
  assert.equal(flat(await ctl.innerText().catch(() => '')) || (await ctl.getAttribute('aria-label')), 'Mark reviewed', 'shows Mark reviewed');
  assert.notEqual(await ctl.getAttribute('aria-pressed') ?? await ctl.getAttribute('aria-checked'), 'true', 'not pressed');
  await gotoInbox(page);
  assert.equal(await eventually(() => sidebarCount(page), (n) => n === '11'), '11', 'neither counted');
  for (const p of [D8, D6]) assert.equal(await cardAt(page, p).count(), 0, `${p} is not in the Inbox`);
  assert.deepEqual(await core.writesTo(), [], 'nothing written');
});

// ------------------------------------------------------------------------------------------------ FR-CAP-04 AC-10

test('fr_cap_04_ac10_quick_note_while_review_is_off', async ({ page }) => {
  const core = await startCapture(page, { vault: inboxVault((f) => { f[QN_YML] = setReview(f[QN_YML], 'false'); }) });
  await typeInCapture(page, 'Koupit dárek pro Janu\nNěco do 500 Kč, viz [[Plán webu]].');
  assert.ok(await seen(page.getByText('Saves to Quick Notes', { exact: true }), 1000), 'the footer hint reads `Saves to Quick Notes`');
  assert.equal(await page.getByText(/Inbox/).count(), 0, 'no other text about the Inbox');
  await (await must(tagInput(page), 'tag field')).focus();
  await page.keyboard.insertText('nákup');
  await page.keyboard.press('Enter');
  await saveWithKeys(page);
  const c = await creates(core);
  assert.equal(c.length, 1, 'one capture_create');
  assert.deepEqual(keysOf(c[0].text), ['id', 'type', 'title', 'tags', 'created', 'modified'], 'AC-1\'s file without the review line');
  // The Saved panel is its own window (`#saved`, D-543): it gets what the capture sent (as capture_v052 AC-9).
  const sent = await eventually(async () => (await core.captureLog()).saved, (x) => x.length === 1, 2000);
  assert.equal(sent.length, 1, 'capture_saved_show once');
  const panel = await page.context().newPage();
  const pc = await startCapture(panel, { hash: '#saved', vault: inboxVault((f) => { f[QN_YML] = setReview(f[QN_YML], 'false'); }) });
  await sleep(300);
  await pc.showSaved(sent[0]);
  assert.ok(await seen(panel.getByText('Saved to Quick Notes', { exact: true }), 2000), 'the Saved panel reads `Saved to Quick Notes`');
  await panel.close();
});
