// Slice AND-6, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-note-tabs.md, the Outline tab:
// FR-EDT-11 AC-21 (every heading, unfolded), AC-22 (the current section), AC-23 (a tap jumps on the Note tab), AC-24
// (no headings, live updates), AC-25 (the source view and read-only notes).
// Contract docs/contracts/android-note-tabs.md §7 (`outlinePageRows`, the jump), §10 (`outline.current()`).
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { assertZeroWrites, eventually, fileStateOf, flat, must, nfc, noteBody, phonePage, rect, sleep, SMALL } from './phone-helpers';
import {
  moreButtonClick, needTabs, openNote, outlineItems, outlineTree, panelOf, panelScroll, scrollNoteTo, scrollPanel, selectedIs, selectedTabs, startTabs, T,
  tapTab,
} from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const PLAN_ROWS = [
  ['Cíle', 1, 1], ['Co od toho chceme', 2, 2], ['Kdo jede', 2, 2], ['Program', 1, 1], ['Den 1', 2, 2], ['Ráno: strategie', 3, 3],
  ['Odpoledne: plán', 3, 3], ['Den 2', 2, 2], ['Logistika', 1, 1], ['Cesta', 2, 2], ['Rozpočet', 2, 2],
] as const;

async function rowsOf(page: Page) {
  return outlineItems(page).evaluateAll((items) => items.map((i) => {
    const s = getComputedStyle(i as HTMLElement);
    const text = (i as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
    const tx = (i.querySelector('[data-outline-text], span') as HTMLElement | null) ?? (i as HTMLElement);
    return {
      text, name: i.getAttribute('aria-label') ?? text, level: Number(i.getAttribute('aria-level')), current: i.getAttribute('aria-current'),
      expanded: i.getAttribute('aria-expanded'), weight: Number(getComputedStyle(tx).fontWeight), left: tx.getBoundingClientRect().left,
      height: (i as HTMLElement).getBoundingClientRect().height, index: i.getAttribute('data-index'), weightRow: Number(s.fontWeight),
    };
  }));
}
const outlineHook = (page: Page) => page.evaluate(() => { const o = (window as any).__TEGG_TEST__?.outline; return typeof o?.current === 'function' ? o.current() : 'no hook'; });
const writesOf = async (core: { calls(): Promise<{ cmd: string }[]> }) => (await core.calls()).filter((c) => /^(note_|daily_|trash_|type_|attachment_)/.test(c.cmd) && !/_get|_list|_read/.test(c.cmd));

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-21

test('fr_edt_11_ac21_outline_tab_lists_every_heading', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(page, 'Plán');
  const before = await fileStateOf(core);
  await tapTab(page, 'outline');
  await must(outlineTree(page), 'the tree Outline');
  const rows = await rowsOf(page);
  assert.deepEqual(rows.map((r) => r.text), PLAN_ROWS.map((r) => r[0]), 'exactly the README\'s 11 rows in order');
  assert.deepEqual(rows.map((r) => r.level), PLAN_ROWS.map((r) => r[1]), 'aria-level = depth');
  const base = rows[0].left;
  const insetOff = rows.map((r, i) => ({ t: r.text, d: r.left - base - 14 * (PLAN_ROWS[i][1] - 1) })).filter((x) => Math.abs(x.d) > 1);
  assert.deepEqual(insetOff, [], 'each row\'s inset is 14 × (depth − 1) px (± 1)');
  assert.deepEqual(rows.filter((r) => r.height < 47.5).map((r) => r.text), [], 'every row is at least 48 px high');
  assert.deepEqual(rows.filter((r) => r.expanded !== null).map((r) => r.text), [], 'no aria-expanded');
  assert.equal(await panelOf(page, 'outline').getByRole('button', { name: /^(Expand|Collapse)/ }).count(), 0, 'no Expand or Collapse');
  // weights: depth-1 level-1 rows 500, others 400 (no current row at the top)
  const w = rows.map((r) => r.weight);
  assert.deepEqual(w, PLAN_ROWS.map((r) => (r[1] === 1 && r[2] === 1 ? 500 : 400)), 'R170\'s row weights');
  // a tap on a row and a horizontal drag never fold or switch the tab without the jump
  const { touchDrag } = await import('./phone-helpers');
  const tr = await rect(outlineTree(page));
  await touchDrag(page, { x: tr!.left + 40, y: tr!.top + 60 }, 200, 0);
  await sleep(200);
  assert.deepEqual(await selectedTabs(page), ['outline'], 'a horizontal drag doesn\'t switch the tab');
  assert.equal((await rowsOf(page)).length, 11, 'nor fold anything');
  await assertZeroWrites(core, before, 'the Outline tab');
  // Čtenářské: 51 rows, every row reachable
  await openNote(page, 'Čtenářské poznámky');
  await tapTab(page, 'outline');
  assert.equal((await rowsOf(page)).length, 51, 'Čtenářské lists all 51 rows');
  await scrollPanel(page, 'outline', { to: 'end' });
  const lastR = await rect(outlineItems(page).last());
  const pr = await rect(panelOf(page, 'outline'));
  assert.ok(lastR && pr && lastR.bottom <= pr.bottom + 0.5, 'the last row is reachable');
  // Okraje: exactly its 11 rows
  await openNote(page, 'Okraje');
  await tapTab(page, 'outline');
  assert.equal((await rowsOf(page)).length, 11, 'Okraje lists exactly 11 rows');
  await page.close();
  // Dlouhé at 360 × 800: one line with an ellipsis, the full text as its name
  const s = await phonePage(browser);
  await startTabs(s, { fixture: 'outline', route: `note/${T.dlouhe}`, viewport: SMALL });
  await needTabs(s, 'Dlouhé');
  await tapTab(s, 'outline');
  const cut = await outlineItems(s).first().evaluate((i) => {
    const t = (i.querySelector('[data-outline-text], span') as HTMLElement | null) ?? (i as HTMLElement);
    const cs = getComputedStyle(t);
    return { ellipsis: cs.textOverflow, nowrap: cs.whiteSpace, over: t.scrollWidth > t.clientWidth, name: i.getAttribute('aria-label') ?? '', text: t.innerText };
  });
  assert.equal(cut.ellipsis, 'ellipsis', 'text-overflow: ellipsis');
  assert.ok(cut.over, 'the long heading is cut');
  assert.ok(cut.name.length > 60, `its accessible name is the full text (${cut.name.length})`);
  await s.close();
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-22

test('fr_edt_11_ac22_current_section_on_the_phone', async ({ page }) => {
  await startTabs(page, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(page, 'Plán');
  await scrollNoteTo(page, 'Ráno: strategie', -10);
  await tapTab(page, 'outline');
  const rows = await rowsOf(page);
  assert.deepEqual(rows.filter((r) => r.current === 'location').map((r) => r.text), ['Ráno: strategie'], 'Ráno: strategie has aria-current="location"');
  const wOf = (t: string) => rows.find((r) => r.text === t)?.weight;
  assert.deepEqual([wOf('Ráno: strategie'), wOf('Den 1'), wOf('Program')], [600, 600, 600], 'the current row and its ancestors weigh 600');
  assert.deepEqual(rows.filter((r) => !['Ráno: strategie', 'Den 1', 'Program'].includes(r.text) && r.weight > 500).map((r) => r.text), [], 'no other row is bold');
  const bar = await outlineItems(page).filter({ hasText: /^Ráno: strategie$/ }).first().evaluate((i) => {
    const pick = (e: Element) => { const s = getComputedStyle(e); const b = getComputedStyle(e, '::before'); return [s.borderLeftWidth, b.width, s.boxShadow]; };
    return [pick(i), ...[...i.querySelectorAll('*')].map(pick)].flat().some((v) => /\b3px\b/.test(v));
  });
  assert.ok(bar, 'R170\'s 3 px bar on the current row');
  const cur = await outlineHook(page);
  assert.notEqual(cur, 'no hook', '__TEGG_TEST__.outline.current() exists');
  // v1-outline §10: `current()` is the heading's index, the row's `data-index` (contract §5.3; D-3065)
  const idx = rows.find((r) => r.text === 'Ráno: strategie')?.index;
  assert.equal(String(cur), idx, 'the hook reads the same section (Ráno: strategie\'s heading index)');
  const cr = await rect(outlineItems(page).filter({ hasText: /^Ráno: strategie$/ }).first());
  const pr = await rect(panelOf(page, 'outline'));
  assert.ok(cr && pr && cr.top >= pr.top - 0.5 && cr.bottom <= pr.bottom + 0.5, 'the current row is fully in view');
  // at the top: no current row; at the end: Rozpočet
  await tapTab(page, 'note');
  await scrollPanel(page, 'note', { to: 0 });
  await tapTab(page, 'outline');
  assert.deepEqual((await rowsOf(page)).filter((r) => r.current === 'location').map((r) => r.text), [], 'scrolled to the top: no current row');
  await tapTab(page, 'note');
  await scrollPanel(page, 'note', { to: 'end' });
  await tapTab(page, 'outline');
  // the current row follows the scroll event (one frame); read it once it settles (D-3065)
  const atEnd = await eventually(async () => (await rowsOf(page)).filter((r) => r.current === 'location').map((r) => r.text), (t) => t.length > 0, 1000);
  assert.deepEqual(atEnd, ['Rozpočet'], 'scrolled to the end: Rozpočet');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-23

async function headingTop(page: Page, text: string, nth = 0): Promise<number | null> {
  return panelOf(page, 'note').first().evaluate((p, a) => {
    const hs = [...p.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter((h) => (h as HTMLElement).innerText.trim() === a.text && !h.classList.contains('note-title'));
    const h = hs[a.nth] as HTMLElement | undefined;
    return h ? h.getBoundingClientRect().top - p.getBoundingClientRect().top : null;
  }, { text, nth });
}

test('fr_edt_11_ac23_tap_jumps_on_the_note_tab', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(page, 'Plán');
  const before = await fileStateOf(core);
  const undo0 = await page.evaluate(() => (window as any).__TEGG_TEST__?.editor?.undoDepth?.() ?? 'no hook');
  assert.notEqual(undo0, 'no hook', 'editor.undoDepth() exists');
  await tapTab(page, 'outline');
  const ime0 = (await core.imeCalls()).length;
  await (await must(outlineItems(page).filter({ hasText: /^Den 2$/ }).first(), 'Den 2')).click();
  assert.ok(await selectedIs(page, 'note'), 'the tap selects Note');
  await sleep(400);
  const top = await headingTop(page, 'Den 2');
  assert.ok(top !== null && Math.abs(top - 24) <= 2, `Den 2's top is 24 px below the page's top (${top})`);
  const flash = await panelOf(page, 'note').locator('[data-outline-flash]').count();
  assert.equal(flash, 1, 'Den 2 has data-outline-flash');
  await sleep(1500);
  assert.equal(await panelOf(page, 'note').locator('[data-outline-flash]').count(), 1, 'still flashing at 1.9 s');
  await sleep(500);
  assert.equal(await panelOf(page, 'note').locator('[data-outline-flash]').count(), 0, 'no flash after 2.1 s');
  assert.ok(!(await core.imeCalls()).slice(ime0).includes(true), 'no keyboard shows');
  assert.equal(await page.evaluate(() => { const s = getSelection(); const b = document.querySelector('[role="textbox"][aria-label="Note body"]'); return !!s && s.rangeCount > 0 && !!b && b.contains(s.anchorNode) && document.activeElement === b; }), false, 'no caret is placed');
  assert.equal(await page.evaluate(() => (window as any).__TEGG_TEST__?.editor?.undoDepth?.()), undo0, 'the undo depth is unchanged');
  const dirty = await page.evaluate(() => { const f = (window as any).__TEGG_TEST__?.editor?.dirty; return typeof f === 'function' ? f() : 'no hook'; });
  assert.notEqual(dirty, 'no hook', 'editor.dirty() exists (ms3-shell §13.6, android-edit §17)');
  assert.equal(dirty, false, 'dirty() stays false');
  await assertZeroWrites(core, before, 'the jump');
  // Okraje: the 9th, 10th and 11th rows land on the first, second and third Poznámky
  await openNote(page, 'Okraje');
  for (const [row, nth] of [[8, 0], [9, 1], [10, 2]] as const) {
    await tapTab(page, 'outline');
    await outlineItems(page).nth(row).click();
    assert.ok(await selectedIs(page, 'note'), `row ${row + 1}: the tap selects Note`);
    await sleep(400);
    const t = await headingTop(page, 'Poznámky', nth);
    assert.ok(t !== null && Math.abs(t - 24) <= 2, `row ${row + 1} lands on Poznámky #${nth + 1} (${t})`);
  }
  // Skrytý nadpis: unfolds its callout in the view, the file keeps the - marker
  const b2 = await fileStateOf(core);
  await tapTab(page, 'outline');
  await (await must(outlineItems(page).filter({ hasText: /^Skrytý nadpis$/ }).first(), 'Skrytý nadpis')).click();
  assert.ok(await selectedIs(page, 'note'), 'Skrytý nadpis: the tap selects Note');
  await sleep(400);
  const st = await headingTop(page, 'Skrytý nadpis');
  assert.ok(st !== null && Math.abs(st - 24) <= 2, `the jump lands on Skrytý nadpis (${st})`);
  assert.match((await core.files())[nfc(T.okraje)] ?? '', /\]-/, 'the file keeps the callout\'s - marker');
  await assertZeroWrites(core, b2, 'unfolding in the view');
  await page.close();
  // reduced motion: no fade
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', timezoneId: 'Europe/Prague' });
  const rm = await ctx.newPage();
  await startTabs(rm, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(rm, 'Plán');
  await tapTab(rm, 'outline');
  await outlineItems(rm).filter({ hasText: /^Den 2$/ }).first().click();
  await sleep(300);
  const tr = await panelOf(rm, 'note').locator('[data-outline-flash]').first().evaluate((e) => getComputedStyle(e).transitionDuration + '|' + getComputedStyle(e).animationName).catch(() => 'none');
  assert.match(tr, /^(0s(, 0s)*\|none|0s\|.*)$/, `no fade under reduced motion (${tr})`);
  await ctx.close();
  // the heading deleted just before the tap: nothing scrolls, the tree refreshes
  const d = await phonePage(browser);
  const dc = await startTabs(d, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(d, 'Plán');
  await tapTab(d, 'outline');
  const row = outlineItems(d).filter({ hasText: /^Cesta$/ }).first();
  await must(row, 'Cesta');
  await dc.setFile(T.plan, ((await dc.files())[nfc(T.plan)] ?? '').replace(/^## Cesta\n/m, ''));
  await row.click().catch(() => undefined);
  await sleep(300);
  assert.equal(await panelScroll(d, 'note'), 0, 'nothing scrolls');
  assert.equal(await eventually(async () => (await rowsOf(d)).filter((r) => r.text === 'Cesta').length, (n) => n === 0, 2000), 0, 'the tree refreshes');
  await d.close();
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-24

test('fr_edt_11_ac24_no_headings_and_live_updates', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'outline', route: `note/${T.bez}` });
  await needTabs(page, 'Bez nadpisů');
  await tapTab(page, 'outline');
  await must(panelOf(page, 'outline').getByText('No headings yet', { exact: true }), 'No headings yet');
  assert.equal(await page.locator('[role="tab"][data-note-tab="outline"]').count(), 1, 'the tab stays in the bar');
  // typing ## Termíny on the Note tab
  await tapTab(page, 'note');
  const body = await must(noteBody(page), 'the body');
  await body.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## Termíny');
  await tapTab(page, 'outline');
  const rows = await eventually(() => rowsOf(page), (r) => r.length === 1, 2000);
  assert.deepEqual(rows.map((r) => [r.text, r.level]), [['Termíny', 1]], 'one row Termíny at depth 1');
  void core;
  await page.close();
  // Plán's Outline tab shown: another program appends ## Rezervy
  const p = await phonePage(browser);
  const pc = await startTabs(p, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(p, 'Plán');
  await tapTab(p, 'outline');
  const pos = await scrollPanel(p, 'outline', { by: 100 });
  await pc.setFile(T.plan, ((await pc.files())[nfc(T.plan)] ?? '') + '\n## Rezervy\n\nText.\n');
  const after = await eventually(() => rowsOf(p), (r) => r.at(-1)?.text === 'Rezervy', 2000);
  assert.equal(after.at(-1)?.text, 'Rezervy', 'Rezervy is added at the end within 2 s');
  assert.ok(Math.abs((await panelScroll(p, 'outline')) - pos) <= 1, 'the tree\'s scroll position is kept');
  // Den lists Čtvrtek, Ráno, Večer
  await p.close();
  const d = await phonePage(browser);
  await startTabs(d, { fixture: 'outline', route: 'daily/2026-11-12' });
  await needTabs(d, 'Den');
  await tapTab(d, 'outline');
  assert.deepEqual((await rowsOf(d)).map((r) => r.text), ['Čtvrtek', 'Ráno', 'Večer'], 'Den lists Čtvrtek, Ráno, Večer');
  await d.close();
  // the virtual daily/2026-11-13 has no tabs
  const v = await phonePage(browser);
  await startTabs(v, { fixture: 'outline', route: 'daily/2026-11-13' });
  await must(noteBody(v), 'the virtual day', 6000);
  assert.equal(await v.getByRole('tablist', { name: 'Note views' }).count(), 0, 'the virtual day has no tabs');
  await v.close();
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-25

test('fr_edt_11_ac25_outline_with_source_and_read_views', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(page, 'Plán');
  const before = await fileStateOf(core);
  await moreButtonClick(page, 'Show Markdown source');
  const src = await must(panelOf(page, 'note').getByRole('region', { name: /^⟦?Markdown source⟧?$/ }), 'the source view');
  await tapTab(page, 'outline');
  assert.deepEqual((await rowsOf(page)).map((r) => r.text), PLAN_ROWS.map((r) => r[0]), 'the same 11 rows');
  await outlineItems(page).filter({ hasText: /^Den 1$/ }).first().click();
  assert.ok(await selectedIs(page, 'note'), 'the jump selects Note');
  await sleep(400);
  const line = await src.evaluate((s) => {
    const p = s.closest('section[data-note-panel]') as HTMLElement;
    const lines = [...s.querySelectorAll('.cm-line, [data-line], div, span')].filter((l) => (l as HTMLElement).innerText?.trim() === '## Den 1');
    const l = lines[0] as HTMLElement | undefined;
    return l ? { top: l.getBoundingClientRect().top - p.getBoundingClientRect().top, flash: !!l.closest('[data-outline-flash]') || l.hasAttribute('data-outline-flash') } : null;
  });
  assert.ok(line && Math.abs(line.top - 24) <= 2, `Den 1's line top is 24 px below the page's top (${JSON.stringify(line)})`);
  assert.ok(line!.flash, 'with the flash');
  await assertZeroWrites(core, before, 'the source view');
  await page.close();
  // Rozbitá (invalid frontmatter, so the source view, NFR-REL-03; AC-25 as changed by D-3065)
  const r = await phonePage(browser);
  const rc = await startTabs(r, { fixture: 'outline', route: `note/${T.rozbita}` });
  await needTabs(r, 'Rozbitá');
  const b = await fileStateOf(rc);
  await tapTab(r, 'outline');
  assert.deepEqual((await rowsOf(r)).map((x) => x.text), ['První v rozbité', 'Druhý v rozbité'], 'Rozbitá lists its two headings');
  await outlineItems(r).nth(1).click();
  assert.ok(await selectedIs(r, 'note'), 'the jump works');
  await sleep(400);
  const rsrc = await must(panelOf(r, 'note').getByRole('region', { name: /^⟦?Markdown source⟧?$/ }), 'Rozbitá shows the source view');
  const rl = await rsrc.evaluate((s) => {
    const p = s.closest('section[data-note-panel]') as HTMLElement;
    const l = [...s.querySelectorAll('.cm-line, [data-line], div, span')].find((e) => (e as HTMLElement).innerText?.trim() === '## Druhý v rozbité') as HTMLElement | undefined;
    if (!l) return { region: true, line: null };
    const pr = p.getBoundingClientRect(), lr = l.getBoundingClientRect();
    return { region: true, line: { top: lr.top - pr.top, bottom: lr.bottom - pr.top, height: pr.height } };
  });
  assert.ok(rl?.region, 'Rozbitá shows the source view');
  assert.ok(rl?.line && rl.line.top >= -0.5 && rl.line.bottom <= rl.line.height + 0.5, `the jump scrolls the source view to Druhý v rozbité's line (${JSON.stringify(rl)})`);
  await assertZeroWrites(rc, b, 'the source view');
  void flat;
  await r.close();
});
