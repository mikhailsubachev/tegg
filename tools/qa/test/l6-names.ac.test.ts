// TS-L6N AC-1…AC-4: the `l6-names` check, names real-app tests look for (D-3498). Black box against
// tools/qa/CONTRACT.md §2 (`l6Names`), §3.2 (push order, item 7), §3.4 (check id), §5.3 (how added lines are found)
// and §5.4.
//
// Every scenario runs the real `verify push` in a temporary repository: `main` holds the app's texts (a catalog, a
// .tsx component, a Rust source, a fixture vault) and the feature branch adds lines to real-app test files under
// `app/e2e/` or `app/e2e-android/`. The synthetic test files are never run, only read by the check. Their names end
// in `.test.ts` (not `.ac.test.ts`), so the red-first check of the temp repo leaves them alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT, assertExit, commitAll, describe, findCheck, git, lastSummary, makeRepo, output, readJsonFile, verify,
  writeFiles, type Files, type RunResult,
} from './helpers.ts';

type Cleanup = { after: (fn: () => void) => void };

type L6Names = { files?: unknown; calls?: unknown; texts?: unknown; system?: unknown };

const L6: L6Names = {
  files: ['^app/e2e/.*\\.test\\.ts$', '^app/e2e-android/.*\\.test\\.ts$'],
  calls: { need: 'whole', needPart: 'part' },
  texts: ['app/ui/src/i18n/catalog.ts', 'app/ui/src/components', 'crates/core/src', 'tests/fixtures/vaults'],
  system: ['Bring All to Front'],
};

const TAIL = '; fix the name, or mark it with "// l6-name: <reason>" (test-strategy §8.4)';

const TRIP = 'app/e2e/výlet.test.ts';
const OLD = 'app/e2e/starý.test.ts';
const PHONE = 'app/e2e-android/telefon.test.ts';
const WEBKIT = 'app/webkit/stránka.test.ts';

function lines(...ls: string[]): string {
  return ls.join('\n') + '\n';
}

/** The app's texts on `main`, one source of each kind CONTRACT §5.4 names. */
const CATALOG = lines(
  'export const catalog = {',
  "  'inbox.title': 'Doručené',",
  "  'note.save': 'Uložit poznámku',",
  "  'folder.count': '{count} poznámek ve složce',",
  "  'tiny.template': '{a}ok{b}',",
  '  \'trash.empty\': "Vysypat koš",',
  "  'tab.graph': `Graf odkazů`,",
  '} as const;',
);
const PANEL = lines(
  'export function Panel() {',
  '  return <aside title="Přehled úkolů" />;',
  '}',
);
const RUST = lines(
  'pub const TRASH: &str = "Koš s poznámkami";',
  'pub const RAW: &str = r"Surový nápis";',
  'pub fn done(n: usize) -> String {',
  '    format!("{n} úkolů hotovo")',
  '}',
  'pub fn in_trash(n: usize) -> String {',
  '    format!("{} souborů v koši", n)',
  '}',
);
const VAULT_NOTE = lines('---', 'type: Page', '---', '# Plán cesty', '', 'Navštívit Špilberk a hrad.');
const DIARY = lines('# Deník', '', 'Čtvrtý řádek deníku.'.normalize('NFD'));

const TEXTS: Files = {
  'app/ui/src/i18n/catalog.ts': CATALOG,
  'app/ui/src/components/Panel.tsx': PANEL,
  'crates/core/src/names.rs': RUST,
  'tests/fixtures/vaults/demo/Pages/Výlet do Brna.md': VAULT_NOTE,
  'tests/fixtures/vaults/demo/Daily/Deník.md': DIARY,
};

/** A synthetic real-app test file: three header lines, then `body` (its first line is line 4). */
function e2e(...body: string[]): string {
  return lines("import { need, needPart, fmt } from './pomocník';", '', "it('kontrola', async () => {", ...body, '});');
}

function configText(l6Names: L6Names | undefined | unknown): string {
  const cfg: Record<string, unknown> = { steps: [] };
  if (l6Names !== undefined) cfg.l6Names = l6Names;
  return JSON.stringify(cfg, null, 2) + '\n';
}

type RepoOptions = { l6Names?: L6Names | null | unknown; files?: Files };

/** A temp repo on `main` with the app's texts, then checked out on branch `feature`. */
function l6Repo(t: Cleanup, opts: RepoOptions = {}): string {
  const l6Names = opts.l6Names === null ? undefined : (opts.l6Names ?? L6);
  const repo = makeRepo(t, { config: null, files: { 'qa.config.json': configText(l6Names), ...TEXTS, ...(opts.files ?? {}) } });
  git(repo, ['config', 'core.quotePath', 'true']);
  git(repo, ['checkout', '-q', '-b', 'feature']);
  return repo;
}

/** 1-based number of the single line of `text` that contains `fragment` (test setup). */
function lineNo(text: string, fragment: string): number {
  const hits = text.split('\n').map((l, i) => (l.includes(fragment) ? i + 1 : 0)).filter((n) => n > 0);
  assert.equal(hits.length, 1, `test setup: exactly one line must contain ${JSON.stringify(fragment)}:\n${text}`);
  return hits[0];
}

function short(sha: string): string {
  return sha.slice(0, 10);
}

