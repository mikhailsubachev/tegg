// The vault's tags for every surface (docs/contracts/ms4-tags.md §3, §6.2): one `index_tags` answer, re-read on
// `vault:changed` (debounced 200 ms). Colours, display names and Tag file paths come from here.
import { useEffect, useState, type CSSProperties } from 'react';
import { tagChipStyle } from '../theme/tagChip';
import { events, ipc } from '../ipc/client';
import type { TagRowDto } from '../ipc/types';
import { tagKey } from './keys';

let rows: TagRowDto[] = [];
let loaded = false;
const subs = new Set<(r: TagRowDto[]) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function publish(next: TagRowDto[]) {
  rows = next;
  loaded = true;
  for (const f of subs) f(rows);
  applyColours(rows);
}

/** The newest request still out. */
let flight: Promise<TagRowDto[]> | null = null;
/** Reads are numbered as they start; one that answers after a later one has been published is dropped, so rows never
 *  go back in time. */
let started = 0;
let shown = 0;

/** A fresh read (after a change): always asks the core, and answers with its own read. D-2801, issue 189: a read that a
 *  later one overtakes still publishes if nothing newer has, and its caller (a job's `finished`, which then opens the
 *  renamed tag) doesn't wait for the later read: under a burst of `vault:changed` reads each new one would otherwise
 *  postpone it again. */
export function refreshTags(): Promise<TagRowDto[]> {
  const seq = ++started;
  const mine: Promise<TagRowDto[]> = ipc.tags().then(
    (r) => {
      if (flight === mine) flight = null;
      if (seq > shown) { shown = seq; publish(r); }
      return r;
    },
    () => { if (flight === mine) flight = null; return rows; },
  );
  flight = mine;
  return mine;
}

/** The first load (bug 112h): every surface mounted before the first answer shares one read. */
export function loadTags(): Promise<TagRowDto[]> {
  if (loaded) return Promise.resolve(rows);
  return flight ?? refreshTags();
}

function listen() {
  if (listening) return;
  listening = true;
  // One change-driven read at a time: a change while one is out reads once more after it (a burst of changes, e.g. an
  // import's batches, doesn't queue a read per change; the last change is always read).
  let waiting = false;
  const run = () => {
    const out = flight;
    if (!out) { void refreshTags(); return; }
    if (waiting) return;
    waiting = true;
    void out.finally(() => { waiting = false; run(); });
  };
  const later = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; run(); }, 200);
  };
  void events.changed(later).catch(() => {});
  // The end of indexing: the counts read while it ran were partial (bug v0.70; no `vault:changed` for it).
  void events.progress((p) => { if (p.state === 'done') later(); }).catch(() => {});
}

/** For a surface or vault that wants fresh tags on open: the shared first load before any answer, a fresh read after. */
export function syncTags(): Promise<TagRowDto[]> {
  return loaded ? refreshTags() : loadTags();
}

/** The current rows (empty before the first answer). */
export function tagRows(): TagRowDto[] {
  return rows;
}

export function useTags(): TagRowDto[] {
  const [r, setR] = useState<TagRowDto[]>(rows);
  useEffect(() => {
    subs.add(setR);
    listen();
    if (!loaded) void loadTags();
    else setR(rows);
    return () => { subs.delete(setR); };
  }, []);
  return r;
}

/** The colour of a tag by name or key (D-707), or null. */
export function colourOf(nameOrKey: string): string | null {
  const k = tagKey(nameOrKey);
  return rows.find((r) => r.key === k)?.color ?? null;
}

/** The tag a Tag file belongs to (D-692): winners and losers. */
export function tagOfFile(path: string): string | null {
  const p = path.normalize('NFC');
  const r = rows.find((x) => x.file?.path.normalize('NFC') === p || x.losers.some((l) => l.normalize('NFC') === p));
  return r ? r.key : null;
}

/** Inline `#tags` in the editor and the read view carry `data-tag-key`; one style sheet colours them (D-709). */
function applyColours(list: TagRowDto[]) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('tegg-tag-colours') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'tegg-tag-colours';
    document.head.appendChild(el);
  }
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  el.textContent = list
    .filter((r) => r.color)
    .map((r) => `[data-tag-key="${esc(r.key)}"]{background:var(--type-${r.color}-bg) !important;color:var(--type-${r.color}) !important}`)
    .join('\n');
}

/** D-709, D-711: a tag's display name and chip style by name or key, re-rendering when the tags change. */
export function useTagLook(): (nameOrKey: string) => { name: string; style: CSSProperties } {
  const list = useTags();
  return (n: string) => {
    const r = list.find((x) => x.key === tagKey(n));
    return { name: r?.name ?? n.replace(/^#/, '').normalize('NFC'), style: tagChipStyle(r?.color) };
  };
}
