// Helpers for the tests of a PDF's pages on its object page (FR-ATT-02 AC-1…AC-6, D-3606): PDF bytes built in code (no
// binary fixtures), the locators of docs/contracts/ms6-trash-media.md §13 (`The pages of a PDF`), what a page's canvas
// really holds (`getImageData`), and the checks AC-1…AC-3 that the desktop and the phone share. Synthetic data only
// (D-62). Written from the ACs and the contract only (D-61). A missing element is an AssertionError (TS-I1).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { eventually, must } from './helpers';

const nfc = (s: string) => s.normalize('NFC');
export const PDF_OBJ = 'PDFs/Rozpočet.md';
export const PDF_FILE = '_attachments/Rozpočet.pdf';
export const NOTE_TEXT = 'Poznámka k rozpočtu: žluťoučký kůň.';
export const FAILED = "Tegg can't show this PDF.";
export const LOCKED = "This PDF needs a password, so Tegg can't show it.";
/** `media.missing`'s start (R77). */
export const MISSING = "Can't find";

// ------------------------------------------------------------------------------------------------ PDF bytes

function rc4(key: Buffer, data: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  let i = 0, j = 0;
  return Buffer.from(data.map((b) => { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; return b ^ s[(s[i] + s[j]) & 255]; }));
}
const md5 = (...parts: Buffer[]) => createHash('md5').update(Buffer.concat(parts)).digest();
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
const padded = (password: string) => Buffer.concat([Buffer.from(password, 'latin1'), PAD]).subarray(0, 32);

