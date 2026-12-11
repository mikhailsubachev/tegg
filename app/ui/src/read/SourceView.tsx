// Source view: the file's text, read-only, with line numbers (FR-EDT-10, D-146, D-158; ms3-shell §11.3). Links,
// tags and URLs are plain text here. A final newline gives no empty last line; the gutter is aria-hidden and
// excluded from selection.
import { Fragment } from 'react';
import { isPhone } from '../phone/layout';
import { t } from '../i18n/catalog';
import type { FrontmatterWarning } from './warning';

export function sourceLines(text: string): string[] {
  const lines = text.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function WarningBanner({ warning }: { warning: FrontmatterWarning }) {
  return (
    <div role="alert" className="fm-warning">
      {t(warning.kind === 'notClosed' ? 'warn.notClosed' : 'warn.invalidYaml', { line: warning.line })}
    </div>
  );
}

export function SourceView({ text, warning }: { text: string; warning?: FrontmatterWarning | null }) {
  const lines = sourceLines(text);
  return (
    <div className="source-view-wrap">
      {warning && <WarningBanner warning={warning} />}
      {/* Slice OL (CP-9, D-1636): Esc, ⌘J and Tab in the outline give the focus back to this section. */}
      <section className="source-view" aria-label={t('note.source')} tabIndex={-1} data-user-content>
        {/* Slice OL (outline.md FR-EDT-11 AC-12): the line element holds only its text; the gutter is its previous
            sibling, so the outline's jump and flash act on the line itself. */}
        {/* Slice AND-2 (android-phone §9.1): on the phone the file's text as it is, in one block. */}
        {/* Slice AND-6 (android-note-tabs §5.3; FR-EDT-11 AC-25): each line an inline `.source-line` so the Outline
            tab's jump and flash act on it; the text stays exactly the file's. */}
        {isPhone() ? (
          <pre className="source-text phone-source">
            {text.split('\n').map((l, i, all) => (
              <Fragment key={i}><span className="source-line" data-line={i + 1}>{l}</span>{i < all.length - 1 ? '\n' : null}</Fragment>
            ))}
          </pre>
        ) : lines.map((l, i) => (
          <div key={i} className="source-row">
            <span className="source-gutter" aria-hidden="true">{i + 1}</span>
            <div className="source-line" data-line={i + 1}><span className="source-text">{l}</span></div>
          </div>
        ))}
      </section>
    </div>
  );
}
