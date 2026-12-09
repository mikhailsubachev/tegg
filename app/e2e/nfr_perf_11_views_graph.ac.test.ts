// NFR-PERF-11 AC-4 (docs/acceptance/views.md part seven; D-2843, D-59, as D-940): on the reference machine and vault
// (`tools/gen-vault --seed 1 --small-images`), a runtime query file `Graf` (`view: graph`, title ↑) over the type with the
// most objects (more than 150 results), added to that type's `views:`; 20 selections of the tab, from
// `perfMark('graph-request')` to `perfMark('graph-ready')`: p95 under 225 ms. Report-only before the v1.0 release gate,
// enforced at it (TEGG_PERF_REF=1 with VERIFY_GATE=release). `Show all` is reported only. Runs in the `app-perf` step,
// outside the push run (D-382). Interface docs/contracts/v1-views.md §57.2, §59.3. Written from the AC and the contract
// only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { EXE, generateVault, lastRequestToReady, p95, readMarks } from './perf_graph.ts';
import { FX, appiumDown, end, need, session, sleep, support, testEnv, waitFor } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

const enforce = process.env.TEGG_PERF_REF === '1' && process.env.VERIFY_GATE === 'release';
const TARGET_MS = 225;

/** The type with the most objects (`type:` in each note's frontmatter names the type), and its count. */
function largestType(vault: string): { key: string; count: number } {
  const counts = new Map<string, number>();
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      if (n.startsWith('.') || n === '_templates' || n === '_attachments') continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!n.endsWith('.md')) continue;
      const m = /^type: *(\S+)/m.exec(readFileSync(p, 'utf8').slice(0, 600));
      if (m) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
    }
  };
  walk(vault);
  const [key, count] = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? ['', 0];
  void relative;
  return { key, count };
}

test('nfr_perf_11_ac4_graph_display_150_under_225_ms', { timeout: 60 * 60_000 }, async () => {
  assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
  const tmp = mkdtempSync(join(tmpdir(), 'tegg-nfr-perf-11-views-'));
  let d: Awaited<ReturnType<typeof session>> | undefined;
  try {
    const vault = generateVault(join(tmp, 'ref'));
    assert.ok(vault, 'the reference vault (tools/gen-vault --seed 1 --small-images)');
    // The generated vault has no type files: the system types' files of a new vault (as nfr_perf_07_date_groups).
    if (!existsSync(join(vault!, '.tegg/types'))) cpSync(join(FX, 'new-empty/.tegg/types'), join(vault!, '.tegg/types'), { recursive: true });
    mkdirSync(join(vault!, '.tegg/queries'), { recursive: true });
    const { key: name, count } = largestType(vault!);
    assert.ok(count > 150, `the largest type has more than 150 objects (${name}: ${count})`);
    const files = readdirSync(join(vault!, '.tegg/types')).filter((f) => f.endsWith('.yml'));
    const file = files.find((f) => new RegExp(`^name: *${name}$`, 'm').test(readFileSync(join(vault!, '.tegg/types', f), 'utf8'))) ?? `${name.toLowerCase()}.yml`;
    const key = file.replace(/\.yml$/, '');
    const typeFile = join(vault!, '.tegg/types', file);
    assert.ok(existsSync(typeFile), `setup: the type file of ${name}`);
    writeFileSync(join(vault!, '.tegg/queries/Graf.yml'), [
      '# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › Graf.', 'version: 1', 'title: Graf', `types: [${key}]`, 'match: all', 'filters: []',
      'sort: { by: title, order: asc }', 'limit: 50', 'view: graph', 'created: 2026-11-19T10:00:00+01:00', 'modified: 2026-11-19T10:00:00+01:00', '',
    ].join('\n'));
    const t = readFileSync(typeFile, 'utf8');
    const withViews = /^views:/m.test(t) ? t.replace(/^views: *\[(.*)\]$/m, (_, x) => `views: [${x ? `${x}, ` : ''}Graf]`)
      : /^attributes:/m.test(t) ? t.replace(/^attributes:/m, 'views: [Graf]\nattributes:') : `${t.replace(/\n?$/, '\n')}views: [Graf]\n`;
    assert.ok(/^views: \[(.*, )?Graf\]$/m.test(withViews), `setup: ${file} lists Graf`);
    writeFileSync(typeFile, withViews);
    const plural = /^plural: *(.+)$/m.exec(t)?.[1]?.trim() ?? key;
    const log = join(tmp, 'perf.jsonl');
    const route = `type/${key}`;
    d = await session(testEnv(support(tmp), log, { TEGG_VAULT: vault!, TEGG_ROUTE: route }));
    assert.ok(await waitFor(() => readMarks(log).some((m) => m.mark === `route-ready:${route}`), 60_000), `${route} shown`);
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      await (await need(d, `All ${plural}`, 5000)).click();
      await sleep(300);
      const from = readMarks(log).length;
      await (await need(d, 'Graf', 5000)).click();
      const got = await waitFor(() => lastRequestToReady(log, from) !== null, 10_000);
      if (!got) {
        // D-2904 (BP-25): what the run marked, to tell a product bug from timing (re-run once).
        console.log(`NFR-PERF-11 AC-4: run ${i} marks after ${from}: ${JSON.stringify(readMarks(log).slice(from))}`);
        for (const f of readdirSync(tmp).filter((n) => /^perf-.*\.jsonl$|^perf\.jsonl$/.test(n))) {
          console.log(`NFR-PERF-11 AC-4: tail of ${f}:\n${readFileSync(join(tmp, f), 'utf8').split('\n').slice(-40).join('\n')}`);
        }
      }
      assert.ok(got, `run ${i}: graph-request → graph-ready`);
      times.push(lastRequestToReady(log, from)!);
    }
    console.log(`NFR-PERF-11 AC-4: ${key} (${count} results, 150 drawn), graph-request → graph-ready p95 ${p95(times).toFixed(1)} ms of 20 runs (${times.map((x) => x.toFixed(0)).join(', ')} ms)`);
    const show = await need(d, 'Show all', 1000).catch(() => null);
    if (show) {
      const from = readMarks(log).length;
      await show.click();
      if (await waitFor(() => lastRequestToReady(log, from) !== null, 20_000)) console.log(`NFR-PERF-11 AC-4: Show all (reported only) ${lastRequestToReady(log, from)!.toFixed(0)} ms`);
    }
    if (enforce) assert.ok(p95(times) < TARGET_MS, `p95 ${p95(times).toFixed(1)} ms ≥ ${TARGET_MS} ms`);
    else console.log('NFR-PERF-11 AC-4: reported only until the v1.0 release gate (D-940, D-2843)');
  } finally {
    await end(d);
    rmSync(tmp, { recursive: true, force: true });
  }
});
