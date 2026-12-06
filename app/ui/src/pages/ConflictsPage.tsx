// The Conflicts view (FR-SYN-04, FR-SYN-05; D-177): sync copies and duplicate ids from `index_conflicts`, a read-only
// compare, and the resolutions composed from `note_write` and `note_trash` with version checks (ms3-shell §13.2). The
// file that links resolve to always survives; a stale version never wins (FR-SYN-04 AC-11).
import { useCallback, useEffect, useRef, useState } from 'react';
import { setAttribute, parse } from '@tegg/doc';
import { t } from '../i18n/catalog';
import { events, ipc } from '../ipc/client';
import type { ConflictRowDto, TypeDefDto, VersionDto } from '../ipc/types';
import { Compare } from '../edit/Compare';
import { ulid } from '../newNote';
import { PageHeading } from '../phone/PageHeading';
import { isPhone } from '../phone/layout';
import { ConflictResolve, KeepThis } from '../phone/ConflictResolve';
import { createPortal } from 'react-dom';
import { isAndroid } from '../platform';
import { dateTimeSetting } from '../i18n/dates';
import { syncIpc } from '../ipc/sync';
import { useStatusSlot } from '../phone/PageHeading';
import { phoneConflictRows, syncTime, type ConflictRow } from '../phone/sync';
import { refreshSync, useSyncState } from '../phone/syncStore';

type Open = { row: ConflictRowDto; other: string; left: { text: string; v: VersionDto }; right: { text: string; v: VersionDto } };
type Confirm = { title: string; body: string; ok: string; run: () => Promise<void> } | null;

/** Slice AND-4 (android-sync §12.7): an open settings-file row: the two versions' texts when they could be read. */
type SettingsOpen = { path: string; copy: string; texts: { left: string; right: string } | null; compare: boolean };

