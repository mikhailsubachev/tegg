// Slice GR-2 (docs/contracts/v1-views.md part six §56.1, §57; views.md part seven R247…R251; D-2838…D-2845,
// D-2859…D-2879): the pure model of a Graph display on a type-page view. Compile-only stubs: the slice builds them.
import type { GraphModel, NodeKey } from '../graph/graphModel';
import type { QueryRowDto } from '../ipc/queries';
import type { TypeDto } from '../ipc/types';

export type Display = 'list' | 'table' | 'wall' | 'graph';
export type Place = 'tab' | 'all' | 'block' | 'page';
export type AmongNodeDto = { path: string; objectId: string | null; title: string; typeKey: string; degree: number; index: number };
export type AmongResultDto = { nodes: AmongNodeDto[]; edges: unknown[]; total: number; truncated: boolean };
export const GRAPH_CAP = 150;
export const SHOW_ALL_MAX = 1000;

const notYet = (what: string): never => { throw new Error(`views/viewGraphModel.${what}: not built yet (slice GR-2)`); };

export function offeredDisplays(_place: Place, _phone: boolean): Display[] { return notYet('offeredDisplays'); }
export function shownDisplay(_effective: Display, _place: Place, _phone: boolean): Display { return notYet('shownDisplay'); }
export function graphPaths(_rows: QueryRowDto[], _filter: { text: string; tags: string[] }): string[] { return notYet('graphPaths'); }
export function amongModel(_result: AmongResultDto, _opts: { sizeByLinks: boolean }): GraphModel { return notYet('amongModel'); }
export function positionOrder(_result: AmongResultDto): NodeKey[] { return notYet('positionOrder'); }
export function firstStop(_result: AmongResultDto): NodeKey | null { return notYet('firstStop'); }
export function unlinked(_result: AmongResultDto): string[] { return notYet('unlinked'); }
export function footerText(_result: AmongResultDto, _noun: string, _mode: 'click' | 'hover' | 'off'): string { return notYet('footerText'); }
export function bannerText(_state: { truncated: boolean; showAll: boolean; drawn: number }, _total: number, _noun: string): { text: string; showAll: boolean } | null { return notYet('bannerText'); }
export function canvasName(_view: string, _count: number, _noun: string): string { return notYet('canvasName'); }
export function nodeDescription(_node: AmongNodeDto, _result: AmongResultDto): string { return notYet('nodeDescription'); }
export function nounOf(_type: Pick<TypeDto, 'name' | 'plural'>, _count: number): string { return notYet('nounOf'); }
