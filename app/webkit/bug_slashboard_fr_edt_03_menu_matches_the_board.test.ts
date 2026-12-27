// Bug (owner, 2026-12-27: "fix the following menu according to the respective artboard", with a picture of the `+`
// menu): the query block's sticky, ruled group strip (`div.group-header`, queries/block.css) also styled the menu's
// headers, so ADVANCED lay over the Query row, and `Block embed` was drawn as a boxed button. FR-EDT-03 AC-20 (D-2611, D-3599),
// board `ObjectMenu`, sizes of A (the whole menu): plain headers that scroll with their rows, every row the same shape with its icon in a
// 24 px box, New rows' icons in their type's colour, a disabled row only dimmed. The selected row is the board's `hover` in light; in dark that is
// nearly the menu's own grey, so it keeps the app's selection colour.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { addBelow, openConvert } from './convert-helpers';
import { BLOKY, caretAfter, must, needMenu } from './new-object-helpers';

test.use({ timezoneId: 'Europe/Prague' });

for (const theme of ['light', 'dark'] as const) {
  test(`bug_slashboard_fr_edt_03_ac20_menu_matches_the_board_${theme}`, async ({ page }) => {
    await openConvert(page, BLOKY, { theme });
    await caretAfter(page, 'Úvodní odstavec.');
    await (await must(addBelow(page), 'button "Add block below"')).click();
    await page.keyboard.type('+');
    const { menu } = await needMenu(page, '+ in an empty paragraph');
    const bad = await menu.first().evaluate((box, dark) => {
      const out: string[] = [];
      // A token's computed colour, read in the menu itself.
      const token = (name: string) => {
        const e = document.createElement('i');
        e.style.color = `var(${name})`;
        box.appendChild(e);
        const c = getComputedStyle(e).color;
        e.remove();
        return c;
      };
      const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) out.push(`${what}: ${String(got)}, not ${String(want)}`); };
      const headers = [...box.querySelectorAll<HTMLElement>('.group-header')];
      const options = [...box.querySelectorAll<HTMLElement>('[role="option"]')];
      eq('headers', headers.length, 5);
      eq('the list\'s width', box.getBoundingClientRect().width, 312);
      for (const h of headers) {
        const s = getComputedStyle(h);
        eq(`header ${h.textContent}: position`, s.position, 'static');
        eq(`header ${h.textContent}: rule below`, s.borderBottomWidth, '0px');
      }
      // Wherever the list is scrolled, no header lies over a row.
      for (const top of [0, box.scrollHeight / 3, box.scrollHeight]) {
        box.scrollTop = top;
        for (const h of headers) for (const o of options) {
          const a = h.getBoundingClientRect(), b = o.getBoundingClientRect();
          if (a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(`header ${h.textContent} over the row ${o.textContent} (scrolled to ${Math.round(top)})`);
        }
      }
      for (const o of options) {
        const name = o.textContent ?? '';
        const s = getComputedStyle(o);
        eq(`${name}: border`, s.borderTopWidth, '0px');
        eq(`${name}: font size`, s.fontSize, '14px');
        if (!o.querySelector('.slash-desc')) eq(`${name}: height`, o.getBoundingClientRect().height, 34);
        const icon = o.querySelector<HTMLElement>('.slash-icon');
        const r = icon?.getBoundingClientRect();
        eq(`${name}: icon box`, r && `${r.width}x${r.height}`, '24x24');
        if (icon) eq(`${name}: icon box border`, getComputedStyle(icon).borderTopWidth, '1px');
      }
      const row = (label: string) => options.find((o) => o.textContent?.includes(label))!;
      eq('Block embed: dimmed', getComputedStyle(row('Block embed')).opacity, '0.5');
      eq('the selected row', getComputedStyle(row('New Page')).backgroundColor, token(dark ? '--sel' : '--hover'));
      // The fixture's types: Task is blue, Quick Note and Projekt as their type files say.
      eq('New Task: the icon\'s colour', getComputedStyle(row('New Task').querySelector('.slash-icon svg')!).color, token('--type-blue'));
      return out;
    }, theme === 'dark');
    // A selected row's description reads as well as its label (4.5:1 in dark too): ↑ twice from New Page is Query.
    await page.keyboard.press('ArrowUp');
    if (!(await menu.first().getByRole('option', { selected: true }).innerText()).includes('Query')) await page.keyboard.press('ArrowUp');
    const [desc, label] = await menu.first().getByRole('option', { selected: true }).evaluate((o) => [o.querySelector('.slash-desc'), o].map((e) => e && getComputedStyle(e).color));
    if (!desc || desc !== label) bad.push(`Query selected: the description is ${desc}, not ${label}`);
    assert.deepEqual(bad, [], `${theme}: the menu is drawn as on board ObjectMenu`);
  });
}
