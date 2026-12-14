// Helpers of the browser tests for slices SM-2 and SM-3 (docs/acceptance/standard-markdown-writing.md, FR-FMT-14;
// contract docs/contracts/standard-markdown-writing.md). Vault: tests/fixtures/vaults/standard-old (SM-1's notes in the old
// forms) with its two media files and one new note in SM4's header. Written from the ACs and the contract only (D-61); every
// missing element fails an assertion within about 5 seconds (TS-I1).
import type { Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FakeConvert, FakeCoreHandle, FakeVault } from '../ui/test/fake-core';
import { must } from './helpers';
import { loadVault } from './phone-helpers';

export const NOW = '2026-12-13T10:00:00+01:00';
const FX = resolve(import.meta.dirname, '../../tests/fixtures/vaults');
export const W = {
  psani: 'Pages/Psaní.md', vylet: 'Pages/Výlet do Brna.md', cajovna: 'Pages/Čajovna.md', zahrada: 'Pages/Zahrada.md', napad: 'Quick Notes/Nápad.md',
  listky: 'Tasks/Koupit lístky.md', zalit: 'Tasks/Zalít záhon.md', png: '_attachments/záhon.png', pdf: '_attachments/smlouva.pdf', hotova: 'Pages/Hotová.md',
} as const;
/** SM4's header for the tests' own notes. */
export const sm4 = (n: string, type: string, title: string) =>
  `---\nid: 01JBSM6000000000000000${n}  \ntype: ${type}  \ntitle: ${title}  \ncreated: 2026-12-01T09:00:00+01:00  \nmodified: 2026-12-01T09:00:00+01:00  \n\n---\n`;
export const PSANI = sm4('0001', 'page', 'Psaní') + 'První věta.\n\n- Praha\n  - Hrad\n\nPoslední věta.\n';

export function oldVault(edit?: (files: Record<string, string>) => void): FakeVault {
  return loadVault('Zápisky', ['standard-old', 'new-empty/.tegg'], (files, bin) => {
    bin[W.png] = readFileSync(resolve(FX, 'trash-media', W.png)).toString('base64');
    bin[W.pdf] = readFileSync(resolve(FX, 'trash-media/_attachments/Rozpočet.pdf')).toString('base64');
    files[W.psani] = PSANI;
    edit?.(files);
  });
}
export const oldText = (path: string) => oldVault().files[path.normalize('NFC')];
export const body = (t: string | undefined) => (t ?? '<no file>').replace(/^---\n[\s\S]*?\n---\n/, '');

/** Why the header of `text` isn't in SM4's layout, or null. */
export function headerFault(text: string | undefined): string | null {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text ?? '');
  if (!m) return `no header: ${JSON.stringify(text)}`;
  const lines = m[1].split('\n');
  if (lines[lines.length - 1] !== '') return `no empty line before the closing ---: ${JSON.stringify(m[1])}`;
  for (let i = 0; i < lines.length - 1; i++) {
    const [l, next] = [lines[i], lines[i + 1]];
    if (l === '') continue;
    if (l.startsWith('- ')) { if (/ $/.test(l) || !(next === '' || next.startsWith('- '))) return `list item ${JSON.stringify(l)}`; } else if (/^[^ ].*:$/.test(l)) { if (!next.startsWith('- ')) return `no list after ${l}`; } else if (!/^[^ ].*[^ ] {2}$/.test(l)) return `line ${JSON.stringify(l)}`;
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ the conversion (SM-3)

export const DIALOG = 'Convert notes to standard Markdown?';
export const COMMAND = 'Convert notes to standard Markdown…';
export const NOTHING = 'All notes already use standard Markdown.';
export const convertDialog = (page: Page) => page.getByRole('alertdialog', { name: DIALOG, exact: true });
/** The converted Task, Quick Note and Page the fake's job writes (the bytes are the core's matter, tested at L4). */
export const CONVERTED: Record<string, string> = {
  [W.napad]: sm4('0002', 'quick-note', 'Nápad') + '> **Example: Večer v [čajovně](../Pages/Čajovna.md)**  \n\nZapsáno [2026-12-06](../Daily/2026-12-06.md).\n',
  [W.listky]: sm4('0003', 'task', 'Koupit lístky') + 'Viz [Čajovna](../Pages/Čajovna.md).\n',
  [W.cajovna]: sm4('0004', 'page', 'Čajovna') + 'Čajovna v centru. #čaj\n',
};
export const needsConvert = (o: Partial<FakeConvert> = {}): Partial<FakeConvert> => ({ notes: 3, templates: 0, ask: true, files: CONVERTED, ...o });
/** Changes what the fake answers (`window.__teggFake.convert`). */
export const setConvert = (page: Page, o: Partial<FakeConvert>) => page.evaluate((v) => { Object.assign((window as any).__teggFake.convert, v); }, o);
export const askState = (page: Page) => page.evaluate(() => (window as any).__teggFake.convert.ask as boolean);
/** The vault files that differ from `before`, by path. */
export async function changed(core: FakeCoreHandle, before: Record<string, string>): Promise<string[]> {
  const now = await core.files();
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((k) => before[k] !== now[k]).sort();
}
export async function needConvertDialog(page: Page, how: string, ms = 5000) {
  const d = await must(convertDialog(page), `${how}: alertdialog "${DIALOG}"`, ms);
  assert.equal(await convertDialog(page).count(), 1, `${how}: one dialog`);
  return d;
}
