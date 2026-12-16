// Slice NH, part one (NH-1), L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/note-header.md
// - FR-UX-04 AC-24 (checklist rows as close as bulleted rows, the box's hit area), AC-25 (RA36's title line with
//   `Save state`);
// - FR-EDT-07 AC-31 (every property row has an icon), AC-32 (choices open as a sheet).
// Contract docs/contracts/note-header.md §1.1…§1.4. 412 × 915 and 360 × 800.
// Red-test readings (reported):
// - AC-24: an item's "row" is its `li` without its nested list; its "first line" is the line box (the computed
//   line-height) centred on the first line's text. The read view (a note with an NFD file name) is checked for spacing
//   and centring only: its boxes are disabled, so the hit area and the toggles are the editor's.
// - AC-25: "the content's right edge" on Note is the right edge of the body's first paragraph; on the other tabs it is the
//   title line's own content edge, whose left and right insets are equal.
// - AC-31: "the page" is the tab page (the panel), edge to edge; the hairline is the row's bottom border (or its
//   `::after`, 1…2 px high and as wide as the row).
// - AC-32: the dialogs' names are the contract's §1.4; the Mac's bytes come from its panel in the same run, on the same
//   vault and clock, with the same choices in the same order. Checklists are written at runtime, no new fixture.
// Written from the ACs and the contract only (D-61). Synthetic fixtures only (D-50, D-62).
import { test, type Browser, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  appBar, assertZeroWrites, desktopPage, EDIT_NOW, editVault, eventually, fileStateOf, flat, FRAME, must, needBody, nfc, noteBody, phonePage, rect, rx, saveState,
  seen, sidewaysOverflow, sleep, SMALL, startDesktop, startPhone, systemBack, tap, type PhoneHandle, type Size,
} from './phone-helpers';
import {
  FIXTURES, needTabs, panelH1, panelOf, propField, propRow, propsList, selectedIs, startTabs, T, TAB_KEYS, TAB_NAME, tabSaveState, tapTab,
  type Fixture, type TabsHandle,
} from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const SIZES: Size[] = [FRAME, SMALL];
const at = (s: Size) => `${s.width} × ${s.height}`;
const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
const r1 = (n: number) => Math.round(n * 10) / 10;

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-24

const PLAIN = ['Koupit mléko', 'Přivézt dříví', 'Zabalit čelovku', 'Zamknout chatu'];
const WRAPS = 'Objednat večeři pro celou skupinu a říct předem kolik nás bude';
const BULLETS = ['Ježek', 'Čáp', 'Liška', 'Štír'];
const CHECKLISTS = [
  '---', 'id: 01JBAN3000000000000000H024', 'type: page', 'title: Řádky seznamu', 'created: 2026-10-01T09:00:00+02:00', 'modified: 2026-10-01T09:00:00+02:00', '---',
  'Na chatu:', '', '- [ ] Koupit mléko', '- [x] Přivézt dříví', '- [ ] Zabalit čelovku', '- [ ] Zamknout chatu', '',
  'Cestou:', '', `- [ ] ${WRAPS}`, '- [ ] Natankovat auto', '',
  'Balení:', '', '- [ ] Batoh', '  - [ ] Žlutá pláštěnka', '  - [x] Čaj do termosky', '- [ ] Boty', '',
  'Zvířata:', '', '- Ježek', '- Čáp', '- Liška', '- Štír', '', 'Konec seznamů.', '',
].join('\n');
const BOXED = [...PLAIN, WRAPS, 'Natankovat auto', 'Batoh', 'Žlutá pláštěnka', 'Čaj do termosky', 'Boty'];
const RADKY = 'Pages/Řádky seznamu.md';

type Item = { text: string; top: number; lines: number; line: { top: number; bottom: number; mid: number }; box: { mid: number; left: number; right: number } | null };
/** The list items of `root` in order: the own text (without a nested list), the row's top, the number of text lines, the
 *  first line's box (the computed line-height around the first text line's middle) and the item's own checkbox. */
const itemsOf = (root: Locator): Promise<Item[]> => root.first().evaluate((e) => ([...e.querySelectorAll('li')] as HTMLElement[]).map((li) => {
  const own = (n: Node) => (n.nodeType === 1 ? n as Element : n.parentElement)!.closest('li') === li;
  const box = [...li.querySelectorAll('.check, [role="checkbox"], input[type="checkbox"]')].find(own) as HTMLElement | undefined;
  const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (own(n) && (n.textContent ?? '').trim() && !(box && box.contains(n))) texts.push(n as Text);
  const rects = texts.flatMap((t) => { const r = document.createRange(); r.selectNodeContents(t); return [...r.getClientRects()]; }).filter((r) => r.width > 0);
  const tops = rects.map((r) => r.top).filter((t, i, a) => a.findIndex((x) => Math.abs(x - t) < 4) === i);
  const first = rects[0] ?? li.getBoundingClientRect();
  const lh = texts[0] ? parseFloat(getComputedStyle(texts[0].parentElement!).lineHeight) : NaN;
  const mid = (first.top + first.bottom) / 2;
  const h = Number.isFinite(lh) ? lh : first.height;
  const b = box?.getBoundingClientRect();
  return {
    text: texts.map((t) => t.textContent ?? '').join('').replace(/\s+/g, ' ').trim().normalize('NFC'), top: li.getBoundingClientRect().top, lines: tops.length,
    line: { top: mid - h / 2, bottom: mid + h / 2, mid }, box: b ? { mid: (b.top + b.bottom) / 2, left: b.left, right: b.right } : null,
  };
}));
/** Where the checkbox of the item `text` answers a touch, measured with `elementFromPoint` (android-phone.md FR-UX-04
 *  AC-5) after scrolling it to the middle: the missed points of the 48 px wide, first-line high area, and the items whose
 *  row holds a point that hits this box. */