/** A finding in normalised form: `<short sha> <file>:<line>: <trimmed name>`. */
function finding(sha: string, file: string, line: number, name: string): string {
  return `${short(sha)} ${file}:${line}: ${name.trim()}`;
}

/** The exact message CONTRACT §5.4 quotes. */
function message(sha: string, file: string, line: number, name: string): string {
  return `${short(sha)} ${file}:${line}: "${name}" is not a text the app shows${TAIL}`;
}

const FINDING_RE = /^(\S+) (\S+):(\d+): "(.*)" is not a text the app shows/;

function findingsOf(check: any): string[] {
  assert.ok(Array.isArray(check?.messages), `check l6-names: messages must be an array: ${JSON.stringify(check)}`);
  return (check.messages as unknown[])
    .map((m) => FINDING_RE.exec(String(m)))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => `${m[1]} ${m[2]}:${m[3]}: ${m[4].trim()}`)
    .sort();
}

function runPush(repo: string): { r: RunResult; check: any; summary: any } {
  const r = verify(repo, ['push']);
  const summary = lastSummary(repo, 'push');
  const check = findCheck(summary, 'l6-names');
  return { r, check, summary };
}

/** The push gate fails, its `l6-names` check fails with exactly `expected` findings, and the output names them. */
function assertNamesFail(repo: string, expected: string[], what: string): any {
  const { r, check, summary } = runPush(repo);
  assert.equal(check.result, 'fail', `${what}: l6-names result\n${describe(r)}`);
  assert.deepEqual(findingsOf(check), [...expected].sort(), `${what}: l6-names findings\n${describe(r)}`);
  assertExit(r, 1, what);
  assert.equal(summary.result, 'fail', `${what}: summary result`);
  for (const m of check.messages as string[]) {
    assert.ok(output(r).includes(m), `${what}: the output must show "${m}"\n${describe(r)}`);
  }
  return check;
}

/** The push gate passes and its `l6-names` check is listed as passed, with no findings. */
function assertNamesPass(repo: string, what: string): void {
  const { r, check, summary } = runPush(repo);
  assert.equal(check.result, 'pass', `${what}: l6-names result\n${describe(r)}`);
  assert.deepEqual(findingsOf(check), [], `${what}: l6-names findings\n${describe(r)}`);
  assertExit(r, 0, what);
  assert.equal(summary.result, 'pass', `${what}: summary result`);
}

function add(repo: string, files: Files, message: string): string {
  writeFiles(repo, files);
  return commitAll(repo, message);
}

// ---------------------------------------------------------------------------
// AC-1: names in added lines, each locator form
// ---------------------------------------------------------------------------

test('ts_l6n_ac1_every_locator_form_reports_its_unknown_name', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  await need(d, 'Neznámé tlačítko');",
    "  await needPart(d, 'Smyšlená část');",
    "  await d.$('-ios predicate string:title == \"Vymyšlený titul\"');",
    "  await d.$('-ios predicate string:label BEGINSWITH \"Nikde nebylo\"');",
    '  await d.$("-ios predicate string:value CONTAINS[c] \\"Cizí hodnota\\"");',
    "  await d.$('-ios predicate string:label ENDSWITH \"konec světa\"');",
    "  await d.$('-ios predicate string:label LIKE \"Nesmysl*ný\"');",
    "  await d.$('//XCUIElementTypeButton[@label=\"Žádné tlačítko\"]');",
    "  await d.$(\"//XCUIElementTypeWindow[@title='Okno nikoho']\");",
    "  await page.locator('[aria-label=\"Prázdný štítek\"]').click();",
    "  await page.locator('[aria-label^=\"Začátek ničeho\"]').click();",
    "  await page.locator('[aria-label*=\"Uprostřed ničeho\"]').click();",
    "  await page.locator('[aria-label$=\"Konec ničeho\"]').click();",
    '  await need(d, `Celkem ${n} smyšlených řádků`);',
    "  await need(d, fmt('Vnořený řetězec'), 'Druhý argument');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add a real-app test with unknown names');
  const at = (fragment: string, name: string) => finding(sha, TRIP, lineNo(body, fragment), name);
  assertNamesFail(repo, [
    at("'Neznámé tlačítko'", 'Neznámé tlačítko'),
    at("'Smyšlená část'", 'Smyšlená část'),
    at('Vymyšlený titul', 'Vymyšlený titul'),
    at('Nikde nebylo', 'Nikde nebylo'),
    at('Cizí hodnota', 'Cizí hodnota'),
    at('konec světa', 'konec světa'),
    // LIKE: the text up to its first `*` or `?`.
    at('Nesmysl*ný', 'Nesmysl'),
    at('Žádné tlačítko', 'Žádné tlačítko'),
    at('Okno nikoho', 'Okno nikoho'),
    at('Prázdný štítek', 'Prázdný štítek'),
    at('Začátek ničeho', 'Začátek ničeho'),
    at('Uprostřed ničeho', 'Uprostřed ničeho'),
    at('Konec ničeho', 'Konec ničeho'),
    // A template literal with ${…}: each literal part is checked on its own.
    at('Celkem ${n}', 'Celkem'),
    at('Celkem ${n}', 'smyšlených řádků'),
    // A literal inside a nested call is not an argument of `need`.
    at("'Druhý argument'", 'Druhý argument'),
  ], 'verify push, one unknown name per locator form');
});

