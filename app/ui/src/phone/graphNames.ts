// Slice AND-5a (docs/contracts/android-graph.md §4.6; FR-UX-08 AC-39, D-3022): a node's name for TalkBack: title,
// type, connections and depth, in one `aria-label` (no `aria-description` on the phone).
import { t } from '../i18n/catalog';
import { typeNameOf } from '../links/icons';
import { displayTitle } from '../graph/graphModel';
import type { GraphNodeDto } from '../graph/types';

export function phoneNodeName(node: GraphNodeDto, vault = false): string {
  // Slice VG (R275): the vault graph has no depths, so no depth part.
  if (vault) return t('phone.graph.vaultNodeName', { title: displayTitle(node), type: typeNameOf(node.typeKey), connections: t('graph.connectionsCount', { count: node.degree }) });
  return t('phone.graph.nodeName', {
    title: displayTitle(node),
    type: typeNameOf(node.typeKey),
    connections: t('graph.connectionsCount', { count: node.degree }),
    depth: node.depth === 0 ? t('phone.graph.depthCentre') : t('phone.graph.depthSteps', { count: node.depth }),
  });
}
