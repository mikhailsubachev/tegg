// Slice AND-7 (docs/contracts/android-views.md §4; RA39; D-3391, D-3392, D-3397): the sort levels on the phone's sheet.
// One `group` per level (`Sort by` / `then by`): a grip `Drag to change the order` (a touch drag moves it at once), the
// property and order choosers as buttons whose `listbox` opens in place, and `Remove sort level <n>`; then `+ Add sort`
// and `Clear`. Each change calls `onChange` once. Built on the desktop popover's helpers (`queries/sort.ts`); the desktop
// `SortPopover` is unchanged.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { pushLayer } from '../phone/back';
import { t } from '../i18n/catalog';
import type { SortDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';
import { Icon } from '../shell/Icon';
import { addLevel, levels, moveLevel, orderLabels, removeLevel, sameSort, sortChoices } from './sort';
import { sortKeyName } from './SortPopover';

const nfc = (s: string) => s.normalize('NFC');

/** The open chooser: level `i`'s property or order list. */
type Open = { i: number; what: 'property' | 'order' } | null;

export function SortLevels({ sort, type, onChange, onClear, phone }: {
  sort: SortDto[];
  type: TypeDto | null | undefined;
  onChange: (sort: SortDto[]) => void;
  /** `Clear`: the caller drops the phone's sort (D-3384). */
  onClear?: () => void;
  phone?: boolean;
}): ReactElement | null {
  const ls = levels(sort);
  const [open, setOpen] = useState<Open>(null);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  // AP-2725 (D-3391): Esc and system Back close an open chooser's list only, back on its chooser; the sheet stays.
  const closeList = (at: Open) => {
    setOpen(null);
    if (at) box.current?.querySelector<HTMLElement>(`[data-command="phone.sort.${at.what}:${at.i + 1}"]`)?.focus();
  };
  const openKey = open ? `${open.what}:${open.i}` : null;
  useEffect(() => (open ? pushLayer(() => closeList(open)) : undefined), [openKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const choices = sortChoices(type);
  const change = (next: SortDto[]) => {
    setOpen(null);
    if (sameSort(next, ls)) return;
    onChange(next);
  };
  const name = (k: string) => sortKeyName(k, type);

  // A touch (or mouse) drag on the grip, from its first move (no long press, D-3392).
  // A drag just ended: the click that follows it is not the grip's tap.
  const dragEnded = useRef(false);
  const startDrag = (from: number) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    dragEnded.current = false;
    e.preventDefault();
    const grip = e.currentTarget;
    // A pointer the engine doesn't track (no active pointer) can't be captured; the drag still follows the grip's events.
    try { grip.setPointerCapture?.(e.pointerId); } catch { /* not capturable */ }
    let started = false;
    const x0 = e.clientX, y0 = e.clientY;
    const at = (x: number, y: number) => {
      const groups = [...(box.current?.querySelectorAll<HTMLElement>('[data-sort-level]') ?? [])];
      const hit = groups.find((g) => { const r = g.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
      if (hit) return Number(hit.getAttribute('data-sort-level'));
      if (!groups.length) return null;
      return y < groups[0].getBoundingClientRect().top ? 0 : groups.length - 1;
    };
    const move = (m: PointerEvent) => {
      if (!started && Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) <= 4) return;
      started = true;
      setDrag({ from, over: at(m.clientX, m.clientY) });
    };
    const up = (u: PointerEvent) => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', cancel);
      setDrag(null);
      if (!started) return;
      dragEnded.current = true;
      const to = at(u.clientX, u.clientY);
      if (to !== null && to !== from) change(moveLevel(ls, from, to));
    };
    const cancel = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel); setDrag(null); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
  };

  return (
    <div ref={box} className={`psort-levels${phone ? ' phone-sort-levels' : ''}`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.preventDefault(); e.stopPropagation();
        closeList(open);
      }}>
      {ls.map((l, i) => {
        const nm = name(l.by);
        const labels = orderLabels(l.by, type);
        const orderLabel = l.order === 'asc' ? labels.asc : labels.desc;
        const used = new Set(ls.filter((_, j) => j !== i).map((x) => nfc(x.by)));
        const opts = choices.filter((c) => !used.has(c));
        const lead = t(i === 0 ? 'sort.by' : 'sort.then');
        const only = ls.length === 1;
        const listId = `phone-sort-list-${i}`;
        return (
          <div key={`${i}:${l.by}`} role="group" data-sort-level={i} aria-label={`${lead} ${nm.label}, ${orderLabel}`}
            className={`psort-level${drag?.from === i ? ' dragging' : ''}${drag && drag.over === i && drag.from !== i ? ' drop-over' : ''}`}>
            <div className="psort-row">
              <span role="button" tabIndex={0} className="psort-grip" aria-label={t('sort.drag')}
                // AP-2726 (D-3392): a tap on the grip (TalkBack's double-tap) moves its level one place: up, level 1 down.
                data-command={only ? undefined : i > 0 ? `phone.sort.moveUp:${i + 1}` : 'phone.sort.moveDown:1'}
                onClick={() => { if (dragEnded.current) { dragEnded.current = false; return; } if (!only) change(moveLevel(ls, i, i > 0 ? i - 1 : 1)); }}
                aria-description={t('sort.level', { n: i + 1, order: orderLabel })} onPointerDown={startDrag(i)}
                onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                  e.preventDefault();
                  const to = i + (e.key === 'ArrowDown' ? 1 : -1);
                  if (to >= 0 && to < ls.length) change(moveLevel(ls, i, to));
                }}>
                <Icon name="grip" size={16} />
              </span>
              <button type="button" className="psort-chooser psort-column" data-command={`phone.sort.property:${i + 1}`}
                aria-label={t('phone.sortProperty', { level: lead, property: nm.label })} aria-haspopup="listbox"
                aria-expanded={open?.i === i && open.what === 'property'} aria-controls={open?.i === i ? listId : undefined}
                onClick={() => setOpen(open?.i === i && open.what === 'property' ? null : { i, what: 'property' })}>
                <span className="psort-lead">{lead}</span>
                <span data-user-content={nm.user ? '' : undefined}>{nm.label}</span>
              </button>
              <button type="button" className="psort-chooser psort-order" data-command={`phone.sort.order:${i + 1}`}
                aria-label={t('phone.sortOrder', { order: orderLabel })} aria-haspopup="listbox"
                aria-expanded={open?.i === i && open.what === 'order'} aria-controls={open?.i === i ? listId : undefined}
                onClick={() => setOpen(open?.i === i && open.what === 'order' ? null : { i, what: 'order' })}>
                {orderLabel}
              </button>
              <button type="button" className="icon-button psort-remove" aria-label={t('phone.sortRemove', { n: i + 1 })}
                data-command={only ? undefined : `phone.sort.remove:${i + 1}`} aria-disabled={only ? 'true' : undefined}
                onClick={() => { if (!only) change(removeLevel(ls, i)); }}>
                <Icon name="x" size={16} />
              </button>
            </div>
            {open?.i === i && (
              <ul role="listbox" id={listId} className="phone-sort-listbox" aria-label={open.what === 'property' ? t('phone.sortProperty', { level: lead, property: nm.label }) : t('phone.sortOrder', { order: orderLabel })}>
                {open.what === 'property'
                  ? opts.map((c) => (
                    <li key={c} role="option" aria-selected={nfc(l.by) === c} tabIndex={-1}
                      data-user-content={name(c).user ? '' : undefined}
                      onClick={() => change(ls.map((x, j) => (j === i ? { by: c, order: x.order } : x)))}>{name(c).label}</li>
                  ))
                  : (['asc', 'desc'] as const).map((o) => (
                    <li key={o} role="option" aria-selected={l.order === o} tabIndex={-1}
                      onClick={() => change(ls.map((x, j) => (j === i ? { by: x.by, order: o } : x)))}>{o === 'asc' ? labels.asc : labels.desc}</li>
                  ))}
              </ul>
            )}
          </div>
        );
      })}
      <div className="psort-actions">
        {choices.some((c) => !ls.some((l) => l.by === nfc(c))) && (
          <button type="button" className="psort-action" data-command="phone.sort.add" onClick={() => change(addLevel(ls, choices))}>{t('sort.add')}</button>
        )}
        <button type="button" className="psort-action" data-command="phone.sort.clear" onClick={() => { setOpen(null); onClear?.(); }}>{t('sort.clear')}</button>
      </div>
    </div>
  );
}

/** Slice AND-7 (android-views §5, D-3392): `phone.sort.moveUp:<n>` / `phone.sort.moveDown:<n>` while the sheet is open. */
export const sortSheetMoves: { count: number; run: ((from: number, to: number) => void) | null } = { count: 0, run: null };
