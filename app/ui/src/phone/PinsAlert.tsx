// Slice AND-3 (android-edit §2.4 row 14; FR-HOM-02 AC-33, FR-SYN-03 AC-42): `Pin` / `Unpin` run from `More actions`
// on pages other than the Menu page, which holds the Pinned section and its alert. The section's alert (pinned.md's
// `pinned.changedOutside`, `pinned.saveFailed`) is shown here instead, where the phone's notices are.
import { usePins } from '../pinned/store';

export function PinsAlert({ menuShown }: { menuShown: boolean }) {
  const { alert } = usePins();
  if (!alert || menuShown) return null;
  return <div role="alert" className="phone-notice phone-pins-alert">{alert.text}</div>;
}
