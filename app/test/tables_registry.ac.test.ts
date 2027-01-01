// Table editing (D-3607), L1: the palette's `Table: …` commands (docs/acceptance/editor.md FR-EDT-02 AC-38; contract
// docs/contracts/tables.md §2). The block menu's `Row` / `Column` and the palette on screen are L5.
// Modules load dynamically (TS-I1). Written from the AC and the contract only (D-61).
import { beforeEach, test } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
type Command = { id: string; title: string; vars?: Record<string, string>; section?: string; needsVault?: boolean; disabled?: () => string | null; run: (ctx: unknown) => unknown };
async function load(path: string): Promise<Mod | null> {
  try {
    return (await import(/* @vite-ignore */ path)) as Mod;
  } catch {
    return null;
  }
}
async function mods() {
  const cat = await load('../ui/src/i18n/catalog.ts');
  const cmd = await load('../ui/src/shell/commands.ts');
  assert.ok(cat && cmd, 'catalog and commands modules load');
  return { cat: cat!, cmd: cmd! };
}
beforeEach(async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  cat?.setCatalog?.(cat.en, 'en');
});

const REASON = 'Put the cursor in a table first';
/** tables.md §1 `TableAction` and §2's titles, each after `Table: `. */
const ACTIONS: [string, string][] = [
  ['addRowAbove', 'Insert row above'], ['addRowBelow', 'Insert row below'], ['moveRowUp', 'Move row up'], ['moveRowDown', 'Move row down'],
  ['duplicateRow', 'Duplicate row'], ['clearRow', 'Clear row'], ['deleteRow', 'Delete row'],
  ['sortAscending', 'Sort smallest first'], ['sortDescending', 'Sort largest first'],
  ['addColumnLeft', 'Insert column left'], ['addColumnRight', 'Insert column right'], ['moveColumnLeft', 'Move column left'], ['moveColumnRight', 'Move column right'],
  ['alignLeft', 'Align left'], ['alignCenter', 'Align center'], ['alignRight', 'Align right'],
  ['duplicateColumn', 'Duplicate column'], ['clearColumn', 'Clear column'], ['deleteColumn', 'Delete column'],
  ['appendRow', 'Add row at the end'], ['appendColumn', 'Add column at the end'],
];
const ctx = (blocked: string | null, calls: string[] = []) => ({
  vault: { name: 'Tabulky', path: '/tmp/Tabulky', placeholders: 0 },
  types: [{ key: 'page', name: 'Page', plural: 'Pages', folder: 'Pages', icon: 'file-text', color: 'gray', system: true, invalid: false }],
  counts: { page: 1 },
  route: { id: 'note/<path>', path: 'Pages/Tabulka.md' },
  actions: { tableBlocked: () => blocked, edit: (a: string) => { calls.push(a); } },
});
const tableCommands = (cmd: Mod, c: unknown) => (cmd.commands(c) as Command[]).filter((x) => x.id.startsWith('table.'));
const ids = ACTIONS.map(([a]) => `table.${a}`);

test('fr_edt_02_ac38_every_table_action_is_a_palette_command', async () => {
  const { cat, cmd } = await mods();
  const list = tableCommands(cmd, ctx(null));
  assert.deepEqual(list.map((c) => c.id).sort(), [...ids].sort(), 'one command per TableAction, each once');
  for (const [a, text] of ACTIONS) {
    const c = list.find((x) => x.id === `table.${a}`)!;
    assert.equal(c.title, `cmd.table.${a}`, `${a}: the title is a catalog key`);
    assert.equal(cat.en[c.title], `Table: ${text}`, `${a}: its text`);
    assert.deepEqual([c.section, c.needsVault], ['edit', true], `${a}: section and vault`);
  }
});

test('fr_edt_02_ac38_table_commands_are_disabled_outside_a_table', async () => {
  const { cat, cmd } = await mods();
  assert.ok(Object.values(cat.en as Record<string, string>).includes(REASON), `the catalog has "${REASON}"`);
  const reasons = (blocked: string | null) =>
    Object.fromEntries(tableCommands(cmd, ctx(blocked)).map((c) => {
      const r = c.disabled?.() ?? null;
      return [c.id, r !== null && r in cat.en ? cat.t(r) : r];
    }));
  assert.deepEqual(reasons(REASON), Object.fromEntries(ids.map((id) => [id, REASON])), 'each gives the reason');
  assert.deepEqual(reasons(null), Object.fromEntries(ids.map((id) => [id, null])), 'each is enabled in a table');
});

test('fr_edt_02_ac38_table_commands_run_the_edit_action', async () => {
  const { cmd } = await mods();
  const calls: string[] = [];
  const c = ctx(null, calls);
  const list = tableCommands(cmd, c);
  assert.equal(list.length, ACTIONS.length, 'the table commands are registered');
  for (const id of ids) await list.find((x) => x.id === id)!.run(c);
  assert.deepEqual(calls, ids, 'each runs the editor action of its own id');
});