const hitsOf = (root: Locator, text: string): Promise<{ missed: string[]; inOthers: string[] } | null> => root.first().evaluate((e, want) => {
  const lis = [...e.querySelectorAll('li')] as HTMLElement[];
  const ownText = (li: HTMLElement) => { const c = li.cloneNode(true) as HTMLElement; c.querySelectorAll('ul, ol').forEach((x) => x.remove()); return (c.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'); };
  const li = lis.find((x) => ownText(x) === want);
  const box = li ? [...li.querySelectorAll('.check, [role="checkbox"]')].find((b) => b.closest('li') === li) as HTMLElement | undefined : undefined;
  if (!li || !box) return null;
  li.scrollIntoView({ block: 'center' });
  const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
  let node = w.nextNode();
  while (node && (!(node.textContent ?? '').trim() || box.contains(node))) node = w.nextNode();
  if (!node) return null;
  const range = document.createRange();
  range.selectNodeContents(node);
  const first = range.getClientRects()[0];
  const lh = parseFloat(getComputedStyle(node.parentElement!).lineHeight);
  const h = Number.isFinite(lh) ? lh : first.height;
  const mid = (first.top + first.bottom) / 2;
  const b = box.getBoundingClientRect();
  const cx = (b.left + b.right) / 2;
  const hit = (x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (t === box || box.contains(t)); };
  const missed: string[] = [];
  for (const [what, y] of [['2 px inside the first line\'s top', mid - h / 2 + 2], ['the middle', (b.top + b.bottom) / 2], ['2 px inside the first line\'s bottom', mid + h / 2 - 2]] as const) {
    for (const dx of [-23.5, 0, 23.5]) if (!hit(cx + dx, y)) missed.push(`${what}, x ${dx >= 0 ? '+' : ''}${dx}`);
  }
  const rowOf = (x: HTMLElement) => { const r = x.getBoundingClientRect(); const sub = x.querySelector('ul, ol'); return { top: r.top, bottom: sub ? sub.getBoundingClientRect().top : r.bottom }; };
  const inOthers = new Set<string>();
  for (let y = b.top - 60; y <= b.bottom + 60; y += 1) for (let dx = -32; dx <= 32; dx += 8) {
    if (!hit(cx + dx, y)) continue;
    for (const o of lis) { if (o === li) continue; const r = rowOf(o); if (y > r.top + 0.5 && y < r.bottom - 0.5) inOthers.add(ownText(o)); }
  }
  return { missed, inOthers: [...inOthers] };
}, nfc(text));

/** AC-24's spacing and centring on the shown list items. */
function assertRows(items: Item[], how: string) {
  const of = (t: string) => { const i = items.find((x) => x.text === nfc(t)); assert.ok(i, `${how}: the item ${JSON.stringify(t)} is shown`); return i!; };
  const steps = (ts: string[]) => ts.slice(1).map((t, i) => of(t).top - of(ts[i]).top);
  for (const t of [...PLAIN, ...BULLETS]) assert.equal(of(t).lines, 1, `${how}: ${t} is one line`);
  assert.ok(of(WRAPS).lines >= 2, `${how}: the long item wraps (${of(WRAPS).lines} lines)`);
  const bullets = steps(BULLETS);
  for (const [i, d] of steps(PLAIN).entries()) {
    assert.ok(bullets.every((b) => near(d, b, 2)), `${how}: checklist items ${i + 1} and ${i + 2} are ${r1(d)} px apart, bulleted items ${bullets.map(r1).join(', ')} px (± 2)`);
  }
  for (const t of BOXED) {
    const i = of(t);
    assert.ok(i.box, `${how}: ${t} has a checkbox`);
    assert.ok(near(i.box!.mid, i.line.mid, 2), `${how}: the box of ${JSON.stringify(t)} is centred on its first line (box ${r1(i.box!.mid)}, line ${r1(i.line.mid)}, ± 2)`);
  }
}

test('fr_ux_04_ac24_checklist_rows_as_close_as_bullets', async ({ browser }) => {
  test.setTimeout(240_000);
  const vault = () => editVault((f) => { f[nfc(RADKY)] = CHECKLISTS; });
  for (const size of SIZES) {
    // the editor
    const page = await phonePage(browser);
    await startPhone(page, { vault: vault(), route: `note/${RADKY}`, now: EDIT_NOW, viewport: size });
    const body = await needBody(page, 'Řádky seznamu');
    await sleep(400);
    assertRows(await itemsOf(body), `editor, ${at(size)}`);
    for (const t of BOXED) {
      const h = await hitsOf(body, t);
      assert.ok(h, `${at(size)}: ${t} has a checkbox`);
      assert.deepEqual(h!.missed, [], `${at(size)}: the box of ${JSON.stringify(t)} answers 48 px wide over its whole first line`);
      assert.deepEqual(h!.inOthers, [], `${at(size)}: the box of ${JSON.stringify(t)} answers in no other item's row`);
    }
    await page.close();
    // the read view (the phone can't write a file whose name isn't NFC)
    const ro = await phonePage(browser);
    await startPhone(ro, { vault: vault(), route: `note/${RADKY}`, now: EDIT_NOW, viewport: size, nfdNames: [nfc(RADKY)] });
    await must(saveState(ro).filter({ hasText: 'Read-only' }), 'the read view: Save state Read-only', 5000);
    const view = await must(ro.locator('.read-view'), 'the read view', 3000);
    await sleep(400);
    assertRows(await itemsOf(view), `read view, ${at(size)}`);
    await ro.close();
  }
  // a tap at the middle, and 2 px inside the top and the bottom of the first line, toggles that item and no other: one
  // write that changes only the item's `[ ]` or `[x]` and `modified`
  const page = await phonePage(browser);
  const core = await startPhone(page, { vault: vault(), route: `note/${RADKY}`, now: EDIT_NOW });
  const body = await needBody(page, 'Řádky seznamu');
  let want = CHECKLISTS.replace(/^modified: .*$/m, `modified: ${EDIT_NOW}`);
  let writes = 0;
  for (const t of BOXED) {
    for (const where of ['middle', 'top', 'bottom'] as const) {
      await hitsOf(body, t); // scrolls the item to the middle
      const i = (await itemsOf(body)).find((x) => x.text === nfc(t));
      assert.ok(i?.box, `${t} has a checkbox`);
      const y = where === 'middle' ? i!.box!.mid : where === 'top' ? i!.line.top + 2 : i!.line.bottom - 2;
      await page.touchscreen.tap((i!.box!.left + i!.box!.right) / 2, y);
      writes++;
      want = want.split('\n').map((l) => (l.endsWith(`] ${t}`) ? (l.includes('[ ]') ? l.replace('[ ]', '[x]') : l.replace('[x]', '[ ]')) : l)).join('\n');
      const n = await eventually(async () => (await core.writesTo()).length, (x) => x >= writes, 3000);
      assert.equal(n, writes, `${t}, ${where}: the tap is one write`);
      assert.equal((await core.files())[nfc(RADKY)], want, `${t}, ${where}: only this item's mark and modified change`);
    }
  }
  await sleep(1300);
  assert.deepEqual((await core.writesTo()).map(nfc), Array(writes).fill(nfc(RADKY)), 'no later write, and no other file');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-25

type Box = { left: number; right: number; top: number; bottom: number };
const mid = (b: Box) => (b.top + b.bottom) / 2;
type TitleLine = {
  lines: number; chip: Box | null; icon: (Box & { hidden: boolean }) | null; h1: Box | null; h1In: boolean; status: Box | null; statusIn: boolean; order: string[]; h1Font: number;
  content: { left: number; right: number }; panel: { left: number; right: number }; above: string[];
  saved: { svg: { width: number; height: number; color: string } | null; text: string; visibleText: string; muted: string };
};
/** RA36's title line of the shown panel `k` (contract §1.2) in one read. */
async function titleLine(page: Page, k: (typeof TAB_KEYS)[number]): Promise<TitleLine> {
  return panelOf(page, k).first().evaluate((p) => {
    const b = (e: Element | null | undefined) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
    const lines = p.querySelectorAll('[data-title-line]');
    const line = lines[0] as HTMLElement | undefined;
    const h1 = p.querySelector('h1.note-title, h1') as HTMLElement | null;
    const status = p.querySelector('[role="status"][aria-label="Save state"]') as HTMLElement | null;
    const chip = p.querySelector('a.type-chip');
    const icon = line?.querySelector('svg[data-type-icon]');
    const cs = line ? getComputedStyle(line) : null;
    const lr = line?.getBoundingClientRect();
    const pr = p.getBoundingClientRect();
    // what is drawn above the title line (a screen-reader-only text and the graph's drawing aside)
    const above: string[] = [];
    if (line) for (const e of p.querySelectorAll('*') as NodeListOf<HTMLElement>) {
      if (e.contains(line) || line.contains(e) || e.closest('[data-graph-canvas], svg')) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 2 && r.height > 2 && r.top < lr!.bottom - 1 && getComputedStyle(e).visibility !== 'hidden') above.push(`${e.tagName.toLowerCase()}.${e.className}`);
    }
    const parts = line ? ([...line.querySelectorAll('a.type-chip, svg[data-type-icon], h1, [role="status"]')] as Element[]).filter((e) => !(e.matches('svg') && e.closest('a.type-chip'))) : [];
    const svg = status?.querySelector('svg');
    const srOnly = (e: Element | null) => { for (let x = e; x && status!.contains(x); x = x.parentElement) { const r = x.getBoundingClientRect(); if (r.width <= 2 && r.height <= 2) return true; } return false; };
    let visibleText = '';
    if (status) { const w = document.createTreeWalker(status, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if ((n.textContent ?? '').trim() && !srOnly(n.parentElement)) visibleText += n.textContent; }
    const probe = document.createElement('span');
    probe.style.color = 'var(--muted)';
    document.body.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    return {
      lines: lines.length, chip: b(chip), icon: icon ? { ...b(icon)!, hidden: !!icon.closest('[aria-hidden="true"]') } : null, h1: b(h1), h1In: !!line && !!h1 && line.contains(h1), status: b(status),
      statusIn: !!line && !!status && line.contains(status), order: parts.map((e) => (e.matches('h1') ? 'h1' : e.matches('svg') ? 'icon' : e.matches('a') ? 'chip' : 'status')), h1Font: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
      content: lr ? { left: lr.left + parseFloat(cs!.borderLeftWidth) + parseFloat(cs!.paddingLeft), right: lr.right - parseFloat(cs!.borderRightWidth) - parseFloat(cs!.paddingRight) } : { left: 0, right: 0 },
      panel: { left: pr.left, right: pr.left + (p as HTMLElement).clientWidth }, above,
      saved: {
        svg: svg ? { width: svg.getBoundingClientRect().width, height: svg.getBoundingClientRect().height, color: getComputedStyle(svg).color } : null,
        text: (status?.textContent ?? '').replace(/\s+/g, ' ').trim(), visibleText: visibleText.trim(), muted,
      },
    };
  });
}

test('fr_ux_04_ac25_title_line_with_save_state', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const size of SIZES) for (const theme of ['light', 'dark'] as const) {
    const page = await phonePage(browser);
    await startTabs(page, { fixture: 'cards', route: `note/${T.snezka}`, viewport: size, theme });
    await needTabs(page, 'Sněžka z Pece');
    let noteFont = 0, bodyFont = 0;
    for (const k of TAB_KEYS) {
      const how = `${at(size)}, ${theme}, ${TAB_NAME[k]}`;
      await tapTab(page, k);
      await must(panelH1(page, k), `${how}: the h1`);
      await must(tabSaveState(page, k), `${how}: the status Save state`);
      await eventually(async () => flat(await tabSaveState(page, k).first().textContent()), (t) => t === 'Saved', 2000);
      if (k === 'graph') await sleep(600);
      const l = await titleLine(page, k);
      assert.equal(l.lines, 1, `${how}: one [data-title-line] (contract §1.2)`);
      assert.ok(l.status && l.statusIn && l.h1, `${how}: Save state is on the title line`);
      if (k === 'note') {
        assert.deepEqual(l.order, ['chip', 'status'], `${how}: the title line holds the type chip, then Save state`);
        assert.ok(near(mid(l.chip!), mid(l.status!), 4), `${how}: the chip and Save state share one line (${r1(mid(l.chip!))}, ${r1(mid(l.status!))})`);
        const p = await rect(noteBody(page).locator('p').first());
        assert.ok(p, `${how}: the body has a paragraph`);
        assert.ok(near(l.status!.right, p!.right, 2), `${how}: Save state ends at the content's right edge (${r1(l.status!.right)}, ${r1(p!.right)})`);
        assert.ok(!l.h1In && l.h1!.top >= Math.max(l.chip!.bottom, l.status!.bottom) - 0.5, `${how}: the h1 starts below the chip and Save state`);
        noteFont = l.h1Font;
        bodyFont = await noteBody(page).locator('p').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      } else {
        assert.deepEqual(l.order, ['icon', 'h1', 'status'], `${how}: the title line holds the type's icon, the h1 and Save state in this order`);
        assert.ok(l.icon!.hidden, `${how}: the type's icon is aria-hidden`);
        assert.ok(l.icon!.right <= l.h1!.left + 0.5 && l.h1!.right <= l.status!.left + 0.5, `${how}: drawn from left to right in this order`);
        const mids = [mid(l.icon!), mid(l.h1!), mid(l.status!)];
        assert.ok(Math.max(...mids) - Math.min(...mids) <= 4, `${how}: their vertical centres are within 4 px (${mids.map(r1).join(', ')})`);
        assert.ok(near(l.status!.right, l.content.right, 2), `${how}: Save state is at the right end (${r1(l.status!.right)}, the line ends at ${r1(l.content.right)})`);
        assert.ok(near(l.content.left - l.panel.left, l.panel.right - l.content.right, 2), `${how}: the title line is as wide as the content (insets ${r1(l.content.left - l.panel.left)} and ${r1(l.panel.right - l.content.right)})`);
        assert.ok(l.h1Font < noteFont, `${how}: the h1's font (${l.h1Font} px) is smaller than on Note (${noteFont} px)`);
        assert.ok(near(l.h1Font, bodyFont, 0.5), `${how}: the h1 has the body text's size (RA36: ${l.h1Font}, ${bodyFont})`);
      }
      assert.deepEqual(l.above, [], `${how}: nothing is drawn above or beside the title line`);
      // Saved: a 20 × 20 px check in the muted colour, the text for screen readers only
      assert.ok(l.saved.svg, `${how}: Saved is drawn by an icon`);
      assert.ok(near(l.saved.svg!.width, 20, 1) && near(l.saved.svg!.height, 20, 1), `${how}: the check is 20 × 20 px (${l.saved.svg!.width} × ${l.saved.svg!.height})`);
      assert.equal(l.saved.svg!.color, l.saved.muted, `${how}: the check is --muted`);
      assert.equal(l.saved.visibleText, '', `${how}: no visible text`);
      assert.equal(l.saved.text, 'Saved', `${how}: the accessible text is Saved`);
      // exactly one h1 in the accessibility tree, named by the title (the body has no h1)
      assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, `${how}: exactly one h1`);
      assert.equal(await page.getByRole('heading', { level: 1, name: rx('Sněžka z Pece') }).count(), 1, `${how}: it is named Sněžka z Pece`);
    }
    await page.close();
  }
  // a title of 120 characters at 360 × 800 wraps inside the page; Save state stays fully visible
  const long = 'Velmi dlouhý název výletu, který se nevejde na jeden řádek a musí se zalomit uvnitř stránky bez posouvání do strany, ano'.padEnd(120, '!');
  assert.equal([...long].length, 120, 'the title has 120 characters');
  const page = await phonePage(browser);
  await startTabs(page, {
    fixture: 'cards', viewport: SMALL, route: 'note/Výlety/Dlouhý název.md',
    edit: (f) => { f[nfc('Výlety/Dlouhý název.md')] = `---\nid: 01JBCD0000000000000000H025\ntype: výlet\ntitle: ${long}\n---\nText výletu.\n`; },
  });
  await needTabs(page, 'the long title');
  for (const k of TAB_KEYS) {
    const how = `120 characters, ${TAB_NAME[k]}`;
    await tapTab(page, k);
    const h1 = await must(panelH1(page, k), `${how}: the h1`);
    assert.equal(flat(await h1.innerText()), nfc(long), `${how}: the whole title`);
    const g = await h1.evaluate((e) => {
      const r = document.createRange(); r.selectNodeContents(e);
      const tops = [...r.getClientRects()].filter((x) => x.width > 0).map((x) => x.top);
      return { lines: tops.filter((t, i) => tops.findIndex((x) => Math.abs(x - t) < 4) === i).length, cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 4 };
    });
    assert.ok(g.lines >= 2 && !g.cut, `${how}: it wraps and isn't cut (${g.lines} lines)`);
    const h = await rect(h1), bar = await rect(appBar(page)), st = await rect(tabSaveState(page, k));
    assert.ok(h && h.left >= -0.5 && h.right <= 360.5, `${how}: inside the page (${r1(h!.left)}…${r1(h!.right)})`);
    assert.ok(st && bar && st.left >= h!.left && st.right <= 360.5 && st.top >= bar.bottom - 0.5 && st.bottom <= 800, `${how}: Save state is inside the screen`);
    const seenAll = await tabSaveState(page, k).first().evaluate((e) => {
      const r = (e.querySelector('svg') ?? e).getBoundingClientRect();
      return [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]].every(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e)) && !t.closest('h1'); });
    });
    assert.ok(seenAll, `${how}: Save state is fully visible, nothing covers it`);
    const icon = await rect(tabSaveState(page, k).locator('svg').first());
    assert.ok(icon && near(icon.width, 20, 1) && near(icon.height, 20, 1), `${how}: the long title doesn't squeeze the check (${icon?.width} × ${icon?.height})`);
    const side = await sidewaysOverflow(page);
    assert.ok(side.scrollWidth <= side.innerWidth, `${how}: no sideways scroll`);
  }
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-31

