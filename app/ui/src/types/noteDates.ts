// Created and Modified at the end of the note's `⋯` menu (slice NH; FR-TYP-08 AC-19, D-3304; docs/contracts/note-header.md §2.3).
import { t } from '../i18n/catalog';
import { dateTimeSetting, formatTime } from '../i18n/dates';
import { formatDateTime } from '../read/PropertiesStrip';
import { appZone, localDate } from '../zone';
import { rawText } from './util';

export type NoteDates = { created: unknown; modified: unknown };

/** The value a line shows: `Today, <time>` on the current day in the app's zone, else the date and time by the Date &
 *  time setting; a value that isn't a date-time as written; null: no line. */
export function noteDateText(raw: unknown, now: number): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const ms = typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) ? Date.parse(raw) : NaN;
  if (Number.isNaN(ms)) return rawText(raw);
  if (localDate(ms) === localDate(now)) return t('date.todayAt', { time: formatTime(ms, dateTimeSetting(), appZone()) });
  return formatDateTime(raw as string);
}
