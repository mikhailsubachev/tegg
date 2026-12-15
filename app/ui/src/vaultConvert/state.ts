// Slice SM-3: whether the conversion's question is shown. Apart from the dialog, so Settings doesn't load it.
import { useSyncExternalStore } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { showAlert } from '../trash/toast';

/** `count: null` while the notes are counted. */
type Shown = { count: number | null } | null;
let shown: Shown = null;
/** Each opening and closing makes an answer still on its way stale. */
let turn = 0;
const listeners = new Set<() => void>();
export const question = (): Shown => shown;
export const show = (s: Shown) => { shown = s; turn++; for (const l of listeners) l(); };

/** The palette command and the Settings button. */
export function openVaultConvert(): void {
  show({ count: null });
  const mine = turn;
  ipc.convertCheck().then(
    (c) => { if (mine === turn) show({ count: c.notes + c.templates }); },
    () => { if (mine === turn) { show(null); showAlert(t('error.io')); } },
  );
}

export const useQuestionShown = (): Shown => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, question);
