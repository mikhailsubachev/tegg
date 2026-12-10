// Slice GP, L1 static rule (the L0 source rule of docs/acceptance/graph.md part five, FR-GRP-02 AC-46 (1); D-2913):
// after GP no product source names `.tegg/graph.yml` or the preset commands. No file under `app/ui/src/`,
// `app/src-tauri/src/` or `crates/*/src/` contains the text `graph.yml` or `graph_presets`, and
// `app/ui/src/graph/presets.ts` and `app/ui/src/graph/PresetControl.tsx` don't exist. docs/contracts/v1-graph.md §20.7,
// §20.10 (a static L1 test, run by `app-ui-test`). Written from the ACs and the contract only (D-61).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../..');
const SKIP = new Set(['node_modules', 'target', 'dist', 'test-results', 'gen']);

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else out.push(p);
  }
  return out.sort();
}
/** `crates/<name>/src` for every crate of the workspace. */
function crateSources(): string[] {
  const root = join(REPO, 'crates');
  if (!existsSync(root)) return [];
  return readdirSync(root).map((c) => join(root, c, 'src')).filter((d) => existsSync(d) && statSync(d).isDirectory());
}

test('fr_grp_02_ac46_graph_yml_never_read_or_written', () => {
  const roots = [join(REPO, 'app/ui/src'), join(REPO, 'app/src-tauri/src'), ...crateSources()];
  assert.ok(roots.every((r) => existsSync(r)), 'setup: the product source folders exist');
  const hits: string[] = [];
  for (const root of roots) {
    for (const f of files(root)) {
      let text: string;
      try { text = readFileSync(f, 'utf8'); } catch { continue; }
      for (const needle of ['graph.yml', 'graph_presets']) {
        if (text.includes(needle)) hits.push(`${relative(REPO, f)}: ${needle}`);
      }
    }
  }
  assert.deepEqual(hits, [], 'no product source file names `graph.yml` or `graph_presets` (FR-GRP-02 AC-46 (1), D-2913)');
  const gone = ['app/ui/src/graph/presets.ts', 'app/ui/src/graph/PresetControl.tsx'].filter((p) => existsSync(join(REPO, p)));
  assert.deepEqual(gone, [], 'presets.ts and PresetControl.tsx don\'t exist (§20.7)');
});
