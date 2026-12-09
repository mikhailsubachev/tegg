// Slice Q3: the pure display and grouping model (docs/contracts/v1-views.md §40.1 `views/display.ts`; R220…R226;
// D-2172…D-2209). A usage (a view tab, a reference block) has its own `view`, `group_by`, `lanes`, `lane_order` and
// `widths` over the query file's defaults; `query/<name>` shows the defaults; `All <plural>` keeps its display and
// grouping on this Mac (D-2178). Effective values come from the run (`QueryResultDto.usage`, else `def`); the core
// groups for every display (`QueryResultDto.group`), the UI only decides what to draw and what a change writes.
import { t } from '../i18n/catalog';
import type { AllViewDto, TypeDto, UiStateDto } from '../ipc/types';
import type { GroupingDto, GroupPerDto, LaneDto, LaneKindDto, LanesDto, QueryDefDto, QueryResultDto, QueryViewKind, SortDto, UsageRunDto } from '../ipc/queries';
import { laneMovable, laneOrderAfterDrop } from '../queries/board/model';
import { sortKeyName } from '../queries/SortPopover';
import { clampWidth } from '../tables/widths';
import { effectiveColumns } from '../types/columns';
import { groupByChoices, periodChoices } from './model';

export type Display = QueryViewKind;
/** Part five §50: `per` is the period of a date grouping (null: not a date, or Schedule with `period`). */
export type Grouping = { key: string; period: boolean; per?: GroupPerDto | null } | null;
/** Part five §50: `date` marks a date attribute listed under `Dates`. */
export type GroupChoice = { id: string; key: string | null; period: boolean; per?: GroupPerDto | null; date?: boolean };
export type GroupView = {
  id: string; kind: LaneKindDto; label: string; value: string | null; color: string | null; target: string | null;
  count: number; rows: number[]; grip: boolean;
  /** Part five (D-2682): the current period of a date grouping, drawn also with 0 rows. */
  current: boolean;
};
export type OwnState = 'own' | 'broken' | null;
type RunLike = Pick<QueryResultDto, 'def' | 'usage'> & Partial<Pick<QueryResultDto, 'group' | 'broken'>>;

const nfc = (s: string) => s.normalize('NFC');
/** `board` (0.6.0) reads as `wall` (D-2179); slice GR-2: `graph` (case-sensitive, AR-07 AC-13; §52.1). */
export const asDisplay = (v: string | null | undefined): Display => (v === 'table' || v === 'list' || v === 'graph' ? v : v === 'wall' || v === 'board' ? 'wall' : 'list');
const asLanes = (v: string | null | undefined): LanesDto => (v === 'rows' || v === 'horizontal' ? 'rows' : 'columns');

/** R220: the usage's effective display, else the query file's. */
export function effectiveDisplay(r: RunLike): Display {
  if (r.usage) return asDisplay(r.usage.view);
  return asDisplay(r.def?.view);
}

/** R220: the effective grouping (null: not grouped). */
export function effectiveGrouping(r: RunLike): Grouping {
  const u = r.usage;
  const src = u ? { groupBy: u.groupBy, groupPeriod: u.groupPeriod, groupPer: u.groupPer } : r.def;
  if (!src || !src.groupBy) return null;
  const period = !!src.groupPeriod;
  // Part five §50 (D-2679): a plain date key reads as per month; the run's date grouping says so.
  const runPer = r.group && r.group.kind === 'date' ? (r.group.per ?? 'month') : null;
  const per = period ? null : (src.groupPer ?? runPer ?? null);
  return per ? { key: nfc(src.groupBy), period, per } : { key: nfc(src.groupBy), period };
}

/** The grouping a query def sets (the query page, a live preview); `group` (the run's) gives a plain date key its month. */
export function defGrouping(d: Pick<QueryDefDto, 'groupBy' | 'groupPeriod' | 'groupPer'> | null | undefined, group?: GroupingDto | null): Grouping {
  if (!d || !d.groupBy) return null;
  const key = nfc(d.groupBy);
  const period = !!d.groupPeriod;
  const runPer = group && group.kind === 'date' && nfc(group.key) === key ? (group.per ?? 'month') : null;
  const per = period ? null : (d.groupPer ?? runPer ?? null);
  return per ? { key, period, per } : { key, period };
}

/** Two groupings name the same grouping (key, Schedule, period). */
export function sameGrouping(a: Grouping, b: Grouping): boolean {
  if (!a || !b) return a === b;
  return nfc(a.key) === nfc(b.key) && a.period === b.period && (a.period || (a.per ?? null) === (b.per ?? null));
}

