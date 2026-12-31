# Table editing: Interface Contract

- **Status:** 2026-12-31, D-3607. ACs: `docs/acceptance/editor.md` FR-EDT-02 AC-29…AC-39, `docs/acceptance/android-edit.md` FR-EDT-02 AC-40. Boards: `design/edit-note-page/{Tables,TablesDark,MobileTables,MobileTablesDark}.dc.html`.
- **Builds on** [ms3-shell.md](ms3-shell.md) §13 (the editor, `tableAction`), [android-edit.md](android-edit.md) §8 (the bar), §13.3 (page-local commands), [android-phone.md](android-phone.md) §8.4 (`Sheet`).
- **Writes.** Only through the editor's ordinary save. No IPC, no file format key, no setting.

## 1. The editor (`@tegg/editor`)

```ts
export type TableAction =
  | 'addRowAbove' | 'addRowBelow' | 'moveRowUp' | 'moveRowDown' | 'duplicateRow' | 'clearRow' | 'deleteRow'
  | 'sortAscending' | 'sortDescending'
  | 'addColumnLeft' | 'addColumnRight' | 'moveColumnLeft' | 'moveColumnRight'
  | 'alignLeft' | 'alignCenter' | 'alignRight' | 'duplicateColumn' | 'clearColumn' | 'deleteColumn'
  | 'appendRow' | 'appendColumn'
/** The table at the selection: its document position, the selected rows and columns (one each for a caret), its size. */
export type TableInfo = { pos: number; row: number; rowTo: number; column: number; columnTo: number; rows: number; columns: number; align: ('left' | 'center' | 'right' | null)[] }

TeggEditor.tableInfo(): TableInfo | null                      // null outside a table
TeggEditor.commands.tableAction(a: TableAction): boolean      // at the selection; false and no transaction when not available
TeggEditor.commands.canTableAction(a: TableAction): boolean
TeggEditor.commands.selectTableRow(pos: number, row: number): boolean        // a cell selection of the whole row
TeggEditor.commands.selectTableColumn(pos: number, column: number): boolean
/** Moves one row or column so that it comes to stand at index `to`; row 0 neither moves nor is a target. */
TeggEditor.commands.moveTableRow(pos: number, from: number, to: number): boolean
TeggEditor.commands.moveTableColumn(pos: number, from: number, to: number): boolean
TeggEditor.commands.caretInCell(): boolean                    // selected cells give way to a caret in one of them
TeggEditor.onBlocks(f: () => void): () => void                // after a change of the blocks; not for a save or a header-only reload

/** AC-33: compares two cells' shown texts, ascending; empty texts are the caller's. */
export function compareCells(a: string, b: string): number
```

- One transaction per call, one undo step; the table's `align` is always `null` or one entry per column.
- `tableAction` after an action on a selection of whole rows or columns leaves a caret (§ACs AC-29, AC-31), except the moves, sort, clear and align, which keep what was selected.
- Keys (AC-34, AC-35) are the editor's own key bindings: `Enter`, `Shift-Enter`, `Tab`, `Shift-Tab`, `Backspace`, `Delete`, `Mod-Backspace`.
- `moveTableRow` and `moveTableColumn` return false when nothing moves. Selected cells carry the class `selectedCell`.
- A `<br>` tag in a cell is a `hardBreak` node, in any table; its written form is kept when it isn't `<br>`.
- `@tegg/doc` exports `cellBreaks(children)`: a cell's mdast children with each `<br>` tag (any case, `/` and spaces allowed) as a `break` node.

## 2. The Mac (`app/ui/src/edit/TableControls.tsx`)

| Control | Role, name | `data-command` |
| --- | --- | --- |
| Column handle, row handle | `button` `Column actions`, `Row actions` | `edit.blockMenu` |
| + bars | `button` `Add column`, `Add row` | `table.appendColumn`, `table.appendRow` |
| Menus | `menu` `Column actions`, `Row actions`, `menuitem` (the key hints ⌫ and ⌘⌫ are `aria-hidden`); the three alignments are `menuitemradio` | |
| Drop line | `.table-drop-line`, only while dragging | |

- Commands (`shell/commands.ts`): `table.<action>` for each `TableAction`, section `edit`, needs a vault, `disabled()` gives the reason of AC-38 outside a table; titles are catalog keys `cmd.table.<action>` = `Table: …`. `ShellActions.tableBlocked(): string | null`; the edit action is `table.<action>`.
- Titles: `Insert row above`, `Insert row below`, `Move row up`, `Move row down`, `Duplicate row`, `Clear row`, `Delete row`, `Sort smallest first`, `Sort largest first`, `Insert column left`, `Insert column right`, `Move column left`, `Move column right`, `Align left`, `Align center`, `Align right`, `Duplicate column`, `Clear column`, `Delete column`, `Add row at the end`, `Add column at the end`, each after `Table: `.
- Block menu: `Row`, `Column` (`menuitem`) after `Delete column`.

## 3. The phone (`app/ui/src/phone/TableSheet.tsx`)

- The bar's `Table` button: `edit.table`, first. The sheet: `dialog` `Table`; `tablist` `Table` with `tab` `Row`, `Column` (`table.tab:row`, `table.tab:column`); each action a `button` with the menu's name and `data-command="table.<action>"`; alignments `aria-pressed`.
- However the sheet closes, the focus goes back to the body.
- The sheet belongs to the editor pane, not the bar: the bar goes away with the keyboard.
