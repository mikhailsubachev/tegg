// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md RA24:
// - FR-UX-07 AC-19 (the status line `Sync progress` below the app bar only for the sign-in, folder-gone and full states,
//   which stay and open `settings/sync`; none while files move, when `main` keeps its place, nor for the quiet statuses;
//   not modal; no sync icon in the app bar; D-3593);
// - FR-UX-07 AC-20 (`Syncing` beside `Save state` in a note's title line while files move; D-3592);
// - FR-SYN-20 AC-12 (L5p: Offline, busy, full and gone as the page shows them; saving goes on offline);
// - FR-SYN-20 AC-15 (L5p: `Sign in to Google again` on the status line and the card, `Sign in` signs in again).
// Contract docs/contracts/android-sync.md §10.3, §12.1, §12.3, §12.5, §13.2. Written from the ACs and the contract
// only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  appBar, bodyFocused, eventually, flat, FRAME, goNote, h1Is, hitArea, keyboard, main, menuPage, must, needBody, nfc, noteBody, openMenu, phonePage, rect, seen,
  setCaret, sidewaysOverflow, sleep, SMALL, type PhoneOptions, type Rect,
} from './phone-helpers';
import { needCommand, P, startSyncPhone, statusLine, syncFake, syncMark, syncVault, T, type SyncHandle, type SyncStatus } from './phone-sync';
import { hitBox, needTabs, overlap, panelOf, TAB_KEYS, TAB_NAME, tabSaveState, tapTab, typeChipOf, type TabKey } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const lineText = async (page: Page) => flat(await statusLine(page).first().innerText().catch(() => ''));
const cardShows = async (page: Page, text: string, ms = 3000) => (await eventually(async () => flat(await main(page).first().innerText().catch(() => '')), (t) => t.includes(nfc(text)), ms)).includes(nfc(text));

// ------------------------------------------------------------------------------------------------ FR-UX-07 AC-19

/** Anything named `Sync progress` on the page, shown or not. */
const anyProgress = (page: Page) => page.locator('[role="status"][aria-label="Sync progress"]');

test('fr_ux_07_ac19_sync_status_line', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'inbox' });
  await must(main(page).getByText('Nápad na čtvrtek').first(), 'the Inbox lists Nápad na čtvrtek', 5000);
  assert.equal(await statusLine(page).count(), 0, 'Up to date: no status line');
  // lasting statuses: the line shows directly below the app bar, stays and opens settings/sync
  for (const [s, text] of [['needsSignIn', T.signInAgain], ['folderGone', T.folderGone], ['driveFull', T.full]] as [SyncStatus, string][]) {
    await core.set({ status: s, remaining: 0 });
    assert.equal(await eventually(() => lineText(page), (t) => t === text, 2000), text, `${s}: the line reads "${text}"`);
    const [bar, box] = [await rect(appBar(page)), await rect(statusLine(page))];
    assert.ok(bar && box && Math.abs(box.top - bar.bottom) <= 1, `${s}: directly below the app bar (bar bottom ${bar?.bottom}, line top ${box?.top})`);
    await sleep(1500); // fixed-wait: the line must still be there later
    assert.equal(await lineText(page), text, `${s}: it stays until resolved`);
  }
  // with the indexing line shown too: right below it
  await core.emit('index:progress', { done: 120, total: 500, state: 'running' });
  const indexing = page.locator('[role="status"][aria-label="Indexing progress"]');
  await must(indexing, 'the indexing line');
  const [ix, sy] = [await settledRect(page, indexing, 'the indexing line'), await settledRect(page, statusLine(page), 'the status line')];
  assert.ok(Math.abs(sy.top - ix.bottom) <= 1, `under the indexing line (its bottom ${ix.bottom}, line top ${sy.top})`);
  await core.emit('index:progress', { done: 500, total: 500, state: 'done' });
  // not modal: with the line shown, the Menu page and a row open, and the editor writes
  await openMenu(page);
  assert.ok(await seen(menuPage(page), 1000), 'the Menu page opens');
  await goNote(page, 'Rozpočet výletu');
  assert.equal(await lineText(page), T.full, 'the line shows on a note too');
  await setCaret(page, 'Vlak 400 Kč.', 'end');
  await page.keyboard.type(' Žluťoučký autobus.');
  assert.ok((await eventually(() => core.writesTo(), (w) => w.includes(P.rozpocet), 5000)).includes(P.rozpocet), 'typing saves');
  await (await needCommand(page, 'sync.open', 'the status line')).click();
  assert.ok(await h1Is(page, T.title), 'a tap on the line opens settings/sync');
  await core.set({ status: 'upToDate' });
  assert.equal(await eventually(() => statusLine(page).count(), (n) => n === 0, 2000), 0, 'resolved: the line goes');
  // quiet statuses: no line
  for (const s of ['offline', 'retrying', 'paused', 'upToDate'] as SyncStatus[]) {
    await core.set({ status: s, remaining: 0 });
    await sleep(300); // fixed-wait: nothing may appear
    assert.equal(await statusLine(page).count(), 0, `${s}: no status line`);
  }
  // no sync icon in the app bar
  const names = await appBar(page).locator('button, [role="button"], [role="img"], svg[aria-label]').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? '').trim()));
  assert.deepEqual(names.filter((n) => /sync|drive/i.test(n)), [], 'no sync icon in the app bar');
});