type PropRow = {
  key: string; parts: string[]; icon: string | null; icons: number; hidden: boolean; iconLeft: number; label: string; labelLeft: number; name: string; valueIcon: string | null;
  left: number; right: number; height: number; hairline: boolean;
};
const propRows = (page: Page): Promise<PropRow[]> => propsList(page).first().evaluate((l) => ([...l.querySelectorAll(':scope > li')] as HTMLElement[]).filter((li) => li.getAttribute('data-row') !== 'other').map((li) => {
  const part = (e: Element) => ['data-row-icon', 'data-row-label', 'data-row-value'].find((a) => e.hasAttribute(a)) ?? e.tagName.toLowerCase();
  const icon = li.querySelector('[data-row-icon]');
  const svgs = icon ? (icon.matches('svg') ? [icon] : [...icon.querySelectorAll('svg')]) : [];
  const label = li.querySelector('[data-row-label]') as HTMLElement | null;
  const r = li.getBoundingClientRect();
  const clear = (c: string) => c === 'transparent' || /rgba\(.*, 0\)$/.test(c);
  const s = getComputedStyle(li), a = getComputedStyle(li, '::after');
  const border = parseFloat(s.borderBottomWidth) > 0 && s.borderBottomStyle !== 'none' && !clear(s.borderBottomColor);
  const after = a.content !== 'none' && parseFloat(a.height) > 0 && parseFloat(a.height) <= 2 && Math.abs(parseFloat(a.width) - r.width) <= 1 && !clear(a.backgroundColor);
  return {
    key: (li.getAttribute('data-row') ?? '').normalize('NFC'), parts: [...li.children].map(part), icon: svgs[0]?.getAttribute('data-icon') ?? null, icons: svgs.length,
    hidden: svgs.length > 0 && svgs.every((x) => !!x.closest('[aria-hidden="true"]')), iconLeft: svgs[0]?.getBoundingClientRect().left ?? NaN,
    label: (label?.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), labelLeft: label?.getBoundingClientRect().left ?? NaN, name: (li.getAttribute('aria-label') ?? '').trim().normalize('NFC'),
    valueIcon: li.querySelector('[data-row-value] svg')?.getAttribute('data-icon') ?? null, left: r.left, right: r.right, height: r.height, hairline: border || after,
  };
}));
/** The rows of `route` on the Properties tab with RA36's layout checked; returns `data-row` → icon name. */
async function checkRows(page: Page, how: string): Promise<{ rows: PropRow[]; icons: Record<string, string | null> }> {
  await tapTab(page, 'properties');
  await must(propsList(page), `${how}: the list Properties`);
  const rows = await propRows(page);
  assert.ok(rows.length > 0, `${how}: the list has rows`);
  assert.deepEqual(rows.filter((r) => r.icons !== 1 || r.parts[0] !== 'data-row-icon').map((r) => r.key), [], `${how}: every row starts with exactly one icon (rows without)`);
  assert.deepEqual(rows.filter((r) => r.parts.join() !== 'data-row-icon,data-row-label,data-row-value').map((r) => `${r.key}: ${r.parts}`), [], `${how}: every row is icon, label, value (contract §1.3)`);
  assert.deepEqual(rows.filter((r) => !r.hidden).map((r) => r.key), [], `${how}: every icon is aria-hidden`);
  assert.deepEqual(rows.filter((r) => !near(r.iconLeft, rows[0].iconLeft, 1)).map((r) => `${r.key} ${r1(r.iconLeft)}`), [], `${how}: the icons share one left edge (${r1(rows[0].iconLeft)})`);
  assert.deepEqual(rows.filter((r) => !near(r.labelLeft, rows[0].labelLeft, 1)).map((r) => `${r.key} ${r1(r.labelLeft)}`), [], `${how}: the labels share one left edge (${r1(rows[0].labelLeft)})`);
  assert.deepEqual(rows.filter((r) => !r.label || r.name !== r.label).map((r) => `${r.key}: "${r.name}"`), [], `${how}: a row's accessible name is its label`);
  const p = await panelOf(page, 'properties').first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.left + e.clientWidth }; });
  assert.deepEqual(rows.filter((r) => !near(r.left, p.left, 1) || !near(r.right, p.right, 1)).map((r) => `${r.key} ${r1(r.left)}…${r1(r.right)}`), [], `${how}: every row spans the page (${p.left}…${p.right})`);
  assert.deepEqual(rows.filter((r) => !r.hairline).map((r) => r.key), [], `${how}: every row has a hairline as wide as the row`);
  assert.deepEqual(rows.filter((r) => r.height < 47.5).map((r) => `${r.key} ${r1(r.height)}`), [], `${how}: every row is at least 48 px high`);
  return { rows, icons: Object.fromEntries(rows.map((r) => [r.key, r.icon])) };
}

