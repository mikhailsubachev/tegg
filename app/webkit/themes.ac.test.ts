// D-3611, L5 (WebKit + fake core, Mac layout): the themes Cream and Anthracite and the footer buttons. FR-UX-05 AC-46,
// AC-47, AC-48; FR-SET-02 AC-13…AC-17; FR-UX-01 AC-14, AC-15. Written from docs/acceptance/themes.md and
// docs/contracts/themes.md only (D-61). Every lookup goes through `must`/`seen` and node:assert, so a missing element is
// an AssertionError, not a Playwright timeout (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import type { UiStateDto } from '../ui/test/fake-core';
import {
  eventually, focused, gotoType, mainName, must, mustBeOn, nonReadCalls, openNote, paletteDialog, runCommand, settled, sidebar, sleep, start, theme,
} from './helpers';
import { axeContrast, colourLeaks } from './read-helpers';
import { E as ED, caretIn, openEditor, slashMenu } from './editor-helpers';
import { inboxVault, startCapture, startMain } from './capture-helpers';
import { startSettings } from './settings-helpers';

type Shown = 'light' | 'cream' | 'anthracite' | 'dark';
type Pair = Pick<UiStateDto, 'themeLight' | 'themeDark'>;
const FOUR: Shown[] = ['light', 'cream', 'anthracite', 'dark'];
const CHOICES = ['System', 'Light', 'Cream', 'Anthracite', 'Dark'];
const SCHEME: Record<Shown, 'light' | 'dark'> = { light: 'light', cream: 'light', anthracite: 'dark', dark: 'dark' };
const PAIR: Pair = { themeLight: 'cream', themeDark: 'anthracite' };
/** `bg` of AC-45 as computed. */
const BG = { cream: 'rgb(251, 246, 234)', anthracite: 'rgb(44, 46, 50)' } as const;
const VERSION = 'Tegg: About and Settings';

