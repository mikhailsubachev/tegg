// D-3601, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md § "Renaming a note on the
// phone":
// - FR-EDT-01 AC-21 (the title is a field in a renamable vault, and where it stays fixed);
// - FR-FMT-08 AC-12 (the commit gestures rename, typing doesn't; no-op commits; typing right after the commit);
// - FR-LNK-03 AC-28 (the job's status with `Undo`, the list of notes not updated, an interrupted rename).
// Contract docs/contracts/android-sync.md §27.3, §27.4; the rename rules are rename.md's (ms4-jobs §8, §10). The fake
// core's `note_rename`, `job_undo` and `job_redo` are the desktop's; `sync_state.canRename` comes from `syncFake`.
//
// The vault is `syncVault()` plus Cesta vlakem and Seznam věcí. Výlet and Cesta vlakem link to Rozpočet výletu, no note
// links to Cesta vlakem. An interrupted rename reaches the page through `VaultInfo.interrupted` (ms4-jobs §8), which the
// fake core never sets, so AC-28's test puts it into the answers of `vault_start` and `vault_current`.
//
// Red-test readings (reported): AC-28's `{n} notes not updated` is the desktop's text (D-731); "looks like the fixed title" compares the same note with `canRename`
// false; the description on read-only, daily and trashed notes isn't checked, as the AC names only "without a field".
// Every lookup goes through `must`/node:assert, so a missing element fails an assertion (TS-I1). Synthetic data only
// (D-62). Written from the ACs and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { absent } from './helpers';
import {
  SMALL, barButton, bodyFocused, bottomBar, caretInfo, eventually, flat, goNote, mergeBanner, must, needBody, nfc, phonePage, rect, rx,
  seen, setCaret, sleep, systemBack, tap, tapText, titleField, type PhoneHandle, type PhoneOptions, type Rect,
} from './phone-helpers';
import { ime } from './phone-ime';
import { P, startSyncPhone, syncFake, syncVault, type SyncFake, type SyncHandle } from './phone-sync';
import { moreButtonClick, needTabs, panelH1, panelOf, routeNow, tapTab, titleH1Count, type TabKey } from './phone-tabs-helpers';
import { args, callsOf, fileEventually, jobStatus, notUpdatedEntry, notUpdatedList } from './rename-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const VLAKEM = 'Pages/Cesta vlakem.md';
const VLAKEM_TEXT = '---\nid: 01JBAN4000000000000000S0R1\ntype: page\ntitle: Cesta vlakem\n---\nCena je v [[Rozpočet výletu|rozpočtu]].\n';
const DLOUHY = 'Pages/Seznam věcí.md';
const LONG_TITLE = 'Seznam věcí na pětidenní výlet do Vysokých Tater včetně náhradního oblečení, lékárničky a map pro všechny účastníky cesty';
const NAKLADY = 'Pages/Náklady výletu.md';
const RIP = 'Pages/Cesta na Říp.md';
const MAC = 'Rename this note on the Mac.';

