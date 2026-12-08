// Slice AND-4 (docs/contracts/android-sync.md §12.4; FR-VLT-01 AC-30, D-2709): setting up a synced vault. Steps, each
// with a level-1 heading: sign in to Google (skipped when signed in), choose the vault's folder on Google Drive (rows
// by name, D-122; each row opens its folder; `Use this folder` only on a Tegg vault), the vault's name with the first
// run's file count, then `Opening <name>…` with `Syncing {count} files…` until `sync_pair` returns the vault. Nothing is
// created before `Sync`: Back from any step creates nothing. It runs as a start screen (no vault open, from the chooser
// or the permission screen) or as the route `sync/setup` in the phone frame.
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { collator } from '../i18n/collate';
import { errorKind } from '../ipc/client';
import { syncEvents, syncIpc, type DriveFolderDto, type SyncFoldersDto } from '../ipc/sync';
import type { VaultInfo } from '../ipc/types';
import { Icon } from '../shell/Icon';
import { pushLayer, setHistoryBack, systemBack } from './back';
import { setBackHandler } from './native';
import { PageHeading } from './PageHeading';
import { errorMessage } from '../pages/Chooser';

type Folder = { id: string | undefined; name: string; isVault: boolean; listing: SyncFoldersDto | null };
type Step =
  | { kind: 'loading' }
  | { kind: 'signIn'; failed: boolean }
  | { kind: 'folders' }
  | { kind: 'name'; folder: Folder; name: string; files: number | null; refused: string | null }
  | { kind: 'opening'; name: string; remaining: number | null; failed: string | null };

