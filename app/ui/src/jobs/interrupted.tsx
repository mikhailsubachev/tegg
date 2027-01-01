// Slice 4C (ms4-jobs §8, D-387): the banners of the jobs a crash interrupted, with `Finish` and `Undo`. On the desktop and
// on the phone (docs/contracts/android-sync.md §27.3, D-3601).
import type { InterruptedDto } from '../ipc/types';
import { errorKind, ipc } from '../ipc/client';
import { t } from '../i18n/catalog';
import { isPhone } from '../phone/layout';

export function InterruptedJobs({ jobs, onDone }: { jobs: InterruptedDto[]; onDone: (jobId: number) => void }) {
  const stem = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');
  // A refused choice keeps the banner (D-3601): the journal is still there, and so are the links left behind.
  const resolve = (i: InterruptedDto, choice: 'finish' | 'undo') => {
    void ipc.jobResolveInterrupted(i.jobId, choice).then(() => onDone(i.jobId), (e) => { if (errorKind(e) === 'NotFound') onDone(i.jobId); });
  };
  return jobs.map((i) => (
    <div key={i.jobId} className="banner" role="status">
      <span>{i.kind === 'import'
        ? t('job.interrupted.import', { space: i.title ?? '', done: i.done, total: i.total }) // slice I2 (§6.4): `Undo` only
        : i.kind === 'type-move'
        ? t('job.interrupted.typeMove', { title: i.title ?? stem(i.from), done: i.done, total: i.total })
        : i.kind !== 'rename' && isPhone() // D-3615: the phone's other jobs are type jobs' Undo and Redo
        ? t('job.interrupted.typeUndo', { done: i.done, total: i.total })
        : t('job.interrupted', { old: stem(i.from), done: i.done, total: i.total })}</span>
      {i.kind !== 'import' && <button type="button" onClick={() => resolve(i, 'finish')}>{t('job.finish')}</button>}
      <button type="button" onClick={() => resolve(i, 'undo')}>{t('job.undo')}</button>
    </div>
  ));
}
