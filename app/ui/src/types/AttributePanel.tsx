// The editable attribute panel on the note route (FR-EDT-07, FR-TYP-08 AC-7…AC-12; ms3-shell §14.6, §14.7):
// the region `Properties` with the type's attributes in schema order, then Tags, Aliases, Source, Review, Created,
// Modified, then `Other properties (<n>)`. Each control commits a value; the page turns it into the next note text
// with @tegg/doc (setValue / setRange) and hands it to the editor's save path (applyFrontmatter, D-240). The panel
// never adds or removes properties (D-72).
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { applyTaskChange, localDate, parse, parseDate, setRange, setValue, type Doc } from '@tegg/doc';
import { localIso } from '../newNote';
import { taskState } from '@tegg/schema';
import { appZone } from '../zone';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import type { AttributeDto, LinkTargetDto, TypeDto } from '../ipc/types';
import { formatDate, formatDateTime } from '../read/PropertiesStrip';
import { propIcon } from '../phone/propIcons';
import { DISABLED_CONTROLS, showDue } from '../shell/registry';
import { Icon, LucideIcon, typeIconName } from '../shell/Icon';
import { CheckboxControl, MultiSelectControl, SelectControl } from './controls/ChoiceControls';
import { joinDesc, WarnIcon, type Value } from './controls/common';
import { DateControl, DateRangeControl, DateTimeControl } from './controls/DateControls';
import { AliasesControl, RelationControl } from './controls/ListControls';
import { TextControl, type TextKind } from './controls/TextControl';
import { linkParts } from './controls/LinkedText';
import { panelRows, type PanelRow } from './panel';
import { isPlainOptional } from './optional';
import { attrTypeLabel, nfc, rawText } from './util';
import { queryNav } from '../queries/nav';

/** `(doc) => next text`: one committed edit; false when it couldn't be applied. */
export type Commit = (edit: (doc: Doc) => string) => boolean;
export type PanelApi = { focusFirst: () => void };

const READ_ONLY_CONTROL: Record<string, string> = { file: 'ctl.rowFile', color: 'ctl.rowColor', recurrence: 'ctl.rowRecurrence' };

function readOnlyReason(row: PanelRow): string {
  const r = row.attr?.readOnlyReason;
  const ctl = r ? READ_ONLY_CONTROL[r] : undefined;
  const def = ctl ? DISABLED_CONTROLS.find((c) => c.label === ctl) : undefined;
  if (def) return t('panel.editingComes', { due: showDue(def.due) });
  return t('panel.unsupported', { type: attrTypeLabel(row.attr?.type ?? '') });
}

/** Slice OC (FR-TYP-01 AC-13, FR-EDT-07 AC-22; D-2070): a property's icon before its label, hidden from the
 *  accessibility tree (the label's name stays the Name). */
function labelIcon(attr: AttributeDto | null | undefined) {
  return attr?.resolvedIcon ? <LucideIcon icon={attr.resolvedIcon} dataIcon={attr.icon ?? attr.resolvedIcon.name} size={12} className="attr-icon" /> : null;
}
/** Slice NH (note-header §1.3; RA36, D-3301): every row of the phone's Properties tab starts with an icon. */
function rowIcon(key: string, attr: AttributeDto | null | undefined) {
  const { icon, dataIcon } = propIcon(key, attr);
  return <span className="phone-prop-icon" data-row-icon="" aria-hidden="true"><LucideIcon icon={icon} dataIcon={dataIcon} size={18} /></span>;
}

/** Relation targets of the note's frontmatter (rows and Other properties), resolved once per change of the head. */
export function useLinks(path: string, text: string): Map<string, LinkTargetDto> {
  const [links, setLinks] = useState<Map<string, LinkTargetDto>>(new Map());
  const targets = useMemo(() => {
    const data = parse(text).frontmatter?.data ?? {};
    const out = new Set<string>();
    // Whole-value relations, and links inside text values (D-249, D-257).
    const scan = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(scan);
      else if (typeof v === 'string') for (const p of linkParts(v)) if ('target' in p) out.add(nfc(p.target));
    };
    Object.values(data).forEach(scan);
    return [...out].sort();
  }, [text]);
  const key = targets.join('\n');
  useEffect(() => {
    let live = true;
    if (!targets.length) { setLinks(new Map()); return; }
    ipc.linkResolve(path, targets).then((r) => { if (live) setLinks(new Map(r.map((x) => [nfc(x.target), x]))); }, () => {});
    return () => { live = false; };
  }, [key, path]);
  return links;
}