test('fr_ux_07_ac19_no_line_while_files_move', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'inbox' });
  await must(main(page).getByText('Nápad na čtvrtek').first(), 'the Inbox lists Nápad na čtvrtek', 5000);
  const before = await settledRect(page, main(page), 'main');
  // a run moving 12 files, with `main` and the statuses read in every frame
  await page.evaluate(() => {
    const w = window as any;
    w.__ac19 = { frames: 0, shown: [] as string[], places: [] as string[], on: true };
    const look = () => {
      if (!w.__ac19.on) return;
      w.__ac19.frames++;
      const p = document.querySelector('[role="status"][aria-label="Sync progress"]') as HTMLElement | null;
      if (p && !w.__ac19.shown.includes(p.innerText.trim())) w.__ac19.shown.push(p.innerText.trim());
      const m = [...document.querySelectorAll('main')].find((e) => e.getClientRects().length > 0);
      const r = m?.getBoundingClientRect();
      const at = r ? [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10).join() : 'gone';
      if (!w.__ac19.places.includes(at)) w.__ac19.places.push(at);
      requestAnimationFrame(look);
    };
    look();
  });
  await core.run('full', { files: 12, stepMs: 100 });
  await sleep(300); // fixed-wait: the frames after the run's end are read too
  const saw = await page.evaluate(() => { const a = (window as any).__ac19; a.on = false; return a as { frames: number; shown: string[]; places: string[] }; });
  assert.ok(saw.frames >= 5, `the page was read during the run (${saw.frames} frames)`);
  assert.deepEqual(saw.shown, [], 'on a list page nothing shows while files move');
  assert.deepEqual(saw.places, [[before.left, before.top, before.width, before.height].map((n) => Math.round(n * 10) / 10).join()], 'main keeps its place and height through the run (left, top, width, height)');
  // on a note: `Syncing` (AC-20) and no line
  await goNote(page, 'Výlet');
  await core.set({ status: 'syncing', remaining: 12 });
  await must(syncMark(panelOf(page, 'note')), 'the note shows Syncing (AC-20)');
  assert.equal(await statusLine(page).count(), 0, 'on a note no line shows while files move');
});

// ------------------------------------------------------------------------------------------------ FR-UX-07 AC-20

