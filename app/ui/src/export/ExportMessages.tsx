// Slice EX-1 (docs/contracts/v1-export.md §6.1): `Exporting…`, `Exported to…` with `Show in Finder`, and the failure, in the
// window whatever page is shown.
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { Icon } from '../shell/Icon';
import { showExportMessage, useExportMessage } from './run';

export function ExportMessages() {
  const m = useExportMessage();
  if (!m) return null;
  const dismiss = (
    <button type="button" tabIndex={0} className="icon-button small" aria-label={t('export.dismiss')} onClick={() => showExportMessage(null)}><Icon name="x" size={12} /></button>
  );
  if (m.kind === 'failed') return <div className="banner" role="alert"><span>{t('export.failed')}</span>{dismiss}</div>;
  if (m.kind === 'running') return <div key="running" className="banner" role="status"><span>{t('export.running')}</span></div>;
  return (
    <div key={`done-${m.id}`} className="banner" role="status">
      <span>{t('export.done', { name: m.name })}</span>
      {m.missing > 0 && <span>{t('export.missing', { count: m.missing })}</span>}
      <button type="button" tabIndex={0} data-command="export.reveal" onClick={() => { void ipc.exportReveal(m.id).catch(() => {}); }}>{t('export.reveal')}</button>
      {dismiss}
    </div>
  );
}
