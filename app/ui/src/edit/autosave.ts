// Autosave for one open note (docs/contracts/ms3-shell.md §13.3, D-179): a debounce with a 1 s maximum wait, one
// `note_write` in flight per note with the last known version as base (FR-EDT-08 AC-4…AC-6), paused while a
// composition is open (AC-12), a retry every 5 s after an Io failure (AC-11), and a flush that the page awaits before
// leaving (AC-7). A Conflict or Gone result stops saving until the user chooses (FR-SYN-03 AC-13, AC-17).
import { parse, setAttribute } from '@tegg/doc';
import { VerifyError, type TeggEditor } from '@tegg/editor';
import { ipc } from '../ipc/client';
import type { VersionDto } from '../ipc/types';

export type SaveState = 'saved' | 'saving' | 'failed' | 'conflict' | 'readOnly';
export type Failure = 'io' | 'verify' | null;
export type ConflictInfo = { mine: string; theirs: string; theirsVersion: VersionDto };

const IDLE_MS = 300;
const MAX_WAIT_MS = 1000;
const RETRY_MS = 5000;
/** A rename whose end never came (a lost event) doesn't keep the user on the page for ever. */
const RENAME_WAIT_MS = 60_000;

export class Saver {
  private changes = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private firstAt: number | null = null;
  private running: Promise<void> | null = null;
  private blocked = false;
  private disposed = false;
  /** Bumped when a rename moved the note (4C, ms4-jobs §9): a write started before it is stale. */
  private generation = 0;
  /** A rename of this note is running: writes wait for it (its `moved`, or `release` when it renamed nothing). */
  private holding = false;
  /** `changes` when the hold began, if only the title was unsaved then: the job writes that. */
  private heldAt: number | null = null;
  /** Set from the start of a rename to its end (`moved`, `release`): what a flush with unsaved edits waits for. */
  private rename: { ended: Promise<void>; end: () => void } | null = null;
  state: SaveState = 'saved';
  /** FR-SYN-03 AC-21 (v0.52 H9): the text of the write on its way, and of the last one that landed. The watcher reports
   *  these writes too; a disk text equal to either is this note's own save, not an external change. */
  writing: string | null = null;
  lastWritten: string | null = null;
  failure: Failure = null;
  /** 4B (ms4-daily §4.1): while a Daily Note is virtual, its first save is this call instead of `note_write`;
   *  it returns the new path and version, and is cleared once it succeeds. */
  create: ((text: string) => Promise<{ path: string; version: VersionDto }>) | null = null;
  /** 4B (D-334): a last change to the saved text (a Daily Note's title fix), applied in the editor too. */
  transform: ((text: string) => string) | null = null;
  /** FR-DLY-05 AC-2 (PR #38 review): the next save holds only the review toggle, so it skips `transform`. */
  skipTransform = false;
  /** D-522: the draft's title was committed, so its first write happens even when the document is as it opened (a
   *  title carried over from a draft of another type, FR-VLT-05 AC-4). */
  forceFirst = false;
  /** The document as opened (a virtual note's first write needs a changed document, D-323). */
  private openedDoc: TeggEditor['editor']['state']['doc'];

  constructor(
    public path: string,
    private ed: TeggEditor,
    public base: VersionDto | null,
    private on: {
      state: (s: SaveState, f: Failure) => void;
      conflict: (c: ConflictInfo) => void;
      gone: () => void;
      written: (text: string, v: VersionDto) => void;
    },
    /** True while a typed command is still open (the slash menu's `/query`): not saved until it closes. */
    private paused: () => boolean = () => false,
  ) {
    this.openedDoc = ed.editor.state.doc;
  }

  private set(s: SaveState, f: Failure = null) {
    this.state = s;
    this.failure = f;
    if (!this.disposed) this.on.state(s, f);
  }

  /** The editor content or title changed. */
  changed() {
    this.changes++;
    if (this.blocked) return;
    // A first write that failed is retried on the next keystroke (FR-DLY-02 AC-8).
    if (this.create && this.retry) { clearTimeout(this.retry); this.retry = null; }
    if (this.state !== 'failed') this.set('saving');
    this.schedule();
  }

  /** A write is on its way (also a retry, whose state is still `failed`). */
  get busy(): boolean {
    return this.running !== null;
  }

  get pending(): boolean {
    return this.timer !== null || this.running !== null || this.retry !== null || this.state === 'saving' || this.state === 'failed';
  }