test('fr_edt_07_ac31_every_property_row_has_an_icon', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const size of SIZES) {
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture: 'cards', route: `note/${T.snezka}`, viewport: size });
    await needTabs(page, 'Sněžka z Pece');
    const before = await fileStateOf(core);
    const { rows, icons } = await checkRows(page, `Sněžka z Pece, ${at(size)}`);
    assert.deepEqual(icons, {
      type: 'shapes', stav: 'circle-dot', náročnost: 'circle-dot', kraj: 'map-pin', vybavení: 'backpack',
      délka: 'hash', // its `icon:` is unknown, so its kind's (RA36)
      termín: 'calendar', odkaz: 'link', průvodce: 'link-2', poznámka: 'align-left', aliases: 'at-sign', source: 'book-open', // no tags, created, modified rows since NH-2 (FR-TYP-08 AC-18)
    }, `${at(size)}: the icon of every row: its known icon:, else its kind's`);
    assert.equal(rows[0].key, 'type', 'Type is the first row');
    assert.equal(rows[0].valueIcon, 'map', 'the Type row\'s value chip keeps the type\'s own map icon');
    await assertZeroWrites(core, before, 'showing the Properties tab');
    await page.close();
  }
  // RA36's other kinds and the Review row, which is there only for a value the Note tab's button can't show (D-3326)
  for (const [fixture, path, want] of [
    ['types', T.tRozpocet, { stav: 'circle-dot', období: 'calendar', rozpočet: 'hash', aktivní: 'square-check', oblasti: 'list-checks', web: 'link', poznámka: 'align-left' }],
    ['types', T.porada, { datum: 'calendar', začátek: 'calendar', účastníci: 'link-2', projekt: 'link-2', místo: 'type' }],
    ['types', 'Osoby/Jana Nováková.md', { 'e-mail': 'mail' }],
    ['inbox', T.q1, { review: 'circle-check' }],
  ] as [Fixture, string, Record<string, string>][]) {
    const page = await phonePage(browser);
    await startTabs(page, { fixture, route: `note/${path}`, edit: (f) => { if (path === T.q1) f[nfc(path)] = f[nfc(path)].replace(/^review: .*$/m, 'review: maybe'); } });
    await needTabs(page, path);
    const { icons } = await checkRows(page, path);
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, icons[nfc(k)] ?? null])), want, `${path}: each kind's icon (RA36)`);
    await page.close();
  }
  // the Mac's attribute panel is unchanged: no icon on a property without one
  const { page: mac, context } = await desktopPage(browser);
  await startDesktop(mac, { vault: FIXTURES.cards.vault({}), route: `note/${T.snezka}`, now: FIXTURES.cards.now, region: 'en-US' });
  const region = await must(mac.getByRole('region', { name: 'Properties' }), 'Mac: the attribute panel', 8000);
  await sleep(500);
  const macIcons = await region.evaluate((r) => Object.fromEntries(([...r.querySelectorAll('[data-row], [role="row"], li')] as HTMLElement[]).map((li) => {
    const label = li.querySelector('[data-row-label], label, dt, th, .prop-label') as HTMLElement | null;
    const svg = [...li.querySelectorAll('svg')].find((g) => label && (label.contains(g) || !!(g.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING)));
    return [(label?.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), svg ? 'an icon' : null];
  }).filter(([l]) => l)));
  assert.deepEqual([macIcons['Stav'], macIcons['Náročnost'], macIcons['Průvodce'], macIcons['Poznámka']], ['an icon', null, null, null], 'Mac: an icon on Stav, none on Náročnost, Průvodce and Poznámka');
  await context.close();
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-32

