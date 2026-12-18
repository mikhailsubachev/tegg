#!/usr/bin/env node
// Slice GL (docs/contracts/v1-graph.md §21.8; graph.md FR-GRP-01 AC-78 (2); D-2954, D-2965): writes the golden file
// tests/fixtures/vaults/graph-hubs/expected/layout-0131.json, the positions 0.13.1's `layout()` gives for the force
// graphs without a heavy node, on canvases whose capped room equals the room; since slice GS with GS's footprints (a dot
// other than the centre takes room for its mark only, D-3401, D-3402).
//
// It always lays out with 0.13.1's code, whatever the working tree holds: it extracts `app/ui`, the graph fixture and
// `new-empty/.tegg` from commit SOURCE (main at 0.13.1's layout, before slice GL) into a temporary folder inside `app/`
// (so `d3-force` and `@tegg/doc` resolve from app/node_modules), bundles a small entry with esbuild, runs it with Node
// (no DOM: labels are measured at 0.55 em per UTF-16 unit, as in L1), and removes the folder.
//
//   cd app && node scripts/gen-layout-0131.mjs            # writes the golden file
//   cd app && node scripts/gen-layout-0131.mjs --check    # exits 1 if the committed file differs
//
// The file is a fixture: once committed it changes only with a `Fixture-Change:` trailer.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const SOURCE = '700f9ec9';
const APP = resolve(import.meta.dirname, '..');
const REPO = resolve(APP, '..');
const OUT = join(REPO, 'tests/fixtures/vaults/graph-hubs/expected/layout-0131.json');
const check = process.argv.includes('--check');

// The entry runs inside the extracted tree: every import is SOURCE's code.
const ENTRY = String.raw`
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { layout } from './app/ui/src/graph/layout.ts';
import { buildModel } from './app/ui/src/graph/graphModel.ts';
import { PANEL_CAP } from './app/ui/src/graph/panelModel.ts';
import { graphNeighbourhood } from './app/ui/test/fake-graph.ts';
import { hubFiles } from './tests/fixtures/vaults/graph/make-hub.mjs';

// Arguments by environment, and the bundle loaded by import(): make-hub.mjs, bundled into it, runs its own CLI when
// argv[1] is the bundle.
const root = process.env.GEN_ROOT, source = process.env.GEN_SOURCE;
const FX = join(root, 'tests/fixtures/vaults');
// app/test/graph-data.ts's graphFiles(): the graph fixture without README.md and make-hub.*, plus new-empty/.tegg.
const files = {};
const walkDir = (base, d, prefix) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) { walkDir(base, p, prefix); continue; }
    const rel = (prefix + relative(base, p)).normalize('NFC');
    if (rel === 'README.md' || rel.startsWith('make-hub.')) continue;
    files[rel] = readFileSync(p, 'utf8');
  }
};
walkDir(join(FX, 'graph'), join(FX, 'graph'), '');
walkDir(join(FX, 'new-empty/.tegg'), join(FX, 'new-empty/.tegg'), '.tegg/');
Object.assign(files, hubFiles());
// Třicítka (graph.md part five "Fixtures"; contract §20.9).
const title = (n) => 'Body porady o plánu ' + String(n).padStart(2, '0');
files['Pages/Třicítka/Třicítka.md'.normalize('NFC')] = '---\ntype: page\ntitle: Třicítka\n---\nBody porady: ' + Array.from({ length: 29 }, (_, i) => '[[' + title(i + 1) + ']]').join(' ') + '\n';
for (let n = 1; n <= 29; n++) files[('Pages/Třicítka/' + title(n) + '.md').normalize('NFC')] = '---\ntype: page\ntitle: ' + title(n) + '\n---\nBod ' + n + '.\n';
const BIN = ['_attachments/graf.png', '_attachments/Smlouva.pdf'];

const GRAPHS = [
  ['Rozcestník', 'Pages/Hub/Rozcestník.md', 1], ['Rozcestník', 'Pages/Hub/Rozcestník.md', 2],
  ['Široký', 'Pages/Hub/Široký rozcestník.md', 1],
  ['Uzel 01-a', 'Pages/Hub/Uzel 01-a.md', 1], ['Uzel 01-a', 'Pages/Hub/Uzel 01-a.md', 2],
  ['Třicítka', 'Pages/Třicítka/Třicítka.md', 1],
];
const VIEWS = [
  ['full', { width: 820, height: 640 }, 150, {}],
  ['panel', { width: 300, height: 340 }, PANEL_CAP, { distance: 72, charge: -150, scale: 'panel' }],
];
const keyOf = (id) => ('path' in id ? id.path.normalize('NFC') : 'tag:' + id.tag.normalize('NFC'));
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const cases = [];
const skipped = [];
for (const [view, size, cap, opts] of VIEWS) {
  for (const [name, centre, depth] of GRAPHS) {
    const req = { centre: centre.normalize('NFC'), depth, hiddenTypes: [], cap, showAll: false };
    const r = graphNeighbourhood(files, req, BIN);
    if (view === 'panel' && r.total > PANEL_CAP) { skipped.push({ graph: name, depth, view, reason: 'the panel shows Too many (total ' + r.total + ' > ' + PANEL_CAP + ')' }); continue; }
    const vm = buildModel(r, { sizeByLinks: true, scale: view });
    const pos = layout(vm, size, undefined, opts);
    const positions = {};
    for (const n of vm.nodes) { const p = pos.get(n.key); positions[keyOf(n.node.id)] = [r4(p.x), r4(p.y)]; }
    const sorted = Object.fromEntries(Object.entries(positions).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    cases.push({ graph: name, centre: req.centre, depth, view, size, cap, opts, nodes: vm.nodes.length, edges: vm.edges.length, positions: sorted });
  }
}
const out = {
  about: "Positions of 0.13.1's layout() (commit " + source + ') with slice GS\'s footprints (a dot other than the centre takes room for its mark only; D-3401) for the force graphs without a heavy node, in canvas coordinates (px), rounded to 1e-4; labels measured at 0.55 em per UTF-16 unit (no DOM). Graph fixture with the hub (make-hub.mjs) and Třicítka; walk = app/ui/test/fake-graph.ts graphNeighbourhood. Written by app/scripts/gen-layout-0131.mjs; graph.md FR-GRP-01 AC-78 (2), D-2965, contract v1-graph.md §21.8.',
  source,
  cases,
  skipped,
};
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
`;

