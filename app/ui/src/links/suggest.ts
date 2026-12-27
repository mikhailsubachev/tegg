import { ipc } from '../ipc/client';
import type { SwitcherItemDto } from '../ipc/types';

const nfc = (s: string) => s.normalize('NFC');

/** The rows of `Link suggestions` (`[[` and `@`, FR-EDT-06) for the note at `from`, which is never offered itself (D-3595).
 *  One row more than `limit` is asked for, so the list stays full without it; the create row isn't counted. */
export async function linkSuggestions(q: string, from: string, limit = 20): Promise<SwitcherItemDto[]> {
  const found = await ipc.switcher(q, limit + 1);
  const objects = found.filter((x) => x.kind !== 'create' && !(x.path && nfc(x.path) === nfc(from)));
  return [...objects.slice(0, limit), ...found.filter((x) => x.kind === 'create')];
}
