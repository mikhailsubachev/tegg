// D-3611, L5p (the phone layout at 412 × 915, fake core): the themes Cream and Anthracite and the footer of the Menu
// page. The phone parts of FR-UX-05 AC-46, AC-47 and FR-SET-02 AC-13, AC-14, and FR-UX-01 AC-16. Written from
// docs/acceptance/themes.md and docs/contracts/themes.md only (D-61). Every lookup goes through `must`/`seen` and
// node:assert, so a missing element is an AssertionError, not a Playwright timeout (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import type { UiStateDto } from '../ui/test/fake-core';
import { axeContrast, colourLeaks } from './read-helpers';
import {
  FRAME, INSETS, PH, assertZeroWrites, eventually, fileStateOf, hitArea, main, mainName, menuPage, must, phonePage, rect, rx, sheet, sleep, startPhone, systemBack, systemDark, tap, ui,
  type PhoneHandle,
} from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague' });

type Shown = 'light' | 'cream' | 'anthracite' | 'dark';
type Pair = Pick<UiStateDto, 'themeLight' | 'themeDark'>;
const CHOICES = ['System', 'Light', 'Cream', 'Anthracite', 'Dark'];
const SCHEME: Record<Shown, 'light' | 'dark'> = { light: 'light', cream: 'light', anthracite: 'dark', dark: 'dark' };
const PAIR: Pair = { themeLight: 'cream', themeDark: 'anthracite' };
const LINE = 'Cream by day, Anthracite at night';

const state = (theme: UiStateDto['theme'], pair: Pair = {}) => ui({ theme, extra: pair });
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
async function themeIs(page: Page, want: Shown, how: string, ms = 1000) {
  assert.equal(await eventually(() => theme(page), (v) => v === want, ms), want, how);
}
async function shows(page: Page, name: string, how: string) {
  assert.equal(await eventually(() => mainName(page), (n) => n === name, 5000), name, how);
}
const group = (page: Page, name: string) => main(page).getByRole('radiogroup', { name, exact: true });
const option = (page: Page, g: string, name: string) => group(page, g).getByRole('radio', { name, exact: true });
const footer = (page: Page, name: string) => menuPage(page).getByRole('button', { name, exact: true });
const themeSheet = (page: Page) => sheet(page, 'Theme');
const sheetRadio = (page: Page, name: string) => themeSheet(page).getByRole('radiogroup', { name: 'Theme', exact: true }).getByRole('radio', { name, exact: true });
const namesOf = (items: Locator, checked = false) => items.evaluateAll((es, only) => es
  .filter((e) => !only || e.getAttribute('aria-checked') === 'true' || (e as HTMLInputElement).checked === true)
  .map((e) => (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? '').trim()), checked);
const commandOf = (l: Locator) => l.first().evaluate((e) => e.closest('[data-command]')?.getAttribute('data-command') ?? null);
async function openSheet(page: Page) {
  await tap(page, footer(page, 'Theme'), 'the button "Theme" of the Menu page');
  await must(themeSheet(page), 'the sheet "Theme"');
  // A tap goes to a point, so the sheet must have finished sliding in.
  let last = -1;
  const still = async () => { const top = (await rect(themeSheet(page)))?.top ?? -1; const same = top === last; last = top; return same; };
  assert.ok(await eventually(still, (v) => v, 2000), 'the sheet comes to rest');
}
async function sheetCloses(page: Page, how: string) {
  assert.equal(await eventually(() => themeSheet(page).count(), (n) => n === 0, 1500), 0, `${how}: the sheet closes`);
}

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-46

