// The tags row under a note's title (slice NH; RA37, FR-TYP-08 AC-16, AC-17, AC-20, D-3303, D-3308…D-3310;
// docs/contracts/note-header.md §2.1): the frontmatter's tags as chips (inline body tags stay in the body, D-229), a `×`
// on each, and `Add tag` with the editor's tag suggestions. Writes go through the note page's `commit`.
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import type { TagRowDto } from '../ipc/types';
import { TagRef } from '../links/ChipParts';
import { pushLayer } from '../phone/back';
import { isPhone } from '../phone/layout';
import { Icon } from '../shell/Icon';
import { useTagLook } from '../tags/store';
import type { Value } from './controls/common';
import { nfc, rawText } from './util';

export type NoteTagsApi = { focusFirst: () => boolean };

const asList = (raw: unknown): unknown[] => (raw === null || raw === undefined || raw === '' ? [] : Array.isArray(raw) ? raw : [raw]);
const bare = (x: string) => x.replace(/^#/, '');

export function NoteTags({ apiRef, raw, editable: allowed, onValue, onTag, onBack, onNext }: {
  apiRef?: Ref<NoteTagsApi>;
  /** The frontmatter's `tags`. */
  raw: unknown;
  /** False: the chips without `×` and `+`, and no row without tags. */
  editable: boolean;
  onValue: (tags: Value[]) => void;
  onTag: (key: string) => void;
  /** ⇧Tab from the first control: the title (which Tab alone doesn't reach). */
  onBack?: () => void;
  /** Tab from `Add tag`: the first property; false when there is none to focus (then Tab goes on by itself). */
  onNext?: () => boolean;
}) {
  const phone = isPhone();
  const listId = `tags-${useId().replace(/:/g, '')}`;
  const look = useTagLook();
  // Shown as text, written back as they are: an edit of one tag never changes another item (a number, D-231).
  // Empty items are left out; with a nested value, which can't be written back as it is, the row is read-only.
  const items = asList(raw).filter((x) => x !== null && x !== '') as Value[];
  const editable = allowed && items.every((x) => typeof x !== 'object');
  const list = items.map((x) => rawText(x));
  const root = useRef<HTMLDivElement | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [all, setAll] = useState<TagRowDto[]>([]);
  const [sel, setSel] = useState(-1);
  const field = useRef<HTMLInputElement | null>(null);
  /** Where the focus goes after the next render: the chip that took a removed one's place (none: `Add tag`), or `Add tag`. */
  const focusNext = useRef<number | 'add' | null>(null);

  const controls = () => [...(root.current?.querySelectorAll<HTMLElement>('[data-tag-chip] a, .tag-add-button, .tag-add input') ?? [])];
  useImperativeHandle(apiRef, () => ({ focusFirst: () => { const el = controls()[0]; el?.focus(); return !!el; } }));

  const close = (refocus: boolean) => { if (refocus) focusNext.current = 'add'; setAdding(false); setQ(''); setSel(-1); };
  // The note turned read-only (a merge, a deletion, a move): the removed input sends no blur, and neither the field nor the
  // phone's Back layer may outlive it.
  useEffect(() => { if (!editable) close(false); }, [editable]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!adding) return undefined;
    field.current?.focus();
    ipc.tags().then(setAll, () => setAll([]));
    return phone ? pushLayer(() => closeRef.current(true)) : undefined; // system Back closes the field first
  }, [adding]); // eslint-disable-line react-hooks/exhaustive-deps
  // On the phone the suggestions stay above the keyboard (FR-UX-04 AC-26): scrolled into view when they change and when
  // the keyboard takes part of the window.
  const listbox = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!adding || !phone) return undefined;
    const show = () => listbox.current?.scrollIntoView({ block: 'nearest' });
    show();
    window.addEventListener('resize', show);
    return () => window.removeEventListener('resize', show);
  }, [adding, phone, all, q]);
  useLayoutEffect(() => {
    if (focusNext.current === null || adding) return;
    const chip = focusNext.current === 'add' ? undefined : root.current?.querySelectorAll<HTMLElement>('[data-tag-chip] a')[focusNext.current];
    (chip ?? root.current?.querySelector<HTMLElement>('.tag-add-button'))?.focus({ preventScroll: true });
    focusNext.current = null;
  }, [adding, list.length]);

  if (!editable && list.length === 0) return null;

  const has = (name: string) => list.some((x) => nfc(bare(x)).toLowerCase() === nfc(name).toLowerCase());
  const query = nfc(q.trim().replace(/^#+/, ''));
  const fold = (s: string) => nfc(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const sugg = all.filter((x) => !has(x.name) && (!query || fold(x.name).includes(fold(query)))).slice(0, 8);
  const create = !!query && !has(query) && !sugg.some((x) => nfc(x.name).toLowerCase() === query.toLowerCase());
  const commit = (name: string) => {
    const n = nfc(name.trim().replace(/^#+/, ''));
    close(true);
    if (n && !has(n)) onValue([...items, n]);
  };
  const remove = (i: number) => { focusNext.current = i; onValue(items.filter((_, j) => j !== i)); };
  // The phone's registered ids, numbered in document order (§2.1); the Mac keeps the tags row's ids of before.
  const id = (n: number, mac: string) => (phone ? `phone.prop:tags:${n}` : mac);
  const add = list.length || phone ? t('panel.addTag') : t('panel.addTags');

  return (
    <div ref={root} role="group" aria-label={t('attr.tags')} data-note-tags="" className="note-tags"
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return;
        const all = controls();
        if (e.shiftKey && onBack && e.target === all[0]) { e.preventDefault(); onBack(); }
        else if (!e.shiftKey && !adding && e.target === all[all.length - 1] && onNext?.()) e.preventDefault();
      }}>
      {list.map((x, i) => {
        const name = bare(x);
        return (
          <span key={`${i}:${x}`} data-tag-chip="" className="note-tag" style={look(name).style}>
            <TagRef data-command={id(2 * i + 1, 'panel.list.a4')} tabIndex={0} tagKey={nfc(name).toLowerCase()} onTag={onTag}
              onKeyDown={(e) => { if (editable && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); if (!e.repeat) remove(i); } }}>
              <span data-user-content>#{look(name).name}</span>
            </TagRef>
            {editable && (
              <button data-command={id(2 * i + 2, 'panel.list.button5')} type="button" tabIndex={-1} className="note-tag-remove" aria-label={t('panel.removeTag', { name })} onClick={() => remove(i)}>
                <Icon name="x" size={phone ? 14 : 11} />
              </button>
            )}
          </span>
        );
      })}
      {editable && !adding && (
        <button data-command={phone ? 'phone.prop:tags' : 'panel.list.button6'} type="button" tabIndex={0} className={`tag-add-button${list.length ? '' : ' empty'}`} aria-label={add} onClick={() => setAdding(true)}>
          <span className="tag-add-look"><Icon name="plus" size={phone ? 14 : 12} />{!list.length && <span>{add}</span>}</span>
        </button>
      )}
      {editable && adding && (
        <span className="tag-add">
          <input ref={field} type="text" role="combobox" aria-label={t('panel.tagField')} aria-autocomplete="list"
            aria-expanded={sugg.length > 0 || create} aria-controls={listId} aria-activedescendant={sel >= 0 ? `${listId}-${sel}` : undefined}
            value={q} spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off" className="pfield"
            onChange={(e) => { setQ(e.target.value); setSel(-1); }}
            onBlur={() => close(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
              else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(-1, Math.min(sugg.length, s + (e.key === 'ArrowDown' ? 1 : -1)))); }
              else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit(sel >= 0 && sel < sugg.length ? sugg[sel].name : q); }
            }} />
          <div ref={listbox} id={listId} role="listbox" aria-label={t('suggest.tags')} className="popover suggestions tag-suggestions">
            {sugg.map((x, i) => (
              <div key={x.key} id={`${listId}-${i}`} role="option" aria-selected={i === sel} className={`option ${i === sel ? 'selected' : ''}`}
                onMouseDown={(e) => e.preventDefault()} onClick={() => commit(x.name)}>
                <span data-user-content style={look(x.name).style}>#{x.name}</span>
              </div>
            ))}
            {create && (
              <div id={`${listId}-${sugg.length}`} role="option" aria-selected={sel === sugg.length} className={`option ${sel === sugg.length ? 'selected' : ''}`}
                onMouseDown={(e) => e.preventDefault()} onClick={() => commit(query)}>
                {t('suggest.createTag', { query })}
              </div>
            )}
          </div>
        </span>
      )}
    </div>
  );
}
