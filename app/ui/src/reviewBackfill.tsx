// ms4-jobs §16.4 (D-3464, D-3477…D-3480, D-3492): the one-off review backfill of Quick Notes and Daily Notes, started once
// per vault open by the main window after the vault opened. The core decides whether it runs (the done mark, the phone);
// the status `Marked <n> notes Unreviewed so they stay in the Inbox` with `Show`, no Undo; nothing when nothing was
// written (D-3478).
import { useEffect } from 'react';
import { t } from './i18n/catalog';
import { ipc } from './ipc/client';
import { runConfirmed, showList } from './jobs/jobs';

/** After the vault opened, as the conversion check (vaultConvert), so the first note isn't slowed down. */
const START_AFTER = 1000;

export function ReviewBackfillHost({ vault, openInbox }: { vault: string; openInbox: () => void }) {
  useEffect(() => {
    const start = setTimeout(() => {
      void runConfirmed(() => ipc.reviewBackfillStart(), {
        confirm: false,
        done: (r) => {
          const written = r.written.length;
          if (written === 0) return null;
          return t('job.reviewBackfill.done', { count: written }) + (r.skipped.length ? t('job.reviewBackfill.skipped', { count: r.skipped.length }) : '');
        },
        // D-3492: `Show` opens the Inbox; with skips, the list with `Retry` (FR-TYP-12 AC-9).
        show: (r) => (r.written.length === 0 ? null : r.skipped.length ? () => showList(true) : openInbox),
      }).catch(() => {});
    }, START_AFTER);
    return () => clearTimeout(start);
  }, [vault]);
  return null;
}
