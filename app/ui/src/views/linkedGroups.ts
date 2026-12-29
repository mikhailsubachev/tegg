// Part seven (docs/contracts/v1-views.md §62.4, §68; R277; D-3453, D-3454, D-3472, D-3473): the TS twin of the core's
// `group_linked`, used by the fake core and tied to it by the L3 corpus tests/fixtures/queries-files/expected-linked-groups.json.
// An item's lane objects are its resolved link targets (the `links_to` set), each once, kept when the target is an indexed
// object outside `_templates/` and `.trash/`, isn't the item itself and is of the grouping's type. An Image or PDF
// item is also in the lane of each object that embeds it or links to it (D-3604), by the same rules. One lane per object,
// ordered by title (the collator), ties by NFC path bytes; items with no kept target go to `none`, last, only with cards.
// No drops (D-3455), no excluded lanes, no `lane_order` (D-3473). Pure (AR-03).
import type { LaneDto } from '../ipc/queries';

/** A row of the run, in the run's order; `links` are the resolved target paths (or `{ path }` link targets). */
export type LinkedRow = { path: string; links: readonly (string | { path?: string | null } | null)[] };
/** An object of the vault (the lane objects' titles and types; `links`: its resolved target paths, for D-3604). */
export type LinkedObject = { path: string; title: string; type: string; trashed?: boolean; template?: boolean; links?: readonly string[] };

const nfc = (s: string) => s.normalize('NFC');
const bytes = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const outside = (p: string) => p.startsWith('.trash/') || p.startsWith('_templates/');

/** D-184: the stem when it is unique among `paths` (case-insensitive), else the path without `.md`. */
export function linkTextOf(path: string, paths: readonly string[]): string {
  const stemOf = (x: string) => (x.split('/').pop() ?? x).replace(/\.md$/i, '');
  const stem = stemOf(path);
  const same = paths.filter((x) => stemOf(x).toLowerCase() === stem.toLowerCase());
  return same.length <= 1 ? stem : path.replace(/\.md$/i, '');
}

/** §62.4: the lanes of a grouping by the linked type `typeKey` over `rows` (cards index `rows`). */
export function linkedLanes(rows: readonly LinkedRow[], typeKey: string, objects: readonly LinkedObject[], collator: Intl.Collator): LaneDto[] {
  const key = nfc(typeKey);
  const byPath = new Map<string, LinkedObject>();
  for (const o of objects) byPath.set(nfc(o.path), o);
  const live = [...byPath.entries()].filter(([p, o]) => !o.trashed && !o.template && !outside(p)).map(([p]) => p);
  const lanes = new Map<string, LaneDto>();
  const none: LaneDto = { id: 'none', kind: 'none', value: null, label: '', color: null, target: null, excluded: false, dropTarget: false, cards: [], days: [], doneWithin: null, current: false };
  const isMedia = (p: string) => ['image', 'pdf'].includes(nfc(byPath.get(p)?.type ?? ''));
  // D-3604: the objects of the lanes' type that use each media object.
  const users = new Map<string, string[]>();
  if (rows.some((r) => isMedia(nfc(r.path)))) {
    for (const [from, o] of byPath) {
      if (nfc(o.type) !== key) continue;
      for (const l of o.links ?? []) users.set(nfc(l), [...(users.get(nfc(l)) ?? []), from]);
    }
  }
  rows.forEach((r, row) => {
    const self = nfc(r.path);
    const kept = new Set<string>();
    for (const l of [...(r.links ?? []), ...(isMedia(self) ? users.get(self) ?? [] : [])]) {
      const raw = typeof l === 'string' ? l : l?.path ?? null;
      if (!raw) continue;
      const p = nfc(raw);
      if (p === self || outside(p) || kept.has(p)) continue;
      const o = byPath.get(p);
      if (!o || o.trashed || o.template || nfc(o.type) !== key) continue;
      kept.add(p);
    }
    if (!kept.size) { none.cards.push({ row, raw: [] }); return; }
    for (const p of kept) {
      let lane = lanes.get(p);
      if (!lane) {
        lane = {
          id: `linked:${p}`, kind: 'linked', value: `[[${linkTextOf(p, live)}]]`, label: nfc(byPath.get(p)!.title), color: null, target: p,
          excluded: false, dropTarget: false, cards: [], days: [], doneWithin: null, current: false,
        };
        lanes.set(p, lane);
      }
      lane.cards.push({ row, raw: [] });
    }
  });
  const out = [...lanes.values()].sort((a, b) => collator.compare(a.label, b.label) || bytes(a.target!, b.target!));
  if (none.cards.length) out.push(none);
  return out;
}
