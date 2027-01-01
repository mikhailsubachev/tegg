// @tegg/editor: the block editor on source blocks (ADR 0002), ported from spike S2 (D-83).
// Public interface: docs/contracts/ms3-shell.md §13.3.
export { createEditor, blockSelKey, type ConversionRecord, type EditorOptions, type Now, type QueryBlockInfo, type TeggEditor } from './editor'
export { embedTarget, linkText, noteHref, type LinkChoice } from './links'
export { slashItems, SLASH_BLOCK, type Due, type SlashItem } from './slash'
export { VerifyError } from './sourceDoc'
export { OPERATIONS, applyOperation } from './ops'
export { leaveCodeBlock, wikiLabel } from './schema'
export { createLatencyProbe, createProbeTrigger } from './probe'
export { chipAtCaret, linkTarget, type ChipExtra, type EditorUi, type EmbedHandle, type LinkGesture, type LinkInfo, type MindmapCtl, type MindmapEdit, type MindmapFolds, type MindmapHandle, type QueryCtl } from './present'
export { insertEmbeds } from './media'
export { formatState, type FormatState } from './format'
export { compareCells, type TableAction, type TableInfo } from './tables'
