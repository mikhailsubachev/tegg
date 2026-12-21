// Grouping by a linked type, benchmark (L6, Appium mac2 on the built release test app; app-perf / nightly, outside the
// push run): docs/acceptance/views.md part eight NFR-PERF-07 AC-10: a query over all types grouped by Linked: Page, as a
// Table, on the 5,000-note reference vault opens within NFR-PERF-07's grouped-table target (part five's AC-8: 225 ms p95
// of 20 runs, `perfMark('rows-request')` → `perfMark('rows-ready')`, contract §42.5) and redraws after an external edit
// within the same target (the redraw is the `rows-request` → `rows-ready` pair written after the edit). The vault: the
// reference vault (gen-vault `--seed 1 --small-images`) with a runtime query `Podle stránky` (`types: []`, `view: table`,
// `group_by: { linked: page }`, contract part seven §62.1). Report-only before the v1.0 release gate, enforced at it
// (D-1800, D-2185; `TEGG_PERF_REF=1` with `VERIFY_GATE=release`). Keys go only to Tegg (D-799). Written from the ACs and
// the contract only (D-61); synthetic data only (D-62).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO, appiumDown, end, marksOf, session, support, testEnv, waitFor, type Driver } from './helpers/capture.ts';
import { p } from './perf_type_page.ts';

after(appiumDown);
process.on('exit', appiumDown);

const EXE = join(import.meta.dirname, '../src-tauri/target/release/bundle/macos/Tegg.app/Contents/MacOS/tegg');
const EXTERNAL = resolve(import.meta.dirname, 'helpers/external.ts');
const enforce = process.env.TEGG_PERF_REF === '1' && process.env.VERIFY_GATE === 'release';
const NOW_V = '2026-12-21T10:00:00+01:00';
const NAME = 'Podle stránky';
const ROUTE = `query/${NAME}`;

function generate(base: string): string {
  const out = join(base, 'vault');
  execFileSync('cargo', ['run', '--release', '--quiet', '--manifest-path', join(REPO, 'tools/gen-vault/Cargo.toml'), '--', '--seed', '1', '--small-images', '--out', out], { stdio: 'ignore' });
  cpSync(join(REPO, 'tests/fixtures/vaults/new-empty/.tegg/types'), join(out, '.tegg/types'), { recursive: true, force: false });
  mkdirSync(join(out, '.tegg/queries'), { recursive: true });
  writeFileSync(join(out, `.tegg/queries/${NAME}.yml`), ['# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › Podle stránky.', 'version: 1', `title: ${NAME}`, 'types: []', 'match: all',
    'filters: []', 'sort: { by: title, order: asc }', 'limit: 50', 'view: table', 'group_by: { linked: page }', 'created: 2026-12-01T09:00:00+01:00', 'modified: 2026-12-01T09:00:00+01:00', ''].join('\n'));
  return out;
}
function between(log: string, from: string, to: string, since = 0): number | null {
  const m = marksOf(log);
  let i = -1;
  for (let k = m.length - 1; k >= since; k--) if (m[k].mark === from) { i = k; break; }
  if (i < 0) return null;
  const j = m.findIndex((x, k) => k > i && x.mark === to);
  if (j < 0 || m[i].ms === undefined || m[j].ms === undefined) return null;
  return m[j].ms! - m[i].ms!;
}
/** A note of the vault outside Pages/ (the first by file name in the first such folder) with a link to a page added. */
function noteToEdit(vault: string): { rel: string; text: string } {
  const pages = readdirSync(join(vault, 'Pages')).filter((x) => x.endsWith('.md')).sort();
  const folder = readdirSync(vault).filter((x) => !x.startsWith('.') && !x.startsWith('_') && x !== 'Pages' && existsSync(join(vault, x)) && readdirSync(join(vault, x)).some((f) => f.endsWith('.md'))).sort()[0];
  const f = readdirSync(join(vault, folder)).filter((x) => x.endsWith('.md')).sort()[0];
  const text = readFileSync(join(vault, folder, f), 'utf8');
  return { rel: `${folder}/${f}`, text: `${text.endsWith('\n') ? text : `${text}\n`}\n[[${pages[0].replace(/\.md$/, '')}]]\n` };
}

test('nfr_perf_07_ac10_linked_groups_on_5000_notes', { timeout: 60 * 60_000 }, async () => {
  assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
  const base = mkdtempSync(join(tmpdir(), 'tegg-nfr-perf-07-ac10-'));
  try {
    const vault = generate(base);
    const opens: number[] = [];
    const redraws: number[] = [];
    for (let i = 0; i < 20; i++) {
      const log = join(base, `perf-${i}.jsonl`);
      const d: Driver = await session(testEnv(support(base, { name: `s-${i}` }), log, { TEGG_VAULT: vault, TEGG_ROUTE: ROUTE, TEGG_NOW: NOW_V }));
      try {
        assert.ok(await waitFor(() => marksOf(log).some((m) => m.mark.normalize('NFC') === `route-ready:${ROUTE}`.normalize('NFC')), 60_000), `run ${i}: route-ready`);
        assert.ok(await waitFor(() => marksOf(log).some((m) => m.mark === 'rows-ready'), 20_000), `run ${i}: rows-ready (§42.5)`);
        const ms = between(log, 'rows-request', 'rows-ready');
        assert.ok(ms !== null, `run ${i}: rows-request → rows-ready`);
        opens.push(ms!);
        const t = noteToEdit(vault);
        const tmpFile = join(base, `ext-${i}.md`);
        writeFileSync(tmpFile, t.text);
        const before = marksOf(log).length;
        execFileSync(process.execPath, [EXTERNAL, 'write', join(vault, t.rel), tmpFile], { encoding: 'utf8' });
        assert.ok(await waitFor(() => marksOf(log).slice(before).some((m) => m.mark === 'rows-ready'), 10_000), `run ${i}: the Table redraws after the external edit`);
        const rd = between(log, 'rows-request', 'rows-ready', before);
        assert.ok(rd !== null, `run ${i}: the redraw's rows-request → rows-ready`);
        redraws.push(rd!);
      } finally { await end(d); }
    }
    console.log(`NFR-PERF-07 AC-10: all types grouped by Linked: Page, open p95 ${p(opens, 0.95).toFixed(1)} ms, redraw p95 ${p(redraws, 0.95).toFixed(1)} ms (target 225 ms)`);
    if (enforce) {
      assert.ok(p(opens, 0.95) <= 225, `open p95 ${p(opens, 0.95).toFixed(1)} ms > 225 ms`);
      assert.ok(p(redraws, 0.95) <= 225, `redraw p95 ${p(redraws, 0.95).toFixed(1)} ms > 225 ms`);
    } else console.log('NFR-PERF-07 AC-10: report-only until the v1.0 release gate (D-2185)');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
