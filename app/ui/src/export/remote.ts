// Slice EX-P (docs/contracts/android-export.md §4; FR-EXP-02 AC-16, D-3603): files that are only on Google Drive can't be
// in an export, so it says what it says of a missing file.
import type { ExportBody, ExportDoc, ExportTarget } from '@tegg/doc';

const nfc = (s: string) => s.normalize('NFC');

/** `doc` with every file of `remote` as missing, in the note, its embeds and the object's own file; `doc` isn't changed. */
export function withoutRemote(doc: ExportDoc, remote: readonly { path: string }[]): ExportDoc {
  if (!remote.length) return doc;
  const away = new Set(remote.map((r) => nfc(r.path)));
  const target = (to: ExportTarget): ExportTarget => (to.kind === 'file' && away.has(nfc(to.path)) ? { kind: 'missing' } : to);
  const body = <B extends ExportBody>(b: B): B => ({
    ...b,
    links: Object.fromEntries(Object.entries(b.links).map(([k, to]) => [k, target(to)])),
    embeds: b.embeds.map((e) => (e.body ? { ...e, body: body(e.body) } : e)),
  });
  const out = body(doc);
  return out.file ? { ...out, file: { ...out.file, target: target(out.file.target) } } : out;
}
