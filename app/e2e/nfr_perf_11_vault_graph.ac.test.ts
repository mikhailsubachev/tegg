// Slice VG: NFR-PERF-11 AC-9 (1), (3) (docs/acceptance/graph-vault.md; D-3358): the vault graph of a generated vault
// (tools/gen-vault --seed 1 --small-images with --notes/--images/--tags chosen for 1,000…1,050 objects; the test prints the
// count): from `perfMark('graph-request')` to `perfMark('graph-ready')`, 3 warm-up and 20 timed launches on `graph`, p95
// under 1,500 ms on the reference machine (TEGG_PERF_REF=1), reported elsewhere; (3) the 5,000-note reference vault
// reported with its counts, no target. Runs in the `app-perf` step with the owner's OK (D-382). The L1 part (2) is in
// app/test/graph_vault.ac.test.ts. Interface docs/contracts/v1-graph.md §24.3 (marks). Synthetic data only (D-62).
// Written from the AC and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { EXE, lastRequestToReady, p95, readMarks } from './perf_graph.ts';
import { REPO, appiumDown, support, tmp, waitFor, type Driver } from './helpers/capture.ts';
import { launchOn, quit, type GraphCtx } from './helpers/graph.ts';

after(appiumDown);
process.on('exit', appiumDown);

const enforce = process.env.TEGG_PERF_REF === '1';
const TARGET_MS = 1500;

function gen(out: string, extra: string[]): boolean {
  try {
    execFileSync('cargo', ['run', '--release', '--quiet', '--manifest-path', join(REPO, 'tools/gen-vault/Cargo.toml'), '--', '--seed', '1', '--small-images', ...extra, '--out', out], { stdio: 'ignore' });
    return true;
  } catch { return false; }
}
/** The canvas's accessible name `Graph of the vault: <n> objects` → n (any grouping). */
async function objectCount(d: Driver): Promise<number | null> {
  let n: number | null = null;
  await waitFor(async () => {
    for (const e of await d.$$('-ios predicate string:label BEGINSWITH "Graph of the vault: "').catch(() => [] as any[])) {
      const l = String(await e.getAttribute('label').catch(() => '') ?? '');
      const m = /^Graph of the vault: ([\d,.   ’]+) objects?$/.exec(l);
      if (m) { n = Number(m[1].replace(/[^\d]/g, '')); return true; }
    }
    return false;
  }, 20_000);
  return n;
}
async function measure(c: GraphCtx, runs: number): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < runs; i++) {
    await launchOn(c, 'graph');
    assert.ok(await waitFor(() => lastRequestToReady(c.log, 0) !== null, 30_000), `run ${i + 1}: graph-request → graph-ready`);
    out.push(lastRequestToReady(c.log, 0)!);
    await quit(c);
  }
  return out;
}

test('nfr_perf_11_ac9_vault_graph_of_a_thousand_objects', { timeout: 90 * 60_000 }, async () => {
  assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
  const base = tmp('vg-perf');
  try {
    const vault = join(base, 'Tisíc');
    assert.ok(gen(vault, ['--notes', '900', '--images', '50', '--tags', '60']), 'gen-vault generates the vault');
    const c: GraphCtx = { base, vault, sup: support(base, { ui: { rightPanel: { open: false, tab: 'backlinks' } } }), log: join(base, 'perf-0.jsonl'), runs: 0 };
    const d = await launchOn(c, 'graph');
    const n = await objectCount(d);
    console.log(`NFR-PERF-11 AC-9 (1): the generated vault has ${n} objects in graph_vault`);
    assert.ok(n !== null && n >= 1000 && n <= 1050, `graph_vault returns between 1,000 and 1,050 nodes (${n}); tune --notes/--images/--tags`);
    assert.ok(readMarks(c.log).some((m) => m.mark === 'graph-ready'), 'the first vault graph is drawn');
    await quit(c);
    await measure(c, 3); // warm-up
    const times = await measure(c, 20);
    const line = `NFR-PERF-11 AC-9 (1): ${n} objects, graph-request → graph-ready p95 ${p95(times).toFixed(0)} ms of 20 runs (${times.map((t) => t.toFixed(0)).join(', ')} ms)`;
    console.log(line);
    if (enforce) assert.ok(p95(times) < TARGET_MS, `${line}: over ${TARGET_MS} ms`);
    // (3) the 5,000-note reference vault, reported
    const ref = join(base, 'Reference');
    if (gen(ref, [])) {
      const r: GraphCtx = { base, vault: ref, sup: support(base, { name: 'sup-ref', ui: { rightPanel: { open: false, tab: 'backlinks' } } }), log: join(base, 'perf-ref-0.jsonl'), runs: 0 };
      const dr = await launchOn(r, 'graph');
      const rn = await objectCount(dr);
      await quit(r);
      const rt = await measure(r, 5);
      console.log(`NFR-PERF-11 AC-9 (3): the reference vault, ${rn} objects, p95 ${p95(rt).toFixed(0)} ms of 5 runs (no target)`);
    } else console.log('NFR-PERF-11 AC-9 (3): gen-vault failed for the reference vault; not reported');
  } finally { rmSync(base, { recursive: true, force: true }); }
});
