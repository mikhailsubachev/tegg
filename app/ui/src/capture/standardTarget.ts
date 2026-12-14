// Slice SM-2 (docs/contracts/standard-markdown-writing.md §4; FR-FMT-14 AC-17, AC-19): what the document package asks for the
// target of a link being added, answered from resolved links. No IPC here: the capture window uses it too (ms5-capture §2.2).
import { linkTarget, standardLink, standardize, type StandardTarget, type TargetLookup } from '@tegg/doc';

/** A resolved link, as `link_resolve` and the editor's link records give it. */
export type Resolved = { kind: string; path?: string | null; title?: string | null; dayPath?: string | null };
const nfc = (s: string) => s.normalize('NFC');
const stem = (p: string) => p.split('/').pop()!.replace(/\.[^.]*$/, '');

/** Undefined while unknown; null: the link keeps `[[…]]` (no such note, or only in the trash). */
export function standardTargetOf(target: string, r: Resolved | undefined): StandardTarget | null | undefined {
  if (!r) return undefined;
  if (r.kind === 'date-missing') {
    // `''` (D-3225): the day's file name isn't its date, so only `[[2026-10-14]]` names a day without a note.
    const path = r.dayPath ?? `Daily/${nfc(target)}.md`;
    return path ? { path, title: nfc(target), kind: 'day' } : null;
  }
  if (!r.path || r.kind === 'trashed' || r.kind === 'unresolved') return null;
  if (r.kind === 'media') return { path: r.path, title: r.title ?? stem(r.path), kind: 'file' };
  return linkTarget(r.path, r.title ?? stem(r.path));
}

export const standardLookup = (get: (target: string) => Resolved | undefined): TargetLookup => (target) => standardTargetOf(target, get(nfc(target)));

/** Records a link the app is about to insert under its old and its standard target, so its chip is drawn at once. */
export function rememberLink<T extends Resolved>(links: Map<string, T>, source: string, target: string, info: T): void {
  links.set(nfc(target), info);
  const t = standardTargetOf(target, info);
  const url = t ? /\]\((.*)\)$/.exec(standardLink(source, t))?.[1] : undefined;
  if (url) links.set(nfc(decodeURIComponent(url)), info);
}

/** Text being added to the note `source`: its `[[…]]` links that `resolve` finds a target for take the standard form.
 *  `self: false`: the note has no file name yet, so `[[#Plan]]` stays. */
export async function standardizeWith(source: string, text: string, resolve: (targets: string[]) => Promise<readonly (Resolved & { target: string })[]>, self = true): Promise<string> {
  const asked = new Set<string>();
  standardize(source, text, (target) => { asked.add(target); return null; }, { header: false });
  const found = !asked.size ? new Map<string, Resolved>() : new Map((await resolve([...asked]).catch(() => [])).map((r) => [nfc(r.target), r] as const));
  return standardize(source, text, standardLookup((t) => found.get(t)), { header: false, self });
}