const vault = (edit?: (files: Record<string, string>) => void) => syncVault((f) => {
  f[VLAKEM] = VLAKEM_TEXT;
  f[DLOUHY] = `---\nid: 01JBAN4000000000000000S0R2\ntype: page\ntitle: ${LONG_TITLE}\n---\nStan.\n`;
  edit?.(f);
});
type Start = PhoneOptions & { sync?: SyncFake; path?: string };
/** The phone on `path` (default Výlet) in a renamable vault, with its note tabs shown. */
async function open(page: Page, o: Start = {}): Promise<SyncHandle> {
  const { path = P.vylet, ...rest } = o;
  const core = await startSyncPhone(page, { vault: vault(), route: `note/${path}`, ...rest });
  await needTabs(page, path);
  return core;
}
const needTitle = (page: Page, what = 'the Note tab in a renamable vault') => must(titleField(page), `${what}: the textbox "Title"`, 4000);
const noField = async (page: Page, title: string, what: string) => {
  assert.equal(await eventually(async () => flat(await panelH1(page, 'note').first().innerText().catch(() => '')), (t) => t === title, 4000), title, `${what}: the h1 shows the title`);
  assert.ok(await absent(titleField(page), 2000), `${what}: no textbox "Title"`);
};
/** Taps the title, selects it all and types `title` with the phone's keyboard ('' empties the field). */
async function typeTitle(page: Page, title: string) {
  const f = await needTitle(page);
  await tap(page, f, 'the textbox "Title"');
  assert.ok(await eventually(() => f.evaluate((e) => e === document.activeElement), (v) => v, 2000), 'a tap on the Title focuses it');
  await f.evaluate((e) => {
    if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) { e.select(); return; }
    getSelection()!.selectAllChildren(e);
  });
  await ime(page, title === '' ? [{ backspace: true }] : [{ text: title }]);
}
const fieldText = async (page: Page) => flat(await titleField(page).first().evaluate((e) => ((e as HTMLInputElement).value ?? (e as HTMLElement).innerText)).catch(() => ''));
const renames = (core: PhoneHandle) => callsOf(core, 'note_rename');
/** The rename happened once: the file is at `to` with its title, nothing is at `from`. */
async function renamedOnce(core: PhoneHandle, want: { path: string; title: string; fromTitle: string }, to: string, how: string) {
  const calls = await eventually(() => renames(core), (c) => c.length > 0, 3000);
  assert.deepEqual(calls.map(args), [want], `${how}: exactly one note_rename(path, title, fromTitle)`);
  const text = await fileEventually(core, to, (t) => t !== undefined);
  assert.match(text ?? '', new RegExp(`^title: ${want.title}\\s*$`, 'm'), `${how}: ${to} has title: ${want.title}`);
  assert.equal((await core.files())[nfc(want.path)], undefined, `${how}: ${want.path} is gone`);
  await sleep(600); // fixed-wait: no second rename may follow (a blur after Enter, a tab switch)
  assert.equal((await renames(core)).length, 1, `${how}: still one note_rename`);
}
/** `loc` lies inside the viewport and above the bottom bar. */
async function insideScreen(page: Page, loc: Locator, what: string): Promise<Rect> {
  const [r, bar] = [await rect(loc), await rect(bottomBar(page))];
  const v = page.viewportSize()!;
  assert.ok(r && bar, `${what}: has a box, and so has the bottom bar`);
  assert.ok(r!.left >= -0.5 && r!.right <= v.width + 0.5 && r!.top >= -0.5, `${what}: inside the screen (${JSON.stringify(r)})`);
  assert.ok(r!.bottom <= bar!.top + 0.5, `${what}: above the bottom bar (${r!.bottom} ≤ ${bar!.top})`);
  return r!;
}

// ------------------------------------------------------------------------------------------------ FR-EDT-01 AC-21

test('fr_edt_01_ac21_title_field_in_a_renamable_vault', async ({ page }) => {
  const core = await open(page);
  const f = await needTitle(page);
  assert.equal(await fieldText(page), 'Výlet', 'the field holds the note\'s title');
  const h1 = panelH1(page, 'note').filter({ has: page.getByRole('textbox', { name: rx('Title') }) });
  assert.equal(await h1.count(), 1, 'the Note tab\'s h1 holds the field');
  assert.equal(await titleH1Count(page), 1, 'exactly one h1 in the accessibility tree');
  for (const [what, loc] of [['the field', f], ['the h1', h1]] as const) {
    assert.deepEqual(await loc.first().evaluate((e) => [e.getAttribute('aria-description'), e.getAttribute('aria-describedby')]), [null, null], `${what} has no description`);
  }
  // the other tabs: the fixed h1 without the Mac's hint
  for (const k of ['properties', 'outline', 'links', 'graph'] as TabKey[]) {
    await tapTab(page, k);
    const other = await must(panelH1(page, k), `${k}: the h1`);
    assert.equal(flat(await other.innerText()), 'Výlet', `${k}: the title as text`);
    assert.equal(await other.getAttribute('aria-description'), null, `${k}: no "${MAC}"`);
    assert.equal(await titleField(page).count(), 0, `${k}: no field`);
    assert.equal(await titleH1Count(page), 1, `${k}: one h1`);
  }
  // after a rename they show the new title
  await tapTab(page, 'note');
  await typeTitle(page, 'Cesta na Říp');
  await ime(page, [{ enter: true, via: '229' }]);
  await renamedOnce(core, { path: P.vylet, title: 'Cesta na Říp', fromTitle: 'Výlet' }, RIP, 'Enter');
  for (const k of ['properties', 'outline', 'links', 'graph'] as TabKey[]) {
    await tapTab(page, k);
    const t = await eventually(async () => flat(await panelH1(page, k).first().innerText().catch(() => '')), (x) => x === 'Cesta na Říp', 3000);
    assert.equal(t, 'Cesta na Říp', `${k}: the new title after the rename`);
  }
});