const REVIEW_NOTE = 'Quick Notes/Nápad na čtvrtek.md';
const LONG_NOTE = 'Pages/Dlouhý typ.md';
const LONG_TYPE = 'Žluťoučký kůň úpěl ďábelské ódy a příliš dlouhý název typu';
/** `sync/` with a tag on both notes and a note of a reviewed type with a long name. */
const markVault = () => syncVault((files) => {
  for (const p of [P.vylet, REVIEW_NOTE]) files[nfc(p)] = files[nfc(p)].replace(/^created:/m, 'tags: [cesta, čaj]\ncreated:');
  files['.tegg/types/dlouhy.yml'] = `version: 1\nname: ${LONG_TYPE}\nplural: Dlouhé typy\nsystem: false\nfolder: Dlouhé typy\nicon: zap\ncolor: yellow\nreview: true\npreview: []\nattributes: []\n`;
  files[nfc(LONG_NOTE)] = '---\nid: 01JBAN4000000000000000S020\ntype: dlouhy\ntitle: Dlouhý typ\nreview: unreviewed\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nText poznámky.\n';
});
const NOTES = [
  { path: P.vylet as string, title: 'Výlet', text: 'Plán cesty.', review: false },
  { path: REVIEW_NOTE, title: 'Nápad na čtvrtek', text: 'Zkusit novou čajovnu.', review: true },
];
const reviewButton = (page: Page) => panelOf(page, 'note').getByRole('checkbox', { name: 'Mark reviewed', exact: true });

async function openMarked(page: Page, n: { path: string; title: string; review: boolean }, o: PhoneOptions = {}): Promise<SyncHandle> {
  const core = await startSyncPhone(page, { vault: markVault(), route: `note/${n.path}`, ...o });
  await needTabs(page, n.title);
  assert.ok(await h1Is(page, n.title, 5000), `${n.title} opens`);
  if (n.review) await must(reviewButton(page), `${n.title}: the Review button`); else assert.equal(await reviewButton(page).count(), 0, `${n.title}: no Review button`);
  await savedOn(page, 'note', n.title);
  return core;
}
async function savedOn(page: Page, k: TabKey, how: string) {
  const text = await eventually(async () => flat(await tabSaveState(page, k).first().textContent().catch(() => '')), (t) => t === 'Saved', 3000);
  assert.equal(text, 'Saved', `${how}: Save state is Saved`);
  assert.ok(await seen(tabSaveState(page, k).locator('svg').first(), 1000), `${how}: with its checkmark`);
}
/** The rectangle once it is the same in two reads 150 ms apart. */
async function settledRect(page: Page, loc: ReturnType<Page['locator']>, what: string): Promise<Rect> {
  let last = await rect(loc);
  const r = await eventually(async () => {
    await page.waitForTimeout(150); // fixed-wait: the distance between the two reads
    const now = await rect(loc);
    const same = !!now && !!last && now.left === last.left && now.top === last.top && now.width === last.width && now.height === last.height;
    last = now;
    return same ? now : null;
  }, (x) => x !== null, 5000);
  assert.ok(r, `${what} is shown and stands still`);
  return r!;
}
const markOn = (page: Page, k: TabKey, how: string) => must(syncMark(panelOf(page, k)).first(), `${how}: Syncing in the title line`, 2000);
const show = (r: Rect) => `${r.left}…${r.right} × ${r.top}…${r.bottom}`;

