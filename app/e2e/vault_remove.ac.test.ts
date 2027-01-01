// D-3609, real-app test (L6, Appium mac2 on the built test app, D-382, TS-I7): docs/acceptance/app-shell.md FR-VLT-01
// AC-36, its last line: a vault removed from the menu `Vaults` isn't in the menu after a relaunch, and its folder is as
// it was. Contract docs/contracts/ms3-shell.md §12.5, §12.6. TEGG_TEST=1 with a temporary Application Support and
// temporary vaults (D-62). Written from the AC and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { FX, appiumDown, end, need, press, ready, session, shown, support, testEnv, textContains, tmp, tree, waitFor, waitMark, type Driver } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

const [TREZOR, KNIHOVNA, CTENI] = ['Trezor', 'Knihovna', 'Čtení'];

/** Something of the open menu that holds `name` is displayed (a vault's row, its name or its path). */
async function named(d: Driver, name: string): Promise<boolean> {
  for (const e of await d.$$(`-ios predicate string:${textContains(name)}`).catch(() => [] as any[])) if (await e.isDisplayed().catch(() => false)) return true;
  return false;
}

test('fr_vlt_01_ac36_removed_vault_stays_away_after_a_relaunch_in_the_real_app', { timeout: 600_000 }, async () => {
  await ready();
  const base = tmp('vault-remove');
  const sup = support(base);
  const vaults = join(base, 'v');
  const make = (name: string) => {
    const v = join(vaults, name);
    mkdirSync(v, { recursive: true });
    cpSync(join(FX, 'new-empty/.tegg'), join(v, '.tegg'), { recursive: true });
    return v;
  };
  let d: Driver | undefined;
  let run = 0;
  const launch = async (vault?: string) => {
    const log = join(base, `perf-${++run}.jsonl`);
    d = await session(testEnv(sup, log, { ...(vault ? { TEGG_VAULT: vault } : {}), TEGG_ROUTE: 'inbox' }));
    assert.ok(await waitMark(log, 'route-ready:inbox'), `run ${run}: the Inbox is shown`);
    return d;
  };
  try {
    // Opened in turn, so the list is Trezor (open), Knihovna, Čtení.
    for (const name of [CTENI, KNIHOVNA]) { await launch(make(name)); await end(d); }
    d = await launch(make(TREZOR));
    const before = tree(join(vaults, KNIHOVNA));
    await (await need(d, 'Vault: Trezor. Switch vault', 5000)).click();
    assert.ok(await shown(d, 'Vaults', 3000), 'the menu Vaults');
    assert.ok(await waitFor(() => named(d!, KNIHOVNA), 3000), 'setup: Knihovna is listed');
    press('down'); // the focus on Knihovna's row shows its ×
    await (await need(d, 'Remove Knihovna from the list')).click();
    assert.ok(await shown(d, 'Undo', 3000), 'the line with Undo');
    await end(d);
    d = await launch();
    await (await need(d, 'Vault: Trezor. Switch vault', 5000)).click();
    assert.ok(await shown(d, 'Vaults', 3000), 'the menu Vaults after the relaunch');
    assert.ok(await waitFor(() => named(d!, CTENI), 3000), 'Čtení is still listed');
    assert.equal(await named(d, KNIHOVNA), false, 'Knihovna is not listed after the relaunch');
    await end(d);
    d = undefined;
    assert.deepEqual(tree(join(vaults, KNIHOVNA)), before, 'its folder is as it was: bytes, mtimes and inodes');
  } finally {
    await end(d);
  }
  rmSync(base, { recursive: true, force: true });
});
