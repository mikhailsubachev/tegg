// #189 (D-2805): the push gate of D-2800…D-2804 caught fr_typ_03_ac9 flaky once: of four ⌥↑ moves only three were in
// the type file. Type settings read the type again after a `vault:changed`; a read sent before a move's write and
// answered after it was done (no write pending any more) drew the type as it was before the move, and the next ⌥↑
// moved from that order. A read is now dropped if a write was sent after it.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { fileWhen, gotoSettings, must, openTypes, original, section, sleep, typeFile, typesVault } from './types-helpers';

test('bug_189_fr_typ_03_a_type_read_sent_before_a_move_never_undoes_it', async ({ page }) => {
  const core = await openTypes(page, undefined, { vault: typesVault() });
  await gotoSettings(page, 'Schůzky', 'Schůzka');
  const schuzka = original(typeFile('schůzka'));
  const handle = await must(section(page, 'Properties').getByRole('button', { name: 'Drag to reorder Místo', exact: true }), 'handle');
  await handle.focus();
  // A re-read that answers late: sent now, answered after the first move's write.
  await page.evaluate(() => {
    const I = (window as any).__TAURI_INTERNALS__;
    const orig = I.invoke.bind(I);
    let once = true;
    I.invoke = (c: string, a: unknown, o: unknown) => {
      const r = orig(c, a, o);
      if (c !== 'type_get' || !once) return r;
      once = false;
      return r.then((v: unknown) => new Promise((res) => setTimeout(() => res(v), 600))); // read now, answered late
    };
  });
  await core.emit('vault:changed', { paths: ['Pages/Jedna.md'] });
  await sleep(50);
  await page.keyboard.press('Alt+ArrowUp');
  const items = (t: string) => t.slice(t.indexOf('attributes:\n') + 12).split(/(?=^ {2}- )/m);
  const orig = items(schuzka);
  const head = schuzka.slice(0, schuzka.indexOf('attributes:\n') + 12);
  const one = head + [...orig.slice(0, 3), orig[4], orig[3], ...orig.slice(5)].join('');
  assert.equal(await fileWhen(core, typeFile('schůzka'), (t) => t === one, 3000), one, 'the first move is written');
  await sleep(800); // the late read is in
  await page.keyboard.press('Alt+ArrowUp');
  const two = head + [...orig.slice(0, 2), orig[4], orig[2], orig[3], ...orig.slice(5)].join('');
  assert.equal(await fileWhen(core, typeFile('schůzka'), (t) => t === two, 3000), two, 'the second move starts from the first one\'s order');
});
