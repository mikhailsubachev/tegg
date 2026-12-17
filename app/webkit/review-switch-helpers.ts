// Re-exports for review_switch.ac.test.ts, which works on two fixtures (types and type-moves): the helpers of the types
// fixture, and one text reader. No AC assertions here.
import type { Locator } from '@playwright/test';
import { nfc } from './types-helpers';

export {
  P, append, callsOf, eventually, fileText, fileWhen, gotoSettings, main, must, nfc, openTypes, original, runCommand, section, seen, swap, typeFile, typesVault,
  type FakeCoreHandle,
} from './types-helpers';

export const flatText = async (loc: Locator) => nfc((await loc.first().innerText()).replace(/\s+/g, ' ').trim());