const writesOf = async (core: { calls(): Promise<{ cmd: string }[]> }) => (await core.calls()).filter((c) => c.cmd === 'note_write').length;
const dialogs = (page: Page) => page.getByRole('dialog');
const chosen = (page: Page, name: string) => page.locator('[role="dialog"][aria-modal="true"]').and(page.getByRole('dialog', { name: rx(name) })).first();
/** A choice of AC-32: the row, the control that opens it, the dialog's name (contract §1.4). */
type Choice = { what: string; row: string; opener: (row: Locator) => Locator; dialog: string };
const select = (row: string, name: string): Choice => ({ what: `the Select ${name}`, row, opener: (r) => r.getByRole('combobox', { name: rx(name) }), dialog: name });
const addTo = (row: string, name: string, dialog = name): Choice => ({ what: `Add ${name}`, row, opener: (r) => r.getByRole('button', { name: rx(`Add ${name}`) }), dialog });
const dateOf = (row: string, prefix: string, dialog: string): Choice => ({ what: `the date button ${prefix}`, row, opener: (r) => r.getByRole('button', { name: new RegExp(`^${nfc(prefix)}: `) }), dialog });

/** Opens a choice with a tap and checks that it is a sheet; returns the dialog. */
async function openSheet(page: Page, c: Choice, how: string): Promise<{ dlg: Locator; opener: Locator }> {
  const opener = c.opener(propRow(page, c.row)).first();
  await tap(page, opener, `${how}: ${c.what}`);
  await sleep(250);
  await must(dialogs(page), `${how}: ${c.what} opens a dialog`, 2000);
  const dlg = await must(chosen(page, c.dialog), `${how}: ${c.what} opens the modal dialog "${c.dialog}"`, 2000);
  // the sheet ends above the system's navigation bar (android-phone.md FR-UX-04 AC-3); it may slide in: read its place once it is still
  const v = page.viewportSize()!;
  const navTop = v.height - await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--inset-bottom')) || 0);
  const g = await eventually(() => rect(dlg), (r) => !!r && near(r.bottom, navTop, 1), 1500);
  assert.ok(g && near(g.left, 0, 1) && near(g.right, v.width, 1) && near(g.bottom, navTop, 1), `${how}: ${c.what}: the sheet's sides are the window's and its bottom the navigation bar's top, ${navTop} (${g && [g.left, g.right, g.bottom].map(r1).join(', ')})`);
  const bar = await appBar(page).first().evaluate((e) => e.getBoundingClientRect().bottom).catch(() => 0);
  assert.ok(g!.top >= bar - 0.5, `${how}: ${c.what}: the sheet stays below the app bar (${r1(g!.top)}, ${r1(bar)})`);
  const behind = await page.evaluate(() => ['header, [role="banner"]', 'main', 'nav[aria-label="Main"]'].filter((s) => { const e = document.querySelector(s); return !!e && !e.closest('[inert]'); }));
  assert.deepEqual(behind, [], `${how}: ${c.what}: the app behind it is inert`);
  assert.ok(await seen(page.locator('.phone-scrim').first(), 500), `${how}: ${c.what}: a scrim lies over the app`);
  return { dlg, opener };
}
const gone = async (page: Page) => (await eventually(() => dialogs(page).count(), (n) => n === 0, 2000)) === 0;

