// Slice AND-6, the L5p note-tabs harness (docs/contracts/android-note-tabs.md §4, §5; layers as android-graph.md's):
// AND-2's `startPhone` (`__TEGG_PLATFORM__ = 'android'`, the insets) on the fixtures docs/acceptance/android-note-tabs.md
// names ("Fixtures"), each with its own clock, plus the locators of RA31…RA32 and the contract's DOM:
// - the tab bar: `[role="tablist"][aria-label="Note views"][data-note-tabs]` in the app bar, tabs `[data-note-tab]`;
// - the panels: `section[role="tabpanel"][data-note-panel="<tab>"]`, only the selected one without `hidden`;
// - the Links sub-tabs `[data-links-tab]`, the Properties rows `li[data-row]`, the outline tree, the graph tab's control row;
// - the hooks `__TEGG_TEST__.noteTab()`, `noteTabFit()` (§4.3), AND-2's `systemBack()`, `run(id)`.
// No AC outcome is asserted here except through `must` and the `need*` lookups, which turn a missing element or test hook
// into an AssertionError instead of a timeout or a TypeError (TS-I1). Synthetic fixtures only (D-50, D-62).
// Written from the ACs and the contract only (D-61).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadFixtureVault, type FakeVault, type UiStateDto } from '../ui/test/fake-core';
import { linksVault, B } from './links-helpers';
import { outlineVault, P as OP } from './outline-helpers';
import { relatedVault, R } from './related-helpers';
import { cardsVault, P as CP } from './cards-helpers';
import { typesVault, P as TP } from './types-helpers';
import { graphVault, P as GP } from './graph-helpers';
import { routeNow } from './phone-graph-helpers';
import {
  appBar, barButton, editVault, eventually, flat, loadVault, main, must, nfc, rect, rx, seen, sleep, startPhone, systemBack,
  type PhoneHandle, type PhoneOptions, type Size,
} from './phone-helpers';

export { B, OP, R, CP, TP, GP, routeNow };

// ------------------------------------------------------------------------------------------------ fixtures and clocks

