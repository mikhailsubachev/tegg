// TS-LINT AC-1…AC-4: the `test-lint` check (D-3497). Black box against tools/qa/CONTRACT.md §2 (`testLint`),
// §3.1 and §3.2 (gate order), §3.4 (summary), §5.0 and §5.3.
//
// Every scenario runs the real `verify` in a temporary repository whose qa.config.json sets `testLint` to
// LINT_PATTERN. Rules that already hold before the check exists (e.g. "no check without `testLint`") are extra
// assertions inside a testcase whose main assertion is red (CONTRACT §5.2).
//
// The waits and the `.only`/`.skip` calls written into the temporary repositories are assembled from pieces
// (SLEEP, WAIT_FOR_TIMEOUT, NEW_PROMISE, ONLY, SKIP), so that this file passes the test lint itself if its own
// path is ever matched by the repository's `testLint`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  type Files, type RunResult, assertExit, commitAll, describe, findCheck, findStep, git, headSha, lastSummary,
  makeRepo, markStep, countLines, output, tmpDir, verify, writeFiles,
} from './helpers.ts';

type Cleanup = { after: (fn: () => void) => void };

const LINT_PATTERN = '^app/webkit/.*\\.test\\.ts$';

const SLEEP = 'sle' + 'ep(';
const WAIT_FOR_TIMEOUT = 'waitFor' + 'Timeout(';
const NEW_PROMISE = 'new ' + 'Promise';
const ONLY = '.on' + 'ly(';
const SKIP = '.sk' + 'ip(';

const FIXED_WAIT = 'fixed wait';
const ONLY_SKIP = '.only or an unconditional .skip (TS-I5)';
const FIXED_WAIT_TAIL =
  '; wait for a state, or mark a wait before asserting that nothing happens with "// fixed-wait: <reason>" (test-strategy §8.4)';

const TRIP = 'app/webkit/výlet.test.ts';
const OLD = 'app/webkit/starý.test.ts';

function lines(...ls: string[]): string {
  return ls.join('\n') + '\n';
}

/** 1-based number of the single line of `text` that contains `fragment` (test setup). */
function lineNo(text: string, fragment: string): number {
  const all = text.split('\n');
  const hits = all.map((l, i) => (l.includes(fragment) ? i + 1 : 0)).filter((n) => n > 0);
  assert.equal(hits.length, 1, `test setup: exactly one line must contain ${JSON.stringify(fragment)}:\n${text}`);
  return hits[0];
}

/** An existing test file with an unmarked fixed wait at line 4, committed on `main` in most scenarios. */
const EXISTING = lines(
  "import { test, expect } from '@playwright/test';",
  '',
  "test('starý test zůstává', async ({ page }) => {",
  `  await ${SLEEP}1000);`,
  "  await expect(page.getByText('Příliš žluťoučký kůň')).toBeVisible();",
  "  await page.getByRole('button', { name: 'Uložit' }).click();",
  "  await expect(page.getByText('Úpěl ďábelské ódy')).toBeVisible();",
  "  await page.getByRole('textbox').fill('Šíleně žluťoučký');",
  "  await expect(page.getByRole('textbox')).toHaveValue('Šíleně žluťoučký');",
  "  await page.keyboard.press('Enter');",
  "  await expect(page.getByText('Hotovo')).toBeVisible();",
  '});',
);
const EXISTING_WAIT_LINE = 4;

function configText(testLint: string[] | undefined, steps: unknown[] = []): string {
  const cfg: Record<string, unknown> = { steps };
  if (testLint !== undefined) cfg.testLint = testLint;
  return JSON.stringify(cfg, null, 2) + '\n';
}

type LintRepoOptions = { testLint?: string[] | null; steps?: unknown[]; files?: Files };

/** A temp repo on `main` with OLD committed and qa.config.json setting `testLint` (default [LINT_PATTERN]). */
function lintRepo(t: Cleanup, opts: LintRepoOptions = {}): string {
  const testLint = opts.testLint === null ? undefined : (opts.testLint ?? [LINT_PATTERN]);
  const repo = makeRepo(t, {
    config: null,
    files: { 'qa.config.json': configText(testLint, opts.steps), [OLD]: EXISTING, ...(opts.files ?? {}) },
  });
  // git's default: non-ASCII paths come out quoted and escaped; the check must still name them as written (§5.3).
  git(repo, ['config', 'core.quotePath', 'true']);
  return repo;
}

