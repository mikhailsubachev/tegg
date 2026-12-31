// D-3606 (docs/contracts/ms6-trash-media.md §13): the frame of a PDF's pages, with the message while there are none.
import type { ReactNode } from 'react';
import { t } from '../i18n/catalog';

export type PdfState = 'loading' | 'ready' | 'failed' | 'locked';

export function PdfRegion({ title, state, children }: { title: string; state: PdfState; children?: ReactNode }) {
  return (
    <section className="pdf-pages" aria-label={t('media.pdf.label', { title })} data-pdf-state={state}>
      {state === 'ready' ? children : <p role="status" className="muted">{t(`media.pdf.${state}`)}</p>}
    </section>
  );
}