export function ConflictsPage({ heading, onCount, onRows, types = [] }: {
  heading: React.RefObject<HTMLHeadingElement | null>; onCount?: (n: number) => void;
  /** Slice AND-4: the index's rows, for the phone's count with the engine's (FR-SYN-04 AC-17). */
  onRows?: (rows: ConflictRowDto[]) => void;
  types?: TypeDefDto[];
}) {
  const [rows, setRows] = useState<ConflictRowDto[] | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  /** Slice AND-3 (android-edit §10.8): the version a phone `Keep this version` chose, while its sheet asks. */
  const [keepAsk, setKeepAsk] = useState<1 | 2 | null>(null);
  const phone = isPhone();
  // Slice AND-4 (android-sync §12.7; RA25, FR-SYN-04 AC-17, AC-18): on Android the engine's rows come first.
  const withSync = phone && isAndroid();
  const sync = useSyncState();
  const statusSlot = useStatusSlot();
  const [settingsOpen, setSettingsOpen] = useState<SettingsOpen | null>(null);
  const list: ConflictRow[] | null = withSync && rows !== null ? phoneConflictRows(rows, sync?.conflicts ?? []) : null;
  useEffect(() => { if (list) onCount?.(list.length); }, [list?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useRef(open);
  live.current = open;

  const reload = useCallback(async () => {
    const r = await ipc.conflicts().catch(() => [] as ConflictRowDto[]);
    setRows(r);
    onRows?.(r);
    if (!(isPhone() && isAndroid())) onCount?.(r.length);
    const o = live.current;
    if (o) {
      const still = r.find((x) => x.primary === o.row.primary && x.others.includes(o.other));
      if (!still) { setOpen(null); setDraft(null); return; }
      await show(still, o.other);
    }
  }, []);

  const show = async (row: ConflictRowDto, other: string) => {
    try {
      const [l, r] = await Promise.all([ipc.noteRead(row.primary), ipc.noteRead(other)]);
      setOpen({ row, other, left: { text: l.text, v: l.version }, right: { text: r.text, v: r.version } });
    } catch {
      setOpen(null);
    }
  };

  useEffect(() => {
    void reload();
    const un = events.changed(() => void reload());
    return () => void un.then((f) => f());
  }, []);

  /** Runs a resolution; a Conflict at any step stops it and reloads the row (FR-SYN-04 AC-11). */
  const resolve = async (f: () => Promise<void>) => {
    try { await f(); } catch { /* the row reloads below */ }
    setOpen(null);
    setDraft(null);
    await reload();
  };

  const keepLeft = (o: Open) => setConfirm({
    title: t('conflicts.trashConfirmTitle'), body: t('conflicts.trashConfirm', { path: o.other }), ok: t('conflicts.move'),
    run: () => resolve(async () => { await ipc.noteTrash(o.other, o.right.v); }),
  });
  const keepRight = (o: Open) => setConfirm({
    title: t('conflicts.trashConfirmTitle'), body: t('conflicts.trashConfirm', { path: o.other }), ok: t('conflicts.move'),
    run: () => resolve(async () => { await ipc.noteWrite(o.row.primary, o.right.text, o.left.v); await ipc.noteTrash(o.other, o.right.v); }),
  });
  const newId = (o: Open) => setConfirm({
    title: t('conflicts.newIdConfirmTitle'), body: t('conflicts.newIdConfirm', { path: o.other }), ok: t('conflicts.newIdOk'),
    run: () => resolve(async () => { await ipc.noteWrite(o.other, setAttribute(parse(o.right.text), 'id', ulid()), o.right.v); }),
  });
  const done = (o: Open) => resolve(async () => {
    await ipc.noteWrite(o.row.primary, draft ?? o.left.text, o.left.v);
    await ipc.noteTrash(o.other, o.right.v);
  });

  const kindText = (k: string) => t(`conflicts.kind.${k}`);
  const base = (p: string) => p.split('/').pop()!;

  // Slice AND-4 (§12.7): `Keep` keeps a deleted-elsewhere or deleted-here file and drops the row; `Move to trash` trashes
  // it with its version; a settings copy's `Keep this version` keeps one version.
  const keepFile = (path: string) => { void syncIpc.conflictKeep(path).then(() => refreshSync(), () => refreshSync()); };
  const trashFile = async (path: string) => {
    try {
      const n = await ipc.noteRead(path);
      await ipc.objectTrash(path, n.version);
    } catch { /* the row stays; the list reloads */ }
    await refreshSync();
    await reload();
  };
  const openSettings = async (path: string, copy: string) => {
    setOpen(null);
    setSettingsOpen({ path, copy, texts: null, compare: false });
    try {
      const [l, r] = await Promise.all([ipc.noteRead(path), ipc.noteRead(copy)]);
      setSettingsOpen((o) => (o && o.path === path && o.copy === copy ? { ...o, texts: { left: l.text, right: r.text } } : o));
    } catch { /* Compare shows nothing to compare */ }
  };
  const keepSettings = (o: SettingsOpen, version: 'file' | 'copy') => {
    setSettingsOpen(null);
    void syncIpc.conflictKeep(o.copy, version).then(() => refreshSync(), () => refreshSync());
  };
  let keepN = 0;
  let trashN = 0;
  const syncRow = (r: Extract<ConflictRow, { source: 'sync' }>) => {
    const second = r.kind === 'both' ? t('conflicts.sync.both', { time: syncTime(r.foundAt, dateTimeSetting()) })
      : r.kind === 'settings' ? t('conflicts.sync.settings') : t(`conflicts.sync.${r.kind}`);
    const names = (
      <>
        <span data-user-content>{base(r.path)}</span>
        {r.copy && <><span aria-hidden="true">·</span><span data-user-content>{base(r.copy)}</span></>}
      </>
    );
    if (r.kind === 'both' || r.kind === 'settings') {
      const copy = r.copy ?? r.path;
      const current = r.kind === 'both' ? open?.row.primary === r.path && open.other === copy : settingsOpen?.path === r.path && settingsOpen.copy === copy;
      return (
        <li key={`sync|${r.path}|${copy}`} className="conflict-sync-row">
          <a href="#" className={current ? 'current' : ''} onClick={(e) => {
            e.preventDefault();
            setDraft(null);
            if (r.kind === 'both') { setSettingsOpen(null); void show({ kind: 'both', primary: r.path, others: [copy], versions: {} }, copy); }
            else void openSettings(r.path, copy);
          }}>
            <span className="conflict-names">{names}</span>
            <span className="kind">{second}</span>
          </a>
        </li>
      );
    }
    const k = ++keepN;
    const tr = ++trashN;
    return (
      <li key={`sync|${r.path}|${r.kind}`} className="conflict-sync-row">
        <div className="conflict-sync-file">
          <span className="conflict-names">{names}</span>
          <span className="kind">{second}</span>
        </div>
        <div className="phone-conflict-actions">
          <button type="button" data-command={`phone.conflict.keepFile:${k}`} onClick={() => keepFile(r.path)}>{t('conflicts.keep')}</button>
          <button type="button" data-command={`phone.conflict.trashFile:${tr}`} onClick={() => void trashFile(r.path)}>{t('conflicts.trash')}</button>
        </div>
      </li>
    );
  };

  return (
    <div className="page-column conflicts-page">
      <PageHeading ref={heading} tabIndex={-1}>{t('route.conflicts')}</PageHeading>
      {list && list.length > 0 && statusSlot && createPortal(<span className="phone-appbar-sub">{t('conflicts.count', { count: list.length })}</span>, statusSlot)}
      {list && list.length === 0 && <p className="empty-state">{t('conflicts.empty')}</p>}
      {list && list.length > 0 && (
        <ul role="list" aria-label={t('conflicts.list')} className="conflict-list">
          {list.map((r) => (r.source === 'sync' ? syncRow(r) : (
            <li key={`${r.primary}|${r.other}`}>
              <a href="#" className={open?.row.primary === r.primary && open.other === r.other ? 'current' : ''}
                onClick={(e) => { e.preventDefault(); setDraft(null); setSettingsOpen(null); void show(r.row, r.other); }}>
                <span className="kind">{kindText(r.kind)}</span>
                <span data-user-content>{base(r.primary)}</span>
                <span aria-hidden="true">·</span>
                <span data-user-content>{base(r.other)}</span>
              </a>
            </li>
          )))}
        </ul>
      )}
      {list && list.length > 0 && <p className="muted conflicts-footer">{t('conflicts.footer')}</p>}
      {settingsOpen && (
        <div className="conflict-detail">
          <div className="phone-conflict-actions">
            <button type="button" data-command="phone.conflict.compare" aria-pressed={settingsOpen.compare}
              onClick={() => setSettingsOpen((o) => (o ? { ...o, compare: !o.compare } : o))}>{t('merge.compare')}</button>
          </div>
          {settingsOpen.compare && settingsOpen.texts && (
            <Compare left={settingsOpen.texts.left} right={settingsOpen.texts.right} leftLabel={settingsOpen.path} rightLabel={settingsOpen.copy} />
          )}
          <button type="button" className="phone-keep-this" aria-description={settingsOpen.path} data-command="phone.conflict.keep:1"
            onClick={() => keepSettings(settingsOpen, 'file')}>{t('phone.keepThis')}</button>
          <button type="button" className="phone-keep-this" aria-description={settingsOpen.copy} data-command="phone.conflict.keep:2"
            onClick={() => keepSettings(settingsOpen, 'copy')}>{t('phone.keepThis')}</button>
        </div>
      )}
      {!list && rows !== null && rows.length === 0 && <p className="empty-state">{t('conflicts.empty')}</p>}
      {!list && rows !== null && rows.length > 0 && (
        // An explicit `list` role, as the sidebar's Types list: `list-style: none` drops the implicit one in WebKit, and
        // the phone's LA tests find the list by it (android-edit §10.8, FR-SYN-04 AC-14, AC-16).
        <ul role="list" aria-label={t('conflicts.list')} className="conflict-list">
          {rows.flatMap((r) => r.others.map((o) => (
            <li key={`${r.primary}|${o}`}>
              <a href="#" className={open?.row.primary === r.primary && open.other === o ? 'current' : ''}
                onClick={(e) => { e.preventDefault(); setDraft(null); void show(r, o); }}>
                <span className="kind">{kindText(r.kind)}</span>
                <span data-user-content>{base(r.primary)}</span>
                <span aria-hidden="true">·</span>
                <span data-user-content>{base(o)}</span>
              </a>
            </li>
          )))}
        </ul>
      )}
      {open && draft === null && (
        <div className="conflict-detail">
          <Compare left={open.left.text} right={open.right.text} leftLabel={open.row.primary} rightLabel={open.other}
            after={phone ? [<KeepThis key="1" which={1} path={open.row.primary} onKeep={setKeepAsk} />, <KeepThis key="2" which={2} path={open.other} onKeep={setKeepAsk} />] : undefined} />
          {/* Slice AND-3 (android-edit §10.8, §2.4 row 13): the phone resolves with the desktop's writes. */}
          {phone && (
            <ConflictResolve pair={{ primary: open.row.primary, other: open.other, kind: open.row.kind, left: open.left, right: open.right }} types={types}
              confirmFor={keepAsk} onConfirmClose={() => setKeepAsk(null)}
              actions={{
                keep: (w) => void resolve(async () => {
                  if (w === 1) await ipc.noteTrash(open.other, open.right.v);
                  else { await ipc.noteWrite(open.row.primary, open.right.text, open.left.v); await ipc.noteTrash(open.other, open.right.v); }
                }),
                newId: () => void resolve(async () => { await ipc.noteWrite(open.other, setAttribute(parse(open.right.text), 'id', ulid()), open.right.v); }),
                merge: (text) => void resolve(async () => { await ipc.noteWrite(open.row.primary, text, open.left.v); await ipc.noteTrash(open.other, open.right.v); }),
              }} />
          )}
          {/* Slice AND-2 (android-phone §9.8, RA11; FR-SYN-04 AC-13): read-only on the phone: no resolve action or merge draft. */}
          {!isPhone() && <div className="dialog-buttons">
            <button type="button" onClick={() => keepLeft(open)}>{t('conflicts.keepLeft')}</button>
            <button type="button" onClick={() => keepRight(open)}>{t('conflicts.keepRight')}</button>
            <button type="button" onClick={() => setDraft(open.left.text)}>{t('conflicts.merge')}</button>
            {open.row.kind === 'duplicateId' && <button type="button" onClick={() => newId(open)}>{t('conflicts.newId')}</button>}
          </div>}
        </div>
      )}
      {open && draft !== null && !isPhone() && (
        <div className="conflict-detail">
          <MergeDraft initial={draft} onChange={setDraft} />
          <div className="dialog-buttons">
            <button type="button" onClick={() => void done(open)}>{t('conflicts.done')}</button>
            <button type="button" onClick={() => setDraft(null)}>{t('conflicts.cancel')}</button>
          </div>
        </div>
      )}
      {confirm && (
        <div className="dialog-backdrop">
          <div role="dialog" aria-modal="true" aria-label={confirm.title} className="dialog"
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setConfirm(null); } }}>
            <h2>{confirm.title}</h2>
            <p data-user-content>{confirm.body}</p>
            <div className="dialog-buttons">
              <button type="button" autoFocus onClick={() => setConfirm(null)}>{t('conflicts.cancel')}</button>
              <button type="button" onClick={() => { const c = confirm; setConfirm(null); void c.run(); }}>{confirm.ok}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The merge draft: plain text, edited in place, written only on Done (D-177). */
function MergeDraft({ initial, onChange }: { initial: string; onChange: (s: string) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.textContent = initial;
  }, []);
  return (
    <div ref={ref} role="textbox" aria-multiline="true" aria-label={t('conflicts.draft')} className="merge-draft" data-user-content
      contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false}
      onInput={(e) => onChange((e.currentTarget as HTMLElement).innerText)} />
  );
}
