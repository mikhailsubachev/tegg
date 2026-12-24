// Slice SH (docs/contracts/android-share.md §9; FR-CAP-08, D-3541…D-3554): share to Tegg on Android. Mounted by App once,
// outside the start screens, the chooser and the phone frame, so it shows over any of them and keeps its values when they
// change. It never changes the route and never unmounts the open note (AC-20).
import { useCallback, useEffect, useRef, useState } from 'react';
import { shareBody, shareCanSave, shareNote, shareState } from '@tegg/doc';
import { standardizeWith } from '../capture/standardTarget';
import { orderedTypes, ulid } from '../capture/util';
import { captureIpc } from '../ipc/capture';
import { ipc } from '../ipc/client';
import { shareIpc, type ShareDraftDto, type ShareDto } from '../ipc/share';
import type { CaptureContextDto, CaptureTypeDto, StartStateDto } from '../ipc/types';
import { localIso } from '../zone';
import { commitFocusedProperty, pushLayer, systemBack } from './back';
import { onShare, setBackHandler } from './native';
import { ShareMessage, ShareSheet, type ShareValues } from './ShareSheet';

type Form = { id: string; values: ShareValues; failed: boolean };

const draftOf = (v: ShareValues): ShareDraftDto => ({ type: v.type, title: v.title, text: v.text, tags: v.tags, removed: v.removed, noteId: v.noteId });
const kindOf = (e: unknown) => (e as { kind?: string } | null)?.kind;

/** §9.3: the draft's values when there is one, else `shareState`'s. */
function firstValues(share: ShareDto, context: CaptureContextDto): ShareValues {
  const d = share.draft;
  if (d) return { type: d.type ?? context.defaultType, title: d.title, text: d.text, tags: d.tags, removed: d.removed, noteId: d.noteId };
  const s = shareState(share);
  return { type: context.defaultType, title: s.title, text: s.text, tags: s.tags, removed: [], noteId: ulid(Date.now()) };
}