test('fr_ux_07_ac20_syncing_beside_save_state', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const n of NOTES) {
    const page = await phonePage(browser);
    const core = await openMarked(page, n);
    await core.set({ status: 'syncing', remaining: 12 });
    for (const k of TAB_KEYS) {
      const how = `${n.title}, ${TAB_NAME[k]}`;
      if (k !== 'note') {
        await tapTab(page, k);
        await savedOn(page, k, `${how}, while files move`);
        assert.equal(await syncMark(panelOf(page, k)).count(), 0, `${how}: the line with the title shows no Syncing`);
        continue;
      }
      const mark = await markOn(page, k, how);
      assert.equal(await syncMark(panelOf(page, k)).count(), 1, `${how}: once`);
      assert.equal(await mark.getAttribute('aria-label'), 'Sync progress', `${how}: the status Sync progress`);
      assert.equal(await mark.getAttribute('aria-live'), 'polite', `${how}: a polite live region`);
      assert.equal(flat(await mark.innerText()), T.short, `${how}: it reads "Syncing", without a count`);
      // the computed width: the icon's box grows and shrinks while it turns
      const icon = await mark.evaluate((e) => { const i = e.querySelector('svg'); return i ? parseFloat(getComputedStyle(i).width) : 0; });
      assert.ok(icon >= 12 && icon <= 20, `${how}: with a small icon (${icon} px)`);
      await savedOn(page, k, `${how}, while files move`);
      const [m, s] = [await rect(mark), await rect(tabSaveState(page, k))];
      assert.ok(m && s, `${how}: both have a box`);
      const mid = (r: Rect) => r.top + r.height / 2;
      assert.ok(Math.abs(mid(m!) - mid(s!)) <= 1, `${how}: vertically centred on Save state (${mid(m!)}, ${mid(s!)})`);
      const after = n.review;
      const gap = after ? m!.left - s!.right : s!.left - m!.right;
      assert.ok(gap >= -0.5 && gap <= 16, `${how}: right ${after ? 'after' : 'before'} Save state (Syncing ${show(m!)}, Save state ${show(s!)})`);
      const between = await panelOf(page, k).locator('[data-title-line]').first().evaluate((line) => {
        const all = [...line.querySelectorAll('.save-state, .sync-mark, .type-chip, h1, [role="checkbox"]')].map((e) => (e.matches('.save-state') ? 'save' : e.matches('.sync-mark') ? 'sync' : 'other'));
        return Math.abs(all.indexOf('save') - all.indexOf('sync'));
      });
      assert.equal(between, 1, `${how}: nothing stands between the two`);
    }
    await page.close();
  }
});

test('fr_ux_07_ac20_nothing_in_the_note_moves', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const n of NOTES) for (const typing of [false, true]) {
    const page = await phonePage(browser);
    const core = await openMarked(page, n);
    const how = `${n.title}${typing ? ', the caret in the body and the keyboard shown' : ''}`;
    await must(panelOf(page, 'note').locator('[data-note-tags]'), `${how}: the tags row`);
    if (typing) {
      await setCaret(page, n.text, 'end');
      await keyboard(page, true);
      assert.ok(await bodyFocused(page), `${how}: the body has the focus`);
    }
    await settledRect(page, noteBody(page).locator(':scope > *').first(), `${how}: the first block`);
    // every frame: how far each part is from its first place, and whether Syncing shows
    await page.evaluate((review) => {
      const w = window as any;
      const panel = document.querySelector('section[data-note-panel="note"]')!;
      const parts: Record<string, () => Element | null | undefined> = {
        title: () => panel.querySelector('h1'),
        'tags row': () => panel.querySelector('[data-note-tags]'),
        'first block': () => panel.querySelector('[role="textbox"][aria-label="Note body"]')?.firstElementChild,
        'Save state': () => panel.querySelector('[data-title-line] [role="status"][aria-label="Save state"]'),
        ...(review ? { 'Review button': () => panel.querySelector('[data-title-line] [role="checkbox"]') } : {}),
      };
      const read = (k: string) => { const r = parts[k]()?.getBoundingClientRect(); return r ? [r.left, r.top, r.right, r.bottom] : null; };
      const first = Object.fromEntries(Object.keys(parts).map((k) => [k, read(k)]));
      const a = (w.__ac20 = { on: true, parts: Object.keys(parts).filter((k) => first[k]), marked: 0, bare: 0, moved: {} as Record<string, number> });
      const look = () => {
        if (!a.on) return;
        if (panel.querySelector('[data-title-line] .sync-mark')) a.marked++; else a.bare++;
        for (const k of Object.keys(parts)) {
          const now = read(k), was = first[k];
          const d = now && was ? Math.max(...now.map((x, i) => Math.abs(x - was[i]))) : 9999;
          if (d > 0.5) a.moved[k] = Math.max(a.moved[k] ?? 0, Math.round(d * 10) / 10);
        }
        requestAnimationFrame(look);
      };
      look();
    }, n.review);
    for (let i = 0; i < 2; i++) await core.run('full', { files: 3, stepMs: 250 });
    assert.equal(await eventually(() => syncMark(page).count(), (c) => c === 0, 1500), 0, `${how}: Syncing went`);
    await sleep(200); // fixed-wait: the frames after it went are read too
    const saw = await page.evaluate(() => { const a = (window as any).__ac20; a.on = false; return a as { parts: string[]; marked: number; bare: number; moved: Record<string, number> }; });
    assert.deepEqual(saw.parts, ['title', 'tags row', 'first block', 'Save state', ...(n.review ? ['Review button'] : [])], `${how}: every part was found`);
    assert.ok(saw.marked > 0 && saw.bare > 0, `${how}: Syncing came and went (frames with it: ${saw.marked}, without: ${saw.bare})`);
    assert.deepEqual(saw.moved, {}, `${how}: nothing moves by more than 0.5 px (px moved)`);
    if (typing) assert.ok(await bodyFocused(page), `${how}: the body keeps the focus`);
    await page.close();
  }
});

