// Slice SM-3 (docs/contracts/standard-markdown-writing.md §5, §6; FR-FMT-14 AC-28…AC-35): the question before a vault is
// converted to standard Markdown, asked once when the vault opens, from the palette and from Settings › Vault, and the
// job it starts. Mac only: the phone never mounts it.
import { useEffect, useRef } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { runConfirmed, showList } from '../jobs/jobs';
import { Dialog } from '../pages/TypeSettingsPage';
import { showAlert } from '../trash/toast';
import { question, show, useQuestionShown } from './state';

/** After the vault opened, so the first note isn't slowed down. */
const CHECK_AFTER = 1000;
/** "Nobody has typed for 3 seconds" (AC-28). */
const PAUSE = 3000;
const busy = () => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;

/** Asks once per vault and Mac; waits for a pause in typing and for other dialogs. */
function useQuestion(vault: string) {
  useEffect(() => {
    let off = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    let typed = 0;
    const key = () => { typed = Date.now(); };
    window.addEventListener('keydown', key, true);
    const start = setTimeout(() => {
      void ipc.convertCheck(true).then((c) => {
        const count = c.notes + c.templates;
        if (off || !c.ask || count === 0) return;
        const ask = () => {
          if (question()) { clearInterval(poll); return; } // the user opened it meanwhile
          if (busy() || Date.now() - typed < PAUSE) return;
          clearInterval(poll);
          show({ count });
        };
        poll = setInterval(ask, 250);
        ask();
      }, () => {});
    }, CHECK_AFTER);
    return () => { off = true; clearTimeout(start); clearInterval(poll); window.removeEventListener('keydown', key, true); if (question()) show(null); };
  }, [vault]);
}

export function VaultConvertHost({ vault }: { vault: string }) {
  useQuestion(vault);
  const now = useQuestionShown();
  const first = useRef<HTMLButtonElement | null>(null);
  const count = now?.count;
  useEffect(() => { if (now) first.current?.focus(); }, [now]);
  if (!now) return null;
  const nothing = count === 0;
  const close = () => {
    show(null);
    if (count) void ipc.convertDismiss().catch(() => {});
  };
  const convert = async () => {
    const n = count ?? 0;
    show(null);
    await runConfirmed(() => ipc.vaultConvert(), {
      confirm: false, cancellable: true, count: n,
      running: (total, done) => t('job.vaultConvert.running', { count: total, done }),
      done: (r) => t('job.vaultConvert.done', { count: r.written.length }),
      finished: (r) => { if (r?.skipped.some((s) => s.reason === 'invalidHeader' || s.reason === 'damagedHeader')) showList(); },
    }).catch(() => showAlert(t('error.io')));
  };
  return (
    <Dialog role="alertdialog" label={t('vaultConvert.title')} onCancel={close} className="tag-dialog">
      <h2>{t('vaultConvert.title')}</h2>
      {count === null && <p role="status">{t('vaultConvert.checking')}</p>}
      {nothing && <p>{t('vaultConvert.nothing')}</p>}
      {!!count && <><p>{t('vaultConvert.count', { count })}</p><p>{t('vaultConvert.before')}</p></>}
      <div className="dialog-buttons">
        <button data-command="vaultConvert.close" ref={first} tabIndex={0} type="button" className="text-button" onClick={close}>{t(nothing ? 'vaultConvert.ok' : 'vaultConvert.notNow')}</button>
        {!!count && <button data-command="vaultConvert.convert" tabIndex={0} type="button" className="text-button primary" onClick={() => void convert()}>{t('vaultConvert.convert')}</button>}
      </div>
    </Dialog>
  );
}