for (const t of ['cream', 'anthracite'] as const) {
  test(`fr_ux_05_ac46_phone_${t}_has_contrast_and_only_its_tokens`, async ({ browser }) => {
    test.setTimeout(120_000);
    const failures: string[] = [];
    for (const [what, route, name] of [['the Menu page', 'menu', 'Menu'], ['a note', `note/${PH.mapa}`, 'Mapa výletu'], ['settings/appearance', 'settings/appearance', 'Settings: Appearance'], ['the sheet Theme', 'menu', 'Menu']] as const) {
      const page = await phonePage(browser);
      await startPhone(page, { route, uiState: state(t) });
      await themeIs(page, t, `${what}: the stored theme ${t} shows`);
      await shows(page, name, `${what} is shown`);
      if (what === 'the sheet Theme') await openSheet(page);
      // Polled: a colour may still be in its transition just after the page or the sheet opened.
      for (const n of await eventually(() => axeContrast(page), (v) => v.length === 0, 1500)) failures.push(`${what}: color-contrast ${n}`);
      for (const n of await eventually(() => colourLeaks(page, t as 'light'), (v) => v.length === 0, 1500)) failures.push(`${what}: not a token: ${n}`);
      await page.close();
    }
    assert.deepEqual(failures, []);
  });
}

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-47

