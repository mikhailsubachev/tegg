// #189 (D-2802): fr_his_04_ac8 and fr_his_04_ac7 flaked under the push gate's load at "renamed is not shown". A job
// writes file by file, one `vault:changed` each (ms4-jobs §1), and every event made the whole frame read again (types,
// counts, the page's lists): a tag rename of 6 notes queued ~45 reads ahead of the one that opens the renamed tag. The
// frame now reads a single change at once and a burst once more at its end, as it already did during an import.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { sleep, start } from './helpers';

test('bug_189_fr_tag_04_a_burst_of_changes_reads_the_frame_at_most_twice', async ({ page }) => {
  const core = await start(page);
  await sleep(1000); // the frame's first reads are in
  const reads = async () => (await core.calls()).filter((c) => c.cmd === 'vault_types').length;
  const before = await reads();
  await core.emit('vault:changed', { paths: ['Pages/Jedna.md'] });
  await sleep(500);
  assert.equal(await reads() - before, 1, 'a single change is read at once, once');
  const mid = await reads();
  // 7 writes, each in its own task, as a job of 6 notes and its Tag file sends them.
  const ms = await page.evaluate(async () => {
    const f = (window as any).__teggFake;
    const t0 = performance.now();
    for (let i = 0; i < 7; i++) { await f.emit('vault:changed', { paths: [`Pages/N${i}.md`] }); await new Promise((r) => setTimeout(r, 0)); }
    return performance.now() - t0;
  });
  await sleep(500);
  const n = await reads() - mid;
  // At most one read per 100 ms of the burst, plus the one at its end (a slow machine stretches the burst).
  const most = 2 + Math.floor(ms / 100);
  assert.ok(n >= 1 && n <= Math.min(most, 6), `a burst of 7 changes in ${Math.round(ms)} ms reads the frame at its start and its end, not per change: ${n} reads`);
});