test('ts_l6n_ac1_known_names_in_every_locator_form_pass', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  await need(d, 'Doručené');",
    "  await needPart(d, 'oručen');",
    "  await d.$('-ios predicate string:title == \"Uložit poznámku\"');",
    "  await d.$('-ios predicate string:label BEGINSWITH \"Uložit\"');",
    '  await d.$("-ios predicate string:value CONTAINS[c] \\"poznámek ve složce\\"");',
    "  await d.$('-ios predicate string:label ENDSWITH \"koš\"');",
    "  await d.$('-ios predicate string:label LIKE \"Graf*\"');",
    "  await d.$('//XCUIElementTypeGroup[@label=\"Přehled úkolů\"]');",
    "  await d.$(\"//XCUIElementTypeWindow[@title='Koš s poznámkami']\");",
    "  await page.locator('[aria-label=\"Surový nápis\"]').click();",
    "  await page.locator('[aria-label^=\"Výlet do\"]').click();",
    "  await page.locator('[aria-label*=\"Špilberk\"]').click();",
    "  await page.locator('[aria-label$=\"to Front\"]').click();",
    '  await need(d, `${n} poznámek ve složce`);',
  );
  add(repo, { [TRIP]: body }, 'Add a real-app test with known names');
  assertNamesPass(repo, 'verify push, known names in every locator form');
});

test('ts_l6n_ac1_message_names_short_sha_file_line_and_name', (t) => {
  const repo = l6Repo(t);
  const first = e2e("  await need(d, 'První neznámý nápis');");
  const c1 = add(repo, { [TRIP]: first }, 'Add the first unknown name');
  const second = e2e(
    "  await need(d, 'První neznámý nápis');",
    "  await need(d, 'Druhý neznámý nápis', 'Třetí \\'neznámý\\' nápis');",
  );
  const c2 = add(repo, { [TRIP]: second }, 'Add the second and third unknown names');
  const check = assertNamesFail(repo, [
    finding(c1, TRIP, 4, 'První neznámý nápis'),
    finding(c2, TRIP, 5, 'Druhý neznámý nápis'),
    finding(c2, TRIP, 5, "Třetí 'neznámý' nápis"),
  ], 'verify push, two commits');
  // The exact messages of CONTRACT §5.4, the name as written with its escapes undone, in commit, line and in-line order.
  assert.deepEqual(
    (check.messages as string[]).filter((m) => FINDING_RE.test(m)),
    [
      message(c1, TRIP, 4, 'První neznámý nápis'),
      message(c2, TRIP, 5, 'Druhý neznámý nápis'),
      message(c2, TRIP, 5, "Třetí 'neznámý' nápis"),
    ],
    `the messages must read as CONTRACT §5.4 quotes them, in order: ${JSON.stringify(check.messages)}`,
  );
});

test('ts_l6n_ac1_message_order_follows_the_names_in_the_line', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  const x = (await d.$('-ios predicate string:title == \"Neznámý A\"')), y = await need(d, 'Neznámý B');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add two unknown names on one line');
  const check = assertNamesFail(repo, [finding(sha, TRIP, 4, 'Neznámý A'), finding(sha, TRIP, 4, 'Neznámý B')],
    'verify push, a predicate before a call on one line');
  assert.deepEqual(
    (check.messages as string[]).filter((m) => FINDING_RE.test(m)),
    [message(sha, TRIP, 4, 'Neznámý A'), message(sha, TRIP, 4, 'Neznámý B')],
    `the names come in the order they stand in the line: ${JSON.stringify(check.messages)}`,
  );
});

const WRONG = "  await need(d, 'Špatný nápis');";
const OTHER_LINE = "  await need(d, 'Doručené');";

/** Commit 1 adds an unknown name and a known one; returns the repo and commit 1's sha. */
function wrongNameFirst(t: Cleanup): { repo: string; c1: string } {
  const repo = l6Repo(t);
  const c1 = add(repo, { [TRIP]: e2e(WRONG, OTHER_LINE) }, 'Add a wrong name');
  return { repo, c1 };
}

test('ts_l6n_ac1_a_later_commit_that_fixes_removes_or_marks_the_line_clears_the_finding', (t) => {
  {
    const { repo } = wrongNameFirst(t);
    add(repo, { [TRIP]: e2e("  await need(d, 'Vysypat koš');", OTHER_LINE) }, 'Fix the name');
    assertNamesPass(repo, 'verify push, commit 2 fixes the name');
  }
  {
    const { repo } = wrongNameFirst(t);
    add(repo, { [TRIP]: e2e(OTHER_LINE) }, 'Remove the line');
    assertNamesPass(repo, 'verify push, commit 2 removes the line');
  }
  {
    const { repo } = wrongNameFirst(t);
    add(repo, { [TRIP]: e2e('  // l6-name: native panel', WRONG, OTHER_LINE) }, 'Mark the line');
    assertNamesPass(repo, 'verify push, commit 2 marks the line');
  }
  {
    // Control: commit 2 changes another line only, so commit 1's finding stays.
    const { repo, c1 } = wrongNameFirst(t);
    add(repo, { [TRIP]: e2e(WRONG, "  await need(d, 'Graf odkazů');") }, 'Change another line');
    assertNamesFail(repo, [finding(c1, TRIP, 4, 'Špatný nápis')], 'verify push, commit 2 changes an unrelated line');
  }
});

