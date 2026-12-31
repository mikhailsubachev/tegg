// Shared by table_cells_lists.ac.test.ts and table_cells_lists-guards.test.ts (D-3608; tables.md §4): a small note with
// a table, a compact picture of a cell with the caret in it, and the check of what is saved. No imports of the code under
// test beyond ./helpers (TS-I1).
import assert from 'node:assert/strict';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { body, open, press, type, type TeggEditor } from './helpers';

export const HEAD = '---\nid: 01JB0ZBUNKA00000000000000\ntype: page\nmodified: 2026-10-01T08:00:00+02:00\n---\n';
const TOP = ['| Č | D |', '|---|---|'];
const LAST = '| Žižkov  | konec |'; // its two spaces show a rewritten line
export const noteOf = (lines: string[]) => `${HEAD}Úvod.\n\n${lines.join('\n')}\n\nKonec.\n`;
export const openLines = (lines: string[]) => open(noteOf(lines));
/** A table of a header, a row `<src> | ž` and a last row; the cell under test is (1, 0). */
export const openCell = (src: string) => openLines([...TOP, `| ${src} | ž |`, LAST]);

const TYPES: Record<string, string> = { paragraph: 'p', bulletList: 'ul', listItem: 'li' };
/** `h2[Plán] ul[li[p[Hala^]]]`: `^` the caret, `/` a line break, `{<b>}` shown source, `*…*` bold, `@Cíl` a link. An
 *  empty paragraph before or after the rest, without the caret, isn't told apart from none (AC-42 doesn't write it). */
export function cellAt(ed: TeggEditor, row = 1, column = 0): string {
  const { state } = ed.view;
  const sel = state.selection;
  const head = sel.empty ? sel.head : -1;
  const text = (n: any, start: number): string => {
    let out = '';
    n.forEach((c: any, off: number) => {
      const p = start + off;
      let s: string;
      if (c.isText) s = head > p && head < p + c.nodeSize ? `${c.text.slice(0, head - p)}^${c.text.slice(head - p)}` : c.text;
      else if (c.type.name === 'hardBreak') s = '/';
      else if (c.type.name === 'tag') s = `#${c.attrs.value}`;
      else if (c.type.name === 'wikiLink') s = `@${String(c.attrs.value).split('|').pop()}`;
      else if (c.type.name === 'rawInline') s = `{${c.attrs.source}}`;
      else s = `?${c.type.name}`;
      if (c.marks.some((m: any) => m.type.name === 'bold')) s = `*${s}*`;
      out += (head === p ? '^' : '') + s;
    });
    return out + (head === start + n.content.size ? '^' : '');
  };
  const node = (n: any, pos: number): string => {
    const name = n.type.name === 'heading' ? `h${n.attrs.level}` : n.type.name === 'orderedList' ? `ol${n.attrs.start ?? 1}` : TYPES[n.type.name] ?? `?${n.type.name}`;
    const box = n.type.name === 'listItem' && (n.attrs.checked ?? null) !== null ? 'checklist-' : '';
    return `${box}${name}[${n.isTextblock ? text(n, pos + 1) : kids(n, pos + 1)}]`;
  };
  const kids = (n: any, start: number): string => {
    const out: string[] = [];
    n.forEach((c: any, off: number) => out.push(node(c, start + off)));
    return out.join(' ');
  };
  const at = cellPos(ed, row, column);
  return kids(state.doc.nodeAt(at), at + 1).replace(/^p\[\](?: |$)/, '').replace(/(?:^| )p\[\]$/, '');
}
export function cellPos(ed: TeggEditor, row: number, column: number): number {
  const table = ed.view.state.doc.child(1);
  assert.equal(table.type.name, 'table', 'the second block is an editable table');
  assert.ok(row < table.childCount && column < table.child(row).childCount, `cell (${row}, ${column}) exists`);
  let p = ed.view.state.doc.child(0).nodeSize + 1;
  for (let r = 0; r < row; r++) p += table.child(r).nodeSize;
  p += 1;
  for (let c = 0; c < column; c++) p += table.child(row).child(c).nodeSize;
  return p;
}
/** The position of `text` in the cell, before it or after it. */
export function textPos(ed: TeggEditor, text: string, side: 'start' | 'end', row = 1, column = 0): number {
  const at = cellPos(ed, row, column);
  let found = -1;
  ed.view.state.doc.nodeAt(at).descendants((n: any, p: number) => {
    const i = found < 0 && n.isText ? n.text.indexOf(text) : -1;
    if (i >= 0) found = at + 1 + p + i;
  });
  assert.ok(found >= 0, `${JSON.stringify(text)} is in cell (${row}, ${column}): ${cellAt(ed, row, column)}`);
  return side === 'end' ? found + text.length : found;
}
export function caretAt(ed: TeggEditor, pos: number) {
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, pos)));
}
export const put = (ed: TeggEditor, text: string, side: 'start' | 'end' = 'end', row = 1, column = 0) => caretAt(ed, textPos(ed, text, side, row, column));
/** The caret into the empty cell (1, 0). */
export const putEmpty = (ed: TeggEditor) => caretAt(ed, cellPos(ed, 1, 0) + 2);
export function selectCells(ed: TeggEditor, r1: number, c1: number, r2: number, c2: number) {
  ed.view.dispatch(ed.view.state.tr.setSelection(CellSelection.create(ed.view.state.doc, cellPos(ed, r1, c1), cellPos(ed, r2, c2)) as any));
}
/** `⏎`, `⇧⏎`, `⇥`, `⇧⇥`, `⌫` and `⌦` are pressed, `⌘Z` is undo, anything else is typed. */
export function keys(ed: TeggEditor, ...steps: string[]) {
  const KEYS: Record<string, [string, boolean]> = { '⏎': ['Enter', false], '⇧⏎': ['Enter', true], '⇥': ['Tab', false], '⇧⇥': ['Tab', true], '⌫': ['Backspace', false], '⌦': ['Delete', false] };
  for (const s of steps) {
    if (s === '⌘Z') assert.equal(ed.commands.undo(), true, 'undo');
    else if (KEYS[s]) press(ed, KEYS[s][0], { shift: KEYS[s][1] });
    else type(ed, s);
  }
}

