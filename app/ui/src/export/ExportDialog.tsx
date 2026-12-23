// Slice EX-1 (docs/contracts/v1-export.md §6.1; board `Export`, sections A–C): the dialog `Export note`.
import { isImage, isPdf } from '@tegg/doc';
import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { exportFailed, kindOf, loadExport, prepareExport, writeExport, type ExportFormat, type PageSize, type Prepared } from './run';
import { exportFileName } from './model';
import './export.css';

const FORMATS: { key: ExportFormat; label: string; hint: string }[] = [
  { key: 'md', label: 'export.md', hint: 'export.mdHint' },
  { key: 'txt', label: 'export.txt', hint: 'export.txtHint' },
  { key: 'pdf', label: 'export.pdf', hint: 'export.pdfHint' },
];
const PAGES: PageSize[] = ['a4', 'letter'];

/** `2 images and 1 PDF`: only the kinds there are. */
function filesText(files: { path: string }[]): string {
  const images = files.filter((f) => isImage(f.path)).length;
  const pdfs = files.filter((f) => isPdf(f.path)).length;
  return ([['export.images', images], ['export.pdfs', pdfs], ['export.files', files.length - images - pdfs]] as const)
    .filter(([, count]) => count > 0).map(([key, count]) => t(key, { count })).join(` ${t('export.and')} `);
}

export function ExportDialog({ path, save, onClose }: {
  path: string;
  /** Saves the note first; its path, or null when it isn't saved (the note's own message says why). */
  save: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<ExportFormat>('md');
  const [page, setPage] = useState<PageSize>('a4');
  /** The user's own choice; until then the box follows the format (FR-EXP-04 AC-3). */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const properties = chosen ?? format === 'md';
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Prepared | null>(null);
  const [saves, setSaves] = useState<Record<ExportFormat, string> | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();

  useEffect(() => {
    void ipc.perfMark('export-dialog');
    ref.current?.querySelector<HTMLElement>('input:checked')?.focus();
    let live = true;
    void loadExport(path).then((doc) => {
      if (!live) return;
      const md = prepareExport(doc, { format: 'md', properties: true });
      const txt = prepareExport(doc, { format: 'txt', properties: false });
      setSaves({
        md: md.files.length ? t('export.savesAsWith', { name: md.name, files: filesText(md.files) }) : t('export.savesAs', { name: md.name }),
        txt: t('export.savesAs', { name: txt.name }),
        pdf: t('export.savesAs', { name: exportFileName(path, 'pdf') }),
      });
    }, () => { /* the note can't be read now: the export says so */ });
    return () => { live = false; };
  }, [path]);
  // The focus stays in the dialog after the save dialog and when the message comes or goes.
  useEffect(() => {
    if (busy) return;
    const box = ref.current;
    if (refused) box?.querySelector<HTMLElement>('[role="alert"] button')?.focus();
    else if (box && !box.contains(document.activeElement)) box.querySelector<HTMLElement>('.primary')?.focus();
  }, [busy, refused]);

  const pick = async (p: Prepared) => {
    setBusy(true);
    try {
      const place = await ipc.exportPick(p.name, p.format);
      if (!place) {
        void ipc.perfMark('export-cancelled');
        setRefused(null);
        setBusy(false);
        return;
      }
      onClose();
      void writeExport(place, p);
    } catch (e) {
      if (kindOf(e) === 'InVault') { setRefused(p); setBusy(false); return; }
      onClose();
      exportFailed(e);
    }
  };
  const run = async () => {
    setBusy(true);
    setRefused(null);
    let ready: Prepared;
    try {
      const saved = await save();
      if (saved === null) { onClose(); return; }
      ready = prepareExport(await loadExport(saved), { format, properties, page });
    } catch (e) {
      onClose();
      exportFailed(e);
      return;
    }
    await pick(ready);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!busy) onClose();
    } else if (e.key === 'Tab') {
      const all = [...ref.current!.querySelectorAll<HTMLElement>('input[type="checkbox"], input:checked, button')].filter((x, i, a) => a.indexOf(x) === i && !(x as HTMLButtonElement).disabled);
      e.preventDefault();
      if (!all.length) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={t('export.title')} className="dialog export-dialog" tabIndex={-1} onKeyDown={onKeyDown}>
        <h2>{t('export.title')}</h2>
        <div role="radiogroup" aria-label={t('export.format')} className="export-formats">
          {FORMATS.map((f) => (
            <div key={f.key} className="export-format" onClick={(e) => { if (e.target === e.currentTarget && !busy) setFormat(f.key); }}>
              <input type="radio" name={`${id}-format`} id={`${id}-${f.key}`} checked={format === f.key} disabled={busy} aria-describedby={`${id}-${f.key}-hint`} onChange={() => { setFormat(f.key); setRefused(null); }} />
              <label htmlFor={`${id}-${f.key}`}>{t(f.label)}</label>
              <span id={`${id}-${f.key}-hint`} className="export-hint">{t(f.hint)}</span>
            </div>
          ))}
        </div>
        <label className="export-properties">
          <input type="checkbox" checked={properties} disabled={busy} onChange={(e) => { setChosen(e.target.checked); setRefused(null); }} />
          <span>{t('export.properties')}</span>
        </label>
        {format === 'pdf' && (
          <div role="radiogroup" aria-label={t('export.pageSize')} className="export-page-size">
            <span aria-hidden="true">{t('export.pageSize')}</span>
            {PAGES.map((p) => (
              <label key={p}>
                <input type="radio" name={`${id}-page`} checked={page === p} disabled={busy} onChange={() => { setPage(p); setRefused(null); }} />
                <span>{t(`export.${p}`)}</span>
              </label>
            ))}
          </div>
        )}
        <p className="export-saves-as">{saves?.[format]}</p>
        {refused && (
          <div role="alert" className="export-refused">
            <span>{t('export.inVault')}</span>
            <button type="button" disabled={busy} onClick={() => void pick(refused)}>{t('export.chooseAgain')}</button>
          </div>
        )}
        <div className="dialog-buttons">
          <button type="button" data-command="export.cancel" disabled={busy} onClick={onClose}>{t('export.cancel')}</button>
          <button type="button" data-command="export.run" className="primary" disabled={busy} onClick={() => void run()}>{t('export.run')}</button>
        </div>
      </div>
    </div>
  );
}
