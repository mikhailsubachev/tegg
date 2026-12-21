// Switchable review on Quick Notes and Daily Notes, real-app tests (L6, Appium mac2 on the built test app, D-382):
// docs/acceptance/inbox.md FR-INB-01 AC-19 (the one-off backfill: bytes, mtime and inode of every file, one backup zip),
// AC-21 (reopening writes nothing and makes no backup; the mark is in Application Support, never in the vault), FR-INB-02
// AC-22 (a Wall card's pill writes the file on disk); types.md FR-TYP-12 AC-13 (turning Quick Note's review off on the
// built app); capture.md FR-CAP-04 AC-10 (a capture while Quick Note's review is off: the file on disk). The contract
// names `app/e2e/ms5_inbox.ac.test.ts` for the backfill steps; they are in this new file so that the existing AC test
// file is not changed (TS-I3). Always TEGG_TEST=1 with TEGG_NOW (D-504), a temporary Application Support and a temporary
// copy of the synthetic inbox fixture (D-62); the backfill runs only with TEGG_TEST_BACKFILL=1 (ms4-jobs §16.4), so the
// other tests here run with the mark unset and no job. Interface docs/contracts/ms4-jobs.md §16, ms5-capture.md §18,
// v1-views.md part seven §66. Written from the ACs and the contracts only (D-61). Shared helpers: app/e2e/helpers/capture.ts.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FX, NOW, activateFinder, appiumDown, captureOpen, changedPaths, clickable, end, fx, hotkey, inboxCopy, need, paste, press, ready, session, shown, sleep, support, testEnv, tmp, tree,
  typeAscii, waitFile, waitFor, waitMark, type Driver,
} from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

