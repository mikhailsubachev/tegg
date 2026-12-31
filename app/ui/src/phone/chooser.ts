// Slice AND-3 (docs/contracts/android-edit.md §10.3): the phone's type sheet in chooser mode. Search's `as…`, the `[[`
// panel's `Create “<q>” as…` and the Create offer's `Type` ask App to open the sheet; a row tap returns the type's key
// instead of navigating. Nothing is written by choosing.

/** D-3605: a draft's type button. `current` is the draft's type, selected at opening; the default keeps its mark.
 *  `onClose` runs when the sheet closes without a choice. */
export type ChooserOptions = { current?: string; onClose?: () => void };
type Handler = (onPick: (key: string) => void, o: ChooserOptions) => void;
let closer: (() => void) | null = null;
let handler: Handler | null = null;

export function setTypeChooserHandler(h: Handler | null, close: (() => void) | null = null): void {
  handler = h;
  closer = close;
}

/** Opens the type sheet; `onPick` gets the chosen key. False when no frame can show it (the desktop). */
export function chooseType(onPick: (key: string) => void, o: ChooserOptions = {}): boolean {
  if (!handler) return false;
  handler(onPick, o);
  return true;
}

/** Closes the sheet without a choice (its draft was saved meanwhile, D-3605). */
export function closeTypeChooser(): void {
  closer?.();
}
