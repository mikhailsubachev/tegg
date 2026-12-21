// TS-I AC-1, AC-5, AC-6: who approves a change of an existing AC test (D-3496). Black box against
// tools/qa/CONTRACT.md §4.3 (commit-msg), §5.0 and §5.1 (push gate), §11 (review-prep).
//
// Rules that already held before D-3496 (e.g. `approved-by: owner` next to a BRD change) are extra assertions inside
// a test whose main assertion was red, because the red-first check rejects a file with a passing testcase (§5.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertExit, checkMessages, commitAll, describe, findCheck, git, gitTry, lastSummary, makeRepo, output, readText,
  verify, writeFiles,
} from './helpers.ts';

const TS_TEST = 'tools/qa/test/existing.ac.test.ts';
const CZECH_TEST = 'app/src/výlet.ac.test.ts';
const RUST_TEST = 'tests/ac_import.rs';
const BRD = 'docs/Business Requirements.md';
const MSG_FILE = '.git/COMMIT_EDITMSG';

const TS_BODY = `import { test } from 'node:test';
import assert from 'node:assert/strict';
test('fr_abc_01_AC1_title_keeps_diacritics', () => {
  assert.equal('Vylet do Lisabonu', 'Výlet do Lisabonu');
});
`;
const RUST_BODY = '#[test]\nfn fr_imp_07_AC1_utf8_names() {}\n';
const BRD_BODY = '# Business Requirements\n\n- FR-ABC-01: Název zachová diakritiku.\n';
const BRD_CHANGED = BRD_BODY + '- FR-ABC-02: Příliš žluťoučký kůň.\n';

const UNCHANGED = 'AC-Test-Change: click the tab itself; behaviour-unchanged';
const OWNER = 'AC-Test-Change: follows D-9; approved-by: owner';

const msg = (...trailers: string[]) => `Tweak test\n\n${trailers.join('\n')}\n`;

function approvalRepo(t: any): string {
  return makeRepo(t, {
    files: {
      [TS_TEST]: TS_BODY,
      [CZECH_TEST]: TS_BODY,
      [RUST_TEST]: RUST_BODY,
      [BRD]: BRD_BODY,
      'docs/acceptance/abc.md': '### FR-ABC-01\n',
      'src/lib.ts': 'export const x = 1;\n',
    },
  });
}

/** Runs the commit-msg hook on the currently staged changes. */
function commitMsg(repo: string, message: string) {
  writeFiles(repo, { [MSG_FILE]: message });
  return verify(repo, ['hook', 'commit-msg', MSG_FILE]);
}

type Change = { what: string; apply: (repo: string) => void };

const modify = (file: string, body: string): Change => ({
  what: `modified ${file}`,
  apply: (repo) => writeFiles(repo, { [file]: `${body}// upraveno\n` }),
});
const MODIFY_TS = modify(TS_TEST, TS_BODY);
const MODIFY_RUST = modify(RUST_TEST, RUST_BODY);
const DELETE_TS: Change = { what: `deleted ${TS_TEST}`, apply: (repo) => { git(repo, ['rm', '-q', TS_TEST]); } };
const RENAME_TS: Change = {
  what: `renamed ${TS_TEST}`,
  apply: (repo) => { git(repo, ['mv', TS_TEST, 'tools/qa/test/renamed.ac.test.ts']); },
};
const MODIFY_BRD: Change = { what: 'modified BRD', apply: (repo) => writeFiles(repo, { [BRD]: BRD_CHANGED }) };

const AC_TEST_CHANGES = [
  ['modified_ts', MODIFY_TS],
  ['modified_rust', MODIFY_RUST],
  ['deleted', DELETE_TS],
  ['renamed', RENAME_TS],
] as const;

function stagedRepo(t: any, ...changes: Change[]): string {
  const repo = approvalRepo(t);
  for (const c of changes) c.apply(repo);
  git(repo, ['add', '-A']);
  return repo;
}