type Pick = { c: Choice; phone: (dlg: Locator, page: Page) => Promise<void>; mac: (region: Locator, page: Page) => Promise<void>; shows: RegExp; line: RegExp };
const EIGHTH = /(^|\D)8\D/;
const option = (label: string) => new RegExp(`^${nfc(label)}`);
const pickSelect = (c: Choice, name: string, label: string, line: RegExp): Pick => ({
  c, line, shows: option(label),
  phone: async (dlg, page) => tap(page, dlg.getByRole('option', { name: option(label) }), `${label} in the sheet`),
  mac: async (r, page) => { await (await must(r.getByRole('combobox', { name, exact: true }), `Mac: ${name}`)).click(); await (await must(page.getByRole('option', { name: option(label) }), `Mac: ${label}`)).click(); },
});
/** A relation's picker has a search field: the label's first word narrows its results on both platforms. */
async function narrow(d: Locator, label: string) {
  const q = d.getByRole('combobox', { name: 'Search' });
  if (await seen(q, 500)) { await q.fill(label.split(' ')[0]); await sleep(300); }
}
const pickAdd = (c: Choice, name: string, label: string, line: RegExp): Pick => ({
  c, line, shows: new RegExp(nfc(label)),
  phone: async (dlg, page) => { await narrow(dlg, label); await tap(page, dlg.getByRole('option', { name: option(label) }), `${label} in the sheet`); },
  mac: async (r, page) => { await (await must(r.getByRole('button', { name: `Add ${name}`, exact: true }), `Mac: Add ${name}`)).click(); await narrow(page.getByRole('dialog', { name: `Choose ${name}` }), label); await (await must(page.getByRole('option', { name: option(label) }), `Mac: ${label}`)).click(); },
});
const pickDay = (c: Choice, prefix: string, shows: RegExp, line: RegExp): Pick => {
  const day = (d: Locator) => d.getByRole('grid').getByRole('gridcell', { name: EIGHTH }).or(d.getByRole('grid').getByRole('button', { name: EIGHTH })).first();
  return {
    c, line, shows,
    phone: async (dlg, page) => tap(page, day(dlg), 'the 8th in the sheet'),
    mac: async (r, page) => { await (await must(r.getByRole('button', { name: new RegExp(`^${prefix}: `) }), `Mac: ${prefix}`)).click(); await (await must(day(page.getByRole('dialog', { name: 'Pick date' })), 'Mac: the 8th')).click(); },
  };
};

