// Grouping by a linked type, real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/views.md part
// eight "Real-app tests": FR-QRY-05 AC-63 step 4 (a real Group menu › Linked object › Projekt: the query file's bytes,
// mtime, inode), AC-69 (Tags, Linked object › Zpráva, None on the query page: bytes and one write each) and AC-70 step 3
// (`All Zprávy` grouped by Linked: Projekt keeps its grouping after a relaunch, from ui-state.json, with no vault write).
// The part names `app/e2e/views_display.ac.test.ts` for these steps; they are in this new file so that the existing AC
// test file is not changed (TS-I3). Always TEGG_TEST=1 with the test clock (TEGG_NOW), a temporary Application Support
// and a temporary copy of tests/fixtures/vaults/linked-grouping/ with new-empty/.tegg (D-62). Keys go only to Tegg
// (D-799). Interface docs/contracts/v1-views.md part seven §63, §64. Expected bytes
// tests/fixtures/queries-files/expected/linked-grouping/. Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  FX, REPO, appiumDown, changedPaths, end, marks, need, ready, session, shown, sleep, support, testEnv, tmp, tree, waitFor, type Driver, type Env,
} from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

const NOW_V = '2026-12-21T10:00:00+01:00';
const EXPECTED = join(REPO, 'tests/fixtures/queries-files/expected/linked-grouping');
const expected = (name: string) => readFileSync(join(EXPECTED, name), 'utf8');
const Q = (name: string) => `.tegg/queries/${name}.yml`;
const PODLE = 'Podle projektu';

function vaultCopy(base: string): string {
  const v = join(base, 'Propojení');
  const src = join(FX, 'linked-grouping');
  cpSync(src, v, { recursive: true, filter: (s) => relative(src, s) !== 'README.md' });
  cpSync(join(FX, 'new-empty/.tegg'), join(v, '.tegg'), { recursive: true, force: false });
  return v;
}
type Ctx = { base: string; vault: string; sup: string; log: string; d?: Driver; n: number };
function fresh(name: string): Ctx {
  const base = tmp(`lg-${name}`);
  return { base, vault: vaultCopy(base), sup: support(base, { ui: { preview: { mode: 'off', hoverDelay: 1000 } } }), log: join(base, 'perf.jsonl'), n: 0 };
}
async function launch(c: Ctx, route: string, extra: Env = {}): Promise<Driver> {
  c.n += 1;
  c.log = join(c.base, `perf-${c.n}.jsonl`);
  c.d = await session(testEnv(c.sup, c.log, { TEGG_VAULT: c.vault, TEGG_ROUTE: route, TEGG_NOW: NOW_V, ...extra }));
  const want = `route-ready:${route.normalize('NFC')}`;
  assert.ok(await waitFor(() => marks(c.log).map((m) => m.normalize('NFC')).includes(want), 20_000), `${route} shown (route-ready)`);
  return c.d;
}
async function cleanup(c: Ctx) {
  await end(c.d);
  rmSync(c.base, { recursive: true, force: true });
}
const read = (c: Ctx, rel: string) => (existsSync(join(c.vault, rel)) ? readFileSync(join(c.vault, rel), 'utf8') : null);
const uiState = (c: Ctx) => (existsSync(join(c.sup, 'ui-state.json')) ? JSON.parse(readFileSync(join(c.sup, 'ui-state.json'), 'utf8')) : null);
async function waitText(c: Ctx, rel: string, ok: (t: string | null) => boolean, ms: number): Promise<string | null> {
  await waitFor(() => ok(read(c, rel)), ms);
  return read(c, rel);
}
/** Group › Linked object › <type name> with real clicks. */
async function chooseLinked(d: Driver, typeName: string) {
  await (await need(d, 'Group', 5000)).click();
  await sleep(300);
  await (await need(d, 'Linked object', 3000)).click();
  await sleep(300);
  await (await need(d, typeName, 3000)).click();
  await sleep(300);
}
async function choose(d: Driver, item: string) {
  await (await need(d, 'Group', 5000)).click();
  await sleep(300);
  await (await need(d, item, 3000)).click();
  await sleep(300);
}

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-63 step 4

test('fr_qry_05_ac63_group_menu_linked_object', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('q05ac63');
  try {
    const all = readFileSync(join(EXPECTED, 'queries/vse.yml'), 'utf8');
    writeFileSync(join(c.vault, Q('Vše')), all);
    const before = tree(c.vault);
    const d = await launch(c, 'query/Vše');
    await chooseLinked(d, 'Projekt');
    const want = expected('queries/vse-linked-projekt.yml');
    assert.equal(await waitText(c, Q('Vše'), (t) => t === want, 5000), want, 'Vše.yml gains `group_by: { linked: projekt }` and modified:');
    const afterT = tree(c.vault);
    assert.deepEqual(changedPaths(before, afterT), [Q('Vše')], 'only the query file; every other file byte-, mtime- and inode-identical');
    const b0 = before[Q('Vše')], b1 = afterT[Q('Vše')];
    assert.ok(b0 !== 'dir' && b1 !== 'dir' && b0.ino !== b1.ino, 'written atomically (a new inode)');
    assert.ok(await shown(d, 'Linked: Projekt', 3000), 'the Group button reads `Linked: Projekt`');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-69

test('fr_qry_05_ac69_query_page_writes_linked_group_by', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('q05ac69');
  try {
    const before = tree(c.vault);
    const d = await launch(c, `query/${PODLE}`);
    for (const [act, file] of [
      [() => choose(d, 'Tags'), 'queries/podle-projektu-tags.yml'],
      [() => chooseLinked(d, 'Zpráva'), 'queries/podle-projektu-zprava.yml'],
      [() => choose(d, 'None'), 'queries/podle-projektu-none.yml'],
    ] as [() => Promise<void>, string][]) {
      const prev = tree(c.vault);
      await act();
      const want = expected(file);
      assert.equal(await waitText(c, Q(PODLE), (t) => t === want, 5000), want, `${file}: only the group_by line and modified:`);
      assert.deepEqual(changedPaths(prev, tree(c.vault)), [Q(PODLE)], `${file}: one file written`);
    }
    assert.deepEqual(changedPaths(before, tree(c.vault)), [Q(PODLE)], 'nothing else changed');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-70 step 3

test('fr_qry_05_ac70_linked_grouping_on_the_type_page', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('q05ac70');
  try {
    const before = tree(c.vault);
    let d = await launch(c, 'type/zpráva');
    await (await need(d, 'All Zprávy', 5000)).click();
    await sleep(500);
    await chooseLinked(d, 'Projekt');
    assert.ok(await waitFor(() => uiState(c)?.allView?.['zpráva']?.groupLinked === true, 5000), 'ui-state.json allView.zpráva.groupLinked');
    assert.equal(uiState(c)?.allView?.['zpráva']?.groupBy, 'projekt', 'and groupBy projekt');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'no vault file is written');
    await end(c.d);
    c.d = undefined;
    d = await launch(c, 'type/zpráva');
    await (await need(d, 'All Zprávy', 5000)).click();
    await sleep(500);
    assert.ok(await shown(d, 'Linked: Projekt', 5000), 'after a relaunch All Zprávy is still grouped by Linked: Projekt');
    assert.ok(await shown(d, 'No Projekt', 5000), 'with the No Projekt group');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'still no vault write');
  } finally { await cleanup(c); }
});
