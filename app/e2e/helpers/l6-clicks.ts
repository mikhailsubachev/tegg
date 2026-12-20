// Clicks for the real-app tests as mouse events at screen coordinates, loaded by helpers/l6-guard.ts in place of the
// `webdriverio` module every test file imports (`await import('webdriverio')`). Its `remote` is webdriverio's, with every
// session's element clicks changed:
// - `element.click()` and `element.doubleClick()` become `macos: click` / `macos: doubleClick` at the element's centre;
// - `macos: click`, `doubleClick`, `rightClick`, `hover` and `scroll` given an `elementId`, and `clickAndDrag` given
//   `sourceElementId` / `destinationElementId`, get the elements' centres instead;
// - a drag whose start or end is outside the window scrolls the page first (`draggable` below);
// - `element.setValue()` becomes a click and a paste: XCTest's typing into an element dies in the same SkyLight call;
// - no mouse button goes down over another app's window (`overTegg` below).
// Why: with Xcode 27.2 on macOS 26.6, XCTest's element click asserts in SkyLight (`SLSGetDisplaysWithRect`, from
// `XCElementSnapshot displayID`) and kills WebDriverAgent for elements inside Tegg's web content (a mind-map node, a
// note's text, the graph), while its coordinate events work (L6 run of 2026-11-01). D-751's helper already clicks at the
// centre where XCTest's click does nothing; this does it for every click, so the copies of that helper in the test files
// behave the same. A test that needs another point passes coordinates itself, which is left as it is.
import * as wdio from 'webdriverio';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { osa } from './osa.ts';
import { basename, dirname, join } from 'node:path';

export * from 'webdriverio';

type Rect = { x: number; y: number; width: number; height: number };
const centre = (r: Rect) => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });

