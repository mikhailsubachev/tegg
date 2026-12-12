// Slice AND-6 (docs/contracts/android-note-tabs.md §5.3; FR-EDT-11 AC-21…AC-25; D-3056): the Outline tab. Every
// heading as a row (no folding), indented by depth; the current section (computed on the Note tab's scroll position)
// carries `aria-current="location"` and the bar, its ancestors are bold. A tap selects the Note tab and jumps there.
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { OutlineNode } from '@tegg/doc';
import { t } from '../i18n/catalog';
import { INDENT } from '../outline/model';
import { outlinePageRows } from './noteTabs';

export function OutlineTab({ tree, current, shown, onJump }: {
  /** The outline the Note tab shows (null: none yet). */
  tree: readonly OutlineNode[] | null;
  current: number | null;
  /** The tab is shown: the current row is scrolled into view. */
  shown: boolean;
  onJump: (i: number) => void;
}) {
  const rows = useMemo(() => (tree ? outlinePageRows(tree) : []), [tree]);
  const bold = useMemo(() => {
    const out = new Set<number>();
    for (let i = current; i !== null && i !== undefined && tree?.[i]; i = tree[i].parent) out.add(i);
    return out;
  }, [current, tree]);
  const list = useRef<HTMLUListElement | null>(null);
  useLayoutEffect(() => {
    if (!shown || current === null) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length) return <p className="outline-empty">{t('outline.empty')}</p>;
  return (
    <ul ref={list} role="tree" aria-label={t('outline.tree')} className="phone-outline">
      {rows.map((r) => {
        const node = tree![r.index];
        const cur = r.index === current;
        const weight = bold.has(r.index) ? 600 : r.depth === 0 && node.level === 1 ? 500 : 400;
        return (
          <li key={node.key} role="treeitem" data-index={r.index} aria-level={r.depth + 1} aria-label={r.text} aria-selected={false}
            aria-current={cur ? 'location' : undefined} className={`phone-outline-row${cur ? ' current' : ''}`}
            tabIndex={cur || (current === null && r.index === 0) ? 0 : -1}
            onClick={() => onJump(r.index)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onJump(r.index); } }}>
            <span className="phone-outline-text" data-outline-text="" data-user-content="" style={{ marginLeft: INDENT * r.depth, fontWeight: weight }}>{r.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