/** A repo on branch `feature` with one commit holding `changes`. */
function featureCommit(t: any, message: string, ...changes: Change[]): { repo: string; commit: string } {
  const repo = approvalRepo(t);
  git(repo, ['checkout', '-q', '-b', 'feature']);
  for (const c of changes) c.apply(repo);
  return { repo, commit: commitAll(repo, message) };
}

function assertPushPasses(repo: string, what: string): void {
  const r = verify(repo, ['push']);
  assertExit(r, 0, what);
  assert.equal(findCheck(lastSummary(repo, 'push'), 'ac-test-protection').result, 'pass', `${what}\n${describe(r)}`);
}

/** The push gate fails on the BRD rule; returns the messages of the ac-test-protection check. */
function assertPushNamesBrd(repo: string, commit: string, what: string): string {
  const r = verify(repo, ['push']);
  assertExit(r, 1, what);
  const s = lastSummary(repo, 'push');
  assert.equal(findCheck(s, 'ac-test-protection').result, 'fail', `${what}\n${describe(r)}`);
  const msgs = checkMessages(s, 'ac-test-protection');
  assert.ok(msgs.includes(BRD), `${what}: must name ${BRD}: ${msgs}`);
  assert.ok(msgs.includes(commit.slice(0, 7)), `${what}: must name the commit ${commit}: ${msgs}`);
  return msgs;
}

function assertHookNamesBrd(repo: string, message: string, what: string): void {
  const r = commitMsg(repo, message);
  assertExit(r, 1, what);
  assert.ok(output(r).includes(BRD), `${what}: the message must name ${BRD}\n${describe(r)}`);
}

// ---------------------------------------------------------------------------
// AC-1: `behaviour-unchanged` is a valid trailer
// ---------------------------------------------------------------------------

for (const [name, change] of AC_TEST_CHANGES) {
  test(`ts_i_ac1_commit_msg_accepts_behaviour_unchanged_for_${name}_ac_test`, (t) => {
    const repo = stagedRepo(t, change);
    assertExit(commitMsg(repo, msg(UNCHANGED)), 0, `commit-msg, ${change.what}, behaviour-unchanged`);
    // The form is exact: a reason, and nothing after `behaviour-unchanged`.
    for (const bad of [
      'AC-Test-Change: behaviour-unchanged',
      'AC-Test-Change: ; behaviour-unchanged',
      'AC-Test-Change: click the tab itself; behaviour-unchanged mostly',
      'AC-Test-Change: click the tab itself',
    ]) {
      assertExit(commitMsg(repo, msg(bad)), 1, `commit-msg, ${change.what}, malformed line "${bad}"`);
    }
  });

  test(`ts_i_ac1_push_gate_accepts_behaviour_unchanged_for_${name}_ac_test`, (t) => {
    const { repo } = featureCommit(t, msg(UNCHANGED), change);
    if (name === 'renamed') {
      // A renamed AC test also counts as an added one for red-first (CONTRACT §5.2), which this repo has no runner
      // for; this AC is about the ac-test-protection check only.
      verify(repo, ['push']);
      assert.equal(findCheck(lastSummary(repo, 'push'), 'ac-test-protection').result, 'pass', `verify push, ${change.what}, behaviour-unchanged`);
    } else assertPushPasses(repo, `verify push, ${change.what}, behaviour-unchanged`);
  });
}

test('ts_i_ac1_rejection_without_trailer_names_both_forms', (t) => {
  const repo = stagedRepo(t, MODIFY_TS);
  const r = commitMsg(repo, 'Tweak test\n');
  assertExit(r, 1, 'commit-msg without a trailer');
  assert.ok(output(r).includes(TS_TEST), `the message must name the file\n${describe(r)}`);
  assert.match(output(r), /AC-Test-Change: .+; approved-by: owner/, `the message must name the owner form\n${describe(r)}`);
  assert.match(output(r), /AC-Test-Change: .+; behaviour-unchanged/, `the message must name the other form\n${describe(r)}`);
});

