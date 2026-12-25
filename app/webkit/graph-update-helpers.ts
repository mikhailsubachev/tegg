// FR-GRP-01 AC-106 (docs/acceptance/graph-clusters.md; D-3594; docs/contracts/v1-graph.md §6, §15.7): a recorder of what a
// graph shows in every frame, for the L5 and L5p tests of an update that takes long. It runs inside the page: it reads
// each frame just before it is painted, after every animation-frame callback of the app (a ResizeObserver on a probe that
// changes its size every frame), and has a MutationObserver for loading elements that come and go between two frames. All times are
// the page's `Date.now()`, the clock of the fake core's `calls()[].at`; the tests run in real time.
// Written from the AC and the contract only (D-61).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { atDepth, eventually, must, nfc, type FakeCoreHandle } from './graph-helpers';

/** The AC's answer time. */
export const SLOW = 1500;
/** For (2): room for the press and its preview before the answer, also on a busy machine. */
const SLOWER = 6000;
/** The new note of the AC: linked to Plán čtvrtletí, which every graph of these tests draws. */
export const NOVA = nfc('Pages/Nová zastávka.md');
const NOVA_TEXT = '---\nid: 01JBGC0000000000000000R106\ntype: page\ntitle: Nová zastávka\n---\nViz [[Plán čtvrtletí]].\n';
/** Generous: the AC states no upper limit, and the machine can be busy. */
const LONG = 20_000;

export type Core = Pick<FakeCoreHandle, 'calls' | 'setFile' | 'graphDelay' | 'graphNotReady' | 'emit'>;
export type Cmd = 'graph_neighbourhood' | 'graph_vault';
/** What the canvas showed from `t` until the next entry: the drawn node keys (nodes whose mark has a box), the selected
 *  ones, and the loading elements in the DOM (`skeleton`, `status`). */
export type Shot = { t: number; keys: string[]; selected: string[]; loading: string[] };
export type Rec = { frames: number[]; shots: Shot[]; loads: { t: number; kind: string }[] };

/** The keys from Plán that are only drawn at depth `d`. */
export const onlyAt = (d: number) => atDepth(d).filter((k) => !atDepth(d - 1).includes(k));

/** Starts recording; returns once a frame with exactly the nodes `want` is recorded. */
export async function startRecorder(page: Page, want: string[]): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    const rec = { frames: [] as number[], shots: [] as any[], loads: [] as { t: number; kind: string }[] };
    w.__update = rec;
    const loading = () => {
      const out: string[] = [];
      if (document.querySelector('[data-graph-skeleton]')) out.push('skeleton');
      const texts = [...document.querySelectorAll('[role="status"]')].filter((e) => {
        const t = e.textContent ?? '';
        return t.includes('Building the graph…') || (t.includes('Loading…') && !!e.closest('[role="tabpanel"]'));
      });
      if (texts.length) out.push('status');
      return out;
    };
    new MutationObserver(() => { for (const kind of loading()) rec.loads.push({ t: Date.now(), kind }); })
      .observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    let last = '';
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    let wide = false;
    const tick = () => { requestAnimationFrame(tick); wide = !wide; probe.style.width = wide ? '2px' : '1px'; };
    new ResizeObserver(() => {
      const t = Date.now(), keys: string[] = [], selected: string[] = [];
      for (const g of document.querySelectorAll('[data-graph-node]')) {
        const mark = g.querySelector('[data-node-mark]'), r = mark?.getBoundingClientRect();
        if (!mark || !r || r.width === 0 || r.height === 0 || getComputedStyle(mark).visibility === 'hidden') continue;
        const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
        keys.push(k);
        if (g.getAttribute('data-selected') === 'true') selected.push(k);
      }
      const shot = { keys: keys.sort(), selected: selected.sort(), loading: loading() };
      rec.frames.push(t);
      const sig = JSON.stringify(shot);
      if (sig !== last) { last = sig; rec.shots.push({ t, ...shot }); }
    }).observe(probe);
    requestAnimationFrame(tick);
  });
  const r = await eventually(() => read(page), (x) => x.shots.length > 0, LONG);
  assert.deepEqual(r.shots[r.shots.length - 1]?.keys, want.map(nfc).sort(), 'setup: the recorder sees every node of the graph at rest');
  assert.deepEqual(r.loads, [], 'setup: no loading element at rest');
}
/** The recording so far. It lives in the page, so a reload loses it. */
export async function read(page: Page): Promise<Rec> {
  const r = await page.evaluate(() => (window as any).__update ?? null) as Rec | null;
  assert.ok(r, 'the page was not reloaded: its recorder is still there');
  return r!;
}
/** Waits until the recorder has a frame at or after `t`. */
export async function recordedPast(page: Page, t: number): Promise<void> {
  const r = await eventually(() => read(page), (x) => (x.frames[x.frames.length - 1] ?? 0) >= t, LONG);
  assert.ok((r.frames[r.frames.length - 1] ?? 0) >= t, 'the recorder keeps recording frames');
}
/** Waits until a frame fits `ok`; returns the whole recording. */
export async function recorded(page: Page, ok: (s: Shot) => boolean, what: string): Promise<Rec> {
  const r = await eventually(() => read(page), (x) => x.shots.some(ok), LONG);
  assert.ok(r.shots.some(ok), what);
  return r;
}
export const now = (page: Page) => page.evaluate(() => Date.now());