export async function remote(...args: Parameters<typeof wdio.remote>): ReturnType<typeof wdio.remote> {
  const d = await wdio.remote(...args);
  const rect = (id: string): Promise<Rect> => d.getElementRect(id);
  // An element below or above the window's visible part (a paragraph in the middle of a long note) reports a centre
  // outside the window, and a click there lands on whatever is at that point. XCTest's own click scrolled to the
  // element first; this does the same with wheel events over the window's centre, until the centre is inside.
  /** The centre once the element stands still: a page that still scrolls, or a menu being placed, reports an old place. */
  const settled = async (id: string): Promise<{ x: number; y: number }> => {
    let c = centre(await rect(id));
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 80));
      const next = centre(await rect(id));
      if (next.x === c.x && next.y === c.y) break;
      c = next;
    }
    return c;
  };
  const inView = async (id: string): Promise<{ x: number; y: number }> => {
    let c = await settled(id);
    // Menus and the menu bar (menu 53, menu item 54, menu bar 55, menu bar item 56, status item 80) are outside the
    // window by design and never scroll; a wheel event would close an open menu.
    const type = String(await d.getElementAttribute(id, 'elementType').catch(() => ''));
    if (['53', '54', '55', '56', '80'].includes(type)) return c;
    // A switch (40) in Settings reports a frame as tall as its row; the control itself is at the top of it, and a
    // click in the middle of the frame misses it.
    const atTop = async (c0: { x: number; y: number }) => { if (type !== '40') return c0; const r = await rect(id); return r.height > 40 ? { x: c0.x, y: Math.round(r.y + 10) } : c0; };
    const win = await d.$('//XCUIElementTypeWindow').then((w: any) => d.getElementRect(w.elementId)).catch(() => null);
    if (!win) return atTop(c);
    // Only a centre outside the window counts: title-bar and bottom-bar controls are inside it and don't scroll.
    const top = win.y, bottom = win.y + win.height;
    const mid = { x: Math.round(win.x + win.width / 2), y: Math.round(win.y + win.height / 2) };
    const outside = () => c.y < top || c.y > bottom;
    // Text, links and images in a note scroll on until they are clear of the window's header and bottom bar, which cover
    // the first and last part of the page (a link scrolled just inside the edge is clicked through the header). What is
    // well inside from the start, or a header control, never scrolls.
    const inPage = ['42', '43', '48'].includes(type);
    const covered = () => inPage && (c.y < top + 130 || c.y > bottom - 60);
    let sign = -1, stuck = 0;
    // What is not a text, link or image and has to scroll in from outside also has to clear the header.
    const wasOutside = outside();
    const clear = () => (wasOutside ? c.y >= top + 130 && c.y <= bottom - 60 : !covered());
    // Near the top it may be a header control or a page already at its start, where scrolling up does nothing.
    if (!wasOutside && inPage && c.y < top + 130) {
      // A preview open over the middle takes the wheel there (hovering links, FR-LNK-10): then the page's right edge.
      const at = [mid, { x: win.x + win.width - 24, y: mid.y }];
      for (let i = 0, p = 0; i < 6 && p < at.length && c.y < top + 130; i++) {
        await d.execute('macos: scroll', { ...at[p], deltaX: 0, deltaY: 200 });
        await new Promise((r) => setTimeout(r, 250));
        const next = centre(await rect(id));
        if (next.y <= c.y) p++;
        c = next;
      }
      return atTop(c);
    }
    const scrolls = wasOutside || (inPage && c.y > bottom - 60);
    let at = mid;
    for (let i = 0; scrolls && i < 40 && stuck < 2 && (outside() || !clear()); i++) {
      const off = c.y - mid.y;
      const wasInside = !outside();
      await d.execute('macos: scroll', { ...at, deltaX: 0, deltaY: sign * Math.sign(off) * Math.min(Math.abs(off), 400) });
      await new Promise((r) => setTimeout(r, 150));
      const next = await settled(id);
      const moved = Math.abs(next.y - mid.y) < Math.abs(off);
      c = next;
      // A preview open over the middle takes the wheel there: the same scroll once more at the page's right edge.
      if (!moved && at === mid) { at = { x: win.x + win.width - 24, y: mid.y }; continue; }
      // Already inside and at the page's end: that is as far as it goes.
      if (wasInside && !moved) break;
      // Moved away, or didn't move: try the other direction once, then give up (the element doesn't scroll).
      if (!moved) { sign = -sign; stuck++; } else stuck = 0;
    }
    return atTop(c);
  };
  // The elements whose place a test asked for last: a drag given coordinates scrolls by the one under its start point.
  const asked = new Map<string, Rect>();
  d.overwriteCommand('getElementRect' as any, async function (orig: any, id: string) {
    const r = await orig(id);
    asked.delete(id);
    asked.set(id, r);
    if (asked.size > 40) asked.delete(asked.keys().next().value!);
    return r;
  } as any);
  const holds = (r: Rect, p: { x: number; y: number }) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
  /** The start and end of a drag, both inside the window: where one of them is outside it (or under the header), the page
   *  scrolls until the two are around its middle. A drag that can't fit fails instead of reaching the app behind. `end` may
   *  be a rectangle: the drop goes to the point of it nearest to its centre that is in the window. */
  const draggable = async (start: { x: number; y: number }, ref: string | null, end: { x: number; y: number } | Rect): Promise<{ s: { x: number; y: number }; e: { x: number; y: number } }> => {
    const win = await d.$('//XCUIElementTypeWindow').then((w: any) => d.getElementRect(w.elementId));
    const lo = win.y + 130, hi = win.y + win.height - 12;
    const area = 'width' in end ? end : { ...end, width: 0, height: 0 };
    const pad = Math.min(16, area.height / 4);
    let by = 0;
    const s = () => ({ x: start.x, y: start.y + by });
    const e = () => {
      const c = area.y + area.height / 2 + by;
      const y = Math.min(Math.max(c, lo), hi);
      return { x: Math.round(area.x + area.width / 2), y: Math.round(Math.min(Math.max(y, area.y + by + pad), area.y + area.height + by - pad)) };
    };
    const ok = (p: { y: number }) => p.y >= lo && p.y <= hi;
    if (ok(s()) && ok(e())) return { s: s(), e: e() };
    // Two given points: the button goes down clear of the edges and up inside the window. A popover's resize handle near
    // the bottom edge is such a drag, and no scrolling moves it.
    if (area.height === 0 && ok(s()) && area.y >= lo && area.y < win.y + win.height) return { s: s(), e: { x: Math.round(area.x), y: Math.round(area.y) } };
    // Two given points inside the window and no element there: the window's own title bar (FR-UX-01 AC-2 drags the window).
    const inside = (p: { x: number; y: number }) => p.x > win.x && p.x < win.x + win.width && p.y > win.y && p.y < win.y + win.height;
    if (!ref && area.height === 0 && inside(start) && inside(area)) return { s: s(), e: { x: Math.round(area.x), y: Math.round(area.y) } };
    if (!ref) throw new Error(`a drag from ${start.x},${start.y} starts or ends outside the window, and no element there can be scrolled`);
    const y0 = (await rect(ref)).y;
    const mid = { x: Math.round(win.x + win.width / 2), y: Math.round(win.y + win.height / 2) };
    // The end point nearest to the start, so a tall target needs no more room than it has to.
    const near = Math.min(Math.max(start.y, area.y + pad), area.y + area.height - pad);
    const want = (lo + hi) / 2 - (start.y + near) / 2;
    for (let i = 0; i < 20 && Math.abs(want - by) > 20; i++) {
      const was = by;
      await d.execute('macos: scroll', { ...mid, deltaX: 0, deltaY: Math.sign(want - by) * Math.min(Math.abs(want - by), 400) });
      await new Promise((r) => setTimeout(r, 200));
      by = (await rect(ref)).y - y0;
      if (Math.abs(by - was) < 2) break;
    }
    if (!ok(s()) || !ok(e())) throw new Error(`a drag from y ${s().y} to y ${e().y} doesn't fit into the window (${lo}…${hi})`);
    return { s: s(), e: e() };
  };
  /** A mouse button never goes down over another app: the topmost ordinary window at the point has to be the test app's
   *  (its menus lie above, the menu bar at the top of the screen). A menu that opens past the window's edge, or an element
   *  that is scrolled away, fails the test here; before, the click reached the app behind Tegg. */
  const overTegg = (p: { x: number; y: number }) => {
    if (p.y < 40) return;
    const js = `ObjC.import('CoreGraphics'); ObjC.import('AppKit');
      const l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0)));
      const own = ObjC.deepUnwrap($.NSRunningApplication.runningApplicationsWithBundleIdentifier('app.tegg.desktop').valueForKey('processIdentifier')) || [];
      const at = l.filter((w) => { const b = w.kCGWindowBounds; return ${p.x} >= b.X && ${p.x} <= b.X + b.Width && ${p.y} >= b.Y && ${p.y} <= b.Y + b.Height && w.kCGWindowAlpha > 0; })
        .filter((w) => own.includes(w.kCGWindowOwnerPID) || w.kCGWindowLayer === 0)[0];
      !at ? 'the desktop' : own.includes(at.kCGWindowOwnerPID) ? 'ok' : at.kCGWindowOwnerName;`;
    const over = execFileSync('osascript', ['-l', 'JavaScript', '-e', js], { encoding: 'utf8', timeout: 10_000 }).trim();
    if (over !== 'ok') throw new Error(`a click at ${p.x},${p.y} would reach ${over}, not Tegg: the element is outside the window there`);
  };
  /** TEGG_L6_DUMP: what was clicked or hovered, where and when. */
  const note = async (what: string, id: string | null, p: { x: number; y: number }) => {
    const dir = process.env.TEGG_L6_DUMP;
    if (!dir) return;
    const of = async (n: string) => (id ? String(await d.getElementAttribute(id, n).catch(() => '')) : '');
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'clicks.log'), `${new Date().toISOString()} ${what} ${p.x},${p.y} type=${await of('elementType')} ${JSON.stringify((await of('label')) || (await of('title')))}\n`);
  };
  let dumps = 0;
  for (const [command, script] of [['click', 'macos: click'], ['doubleClick', 'macos: doubleClick']] as const) {
    d.overwriteCommand(command, async function (this: any) {
      const p = await inView(this.elementId);
      overTegg(p);
      await note(command, this.elementId, p);
      await d.execute(script, p);
    } as any, { attachToElement: true });
  }
  d.overwriteCommand('setValue', async function (this: any, _orig: any, value: any) {
    const p = await inView(this.elementId);
    overTegg(p);
    await d.execute('macos: click', p);
    execFileSync('pbcopy', { input: String(value), env: { ...process.env, LANG: 'en_US.UTF-8' } });
    osa('tell application "System Events" to key code 0 using {command down}', 'delay 0.1', 'tell application "System Events" to key code 9 using {command down}');
    await new Promise((r) => setTimeout(r, 200));
  } as any, { attachToElement: true });
  d.overwriteCommand('execute', async function (orig: any, script: any, ...rest: any[]) {
    const a = rest[0];
    // TEGG_L6_DUMP=<dir>: what the app showed at the end of each session (a failed test ends its session right away):
    // the accessibility tree of the test app. No screenshot: it would hold the whole desktop.
    if (script === 'macos: terminateApp' && process.env.TEGG_L6_DUMP) {
      const env = ((args[0] as any)?.capabilities?.['appium:environment'] ?? {}) as Record<string, string>;
      const name = `${Date.now()}-${basename(dirname(env.TEGG_APP_SUPPORT ?? 'app'))}-${++dumps}`;
      const cap = <T>(p: Promise<T>) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), 60_000).unref())]).catch(() => null);
      mkdirSync(process.env.TEGG_L6_DUMP, { recursive: true });
      const xml = await cap(d.getPageSource());
      if (xml) writeFileSync(join(process.env.TEGG_L6_DUMP, `${name}.xml`), xml);
    }
    if (typeof script === 'string' && a && typeof a === 'object') {
      // `macos: hover` brings the app under test to the front, which a pointer moving over a window never does
      // (the capture confirmation panel must not take the focus, FR-CAP-01 AC-13). A hover is plain mouse-moved
      // events from CoreGraphics, a few points apart so the page sees the pointer move.
      if (script === 'macos: hover') {
        const to = typeof a.elementId === 'string' ? await inView(a.elementId) : { x: Number(a.x), y: Number(a.y) };
        if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) throw new Error(`macos: hover needs an element or a point: ${JSON.stringify(a)}`);
        await note('hover', typeof a.elementId === 'string' ? a.elementId : null, to);
        const js = `ObjC.import('CoreGraphics'); for (const dx of [-6, -4, -2, 0]) { const e = $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, {x: ${to.x} + dx, y: ${to.y}}, 0); $.CGEventPost($.kCGHIDEventTap, e); delay(0.03); }`;
        execFileSync('osascript', ['-l', 'JavaScript', '-e', js], { timeout: 10_000 });
        return null;
      }
      if (/^macos: (click|doubleClick|rightClick|hover|scroll)$/.test(script) && typeof a.elementId === 'string') {
        const { elementId, ...other } = a;
        const p = script === 'macos: scroll' ? centre(await rect(elementId)) : await inView(elementId);
        if (script !== 'macos: scroll') overTegg(p);
        return orig(script, { ...other, ...p });
      }
      if (script === 'macos: clickAndDrag' && typeof a.sourceElementId === 'string' && typeof a.destinationElementId === 'string') {
        const { sourceElementId, destinationElementId, ...other } = a;
        const { s, e } = await draggable(centre(await rect(sourceElementId)), sourceElementId, await rect(destinationElementId));
        overTegg(s);
        return orig(script, { ...other, startX: s.x, startY: s.y, endX: e.x, endY: e.y });
      }
      if (script === 'macos: clickAndDrag' && typeof a.startX === 'number') {
        const { startX, startY, endX, endY, ...other } = a;
        const ref = [...asked].reverse().find(([, r]) => holds(r, { x: startX, y: startY }))?.[0] ?? null;
        const { s, e } = await draggable({ x: startX, y: startY }, ref, { x: endX, y: endY });
        overTegg(s);
        return orig(script, { ...other, startX: s.x, startY: s.y, endX: e.x, endY: e.y });
      }
    }
    return orig(script, ...rest);
  } as any);
  return d;
}