test('fr_ux_05_ac47_phone_bars_and_color_scheme_follow_the_scheme', async ({ browser }) => {
  for (const t of ['cream', 'anthracite'] as const) {
    const page = await phonePage(browser);
    const core = await startPhone(page, { route: 'menu', uiState: state(t), colorScheme: SCHEME[t] === 'light' ? 'dark' : 'light' }); // the opposite system
    await themeIs(page, t, `the stored theme ${t} shows`);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.scheme, getComputedStyle(document.documentElement).colorScheme]), [SCHEME[t], SCHEME[t]], `${t}: data-scheme and the computed color-scheme`);
    const last = async () => (await core.windowCalls()).at(-1);
    assert.equal(await eventually(last, (v) => v === (SCHEME[t] === 'dark'), 1000), SCHEME[t] === 'dark', `${t}: android_window gets dark: ${SCHEME[t] === 'dark'}`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-13

test('fr_set_02_ac13_phone_appearance_has_five_themes_and_the_pair_of_system', async ({ page }) => {
  const core = await startPhone(page, { route: 'settings/appearance', uiState: undefined, colorScheme: 'light' });
  for (const [g, names, checked] of [['Theme', CHOICES, 'System'], ['When light', ['Light', 'Cream'], 'Light'], ['When dark', ['Anthracite', 'Dark'], 'Dark']] as const) {
    const radios = (await must(group(page, g), `radiogroup "${g}"`)).getByRole('radio');
    assert.deepEqual(await namesOf(radios), [...names], `${g}: the options in order`);
    assert.deepEqual(await namesOf(radios, true), [checked], `${g}: checked on a fresh install`);
  }
  await must(main(page).getByText('The two looks that System switches between.', { exact: true }), 'the note under the pair');
  await page.evaluate(() => {
    const w = window as any;
    w.__themeAt = [];
    new MutationObserver(() => w.__themeAt.push([document.documentElement.dataset.theme, performance.now()])).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('click', () => { w.__clickAt = performance.now(); w.__themeAt = []; }, true);
  });
  const choose = async (g: string, name: string, want: Shown) => {
    await tap(page, option(page, g, name), `${g}: the option ${name}`);
    await themeIs(page, want, `${g}: ${name} shows ${want}`);
    const dt = await page.evaluate((w) => { const x = window as any; const hit = x.__themeAt.find(([t]: [string]) => t === w); return hit ? hit[1] - x.__clickAt : Infinity; }, want);
    assert.ok(dt <= 100, `${g}: ${name} applied after ${dt} ms`);
    assert.deepEqual(await namesOf(group(page, g).getByRole('radio'), true), [name], `${g}: ${name} is checked`);
    assert.equal(await option(page, g, name).evaluate((e) => e === document.activeElement), true, `${g}: the focus stays on ${name}`);
    for (const other of ['When light', 'When dark']) await must(group(page, other), `${other} with ${g}: ${name}`);
  };
  for (const [name, want] of [['Cream', 'cream'], ['Anthracite', 'anthracite'], ['Light', 'light'], ['Dark', 'dark'], ['System', 'light']] as const) await choose('Theme', name, want);
  await choose('When light', 'Cream', 'cream');
  await systemDark(page, true);
  await themeIs(page, 'dark', 'Android\'s night mode is on now');
  await choose('When dark', 'Anthracite', 'anthracite');
  const kept = () => core.uiState().then((s) => [s?.theme, s?.themeLight, s?.themeDark].join());
  assert.equal(await eventually(kept, (v) => v === 'system,cream,anthracite', 2000), 'system,cream,anthracite', 'stored in private storage');
});

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-14

test('fr_set_02_ac14_phone_system_follows_androids_night_mode_with_the_pair', async ({ browser }) => {
  const page = await phonePage(browser);
  await startPhone(page, { route: 'settings/appearance', uiState: state('system', PAIR), colorScheme: 'light' });
  await themeIs(page, 'cream', 'System by day');
  await systemDark(page, true);
  await themeIs(page, 'anthracite', 'Android\'s night mode on');
  await systemDark(page, false);
  await themeIs(page, 'cream', 'and off again');
  await tap(page, option(page, 'When light', 'Light'), 'When light: Light');
  await themeIs(page, 'light', 'When light applies at once by day');
  await page.close();
  for (const t of ['light', 'cream', 'anthracite', 'dark'] as const) {
    const p = await phonePage(browser);
    await startPhone(p, { route: 'settings/appearance', uiState: state(t, PAIR), colorScheme: 'light' });
    for (const night of [true, false]) {
      await systemDark(p, night);
      await sleep(300); // fixed-wait: shows that the theme does not change, which has no event to wait for
      assert.equal(await theme(p), t, `${t} chosen: night mode ${night ? 'on' : 'off'} changes nothing`);
    }
    await p.close();
  }
});

// A guard for a UI state of an older version on the phone.
test('fr_set_02_ac14_phone_a_ui_state_without_the_pair_gives_light_and_dark', async ({ page }) => {
  await startPhone(page, { route: 'menu', uiState: state('system'), colorScheme: 'light' });
  await themeIs(page, 'light', 'by day');
  await systemDark(page, true);
  await themeIs(page, 'dark', 'at night');
});

// ------------------------------------------------------------------------------------------------ FR-UX-01 AC-16

async function startMenu(page: Page, uiState: UiStateDto): Promise<PhoneHandle> {
  const core = await startPhone(page, { route: 'menu', uiState, colorScheme: 'light' });
  await must(menuPage(page), 'the Menu page');
  return core;
}

test('fr_ux_01_ac16_theme_and_vault_settings_stand_right_of_the_version', async ({ page }) => {
  await startMenu(page, state('light'));
  const names = ['Tegg: About and Settings', 'Theme', 'Vault settings'];
  for (const n of names) await must(footer(page, n), `the button "${n}" on the Menu page`);
  await footer(page, 'Theme').scrollIntoViewIfNeeded();
  const [v, t, s] = await Promise.all(names.map(async (n) => (await rect(footer(page, n)))!));
  const how = JSON.stringify([v, t, s]);
  assert.ok(v.right <= t.left + 0.5 && t.right <= s.left + 0.5, `the version, Theme, Vault settings from left to right without overlap (${how})`);
  const mid = (r: { top: number; bottom: number }) => (r.top + r.bottom) / 2;
  assert.ok(Math.abs(mid(v) - mid(t)) <= 1.5 && Math.abs(mid(t) - mid(s)) <= 1.5, `in one row (${how})`);
  assert.ok(s.right <= page.viewportSize()!.width, `inside the screen (${how})`);
  for (const n of names.slice(1)) {
    const h = await hitArea(footer(page, n));
    assert.ok(h.width >= 48 && h.height >= 48, `${n}: at least 48 × 48 px (${JSON.stringify(h)})`);
  }
  const lower = await menuPage(page).evaluate((nav, bottom) => [...nav.querySelectorAll('button, a')].filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().top >= bottom - 1).length, Math.max(v.bottom, t.bottom, s.bottom));
  assert.equal(lower, 0, 'it is the last row');
  assert.deepEqual([await commandOf(footer(page, 'Theme')), await commandOf(footer(page, 'Vault settings'))], ['app.themeMenu', 'goto.settings/vault'], 'their commands');
  assert.deepEqual([await footer(page, 'Theme').getAttribute('aria-haspopup'), await footer(page, 'Theme').getAttribute('aria-expanded')], ['dialog', 'false'], 'Theme opens a dialog');
});

