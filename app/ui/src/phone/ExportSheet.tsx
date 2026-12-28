// Slice EX-P (docs/contracts/android-export.md §4; board MobileExport, D-3602): the sheet `Export note`. The file is made
// first, then shared or saved by Android's own screens; closing the sheet meanwhile stops before the next step.
import { useEffect, useId, useRef, useState } from 'react';
import { exportFailed, kindOf, loadExport, prepareExport, showExportMessage, type ExportFormat, type PageSize } from '../export/run';
import { withoutRemote } from '../export/remote';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { Icon } from '../shell/Icon';
import { Sheet } from './Sheet';
import { syncState } from './syncStore';

const FORMATS: { key: ExportFormat; label: string; hint: string }[] = [
  { key: 'md', label: 'export.md', hint: 'export.mdHint' },
  { key: 'txt', label: 'export.txt', hint: 'export.txtHint' },
  { key: 'pdf', label: 'export.pdf', hint: 'export.pdfHint' },
];
const PAGES: PageSize[] = ['a4', 'letter'];
type File = { id: number; missing: number };

export function ExportSheet({ opener, save, onClose }: {
  opener: HTMLElement;
  /** Saves the note first; its path, or null when it isn't saved (the note's own message says why). */
  save: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<ExportFormat>('md');
  const [page, setPage] = useState<PageSize>('a4');
  /** The user's own choice; until then the switch follows the format (FR-EXP-01 AC-9). */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const properties = chosen ?? format === 'md';
  const [busy, setBusy] = useState(false);
  /** The file whose place was in the vault. */
  const [refused, setRefused] = useState<File | null>(null);
  const open = useRef(true);
  const id = useId();
  useEffect(() => {
    open.current = true;
    document.querySelector<HTMLElement>('[role="dialog"] [data-command="phone.export.format:md"]')?.focus();
    return () => { open.current = false; };
  }, []);

  const failed = (e: unknown) => {
    if (!open.current) return;
    onClose();
    exportFailed(e);
  };
  const saveFile = async (f: File) => {
    setBusy(true);
    try {
      const saved = await ipc.phoneExportSave(f.id);
      if (!saved) {
        if (open.current) { setBusy(false); setRefused(null); }
        return;
      }
      if (open.current) onClose();
      if ('kept' in saved) { showExportMessage({ kind: 'kept', id: saved.kept }); return; }
      showExportMessage({ kind: 'done', id: f.id, name: saved.name, missing: f.missing }, f.missing ? undefined : 20_000);
    } catch (e) {
      if (kindOf(e) === 'InVault' && open.current) { setRefused(f); setBusy(false); return; }
      // The user has chosen a place, so they hear about it with the sheet closed too.
      if (open.current) onClose();
      exportFailed(e);
    }
  };
  const run = async (share: boolean) => {
    setBusy(true);
    setRefused(null);
    showExportMessage(null);
    try {
      const path = await save();
      if (!open.current) return;
      if (path === null) { onClose(); return; }
      const doc = withoutRemote(await loadExport(path), syncState()?.remoteOnly ?? []);
      if (!open.current) return;
      const p = prepareExport(doc, { format, properties, page });
      const made = p.format === 'pdf'
        ? await ipc.phoneExportPdf(p.name, p.doc, p.properties, p.page)
        : await ipc.phoneExportMake(p.name, p.format, p.note, p.text, p.files);
      if (!open.current) return;
      const file = { id: made.id, missing: p.missing.length };
      if (!share) { await saveFile(file); return; }
      await ipc.phoneExportShare(file.id);
      if (open.current) onClose();
      // Android doesn't say whether it was sent; what the file lacks is said all the same (D-3603).
      if (file.missing) showExportMessage({ kind: 'missing', missing: file.missing });
    } catch (e) {
      failed(e);
    }
  };
  const choose = (f: () => void) => { f(); setRefused(null); };

  return (
    <Sheet title={t('export.title')} opener={opener} onClose={onClose}>
      <div className="phone-export">
        <div role="radiogroup" aria-label={t('export.format')}>
          {FORMATS.map((f) => (
            <button key={f.key} type="button" role="radio" aria-checked={format === f.key} aria-label={t(f.label)} aria-describedby={`${id}-${f.key}`} disabled={busy}
              className="phone-export-format" data-command={`phone.export.format:${f.key}`} onClick={() => choose(() => setFormat(f.key))}>
              <span className="phone-export-name">{t(f.label)}</span>
              <span id={`${id}-${f.key}`} className="phone-export-hint">{t(f.hint)}</span>
              {format === f.key && <Icon name="check" size={20} />}
            </button>
          ))}
        </div>
        <button type="button" role="switch" aria-checked={properties} aria-label={t('export.properties')} disabled={busy} className="phone-switch-row phone-export-properties"
          data-command="phone.export.properties" onClick={() => choose(() => setChosen(!properties))}>
          <span aria-hidden="true">{t('export.properties')}</span>
          <span className={`switch${properties ? ' on' : ''}`} aria-hidden="true"><span className="switch-knob" /></span>
        </button>
        {format === 'pdf' && (
          <div role="radiogroup" aria-label={t('export.pageSize')} className="phone-export-page">
            <span aria-hidden="true">{t('export.pageSize')}</span>
            <span className="phone-export-sizes">
              {PAGES.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={page === p} disabled={busy} data-command={`phone.export.page:${p}`} onClick={() => choose(() => setPage(p))}>{t(`export.${p}`)}</button>
              ))}
            </span>
          </div>
        )}
        {busy && <p role="status" className="phone-export-running">{t('export.running')}</p>}
        {refused && (
          <div role="alert" className="phone-export-refused">
            <span>{t('export.inVault')}</span>
            <button type="button" className="phone-button" data-command="phone.export.again" disabled={busy} onClick={() => void saveFile(refused)}>{t('export.chooseAgain')}</button>
          </div>
        )}
        <div className="phone-export-buttons">
          <button type="button" className="phone-button" data-command="phone.export.share" disabled={busy} onClick={() => void run(true)}>{t('export.share')}</button>
          <button type="button" className="phone-button primary" data-command="phone.export.save" disabled={busy} onClick={() => void run(false)}>{t('export.save')}</button>
        </div>
      </div>
    </Sheet>
  );
}
