// Slice NH (docs/contracts/note-header.md §1.3; RA36, D-3301): the icon of a property row on the phone when the property
// has no icon of its own: the icon of its kind, or of the row every type has. The drawings are copied from the bundled
// Lucide set (version 0.460.0), which loads only with the icon picker (v1-cards §5.5); the L1 test of AC-31 checks the names.
import type { AttributeDto, ResolvedIconDto } from '../ipc/types';
import { isPlainOptional } from '../types/optional';

/** An attribute's `type` → Lucide name. */
export const KIND_ICONS: Record<string, string> = {
  text: 'type', 'long-text': 'align-left', number: 'hash', checkbox: 'square-check', date: 'calendar', 'date-time': 'calendar', 'date-range': 'calendar',
  select: 'circle-dot', 'multi-select': 'list-checks', url: 'link', email: 'mail', relation: 'link-2',
};
/** The rows every type has, by row key. */
export const ROW_ICONS: Record<string, string> = {
  type: 'shapes', tags: 'tag', aliases: 'at-sign', source: 'book-open', review: 'circle-check', created: 'clock', modified: 'clock',
};
export const OTHER_KIND_ICON = 'circle';

const NODES: Record<string, ResolvedIconDto['node']> = {
  type: [["polyline",{"points":"4 7 4 4 20 4 20 7"}],["line",{"x1":"9","x2":"15","y1":"20","y2":"20"}],["line",{"x1":"12","x2":"12","y1":"4","y2":"20"}]],
  'align-left': [["path",{"d":"M15 12H3"}],["path",{"d":"M17 18H3"}],["path",{"d":"M21 6H3"}]],
  hash: [["line",{"x1":"4","x2":"20","y1":"9","y2":"9"}],["line",{"x1":"4","x2":"20","y1":"15","y2":"15"}],["line",{"x1":"10","x2":"8","y1":"3","y2":"21"}],["line",{"x1":"16","x2":"14","y1":"3","y2":"21"}]],
  'square-check': [["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"m9 12 2 2 4-4"}]],
  calendar: [["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}]],
  'circle-dot': [["circle",{"cx":"12","cy":"12","r":"10"}],["circle",{"cx":"12","cy":"12","r":"1"}]],
  'list-checks': [["path",{"d":"m3 17 2 2 4-4"}],["path",{"d":"m3 7 2 2 4-4"}],["path",{"d":"M13 6h8"}],["path",{"d":"M13 12h8"}],["path",{"d":"M13 18h8"}]],
  link: [["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]],
  mail: [["rect",{"width":"20","height":"16","x":"2","y":"4","rx":"2"}],["path",{"d":"m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"}]],
  'link-2': [["path",{"d":"M9 17H7A5 5 0 0 1 7 7h2"}],["path",{"d":"M15 7h2a5 5 0 1 1 0 10h-2"}],["line",{"x1":"8","x2":"16","y1":"12","y2":"12"}]],
  circle: [["circle",{"cx":"12","cy":"12","r":"10"}]],
  shapes: [["path",{"d":"M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z"}],["rect",{"x":"3","y":"14","width":"7","height":"7","rx":"1"}],["circle",{"cx":"17.5","cy":"17.5","r":"3.5"}]],
  tag: [["path",{"d":"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"}],["circle",{"cx":"7.5","cy":"7.5","r":".5","fill":"currentColor"}]],
  'at-sign': [["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"}]],
  'book-open': [["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],
  'circle-check': [["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],
  clock: [["circle",{"cx":"12","cy":"12","r":"10"}],["polyline",{"points":"12 6 12 12 16 14"}]],
};

const drawn = (name: string) => ({ icon: { name, node: NODES[name] } as ResolvedIconDto, dataIcon: name });

/** The icon of the row `key` (`attr` null for a row every type has). */
export function propIcon(key: string, attr: AttributeDto | null | undefined): { icon: ResolvedIconDto; dataIcon: string } {
  if (attr?.resolvedIcon) return { icon: attr.resolvedIcon, dataIcon: attr.icon ?? attr.resolvedIcon.name };
  return drawn((attr && !isPlainOptional({ key, type: attr.type }) ? KIND_ICONS[attr.type] : ROW_ICONS[key]) ?? OTHER_KIND_ICON);
}