function onFeature(repo: string): void {
  git(repo, ['checkout', '-q', '-b', 'feature']);
}

/** A finding as CONTRACT §5.3 words it: `<where> <file>:<line>: <kind>`. */
function finding(where: string, file: string, line: number, kind: string): string {
  return `${where} ${file}:${line}: ${kind}`;
}

const FINDING_RE = /(\S+) (\S+):(\d+): (fixed wait|\.only or an unconditional \.skip \(TS-I5\))/;

/** The findings among the check's messages, normalised to `finding(...)` form, sorted. */
function findingsOf(check: any): string[] {
  assert.ok(Array.isArray(check?.messages), `check test-lint: messages must be an array: ${JSON.stringify(check)}`);
  return (check.messages as unknown[])
    .map((m) => FINDING_RE.exec(String(m)))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => finding(m[1], m[2], Number(m[3]), m[4]))
    .sort();
}

function runGate(repo: string, gate: 'push' | 'commit'): { r: RunResult; check: any; summary: any } {
  const r = verify(repo, [gate]);
  const summary = lastSummary(repo, gate);
  const check = findCheck(summary, 'test-lint');
  return { r, check, summary };
}

/** The gate fails, its `test-lint` check fails with exactly `expected` findings, and the output names them. */
function assertLintFails(repo: string, gate: 'push' | 'commit', expected: string[], what: string): any {
  const r = verify(repo, [gate]);
  assertExit(r, 1, what);
  const summary = lastSummary(repo, gate);
  const check = findCheck(summary, 'test-lint');
  assert.equal(check.result, 'fail', `${what}: test-lint result\n${describe(r)}`);
  assert.deepEqual(findingsOf(check), [...expected].sort(), `${what}: test-lint findings\n${describe(r)}`);
  assert.equal(summary.result, 'fail', `${what}: summary result`);
  for (const f of expected) assert.ok(output(r).includes(f), `${what}: the output must name "${f}"\n${describe(r)}`);
  return check;
}

/** The gate passes and its `test-lint` check is listed as passed, with no findings. */
function assertLintPasses(repo: string, gate: 'push' | 'commit', what: string): any {
  const { r, check, summary } = runGate(repo, gate);
  assert.equal(check.result, 'pass', `${what}: test-lint result\n${describe(r)}`);
  assert.deepEqual(findingsOf(check), [], `${what}: test-lint findings`);
  assertExit(r, 0, what);
  assert.equal(summary.result, 'pass', `${what}: summary result`);
  return check;
}

function short(sha: string): string {
  return sha.slice(0, 10);
}

// ---------------------------------------------------------------------------
// AC-1: fixed waits in the push gate
// ---------------------------------------------------------------------------

test('ts_lint_ac1_each_fixed_wait_form_fails_naming_commit_file_and_line', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const body = lines(
    "import { test, expect } from '@playwright/test';",
    '',
    "test('výlet do Brna se uloží', async ({ page }) => {",
    "  await page.goto('/');",
    `  await ${SLEEP}500);`,
    `  await page.${WAIT_FOR_TIMEOUT}250);`,
    `  await ${NEW_PROMISE}((r) => setTimeout(r, 100));`,
    `  await page.${WAIT_FOR_TIMEOUT.slice(0, -1)} (50);`,
    "  await page.waitForSelector('#název');",
    "  setTimeout(() => console.log('hotovo'), 0);",
    '  const asleep = (ms: number) => ms;',
    '  asleep(3);',
    `  await ${NEW_PROMISE}((r) => page.once('load', r));`,
    `  await ${NEW_PROMISE}((r) => {`,
    '    setTimeout(r, 100);',
    '  });',
    "  await expect(page.getByText('Výlet do Brna')).toBeVisible();",
    '});',
  );
  writeFiles(repo, { [TRIP]: body });
  const sha = commitAll(repo, 'Add a WebKit test for the trip note');
  const where = short(sha);
  const waitLines = [
    lineNo(body, `await ${SLEEP}`),
    lineNo(body, `page.${WAIT_FOR_TIMEOUT}`),
    lineNo(body, `${NEW_PROMISE}((r) => setTimeout`),
    lineNo(body, ' (50);'),
  ];
  assert.deepEqual(waitLines, [5, 6, 7, 8], 'test setup: wait lines');
  const check = assertLintFails(
    repo, 'push', waitLines.map((n) => finding(where, TRIP, n, FIXED_WAIT)), 'verify push, four fixed waits',
  );
  // The message is quoted in CONTRACT §5.3.
  assert.ok(
    check.messages.includes(finding(where, TRIP, 5, FIXED_WAIT) + FIXED_WAIT_TAIL),
    `the fixed-wait message must read as CONTRACT §5.3 quotes it: ${JSON.stringify(check.messages)}`,
  );
});

