// Slice Q3: the Group button and the `Group by` menu (docs/contracts/v1-views.md §40.1 `GroupMenu.tsx`, §41.2, §41.7,
// §42.1; R223; boards D3, G; D-2173, D-2180, D-2192, D-2194 (c)). The button reads the effective grouping's name (else
// `Group`); the menu holds the scope line, `None`, the groupable attributes, the `Lanes` part on a grouped wall and, on a
// usage with own keys, `Use the query's grouping` / `display`. Choosing writes once (the caller) and closes; the checked
// item writes nothing; Esc writes nothing and gives the focus back to `Group`. Placed inside the window (§20).
// Part seven §64 (R277; D-3456, D-3469…D-3471): `Linked object` opens a submenu of the linked types with a filter field.
import { forwardRef, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n/catalog';
import type { LanesDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';
import { Icon } from '../shell/Icon';
import { usePopupPlacement } from '../shell/usePopupPlacement';
import { checkedChoiceId, dateChoiceGrouping, GROUP_PERS, groupButtonWords, groupName, linkedChoiceId, linkedTypeChoices, linkedTypeName, perChoiceGrouping, type Display, type GroupChoice, type Grouping } from '../views/display';
import { chipTypes, onChipTypes } from '../links/icons';
import { typeMatches } from '../shell/NewObjectPicker';
import { sortKeyName } from './SortPopover';
import { DisplaySwitch } from './DisplaySwitch';

const nfc = (s: string) => s.normalize('NFC');

export type GroupScope = 'tab' | 'block' | 'default' | 'thisMac';

/** The vault's types as last loaded (the linked types and their names, §64). */
function useVaultTypes(): TypeDto[] {
  const [types, setTypes] = useState(() => chipTypes() as TypeDto[]);
  useEffect(() => onChipTypes(() => setTypes(chipTypes() as TypeDto[])), []);
  return types;
}

export const GroupButton = forwardRef<HTMLButtonElement, {
  grouping: Grouping; type: TypeDto | null | undefined; open: boolean; disabled: string | null; onClick: () => void;
}>(function GroupButton({ grouping, type, open, disabled, onClick }, ref) {
  const types = useVaultTypes();
  const name = grouping ? groupName(grouping, type, types) : null;
  // R239: a Schedule or date grouping shows its period; the tooltip and the accessible name say the attribute and period.
  // Part seven §64 (D-3471): a linked grouping reads `Linked: <Type>`, titled `Group by Linked: <Type>`.
  const words = groupButtonWords(grouping, type, types);
  const userNamed = !words && !!grouping && !grouping.period && !!type?.attributes.some((a) => nfc(a.key) === nfc(grouping.key));
  return (
    <button ref={ref} type="button" tabIndex={0} className="text-button group-button" aria-label={words ? words.title : t('group.button')} aria-haspopup="menu" aria-expanded={open}
      data-command="group.open" aria-disabled={disabled ? 'true' : undefined} title={words ? words.title : undefined}
      aria-description={disabled ?? (name && !words ? t('group.buttonBy', { grouping: name }) : undefined)}
      onClick={() => { if (!disabled) onClick(); }}>
      <Icon name="board" size={13} />
      <span className="group-text" data-user-content={userNamed ? '' : undefined}>{words ? words.text : (name ?? t('group.button'))}</span>
    </button>
  );
});

export function GroupMenu({ anchor, scope, choices, checked, grouping, type, lanes, offerUseQuery, onChoose, onLanes, onUseQuery, onClose }: {
  anchor: HTMLElement | null;
  scope: GroupScope;
  choices: GroupChoice[];
  /** The checked choice's id (`none` when not grouped or broken). */
  checked: string;
  /** The effective grouping (R239: its period part when it is a date). */
  grouping?: Grouping;
  type: TypeDto | null | undefined;
  /** The effective lanes on a grouped wall (the `Lanes` part), else null (not drawn). */
  lanes: LanesDto | null;
  offerUseQuery: { grouping: boolean; display: boolean };
  onChoose: (c: GroupChoice) => void;
  onLanes: (l: LanesDto) => void;
  onUseQuery: (what: 'grouping' | 'display') => void;
  /** `focusBack`: Esc or a choice (the focus goes back to `Group`). */
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const linkedRef = useRef<HTMLDivElement | null>(null);
  const [sub, setSub] = useState(false);
  const types = useVaultTypes();
  const style = usePopupPlacement(ref, anchor, 'menu');
  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"], [role="menuitem"]') ?? [])];
  useEffect(() => {
    const list = items();
    (list.find((e) => e.getAttribute('aria-checked') === 'true' && e.hasAttribute('data-group-choice')) ?? list[0])?.focus();
    const outside = (e: MouseEvent) => { const tg = e.target as Node; if (ref.current?.contains(tg) || subRef.current?.contains(tg) || anchor?.contains(tg)) return; onClose(); };
    document.addEventListener('mousedown', outside, true);
    return () => document.removeEventListener('mousedown', outside, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { onClose(); anchor?.focus(); };
  const dates = choices.filter((c) => c.date && c.key !== null);
  const dateNamed = (c: GroupChoice) => !!type?.attributes.some((a) => nfc(a.key) === nfc(c.key!));
  // R239: `<Name> by` shows only when the effective grouping is one of the listed dates.
  const perOf = (() => {
    if (!grouping) return null;
    const k = nfc(grouping.key);
    if (!dates.some((c) => nfc(c.key!) === k)) return null;
    const now = grouping.period ? 'period' : grouping.per ?? null;
    return now ? { key: k, now, name: sortKeyName(k, type).label } : null;
  })();
  const act = (f: () => void) => { close(); f(); };
  const userNamed = (c: GroupChoice) => !c.period && !c.date && !c.linked && c.key !== null && !!type?.attributes.some((a) => nfc(a.key) === nfc(c.key!));
  // §64 (D-3469): `Linked object` right before `Tags` (after the single type's properties; after `None` on several types).
  const plain = choices.filter((c) => !c.date);
  const linkedAt = (() => { const i = plain.findIndex((c) => c.id === 'tags'); return i < 0 ? plain.length : i; })();
  const linkedNow = grouping && grouping.linked ? nfc(grouping.key) : null;
  const openSub = () => setSub(true);
  const closeSub = () => { setSub(false); linkedRef.current?.focus(); };
  const linkedItem = (
    <div key="linked" ref={linkedRef} role="menuitem" tabIndex={-1} className={`menu-item menu-item-sub${linkedNow ? ' checked' : ''}`} data-group-linked=""
      aria-haspopup="menu" aria-expanded={sub} onClick={openSub}
      onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openSub(); } }}>
      <span className="menu-check" aria-hidden="true">{linkedNow ? <Icon name="check" size={13} /> : null}</span>
      <span className="menu-title">{t('group.linked')}</span>
      {linkedNow && <span className="menu-detail" data-user-content="">{linkedTypeName(linkedNow, types)}</span>}
      <span className="menu-chevron" aria-hidden="true"><Icon name="chevron-right" size={13} /></span>
    </div>
  );
  const item = (key: string, role: 'menuitemradio' | 'menuitem', label: string, run: () => void, attrs: Record<string, string | undefined>, on?: boolean) => (
    <div key={key} role={role} tabIndex={-1} className={`menu-item${on ? ' checked' : ''}`} aria-checked={role === 'menuitemradio' ? !!on : undefined} {...attrs}
      onClick={run} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } }}>
      <span className="menu-check" aria-hidden="true">{on ? <Icon name="check" size={13} /> : null}</span>
      <span className="menu-title">{label}</span>
    </div>
  );
  return createPortal(
    <div ref={ref} role="menu" aria-label={t('group.menu')} className="popup-menu group-menu" style={style} data-popup="group"
      onKeyDown={(e) => {
        const list = items();
        const i = list.indexOf(document.activeElement as HTMLElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (list.length) list[e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length]!.focus();
        } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1]?.focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === 'Tab') e.preventDefault();
      }}>
      <div className="menu-scope" role="presentation" data-scope={scope}>{t(`group.scope.${scope}`)}</div>
      {plain.flatMap((c, i) => [...(i === linkedAt ? [linkedItem] : []), item(c.id, 'menuitemradio', c.id === 'none' ? t('group.none') : groupName(c, type),
        () => act(() => { if (checked !== c.id) onChoose(c); }),
        { 'data-group-choice': nfc(c.id), 'data-user-content': userNamed(c) ? '' : undefined }, checked === c.id)])}
      {linkedAt >= plain.length && linkedItem}
      {dates.length > 0 && <div className="menu-heading menu-group-head" role="presentation" data-heading="dates">{t('group.dates')}</div>}
      {dates.map((c) => item(c.id, 'menuitemradio', sortKeyName(c.key!, type).label,
        () => act(() => { if (checked !== c.id) onChoose({ ...c, ...dateChoiceGrouping(c.key!, grouping ?? null) }); }),
        { 'data-group-choice': nfc(c.id), 'data-group-key': nfc(c.key!), 'data-user-content': dateNamed(c) ? '' : undefined }, checked === c.id))}
      {perOf && (
        <div role="group" aria-label={t('group.perHeading', { attribute: perOf.name })} data-group-per="">
          <div className="menu-heading menu-group-head" aria-hidden="true">{t('group.perHeading', { attribute: perOf.name })}</div>
          {GROUP_PERS.map((p) => item(`per:${p}`, 'menuitemradio', t(`group.per.${p}`),
            () => act(() => { if (perOf.now !== p) onChoose({ id: checked, ...perChoiceGrouping(perOf.key, p), date: true }); }),
            { 'data-per': p }, perOf.now === p))}
        </div>
      )}
      {lanes && <div role="separator" className="menu-sep" />}
      {lanes && (
        <div role="group" aria-label={t('group.lanes')}>
          <div className="menu-group-head" aria-hidden="true">{t('group.lanes')}</div>
          {(['columns', 'rows'] as const).map((l) => item(`lanes:${l}`, 'menuitemradio', t(`group.${l}`), () => act(() => { if (lanes !== l) onLanes(l); }),
            { 'data-lanes-choice': l }, lanes === l))}
        </div>
      )}
      {(offerUseQuery.grouping || offerUseQuery.display) && <div role="separator" className="menu-sep" />}
      {offerUseQuery.grouping && item('useGrouping', 'menuitem', t('group.useQuery'), () => act(() => onUseQuery('grouping')), { 'data-command': 'group.useQuery' })}
      {offerUseQuery.display && item('useDisplay', 'menuitem', t('display.useQuery'), () => act(() => onUseQuery('display')), { 'data-command': 'display.useQuery' })}
      {sub && (
        <LinkedSubmenu subRef={subRef} anchor={linkedRef.current} types={linkedTypeChoices(types)} checked={linkedNow}
          onChoose={(key) => act(() => { if (linkedNow !== nfc(key)) onChoose({ id: linkedChoiceId(key), key: nfc(key), period: false, linked: true }); })}
          onBack={closeSub} />
      )}
    </div>,
    document.body,
  );
}

