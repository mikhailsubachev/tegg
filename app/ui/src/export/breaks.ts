// Slice EX-1 (docs/contracts/v1-export.md §6.3; FR-EXP-05 AC-3): where the pages of the PDF end. WebKit's own breaks don't repeat
// a table's header and leave headings behind, so the page measures itself and marks what starts a page (`data-page-start`).
// The page's CSS keeps this exact: space is only ever above a block, never below, and what starts a page has none.

/** Kept free at a page's end, since the printed layout may round differently. */
const SLACK = 2;
const FLOWS = 'ul, ol, li, blockquote, section, dl, .callout';
/** An image or map after a heading is made smaller to stay with it, but not smaller than this. */
const LEAST = 120;

type Line = { top: number; bottom: number };

/** The blocks that hold text, a picture or a table, in order. */
function leavesOf(root: Element): HTMLElement[] {
  return [...root.children].flatMap((c) => (c.matches(FLOWS) && c.children.length ? leavesOf(c) : [c as HTMLElement]));
}

/** The lines of text in `e`, each as high as its line height. */
function linesOf(e: Element): Line[] {
  const range = document.createRange();
  range.selectNodeContents(e);
  const height = parseFloat(getComputedStyle(e).lineHeight) || 0;
  const out: Line[] = [];
  for (const r of [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0).sort((a, b) => a.top - b.top)) {
    const last = out[out.length - 1];
    if (last && r.top < last.bottom - 3) last.bottom = Math.max(last.bottom, r.bottom);
    else out.push({ top: r.top, bottom: r.bottom });
  }
  return out.map((l) => ({ top: l.top, bottom: Math.max(l.bottom, (l.top + l.bottom + height) / 2) }));
}

/** Moves everything in `e` below `y` into a copy of `e`, which isn't in the page yet. */
function cutAt(e: HTMLElement, y: number): HTMLElement {
  const rest = e.cloneNode(false) as HTMLElement;
  rest.removeAttribute('data-page-start');
  const range = document.createRange();
  const below = (r: DOMRect) => (r.top + r.bottom) / 2 > y;
  const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => (n.nodeType === 3 || n instanceof HTMLImageElement ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    range.selectNode(n);
    if (![...range.getClientRects()].some((r) => r.width > 0 && below(r))) continue;
    if (n instanceof Text) {
      // The first character below: characters come in reading order, and one without a box (a space at a line's end)
      // counts as the next one with a box.
      const text = n;
      const boxAt = (i: number) => {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        return [...range.getClientRects()].pop();
      };
      const isBelow = (i: number): boolean => {
        // A line break belongs to the line it ends; one of an empty line has a box of its own.
        while (i > 0 && text.data[i] === '\n' && (text.data[i - 1] !== '\n' || !boxAt(i))) i--;
        for (let k = i; k < text.length; k++) {
          const r = boxAt(k);
          if (r && (r.width > 0 || text.data[k] === '\n')) return below(r);
        }
        return true;
      };
      let [a, z] = [0, text.length];
      while (a < z) {
        const mid = (a + z) >> 1;
        if (isBelow(mid)) z = mid;
        else a = mid + 1;
      }
      if (a > 0 && /[\uDC00-\uDFFF]/.test(text.data[a] ?? '')) a--;
      range.setStart(text, a);
    } else range.setStartBefore(n);
    range.setEnd(e, e.childNodes.length);
    rest.append(range.extractContents());
    break;
  }
  return rest;
}

/** Cuts `e` after its last `fit` lines. */
function cutAfter(e: HTMLElement, lines: Line[], fit: number, limit: number): HTMLElement {
  return cutAt(e, lines.length > fit ? Math.max(lines[fit - 1].bottom, Math.min((lines[fit - 1].bottom + lines[fit].top) / 2, limit)) : Infinity);
}
const inset = (e: Element) => { const s = getComputedStyle(e); return parseFloat(s.paddingBottom) + parseFloat(s.borderBottomWidth); };
const fitting = (lines: Line[], limit: number) => lines.filter((l) => l.bottom <= limit + 0.5).length;

/** The columns keep their widths in every part of the table. */
function fixColumns(table: HTMLTableElement): void {
  if (table.querySelector('colgroup')) return;
  const widths = [...table.rows[0].cells].map((c) => c.getBoundingClientRect().width);
  table.style.width = `${table.getBoundingClientRect().width}px`;
  table.style.tableLayout = 'fixed';
  const group = document.createElement('colgroup');
  for (const w of widths) {
    const col = document.createElement('col');
    col.style.width = `${w}px`;
    group.append(col);
  }
  table.prepend(group);
}

