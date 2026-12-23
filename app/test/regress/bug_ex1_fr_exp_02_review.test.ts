// Regression tests for the QA review of slice EX-1 (qa/reviews/slice-ex-1-build.md; FR-EXP-02 AC-3, AC-8, FR-EXP-03 AC-3).
import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { queryRun } from '../../ui/test/fake-queries';
import { listTypes } from '../../ui/test/fake-schema';
import { need } from '../read-helpers';

beforeEach(() => { vi.stubGlobal('window', globalThis); });
afterEach(() => { vi.unstubAllGlobals(); });

const ENV = { today: '2026-12-22', now: '2026-12-22T10:00:00+01:00', weekStart: 'monday' } as any;
const page = (title: string) => `---\nid: 01JBEX000000000000000000${title.length}Z\ntype: page\ntitle: ${title}\n---\n`;
const FILES: Record<string, string> = { 'Pages/A.md': page('A'), 'Pages/Bé.md': page('Bé'), 'Pages/Dotaz.md': '```query\nfrom: page\n```\n' };

test('bug_ex1_fr_exp_02_no_export_from_a_half_built_index', async () => {
  const { buildExport } = await need('../../ui/src/export/model.ts', 'buildExport');
  const types = listTypes(FILES, {});
  const build = (indexReady: boolean) => buildExport({ path: 'Pages/Dotaz.md', text: FILES['Pages/Dotaz.md'], links: [] }, types, ENV, {
    embedNotes: async () => [],
    queryRun: async (source: any, host: string | null, env: any) => queryRun(source, host, env, FILES, types, { indexReady }),
  });
  const doc = await build(true) as any;
  assert.ok(doc.queries[0].groups[0].rows.length > 0, 'setup: the query has rows');
  await assert.rejects(build(false), 'some rows of an index that is still being built are not all of them');
});

test('bug_ex1_fr_exp_02_the_files_of_references_are_resolved', async () => {
  const { linkTargets } = await need('../../ui/src/read/ReadView.tsx', 'linkTargets');
  assert.deepEqual(linkTargets('![z][z] a [c][c] a [w][w].\n\n[z]: ../_attachments/Z%C3%A1hon.png\n[c]: C%C3%ADl.md\n[w]: https://example.com\n'), ['../_attachments/Záhon.png', 'Cíl.md']);
});
