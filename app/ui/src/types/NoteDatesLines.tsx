// The two date lines of the note's `⋯` menu (FR-TYP-08 AC-19): the Mac's `More` and the phone's `More actions`.
import { t } from '../i18n/catalog';
import type { MenuEntry } from '../shell/Menu';
import { noteDateText, type NoteDates } from './noteDates';

export const NOTE_DATES_ID = 'note-dates';

/** A separator and the lines, or nothing when the note has neither date (or no file: `dates` null). */
export function noteDateEntries(dates: NoteDates | null): MenuEntry[] {
  if (!dates) return [];
  const now = Date.now();
  const lines = (['created', 'modified'] as const).flatMap((k) => { const text = noteDateText(dates[k], now); return text === null ? [] : [{ k, text }]; });
  if (!lines.length) return [];
  return [{ kind: 'separator' }, {
    kind: 'note', key: 'dates',
    content: (
      <div id={NOTE_DATES_ID} className="note-dates" data-note-dates="">
        {lines.map(({ k, text }) => (
          <div key={k} className="note-date" data-note-date={k}>
            <span>{t(`attr.${k}`)}</span>{' '}
            <span data-note-date-value="">{text}</span>
          </div>
        ))}
      </div>
    ),
  }];
}