export type PdfOptions = {
  /** The user password: the file is encrypted with the standard handler, V 1, R 2 (RC4, 40 bits). */
  password?: string;
  /** JavaScript run by the catalog's /OpenAction. */
  script?: string;
};
/** A PDF of `count` A4 pages (595 × 842) with the text `Strana <n>` near the top left, like the fixture's. */
export function buildPdf(count: number, o: PdfOptions = {}): Buffer {
  const id = md5(Buffer.from('tegg synthetic pdf'));
  let key: Buffer | null = null;
  let encrypt = '';
  if (o.password) {
    const perms = Buffer.alloc(4);
    perms.writeInt32LE(-4);
    const owner = rc4(md5(padded(o.password)).subarray(0, 5), padded(o.password));
    key = md5(padded(o.password), owner, perms, id).subarray(0, 5);
    encrypt = `<< /Filter /Standard /V 1 /R 2 /O <${owner.toString('hex')}> /U <${rc4(key, PAD).toString('hex')}> /P -4 >>`;
  }
  const pageObj = (n: number) => 2 + 2 * n; // page n (from 1) is object 4, 6, …; its content the next one
  const objects: Buffer[] = [];
  const obj = (body: string | Buffer) => { objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1')); };
  const action = o.script ? ` /OpenAction << /Type /Action /S /JavaScript /JS (${o.script.replace(/[\\()]/g, '\\$&')}) >>` : '';
  obj(`<< /Type /Catalog /Pages 2 0 R${action} >>`);
  obj(`<< /Type /Pages /Kids [${Array.from({ length: count }, (_, i) => `${pageObj(i + 1)} 0 R`).join(' ')}] /Count ${count} >>`);
  obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (let n = 1; n <= count; n++) {
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageObj(n) + 1} 0 R >>`);
    let text: Buffer = Buffer.from(`BT /F1 24 Tf 72 760 Td (Strana ${n}) Tj ET`, 'latin1');
    if (key) {
      const num = pageObj(n) + 1;
      text = rc4(md5(key, Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0])).subarray(0, 10), text);
    }
    obj(Buffer.concat([Buffer.from(`<< /Length ${text.length} >>\nstream\n`, 'latin1'), text, Buffer.from('\nendstream', 'latin1')]));
  }
  if (encrypt) obj(encrypt);
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%âãÏÓ\n', 'latin1')]; // the comment marks a binary file, as in real PDFs
  let at = parts[0].length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    const whole = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
    offsets.push(at);
    at += whole.length;
    parts.push(whole);
  });
  const hex = id.toString('hex');
  const trailer = `<< /Size ${objects.length + 1} /Root 1 0 R /ID [<${hex}> <${hex}>]${encrypt ? ` /Encrypt ${objects.length} 0 R` : ''} >>`;
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n${trailer}\nstartxref\n${at}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}
/** Starts like a PDF (the fake core serves it as one), holds none. */
export const damagedPdf = () => Buffer.from(`%PDF-1.4\n${'poškozený soubor '.repeat(40)}\n`, 'utf8');

/** A `tmVault` / `loadVault` edit: the note's own text on `PDFs/Rozpočet.md`, and other bytes for its file. */
export const withPdf = (bytes: Buffer | null = null, pages = 2) => (files: Record<string, string>, bin: Record<string, string>) => {
  const obj = nfc(PDF_OBJ);
  if (bytes) {
    bin[nfc(PDF_FILE)] = bytes.toString('base64');
    files[obj] = files[obj].replace(/^size: .*$/m, `size: ${bytes.length}`).replace(/^pages: .*$/m, `pages: ${pages}`);
  }
  files[obj] += `\n${NOTE_TEXT}\n`;
};

// ------------------------------------------------------------------------------------------------ lookups (§13)

const MAIN = (page: Page) => page.getByRole('main');
export const regionOf = (page: Page) => MAIN(page).getByRole('region', { name: 'Pages of Rozpočet', exact: true });
export const scrollerOf = (page: Page) => regionOf(page).locator('.pdf-scroll');
export const pageImg = (page: Page, n: number, count: number) => regionOf(page).getByRole('img', { name: `Page ${n} of ${count}`, exact: true });
export const zoomBtn = (page: Page, dir: 'in' | 'out') => regionOf(page).getByRole('button', { name: `Zoom ${dir}`, exact: true });
export const needRegion = (page: Page) => must(regionOf(page), 'the region "Pages of Rozpočet" (FR-ATT-02)', 5000);
export const cardOf = (page: Page) => MAIN(page).locator('a, button, [role="link"], [role="button"]').filter({ hasText: 'Rozpočet' }).filter({ hasText: /\d+ pages?/ });
export const fileLine = (page: Page) => MAIN(page).getByText(/^Rozpočet\.pdf · application\/pdf · /);

type Box = { x: number; y: number; width: number; height: number };
export async function boxOf(loc: Locator, what: string): Promise<Box> {
  return (await must(loc, what)).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
}

/** What page `n`'s canvas holds: pixels per CSS px, dark pixels where `Strana <n>` stands, dark ones elsewhere, and
 *  the share of white. `null` while the page holds no drawing. */
export type Drawing = { width: number; cssWidth: number; textDark: number; otherDark: number; white: number };
export async function drawingOf(page: Page, n: number): Promise<Drawing | null> {
  return scrollerOf(page).evaluate((s, num) => {
    const c = s.querySelector<HTMLCanvasElement>(`.pdf-page[data-page="${num}"] canvas`);
    if (!c || !c.width || !c.height) return null;
    const host = c.parentElement!.getBoundingClientRect().width;
    if (c.width < host - 1) return null; // the drawing of a smaller size: its pixels needn't be read
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let textDark = 0, otherDark = 0, white = 0;
    for (let y = 0; y < c.height; y++) {
      const inRow = y > c.height * 0.065 && y < c.height * 0.11;
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
        if (a === 255 && r >= 250 && g >= 250 && b >= 250) white++;
        else if (a === 255 && r < 100 && g < 100 && b < 100) { if (inRow && x > c.width * 0.11 && x < c.width * 0.36) textDark++; else otherDark++; }
      }
    }
    return { width: c.width, cssWidth: c.getBoundingClientRect().width, textDark, otherDark, white: white / (c.width * c.height) };
  }, n).catch(() => null);
}
const isDrawn = (d: Drawing | null) => !!d && d.textDark >= 50 && d.otherDark === 0 && d.white >= 0.98;
export async function mustBeDrawn(page: Page, n: number, what: string): Promise<Drawing> {
  const d = await eventually(() => drawingOf(page, n), isDrawn, 10_000);
  assert.ok(isDrawn(d), `${what}: page ${n} is drawn, dark text on a white page (${JSON.stringify(d)})`);
  return d!;
}

/** Scrolls the region so that the point (`fx`, `fy`) of page `n` is in its middle. */
export async function centreOn(page: Page, n: number, fx: number, fy: number) {
  await scrollerOf(page).evaluate((s, a) => {
    const p = s.querySelector(`.pdf-page[data-page="${a.n}"]`)!.getBoundingClientRect();
    const b = s.getBoundingClientRect();
    s.scrollLeft += p.left + p.width * a.fx - (b.left + s.clientLeft + s.clientWidth / 2);
    s.scrollTop += p.top + p.height * a.fy - (b.top + s.clientTop + s.clientHeight / 2);
  }, { n, fx, fy });
}
/** The point of page `n` in the middle of the region, as fractions of the page. */
async function centreAt(page: Page, n: number): Promise<{ fx: number; fy: number }> {
  return scrollerOf(page).evaluate((s, num) => {
    const p = s.querySelector(`.pdf-page[data-page="${num}"]`)!.getBoundingClientRect();
    const b = s.getBoundingClientRect();
    return { fx: (b.left + s.clientLeft + s.clientWidth / 2 - p.left) / p.width, fy: (b.top + s.clientTop + s.clientHeight / 2 - p.top) / p.height };
  }, n);
}
/** The scrollers around the region, and the page, that can scroll sideways. */
const sideways = (page: Page) => regionOf(page).evaluate((r) => {
  const out: string[] = [];
  for (let e: Element | null = r; e; e = e.parentElement) {
    if (e.scrollWidth <= e.clientWidth + 1) continue;
    if (e === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(e).overflowX)) out.push(`${e.tagName.toLowerCase()}.${e.className}: ${e.scrollWidth} > ${e.clientWidth}`);
  }
  return out;
});

// ------------------------------------------------------------------------------------------------ AC-1…AC-3, shared

/** AC-1 with the fixture's two pages; `column`: the note's column, `text`: the note's own text. */
export async function checkPagesShow(page: Page, column: Locator, text: Locator, what: string) {
  const region = await needRegion(page);
  const imgs = region.getByRole('img');
  const names = await eventually(() => imgs.evaluateAll((es) => es.map((e) => e.getAttribute('aria-label'))), (l) => l.length === 2, 10_000);
  assert.deepEqual(names, ['Page 1 of 2', 'Page 2 of 2'], `${what}: both pages, in order`);
  await mustBeDrawn(page, 1, what);
  assert.equal(await eventually(() => region.getAttribute('data-pdf-state'), (x) => x === 'ready', 3000), 'ready', `${what}: data-pdf-state`);
  assert.equal(await region.getByRole('status').count(), 0, `${what}: no status once the pages show`);

  const r = await boxOf(region, 'the region');
  const inner = await scrollerOf(page).evaluate((s) => { const c = getComputedStyle(s); return s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); });
  assert.ok(inner >= r.width * 0.9, `${what}: the pages' area is as wide as the region (${inner} of ${r.width})`);
  for (const n of [1, 2]) {
    const p = await boxOf(pageImg(page, n, 2), `Page ${n} of 2`);
    assert.ok(Math.abs(p.width - inner) <= 2, `${what}: page ${n} is as wide as the region (${p.width}, ${inner})`);
    assert.ok(Math.abs(p.height / p.width / (842 / 595) - 1) <= 0.01, `${what}: page ${n} has the proportions 595 × 842 (${p.width} × ${p.height})`);
  }
  const col = await boxOf(column, "the note's column");
  assert.ok(r.x >= col.x - 1 && r.x + r.width <= col.x + col.width + 1, `${what}: the region is within the column (${JSON.stringify(r)}, ${JSON.stringify(col)})`);
  const high = await page.evaluate(() => window.innerHeight);
  assert.ok(r.height <= high * 0.8 + 1, `${what}: the region is at most 80 % of the window high (${r.height} of ${high})`);

  const card = await boxOf(cardOf(page), 'the PDF card');
  const line = await boxOf(fileLine(page), 'the file line');
  const note = await boxOf(text, "the note's text");
  assert.ok(r.y >= card.y + card.height - 1 && r.y >= line.y + line.height - 1, `${what}: the region is below the card and the file line`);
  assert.ok(note.y >= r.y + r.height - 1, `${what}: the note's text is below the region`);

  // The rest of the PDF scrolls inside the region: the note's text doesn't move.
  const s = await scrollerOf(page).evaluate((e) => { e.scrollTop = e.scrollHeight; return { top: e.scrollTop, high: e.scrollHeight, client: e.clientHeight }; });
  assert.ok(s.top > 0 && s.high > s.client, `${what}: the PDF scrolls inside the region (${JSON.stringify(s)})`);
  await mustBeDrawn(page, 2, what);
  assert.equal((await boxOf(text, "the note's text")).y, note.y, `${what}: the note's text stays where it was`);
}

/** Records the most pages that held a canvas at any time since the page loaded. Call before the start. */
export async function countDrawings(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__pdfMost = 0;
    new MutationObserver(() => {
      const held = [...document.querySelectorAll('.pdf-page')].filter((p) => p.querySelector('canvas')).length;
      w.__pdfMost = Math.max(w.__pdfMost, held);
    }).observe(document, { childList: true, subtree: true });
  });
}
/** AC-2 with a PDF of 60 pages (`countDrawings` before the start). */
export async function checkLongPdf(page: Page, what: string) {
  await needRegion(page);
  await must(pageImg(page, 1, 60), 'Page 1 of 60', 10_000);
  await mustBeDrawn(page, 1, `${what}, at the start`);
  const places = () => scrollerOf(page).evaluate((s) => ({
    high: s.scrollHeight,
    tops: [...s.querySelectorAll('.pdf-page')].map((p) => p.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop),
  }));
  const held = () => page.evaluate(() => [...document.querySelectorAll('.pdf-page')].filter((p) => p.querySelector('canvas')).map((p) => Number(p.getAttribute('data-page'))));
  const most = () => page.evaluate(() => (window as any).__pdfMost as number);
  const before = await places();
  assert.equal(before.tops.length, 60, `${what}: every page has its place`);
  const scrollOn = (to: number) => scrollerOf(page).evaluate(async (s, share) => {
    const from = s.scrollTop;
    const end = (s.scrollHeight - s.clientHeight) * share;
    for (let i = 1; i <= 40; i++) {
      s.scrollTop = from + ((end - from) * i) / 40;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
  }, to);
  for (const [where, share, n] of [['in the middle', 0.5, 30], ['at the end', 1, 60]] as const) {
    await scrollOn(share);
    if (share < 1) await centreOn(page, n, 0.5, 0.3);
    await mustBeDrawn(page, n, `${what}, ${where}`);
    const now = await eventually(held, (h) => !h.includes(1), 3000);
    assert.ok(!now.includes(1), `${what}, ${where}: page 1 is let go (${now})`);
    assert.ok((await most()) <= 12, `${what}, ${where}: at most 12 pages hold a drawing at any time (${await most()})`);
    const after = await places();
    assert.ok(Math.abs(after.high - before.high) <= 1 && after.tops.length === 60 && after.tops.every((x, i) => Math.abs(x - before.tops[i]) <= 1), `${what}, ${where}: every page keeps its place (${JSON.stringify([before, after])})`);
  }
  await scrollOn(0);
  await mustBeDrawn(page, 1, `${what}, back at the start`);
  assert.ok((await most()) <= 12, `${what}, back at the start: at most 12 pages hold a drawing (${await most()})`);
}

/** AC-3 with the fixture's two pages; `press` uses a zoom button. */
export async function checkZoom(page: Page, press: (dir: 'in' | 'out') => Promise<void>, what: string) {
  await needRegion(page);
  await must(pageImg(page, 2, 2), 'Page 2 of 2', 10_000);
  const first = await mustBeDrawn(page, 1, `${what}, 100 %`);
  await must(zoomBtn(page, 'in'), 'button "Zoom in"');
  await must(zoomBtn(page, 'out'), 'button "Zoom out"');
  const base = (await boxOf(pageImg(page, 2, 2), 'Page 2 of 2')).width;
  const ends = async () => [await zoomBtn(page, 'out').isDisabled(), await zoomBtn(page, 'in').isDisabled()];
  assert.deepEqual(await ends(), [true, false], `${what}, 100 %: only Zoom out is disabled`);

  const step = async (dir: 'in' | 'out', want: number, fx: number, fy = 0.4) => {
    const at = `${what}, zoom ${dir} to ${want * 100} %`;
    await centreOn(page, 2, fx, fy);
    const was = await centreAt(page, 2);
    await press(dir);
    const width = () => pageImg(page, 2, 2).evaluate((e) => e.getBoundingClientRect().width);
    const w = await eventually(width, (x) => Math.abs(x / base - want) <= 0.01, 3000);
    assert.ok(Math.abs(w / base - want) <= 0.01, `${at}: the page is ${w} wide, ${want} × ${base}`);
    assert.deepEqual(await ends(), [want === 1, want === 4], `${at}: the disabled buttons`);
    // At 100 % the page is exactly as wide as the region: its middle is the only place sideways.
    const keep = { fx: want === 1 ? 0.5 : was.fx, fy: was.fy };
    const near = (c: { fx: number; fy: number }) => Math.abs(c.fx - keep.fx) <= 0.02 && Math.abs(c.fy - keep.fy) <= 0.02;
    const c = await eventually(() => centreAt(page, 2), near, 2000);
    assert.ok(near(c), `${at}: the middle of the region stays (${JSON.stringify(keep)} → ${JSON.stringify(c)})`);
    const s = await scrollerOf(page).evaluate((e) => ({ content: e.scrollWidth, client: e.clientWidth }));
    assert.equal(s.content > s.client + 1, want > 1, `${at}: a wider page scrolls sideways in the region (${JSON.stringify(s)})`);
    assert.deepEqual(await sideways(page), [], `${at}: nothing around the region scrolls sideways`);
    const sharp = (d: Drawing | null) => isDrawn(d) && Math.abs(d!.cssWidth / w - 1) <= 0.01 && d!.width >= w - 1;
    // At 200 % the drawing of 150 % is sharp enough too: the new one is waited for, and only it passes.
    const finer = (d: Awaited<ReturnType<typeof drawingOf>>) => want !== 2 || (!!d && d.width >= first.width * 1.6);
    const d = await eventually(() => drawingOf(page, 2), (x) => sharp(x) && finer(x), 10_000);
    assert.ok(sharp(d), `${at}: drawn again, at least one pixel per CSS px (${JSON.stringify(d)}, ${w} wide)`);
    if (want === 2) assert.ok(finer(d), `${at}: a finer drawing than at 100 % (${d?.width}, ${first.width})`);
  };
  await step('in', 1.5, 0.5);
  await step('in', 2, 0.4);
  await step('in', 3, 0.3);
  await step('in', 4, 0.6);
  await step('out', 3, 0.7);
  await step('out', 2, 0.4);
  await step('out', 1.5, 0.6);
  // Near the end of the PDF a page lower than the region can't have every point in the middle: a higher point.
  await step('out', 1, 0.5, 0.15);
}
