// The phone's table actions (docs/contracts/tables.md §3; D-3607, FR-EDT-02 AC-40): a sheet over the note with the row
// and the column of the cell the caret was in. That row or column is highlighted meanwhile; the caret comes back first,
// so an action applies to its cell and leaves the caret where it does on the Mac.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { TableAction, TableInfo, TeggEditor } from '@tegg/editor';
import { t } from '../i18n/catalog';
import { alignedAs, isAlign, TABLE_MENU, type TableItem, type TablePart } from '../edit/tableMenu';
import { Icon } from '../shell/Icon';
import { Sheet } from './Sheet';

export type TableSheetAt = { info: TableInfo; anchor: number; head: number };
/** Where the caret is, for the sheet to open on; null outside a table. */
export function tableSheetAt(ed: TeggEditor): TableSheetAt | null {
  const info = ed.tableInfo();
  const { anchor, head } = ed.view.state.selection;
  return info && { info, anchor, head };
}

/** The tab used last in this session. */
let last: TablePart = 'column';

export function TableSheet({ ed, at, onClose }: { ed: TeggEditor; at: TableSheetAt; onClose: () => void }) {
  const [part, setPart] = useState<TablePart>(last);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const done = useRef(false);
  const caretBack = () => {
    if (done.current) return;
    done.current = true;
    ed.editor.commands.setTextSelection({ from: Math.min(at.anchor, at.head), to: Math.max(at.anchor, at.head) });
  };
  useLayoutEffect(() => {
    if (part === 'row') ed.commands.selectTableRow(at.info.pos, at.info.row); else ed.commands.selectTableColumn(at.info.pos, at.info.column);
    tick(); // what is available follows the highlighted row or column
  }, [part]); // eslint-disable-line react-hooks/exhaustive-deps
  // The text changed underneath (a sync, a reload): the row and the column here may be others now, so nothing is offered,
  // and no row or column stays selected for the next ⌫. Our own save only touches the header.
  useEffect(() => ed.onBlocks(() => {
    if (done.current) return;
    done.current = true;
    ed.commands.caretInCell();
    onClose();
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { caretBack(); onClose(); };
  const run = (a: TableAction) => { caretBack(); ed.commands.tableAction(a); onClose(); };
  const show = (p: TablePart) => { last = p; setPart(p); };
  const item = (x: TableItem) => {
    const align = isAlign(x.action);
    const off = !ed.commands.canTableAction(x.action);
    return (
      <button key={x.action} type="button" data-command={`table.${x.action}`} aria-label={t(x.label)} aria-disabled={off || undefined}
        aria-pressed={align ? alignedAs(ed, x.action) : undefined} className={x.danger ? 'danger' : undefined}
        onClick={() => { if (!off) run(x.action); }}>
        <Icon name={x.icon} />
        {!align && <span>{t(x.label)}</span>}
      </button>
    );
  };
  return (
    <Sheet title={t('slash.table')} opener={ed.view.dom as HTMLElement} onClose={close}>
      <div role="tablist" aria-label={t('slash.table')} className="table-tabs">
        {(['row', 'column'] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={part === p} data-command={`table.tab:${p}`} onClick={() => show(p)}>{t(p === 'row' ? 'table.row' : 'table.column')}</button>
        ))}
      </div>
      <div role="tabpanel" aria-label={t(part === 'row' ? 'table.row' : 'table.column')} className="table-actions">
        {TABLE_MENU[part].map((group, i) => (isAlign(group[0].action)
          ? <div key={i} className="table-align"><span aria-hidden="true">{t('table.align')}</span>{group.map(item)}</div>
          : <div key={i} className="table-group">{group.map(item)}</div>))}
      </div>
    </Sheet>
  );
}