/** The part of the table that goes on, with its header again; null when the whole table moves. */
function splitTable(table: HTMLTableElement, limit: number, page: number, forced: boolean): HTMLElement | null {
  const body = table.tBodies[0];
  if (!body?.rows.length) return null;
  fixColumns(table);
  const head = table.tHead!.getBoundingClientRect().height;
  const rows = [...body.rows];
  const k = rows.findIndex((r) => r.getBoundingClientRect().bottom > limit);
  if (k < 0) return null;
  const moved: HTMLElement[] = rows.slice(k);
  if (rows[k].getBoundingClientRect().height > page - head) {
    const cells = [...rows[k].cells].map((c) => ({ c, lines: linesOf(c), fit: 0 }));
    for (const x of cells) x.fit = fitting(x.lines, limit - inset(x.c));
    // Each cell that goes on has two lines here, or one where nothing else can be done.
    if (cells.every((x) => x.fit >= Math.min(x.lines.length, forced && k === 0 ? 1 : 2))) {
      const rest = rows[k].cloneNode(false) as HTMLElement;
      for (const x of cells) rest.append(x.lines.length > x.fit ? cutAfter(x.c, x.lines, x.fit, limit) : x.c.cloneNode(false));
      moved.splice(0, 1, rest);
    } else if (k === 0) return null;
  } else if (k === 0) return null;
  const next = table.cloneNode(false) as HTMLTableElement;
  next.removeAttribute('data-page-start');
  const rest = document.createElement('tbody');
  rest.append(...moved);
  next.append(table.querySelector('colgroup')!.cloneNode(true), table.tHead!.cloneNode(true), rest);
  return next;
}

/** The part of `e` that goes on after `limit`; null when it can't be split there. */
function split(e: HTMLElement, limit: number, page: number, forced: boolean): HTMLElement | null {
  if (e instanceof HTMLTableElement) return splitTable(e, limit, page, forced);
  const code = e.matches('pre');
  if (code && !forced && e.getBoundingClientRect().height <= page) return null;
  if (!code && (!e.matches('p') || e.matches('.keep'))) return null;
  const lines = linesOf(e);
  const fit = Math.min(fitting(lines, limit - inset(e)), code ? lines.length - 1 : lines.length - 2);
  return fit < (code && forced ? 1 : 2) ? null : cutAfter(e, lines, fit, limit);
}

const pictureOf = (e: Element): HTMLElement | SVGElement | null => {
  if (e.matches('.export-map')) return e.querySelector('svg');
  const img = e.matches('p') ? e.querySelector('img') : null;
  return img && e.textContent!.trim() === '' && e.querySelectorAll('img').length === 1 ? img : null;
};
const keeps = (e: Element) => e.matches('h1, h2, h3, h4, h5, h6, .keep');
const lineCount = (e: HTMLElement) => (pictureOf(e) ? 2 : e instanceof HTMLTableElement ? e.rows.length : linesOf(e).length);

/** What starts the page with `e`: the outermost block that begins with it. */
function outermost(e: Element, root: Element): Element {
  while (!e.previousElementSibling && e.parentElement !== root) e = e.parentElement!;
  return e;
}
/** Where `e` ends, with the edge of every block that ends with it. */
function bottomOf(e: Element, root: Element): number {
  while (!e.nextElementSibling && e.parentElement !== root) e = e.parentElement!;
  return e.getBoundingClientRect().bottom;
}

/** Marks what starts each page after the first. `height`: the text area of a page in px. */
export function breakPages(root: HTMLElement, height: number): void {
  const page = height - SLACK;
  const leaves = leavesOf(root);
  let first = 0;
  let top = root.getBoundingClientRect().top;
  const start = (e: Element, i: number) => {
    e.setAttribute('data-page-start', '');
    top = e.getBoundingClientRect().top;
    first = i;
  };
  for (let i = 0; i < leaves.length;) {
    const e = leaves[i];
    const limit = top + page;
    if (bottomOf(e, root) <= limit) { i++; continue; }

    // A heading goes with what follows until two lines of it are on its page.
    let from = i;
    for (let k = i - 1, n = 0; k >= first && n < 2; k--) {
      if (keeps(leaves[k])) { from = k; n = 0; } else n += lineCount(leaves[k]);
    }
    const stuck = from === first; // the page already begins with it, or with its headings
    const picture = pictureOf(e);
    if (stuck && picture) {
      const box = picture.getBoundingClientRect();
      const room = limit - box.top - (bottomOf(e, root) - box.bottom);
      if (room >= LEAST || i === first) {
        const scale = Math.max(room, 1) / box.height;
        picture.style.width = `${box.width * scale}px`;
        picture.style.height = `${box.height * scale}px`;
        i++;
        continue;
      }
    }
    const rest = split(e, limit, page, stuck);
    if (rest) {
      e.after(rest);
      leaves.splice(i + 1, 0, rest);
      start(rest, ++i);
    } else if (!stuck) {
      start(outermost(leaves[from], root), from);
      i = from;
    } else if (i > first) start(outermost(e, root), i);
    else i++;
  }
}
