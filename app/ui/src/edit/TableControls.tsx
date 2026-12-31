// The Mac's table controls (docs/contracts/tables.md §2; D-3607, FR-EDT-02 AC-37): a handle on the hovered column's top
// edge and the hovered row's left edge (a click opens its menu, a drag moves it) and the + bars at the table's end.
// They are drawn over the editor, never in its document.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { TableAction, TeggEditor } from '@tegg/editor';
import { t } from '../i18n/catalog';
import { Icon } from '../shell/Icon';
import { TableMenuItems, type TablePart } from './tableMenu';

type Hover = { pos: number; row: number; column: number };
type Drag = { part: TablePart; from: number; before: number };
/** How far from the table the pointer may be before its controls go: they stand just outside its edges. */
const REACH = 28;

function tableEl(ed: TeggEditor, pos: number): HTMLTableElement | null {
  if (pos >= ed.view.state.doc.content.size || ed.view.state.doc.nodeAt(pos)?.type.name !== 'table') return null;
  const dom = ed.view.nodeDOM(pos) as HTMLElement | null;
  return dom instanceof HTMLTableElement ? dom : dom?.querySelector?.('table') ?? null;
}

export function TableControls({ ed, wrap, menu, onMenu, onDone }: {
  ed: TeggEditor;
  wrap: HTMLElement;
  /** The open menu; the pane holds it, so the formatting toolbar stays away meanwhile. */
  menu: TablePart | null;
  onMenu: (m: TablePart | null) => void;
  onDone: () => void;
}) {
  const [hover, setHover] = useState<Hover | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const live = useRef({ hover, menu, busy: false });
  live.current.hover = hover;
  live.current.menu = menu;

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const { hover: h, menu: m, busy } = live.current;
      if (m || busy || e.buttons) return; // a menu, a drag, a selection being drawn
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('.table-controls')) return;
      const cell = target?.closest<HTMLTableCellElement>('td, th');
      if (cell && ed.editor.isEditable && ed.view.dom.contains(cell) && !cell.closest('.embed-block, [data-table-readonly], [contenteditable="false"]')) {
        const $p = ed.view.state.doc.resolve(ed.view.posAtDOM(cell, 0));
        for (let d = $p.depth; d > 1; d--) {
          if ($p.node(d).type.name !== 'tableRow') continue;
          const next = { pos: $p.before(d - 1), row: $p.index(d - 1), column: $p.index(d) };
          if (h?.pos !== next.pos || h.row !== next.row || h.column !== next.column) setHover(next);
          return;
        }
      }
      if (!h) return;
      const r = tableEl(ed, h.pos)?.getBoundingClientRect();
      if (!r || e.clientX < r.left - REACH || e.clientX > r.right + REACH || e.clientY < r.top - REACH || e.clientY > r.bottom + REACH) setHover(null);
    };
    const redraw = () => { if (live.current.hover) tick(); };
    window.addEventListener('mousemove', move);
    window.addEventListener('resize', redraw);
    wrap.addEventListener('scroll', redraw, true); // a wide table scrolls in its wrapper
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('resize', redraw);
      wrap.removeEventListener('scroll', redraw, true);
    };
  }, [ed, wrap]);

  // The text changed while a menu was open or a handle was dragged (a sync, a reload): the row or column there may be
  // another one now, so both end without an action and no row or column stays selected. Our own save only touches the
  // header.
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => ed.onBlocks(() => {
    cancel.current?.();
    if (!live.current.menu) return;
    onMenu(null);
    ed.commands.caretInCell();
    setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) onDone(); }, 0);
  }), [ed]); // eslint-disable-line react-hooks/exhaustive-deps
  const table = hover && ed.editor.isEditable ? tableEl(ed, hover.pos) : null;
  const gone = !table;
  useEffect(() => { if (gone && menu) onMenu(null); }, [gone, menu]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hover || !table) return null;
  const row = Math.min(hover.row, table.rows.length - 1);
  const column = Math.min(hover.column, table.rows[0].cells.length - 1);
  const o = wrap.getBoundingClientRect();
  const box = table.getBoundingClientRect();
  const view = (table.closest('.tableWrapper') ?? table).getBoundingClientRect(); // what of a wide table is seen
  const left = Math.max(box.left, view.left);
  const right = Math.min(box.right, view.right);
  const col = table.rows[0].cells[column].getBoundingClientRect();
  const line = table.rows[row].getBoundingClientRect();
  const colX = (Math.max(col.left, left) + Math.min(col.right, right)) / 2;
  const colSeen = Math.min(col.right, right) - Math.max(col.left, left) > 8;

  /** The gap before which the dragged row or column would land, from the pointer. */
  const gap = (part: TablePart, e: MouseEvent): number => {
    const rects = part === 'row' ? [...table.rows].map((x) => x.getBoundingClientRect()) : [...table.rows[0].cells].map((x) => x.getBoundingClientRect());
    const k = rects.findIndex((r) => (part === 'row' ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2));
    const before = k < 0 ? rects.length : k;
    return part === 'row' ? Math.max(1, before) : before;
  };

  const press = (part: TablePart) => (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); // the caret and the focus stay in the text
    const from = part === 'row' ? row : column;
    const pos = hover.pos;
    let at: number | null = null;
    live.current.busy = true;
    const move = (ev: MouseEvent) => {
      if (at === null && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) <= 4) return;
      if (part === 'row' && from === 0) return; // the header stays
      at = gap(part, ev);
      setDrag({ part, from, before: at });
    };
    const end = () => {
      live.current.busy = false;
      cancel.current = null;
      window.removeEventListener('mousemove', move, true);
      window.removeEventListener('mouseup', up, true);
      window.removeEventListener('keydown', key, true);
      setDrag(null);
    };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(); } };
    const up = (ev: MouseEvent) => {
      end();
      if (at === null) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4) return; // the header, dragged
        const c = ed.commands;
        if (part === 'row' ? c.selectTableRow(pos, from) : c.selectTableColumn(pos, from)) onMenu(part);
        return;
      }
      const to = at > from ? at - 1 : at;
      if (part === 'row') ed.commands.moveTableRow(pos, from, to); else ed.commands.moveTableColumn(pos, from, to);
      setHover({ ...hover, [part]: to });
      onDone();
    };
    cancel.current = end;
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', up, true);
    window.addEventListener('keydown', key, true);
  };

  const append = (a: TableAction) => {
    if (ed.commands.selectTableRow(hover.pos, table.rows.length - 1)) ed.commands.tableAction(a);
    onDone();
  };
  const handle = (part: TablePart, style: React.CSSProperties) => (
    <button type="button" tabIndex={-1} data-command="edit.blockMenu" className={`table-handle ${part} ${menu === part ? 'on' : ''}`} style={style}
      aria-label={t(part === 'row' ? 'table.rowActions' : 'table.columnActions')} title={t(part === 'row' ? 'table.rowActions' : 'table.columnActions')}
      aria-haspopup="menu" aria-expanded={menu === part} onMouseDown={press(part)}>
      <Icon name="grip" />
    </button>
  );
  const dropAt = drag && (drag.part === 'row'
    ? { left: left - o.left, width: right - left, top: (drag.before < table.rows.length ? table.rows[drag.before].getBoundingClientRect().top : box.bottom) - o.top - 1 }
    : { top: box.top - o.top, height: box.height, left: (drag.before < table.rows[0].cells.length ? table.rows[0].cells[drag.before].getBoundingClientRect().left : box.right) - o.left - 1 });
  return (
    <div className="table-controls">
      {colSeen && handle('column', { left: colX - o.left, top: box.top - o.top })}
      {handle('row', { left: left - o.left, top: line.top + line.height / 2 - o.top })}
      <button type="button" tabIndex={-1} data-command="table.appendRow" className="table-add row" aria-label={t('table.addRow')} title={t('table.addRow')}
        style={{ left: left - o.left, width: right - left, top: view.bottom - o.top + 2 }} onMouseDown={(e) => e.preventDefault()} onClick={() => append('appendRow')}>
        <Icon name="plus" />
      </button>
      <button type="button" tabIndex={-1} data-command="table.appendColumn" className="table-add column" aria-label={t('table.addColumn')} title={t('table.addColumn')}
        style={{ left: right - o.left + 4, top: box.top - o.top, height: box.height }} onMouseDown={(e) => e.preventDefault()} onClick={() => append('appendColumn')}>
        <Icon name="plus" />
      </button>
      {drag && dropAt && <div className={`table-drop-line ${drag.part}`} style={dropAt} />}
      {menu && (
        <TableMenu ed={ed} part={menu} left={menu === 'row' ? left - o.left + 10 : colX - o.left - 60} top={(menu === 'row' ? line.top + line.height / 2 : box.top) - o.top + 14}
          onClose={(away) => {
            live.current.menu = null; // the menu's own action is no change from elsewhere
            onMenu(null);
            // The press elsewhere moves the focus first; it comes back unless another field took it.
            if (away) setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) onDone(); }, 0); else onDone();
          }} />
      )}
    </div>
  );
}

function TableMenu({ ed, part, left, top, onClose }: { ed: TeggEditor; part: TablePart; left: number; top: number; onClose: (away?: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
  useLayoutEffect(() => {
    items().find((x) => x.getAttribute('aria-disabled') !== 'true')?.focus({ preventScroll: true });
    // Kept inside the window, above or left of where it would start if it must.
    const r = ref.current!.getBoundingClientRect();
    setShift(Math.min(0, window.innerHeight - 8 - r.bottom));
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(true); };
    window.addEventListener('mousedown', away, true);
    return () => window.removeEventListener('mousedown', away, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e: React.KeyboardEvent) => {
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
    else if (e.key === 'Escape' || e.key === 'Tab') onClose();
    else if (e.key === 'Enter' || e.key === ' ') (document.activeElement as HTMLElement | null)?.click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div ref={ref} role="menu" aria-label={t(part === 'row' ? 'table.rowActions' : 'table.columnActions')} className="popover table-menu" style={{ left: Math.max(0, left), top: top + shift }} onKeyDown={onKey}>
      <TableMenuItems ed={ed} part={part} onRun={(a) => { ed.commands.tableAction(a); onClose(); }} />
    </div>
  );
}
