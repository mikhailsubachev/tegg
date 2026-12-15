// The note's subtitle and read-only Properties strip (FR-TYP-08 display, D-147, D-154, D-160; ms3-shell §11.3).
// Placed between the title and the body; collapsible, the state is machine-local UI state (D-127).
import { chipParts, chipReference, RefAnchor, TagRef } from '../links/ChipParts';
import { parse } from '@tegg/doc';
import { ipc } from '../ipc/client';
import { t } from '../i18n/catalog';
import { region } from '../i18n/collate';
import type { LinkTargetDto, TypeDto } from '../ipc/types';
import { Icon, typeIconName } from '../shell/Icon';
import { chipIcon } from '../links/icons';
import { requestOffer } from '../links/offer';
import { openDate } from '../daily/open';
import { dateTimeSetting, formatDate as formatDateWith, formatDateTime as formatDateTimeWith } from '../i18n/dates';
import { appZone } from '../zone';
import { attributeRows, type AttrRow } from './properties';
import { useTagLook } from '../tags/store';

const locale = () => region() ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');

/** `YYYY-MM-DD` in the region locale's medium format, never shifted by a time zone (FR-FMT-11). */
export function formatDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const s = dateTimeSetting(); // FR-SET-03 (D-566): ISO and Long when chosen
  if (s && s.date !== 'region') return formatDateWith(m[0], s);
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** A date-time in the machine's zone (D-104): medium date and short time (D-160). */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const s = dateTimeSetting();
  if (s && (s.date !== 'region' || s.time !== 'region')) return formatDateTimeWith(iso, s, appZone());
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}

type Props = {
  text: string;
  links: Map<string, LinkTargetDto>;
  open: boolean;
  onToggle: () => void;
  onOpen: (path: string) => void;
  onTag: (key: string) => void;
};

function LinkChip({ target, links, onOpen, from }: { target: string; links: Map<string, LinkTargetDto>; onOpen: (path: string) => void; from?: string }) {
  const info = links.get(target) ?? links.get(target.normalize('NFC'));
  const ok = info && info.path && (info.kind === 'note' || info.kind === 'daily' || info.kind === 'trashed');
  const dated = info?.kind === 'date-missing'; // never broken (FR-DLY-08 AC-8)
  const kind = ok ? info!.kind : dated ? 'date-missing' : 'unresolved';
  const icon = chipIcon(info?.type ?? (dated ? 'daily-note' : 'page'));
  const parts = ok ? chipParts(info) : null; // D-600
  // Slice P (R104 row 4): a reference; a broken one offers Create where the note is known (FR-LNK-04 AC-4).
  const reference = chipReference({ info, target, from: from ?? '', onOpen });
  return (
    <RefAnchor
      reference={from === undefined ? { ...reference, createOffer: undefined } : reference}
      href="#"
      className={`chip link-chip kind-${kind}`}
      data-link-kind={kind}
      aria-description={ok ? parts?.description ?? undefined : dated ? undefined : t('link.noNote', { target })}
      {...parts?.attrs}
    >
      {(ok || dated) && (parts?.icon ?? <Icon name={icon.glyph} dataIcon={icon.def} size={13} />)}
      <span data-user-content>{ok ? info!.title ?? target : target}</span>
      {parts?.suffix}
    </RefAnchor>
  );
}

function Value({ row, p }: { row: AttrRow; p: Props }) {
  const look = useTagLook();
  const v = row.value;
  switch (v.kind) {
    case 'text':
    case 'number':
      return <span data-user-content>{v.text}</span>;
    case 'checkbox':
      return <span role="checkbox" aria-checked={v.checked} aria-readonly="true" aria-label={row.label} className={`check ${v.checked ? 'on' : ''}`} tabIndex={0} />;
    case 'date':
      return <span>{formatDate(v.date)}</span>;
    case 'datetime':
      return <span>{formatDateTime(v.datetime)}</span>;
    case 'range':
      return <span>{formatDate(v.start)} – {formatDate(v.end)}</span>;
    case 'tags':
      return (
        <span className="chips">
          {v.tags.map((tag) => {
            const key = tag.normalize('NFC').toLowerCase();
            return (
              <TagRef key={tag} tagKey={key} className="chip tag-chip" style={look(tag).style} onTag={p.onTag}>
                <span data-user-content>#{look(tag).name}</span>
              </TagRef>
            );
          })}
        </span>
      );
    case 'links':
      return (
        <span className="chips">
          {v.targets.map((x) => <LinkChip key={x} target={x} links={p.links} onOpen={p.onOpen} />)}
        </span>
      );
    case 'list':
      return <span data-user-content>{v.items.join(', ')}</span>;
    case 'review':
      return <span>{v.value === 'unreviewed' || v.value === 'reviewed' ? t(`review.${v.value}`) : v.value}</span>;
    case 'yaml':
      return <code className="yaml-source" data-user-content>{v.source}</code>;
  }
}

export function Properties(p: Props) {
  const doc = parse(p.text.replace(/^﻿/, ''));
  if (doc.frontmatter?.error || doc.frontmatterError) return null;
  // No description subtitle on objects (D-313). Tags are the row under the title, the dates are in `⋯` (FR-TYP-08
  // AC-18); previews share `attributeRows` and keep them.
  const rows = attributeRows(doc).rows.filter((r) => !['tags', 'created', 'modified'].includes(r.key));
  return (
    <>
      {rows.length > 0 && (
        <section className="properties" aria-label={t('props.title')}>
          <button type="button" className="properties-head" aria-expanded={p.open} data-command="note.toggleProperties" onClick={p.onToggle}>
            <Icon name={p.open ? 'chevron-down' : 'chevron-right'} size={12} />
            {t('props.title')}
          </button>
          {p.open && (
            <dl className="properties-grid">
              {rows.map((r) => (
                <div key={r.key} className="property">
                  <dt data-user-content={r.label === r.key ? '' : undefined}>{r.label}</dt>
                  <dd>
                    <Value row={r} p={p} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </>
  );
}

/** Slice P (D-936 a): a preview of an empty body shows every attribute, read-only, without the collapse toggle. */
export function PropertyRows({ rows, links, from, emails }: { rows: AttrRow[]; links: Map<string, LinkTargetDto>; from: string; emails?: Set<string> }) {
  const p: Props = { text: '', links, open: true, onToggle: () => {}, onOpen: () => {}, onTag: () => {} };
  void from;
  if (rows.length === 0) return null;
  return (
    <section className="properties preview-properties" aria-label={t('props.title')}>
      <dl className="properties-grid">
        {rows.map((r) => (
          <div key={r.key} className="property">
            <dt data-user-content>{r.label}</dt>
            <dd>
              {emails?.has(r.key) && r.value.kind === 'text'
                ? <a href="#" className="external-link" data-user-content onClick={(e) => { e.preventDefault(); void ipc.openExternal(`mailto:${(r.value as { text: string }).text.trim()}`).catch(() => {}); }}>{r.value.text}</a>
                : <Value row={r} p={p} />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