test('ts_lint_ac1_marker_on_the_same_line_or_the_line_above_passes', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  writeFiles(repo, {
    [TRIP]: lines(
      "import { test, expect } from '@playwright/test';",
      '',
      "test('nic se neuloží', async ({ page }) => {",
      `  await ${SLEEP}200); // fixed-wait: ověřujeme, že se nic nestane`,
      '  // fixed-wait: žádný požadavek nesmí odejít',
      `  await page.${WAIT_FOR_TIMEOUT}300);`,
      '  //fixed-wait:bez mezer',
      `  await ${NEW_PROMISE}((r) => setTimeout(r, 100));`,
      "  await expect(page.getByText('Neuloženo')).toBeVisible();",
      '});',
    ),
  });
  commitAll(repo, 'Add a WebKit test that asserts nothing happens');
  assertLintPasses(repo, 'push', 'verify push, every wait marked on its line or the line above');
});

test('ts_lint_ac1_marker_already_in_the_file_above_an_added_wait_passes', (t) => {
  const marked = lines(
    "import { test } from '@playwright/test';",
    '',
    "test('čekání', async ({ page }) => {",
    "  await page.goto('/');",
    '  // fixed-wait: ověřujeme, že dialog nezmizí',
    "  await page.getByRole('dialog').isVisible();",
    '});',
  );
  const repo = lintRepo(t, { files: { [TRIP]: marked } });
  onFeature(repo);
  // The commit inserts a wait right under the existing marker line.
  writeFiles(repo, { [TRIP]: marked.replace('dialog nezmizí\n', `dialog nezmizí\n  await page.${WAIT_FOR_TIMEOUT}500);\n`) });
  commitAll(repo, 'Wait under the existing marker');
  assertLintPasses(repo, 'push', 'verify push, a wait added right under a marker the file already has');
});

test('ts_lint_ac1_marker_without_a_reason_fails', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const body = lines(
    "import { test } from '@playwright/test';",
    '',
    "test('bez důvodu', async ({ page }) => {",
    `  await ${SLEEP}100); // fixed-wait:`,
    '  // fixed-wait:   ',
    `  await page.${WAIT_FOR_TIMEOUT}100);`,
    '});',
  );
  writeFiles(repo, { [TRIP]: body });
  const where = short(commitAll(repo, 'Waits marked without a reason'));
  assertLintFails(repo, 'push', [finding(where, TRIP, 4, FIXED_WAIT), finding(where, TRIP, 6, FIXED_WAIT)],
    'verify push, markers without a reason');
});

test('ts_lint_ac1_marker_two_lines_above_does_not_count', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const body = lines(
    "import { test } from '@playwright/test';",
    "test('daleko', async ({ page }) => {",
    '  // fixed-wait: ověřujeme, že se nic nestane',
    '',
    `  await page.${WAIT_FOR_TIMEOUT}100);`,
    '  // fixed-wait: další čekání',
    "  await page.goto('/');",
    `  await ${SLEEP}100);`,
    '});',
  );
  writeFiles(repo, { [TRIP]: body });
  const where = short(commitAll(repo, 'Markers too far from their waits'));
  assertLintFails(repo, 'push', [finding(where, TRIP, 5, FIXED_WAIT), finding(where, TRIP, 8, FIXED_WAIT)],
    'verify push, markers two lines above');
});

