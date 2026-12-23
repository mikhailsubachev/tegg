// Slice EX-1 (docs/contracts/v1-export.md §1; FR-EXP-02…FR-EXP-04): what a note shows, as plain data for the writers of
// `@tegg/doc`. Embeds come from the embed tree of the read view, queries from the same runs and rules as their blocks, and
// properties from the panel's rows, so an export says what the note says. Nothing here writes.
import { exportQueries, parse, type ExportBody, type ExportDoc, type ExportEmbed, type ExportProperty, type ExportQuery, type ExportRow, type ExportTarget } from '@tegg/doc';
import { buildEmbedTree, type EmbedNode } from '../embeds/tree';
import { t } from '../i18n/catalog';
import type { QueryEnvDto, QueryResultDto, QueryRowDto, QuerySourceDto } from '../ipc/queries';
import type { AttributeDto, EmbedNoteDto, LinkTargetDto, TypeDto } from '../ipc/types';
import { sizeText } from '../media/format';
import { groupLabel } from '../queries/Grouped';
import { labelOfKey, shownColumns } from '../queries/model';
import { noticeOf, stateOf } from '../queries/QueryBlock';
import { formatDate, formatDateTime } from '../read/PropertiesStrip';
import { noteTitle } from '../read/ReadView';
import { attrName, drawnAs } from '../types/optional';
import { panelRows } from '../types/panel';
import { dateText, dateTimeText, nfc, pageFallback, rawText, typeOfValue, wiki } from '../types/util';
import { effectiveDisplay, groupModel, isGrouped, limitApplies, noticeKeys } from '../views/display';

export type ExportDeps = {
  /** `embed_load` with `media: true`, so the files of an embedded note resolve too. */
  embedNotes(paths: string[]): Promise<EmbedNoteDto[]>;
  queryRun(source: QuerySourceDto, host: string | null, env: QueryEnvDto): Promise<QueryResultDto>;
};
type Links = readonly LinkTargetDto[];
type Ctx = { types: TypeDto[]; env: QueryEnvDto; deps: ExportDeps };

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]).filter((x) => !isEmpty(x));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const stemOf = (path: string) => nfc(path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, ''));

/** The export's file name: the note's own, NFC. */
export function exportFileName(path: string, ext: 'md' | 'zip' | 'txt' | 'pdf'): string {
  return `${stemOf(path)}.${ext}`;
}

// ---------------------------------------------------------------- links

/** The title a link without its own text shows; a day is its date (D-320), whatever its file's title. */
function titleOf(l: LinkTargetDto): string {
  if (l.kind === 'daily') {
    const day = [nfc(l.target), l.path ? stemOf(l.path) : ''].find((x) => DAY.test(x));
    if (day) return day;
  }
  return nfc((l.kind === 'unresolved' || l.kind === 'date-missing' ? null : l.title) ?? l.target);
}

function targetOf(l: LinkTargetDto): ExportTarget {
  if (l.kind === 'media' && l.path) return { kind: 'file', path: nfc(l.path) };
  return l.kind === 'note' || l.kind === 'daily' || l.kind === 'date-missing' ? { kind: 'note' } : { kind: 'missing' };
}

function linkOf(links: Links, target: string): LinkTargetDto | undefined {
  const k = nfc(target).trim();
  return links.find((l) => nfc(l.target).trim() === k);
}

/** A text value with each `[[link]]` as its own text or its target's title. */
function linkedText(s: string, links: Links): string {
  return s.replace(/!?(\[\[[^[\]\n]+?\]\])/g, (_m, link: string) => {
    const w = wiki(link)!;
    const l = linkOf(links, w.target);
    return w.alias ?? (l ? titleOf(l) : w.target);
  });
}

// ---------------------------------------------------------------- property values

type Dates = { date: (v: string) => string; dateTime: (v: string) => string };
/** Dates as the note's Properties and `⋯` menu word them, never `Today`: the file is read later. */
const NOTE_DATES: Dates = { date: formatDate, dateTime: formatDateTime };
/** Dates as a query's table words them. */
const CELL_DATES: Dates = { date: dateText, dateTime: dateTimeText };

