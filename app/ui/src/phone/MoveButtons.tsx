// D-3615 (docs/contracts/android-types.md §3; FR-TYP-03 AC-16): touch has no drag, so a row that can be reordered has two
// buttons on the phone. At an end a button is `aria-disabled` and stays focusable; after a move the same button has the focus.
import { useLayoutEffect, useRef } from 'react';
import { t } from '../i18n/catalog';
import { Icon } from '../shell/Icon';

export function MoveButtons({ name, index, count, command, disabled, reason, onMove }: {
  name: string; index: number; count: number;
  /** The `data-command` prefix: `typeSettings.move` or `card.move`. */
  command: string;
  disabled?: boolean;
  reason?: string | null;
  onMove: (delta: -1 | 1) => void;
}) {
  const refs = { [-1]: useRef<HTMLButtonElement | null>(null), 1: useRef<HTMLButtonElement | null>(null) };
  const pressed = useRef<-1 | 1 | null>(null);
  useLayoutEffect(() => {
    const d = pressed.current;
    if (d === null) return;
    pressed.current = null;
    refs[d].current?.focus({ preventScroll: true });
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  const button = (d: -1 | 1) => {
    const off = disabled || (d === -1 ? index <= 0 : index >= count - 1);
    return (
      <button ref={refs[d]} type="button" tabIndex={0} className="icon-button small move-button" data-command={`${command}${d === -1 ? 'Up' : 'Down'}`}
        aria-label={t(d === -1 ? 'ts.moveUp' : 'ts.moveDown', { name })} aria-disabled={off || undefined} aria-description={reason ?? undefined}
        onClick={() => { if (off) return; refs[d].current?.focus({ preventScroll: true }); pressed.current = d; onMove(d); }}>
        <Icon name={d === -1 ? 'chevron-up' : 'chevron-down'} size={18} />
      </button>
    );
  };
  return <span className="move-buttons">{button(-1)}{button(1)}</span>;
}
