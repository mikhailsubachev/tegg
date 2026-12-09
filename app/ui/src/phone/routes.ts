// Slice AND-2 (docs/contracts/android-phone.md §7; RA9, D-2409…D-2411, D-2437): the phone's own routes and the
// desktop routes it doesn't offer.
import type { RouteDef } from '../shell/registry';

export const PHONE_ROUTES: RouteDef[] = [
  { id: 'settings', name: 'phone.settings', purpose: 'purpose.phone.settings', status: { built: true }, reqs: ['FR-SET-01'], design: 'Mobile2 N20' },
  { id: 'settings/storage', name: 'phone.settings.storage', purpose: 'purpose.phone.settingsStorage', status: { built: true }, reqs: ['FR-SET-01', 'FR-VLT-01'], design: 'Mobile2 N20' },
  // Slice AND-4 (docs/contracts/android-sync.md §12.2): Settings › Sync, its list of skipped items, and the setup.
  { id: 'settings/sync', name: 'sync.title', purpose: 'purpose.phone.settingsSync', status: { built: true }, reqs: ['FR-SET-01', 'FR-SYN-20', 'FR-SYN-21'], design: 'Mobile Y1' },
  { id: 'settings/sync/skipped', name: 'sync.skippedTitle', purpose: 'purpose.phone.syncSkipped', status: { built: true }, reqs: ['FR-SYN-20'], design: 'Mobile Y1' },
  { id: 'sync/setup', name: 'sync.setup', purpose: 'purpose.phone.syncSetup', status: { built: true }, reqs: ['FR-VLT-01', 'FR-SYN-20'], design: 'Mobile Y1' },
  // Slice AND-5a (docs/contracts/android-graph.md §3, D-3016): the graph's empty page, reached from the bottom bar.
  { id: 'graph', name: 'phone.graph', purpose: 'purpose.phone.graph', status: { built: true }, reqs: ['FR-GRP-01', 'FR-UX-04'], design: 'MobileGraph G1' },
];

// Slice AND-5a (android-graph §3): `graph/<path>` is offered.
export const PHONE_NOT_OFFERED: readonly string[] = [
  'home', 'trash', 'type-settings/<type>', 'help/shortcuts', 'settings/shortcuts',
  'settings/menu-bar', 'settings/trash-history', 'settings/previews', 'settings/backups', 'broken-links', 'duplicate-titles',
];

export const phoneRouteOffered = (id: string) => !PHONE_NOT_OFFERED.includes(id);
