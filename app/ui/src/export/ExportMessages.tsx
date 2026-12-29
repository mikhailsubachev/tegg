// Slice EX-1 (docs/contracts/v1-export.md §6.1): `Exporting…`, `Exported to…` with `Show in Finder`, and the failure, in the
// window whatever page is shown.
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { Icon } from '../shell/Icon';
import { kindOf, showExportMessage, useExportMessage, type ExportMessage } from './run';

/** Slice EX-P (docs/contracts/android-export.md §4): the phone's, above the bottom bar. */
function PhoneMessage({ m }: { m: ExportMessage }) {
  if (m.kind === 'running') return null; // the sheet says it
  const dismiss = <button type="button" data-command="phone.export.dismiss" onClick={() => showExportMessage(null)}>{t('export.dismiss')}</button>;
  if (m.kind === 'failed' || m.kind === 'noViewer' || m.kind === 'openFailed' || m.kind === 'kept') {
    return (
      <div className="phone-notice phone-export-message" role="alert">
        <span>{t(`export.${m.kind}`)}</span>
        {m.kind === 'kept' && <button type="button" data-command="phone.export.kept" onClick={() => { void ipc.phoneExportShare(m.id).catch(() => {}); }}>{t('export.share')}</button>}
        {dismiss}
      </div>
    );
  }
  return (
    <div className="phone-notice phone-export-message" role="status" aria-live="polite">
      <span>
        {m.kind === 'done' && t('export.done', { name: m.name })}
        {m.kind === 'done' && m.missing > 0 && ' · '}
        {m.missing > 0 && t('export.missing', { count: m.missing })}
      </span>
      {m.kind === 'done' && (
        <button type="button" data-command="phone.export.open"
          onClick={() => { void ipc.phoneExportOpen(m.id).catch((e) => showExportMessage({ kind: kindOf(e) === 'NoHandler' ? 'noViewer' : 'openFailed' })); }}>{t('export.open')}</button>
      )}
      {dismiss}
    </div>
  );
}

export function ExportMessages({ phone = false }: { phone?: boolean } = {}) {
  const m = useExportMessage();
  if (!m) return null;
  if (phone) return <PhoneMessage m={m} />;
  if (m.kind === 'missing' || m.kind === 'noViewer' || m.kind === 'openFailed' || m.kind === 'kept') return null;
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