export function ShareHost({ start, syncSetup, chooserOpen, onChooseVault, onCloseChooser, onCover }: {
  start: StartStateDto | null;
  /** The setup of a synced vault is shown (it has its own Back). */
  syncSetup: boolean;
  /** The vault chooser is shown over an open vault. */
  chooserOpen: boolean;
  onChooseVault: () => void;
  onCloseChooser: () => void;
  /** A share is about to cover the app: the open note writes what it holds, a composing word included (AC-20). */
  onCover: () => void;
}) {
  const [share, setShare] = useState<ShareDto | null>(null);
  const [loaded, setLoaded] = useState<{ for: string; context: CaptureContextDto } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  /** M2's `Choose a vault`: the message is hidden and the chooser shown. */
  const [choosing, setChoosing] = useState(false);
  /** A save or a discard is running: no second one, no draft write and no new share meanwhile. */
  const busy = useRef(false);
  const asked = useRef(0);
  const shown = useRef<string | null>(null);
  const latest = useRef(form);
  latest.current = form;

  const show = (next: ShareDto | null) => {
    if (next && next.id !== shown.current) {
      // §9.1: a composing word and a typed property value are committed before anything covers them.
      commitFocusedProperty();
      onCover();
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    shown.current = next?.id ?? null;
    setShare(next);
  };

  const showRef = useRef(show);
  showRef.current = show;
  const ask = useCallback(async () => {
    const n = ++asked.current;
    const next = await shareIpc.current().catch(() => undefined);
    if (next === undefined || n !== asked.current || busy.current) return;
    showRef.current(next);
  }, []);

  const storeDraft = () => {
    const f = latest.current;
    if (f && !busy.current) void shareIpc.draftSet(f.id, draftOf(f.values)).catch(() => {});
  };

  // §6: subscribe first, then ask; ask again on each push and when the page becomes visible. §9.3: the draft is stored
  // when the page becomes hidden.
  useEffect(() => {
    const off = onShare(() => void ask());
    const visibility = () => { if (document.visibilityState === 'visible') void ask(); else storeDraft(); };
    document.addEventListener('visibilitychange', visibility);
    return () => { off(); document.removeEventListener('visibilitychange', visibility); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startKey = `${start?.state ?? ''}:${start?.state === 'open' ? start.vault.path : ''}`;
  useEffect(() => {
    if (start?.state === 'open') setChoosing(false);
    void ask();
  }, [startKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const chooserWas = useRef(chooserOpen);
  useEffect(() => {
    if (chooserWas.current && !chooserOpen) setChoosing(false);
    chooserWas.current = chooserOpen;
  }, [chooserOpen]);
  // §10.3: under any layer of the chooser, so Back returns to M2.
  useEffect(() => {
    if (!choosing || syncSetup) return undefined;
    return pushLayer(() => { setChoosing(false); onCloseChooser(); });
  }, [choosing, syncSetup]); // eslint-disable-line react-hooks/exhaustive-deps

  // §9.2: what is shown for the current share, first match.
  const state = share ? shareState(share) : null;
  const mode = !share || !state ? null
    : state.kind === 'nothing' ? 'm1'
    : !start || start.state === 'opening' ? null
    : start.state === 'needsAccess' && start.path ? 'm3'
    : start.state !== 'open' || share.vaultMissing ? 'm2'
    : 'sheet';

  // Without the phone frame (the start screens) the page has no Back handler yet: the layers need it.
  useEffect(() => { if (mode) setBackHandler(systemBack); }, [mode]);

  const contextKey = mode === 'sheet' ? `${share!.id}|${startKey}` : null;
  const readContext = async (key: string) => {
    const context = await captureIpc.context().catch(() => null);
    if (context?.vault) setLoaded({ for: key, context });
    return !!context?.vault;
  };
  useEffect(() => {
    if (!contextKey) return undefined;
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const read = async () => { if (!(await readContext(contextKey)) && live) again = setTimeout(() => void read(), 500); };
    void read();
    return () => { live = false; clearTimeout(again); };
  }, [contextKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const context = loaded && loaded.for === contextKey ? loaded.context : null;

  useEffect(() => {
    if (share && context && form?.id !== share.id) setForm({ id: share.id, values: firstValues(share, context), failed: false });
  }, [share?.id, context, form?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // §9.3: 500 ms after the last change.
  const edited = useRef<ShareValues | null>(null);
  useEffect(() => {
    if (!form || edited.current !== form.values) return undefined;
    const h = setTimeout(storeDraft, 500);
    return () => clearTimeout(h);
  }, [form?.values]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (patch: Partial<ShareValues>) => {
    const f = latest.current;
    if (!f || busy.current) return;
    const values = { ...f.values, ...patch };
    edited.current = values;
    latest.current = { ...f, values };
    setForm(latest.current);
  };

  /** After a save or a discard: `share_done`, then the next share (§9.2; AC-39, AC-40). */
  const advance = async (saved: boolean) => {
    await shareIpc.done(saved).catch(() => {});
    const next = await shareIpc.current().catch(() => null);
    asked.current++;
    busy.current = false;
    setSaving(false);
    setForm(null);
    show(next);
    void ask(); // a push that came while busy
  };

  const discard = async () => {
    if (busy.current || !share) return;
    busy.current = true;
    try {
      await shareIpc.discard(share.id);
    } catch (e) {
      if (kindOf(e) !== 'NotFound') { busy.current = false; return; } // §7.4: the entry stays
    }
    await advance(false);
  };

  const types = orderedTypes(context?.types ?? []);
  const values = form && share && form.id === share.id ? form.values : null;
  const def: CaptureTypeDto | undefined = types.find((x) => x.key === values?.type) ?? types.find((x) => x.key === context?.defaultType) ?? types[0];
  const listed = values && state ? state.files.filter((f) => !values.removed.includes(f.index)) : [];

  const save = async () => {
    const v = latest.current?.values;
    if (busy.current || !share || !v || !context?.vault || !def || !shareCanSave(v.title, v.text, listed.length)) return;
    busy.current = true;
    setSaving(true);
    try {
      await shareIpc.draftSet(share.id, draftOf({ ...v, type: def.key })).catch(() => {});
      // D-3216 (AP-SH30): the links lead from the new note's folder, as in Quick Capture.
      const note = `${def.folder ? `${def.folder.replace(/\/+$/, '')}/` : ''}x.md`;
      let refused: unknown = null;
      const body = await standardizeWith(note, shareBody(v.text), (targets) => captureIpc.links(note, targets).catch((e: unknown) => { refused = e ?? true; throw e; }), false);
      if (refused) throw refused;
      const bytes = shareNote({
        type: { key: def.key, review: def.review, attributes: def.attributes.map((a) => ({ key: a.key, type: a.type, default: a.default ?? undefined, options: a.options })) },
        title: v.title,
        text: v.text,
        tags: v.tags,
        template: def.templateHead,
        now: localIso(Date.now()),
        newId: () => v.noteId,
        body,
      });
      await captureIpc.create(context.vault.id, def.key, v.title.trim(), bytes, [], { id: share.id, files: listed.map((f) => f.index) });
    } catch (e) {
      if (kindOf(e) === 'VaultChanged' && contextKey) await readContext(contextKey);
      busy.current = false;
      setSaving(false);
      setForm((f) => (f ? { ...f, failed: true } : f));
      return;
    }
    await advance(true);
  };

  if (!share || !state || !mode) return null;
  if (mode === 'm1') return <ShareMessage key={`${share.id}-m1`} kind="m1" refused={state.refused} onCancel={() => void discard()} />;
  if (mode === 'm2') {
    if (choosing) return null;
    return <ShareMessage key={`${share.id}-m2`} kind="m2" onCancel={() => void discard()} onAct={() => { setChoosing(true); onChooseVault(); }} />;
  }
  if (mode === 'm3') {
    return <ShareMessage key={`${share.id}-m3`} kind="m3" path={start?.state === 'needsAccess' ? start.path : undefined}
      onCancel={() => void discard()} onAct={() => void ipc.storageAccessSettings().catch(() => {})} />;
  }
  if (!values || !context?.vault || !def) return null;
  return (
    <ShareSheet key={share.id} shareId={share.id} vault={context.vault.name} types={types} type={def} tags={context.tags}
      values={values} files={listed} refused={state.refused} saving={saving} failed={form!.failed}
      onChange={change} onSave={() => void save()} onCancel={() => void discard()} />
  );
}
