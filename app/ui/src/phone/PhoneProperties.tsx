// Slice AND-3 (docs/contracts/android-edit.md §10.5) gave the phone its properties' entry here; slice AND-6
// (docs/contracts/android-note-tabs.md §1, §5.2; D-3043, D-3053) replaces the strip and the sheet with the Properties
// tab, which reuses AND-3's editors through `AttributePanel variant="tab"`. This module stays the phone's entry.
export { PropertiesTab as PhoneProperties } from './PropertiesTab';