/** Another program writes the new note; returns the time just before the write. */
export async function writeNova(page: Page, core: Core): Promise<number> {
  const t = await now(page);
  await core.setFile(NOVA, NOVA_TEXT);
  return t;
}
type Call = { at: number; ok?: boolean; endAt?: number };
/** The first graph request sent at or after `t` (and that fits `ok`). */
export async function requestFrom(core: Core, cmd: Cmd, t: number, what: string, ok: (c: Call) => boolean = () => true): Promise<Call> {
  const find = async () => ((await core.calls()) as unknown as (Call & { cmd: string })[]).find((c) => c.cmd === cmd && c.at >= t && ok(c)) ?? null;
  const c = await eventually(find, (x) => x !== null, LONG);
  assert.ok(c, what);
  return c!;
}

const has = (k: string) => (s: Shot) => s.keys.includes(k);
/** The shots on screen between two times: the one that was up at `from`, and every later one before `to`. */
function during(r: Rec, from: number, to: number): Shot[] {
  return r.shots.filter((s, i) => s.t < to && (r.shots[i + 1]?.t ?? Infinity) > from);
}
/** (1), (3): from the write at `t0` until the new note is drawn every node of `old` is in every frame and no loading
 *  element appears; the note's answer was sent for at `asked` and took `SLOW` ms; then the new graph replaces the old. */
export async function assertStayed(page: Page, what: string, old: string[], t0: number, asked: number): Promise<void> {
  const r = await recorded(page, has(NOVA), `${what}: the new note is drawn`);
  const first = r.shots.find(has(NOVA))!, before = during(r, t0, first.t);
  // The recorder was live, and the answer was slow: otherwise the rest would say nothing.
  assert.ok(first.t - asked >= SLOW - 50, `${what}: the new note comes with the slow answer, ${SLOW} ms after its request (${first.t - asked} ms)`);
  const frames = r.frames.filter((t) => t >= t0 && t < first.t).length;
  assert.ok(before.length > 0 && frames >= 10, `${what}: frames were recorded while the update ran (${frames})`);
  const gone = before.map((s) => ({ s, n: old.filter((k) => !s.keys.includes(nfc(k))).length })).filter((x) => x.n > 0)
    .map(({ s, n }) => `${Math.max(0, s.t - t0)} ms after the write: ${n} of ${old.length} nodes are gone`);
  assert.deepEqual(gone, [], `${what}: every node drawn before is in the DOM in every frame until the new note is drawn`);
  await settledWith(page, what, [...old, NOVA]);
  const end = await read(page);
  const loads = [...end.loads, ...end.shots.flatMap((s) => s.loading.map((kind) => ({ t: s.t, kind })))].filter((l) => l.t >= t0);
  assert.deepEqual([...new Set(loads.map((l) => l.kind))], [], `${what}: no loading element at any time (first ${loads.length ? Math.min(...loads.map((l) => l.t)) - t0 : '-'} ms after the write)`);
}
/** The canvas ends with exactly the nodes `want`, drawn once each. */
export async function settledWith(page: Page, what: string, want: string[]): Promise<void> {
  const keys = want.map(nfc).sort(), same = (s?: Shot) => JSON.stringify(s?.keys) === JSON.stringify(keys);
  const r = await eventually(() => read(page), (x) => same(x.shots[x.shots.length - 1]), LONG);
  assert.deepEqual(r.shots[r.shots.length - 1].keys, keys, `${what}: the new graph replaces the old one`);
}
/** (4): the loading state comes no earlier than 300 ms (± 1 frame) after the request of the other depth or filter, sent at
 *  `asked`, and is in every frame from then until the last request's answer arrives, `SLOW` ms after it was sent; the graph
 *  asked for (`drawn`) comes with that answer. */
