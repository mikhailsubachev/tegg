// D-3606 (docs/contracts/ms6-trash-media.md §13; FR-ATT-02 AC-1…AC-6): the pages of a vault PDF, on its object page. A
// chunk of its own (`MediaObjectView` loads it with the first PDF page).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { isPhone } from '../phone/layout';
import { Icon } from '../shell/Icon';
import { openPdf, type PdfFailure } from './pdf';
import { drawnRange, pageAt, placePages, ZOOMS } from './pdfLayout';
import { PdfRegion } from './PdfRegion';

/** The most pixels one page's drawing has: a phone's web view has less memory. */
const maxPixels = () => (isPhone() ? 8_000_000 : 16_000_000);

type Shown = { doc: PDFDocumentProxy; ratios: number[] };

function PdfPage({ doc, page, count, top, width, height, drawn, onDrawn }: {
  doc: PDFDocumentProxy; page: number; count: number; top: number; width: number; height: number; drawn: boolean; onDrawn: (page: number) => void;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!drawn) return;
    const el = host.current;
    // Let go: the drawing, and what pdf.js keeps of the page (its pictures), or a long PDF fills a phone's memory.
    return () => {
      for (const c of el?.querySelectorAll('canvas') ?? []) { c.width = 0; c.height = 0; }
      el?.replaceChildren();
      void doc.getPage(page).then((p) => { p.cleanup(); }).catch(() => {});
    };
  }, [doc, page, drawn]);
  useEffect(() => {
    if (!drawn || width <= 0) return;
    let live = true;
    let stop = () => {};
    void (async () => {
      const p = await doc.getPage(page);
      if (!live) return;
      const scale = Math.min(window.devicePixelRatio || 1, Math.sqrt(maxPixels() / (width * height)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const task = p.render({ canvas, viewport: p.getViewport({ scale: canvas.width / p.getViewport({ scale: 1 }).width }) });
      stop = () => task.cancel();
      await task.promise;
      if (!live) return;
      // The old drawing stays, stretched, until the new one is ready.
      host.current?.replaceChildren(canvas);
      onDrawn(page);
    })().catch(() => {}); // cancelled, or a damaged page: it stays empty
    return () => { live = false; stop(); };
  }, [doc, page, width, height, drawn, onDrawn]);
  return <div ref={host} className="pdf-page" role="img" aria-label={t('media.pdf.page', { page: String(page), count: String(count) })} data-page={page} style={{ top, width, height }} />;
}

export default function PdfPages({ path, title }: { path: string; title: string }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [failure, setFailure] = useState<PdfFailure | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    setShown(null);
    setFailure(null);
    void (async () => {
      try {
        const doc = await openPdf(path, ctl.signal);
        // A page that can't be read stays empty, in A4's proportions.
        const ratios = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1).then((p) => { const v = p.getViewport({ scale: 1 }); return v.height / v.width; }).catch(() => Math.SQRT2)));
        if (!ctl.signal.aborted) setShown({ doc, ratios });
      } catch (e) {
        if (!ctl.signal.aborted) setFailure(e === 'locked' ? 'locked' : 'failed');
      }
    })();
    return () => ctl.abort();
  }, [path]);
  if (!shown) return <PdfRegion title={title} state={failure ?? 'loading'} />;
  return <PdfScroller key={path} path={path} title={title} {...shown} />;
}

function PdfScroller({ path, title, doc, ratios }: Shown & { path: string; title: string }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  const [step, setStep] = useState(0);
  const [top, setTop] = useState(0);
  const width = view.width * ZOOMS[step];
  const boxes = useMemo(() => placePages(ratios, width), [ratios, width]);
  const last = boxes[boxes.length - 1];
  /** What was in the middle of the box, to put back there when the pages change size. */
  const middle = useRef({ page: 0, part: 0, x: 0.5 });

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setView((v) => (v.width === el.clientWidth && v.height === el.clientHeight ? v : { width: el.clientWidth, height: el.clientHeight }));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  const before = useRef(width);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || before.current === width) return;
    const first = before.current === 0;
    before.current = width;
    if (first) return;
    const { page, part, x } = middle.current;
    el.scrollTop = boxes[page].top + part * boxes[page].height - el.clientHeight / 2;
    el.scrollLeft = x * width - el.clientWidth / 2;
    setTop(el.scrollTop);
  }, [boxes, width]);

  const remember = (el: HTMLElement) => {
    middle.current = { ...pageAt(boxes, el.scrollTop + el.clientHeight / 2), x: (el.scrollLeft + el.clientWidth / 2) / width };
  };
  const zoom = (by: 1 | -1) => {
    if (scroller.current) remember(scroller.current);
    setStep((s) => Math.min(ZOOMS.length - 1, Math.max(0, s + by)));
  };

  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    setTop(el.scrollTop);
    // While the box has a new width and the pages don't yet, the browser may have moved them: that isn't the user's place.
    if (el.clientWidth !== view.width || width <= 0) return;
    if (el.scrollTop <= 0) middle.current = { page: 0, part: 0, x: 0.5 };
    else remember(el);
  };

  const marked = useRef(false);
  const onDrawn = useCallback((page: number) => {
    if (page !== 1 || marked.current) return;
    marked.current = true;
    void ipc.perfMark(`pdf-ready:${path.normalize('NFC')}`).catch(() => {});
  }, [path]);

  const [from, to] = drawnRange(boxes, top, view.height);
  return (
    <PdfRegion title={title} state="ready">
      <div className="pdf-zoom">
        <button type="button" className="icon-button" aria-label={t('media.pdf.zoomOut')} title={t('media.pdf.zoomOut')} data-command="media.pdf.zoomOut" disabled={step === 0} onClick={() => zoom(-1)}><Icon name="minus" /></button>
        <button type="button" className="icon-button" aria-label={t('media.pdf.zoomIn')} title={t('media.pdf.zoomIn')} data-command="media.pdf.zoomIn" disabled={step === ZOOMS.length - 1} onClick={() => zoom(1)}><Icon name="plus" /></button>
      </div>
      <div ref={scroller} className="pdf-scroll" tabIndex={0} onScroll={onScroll}>
        <div className="pdf-sheet" style={{ width, height: last ? last.top + last.height : 0 }}>
          {width > 0 && boxes.map((b, i) => (
            <PdfPage key={i} doc={doc} page={i + 1} count={boxes.length} top={b.top} width={width} height={b.height} drawn={i >= from && i <= to} onDrawn={onDrawn} />
          ))}
        </div>
      </div>
    </PdfRegion>
  );
}