test('fr_ux_07_ac20_only_while_files_move', async ({ page }) => {
  const core = await openMarked(page, NOTES[0]);
  assert.equal(await anyProgress(page).count(), 0, 'Up to date: nothing');
  const run = core.run('full', { files: 6, stepMs: 200 });
  run.catch(() => undefined); // awaited below; a failed assertion before that closes the page
  await markOn(page, 'note', 'during a run');
  await run;
  const t0 = Date.now();
  assert.equal(await eventually(() => syncMark(page).count(), (c) => c === 0, 1500), 0, 'it goes after the run');
  assert.ok(Date.now() - t0 <= 1200, `within 1 s of the run's end (${Date.now() - t0} ms)`);
  for (const s of ['offline', 'retrying', 'paused', 'needsSignIn', 'folderGone', 'driveFull', 'deletionsHeld', 'signedOut', 'upToDate'] as SyncStatus[]) {
    await core.set({ status: s, remaining: 4 });
    await sleep(300); // fixed-wait: nothing may appear
    assert.equal(await syncMark(page).count(), 0, `${s}: no Syncing`);
  }
  await core.set({ status: 'syncing', remaining: 0 });
  await sleep(300); // fixed-wait: nothing may appear
  assert.equal(await anyProgress(page).count(), 0, 'syncing with no file left: nothing');
});

test('fr_ux_07_ac20_typing_while_files_move', async ({ page }) => {
  const core = await openMarked(page, NOTES[0]);
  await setCaret(page, NOTES[0].text, 'end');
  const run = core.run('full', { files: 12, stepMs: 150 });
  run.catch(() => undefined); // awaited below
  await markOn(page, 'note', 'during the run');
  await page.keyboard.type(' Žluťoučký kůň úpěl.', { delay: 30 });
  assert.ok(await bodyFocused(page), 'the body keeps the focus');
  await run;
  assert.ok(flat(await noteBody(page).innerText()).includes(`${NOTES[0].text} Žluťoučký kůň úpěl.`), 'the typed text is complete');
  assert.ok((await eventually(() => core.writesTo(), (w) => w.includes(NOTES[0].path), 5000)).includes(NOTES[0].path), 'and saved');
});

