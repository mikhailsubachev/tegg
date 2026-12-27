// Slice 5A-2: block → object conversion (docs/contracts/ms5-tasks.md §11.2, §11.4; D-490…D-498, D-524…D-527).
// Create first (one creation path, create-exclusive), then the source's editor replaces the blocks by the embed as one
// undo step and its save is flushed at once; undo saves the source, then deletes (or trashes) the new file; redo
// recreates it before the embed comes back (D-498: a crash never leaves an embed of a missing file).
import { embedTarget, linkText, type ConversionRecord, type TeggEditor } from '@tegg/editor';
import { objectFromUnit, parse, type ConvertUnit, type Value } from '@tegg/doc';
import { optionalState } from '@tegg/schema';
import { standardBody } from '../edit/standard';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import type { TypeDefDto } from '../ipc/types';
import { localIso } from '../newNote';
import { prepareObject } from '../types/create';
import { pushAlert } from './alerts';
import { setConvertPrefs } from './prefs';

const nfc = (s: string) => s.normalize('NFC');
const stemOf = (path: string) => nfc(path).replace(/\.md$/i, '').split('/').pop()!;

export type ConvertHost = {
  ed: TeggEditor;
  /** The source note's vault path (a virtual Daily Note's planned path). */
  source: string;
  /** The source's date when it is a Daily Note (its link is the date, D-162). */
  daily: string | null;
  /** The title of a wikilink target as resolved from the source, or null. */
  linkTitle: (target: string) => string | null;
  /** Flushes the source's save now (not after the 1 s autosave, FR-CNV-03 AC-6). */
  flush: () => Promise<void>;
  /** Records the new object's link target before its embed is inserted (bug emptyconv). */
  resolved?: (target: string, path: string, type: string) => void;
};

/** FR-CNV-04 AC-1 (D-184, D-527): the `source` link text from the new file's folder. */
async function sourceLink(host: ConvertHost, folder: string): Promise<string> {
  if (host.daily) return host.daily;
  const from = `${folder ? `${folder}/` : ''}x.md`;
  const stem = stemOf(host.source);
  const r = await ipc.linkResolve(from, [stem]).catch(() => []);
  const stemResolves = !!r[0]?.path && nfc(r[0].path) === nfc(host.source);
  const fm = parse(host.ed.text()).frontmatter?.data;
  const title = typeof fm?.title === 'string' && fm.title.trim() ? nfc(fm.title.trim()) : stem;
  return linkText({ path: host.source, title, fromPath: from, stemResolves });
}

/** FR-CNV-03 AC-5, AC-11: the embed target of the file actually created, from the source (never the planned name). */
export async function embedTargetFor(source: string, path: string, title: string): Promise<string> {
  const r = await ipc.linkResolve(source, [stemOf(path)]).catch(() => []);
  const stemResolves = !!r[0]?.path && nfc(r[0].path) === nfc(path);
  return embedTarget({ path, title, fromPath: source, stemResolves });
}

/**
 * Removes a conversion's new file: discarded while it is still `created`, otherwise moved to the trash with an alert
 * (FR-CNV-06 AC-3: a changed file is never deleted). True when it was discarded or is already gone.
 */
async function dropNew(path: string, created: string, title: string): Promise<boolean> {
  let note;
  try {
    note = await ipc.noteRead(path);
  } catch {
    return true; // FR-CNV-06 AC-5: already gone
  }
  if (note.utf8 && note.text === created) {
    try {
      await ipc.noteDiscard(path, note.version);
      return true;
    } catch (e) {
      if ((e as { kind?: string })?.kind === 'NotFound') return true;
    }
  }
  try {
    const now = await ipc.noteRead(path);
    await ipc.noteTrash(path, now.version);
    pushAlert(t('convert.trashedOnUndo', { title }));
  } catch { /* gone meanwhile */ }
  return false;
}

/** Which command converts: `Turn into task` or `Turn into object` (D-3597, D-3598), whatever type is then chosen. */
export type ConvertCommand = 'task' | 'object';

