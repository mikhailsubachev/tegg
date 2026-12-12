// Android v0.14.0 feedback, L1 (Vitest, Node): the pure parts of docs/acceptance/android-menu.md
// - FR-NAV-03 AC-22 (the Menu page is the root): `createHistory().reset(root, then?)` and the route `menu` (contract
//   docs/contracts/android-menu.md §1, §2);
// - FR-NAV-03 AC-23 (Back retraces the tabs): `trailAfter`, `trailBack` of app/ui/src/phone/noteTabs.ts (§5).
// Written from the ACs and the contract only (D-61). Modules load inside the tests and every export is checked first, so
// a missing one is an AssertionError (TS-I1).
import { afterEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(() => { if (hadWindow) g.window = savedWindow; else delete g.window; });

type Entry = { route: unknown; scrollTop: number };
type Hist = {
  push(r: unknown): void; back(): Entry | null; forward(): Entry | null; canBack(): boolean; canForward(): boolean;
  saveScroll(n: number): void; reset(root: unknown, then?: unknown): void;
};
const MENU = { id: 'menu' };
const MAPA = 'note/Pages/Mapa výletu.md';

async function setup() {
  const h = await load('../ui/src/shell/history.ts');
  const r = await load('../ui/src/shell/routes.ts');
  assert.ok(h && typeof h.createHistory === 'function', 'ui/src/shell/history.ts exports createHistory');
  assert.ok(r && typeof r.parseRoute === 'function' && typeof r.routeString === 'function', 'ui/src/shell/routes.ts exports parseRoute and routeString');
  const hist = h!.createHistory() as Hist;
  assert.equal(typeof hist.reset, 'function', 'createHistory() has reset(root, then?) (contract §2)');
  const route = (s: string) => { const x = r!.parseRoute(s); assert.ok(x, `parseRoute(${JSON.stringify(s)})`); return x as unknown; };
  const str = (e: Entry | null) => (e ? (r!.routeString(e.route) as string).normalize('NFC') : null);
  return { hist, route, str };
}

test('fr_nav_03_ac22_menu_is_the_root', async () => {
  const { hist, route, str } = await setup();
  // the landing on the last note: the Menu page is behind it
  hist.reset(MENU, route(MAPA));
  assert.equal(hist.canBack(), true, 'a landing on a note has something behind it');
  assert.equal(hist.canForward(), false, 'and nothing after it');
  assert.equal(str(hist.back()), 'menu', 'Back from the landing: menu');
  assert.equal(hist.canBack(), false, 'the Menu page is the root');
  assert.equal(hist.back(), null, 'nothing before it');
  // the landing on the Menu page: one entry, with or without `then`
  for (const then of [undefined, MENU]) {
    hist.reset(MENU, then);
    assert.equal(hist.canBack(), false, `reset(menu${then ? ', menu' : ''}): only the root`);
    assert.equal(hist.canForward(), false, 'and nothing after it');
  }
  // a tap on Menu drops the trail, the entries after the current one and the old root's scroll position
  hist.saveScroll(240);
  hist.push(route('type/book'));
  hist.push(route('note/Books/Mapa bez severu.md'));
  assert.equal(str(hist.back()), 'type/book', 'setup: Books');
  assert.equal(hist.canForward(), true, 'setup: an entry after it');
  hist.reset(MENU);
  assert.deepEqual([hist.canBack(), hist.canForward()], [false, false], 'Menu starts over: nothing before and nothing after');
  hist.push(route('tags'));
  const root = hist.back();
  assert.equal(str(root), 'menu', 'after a push, Back returns to the new root');
  assert.equal(root?.scrollTop, 0, 'which starts at its top');
  // pushes after a reset behave as before
  hist.push(route('tags'));
  hist.push(route('tags'));
  assert.equal(str(hist.back()), 'menu', 'pushing the shown route again adds no entry');
});

test('fr_nav_03_ac22_menu_is_a_phone_route', async () => {
  const r = await load('../ui/src/shell/routes.ts');
  assert.ok(r && typeof r.parseRoute === 'function', 'ui/src/shell/routes.ts exports parseRoute');
  g.window = { __TEGG_PLATFORM__: 'android' };
  const on = r!.parseRoute('menu');
  assert.equal(on?.id, 'menu', 'on the phone `menu` is a route');
  assert.equal(r!.routeString(on), 'menu', 'written as `menu`');
  // The layout is read once per module load.
  g.window = { __TEGG_PLATFORM__: 'macos' };
  vi.resetModules();
  const mac = await load('../ui/src/shell/routes.ts');
  assert.ok(mac && typeof mac.parseRoute === 'function', 'routes.ts loads on the Mac');
  assert.notEqual(mac!.parseRoute('menu')?.id, 'menu', 'on the Mac `menu` stays unknown');
});

test('fr_nav_03_ac23_back_retraces_tabs', async () => {
  const m = await load('../ui/src/phone/noteTabs.ts');
  assert.ok(m, 'app/ui/src/phone/noteTabs.ts loads');
  for (const n of ['trailAfter', 'trailBack']) assert.equal(typeof m![n], 'function', `noteTabs.ts exports ${n} (contract §5)`);
  const after = m!.trailAfter as (t: readonly string[], from: string, to: string) => string[];
  const back = m!.trailBack as (t: readonly string[]) => { tab: string; trail: string[] } | null;
  assert.equal(back([]), null, 'a fresh note has no step');
  assert.deepEqual(after([], 'note', 'links'), ['note'], 'Note → Links remembers Note');
  assert.deepEqual(after(['note'], 'links', 'links'), ['note'], 'a tap on the selected tab adds no step');
  assert.deepEqual(after([], 'note', 'note'), [], 'nor on a fresh note');
  // Links → Graph → Links, then Back: Graph, Links, Note
  let trail: string[] = [];
  let tab = 'note';
  for (const to of ['links', 'graph', 'links']) { trail = after(trail, tab, to); tab = to; }
  assert.deepEqual(trail, ['note', 'links', 'graph'], 'the trail of Links → Graph → Links');
  const shown: string[] = [];
  for (let step = back(trail); step; step = back(step.trail)) shown.push(step.tab);
  assert.deepEqual(shown, ['graph', 'links', 'note'], 'Back shows Graph, Links, Note, then has nothing left');
  // pure
  const kept = Object.freeze(['note', 'links']) as readonly string[];
  assert.deepEqual(after(kept, 'graph', 'outline'), ['note', 'links', 'graph'], 'trailAfter appends the tab that was left');
  assert.deepEqual(back(kept), { tab: 'links', trail: ['note'] }, 'trailBack takes the last one');
  assert.deepEqual([...kept], ['note', 'links'], 'neither changes its argument');
});
