// Part seven §62.4, §68 (docs/contracts/v1-views.md; ACs views.md part eight, R277; D-3453, D-3454, D-3472, D-3473): the
// TS twin of the core's `group_linked` for the fake core, tied to it by the L3 corpus
// tests/fixtures/queries-files/expected-linked-groups.json. One lane per object of the grouping's type that a row links to
// (the `links_to` set: resolved link targets, never tags), each target once per row; no lane for the row itself, for an
// object in `_templates/` or `.trash/`, or for a link that resolves to no object (a day without a Daily Note file
// included). Lanes by the title's collation, ties by NFC path (code points = UTF-8 bytes); `none` last when it has cards.
// No drops, no excluded lanes, `lane_order` not applied. Cards in the rows' order.
import type { LaneDto } from '../ipc/queries';

/** A run's row: its path, title, matched type key and the paths its links resolve to (in file order, repeats allowed). */
export type LinkedRow = { path: string; title: string; type: string; links: string[] };
/** An indexed object: path, title, matched type key; `trashed` / `template` when it is in `.trash/` / `_templates/`. */
export type LinkedObject = { path: string; title: string; type: string; trashed?: boolean; template?: boolean };

const nfc = (s: string) => s.normalize('NFC');

/** Code-point order (the core compares NFC paths by UTF-8 bytes, which is the same order). */
function byCodePoints(a: string, b: string): number {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (d) return d;
  }
  return x.length - y.length;
}

const stemOf = (p: string) => {
  const n = p.slice(p.lastIndexOf('/') + 1);
  return n.endsWith('.md') ? n.slice(0, -3) : n;
};

/** The core's `link_text`: the file stem, or the path without `.md` when another object has the same stem (case-folded). */
function linkText(path: string, paths: string[]): string {
  const stem = stemOf(path);
  const same = paths.filter((p) => stemOf(p).toLowerCase() === stem.toLowerCase()).length;
  return same <= 1 ? stem : path.endsWith('.md') ? path.slice(0, -3) : path;
}

const outside = (p: string) => p.startsWith('_templates/') || p.startsWith('.trash/');

/** The lanes of a grouping by `Linked: <typeKey>` over `rows` (the run's order). */
export function linkedLanes(rows: LinkedRow[], typeKey: string, objects: LinkedObject[], collator: Intl.Collator): LaneDto[] {
  const key = nfc(typeKey.trim());
  const byPath = new Map<string, LinkedObject>();
  for (const o of objects) byPath.set(nfc(o.path), o);
  const allPaths = objects.map((o) => nfc(o.path));
  const lanes = new Map<string, { title: string; lane: LaneDto }>();
  const none: LaneDto['cards'] = [];
  rows.forEach((r, row) => {
    const me = nfc(r.path);
    const seen = new Set<string>();
    let kept = false;
    for (const raw of r.links) {
      const p = nfc(raw);
      if (p === me || outside(p) || seen.has(p)) continue;
      seen.add(p);
      const t = byPath.get(p);
      if (!t || t.trashed || t.template || nfc(t.type) !== key) continue;
      let l = lanes.get(p);
      if (!l) {
        const title = nfc(t.title);
        l = {
          title,
          lane: {
            id: `linked:${p}`, kind: 'linked', value: `[[${linkText(p, allPaths)}]]`, label: title, color: null, target: p,
            excluded: false, dropTarget: false, cards: [], days: [], doneWithin: null, current: false,
          },
        };
        lanes.set(p, l);
      }
      l.lane.cards.push({ row, raw: [] });
      kept = true;
    }
    if (!kept) none.push({ row, raw: [] });
  });
  const out = [...lanes.values()]
    .sort((a, b) => collator.compare(a.title, b.title) || byCodePoints(a.lane.id, b.lane.id))
    .map((x) => x.lane);
  if (none.length) {
    out.push({ id: 'none', kind: 'none', value: null, label: '', color: null, target: null, excluded: false, dropTarget: false, cards: none, days: [], doneWithin: null, current: false });
  }
  return out;
}
