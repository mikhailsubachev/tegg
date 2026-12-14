// Slice SM-2 (docs/contracts/standard-markdown-writing.md §4; FR-FMT-14 AC-17, AC-19, AC-24): the main window's lookups for
// text being added to a note.
import { ipc } from '../ipc/client';
import { standardizeWith } from '../capture/standardTarget';
export { rememberLink, standardLookup } from '../capture/standardTarget';

/** Text being added to the note `source`; its `[[…]]` links are resolved from `from`, the note they were written in. */
export const standardBody = (source: string, text: string, from = source, self = true): Promise<string> =>
  standardizeWith(source, text, (targets) => ipc.linkResolve(from, targets), self);
