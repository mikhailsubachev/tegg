// The `Filters` button of the right panel (docs/contracts/v1-graph.md §20.2.1) and, since D-3155 (§23), of the full view:
// the funnel icon, the pill with the number of hidden types, the chevron. One component, so the two views can't drift.
import { t } from '../i18n/catalog';
import { Icon } from '../shell/Icon';
import { fmt } from './viewState';

export function FilterButton(p: {
  open: boolean;
  /** `hiddenTypeCount`: the hidden types among the `Types` rows (D-2917). */
  hidden: number;
  off: boolean;
  onToggle: () => void;
  btnRef: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <button type="button" tabIndex={0} ref={p.btnRef} className="graph-panel-filters" data-command="graph.filters" data-graph-filters-button=""
      aria-label={t('graph.filtersButton')} title={t('graph.filtersButton')} aria-haspopup="dialog" aria-expanded={p.open}
      aria-description={p.hidden > 0 ? t('graph.panel.typesHidden', { count: p.hidden }, fmt) : undefined} aria-disabled={p.off ? 'true' : undefined}
      onClick={(e) => { if (p.off) return; e.currentTarget.focus(); p.onToggle(); }}>
      <Icon name="filter" size={14} />
      {p.hidden > 0 && <span className="graph-filter-count" data-graph-filter-count="" aria-hidden="true">{fmt(p.hidden)}</span>}
      <Icon name="chevron-down" size={12} />
    </button>
  );
}