export function SyncSetup({ heading, startScreen, onOpened, onLeave }: {
  heading?: React.RefObject<HTMLHeadingElement | null>;
  /** No vault is open: the setup is a screen of its own, and Back from its first step leaves it. */
  startScreen: boolean;
  onOpened: (v: VaultInfo) => void;
  onLeave: () => void;
}) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [stack, setStack] = useState<Folder[]>([]);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const open = async (f: Folder, base: Folder[]) => {
    const next = [...base, f];
    setStack(next);
    setStep({ kind: 'folders' });
    try {
      const listing = await syncIpc.folders(f.id);
      if (!live.current) return;
      setStack((s) => s.map((x) => (x === f ? { ...x, listing } : x)));
    } catch (e) {
      if (!live.current) return;
      if (errorKind(e) === 'NotSignedIn') { setStack([]); setStep({ kind: 'signIn', failed: false }); }
    }
  };
  const root = (): Folder => ({ id: undefined, name: '', isVault: false, listing: null });

  // The first step: My Drive when signed in, else sign-in (a refused listing sends no request).
  useEffect(() => {
    void syncIpc.folders().then((listing) => {
      if (!live.current) return;
      setStack([{ ...root(), listing }]);
      setStep({ kind: 'folders' });
    }, () => { if (live.current) setStep({ kind: 'signIn', failed: false }); });
  }, []);

  const signIn = async () => {
    try {
      await syncIpc.signIn();
      if (live.current) await open(root(), []);
    } catch {
      if (live.current) setStep({ kind: 'signIn', failed: true });
    }
  };

  const current = stack[stack.length - 1] ?? null;
  const useFolder = async () => {
    if (!current?.isVault || !current.id) return;
    const folder = current;
    setStep({ kind: 'name', folder, name: folder.name, files: null, refused: null });
    try {
      const p = await syncIpc.preview(folder.id!);
      if (live.current) setStep((s) => (s.kind === 'name' && s.folder === folder ? { ...s, name: p.name, files: p.files } : s));
    } catch (e) {
      if (live.current) setStep((s) => (s.kind === 'name' && s.folder === folder ? { ...s, refused: errorKind(e) } : s));
    }
  };

  const start = async (folder: Folder, name: string) => {
    const clean = name.normalize('NFC').trim();
    if (!clean || !folder.id) return;
    setStep({ kind: 'opening', name: clean, remaining: null, failed: null });
    const un = syncEvents.status((p) => { if (live.current) setStep((s) => (s.kind === 'opening' ? { ...s, remaining: p.remaining } : s)); });
    try {
      const v = await syncIpc.pair(folder.id, clean);
      if (v && live.current) onOpened(v);
    } catch (e) {
      if (live.current) setStep({ kind: 'name', folder, name: clean, files: null, refused: errorKind(e) });
    } finally {
      void un.then((f) => f());
    }
  };

  // Back goes one step back: out of the name to the folder, out of a folder to its parent; from the first step it leaves.
  const depth = step.kind === 'name' ? stack.length : step.kind === 'folders' ? stack.length - 1 : 0;
  const back = useRef<() => void>(() => {});
  back.current = () => {
    if (step.kind === 'name') { setStep({ kind: 'folders' }); return; }
    if (step.kind === 'folders' && stack.length > 1) setStack((s) => s.slice(0, -1));
  };
  useEffect(() => (depth > 0 ? pushLayer(() => back.current()) : undefined), [depth]);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    if (!startScreen) return;
    setBackHandler(systemBack);
    setHistoryBack(() => { leave.current(); return true; });
    return () => setHistoryBack(() => false);
  }, [startScreen]);

  const title = step.kind === 'signIn' ? t('sync.signIn') : step.kind === 'folders' ? t('sync.chooseFolder') : step.kind === 'name' ? t('sync.vaultName')
    : step.kind === 'opening' ? t('vault.opening', { name: step.name }) : t('sync.setup');
  const h = startScreen ? <h1>{title}</h1> : <PageHeading ref={heading} tabIndex={-1}>{title}</PageHeading>;

  let body: React.ReactNode = null;
  if (step.kind === 'signIn') {
    body = (
      <>
        <p className="phone-flow-text">{t('sync.signInHint')}</p>
        <button type="button" className="phone-button primary" data-command="sync.signIn" onClick={() => void signIn()}>{t('sync.signIn')}</button>
      </>
    );
  } else if (step.kind === 'folders' && current) {
    const coll = collator();
    const rows = [...(current.listing?.folders ?? [])].sort((a, b) => coll.compare(a.name, b.name));
    // §26.3 (D-2824, board MobileSync A3b): Drive's Computers below My Drive's folders on the first page.
    const computers = [...(current.listing?.computers ?? [])].sort((a, b) => coll.compare(a.name, b.name));
    body = (
      <>
        {current.listing && <p className="muted phone-sync-path" data-user-content>{current.listing.path}</p>}
        <ul className="phone-list phone-sync-folders">
          {rows.map((f: DriveFolderDto) => (
            // The row's click is on the item, so a click on the row or its button (bubbling) opens the folder once.
            <li key={f.id} onClick={() => void open({ id: f.id, name: f.name, isVault: f.isVault, listing: null }, stack)}>
              <button type="button" className="phone-row">
                <span className="phone-sync-folder"><Icon name="folder" /><span data-user-content>{f.name}</span></span>
                {f.isVault && ' '}
                {f.isVault && <span className="phone-sync-mark"><Icon name="cloud" size={12} />{t('sync.teggVault')}</span>}
                <span className="phone-flow-chevron"><Icon name="chevron-right" size={18} /></span>
              </button>
            </li>
          ))}
        </ul>
        {computers.length > 0 && (
          <>
            <h2 className="phone-sync-section">{t('sync.computers')}</h2>
            <ul className="phone-list phone-sync-folders phone-sync-computers">
              {computers.map((f: DriveFolderDto) => (
                <li key={f.id} onClick={() => void open({ id: f.id, name: f.name, isVault: false, listing: null }, stack)}>
                  <button type="button" className="phone-row">
                    <span className="phone-sync-folder"><Icon name="laptop" /><span data-user-content>{f.name}</span></span>
                    <span className="phone-flow-chevron"><Icon name="chevron-right" size={18} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {!current.isVault && <p className="hint">{t('chooser.android.notAVault')}</p>}
        <button type="button" className="phone-button primary" data-command="sync.useFolder" disabled={!current.isVault} onClick={() => void useFolder()}>
          {t('sync.useFolder')}
        </button>
      </>
    );
  } else if (step.kind === 'name') {
    const s = step;
    body = (
      <form className="phone-sync-name" onSubmit={(e) => { e.preventDefault(); void start(s.folder, s.name); }}>
        <label className="field">
          <span aria-hidden="true">{t('sync.vaultName')}</span>
          <input type="text" aria-label={t('sync.vaultName')} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            value={s.name} onChange={(e) => { const name = e.target.value; setStep((x) => (x.kind === 'name' ? { ...x, name } : x)); }} />
        </label>
        {s.files !== null && <p className="hint">{t('sync.firstRun', { count: s.files })}</p>}
        {s.refused && <p className="message" role="status">{s.refused === 'NotATeggVault' ? t('chooser.android.notAVault') : errorMessage(s.refused)}</p>}
        <button type="submit" className="phone-button primary" data-command="sync.start" disabled={!s.name.trim()}>{t('sync.start')}</button>
      </form>
    );
  } else if (step.kind === 'opening') {
    body = (
      <p role="status" className="hint">
        {step.remaining !== null && step.remaining > 0 ? t('sync.syncing', { count: step.remaining }) : t('vault.opening', { name: step.name })}
      </p>
    );
  }

  // Board MobileSync A2…A6: a full-screen page with Back at the top left on the start screen (in the phone frame the
  // app bar has Back).
  const content = (
    <div className={startScreen ? 'phone-flow phone-sync-setup' : 'page-column phone-flow phone-sync-setup'}>
      {startScreen && step.kind !== 'opening' && (
        <div className="phone-flow-bar">
          <button type="button" className="icon-button phone-flow-back" aria-label={t('phone.back')} data-command="phone.back" onClick={() => systemBack()}>
            <Icon name="arrow-left" size={22} />
          </button>
        </div>
      )}
      {h}
      {body}
    </div>
  );
  return startScreen ? <main className="chooser android-sync-setup" aria-label={t('sync.setup')}>{content}</main> : content;
}
