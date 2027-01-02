// The owner's report on 0.28.0 (2027-01-02): "On ANDROID when opening the app it never opens on home even if it was the
// last opened page." Only notes and days were recorded as opened, so a start always went back to the last note. D-3619,
// FR-HOM-04 AC-3: the Menu page, the phone's home, counts as the last page too. L5p (phone-webkit, phone-chromium): the
// second start gets what the first one left as the last opened page.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { PH, barButton, eventually, mainName, menuEntry, phonePage, startPhone, systemBack, tap, type PhoneHandle, type PhoneOptions } from './phone-helpers';

/** What the core would record after these `nav_opened` calls: the last one's route, else its path. */
async function recorded(core: PhoneHandle, last: PhoneOptions['last']): Promise<PhoneOptions['last']> {
  for (const c of (await core.calls()).filter((x) => x.cmd === 'nav_opened')) {
    const a = c.args as { path?: string | null; route?: string };
    const at = a.route ?? a.path;
    if (at) last = { path: at, id: null };
  }
  return last;
}

test('bug_v0280_fr_hom_04_ac3_a_start_reopens_the_menu_page_when_it_was_last', async ({ browser }) => {
  test.setTimeout(120_000);
  const mapa = { path: PH.mapa, id: null };
  const cases: [string, (p: import('@playwright/test').Page) => Promise<void>, string][] = [
    ['`Menu` from the note', async (p) => { await tap(p, barButton(p, 'Menu'), 'Menu'); }, 'Menu'],
    ['Back from the note', async (p) => { assert.equal(await systemBack(p), 'handled'); }, 'Menu'],
    ['the note, nothing else', async () => {}, 'Mapa výletu'],
    ['`Menu`, then today', async (p) => { await tap(p, barButton(p, 'Menu'), 'Menu'); await menuEntry(p, 'Today'); }, 'day'],
  ];
  for (const [how, go, want] of cases) {
    const first = await phonePage(browser);
    const core = await startPhone(first, { last: mapa });
    assert.equal(await eventually(() => mainName(first), (n) => n === 'Mapa výletu', 5000), 'Mapa výletu', `setup, ${how}: the start shows the last note`);
    await go(first);
    if (want === 'Menu') assert.equal(await eventually(() => mainName(first), (n) => n === 'Menu', 3000), 'Menu', `setup, ${how}: the Menu page shows`);
    const arrived = (n: string | null) => (want === 'day' ? !!n && n !== 'Menu' && n !== 'Mapa výletu' : n === want);
    const shown = await eventually(() => mainName(first), arrived, 3000);
    assert.ok(arrived(shown), `setup, ${how}: the page shows (got ${shown})`);
    // The page's record follows its drawing. Without one (the bug) the note stays the last page, and the next start shows it.
    const isRecord = (l: PhoneOptions['last']) => (want === 'Menu' ? l?.path === 'menu' : want === 'day' ? !!l?.path.startsWith('daily/') : l?.path === mapa.path);
    const last = await eventually(() => recorded(core, mapa), isRecord, 3000);
    await first.close();

    const second = await phonePage(browser);
    await startPhone(second, { last });
    assert.equal(await eventually(() => mainName(second), (n) => n === shown, 5000), want === 'day' ? shown : want, `${how}: the next start shows the same page`);
    if (want === 'Menu') {
      assert.equal(await second.getByRole('alert').count(), 0, `${how}: no error`);
      assert.equal(await systemBack(second), 'handled', `${how}: Back on the Menu page stays in the app (D-3154)`);
      assert.equal(await mainName(second), 'Menu', `${how}: and the Menu page stays`);
    }
    await second.close();
  }
});
