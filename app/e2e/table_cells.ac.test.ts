// FR-EDT-02 AC-49 real-app test (L6, Appium mac2 on the built test app, D-382): lists and headings in a table cell in the
// real app, D-3608 (docs/acceptance/editor.md). Interface docs/contracts/tables.md §4.
// Always TEGG_TEST=1 with TEGG_NOW, a temporary Application Support and a temporary copy of the synthetic editor fixture
// (D-62). Written from the AC and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FX, NOW, appiumDown, changedPaths, end, need, press, ready, session, support, testEnv, tmp, tree, typeAscii, waitFile, waitMark, type Driver } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

/** macOS would capitalize `patro` in its own suggestion bubble, when the Mac's keyboard settings say so. */
const NO_AUTO_TEXT = ['-NSAutomaticCapitalizationEnabled', 'NO', '-NSAutomaticSpellingCorrectionEnabled', 'NO', '-NSAutomaticPeriodSubstitutionEnabled', 'NO'];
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

test('fr_edt_02_ac49_a_list_and_a_heading_in_a_cell_in_the_real_app', { timeout: 300_000 }, async () => {
  await ready();
  const base = tmp('table-cells');
  const vault = join(base, 'Editor');
  cpSync(join(FX, 'editor'), vault, { recursive: true });
  cpSync(join(FX, 'new-empty/.tegg'), join(vault, '.tegg'), { recursive: true });
  const file = join(vault, PATH);
  writeFileSync(file, note([HEAD, RULE, CASA, ZIZKOV, CASLAV, HALA]));
  const before = tree(vault);
  const log = join(base, 'perf.jsonl');
  let d: Driver | undefined;
  /** Waits for the file with these table lines. Everything else keeps its bytes. */
  const saves = async (want: string[], what: string) => {
    const ok = (t: string | null) => {
      const got = (t ?? '').split('\n').filter((l) => l.startsWith('|'));
      return got.length === want.length && want.every((w, i) => got[i] === w) && blank(t) === blank(note(got));
    };
    const t = await waitFile(file, ok, 5000);
    assert.ok(ok(t), `${what}: the file is\n${t}`);
    assert.deepEqual(changedPaths(before, tree(vault)), [PATH], `${what}: no other file is written`);
  };
  try {
    d = await session(testEnv(support(base), log, { TEGG_VAULT: vault, TEGG_ROUTE: `note/${PATH}`, TEGG_NOW: NOW }), { args: NO_AUTO_TEXT });
    assert.ok(await waitMark(log, 'note-ready'), 'Tabulka is shown (note-ready)');
    await need(d, 'Note body', 5000);
    // Hala becomes a list of two items: `- ` at its start, a second item after ⏎
    await (await need(d, 'Hala')).click(); // l6-name: a cell's text in the note this test writes
    press('left', ['command']);
    typeAscii('- ');
    press('right', ['command']);
    press('enter');
    typeAscii('patro');
    await saves([HEAD, RULE, CASA, ZIZKOV, CASLAV, '| <ul><li>Hala</li><li>patro</li></ul> | 80 | €2,100 | 2027-01-05 |'], 'a list in a cell');
    // text under the heading typed in Casa's second line
    await (await need(d, 'Casa')).click(); // l6-name: a cell's text in the note this test writes
    press('right', ['command']);
    press('enter', ['shift']);
    typeAscii('## Plan');
    await saves([HEAD, RULE, '| Casa<h2>Plan</h2> | 40 | €1,250 | 2026-11-03 |', ZIZKOV, CASLAV, '| <ul><li>Hala</li><li>patro</li></ul> | 80 | €2,100 | 2027-01-05 |'], 'a heading in a cell');
  } finally {
    await end(d);
    rmSync(base, { recursive: true, force: true });
  }
});