const ui = (t: UiStateDto['theme'], pair: Pair = {}): UiStateDto => ({ version: 1, theme: t, ...pair, sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' } });
const radioGroup = (page: Page, name: string) => page.getByRole('main').getByRole('radiogroup', { name, exact: true });
const radio = (page: Page, group: string, name: string) => radioGroup(page, group).getByRole('radio', { name, exact: true });
const footer = (page: Page, name: string) => sidebar(page).getByRole('button', { name, exact: true });
const themeMenu = (page: Page) => page.getByRole('menu', { name: 'Theme', exact: true });
const menuRadio = (page: Page, name: string) => themeMenu(page).getByRole('menuitemradio', { name, exact: true });

async function themeIs(page: Page, want: Shown, how: string, ms = 1000) {
  assert.equal(await eventually(() => theme(page), (v) => v === want, ms), want, how);
}
/** The theme stays `want` for a while: nothing may switch it a moment later. */
async function themeStays(page: Page, want: Shown, how: string) {
  await sleep(300); // fixed-wait: shows that the theme does not change, which has no event to wait for
  assert.equal(await theme(page), want, how);
}
async function openAppearance(page: Page) {
  await page.keyboard.press('Meta+Comma');
  await mustBeOn(page, 'Settings: Appearance', '⌘,');
  await must(radioGroup(page, 'Theme'), 'radiogroup "Theme"');
}
async function openThemeMenu(page: Page): Promise<Locator> {
  await (await must(footer(page, 'Theme'), 'the footer button "Theme"')).click();
  return must(themeMenu(page), 'the menu "Theme"');
}
/** The names of a group's radios or menu items, each checked by its exact accessible name, in order. */
async function namesOf(items: Locator): Promise<string[]> {
  return items.evaluateAll((es) => es.map((e) => (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? '').trim()));
}
async function checkedOf(items: Locator): Promise<string[]> {
  return items.evaluateAll((es) => es.filter((e) => e.getAttribute('aria-checked') === 'true' || (e as HTMLInputElement).checked === true)
    .map((e) => (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? '').trim()));
}
const commandOf = (l: Locator) => l.first().evaluate((e) => e.closest('[data-command]')?.getAttribute('data-command') ?? null);
/** Runs the palette command with exactly this title. */
async function command(page: Page, title: string) {
  await page.keyboard.press('Meta+k');
  await must(paletteDialog(page), `the palette (for "${title}")`);
  await page.getByRole('combobox', { name: 'Command query' }).fill(title);
  await settled(page, 'Commands', title);
  const first = (await page.getByRole('listbox', { name: 'Commands' }).getByRole('option', { selected: true }).first().innerText().catch(() => '')).split('\n')[0].trim();
  assert.equal(first, title, `the palette offers "${title}" first`);
  await page.keyboard.press('Enter');
  assert.equal(await eventually(() => paletteDialog(page).count(), (n) => n === 0, 1500), 0, `"${title}" closes the palette`);
}

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-46

const VIEWS: [string, (p: Page) => Promise<void>][] = [
  ['search', async (p) => { await runCommand(p, 'Go to Search'); await mustBeOn(p, 'Search', 'Go to Search'); }],
  ['type/quick-note', (p) => gotoType(p, 'Quick Notes')],
  ['note/Porada', (p) => openNote(p, '2026-10-07 Porada')],
  ['settings/appearance', openAppearance],
  ['inbox', async (p) => { await runCommand(p, 'Go to Inbox'); await mustBeOn(p, 'Inbox', 'Go to Inbox'); }],
  ['the menu Theme', async (p) => { await openThemeMenu(p); }],
];
for (const t of ['cream', 'anthracite'] as const) {
  test(`fr_ux_05_ac46_${t}_has_contrast_and_only_its_tokens`, async ({ page }) => {
    test.setTimeout(120_000);
    await start(page, { uiState: ui(t) });
    await themeIs(page, t, `the stored theme ${t} shows`);
    const failures: string[] = [];
    for (const [name, go] of VIEWS) {
      await go(page);
      // Polled: a colour may still be in its transition just after the page opened.
      for (const n of await eventually(() => axeContrast(page), (v) => v.length === 0, 1000)) failures.push(`${name}: color-contrast ${n}`);
      for (const n of await eventually(() => colourLeaks(page, t as 'light'), (v) => v.length === 0, 1000)) failures.push(`${name}: not a token: ${n}`);
    }
    assert.deepEqual(failures, []);
  });
}

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-47

test('fr_ux_05_ac47_color_scheme_is_the_scheme_of_the_theme', async ({ browser }) => {
  const got: Record<string, unknown> = {};
  const want: Record<string, unknown> = {};
  for (const t of FOUR) {
    const context = await browser.newContext({ colorScheme: SCHEME[t] === 'light' ? 'dark' : 'light' }); // the opposite system
    const page = await context.newPage();
    await start(page, { uiState: ui(t) });
    got[t] = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, scheme: document.documentElement.dataset.scheme, computed: getComputedStyle(document.documentElement).colorScheme }));
    want[t] = { theme: t, scheme: SCHEME[t], computed: SCHEME[t] };
    await context.close();
  }
  assert.deepEqual(got, want);
});