test('fr_ux_07_ac20_a_tap_opens_settings_sync', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const n of NOTES) for (const by of ['tap', 'Enter', 'Space'] as const) {
    const page = await phonePage(browser);
    const core = await openMarked(page, n);
    await core.set({ status: 'syncing', remaining: 12 });
    const how = `${n.title}, ${by}`;
    const mark = await markOn(page, 'note', how);
    const hit = await hitArea(mark);
    assert.ok(hit.width >= 47.5 && hit.height >= 47.5, `${how}: a 48 × 48 hit area (${hit.width} × ${hit.height})`);
    if (n.review) {
      const b = await hitBox(reviewButton(page));
      assert.ok(b.right - b.left >= 47.5 && b.bottom - b.top >= 47.5, `${how}: the Review button keeps its 48 × 48 hit area`);
    }
    if (by === 'tap') {
      const r = await rect(mark);
      assert.ok(r, `${how}: it has a box`);
      await page.touchscreen.tap(r!.x + r!.width / 2, r!.y + r!.height / 2);
    } else {
      await mark.focus();
      await page.keyboard.press(by);
    }
    assert.ok(await h1Is(page, T.title), `${how}: settings/sync opens`);
    await page.close();
  }
});

test('fr_ux_07_ac20_long_type_name_at_360', async ({ page }) => {
  const core = await openMarked(page, { path: LONG_NOTE, title: 'Dlouhý typ', review: true }, { viewport: SMALL });
  const chip0 = await settledRect(page, typeChipOf(page), 'the type chip');
  const review0 = await settledRect(page, reviewButton(page), 'the Review button');
  const block = noteBody(page).locator(':scope > *').first();
  const block0 = await settledRect(page, block, 'the first block');
  assert.ok(chip0.width > 100, `positive control: the long type name fills the line (${chip0.width} px)`);
  await core.set({ status: 'syncing', remaining: 12 });
  const mark = await markOn(page, 'note', '360 × 800');
  const boxes: [string, Rect][] = [
    ['the type chip', await settledRect(page, typeChipOf(page), 'the type chip')], ['Save state', await settledRect(page, tabSaveState(page, 'note'), 'Save state')],
    ['Syncing', await settledRect(page, mark, 'Syncing')], ['the Review button', await settledRect(page, reviewButton(page), 'the Review button')],
  ];
  for (const [i, [name, r]] of boxes.entries()) {
    assert.ok(r.left >= -0.5 && r.right <= SMALL.width + 0.5, `${name} is on the screen (${show(r)})`);
    for (const [other, q] of boxes.slice(i + 1)) assert.ok(!overlap(r, q), `${name} (${show(r)}) and ${other} (${show(q)}) don't overlap`);
  }
  // the text's own box: it may not spill out of the mark, over its neighbours
  const text = await mark.evaluate((e) => { const g = document.createRange(); g.selectNodeContents(document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode()!); const r = g.getBoundingClientRect(); return { left: r.left, right: r.right }; });
  assert.ok(text.left >= boxes[2][1].left - 1 && text.right <= boxes[2][1].right + 1, `the text stays inside Syncing's box (${text.left}…${text.right} in ${show(boxes[2][1])})`);
  assert.equal(flat(await mark.innerText()), T.short, 'it reads "Syncing" in full');
  assert.ok(boxes[0][1].width < chip0.width - 1, `the type chip gets narrower (${chip0.width} → ${boxes[0][1].width})`);
  assert.ok(Math.abs(boxes[3][1].left - review0.left) <= 0.5 && Math.abs(boxes[3][1].top - review0.top) <= 0.5, `the Review button keeps its place (${show(review0)} → ${show(boxes[3][1])})`);
  const block1 = await settledRect(page, block, 'the first block');
  assert.ok(Math.abs(block1.left - block0.left) <= 0.5 && Math.abs(block1.top - block0.top) <= 0.5, `the body keeps its place (${show(block0)} → ${show(block1)})`);
  const side = await sidewaysOverflow(page);
  assert.ok(side.scrollWidth <= side.innerWidth, `no sideways scroll (${side.scrollWidth} > ${side.innerWidth})`);
});

