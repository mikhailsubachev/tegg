// Line icons for the frame (stroke uses the current text colour, FR-UX-05 AC-2). Decorative: hidden from the
// accessibility tree; the control around an icon carries the label.
// Slice OC (v1-cards §5.4, D-2110): type icons are drawn from Lucide through the icons in use (`icons/inUse.ts`);
// `typeIconName` names them `lucide:<fallback glyph>:<name as written>`, and the hand-drawn paths stay for app chrome
// (and as the fallback before the vault's types are loaded).
// The Lucide drawing and the icons in use live here so the capture window, which may import only this module of the
// shell (NFR-SEC-03 AC-4), draws type icons too; `icons/LucideIcon.tsx` and `icons/inUse.ts` re-export them.
import { createElement } from 'react';
import type { ResolvedIconDto, TypeDto } from '../ipc/types';

// ------------------------------------------------------------------------------------------------ icons in use (§5.4)

let byName = new Map<string, ResolvedIconDto | null>();
let byType = new Map<string, ResolvedIconDto | null>();

const nfc = (s: string) => s.normalize('NFC');

/** Called with the vault's types whenever they are (re)loaded. */
export function setIconsInUse(types: readonly TypeDto[]): void {
  const n = new Map<string, ResolvedIconDto | null>();
  const t = new Map<string, ResolvedIconDto | null>();
  for (const x of types) {
    if (x.icon) n.set(x.icon, x.resolvedIcon ?? null);
    t.set(nfc(x.key), x.resolvedIcon ?? null);
    for (const a of x.attributes ?? []) if (a.icon) n.set(a.icon, a.resolvedIcon ?? null);
  }
  byName = n;
  byType = t;
}

/** The drawing of a written icon name; `undefined` when no loaded definition uses it (null: used, unknown). */
export function iconInUse(name: string): ResolvedIconDto | null | undefined {
  return byName.get(name);
}

/** A type's resolved icon by key; `undefined` when the type isn't loaded. */
export function typeIconInUse(key: string): ResolvedIconDto | null | undefined {
  return byType.get(nfc(key));
}

// ------------------------------------------------------------------------------------------------ LucideIcon (§6.1)

/** R14's generic type glyph (shell/Icon.tsx `type`). */
export const GENERIC_TYPE = 'M5 5h14v4M12 5v14M9 19h6';

/** Slice NH (note-header §1.2): the icon of the note's type on the phone's title line, in the type's colour. */
const typeTint = (color?: string) => (color ? { 'data-type-icon': '', style: { color: `var(--type-${color})` } } : undefined);

const camel = (k: string) => (k.startsWith('data-') || k.startsWith('aria-') ? k : k.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase()));
const attrsOf = (a: Record<string, string>) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => [camel(k), v]));

export function LucideIcon({ icon, dataIcon, size = 16, className, typeColor }: { icon: ResolvedIconDto | null | undefined; dataIcon?: string | null; size?: number; className?: string; typeColor?: string }) {
  const tint = typeTint(typeColor);
  const di = dataIcon ?? icon?.name ?? 'type';
  if (!icon) {
    return (
      <svg className={`icon${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon={di} {...tint}>
        <path d={GENERIC_TYPE} />
      </svg>
    );
  }
  return (
    <svg className={`icon lucide${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon={di} {...tint}>
      {icon.node.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrsOf(attrs) }))}
    </svg>
  );
}

