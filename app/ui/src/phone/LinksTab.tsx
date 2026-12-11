// Slice AND-6 (docs/contracts/android-note-tabs.md §5.4; FR-LNK-01 AC-28…AC-31, FR-LNK-15 AC-36…AC-38; D-3044,
// D-3058): the Links tab: the sub-tabs `Backlinks` (the note page's one backlinks read, as the desktop panel draws it)
// and `Related` (mounted only while shown, so `index_related` runs only then).
import type { BacklinksPanelDto, TypeDefDto } from '../ipc/types';
import { t } from '../i18n/catalog';
import { fmt } from '../graph/viewState';
import { BacklinksPanel, type OpenMention } from '../links/BacklinksPanel';
import { RelatedPanel, type RelatedPanelProps } from '../related/RelatedPanel';
import type { LinksTab as Sub } from './noteTabs';

export function LinksTab({ sub, onSub, count, path, date, types, data, onOpen, related }: {
  sub: Sub;
  onSub: (s: Sub) => void;
  count: number;
  path: string;
  date?: string;
  types: TypeDefDto[];
  data: BacklinksPanelDto | null;
  onOpen: OpenMention;
  related: RelatedPanelProps | null;
}) {
  const tab = (k: Sub, name: string, extra?: React.ReactNode, description?: string) => (
    <button type="button" role="tab" id={`links-tab-${k}`} aria-selected={sub === k} tabIndex={sub === k ? 0 : -1} data-links-tab={k}
      data-command={`phone.links.${k}`} aria-label={name} aria-description={description} className={`phone-links-tab${sub === k ? ' selected' : ''}`}
      onClick={() => onSub(k)}>
      <span>{name}</span>{extra}
    </button>
  );
  return (
    <div className="phone-links">
      <div role="tablist" aria-label={t('phone.tab.links')} className="phone-links-tabs"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            const to: Sub = e.key === 'Home' ? 'backlinks' : e.key === 'End' ? 'related' : sub === 'backlinks' ? 'related' : 'backlinks';
            onSub(to);
            requestAnimationFrame(() => document.getElementById(`links-tab-${to}`)?.focus());
          }
        }}>
        {tab('backlinks', t('phone.links.backlinks'), count > 0 ? <span className="count" data-count="">{fmt(count)}</span> : null,
          count > 0 ? t('backlinks.count', { count }, fmt) : undefined)}
        {tab('related', t('related.tab'))}
      </div>
      <div className="phone-links-page">
        {sub === 'backlinks'
          ? <BacklinksPanel key="backlinks" path={path} date={date} types={types} refresh={0} onOpen={onOpen} focusFirst={0} data={data} />
          : related && <RelatedPanel key="related" {...related} />}
      </div>
    </div>
  );
}
