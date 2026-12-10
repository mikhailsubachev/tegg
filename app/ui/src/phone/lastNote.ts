// Slice AND-5a (docs/contracts/android-graph.md §4.5; FR-GRP-01 AC-57…AC-59; D-2833, D-3002, D-3004, D-3017): the
// phone's last note and what the bottom bar's `Graph` opens. Pure: the frame feeds it the route on screen.
import type { Route } from '../shell/routes';

export type LastNote = { path: string; id: string | null };
/** What the route on screen shows once the page has loaded: `path` the object file (NFC) or null (a virtual day, a
 *  virtual tag page, a draft, a list page). */
export type Shown = { route: Route; path: string | null; id: string | null };

const OBJECT_ROUTES = new Set(['note/<path>', 'daily/YYYY-MM-DD', 'today', 'tag/<key>']);
const hidden = (path: string) => path.startsWith('_templates/') || path.startsWith('.trash/');

/** `note/<path>` (media object pages included), a day with a file, a tag page with a Tag file; never a template, a
 *  trashed file or a graph route. */
export function lastNoteOf(s: Shown): LastNote | null {
  if (!s.path || !OBJECT_ROUTES.has(s.route.id)) return null;
  const path = s.path.normalize('NFC');
  if (hidden(path)) return null;
  return { path, id: s.id ?? null };
}

/** The latest entry of `history` (oldest first) that counts, else `stored`. */
export function lastNoteFor(history: readonly Shown[], stored: LastNote | null): LastNote | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const l = lastNoteOf(history[i]);
    if (l) return l;
  }
  return stored ?? null;
}

export const isGraphRoute = (r: Route | null | undefined) => !!r && (r.id === 'graph/<path>' || r.id === 'graph');

/** The bottom bar's `Graph` (D-2833): stay on a graph route (D-3004); the shown object's graph; else the last note's;
 *  else the empty page. */
export function graphTarget(current: Shown, last: LastNote | null): { go: 'stay' } | { go: 'graph'; path: string } | { go: 'empty' } {
  if (isGraphRoute(current.route)) return { go: 'stay' };
  const own = lastNoteOf(current);
  if (own) return { go: 'graph', path: own.path };
  if (last?.path) return { go: 'graph', path: last.path.normalize('NFC') };
  return { go: 'empty' };
}