/** The Group menu's checked choice id for a grouping (R239: a date's entry under `Dates`). */
export function checkedChoiceId(g: Grouping, choices: readonly GroupChoice[]): string {
  if (!g) return 'none';
  const k = nfc(g.key);
  const date = choices.find((c) => c.date && c.key !== null && nfc(c.key) === k);
  return date ? date.id : k;
}

/** Part five §50: a date grouping (Day…Year) as opposed to Schedule or an attribute grouping. */
export function isDateGrouping(g: Grouping): g is { key: string; period: boolean; per: GroupPerDto } {
  return !!g && !g.period && !!g.per;
}

/** Grouped: a valid effective grouping the core resolved (`group` is Some, §41.2). */
export function isGrouped(r: RunLike): boolean {
  return effectiveGrouping(r) !== null && (r.group === undefined || r.group !== null);
}

export function effectiveLanes(r: RunLike): LanesDto {
  return asLanes(r.usage ? r.usage.lanes : r.def?.lanes);
}

export function effectiveLaneOrder(r: RunLike): string[] | null {
  return r.usage ? r.usage.laneOrder : (r.def?.laneOrder ?? null);
}

/** A usage's own valid widths; none on `query/<name>` (machine-local there). */
export function effectiveWidths(r: RunLike): [string, number][] {
  return r.usage ? [...(r.usage.widths ?? [])] : [];
}

const OWN_KEYS = { view: 'view', group: 'group_by', lanes: 'lanes', laneOrder: 'lane_order', widths: 'widths' } as const;
type OwnKey = keyof typeof OWN_KEYS;

/** Which of the five keys the usage has (own: valid; broken: present, unreadable); all null without a usage. */
export function ownKeys(r: RunLike): Record<OwnKey, OwnState> {
  const out = { view: null, group: null, lanes: null, laneOrder: null, widths: null } as Record<OwnKey, OwnState>;
  const u = r.usage;
  if (!u) return out;
  for (const k of Object.keys(OWN_KEYS) as OwnKey[]) {
    const v = (u.own as Record<string, unknown>)[k];
    if (v === 'broken') out[k] = 'broken';
    else if (v !== null && v !== undefined) out[k] = 'own';
    else if (u.broken.some((b) => b.key === OWN_KEYS[k])) out[k] = 'broken';
  }
  return out;
}

/** R223: the Group menu's choices: `None`, then the single type's Select, multi-select and relation attributes, `Tags`,
 *  each Date / Date-time attribute by period, `Created`, `Modified` by period; several types: `None`, `Tags`,
 *  `Created` and `Modified` by period. An attribute keyed `none` isn't listed (CP-37, D-2202). */
export function groupChoices(type: TypeDto | null | undefined, queryTypes: readonly string[]): GroupChoice[] {
  const out: GroupChoice[] = [{ id: 'none', key: null, period: false }];
  const one = queryTypes.length === 1 && !!type && nfc(queryTypes[0]!) === nfc(type.key);
  const keys = one ? groupByChoices(type) : ['tags'];
  const periods = one ? periodChoices(type) : ['created', 'modified'];
  for (const k of keys) if (k !== 'none') out.push({ id: k, key: k, period: false });
  // R239 (D-2683): each date is one entry under `Dates`; the period is picked in the `<Name> by` part.
  for (const k of periods) if (k !== 'none') out.push({ id: `date:${k}`, key: k, period: false, date: true });
  return out;
}

export const GROUP_PERS: readonly ('period' | GroupPerDto)[] = ['period', 'day', 'week', 'month', 'year'];

/** R239: the grouping a date choice writes: the current period carries over (D-2683), Schedule included, else month. */
export function dateChoiceGrouping(key: string, current: Grouping): { key: string; period: boolean; per: GroupPerDto | null } {
  if (current && current.period) return { key: nfc(key), period: true, per: null };
  return { key: nfc(key), period: false, per: current?.per ?? 'month' };
}

/** R239: the grouping a `<Name> by` radio writes. */
export function perChoiceGrouping(key: string, per: 'period' | GroupPerDto): { key: string; period: boolean; per: GroupPerDto | null } {
  return per === 'period' ? { key: nfc(key), period: true, per: null } : { key: nfc(key), period: false, per };
}

