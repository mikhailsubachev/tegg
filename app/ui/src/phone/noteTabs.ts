// Slice AND-6 (docs/contracts/android-note-tabs.md §3; D-3040…D-3064): the note tabs' pure rules. No DOM, no IPC.
import { outlineTree, type OutlineHeading } from '@tegg/doc';
import { t } from '../i18n/catalog';

export type NoteTab = 'note' | 'properties' | 'outline' | 'links' | 'graph';
export const NOTE_TABS: readonly NoteTab[] = ['note', 'properties', 'outline', 'links', 'graph'];
export type LinksTab = 'backlinks' | 'related';
/** px: every tab's hit area is TAB_TARGET × TAB_TARGET at least (§3.2). */
export const TAB_TARGET = 48;
/** px after the selected tab's name (§3.2). */
export const NAME_PAD = 12;

/** §3.1 (RA31, D-3048, D-3059): a note or a day route with a file shows the tabs; nothing else does. */
export function noteTabsFor(route: string, hasFile: boolean): boolean {
  return hasFile && (route.startsWith('note/') || route.startsWith('daily/'));
}

/** §3.3 (D-3049): the selected tab's name is drawn only when the four other tabs, the selected one's icon, its name and
 *  NAME_PAD fit between `Back` and `More actions`. */
export function selectedNameFits(available: number, nameWidth: number): boolean {
  return 4 * TAB_TARGET + TAB_TARGET + nameWidth + NAME_PAD <= available;
}

/** android-menu §5 (D-3123): the trail after going from `from` to `to`: unchanged when they are the same. */
export function trailAfter(trail: readonly NoteTab[], from: NoteTab, to: NoteTab): NoteTab[] {
  return from === to ? [...trail] : [...trail, from];
}

/** The tab a Back shows and the trail left, or null when there is none. */
export function trailBack(trail: readonly NoteTab[]): { tab: NoteTab; trail: NoteTab[] } | null {
  return trail.length ? { tab: trail[trail.length - 1], trail: trail.slice(0, -1) } : null;
}

/** §3.4 (D-3060): the Links badge's text, or null for none; above 99 it reads `99+`. */
export function badgeText(n: number, locale: string): string | null {
  if (!(n > 0)) return null;
  const f = new Intl.NumberFormat(locale);
  if (n > 99) return t('phone.badge.overflow', { count: f.format(99) });
  return f.format(n);
}

/** §3.5 (D-3056): the Outline page's rows, one per heading in note order, no folding; `depth` 0 for a top node. */
export function outlinePageRows(headings: readonly OutlineHeading[]): { index: number; depth: number; text: string }[] {
  return outlineTree(headings).map((n, i) => ({ index: i, depth: n.depth - 1, text: n.text }));
}

/** §8.2, FR-UX-03 AC-70: the shown Graph tab's control commands (`graph.depth1…3`, `graph.recenter`), set while the
 *  tab is mounted (it is mounted only while shown); null otherwise. */
export const graphTabCommand: { run: ((id: string) => boolean) | null } = { run: null };

/** §3.6, §8.1: the tab commands in order. */
export const NOTE_TAB_COMMANDS: readonly string[] = [
  'phone.tab.note', 'phone.tab.properties', 'phone.tab.outline', 'phone.tab.links', 'phone.tab.graph',
  'phone.links.backlinks', 'phone.links.related', 'phone.graph.fullScreen',
];

/** §3.6: `NOTE_TAB_COMMANDS` on a route with tabs, else []. */
export function noteTabCommandsOffered(route: string, hasFile: boolean): readonly string[] {
  return noteTabsFor(route, hasFile) ? NOTE_TAB_COMMANDS : [];
}
