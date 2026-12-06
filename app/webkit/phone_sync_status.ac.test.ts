// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md RA24:
// - FR-UX-07 AC-19 (the status line `Sync progress` below the app bar while files move, counting down, gone within 1 s,
//   not modal; the sign-in, folder-gone and full lines stay and open `settings/sync`; no line for the quiet statuses;
//   no sync icon in the app bar);
// - FR-SYN-20 AC-12 (L5p: Offline, busy, full and gone as the page shows them; saving goes on offline);
// - FR-SYN-20 AC-15 (L5p: `Sign in to Google again` on the status line and the card, `Sign in` signs in again).
// Contract docs/contracts/android-sync.md §10.3, §12.1, §12.3, §12.5, §13.2. Written from the ACs and the contract
// only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { appBar, drawer, eventually, flat, h1Is, main, needBody, nfc, openDrawer, rect, seen, sleep } from './phone-helpers';
import { needCommand, P, startSyncPhone, statusLine, syncFake, T, type SyncStatus } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const lineText = async (page: Page) => flat(await statusLine(page).first().innerText().catch(() => ''));
const cardShows = async (page: Page, text: string, ms = 3000) => (await eventually(async () => flat(await main(page).first().innerText().catch(() => '')), (t) => t.includes(nfc(text)), ms)).includes(nfc(text));

// ------------------------------------------------------------------------------------------------ FR-UX-07 AC-19

test('fr_ux_07_ac19_sync_status_line', async ({ page }) => {
  const core = await startSyncPhone(page, { route: `note/${P.vylet}` });
  assert.ok(await h1Is(page, 'Výlet', 5000), 'Výlet opens');
  assert.equal(await statusLine(page).count(), 0, 'Up to date: no status line');
  // a run moving 12 files
  const run = core.run('full', { files: 12, stepMs: 250 });
  run.catch(() => undefined); // awaited below; a failed assertion before that closes the page
  const first = await eventually(() => lineText(page), (t) => t === T.syncing(12), 2000);
  assert.equal(first, T.syncing(12), 'the line reads "Syncing 12 files…"');
  const line = statusLine(page).first();
  assert.equal(await line.getAttribute('aria-live'), 'polite', 'a polite live region');
  const [bar, box] = [await rect(appBar(page)), await rect(line)];
  assert.ok(bar && box && Math.abs(box.top - bar.bottom) <= 1, `directly below the app bar (bar bottom ${bar?.bottom}, line top ${box?.top})`);
  const later = await eventually(() => lineText(page), (t) => /^Syncing (\d+) files?…$/.test(t) && Number(/\d+/.exec(t)?.[0]) < 12, 2500);
  assert.ok(/^Syncing \d+ files?…$/.test(later) && Number(/\d+/.exec(later)?.[0]) < 12, `it counts down: "${later}"`);
  // not modal: the drawer opens during the run, and the note takes a tap
  await openDrawer(page);
  assert.ok(await seen(drawer(page), 1000), 'the drawer opens during a run');
  await page.keyboard.press('Escape');
  await run;
  const t0 = Date.now();
  const gone = await eventually(() => statusLine(page).count(), (n) => n === 0, 1500);
  assert.equal(gone, 0, 'the line goes after the run');
  assert.ok(Date.now() - t0 <= 1200, `within 1 s of the run's end (${Date.now() - t0} ms)`);
  // quiet statuses: no line
  for (const s of ['offline', 'retrying', 'paused', 'upToDate'] as SyncStatus[]) {
    await core.set({ status: s, remaining: 0 });
    await sleep(300);
    assert.equal(await statusLine(page).count(), 0, `${s}: no status line`);
  }
  // lasting statuses: the line stays and opens settings/sync
  for (const [s, text] of [['needsSignIn', T.signInAgain], ['folderGone', T.folderGone], ['driveFull', T.full]] as [SyncStatus, string][]) {
    await core.set({ status: s, remaining: 0 });
    assert.equal(await eventually(() => lineText(page), (t) => t === text, 2000), text, `${s}: the line reads "${text}"`);
    await sleep(1500);
    assert.equal(await lineText(page), text, `${s}: it stays until resolved`);
  }
  await (await needCommand(page, 'sync.open', 'the status line')).click();
  assert.ok(await h1Is(page, T.title), 'a tap on the line opens settings/sync');
  // no sync icon in the app bar
  const names = await appBar(page).locator('button, [role="button"], [role="img"], svg[aria-label]').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? '').trim()));
  assert.deepEqual(names.filter((n) => /sync|drive/i.test(n)), [], 'no sync icon in the app bar');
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