/** §64: the `Linked object` submenu: a filter field (focused), then one radio per linked type (D-1431's matcher). */
function LinkedSubmenu({ subRef, anchor, types, checked, onChoose, onBack }: {
  subRef: MutableRefObject<HTMLDivElement | null>; anchor: HTMLElement | null; types: TypeDto[]; checked: string | null;
  onChoose: (key: string) => void; onBack: () => void;
}) {
  const [q, setQ] = useState('');
  const field = useRef<HTMLInputElement | null>(null);
  const style = usePopupPlacement(subRef, anchor, 'submenu');
  useEffect(() => { field.current?.focus(); }, []);
  const shown = types.filter((x) => typeMatches(nfc(x.name || x.key), q.normalize('NFC')));
  const radios = () => [...(subRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
  return createPortal(
    <div ref={subRef} role="menu" aria-label={t('group.linked')} className="popup-menu group-linked-menu" style={style} data-popup="group-linked"
      onKeyDown={(e) => {
        // Keys stay in the submenu (React bubbles a portal's events to the Group menu).
        e.stopPropagation();
        const list = radios();
        const i = list.indexOf(document.activeElement as HTMLElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!list.length) return;
          const next = e.key === 'ArrowDown' ? (i < 0 ? 0 : (i + 1) % list.length) : (i <= 0 ? list.length - 1 : i - 1);
          list[next]!.focus();
        } else if (e.key === 'Escape' || (e.key === 'ArrowLeft' && i >= 0)) { e.preventDefault(); onBack(); }
        else if (e.key === 'ArrowLeft' && (e.target as HTMLInputElement).selectionStart === 0 && (e.target as HTMLInputElement).selectionEnd === 0) { e.preventDefault(); onBack(); }
        else if (e.key === 'Tab') e.preventDefault();
        else if (e.key === 'Enter' && i < 0 && shown.length === 1) { e.preventDefault(); onChoose(shown[0]!.key); }
      }}>
      <input ref={field} type="search" className="menu-filter" placeholder={t('group.linkedFilter')} aria-label={t('group.linkedFilter')} value={q}
        onChange={(e) => setQ(e.target.value)} />
      {shown.map((x) => {
        const on = checked !== null && nfc(x.key) === checked;
        const run = () => onChoose(x.key);
        return (
          <div key={nfc(x.key)} role="menuitemradio" tabIndex={-1} className={`menu-item${on ? ' checked' : ''}`} aria-checked={on} data-group-linked-type={nfc(x.key)}
            onClick={run} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); run(); } }}>
            <span className="menu-check" aria-hidden="true">{on ? <Icon name="check" size={13} /> : null}</span>
            <span className="menu-title" data-user-content="">{nfc(x.name || x.key)}</span>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

/** What the palette drives on a surface's controls (`group.open`). */
export type DisplayControlsApi = { openGroup: () => void };

/** The display switch, the Group button and its menu of one surface (a tab's toolbar, a block's header, the query page,
 *  `All <plural>`), with the values that surface shows and the writes it routes (§33.2). */
export function DisplayControls({ display, offered, grouping, groupedWall, lanes, choices, type, scope, disabled, offerUseQuery, apiRef, onDisplay, onGroup, onLanes, onUseQuery }: {
  /** The shown display (slice GR-2, §52.1). */
  display: Display;
  /** The displays this place offers (slice GR-2, §57.1; default List, Table, Wall). */
  offered?: Display[];
  grouping: Grouping;
  /** The `Lanes` part is drawn (a grouped wall). */
  groupedWall: boolean;
  lanes: LanesDto;
  choices: GroupChoice[];
  type: TypeDto | null | undefined;
  scope: GroupScope;
  disabled: string | null;
  offerUseQuery: { grouping: boolean; display: boolean };
  apiRef?: MutableRefObject<DisplayControlsApi | null>;
  onDisplay: (d: Display) => void;
  onGroup: (c: GroupChoice) => void;
  onLanes: (l: LanesDto) => void;
  onUseQuery: (what: 'grouping' | 'display') => void;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement | null>(null);
  if (apiRef) apiRef.current = { openGroup: () => { if (!disabled) setOpen(true); } };
  const checked = checkedChoiceId(grouping, choices);
  return (
    <>
      <DisplaySwitch value={display} offered={offered} disabled={disabled} onChoose={(d) => { if (d !== display) onDisplay(d); }} />
      {/* Slice GR-2 (D-2841): no Group while Graph shows. */}
      {display !== 'graph' && <GroupButton ref={btn} grouping={grouping} type={type} open={open} disabled={disabled} onClick={() => setOpen((o) => !o)} />}
      {open && display !== 'graph' && (
        <GroupMenu anchor={btn.current} scope={scope} choices={choices} checked={checked} grouping={grouping} type={type} lanes={groupedWall ? lanes : null}
          offerUseQuery={offerUseQuery} onChoose={onGroup} onLanes={onLanes} onUseQuery={onUseQuery} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