test('ts_l6n_ac1_only_added_lines_of_matching_files_count_and_comments_are_skipped', (t) => {
  const existing = e2e("  await need(d, 'Stará neznámá věc');", "  await need(d, 'Doručené');");
  const repo = l6Repo(t, { files: { [OLD]: existing } });
  const changed = e2e(
    "  await need(d, 'Stará neznámá věc');",
    "  await need(d, 'Nově přidaná neznámá');",
    "  // await need(d, 'Zakomentovaný nápis');",
    "  /* await need(d, 'Blokový komentář'); */",
    "  await need(d, 'Doručené');",
  );
  const phone = e2e("  await need(d, 'Neznámé na telefonu');");
  const webkit = e2e("  await need(d, 'Mimo skutečnou aplikaci');");
  const sha = add(repo, { [OLD]: changed, [PHONE]: phone, [WEBKIT]: webkit }, 'Add names to the real-app tests');
  assertNamesFail(repo, [
    finding(sha, OLD, lineNo(changed, 'Nově přidaná'), 'Nově přidaná neznámá'),
    finding(sha, PHONE, 4, 'Neznámé na telefonu'),
  ], 'verify push, an existing unknown name, comments, a file outside l6Names.files');
});

test('ts_l6n_ac1_merge_commit_adding_a_name_is_not_checked', (t) => {
  const base = e2e("  await need(d, 'Doručené');", "  await need(d, 'Vysypat koš');", "  await need(d, 'Graf odkazů');");
  const repo = l6Repo(t, { files: { [TRIP]: base } });
  add(repo, { [TRIP]: base.replace("'Doručené'", "'Uložit poznámku'") }, 'Change the first name');
  git(repo, ['checkout', '-q', '-b', 'other', 'main']);
  add(repo, { [TRIP]: base.replace("'Graf odkazů'", "'Koš s poznámkami'") }, 'Change the last name');
  git(repo, ['checkout', '-q', 'feature']);
  git(repo, ['merge', '-q', '--no-ff', '--no-commit', 'other']);
  const merged = fs.readFileSync(path.join(repo, TRIP), 'utf8');
  assert.ok(merged.includes("'Uložit poznámku'") && merged.includes("'Koš s poznámkami'"), 'test setup: the merge took both sides');
  // The merge itself adds an unknown name that neither parent has.
  writeFiles(repo, { [TRIP]: merged.replace("  await need(d, 'Vysypat koš');\n", "  await need(d, 'Vysypat koš');\n  await need(d, 'Jen ve sloučení');\n") });
  commitAll(repo, 'Merge other into feature');
  const parents = git(repo, ['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(' ');
  assert.equal(parents.length, 3, 'test setup: HEAD must be a merge commit with two parents');
  assertNamesPass(repo, 'verify push, a name added only by a merge commit');
});

// ---------------------------------------------------------------------------
// AC-2: known texts and comparing
// ---------------------------------------------------------------------------

const EVERY_SOURCE = e2e(
  "  const očekávané = 'Vlastní nápis z testu se zobrazí';",
  "  await need(d, 'Doručené');",
  "  await need(d, 'Vysypat koš');",
  "  await need(d, 'Graf odkazů');",
  "  await need(d, '12 poznámek ve složce');",
  "  await need(d, 'Přehled úkolů');",
  "  await need(d, 'Koš s poznámkami');",
  "  await need(d, 'Surový nápis');",
  "  await need(d, '5 úkolů hotovo');",
  "  await need(d, 'Výlet do Brna');",
  "  await need(d, 'Navštívit Špilberk');",
  "  await need(d, 'Bring All to Front');",
  "  await need(d, '3 souborů v koši');",
  "  await need(d, 'Vlastní nápis z testu');",
  "  await need(d, 'Tohle aplikace neukazuje');",
);

test('ts_l6n_ac2_each_source_kind_makes_a_name_known', (t) => {
  const repo = l6Repo(t);
  const sha = add(repo, { [TRIP]: EVERY_SOURCE }, 'Add names from every kind of source');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(EVERY_SOURCE, 'Tohle aplikace'), 'Tohle aplikace neukazuje')],
    'verify push, names from every source kind and one unknown name');
});

test('ts_l6n_ac2_without_the_sources_the_same_names_are_unknown', (t) => {
  // The contrast to the test above: with only an empty catalog and no system names, only the same-file literal is known.
  const repo = l6Repo(t, {
    l6Names: { ...L6, texts: ['app/ui/src/i18n/prázdný.ts'], system: [] },
    files: { 'app/ui/src/i18n/prázdný.ts': 'export const catalog = {};\n' },
  });
  const sha = add(repo, { [TRIP]: EVERY_SOURCE }, 'Add names from every kind of source');
  const at = (name: string) => finding(sha, TRIP, lineNo(EVERY_SOURCE, `'${name}'`), name);
  assertNamesFail(repo, [
    'Doručené', 'Vysypat koš', 'Graf odkazů', '12 poznámek ve složce', 'Přehled úkolů', 'Koš s poznámkami',
    'Surový nápis', '5 úkolů hotovo', 'Výlet do Brna', 'Navštívit Špilberk', 'Bring All to Front',
    '3 souborů v koši', 'Tohle aplikace neukazuje',
  ].map(at), 'verify push, the same names without their sources');
});