const bare = (s: string) => s.replace('^', '');
/** The space a tag needs before it at the start of a line (AC-42) isn't text of its own, whether the editor holds it or not. */
const tagSpace = (s: string) => s.replace(/([[/]) +#/g, '$1#');
/** The table's lines after a save; `Úvod.` and `Konec.` keep their bytes and the note opens as an editable table. */
export async function savedLines(ed: TeggEditor, what: string): Promise<string[]> {
  const out = await ed.save().catch((e: unknown) => assert.fail(`${what}: save() refused: ${String(e)}`));
  assert.ok(out !== null, `${what}: the note is written`);
  const b = await body(out!);
  assert.ok(b.startsWith('Úvod.\n\n') && b.endsWith('\n\nKonec.\n'), `${what}: the other blocks keep their bytes:\n${b}`);
  return b.slice('Úvod.\n\n'.length, -'\n\nKonec.\n'.length).split('\n');
}
/** The source of cell (1, 0) of `openCell` after a save. The other lines and the cell `ž` are as they were, and the
 *  saved cell reads back as what the editor showed (AC-42), with nothing to write. */
export async function savedCell(ed: TeggEditor, what: string): Promise<string> {
  const shown = bare(cellAt(ed)).replace(/^p\[\](?: |$)/, '').replace(/(?:^| )p\[\]$/, '');
  const lines = await savedLines(ed, what);
  assert.deepEqual([lines.length, lines[0], lines[1], lines[3]], [4, ...TOP, LAST], `${what}: no other line changes:\n${lines.join('\n')}`);
  const { tableCells } = (await import('@tegg/doc')) as unknown as { tableCells(raw: string): { rows: string[][] } };
  const row = tableCells(lines.join('\n')).rows[1];
  assert.deepEqual(row.slice(1), ['ž'], `${what}: the row's other cell:\n${lines[2]}`);
  const again = await openLines(lines);
  assert.equal(tagSpace(bare(cellAt(again))), tagSpace(shown), `${what}: ${row[0]} reads back as it was shown`);
  assert.equal(await again.save(), null, `${what}: read back, nothing to write`);
  return row[0];
}
