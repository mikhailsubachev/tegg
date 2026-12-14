// Slice SM-2 (docs/contracts/standard-markdown-writing.md §4; FR-FMT-14 AC-17): the links added to an embedded note.
import { embedValue } from '@tegg/doc';
import { linkTarget as linkTargetOf } from '@tegg/editor';
import { ipc } from '../ipc/client';
import type { LinkTargetDto } from '../ipc/types';

type PMNode = { type: { name: string }; attrs: Record<string, unknown> };
const nfc = (s: string) => s.normalize('NFC');

/** An embedded note's editor: the links added to it are resolved once, so they take the standard form and their chips
 *  show their notes. Returns whether any was new. */
export async function resolveAdded(doc: { descendants(f: (n: PMNode) => boolean): void }, source: string, links: Map<string, LinkTargetDto>): Promise<boolean> {
  const targets = new Set<string>();
  const add = (target: string) => { const k = nfc(target); if (k && !links.has(k)) targets.add(k); };
  doc.descendants((n) => {
    if (n.type.name === 'wikiLink') add(linkTargetOf(String(n.attrs.value)).target);
    else if (n.type.name === 'rawBlock' && n.attrs.kind === 'embed') add(linkTargetOf(embedValue(String(n.attrs.source))).target);
    return true;
  });
  if (!targets.size) return false;
  const found = await ipc.linkResolve(source, [...targets]).catch(() => [] as LinkTargetDto[]);
  for (const r of found) links.set(nfc(r.target), r);
  return found.length > 0;
}