test('ts_l6n_ac2_names_compare_case_insensitively_after_nfc_without_pseudo_brackets', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    `  await need(d, '${'Doručené'.normalize('NFD')}');`,
    "  await need(d, 'DORUČENÉ');",
    "  await need(d, '⟦Doručené⟧');",
    "  await need(d, '  Uložit   poznámku ');",
    "  await needPart(d, 'ULOŽIT POZN');",
    "  await need(d, 'Čtvrtý řádek');",
    "  await need(d, 'Doručeno');",
  );
  assert.notEqual(body.normalize('NFC'), body, 'test setup: one name is decomposed');
  const sha = add(repo, { [TRIP]: body }, 'Add names in other cases and forms');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, "'Doručeno'"), 'Doručeno')],
    'verify push, names in another case, decomposed, in pseudo-locale brackets');
});

test('ts_l6n_ac2_a_locators_own_literal_does_not_make_it_known', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  const nápověda = 'Text jen v testu, nikde jinde';",
    "  await need(d, 'Text jen v testu');",
    "  await need(d, 'Sám sobě nestačí');",
    "  await page.locator('[aria-label=\"Ani selektor nestačí\"]').click();",
    "  await needPart(d, 'Ani selektor');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add names known only from the test file');
  assertNamesFail(repo, [
    finding(sha, TRIP, lineNo(body, "'Sám sobě"), 'Sám sobě nestačí'),
    finding(sha, TRIP, lineNo(body, 'Ani selektor nestačí'), 'Ani selektor nestačí'),
    finding(sha, TRIP, lineNo(body, "'Ani selektor'"), 'Ani selektor'),
  ], 'verify push, a same-file literal with no locator, and literals that hold one');
});

test('ts_l6n_ac2_known_texts_come_from_the_checked_commit_tree', (t) => {
  const repo = l6Repo(t);
  const body = e2e("  await need(d, 'Nový nápis z katalogu');", "  await need(d, 'Stále neznámý nápis');");
  const c1 = add(repo, { [TRIP]: body }, 'Add a test for a text not yet in the catalog');
  add(repo, {
    'app/ui/src/i18n/catalog.ts': CATALOG.replace("} as const;", "  'note.new': 'Nový nápis z katalogu',\n} as const;"),
  }, 'Add the text to the catalog');
  assertNamesFail(repo, [finding(c1, TRIP, 5, 'Stále neznámý nápis')],
    'verify push, a text the catalog gains in a later commit of the range');
});

// ---------------------------------------------------------------------------
// AC-3: whole names, parts, what isn't checked
// ---------------------------------------------------------------------------

test('ts_l6n_ac3_whole_names_must_equal_or_match_a_template_parts_may_occur', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  await need(d, 'Uložit');",
    "  await needPart(d, 'Uložit');",
    "  await need(d, '42 poznámek ve složce');",
    "  await need(d, 'Rozhodně okno');",
    "  await need(d, 'Plán cesty');",
    "  await needPart(d, 'do Brna');",
    "  await needPart(d, 'ek ve slo');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add whole names and parts');
  assertNamesFail(repo, [
    // A whole name that is only a piece of a source literal is not known.
    finding(sha, TRIP, lineNo(body, "need(d, 'Uložit')"), 'Uložit'),
    // `{a}ok{b}` has fewer than 3 characters outside its placeholders: it doesn't make any name known.
    finding(sha, TRIP, lineNo(body, 'Rozhodně okno'), 'Rozhodně okno'),
  ], 'verify push, whole names against literals and templates, parts against any text');
});

test('ts_l6n_ac3_short_parts_and_names_from_variables_are_not_checked', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  await needPart(d, 'Xq');",
    "  await need(d, 'Qz');",
    "  await d.$('-ios predicate string:label BEGINSWITH \"Zx\"');",
    "  await page.locator('[aria-label^=\" Wy \"]').click();",
    '  await need(d, název);',
    '  await need(d, `${a}${b}`);',
    '  await need(d, `${a} zz`);',
    "  await need(d, 'Žádný takový nápis');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add short names and names built from variables');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, 'Žádný takový'), 'Žádný takový nápis')],
    'verify push, short parts and names from variables');
});

test('ts_l6n_ac3_l6_name_marker_on_the_line_or_the_line_above_exempts_it', (t) => {
  const repo = l6Repo(t);
  const body = e2e(
    "  await need(d, 'Výjimka na řádku'); // l6-name: systémový dialog macOS",
    '  // l6-name: text z jiné aplikace',
    "  await need(d, 'Výjimka pod komentářem');",
    '  // l6-name:',
    "  await need(d, 'Bez důvodu');",
    '  // l6-name: příliš vysoko',
    '  const x = 1;',
    "  await need(d, 'Dva řádky pod komentářem');",
    "  await need(d, 'Nad komentářem');",
    '  // l6-name: komentář až pod řádkem',
  );
  const sha = add(repo, { [TRIP]: body }, 'Add names with and without markers');
  assertNamesFail(repo, [
    finding(sha, TRIP, lineNo(body, "'Bez důvodu'"), 'Bez důvodu'),
    finding(sha, TRIP, lineNo(body, 'Dva řádky'), 'Dva řádky pod komentářem'),
    finding(sha, TRIP, lineNo(body, "'Nad komentářem'"), 'Nad komentářem'),
  ], 'verify push, l6-name markers');
});