test('fr_ux_05_ac47_slash_menu_selection_has_the_sel_colour_in_both_dark_themes', async ({ browser }) => {
  for (const t of ['dark', 'anthracite'] as const) {
    const page = await browser.newPage();
    await openEditor(page, ED.deset, { uiState: ui(t) });
    await themeIs(page, t, `the stored theme ${t} shows`);
    await caretIn(page, 5, null, true);
    await page.keyboard.type('/');
    const row = (await must(slashMenu(page), `${t}: the / menu`)).getByRole('option', { selected: true }).first();
    await must(row, `${t}: a selected row in the / menu`);
    const sel = await page.evaluate(async (th) => {
      const v = (await import('/src/theme/tokens.ts' as string))[th]?.sel as string;
      const p = document.createElement('i');
      p.style.color = v;
      document.body.append(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c;
    }, t);
    const bg = () => row.evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.equal(await eventually(bg, (v) => v === sel, 1000), sel, `${t}: the selected row's background is the token sel`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-48

for (const [t, system] of [['cream', 'dark'], ['anthracite', 'light']] as const) {
  test(`fr_ux_05_ac48_first_frame_is_${t}_while_the_system_is_${system}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await page.addInitScript(() => {
      const w = window as any;
      w.__frames = [];
      w.__firstPaint = null;
      const tick = () => {
        const b = document.body;
        if (b) {
          const bgs = [document.documentElement, b].map((e) => getComputedStyle(e).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)');
          for (const c of bgs) if (!w.__frames.includes(c)) w.__frames.push(c);
          if (b.innerText.trim().length > 0) { w.__firstPaint = { theme: document.documentElement.dataset.theme ?? null, bg: getComputedStyle(b).backgroundColor }; return; }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await start(page, { uiState: ui(t) });
    const first = await eventually(() => page.evaluate(() => (window as any).__firstPaint), (v) => v !== null);
    assert.deepEqual(first, { theme: t, bg: BG[t] }, `the first frame with content has the bg of ${t}`);
    assert.deepEqual(await page.evaluate(() => (window as any).__frames), [BG[t]], 'no frame before it was painted in another colour');
  });
}

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-13

test('fr_set_02_ac13_appearance_has_five_themes_and_the_pair_of_system', async ({ page }) => {
  await start(page);
  await openAppearance(page);
  for (const [group, names, checked] of [['Theme', CHOICES, 'System'], ['When light', ['Light', 'Cream'], 'Light'], ['When dark', ['Anthracite', 'Dark'], 'Dark']] as const) {
    const g = await must(radioGroup(page, group), `radiogroup "${group}"`);
    assert.deepEqual(await namesOf(g.getByRole('radio')), [...names], `${group}: the options in order`);
    assert.deepEqual(await checkedOf(g.getByRole('radio')), [checked], `${group}: checked with an empty Application Support`);
  }
  const note = await must(page.getByRole('main').getByText('The two looks that System switches between.', { exact: true }), 'the note under the pair');
  const tops = await Promise.all([radioGroup(page, 'Theme'), radioGroup(page, 'When light'), radioGroup(page, 'When dark'), note].map(async (l) => (await l.boundingBox())!.y));
  assert.deepEqual([...tops].sort((a, b) => a - b), tops, 'Theme, When light, When dark and the note, from the top down');
  // They show whatever Theme is.
  for (const name of CHOICES.slice(1)) {
    await radio(page, 'Theme', name).click();
    await themeIs(page, name.toLowerCase() as Shown, `${name} applied`);
    for (const g of ['When light', 'When dark']) await must(radioGroup(page, g), `${g} with the theme ${name}`);
  }
});

test('fr_set_02_ac13_each_option_applies_within_100ms_and_keeps_the_focus', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await start(page);
  await openAppearance(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__noReload = true;
    w.__themeAt = [];
    new MutationObserver(() => w.__themeAt.push([document.documentElement.dataset.theme, performance.now()])).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('pointerdown', () => { w.__clickAt = performance.now(); w.__themeAt = []; }, true);
  });
  const choose = async (group: string, name: string, want: Shown) => {
    await (await must(radio(page, group, name), `${group}: the option ${name}`)).click();
    await themeIs(page, want, `${group}: ${name} shows ${want}`);
    const dt = await page.evaluate((w) => { const x = window as any; const hit = x.__themeAt.find(([t]: [string]) => t === w); return hit ? hit[1] - x.__clickAt : Infinity; }, want);
    assert.ok(dt <= 100, `${group}: ${name} applied after ${dt} ms`);
    assert.deepEqual(await checkedOf(radioGroup(page, group).getByRole('radio')), [name], `${group}: ${name} is checked`);
    assert.equal(await radio(page, group, name).evaluate((e) => e === document.activeElement), true, `${group}: the focus stays on ${name}`);
    assert.equal(await mainName(page), 'Settings: Appearance', 'the route is kept');
  };
  for (const [name, want] of [['Cream', 'cream'], ['Anthracite', 'anthracite'], ['Light', 'light'], ['Dark', 'dark'], ['System', 'light']] as const) await choose('Theme', name, want);
  await choose('When light', 'Cream', 'cream');
  await choose('When light', 'Light', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await themeIs(page, 'dark', 'the system is dark now');
  await choose('When dark', 'Anthracite', 'anthracite');
  await choose('When dark', 'Dark', 'dark');
  assert.equal(await page.evaluate(() => (window as any).__noReload), true, 'no reload');
});

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-14

test('fr_set_02_ac14_system_switches_between_the_chosen_pair_live', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await start(page, { uiState: ui('system', PAIR) });
  await themeIs(page, 'cream', 'System while the system is light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await themeIs(page, 'anthracite', 'System follows the change to dark live');
  await page.emulateMedia({ colorScheme: 'light' });
  await themeIs(page, 'cream', 'and back to light');
  await openAppearance(page);
  await (await must(radio(page, 'When light', 'Light'), 'When light: Light')).click();
  await themeIs(page, 'light', 'When light applies at once while the system is light');
  await radio(page, 'When dark', 'Dark').click();
  await themeStays(page, 'light', 'When dark changes nothing while the system is light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await themeIs(page, 'dark', 'the new dark look when the system turns dark');
});

test('fr_set_02_ac14_a_fixed_theme_ignores_the_system_and_the_pair', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const t of FOUR) {
    const page = await browser.newPage();
    await page.emulateMedia({ colorScheme: 'light' });
    await start(page, { uiState: ui(t, t === 'cream' || t === 'anthracite' ? {} : PAIR) });
    await themeIs(page, t, `${t} chosen, the system light`);
    await page.emulateMedia({ colorScheme: 'dark' });
    await themeStays(page, t, `${t} chosen, the system dark`);
    await openAppearance(page);
    for (const [g, names] of [['When light', ['Cream', 'Light']], ['When dark', ['Anthracite', 'Dark']]] as const) {
      for (const n of names) await (await must(radio(page, g, n), `${g}: ${n}`)).click();
    }
    await themeStays(page, t, `${t} chosen, the pair changed`);
    await page.close();
  }
});

test('fr_set_02_ac14_a_ui_state_without_the_pair_gives_light_and_dark', async ({ browser }) => {
  // Without the pair (an older version), and with values that aren't themes of that scheme (contract §1).
  for (const pair of [{}, { themeLight: 'sepia', themeDark: 'light' } as unknown as Pair]) {
    const how = JSON.stringify(pair);
    const page = await browser.newPage();
    await page.emulateMedia({ colorScheme: 'light' });
    await start(page, { uiState: ui('system', pair) });
    await themeIs(page, 'light', `${how}: the system light`);
    await page.emulateMedia({ colorScheme: 'dark' });
    await themeIs(page, 'dark', `${how}: the system dark`);
    await openAppearance(page);
    for (const [g, want] of [['When light', 'Light'], ['When dark', 'Dark']] as const) {
      await must(radioGroup(page, g), `radiogroup "${g}"`);
      assert.deepEqual(await checkedOf(radioGroup(page, g).getByRole('radio')), [want], `${how}: ${g} shows ${want}`);
    }
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-15

test('fr_set_02_ac15_stored_in_the_ui_state_and_never_in_the_vault', async ({ browser }) => {
  const page = await browser.newPage();
  await page.emulateMedia({ colorScheme: 'light' });
  const core = await start(page, { uiState: ui('system') });
  const files = await core.files();
  await openThemeMenu(page);
  await menuRadio(page, 'Anthracite').click();
  await themeIs(page, 'anthracite', 'Anthracite from the footer');
  const stored = () => core.uiState().then((s) => [s?.theme, s?.themeLight ?? 'light', s?.themeDark ?? 'dark']);
  assert.deepEqual(await eventually(stored, (s) => s[0] === 'anthracite', 2000), ['anthracite', 'light', 'dark'], 'the theme is stored');
  await openAppearance(page);
  await radio(page, 'When light', 'Cream').click();
  await radio(page, 'When dark', 'Anthracite').click();
  await radio(page, 'Theme', 'System').click();
  assert.deepEqual(await eventually(stored, (s) => s.join() === 'system,cream,anthracite', 2000), ['system', 'cream', 'anthracite'], 'the pair is stored');
  assert.equal(await core.writes(), 0, 'no vault write');
  assert.deepEqual(await nonReadCalls(core), [], 'no command but ui_state_set');
  assert.deepEqual(await core.files(), files, 'the vault\'s files are unchanged');
  const kept = (await core.uiState())!;
  await page.close();
  // A relaunch: a new window with what was stored.
  for (const [system, want] of [['light', 'cream'], ['dark', 'anthracite']] as const) {
    const again = await browser.newPage();
    await again.emulateMedia({ colorScheme: system });
    await start(again, { uiState: kept });
    await themeIs(again, want, `after a relaunch with the system ${system}`);
    await again.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-16

test('fr_set_02_ac16_palette_commands_set_what_their_radios_set', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'light' });
  const core = await start(page);
  await openAppearance(page);
  const ROWS = [
    ['Theme: Cream', 'Theme', 'Cream', 'theme', 'cream'], ['Theme: Anthracite', 'Theme', 'Anthracite', 'theme', 'anthracite'],
    ['Theme: Light', 'Theme', 'Light', 'theme', 'light'], ['Theme: Dark', 'Theme', 'Dark', 'theme', 'dark'], ['Theme: System', 'Theme', 'System', 'theme', 'system'],
    ['System theme when light: Cream', 'When light', 'Cream', 'themeLight', 'cream'], ['System theme when light: Light', 'When light', 'Light', 'themeLight', 'light'],
    ['System theme when dark: Anthracite', 'When dark', 'Anthracite', 'themeDark', 'anthracite'], ['System theme when dark: Dark', 'When dark', 'Dark', 'themeDark', 'dark'],
  ] as const;
  for (const [title, group, name, key, value] of ROWS) {
    await command(page, title);
    assert.equal(await eventually(() => core.uiState().then((s) => s?.[key] ?? (key === 'themeDark' ? 'dark' : key === 'themeLight' ? 'light' : undefined)), (v) => v === value, 1500), value, `"${title}" stores ${key} ${value}`);
    assert.deepEqual(await eventually(() => checkedOf(radioGroup(page, group).getByRole('radio')), (v) => v.join() === name, 1000), [name], `"${title}" checks ${group}: ${name}`);
  }
  assert.equal(await core.writes(), 0, 'no vault write');
});

test('fr_set_02_ac16_radios_and_menu_items_carry_their_commands', async ({ page }) => {
  await start(page);
  await openAppearance(page);
  const got: Record<string, string | null> = {};
  const want: Record<string, string> = {};
  const add = async (key: string, l: Locator, id: string) => { await must(l, key); got[key] = await commandOf(l); want[key] = id; };
  for (const n of CHOICES) await add(`Theme: ${n}`, radio(page, 'Theme', n), `theme.${n.toLowerCase()}`);
  for (const n of ['Light', 'Cream']) await add(`When light: ${n}`, radio(page, 'When light', n), `theme.whenLight.${n.toLowerCase()}`);
  for (const n of ['Anthracite', 'Dark']) await add(`When dark: ${n}`, radio(page, 'When dark', n), `theme.whenDark.${n.toLowerCase()}`);
  await add('the footer button Theme', footer(page, 'Theme'), 'app.themeMenu');
  await add('the footer button Vault settings', footer(page, 'Vault settings'), 'goto.settings/vault');
  await openThemeMenu(page);
  for (const n of CHOICES) await add(`the menu item ${n}`, menuRadio(page, n), `theme.${n.toLowerCase()}`);
  assert.deepEqual(got, want);
});

// ------------------------------------------------------------------------------------------------ FR-SET-02 AC-17

test('fr_set_02_ac17_an_open_capture_window_follows_the_theme_and_the_pair', async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: 'Europe/Prague', colorScheme: 'light' });
  const mainPage = await ctx.newPage();
  const capPage = await ctx.newPage();
  const v = inboxVault();
  await startMain(mainPage, { vault: v });
  await startCapture(capPage, { vault: v });
  await themeIs(capPage, 'light', 'setup: the capture window is light');
  await capPage.evaluate(() => { (window as any).__noReload = true; });
  const bg = () => capPage.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toUpperCase());
  await command(mainPage, 'Theme: Cream');
  await themeIs(capPage, 'cream', 'Cream chosen in the main window', 2000);
  assert.equal(await bg(), '#FBF6EA', 'the capture window has Cream\'s bg');
  await command(mainPage, 'Theme: Anthracite');
  await themeIs(capPage, 'anthracite', 'Anthracite chosen in the main window', 2000);
  assert.equal(await bg(), '#2C2E32', 'the capture window has Anthracite\'s bg');
  await command(mainPage, 'System theme when light: Cream');
  await command(mainPage, 'System theme when dark: Anthracite');
  await themeStays(capPage, 'anthracite', 'the pair alone changes nothing');
  await command(mainPage, 'Theme: System');
  await themeIs(capPage, 'cream', 'System chosen: the light look of the pair', 2000);
  await capPage.emulateMedia({ colorScheme: 'dark' });
  await themeIs(capPage, 'anthracite', 'the system dark: the dark look of the pair', 2000);
  assert.equal(await capPage.evaluate(() => (window as any).__noReload), true, 'without a reload');
  await ctx.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-01 AC-14

test('fr_ux_01_ac14_theme_button_opens_its_menu_above_itself', async ({ page }) => {
  await start(page, { uiState: ui('system', PAIR) });
  const btn = await must(footer(page, 'Theme'), 'the footer button "Theme"');
  assert.equal(await btn.getAttribute('aria-haspopup'), 'menu', 'aria-haspopup="menu"');
  assert.equal(await btn.getAttribute('aria-expanded'), 'false', 'closed');
  assert.equal((await btn.innerText()).trim(), '', 'an icon button: no visible text');
  assert.equal(await btn.locator('svg').count(), 1, 'an icon');
  const menu = await openThemeMenu(page);
  assert.equal(await btn.getAttribute('aria-expanded'), 'true', 'open');
  const [m, b] = [(await menu.boundingBox())!, (await btn.boundingBox())!];
  assert.ok(m.y + m.height <= b.y + 1, `the menu ends above the button (${m.y + m.height}, ${b.y})`);
  assert.ok(m.y >= 0 && m.x >= 0, `the menu is inside the window (${JSON.stringify(m)})`);
  assert.equal(await menu.getByRole('menuitemradio').count(), 5, 'five choices');
  const ys: number[] = [];
  for (const n of CHOICES) ys.push((await (await must(menuRadio(page, n), `the item "${n}"`)).boundingBox())!.y);
  assert.deepEqual([...ys].sort((x, y) => x - y), ys, 'System, Light, Cream, Anthracite, Dark from the top down');
  const line = 'Cream by day, Anthracite at night';
  assert.equal(await menuRadio(page, 'System').getAttribute('aria-description'), line, 'System\'s description');
  await must(menuRadio(page, 'System').getByText(line, { exact: true }), 'System\'s second line');
});

test('fr_ux_01_ac14_system_names_light_and_dark_by_default', async ({ page }) => {
  await start(page);
  await openThemeMenu(page);
  await must(menuRadio(page, 'System').getByText('Light by day, Dark at night', { exact: true }), 'System\'s second line with the default pair');
});

test('fr_ux_01_ac14_choosing_applies_closes_and_gives_the_focus_back', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const core = await start(page, { uiState: ui('system') });
  await runCommand(page, 'Go to Inbox');
  await mustBeOn(page, 'Inbox', 'setup');
  let stored = 'System';
  const closed = async (how: string) => {
    assert.equal(await eventually(() => themeMenu(page).count(), (n) => n === 0, 1500), 0, `${how}: the menu closes`);
    const f = await eventually(() => focused(page), (x) => x.label === 'Theme', 1500);
    assert.deepEqual([f.tag, f.label, f.inSidebar], ['button', 'Theme', true], `${how}: the focus is back on the button`);
  };
  for (const [name, want] of [['Cream', 'cream'], ['Anthracite', 'anthracite'], ['Dark', 'dark'], ['Light', 'light'], ['System', 'light']] as const) {
    const items = (await openThemeMenu(page)).getByRole('menuitemradio');
    assert.deepEqual(await items.evaluateAll((es) => es.map((e) => e.getAttribute('aria-checked'))), CHOICES.map((c) => String(c === stored)), `only ${stored} is checked`);
    await menuRadio(page, name).click();
    await themeIs(page, want, `${name} applied`);
    await closed(name);
    assert.equal(await eventually(() => core.uiState().then((s) => s?.theme), (v) => v === name.toLowerCase(), 1500), name.toLowerCase(), `${name} stored`);
    stored = name;
  }
  await menuCancelled(page, closed);
  assert.equal(await mainName(page), 'Inbox', 'the route is kept');
  assert.equal(await core.writes(), 0, 'no vault write');
  assert.equal((await core.uiState())?.theme, 'system', 'Esc changed nothing');
});
async function menuCancelled(page: Page, closed: (how: string) => Promise<void>) {
  await openThemeMenu(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await closed('Esc');
  assert.equal(await theme(page), 'light', 'Esc: the theme is unchanged');
}

// ------------------------------------------------------------------------------------------------ FR-UX-01 AC-15

test('fr_ux_01_ac15_vault_settings_opens_settings_vault_with_one_history_entry', async ({ page }) => {
  const core = await start(page);
  await gotoType(page, 'Quick Notes');
  await runCommand(page, 'Go to Inbox');
  await mustBeOn(page, 'Inbox', 'setup');
  const btn = await must(footer(page, 'Vault settings'), 'the footer button "Vault settings"');
  assert.equal((await btn.innerText()).trim(), '', 'an icon button: no visible text');
  assert.equal(await btn.locator('svg').count(), 1, 'an icon');
  await btn.click();
  await mustBeOn(page, 'Settings: Vault', 'Vault settings');
  await page.keyboard.press('Meta+BracketLeft');
  await mustBeOn(page, 'Inbox', 'one Back returns');
  await page.keyboard.press('Meta+BracketLeft');
  await mustBeOn(page, 'Quick Notes', 'and the next Back goes on to the page before');
  assert.equal(await core.writes(), 0, 'no vault write');
});

test('fr_ux_01_ac15_footer_is_one_line_that_stays_in_view', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 420 });
  await start(page);
  const rects = async () => Promise.all([VERSION, 'Theme', 'Vault settings'].map(async (n) => (await must(footer(page, n), `the footer button "${n}"`)).evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2, cut: e.scrollWidth > e.clientWidth + 1 };
  })));
  const before = await rects();
  const [v, t, s] = before;
  const side = (await sidebar(page).boundingBox())!;
  assert.ok(v.right <= t.left + 0.5 && t.right <= s.left + 0.5, `version, Theme, Vault settings from left to right without overlap (${JSON.stringify(before)})`);
  assert.ok(Math.abs(v.mid - t.mid) <= 1.5 && Math.abs(t.mid - s.mid) <= 1.5, `on one line (${JSON.stringify(before)})`);
  assert.ok(v.left >= side.x && s.right <= side.x + side.width, `inside the sidebar (${JSON.stringify(side)})`);
  assert.ok(side.x + side.width - s.right <= 20, `Vault settings stands at the right end of the line (${side.x + side.width - s.right} px from it)`);
  assert.equal(v.cut, false, 'the version is not cut');
  const scrolled = await sidebar(page).evaluate((n) => {
    const e = [n, ...n.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(x).overflowY));
    if (!e) return 0;
    e.scrollTop = e.scrollHeight;
    return e.scrollTop;
  });
  assert.ok(scrolled > 0, 'setup: the sidebar\'s list scrolls in this window');
  const after = await rects();
  assert.deepEqual(after, before, 'the line keeps its place when the list scrolls');
  assert.ok(after.every((r) => r.top >= 0 && r.bottom <= 420), 'and is in view');
  const hit = await footer(page, 'Theme').evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
  assert.equal(hit, true, 'nothing of the list covers it');
});

test('fr_ux_01_ac15_footer_works_with_the_keyboard_and_the_version_keeps_its_menu', async ({ page }) => {
  await start(page);
  await runCommand(page, 'Go to Inbox');
  await mustBeOn(page, 'Inbox', 'setup');
  // The version's own menu is unchanged (AC-5).
  const version = await must(footer(page, VERSION), `the version button "${VERSION}"`);
  await version.click();
  const about = await must(page.getByRole('menu', { name: 'About and Settings', exact: true }), 'the version\'s menu');
  assert.deepEqual((await about.getByRole('menuitem').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim().replace(/\s*⌘.*$/, '')), ['About Tegg', 'Settings…'], 'its items');
  await page.keyboard.press('Escape');
  await version.focus();
  const label = async () => (await focused(page)).label;
  await page.keyboard.press('Tab');
  assert.equal(await label(), 'Theme', 'Tab from the version');
  await page.keyboard.press('Tab');
  assert.equal(await label(), 'Vault settings', 'Tab from Theme');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await must(themeMenu(page), 'the menu Theme after ⏎ on its button');
  await page.keyboard.press('Escape');
  assert.equal(await eventually(label, (l) => l === 'Theme', 1500), 'Theme', 'Esc gives the focus back');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await mustBeOn(page, 'Settings: Vault', '⏎ on Vault settings');
});

// FR-UX-02 AC-22 with the five themes: the control wraps in its column instead of running past it.
test('fr_ux_02_ac22_the_five_themes_fit_their_column', async ({ page }) => {
  for (const width of [1440, 1024, 910, 800]) {
    const p = await page.context().newPage();
    await startSettings(p, 'settings/appearance', { width, height: 700 });
    await p.getByRole('radiogroup', { name: 'Theme' }).waitFor();
    const out = await p.evaluate(() => [...document.querySelectorAll('main [role="radiogroup"] [role="radio"]')].filter((r) => r.getBoundingClientRect().right > r.closest('.settings-control')!.getBoundingClientRect().right + 0.5).map((r) => r.textContent));
    assert.deepEqual(out, [], `${width} px: every theme lies inside the control column`);
    await p.close();
  }
});
