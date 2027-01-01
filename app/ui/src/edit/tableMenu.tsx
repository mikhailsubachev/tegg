// Table editing (docs/contracts/tables.md §2, §3; D-3607): the row and column actions as the menus and the phone's
// sheet show them, in the boards' order (FR-EDT-02 AC-37).
import type { TableAction, TeggEditor } from '@tegg/editor';
import { t } from '../i18n/catalog';
import { Icon } from '../shell/Icon';

export type TablePart = 'row' | 'column';
export type TableItem = { action: TableAction; label: string; icon: string; hint?: string; danger?: boolean };

export const TABLE_MENU: Record<TablePart, TableItem[][]> = {
  column: [
    [{ action: 'sortAscending', label: 'table.sortAscending', icon: 'table-sort-asc' }, { action: 'sortDescending', label: 'table.sortDescending', icon: 'table-sort-desc' }],
    [{ action: 'addColumnLeft', label: 'table.addColumnLeft', icon: 'table-column-left' }, { action: 'addColumnRight', label: 'table.addColumnRight', icon: 'table-column-right' },
      { action: 'moveColumnLeft', label: 'table.moveLeft', icon: 'table-left' }, { action: 'moveColumnRight', label: 'table.moveRight', icon: 'table-right' }],
    [{ action: 'alignLeft', label: 'table.alignLeft', icon: 'table-align-left' }, { action: 'alignCenter', label: 'table.alignCenter', icon: 'table-align-center' }, { action: 'alignRight', label: 'table.alignRight', icon: 'table-align-right' }],
    [{ action: 'duplicateColumn', label: 'table.duplicateColumn', icon: 'table-copy' }, { action: 'clearColumn', label: 'table.clear', icon: 'table-clear', hint: '⌫' },
      { action: 'deleteColumn', label: 'table.deleteColumn', icon: 'trash', hint: '⌘⌫', danger: true }],
  ],
  row: [
    [{ action: 'addRowAbove', label: 'table.addRowAbove', icon: 'table-row-above' }, { action: 'addRowBelow', label: 'table.addRowBelow', icon: 'table-row-below' },
      { action: 'moveRowUp', label: 'table.moveUp', icon: 'table-up' }, { action: 'moveRowDown', label: 'table.moveDown', icon: 'table-down' }],
    [{ action: 'duplicateRow', label: 'table.duplicateRow', icon: 'table-copy' }, { action: 'clearRow', label: 'table.clear', icon: 'table-clear', hint: '⌫' },
      { action: 'deleteRow', label: 'table.deleteRow', icon: 'trash', hint: '⌘⌫', danger: true }],
  ],
};

export const isAlign = (a: TableAction) => a.startsWith('align');
/** Whether every selected column has the alignment that `a` sets. */
export function alignedAs(ed: TeggEditor, a: TableAction): boolean {
  const info = ed.tableInfo();
  return !!info && info.align.slice(info.column, info.columnTo + 1).every((x) => x === a.slice(5).toLowerCase());
}

/** The items of a menu, for a `role="menu"` whose own keys move over them and click the focused one. */
export function TableMenuItems({ ed, part, onRun }: { ed: TeggEditor; part: TablePart; onRun: (a: TableAction) => void }) {
  const item = (x: TableItem) => {
    const off = !ed.commands.canTableAction(x.action);
    const align = isAlign(x.action);
    return (
      <div key={x.action} role={align ? 'menuitemradio' : 'menuitem'} tabIndex={-1} aria-label={t(x.label)} title={align ? t(x.label) : undefined}
        aria-disabled={off || undefined} aria-checked={align ? alignedAs(ed, x.action) : undefined}
        className={`option ${off ? 'disabled' : ''} ${x.danger ? 'danger' : ''}`}
        onMouseDown={(e) => e.preventDefault()} onClick={() => { if (!off) onRun(x.action); }}>
        <Icon name={x.icon} />
        {!align && <span>{t(x.label)}</span>}
        {x.hint && <span className="menu-kbd" aria-hidden="true">{x.hint}</span>}
      </div>
    );
  };
  return (
    <>
      {TABLE_MENU[part].map((group, i) => (
        <div key={i} role="group" className="table-menu-group">
          {isAlign(group[0].action)
            ? <div className="table-menu-align"><span aria-hidden="true">{t('table.align')}</span>{group.map(item)}</div>
            : group.map(item)}
        </div>
      ))}
    </>
  );
}