test('ts_l6n_ac3_a_template_filled_with_known_texts_or_numbers_makes_a_whole_name_known', (t) => {
  const repo = l6Repo(t, {
    files: {
      'app/ui/src/components/titles.ts': lines(
        'export const titles = {',
        "  heading: '{type}: {title}',",
        "  kind: 'Quick Note',",
        "  reading: '{name}, {count} {plural}',",
        "  plural: 'Knihy',",
        '};',
      ),
      'tests/fixtures/vaults/demo/Quick Notes/Nákup.md': lines('---', 'type: Quick Note', '---', 'Koupit mléko'),
      'tests/fixtures/vaults/demo/Pages/Čtení.md': lines('# Čtení', '', 'Seznam knih.'),
    },
  });
  const body = e2e(
    "  await need(d, 'Quick Note: Koupit mléko');",
    "  await need(d, 'Čtení, 3 Knihy');",
    "  await need(d, 'Quick Note: Neznámá věc');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add names that fill templates');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, 'Neznámá věc'), 'Quick Note: Neznámá věc')],
    'verify push, templates filled with known texts, numbers, and an unknown text');
});

test('ts_l6n_ac3_filling_needs_a_non_blank_character_outside_the_placeholders', (t) => {
  const repo = l6Repo(t, {
    files: {
      'crates/core/src/spoj.rs': lines(
        'pub fn pair(n: &str, name: &str) -> String {',
        '    format!("{n} {name}")',
        '}',
        'pub fn glue(a: &str, b: &str) -> String {',
        '    format!("{a}{b}")',
        '}',
      ),
      'tests/fixtures/vaults/demo/Pages/Abeceda.md': lines('# Abeceda', '', 'Alfa je první.', '', 'Beta je druhá.'),
    },
  });
  const body = e2e(
    "  await need(d, 'Alfa');",
    "  await need(d, 'Alfa Beta');",
    "  await need(d, 'AlfaBeta');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add names whose pieces are known');
  assertNamesFail(repo, [
    finding(sha, TRIP, lineNo(body, "'Alfa Beta'"), 'Alfa Beta'),
    finding(sha, TRIP, lineNo(body, "'AlfaBeta'"), 'AlfaBeta'),
  ], 'verify push, templates with only white space or nothing outside their placeholders');
});

test('ts_l6n_ac3_a_part_holding_a_template_match_is_known', (t) => {
  const repo = l6Repo(t, {
    files: { 'app/ui/src/components/more.ts': "export const more = 'Show {count} more';\n" },
  });
  const body = e2e(
    "  await needPart(d, 'Show 2 more');",
    "  await needPart(d, 'Hide 2 more');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add parts against a template');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, 'Hide 2 more'), 'Hide 2 more')],
    'verify push, a part that holds a match of a template and one that does not');
});

// D-3499: a placeholder of a template with a non-blank character outside its placeholders may itself be filled by a
// template (any, even one with nothing outside its placeholders) whose fillers are known texts or numbers; one level only.

const READING_FIXTURE: Files = { 'tests/fixtures/vaults/demo/Pages/Čtení.md': lines('# Čtení', '', 'Seznam knih.') };

function readingTexts(withInner: boolean): Files {
  return {
    'app/ui/src/components/reading.ts': lines(
      'export const reading = {',
      "  outer: '{name}, {count}',",
      ...(withInner ? ["  inner: '{count} {plural}',"] : []),
      "  plural: 'Knihy',",
      '};',
    ),
  };
}

test('ts_l6n_ac3_a_template_placeholder_filled_by_another_template_one_level_deep_is_known', (t) => {
  // `{name}, {count}` has only `,` outside its placeholders (not loose); `{count}` takes `3 Knihy`, which is no known
  // text but fills `{count} {plural}` with a number and the literal `Knihy`. `3 Neznámé` fills it with an unknown text.
  const body = e2e("  await need(d, 'Čtení, 3 Knihy');", "  await need(d, 'Čtení, 3 Neznámé');");
  const repo = l6Repo(t, { files: { ...readingTexts(true), ...READING_FIXTURE } });
  const sha = add(repo, { [TRIP]: body }, 'Add names that fill a template through another one');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, 'Neznámé'), 'Čtení, 3 Neznámé')],
    'verify push, a placeholder filled by an inner template');
  // Control: without the inner template neither name is known.
  const control = l6Repo(t, { files: { ...readingTexts(false), ...READING_FIXTURE } });
  const c = add(control, { [TRIP]: body }, 'Add names that fill a template through another one');
  assertNamesFail(control, [
    finding(c, TRIP, lineNo(body, 'Knihy'), 'Čtení, 3 Knihy'),
    finding(c, TRIP, lineNo(body, 'Neznámé'), 'Čtení, 3 Neznámé'),
  ], 'verify push, the same names without the inner template');
});

function budgetTexts(withInner: boolean): Files {
  return {
    'app/ui/src/components/budget.ts': lines(
      'export const budget = {',
      "  heading: '{a}: {b}',",
      ...(withInner ? ["  rename: 'Rename #{from} to #{to}',"] : []),
      '};',
    ),
    'tests/fixtures/vaults/demo/Pages/Rozpočet.md': lines('# Rozpočet', '', 'Účty', '', 'Výdaje'),
  };
}

