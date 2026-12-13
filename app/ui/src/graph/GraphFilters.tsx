// Slice G1 (docs/contracts/v1-graph.md §4; graph.md R109; D-910, D-977): the filter list, which is also the legend:
// Types (`All`, `None`, one checkbox per type in the D-977 order with its swatch, plural name and count) and `Size nodes
// by links`. Slice GR-1 (v1-graph §19.4.5; D-2831): no `Connections`. Slice GP (§20.2.4; D-2911, D-2913): no preset and
// no `Depth` here; the `popover` variant (the right panel's `Filters`) ends with the note `graph.panel.filtersNote`.
import { t } from '../i18n/catalog';
import { chipIcon, chipTypes } from '../links/icons';
import { Icon } from '../shell/Icon';
import { typeColour } from './graphModel';
import { region } from '../i18n/collate';

export type FilterProps = {
  typeCounts: [string, number][];
  hiddenTypes: string[];
  sizeByLinks: boolean;
  disabled: boolean;
  onType: (key: string, visible: boolean) => void;
  onAll: (visible: boolean) => void;
  onSize: (on: boolean) => void;
  /** `All`: the panel's popover puts the focus there when it opens (D-2931). */
  allRef?: React.RefObject<HTMLButtonElement | null>;
  /** `column` (the full view's filter column and its narrow popover) or `popover` (the panel's `Filters`: the note last,
   *  slice GP §20.2.4). */
  variant?: 'column' | 'popover';
  /** Slice AND-5a (android-graph §10.2): `phone.graph` gives `All`, `None`, the type rows (`:<key>`) and `Size nodes by
   *  links` the phone's ids; default `graph` (today's ids). */
  commandPrefix?: 'graph' | 'phone.graph';
};

function pluralOf(key: string): string {
  const def = chipTypes().find((x) => x.key.normalize('NFC') === key.normalize('NFC'));
  return def?.plural ?? key;
}
const colourOf = (key: string) => typeColour(key, chipTypes());

/** Slice GP (FR-UX-03 AC-69): every control carries an explicit `tabindex`, so WebKit's Tab (which skips buttons and
 *  checkboxes without one) moves through `All`, `None`, the types and `Size nodes by links`. */
export function GraphFilters(p: FilterProps) {
  const off = p.disabled ? 'true' : undefined;
  const popover = p.variant === 'popover';
  const phone = p.commandPrefix === 'phone.graph';
  return (
    <>
      <fieldset className="graph-fieldset" role="group" aria-label={t('graph.types')}>
        <legend>{t('graph.types')}</legend>
        <div className="graph-all-none">
          <button type="button" tabIndex={0} ref={p.allRef} data-command={phone ? 'phone.graph.types.all' : 'graph.types.all'} className="link-button" aria-disabled={off} onClick={() => { if (!p.disabled) p.onAll(true); }}>{t('graph.types.all')}</button>
          <button type="button" tabIndex={0} data-command={phone ? 'phone.graph.types.none' : 'graph.types.none'} className="link-button" aria-disabled={off} onClick={() => { if (!p.disabled) p.onAll(false); }}>{t('graph.types.none')}</button>
        </div>
        {p.typeCounts.map(([key, count]) => {
          // D-2989: the Tag row's swatch is neutral, as a tag without a colour is in the graph (D-2986).
          const [fill, ink] = key === 'tag' ? ['var(--hover)', 'var(--muted)'] : [`var(--type-${colourOf(key)}-bg)`, `var(--type-${colourOf(key)})`];
          const icon = chipIcon(key);
          return (
            <label key={key} className="graph-type-row" data-user-content>
              <input type="checkbox" tabIndex={0} data-command={phone ? `phone.graph.type:${key.normalize('NFC')}` : 'graph.type'} checked={!p.hiddenTypes.includes(key)} aria-disabled={off}
                aria-label={`${pluralOf(key)} ${new Intl.NumberFormat(region() ?? 'en-US').format(count)}`}
                onChange={(e) => { if (p.disabled) { e.preventDefault(); return; } p.onType(key, e.currentTarget.checked); }} />
              <span className="graph-swatch" data-swatch="type" aria-hidden="true" style={{ background: fill, color: ink, borderColor: ink }}><Icon name={icon.glyph} dataIcon={icon.def} size={12} /></span>
              <span className="graph-type-name">{pluralOf(key)}</span>
              <span className={`graph-type-count${count === 0 ? ' zero' : ''}`}>{new Intl.NumberFormat(region() ?? 'en-US').format(count)}</span>
            </label>
          );
        })}
      </fieldset>
      <label className="graph-size-row">
        <input type="checkbox" tabIndex={0} data-command={phone ? 'phone.graph.sizeByLinks' : 'graph.sizeByLinks'} checked={p.sizeByLinks} aria-disabled={off}
          aria-label={t('graph.sizeByLinks')}
          onChange={(e) => { if (p.disabled) { e.preventDefault(); return; } p.onSize(e.currentTarget.checked); }} />
        <span>{t('graph.sizeByLinks')}</span>
      </label>
      {popover && <p className="graph-popover-note">{t('graph.panel.filtersNote')}</p>}
    </>
  );
}