/** The same drawing as a DOM element (editor chips and other non-React views). */
export function lucideElement(icon: ResolvedIconDto | null | undefined, dataIcon: string | null | undefined, size = 13): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs: Record<string, string> = {
    class: icon ? 'icon lucide' : 'icon', width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': icon ? '2' : '1.8',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', 'data-icon': dataIcon ?? icon?.name ?? 'type',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  const nodes: [string, Record<string, string>][] = icon ? icon.node : [['path', { d: GENERIC_TYPE }]];
  for (const [tag, a] of nodes) {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(a)) if (k !== 'key') el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

// ------------------------------------------------------------------------------------------------ the hand-drawn icons

const PATHS: Record<string, string> = {
  // D-2677 (bug 171 on GitHub, board ObjectMenu): the `/` menu's row icons.
  'slash-text': 'M5 6h14M12 6v13',
  'slash-bullet-list': 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  'slash-ordered-list': 'M10 6h10M10 12h10M10 18h10M4 5h1v3M4 11h2l-2 3h2M4 17h2v3H4',
  'slash-checklist': 'M4 5h5v5H4zM4 14h5v5H4zM5 7l1.5 1.5L9 6M12 7h8M12 16h8',
  'slash-mindmap': 'M4 12h4M8 12c3 0 3-6 6-6h2M8 12c3 0 3 6 6 6h2M8 12h8',
  'slash-quote': 'M6 8h4v4H7l-1 4M14 8h4v4h-3l-1 4',
  'slash-callout': 'M4 5h16v11H9l-5 4z',
  'slash-code-block': 'M9 8l-4 4 4 4M15 8l4 4-4 4',
  'slash-divider': 'M4 12h16',
  'slash-table': 'M4 5h16v14H4zM4 10h16M10 5v14',
  'slash-turn-into-object': 'M4 8h12l-3-3M20 16H8l3 3',
  'slash-embed-object': 'M4 5h16v14H4zM8 9h8M8 13h5',
  'slash-image': 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  'slash-pdf': 'M7 3h7l5 5v13H7zM14 3v5h5M9 14h6',
  'slash-query': 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4',
  'slash-block-embed': 'M4 5h16v14H4zM8 9h8M8 13h8M8 17h4',
  // D-3607 (boards Tables, MobileTables): the table actions.
  'table-sort-asc': 'M7 20V4M3 8l4-4 4 4M14 6h3M14 12h5M14 18h7',
  'table-sort-desc': 'M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3',
  'table-column-left': 'M9 4h11v16H9zM5 9v6M2 12h6',
  'table-column-right': 'M4 4h11v16H4zM19 9v6M16 12h6',
  'table-row-above': 'M4 10h16v10H4zM12 2v6M9 5h6',
  'table-row-below': 'M4 4h16v10H4zM12 16v6M9 19h6',
  'table-left': 'M19 12H5M11 18l-6-6 6-6',
  'table-right': 'M5 12h14M13 6l6 6-6 6',
  'table-up': 'M12 19V5M6 11l6-6 6 6',
  'table-down': 'M12 5v14M6 13l6 6 6-6',
  'table-copy': 'M9 9h11v11H9zM5 15H4V4h11v1',
  'table-clear': 'M7 20h13M5 15l9-10 6 6-8 9H9z',
  'table-align-left': 'M4 6h16M4 12h10M4 18h13',
  'table-align-center': 'M4 6h16M7 12h10M5.5 18h13',
  'table-align-right': 'M4 6h16M10 12h10M7 18h13',
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
  calendar: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  task: 'M4 4h16v16H4zM8 12l3 3 5-6',
  // D-600: a task chip's box by state (open empty, done ticked, cancelled crossed).
  'task-open': 'M4 4h16v16H4z',
  'task-cancelled': 'M4 4h16v16H4zM9 9l6 6M15 9l-6 6',
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  // G1 (graph.md R109): Zoom out.
  minus: 'M5 12h14',
  // Slice GP (v1-graph §20.2.1): the panel's `Filters` button (a funnel).
  filter: 'M4 6h16l-6 7v6l-4-2v-4z',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  pdf: 'M6 3h8l4 4v14H6zM9 13h6M9 17h6',
  tag: 'M3 12V4h8l9 9-8 8zM7 8h.01',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  query: 'M4 6h16l-6 7v6l-4-2v-4z', // the funnel (slice Q, board QueryBlock)
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', // `Edit query` (board QueryBlock A)
  sidebar: 'M4 5h16v14H4zM9 5v14',
  panel: 'M4 5h16v14H4zM15 5v14',
  focus: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  // Slice PW (boards LayoutNormal / LayoutWide): the page width radios.
  'width-normal': 'M8 5v14M16 5v14M10 9h4M10 13h4',
  'width-wide': 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6',
  // D-3611: Lucide's `folder-cog`, the footer's `Vault settings`.
  'vault-settings': 'M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.3M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21.7 19.4l-.9-.3M15.2 16.9l-.9-.3M16.6 21.7l.3-.9M19.1 15.2l.3-.9M19.6 21.7l-.4-1M16.8 15.3l-.4-1M14.3 19.6l1-.4M20.7 16.8l1-.4',
  gear: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  graph: 'M6 6a2 2 0 1 1 0 .1zM18 8a2 2 0 1 1 0 .1zM12 18a2 2 0 1 1 0 .1zM7.5 7l9 1M7 8l4 8M17 10l-4 7',
  type: 'M5 5h14v4M12 5v14M9 19h6',
  vault: 'M4 4h16v16H4zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  restore: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  import: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  conflict: 'M12 3l9 16H3zM12 10v4M12 17h.01',
  capture: 'M12 4v16M4 12h16',
  dot: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  'chevron-up': 'M6 15l6-6 6 6',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-right': 'M9 6l6 6-6 6',
  'chevron-left': 'M15 6l-6 6 6 6',
  source: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  'more-horizontal': 'M6 12h.01M12 12h.01M18 12h.01',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  check: 'M5 12l5 5 9-10',
  'mark-bold': 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  'mark-italic': 'M14 5h-4M14 19h-4M13 5l-2 14',
  'mark-strike': 'M5 12h14M16 7a4 3 0 0 0-8 0c0 4 8 3 8 7a4 3 0 0 1-8 0',
  'mark-code': 'M9 8l-4 4 4 4M15 8l4 4-4 4',
  'mark-highlight': 'M5 19h14M8 15l7-9 3 3-9 7z',
  object: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z',
  // R14 type icons (D-236).
  'file-text': 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  'check-square': 'M4 4h16v16H4zM8 12l3 3 5-6',
  zap: 'M13 3L5 14h6l-1 7 8-11h-6z',
  // Slice MM (board Main): the branching mindmap icon.
  mindmap: 'M4 12h4M8 12c3 0 3-6 6-6h2M8 12c3 0 3 6 6 6h2M8 12h8',
  hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16',
  book: 'M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11',
  'book-open': 'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z',
  lightbulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 1 4 10.5c-.8.8-1 1.5-1 2.5H9c0-1-.2-1.7-1-2.5A6 6 0 0 1 12 3z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7.5M22 21v-1a6 6 0 0 0-4-5.6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21v-1a7 7 0 0 1 14 0v1',
  folder: 'M3 6h6l2 2h10v11H3z',
  laptop: 'M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16',
  // The phone's Drive sync screens (board MobileSync A1…A6): Lucide's clock and arrow-left (cloud is AND-4's, below).
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  'arrow-left': 'M12 19l-7-7 7-7M19 12H5',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  briefcase: 'M3 7h18v13H3zM8 7V4h8v3M3 12h18',
  coffee: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h1a3 3 0 0 1 0 6h-1M7 2v3M11 2v3',
  globe: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  'graduation-cap': 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6',
  'pen-line': 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  utensils: 'M5 3v8a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M7 13v8M17 3c-2 2-2 6 0 8v10',
  plane: 'M2 13l8-2 4-8 2 1-2 7 6 2 2-2 1 1-2 4-4 1-1 5-2 1-1-6-6 2z',
  warning: 'M12 3l9 16H3zM12 10v4M12 17h.01',
  x: 'M6 6l12 12M18 6L6 18',
  // Slice AND-4 (board Mobile Y1): the sync card's status icons.
  cloud: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z',
  'cloud-off': 'M3 3l18 18M17.5 19H9a7 7 0 0 1-5.2-11.7M10 5.1A7 7 0 0 1 15.7 10h1.8a4.5 4.5 0 0 1 3.6 7.2',
  refresh: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
  // Slice P (board ObjectPreview): the popover's resize corner.
  resize: 'M20 12l-8 8M20 17l-3 3',
  // Slice Q2 (boards Views, ViewsApp): the view kinds and the sort button.
  table: 'M4 5h16v14H4zM4 10h16M10 5v14',
  menu: 'M4 6h16M4 12h16M4 18h16', // the phone's Menu (board Mobile N7, D-3130)
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  // Slice AND-3 (android-edit §8): the phone's formatting bar.
  heading: 'M6 4v16M18 4v16M6 12h12',
  checklist: 'M3 6l2 2 3-3M3 16l2 2 3-3M11 7h10M11 17h10',
  indent: 'M3 8l4 4-4 4M11 6h10M11 12h10M11 18h10',
  outdent: 'M7 8l-4 4 4 4M11 6h10M11 12h10M11 18h10',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
  board: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v11h-4z',
  // Slice Q3 (board A): the Wall display, a grid of cards.
  wall: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  // Slice GR-2 (D-2871; Lucide `network`, D-2110's source): the Graph display.
  network: 'M16 16h6v6h-6zM2 16h6v6H2zM9 2h6v6H9zM5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8',
  sort: 'M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4',
  columns: 'M4 5h16v14H4zM10 5v14M16 5v14',
};

/** R14 icon names a type file may use (D-236); others fall back to the generic type icon. */
export const TYPE_ICONS = new Set(['file-text', 'check-square', 'zap', 'calendar', 'hash', 'image', 'file', 'book', 'book-open', 'lightbulb', 'users', 'user',
  'folder', 'map', 'star', 'flag', 'bookmark', 'briefcase', 'coffee', 'globe', 'graduation-cap', 'pen-line', 'utensils', 'plane']);

/** A type icon name of `typeIconName`: its hand-drawn fallback glyph and the name as written. */
function lucideName(name: string): { fallback: string; written: string } | null {
  if (!name.startsWith('lucide:')) return null;
  const rest = name.slice(7);
  const i = rest.indexOf(':');
  return { fallback: rest.slice(0, i), written: rest.slice(i + 1) };
}

/** `dataIcon`: the `data-icon` value when it differs from the glyph (link chips name the type's icon, FR-LNK-07); `''`
 *  leaves it out (a control's glyph, not an object's icon: group strips, v1-views §65). */
export function Icon({ name, size = 16, dataIcon, typeColor }: { name: string; size?: number; dataIcon?: string; typeColor?: string }) {
  const l = lucideName(name);
  if (l) {
    const r = iconInUse(l.written);
    if (r !== undefined && (r !== null || l.fallback === 'type')) return <LucideIcon icon={r} dataIcon={dataIcon ?? l.fallback} size={size} typeColor={typeColor} />;
    name = l.fallback;
  }
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon={dataIcon === '' ? undefined : dataIcon ?? name} {...typeTint(typeColor)}>
      <path d={PATHS[name] ?? PATHS.dot} />
    </svg>
  );
}