test('ts_l6n_ac3_an_inner_template_with_literal_text_fills_a_placeholder_of_a_tight_outer_one', (t) => {
  // The name doesn't match `Rename #{from} to #{to}` as a whole (it starts with `Rozpočet: `), and `{b}` of `{a}: {b}`
  // takes `Rename #Účty to #Výdaje`, which occurs in no text: only the inner template makes it known.
  const body = e2e("  await need(d, 'Rozpočet: Rename #Účty to #Výdaje');", "  await need(d, 'Rozpočet: Rename #Účty to #Příjmy');");
  const repo = l6Repo(t, { files: budgetTexts(true) });
  const sha = add(repo, { [TRIP]: body }, 'Add names that fill a template through a rename text');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, 'Příjmy'), 'Rozpočet: Rename #Účty to #Příjmy')],
    'verify push, an inner template with literal text');
  const control = l6Repo(t, { files: budgetTexts(false) });
  const c = add(control, { [TRIP]: body }, 'Add names that fill a template through a rename text');
  assertNamesFail(control, [
    finding(c, TRIP, lineNo(body, 'Výdaje'), 'Rozpočet: Rename #Účty to #Výdaje'),
    finding(c, TRIP, lineNo(body, 'Příjmy'), 'Rozpočet: Rename #Účty to #Příjmy'),
  ], 'verify push, the same names without the inner template');
});

test('ts_l6n_ac3_filling_goes_only_one_level_deep', (t) => {
  // Three tight templates: `[{a}]`, `{c}, {d}` and `{e}-{f}`, each with fewer than 3 non-blank characters outside.
  // `[Alfa, Gama]` needs one level (`{a}` takes `Alfa, Gama`, which fills `{c}, {d}`); `Gama-Delta` none.
  // `[Alfa, Gama-Delta]` needs two: `{a}` takes `Alfa, Gama-Delta`, whose `{d}` takes `Gama-Delta`, itself filled
  // by `{e}-{f}`; no other template order fills it (`{c}, {d}` and `{e}-{f}` leave `[Alfa` or `Delta]` to fill).
  const repo = l6Repo(t, {
    files: {
      'app/ui/src/components/levels.ts': lines(
        'export const levels = {',
        "  outer: '[{a}]',",
        "  middle: '{c}, {d}',",
        "  inner: '{e}-{f}',",
        '};',
      ),
      'tests/fixtures/vaults/demo/Pages/Řecká písmena.md': lines('# Řecká písmena', '', 'Alfa', '', 'Gama', '', 'Delta'),
    },
  });
  const body = e2e(
    "  await need(d, 'Gama-Delta');",
    "  await need(d, '[Alfa, Gama]');",
    "  await need(d, '[Alfa, Gama-Delta]');",
  );
  const sha = add(repo, { [TRIP]: body }, 'Add names one and two levels deep');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, '[Alfa, Gama-Delta]'), '[Alfa, Gama-Delta]')],
    'verify push, a name that needs two levels of templates');
});

test('ts_l6n_ac3_the_outer_template_of_a_nested_fill_needs_a_non_blank_character', (t) => {
  // `{x} {y}` has only white space outside its placeholders: it is no outer template, even with `{count} {plural}`.
  const repo = l6Repo(t, {
    files: {
      'app/ui/src/components/blank.ts': lines(
        'export const blank = {',
        "  pair: '{x} {y}',",
        "  inner: '{count} {plural}',",
        "  plural: 'Knihy',",
        '};',
      ),
      ...READING_FIXTURE,
    },
  });
  const body = e2e("  await need(d, 'Čtení');", "  await need(d, 'Čtení 3 Knihy');");
  const sha = add(repo, { [TRIP]: body }, 'Add a name of white-space templates');
  assertNamesFail(repo, [finding(sha, TRIP, lineNo(body, 'Čtení 3 Knihy'), 'Čtení 3 Knihy')],
    'verify push, an outer template with only white space outside its placeholders');
});

// ---------------------------------------------------------------------------
// AC-4: configuration
// ---------------------------------------------------------------------------

test('ts_l6n_ac4_omitted_l6_names_runs_no_check', (t) => {
  const body = e2e("  await need(d, 'Neznámý nápis bez kontroly');");
  // With l6Names set, the name is reported.
  const withCheck = l6Repo(t);
  const sha = add(withCheck, { [TRIP]: body }, 'Add an unknown name');
  assertNamesFail(withCheck, [finding(sha, TRIP, 4, 'Neznámý nápis bez kontroly')], 'verify push with l6Names set');
  const without = l6Repo(t, { l6Names: null });
  add(without, { [TRIP]: body }, 'Add an unknown name');
  const r = verify(without, ['push']);
  assertExit(r, 0, 'verify push without l6Names');
  const ids = (lastSummary(without, 'push').checks as any[]).map((c) => c?.id);
  assert.equal(ids.includes('l6-names'), false, `l6-names must not be listed without l6Names: ${ids}`);
});