/** The h1's box, and the type and the place of the element that holds the title's text. */
const look = (page: Page, inField: boolean) => panelH1(page, 'note').first().evaluate((h, field) => {
  const e = (field ? h.querySelector('[role="textbox"], textarea, input') : h.querySelector('[data-user-content]') ?? h) as HTMLElement;
  const s = getComputedStyle(e);
  const range = document.createRange();
  range.selectNodeContents(e);
  const lines = range.getClientRects();
  const box = h.getBoundingClientRect();
  return { size: parseFloat(s.fontSize), weight: s.fontWeight, family: s.fontFamily, colour: s.color, left: lines[0]?.left ?? -1, top: lines[0]?.top ?? -1, h1Top: box.top, h1Height: box.height, h1Width: box.width, over: h.scrollWidth - h.clientWidth };
}, inField);

test('fr_edt_01_ac21_title_field_in_a_renamable_vault_looks_like_the_fixed_title', async ({ browser }) => {
  for (const [path, viewport] of [[P.vylet, undefined], [DLOUHY, SMALL]] as const) {
    const a = await phonePage(browser);
    await open(a, { path, viewport, sync: syncFake({ canRename: false }) });
    await needBody(a, path);
    await noField(a, path === DLOUHY ? LONG_TITLE : 'Výlet', `${path}: fixed with canRename false`);
    const fixed = await look(a, false);
    await a.close();
    const b = await phonePage(browser);
    await open(b, { path, viewport });
    await needBody(b, path);
    await needTitle(b, path);
    const field = await look(b, true);
    for (const k of ['size', 'left', 'top', 'h1Top', 'h1Height'] as const) {
      assert.ok(Math.abs(field[k] - fixed[k]) <= 1, `${path}: ${k} as the fixed title's, ± 1 px (${field[k]}, ${fixed[k]})`);
    }
    assert.deepEqual([field.weight, field.family, field.colour], [fixed.weight, fixed.family, fixed.colour], `${path}: the same weight, font and colour`);
    if (path === DLOUHY) {
      assert.ok(field.h1Height > 2 * field.size * 1.5, `the long title wraps (${field.h1Height} px high at ${field.size} px)`);
      assert.ok(field.over <= 0, 'and doesn\'t scroll sideways');
      assert.ok(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page doesn\'t either');
    }
    await b.close();
  }
});

