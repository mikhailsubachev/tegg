// Review from a Wall card (docs/contracts/v1-views.md part seven §66; FR-INB-02 AC-22…AC-27; D-3459, D-3481…D-3484):
// the state a query view's Wall holds while mounted. Marking a card writes the item alone (`changeItem`, ms5-capture
// §7.3: `review` and `modified`, one atomic write with the loaded version as base; a block's host note is never
// written). In a view that filters on `review` the cards marked reviewed here stay in place, dimmed, until the view
// unmounts or its effective filters / match change; counts leave them out (the run's `total` and lane counts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n/catalog';
import type { QueryResultDto, QueryRowDto } from '../../ipc/queries';
import type { VersionDto } from '../../ipc/types';
import type { ReviewOpts } from '../../cards/CardPill';
import { isPhone } from '../../phone/layout';
import { localIso } from '../../zone';
import { filtersOnReview, keepReviewed } from '../../views/reviewKeep';
import { watchWallFocus } from '../../views/wallReviewFocus';
import { queryAlert } from '../editorHost';

const nfc = (s: string) => s.normalize('NFC');
const sameVersion = (a: VersionDto | null | undefined, b: VersionDto | null | undefined) => !!a && !!b && a.size === b.size && a.hash === b.hash && a.mtimeNs === b.mtimeNs;

type Value = 'reviewed' | 'unreviewed';

export type WallReview = {
  /** The result to draw: the run's, with the kept cards put back. */
  shown: QueryResultDto;
  /** The card's review button, or undefined (no pill, the phone). */
  opts: (row: QueryRowDto) => ReviewOpts | undefined;
  /** Dimmed (`data-review-kept`): marked reviewed here, kept in place. */
  kept: (path: string) => boolean;
  /** Drawn only because it is kept (not in the run): counts leave it out. */
  extra: (path: string) => boolean;
  /** The polite announcement inside the view (`inbox.done.reviewed`), with its sequence number. */
  live: { text: string; n: number } | null;
};

export function useWallReview({ result, rerun }: { result: QueryResultDto; rerun: () => void }): WallReview | null {
  const on = !isPhone();
  useEffect(() => { if (on) watchWallFocus(); }, [on]);
  const def = result.def;
  const filtering = filtersOnReview(def);
  const scope = JSON.stringify([def?.filters ?? [], def?.match ?? 'all']);
  const [state, setState] = useState<{ scope: string; kept: Set<string> }>({ scope, kept: new Set() });
  // The effective filters or match changed: nothing is kept any more (D-3459).
  const kept = state.scope === scope ? state.kept : new Set<string>();
  if (state.scope !== scope) setState({ scope, kept });
  // Writes made here: every version a write here replaced (`from`, the drawn row's own included), so a later toggle of
  // a row still drawn with one of them (a kept card, or a run that hasn't answered yet) uses the newest one written.
  const written = useRef(new Map<string, { from: VersionDto[]; version: VersionDto }>());
  // The value written here last per path: shown while the row is still drawn with a version that write replaced (a
  // run that answered before the write, or a kept card), so a stale run can't flip the pill back.
  const [pendingMap, setPending] = useState<Map<string, Value>>(() => new Map());
  const [live, setLive] = useState<{ text: string; n: number } | null>(null);

  const last = useRef<QueryResultDto | null>(null);
  const shown = useMemo(() => {
    if (!filtering || kept.size === 0 || !last.current) return result;
    return keepReviewed(last.current, result, kept);
  }, [result, kept, filtering]); // eslint-disable-line react-hooks/exhaustive-deps
  last.current = shown;
  const inRun = useMemo(() => new Set(result.rows.map((r) => nfc(r.path))), [result]);

  if (!on) return null;

  const isKept = (path: string) => filtering && kept.has(nfc(path));
  /** Drawn only because it is kept (the run no longer has it): left out of counts. */
  const extra = (path: string) => isKept(path) && !inRun.has(nfc(path));
  const pressed = (row: QueryRowDto) => {
    const p = nfc(row.path);
    const v = pendingMap.get(p);
    const w = written.current.get(p);
    const stale = !!w && (extra(row.path) || w.from.some((x) => sameVersion(x, row.version)));
    return v && stale ? v === 'reviewed' : extra(row.path);
  };

  const write = async (row: QueryRowDto, value: Value, base: VersionDto | 'current') => {
    const before = written.current.get(nfc(row.path))?.from ?? [];
    const p = nfc(row.path);
    // Loaded on use: `inbox/actions` pulls in the editor package, which the views' module graph doesn't otherwise need.
    const { changeItem } = await import('../../inbox/actions');
    const res = await changeItem(row.path, base, { op: 'set-review', value, now: localIso(Date.now()) });
    if (!res.ok) {
      if (res.reason === 'conflict') { queryAlert(t('inbox.changedOutside', { title: row.title })); rerun(); }
      else if (res.reason === 'readOnly') queryAlert(t('embed.cantEdit'));
      else queryAlert(t('inbox.saveFailed', { title: row.title }), { label: t('capture.tryAgain'), run: () => void write(row, value, 'current') });
      return;
    }
    if ('version' in res) written.current.set(p, { from: [...before, row.version, ...(base === 'current' ? [] : [base])].filter((v): v is VersionDto => !!v), version: res.version });
    setPending((x) => new Map(x).set(p, value));
    // A card marked unreviewed again stays in the set: it is drawn by the run then (or kept until the run answers).
    if (filtering && value === 'reviewed') setState((s) => ({ scope: s.scope, kept: new Set(s.kept).add(p) }));
    const text = t(value === 'reviewed' ? 'inbox.done.reviewed' : 'inbox.done.unreviewed', { title: row.title });
    setLive((l) => ({ text, n: (l?.n ?? 0) + 1 }));
    rerun();
  };

  const toggle = (row: QueryRowDto) => {
    if (row.readOnly) return;
    const value: Value = pressed(row) ? 'unreviewed' : 'reviewed';
    const w = written.current.get(nfc(row.path));
    const base = w && w.from.some((v) => sameVersion(v, row.version)) ? w.version : row.version;
    void write(row, value, base);
  };

  return {
    shown,
    opts: (row) => (row.card?.unreviewed || isKept(row.path)
      ? { pressed: pressed(row), disabled: row.readOnly ? t('embed.cantEdit') : null, onToggle: () => toggle(row), title: row.title }
      : undefined),
    kept: (path) => isKept(path) && pressed({ path } as QueryRowDto),
    extra,
    live,
  };
}
