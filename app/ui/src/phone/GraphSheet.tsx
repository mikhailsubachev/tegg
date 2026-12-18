// Slice AND-5a (docs/contracts/android-graph.md §9; FR-GRP-06 AC-13…AC-16; D-3007, D-3019…D-3021): the phone graph's
// preview sheet. Not modal: the canvas above stays drawn and takes taps. Its body is slice P's preview body, inert (a tap
// inside opens nothing); `Center graph here` and `Open` act on the selected node. System Back closes it (an AND-2 layer).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { events } from '../ipc/client';
import { typeNameOf } from '../links/icons';
import { connectionPhrase, displayTitle, type ModelNode } from '../graph/graphModel';
import type { GraphResultDto } from '../graph/types';
import { relationNames, targetOf } from '../graph/viewState';
import { chipTypes } from '../links/icons';
import { forgetPreviewCaches, loadPreview, type PreviewModel } from '../preview/load';
import { PreviewBody } from '../preview/PreviewBody';
import { HeaderIcon, plainTitle, previewTitle } from '../preview/PreviewContent';
import { pushLayer } from './back';

const nfc = (s: string) => s.normalize('NFC');

export type GraphSheetProps = {
  node: ModelNode;
  result: GraphResultDto;
  /** A change of this number moves the focus to the sheet's `h2` (a selection by activation, FR-UX-08 AC-40). */
  focusSeq: number;
  onOpen: () => void;
  onCentre: () => void;
  /** Slice VG: the vault graph's sheet (`Local graph` instead of `Center graph here`). */
  vault?: boolean;
  /** Back (or a layer close): the selection is cleared. */
  onClose: () => void;
  /** The sheet's element, for the zoom group and the lift (D-3019). */
  boxRef: React.RefObject<HTMLElement | null>;
  /** The sheet's height changed. */
  onHeight: (h: number) => void;
};

export function GraphSheet(p: GraphSheetProps) {
  const target = targetOf(p.node.node);
  const targetKey = `${target.kind}\n${target.kind === 'tag' ? target.key ?? '' : nfc(target.path)}`;
  const [model, setModel] = useState<{ key: string; m: PreviewModel } | null>(null);
  const [reload, setReload] = useState(0);
  const body = useRef<HTMLElement | null>(null);
  const head = useRef<HTMLHeadingElement | null>(null);
  const close = useRef(p.onClose);
  close.current = p.onClose;

  // The model: slice P's `loadPreview` (`embed_load`) or `loadTag`; a live change reloads it in place (AC-16).
  useEffect(() => {
    const ctl = new AbortController();
    loadPreview(target, ctl.signal, (k) => t(k)).then((m) => { if (!ctl.signal.aborted) setModel({ key: targetKey, m }); }, () => {});
    return () => ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, reload]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = events.changed((c) => {
      const paths = (c?.paths ?? []).map(nfc);
      const mine = target.kind === 'note' ? nfc(target.path) : null;
      if (!(target.kind === 'tag' || paths.some((x) => x === mine || x.startsWith('.tegg/types/')))) return;
      forgetPreviewCaches();
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setReload((n) => n + 1), 150);
    });
    return () => { if (timer) clearTimeout(timer); void off.then((f) => f()).catch(() => {}); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  // RA29: an AND-2 layer while shown; Back closes the sheet and clears the selection.
  useEffect(() => pushLayer(() => close.current()), []);

  // D-3020: links, chips and images inside are drawn but open nothing.
  useEffect(() => {
    const box = p.boxRef.current;
    if (!box) return;
    const stop = (e: Event) => {
      const el = e.target as Element | null;
      if (!el?.closest?.('[data-sheet-body], .graph-sheet-head')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    box.addEventListener('click', stop, true);
    return () => box.removeEventListener('click', stop, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The height drives the zoom group's place and the lift (D-3019).
  useLayoutEffect(() => {
    const box = p.boxRef.current;
    if (!box) return;
    const report = () => p.onHeight(box.getBoundingClientRect().height);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(box);
    return () => { ro.disconnect(); p.onHeight(0); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (p.focusSeq > 0) head.current?.focus({ preventScroll: true });
  }, [p.focusSeq]);

  const m = model?.key === targetKey ? model.m : null;
  const n = p.node.node;
  const title = m ? previewTitle(m, target) : displayTitle(n);
  const first = t('graph.preview.connections', { type: typeNameOf(n.typeKey), count: n.degree });
  const second = connectionPhrase(n, p.result, relationNames(chipTypes()));
  const centreOff = p.node.centre || !n.path;
  const openOff = m?.state === 'gone';
  return (
    <aside ref={p.boxRef as React.RefObject<HTMLElement>} role="complementary" className="graph-sheet" aria-label={t('graph.preview.label')} data-graph-sheet="">
      <header className="graph-sheet-head">
        {m ? <HeaderIcon m={m} /> : <span className="preview-icon" aria-hidden="true" />}
        <div className="graph-sheet-titles">
          <h2 ref={head} tabIndex={-1} data-user-content>{title}</h2>
          <p data-sheet-line="1">{first}</p>
          {second && <p data-sheet-line="2" data-user-content>{second}</p>}
        </div>
      </header>
      <article ref={body as React.RefObject<HTMLElement>} className="graph-sheet-body preview-body" data-sheet-body=""
        aria-label={t('preview.content', { title: m ? plainTitle(m, target) : displayTitle(n) })}>
        {m && <PreviewBody model={m} target={target} scrollToEmbedOf={null} scroller={body} />}
      </article>
      <footer className="graph-sheet-actions">
        {p.vault
          // Slice VG (R274, board D2): `Local graph` of the node; a virtual tag (no path) has none.
          ? (n.path && <button type="button" className="button" data-command="graph.localGraph" onClick={() => p.onCentre()}>{t('graphVault.localGraph')}</button>)
          : <button type="button" className="button" data-command="graph.recenter" aria-disabled={centreOff ? 'true' : undefined}
            onClick={() => { if (!centreOff) p.onCentre(); }}>{t('graph.centerHere')}</button>}
        <button type="button" className="button primary" data-command="phone.graph.open" aria-disabled={openOff ? 'true' : undefined}
          onClick={() => { if (!openOff) p.onOpen(); }}>{t('preview.openShort')}</button>
      </footer>
    </aside>
  );
}