function valueText(v: unknown, a: Pick<AttributeDto, 'key' | 'type'> | null | undefined, links: Links, d: Dates): string {
  const one = (x: unknown): string => {
    if (typeof x === 'boolean' && a?.type === 'checkbox') return t(x ? 'panel.checked' : 'panel.unchecked');
    if (typeof x !== 'string') return rawText(x);
    if (a?.type === 'date' && DAY.test(x.trim())) return d.date(x.trim());
    if (a?.type === 'date-time' && DATE_TIME.test(x.trim())) return d.dateTime(x.trim());
    return linkedText(x, links);
  };
  return listOf(v).map(one).join(', ');
}

function rangeText(start: unknown, end: unknown, links: Links, d: Dates): string {
  const one = (v: unknown) => valueText(v, { key: '', type: 'date' }, links, d);
  return isEmpty(end) ? one(start) : `${one(start)} – ${one(end)}`;
}

const tagsText = (v: unknown) => listOf(v).map((x) => nfc(rawText(x)).trim().replace(/^#/, '')).filter(Boolean).join(', ');
const reviewText = (v: unknown) => (v === 'reviewed' || v === 'unreviewed' ? t(`review.${v}`) : rawText(v));
const isMedia = (typeKey: string) => typeKey === 'image' || typeKey === 'pdf';

/** The value of `key`; `''` when it has none. */
function propertyText(key: string, a: AttributeDto | null | undefined, data: Record<string, unknown>, typeKey: string, links: Links, d: Dates): string {
  if (a?.type === 'date-range') return rangeText(data[`${key}-start`], data[`${key}-end`], links, d);
  const v = data[key];
  if (isEmpty(v)) return '';
  if (key === 'tags') return tagsText(v);
  if (key === 'review') return reviewText(v);
  if (key === 'created' || key === 'modified') return valueText(v, { key, type: 'date-time' }, links, d);
  if (key === 'size' && isMedia(typeKey) && typeof v === 'number') return sizeText(v);
  return valueText(v, drawnAs(a), links, d);
}

/** A note's header with NFC keys; null when it can't be read. */
function headerOf(doc: ReturnType<typeof parse>): Record<string, unknown> | null {
  if (doc.frontmatterError || doc.frontmatter?.error || (doc.frontmatter && doc.frontmatter.data === null)) return null;
  return Object.fromEntries(Object.entries(doc.frontmatter?.data ?? {}).map(([k, v]) => [nfc(k), v]));
}

function typeFor(types: TypeDto[], data: Record<string, unknown>): TypeDto {
  const typed = typeOfValue(types, data.type);
  return (typed.single ? typed.type : null) ?? pageFallback(types);
}

const property = (name: string, value: string): ExportProperty[] => (value.trim() === '' ? [] : [{ name, value }]);

/** The note's properties: tags, then the panel's rows with a value; none of `Other properties` (D-3523, D-3524). */
function noteProperties(doc: ReturnType<typeof parse>, data: Record<string, unknown>, type: TypeDto, links: Links): ExportProperty[] {
  const rows = panelRows(doc, type).rows.filter((r) => r.attr?.type !== 'file' && !(isMedia(nfc(type.key)) && r.key === 'file'));
  return [...property(t('attr.tags'), tagsText(data.tags)), ...rows.flatMap((r) => property(r.label, propertyText(r.key, r.attr, data, nfc(type.key), links, NOTE_DATES)))];
}

const CARD_TEXT = ['title', 'review', 'body', 'description', 'file'];

/** What an embed's card says besides its title and text, in the order of the type's card. */
function cardProperties(note: EmbedNoteDto, types: TypeDto[]): ExportProperty[] {
  const data = headerOf(parse(note.text ?? ''));
  if (!data) return [];
  const type = typeFor(types, data);
  const keys = [...new Set((note.card?.keys ?? type.cardKeys).map(nfc))].filter((k) => !CARD_TEXT.includes(k));
  return keys.flatMap((k) => {
    const a = type.attributes.find((x) => nfc(x.key) === k);
    if (a?.type === 'file' || (a?.type === 'checkbox' && data[k] === false)) return []; // a card shows only what is checked
    const label = labelOfKey(k);
    return property(a ? attrName(a) : label ? t(label) : k, propertyText(k, a, data, nfc(type.key), note.links, NOTE_DATES));
  });
}

// ---------------------------------------------------------------- queries

function cellText(row: QueryRowDto, key: string, a: AttributeDto | undefined, types: TypeDto[]): string {
  if (key === 'type') return types.find((x) => nfc(x.key) === nfc(row.type))?.name ?? row.type;
  if (key === 'created' || key === 'modified') return dateTimeText(row[key]);
  return propertyText(key, a, row.values, nfc(row.type), row.links, CELL_DATES);
}

/** One query block as its note shows it: its title, its message, its rows (v1-export §1). */
async function queryOf(body: string, host: string, c: Ctx): Promise<ExportQuery> {
  const r = await c.deps.queryRun({ kind: 'fence', body }, host, c.env);
  const state = stateOf(r, false, false);
  // The index is still being built: an export without the results, or with only some, would look complete, so there is none.
  if (state === 'loading' || (state === 'ok' && !r.indexReady)) throw new Error('the query has no results yet');
  const { def } = r;
  const title = def?.title ?? r.name ?? '';
  const only = (message: string): ExportQuery => ({ title, display: 'list', columns: [], groups: [], more: null, message });
  const notice = r.broken[0] ? noticeOf(r.broken[0], c.types) : null;
  if (state === 'draft') return only(t('query.block.draft'));
  if (state === 'notFound') return only(t('query.block.notFound', { name: r.name ?? '' }));
  if (state === 'trashed') return only(t('query.block.trashed', { name: r.name ?? '' }));
  if (state === 'unreadable') return only(t('query.block.unreadable', { line: r.line ?? 1 }));
  if (state === 'needsHost' || state === 'needsContext') return only(t('query.block.needsContext'));
  if (state === 'noType') return only(notice ?? '');

  const notices = [...(notice ? [notice] : []), ...noticeKeys(r).map((key) => t('query.block.brokenKey', { key }))];
  if (state === 'noResults' || !def) return only([...notices, t('query.block.noResults')].join(' '));

  const shown = effectiveDisplay(r);
  const grouped = isGrouped(r) && !!r.group;
  const display = shown === 'table' ? 'table' : 'list';
  const columns: { key: string; label: string; attr?: AttributeDto }[] = [];
  if (display === 'table') {
    const own = { ...def, columns: r.usage?.columns ?? def.columns };
    const choices = shownColumns(own, c.types);
    const type = def.types.length === 1 ? c.types.find((x) => nfc(x.key) === nfc(def.types[0]!)) : undefined;
    for (const key of new Set(own.columns.map(nfc))) {
      if (key === 'title' || !choices.has(key)) continue;
      const attr = type?.attributes.find((x) => nfc(x.key) === key);
      const label = key === 'type' ? t('ts.type') : attr ? attrName(attr) : key === 'modified' ? t('typePage.modified') : t(labelOfKey(key) ?? key);
      columns.push({ key, label, attr });
    }
  }
  const rowOf = (row: QueryRowDto): ExportRow => ({ path: nfc(row.path), cells: [nfc(row.title), ...columns.map((x) => cellText(row, x.key, x.attr, c.types))] });
  const rowsAt = (at: number[]) => at.flatMap((i) => (r.rows[i] ? [rowOf(r.rows[i]!)] : []));

  let groups: ExportQuery['groups'];
  let left = 0;
  if (grouped) {
    // A wall draws every lane; a list and a table only the groups with rows and the current period (D-2184, D-2682).
    const lanes = shown === 'wall'
      ? r.group!.lanes.map((l) => ({ ...l, current: !!l.current, rows: [...new Set([...l.cards, ...l.days.flatMap((d) => d.cards)].map((x) => x.row))] }))
      : groupModel(r, shown);
    groups = lanes.map((g) => ({ name: nfc(groupLabel(g, r.group!, def, c.types, c.env)), rows: rowsAt(g.rows) }));
  } else {
    const count = limitApplies(shown, false) ? Math.min(Math.max(1, def.limit ?? 50), r.rows.length) : r.rows.length;
    left = r.rows.length - count;
    groups = [{ name: null, rows: r.rows.slice(0, count).map(rowOf) }];
  }
  return {
    title, display, columns: display === 'table' ? [t('typePage.title'), ...columns.map((x) => x.label)] : [], groups,
    more: left > 0 ? t('export.moreNotShown', { count: left }) : null, message: notices.length ? notices.join(' ') : null,
  };
}

// ---------------------------------------------------------------- the note and its embeds

async function bodyOf(b: { path: string; text: string; title: string; from: number; to: number; links: Links; embeds: EmbedNode[] }, c: Ctx): Promise<ExportBody> {
  const links: Record<string, ExportTarget> = {};
  const linkTitles: Record<string, string> = {};
  for (const l of b.links) {
    const key = nfc(l.target);
    if (Object.hasOwn(links, key)) continue;
    links[key] = targetOf(l);
    linkTitles[key] = titleOf(l);
  }
  const [embeds, queries] = await Promise.all([
    Promise.all(b.embeds.map((e) => embedOf(e, c))),
    Promise.all(exportQueries(b.text, b.from, b.to).map((q) => queryOf(q, b.path, c))),
  ]);
  return { path: b.path, title: b.title, text: b.text, from: b.from, to: b.to, broken: headerOf(parse(b.text)) === null, links, linkTitles, embeds, queries };
}

async function embedOf(e: EmbedNode, c: Ctx): Promise<ExportEmbed> {
  const base = { value: e.value, line: e.line, properties: [] as ExportProperty[], body: null };
  // Missing or in the trash: its name as written.
  const title = e.state === 'broken' || e.state === 'trashed' ? nfc(e.target.target) : titleOf(e.target);
  if (e.state !== 'ok' || e.mode === 'link' || !e.note || e.note.text === null) return { ...base, show: 'title', title };
  if (e.mode === 'card') return { ...base, show: 'card', title, properties: cardProperties(e.note, c.types) };
  if (!e.section || e.section.kind === 'missing') return { ...base, show: 'title', title };
  const { from, to } = e.section;
  const body = await bodyOf({ path: nfc(e.note.path), text: e.note.text, title, from, to, links: e.note.links, embeds: e.children }, c);
  return { ...base, show: e.section.kind === 'whole' ? 'full' : 'part', title, body };
}

/** An Image or PDF object's own file (D-3522). */
function fileOf(value: unknown, links: Links): ExportDoc['file'] {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const target = nfc(wiki(value)?.target ?? value.trim());
  const l = linkOf(links, target);
  const to: ExportTarget = l?.kind === 'media' && l.path ? { kind: 'file', path: nfc(l.path) } : { kind: 'missing' };
  const at = to.kind === 'file' ? to.path : target;
  return { name: at.slice(at.lastIndexOf('/') + 1), target: to };
}

/** Everything an export of `note` needs. Rejects when an embedded note or a query can't be read, never leaves it out. */
export async function buildExport(note: { path: string; text: string; links: LinkTargetDto[] }, types: TypeDto[], env: QueryEnvDto, deps: ExportDeps): Promise<ExportDoc> {
  const c: Ctx = { types, env, deps };
  const doc = parse(note.text);
  const path = nfc(note.path);
  const byTarget = new Map(note.links.flatMap((l) => [[nfc(l.target), l], [l.target, l]] as const));
  const tree = await buildEmbedTree({ path, text: note.text, links: byTarget }, types, deps.embedNotes, { readOnly: true });
  const data = headerOf(doc);
  // A header that can't be read is part of what the note shows (FR-EXP-04 AC-4).
  const body = await bodyOf({ path, text: note.text, title: noteTitle(doc, path), from: data ? doc.bodyStart : 0, to: note.text.length, links: note.links, embeds: tree.embeds }, c);
  if (!data) return { ...body, properties: [], file: null };
  const type = typeFor(types, data);
  return { ...body, properties: noteProperties(doc, data, type, note.links), file: isMedia(nfc(type.key)) ? fileOf(data.file, note.links) : null };
}
