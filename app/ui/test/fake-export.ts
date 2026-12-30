// Fake core, slice EX-1 (docs/contracts/v1-export.md §5, §7): the six export commands. Test code, not product code.
// Nothing is written: every call is recorded by fake-core.ts (`calls()`), and none counts as a vault write. With
// `FakeOptions.export.page` the page is the print page (`/export.html`), the window `export`, which may call only its two
// commands (NFR-SEC-03); every other command rejects with `Forbidden`, as the ACL does. The two are not answered in `main`.
//
// Slice EX-P (docs/contracts/android-export.md §1, §5): the phone's five commands. The platform is `__TEGG_PLATFORM__`, read
// at each call, since a test sets it after this script: the phone's commands answer only when it is `android`, the Mac's
// only when it isn't.
import type { ExportDoc } from '../../../packages/doc/test/export-data';

export type { ExportDoc };
export type FakeExportPage = { doc: ExportDoc; properties: boolean; page: 'a4' | 'letter' };
export type FakeExportOptions = {
  /** What the save dialog answers, in turn: a file name, `null` (cancelled) or `InVault`; then the suggested name. On the
   *  phone: what `phone_export_save` answers in turn (the name the file got); then the made name. */
  pick?: (string | null | 'InVault')[];
  /** `export_write` and `export_pdf`, on the phone `phone_export_make` and `phone_export_pdf`, fail with this kind. */
  fail?: 'Io' | 'Timeout';
  /** The same commands answer after this time. */
  holdMs?: number;
  /** The phone: `phone_export_save` fails with `Io` once a place is chosen. */
  failCopy?: boolean;
  /** The phone: `phone_export_save` can't put the replaced file back either, and answers `{ kept }`. */
  keepOld?: boolean;
  /** The phone: `phone_export_save` answers after this time. */
  holdSaveMs?: number;
  /** The phone: `phone_export_open` fails with `NoHandler`; `Io`: with that. */
  noViewer?: boolean | 'Io';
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
  const phone = ['phone_export_make', 'phone_export_pdf', 'phone_export_share', 'phone_export_save', 'phone_export_open'];
  for (const c of ['export_pick', 'export_write', 'export_pdf', 'export_reveal', ...own, ...phone]) f.reads.add(c);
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

  // The phone (android-export §1). A made file is `{ name, saved }`; `saved`: it has the place of the last save.
  const made = new Map<number, { name: string; saved: boolean }>();
  const file = (a: any) => {
    const m = made.get(a?.id);
    if (!m) throw err('NotFound', `fake export: no made file ${a?.id}`);
    return m;
  };
  const make = async (a: any) => {
    const name = String(a?.name ?? '');
    if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) throw err('NotFound', `fake export: not a file name: ${name}`);
    if (o.holdMs) await new Promise((r) => setTimeout(r, o.holdMs));
    if (o.fail) throw err(o.fail);
    const id = made.size + 1;
    made.set(id, { name, saved: false });
    return { id };
  };
  h.phone_export_make = (a) => {
    if (!['md', 'zip', 'txt'].includes(a?.format)) throw err('Io', `fake export: unknown format ${a?.format}`);
    return make(a);
  };
  h.phone_export_pdf = (a) => {
    if (!['a4', 'letter'].includes(a?.page)) throw err('Io', `fake export: unknown page ${a?.page}`);
    return make(a);
  };
  h.phone_export_share = (a) => { file(a); return null; };
  h.phone_export_save = async (a) => {
    const m = file(a);
    if (o.holdSaveMs) await new Promise((r) => setTimeout(r, o.holdSaveMs));
    const answer = picks.length ? picks.shift()! : m.name;
    if (answer === null) return null;
    if (answer === 'InVault') throw err('InVault');
    if (o.failCopy) throw err('Io');
    if (o.keepOld) {
      made.set(made.size + 1, { name: answer, saved: false });
      return { kept: made.size };
    }
    m.saved = true;
    return { name: answer };
  };
  h.phone_export_open = (a) => {
    if (!file(a).saved) throw err('NotFound', `fake export: ${a?.id} was never saved`);
    if (o.noViewer) throw err(o.noViewer === true ? 'NoHandler' : o.noViewer);
    return null;
  };
  const only = (cmds: string[], android: boolean) => {
    for (const c of cmds) {
      const answer = h[c];
      h[c] = (a) => {
        if ((w.__TEGG_PLATFORM__ === 'android') !== android) throw err('Forbidden', `fake ACL: ${c} is not a command of this platform`);
        return answer(a);
      };
    }
  };
  only(phone, true);
  only(['export_pick', 'export_write', 'export_pdf', 'export_reveal'], false);
}
