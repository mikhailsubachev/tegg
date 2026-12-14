// Slice NH, part three (docs/contracts/note-header.md §3.4; D-3312): Aliases and Source are properties of the type. Until
// their kind is changed (Source only) they keep the controls, cells and pills they always had: Aliases a list of names,
// Source free text with links.
import { OPTIONAL_KEYS } from '@tegg/schema';
import { t } from '../i18n/catalog';
import type { AttributeDto } from '../ipc/types';

/** `a` is Aliases or Source in its own kind. */
export function isPlainOptional(a: { key: string; type: string } | null | undefined): boolean {
  return !!a && a.type === 'text' && OPTIONAL_KEYS.includes(a.key.normalize('NFC'));
}

/** The attribute that decides how a value is checked and drawn: none for a plain Aliases or Source. */
export function drawnAs<A extends Pick<AttributeDto, 'key' | 'type'>>(a: A | null | undefined): A | undefined {
  return a && !isPlainOptional(a) ? a : undefined;
}

const NAMES: Record<string, string> = { aliases: 'Aliases', source: 'Source' };

/** An attribute's name as drawn: Aliases and Source with the name every type starts with are UI text (NFR-OTH-02). */
export function attrName(a: { key: string; name: string }): string {
  const key = a.key.normalize('NFC');
  return NAMES[key] !== undefined && a.name === NAMES[key] ? t(`attr.${key}`) : a.name;
}
