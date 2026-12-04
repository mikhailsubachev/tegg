// Part five §50, §51 (docs/contracts/v1-views.md; ACs views.md part six, R239…R241; D-2678…D-2684): the words of a date
// grouping's headers and rows, and the TS twin of the core's date lanes for the fake core. Dates are `YYYY-MM-DD`
// calendar days (FR-FMT-11); a date-time is read as its local date in the zone (D-104). Month and weekday names come
// from the UI language (`en-GB`), never from the region (NFR-OTH-02 AC-30); short names are the first three letters of
// the long ones, so every engine reads `Sep` (some ICU versions write `Sept` for en-GB).
import { addDays } from '@tegg/doc';
import { t } from '../i18n/catalog';
import type { GroupPerDto, LaneCardDto, LaneDto } from '../ipc/queries';
import { dateOf } from '../queries/board/period';

export type DateHeaderOpts = { today: string; weekStart: number };
export type DateHeader = { badge: string | null; text: string };

const UI = 'en-GB';

function ymd(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y!, m!, d!];
}
const utc = (date: string) => { const [y, m, d] = ymd(date); return Date.UTC(y, m - 1, d); };
/** `Date.getDay` numbering (0 = Sunday … 6 = Saturday). */
const dayOfWeek = (date: string) => new Date(utc(date)).getUTCDay();

const monthLong = (date: string) => new Intl.DateTimeFormat(UI, { month: 'long', timeZone: 'UTC' }).format(utc(date));
const monthShort = (date: string) => monthLong(date).slice(0, 3);
const weekdayShort = (date: string) => new Intl.DateTimeFormat(UI, { weekday: 'long', timeZone: 'UTC' }).format(utc(date)).slice(0, 3);
const dayNum = (date: string) => String(ymd(date)[2]);
const yearOf = (date: string) => ymd(date)[0];

/** The ISO 8601 week number of a date. */
export function isoWeek(date: string): number {
  const dow = (dayOfWeek(date) + 6) % 7; // Monday 0 … Sunday 6
  const thursday = addDays(date, 3 - dow);
  const jan1 = `${yearOf(thursday)}-01-01`;
  return Math.floor(Math.round((utc(thursday) - utc(jan1)) / 86_400_000) / 7) + 1;
}

/** R240 (D-2680): the first day of the period holding `date`. `weekStart` is 1 (Monday) … 7 (Sunday), as the query env. */
export function periodStart(date: string, per: GroupPerDto, weekStart: number): string {
  switch (per) {
    case 'day': return date;
    case 'week': return addDays(date, -((((dayOfWeek(date) - weekStart) % 7) + 7) % 7));
    case 'month': return `${date.slice(0, 7)}-01`;
    case 'year': return `${date.slice(0, 4)}-01-01`;
  }
}

/** R240: a lane id: `day:YYYY-MM-DD`, `week:<first day>`, `month:YYYY-MM`, `year:YYYY`. */
export function periodId(start: string, per: GroupPerDto): string {
  switch (per) {
    case 'day': case 'week': return `${per}:${start}`;
    case 'month': return `month:${start.slice(0, 7)}`;
    case 'year': return `year:${start.slice(0, 4)}`;
  }
}

/** A lane's first day from its `value`, else from its id. */
function startOf(lane: Pick<LaneDto, 'id' | 'value'>): string | null {
  if (lane.value && /^\d{4}-\d{2}-\d{2}$/.test(lane.value)) return lane.value;
  const m = /^(day|week|month|year):(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(lane.id);
  if (!m) return null;
  return `${m[2]}-${m[3] ?? '01'}-${m[4] ?? '01'}`;
}

/** R240: a lane's header words (`Today` badge and `Thu 19 Nov`, `9 – 15 Nov · week 46`, `October 2026`, `2025`). */
export function groupHeader(lane: Pick<LaneDto, 'id' | 'value' | 'current'>, per: GroupPerDto, opts: DateHeaderOpts): DateHeader {
  const start = startOf(lane);
  if (!start) return { badge: null, text: lane.value ?? lane.id };
  const current = !!lane.current;
  const badge = current ? t(`group.badge.${per}`) : null;
  const thisYear = yearOf(opts.today);
  switch (per) {
    case 'day': {
      const y = yearOf(start) !== thisYear ? ` ${yearOf(start)}` : '';
      return { badge, text: `${weekdayShort(start)} ${dayNum(start)} ${monthShort(start)}${y}` };
    }
    case 'week': {
      const end = addDays(start, 6);
      let range: string;
      if (yearOf(start) !== yearOf(end)) range = `${dayNum(start)} ${monthShort(start)} ${yearOf(start)} – ${dayNum(end)} ${monthShort(end)} ${yearOf(end)}`;
      else {
        const left = start.slice(0, 7) === end.slice(0, 7) ? dayNum(start) : `${dayNum(start)} ${monthShort(start)}`;
        range = `${left} – ${dayNum(end)} ${monthShort(end)}${yearOf(start) !== thisYear ? ` ${yearOf(start)}` : ''}`;
      }
      if (current) return { badge, text: range };
      // AP-2134 (D-2684): a Sunday-start week takes the ISO number of its Monday.
      const monday = addDays(start, (8 - dayOfWeek(start)) % 7);
      return { badge, text: `${range} · ${t('group.weekNumber', { n: isoWeek(monday) })}` };
    }
    case 'month': return { badge, text: `${monthLong(start)} ${yearOf(start)}` };
    case 'year': return { badge, text: String(yearOf(start)) };
  }
}

/** R240, D-2684: a row's text in the grouping column: the time for Day on a date-time, else null (the cell's own text). */
export function rowDateText(value: string, per: GroupPerDto, dateTime: boolean, zone?: string): string | null {
  if (per !== 'day' || !dateTime) return null;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return null;
  return new Intl.DateTimeFormat(UI, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone || undefined }).format(ms);
}

export type DateRow = { row: number; value: unknown };
export type DateEnv = { today: string; zone: string; weekStart: number };

/** §51: the TS twin of the core's `group_dates` (R240): lanes in order, the current period always, `none` last. */
export function dateLanes(rows: readonly DateRow[], per: GroupPerDto, dateTime: boolean, env: DateEnv, ascending: boolean): LaneDto[] {
  const lane = (id: string, value: string | null, kind: 'date' | 'none', current: boolean): LaneDto => ({
    id, kind, value, label: '', color: null, target: null, excluded: false, dropTarget: false, cards: [], days: [], doneWithin: null, current,
  });
  const card = (r: DateRow): LaneCardDto => ({ row: r.row, raw: [] });
  const byStart = new Map<string, LaneDto>();
  const curStart = periodStart(env.today, per, env.weekStart);
  byStart.set(curStart, lane(periodId(curStart, per), curStart, 'date', true));
  const none = lane('none', null, 'none', false);
  for (const r of rows) {
    const d = dateOf(r.value, dateTime ? 'dateTime' : 'date', env.zone);
    if (!d) { none.cards.push(card(r)); continue; }
    const s = periodStart(d, per, env.weekStart);
    let l = byStart.get(s);
    if (!l) { l = lane(periodId(s, per), s, 'date', false); byStart.set(s, l); }
    l.cards.push(card(r));
  }
  const starts = [...byStart.keys()].sort();
  if (!ascending) starts.reverse();
  const out = starts.map((s) => byStart.get(s)!);
  if (none.cards.length) out.push(none);
  return out;
}
