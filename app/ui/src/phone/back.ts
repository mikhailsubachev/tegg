// Slice AND-2 (docs/contracts/android-phone.md §8.5; RA12, FR-NAV-03 AC-17, CP-3 → D-2431): what system Back does.
// First match wins: close the topmost layer, else the frame's Back (D-3153, D-3154: the note's content, the
// history, the Menu page stays); without a frame the app goes to the background.
import { flushSync } from 'react-dom';
import { hideKeyboard, nativeState } from './native';

type Layer = { close(): void };

const layers: Layer[] = [];

/** A menu, a sheet, the calendar or a full-screen map registers while open; the last one is on top. */
export function pushLayer(close: () => void): () => void {
  const l: Layer = { close };
  layers.push(l);
  installEscape();
  return () => {
    const i = layers.indexOf(l);
    if (i >= 0) layers.splice(i, 1);
  };
}

export const layerOpen = () => layers.length > 0;

let backFn: (() => boolean) | null = null;

/** The frame's Back: true when the app stays in front; null when no frame is shown. */
export function setHistoryBack(f: (() => boolean) | null): void {
  backFn = f;
}

export function systemBack(): boolean {
  const top = layers[layers.length - 1];
  if (top) {
    // Closed before Back returns, as the system expects.
    flushSync(() => top.close());
    return true;
  }
  // Slice AND-3 (android-edit §10.6, CP-10): unsaved edits wait for a choice in the merge banner or the deleted alert.
  if (focusBlockingAlert()) return true;
  // FR-EDT-07 AC-28: with the keyboard up on a property field, Back closes the keyboard and keeps the typed text (Android
  // does so itself; this holds when the gesture still reaches the page).
  if (nativeState().keyboard && propertyField()) { hideKeyboard(); return true; }
  commitFocusedProperty();
  commitFocusedTitle();
  return backFn ? backFn() : false;
}

/** Slice AND-6 (android-note-tabs §5, FR-EDT-07 AC-28): a value typed into a property field commits on blur; leaving
 *  the note by Back removes the field without a blur, so it is blurred first and the leaving note's flush writes it. */
export function commitFocusedProperty(): void {
  const a = propertyField();
  if (a) flushSync(() => a.blur());
}

/** D-3615 (android-types §3): Android may end a hidden app without asking, so a type's field is committed then. The
 *  folder isn't: a half-typed name would move every note of the type. */
export function commitHiddenTypeField(): void {
  const a = propertyField();
  if (a?.closest('.type-settings') && !a.closest('[data-keep-draft]')) flushSync(() => a.blur());
}

/** android-sync §27.3 (D-3601): the note's title commits on blur too, so Back renames the note before it leaves it. */
function commitFocusedTitle(): void {
  const a = typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null);
  if (a?.matches('.phone-title-row .title-field')) flushSync(() => a.blur());
}

/** The focused property field, if any; also a field of a type's settings (D-3615, android-types §3). */
function propertyField(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const a = document.activeElement as HTMLElement | null;
  return a && a.matches('input, textarea, [contenteditable="true"]') && a.closest('[data-attribute-panel], .type-settings') ? a : null;
}

/** Focuses the merge banner or the deleted alert when one is shown; true when it did. */
export function focusBlockingAlert(): boolean {
  if (typeof document === 'undefined') return false;
  const a = document.querySelector<HTMLElement>('main .phone-merge, main .phone-deleted');
  if (!a) return false;
  a.focus();
  return true;
}

// Escape (a hardware keyboard, the tests) closes the top layer like system Back, wherever the focus is: a layer whose
// own key handler took it has stopped it before it gets here.
let escapeInstalled = false;
function installEscape(): void {
  if (escapeInstalled || typeof document === 'undefined') return;
  escapeInstalled = true;
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const top = layers[layers.length - 1];
    if (!top) return;
    e.preventDefault();
    flushSync(() => top.close());
  });
}
