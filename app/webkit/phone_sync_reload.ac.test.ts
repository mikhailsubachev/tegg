// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md FR-SYN-20 AC-4 (L5p: a
// Mac save of the open note, with no unsaved edit, reloads it once, in place, with no banner; AND-3 FR-SYN-03 AC-40).
// Contract docs/contracts/android-sync.md §10.3: "Downloads, moves and deletes reach the page as the core's usual file
// events, so AND-3's reload and follow-by-`id` work unchanged". This guards behaviour that exists before AND-4, so it
// passes before the build and is committed only with the owner's `Red-First-Exempt` trailer. Written from the ACs and
// the contract only (D-61).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { editorText, eventually, h1Is, mergeBanner, needBody, sleep } from './phone-helpers';
import { P, startSyncPhone, syncVault } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const vylet = (line: string) => `---\nid: 01JBAN4000000000000000S001\ntype: page\ntitle: Výlet\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\n${line}\n`;
const vault = () => syncVault(() => undefined);

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-4 (L5p: the reload)

test('fr_syn_20_ac4_one_mac_save_is_one_change', async ({ page }) => {
  const core = await startSyncPhone(page, { vault: vault(), route: `note/${P.vylet}` });
  await needBody(page, 'Výlet');
  assert.ok(await h1Is(page, 'Výlet'), 'Výlet is open with no unsaved edit');
  const reads = (await core.calls()).filter((c) => c.cmd === 'note_read').length;
  await core.setFile(P.vylet, vylet('Plán cesty z Macu.'));
  const text = await eventually(async () => (await editorText(page)) ?? '', (t) => t.includes('Plán cesty z Macu.'), 3000);
  assert.ok(text.includes('Plán cesty z Macu.'), 'the note reloads in place with the new bytes');
  await sleep(800);
  assert.equal((await core.calls()).filter((c) => c.cmd === 'note_read').length - reads, 1, 'it reloads once');
  assert.equal(await mergeBanner(page).count(), 0, 'no banner');
  assert.ok(await h1Is(page, 'Výlet'), 'the same note stays open');
});
