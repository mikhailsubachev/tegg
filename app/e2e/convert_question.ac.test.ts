// Slice SM-3 real-app test (L6, Appium mac2 on the built test app, D-382): docs/acceptance/standard-markdown-writing.md
// FR-FMT-14 AC-28, AC-29: a vault with old forms shows `Convert notes to standard Markdown?` by itself; `Not now` closes it,
// writes nothing in the vault, and the question isn't asked again after a relaunch. Every other real-app test starts with
// the question off; this one turns it on with `TEGG_TEST_CONVERT_ASK=1`. Prerequisites as in ms3_shell.ac.test.ts.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { FX, appiumDown, end, need, ready, session, shown, sleep, support, testEnv, tmp, tree, waitFor, waitMark, type Driver } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

const TITLE = 'Convert notes to standard Markdown?';

test('fr_fmt_14_ac28_the_question_in_the_real_app', { timeout: 300_000 }, async () => {
  await ready();
  const base = tmp('sm3ask');
  const vault = join(base, 'Trezor');
  cpSync(join(FX, 'shell'), vault, { recursive: true });
  cpSync(join(FX, 'new-empty/.tegg'), join(vault, '.tegg'), { recursive: true });
  const before = tree(vault);
  const log = (n: number) => join(base, `perf-${n}.jsonl`);
  const env = (n: number) => testEnv(support(base), log(n), { TEGG_VAULT: vault, TEGG_ROUTE: 'inbox', TEGG_TEST_CONVERT_ASK: '1' });
  let d: Driver | undefined;
  try {
    d = await session(env(1));
    assert.ok(await waitMark(log(1), 'route-ready:inbox'), 'the vault is open');
    assert.ok(await shown(d, TITLE, 45_000), 'the question appears by itself (AC-28)');
    assert.deepEqual(tree(vault), before, 'nothing is written before `Convert` (AC-28)');
    await (await need(d, 'Not now')).click();
    const open = d;
    assert.ok(await waitFor(async () => !(await shown(open, TITLE, 200)), 3000), '`Not now` closes it');
    await sleep(500); // the answer is stored
    await end(d);
    d = await session(env(2));
    assert.ok(await waitMark(log(2), 'route-ready:inbox'), 'the vault is open again');
    assert.equal(await shown(d, TITLE, 15_000), false, 'not asked again after `Not now` (AC-29)');
  } finally {
    await end(d);
  }
  assert.deepEqual(tree(vault), before, 'the vault is unchanged');
  rmSync(base, { recursive: true, force: true });
});
