// Slice Q3: `All <plural>`'s display and grouping on this Mac (docs/contracts/v1-views.md §41.10, §39.5; R226; D-2178;
// CP-34, D-2199). The display switch and `Group` (scope `thisMac`) write `allView[<type>]` (one `ui_state_set`); an
// ungrouped Table keeps the type page's own table (`index_type_rows`); any other display or a grouping runs
// `query_run({ kind: 'def', def: allDef(…) })` and draws the wall or the list. No grips, no `Reset lane order`, no
// `Use the query's …` here; `Columns` still writes the type file (D-1240).
import { useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n/catalog';
import type { AllViewDto, TypeDto } from '../ipc/types';
import type { QueryRowDto, SortDto } from '../ipc/queries';
import { QueryWall, type BoardControl } from '../queries/board/QueryWall';
import { DisplayControls, type DisplayControlsApi } from '../queries/GroupMenu';
import { ResultChip, phoneRowTap } from '../queries/QueryBlock';
import { GroupedList, useGrouped } from '../queries/Grouped';
import { ResultsTable } from '../queries/ResultsTable';
import { headerClick } from '../queries/sort';
import { queryNav } from '../queries/nav';
import { useQueryRun } from '../queries/useQueryRun';
import type { ViewsStatus } from '../shell/commands';
import { allDef, defGrouping, groupChoices, type Display } from './display';
import type { GroupPerDto } from '../ipc/queries';

import { keepRow } from './tagFilter';
import { allViewOf, graphSizeByLinks, setAllView } from './uiState';
import { requestMark } from './marks';
import { offeredDisplays, shownDisplay } from './viewGraphModel';
import { ViewGraph } from './ViewGraph';
import { isPhone } from '../phone/layout';

const nfc = (s: string) => s.normalize('NFC');

/** FR-TYP-09 AC-39 (D-2679): the grouping, Schedule and period kept on this Mac. */
function withGroup(av: AllViewDto, c: { key: string | null; period: boolean; per?: GroupPerDto | null; linked?: boolean }): AllViewDto {
  const { groupPer: _old, groupLinked: _oldLinked, ...rest } = av;
  // Part seven §62.3: a linked grouping lives in `ui-state.json` only (`groupLinked`, D-2178).
  const linked = c.key !== null && !!c.linked;
  const groupPeriod = c.key !== null && c.period && !linked;
  const per = c.key !== null && !groupPeriod && !linked ? (c.per ?? null) : null;
  return { ...rest, groupBy: c.key === null ? null : nfc(c.key), groupPeriod, ...(per ? { groupPer: per } : {}), ...(linked ? { groupLinked: true } : {}) };
}
const fold = (s: string) => nfc(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');

export type AllDisplay = {
  /** The display switch and `Group` for the toolbar. */
  controls: ReactNode;
  /** Slice GR-2: the shown display (the toolbar drops sort and `Columns` while it is Graph). */
  shown: Display;
  view: AllViewDto;
  /** The body in place of the type table (null: the ungrouped Table, the page's own). */
  body: ReactNode | null;
  /** This body is a Table or List that drew its rows (null: the page's own table decides; §42.5, D-2226). */
  rowsDrawn: boolean | null;
  attrs: Record<string, string | undefined>;
  status: () => ViewsStatus['display'];
  run: (id: string) => boolean;
};

export function useAllDisplay({ type, typeKey, plural, sort, filterText, tags, types, on, onSort }: {
  type: TypeDto | undefined; typeKey: string; plural: string; sort: SortDto[]; filterText: string; tags: string[]; types: TypeDto[];
  /** The page shows view tabs (only then does `All <plural>` have a display switch). */
  on: boolean;
  /** The machine-local sort's change (a grouped Table's header click). */
  onSort?: (next: SortDto[]) => void;
}): AllDisplay {
  const [av, setAv] = useState<AllViewDto>(() => allViewOf(typeKey));
  const write = (next: AllViewDto) => {
    // §57.2 (1): choosing Graph marks `graph-request` before the run (NFR-PERF-11 AC-4).
    if ((next.view as Display) === 'graph' && (av.view as Display) !== 'graph') requestMark('graph');
    setAv(next); setAllView(typeKey, next);
  };
  // Slice GR-2 (§56.2, §57.1; FR-TYP-09 AC-40): `All <plural>` offers Graph on the desktop; on the phone a stored
  // `view: graph` is a Table.
  const offered = offeredDisplays('all', isPhone());
  const display: Display = shownDisplay(av.view as Display, 'all', isPhone());
  const graphShown = display === 'graph';
  const needsRun = on && !!type && (display !== 'table' || !!av.groupBy);
  const run = useQueryRun(needsRun && type ? { kind: 'def', def: allDef(type, av, sort), name: null } : null, null);
  const result = needsRun ? run.result : null;
  // §57.6: each new run (a live change) re-asks the graph.
  const tick = useRef<{ r: unknown; n: number }>({ r: null, n: 0 });
  if (tick.current.r !== result) tick.current = { r: result, n: tick.current.n + 1 };
  const runTick = tick.current.n;
  const grouping = defGrouping({ groupBy: av.groupBy, groupPeriod: av.groupPeriod, groupPer: av.groupPer ?? null, groupLinked: !!av.groupLinked }, result?.group);
  const grouped = grouping !== null && !!result?.group;
  const controls = useRef<DisplayControlsApi | null>(null);
  const board = useRef<BoardControl | null>(null);
  const choices = type ? groupChoices(type, [type.key]) : [];

  const q = fold(filterText.trim());
  const rowTags = (r: QueryRowDto) => r.tags ?? [];
  const keep = (r: QueryRowDto) => (!q || fold(r.title).includes(q)) && keepRow({ tags: rowTags(r) }, tags);
  const rows = (result?.rows ?? []).filter(keep);
  // Slice Q3 (§41.10): a grouped Table or List in option order, no grips, folds `usageFolded["all:<type>"]`.
  const groupedBody = useGrouped({
    on: grouped && display !== 'wall' && !graphShown, result, def: result?.def ?? (type ? allDef(type, av, sort) : null), keep, foldKey: `all:${nfc(typeKey)}`,
    display: display === 'list' ? 'list' : 'table', types, grips: false, disabled: null, onLaneOrder: () => {},
  });

  const body = (() => {
    if (!needsRun || (display === 'table' && !grouping) || !type) return null;
    if (!result) return <div className="query-skeleton" aria-hidden="true"><span /><span /><span /></div>;
    if (graphShown) {
      // §57.2 (2): no results → the view's empty state, no `graph_among`.
      if (rows.length === 0) return <p className="query-message">{q || tags.length ? t('typePage.noMatch', { plural, text: filterText.trim() }) : t('typePage.empty')}</p>;
      const name = t('views.all', { plural });
      return <ViewGraph rows={rows} viewName={name} type={type} types={types} sizeByLinks={graphSizeByLinks()} refresh={runTick}
        usageKey={`all:${nfc(typeKey)}`} filterKey={JSON.stringify([filterText.trim(), tags])}
        onOpen={(path) => queryNav()?.openNote(path)} onFocusTab={() => { document.querySelector<HTMLElement>('[data-views-tablist] [role="tab"][aria-selected="true"]')?.focus(); }} />;
    }
    if (display === 'wall') {
      if (!grouped && rows.length === 0) return <p className="query-message">{q || tags.length ? t('typePage.noMatch', { plural, text: filterText.trim() }) : t('typePage.empty')}</p>;
      return <QueryWall result={{ ...result, def: result.def ?? allDef(type, av, sort), group: grouped ? result.group : null }} rows={rows} name={null} title={plural} readOnly={null} types={types}
        filter={{ text: filterText, tags }} apply={(p) => { if (p.lanes !== undefined) write({ ...av, lanes: p.lanes }); }} rerun={() => run.rerun()} controlRef={board} foldKey={`all:${nfc(typeKey)}`} env={run.env} />;
    }
    if (grouped && rows.length === 0) return <p className="query-message">{q || tags.length ? t('typePage.noMatch', { plural, text: filterText.trim() }) : t('typePage.empty')}</p>;
    if (display === 'table') {
      if (!grouped) return null;
      const d = result.def ?? allDef(type, av, sort);
      const typeOf = (k: string) => types.find((x) => nfc(x.key) === nfc(k));
      return <ResultsTable def={d} rows={rows} types={types} typeOf={typeOf} typeName={(k) => typeOf(k)?.name ?? k} title={plural} name={`all:${nfc(typeKey)}`} readOnly={null}
        sort={sort} columns={d.columns} widthScope={{ kind: 'type', key: nfc(typeKey) }} onOpen={(p) => queryNav()?.openNote(p)}
        onSort={(by, shift) => onSort?.(headerClick(sort, by, shift))} onColumns={() => {}} grouped={groupedBody} />;
    }
    if (grouped) return <GroupedList grouped={groupedBody} title={plural} />;
    return (
      <ul className="query-list view-list" aria-label={plural}>
        {rows.map((r) => <li key={r.path} data-query-result={nfc(r.path)} {...phoneRowTap(r.path, (p) => queryNav()?.openNote(p))}><ResultChip row={r} onOpen={(p) => queryNav()?.openNote(p)} /></li>)}
      </ul>
    );
  })();

  const node = (
    <DisplayControls display={display} offered={offered} grouping={grouping} groupedWall={display === 'wall' && grouping !== null} lanes={av.lanes} choices={choices} type={type}
      scope="thisMac" disabled={null} offerUseQuery={{ grouping: false, display: false }} apiRef={controls}
      onDisplay={(d) => write({ ...av, view: d })}
      onGroup={(c) => write(withGroup(av, c))}
      onLanes={(l) => write({ ...av, lanes: l })}
      onUseQuery={() => {}} />
  );
  return {
    controls: node, view: av, body, shown: display,
    rowsDrawn: body === null ? null : display !== 'wall' && !graphShown && !!result,
    attrs: { 'data-display': display, 'data-display-effective': display !== av.view ? av.view : undefined, 'data-group': grouping ? grouping.key : undefined, 'data-group-period': grouping?.period ? '' : undefined },
    status: () => ({ value: display, offered, grouped: grouping !== null, wall: display === 'wall', writable: true, ownView: false, ownGroup: false, laneOrder: false, groupFocused: false, all: true }),
    run: (id) => {
      switch (id) {
        case 'display.list': case 'display.table': case 'display.wall': write({ ...av, view: id.slice(8) as Display }); return true;
        case 'display.graph': if (offered.includes('graph')) write({ ...av, view: 'graph' as AllViewDto['view'] }); return true;
        case 'group.open': if (!graphShown) controls.current?.openGroup(); return true;
        case 'group.remove': write(withGroup(av, { key: null, period: false })); return true;
        case 'board.switchLanes': if (display === 'wall' && grouping) write({ ...av, lanes: av.lanes === 'rows' ? 'columns' : 'rows' }); return true;
        default: return board.current?.run(id) ?? false;
      }
    },
  };
}