export function AttributePanel({ apiRef, text, type, types, path, editable, open = true, onToggle, otherOpen, onToggleOther, onCommit, onOpen, onOpenSource, onLeaveLast, variant, readOnlyReason: roReason, review }: {
  /** Slice AND-3 (android-edit §10.5, FR-EDT-07 AC-24, AC-25): the phone's `Properties` sheet: no collapse head, the
   *  read-only rows Type (a link to the type page), Title, Created and Modified, rows of at least 48 px, every control
   *  but a text input carrying `phone.prop:<key>`, Other properties shown without their button. The desktop passes
   *  nothing. */
  variant?: 'sheet' | 'tab';
  /** Slice AND-6 (android-note-tabs §5.2): the Properties tab's `Review` row control (`ReviewCheck`). */
  review?: React.ReactNode;
  /** Slice AND-3 (§7.1): why the sheet's controls are disabled (a read-only mode), for `aria-description`. */
  readOnlyReason?: string | null;
  /** 5A-1 (FR-TSK-08 AC-3, D-486): the Source chip opens its note at this note's embed. */
  onOpenSource?: (path: string) => void;
  apiRef?: Ref<PanelApi>;
  /** The note text whose frontmatter is in effect (saved or committed, not yet saved). */
  text: string;
  type: TypeDto;
  types: TypeDto[];
  path: string;
  editable: boolean;
  /** D-127: the `Properties` header collapses the panel, as in the read view; the state is per machine. */
  open?: boolean;
  onToggle?: () => void;
  otherOpen: boolean;
  onToggleOther: () => void;
  onCommit: Commit;
  onOpen: (path: string) => void;
  /** ⏎ in the last row: the body gets the focus. */
  onLeaveLast?: () => void;
}) {
  const doc = useMemo(() => parse(text.replace(/^﻿/, '')), [text]);
  // FR-EDT-07 AC-34 (D-3325): on the Mac the review control at the top of the note stands for the `Review` row. The row
  // stays for a value that control can't show, and in templates, which have no such control.
  const reviewOnTop = variant === undefined && !path?.normalize('NFC').startsWith('_templates/');
  const model = useMemo(() => {
    const m = panelRows(doc, type);
    if (!reviewOnTop) return m;
    const keep = (r: PanelRow) => r.key !== 'review' || r.attr !== null || r.validity.state === 'invalid';
    return { ...m, rows: m.rows.filter(keep), hidden: m.hidden.filter(keep) };
  }, [doc, type, reviewOnTop]);
  const otherCount = model.hidden.length + model.other.length;
  const links = useLinks(path, text);
  const linked = { links, types, onOpen, path };
  const firstRefs = useRef<(HTMLElement | null)[]>([]);
  const focusRow = (i: number) => {
    for (let j = i; j < firstRefs.current.length; j++) {
      const el = firstRefs.current[j];
      if (el && el.isConnected) { el.focus(); return; }
    }
    onLeaveLast?.();
  };
  useImperativeHandle(apiRef, () => ({ focusFirst: () => focusRow(0) }));

  const set = (key: string, v: Value) => onCommit((d) => (type.key === 'task' && key === 'status' && typeof v === 'string' ? taskStatus(d, v) : setValue(d, key, v)));
  /** FR-TSK-01 AC-4, D-472: on a task, Status follows the task rules (`completed` set into Done, removed out of it). */
  const taskStatus = (d: Doc, to: string): string => {
    const opts = type.attributes.find((x) => x.key === 'status')?.options ?? [];
    const stateOf = (label: unknown) => { const o = opts.find((x) => x.label === (typeof label === 'string' ? label.normalize('NFC') : null)); return o ? taskState(o) : 'open'; };
    const firstOpen = opts.find((o) => taskState(o) === 'open')?.label ?? to;
    const r = applyTaskChange(d.text, { kind: 'status', to, toState: stateOf(to), fromState: stateOf(d.frontmatter?.data?.status), firstOpen, now: localIso(new Date(Date.now())) });
    return r ? r.text : d.text;
  };
  // FR-TSK-09 AC-2: an open task's Due row shows the overdue highlight (R44).
  const overdue = useMemo(() => {
    if (type.key !== 'task') return false;
    const data = doc.frontmatter?.data ?? {};
    const due = typeof data.due === 'string' ? data.due.trim() : null;
    if (!due || !parseDate(due)) return false;
    const opt = type.attributes.find((x) => x.key === 'status')?.options.find((o) => o.label === (typeof data.status === 'string' ? data.status.normalize('NFC') : null));
    const state = opt ? taskState(opt) : 'open';
    return (state === 'open' || state === 'in-progress') && due < localDate(Date.now(), appZone());
  }, [doc, type]);
  const rowControl = (row: PanelRow, i: number) => {
    const ref = (el: HTMLElement | null) => { firstRefs.current[i] = el; };
    const next = () => focusRow(i + 1);
    const a = row.attr;
    const invalidWhole = row.validity.state === 'invalid' && row.validity.items.length === 0;
    const invalidItems = row.validity.state === 'invalid' ? row.validity.items : [];
    const label = a ? attrTypeLabel(a.type) : row.key === 'review' ? attrTypeLabel('select') : '';
    const validityMsg = invalidWhole ? (a?.type === 'select' || row.key === 'review' ? t('panel.notOption') : t('panel.invalid', { type: label })) : null;
    const desc = joinDesc(a?.description, row.required ? t('panel.required') : null, validityMsg);
    const disabled = !editable || !row.editable;
    // 5A-1: on a Task, `completed` is set by completing (D-472) and `recurrence` is v1.0 (D-381): both read-only.
    if (type.key === 'task' && a && (a.key === 'completed' || a.key === 'recurrence')) {
      const shown = a.key === 'completed' && typeof row.raw === 'string' ? formatDateTime(row.raw) : rawText(row.raw);
      return (
        <button type="button" className="raw-value" tabIndex={0} data-command="panel.editRecurrence" aria-disabled="true" aria-label={a.name} ref={ref}
          aria-description={a.key === 'completed' ? t('task.completedAuto') : t('due.comingIn', { due: 'v1.0' })}>
          <span data-user-content>{shown}</span>
        </button>
      );
    }
    if (a && (!a.supported || a.readOnlyReason)) {
      return <span className="raw-value" tabIndex={0} aria-description={readOnlyReason(row)} data-user-content>{rawText(row.raw)}</span>;
    }
    // Slice AND-6 (§5.2, FR-EDT-07 AC-29): a read-only note's Properties tab shows its controls aria-disabled with the reason.
    if (!editable && !(variant === 'tab' && roReason)) return <span className="value-text" data-user-content>{rawText(row.raw)}</span>;
    if (isPlainOptional(a)) {
      if (row.key === 'aliases') return <AliasesControl name={row.label} raw={row.raw} desc={desc} disabled={disabled} inputRef={ref} onNext={next} onValue={(v) => set('aliases', v)} />;
      // D-248, D-256: free text on every type that has it, with links (D-257).
      const toSource = onOpenSource ? { ...linked, onOpen: (p: string) => onOpenSource(p), scrollToEmbedOf: path } : linked;
      return <TextControl name={row.label} desc={desc} raw={row.raw} kind="text" disabled={disabled} inputRef={ref} onNext={next} linked={toSource}
        onValue={(v) => set('source', v)} />;
    }
    if (!a) {
      if (row.key === 'review') {
        if (variant === 'tab' && review) return review;
        return <SelectControl name={row.label} desc={desc} raw={row.raw} invalid={invalidWhole} disabled={disabled} inputRef={ref}
          choices={[{ value: 'unreviewed', label: t('review.unreviewed') }, { value: 'reviewed', label: t('review.reviewed') }]} onValue={(v) => set('review', v)} />;
      }
      return <span className="value-text">{rawText(row.raw)}</span>;
    }
    const common = { name: a.name, desc, raw: row.raw, disabled, inputRef: ref };
    switch (a.type) {
      case 'text': case 'long-text':
        return <TextControl {...common} kind={a.type as TextKind} invalid={invalidWhole} onNext={next} linked={linked} onValue={(v) => set(a.key, v)} />;
      case 'number': case 'url': case 'email':
        return <TextControl {...common} kind={a.type as TextKind} invalid={invalidWhole} onNext={next} onValue={(v) => set(a.key, v)} />;
      case 'checkbox':
        return <CheckboxControl {...common} invalid={invalidWhole} onValue={(v) => set(a.key, v)} />;
      case 'date':
        return <DateControl {...common} invalid={invalidWhole} onNext={next} onValue={(v) => set(a.key, v)} />;
      case 'date-time':
        return <DateTimeControl {...common} invalid={invalidWhole} onNext={next} onValue={(v) => set(a.key, v)} />;
      case 'date-range':
        return <DateRangeControl {...common} invalid={invalidWhole} onNext={next} onRange={(s, e) => onCommit((d) => setRange(d, a.key, s, e))} />;
      case 'select':
        // A Task's Status isn't cleared from the panel (D-471, D-472: it would count as Open with `completed` left).
        return <SelectControl {...common} invalid={invalidWhole} clearable={!(type.key === 'task' && a.key === 'status')} choices={a.options.map((o) => ({ value: nfc(o.label), label: o.label, color: o.color }))} onValue={(v) => set(a.key, v)} />;
      case 'multi-select':
        return <MultiSelectControl {...common} invalidItems={invalidWhole ? [] : invalidItems} choices={a.options.map((o) => ({ value: nfc(o.label), label: o.label, color: o.color }))}
          onValue={(v) => set(a.key, v)} />;
      case 'relation':
        return <RelationControl {...common} to={a.to} multiple={a.multiple} links={links} types={types} path={path} invalidWhole={invalidWhole} invalidItems={invalidItems}
          onOpen={onOpen} onValue={(v) => set(a.key, v)} />;
    }
    return <span className="value-text" data-user-content>{rawText(row.raw)}</span>;
  };

  // The sheet: `phone.prop:<key>` on each row's first control that isn't a text input (§10.5), and a read-only mode's
  // reason on every control.
  const box = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if ((variant !== 'sheet' && variant !== 'tab') || !box.current) return;
    box.current.querySelectorAll<HTMLElement>('.attr-row[data-key]').forEach((row) => {
      const key = nfc(row.getAttribute('data-key') ?? '');
      // A chip's remove button is not the row's control: a tap on `phone.prop:<key>` must open the choices, never
      // remove the first value (FR-EDT-07 AC-24 (g)); a control with a popup (Add, a select) comes first.
      const ctls = [...row.querySelectorAll<HTMLElement>('.attr-value button, .attr-value input, .attr-value [role="checkbox"], .attr-value [role="combobox"], .attr-value [role="button"], .attr-value [contenteditable="true"]')]
        .filter((el) => !(el.matches('input[type="text"], input:not([type]), [contenteditable="true"], .chip-remove') || el.getAttribute('role') === 'textbox'));
      const ctl = ctls.find((el) => el.hasAttribute('aria-haspopup')) ?? ctls[0];
      if (ctl && ctl.getAttribute('data-command') !== `phone.prop:${key}`) ctl.setAttribute('data-command', `phone.prop:${key}`);
      // FR-UX-03 AC-60: the row's other controls (a value's link, its remove button) carry the row's id too, numbered
      // in document order (`phone.prop:<key>:<n>`), so every control in the sheet runs a registered command; the
      // desktop panel's own ids (`panel.list.*`) are not registered on the phone.
      let n = 0;
      row.querySelectorAll<HTMLElement>('.attr-value a, .attr-value button, .attr-value [role="link"], .attr-value [role="button"], .attr-value [role="checkbox"]').forEach((el) => {
        if (el === ctl || el.matches('input, [contenteditable="true"]') || el.getAttribute('role') === 'textbox') return;
        const id = `phone.prop:${key}:${++n}`;
        if (el.getAttribute('data-command') !== id) el.setAttribute('data-command', id);
      });
    });
    if (roReason) {
      box.current.querySelectorAll<HTMLElement>('button, input, textarea, select, [role="checkbox"], [role="combobox"], [role="textbox"], [contenteditable]').forEach((el) => {
        if (el.closest('a')) return;
        el.setAttribute('aria-disabled', 'true');
        el.setAttribute('aria-description', roReason);
      });
    }
  });
  const sheet = variant === 'sheet';
  // Slice AND-6: the Properties tab's Other properties, expanded in place (never stored, FR-STO-07 AC-22).
  const [tabOther, setTabOther] = useState(false);
  const data = doc.frontmatter?.data ?? {};
  const fixedRow = (key: string, label: string, value: React.ReactNode) => (
    <div key={key} className="attr-row attr-fixed" data-fixed={key}>
      <span className="attr-label">{label}</span>
      <span className="attr-value">{value}</span>
    </div>
  );
  const stamp = (k: 'created' | 'modified') => (typeof data[k] === 'string' ? formatDateTime(data[k] as string) : rawText(data[k]));
  if (variant === 'tab') {
    // Slice AND-6 (android-note-tabs §5.2; FR-EDT-07 AC-27…AC-29, D-3053, D-3054, D-3064): the Properties tab's list:
    // Type first (a link, no control), then the desktop panel's rows in its order, each a list item named by its label,
    // then `Other properties (<n>)`. No `Add property`, `Change type…` or delete control.
    const otherShown = tabOther || !editable;
    const otherLabel = t('panel.otherButton', { count: otherCount });
    return (
      <ul ref={(el) => { box.current = el; }} role="list" aria-label={t('phone.properties.list')} className="attr-panel attr-panel-tab phone-properties" data-attribute-panel="">
        <li data-row="type" aria-label={t('ts.type')} className="attr-row attr-fixed">
          {rowIcon('type', null)}
          <span className="attr-label" data-row-label="">{t('ts.type')}</span>
          <span className="attr-value" data-row-value="">
            <a href="#" className="attr-type-link" data-command={`goto.type:${type.key}`} onClick={(e) => { e.preventDefault(); queryNav()?.go({ id: 'type/<type>', param: type.key }); }}>
              <Icon name={typeIconName(type.key, type.icon)} dataIcon={type.icon ?? typeIconName(type.key, type.icon)} size={16} /><span data-user-content>{type.name}</span>
            </a>
          </span>
        </li>
        {model.rows.map((row, i) => {
          const emptyRequired = row.required && row.validity.state === 'empty';
          return (
            <li key={row.key} className={`attr-row ${row.required ? 'required' : ''}`} data-key={row.key} data-attribute={row.key} data-row={row.key} aria-label={row.label}>
              {rowIcon(row.key, row.attr)}
              <span className="attr-label" data-row-label="" data-user-content={row.attr ? '' : undefined}>{row.label}</span>
              <span className="attr-value" data-row-value="" data-overdue={row.key === 'due' && overdue ? 'true' : undefined}>
                {rowControl(row, i)}
                {emptyRequired && editable && <span className="required-warning"><WarnIcon />{t('panel.required')}</span>}
              </span>
            </li>
          );
        })}
        {otherCount > 0 && (
          <li data-row="other" aria-label={otherLabel} className="attr-row attr-other">
            <button type="button" className="other-props" aria-expanded={otherShown} data-row-label="" data-command="phone.prop:other"
              onClick={() => { if (editable) setTabOther((o) => !o); }}>
              <Icon name={otherShown ? 'chevron-down' : 'chevron-right'} size={12} />
              {otherLabel}
            </button>
            {otherShown && (
              <ul className="other-list" aria-label={t('panel.otherList')}>
                {model.hidden.map((row, j) => (
                  <li key={`h:${row.key}`} className={`attr-row ${row.required ? 'required' : ''}`} data-key={row.key} data-attribute={row.key} aria-label={row.label}>
                    {rowIcon(row.key, row.attr)}
                    <span className="attr-label" data-user-content={row.attr ? '' : undefined}>{row.label}</span>
                    <span className="attr-value">{rowControl(row, model.rows.length + j)}</span>
                  </li>
                ))}
                {model.other.map((o) => (
                  <li key={o.key} className="attr-row" aria-label={o.key}>
                    <span className="attr-label" data-user-content>{o.key}</span>
                    <span className="attr-value value-text" data-user-content>{otherText(o.value)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )}
      </ul>
    );
  }
  // FR-EDT-07 AC-33 (D-3322): no `Properties` link with nothing under it, as in the read view.
  if (!sheet && model.rows.length === 0 && otherCount === 0) return null;
  return (
    <section ref={box} className={`attr-panel${sheet ? ' attr-panel-sheet' : ''}`} data-attribute-panel="" aria-label={t('props.title')}>
      {sheet && (
        <div className="attr-grid attr-fixed-rows">
          {fixedRow('type', t('ts.type'), (
            <a href="#" className="attr-type-link" data-command={`goto.type:${type.key}`} onClick={(e) => { e.preventDefault(); queryNav()?.go({ id: 'type/<type>', param: type.key }); }}>
              <Icon name={typeIconName(type.key, type.icon)} size={14} /><span data-user-content>{type.name}</span>
            </a>
          ))}
          {fixedRow('title', t('typePage.title'), <span className="value-text" data-user-content>{rawText(data.title ?? '')}</span>)}
          {data.created !== undefined && fixedRow('created', t('attr.created'), <span className="value-text">{stamp('created')}</span>)}
          {data.modified !== undefined && fixedRow('modified', t('attr.modified'), <span className="value-text">{stamp('modified')}</span>)}
        </div>
      )}
      {onToggle && variant !== 'sheet' && (
        <button type="button" className="properties-head" aria-expanded={open} data-command="note.toggleProperties" onClick={onToggle}>
          <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
          {t('props.title')}
        </button>
      )}
      {open && (<>
      <div className="attr-grid">
        {model.rows.map((row, i) => {
          const userNamed = !!row.attr;
          const emptyRequired = row.required && row.validity.state === 'empty';
          return (
            <div key={row.key} className={`attr-row ${row.required ? 'required' : ''}`} data-key={row.key} data-attribute={row.key} data-row={row.key}
              {...(sheet ? { role: 'group', 'aria-label': row.label } : {})}>
              <span className="attr-label" title={row.attr?.description ?? undefined} data-user-content={userNamed ? '' : undefined} data-row-label="">{labelIcon(row.attr)}{row.label}</span>
              <span className="attr-value" data-row-value="" data-overdue={row.key === 'due' && overdue ? 'true' : undefined}>
                {rowControl(row, i)}
                {emptyRequired && editable && <span className="required-warning"><WarnIcon />{t('panel.required')}</span>}
              </span>
            </div>
          );
        })}
      </div>
      {otherCount > 0 && !sheet && ( // D-314: no button when there is nothing under it
        <button type="button" className="other-props" aria-expanded={otherOpen} data-command="panel.otherProperties" onClick={onToggleOther}>
          <Icon name={otherOpen ? 'chevron-down' : 'chevron-right'} size={12} />
          {t('panel.otherButton', { count: otherCount })}
        </button>
      )}
      {(otherOpen || sheet) && otherCount > 0 && (
        <ul className="other-list" aria-label={t('panel.otherList')}>
          {model.hidden.map((row, j) => ( // FR-TYP-17: hidden properties keep their controls (D-316)
            <li key={`h:${row.key}`} className={`attr-row ${row.required ? 'required' : ''}`} data-key={row.key} data-attribute={row.key}>
              <span className="attr-label" title={row.attr?.description ?? undefined} data-user-content={row.attr ? '' : undefined}>{labelIcon(row.attr)}{row.label}</span>
              <span className="attr-value">{rowControl(row, model.rows.length + j)}</span>
            </li>
          ))}
          {model.other.map((o) => (
            <li key={o.key} className="attr-row">
              <span className="attr-label" data-user-content>{o.key}</span>
              <span className="attr-value value-text" data-user-content>{otherText(o.value)}</span>
            </li>
          ))}
        </ul>
      )}
      </>)}
    </section>
  );
}

/** Other properties as read-view FR-TYP-08 AC-3 shows them: dates in the region format, lists joined. */
function otherText(v: unknown): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return formatDateTime(v);
  if (typeof v === 'boolean') return t(v ? 'panel.checked' : 'panel.unchecked');
  if (Array.isArray(v)) return v.map(otherText).join(', ');
  return rawText(v);
}