test('ts_lint_ac1_marker_on_the_line_below_does_not_count', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const body = lines(
    "import { test } from '@playwright/test';",
    "test('značka pod čekáním', async ({ page }) => {",
    `  await page.${WAIT_FOR_TIMEOUT}100);`,
    '  // fixed-wait: značka patří k řádku nad ní',
    "  await page.goto('/');",
    '});',
  );
  writeFiles(repo, { [TRIP]: body });
  const where = short(commitAll(repo, 'Marker below its wait'));
  assertLintFails(repo, 'push', [finding(where, TRIP, 3, FIXED_WAIT)], 'verify push, marker on the line below');
});

test('ts_lint_ac1_existing_wait_edited_in_place_counts', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  // OLD's unmarked wait at line 4 changes its duration; the edited line is a line the commit adds.
  const body = EXISTING.replace(`${SLEEP}1000)`, `${SLEEP}2000)`);
  assert.notEqual(body, EXISTING, 'test setup: the wait line changed');
  writeFiles(repo, { [OLD]: body });
  const where = short(commitAll(repo, 'Wait longer in the old test'));
  assertLintFails(repo, 'push', [finding(where, OLD, EXISTING_WAIT_LINE, FIXED_WAIT)], 'verify push, wait edited in place');
});

test('ts_lint_ac1_lines_the_commit_does_not_add_do_not_count', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  // OLD keeps its unmarked wait at line 4; the commit adds only clean lines to it.
  writeFiles(repo, {
    [OLD]: EXISTING.replace('});\n', "  await expect(page.getByText('Žluťoučký kůň úpěl')).toBeVisible();\n});\n"),
  });
  commitAll(repo, 'Extend the old test');
  assert.ok(fs.readFileSync(path.join(repo, OLD), 'utf8').split('\n')[EXISTING_WAIT_LINE - 1].includes(SLEEP),
    'test setup: the old wait is still in the file');
  assertLintPasses(repo, 'push', 'verify push, an unmarked wait the commit did not add');
});

test('ts_lint_ac1_pure_rename_does_not_count', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  git(repo, ['mv', OLD, 'app/webkit/nový.test.ts']);
  commitAll(repo, 'Rename the old test');
  assertLintPasses(repo, 'push', 'verify push, a renamed file with an unmarked wait and no other change');
});

test('ts_lint_ac1_renamed_file_counts_only_its_changed_lines', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const NEW = 'app/webkit/přejmenovaný.test.ts';
  git(repo, ['mv', OLD, NEW]);
  const body = EXISTING.replace(
    "  await page.keyboard.press('Enter');\n",
    `  await page.keyboard.press('Enter');\n  await page.${WAIT_FOR_TIMEOUT}400);\n`,
  );
  writeFiles(repo, { [NEW]: body });
  const where = short(commitAll(repo, 'Rename the old test and wait after Enter'));
  const added = lineNo(body, WAIT_FOR_TIMEOUT);
  assert.equal(added, 11, 'test setup: the added wait is line 11 of the renamed file');
  assertLintFails(repo, 'push', [finding(where, NEW, added, FIXED_WAIT)], 'verify push, rename with one added wait');
});

test('ts_lint_ac1_comment_lines_are_skipped', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  writeFiles(repo, {
    [TRIP]: lines(
      "import { test } from '@playwright/test';",
      '',
      `// await ${SLEEP}500);`,
      '/*',
      ` * await page.${WAIT_FOR_TIMEOUT}100); — starý způsob`,
      ` * await ${NEW_PROMISE}((r) => setTimeout(r, 10));`,
      ' */',
      `/* await ${SLEEP}1); */`,
      "test('komentáře', async ({ page }) => {",
      `    // await page.${WAIT_FOR_TIMEOUT}100);`,
      `\t* test${ONLY}'x', () => {});`,
      "  await page.goto('/');",
      '});',
    ),
  });
  commitAll(repo, 'Commented-out waits');
  assertLintPasses(repo, 'push', 'verify push, waits only in comment lines');
});

test('ts_lint_ac1_files_outside_test_lint_do_not_count', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const wait = lines(`export async function počkej() { await ${SLEEP}500); }`, `test${ONLY}'x', () => {});`);
  writeFiles(repo, {
    'app/src/čekání.ts': wait,
    'app/webkit/pomocník.ts': wait,
    'app/e2e/výlet.test.ts': wait,
    'tools/qa/test/výlet.test.ts': wait,
  });
  commitAll(repo, 'Waits outside the linted files');
  assertLintPasses(repo, 'push', 'verify push, waits only in files that testLint does not match');
});