/** Makes the same choices on the phone and in the Mac's panel: after each one the sheet is closed, the row shows the value,
 *  it was exactly one `note_write`, and the file's bytes are the Mac's. */
async function samePicks(browser: Browser, fixture: Fixture, path: string, picks: Pick[], o: { viewport?: Size; edit?: (f: Record<string, string>) => void } = {}) {
  const fx = FIXTURES[fixture];
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture, route: `note/${path}`, edit: o.edit, viewport: o.viewport });
  await needTabs(page, path);
  await tapTab(page, 'properties');
  const { page: mac, context } = await desktopPage(browser);
  const dc = await startDesktop(mac, { vault: fx.vault({ edit: o.edit }), route: `note/${path}`, now: fx.now, region: fx.region });
  const region = await must(mac.getByRole('region', { name: 'Properties' }), `Mac, ${path}: the attribute panel`, 8000);
  for (const [i, p] of picks.entries()) {
    const { dlg } = await openSheet(page, p.c, path);
    assert.equal(await writesOf(core), i, `${path}: opening ${p.c.what} writes nothing`);
    await p.phone(dlg, page);
    assert.ok(await gone(page), `${path}: ${p.c.what}: the choice closes the sheet`);
    const value = async () => flat(await propRow(page, p.c.row).locator('[data-row-value]').first().innerText());
    assert.match(await eventually(value, (t) => p.shows.test(t), 2000), p.shows, `${path}: ${p.c.what}: the row shows the new value`);
    await eventually(() => writesOf(core), (n) => n > i, 3000);
    await sleep(1300);
    assert.equal(await writesOf(core), i + 1, `${path}: ${p.c.what}: exactly one note_write`);
    assert.ok(await selectedIs(page, 'properties', 500), `${path}: ${p.c.what}: the Properties tab stays`);
    const mine = (await core.files())[nfc(path)] ?? '';
    assert.match(mine, p.line, `${path}: ${p.c.what}: the file holds the value`);
    await p.mac(region, mac);
    const theirs = await eventually(async () => (await dc.files())[nfc(path)] ?? '', (t) => p.line.test(t), 3000);
    assert.equal(mine, theirs, `${path}: ${p.c.what}: the bytes the Mac's panel writes`);
  }
  await context.close();
  await page.close();
}

/** The options of the sheet's `listbox` `<Name> options`, in order. */
const optionsIn = (dlg: Locator, name: string) => dlg.getByRole('listbox', { name: rx(`${name} options`) }).getByRole('option').evaluateAll((os) => os.map((o) => {
  const token = (c: string) => { const d = document.createElement('i'); d.style.color = `var(--type-${c})`; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; };
  const dots = [o, ...o.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width >= 4 && r.width <= 24 && Math.abs(r.width - r.height) <= 1 && !(e.textContent ?? '').trim(); }).map((e) => getComputedStyle(e).backgroundColor);
  return {
    label: ((o as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), selected: o.getAttribute('aria-selected') === 'true', check: o.querySelectorAll('svg[data-icon="check"]').length,
    height: o.getBoundingClientRect().height, colour: ['gray', 'blue', 'green', 'yellow', 'orange', 'red', 'teal', 'purple'].find((c) => dots.includes(token(c))) ?? null,
  };
}));

async function cancelEveryWay(browser: Browser, fixture: Fixture, path: string, choices: Choice[]) {
  const page = await phonePage(browser);
  const core: TabsHandle | PhoneHandle = await startTabs(page, { fixture, route: `note/${path}` });
  await needTabs(page, path);
  const before = await fileStateOf(core);
  await tapTab(page, 'properties');
  for (const c of choices) for (const way of ['the scrim', 'Close', 'system Back'] as const) {
    const { dlg, opener } = await openSheet(page, c, `${path}, ${way}`);
    if (way === 'the scrim') { const r = await rect(dlg); await page.touchscreen.tap(page.viewportSize()!.width / 2, (36 + r!.top) / 2); }
    else if (way === 'Close') await tap(page, dlg.getByRole('button', { name: rx('Close') }), `${c.what}: the sheet's Close`);
    else assert.equal(await systemBack(page), 'handled', `${c.what}: system Back is handled`);
    assert.ok(await gone(page), `${path}: ${c.what}: ${way} closes the sheet`);
    assert.ok(await selectedIs(page, 'properties', 500), `${path}: ${c.what}: ${way} keeps the Properties tab`);
    assert.ok(await eventually(() => opener.evaluate((e) => e === document.activeElement), (x) => x, 1000), `${path}: ${c.what}: ${way} gives the focus back to the control that opened it`);
  }
  await sleep(1300);
  await assertZeroWrites(core, before, `${path}: closing the sheets without a choice`);
  await page.close();
}

