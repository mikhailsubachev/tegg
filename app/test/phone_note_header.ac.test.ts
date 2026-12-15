// Slice NH, part one (NH-1), L1 (Vitest, Node): docs/acceptance/note-header.md
// - FR-EDT-07 AC-31 (L1 for the kind → icon table): RA36's names for the attribute kinds and the fixed rows, every name
//   in the bundled Lucide set.
// Contract docs/contracts/note-header.md §1.3 (`app/ui/src/phone/propIcons.ts`). Written from the ACs and the contract
// only (D-61). The module loads inside the test, so a missing module or export is an AssertionError (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Mod = Record<string, any>;
const MODULE = '../ui/src/phone/propIcons.ts';
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}

/** RA36, the kinds of an attribute (types.md R10's `type` strings). */
const KINDS: Record<string, string> = {
  text: 'type', 'long-text': 'align-left', number: 'hash', checkbox: 'square-check', date: 'calendar', 'date-time': 'calendar', 'date-range': 'calendar',
  select: 'circle-dot', 'multi-select': 'list-checks', url: 'link', email: 'mail', relation: 'link-2',
};
/** RA36, the rows every type has. */
const ROWS: Record<string, string> = {
  type: 'shapes', tags: 'tag', aliases: 'at-sign', source: 'book-open', review: 'circle-check', created: 'clock', modified: 'clock',
};

test('fr_edt_07_ac31_every_property_row_has_an_icon', async () => {
  const m = await load(MODULE);
  assert.ok(m, 'app/ui/src/phone/propIcons.ts loads (contract §1.3)');
  for (const n of ['KIND_ICONS', 'ROW_ICONS', 'OTHER_KIND_ICON']) assert.ok(m![n] !== undefined, `propIcons.ts exports ${n}`);
  assert.deepEqual({ ...m!.KIND_ICONS }, KINDS, 'KIND_ICONS: RA36\'s icon of each of R10\'s twelve kinds');
  assert.deepEqual({ ...m!.ROW_ICONS }, ROWS, 'ROW_ICONS: RA36\'s icon of Type, Tags, Aliases, Source, Review, Created and Modified');
  assert.equal(m!.OTHER_KIND_ICON, 'circle', 'any other kind: circle');
  const lucide = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../packages/schema/data/lucide-0.460.0.json'), 'utf8')) as { icons: Record<string, unknown> };
  const names = [...Object.values(m!.KIND_ICONS as Record<string, string>), ...Object.values(m!.ROW_ICONS as Record<string, string>), m!.OTHER_KIND_ICON as string];
  assert.deepEqual(names.filter((n) => !Object.hasOwn(lucide.icons, n)), [], 'every name exists in the Lucide set');
});