test('fr_ux_07_ac20_the_icon_turns_unless_reduced_motion', async ({ browser }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const page = await phonePage(browser);
    const core = await openMarked(page, NOTES[0], { viewport: FRAME, reducedMotion });
    await core.set({ status: 'syncing', remaining: 12 });
    const mark = await markOn(page, 'note', reducedMotion);
    assert.ok(await seen(mark.locator('svg'), 1000), `${reducedMotion}: the icon shows`);
    // the computed rotation of the icon and its wrappers over 600 ms, and the running animations
    const saw = await mark.evaluate(async (e) => {
      const svg = e.querySelector('svg')!;
      const els: Element[] = [...svg.querySelectorAll('*')];
      for (let x: Element | null = svg; x; x = x === e ? null : x.parentElement) els.push(x);
      const turns = new Set<string>();
      const end = performance.now() + 600;
      while (performance.now() < end) {
        turns.add(els.map((x) => { const s = getComputedStyle(x); return `${s.transform} ${s.rotate}`; }).join('|'));
        await new Promise((r) => requestAnimationFrame(r));
      }
      return { turns: turns.size, endless: els.flatMap((x) => x.getAnimations()).filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length };
    });
    if (reducedMotion === 'reduce') assert.deepEqual(saw, { turns: 1, endless: 0 }, 'reduce: the icon stands still');
    else assert.ok(saw.turns >= 3 && saw.endless >= 1, `it turns as long as it shows (${JSON.stringify(saw)})`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-12 (L5p)

test('fr_syn_20_ac12_offline_busy_full_gone', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ status: 'offline' }) });
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  assert.ok(await cardShows(page, T.offline) && await cardShows(page, T.offlineText), 'Offline with sync.offlineText');
  await core.set({ status: 'retrying' });
  assert.ok(await cardShows(page, T.retrying), 'busy: "Google Drive is busy. Tegg will try again."');
  await core.set({ status: 'driveFull' });
  assert.ok(await cardShows(page, T.full) && await cardShows(page, T.fullText), 'full: "Google Drive is full" with sync.fullText');
  await core.set({ status: 'folderGone' });
  assert.ok(await cardShows(page, T.folderGone), 'gone: "The vault\'s Drive folder can\'t be found"');
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'no error dialog for any of them');
  // offline, a note still saves
  await core.set({ status: 'offline' });
  const other = await page.context().newPage();
  const c2 = await startSyncPhone(other, { route: `note/${P.rozpocet}`, sync: syncFake({ status: 'offline' }) });
  const body = await needBody(other, 'Rozpočet výletu');
  await body.click();
  await other.keyboard.press('End');
  await other.keyboard.type(' Autobus 300 Kč.');
  const written = await eventually(() => c2.writesTo(), (w) => w.includes(P.rozpocet), 5000);
  assert.ok(written.includes(P.rozpocet), 'offline: the edit saves (note_write)');
  assert.equal(await other.getByRole('alertdialog').count(), 0, 'offline: no error dialog');
  await other.close();
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-15 (L5p)

test('fr_syn_20_ac15_expired_or_revoked_token', async ({ page }) => {
  const core = await startSyncPhone(page, { route: `note/${P.vylet}`, sync: syncFake({ status: 'needsSignIn' }) });
  assert.equal(await eventually(() => lineText(page), (t) => t === T.signInAgain, 3000), T.signInAgain, 'the status line: "Sign in to Google again"');
  await (await needCommand(page, 'sync.open', 'the status line')).click();
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  assert.ok(await cardShows(page, T.signInAgain), 'the card: "Sign in to Google again"');
  const n = (await core.syncCalls()).length;
  await sleep(800);
  assert.deepEqual((await core.syncCalls()).slice(n).filter((c) => !['sync_state', 'sync_signal'].includes(c.cmd)).map((c) => c.cmd), [], 'no run is asked for until signed in');
  await (await needCommand(main(page), 'sync.signIn', 'Sign in')).click();
  assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_sign_in'), (v) => v, 2000), 'Sign in calls sync_sign_in');
  assert.ok(await cardShows(page, T.upToDate), 'signed in again: Up to date');
  assert.equal(await eventually(() => statusLine(page).count(), (x) => x === 0, 2000), 0, 'the line goes once signed in');
});
