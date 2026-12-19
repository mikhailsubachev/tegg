import { configDefaults, defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// Slice GL, CP-4 (D-2972): NFR-PERF-11 AC-6's 60 ms benchmark runs alone in the push step `app-ui-perf` with one
// worker, not among `app-ui-test`'s files. It is left out of a run unless the command line names it (the step, and
// `check-red`'s runner, pass the file).
// Slice GT (NFR-PERF-11 AC-8 (1), D-3144): `graph_gt_perf` (1,000 nodes) runs in `app-ui-perf`; AC-6's `graph_gl_perf` moved to
// the nightly step `app-ui-perf-nightly` (D-3151).
// Slice GC: `graph_gc_perf` (NFR-PERF-11 AC-10, AC-11, the layout alone) runs in `app-ui-perf` too.
const PERF = ['test/graph_gl_perf.ac.test.ts', 'test/graph_gt_perf.ac.test.ts', 'test/graph_gc_perf.ac.test.ts'];
const perfNamed = PERF.filter((f) => process.argv.some((a) => a.includes(f.slice('test/'.length).replace('.ac.test.ts', ''))));

// L0 static rules and L1 unit tests of the UI modules (docs/contracts/ms3-shell.md §3). The node --test files in
// test/ (bug_*.test.ts) and the Playwright suite in webkit/ are run by their own steps.
export default defineConfig({
  root: __dirname,
  resolve: {
    alias: [
      { find: '@tegg/doc', replacement: resolve(__dirname, '../packages/doc/src/index.ts') },
      { find: '@tegg/schema', replacement: resolve(__dirname, '../packages/schema/src/index.ts') },
      // A runtime `import('../../packages/…')` from test/ resolves against the server root (app/) as `/packages/…`.
      { find: /^\/packages\//, replacement: `${resolve(__dirname, '../packages')}/` },
    ],
  },
  // `*.contract.test.ts`: checks that a fake follows a shared corpus (D-512), not AC tests. `test/regress/`: regression
  // tests (bug_*) of UI modules that need vitest's resolution and mocks.
  test: {
    include: ['test/**/*.ac.test.ts', 'test/**/*.contract.test.ts', 'test/regress/**/*.test.ts'],
    exclude: [...configDefaults.exclude, ...PERF.filter((f) => !perfNamed.includes(f))],
    environment: 'node',
  },
});
