// CONTRACT §11 (TS-I AC-6, D-3496): review-prep lists unapproved AC test changes oldest first, a renamed file by
// its old path. Implementer's test for the contract's ordering details, which the AC test leaves open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { commitAll, git, makeRepo, readText, verify, writeFiles } from './helpers.ts';

const BODY = "import { test } from 'node:test';\ntest('fr_abc_01_AC1_x', () => {});\n";

test('review_prep_lists_unapproved_test_changes_oldest_first_and_renames_by_old_path', (t) => {
  const repo = makeRepo(t, { files: { 't/a.ac.test.ts': BODY, 't/b.ac.test.ts': BODY } });
  git(repo, ['checkout', '-q', '-b', 'feature']);
  writeFiles(repo, { 't/a.ac.test.ts': BODY + '// wait for the list\n' });
  const first = commitAll(repo, 'Fix a\n\nAC-Test-Change: první čekání; behaviour-unchanged');
  git(repo, ['mv', 't/b.ac.test.ts', 't/c.ac.test.ts']);
  const second = commitAll(repo, 'Rename b\n\nAC-Test-Change: druhé přejmenování; behaviour-unchanged');
  const r = verify(repo, ['review-prep', '--base', 'main']);
  assert.equal(r.status, 0, r.stderr);
  const context = readText(path.join(repo, '.verify', 'review', 'context.md'), 'review context');
  const section = context.slice(context.indexOf('## AC test changes without owner approval'));
  const lines = section.split('\n').filter((l) => l.startsWith('- '));
  assert.deepEqual(lines, [
    `- ${first.slice(0, 10)} první čekání: t/a.ac.test.ts`,
    `- ${second.slice(0, 10)} druhé přejmenování: t/b.ac.test.ts`,
  ]);
});