  private schedule() {
    if (this.disposed || this.blocked || this.retry) return;
    const now = Date.now();
    if (this.firstAt === null) this.firstAt = now;
    const wait = Math.max(0, Math.min(IDLE_MS, this.firstAt + MAX_WAIT_MS - now));
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, wait);
  }

  /** Saves now and waits for every write (⌘S, leaving the note, the source toggle). While a rename of this note runs, its
   *  unsaved edits wait for the rename and are then written at the new path (D-3601): the page must not go before that. An
   *  app going to the background (`composing`) can't wait; its page keeps a recovery copy. */
  async flush(o?: { composing?: boolean }): Promise<void> {
    await this.flushNow(o);
    const r = this.rename;
    if (!r || o?.composing || this.blocked || !this.unsaved || this.changes === this.heldAt) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([r.ended, new Promise<void>((ok) => { timer = setTimeout(ok, RENAME_WAIT_MS); })]);
    clearTimeout(timer);
    await this.flushNow();
  }

  private get unsaved(): boolean {
    return this.state === 'saving' || this.state === 'failed';
  }

  private async flushNow(o?: { composing?: boolean }): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    if (this.blocked) return;
    // Slice AND-3 (android-edit §11.1, CP-6): the phone going to the background saves the document as shown, the
    // composing word included (ProseMirror has read it into the doc); every other write keeps waiting for a composition.
    if (o?.composing) this.ignoreComposing = true;
    try {
      await this.run();
      // A change made while the last write was running.
      if (!this.blocked && this.state === 'saving') await this.run();
    } finally {
      if (o?.composing) this.ignoreComposing = false;
    }
  }

  /** Set by `flush({ composing: true })` while its writes run. */
  private ignoreComposing = false;

  private run(): Promise<void> {
    if (this.running) {
      const r = this.running;
      return r.then(() => (this.timer === null && this.state === 'saving' && !this.blocked ? this.run() : undefined));
    }
    this.running = this.writeOnce().finally(() => { this.running = null; });
    return this.running;
  }

  private async writeOnce(): Promise<void> {
    if (this.blocked || this.disposed || this.holding) return;
    // A composition (dead keys, IME) isn't text yet: wait until it ends (FR-EDT-08 AC-12). The same for an open
    // slash menu, whose `/query` is a command being typed (FR-EDT-03 AC-5).
    if ((this.ed.view.composing && !this.ignoreComposing) || this.paused()) {
      this.timer = setTimeout(() => { this.timer = null; void this.run(); }, 150);
      return;
    }
    // This write saves everything changed so far: a debounce armed meanwhile (a flush's second write after the first
    // write's `transform` reported a change) has nothing left to do and would keep `pending` true (bug_l6_fr_edt_08).
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.firstAt = null;
    const mark = this.changes;
    let text: string | null;
    try {
      text = await this.ed.save();
    } catch (e) {
      if (e instanceof VerifyError) this.set('failed', 'verify');
      else this.set('failed', 'io');
      return;
    }
    // FR-DLY-02 AC-3: on a virtual Daily Note any change of the document counts (Enter adds an empty block that
    // serializes to the same bytes); a change undone before the save leaves the editor clean and writes nothing (D-323).
    if (text === null && this.create && (this.forceFirst || !this.ed.editor.state.doc.eq(this.openedDoc))) text = this.ed.text();
    if (text === null) {
      if (this.changes === mark) this.set('saved');
      return;
    }
    const skip = this.skipTransform;
    this.skipTransform = false;
    if (this.transform && !skip) {
      const fixed = this.transform(text);
      if (fixed !== text) { this.ed.applyFrontmatter(fixed); text = fixed; }
    }
    const path = this.path;
    const gen = this.generation;
    this.writing = text;
    try {
      let r: { version: VersionDto };
      if (this.create) {
        const made = await this.create(text);
        this.create = null;
        this.path = made.path;
        r = made;
      } else {
        r = await ipc.noteWrite(path, text, this.base);
      }
      this.writing = null;
      this.lastWritten = text;
      if (gen !== this.generation) { this.schedule(); return; }
      this.base = r.version;
      this.ed.markSaved(text);
      this.on.written(text, r.version);
      if (this.changes === mark) this.set('saved');
      else this.schedule();
    } catch (err) {
      this.writing = null;
      const e = err as { kind?: string; theirs?: string; theirsVersion?: VersionDto };
      // The note moved while this write was on its way (a rename, its undo or redo): write again at the new path.
      if (gen !== this.generation) { this.schedule(); return; }
      if (e.kind === 'Conflict' && e.theirsVersion) {
        this.blocked = true;
        this.set('conflict');
        this.on.conflict({ mine: text, theirs: e.theirs ?? '', theirsVersion: e.theirsVersion });
      } else if (e.kind === 'Gone' || e.kind === 'NotFound') {
        this.blocked = true;
        this.set('conflict');
        this.on.gone();
      } else {
        this.set('failed', 'io');
        if (!this.retry && !this.disposed) {
          this.retry = setTimeout(() => {
            this.retry = null;
            void this.run();
          }, RETRY_MS);
        }
      }
    }
  }

  /** A job moved the note to `path` with `base` as its version there (4C, ms4-jobs §9, FR-FMT-08 AC-5). */
  moved(path: string, base: VersionDto) {
    this.generation++;
    this.path = path;
    this.base = base;
    this.release();
  }

  /** Holds the note for a rename, once its file is still the one the editor holds. False, and nothing is held, when an
   *  edit made elsewhere is on disk already: the merge banner shows instead, as the rename would carry the
   *  other edit into the new file and the next save would take it away (NFR-REL-02, D-3601). The check writes nothing, so
   *  Undo of the rename still restores the title from before it (FR-LNK-03 AC-14). */
  async holdForRename(title: string): Promise<boolean> {
    if (this.blocked) return false;
    this.begin();
    const disk = await ipc.noteRead(this.path).catch(() => null);
    if (disk && this.base && disk.version.hash !== this.base.hash && disk.text !== this.writing) {
      await this.flushNow();
      // With nothing unsaved (the title was autosaved), or when that save couldn't be written, no write found the other
      // edit: the file is looked at again, and what differs from the editor's version is a conflict.
      const now = this.blocked ? null : await ipc.noteRead(this.path).catch(() => null);
      if (now && !this.blocked && this.base && now.version.hash !== this.base.hash && now.text !== this.writing) {
        this.block();
        this.on.conflict({ mine: this.ed.text(), theirs: now.text, theirsVersion: now.version });
      }
    }
    if (this.blocked) { this.end(); return false; }
    this.hold();
    // The job writes `title` and `modified`: with no other edit unsaved, leaving the note needn't wait for it.
    const titled = (x: string) => setAttribute(parse(setAttribute(parse(x), 'title', title)), 'modified', '');
    this.heldAt = disk && titled(disk.text) === titled(this.ed.text()) ? this.changes : null;
    return true;
  }

  /** A rename of this note runs, or its new text isn't in the editor yet. */
  get renaming(): boolean { return this.rename !== null; }

  private begin() {
    if (this.rename) return;
    let end = () => {};
    const ended = new Promise<void>((ok) => { end = ok; });
    this.rename = { ended, end };
  }

  private end() {
    this.heldAt = null;
    this.rename?.end();
    this.rename = null;
  }

  /** A rename of this note starts: a write already on its way is stale, the next ones wait (ms4-jobs §9). */
  hold() {
    this.begin();
    this.holding = true;
    this.generation++;
  }

  /** The rename finished: saving goes on. */
  release() {
    this.end();
    if (!this.holding) return;
    this.holding = false;
    if (this.state === 'saving' || this.state === 'failed') this.schedule();
  }

  /** Try again now (the alert's button). */
  retryNow() {
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    void this.run();
  }

  /** The user resolved a conflict or a deleted file: saving goes on from `base`. */
  resume(base: VersionDto | null, state: SaveState = 'saved') {
    this.blocked = false;
    this.base = base;
    this.set(state);
  }

  /** Stop saving while the merge dialog or the deleted alert is open (FR-SYN-03 AC-13, AC-17). */
  block() {
    this.blocked = true;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    this.set('conflict');
  }

  isBlocked() {
    return this.blocked;
  }

  /** FR-VLT-05 AC-4 (D-550): an unwritten draft replaced by a draft of another type is never written. */
  discard() {
    this.blocked = true;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
  }

  dispose() {
    this.disposed = true;
    this.end();
    if (this.timer) clearTimeout(this.timer);
    if (this.retry) clearTimeout(this.retry);
  }
}