export async function assertLoadedUntil(v: UpdateView, what: string, asked: number, drawn: (s: Shot) => boolean): Promise<Rec> {
  const { page } = v;
  const r = await recorded(page, (s) => s.t >= asked && drawn(s), `${what}: the graph asked for is drawn`);
  const there = r.shots.find((s) => s.t >= asked && drawn(s))!.t;
  const sent = ((await v.core.calls()) as unknown as (Call & { cmd: string })[]).filter((c) => c.cmd === v.cmd && c.at >= asked && c.at < there).map((c) => c.at);
  const end = Math.max(...sent) + SLOW - 50;
  assert.ok(there >= end, `${what}: the graph asked for comes with the last request's answer (${there - Math.max(...sent)} ms after it)`);
  const seen = r.loads.filter((l) => l.t < end).map((l) => l.t).concat(r.shots.filter((s) => s.loading.length > 0 && s.t < end).map((s) => s.t));
  assert.ok(seen.length > 0, `${what}: the loading state shows before the answer (due ${end - asked} ms after the choice's request)`);
  const start = Math.min(...seen);
  assert.ok(start - asked >= 300 - 17, `${what}: it shows no earlier than 300 ms after the request (± 1 frame): ${start - asked} ms`);
  const shown = r.shots.find((s) => s.t >= start && s.loading.length > 0);
  assert.ok(shown && shown.t < end, `${what}: a frame with the loading state`);
  const shots = during(r, shown!.t, end), upTo = (i: number) => shots[i + 1]?.t ?? end;
  const without = shots.flatMap((s, i) => (s.loading.length > 0 ? [] : [`${s.t - asked} ms after the request: ${s.keys.length} nodes and no loading state, in ${r.frames.filter((t) => t >= s.t && t < upTo(i)).length} frames`]));
  assert.deepEqual(without, [], `${what}: the loading state stays until the answer arrives`);
  return r;
}

export type UpdateView = {
  page: Page; core: Core; cmd: Cmd;
  /** The nodes drawn at rest. */
  old: string[];
};
/** The graph is drawn and at rest: from here the core answers after `SLOW` ms, and the recorder runs. */
export async function slowFromHere(v: UpdateView, ms = SLOW): Promise<void> {
  await startRecorder(v.page, v.old);
  await v.core.graphDelay(ms);
}

// ------------------------------------------------------------------------------------------------ the AC's points

/** (2) `press` on Rozpočet while the update runs selects it, and `previewed` says that its preview is open. */
export async function pressSelects(v: UpdateView, k: string, press: () => Promise<void>, previewed: () => Promise<unknown>): Promise<void> {
  await slowFromHere(v, SLOWER);
  const t0 = await writeNova(v.page, v.core);
  const asked = await requestFrom(v.core, v.cmd, t0, '(2) the write is followed by a request');
  // Past the 300 ms after which a loading state would show, and long before the answer.
  await recordedPast(v.page, asked.at + 400);
  await press();
  await previewed();
  assert.ok(await now(v.page) < asked.at + SLOWER - 100, 'setup: the press and its preview came before the answer');
  const r = await recorded(v.page, has(NOVA), '(2) the new note is drawn');
  const drawn = r.shots.find(has(NOVA))!.t;
  assert.deepEqual(r.shots.find((s) => s.t >= asked.at && s.t < drawn && s.selected.length > 0)?.selected, [k], '(2) the node is selected while the update runs');
}

