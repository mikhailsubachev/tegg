// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md, on AND-4's surfaces
// (`settings/sync` in the RA24 statuses, `settings/sync/skipped`, the `sync/setup` steps, the status line, a note's
// `Syncing` (D-3592), the attachment placeholder, `conflicts` with every RA25 kind):
// - FR-UX-03 AC-63 (every control carries a registered RA26 `data-command`; running it by id has the tap's effect;
//   folder rows are exempt);
// - FR-UX-08 AC-32 (L5p: the polite status, the named switches with `aria-checked`, the placeholder figure, level-1
//   setup headings);
// - FR-UX-05 AC-32 (axe `color-contrast` zero violations, light and dark, 412 × 915; no light colour in dark);
// - NFR-OTH-02 AC-30 (L5p: with the pseudo-locale every visible text is inside ⟦ ⟧, user content aside);
// - FR-SYN-07 AC-4 (L5p: offline, opening, editing, creating and `Move to trash` work with no error dialog; the pending
//   count shows);
// - NFR-SEC-01 AC-7 (L5p: before signing in and after `Sign out of Google`, the page asks for no sync request and
//   loads nothing but the app itself).
// Contract docs/contracts/android-sync.md §12.3…§12.8, §13.2. Written from the ACs and the contract only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { axeContrast, colourLeaks } from './read-helpers';
import { pseudoLocale } from './helpers';
import {
  controls, menuEntry, eventually, flat, goNote, h1Is, main, mainName, must, needBody, phonePage, runById, seen, setCaret, sleep, ui, unwrappedTexts,
  type PhoneOptions,
} from './phone-helpers';
import { needCommand, P, startSyncPhone, statusLine, switchNamed, syncMark, syncFake, syncVault, T, type SyncFake } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

type Opts = PhoneOptions & { sync?: SyncFake };
const SKIPPED = [{ name: 'Zápis z porady', path: 'Zápis z porady', kind: 'doc' as const }, { name: 'Zkratka', path: 'Zkratka', kind: 'shortcut' as const }];
const COPY = 'Pages/Výlet (conflict 2026-10-14 12-00).md';
const CONFLICTS = [
  { kind: 'both' as const, path: P.vylet, copy: COPY, foundAt: '2026-10-14T12:00:00+02:00' },
  { kind: 'deletedElsewhere' as const, path: P.bezId, copy: null, foundAt: '2026-10-14T12:00:00+02:00' },
  { kind: 'deletedHere' as const, path: P.rozpocet, copy: null, foundAt: '2026-10-14T12:00:00+02:00' },
  { kind: 'settings' as const, path: P.pins, copy: '.tegg/conflicts/2026-10-14 12-00/pinned.yml', foundAt: '2026-10-14T12:00:00+02:00' },
];
const mediaVault = () => syncVault((files, bin) => {
  delete bin[P.png];
  files[COPY] = files[P.vylet];
  files['.tegg/conflicts/2026-10-14 12-00/pinned.yml'] = files[P.pins];
});

/** §12.5's status line and a note's `Syncing`, without their (translated) names. */
const LINE = 'div[role="status"][data-command="sync.open"]';
const MARK = '[data-title-line] span.sync-mark[role="status"]';

