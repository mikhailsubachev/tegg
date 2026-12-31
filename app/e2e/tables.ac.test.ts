// FR-EDT-02 AC-39 real-app test (L6, Appium mac2 on the built test app, D-382): table editing in the real app, D-3607
// (docs/acceptance/editor.md): `Table: Insert row below` and `Table: Sort largest first` from the palette, and ⇧⏎ in a
// cell, each write the expected file and nothing else. Interface docs/contracts/tables.md §1, §2.
// Always TEGG_TEST=1 with TEGG_NOW, a temporary Application Support and a temporary copy of the synthetic editor fixture
// (D-62). Written from the AC and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FX, NOW, appiumDown, changedPaths, end, need, palette, press, ready, session, support, testEnv, tmp, tree, typeAscii, waitFile, waitMark, type Driver } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

const PATH = 'Pages/Tabulka.md';
const HEAD = '| Místo | Kapacita | Cena | Termín |';
const RULE = '|:---|---:|---|---|';
const CASA = '| Casa  | 40 | €1,250 | 2026-11-03 |';
const ZIZKOV = '| Žižkov | 120 |  | 2026-10-28 |';
const CASLAV = '| Čáslav | 9 | €980 | |';
const HALA = '| Hala | 80 | €2,100 | 2027-01-05 |';
const front = (modified: string) => `---\nid: 01JB0E0000000000000000T361\ntype: page\ntitle: Tabulka\ncreated: 2026-10-01T09:00:00+02:00\nmodified: ${modified}\n---\n`;
const note = (lines: string[]) => `${front('2026-10-01T09:00:00+02:00')}Úvod.\n\n${lines.join('\n')}\n\nKonec.\n`;
const blank = (t: string | null) => (t ?? '').replace(/^modified: .*$/m, 'modified: <x>');
const isEmptyRow = (l: string) => /^\|(\s*\|){4}\s*$/.test(l);

test('fr_edt_02_ac39_tables_in_the_real_app', { timeout: 300_000 }, async () => {
  await ready();
  const base = tmp('tables');
  const vault = join(base, 'Editor');
  cpSync(join(FX, 'editor'), vault, { recursive: true });
  cpSync(join(FX, 'new-empty/.tegg'), join(vault, '.tegg'), { recursive: true });
  const file = join(vault, PATH);
  writeFileSync(file, note([HEAD, RULE, CASA, ZIZKOV, CASLAV, HALA]));
  const before = tree(vault);
  const log = join(base, 'perf.jsonl');
  let d: Driver | undefined;
  /** Waits for the file with these table lines; `null` stands for an empty row. Everything else keeps its bytes. */
  const saves = async (want: (string | null)[], what: string) => {
    const ok = (t: string | null) => {
      const got = (t ?? '').split('\n').filter((l) => l.startsWith('|'));
      return got.length === want.length && want.every((w, i) => (w === null ? isEmptyRow(got[i]) : got[i] === w)) && blank(t) === blank(note(got));
    };
    const t = await waitFile(file, ok, 5000);
    assert.ok(ok(t), `${what}: the file is\n${t}`);
    assert.deepEqual(changedPaths(before, tree(vault)), [PATH], `${what}: no other file is written`);
  };
  try {
    d = await session(testEnv(support(base), log, { TEGG_VAULT: vault, TEGG_ROUTE: `note/${PATH}`, TEGG_NOW: NOW }));
    assert.ok(await waitMark(log, 'note-ready'), 'Tabulka is shown (note-ready)');
    await need(d, 'Note body', 5000);
    // the caret in Casa: a row below it
    await (await need(d, 'Casa')).click(); // l6-name: a cell's text in the note this test writes
    palette('Table: Insert row below');
    await saves([HEAD, RULE, CASA, null, ZIZKOV, CASLAV, HALA], 'Table: Insert row below');
    // the caret in Cena's column: prices from the largest, the empty ones last in their order
    await (await need(d, '€980')).click(); // l6-name: a cell's text in the note this test writes
    palette('Table: Sort largest first');
    await saves([HEAD, RULE, HALA, CASA, CASLAV, null, ZIZKOV], 'Table: Sort largest first');
    // a second line in Hala
    await (await need(d, 'Hala')).click(); // l6-name: a cell's text in the note this test writes
    press('right', ['command']);
    press('enter', ['shift']);
    typeAscii('patro');
    await saves([HEAD, RULE, '| Hala<br>patro | 80 | €2,100 | 2027-01-05 |', CASA, CASLAV, null, ZIZKOV], '⇧⏎ in a cell');
  } finally {
    await end(d);
    rmSync(base, { recursive: true, force: true });
  }
});