test('ts_lint_ac1_merge_commit_adding_a_wait_is_not_linted', (t) => {
  const MERGED = 'app/webkit/sloučení.test.ts';
  const base = lines(
    "import { test, expect } from '@playwright/test';",
    '',
    "test('sloučení', async ({ page }) => {",
    "  await page.goto('/');",
    "  await expect(page.getByText('Jedna')).toBeVisible();",
    "  await expect(page.getByText('Dvě')).toBeVisible();",
    "  await expect(page.getByText('Tři')).toBeVisible();",
    "  await expect(page.getByText('Čtyři')).toBeVisible();",
    "  await expect(page.getByText('Pět')).toBeVisible();",
    "  await expect(page.getByText('Šest')).toBeVisible();",
    '});',
  );
  const repo = lintRepo(t, { files: { [MERGED]: base } });
  onFeature(repo);
  writeFiles(repo, { [MERGED]: base.replace("'Jedna'", "'Jednička'") });
  commitAll(repo, 'Rename the first label');
  git(repo, ['checkout', '-q', '-b', 'other', 'main']);
  writeFiles(repo, { [MERGED]: base.replace("'Šest'", "'Šestka'") });
  commitAll(repo, 'Rename the last label');
  git(repo, ['checkout', '-q', 'feature']);
  git(repo, ['merge', '-q', '--no-ff', '--no-commit', 'other']);
  // The merge itself adds an unmarked wait that neither parent has.
  const merged = fs.readFileSync(path.join(repo, MERGED), 'utf8');
  assert.ok(merged.includes("'Jednička'") && merged.includes("'Šestka'"), 'test setup: the merge took both sides');
  writeFiles(repo, { [MERGED]: merged.replace("  await page.goto('/');\n", `  await page.goto('/');\n  await ${SLEEP}700);\n`) });
  commitAll(repo, 'Merge other into feature');
  const parents = git(repo, ['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(' ');
  assert.equal(parents.length, 3, 'test setup: HEAD must be a merge commit with two parents');
  assertLintPasses(repo, 'push', 'verify push, a wait added only by a merge commit');
});

test('ts_lint_ac1_line_number_is_that_of_the_new_file', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  // Drop old lines 2–4 (one of them the old wait) and add a wait after the old line 7.
  const old = EXISTING.split('\n');
  const kept = [old[0], ...old.slice(4, 7), `  await page.${WAIT_FOR_TIMEOUT}150);`, ...old.slice(7)];
  const body = kept.join('\n');
  writeFiles(repo, { [OLD]: body });
  const where = short(commitAll(repo, 'Shorten the old test and wait'));
  assert.equal(lineNo(body, WAIT_FOR_TIMEOUT), 5, 'test setup: the wait is line 5 of the new file');
  assertLintFails(repo, 'push', [finding(where, OLD, 5, FIXED_WAIT)], 'verify push, wait after deleted lines');
});

test('ts_lint_ac1_each_commit_is_checked_with_the_file_as_it_has_it', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const first = lines(
    "import { test } from '@playwright/test';",
    "test('dvě změny', async ({ page }) => {",
    `  await page.${WAIT_FOR_TIMEOUT}100);`,
    '});',
  );
  writeFiles(repo, { [TRIP]: first });
  const a = commitAll(repo, 'Add an unmarked wait');
  // The next commit marks it; the first commit still added an unmarked wait.
  writeFiles(repo, { [TRIP]: first.replace('  await page.', '  // fixed-wait: ověřujeme klid\n  await page.') });
  const b = commitAll(repo, 'Mark the wait');
  assert.notEqual(short(a), short(b), 'test setup: two commits');
  assertLintFails(repo, 'push', [finding(short(a), TRIP, 3, FIXED_WAIT)], 'verify push, wait marked only by a later commit');
});

