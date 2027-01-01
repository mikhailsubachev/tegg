// FR-SET-02 AC-15 real-app test (L6, Appium mac2 on the built test app, D-382): D-3611 (docs/acceptance/themes.md):
// Anthracite chosen in the footer's menu `Theme` is stored under Application Support, the relaunched window opens in
// Anthracite, and the vault's files are byte-identical. Interface: docs/contracts/themes.md §1, §3.
// Always TEGG_TEST=1 with a temporary Application Support and a temporary copy of the synthetic inbox fixture (D-62).
// Written from the AC and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { appiumDown, end, inboxCopy, need, needMenuItem, ready, session, sleep, support, testEnv, tmp, tree, waitFile, waitMark, type Driver } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

/** The most frequent colour of a PNG screenshot (8-bit RGB/RGBA, non-interlaced), as [r, g, b]. */
function mainColour(b: Buffer): number[] {
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), depth = b[24], bpp = b[25] === 6 ? 4 : 3;
  assert.equal(depth, 8, 'setup: 8-bit PNG');
  const idat: Buffer[] = [];
  for (let at = 8; at < b.length;) {
    const len = b.readUInt32BE(at);
    if (b.toString('ascii', at + 4, at + 8) === 'IDAT') idat.push(b.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const count = new Map<number, number>();
  const stride = w * bpp;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      line[x] = (line[x] + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f]) & 0xff;
    }
    for (let x = 0; x < stride; x += bpp) { const k = line.readUIntBE(x, 3); count.set(k, (count.get(k) ?? 0) + 1); }
    prev = line;
  }
  const top = [...count].sort((x, y) => y[1] - x[1])[0][0];
  return [top >> 16, (top >> 8) & 255, top & 255];
}
/** Anthracite's `side` (AC-45: #26282B); the tolerance is for the display's colour profile. Dark's #161618 is 16 or more away. */
const isSide = (c: number[]) => [0x26, 0x28, 0x2b].every((v, i) => Math.abs(c[i] - v) <= 7);
/** The sidebar's colour, read with macOS `screencapture` (as ms5_capture_look.ac.test.ts; needs Screen Recording): XCTest's
 *  own element screenshot asserts in SkyLight and kills WebDriverAgent, as its element click does (D-1355). */
async function sidebarColour(d: Driver, base: string): Promise<number[]> {
  const f = await d.getElementRect((await need(d, 'Sidebar', 5000)).elementId);
  const shot = join(base, 'sidebar.png');
  let c: number[] = [];
  for (const until = Date.now() + 3000; ;) {
    execFileSync('screencapture', ['-x', '-R', [f.x, f.y, f.width, f.height].map(Math.round).join(','), shot]);
    c = mainColour(readFileSync(shot));
    if (isSide(c) || Date.now() > until) return c;
    await sleep(200); // fixed-wait: between two screenshots while the theme is being drawn
  }
}

test('fr_set_02_ac15_anthracite_from_the_footer_survives_a_relaunch', { timeout: 180_000 }, async () => {
  await ready();
  const base = tmp('themes');
  const vault = inboxCopy(base);
  const sup = support(base); // theme: light
  const state = join(sup, 'ui-state.json');
  const before = tree(vault);
  let d: Driver | undefined;
  try {
    const log = join(base, 'perf.jsonl');
    d = await session(testEnv(sup, log, { TEGG_VAULT: vault, TEGG_ROUTE: 'inbox' }));
    assert.ok(await waitMark(log, 'route-ready:inbox'), 'the Inbox is shown');
    assert.equal(isSide(await sidebarColour(d, base)), false, 'setup: the window opens in Light');
    await (await need(d, 'Theme', 5000)).click();
    await (await needMenuItem(d, 'Anthracite', 5000)).click();
    const stored = await waitFile(state, (t) => !!t && JSON.parse(t).theme === 'anthracite', 3000);
    assert.equal(JSON.parse(stored ?? '{}').theme, 'anthracite', 'stored under the Application Support root');
    const now = await sidebarColour(d, base);
    assert.ok(isSide(now), `the window turns Anthracite (the sidebar is rgb(${now}))`);
    await end(d);
    d = undefined;
    assert.equal(JSON.parse(readFileSync(state, 'utf8')).theme, 'anthracite', 'still stored after quitting');

    const log2 = join(base, 'perf2.jsonl');
    d = await session(testEnv(sup, log2, { TEGG_VAULT: vault, TEGG_ROUTE: 'inbox' }));
    assert.ok(await waitMark(log2, 'route-ready:inbox'), 'the Inbox is shown after the relaunch');
    const again = await sidebarColour(d, base);
    assert.ok(isSide(again), `the relaunched window opens in Anthracite (the sidebar is rgb(${again}))`);
    assert.deepEqual(tree(vault), before, 'the vault\'s files are byte-identical');
  } finally {
    await end(d);
    rmSync(base, { recursive: true, force: true });
  }
});
