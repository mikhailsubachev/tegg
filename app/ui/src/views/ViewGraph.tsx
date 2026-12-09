// Slice GR-2 (docs/contracts/v1-views.md part six §56.1, §57): the Graph display of a type-page view tab or `All
// <plural>`. Compile-only stub: renders nothing until the slice builds it.
import type { ReactElement, Ref } from 'react';
import type { QueryRowDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';

export type ViewGraphStatus = { nodes: number; edges: number; truncated: boolean; showAll: boolean; zoom: number };

export function ViewGraph(_props: {
  rows: QueryRowDto[];
  viewName: string;
  type: TypeDto;
  types: TypeDto[];
  sizeByLinks: boolean;
  refresh: number;
  onOpen(path: string, how: 'click' | 'key'): void;
  onFocusTab(): void;
  apiRef?: Ref<{ zoom(d: 'in' | 'out' | 'fit'): void; status(): ViewGraphStatus }>;
}): ReactElement | null {
  return null;
}
