// The owner's choice of 2026-12-15 (D-3326), L5p (projects `phone-webkit`, `phone-chromium`): on the phone the review
// state is a button at the right end of the Note tab's title line. docs/acceptance/note-header.md FR-INB-02 AC-20.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, flat, must, nfc, phonePage, rect, sidewaysOverflow, sleep, SMALL } from './phone-helpers';
import { hitBox, needTabs, overlap, panelOf, propRow, propsList, startTabs, T, tabSaveState, tapTab, typeChipOf, type TabsHandle } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const onTop = (page: Page, name: RegExp | string = /^(Mark reviewed|Reviewed)$/) =>
  panelOf(page, 'note').getByRole('checkbox', { name, exact: true });
const textOf = async (core: TabsHandle, path: string) => (await core.files())[nfc(path)] ?? '';
const writes = async (core: TabsHandle) => (await core.calls()).filter((c) => c.cmd === 'note_write').length;

test('fr_inb_02_ac20_review_button_on_the_title_line', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const theme of ['light', 'dark'] as const) {
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture: 'inbox', route: `note/${T.q1}`, viewport: SMALL, theme });
    await needTabs(page, 'Q1');
    const how = `360 × 800, ${theme}`;
    const btn = await must(onTop(page, 'Mark reviewed'), `${how}: the review button`);
    assert.equal(flat(await btn.innerText()), 'Review', `${how}: it reads Review`);
    assert.equal(await btn.getAttribute('aria-checked'), 'false', `${how}: not checked`);
    const layout = async (what: string) => {
      const [c, s, b, h] = [await rect(typeChipOf(page)), await rect(tabSaveState(page, 'note').locator('svg').first()), await rect(onTop(page)), await rect(panelOf(page, 'note').getByRole('heading', { level: 1 }))];
      assert.ok(c && s && b && h, `${what}: chip, saved tick, button and title are there`);
      const mids = [c, s, b].map((r) => r!.top + r!.height / 2);
      assert.ok(Math.max(...mids) - Math.min(...mids) <= 4, `${what}: on one line (${mids.join()})`);
      assert.ok(s!.left >= c!.right && s!.left - c!.right <= 16, `${what}: the saved tick is beside the type chip (${c!.right}, ${s!.left})`);
      assert.ok(b!.left >= s!.right + 8 && b!.right <= 360.5, `${what}: the button is at the right end`);
      const p = await rect(panelOf(page, 'note').locator('[data-title-line]').first());
      assert.ok(Math.abs(b!.right - p!.right) <= 2, `${what}: it ends with the line (${b!.right}, ${p!.right})`);
      const hit = await hitBox(onTop(page)), chipHit = await hitBox(typeChipOf(page));
      assert.ok(hit.right - hit.left >= 47.5 && hit.bottom - hit.top >= 47.5, `${what}: a 48 × 48 hit area`);
      assert.ok(!overlap(hit, chipHit), `${what}: clear of the chip's`);
      const side = await sidewaysOverflow(page);
      assert.ok(side.scrollWidth <= side.innerWidth, `${what}: no sideways scroll`);
    };
    await eventually(async () => flat(await tabSaveState(page, 'note').first().textContent()), (t) => t === 'Saved', 2000);
    await layout(`${how}, not reviewed`);
    await btn.click();
    await must(onTop(page, 'Reviewed'), `${how}: it becomes Reviewed`);
    await eventually(() => textOf(core, T.q1), (t) => /^review: reviewed$/m.test(t), 3000);
    assert.match(await textOf(core, T.q1), /^review: reviewed$/m, `${how}: written`);
    await sleep(1300);
    assert.equal(await writes(core), 1, `${how}: one note_write`);
    assert.equal(await onTop(page).getAttribute('aria-checked'), 'true', `${how}: checked`);
    assert.equal(flat(await onTop(page).innerText()), 'Reviewed', `${how}: it reads Reviewed`);
    await layout(`${how}, reviewed`);
    await onTop(page, 'Reviewed').click();
    await eventually(() => textOf(core, T.q1), (t) => /^review: unreviewed$/m.test(t), 3000);
    assert.match(await textOf(core, T.q1), /^review: unreviewed$/m, `${how}: a second tap undoes it`);
    await tapTab(page, 'properties');
    await must(propsList(page), `${how}: the Properties list`);
    assert.equal(await propRow(page, 'review').count(), 0, `${how}: no Review row on the Properties tab`);
    await page.close();
  }
});

test('fr_inb_02_ac20_where_the_button_shows', async ({ browser }) => {
  test.setTimeout(120_000);
  // an unknown value: the button counts it as unreviewed, the row keeps the value visible
  const odd = await phonePage(browser);
  await startTabs(odd, { fixture: 'inbox', route: `note/${T.q1}`, edit: (f) => { f[nfc(T.q1)] = f[nfc(T.q1)].replace(/^review: .*$/m, 'review: maybe'); } });
  await needTabs(odd, 'Q1 with review: maybe');
  await must(onTop(odd, 'Mark reviewed'), 'maybe: the button, not reviewed');
  await tapTab(odd, 'properties');
  assert.match(flat(await (await must(propRow(odd, 'review'), 'maybe: the Review row stays')).innerText()), /maybe/, 'maybe: the row shows the value');
  await odd.close();
  // a Daily Note with a file has it, one without a file has not
  const day = await phonePage(browser);
  await startTabs(day, { fixture: 'links', route: 'daily/2026-10-07' });
  await needTabs(day, 'the day');
  await must(onTop(day), 'a Daily Note with a file');
  await day.close();
  const empty = await phonePage(browser);
  const core = await startTabs(empty, { fixture: 'links', route: 'daily/2026-11-30' });
  await sleep(1500);
  assert.equal(await onTop(empty).count(), 0, 'a day without a file has no button');
  assert.equal(await writes(core), 0, 'and nothing is written');
  await empty.close();
  // a note without a review state: no button, the saved tick stays at the right end
  const page = await phonePage(browser);
  await startTabs(page, { fixture: 'cards', route: `note/${T.snezka}` });
  await needTabs(page, 'Sněžka z Pece');
  assert.equal(await onTop(page).count(), 0, 'no button');
  const s = await rect(tabSaveState(page, 'note')), l = await rect(panelOf(page, 'note').locator('[data-title-line]').first());
  assert.ok(s && l && Math.abs(s.right - l.right) <= 2, 'the saved tick stays at the right end');
  await page.close();
});
