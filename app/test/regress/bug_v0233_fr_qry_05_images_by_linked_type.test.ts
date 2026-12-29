// Regression test for the owner's report on 0.23.3 (2026-12-29: "group by Linked to does not work for images"), the TS
// twin's part (`app/ui/src/views/linkedGroups.ts`): an Image or PDF item is also in the lane of each object that embeds it
// or links to it (D-3604); other types group by their own links only (D-3453). FR-QRY-05 AC-86. The core's part is
// crates/tegg-core/tests/bug_v0233_fr_qry_05_images_by_linked_type.rs.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { linkedLanes } from '../../ui/src/views/linkedGroups';

const OBJECTS = [
  { path: 'Projekty/Apartmán.md', title: 'Apartmán', type: 'projekt', links: ['Images/dům.md', 'Images/dům.md', 'PDFs/smlouva.md', 'Tasks/Úkol.md'] },
  { path: 'Projekty/Cesta.md', title: 'Cesta', type: 'projekt', links: ['Images/dům.md', 'Images/obojí.md'] },
  { path: '.trash/Projekty/Starý.md', title: 'Starý', type: 'projekt', trashed: true, links: ['Images/volná.md'] },
  { path: '_templates/Projekt/Projekt.md', title: 'Projekt', type: 'projekt', template: true, links: ['Images/volná.md'] },
  { path: 'Tasks/Úkol.md', title: 'Úkol', type: 'task', links: ['Images/volná.md'] },
  { path: 'Images/dům.md', title: 'dům', type: 'image', links: [] },
  { path: 'Images/obojí.md', title: 'obojí', type: 'image', links: ['Projekty/Cesta.md'] },
  { path: 'PDFs/smlouva.md', title: 'smlouva', type: 'pdf', links: [] },
  { path: 'Images/volná.md', title: 'volná', type: 'image', links: [] },
];

test('bug_v0233_fr_qry_05_ac86_images_and_pdfs_by_the_notes_that_use_them', () => {
  const rows = ['Images/dům.md', 'Images/obojí.md', 'PDFs/smlouva.md', 'Images/volná.md', 'Tasks/Úkol.md'].map((p) => OBJECTS.find((o) => o.path === p)!);
  const got = linkedLanes(rows, 'projekt', OBJECTS, new Intl.Collator('cs')).map((l) => [l.id, l.cards.map((c) => rows[c.row]!.title)]);
  assert.deepEqual(got, [
    ['linked:Projekty/Apartmán.md', ['dům', 'smlouva']],
    ['linked:Projekty/Cesta.md', ['dům', 'obojí']],
    ['none', ['volná', 'Úkol']],
  ]);
});