// ---------------------------------------------------------------------------
// AC-5: a commit that also changes the BRD needs `approved-by: owner`
// ---------------------------------------------------------------------------

for (const [name, change] of AC_TEST_CHANGES) {
  test(`ts_i_ac5_commit_msg_rejects_behaviour_unchanged_with_brd_change_for_${name}_ac_test`, (t) => {
    const repo = stagedRepo(t, change, MODIFY_BRD);
    assertHookNamesBrd(repo, msg(UNCHANGED), `commit-msg, ${change.what} and the BRD, behaviour-unchanged`);
    assertExit(commitMsg(repo, msg(OWNER)), 0, `commit-msg, ${change.what} and the BRD, approved-by: owner`);
  });
}

test('ts_i_ac5_commit_msg_rejects_behaviour_unchanged_when_brd_is_added_deleted_or_renamed', (t) => {
  const deleted = stagedRepo(t, MODIFY_TS, { what: 'BRD deleted', apply: (repo) => { git(repo, ['rm', '-q', BRD]); } });
  assertHookNamesBrd(deleted, msg(UNCHANGED), 'commit-msg with the BRD deleted');

  const renamed = stagedRepo(t, MODIFY_TS, { what: 'BRD renamed', apply: (repo) => { git(repo, ['mv', BRD, 'docs/BRD.md']); } });
  assertHookNamesBrd(renamed, msg(UNCHANGED), 'commit-msg with the BRD renamed');

  const added = approvalRepo(t);
  git(added, ['rm', '-q', BRD]);
  commitAll(added, 'No BRD yet');
  MODIFY_TS.apply(added);
  MODIFY_BRD.apply(added);
  git(added, ['add', '-A']);
  assertHookNamesBrd(added, msg(UNCHANGED), 'commit-msg with the BRD added');
});

test('ts_i_ac5_commit_msg_owner_line_decides_when_both_lines_are_present', (t) => {
  const repo = stagedRepo(t, MODIFY_TS, MODIFY_BRD);
  assertHookNamesBrd(repo, msg(UNCHANGED), 'commit-msg with only behaviour-unchanged');
  assertExit(commitMsg(repo, msg(UNCHANGED, OWNER)), 0, 'commit-msg with both lines, the owner line last');
  assertExit(commitMsg(repo, msg(OWNER, UNCHANGED)), 0, 'commit-msg with both lines, the owner line first');
});

test('ts_i_ac5_commit_msg_accepts_behaviour_unchanged_with_other_document_changes', (t) => {
  const repo = stagedRepo(t, MODIFY_TS, {
    what: 'other documents changed',
    apply: (r) => writeFiles(r, { 'docs/acceptance/abc.md': '### FR-ABC-01\n\nUpřesněno.\n', 'src/lib.ts': 'export const x = 2;\n' }),
  });
  assertExit(commitMsg(repo, msg(UNCHANGED)), 0, 'commit-msg with an AC test, an acceptance file and code changed');
});

test('ts_i_ac5_push_gate_rejects_behaviour_unchanged_with_brd_change', (t) => {
  const { repo, commit } = featureCommit(t, msg(UNCHANGED), MODIFY_TS, MODIFY_BRD);
  writeFiles(repo, { 'src/lib.ts': 'export const x = 2;\n' });
  const later = commitAll(repo, 'Later work');
  const msgs = assertPushNamesBrd(repo, commit, 'verify push, AC test and BRD in one commit, behaviour-unchanged');
  assert.ok(!msgs.includes(later.slice(0, 7)), `the later commit must not be named: ${msgs}`);

  const owner = featureCommit(t, msg(OWNER), MODIFY_TS, MODIFY_BRD);
  assertPushPasses(owner.repo, 'verify push, AC test and BRD in one commit, approved-by: owner');
  const both = featureCommit(t, msg(UNCHANGED, OWNER), MODIFY_TS, MODIFY_BRD);
  assertPushPasses(both.repo, 'verify push, AC test and BRD in one commit, both lines');
});