/** R239: the toolbar `Group` button's text and title for a Schedule or date grouping (null: not a date). */
export function groupButtonWords(g: Grouping, type: TypeDto | null | undefined): { text: string; title: string } | null {
  if (!g) return null;
  const name = sortKeyName(g.key, type).label;
  if (g.period) return { text: t('group.per.period'), title: t('group.scheduleTitle', { attribute: name }) };
  if (!g.per) return null;
  const word = t(`group.per.${g.per}`);
  return { text: word, title: t('group.perTitle', { attribute: name, period: word.toLowerCase() }) };
}

/** A choice's (or grouping's) name: `None`, an attribute's Name, `Tags`, `<Name> · Schedule`, `<Name> · <Period>` (R239). */
export function groupName(choice: { key: string | null; period: boolean; per?: GroupPerDto | null } | null, type: TypeDto | null | undefined): string {
  if (!choice || choice.key === null) return t('group.none');
  const name = sortKeyName(choice.key, type).label;
  if (choice.period) return t('group.nameSchedule', { attribute: name });
  return choice.per ? t('group.namePer', { attribute: name, period: t(`group.per.${choice.per}`) }) : name;
}

/** R225: the groups a grouped Table or List draws: the core's lanes with ≥ 1 row (D-2184), in group order; periods
 *  flat (the week lane's rows in `rows` order, D-2181); no grip on `none`, `done`, unknown-value and unresolved
 *  relation groups (the wall's rule, `laneMovable`; D-2218). */
export function groupModel(r: Pick<QueryResultDto, 'group'>, _display: Display): GroupView[] {
  const g = r.group;
  if (!g) return [];
  const out: GroupView[] = [];
  for (const l of g.lanes) {
    if (l.excluded) continue;
    const rows: number[] = [];
    for (const c of l.cards) if (!rows.includes(c.row)) rows.push(c.row);
    // D-2682: the current period is drawn also with 0 rows.
    if (rows.length === 0 && !l.current) continue;
    out.push({
      id: nfc(l.id), kind: l.kind, label: nfc(l.label), value: l.value === null ? null : nfc(l.value), color: l.color, target: l.target === null ? null : nfc(l.target),
      count: rows.length, rows, grip: laneMovable(l), current: !!l.current,
    });
  }
  return out;
}

const nfcLane = (l: LaneDto): LaneDto => ({ ...l, id: nfc(l.id), label: nfc(l.label), value: l.value === null ? null : nfc(l.value) });

/** The `lane_order` a group-header drop writes (= part one's `laneOrderAfterDrop`); null when nothing changes. */
export function laneOrderForGroupDrop(group: GroupingDto, laneId: string, beforeId: string | null): string[] | null {
  const g: GroupingDto = { ...group, lanes: group.lanes.map(nfcLane) };
  return laneOrderAfterDrop(g, nfc(laneId), beforeId === null ? null : nfc(beforeId));
}

/** `Reset lane order` on a usage (D-2192): `[]` when the query file has a `lane_order`, else null (remove the key). */
export function resetLaneOrderChange(r: Pick<QueryResultDto, 'def'>): string[] | null {
  return r.def && r.def.laneOrder !== null ? [] : null;
}

/** Applies to a List or Table without grouping (D-2189); never to a Graph (D-2860). */
export function limitApplies(display: Display, grouped: boolean): boolean {
  return !grouped && display !== 'wall' && display !== 'graph';
}

// R221's key order, then slice Q's rank for the shared keys.
const NOTICE_ORDER = ['view', 'group_by', 'lanes', 'lane_order', 'sort', 'columns', 'widths', 'title', 'types', 'match', 'filters', 'limit', 'done_lane'];

/** D-2194 (g): the usage's broken keys that the shown display uses, one each, in R221 order. `shown` is the display the
 *  place draws (slice GR-2, §52.1; default the effective one); a Graph uses `view` and `sort` and slice Q's own query
 *  keys, not `group_by`, `lanes`, `lane_order`, `done_lane`, `widths`, `columns` or `limit` (CP-2, D-2887). */
export function noticeKeys(r: RunLike, shown?: Display): string[] {
  const u = r.usage;
  if (!u) return [];
  const display = shown ?? effectiveDisplay(r);
  const grouped = isGrouped(r);
  const graphUses = (k: string) => !['group_by', 'lanes', 'lane_order', 'done_lane', 'widths', 'columns', 'limit'].includes(k);
  const uses = (k: string) => {
    if (display === 'graph') return graphUses(k);
    switch (k) {
      case 'view': case 'group_by': case 'sort': return true;
      case 'lanes': return grouped && display === 'wall';
      case 'lane_order': case 'done_lane': return grouped;
      case 'widths': return display === 'table';
      case 'columns': return display !== 'wall';
      case 'limit': return limitApplies(display, grouped);
      default: return true;
    }
  };
  const keys = [...new Set(u.broken.map((b) => b.key))].filter(uses);
  const rank = (k: string) => { const i = NOTICE_ORDER.indexOf(k); return i < 0 ? NOTICE_ORDER.length : i; };
  return keys.sort((a, b) => rank(a) - rank(b));
}