/** AND-4's surfaces, each in a fresh page. */
async function eachSurface(browser: Browser, fn: (page: Page, how: string) => Promise<void>, o: Opts = {}, more: { deletionsHeld?: boolean } = {}) {
  // `shows`: the surface's own controls, checked before `fn` runs (a positive control: a page without them isn't
  // that surface).
  const open = async (how: string, opts: Opts, shows: string[], then?: (page: Page, core: Awaited<ReturnType<typeof startSyncPhone>>) => Promise<void>) => {
    const page = await phonePage(browser);
    try {
      const core = await startSyncPhone(page, { ...o, ...opts });
      await eventually(() => mainName(page), (n) => !!n, 5000);
      await then?.(page, core);
      for (const sel of shows) await must(page.locator(sel).first(), `${how}: the surface shows ${sel}`, 5000);
      await fn(page, how);
    } finally {
      await page.close();
    }
  };
  for (const status of ['upToDate', 'syncing', 'offline', 'retrying', 'paused', 'needsSignIn', 'folderGone', 'driveFull', 'signedOut'] as const) {
    await open(`settings/sync (${status})`, { route: 'settings/sync', sync: syncFake({ status, remaining: status === 'syncing' ? 12 : 0, pending: 3, skipped: SKIPPED, remoteOnly: [{ path: P.png, size: 41_000 }] }) }, ['[data-command="sync.auto"]', '[data-command="sync.allAttachments"]']);
  }
  // RA24's Deletions held (contract §23.1; AC-Test-Change D-2797, approved by the owner): FR-UX-05 AC-32's statuses.
  if (more.deletionsHeld) {
    await open('settings/sync (deletionsHeld)', { route: 'settings/sync', sync: syncFake({ status: 'deletionsHeld', held: 21, pending: 3, skipped: SKIPPED, remoteOnly: [{ path: P.png, size: 41_000 }] }) }, ['[data-command="sync.heldTrash"]', '[data-command="sync.heldDownload"]']);
  }
  await open('settings/sync/skipped', { route: 'settings/sync/skipped', sync: syncFake({ skipped: SKIPPED }) }, ['main >> text=Zápis z porady']);
  await open('sync/setup: sign in', { route: 'sync/setup', sync: syncFake({ account: null, status: 'signedOut', signedIn: false }) }, ['[data-command="sync.signIn"]']);
  await open('sync/setup: choose the folder', { route: 'sync/setup', sync: syncFake() }, ['[data-command="sync.useFolder"]'], async (page) => {
    await eventually(async () => (await page.getByRole('main').getByRole('listitem').count()), (n) => n > 0, 3000);
  });
  await open('sync/setup: the name', { route: 'sync/setup', sync: syncFake() }, ['[data-command="sync.start"]'], async (page) => {
    await page.getByRole('main').getByRole('listitem').filter({ hasText: 'Tegg' }).first().click().catch(() => undefined);
    await page.getByRole('main').getByRole('listitem').filter({ hasText: /^sync/ }).first().click().catch(() => undefined);
    await page.locator('[data-command="sync.useFolder"]').first().click().catch(() => undefined);
    await sleep(300);
  });
  // D-2785: mapa.png's fetch is held from the first load, so the placeholder stays. D-2788: the labels are translated under
  // the pseudo-locale, so the lookups don't use them. D-3592, D-3593: the line shows for the lasting statuses, and a note's
  // `Syncing` while files move.
  const media = { vault: mediaVault(), route: `note/${P.vylet}` };
  const held = { remoteOnly: [{ path: P.png, size: 41_000 }], holdFetch: [P.png] };
  await open('the status line and the placeholder', { ...media, sync: syncFake({ status: 'needsSignIn', ...held }) }, [LINE, 'figure[aria-label*="mapa.png"]']);
  await open("a note's Syncing and the placeholder", { ...media, sync: syncFake({ status: 'syncing', remaining: 12, ...held }) }, [MARK, 'figure[aria-label*="mapa.png"]']);
  await open('conflicts', { vault: mediaVault(), route: 'conflicts', sync: syncFake({ conflicts: CONFLICTS }) }, ['[data-command^="phone.conflict.keepFile:"]']);
}

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-63

