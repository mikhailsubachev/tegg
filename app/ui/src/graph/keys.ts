// The node's sort key (v1-graph §1.6) and the name it shows (D-711), with no imports of their own: `labels.ts` needs them
// and `graphModel.ts` → `room.ts` → `labels.ts` would otherwise be an import cycle (slice VG: `labels.ts` loaded first
// read `LABEL` before it was defined). `graphModel.ts` re-exports both.
import type { GraphNodeDto, NodeIdDto } from './types';

/** §1.6: the path for objects, `tag:<key>` for tag nodes. */
export function sortKey(id: NodeIdDto): string {
  return 'path' in id ? id.path : `tag:${id.tag}`;
}

/** The name a node has in a phrase and on its label: its title, `#<name>` for a tag. */
export function displayTitle(node: GraphNodeDto): string {
  return node.typeKey === 'tag' ? `#${node.title}` : node.title;
}