test('fr_edt_07_ac32_choices_open_as_a_sheet', async ({ browser }) => {
  test.setTimeout(420_000);
  // a Select's sheet: the options in order, each with its colour dot, the current one marked, then Clear
  let page = await phonePage(browser);
  await startTabs(page, { fixture: 'types', route: `note/${T.tRozpocet}` });
  await needTabs(page, 'Rozpočet 2027');
  await tapTab(page, 'properties');
  const stav = await optionsIn((await openSheet(page, select('stav', 'Stav'), 'Rozpočet 2027')).dlg, 'Stav');
  assert.deepEqual(stav.map((o) => o.label), ['Plánovaný', 'Běží', 'Hotovo', 'Clear'], 'Stav: the options in order, then Clear');
  assert.deepEqual(stav.slice(0, 3).map((o) => o.colour), ['gray', 'blue', 'green'], 'Stav: each option has its colour dot');
  assert.deepEqual(stav.filter((o) => o.selected).map((o) => o.label), ['Běží'], 'Stav: the current option is aria-selected');
  assert.deepEqual(stav.filter((o) => o.check > 0).map((o) => o.label), ['Běží'], 'Stav: and it alone has the check');
  assert.deepEqual(stav.filter((o) => o.height < 47.5).map((o) => o.label), [], 'Stav: each option is at least 48 px high');
  await page.close();
  // a Task's Status has no Clear
  page = await phonePage(browser);
  await startTabs(page, { fixture: 'types', route: 'note/Tasks/Zavolat Janě.md' });
  await needTabs(page, 'Zavolat Janě');
  await tapTab(page, 'properties');
  const status = await optionsIn((await openSheet(page, select('status', 'Status'), 'Zavolat Janě')).dlg, 'Status');
  assert.deepEqual(status.map((o) => o.label), ['To do', 'In progress', 'Waiting', 'Done', 'Cancelled'], 'Status: the five options and no Clear');
  await page.close();

  // a choice closes the sheet, shows in the row, is one note_write with the Mac's bytes
  await samePicks(browser, 'types', T.tRozpocet, [
    pickSelect(select('stav', 'Stav'), 'Stav', 'Hotovo', /^stav: Hotovo$/m),
    pickAdd(addTo('oblasti', 'Oblasti'), 'Oblasti', 'Rodina', /^oblasti:\n {2}- Práce\n {2}- Rodina$/m),
    pickDay(dateOf('období', 'Období start', 'Období'), 'Období start', EIGHTH, /^období-start: 2027-01-08$/m),
    pickDay(dateOf('období', 'Období end', 'Období'), 'Období end', /(^|\D)8\D.*\D8\D/, /^období-end: 2027-12-08$/m),
  ]);
  await samePicks(browser, 'types', T.porada, [
    pickAdd(addTo('účastníci', 'Účastníci', 'Choose Účastníci'), 'Účastníci', 'Petr Dvořák', /^účastníci:\n {2}- "\[\[Jana Nováková\]\]"\n {2}- "\[\[Petr Dvořák\]\]"$/m),
    pickDay(dateOf('datum', 'Datum', 'Datum'), 'Datum', EIGHTH, /^datum: 2026-10-08$/m),
    pickDay(dateOf('začátek', 'Začátek date', 'Začátek'), 'Začátek date', EIGHTH, /^začátek: 2026-10-08T09:30:00\+02:00$/m),
  ], { edit: (f) => { const p = nfc(T.porada); assert.ok(f[p]?.includes('  - "[[Petr Dvořák]]"\n'), 'Porada\'s Účastníci lists Petr'); f[p] = f[p].replace('  - "[[Petr Dvořák]]"\n', ''); } });
  await samePicks(browser, 'cards', T.snezka, [
    pickSelect(select('náročnost', 'Náročnost'), 'Náročnost', 'Těžká', /^náročnost: Těžká$/m),
    pickDay(dateOf('termín', 'Termín', 'Termín'), 'Termín', EIGHTH, /^termín: 2026-02-08$/m),
  ], { viewport: SMALL });

  // the scrim, Close and system Back: nothing written, the tab kept, the focus back on the control
  await cancelEveryWay(browser, 'types', T.tRozpocet, [select('stav', 'Stav'), addTo('oblasti', 'Oblasti'), dateOf('období', 'Období start', 'Období')]);
  await cancelEveryWay(browser, 'types', T.porada, [addTo('účastníci', 'Účastníci', 'Choose Účastníci'), dateOf('datum', 'Datum', 'Datum'), dateOf('začátek', 'Začátek date', 'Začátek')]);

  // more options than fit: the sheet scrolls inside itself, below the app bar
  for (const size of SIZES) {
    page = await phonePage(browser);
    await startTabs(page, {
      fixture: 'types', route: `note/${T.tRozpocet}`, viewport: size,
      edit: (f) => {
        const yml = '.tegg/types/projekt.yml', last = '      - { label: Hotovo, color: green }\n';
        assert.ok(f[yml]?.includes(last), 'projekt.yml lists Hotovo');
        f[yml] = f[yml].replace(last, last + Array.from({ length: 30 }, (_, i) => `      - { label: Možnost ${i + 1}, color: gray }\n`).join(''));
      },
    });
    await needTabs(page, 'Rozpočet 2027');
    await tapTab(page, 'properties');
    const { dlg } = await openSheet(page, select('stav', 'Stav'), `34 options, ${at(size)}`);
    const was = await rect(dlg);
    const clear = await must(dlg.getByRole('option', { name: rx('Clear') }), 'the last option, Clear');
    const s = await clear.evaluate((e) => {
      const dialog = e.closest('[role="dialog"]')!;
      let box: Element | null = e.parentElement;
      while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
      const inside = !!box && dialog.contains(box);
      if (box) box.scrollTop = box.scrollHeight;
      return inside;
    });
    assert.ok(s, `${at(size)}: the options scroll inside the sheet`);
    await sleep(150);
    const c = await rect(clear), d = await rect(dlg);
    assert.ok(c && d && c.top >= d.top && c.bottom <= d.bottom + 0.5, `${at(size)}: the last option can be scrolled into the sheet`);
    assert.deepEqual([r1(d!.top), r1(d!.bottom)], [r1(was!.top), r1(was!.bottom)], `${at(size)}: the sheet itself doesn't move`);
    await page.close();
  }

  // text, long text, number, URL and e-mail are still edited in their row, with no dialog
  for (const [path, names] of [[T.tRozpocet, ['Rozpočet', 'Web', 'Poznámka']], [T.porada, ['Místo']], ['Osoby/Jana Nováková.md', ['E-mail']]] as [string, string[]][]) {
    page = await phonePage(browser);
    await startTabs(page, { fixture: 'types', route: `note/${path}` });
    await needTabs(page, path);
    await tapTab(page, 'properties');
    for (const name of names) {
      const field = await propField(page, name);
      if (name === 'Web') { // beside its link, which opens the URL (FR-EDT-07 AC-35, AC-36)
        const r = await rect(field);
        await page.touchscreen.tap(r!.right - 6, (r!.top + r!.bottom) / 2);
      } else await tap(page, field, `the field ${name}`);
      await sleep(250);
      assert.ok(await field.evaluate((e) => e === document.activeElement && !!e.closest('li[data-row]')), `${name}: edited in its row, with the focus`);
      assert.equal(await dialogs(page).count(), 0, `${name}: no dialog`);
    }
    await page.close();
  }
});