test('ts_lint_ac1_czech_file_name_is_named_as_it_is', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const NAME = 'app/webkit/Příliš žluťoučký/úterní čekání.test.ts'.normalize('NFC');
  const body = lines("import { test } from '@playwright/test';", "test('úterý', async () => {", `  await ${SLEEP}10);`, '});');
  writeFiles(repo, { [NAME]: body });
  const where = short(commitAll(repo, 'Wait in a file with a Czech name'));
  const r = verify(repo, ['push']);
  assertExit(r, 1, 'verify push, wait in a file with a Czech name');
  const check = findCheck(lastSummary(repo, 'push'), 'test-lint');
  assert.equal(check.result, 'fail', `test-lint result\n${describe(r)}`);
  // The name has spaces, so it is matched as a whole rather than through FINDING_RE.
  const expected = finding(where, NAME, 3, FIXED_WAIT);
  assert.ok(
    (check.messages as string[]).some((m) => m.normalize('NFC').includes(expected)),
    `test-lint must name ${expected} (not a quoted or escaped path): ${JSON.stringify(check.messages)}`,
  );
});

// ---------------------------------------------------------------------------
// AC-2: `.only(` and unconditional `.skip(`
// ---------------------------------------------------------------------------

test('ts_lint_ac2_only_string_skip_and_bare_skip_fail', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const body = lines(
    "import { test, expect } from '@playwright/test';",
    '',
    `test${ONLY}'jen tento test', async () => {});`,
    `test${SKIP}'přeskočený test', async () => {});`,
    `test.describe${SKIP}"přeskočená sada", () => {});`,
    `test.describe${ONLY}\`jen tato sada\`, () => {});`,
    `it${SKIP} 'mezera před názvem', () => {});`,
    `describe${ONLY.slice(0, -1)} (() => {});`,
    `test.describe${SKIP}\`přeskočená šablona\`, () => {});`,
    `  test${SKIP});`,
    `  test${SKIP} );`,
    "test('obyčejný test', async () => { expect(1).toBe(1); });",
    '});',
  );
  writeFiles(repo, { [TRIP]: body });
  const where = short(commitAll(repo, 'Focused and skipped tests'));
  assert.equal(lineNo(body, 'šablona'), 9, 'test setup: the template-literal skip is line 9');
  const check = assertLintFails(
    repo, 'push', [3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => finding(where, TRIP, n, ONLY_SKIP)),
    'verify push, .only, string .skip and bare .skip',
  );
  assert.ok(check.messages.includes(finding(where, TRIP, 3, ONLY_SKIP)),
    `the only-skip message must read as CONTRACT §5.3 quotes it: ${JSON.stringify(check.messages)}`);
});

test('ts_lint_ac2_conditional_skip_passes', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  writeFiles(repo, {
    [TRIP]: lines(
      "import { test } from '@playwright/test';",
      '',
      "test('podmíněně', async ({ page, browserName }) => {",
      `  test${SKIP}browserName === 'webkit', 'WebKit neumí schránku');`,
      `  test${SKIP} process.platform !== 'darwin', "jen na macOS");`,
      "  await page.goto('/');",
      '});',
      `test.describe${SKIP}({ browserName }) => browserName !== 'chromium', 'jen Chromium');`,
      "const onlyOne = [1].filter((x) => x === 1);",
    ),
  });
  commitAll(repo, 'Conditional skips');
  assertLintPasses(repo, 'push', 'verify push, conditional skips only');
});

test('ts_lint_ac2_marker_does_not_exempt_only_or_skip', (t) => {
  const repo = lintRepo(t);
  onFeature(repo);
  const body = lines(
    "import { test } from '@playwright/test';",
    `test${ONLY}'s důvodem', async () => {}); // fixed-wait: ladění`,
    '// fixed-wait: dočasně vypnuto',
    `test${SKIP}'vypnutý', async () => {});`,
  );
  writeFiles(repo, { [TRIP]: body });
  const where = short(commitAll(repo, 'Marked only and skip'));
  assertLintFails(repo, 'push', [finding(where, TRIP, 2, ONLY_SKIP), finding(where, TRIP, 4, ONLY_SKIP)],
    'verify push, .only and .skip with markers');
});

// ---------------------------------------------------------------------------
// AC-3: the commit gate checks the staged lines
// ---------------------------------------------------------------------------

