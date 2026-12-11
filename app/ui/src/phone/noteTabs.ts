// Slice AND-6 (docs/contracts/android-note-tabs.md §3): the note tabs' pure rules. STUB for the red tests (D-61):
// the signatures of the contract, every function throws until the build fills it in. Nothing here is used yet.
import type { OutlineHeading } from '@tegg/doc';

export type NoteTab = 'note' | 'properties' | 'outline' | 'links' | 'graph';
export const NOTE_TABS: readonly NoteTab[] = ['note', 'properties', 'outline', 'links', 'graph'];
export type LinksTab = 'backlinks' | 'related';
/** px: every tab's hit area is TAB_TARGET × TAB_TARGET at least (§3.2). */
export const TAB_TARGET = 48;
/** px after the selected tab's name (§3.2). */
export const NAME_PAD = 12;

const notYet = (name: string): never => {
  throw new Error(`${name}: not implemented (slice AND-6 stub)`);
};

/** §3.1: whether `route` shows the note tabs. */
export function noteTabsFor(route: string, hasFile: boolean): boolean {
  void route; void hasFile;
  return notYet('noteTabsFor');
}

/** §3.3 (D-3049): whether the selected tab's name fits between `Back` and `More actions`. */
export function selectedNameFits(available: number, nameWidth: number): boolean {
  void available; void nameWidth;
  return notYet('selectedNameFits');
}

/** §3.4 (D-3060): the Links badge's text, or null for none. */
export function badgeText(n: number, locale: string): string | null {
  void n; void locale;
  return notYet('badgeText');
}

/** §3.5 (D-3056): the Outline page's rows, one per heading, no folding. */
export function outlinePageRows(headings: readonly OutlineHeading[]): { index: number; depth: number; text: string }[] {
  void headings;
  return notYet('outlinePageRows');
}

/** §3.6: §8.1's command ids in that order. */
export const NOTE_TAB_COMMANDS: readonly string[] = [];

/** §3.6: `NOTE_TAB_COMMANDS` on a route with tabs, else []. */
export function noteTabCommandsOffered(route: string, hasFile: boolean): readonly string[] {
  void route; void hasFile;
  return notYet('noteTabCommandsOffered');
}
