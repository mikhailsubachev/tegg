// D-3609: shared lookups of the "remove a vault from the list" tests (vault_remove, phone_vault_remove,
// phone_sync_vault_remove): docs/contracts/ms3-shell.md §12.6. No AC outcome is asserted here except through `must`,
// which turns a missing element into an AssertionError (TS-I1). Written from the ACs and the contract only (D-61).
import type { Locator, Page } from '@playwright/test';
import type { FakeCoreHandle } from '../ui/test/fake-core';
import { eventually, must } from './helpers';

export const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
export const vaultsMenu = (page: Page) => page.getByRole('menu', { name: 'Vaults' });
export const vaultRadio = (page: Page, name: string) => vaultsMenu(page).getByRole('menuitemradio').filter({ hasText: name }).first();
export const removeName = (name: string) => `Remove ${name} from the list`;
/** The × by its role and name; Playwright leaves out one that is `display: none` or `visibility: hidden`. */
export const removeButton = (scope: Page | Locator, name: string) => scope.getByRole('button', { name: removeName(name), exact: true });
export const undoButton = (scope: Page | Locator) => scope.getByRole('button', { name: 'Undo', exact: true });
export const actionItem = (page: Page, name: string) => vaultsMenu(page).getByRole('menuitem', { name, exact: true });

/** The names of the menu's vault rows in order: of `names`, the one a row's text starts with. */
export async function listed(page: Page, names: string[]): Promise<string[]> {
  return (await vaultsMenu(page).getByRole('menuitemradio').allInnerTexts()).map((t) => names.find((n) => flat(t).startsWith(n.normalize('NFC'))) ?? flat(t));
}
export const listedSoon = (page: Page, names: string[], want: string[]) =>
  eventually(() => listed(page, names), (v) => v.join('|') === want.join('|'), 3000);

/** The texts of the non-empty `role="status"` lines in `scope`, without the button `Undo` they may hold. */
export async function lines(scope: Locator): Promise<string[]> {
  return (await scope.getByRole('status').allInnerTexts()).map((t) => flat(t).replace(/\s*Undo$/, '')).filter(Boolean);
}
export const linesSoon = (scope: Locator, want: string[]) => eventually(() => lines(scope), (v) => v.join('|') === want.join('|'), 3000);

/** The arguments of every call of `cmd`, in order. */
export const argsOf = async (core: FakeCoreHandle, cmd: string) => (await core.calls()).filter((c) => c.cmd === cmd).map((c) => c.args as any);
/** The paths of every `vault_recent_remove`, each call sorted. */
export const removals = async (core: FakeCoreHandle) => (await argsOf(core, 'vault_recent_remove')).map((a) => [...(a.paths as string[])].map((p) => p.normalize('NFC')).sort());
export const opens = async (core: FakeCoreHandle) => (await argsOf(core, 'vault_open')).map((a) => String(a.path).normalize('NFC'));

export type RowLook = { x: boolean; key: string | null };
/** What a reader sees of each vault row, in order: whether its × shows, and the `⌃⌘<n>` it shows. Counts `opacity: 0` as
 *  not shown, which Playwright's visibility doesn't. */
export async function looks(page: Page): Promise<RowLook[]> {
  return vaultsMenu(page).evaluate((menu) => {
    const shows = (e: Element | null): boolean => {
      if (!e) return false;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility !== 'visible') return false;
      for (let p: Element | null = e; p; p = p.parentElement) if (Number(getComputedStyle(p).opacity) < 0.05) return false;
      return true;
    };
    return [...menu.querySelectorAll('[role="menuitemradio"]')].map((radio) => {
      const row = radio.closest('[role="none"]') ?? radio;
      const keys = [...row.querySelectorAll('*')].filter((e) => e.children.length === 0 && /^⌃⌘\d$/.test((e.textContent ?? '').trim()) && shows(e));
      return { x: shows(row.querySelector('[data-command="vault.remove"]')), key: keys.length ? keys[0].textContent!.trim() : null };
    });
  });
}

/** The visible text of the row of `x` (a ×) that lies under `x`'s box, clipped as it is drawn; empty when nothing does. */
export async function textUnder(x: Locator): Promise<string[]> {
  return x.evaluate((b) => {
    const row = b.closest('[role="none"], li') ?? b.parentElement!;
    const box = b.getBoundingClientRect();
    const out: string[] = [];
    const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement!;
      if (b.contains(n) || !n.textContent?.trim() || getComputedStyle(el).visibility !== 'visible') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        let { left, right, top, bottom } = r;
        for (let p: Element | null = el; p && p !== row.parentElement; p = p.parentElement) {
          if (getComputedStyle(p).overflowX === 'visible') continue;
          const c = p.getBoundingClientRect();
          left = Math.max(left, c.left); right = Math.min(right, c.right); top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom);
        }
        if (Math.min(right, box.right) - Math.max(left, box.left) > 0.5 && Math.min(bottom, box.bottom) - Math.max(top, box.top) > 0.5) out.push(n.textContent!.trim());
      }
    }
    return out;
  });
}

/** With the mouse: the pointer on the row of `name`, then a click on its ×. */
export async function removeWithMouse(page: Page, name: string) {
  await (await must(vaultRadio(page, name), `the row of ${name}`)).hover();
  await (await must(removeButton(vaultsMenu(page), name), `the button "${removeName(name)}" in the menu, with the pointer on its row`)).click();
}