test('ts_lint_ac3_commit_gate_fails_on_staged_fixed_wait_naming_staged_file_and_line', (t) => {
  const repo = lintRepo(t);
  const body = lines(
    "import { test } from '@playwright/test';",
    '',
    "test('připravený výlet', async ({ page }) => {",
    "  await page.goto('/');",
    `  await page.${WAIT_FOR_TIMEOUT}500);`,
    '});',
    `test${ONLY}'jen tento', async () => {});`,
  );
  writeFiles(repo, {
    [TRIP]: body,
    // A clean line added to the existing file, whose old wait (line 4) is not staged anew.
    [OLD]: EXISTING.replace('});\n', "  await expect(page.getByText('Ďábel')).toBeVisible();\n});\n"),
  });
  git(repo, ['add', TRIP, OLD]);
  // Neither an untracked file nor an unstaged change is a staged line.
  writeFiles(repo, {
    'app/webkit/nesledovaný.test.ts': lines(`await ${SLEEP}100);`),
    [OLD]: EXISTING.replace('});\n', `  await ${SLEEP}5);\n});\n`),
  });
  assertLintFails(
    repo, 'commit', [finding('staged', TRIP, 5, FIXED_WAIT), finding('staged', TRIP, 7, ONLY_SKIP)],
    'verify commit, staged wait and .only',
  );
});

test('ts_lint_ac3_commit_gate_passes_when_the_staged_wait_is_marked', (t) => {
  const repo = lintRepo(t);
  writeFiles(repo, {
    [TRIP]: lines(
      "import { test } from '@playwright/test';",
      "test('nic se nestane', async ({ page }) => {",
      '  // fixed-wait: ověřujeme, že se okno nezavře',
      `  await page.${WAIT_FOR_TIMEOUT}500);`,
      `  await ${SLEEP}100); // fixed-wait: žádný zápis na disk`,
      '});',
    ),
    'app/src/čekání.ts': lines(`export const x = () => ${SLEEP}1);`),
  });
  git(repo, ['add', '-A']);
  assertLintPasses(repo, 'commit', 'verify commit, staged waits all marked');
});

test('ts_lint_ac3_commit_gate_reads_the_marker_and_line_from_the_index', (t) => {
  const repo = lintRepo(t);
  const staged = lines(
    "import { test } from '@playwright/test';",
    "test('index', async ({ page }) => {",
    "  await page.goto('/');",
    `  await page.${WAIT_FOR_TIMEOUT}500);`,
    '});',
  );
  writeFiles(repo, { [TRIP]: staged });
  git(repo, ['add', TRIP]);
  // The marker exists only in the working tree, which also shifts the wait to line 5 there.
  writeFiles(repo, { [TRIP]: staged.replace("  await page.goto('/');\n", "  await page.goto('/');\n  // fixed-wait: neuloženo\n") });
  assertLintFails(repo, 'commit', [finding('staged', TRIP, 4, FIXED_WAIT)], 'verify commit, marker not staged');
});