/** The icon of a route id (R1). */
export function routeIcon(id: string): string {
  const head = id.split('/')[0];
  return ({ home: 'home', inbox: 'inbox', today: 'calendar', daily: 'calendar', tasks: 'task', search: 'search', type: 'type', 'type-settings': 'gear', tags: 'tag', pinned: 'pin', queries: 'query', query: 'query', note: 'file', graph: 'graph', trash: 'trash', import: 'import', conflicts: 'conflict', capture: 'capture', settings: 'gear', chooser: 'vault' } as Record<string, string>)[head] ?? 'dot';
}

/** The icon of a type: the R14 `icon` of its definition when given and known (D-236), else by key (3A). */
/** The icon each system type's built-in definition names. */
export const SYSTEM_DEFAULT: Record<string, string> = { page: 'file-text', task: 'check-square', 'quick-note': 'zap', 'daily-note': 'calendar', tag: 'hash', image: 'image', pdf: 'file' };

function legacyGlyph(key: string, icon?: string | null): string {
  const sys = ({ page: 'file', task: 'task', 'quick-note': 'bolt', 'daily-note': 'calendar', image: 'image', pdf: 'pdf', tag: 'tag' } as Record<string, string>)[key];
  // FR-TYP-06 (D-237): a system type's icon can be changed; its default icon keeps the system glyph.
  if (sys && (!icon || icon === SYSTEM_DEFAULT[key] || !TYPE_ICONS.has(icon))) return sys;
  return icon && TYPE_ICONS.has(icon) ? icon : 'type';
}

/** A type's icon for `Icon` / `iconElement`: drawn from Lucide (D-2110) once the vault's types are loaded. */
export function typeIconName(key: string, icon?: string | null): string {
  const k = key.normalize('NFC');
  const written = icon || SYSTEM_DEFAULT[k] || '';
  const fallback = legacyGlyph(k, icon);
  return written ? `lucide:${fallback}:${written}` : fallback;
}

/** The same icon as a DOM element, for views that aren't React (the editor's link chips). */
export function iconElement(name: string, size = 13, dataIcon?: string): SVGSVGElement {
  const l = lucideName(name);
  if (l) {
    const r = iconInUse(l.written);
    if (r !== undefined && (r !== null || l.fallback === 'type')) return lucideElement(r, dataIcon ?? l.fallback, size);
    name = l.fallback;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ class: 'icon', width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', 'data-icon': dataIcon ?? name })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name] ?? PATHS.dot);
  svg.appendChild(path);
  return svg;
}
