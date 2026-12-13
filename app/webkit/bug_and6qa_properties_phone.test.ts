// Bug and6qa (QA review of slice AND-6, `qa/reviews/and-6-note-tabs-build.md`; D-3067, T1): on the phone, a value typed
// into a Properties-tab field but not yet committed (no Done, no blur) was lost when the merge banner or the deleted
// alert made the tab read-only, and when the note was left by the app bar's Back or a bottom-bar item (only system
// Back committed it). D-3067: the field commits before the banner, the alert or a type move makes the tab read-only,
// and before any navigation (`go`, Back and Forward) (FR-EDT-07 AC-28, NFR-REL-02).
// L5p (phone-webkit, phone-chromium; the `_phone.test.ts` suffix puts the file in the phone projects, CP-15).
// Synthetic fixture tests/fixtures/vaults/types (D-50, D-62). Changes "from another program" are the fake core's
// `setFile`, as android-edit's FR-SYN-03 tests do.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { backButton, barButton, eventually, mergeBanner, must, nfc, phonePage, rect, setCaret, sleep } from './phone-helpers';
import { ime } from './phone-ime';
import { needTabs, openNote, propField, routeNow, startTabs, T, tapTab, type TabsHandle } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const PORADA = nfc(T.porada);
const TYPED = 'Sál Žluťoučký';
const placeLine = new RegExp(`^místo: "?${TYPED}"?$`, 'm');
const writesOf = async (core: TabsHandle, cmd: string, from = 0) => (await core.calls()).slice(from).filter((c) => c.cmd === cmd);
const textOf = (c: { args: unknown }) => nfc(String((c.args as any)?.text ?? (c.args as any)?.bytes ?? ''));

/** Porada on its Note tab with a pending body edit (writes held by the fake core), then `TYPED` typed into the
 *  Properties tab's Místo field: no Done, no blur. */
async function typedButUncommitted(page: Page): Promise<TabsHandle> {
  const core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(page, 'Porada');
  await core.writeControl({ hold: true });
  await setCaret(page, 'příští rok.', 'end');
  await ime(page, [{ text: ' Ještě.' }]);
  await tapTab(page, 'properties');
  const field = await propField(page, 'Místo');
  const r = await rect(field);
  assert.ok(r, 'the field Místo has a box');
  await page.touchscreen.tap(r!.x + Math.min(r!.width / 2, 120), r!.y + r!.height / 2);
  await field.pressSequentially(TYPED);
  assert.equal(nfc(await field.inputValue()), TYPED, 'the field holds the typed value');
  assert.ok(await field.evaluate((e) => document.activeElement === e), 'the field still has the focus (not committed)');
  return core;
}

// ------------------------------------------------------------------------------------------------ (a) the merge banner

test('bug_and6qa_fr_edt_07_typed_property_value_survives_the_merge_banner', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await phonePage(browser);
  const core = await typedButUncommitted(page);
  const theirs = (await core.files())[PORADA]!.replace('nálada: dobrá', 'nálada: skvělá');
  await core.setFile(T.porada, theirs);
  await core.release();
  const banner = await must(mergeBanner(page), 'the merge banner "Changed outside Tegg"', 3000);
  const n = (await core.calls()).length;
  await (await must(banner.getByRole('button', { name: 'Keep mine', exact: true }), 'the banner\'s Keep mine')).click();
  await eventually(() => writesOf(core, 'note_write', n), (x) => x.length >= 1, 3000);
  await sleep(800);
  const w = await writesOf(core, 'note_write', n);
  assert.equal(w.length, 1, 'Keep mine sends one note_write');
  assert.ok(textOf(w[0]).includes('příští rok. Ještě.'), 'it holds the pending body edit');
  assert.match(textOf(w[0]), placeLine, `it holds the typed property value (místo: ${TYPED})`);
  assert.match(nfc((await core.files())[PORADA] ?? ''), placeLine, `the file holds místo: ${TYPED}`);
  await page.close();
});

// ------------------------------------------------------------------------------------------------ (b) the deleted alert

