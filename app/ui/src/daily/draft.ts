// Slice SM-2 (docs/contracts/standard-markdown-writing.md §2, §3; FR-FMT-14 AC-17, AC-22, AC-24): the core's draft of a
// Daily Note as it is written: the header in the standard layout, the template's links leading on from the note.
import { moveText, standardHeader } from '@tegg/doc';
import { standardBody } from '../edit/standard';
import type { DailyDraftDto } from '../ipc/types';
import { ulid } from '../newNote';

const TEMPLATE = '_templates/Daily Note/Daily Note.md';

/** The draft's placeholders are filled when it opens (ms4-daily §4, D-324); the first write restamps (stamp.ts). */
export async function draftText(d: DailyDraftDto, stamp: string): Promise<string> {
  const text = d.text.replace('{{id}}', ulid(Date.now())).split('{{now}}').join(stamp);
  return standardBody(d.path, standardHeader(moveText(text, TEMPLATE, d.path)));
}