test('fr_edt_01_ac21_title_field_in_a_renamable_vault_fixed_in_other_vaults', async ({ browser }) => {
  const fixed = async (page: Page, what: string) => {
    await noField(page, 'Výlet', what);
    assert.equal(await panelH1(page, 'note').first().getAttribute('aria-description'), MAC, `${what}: the h1's description (AC-18)`);
  };
  for (const [what, sync] of [['route shared', syncFake({ route: 'shared' })], ['canRename false', syncFake({ canRename: false })]] as const) {
    const page = await phonePage(browser);
    const core = await open(page, { sync });
    await needBody(page, what);
    assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_state' && c.ok), (v) => v, 3000), `${what}: sync_state has answered`);
    await sleep(500); // fixed-wait: no field may appear once the sync state is known
    await fixed(page, what);
    await page.close();
  }
  // before sync_state has answered: fixed; after the answer: the field
  const page = await phonePage(browser);
  await open(page, {
    beforeGoto: async () => { await page.addInitScript(() => {
      const w = window as any;
      const h = w.__teggFake?.handlers;
      if (!h) return;
      const answer = h.sync_state;
      const go = new Promise<void>((r) => { w.__answerSync = r; });
      h.sync_state = async (a: unknown) => { await go; return answer(a); };
    }); },
  });
  await needBody(page, 'before sync_state');
  await fixed(page, 'before sync_state has answered');
  await page.evaluate(() => (window as any).__answerSync());
  await needTitle(page, 'after sync_state has answered');
});

