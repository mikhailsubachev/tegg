// QA review of slice NH, part one (docs/contracts/note-header.md §1.3): the drawings copied into `phone/propIcons.ts` are
// the bundled Lucide set's, for every name the tables use.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import data from '../../../packages/schema/data/lucide-0.460.0.json';
import { KIND_ICONS, OTHER_KIND_ICON, propIcon, ROW_ICONS } from '../../ui/src/phone/propIcons';

const icons = (data as unknown as { icons: Record<string, { n: unknown }> }).icons;

test('bug_nhqa_fr_edt_07_phone_icon_drawings', () => {
  const check = (name: string, got: ReturnType<typeof propIcon>) => {
    assert.equal(got.dataIcon, name);
    assert.deepEqual(got.icon.node, icons[name].n, `${name}: the set's drawing`);
  };
  for (const [key, name] of Object.entries(ROW_ICONS)) check(name, propIcon(key, null));
  for (const [type, name] of Object.entries(KIND_ICONS)) check(name, propIcon('x', { type, icon: null, resolvedIcon: null } as never));
  check(OTHER_KIND_ICON, propIcon('x', { type: 'neznámý', icon: null, resolvedIcon: null } as never));
});
