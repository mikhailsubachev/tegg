// Slice EX-1 (docs/contracts/v1-export.md §6.3; FR-EXP-02, FR-EXP-03): the note's blocks as plain elements. No React here: the
// page is drawn once, and breaks.ts then splits its paragraphs, tables and code where the pages end.
import type { ExportProperty, ExportQuery, PrintBlock, PrintDoc, PrintInline } from '@tegg/doc';
import { t } from '../i18n/catalog';
import { mediaUrl } from '../ipc/media';
import { layoutMindmap, type Measure } from '../mindmap/layout';

type Kid = Node | string | null;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids.filter((k): k is Node | string => k !== null));
  return e;
}
const SVG = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function inline(n: PrintInline): Node {
  switch (n.k) {
    case 'text': return document.createTextNode(n.text);
    case 'break': return el('br', null);
    case 'code': return el('code', null, n.text);
    case 'link': {
      const a = el('a', null, ...inlines(n.kids));
      a.href = n.url;
      return a;
    }
    case 'image': {
      const img = el('img', null);
      const [w, h] = (n.width ?? '').split('x').map(Number);
      if (w) img.style.width = `${w}px`;
      if (h) img.style.height = `${h}px`;
      img.alt = n.text || n.name;
      img.dataset.name = n.name;
      // Decoded when it is drawn: a print doesn't wait for WebKit's own decoding, and the image's place stayed empty.
      img.decoding = 'sync';
      img.src = mediaUrl(n.path);
      return img;
    }
    default: return el(n.k, null, ...inlines(n.kids));
  }
}
const inlines = (kids: PrintInline[]): Node[] => kids.map(inline);

function properties(list: ExportProperty[]): HTMLElement | null {
  if (!list.length) return null;
  return el('dl', 'export-properties', ...list.map((p) => el('div', null, el('dt', null, p.name), el('dd', null, p.value))));
}

function table(head: Node[][], rows: Node[][][], align: (string | null)[]): HTMLElement {
  const row = (tag: 'th' | 'td', cells: Node[][]) => el('tr', null, ...head.map((_, i) => {
    const c = el(tag, null, ...(cells[i] ?? []));
    if (align[i]) c.style.textAlign = align[i]!;
    return c;
  }));
  return el('table', null, el('thead', null, row('th', head)), el('tbody', null, ...rows.map((r) => row('td', r))));
}
const words = (s: string): Node[] => [document.createTextNode(s)];

function query(q: ExportQuery): HTMLElement {
  const rows = (g: ExportQuery['groups'][number]): Kid =>
    g.rows.length === 0 ? null
      : q.display === 'table' ? table(q.columns.map(words), g.rows.map((r) => r.cells.map(words)), [])
      : el('ul', null, ...g.rows.map((r) => el('li', null, el('p', null, r.cells[0] ?? ''))));
  return el('section', 'export-query',
    q.title ? el('p', 'keep block-title', q.title) : null,
    q.message ? el('p', 'note', q.message) : null,
    ...q.groups.flatMap((g) => [g.name === null ? null : el('p', 'keep group', g.name), rows(g)]),
    q.more ? el('p', 'note', q.more) : null);
}

/** The node font of the map on a canvas, at each depth's weight (R92). */
function measurer(): Measure {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const family = getComputedStyle(document.body).fontFamily;
  return (s, depth = 2) => {
    ctx.font = `${depth === 0 ? 650 : depth === 1 ? 600 : 400} 13px ${family}`;
    return ctx.measureText(s.normalize('NFC')).width;
  };
}

/** Tegg's drawing of the map with every node, as large as on the screen or as fits `area`. */
function map(b: Extract<PrintBlock, { k: 'map' }>, area: { w: number; h: number }): HTMLElement {
  const l = layoutMindmap(b.tree, measurer());
  const scale = Math.min(1, area.w / l.width, area.h / l.height);
  const s = svg('svg', { viewBox: `0 0 ${l.width} ${l.height}`, width: l.width * scale, height: l.height * scale });
  for (const c of l.connectors) s.append(svg('path', { d: `M${c.points.map((p) => p.join(' ')).join('L')}` }));
  for (const n of l.nodes) {
    const box = svg('foreignObject', { x: n.x, y: n.y, width: n.w, height: n.h });
    box.append(el('div', `node tone-${n.tone}${n.lines.length === 1 ? ' one-line' : ''}`, el('div', null, ...inlines(b.content[n.id] ?? []))));
    s.append(box);
  }
  const f = el('figure', 'export-map');
  f.append(s);
  return f;
}

function block(b: PrintBlock, area: { w: number; h: number }): Kid[] {
  const all = (list: PrintBlock[]) => list.flatMap((x) => block(x, area));
  switch (b.k) {
    // The note's title is the page's level 1, as in the note.
    case 'heading': return [el(`h${Math.min(6, b.depth + 1)}` as 'h2', null, ...inlines(b.kids))];
    case 'paragraph': return [el('p', null, ...inlines(b.kids))];
    case 'code': return [el('pre', null, el('code', null, b.text))];
    case 'rule': return [el('hr', null)];
    case 'list': {
      const items = b.items.map((it) => el('li', it.checked === null ? null : it.checked ? 'check on' : 'check', ...all(it.blocks)));
      if (!b.ordered) return [el('ul', null, ...items)];
      const ol = el('ol', null, ...items);
      ol.start = b.start;
      return [ol];
    }
    case 'quote': return [el('blockquote', null, ...all(b.blocks))];
    case 'callout': {
      const name = b.type ? t(`callout.${b.type}`) : b.name;
      const title = el('p', 'keep callout-title', el('span', 'callout-name', name), ...(b.title.length ? [' ', ...inlines(b.title)] : []));
      return [el('div', `callout callout-${b.type ?? 'note'}`, title, ...all(b.blocks))];
    }
    case 'table': return b.head.length ? [table(b.head.map(inlines), b.rows.map((r) => r.map(inlines)), b.align)] : [];
    case 'map': return [b.title.length ? el('p', 'keep block-title', ...inlines(b.title)) : null, map(b, area)];
    case 'embed': return [el('section', 'export-embed', b.title === null ? null : el('p', 'keep block-title', b.title), properties(b.properties), ...all(b.blocks))];
    case 'query': return [query(b.query)];
  }
}

/** Fills `main` with the note. `area`: the text area of a page in px. */
export function drawPage(main: HTMLElement, doc: PrintDoc, props: ExportProperty[], area: { w: number; h: number }): void {
  main.append(...[
    el('h1', 'export-title', doc.title),
    properties(props),
    doc.file && el('p', 'export-file', inline(doc.file)),
    ...doc.blocks.flatMap((b) => block(b, area)),
  ].filter((k): k is Node => k !== null));
}

/** A table wider than its place breaks inside words. */
export function fitTables(main: HTMLElement): void {
  for (const t of main.querySelectorAll('table')) {
    if (t.getBoundingClientRect().width > t.parentElement!.clientWidth + 0.5 || t.getBoundingClientRect().right > main.getBoundingClientRect().right + 0.5) t.classList.add('tight');
  }
}

/** Waits for every image; one that can't be read becomes its name. */
export async function settleImages(main: HTMLElement): Promise<void> {
  await Promise.all([...main.querySelectorAll('img')].map(async (img) => {
    if (!img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; });
    if (img.naturalWidth === 0) img.replaceWith(img.dataset.name ?? img.alt);
  }));
}