test('fr_edt_01_ac21_title_field_in_a_renamable_vault_not_on_notes_that_cant_be_edited', async ({ browser }) => {
  const DEN = 'Daily/2026-10-14.md';
  const KOS = '.trash/Pages/Starý plán.md';
  const files = vault((f) => {
    f[DEN] = '---\nid: 01JBAN4000000000000000S0R3\ntype: daily-note\ntitle: 2026-10-14\ndate: 2026-10-14\n---\nDnes balíme.\n';
    f[KOS] = '---\nid: 01JBAN4000000000000000S0R4\ntype: page\ntitle: Starý plán\n---\nZrušeno.\n';
  });
  const page = await phonePage(browser);
  const core = await open(page, { vault: files });
  await needTitle(page, 'control: Výlet');

  // the source view, and back
  await moreButtonClick(page, 'Show Markdown source');
  await must(page.getByRole('region', { name: rx('Markdown source') }).or(page.getByRole('textbox', { name: rx('Markdown source') })), 'the source view');
  await noField(page, 'Výlet', 'the source view');
  await moreButtonClick(page, 'Show formatted note');
  await needTitle(page, 'back in the formatted note');

  // the merge banner
  const unsaved = async (p: Page, c: SyncHandle) => {
    await needBody(p);
    await c.writeControl({ hold: true });
    await setCaret(p, 'Plán cesty.', 'end');
    await ime(p, [{ text: ' Vlakem.' }]);
  };
  await unsaved(page, core);
  await core.setFile(P.vylet, files.files[P.vylet].replace('Plán cesty.', 'Plán cesty z Macu.'));
  await core.release();
  await must(mergeBanner(page), 'the merge banner', 4000);
  await noField(page, 'Výlet', 'while the merge banner shows');
  await page.close();

  // the deleted alert
  const gone = await phonePage(browser);
  const c2 = await open(gone, { vault: files });
  await needTitle(gone, 'control: Výlet before the delete');
  await unsaved(gone, c2);
  await c2.setFile(P.vylet, null);
  await c2.release();
  await must(gone.getByRole('alert').filter({ hasText: 'This note was deleted outside Tegg' }), 'the deleted alert', 4000);
  await noField(gone, 'Výlet', 'while the deleted alert shows');
  await gone.close();

  // a read-only note (stored under an NFD name), a daily note, a note in .trash/
  for (const [what, path, text, o] of [
    ['a read-only note', P.vylet, 'Plán cesty.', { nfdNames: [P.vylet] }], ['a daily note', DEN, 'Dnes balíme.', {}], ['a note in .trash/', KOS, 'Zrušeno.', {}],
  ] as const) {
    const p = await phonePage(browser);
    const c = await startSyncPhone(p, { vault: files, route: `note/${path}`, ...o, nfdNames: 'nfdNames' in o ? [...o.nfdNames] : [] });
    await must(p.getByRole('main').getByText(text).first(), `${what}: its text shows`, 5000);
    assert.ok(await eventually(async () => (await c.syncCalls()).some((x) => x.cmd === 'sync_state' && x.ok), (v) => v, 3000), `${what}: sync_state has answered`);
    await must(p.getByRole('heading', { level: 1 }), `${what}: the h1`);
    await sleep(500); // fixed-wait: no field may appear once the sync state is known
    assert.equal(await titleField(p).count(), 0, `${what}: no textbox "Title"`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-FMT-08 AC-12

test('fr_fmt_08_ac12_commit_renames_on_the_phone', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const how of ['Enter', 'a tap in the body', 'a tap on another tab', 'a bottom-bar button', 'system Back'] as const) {
    const page = await phonePage(browser);
    // system Back needs a page to go back to: Výlet is opened from the Inbox through Search
    const core = how === 'system Back' ? await startSyncPhone(page, { vault: vault(), route: 'inbox' }) : await open(page);
    if (how === 'system Back') await goNote(page, 'Výlet');
    await needBody(page, how);
    await typeTitle(page, 'Cesta na Říp');
    await sleep(1200); // fixed-wait: typing alone must not rename (the autosave's pause is over by then)
    assert.deepEqual(await renames(core), [], `${how}: typing sends no note_rename`);
    const typed = await core.files();
    assert.ok(typed[P.vylet] !== undefined && typed[RIP] === undefined, `${how}: typing leaves the path as it is`);
    assert.equal(await routeNow(page, core), `note/${P.vylet}`, `${how}: and the route`);

    if (how === 'Enter') await ime(page, [{ enter: true, via: '229' }]);
    else if (how === 'a tap in the body') await tapText(page, 'cesty');
    else if (how === 'a tap on another tab') await tapTab(page, 'properties');
    else if (how === 'a bottom-bar button') await tap(page, barButton(page, 'Search'), 'Search in the bottom bar');
    else assert.equal(await systemBack(page), 'handled', 'system Back is handled');

    await renamedOnce(core, { path: P.vylet, title: 'Cesta na Říp', fromTitle: 'Výlet' }, RIP, how);
    if (how === 'a bottom-bar button' || how === 'system Back') {
      assert.equal(await eventually(() => routeNow(page, core), (x) => x === 'search', 3000), 'search', `${how}: Search opens`);
    }
    else {
      const r = await eventually(() => routeNow(page, core), (x) => x !== `note/${P.vylet}`, 3000);
      assert.equal(r, `note/${RIP}`, `${how}: the route is the new path's`);
    }
    if (how === 'Enter') {
      assert.ok(await eventually(() => bodyFocused(page), (v) => v, 2000), 'Enter moves the caret to the body');
      const c = await caretInfo(page);
      assert.deepEqual([c.block, c.offset, c.collapsed], ['Plán cesty.', 0, true], 'Enter: at the start of the body');
      assert.equal(await fieldText(page), 'Cesta na Říp', 'Enter: the field shows the new title');
    }
    await page.close();
  }
});

test('fr_fmt_08_ac12_commit_renames_on_the_phone_no_op_commits', async ({ page }) => {
  const core = await open(page);
  await needTitle(page);
  await needBody(page);
  // unchanged: touched and left, and typed again as it was
  await tap(page, titleField(page), 'the textbox "Title"');
  await ime(page, [{ enter: true, via: '229' }]);
  await typeTitle(page, 'Výlet');
  await ime(page, [{ enter: true, via: '229' }]);
  // emptied: Enter, then a tap in the body
  for (const how of ['Enter', 'a tap in the body'] as const) {
    await typeTitle(page, '');
    assert.equal(await fieldText(page), '', `${how}: the field is empty`);
    if (how === 'Enter') await ime(page, [{ enter: true, via: '229' }]); else await tapText(page, 'cesty');
    assert.equal(await eventually(() => fieldText(page), (t) => t === 'Výlet', 2000), 'Výlet', `${how}: an emptied title comes back`);
  }
  await sleep(1200); // fixed-wait: no rename and no save may follow the no-op commits
  assert.deepEqual(await renames(core), [], 'no note_rename');
  assert.match((await core.files())[P.vylet] ?? '', /^title: Výlet\s*$/m, 'the file keeps its title');
  // control: a changed title renames
  await typeTitle(page, 'Cesta na Říp');
  await ime(page, [{ enter: true, via: '229' }]);
  await renamedOnce(core, { path: P.vylet, title: 'Cesta na Říp', fromTitle: 'Výlet' }, RIP, 'control');
});

test('fr_fmt_08_ac12_commit_renames_on_the_phone_typing_right_after', async ({ page }) => {
  const core = await open(page);
  await needBody(page);
  const release = await core.holdJob('writing');
  await typeTitle(page, 'Cesta na Říp');
  await ime(page, [{ enter: true, via: '229' }]);
  assert.ok(await eventually(() => bodyFocused(page), (v) => v, 2000), 'Enter moves the caret to the body');
  await ime(page, [{ text: 'Hned. ' }]);
  assert.equal((await eventually(() => renames(core), (c) => c.length > 0, 3000)).length, 1, 'one note_rename');
  await release();
  await fileEventually(core, RIP, (t) => t !== undefined, 5000);
  const renamedAt = (await core.calls()).length;
  const text = await fileEventually(core, RIP, (t) => (t ?? '').includes('Hned. Plán cesty.'), 5000);
  assert.ok((text ?? '').includes('Hned. Plán cesty.'), `the text typed right after the commit is saved at the new path: ${text}`);
  assert.match(text ?? '', /^title: Cesta na Říp\s*$/m, 'with the new title');
  // one more edit after the rename
  await setCaret(page, 'Hned.', 'end');
  await ime(page, [{ text: ' Potom.' }]);
  assert.ok((await fileEventually(core, RIP, (t) => (t ?? '').includes('Hned. Potom.'), 5000) ?? '').includes('Hned. Potom.'), 'a later edit is saved there too');
  const written = (await core.writesTo()).map(nfc);
  assert.ok(written.includes(RIP), 'control: the new path was written');
  assert.deepEqual(written.slice(written.indexOf(RIP)).filter((p) => p === P.vylet), [], 'no write names the old path after the rename');
  // a refused write counts too: the fake core answers `Gone` for the old path
  const late = (await core.calls()).slice(renamedAt).filter((c) => c.cmd === 'note_write' && nfc(String((args(c) as { path?: string }).path)) === P.vylet);
  assert.deepEqual(late, [], 'no write to the old path is even tried after the rename');
  assert.equal((await core.files())[P.vylet], undefined, 'no file at the old path');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-03 AC-28

/** Commits Rozpočet výletu → Náklady výletu with Enter; Výlet and Cesta vlakem link to it. */
async function renameBudget(page: Page) {
  await needBody(page, 'Rozpočet výletu');
  await typeTitle(page, 'Náklady výletu');
  await ime(page, [{ enter: true, via: '229' }]);
}

test('fr_lnk_03_ac28_the_phone_shows_what_a_rename_did', async ({ page }) => {
  const core = await open(page, { path: P.rozpocet });
  const before = await core.files();
  const release = await core.holdJob('writing');
  await renameBudget(page);
  const running = await must(jobStatus(page, 'Updating links in 2 notes'), 'the status "Updating links in 2 notes"', 4000);
  await insideScreen(page, running, 'the running status');
  await release();
  const done = await must(jobStatus(page, /^Updated links in 2 notes/), 'the status "Updated links in 2 notes"', 5000);
  const shown = Date.now();
  const r = await insideScreen(page, done, 'the done status');
  const title = await rect(panelH1(page, 'note'));
  assert.ok(title && (r.top >= title.bottom || r.bottom <= title.top), 'the status isn\'t over the title');
  const undo = await must(done.getByRole('button', { name: rx('Undo') }), 'Undo in the status');
  assert.ok((await rect(undo))!.height >= 44, 'Undo is at least 44 px high');
  assert.ok(await absent(done, 8000), 'the status goes away after 5 s');
  assert.ok(Date.now() - shown >= 4000, `and not before (${Date.now() - shown} ms)`);
  const after = await core.files();
  assert.ok(after[NAKLADY] !== undefined && after[P.rozpocet] === undefined, 'the note is at its new name');
  assert.ok(after[P.vylet].includes('[[Náklady výletu]]') && after[VLAKEM].includes('[[Náklady výletu|rozpočtu]]'), 'both links follow');

  // Undo of a second rename restores the name and the links as they were before it
  await typeTitle(page, 'Rozpočet výletu');
  await ime(page, [{ enter: true, via: '229' }]);
  const again = await must(jobStatus(page, /^Updated links in 2 notes/), 'the status after the second rename', 5000);
  await tap(page, again.getByRole('button', { name: rx('Undo') }), 'Undo');
  assert.equal(await fileEventually(core, NAKLADY, (t) => t === after[NAKLADY], 4000), after[NAKLADY], 'Undo restores the old name and its bytes');
  for (const p of [P.vylet, VLAKEM]) assert.equal(await fileEventually(core, p, (t) => t === after[p], 4000), after[p], `Undo restores ${p}`);
  assert.equal((await core.files())[P.rozpocet], undefined, 'nothing stays at the undone name');
  assert.equal((await callsOf(core, 'job_undo')).length, 1, 'one job_undo');
  assert.deepEqual(Object.keys(before).length, Object.keys(await core.files()).length, 'no file was added or lost');
});

test('fr_lnk_03_ac28_the_phone_shows_what_a_rename_did_nothing_when_no_other_note', async ({ page }) => {
  const core = await open(page, { path: VLAKEM });
  await needBody(page, 'Cesta vlakem');
  await typeTitle(page, 'Cesta autem');
  await ime(page, [{ enter: true, via: '229' }]);
  await renamedOnce(core, { path: VLAKEM, title: 'Cesta autem', fromTitle: 'Cesta vlakem' }, 'Pages/Cesta autem.md', 'Enter');
  assert.equal(await seen(jobStatus(page, /links in \d+ notes?/), 1500), false, 'no status for a rename that rewrites no other note');
});

test('fr_lnk_03_ac28_the_phone_shows_what_a_rename_did_links_not_updated', async ({ page }) => {
  const core = await open(page, { path: P.rozpocet, viewport: SMALL });
  const before = await core.files();
  await core.skipOnWrite(P.vylet, 'changed');
  await core.skipOnWrite(VLAKEM, 'changed');
  await renameBudget(page);
  const entry = await must(notUpdatedEntry(page), 'the entry "2 notes not updated"', 5000);
  assert.equal(flat(await entry.innerText()), '2 notes not updated');
  await insideScreen(page, entry, 'the entry');
  assert.equal((await core.files())[P.vylet], before[P.vylet], 'Výlet was not written');

  const openList = async () => {
    await tap(page, notUpdatedEntry(page), 'the entry');
    return must(notUpdatedList(page), 'the list "Notes not updated"', 3000);
  };
  let list = await openList();
  const v = page.viewportSize()!;
  const box = (await rect(list))!;
  assert.ok(box.left >= -0.5 && box.top >= -0.5 && box.right <= v.width + 0.5 && box.bottom <= v.height + 0.5, `the list fits 360 × 800 (${JSON.stringify(box)})`);
  assert.equal(await list.getByRole('listitem').count(), 2, 'one row per note');
  for (const name of ['Retry Výlet', 'Retry Cesta vlakem', 'Retry all']) {
    const b = await must(page.getByRole('button', { name: rx(name) }), name);
    const r = (await rect(b))!;
    assert.ok(r.left >= -0.5 && r.right <= v.width + 0.5 && r.bottom <= v.height + 0.5, `${name} is on the screen`);
  }
  assert.equal(await list.getByRole('button', { name: rx('Open') }).count(), 2, 'Open on each row');

  // Back closes the list and stays on the note
  assert.equal(await systemBack(page), 'handled', 'Back is handled');
  assert.ok(await absent(notUpdatedList(page), 2000), 'Back closes the list');
  assert.equal(await routeNow(page, core), `note/${NAKLADY}`, 'and the note stays open');

  list = await openList();
  await tap(page, page.getByRole('button', { name: rx('Retry Výlet') }), 'Retry Výlet');
  assert.ok((await fileEventually(core, P.vylet, (t) => (t ?? '').includes('[[Náklady výletu]]'), 3000) ?? '').includes('[[Náklady výletu]]'), 'Retry updates Výlet');
  assert.ok(await absent(list.getByRole('listitem').filter({ hasText: 'Výlet.md' }), 2000), 'and its row goes');
  await tap(page, page.getByRole('button', { name: rx('Retry all') }), 'Retry all');
  assert.ok((await fileEventually(core, VLAKEM, (t) => (t ?? '').includes('[[Náklady výletu|rozpočtu]]'), 3000) ?? '').includes('[[Náklady výletu|rozpočtu]]'), 'Retry all updates the rest');
  assert.ok(await absent(notUpdatedEntry(page), 2000), 'the entry goes when every note is updated');
});

test('fr_lnk_03_ac28_the_phone_shows_what_a_rename_did_open_from_the_list', async ({ page }) => {
  const core = await open(page, { path: P.rozpocet });
  await core.skipOnWrite(VLAKEM, 'changed');
  await renameBudget(page);
  await tap(page, await must(notUpdatedEntry(page), 'the entry "1 note not updated"', 5000), 'the entry');
  const row = (await must(notUpdatedList(page), 'the list', 3000)).getByRole('listitem').filter({ hasText: 'Cesta vlakem' });
  await tap(page, row.getByRole('button', { name: rx('Open') }), 'Open');
  const r = await eventually(() => routeNow(page, core), (x) => x === `note/${VLAKEM}`, 3000);
  assert.equal(r, `note/${VLAKEM}`, 'Open goes to the note');
});

test('fr_lnk_03_ac28_the_phone_shows_what_a_rename_did_interrupted', async ({ browser }) => {
  for (const [button, choice] of [['Finish', 'finish'], ['Undo', 'undo']] as const) {
    const page = await phonePage(browser);
    const core = await startSyncPhone(page, {
      vault: vault(), route: 'inbox', viewport: SMALL,
      beforeGoto: async () => { await page.addInitScript((i) => {
        const w = window as any;
        const h = w.__teggFake?.handlers;
        if (!h) return;
        const current = h.vault_current;
        const left = [i];
        const withIt = (v: any) => (v ? { ...v, interrupted: [...left] } : v);
        h.vault_current = async (a: unknown) => withIt(await current(a));
        const start = h.vault_start;
        h.vault_start = async (a: unknown) => { const s = await start(a); return { ...s, vault: withIt(s.vault) }; };
        h.job_resolve_interrupted = () => { left.length = 0; return { jobId: i.jobId }; };
      }, { jobId: 41, kind: 'rename', title: 'Rozpočet výletu', from: P.rozpocet, to: NAKLADY, done: 1, total: 2 }); },
    });
    const text = await must(page.getByText('Renaming "Rozpočet výletu" was interrupted: 1 of 2 links updated'), `${button}: the interrupted rename's banner`, 5000);
    const v = page.viewportSize()!;
    for (const [what, loc] of [['the text', text], ['Finish', page.getByRole('button', { name: rx('Finish') })], ['Undo', page.getByRole('button', { name: rx('Undo') })]] as const) {
      const r = await rect(await must(loc, `${button}: ${what}`));
      assert.ok(r && r.left >= -0.5 && r.right <= v.width + 0.5 && r.top >= -0.5 && r.bottom <= v.height + 0.5, `${button}: ${what} is on the screen (${JSON.stringify(r)})`);
    }
    await tap(page, page.getByRole('button', { name: rx(button) }), button);
    const calls = await eventually(() => callsOf(core, 'job_resolve_interrupted'), (c) => c.length > 0, 2000);
    assert.deepEqual(calls.map(args), [{ jobId: 41, choice }], `${button}: job_resolve_interrupted`);
    assert.ok(await absent(text, 3000), `${button}: the banner goes`);
    await page.close();
  }
});
