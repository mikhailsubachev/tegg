// Slice AND-7 (docs/contracts/android-views.md §4; RA39; D-3387…D-3398): the sort of a type page's tab on this phone, as
// a sheet (board N3a, N3b). Each change calls `onChange` once, with null when the levels equal the saved sort (D-3393);
// `Clear` calls it with null (D-3384). Opening and closing write nothing.
import { useEffect, useState, type ReactElement } from 'react';
import { t } from '../i18n/catalog';
import type { SortDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';
import { levels, moveLevel } from '../queries/sort';
import { SortLevels, sortSheetMoves } from '../queries/SortLevels';
import { samePhoneSort } from './phoneSort';
import { Sheet } from './Sheet';

export function PhoneSortSheet({ type, levels: shown, saved, opener, onChange, onClose }: {
  type: TypeDto;
  levels: SortDto[];
  saved: SortDto[];
  opener: HTMLElement;
  onChange: (levels: SortDto[] | null) => void;
  onClose: () => void;
}): ReactElement {
  const [ls, setLs] = useState<SortDto[]>(() => levels(shown));
  const key = JSON.stringify(levels(shown));
  useEffect(() => { setLs(levels(shown)); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // FR-UX-08 AC-49: the focus starts on level 1's property chooser (after the Sheet's own first focus).
  useEffect(() => { document.querySelector<HTMLElement>('[role="dialog"] [data-command="phone.sort.property:1"]')?.focus(); }, []);
  const apply = (next: SortDto[] | null) => {
    const eff = next ?? levels(saved);
    setLs(eff);
    onChange(next === null || samePhoneSort(levels(next), levels(saved)) ? null : levels(next));
  };
  // The move commands (§5) act on this sheet while it is open.
  useEffect(() => {
    sortSheetMoves.count = ls.length;
    sortSheetMoves.run = (from, to) => apply(moveLevel(ls, from, to));
    return () => { sortSheetMoves.count = 0; sortSheetMoves.run = null; };
  });
  return (
    <Sheet title={t('sort.dialog')} description={t('phone.sortScope')} opener={opener} onClose={onClose}>
      <SortLevels sort={ls} type={type} phone onChange={(next) => apply(next)} onClear={() => apply(null)} />
      {/* Board N3a: the scope note under the levels (also the dialog's description, so hidden from the reader here). */}
      <p className="phone-sort-scope" aria-hidden="true">{t('phone.sortScope')}</p>
    </Sheet>
  );
}