test('bug_and6qa_fr_edt_07_typed_property_value_survives_the_deleted_alert', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await phonePage(browser);
  const core = await typedButUncommitted(page);
  await core.setFile(T.porada, null);
  await core.release();
  const alert = await must(page.getByRole('alert').filter({ hasText: 'This note was deleted outside Tegg' }), 'the deleted alert', 3000);
  const n = (await core.calls()).length;
  await (await must(alert.getByRole('button', { name: 'Restore file' }), 'the alert\'s Restore file')).click();
  const w = await eventually(() => writesOf(core, 'note_create_exact', n), (x) => x.length >= 1, 3000);
  assert.equal(w.length, 1, 'Restore file sends one note_create_exact');
  const restored = nfc((await core.files())[PORADA] ?? '');
  assert.ok(restored.includes('příští rok. Ještě.'), 'the restored file holds the pending body edit');
  assert.match(restored, placeLine, `the restored file holds the typed property value (místo: ${TYPED})`);
  await page.close();
});

// ------------------------------------------------------------------------------------------------ (c) leaving the note

// `tap`: a touch tap, which may move the focus off the field (and commit it by its blur) in some engines; `click without
// blur`: a click event dispatched on the control with the focus left in the field, so only the navigation's own commit
// (D-3067: before `go`, Back and Forward) can write the value.
for (const how of ['app bar Back', 'bottom bar Search'] as const) for (const press of ['tap', 'click without blur'] as const) {
  const slug = `${how === 'app bar Back' ? 'app_bar_back' : 'bottom_bar_search'}${press === 'tap' ? '' : '_without_blur'}`;
  test(`bug_and6qa_fr_edt_07_typed_property_value_is_written_on_leaving_by_${slug}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture: 'types', route: 'search' });
    await openNote(page, '2026-10-07 Porada', 'Porada');
    await tapTab(page, 'properties');
    const field = await propField(page, 'Místo');
    const fr = await rect(field);
    assert.ok(fr, 'the field Místo has a box');
    await page.touchscreen.tap(fr!.x + Math.min(fr!.width / 2, 120), fr!.y + fr!.height / 2);
    await field.pressSequentially(TYPED);
    assert.ok(await field.evaluate((e) => document.activeElement === e), 'the field has the focus (not committed)');
    assert.equal((await writesOf(core, 'note_write')).length, 0, 'nothing written while typing');
    const target = how === 'app bar Back' ? backButton(page) : barButton(page, 'Search');
    const el = await must(target, how, 3000);
    const activate = async () => {
      if (press === 'tap') {
        const b = await rect(el);
        assert.ok(b, `${how} has a box`);
        await page.touchscreen.tap(b!.x + b!.width / 2, b!.y + b!.height / 2);
      } else {
        await el.dispatchEvent('click');
      }
    };
    await activate();
    if (how === 'app bar Back') {
      // android-menu.md FR-NAV-03 AC-23 (D-3123): the first Back shows the tab before, the next one leaves the note.
      const onNote = () => page.locator('#note-tab-note').getAttribute('aria-selected');
      assert.equal(await eventually(onNote, (v) => v === 'true', 3000), 'true', `${how}: the Note tab first`);
      await activate();
    }
    const left = await eventually(() => routeNow(page, core), (r) => r !== `note/${PORADA}`, 3000);
    assert.notEqual(left, `note/${PORADA}`, `${how} (${press}) leaves the note`);
    await eventually(() => writesOf(core, 'note_write'), (x) => x.length >= 1, 3000);
    await sleep(1200);
    const w = await writesOf(core, 'note_write');
    assert.equal(w.length, 1, `${how}: exactly one note_write`);
    assert.match(textOf(w[0]), placeLine, `${how}: the write holds místo: ${TYPED}`);
    assert.equal(nfc((await core.files())[PORADA] ?? '').split(`místo: ${TYPED}`).length - 1, 1, `${how}: the file holds místo: ${TYPED} once`);
    await page.close();
  });
}
