// Slice GL, tags as nodes, real-app test (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph.md part
// six, sub-section "Tags as nodes": FR-GRP-08 AC-8 (9), once: Plán at depth 1 in the full view, the accessibility frame
// of `#Účty, Tag` has the height of Shrnutí's frame (± 3 px): both a 28 px tile with a one-line label below it (a pill's
// frame was 26 px high with no label). A new file, not a case in graph_gl.ac.test.ts (CP-7, D-2994). The graph fixture
// in a temporary copy, TEGG_TEST=1 with the graph test clock and a temporary Application Support (D-62); keys go only
// to Tegg (D-799). Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { appiumDown, ready, shown, sleep, support, tmp } from './helpers/capture.ts';
import { PLAN, cleanupGraph, graphCopy, graphRoute, launchOn, type GraphCtx } from './helpers/graph.ts';
import { nodeFrame, windowTo } from './helpers/graph_gl.ts';

after(appiumDown);
process.on('exit', appiumDown);

function fresh(name: string): GraphCtx {
  const base = tmp(`gl-tags-${name}`);
  const vault = graphCopy(base);
  const sup = support(base, {
    ui: { rightPanel: { open: false, tab: 'graph', width: 288 }, preview: { mode: 'click' }, vaults: { [realpathSync(vault).normalize('NFC')]: { graph: { full: { depth: 1 } } } } },
  });
  return { base, vault, sup, log: join(base, 'perf-0.jsonl'), runs: 0 };
}

// ------------------------------------------------------------------------------------------------ FR-GRP-08 AC-8 (9)

test('fr_grp_08_ac8_tag_mark_is_a_tile_or_a_dot', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('ac8');
  try {
    const d = await launchOn(c, graphRoute(PLAN));
    windowTo(1440, 980);
    await sleep(1200);
    assert.ok(await shown(d, 'Shrnutí, Page', 5000), 'the full view draws Plán at depth 1');
    assert.ok(await shown(d, '#Účty, Tag', 5000), '#Účty, Tag is in the accessibility tree');
    const tag = await nodeFrame(d, '#Účty, Tag');
    const page = await nodeFrame(d, 'Shrnutí, Page');
    assert.ok(tag && page, 'both nodes have accessibility frames');
    console.log(`FR-GRP-08 AC-8 (9): #Účty, Tag ${tag!.width} × ${tag!.height}; Shrnutí, Page ${page!.width} × ${page!.height}`);
    assert.ok(Math.abs(tag!.height - page!.height) <= 3, `the frame of #Účty, Tag is as high as Shrnutí's (± 3 px): a 28 px tile and a one-line label (got ${tag!.height} vs ${page!.height})`);
  } finally {
    await cleanupGraph(c);
  }
});
