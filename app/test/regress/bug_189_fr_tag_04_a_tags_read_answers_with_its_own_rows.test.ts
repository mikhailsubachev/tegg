// #189 (D-2801): fr_his_04_ac8 and fr_his_04_ac7 flaked under the push gate's load at "renamed is not shown". A tag
// rename's `finished` reads the tags (`refreshTags`) and then opens the renamed tag; when a later read had started in
// between (a `vault:changed` of the job's own writes), the first read waited for the later one, and under a burst of
// changes for each one after it. Each read now answers with its own rows; rows are still never drawn back in time.
import { beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';

type Row = { key: string; name: string };
const pending: ((r: Row[]) => void)[] = [];
vi.mock('../../ui/src/ipc/client', () => ({
  ipc: { tags: () => new Promise<Row[]>((res) => pending.push(res)) },
  events: { changed: async () => () => {}, progress: async () => () => {} },
}));
vi.mock('../../ui/src/theme/tagChip', () => ({ tagChipStyle: () => ({}) }));

beforeEach(() => { pending.length = 0; vi.resetModules(); });

const tick = () => new Promise((r) => setTimeout(r, 0));

test('bug_189_fr_tag_04_a_read_overtaken_by_a_later_one_answers_with_its_own_rows', async () => {
  const store = await import('../../ui/src/tags/store');
  let firstDone: Row[] | null = null;
  void store.refreshTags().then((r) => { firstDone = r as Row[]; });
  void store.refreshTags(); // a later read, e.g. after the job's last `vault:changed`
  assert.equal(pending.length, 2);
  pending[0]([{ key: 'výdaje', name: 'Výdaje' }]);
  await tick();
  assert.deepEqual(firstDone, [{ key: 'výdaje', name: 'Výdaje' }], 'the first read answers once it is in, not after the later one');
  assert.deepEqual(store.tagRows(), [{ key: 'výdaje', name: 'Výdaje' }], 'and its rows are drawn, nothing newer being in');
});

test('bug_189_fr_tag_04_an_older_read_never_replaces_newer_rows', async () => {
  const store = await import('../../ui/src/tags/store');
  void store.refreshTags();
  void store.refreshTags();
  pending[1]([{ key: 'b', name: 'B' }]);
  await tick();
  pending[0]([{ key: 'a', name: 'A' }]);
  await tick();
  assert.deepEqual(store.tagRows(), [{ key: 'b', name: 'B' }], 'the newer read stays drawn');
});