test('ts_lint_ac3_commit_gate_other_behaviour_is_unchanged', (t) => {
  const marks = tmpDir(t, 'tegg-qa-lint-marks-');
  const ran = path.join(marks, 'ran');
  const docsRan = path.join(marks, 'docs-ran');
  const steps = [
    { id: 'lint-commit-step', run: markStep(ran), level: 'commit' },
    { id: 'lint-docs-step', dir: 'docs', run: markStep(docsRan), level: 'commit', changedOnly: true },
    { id: 'lint-push-step', run: markStep(path.join(marks, 'push-ran')), level: 'push' },
  ];
  const repo = lintRepo(t, { steps, files: { 'docs/poznámka.md': '# Poznámka\n' } });
  writeFiles(repo, {
    [TRIP]: lines("import { test } from '@playwright/test';", "test('čistý', async ({ page }) => { await page.goto('/'); });"),
  });
  git(repo, ['add', TRIP]);
  const r = verify(repo, ['commit']);
  const summary = lastSummary(repo, 'commit');
  const ids = (summary.checks as any[]).map((c) => c?.id);
  assert.equal(findCheck(summary, 'test-lint').result, 'pass', `test-lint result\n${describe(r)}`);
  assertExit(r, 0, 'verify commit, clean staged test');
  assert.equal(findCheck(summary, 'privacy').result, 'pass', 'privacy check still runs');
  assert.ok(ids.indexOf('privacy') < ids.indexOf('test-lint'), `privacy runs before test-lint (CONTRACT §3.1): ${ids}`);
  assert.equal(summary.gate, 'commit');
  assert.equal(summary.commit, headSha(repo), 'summary.commit is HEAD');
  assert.equal(summary.tree, git(repo, ['write-tree']).trim(), 'summary.tree is the staged tree');
  assert.equal(findStep(summary, 'lint-commit-step').result, 'pass');
  assert.equal(countLines(ran), 1, 'the commit step ran once');
  assert.equal(findStep(summary, 'lint-docs-step').result, 'skipped', 'changedOnly step without staged files under its dir');
  assert.equal(countLines(docsRan), 0, 'the changedOnly step did not run');
  assert.equal((summary.steps as any[]).some((s) => s?.id === 'lint-push-step'), false, 'a push step is not run by the commit gate');
  // A failing step still fails the gate while test-lint passes.
  const failRepo = lintRepo(t, { steps: [{ id: 'lint-failing-step', run: 'exit 3', level: 'commit' }] });
  writeFiles(failRepo, { [TRIP]: lines("test('čistý', () => {});") });
  git(failRepo, ['add', TRIP]);
  const f = verify(failRepo, ['commit']);
  assertExit(f, 1, 'verify commit, failing step');
  const fs2 = lastSummary(failRepo, 'commit');
  assert.equal(findCheck(fs2, 'test-lint').result, 'pass', 'test-lint passes next to a failing step');
  assert.equal(findStep(fs2, 'lint-failing-step').result, 'fail');
});

// ---------------------------------------------------------------------------
// AC-4: no `testLint`, no check
// ---------------------------------------------------------------------------

/** On `feature`, a commit with a wait and `.only(` in TRIP, then a staged wait in another linted file. */
function waitsInBothGates(repo: string): void {
  onFeature(repo);
  writeFiles(repo, { [TRIP]: lines(`await ${SLEEP}100);`, `test${ONLY}'jen tento', () => {});`) });
  commitAll(repo, 'Wait and only');
  writeFiles(repo, { 'app/webkit/další.test.ts': lines(`await page.${WAIT_FOR_TIMEOUT}100);`) });
  git(repo, ['add', '-A']);
}

function assertNoLintCheck(repo: string, what: string): void {
  for (const gate of ['push', 'commit'] as const) {
    const r = verify(repo, [gate]);
    assertExit(r, 0, `${what}, verify ${gate}`);
    const summary = lastSummary(repo, gate);
    assert.ok(Array.isArray(summary.checks), `${what}, verify ${gate}: summary.checks must be an array`);
    const ids = (summary.checks as any[]).map((c) => c?.id);
    assert.equal(ids.includes('test-lint'), false, `${what}, verify ${gate}: test-lint must not be listed: ${ids}`);
  }
}

test('ts_lint_ac4_omitted_test_lint_runs_no_check_in_either_gate', (t) => {
  // With testLint set, the same changes are caught by both gates.
  const withLint = lintRepo(t);
  waitsInBothGates(withLint);
  assert.equal(runGate(withLint, 'push').check.result, 'fail', 'verify push with testLint set');
  assert.equal(runGate(withLint, 'commit').check.result, 'fail', 'verify commit with testLint set');
  const without = lintRepo(t, { testLint: null });
  assert.equal(fs.readFileSync(path.join(without, 'qa.config.json'), 'utf8').includes('testLint'), false, 'test setup');
  waitsInBothGates(without);
  assertNoLintCheck(without, 'testLint omitted');
});

test('ts_lint_ac4_empty_test_lint_runs_no_check_in_either_gate', (t) => {
  const withLint = lintRepo(t);
  waitsInBothGates(withLint);
  assert.equal(runGate(withLint, 'push').check.result, 'fail', 'verify push with testLint set');
  assert.equal(runGate(withLint, 'commit').check.result, 'fail', 'verify commit with testLint set');
  const empty = lintRepo(t, { testLint: [] });
  waitsInBothGates(empty);
  assertNoLintCheck(empty, 'testLint empty');
});
