// Aliases and Source as properties a type may be without (D-3305, D-3312; docs/contracts/note-header.md §3.1, §3.2).
// The twin of `tegg-schema`'s optional.rs. A TypeDto's `attributes` are the effective list already; these take it as
// well as a type file's own items.
import type { AttributeDto } from './index';

export const OPTIONAL_KEYS: readonly string[] = ['aliases', 'source'];

type Holder<A> = { attributes?: readonly A[] | null; removed?: readonly string[] | null };

const nfc = (s: string) => s.normalize('NFC');

/** `item`: in `attributes` (wins over `removed`); `absent`: named in `removed`; `implicit`: neither. */
export function optionalState(type: Holder<{ key: string }>, key: string): 'item' | 'implicit' | 'absent' {
  if ((type.attributes ?? []).some((a) => nfc(a.key) === key)) return 'item';
  return (type.removed ?? []).includes(key) ? 'absent' : 'implicit';
}

/** The definition of an implicit one. Aliases is a list of names: `text` with `multiple`. */
function implicitDef(key: string): AttributeDto {
  return {
    key, name: key === 'aliases' ? 'Aliases' : 'Source', type: 'text', supported: true, readOnlyReason: null, default: null, required: false, options: [], to: null,
    multiple: key === 'aliases', description: null, builtIn: false, icon: null, resolvedIcon: null,
  };
}

/** The type's properties: its items, then the implicit ones, Aliases first. */
export function effectiveAttributes<A extends { key: string; type: string }>(type: Holder<A>): A[] {
  const implicit = OPTIONAL_KEYS.filter((k) => optionalState(type, k) === 'implicit').map((k) => implicitDef(k) as unknown as A);
  return [...(type.attributes ?? []), ...implicit];
}