test('ts_l6n_ac4_invalid_l6_names_exits_2', (t) => {
  const bad: Array<[string, unknown]> = [
    ['not an object', 'app/e2e'],
    ['files missing', { calls: {}, texts: ['app'] }],
    ['files empty', { files: [], calls: {}, texts: ['app'] }],
    ['files not an array', { files: '^app/e2e/', calls: {}, texts: ['app'] }],
    ['texts missing', { files: ['^app/e2e/'], calls: {} }],
    ['texts empty', { files: ['^app/e2e/'], calls: {}, texts: [] }],
    ['texts not an array', { files: ['^app/e2e/'], calls: {}, texts: 'app' }],
    ['calls an array', { files: ['^app/e2e/'], calls: ['need'], texts: ['app'] }],
    ['calls with another kind', { files: ['^app/e2e/'], calls: { need: 'obojí' }, texts: ['app'] }],
    ['system not an array', { files: ['^app/e2e/'], calls: {}, texts: ['app'], system: 'Hide Others' }],
    ['system with a non-string', { files: ['^app/e2e/'], calls: {}, texts: ['app'], system: ['Hide Others', 3] }],
    ['calls missing', { files: ['^app/e2e/'], texts: ['app'] }],
    ['null', null],
  ];
  for (const [what, l6Names] of bad) {
    const repo = makeRepo(t, { config: null, files: { 'qa.config.json': configText(l6Names) } });
    assertExit(verify(repo, ['push']), 2, `verify push, l6Names ${what}`);
  }
  // A minimal valid l6Names: system defaults to [], calls may be empty, a texts path missing from the tree is ignored.
  const ok = makeRepo(t, { config: null, files: { 'qa.config.json': configText({ files: ['^app/e2e/'], calls: {}, texts: ['README.md', 'chybí/složka'] }) } });
  const r = verify(ok, ['push']);
  assertExit(r, 0, 'verify push, a minimal valid l6Names');
  assert.equal(findCheck(lastSummary(ok, 'push'), 'l6-names').result, 'pass', `the check runs and passes\n${describe(r)}`);
});

test('ts_l6n_ac4_invalid_call_names_and_texts_paths_exit_2', (t) => {
  const bad: Array<[string, unknown]> = [
    ['an empty call name', { files: ['^app/e2e/'], calls: { '': 'whole' }, texts: ['README.md'] }],
    ['a call name with a space', { files: ['^app/e2e/'], calls: { 'a b': 'part' }, texts: ['README.md'] }],
    ['a texts path with ..', { files: ['^app/e2e/'], calls: {}, texts: ['../x'] }],
    ['an absolute texts path', { files: ['^app/e2e/'], calls: {}, texts: ['/abs'] }],
  ];
  for (const [what, l6Names] of bad) {
    const repo = makeRepo(t, { config: null, files: { 'qa.config.json': configText(l6Names) } });
    assertExit(verify(repo, ['push']), 2, `verify push, l6Names with ${what}`);
  }
});

test('ts_l6n_ac4_repository_config_lists_real_app_tests_catalog_rust_and_fixture_vaults', () => {
  const cfg = readJsonFile(path.join(REPO_ROOT, 'qa.config.json'), "the repository's qa.config.json");
  const l6 = cfg.l6Names;
  assert.ok(l6 && typeof l6 === 'object', `the repository's config has l6Names: ${JSON.stringify(l6)}`);
  assert.ok(Array.isArray(l6.files) && l6.files.length > 0, `l6Names.files: ${JSON.stringify(l6.files)}`);
  const matches = (p: string) => (l6.files as string[]).some((re) => new RegExp(re).test(p));
  assert.equal(matches('app/e2e/x.ac.test.ts'), true, `l6Names.files must match app/e2e/ test files: ${JSON.stringify(l6.files)}`);
  assert.equal(matches('app/e2e-android/x.ac.test.ts'), true, `l6Names.files must match app/e2e-android/ test files: ${JSON.stringify(l6.files)}`);
  assert.ok(Array.isArray(l6.texts), `l6Names.texts: ${JSON.stringify(l6.texts)}`);
  const covers = (target: string) => (l6.texts as string[]).some((p) => {
    const q = p.replace(/\/$/, '');
    return target === q || target.startsWith(q + '/');
  });
  assert.ok(covers('app/ui/src/i18n/catalog.ts'), `l6Names.texts covers the UI catalog: ${JSON.stringify(l6.texts)}`);
  assert.ok(covers('tests/fixtures/vaults/x/y.md'), `l6Names.texts covers the fixture vaults: ${JSON.stringify(l6.texts)}`);
  assert.ok(!covers('app/e2e/x.ac.test.ts') && !covers('app/e2e-android/x.ac.test.ts'),
    `l6Names.texts must not cover the real-app tests themselves: ${JSON.stringify(l6.texts)}`);
  assert.ok((l6.texts as string[]).some((p) => p === 'crates' || p.startsWith('crates/') || p.startsWith('app/src-tauri')),
    `l6Names.texts includes the Rust sources: ${JSON.stringify(l6.texts)}`);
  assert.ok(l6.calls && typeof l6.calls === 'object' && !Array.isArray(l6.calls), `l6Names.calls is an object: ${JSON.stringify(l6.calls)}`);
  for (const [name, kind] of Object.entries(l6.calls)) {
    assert.ok(kind === 'whole' || kind === 'part', `l6Names.calls.${name} is whole or part: ${JSON.stringify(kind)}`);
  }
  if (l6.system !== undefined) {
    assert.ok(Array.isArray(l6.system) && l6.system.every((s: unknown) => typeof s === 'string'), 'l6Names.system holds strings');
  }
});