test('fr_ux_03_ac63_sync_controls_are_commands', async ({ browser }) => {
  test.setTimeout(600_000);
  await eachSurface(browser, async (page, how) => {
    const registered = new Set(await page.evaluate(() => ((window as any).__TEGG_TEST__?.commands?.() ?? []) as string[]));
    assert.ok(registered.size > 0, `${how}: __TEGG_TEST__.commands() lists the registry`);
    const ctl = (await controls(page, main(page))).filter((c) => !c.inert && !c.text && !c.row && !((c.role === 'link' || c.role === 'checkbox') && c.exempt) && ['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio', 'switch'].includes(c.role));
    const missing = ctl.filter((c) => !c.command || (!registered.has(c.command) && !registered.has(c.command.split(':')[0]))).map((c) => `${c.role} "${c.name.slice(0, 30)}" → ${c.command ?? '(none)'}`);
    assert.deepEqual(missing, [], `${how}: every control carries a registered data-command`);
    for (const [what, loc] of [['the status line', statusLine(page)], ["the note's Syncing", syncMark(page)]] as const) {
      if (!(await seen(loc, 200))) continue;
      assert.equal(await loc.first().getAttribute('data-command'), 'sync.open', `${how}: ${what} is sync.open`);
      assert.ok(registered.has('sync.open'), `${how}: sync.open is registered`);
    }
  });
  // running by id has the tap's effect
  type Effect = { route: string | null; dialogs: string[]; ipc: string[] };
  const effect = async (page: Page, core: Awaited<ReturnType<typeof startSyncPhone>>, from: number): Promise<Effect> => {
    await sleep(500);
    const dialogs = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter((e) => e.getClientRects().length > 0).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)).sort());
    const ipc = [...new Set((await core.calls()).slice(from).map((c) => c.cmd).filter((c) => c.startsWith('sync_') && c !== 'sync_state' && c !== 'sync_signal'))].sort();
    return { route: await mainName(page), dialogs, ipc };
  };
  for (const id of ['sync.now', 'sync.auto', 'sync.allAttachments', 'sync.signOut', 'sync.remove', 'sync.skipped']) {
    const tapPage = await phonePage(browser);
    const c1 = await startSyncPhone(tapPage, { route: 'settings/sync', sync: syncFake({ skipped: SKIPPED }) });
    const n1 = (await c1.calls()).length;
    await (await needCommand(tapPage, id)).click();
    const byTap = await effect(tapPage, c1, n1);
    await tapPage.close();
    const runPage = await phonePage(browser);
    const c2 = await startSyncPhone(runPage, { route: 'settings/sync', sync: syncFake({ skipped: SKIPPED }) });
    await needCommand(runPage, id);
    const n2 = (await c2.calls()).length;
    assert.equal(await runById(runPage, id), 'ok', `${id}: __TEGG_TEST__.run("${id}") runs`);
    const byRun = await effect(runPage, c2, n2);
    await runPage.close();
    assert.deepEqual(byRun, byTap, `${id}: running it by id has the tap's effect`);
  }
  // sync.open: from the status line and from a note's `Syncing`
  for (const [what, sync, control] of [['the status line', { status: 'needsSignIn' }, LINE], ["the note's Syncing", { status: 'syncing', remaining: 12 }, MARK]] as const) {
    const got: Effect[] = [];
    for (const how of ['tap', 'run'] as const) {
      const p = await phonePage(browser);
      const c = await startSyncPhone(p, { route: `note/${P.vylet}`, sync: syncFake(sync) });
      const el = await must(p.locator(control).first(), `${what} on Výlet`);
      const n = (await c.calls()).length;
      if (how === 'tap') await el.click(); else assert.equal(await runById(p, 'sync.open'), 'ok', `${what}: __TEGG_TEST__.run("sync.open") runs`);
      assert.ok(await h1Is(p, T.title), `${what}, ${how}: settings/sync opens`);
      got.push(await effect(p, c, n));
      await p.close();
    }
    assert.deepEqual(got[1], got[0], `${what}: running sync.open has the tap's effect`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-32 (L5p)

test('fr_ux_08_ac32_talkback_and_sync', async ({ page, browser }) => {
  const core = await startSyncPhone(page, { route: 'settings/sync' });
  for (const [name, checked] of [[T.auto, 'true'], [T.allAttachments, 'false']] as const) {
    const s = await must(switchNamed(page, name), `the switch "${name}"`);
    assert.equal(await s.getAttribute('aria-checked'), checked, `${name}: aria-checked ${checked}`);
  }
  await must(main(page).getByRole('button', { name: T.now }), `the button "${T.now}"`);
  await core.set({ status: 'driveFull' });
  const line = await must(page.getByRole('status', { name: 'Sync progress' }), 'the status line, a status "Sync progress"');
  assert.equal(await line.getAttribute('aria-live'), 'polite', 'the status line: polite');
  assert.equal(flat(await line.innerText()), T.full, 'the status line carries its text');
  const media = await phonePage(browser);
  await startSyncPhone(media, { vault: syncVault((_f, bin) => { delete bin[P.png]; }), route: `note/${P.vylet}`, sync: syncFake({ remoteOnly: [{ path: P.png, size: 41_000 }], holdFetch: [P.png] }) });
  await must(media.getByRole('figure', { name: 'mapa.png, not downloaded' }), 'the figure "mapa.png, not downloaded"', 5000);
  await media.close();
  const note = await phonePage(browser);
  await startSyncPhone(note, { route: `note/${P.vylet}`, sync: syncFake({ status: 'syncing', remaining: 5 }) });
  const mark = await must(note.getByRole('status', { name: 'Sync progress', exact: true }), 'the note\'s Syncing, a status "Sync progress"', 5000);
  assert.equal(await mark.getAttribute('aria-live'), 'polite', "the note's Syncing: polite");
  assert.equal(flat(await mark.innerText()), T.short, "the note's Syncing carries its text");
  assert.equal(await note.getByRole('status', { name: 'Sync progress', exact: true }).count(), 1, 'one status "Sync progress" on the page');
  await note.close();
  const setup = await phonePage(browser);
  await startSyncPhone(setup, { route: 'sync/setup', sync: syncFake({ account: null, status: 'signedOut', signedIn: false }) });
  await must(setup.getByRole('heading', { level: 1, name: T.signIn }), `the setup step's level-1 heading "${T.signIn}"`, 5000);
  await (await needCommand(setup, 'sync.signIn')).click();
  await must(setup.getByRole('heading', { level: 1, name: T.chooseFolder }), `the level-1 heading "${T.chooseFolder}"`, 5000);
  await setup.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-32

test('fr_ux_05_ac32_contrast_on_sync_surfaces', async ({ browser }) => {
  test.setTimeout(600_000);
  for (const theme of ['light', 'dark'] as const) {
    await eachSurface(browser, async (page, how) => {
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `${how}: the ${theme} theme`);
      assert.deepEqual(await axeContrast(page), [], `${theme}, ${how}: axe color-contrast reports no violation`);
      if (theme === 'dark') assert.deepEqual(await colourLeaks(page, 'dark'), [], `dark, ${how}: no light colour (FR-UX-05 AC-5)`);
    }, { uiState: ui({ theme }) }, { deletionsHeld: true });
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-30 (L5p)

test('nfr_oth_02_ac30_strings_of_and4', async ({ browser }) => {
  test.setTimeout(600_000);
  await eachSurface(browser, async (page, how) => {
    for (const [what, loc] of [['the app bar', page.getByRole('banner')], ['main', main(page)], ['the status line', page.locator(LINE)], ["the note's Syncing", page.locator(MARK)], ['a dialog', page.getByRole('dialog')]] as const) {
      if (!(await seen(loc, 100))) continue;
      assert.deepEqual(await unwrappedTexts(loc), [], `${how}, ${what}: every visible text is inside ⟦ ⟧ (user content aside)`);
    }
    assert.ok(await seen(main(page).getByText(/⟦/).first(), 1000), `${how}: positive control, the pseudo-locale is on`);
  }, { prelude: pseudoLocale });
});

// ------------------------------------------------------------------------------------------------ FR-SYN-07 AC-4 (L5p)

test('fr_syn_07_ac4_everything_works_offline', async ({ page }) => {
  const core = await startSyncPhone(page, { route: `note/${P.vylet}`, sync: syncFake({ status: 'offline', pending: 0 }) });
  await needBody(page, 'Výlet');
  await setCaret(page, 'Plán cesty.', 'end');
  await page.keyboard.type(' Offline úprava.');
  assert.ok((await eventually(() => core.writesTo(), (w) => w.includes(P.vylet), 5000)).includes(P.vylet), 'offline: editing saves');
  await core.set({ pending: 2 });
  await goNote(page, 'Rozpočet výletu');
  assert.ok(await h1Is(page, 'Rozpočet výletu'), 'offline: opening a note works');
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'offline: no error dialog');
  await menuEntry(page, 'Settings');
  await (await must(main(page).getByRole('link', { name: T.title, exact: true }), 'Settings lists Sync')).click();
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  const text = await eventually(async () => flat(await main(page).innerText()), (t) => t.includes(T.offline) && t.includes(T.pending(2)), 3000);
  assert.ok(text.includes(T.offline), 'the status is Offline');
  assert.ok(text.includes(T.pending(2)), `the pending line "${T.pending(2)}"`);
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'no error dialog');
});

// ------------------------------------------------------------------------------------------------ NFR-SEC-01 AC-7 (L5p)

test('nfr_sec_01_ac7_opt_in_and_google_hosts_only', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && !['data:', 'blob:', 'about:'].includes(u.protocol)) outside.push(r.url());
  });
  const core = await startSyncPhone(page, { route: 'inbox', sync: syncFake({ account: null, status: 'signedOut', signedIn: false, folderPath: null }) });
  await goNote(page, 'Výlet');
  await setCaret(page, 'Plán cesty.', 'end');
  await page.keyboard.type(' Bez sítě.');
  await eventually(() => core.writesTo(), (w) => w.length > 0, 5000);
  await menuEntry(page, 'Settings');
  await (await must(main(page).getByRole('link', { name: T.title, exact: true }), 'Settings lists Sync')).click();
  assert.ok(await h1Is(page, T.title), 'settings/sync without signing in');
  await sleep(800);
  const asked = (await core.syncCalls()).filter((c) => !['sync_state', 'sync_signal', 'sync_settings_set'].includes(c.cmd)).map((c) => c.cmd);
  assert.deepEqual(asked, [], 'signed out: the page asks the shell for no run, fetch, folder list or pairing');
  assert.deepEqual(outside, [], 'the WebView loads nothing but the app (no Google page)');
  // positive control: the page reads the sync state
  assert.ok((await core.syncCalls()).some((c) => c.cmd === 'sync_state'), 'settings/sync reads sync_state');
});
