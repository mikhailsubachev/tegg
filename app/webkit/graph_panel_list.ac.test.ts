// Slice "G3 in the panel", L5 (WebKit + fake core): what a panel node says (docs/acceptance/graph-panel-g3.md R125,
// FR-UX-08 AC-13, R121). Slice GR-1 retires the panel's List (D-2831): FR-UX-08 AC-10…AC-12 and FR-GRP-06 AC-10 are
// deleted, and the canvas's description is graph.md R246's (AP-2269). Interface docs/contracts/v1-graph.md §17.4, §19.7.
// Fixtures tests/fixtures/vaults/graph (its README, "Panel (G2)"). Written from the ACs and the contracts only (D-61);
// every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { description } from './capture-helpers';
import { anyPreviewDialog, mustPreview } from './helpers';
import {
  P, VAULT_PATH, choosePreset, click, drawn, eventually, flat, graphHeading, graphVault, must, nfc, original, presetsText, runCommand, seen, sleep,
  uiWrites, viewBtn,
} from './graph-helpers';
import {
  GP, VIEWPORT, chooseDepth, closePopover, ctxPanel, fullStored, lowerBtn, openFullBtn, openPanel, openPopover, panelStored, pCanvas, pFooterText,
  pListTree, pNodeDescription, pNone, pRows, pSizeBox, pTypeBox, pViewBtn, pViewGroup, requests, searchOpen, startPanel, stateOpenFull,
  trigger, triggerText,
} from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

type Core = Awaited<ReturnType<typeof openPanel>>;
async function toList(page: Page) {
  await click(pViewBtn(page, 'List'), 'the panel\'s `List` (R125)');
  await must(pListTree(page), 'the panel\'s tree `Local graph as a list`');
}
async function toGraph(page: Page) {
  await click(pViewBtn(page, 'Graph'), 'the panel\'s `Graph`');
  await must(pCanvas(page), 'the panel canvas');
}
const nodeNames = async (page: Page) => (await drawn(page, GP(page))).map((n) => n.name).sort();
const rowNames = async (page: Page) => (await pRows(page)).map((r) => r.name).sort();
async function rowCount(page: Page, n: number, what: string) {
  const got = await eventually(async () => (await pRows(page)).length, (x) => x === n, 4000);
  assert.equal(got, n, `${what}: ${n} rows (got ${got})`);
}
/** Graph → names and footer, then List → the same names and footer. */
async function sameInBoth(page: Page, what: string) {
  await sleep(400);
  const want = await nodeNames(page);
  const f = await pFooterText(page);
  await toList(page);
  assert.deepEqual(await eventually(() => rowNames(page), (n) => n.length === want.length, 3000), want, `${what}: the rows are the canvas's node set`);
  assert.equal(await pFooterText(page), f, `${what}: the List's footer gives the same count (${f})`);
  await toGraph(page);
}
type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && a.x + a.width > b.x + 0.5 && a.y < b.y + b.height - 0.5 && a.y + a.height > b.y + 0.5;
const within = (a: Box, b: Box) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-13

test('fr_ux_08_ac13_panel_node_descriptions', async ({ page }) => {
  await openPanel(page, P.plan);
  assert.equal((await eventually(() => drawn(page, GP(page)), (d) => d.length === 10, 4000)).length, 10, 'Plán at depth 1');
  const want: [string, string, string][] = [
    [P.plan, 'Plán čtvrtletí, Page', '9 connections. Centre of the graph. 1 of 10.'],
    [P.rozpocet, 'Rozpočet 2027, Projekt', '6 connections. Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí. 2 of 10.'],
    ['tag:účty', '#Účty, Tag', '3 connections. Tag of Plán čtvrtletí. 5 of 10.'],
    [P.ukol, 'Zaplatit fakturu, Task', '1 connection. Embedded in Plán čtvrtletí · Links to Plán čtvrtletí by relation Source. 10 of 10.'],
  ];
  for (const [k, name, desc] of want) {
    assert.equal(await pNodeDescription(page, k), desc, `${k}: ${desc}`);
    assert.equal((await drawn(page, GP(page))).find((n) => n.key === nfc(k))?.name, name, `${k}: the name stays \`${name}\``);
  }
  assert.equal(await description(pCanvas(page)), 'Use the arrow keys to move between nodes.', 'the canvas\'s description (graph.md R246, AP-2269)');
  await chooseDepth(page, 2, 19);
  assert.equal(await pNodeDescription(page, P.jana), '3 connections. Linked from Rozpočet 2027 by relation Vlastník. 11 of 19.', 'Jana at depth 2');
  await chooseDepth(page, 1, 10);
  await openPopover(page); // D-2937 BP-17: `Filters` opens before a type is ticked
  await click(pTypeBox(page, 'Tags'), 'hide Tags');
  assert.equal((await eventually(() => drawn(page, GP(page)), (d) => d.length === 8, 3000)).length, 8, 'Tags hidden');
  assert.ok((await pNodeDescription(page, P.den)).endsWith('. 5 of 8.'), `with Tags hidden at depth 1 Den is \`5 of 8\`: ${await pNodeDescription(page, P.den)}`);
  await click(pTypeBox(page, 'Tags'), 'show Tags');
});