test('ts_i_ac5_push_gate_judges_each_commit_not_the_whole_range', (t) => {
  const { repo } = featureCommit(t, 'BRD: add FR-ABC-02', MODIFY_BRD);
  MODIFY_TS.apply(repo);
  commitAll(repo, msg(UNCHANGED));
  assertPushPasses(repo, 'verify push, the BRD and the AC test changed in separate commits');
});

// --- Merge commits: exempt from the BRD rule, not from the trailer -----------

function assertMergeInProgress(repo: string): void {
  assert.equal(gitTry(repo, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status, 0, 'test setup: a merge is in progress');
}

function assertHeadIsMerge(repo: string): void {
  const line = git(repo, ['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(' ');
  assert.equal(line.length, 3, 'test setup: HEAD must be a merge commit with two parents');
}

/** On `feature`, a staged merge of `main`, which brings in a BRD change; the merge itself edits only an AC test. */
function mergeBringingInBrd(t: any): string {
  const repo = approvalRepo(t);
  git(repo, ['checkout', '-q', '-b', 'feature']);
  writeFiles(repo, { 'src/a.ts': 'export const a = 1;\n' });
  commitAll(repo, 'Feature work');
  git(repo, ['checkout', '-q', 'main']);
  MODIFY_BRD.apply(repo);
  commitAll(repo, 'BRD: add FR-ABC-02');
  git(repo, ['checkout', '-q', 'feature']);
  git(repo, ['merge', '-q', '--no-ff', '--no-commit', 'main']);
  MODIFY_TS.apply(repo);
  git(repo, ['add', '-A']);
  assertMergeInProgress(repo);
  assert.ok(git(repo, ['diff', '--cached', '--name-only']).includes(BRD), 'test setup: the merge stages the BRD change');
  return repo;
}

/**
 * On `feature`, a staged merge of `main` where both sides took the same decision number in the BRD and in an AC test;
 * the resolution differs from both sides in both files.
 */
function mergeResolvingBothFiles(t: any): string {
  const side = (decisions: string, comment: string) => ({
    [BRD]: `${BRD_BODY}${decisions}\n`,
    [TS_TEST]: `${TS_BODY}// ${comment}\n`,
  });
  const repo = approvalRepo(t);
  git(repo, ['checkout', '-q', '-b', 'feature']);
  writeFiles(repo, side('- D-10: Řazení podle názvu.', 'D-10 řazení'));
  commitAll(repo, msg(OWNER));
  git(repo, ['checkout', '-q', 'main']);
  writeFiles(repo, side('- D-10: Štítky v postranním panelu.', 'D-10 štítky'));
  commitAll(repo, msg(OWNER));
  git(repo, ['checkout', '-q', 'feature']);
  const m = gitTry(repo, ['merge', '--no-ff', '--no-commit', 'main']);
  assert.notEqual(m.status, 0, `test setup: the merge must conflict\n${describe(m)}`);
  writeFiles(repo, side('- D-10: Štítky v postranním panelu.\n- D-11: Řazení podle názvu.', 'D-10 štítky, D-11 řazení'));
  git(repo, ['add', '-A']);
  assertMergeInProgress(repo);
  for (const parent of ['HEAD', 'MERGE_HEAD']) {
    for (const file of [BRD, TS_TEST]) {
      const d = gitTry(repo, ['diff', '--cached', '--quiet', parent, '--', file]);
      assert.equal(d.status, 1, `test setup: the staged ${file} must differ from ${parent}`);
    }
  }
  return repo;
}

test('ts_i_ac5_commit_msg_ignores_brd_change_brought_in_by_a_merge', (t) => {
  const repo = mergeBringingInBrd(t);
  assertExit(commitMsg(repo, msg(UNCHANGED)), 0, 'commit-msg of a merge that only brings in a BRD change');
});

test('ts_i_ac5_push_gate_ignores_brd_change_brought_in_by_a_merge', (t) => {
  const repo = mergeBringingInBrd(t);
  commitAll(repo, msg(UNCHANGED));
  assertHeadIsMerge(repo);
  assertPushPasses(repo, 'verify push, a merge that only brings in a BRD change');
});

test('ts_i_ac5_commit_msg_accepts_merge_resolving_brd_and_ac_test_clashes', (t) => {
  const repo = mergeResolvingBothFiles(t);
  assertExit(commitMsg(repo, msg(UNCHANGED)), 0, 'commit-msg of a merge resolving the BRD and an AC test, behaviour-unchanged');
  // Only the BRD rule is lifted: the AC test change still needs a trailer.
  const r = commitMsg(repo, 'Merge main into feature\n');
  assertExit(r, 1, 'commit-msg of the same merge without a trailer');
  assert.ok(output(r).includes(TS_TEST), `the message must name the AC test\n${describe(r)}`);
});

test('ts_i_ac5_push_gate_accepts_merge_resolving_brd_and_ac_test_clashes', (t) => {
  const repo = mergeResolvingBothFiles(t);
  commitAll(repo, msg(UNCHANGED));
  assertHeadIsMerge(repo);
  assertPushPasses(repo, 'verify push, a merge resolving the BRD and an AC test, behaviour-unchanged');
});

test('ts_i_ac5_push_gate_exempts_the_merge_but_not_an_ordinary_commit_after_it', (t) => {
  const repo = mergeResolvingBothFiles(t);
  const merge = commitAll(repo, msg(UNCHANGED));
  assertHeadIsMerge(repo);
  MODIFY_RUST.apply(repo);
  MODIFY_BRD.apply(repo);
  const ordinary = commitAll(repo, msg(UNCHANGED));
  const msgs = assertPushNamesBrd(repo, ordinary, 'verify push, an ordinary commit after an exempt merge');
  assert.ok(!msgs.includes(merge.slice(0, 7)), `the merge ${merge} must not be named: ${msgs}`);
});

// ---------------------------------------------------------------------------
// AC-6: review-prep lists the changes made without owner approval
// ---------------------------------------------------------------------------

const HEADING = '## AC test changes without owner approval';

/** The non-empty lines of the section, which must be the last one of context.md. */
function reviewSection(repo: string, args: string[] = []): string[] {
  const r = verify(repo, ['review-prep', ...args]);
  assertExit(r, 0, 'verify review-prep');
  const lines = readText(path.join(repo, '.verify', 'review', 'context.md'), 'review context').split('\n');
  assert.equal(lines.filter((l) => l === HEADING).length, 1, `context.md must have one section "${HEADING}"\n${lines.join('\n')}`);
  const section = lines.slice(lines.indexOf(HEADING) + 1);
  assert.deepEqual(section.filter((l) => l.startsWith('#')), [], 'the section must be the last one of context.md');
  return section.filter((l) => l.trim().length > 0);
}

type Entry = { commit: string; reason: string; files: string[] };

/** Compares the section with `expected`; the order of the commits and of the files in a line is not prescribed. */
function assertEntries(section: string[], expected: Entry[]): void {
  const shown = section.join('\n');
  assert.equal(section.length, expected.length, `one line per listed commit\n${shown}`);
  for (const e of expected) {
    const line = section.find((l) => l.startsWith(`- ${e.commit.slice(0, 7)}`));
    assert.ok(line !== undefined, `a line for commit ${e.commit}\n${shown}`);
    const sha = line.slice(2).split(' ')[0];
    assert.ok(e.commit.startsWith(sha) && sha.length < 40, `"${sha}" must be a short sha of ${e.commit}`);
    const prefix = `- ${sha} ${e.reason}: `;
    assert.equal(line.slice(0, prefix.length), prefix, 'short sha and reason');
    assert.deepEqual(line.slice(prefix.length).split(', ').sort(), [...e.files].sort(), `files of ${line}`);
  }
}

test('ts_i_ac6_review_prep_lists_reason_sha_and_files', (t) => {
  const { repo, commit: first } = featureCommit(
    t,
    'Test: wait for the list\n\nAC-Test-Change: čeká na seznam; ne na čas; behaviour-unchanged',
    MODIFY_TS,
    modify(CZECH_TEST, TS_BODY),
    // Not changes of an existing AC test: not part of the listed files.
    { what: 'code and an added AC test', apply: (r) => writeFiles(r, { 'src/lib.ts': 'export const x = 2;\n', 'src/new.ac.test.ts': '// nový\n' }) },
  );
  git(repo, ['rm', '-q', RUST_TEST]);
  const second = commitAll(repo, 'Test: drop a duplicate\n\nAC-Test-Change: duplicate of ac_links.rs; behaviour-unchanged');
  assertEntries(reviewSection(repo), [
    { commit: first, reason: 'čeká na seznam; ne na čas', files: [TS_TEST, CZECH_TEST] },
    { commit: second, reason: 'duplicate of ac_links.rs', files: [RUST_TEST] },
  ]);
});

test('ts_i_ac6_review_prep_leaves_out_owner_approved_commits', (t) => {
  const { repo } = featureCommit(t, msg(OWNER), MODIFY_TS);
  writeFiles(repo, { [CZECH_TEST]: `${TS_BODY}// obojí\n` });
  commitAll(repo, msg(UNCHANGED, OWNER));
  MODIFY_RUST.apply(repo);
  const listed = commitAll(repo, msg(UNCHANGED));
  assertEntries(reviewSection(repo), [{ commit: listed, reason: 'click the tab itself', files: [RUST_TEST] }]);
});

test('ts_i_ac6_review_prep_says_none_when_there_is_nothing_to_list', (t) => {
  const { repo } = featureCommit(t, msg(OWNER), MODIFY_TS);
  // A commit that only adds an AC test changes no existing one, whatever its message says.
  writeFiles(repo, { 'src/new.ac.test.ts': '// nový\n' });
  commitAll(repo, msg(UNCHANGED));
  assert.deepEqual(reviewSection(repo), ['None.']);
});

test('ts_i_ac6_review_prep_lists_only_commits_since_the_merge_base', (t) => {
  const { repo, commit: first } = featureCommit(t, msg(UNCHANGED), MODIFY_TS);
  git(repo, ['branch', 'release']);
  MODIFY_RUST.apply(repo);
  const second = commitAll(repo, msg(UNCHANGED));
  const secondEntry: Entry = { commit: second, reason: 'click the tab itself', files: [RUST_TEST] };
  assertEntries(reviewSection(repo, ['--base', 'release']), [secondEntry]);
  assertEntries(reviewSection(repo), [{ commit: first, reason: 'click the tab itself', files: [TS_TEST] }, secondEntry]);
});

test('ts_i_ac6_review_prep_lists_a_merge_by_its_own_changes', (t) => {
  const repo = approvalRepo(t);
  git(repo, ['checkout', '-q', '-b', 'feature']);
  writeFiles(repo, { 'src/a.ts': 'export const a = 1;\n' });
  commitAll(repo, 'Feature work');
  git(repo, ['checkout', '-q', 'main']);
  MODIFY_RUST.apply(repo);
  commitAll(repo, msg(OWNER));
  git(repo, ['checkout', '-q', 'feature']);
  git(repo, ['merge', '-q', '--no-ff', '--no-commit', 'main']);
  MODIFY_TS.apply(repo);
  const merge = commitAll(repo, msg(UNCHANGED));
  assertHeadIsMerge(repo);
  assertEntries(reviewSection(repo), [{ commit: merge, reason: 'click the tab itself', files: [TS_TEST] }]);
});