const QN_YML = '.tegg/types/quick-note.yml';
const Q1 = 'Quick Notes/Koupit mléko.md';
const Q4 = 'Quick Notes/Bez stavu.md';
const Q5 = 'Quick Notes/Divná hodnota.md';
type Ctx = { base: string; vault: string; sup: string; log: string; d?: Driver; n: number };
function fresh(name: string): Ctx {
  const base = tmp(name);
  return { base, vault: inboxCopy(base), sup: support(base), log: join(base, 'perf.jsonl'), n: 0 };
}
async function launch(c: Ctx, route = 'inbox', extra: Record<string, string> = {}) {
  c.n += 1;
  c.log = join(c.base, `perf-${c.n}.jsonl`);
  c.d = await session(testEnv(c.sup, c.log, { TEGG_VAULT: c.vault, TEGG_ROUTE: route, ...extra }));
  assert.ok(await waitMark(c.log, `route-ready:${route.normalize('NFC')}`), `${route} shown`);
  return c.d;
}
async function cleanup(c: Ctx) {
  await end(c.d);
  rmSync(c.base, { recursive: true, force: true });
}
function files(dir: string, pick: (name: string) => boolean): string[] {
  const out: string[] = [];
  const walk = (d: string) => { if (!existsSync(d)) return; for (const n of readdirSync(d, { withFileTypes: true })) { const p = join(d, n.name); if (n.isDirectory()) walk(p); else if (pick(n.name)) out.push(p); } };
  walk(dir);
  return out;
}
const zips = (sup: string) => files(join(sup, 'backups'), (n) => n.endsWith('.zip'));
const marks = (sup: string) => files(sup, (n) => n === 'review-backfill.json');
const read = (c: Ctx, rel: string) => (existsSync(join(c.vault, rel)) ? readFileSync(join(c.vault, rel), 'utf8') : null);
const setReview = (text: string, v: string) => text.replace(/^review: .*$/m, `review: ${v}`);
const BACKFILL = { TEGG_TEST_BACKFILL: '1' };
/** A switch (`role="switch"`, XCUIElementTypeSwitch 40) by its accessible name. */
async function needSwitch(d: Driver, label: string, ms = 3000): Promise<any> {
  const l = label.replace(/"/g, '\\"');
  const endAt = Date.now() + ms;
  while (true) {
    for (const e of await d.$$(`-ios predicate string:elementType == 40 AND (label == "${l}" OR title == "${l}")`).catch(() => [] as any[])) {
      if (await e.isDisplayed().catch(() => false)) return clickable(d, e);
    }
    if (Date.now() > endAt) break;
    await sleep(100);
  }
  assert.fail(`the switch "${label}" is shown`);
}

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-19

test('fr_inb_01_ac19_one_off_backfill_writes', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('inb01ac19');
  try {
    const before = tree(c.vault);
    const d = await launch(c, 'inbox', BACKFILL);
    assert.ok(await waitFor(() => changedPaths(before, tree(c.vault)).length === 2, 20_000), 'the backfill writes');
    const after1 = tree(c.vault);
    assert.deepEqual(changedPaths(before, after1), [Q4, Q5].sort(), 'exactly Q4 and Q5; every other file keeps its bytes, mtime and inode');
    for (const p of [Q4, Q5]) {
      const b0 = before[p], b1 = after1[p];
      assert.ok(b0 !== 'dir' && b1 !== 'dir' && b0.ino !== b1.ino, `${p}: written atomically (a new inode)`);
    }
    const q4 = fx(Q4).replace(/\n---\n/, '\nreview: unreviewed\n---\n');
    assert.equal(read(c, Q4), q4, 'Q4: `review: unreviewed` appended as the last entry, modified unchanged');
    assert.equal(read(c, Q5), fx(Q5).replace('review: maybe', 'review: unreviewed'), 'Q5: maybe → unreviewed in place, CRLF and no final newline kept');
    assert.equal(zips(c.sup).length, 1, 'one backup zip in Application Support');
    assert.ok(await shown(d, '13', 2000), 'the sidebar count 13');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-21

test('fr_inb_01_ac21_backfill_runs_once', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('inb01ac21');
  try {
    const before = tree(c.vault);
    await launch(c, 'inbox', BACKFILL);
    assert.ok(await waitFor(() => changedPaths(before, tree(c.vault)).length === 2, 20_000), 'the first open runs the backfill');
    assert.ok(await waitFor(() => marks(c.sup).length === 1, 5000), 'the done mark is stored in Application Support');
    assert.equal(readFileSync(marks(c.sup)[0], 'utf8'), '{"version":1,"done":true}', 'its bytes');
    assert.deepEqual(files(c.vault, (n) => n === 'review-backfill.json'), [], 'never in the vault');
    await end(c.d);
    c.d = undefined;
    const mid = tree(c.vault);
    const zipsBefore = zips(c.sup).length;
    await launch(c, 'inbox', BACKFILL);
    await sleep(5000);
    assert.deepEqual(changedPaths(mid, tree(c.vault)), [], 'reopening writes nothing');
    assert.equal(zips(c.sup).length, zipsBefore, 'and makes no backup');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-INB-02 AC-22

test('fr_inb_02_ac22_wall_card_pill_is_a_button', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('inb02ac22');
  try {
    // The inbox fixture and new-empty/.tegg have no queries folder. The sort level is the `{ by, order }` mapping that
    // the core reads (v1-views §1.2; `- modified: desc` is not a sort level).
    mkdirSync(join(c.vault, '.tegg/queries'), { recursive: true });
    writeFileSync(join(c.vault, '.tegg/queries/Ke kontrole.yml'),
      '# Tegg saved query (FR-QRY-03). Edit it in Tegg or by hand.\nversion: 1\ntitle: Ke kontrole\ntypes: []\nmatch: all\nfilters:\n  - review: unreviewed\nsort: { by: modified, order: desc }\nlimit: 50\nview: wall\n');
    const before = tree(c.vault);
    const d = await launch(c, 'query/Ke kontrole');
    await (await need(d, 'Mark "Koupit mléko" reviewed', 5000)).click();
    const t = await waitFile(join(c.vault, Q1), (x) => x !== null && x.includes('review: reviewed'), 3000);
    const m = /^modified: (\S+)$/m.exec(t ?? '');
    assert.ok(m, 'modified set');
    assert.equal(t, fx(Q1).replace('review: unreviewed', 'review: reviewed').replace(/^modified: .*$/m, `modified: ${m![1]}`), 'only review and modified change on disk');
    assert.ok(Date.parse(m![1]) >= Date.parse(NOW) - 1, 'modified on the test clock');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [Q1], 'once, only Q1');
    assert.ok(await shown(d, 'Mark "Koupit mléko" unreviewed', 2000), 'the card stays with a Reviewed pill');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-13

test('fr_typ_12_ac13_turning_quick_note_review_off', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('typ12ac13');
  try {
    const before = tree(c.vault);
    const d = await launch(c, 'type/quick-note');
    await (await need(d, 'Type settings', 5000)).click();
    await sleep(500);
    // The section list's link carries the same name and comes first: click the switch itself (role="switch").
    await (await needSwitch(d, 'Review workflow', 5000)).click();
    assert.ok(await shown(d, 'Turn off review for Quick Notes?', 3000), 'the dialog');
    assert.ok(await shown(d, 'Removes the review state from 8 quick notes.', 2000), 'with the count of 8');
    await (await need(d, 'Turn off', 2000)).click();
    const eight = ['Quick Notes/Koupit mléko.md', 'Quick Notes/Nápad na článek.md', 'Quick Notes/Přečteno.md', Q5, 'Quick Notes/Žluťoučký kůň.md', 'Quick Notes/Bez offsetu.md', 'Quick Notes/Bez data.md', 'Quick Notes/Dvojník.md'];
    assert.ok(await waitFor(() => setReview(readFileSync(join(FX, 'new-empty', QN_YML), 'utf8'), 'false') === read(c, QN_YML), 10_000), 'quick-note.yml gets review: false in place');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [...eight, QN_YML].sort(), 'only the 8 notes and quick-note.yml');
    for (const p of eight) assert.equal(read(c, p), fx(p).replace(/^review: .*\r?\n/m, ''), `${p}: only the review entry removed`);
    assert.equal(zips(c.sup).length, 1, 'one backup zip');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-CAP-04 AC-10

test('fr_cap_04_ac10_quick_note_while_review_is_off', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('cap04ac10');
  try {
    writeFileSync(join(c.vault, QN_YML), setReview(readFileSync(join(c.vault, QN_YML), 'utf8'), 'false'));
    const d = await launch(c);
    const before = tree(c.vault);
    await activateFinder();
    hotkey('quick');
    assert.ok(await waitFor(() => captureOpen(d), 3000), 'the capture window opens');
    paste('Koupit dárek pro Janu\nNěco do 500 Kč, viz [[Plán webu]].');
    await sleep(200);
    await (await need(d, 'Add tag…')).click();
    typeAscii('n');
    paste('ákup');
    press('enter');
    press('enter', ['command']);
    const t = await waitFile(join(c.vault, 'Quick Notes/Koupit dárek pro Janu.md'), (x) => x !== null, 3000);
    assert.ok(t, 'the file is written');
    const keys = (/^---\n([\s\S]*?)\n---/.exec(t!)?.[1] ?? '').split('\n').map((l) => /^([a-z-]+):/.exec(l)?.[1]).filter(Boolean);
    assert.deepEqual(keys, ['id', 'type', 'title', 'tags', 'created', 'modified'], 'AC-1\'s file without the review line');
    assert.deepEqual(changedPaths(before, tree(c.vault)), ['Quick Notes/Koupit dárek pro Janu.md'], 'exactly one file');
  } finally { await cleanup(c); }
});
