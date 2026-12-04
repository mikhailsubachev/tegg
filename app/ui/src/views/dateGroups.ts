// Part five §50, §51 (docs/contracts/v1-views.md; ACs views.md part six, R239…R241; D-2678…D-2684): the words of a date
// grouping's headers and rows, and the TS twin of the core's date lanes for the fake core. Compile-only stubs: the
// slice builds them.
import type { GroupPerDto, LaneDto } from '../ipc/queries';

export type DateHeaderOpts = { today: string; weekStart: number };
export type DateHeader = { badge: string | null; text: string };

/** R240: a date lane's header words (`Today` badge and `Thu 19 Nov`, `9 – 15 Nov · week 46`, `October 2026`, `2025`). */
export function groupHeader(_lane: Pick<LaneDto, 'id' | 'value' | 'current'>, _per: GroupPerDto, _opts: DateHeaderOpts): DateHeader {
  throw new Error('dateGroups.groupHeader: not built yet');
}

/** R240, D-2684: a row's text in the grouping column: the time for Day on a date-time, else null (the cell's own text). */
export function rowDateText(_value: string, _per: GroupPerDto, _dateTime: boolean, _zone?: string): string | null {
  throw new Error('dateGroups.rowDateText: not built yet');
}

export type DateRow = { row: number; value: unknown };
export type DateEnv = { today: string; zone: string; weekStart: number };

/** §51: the TS twin of the core's `group_dates` (R240): lanes in order, the current period always, `none` last. */
export function dateLanes(_rows: readonly DateRow[], _per: GroupPerDto, _dateTime: boolean, _env: DateEnv, _ascending: boolean): LaneDto[] {
  throw new Error('dateGroups.dateLanes: not built yet');
}