const tmp = mkdtempSync(join(APP, '.gen-layout-0131-'));
try {
  const tar = execFileSync('git', ['-C', REPO, 'archive', '--format=tar', SOURCE, 'app/ui', 'tests/fixtures/vaults/graph', 'tests/fixtures/vaults/new-empty'], { maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', tmp], { input: tar });
  // Slice GS (v1-graph §26.1; D-3401, D-3402): 0.13.1's forces with GS's footprints: a dot other than the centre takes
  // room for its mark only. The one line of SOURCE's layout.ts that builds the footprint map is replaced.
  const lay = join(tmp, 'app/ui/src/graph/layout.ts');
  const FOOT = 'const foot = new Map(model.nodes.map((n) => [n.key, footprint(n, scale)]));';
  const src = readFileSync(lay, 'utf8');
  if (!src.includes(FOOT)) throw new Error('gen-layout-0131: SOURCE layout.ts has no footprint map line');
  writeFileSync(lay, src.replace(FOOT, "const foot = new Map(model.nodes.map((n) => [n.key, n.mode === 'dot' && !n.centre ? { ...footprint(n, scale), lw: 0, lbelow: 0 } : footprint(n, scale)]));"));
  const entry = join(tmp, 'entry.ts');
  writeFileSync(entry, ENTRY);
  const bundle = join(tmp, 'entry.mjs');
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'error', nodePaths: [join(APP, 'node_modules')],
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
  const json = execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(bundle).href)})`], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, GEN_ROOT: tmp, GEN_SOURCE: SOURCE } }).toString();
  if (check) {
    const now = readFileSync(OUT, 'utf8');
    if (now !== json) { console.error(`gen-layout-0131: ${OUT} differs from 0.13.1's layout`); process.exit(1); }
    console.log('gen-layout-0131 --check: ok');
  } else {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, json);
    console.log(`gen-layout-0131: wrote ${OUT}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
