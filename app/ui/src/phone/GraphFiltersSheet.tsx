// Slice AND-5a (docs/contracts/android-graph.md §10; FR-GRP-02 AC-42, AC-43; D-3008, D-3024, D-3025): the phone
// graph's `Depth and filters` sheet: an AND-2 modal sheet with the Depth group, the read-only preset row, the type
// filters and `Size nodes by links`. Changes apply at once behind it; opening and closing add no history entry.
import { t } from '../i18n/catalog';
import { GraphFilters, type FilterProps } from '../graph/GraphFilters';
import { PresetControl, type PresetActions } from '../graph/PresetControl';
import type { GraphPresetsDto, GraphViewStateDto } from '../graph/types';
import { Sheet } from './Sheet';

/** §8.2, §10.1: the `Depth` group (`aria-pressed` buttons), in the control row and in the sheet. */
export function DepthGroup(p: { depth: 1 | 2 | 3; disabled: boolean; onDepth: (d: 1 | 2 | 3) => void }) {
  return (
    <div role="group" aria-label={t('graph.depth')} className="phone-graph-depth">
      {([1, 2, 3] as const).map((d) => (
        <button key={d} type="button" data-command={`graph.depth${d}`} aria-pressed={p.depth === d} aria-disabled={p.disabled ? 'true' : undefined}
          onClick={() => { if (!p.disabled) p.onDepth(d); }}>{d}</button>
      ))}
    </div>
  );
}

export type GraphFiltersSheetProps = {
  depth: 1 | 2 | 3;
  onDepth: (d: 1 | 2 | 3) => void;
  disabled: boolean;
  filters: Omit<FilterProps, 'preset' | 'variant' | 'depth' | 'onDepth' | 'commandPrefix'>;
  presets: GraphPresetsDto | null;
  onPresets: (s: GraphPresetsDto) => void;
  view: GraphViewStateDto;
  onApply: (next: GraphViewStateDto) => void;
  actionsRef: React.MutableRefObject<PresetActions | null>;
  onClose: () => void;
};

export function GraphFiltersSheet(p: GraphFiltersSheetProps) {
  return (
    <Sheet title={t('graph.panel.filters')} onClose={p.onClose}>
      <div className="phone-graph-filters">
        {/* board MobileGraph G5 (D-3036 BP-14): a `Depth` label on the left, the segment on the right. */}
        <div className="phone-graph-depth-row">
          {/* The group carries the name (RA28); the visible label isn't read twice. */}
          <span className="phone-graph-depth-label" aria-hidden="true">{t('graph.depth')}</span>
          <DepthGroup depth={p.depth} disabled={p.disabled} onDepth={p.onDepth} />
        </div>
        <GraphFilters {...p.filters} commandPrefix="phone.graph" preset={(
          <div className="phone-graph-preset">
            <span className="phone-graph-preset-label">{t('graph.preset.label')}</span>
            {/* The phone never writes the presets file (D-3024): renames and deletes don't happen here. */}
            <PresetControl view="full" readOnly state={p.presets} onState={p.onPresets} graph={p.view} onApply={p.onApply}
              onRenamed={() => {}} actionsRef={p.actionsRef} />
          </div>
        )} />
      </div>
    </Sheet>
  );
}