export type Fixture = 'links' | 'outline' | 'related' | 'graph' | 'cards' | 'types' | 'inbox' | 'edit' | 'phone';
type FixtureInfo = { vault: (o: { hub?: boolean; edit?: (f: Record<string, string>) => void }) => FakeVault; path: string; now: string; region: string };
const SHARED = '/storage/emulated/0/Documents';
export const FIXTURES: Record<Fixture, FixtureInfo> = {
  links: { vault: (o) => linksVault(o.edit), path: `${SHARED}/Odkazy`, now: '2026-10-19T10:00:00+02:00', region: 'en-US' },
  outline: { vault: (o) => outlineVault(o.edit), path: `${SHARED}/Outline`, now: '2026-11-13T10:00:00+01:00', region: 'en-US' },
  related: { vault: (o) => relatedVault(o.edit), path: `${SHARED}/Related`, now: '2026-11-14T10:00:00+01:00', region: 'en-US' },
  graph: { vault: (o) => graphVault({ hub: o.hub, edit: o.edit }), path: `${SHARED}/Graf`, now: '2026-10-28T10:00:00+01:00', region: 'en-US' },
  cards: { vault: (o) => { const v = cardsVault((f) => o.edit?.(f)); return v; }, path: `${SHARED}/Výlety a knihy`, now: '2026-11-19T10:00:00+01:00', region: 'en-US' },
  types: { vault: (o) => typesVault(o.edit), path: `${SHARED}/Typy`, now: '2026-10-14T12:00:00+02:00', region: 'en-US' },
  inbox: {
    vault: (o) => { const v = { ...loadFixtureVault('tests/fixtures/vaults/inbox', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Inbox' }; delete v.files['README.md']; o.edit?.(v.files); return v; },
    path: `${SHARED}/Inbox`, now: '2026-10-14T12:00:00+02:00', region: 'cs',
  },
  edit: { vault: (o) => editVault((f) => o.edit?.(f)), path: `${SHARED}/Editor`, now: '2026-10-14T12:00:00+02:00', region: 'cs' },
  phone: { vault: (o) => loadVault('Knihovna', ['views', 'new-empty/.tegg', 'phone'], (f) => o.edit?.(f)), path: `${SHARED}/Knihovna`, now: '2026-11-19T10:00:00+01:00', region: 'cs' },
};

/** Paths the ACs name, per fixture. */
export const T = {
  cil: B.cil, osamela: B.osamela, odkazy: B.odkazy, denni: B.denni, rychla: B.rychla, starsi: B.starsi, bezTypu: B.bezTypu,
  plan: OP.plan, cten: OP.cten, okraje: OP.okraje, bez: OP.bez, dlouhe: OP.dlouhe, den: OP.den, rozbita: OP.rozbita,
  rozpocet: R.rozpocet, souhvezdi: R.souhvezdi, svatba: R.svatba, buben: R.buben, zahrada: R.zahrada, vcelstvo: R.vcelstvo, prohlidka: R.prohlidka,
  hiking: R.hiking, ukol: R.ukol,
  gPlan: GP.plan, gRozpocet: GP.rozpocet, gOsamela: GP.osamela, gGraf: GP.graf, gSmlouva: GP.smlouva, gDen: GP.den, rozcestnik: GP.rozcestnik, siroky: GP.siroky,
  snezka: CP.snezka, eva: CP.eva, porada: TP.porada, tRozpocet: TP.rozpocet, prazdna: TP.prazdna,
  q1: 'Quick Notes/Koupit mléko.md', psani: 'Pages/Psaní.md', chyba: 'Pages/Chyba uvozovky.md', mapaBezSeveru: 'Books/Mapa bez severu.md',
} as const;

/** The ui-state of "Test clock and state": no `related`, no `graph`, `preview.mode` stored as `click`. */
export const tabsUi = (o: { theme?: UiStateDto['theme']; previewMode?: 'click' | 'hover' | 'off'; extra?: Record<string, unknown> } = {}): UiStateDto =>
  ({
    version: 1, theme: o.theme ?? 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true,
    preview: { mode: o.previewMode ?? 'click', hoverDelay: 1000 }, dateTime: { date: 'region', time: 'region', week: 'region' }, ...(o.extra ?? {}),
  } as UiStateDto);

export type TabsOptions = Omit<PhoneOptions, 'vault'> & {
  fixture: Fixture;
  hub?: boolean;
  edit?: (files: Record<string, string>) => void;
  vault?: FakeVault;
  theme?: UiStateDto['theme'];
  previewMode?: 'click' | 'hover' | 'off';
  /** Extra top-level ui-state entries (e.g. `related`, `vaults`). */
  uiExtra?: Record<string, unknown>;
};
export type TabsHandle = PhoneHandle & { vaultPath: string };

/** Starts the phone on a fixture at its clock (the start route `route`, default `search`). */
export async function startTabs(page: Page, o: TabsOptions): Promise<TabsHandle> {
  const fx = FIXTURES[o.fixture];
  const vault = o.vault ?? fx.vault({ hub: o.hub, edit: o.edit });
  const core = await startPhone(page, {
    region: fx.region, now: fx.now, vaultPath: fx.path, recent: [{ name: vault.name, path: fx.path, exists: true }],
    uiState: o.uiState ?? tabsUi({ theme: o.theme, previewMode: o.previewMode, extra: o.uiExtra }),
    route: o.route ?? 'search',
    ...o,
    vault,
  });
  return Object.assign(core, { vaultPath: fx.path });
}

// ------------------------------------------------------------------------------------------------ locators (§4, §5)

export type TabKey = 'note' | 'properties' | 'outline' | 'links' | 'graph';
export const TAB_NAME: Record<TabKey, string> = { note: 'Note', properties: 'Properties', outline: 'Outline', links: 'Links', graph: 'Graph' };
export const TAB_KEYS: TabKey[] = ['note', 'properties', 'outline', 'links', 'graph'];

export const noteTabs = (page: Page) => appBar(page).getByRole('tablist', { name: rx('Note views') });
export const tabOf = (page: Page, k: TabKey) => noteTabs(page).getByRole('tab', { name: rx(TAB_NAME[k]) });
export const tabEl = (page: Page, k: TabKey) => page.locator(`[role="tab"][data-note-tab="${k}"]`);
export const panelOf = (page: Page, k: TabKey) => page.locator(`section[role="tabpanel"][data-note-panel="${k}"]`);
export const shownPanel = (page: Page) => page.locator('section[role="tabpanel"][data-note-panel]:not([hidden])');
export const panelH1 = (page: Page, k: TabKey) => panelOf(page, k).getByRole('heading', { level: 1 });
export const tabSaveState = (page: Page, k: TabKey) => panelOf(page, k).getByRole('status', { name: rx('Save state') });
export const typeChipOf = (page: Page) => panelOf(page, 'note').locator('a.type-chip');
export const linksTablist = (page: Page) => panelOf(page, 'links').getByRole('tablist', { name: rx('Links') });
export const subTab = (page: Page, k: 'backlinks' | 'related') => page.locator(`[role="tab"][data-links-tab="${k}"]`);
export const backlinksPage = (page: Page) => panelOf(page, 'links').getByRole('tabpanel', { name: /^⟦?Backlinks/ });
export const relatedPage = (page: Page) => panelOf(page, 'links').getByRole('tabpanel', { name: /^⟦?Related/ });
export const propsList = (page: Page) => panelOf(page, 'properties').getByRole('list', { name: rx('Properties') });
export const propRow = (page: Page, key: string) => propsList(page).locator(`li[data-row="${nfc(key).replace(/"/g, '\\"')}"]`);
export const outlineTree = (page: Page) => panelOf(page, 'outline').getByRole('tree', { name: rx('Outline') });
export const outlineItems = (page: Page) => outlineTree(page).getByRole('treeitem');
export const graphControls = (page: Page) => panelOf(page, 'graph').getByRole('group', { name: rx('Depth') });
export const depthButton = (page: Page, d: 1 | 2 | 3) => graphControls(page).getByRole('button', { name: rx(String(d)) });
export const fullScreenButton = (page: Page) => panelOf(page, 'graph').getByRole('button', { name: rx('Open graph full screen') });
export const tabCanvas = (page: Page) => panelOf(page, 'graph').locator('[data-graph-canvas]');
export const tabSubtitle = (page: Page) => panelOf(page, 'graph').locator('[data-graph-subtitle]');

/** Waits for the note tabs (an AssertionError when they never come). */
export async function needTabs(page: Page, what = 'the note', ms = 6000): Promise<Locator> {
  return must(noteTabs(page), `${what}: the tablist "Note views" in the app bar (RA31)`, ms);
}
/** The selected tab's `data-note-tab` (the only `aria-selected="true"`), or null; `n`: how many are selected. */
export async function selectedTabs(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll('[role="tab"][data-note-tab][aria-selected="true"]')].map((e) => e.getAttribute('data-note-tab') ?? ''));
}
export async function selectedIs(page: Page, k: TabKey, ms = 2000): Promise<boolean> {
  const got = await eventually(() => selectedTabs(page), (s) => s.length === 1 && s[0] === k, ms);
  return got.length === 1 && got[0] === k;
}
/** Taps a note tab (touchscreen at its centre) and waits until it is selected. */
export async function tapTab(page: Page, k: TabKey) {
  const t = await must(tabEl(page, k), `the tab ${TAB_NAME[k]} ([data-note-tab="${k}"])`, 4000);
  const r = await rect(t);
  assert.ok(r, `the tab ${TAB_NAME[k]} has a box`);
  await page.touchscreen.tap(r!.x + r!.width / 2, r!.y + r!.height / 2);
  await selectedIs(page, k, 2000);
}
/** Taps a Links sub-tab. */
export async function tapSubTab(page: Page, k: 'backlinks' | 'related') {
  const t = await must(subTab(page, k), `the Links sub-tab ${k}`, 4000);
  const r = await rect(t);
  assert.ok(r, `the sub-tab ${k} has a box`);
  await page.touchscreen.tap(r!.x + r!.width / 2, r!.y + r!.height / 2);
  await sleep(150);
}
/** `__TEGG_TEST__.noteTab()` (§4.3), or 'no hook'. */
export async function noteTabHook(page: Page): Promise<{ tab: string; links: string } | null | 'no hook'> {
  return page.evaluate(() => {
    const f = (window as any).__TEGG_TEST__?.noteTab;
    return typeof f === 'function' ? f() : 'no hook';
  });
}
/** `__TEGG_TEST__.noteTabFit()` (§4.3), or 'no hook'. */
export async function noteTabFit(page: Page): Promise<{ available: number; nameWidth: number; nameShown: boolean } | null | 'no hook'> {
  return page.evaluate(() => {
    const f = (window as any).__TEGG_TEST__?.noteTabFit;
    return typeof f === 'function' ? f() : 'no hook';
  });
}

/** "Opening a note": `Search` in the bottom bar, the title as the query, a tap on the result row with that title. */
export async function openFromSearch(page: Page, title: string, query = title) {
  if (!(await seen(page.getByRole('search'), 300))) await (await must(barButton(page, 'Search'), 'the bottom bar\'s Search')).click();
  const field = page.getByRole('search').getByRole('searchbox', { name: rx('Search query') }).or(page.getByRole('search').getByRole('textbox', { name: rx('Search query') }));
  const q = await must(field, 'Search query', 4000);
  await q.fill(nfc(query));
  const results = page.getByRole('list', { name: rx('Search results') });
  const row = results.getByRole('link').filter({ hasText: new RegExp(nfc(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first();
  const el = await must(row, `the search result row "${title}"`, 5000);
  const r = await rect(el);
  assert.ok(r, `the row "${title}" has a box`);
  await page.touchscreen.tap(r!.x + r!.width / 2, r!.y + Math.min(r!.height / 2, 20));
  await sleep(250);
}
/** Waits until the shown route is `want` (NFC). */
export async function routeIs(page: Page, core: PhoneHandle, want: string, ms = 4000): Promise<boolean> {
  return (await eventually(() => routeNow(page, core), (r) => r === nfc(want), ms)) === nfc(want);
}
/** Opens a note by title through search and waits for its tabs with `Note` selected. */
export async function openNote(page: Page, title: string, query = title) {
  await openFromSearch(page, title, query);
  await needTabs(page, title);
}
/** The shown panel's `h1` text. */
export async function shownTitle(page: Page): Promise<string> {
  const h = shownPanel(page).getByRole('heading', { level: 1 }).first();
  if (!(await seen(h, 1000))) return '';
  return flat(await h.innerText());
}
/** The title `h1`s in the accessibility tree: every `heading` level 1 except the note's own body headings (the editor,
 *  the read view, the source view), which a note like Psaní (`# Nákup`) has (D-3065). */
export async function titleH1Count(page: Page): Promise<number> {
  return page.getByRole('heading', { level: 1 }).evaluateAll((hs) =>
    hs.filter((h) => !h.closest('[role="textbox"][aria-label="Note body"], .read-view, [role="region"][aria-label="Markdown source"]')).length);
}
export async function shownTitleIs(page: Page, title: string, ms = 4000): Promise<boolean> {
  return (await eventually(() => shownTitle(page), (t) => t === nfc(title), ms)) === nfc(title);
}
/** The scroll position of a panel (its own scroller, §5). */
export const panelScroll = (page: Page, k: TabKey) => panelOf(page, k).first().evaluate((e) => {
  const s = [e, ...e.querySelectorAll('*')].find((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) as HTMLElement | undefined;
  return s ? s.scrollTop : (e as HTMLElement).scrollTop;
}).catch(() => -1);
/** Scrolls a panel's scroller by `dy` (or to `to`); returns the new position. */
export const scrollPanel = (page: Page, k: TabKey, o: { by?: number; to?: number | 'end' }) => panelOf(page, k).first().evaluate((e, oo) => {
  const s = ([e, ...e.querySelectorAll('*')].find((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) as HTMLElement | undefined) ?? (e as HTMLElement);
  if (oo.to === 'end') s.scrollTop = s.scrollHeight;
  else if (typeof oo.to === 'number') s.scrollTop = oo.to;
  else s.scrollTop += oo.by ?? 0;
  return s.scrollTop;
}, o).catch(() => -1);
/** The text of the first block of the Note panel whose bottom is below the panel's top (the first visible block). */
export async function firstVisibleInNote(page: Page): Promise<string> {
  return panelOf(page, 'note').first().evaluate((p) => {
    const top = Math.max(p.getBoundingClientRect().top, 0);
    for (const b of p.querySelectorAll('[role="textbox"] > *, .read-view > *, p, h1, h2, h3, h4, h5, h6, li') as NodeListOf<HTMLElement>) {
      if (b.closest('h1.note-title')) continue;
      const r = b.getBoundingClientRect();
      if (r.height > 0 && r.bottom > top + 2) return (b.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 40).normalize('NFC');
    }
    return '';
  }).catch(() => '');
}
/** Scrolls the Note panel so that the block starting with `text` is `offset` px below the panel's top. */
export async function scrollNoteTo(page: Page, text: string, offset = 0) {
  const ok = await panelOf(page, 'note').first().evaluate((p, [t, off]) => {
    const b = [...p.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li')].find((e) => ((e as HTMLElement).innerText ?? '').trim().normalize('NFC').startsWith(t as string)) as HTMLElement | undefined;
    if (!b) return false;
    const s = ([p, ...p.querySelectorAll('*')].find((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) as HTMLElement | undefined) ?? (p as HTMLElement);
    s.scrollTop += b.getBoundingClientRect().top - s.getBoundingClientRect().top - (off as number);
    return true;
  }, [nfc(text), offset] as const).catch(() => false);
  assert.ok(ok, `"${text}" is in the Note panel (to scroll to it)`);
  await sleep(150);
}
/** The calls of `cmd` since call index `from`. */
export const callsSince = async (core: PhoneHandle, cmd: string, from = 0) => (await core.calls()).slice(from).filter((c) => c.cmd === cmd);
export const callIndex = async (core: PhoneHandle) => (await core.calls()).length;
/** The `ui_state_set` states since call index `from`. */
export const uiSets = async (core: PhoneHandle, from = 0) => (await core.calls()).slice(from).filter((c) => c.cmd === 'ui_state_set').map((c) => (c.args as any)?.state);
/** `history.length` and `location.href` (the route must not change when a tab is selected). */
export const historyState = (page: Page) => page.evaluate(() => ({ length: history.length, href: location.href }));
/** The hit area of `loc` as FR-UX-04 AC-5 measures it: its box, or 48 × 48 around its centre when `elementFromPoint` at
 *  that box's corners returns it. */
export async function hitBox(loc: Locator): Promise<{ left: number; top: number; right: number; bottom: number }> {
  return loc.first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    if (r.width >= 48 && r.height >= 48) return box;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const w = Math.max(48, r.width), h = Math.max(48, r.height);
    const pts = [[cx - w / 2 + 0.5, cy - h / 2 + 0.5], [cx + w / 2 - 0.5, cy - h / 2 + 0.5], [cx - w / 2 + 0.5, cy + h / 2 - 0.5], [cx + w / 2 - 0.5, cy + h / 2 - 0.5]];
    return pts.every(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); }) ? { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 } : box;
  });
}
export const overlap = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
/** A prelude that installs a Czech test catalog with plural forms for R15's `backlinks.count` (and region `cs`). */
export const czechCatalog = `import { setCatalog as __tsc, en as __ten } from '/src/i18n/catalog.ts'; __tsc({ ...__ten, 'backlinks.count': { one: '{count} objekt sem odkazuje', few: '{count} objekty sem odkazují', other: '{count} objektů sem odkazuje' } }, 'cs');`;
/** Runtime notes linking `target` (title) for the badge's large counts. */
export function manyLinking(files: Record<string, string>, target: string, n: number, folder = 'Pages/Zdroje') {
  for (let i = 1; i <= n; i++) {
    const k = String(i).padStart(4, '0');
    files[nfc(`${folder}/Zdroj ${k}.md`)] = `---\nid: 01JC6T0000000000000000${k.slice(-4)}\ntype: page\ntitle: Zdroj ${k}\n---\nOdkaz na [[${target}]] z čísla ${k}.\n`;
  }
  files[nfc(`Pages/${target}.md`)] = `---\nid: 01JC6T00000000000000000000\ntype: page\ntitle: ${target}\n---\nCíl mnoha odkazů.\n`;
}
/** `systemBack()` re-exported for the tests. */
export { systemBack };
export type { Size };

/** The Properties tab's text field `name` (the attribute's name): the field itself, or after a tap on its row (AND-3's
 *  editors open inside the row, FR-EDT-07 AC-28). */
export async function propField(page: Page, name: string): Promise<Locator> {
  const p = panelOf(page, 'properties');
  const direct = p.getByRole('textbox', { name: rx(name) });
  if (await seen(direct, 400)) return direct.first();
  const row = p.getByRole('listitem', { name: rx(name) }).first();
  const el = await must(row, `the Properties row ${name}`, 4000);
  const ctl = el.locator('[data-command^="phone.prop:"], button, [role="button"]').first();
  const target = (await seen(ctl, 300)) ? ctl : el;
  const r = await rect(target);
  assert.ok(r, `the row ${name} has a box`);
  await page.touchscreen.tap(r!.x + Math.min(r!.width / 2, 120), r!.y + r!.height / 2);
  return must(p.getByRole('textbox', { name: rx(name) }), `the field ${name} inside its row`, 3000);
}
/** Commits `value` into the Properties tab's field `name` with the keyboard's Done (Enter). */
export async function commitProp(page: Page, name: string, value: string, wait = 1200) {
  const f = await propField(page, name);
  await f.fill(value);
  await f.press('Enter');
  await sleep(wait);
}
/** Opens `More actions` and taps the item `name`. */
export async function moreButtonClick(page: Page, name: string) {
  await (await must(appBar(page).getByRole('button', { name: rx('More actions') }), 'More actions')).click();
  await (await must(page.getByRole('menu').getByRole('menuitem', { name: rx(name) }), `the item ${name}`)).click();
}
/** Another program moves a file (`from` removed, `to` written with the same text). */
export async function moveFile(core: PhoneHandle, from: string, to: string) {
  const text = (await core.files())[nfc(from)] ?? '';
  await core.setFile(to, text);
  await core.setFile(from, null);
}
