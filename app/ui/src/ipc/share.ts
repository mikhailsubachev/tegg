// Slice SH (docs/contracts/android-share.md §5.3): the pending share's commands, Android only. Saving is
// `capture_create` with `share` (ipc/capture.ts).
import { invoke } from './android';

export type ShareRefusal = 'unsupported' | 'tooLarge' | 'unreadable';
export type ShareFileDto = { index: number; name: string; mediaType: string | null; size: number; pages: number | null; error: ShareRefusal | null };
export type ShareDraftDto = { type: string | null; title: string; text: string; tags: string[]; removed: number[]; noteId: string };
export type ShareDto = {
  id: string; action: string; mimeType: string | null; text: string | null; subject: string | null; title: string | null;
  processText: string | null; files: ShareFileDto[]; draft: ShareDraftDto | null;
  /** Entries after this one. */
  waiting: number;
  /** A vault is open but its folder is gone. */
  vaultMissing: boolean;
};

export const shareIpc = {
  /** The first pending share, after reconciling; writes no vault file. */
  current: () => invoke<ShareDto | null>('share_current'),
  draftSet: (id: string, draft: ShareDraftDto) => invoke<void>('share_draft_set', { id, draft }),
  discard: (id: string) => invoke<void>('share_discard', { id }),
  /** After a save or a discard: the toast, and back to the other app after the last one. */
  done: (saved: boolean) => invoke<void>('share_done', { saved }),
};