/** §33.2: where a usage's change goes (RT-2, D-2205). */
export function writeRoute(usage: UsageRunDto | { kind: 'tab' | 'block' } | null | 'all'): 'item' | 'fence' | 'query' | 'thisMac' {
  if (usage === 'all') return 'thisMac';
  if (!usage) return 'query';
  return usage.kind === 'tab' ? 'item' : 'fence';
}

/** Type settings › Views (D-2194 (b)): `Wall · by Status`, `Table`; a Graph is `Graph`, its grouping never named
 *  (D-2873). */
export function viewKindText(display: Display, attributeName: string | null): string {
  if (display === 'graph') return t('typeSettings.viewKindGraph');
  const d = t(`views.kind.${display}`);
  return attributeName ? t('typeSettings.viewKindBy', { display: d, attribute: attributeName }) : d;
}

/** D-2190, §41.6: the widths a resize writes: the own valid widths, else the 0.6.0 entry, else none; the change applied
 *  (only the changed width clamped); Title first, then the table's column order, then other stored keys. */
export function widthsToWrite(own: [string, number][] | null, legacy: Record<string, number> | null | undefined,
  change: { key: string; width: number }, order: readonly string[]): [string, number][] {
  const base: [string, number][] = own ? own.map(([k, w]) => [nfc(k), w]) : legacy ? Object.entries(legacy).filter(([, w]) => typeof w === 'number').map(([k, w]) => [nfc(k), w as number]) : [];
  const key = nfc(change.key);
  const map = new Map<string, number>();
  for (const [k, w] of base) if (!map.has(k)) map.set(k, w);
  map.set(key, clampWidth(key, change.width));
  return orderWidths(map, order, base.map(([k]) => k));
}

/** Pairs in R221's order: `title`, the column order, then the other keys as stored. */
export function orderWidths(map: Map<string, number>, order: readonly string[], stored: readonly string[]): [string, number][] {
  const keys: string[] = [];
  const add = (k: string) => { if (map.has(k) && !keys.includes(k)) keys.push(k); };
  add('title');
  for (const k of order) add(nfc(k));
  for (const k of stored) add(k);
  for (const k of map.keys()) add(k);
  return keys.map((k) => [k, map.get(k)!]);
}

const ALL_DEFAULT: AllViewDto = { view: 'table', groupBy: null, groupPeriod: false, lanes: 'columns' };
const asPer = (v: unknown): GroupPerDto | null => (v === 'day' || v === 'week' || v === 'month' || v === 'year' ? v : null);

/** D-2178: `All <plural>`'s display and grouping on this Mac (missing: a Table, not grouped). */
export function allViewOf(ui: Pick<UiStateDto, 'allView'> | null | undefined, typeKey: string): AllViewDto {
  const v = ui?.allView?.[nfc(typeKey)];
  if (!v) return { ...ALL_DEFAULT };
  const groupPeriod = !!v.groupBy && !!v.groupPeriod;
  const per = v.groupBy && !groupPeriod ? asPer(v.groupPer) : null;
  return { view: asDisplay(v.view), groupBy: v.groupBy ? nfc(v.groupBy) : null, groupPeriod, ...(per ? { groupPer: per } : {}), lanes: asLanes(v.lanes) };
}

/** CP-34, D-2199: the def `All <plural>` runs when it isn't an ungrouped Table. */
export function allDef(type: TypeDto, allView: AllViewDto, typeSort: SortDto[]): QueryDefDto {
  return {
    title: type.plural || type.name, types: [nfc(type.key)], match: 'all', filters: [], sort: typeSort, limit: 50,
    view: asDisplay(allView.view), groupBy: allView.groupBy, groupPeriod: !!allView.groupBy && allView.groupPeriod,
    groupPer: allView.groupBy && !allView.groupPeriod ? asPer(allView.groupPer) : null, groupNone: false,
    lanes: asLanes(allView.lanes), laneOrder: null, columns: effectiveColumns(type), doneLane: null,
  };
}
