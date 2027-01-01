// Slice 4C (docs/contracts/ms4-jobs.md §10, FR-UX-07 AC-9): the non-modal status element of a running rename
// (`role="status"`): `Updating links in {count} notes`, then `Updated links in {count} notes` with `Undo` for 5 s.
// Nothing is shown when no other file is rewritten.
import { t } from '../i18n/catalog';
import { useEffect } from 'react';
import { isPhone } from '../phone/layout';
import { Icon } from '../shell/Icon';
import { cancelStatusJob, clearStatus, showList, undoLast, undoMove, useJobs } from './jobs';

export function JobStatus() {
  const { status } = useJobs();
  // D-3615 (android-types §3): the phone has no `Undo …` command and no Backups page, so an undoable result stays until
  // it is closed.
  const stays = isPhone() && status?.phase === 'done' && status.undo !== undefined;
  const hide = stays ? undefined : status?.hideAfter;
  const id = status?.jobId;
  useEffect(() => {
    if (!hide || id === undefined) return;
    const h = setTimeout(() => clearStatus(id), hide);
    return () => clearTimeout(h);
  }, [hide, id]);
  if (!status) return null;
  if (status.text && status.alert) return <span className="job-status warning-text" role="alert">{status.text}</span>;
  if (status.text) {
    return (
      <span className="job-status" role="status">
        {status.text}
        {status.cancel && <button type="button" tabIndex={0} className="link-button" onClick={cancelStatusJob}>{t('job.rename.cancel')}</button>}
        {status.show && <button type="button" tabIndex={0} className="link-button" onClick={() => (status.open ? status.open() : showList(true))}>{t('job.folderMove.show')}</button>}
        {status.undo !== undefined && <button type="button" tabIndex={0} className="link-button" onClick={() => void undoMove(status.undo!)}>{t('job.undo')}</button>}
        {stays && (
          <button type="button" tabIndex={0} className="icon-button" data-command="job.status.close" aria-label={t('job.status.close')} onClick={() => clearStatus(status.jobId)}>
            <Icon name="x" size={18} />
          </button>
        )}
      </span>
    );
  }
  if (status.phase === 'running') {
    return <span className="job-status" role="status">{t('job.rename.running', { count: status.count })}</span>;
  }
  return (
    <span className="job-status" role="status">
      {t('job.rename.done', { count: status.count })}
      <button type="button" tabIndex={0} className="link-button" onClick={() => void undoLast()}>{t('job.undo')}</button>
    </span>
  );
}