test('fr_ux_01_ac16_theme_sheet_has_five_options_and_a_tap_applies_and_closes', async ({ page }) => {
  const core = await startMenu(page, state('system', PAIR));
  const before = await fileStateOf(core);
  let stored = 'System';
  for (const [name, want] of [['Light', 'light'], ['Cream', 'cream'], ['Anthracite', 'anthracite'], ['Dark', 'dark'], ['System', 'cream']] as const) {
    await openSheet(page);
    const radios = themeSheet(page).getByRole('radiogroup', { name: 'Theme', exact: true }).getByRole('radio');
    // By accessible name: System's second line is its description, not part of the name.
    assert.equal(await radios.count(), 5, 'five options');
    const tops: number[] = [];
    for (const n of CHOICES) {
      tops.push((await rect(sheetRadio(page, n)))?.top ?? NaN);
      assert.equal(await sheetRadio(page, n).isChecked(), n === stored, `${n}: checked only when stored (${stored})`);
    }
    assert.ok(tops.every((y, i) => i === 0 || y > tops[i - 1]), `the five options in order (${tops})`);
    if (stored === 'System') {
      assert.equal(await main(page).locator('[data-command="app.themeMenu"]').first().getAttribute('aria-expanded'), 'true', 'aria-expanded while open');
      assert.equal(await sheetRadio(page, 'System').getAttribute('aria-description'), LINE, 'System\'s description');
      await must(themeSheet(page).getByText(LINE, { exact: true }), 'System\'s second line');
      for (const n of CHOICES) {
        const r = (await rect(sheetRadio(page, n)))!;
        assert.ok(r.height >= 47.5, `${n}: at least 48 px high (${r.height})`);
        assert.equal(await commandOf(sheetRadio(page, n)), `theme.${n.toLowerCase()}`, `${n}: its command`);
      }
      const box = (await rect(themeSheet(page)))!;
      assert.ok(box.bottom >= FRAME.height - INSETS.bottom - 1 && box.top > FRAME.height / 4, `a bottom sheet (${JSON.stringify(box)})`);
    }
    await tap(page, sheetRadio(page, name), `the option ${name}`);
    await sheetCloses(page, name);
    await themeIs(page, want, `${name} applied`);
    assert.equal(await eventually(() => core.uiState().then((s) => s?.theme), (v) => v === name.toLowerCase(), 1500), name.toLowerCase(), `${name} stored`);
    await shows(page, 'Menu', `${name}: still on the Menu page`);
    stored = name;
  }
  await assertZeroWrites(core, before, 'choosing themes');
});

test('fr_ux_01_ac16_scrim_close_and_back_close_the_sheet_unchanged', async ({ page }) => {
  const core = await startMenu(page, state('cream'));
  for (const how of ['the scrim', 'Close', 'Back'] as const) {
    await openSheet(page);
    if (how === 'the scrim') {
      const top = (await rect(themeSheet(page)))!.top;
      await page.touchscreen.tap(206, (36 + top) / 2);
    } else if (how === 'Close') await tap(page, themeSheet(page).getByRole('button', { name: rx('Close') }), 'the sheet\'s Close');
    else assert.equal(await systemBack(page), 'handled', 'Back is handled');
    await sheetCloses(page, how);
    await shows(page, 'Menu', `${how}: still on the Menu page`);
    assert.equal(await theme(page), 'cream', `${how}: the theme is unchanged`);
    assert.equal((await core.uiState())?.theme, 'cream', `${how}: nothing stored`);
  }
});

test('fr_ux_01_ac16_vault_settings_opens_settings_vault_and_back_returns', async ({ page }) => {
  await startMenu(page, state('light'));
  await tap(page, footer(page, 'Vault settings'), 'the button "Vault settings" of the Menu page');
  await shows(page, 'Vault', 'Vault settings opens settings/vault');
  assert.equal(await systemBack(page), 'handled', 'Back is handled');
  await shows(page, 'Menu', 'Back returns to the Menu page');
});
