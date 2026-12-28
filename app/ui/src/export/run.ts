// Slice EX-1 (docs/contracts/v1-export.md §6.1; FR-EXP-01, FR-EXP-02): one export from the saved note to the file, and its
// message. The dialog is only the choices: once a place is chosen it is gone, and the note can be edited meanwhile.
import { exportBlocks, exportMarkdown, exportText, type ExportDoc, type ExportOut } from '@tegg/doc';
import { useSyncExternalStore } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { queryEnv } from '../queries/env';
import { linkTargets } from '../read/ReadView';
import { buildExport, exportFileName } from './model';

export type ExportFormat = 'md' | 'txt' | 'pdf';
export type PageSize = 'a4' | 'letter';
export type ExportChoice = { format: ExportFormat; properties: boolean; page?: PageSize };
/** What goes to the shell: `format` is `zip` when files go with a Markdown note. The PDF's page writes itself from `doc`. */
export type Prepared = { name: string; missing: string[] } & (
  | { format: 'md' | 'zip' | 'txt'; note: string; text: string; files: ExportOut['files'] }
  | { format: 'pdf'; doc: ExportDoc; properties: boolean; page: PageSize; files: ExportOut['files'] });

export type ExportMessage = { kind: 'running' } | { kind: 'failed' } | { kind: 'done'; id: number; name: string; missing: number }
  // Slice EX-P (android-export §4): after `Share…` with files missing, and `Open` without an app for the file.
  | { kind: 'missing'; missing: number } | { kind: 'noViewer' } | { kind: 'openFailed' }
  // A failed save that couldn't put the replaced file back: `id` is its kept copy.
  | { kind: 'kept'; id: number };

/** Opens the dialog for the note that is shown; set by the app window. */
export const exportRequest: { current: (() => void) | null } = { current: null };

let message: ExportMessage | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** `ms`: how long it stays; without it, until it is dismissed or the next export. */
export function showExportMessage(m: ExportMessage | null, ms?: number): void {
  if (timer) clearTimeout(timer);
  timer = ms ? setTimeout(() => showExportMessage(null), ms) : null;
  message = m;
  subs.forEach((f) => f());
}
export const useExportMessage = () => useSyncExternalStore(subscribe, () => message);
export const exportRunning = () => message?.kind === 'running';
export const useExportRunning = () => useSyncExternalStore(subscribe, exportRunning);

const CALLOUTS = ['note', 'abstract', 'info', 'todo', 'tip', 'success', 'question', 'warning', 'failure', 'danger', 'bug', 'example', 'quote'];

/** The note as it is on disk now. */
export async function loadExport(path: string): Promise<ExportDoc> {
  const { text } = await ipc.noteRead(path);
  const targets = linkTargets(text);
  const [links, types] = await Promise.all([targets.length ? ipc.linkResolve(path, targets) : [], ipc.vaultTypes()]);
  return buildExport({ path, text, links }, types, queryEnv(), {
    embedNotes: (paths) => ipc.embedLoad(paths, true),
    queryRun: ipc.queryRun,
  });
}

/** The note written in the chosen format. */
export function prepareExport(doc: ExportDoc, choice: ExportChoice): Prepared {
  const { path } = doc;
  const note = exportFileName(path, 'md');
  if (choice.format === 'pdf') return { doc, properties: choice.properties, page: choice.page ?? 'a4', files: [], missing: exportBlocks(doc).missing, name: exportFileName(path, 'pdf'), format: 'pdf' };
  if (choice.format === 'txt') {
    const callout = Object.fromEntries(CALLOUTS.map((k) => [k, t(`callout.${k}`)]));
    const out = exportText(doc, { properties: choice.properties, strings: { image: t('export.imageText'), pdf: t('export.pdfText'), callout } });
    return { ...out, note, name: exportFileName(path, 'txt'), format: 'txt' };
  }
  const out = exportMarkdown(doc, { properties: choice.properties });
  const format = out.files.length ? 'zip' : 'md';
  return { ...out, note, name: exportFileName(path, format), format };
}

export const kindOf = (e: unknown): string => (e as { kind?: string } | null)?.kind ?? 'Io';

export function exportFailed(e: unknown): void {
  void ipc.perfMark(`export-failed:${kindOf(e)}`);
  showExportMessage({ kind: 'failed' });
}

/** Writes to the chosen place and says how it went. */
export async function writeExport(place: { id: number; name: string }, p: Prepared): Promise<void> {
  showExportMessage({ kind: 'running' });
  void ipc.perfMark('export-running');
  try {
    if (p.format === 'pdf') await ipc.exportPdf(place.id, p.doc, p.properties, p.page);
    else await ipc.exportWrite(place.id, p.note, p.text, p.files);
  } catch (e) {
    exportFailed(e);
    return;
  }
  void ipc.perfMark(`export-done:${p.format}`);
  const missing = p.missing.length;
  showExportMessage({ kind: 'done', id: place.id, name: place.name, missing }, missing ? undefined : 20_000);
}
