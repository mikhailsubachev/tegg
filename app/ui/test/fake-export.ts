// Fake core, slice EX-1 (docs/contracts/v1-export.md §5, §7): the six export commands. Test code, not product code.
// Nothing is written: every call is recorded by fake-core.ts (`calls()`), and none counts as a vault write. With
// `FakeOptions.export.page` the page is the print page (`/export.html`), the window `export`, which may call only its two
// commands (NFR-SEC-03); every other command rejects with `Forbidden`, as the ACL does. The two are not answered in `main`.
import type { ExportDoc } from '../../../packages/doc/test/export-data';

export type { ExportDoc };
export type FakeExportPage = { doc: ExportDoc; properties: boolean; page: 'a4' | 'letter' };
export type FakeExportOptions = {
  /** What the save dialog answers, in turn: a file name, `null` (cancelled) or `InVault`; then the suggested name. */
  pick?: (string | null | 'InVault')[];
  /** `export_write` and `export_pdf` fail with this kind. */
  fail?: 'Io' | 'Timeout';
  /** `export_write` and `export_pdf` answer after this time. */
  holdMs?: number;
  /** What `export_page_get` answers; its presence makes the page the `export` window. */
  page?: FakeExportPage;
};

/** In-page part, run after fake-core.ts's: serialized by Playwright, so it uses no outer name. */
export function fakeExportMain(init: { opts: FakeExportOptions }) {
  const w = window as any;
  const f = w.__teggFake;
  if (!f || !f.handlers) return;
  const o = init.opts;
  const err = (kind: string, message = `fake export: ${kind}`) => ({ kind, message });
  const own = ['export_page_get', 'export_page_ready'];
  for (const c of ['export_pick', 'export_write', 'export_pdf', 'export_reveal', ...own]) f.reads.add(c);
  const h = f.handlers as Record<string, (a: any) => unknown>;
  if (o.page) {
    for (const c of Object.keys(h)) h[c] = () => { throw err('Forbidden', `fake ACL: ${c} is not allowed from the export window`); };
    h.export_page_get = () => JSON.parse(JSON.stringify(o.page));
    h.export_page_ready = () => null;
    w.__teggMocks.mockWindows('export');
    return;
  }
  const picks = [...(o.pick ?? [])];
  /** Chosen places: `used` once a write or a PDF was asked for ("good for one write and any number of reveals"). */
  const places = new Map<number, { used: boolean }>();
  h.export_pick = (a) => {
    if (!['md', 'zip', 'txt', 'pdf'].includes(a?.format)) throw err('Io', `fake export: unknown format ${a?.format}`);
    const answer = picks.length ? picks.shift()! : String(a.name);
    if (answer === null) return null;
    if (answer === 'InVault') throw err('InVault');
    const id = places.size + 1;
    places.set(id, { used: false });
    return { id, name: answer };
  };
  const write = async (a: any) => {
    const place = places.get(a?.id);
    if (!place || place.used) throw err('NotFound', `fake export: a used or unknown place ${a?.id}`);
    place.used = true;
    if (o.holdMs) await new Promise((r) => setTimeout(r, o.holdMs));
    if (o.fail) throw err(o.fail);
    return null;
  };
  h.export_write = write;
  h.export_pdf = write;
  h.export_reveal = (a) => {
    if (!places.has(a?.id)) throw err('NotFound', `fake export: no place ${a?.id}`);
    return null;
  };
  for (const c of own) h[c] = () => { throw err('Forbidden', `fake ACL: ${c} is an export-window command`); };
}
