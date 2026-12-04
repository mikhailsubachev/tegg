// Grouping by a date per day, week, month or year, benchmark (L6, Appium mac2 on the built release test app; app-perf /
// nightly, outside the push run): docs/acceptance/views.md part six NFR-PERF-07 AC-9: `All Pages` grouped by Modified per
// day as a Table on the 5,000-note reference vault opens within NFR-PERF-07's grouped-table target (part five's AC-8: 225
// ms p95 of 20 runs, `perfMark('rows-request')` → `perfMark('rows-ready')`, contract §42.5, D-2226: selecting `All
// <plural>` marks its request by its display on this Mac) and redraws after an external edit within the same target (the
// edited page moves into `Today`; the redraw is the `rows-request` → `rows-ready` pair written after the edit). The vault:
// the reference vault (gen-vault `--seed 1 --small-images`) with a runtime query `Stránky` as Page's only view, so the type
// page opens on it and `All Pages` is selected by a click (a page opened on `All` marks neither, D-2226). `ui-state.json`
// `allView.page` = `{ view: table, groupBy: modified, groupPeriod: false, groupPer: day, lanes: columns }` (contract part
// five §49.2). Report-only before the v1.0 release gate, enforced at it (D-1800, D-2185; `TEGG_PERF_REF=1` with
// `VERIFY_GATE=release`). Keys go only to Tegg (D-799). Written from the ACs and the contract only (D-61); synthetic data
// only (D-62).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO, appiumDown, end, marksOf, session, shown, sleep, support, testEnv, waitFor, type Driver } from './helpers/capture.ts';
import { p } from './perf_type_page.ts';

after(appiumDown);
process.on('exit', appiumDown);

const EXE = join(import.meta.dirname, '../src-tauri/target/release/bundle/macos/Tegg.app/Contents/MacOS/tegg');
const EXTERNAL = resolve(import.meta.dirname, 'helpers/external.ts');
const enforce = process.env.TEGG_PERF_REF === '1' && process.env.VERIFY_GATE === 'release';
const NOW_V = '2026-11-19T10:00:00+01:00';
const ALL_VIEW = { page: { view: 'table', groupBy: 'modified', groupPeriod: false, groupPer: 'day', lanes: 'columns' } };

function generate(base: string): string {
  const out = join(base, 'vault');
  execFileSync('cargo', ['run', '--release', '--quiet', '--manifest-path', join(REPO, 'tools/gen-vault/Cargo.toml'), '--', '--seed', '1', '--small-images', '--out', out], { stdio: 'ignore' });
  cpSync(join(REPO, 'tests/fixtures/vaults/new-empty/.tegg/types'), join(out, '.tegg/types'), { recursive: true });
  mkdirSync(join(out, '.tegg/queries'), { recursive: true });
  writeFileSync(join(out, '.tegg/queries/Stránky.yml'), ['# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › Stránky.', 'version: 1', 'title: Stránky', 'types: [page]', 'match: all',
    'filters: []', 'sort: { by: title, order: asc }', 'limit: 50', 'view: table', 'created: 2026-11-01T09:00:00+01:00', 'modified: 2026-11-01T09:00:00+01:00', ''].join('\n'));
  const pageYml = join(out, '.tegg/types/page.yml');
  writeFileSync(pageYml, readFileSync(pageYml, 'utf8').replace(/^attributes:/m, 'views: [Stránky]\nattributes:'));
  return out;
}
/** The ms between the last `from` mark at or after index `since` and the first `to` mark after it. */
function between(log: string, from: string, to: string, since = 0): number | null {
  const m = marksOf(log);
  let i = -1;
  for (let k = m.length - 1; k >= since; k--) if (m[k].mark === from) { i = k; break; }
  if (i < 0) return null;
  const j = m.findIndex((x, k) => k > i && x.mark === to);
  if (j < 0 || m[i].ms === undefined || m[j].ms === undefined) return null;
  return m[j].ms! - m[i].ms!;
}
/** A page of the vault (the first by file name) and its text with `modified:` set to the clock. */
function pageToTouch(vault: string): { rel: string; title: string; text: string } {
  const f = readdirSync(join(vault, 'Pages')).filter((x) => x.endsWith('.md')).sort()[0];
  const text = readFileSync(join(vault, 'Pages', f), 'utf8');
  const title = /^title: (.*)$/m.exec(text)?.[1]?.replace(/^"|"$/g, '') ?? f.replace(/\.md$/, '');
  const touched = /^modified: .*$/m.test(text) ? text.replace(/^modified: .*$/m, `modified: ${NOW_V}`) : text.replace(/^---\n/, `---\nmodified: ${NOW_V}\n`);
  return { rel: `Pages/${f}`, title, text: touched };
}