/** (1) a new note linked to a drawn one. */
export async function newNoteStays(v: UpdateView): Promise<void> {
  await slowFromHere(v);
  const t0 = await writeNova(v.page, v.core);
  const asked = await requestFrom(v.core, v.cmd, t0, '(1) the write is followed by a request');
  await assertStayed(v.page, '(1)', v.old, t0, asked.at);
}
/** (3) the core reports `NotReady` for the update. */
export async function notReadyStays(v: UpdateView): Promise<void> {
  await slowFromHere(v);
  await v.core.graphNotReady(true);
  const t0 = await writeNova(v.page, v.core);
  const refused = await requestFrom(v.core, v.cmd, t0, '(3) the update\'s request is answered NotReady', (c) => c.ok === false);
  // The index takes longer than the 300 ms after which a loading state would show.
  await recordedPast(v.page, refused.at + 1000);
  assert.equal((await read(v.page)).shots.some(has(NOVA)), false, '(3) the new note is not drawn while the index is not ready');
  const ready = await now(v.page);
  await v.core.graphNotReady(false);
  await v.core.emit('index:progress', { done: 26, total: 26, state: 'done' });
  const asked = await requestFrom(v.core, v.cmd, ready, '(3) `done` is followed by a new request');
  await assertStayed(v.page, '(3)', v.old, t0, asked.at);
}
export type Other = {
  /** The control that asks for the other depth or filter with one click. */
  control: () => Locator;
  /** The nodes of that graph, without the new note. */
  next: string[];
  /** A frame that shows that graph and not the one before. */
  drawn: (s: Shot) => boolean;
};
/** (4) another depth (or filter) chosen while an update runs. */
export async function otherWhileUpdating(v: UpdateView, o: Other): Promise<void> {
  await slowFromHere(v);
  const t0 = await writeNova(v.page, v.core);
  const update = await requestFrom(v.core, v.cmd, t0, 'setup: the update\'s request');
  const t1 = await now(v.page);
  await (await must(o.control(), 'the control')).click();
  const asked = await requestFrom(v.core, v.cmd, t1, '(4) the choice sends a request');
  assert.ok(asked.at - update.at < SLOW, `setup: the choice is made while the update runs (${asked.at - update.at} ms after its request)`);
  await assertLoadedUntil(v, '(4)', asked.at, o.drawn);
  await settledWith(v.page, '(4)', [...o.next, NOVA]);
}
/** (4) an update that arrives while the answer for another depth (or filter) is awaited, once the loading state shows. */
export async function updateWhileLoading(v: UpdateView, o: Other): Promise<void> {
  await slowFromHere(v);
  const t1 = await now(v.page);
  await (await must(o.control(), 'the control')).click();
  const asked = await requestFrom(v.core, v.cmd, t1, '(4) the choice sends a request');
  await recorded(v.page, (s) => s.t >= asked.at && s.loading.length > 0, '(4) the loading state shows for the choice');
  const t0 = await writeNova(v.page, v.core);
  const update = await requestFrom(v.core, v.cmd, t0, '(4) the write is followed by a request');
  assert.ok(update.at - asked.at < SLOW, `setup: the update arrives while the choice's answer is awaited (${update.at - asked.at} ms after its request)`);
  await assertLoadedUntil(v, '(4)', asked.at, o.drawn);
  await settledWith(v.page, '(4)', [...o.next, NOVA]);
}
/** (4) the same before the loading state shows. A write is followed by its request 300 ms later (v1-graph §6), so the
 *  choice comes between the two, timed inside the page. */
export async function updateBeforeLoading(v: UpdateView, o: Other): Promise<void> {
  await slowFromHere(v);
  const control = await must(o.control(), 'the control');
  const t1 = await control.evaluate(async (el, [path, text]) => {
    await (window as any).__teggFake.setFile(path, text);
    await new Promise((r) => setTimeout(r, 150)); // fixed-wait: inside the 300 ms between a write and its request
    const t = Date.now();
    (el as HTMLElement).click();
    return t;
  }, [NOVA, NOVA_TEXT] as const);
  const asked = await requestFrom(v.core, v.cmd, t1, '(4) the choice sends a request');
  const update = await requestFrom(v.core, v.cmd, asked.at + 1, '(4) the update sends its own request after the choice\'s');
  assert.ok(update.at - asked.at < 300, `setup: the update is sent before the loading state is due (${update.at - asked.at} ms after the choice's request)`);
  await assertLoadedUntil(v, '(4)', asked.at, o.drawn);
  await settledWith(v.page, '(4)', [...o.next, NOVA]);
}