/** The title, tags and body `unit` gives (R51): `Turn into object` keeps a paragraph whole in the body (D-3597). */
export function convertedText(text: string, unit: ConvertUnit, command: ConvertCommand, linkTitle: ConvertHost['linkTitle'], paths?: { source: string; note: string }) {
  return objectFromUnit(text, unit, linkTitle, paths, { keepParagraph: command === 'object' });
}

/** Converts `unit` (null: the caret's empty paragraph) into a new object of `type` titled `title`. */
export async function convert(host: ConvertHost, unit: ConvertUnit | null, title: string, type: TypeDefDto, command: ConvertCommand): Promise<boolean> {
  const text = host.ed.text();
  // D-689: the selection at Convert; if it has changed when the embed lands, the user moved on. A transaction that only
  // maps the selection (one not made by the user) also counts as moved: the embed is then not selected, nothing else.
  const startSel = host.ed.view.state.selection;
  let made: { path: string; text: string };
  let key: string;
  try {
    const prepared = await prepareObject(type.key);
    key = prepared.key;
    // Slice SM-2 (D-3209, FR-FMT-14 AC-24): the text is added to the new object: its links lead on from there.
    const note = `${prepared.folder ? `${prepared.folder}/` : ''}x.md`;
    const obj = unit ? convertedText(text, unit, command, host.linkTitle, { source: host.source, note }) : { title: '', tags: [], body: '', checked: null };
    const values: [string, Value][] = [];
    if (key === 'task' && obj.checked === true) {
      // D-495: a checked item becomes Done (the first Done-state status) with `completed` now.
      const def = await ipc.typeGet('task');
      const done = def?.attributes.find((a) => a.key === 'status')?.options?.find((o) => o.state === 'done')?.label;
      if (done) values.push(['status', done], ['completed', { datetime: localIso(new Date(Date.now())) }]);
    }
    if (obj.tags.length) values.push(['tags', obj.tags]);
    // D-3598: only `Turn into task` writes `source`, where the type has it; the origin's embed gives the backlink anyway.
    if (command === 'task' && optionalState(type, 'source') !== 'absent') values.push(['source', { link: await sourceLink(host, prepared.folder) }]);
    made = await prepared.createWithBody(title, values, await standardBody(note, obj.body, host.source, false));
  } catch {
    pushAlert(t('convert.failed', { title }));
    return false;
  }
  const target = await embedTargetFor(host.source, made.path, title);
  host.resolved?.(target, made.path, key);
  const record: ConversionRecord = { path: made.path, created: made.text, type: key, title };
  if (unit) {
    const moved = !host.ed.view.state.selection.eq(startSel);
    let placed = false;
    try { placed = host.ed.commands.convertUnit(unit, target, record, { keepSelection: moved }) !== false; } catch { /* as below: never an object without its place in the source */ }
    if (!placed) {
      // D-689: the blocks changed while the object was created: the new file goes, nothing in the source changed.
      if (await dropNew(made.path, made.text, title)) pushAlert(t('convert.failed', { title }));
      return false;
    }
  } else {
    const at = host.ed.view.state.selection.from;
    host.ed.commands.insertEmbed(at, at, target);
  }
  setConvertPrefs({ lastType: type.key });
  await host.flush();
  return true;
}

/** D-492: the editor's conversion hooks. */
export function conversionHooks(host: () => ConvertHost | null) {
  return {
    afterUndo(r: ConversionRecord) {
      void (async () => {
        const h = host();
        if (h) await h.flush(); // the source first: it never names a missing file
        await dropNew(r.path, r.created, r.title);
      })();
    },
    async beforeRedo(r: ConversionRecord): Promise<string | false> {
      const h = host();
      if (!h) return false;
      let path = r.path;
      try {
        await ipc.noteCreateExact(r.path, r.created);
      } catch {
        // FR-CNV-06 AC-2: the path is taken now: the next free stem, the same bytes and `id`.
        try {
          path = await ipc.noteCreate(r.type, r.title, r.created);
        } catch {
          pushAlert(t('convert.failed', { title: r.title }));
          return false;
        }
      }
      return embedTargetFor(h.source, path, r.title);
    },
  };
}