test('nfr_perf_07_ac9_day_groups_on_5000_notes', { timeout: 60 * 60_000 }, async () => {
  assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
  const base = mkdtempSync(join(tmpdir(), 'tegg-nfr-perf-07-ac9-'));
  try {
    const vault = generate(base);
    const opens: number[] = [];
    const redraws: number[] = [];
    for (let i = 0; i < 20; i++) {
      const log = join(base, `perf-${i}.jsonl`);
      const d: Driver = await session(testEnv(support(base, { name: `s-${i}`, ui: { allView: ALL_VIEW, typeViews: { lastTab: { page: 'Stránky' } } } }), log, { TEGG_VAULT: vault, TEGG_ROUTE: 'type/page', TEGG_NOW: NOW_V }));
      try {
        assert.ok(await waitFor(() => marksOf(log).some((m) => m.mark === 'route-ready:type/page'), 60_000), `run ${i}: route-ready`);
        const tabEl = await d.$('-ios predicate string:title == "All Pages" AND elementType == 80');
        assert.ok(await tabEl.isDisplayed().catch(() => false), `run ${i}: the tab All Pages`);
        const from = marksOf(log).length;
        await tabEl.click();
        assert.ok(await waitFor(() => marksOf(log).slice(from).some((m) => m.mark === 'rows-ready'), 20_000), `run ${i}: rows-ready (§42.5)`);
        const ms = between(log, 'rows-request', 'rows-ready', from);
        assert.ok(ms !== null, `run ${i}: rows-request → rows-ready`);
        opens.push(ms!);
        if (i === 0) assert.ok(await shown(d, 'Today', 5000), 'the current day\'s badge `Today` shows (D-2682)');
        // An external edit: a page's modified set to now moves it into Today; the Table redraws.
        const t = pageToTouch(vault);
        const tmpFile = join(base, `ext-${i}.md`);
        writeFileSync(tmpFile, t.text);
        const before = marksOf(log).length;
        execFileSync(process.execPath, [EXTERNAL, 'write', join(vault, t.rel), tmpFile], { encoding: 'utf8' });
        assert.ok(await waitFor(() => marksOf(log).slice(before).some((m) => m.mark === 'rows-ready'), 10_000), `run ${i}: the Table redraws after the external edit (rows-ready)`);
        const rd = between(log, 'rows-request', 'rows-ready', before);
        assert.ok(rd !== null, `run ${i}: the redraw's rows-request → rows-ready`);
        redraws.push(rd!);
        if (i === 0) assert.ok(await shown(d, t.title, 5000), `the edited page (${t.title}) shows`);
      } finally { await end(d); }
    }
    console.log(`NFR-PERF-07 AC-9: All Pages grouped by Modified per day, open p95 ${p(opens, 0.95).toFixed(1)} ms, redraw after an external edit p95 ${p(redraws, 0.95).toFixed(1)} ms (target 225 ms)`);
    if (enforce) {
      assert.ok(p(opens, 0.95) <= 225, `open p95 ${p(opens, 0.95).toFixed(1)} ms > 225 ms`);
      assert.ok(p(redraws, 0.95) <= 225, `redraw p95 ${p(redraws, 0.95).toFixed(1)} ms > 225 ms`);
    } else console.log('NFR-PERF-07 AC-9: report-only until the v1.0 release gate (D-2185)');
    await sleep(0);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
