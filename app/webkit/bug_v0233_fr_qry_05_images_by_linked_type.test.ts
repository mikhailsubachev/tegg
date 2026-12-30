// Regression test for the owner's report on 0.23.3 (2026-12-29: "group by Linked to does not work for images"), the UI's
// part: a query of images grouped by Linked: Projekt draws an image under the project that embeds its file, and an open view
// follows an embed that is added to or removed from a project, which is neither a result nor of the query's types (D-3604,
// FR-QRY-09). FR-QRY-05 AC-86 steps 1, 3 and 4. The core's part is
// crates/tegg-core/tests/bug_v0233_fr_qry_05_images_by_linked_type.rs.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadFixtureVault } from '../ui/test/fake-core';
import { board, eventually, lanes, queryRoute } from './views-display-helpers';
import { startQueries } from './queries-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const nfc = (s: string) => s.normalize('NFC');
const image = (n: string) => `---\ntype: image\ntitle: ${n}\nfile: "[[${n}.png]]"\n---\n`;
const APARTMAN = 'Projekty/Apartmán.md';
const ZAHRADA = 'Projekty/Zahrada.md';
const EMBED = '\n![dům](../_attachments/dům.png)\n';

const drawn = async (page: Page) => JSON.stringify((await lanes(board(page))).map((l) => [l.id, l.cards]));

test('bug_v0233_fr_qry_05_ac86_images_by_the_notes_that_use_them_live', async ({ page }) => {
  const v = { ...loadFixtureVault('tests/fixtures/vaults/linked-grouping', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Propojení' };
  delete v.files['README.md'];
  const key = (p: string) => Object.keys(v.files).find((k) => nfc(k) === nfc(p))!;
  const [apartman, zahrada] = [v.files[key(APARTMAN)]!, v.files[key(ZAHRADA)]!];
  v.files['Images/dům.md'] = image('dům');
  v.files['Images/volná.md'] = image('volná');
  v.files[key(APARTMAN)] = apartman + EMBED;
  v.files['.tegg/queries/Obrázky.yml'] = 'title: Obrázky\ntypes: [image]\nsort: [{ by: title, order: asc }]\ngroup_by: { linked: projekt }\nview: wall\n';
  await page.setViewportSize({ width: 1440, height: 900 });
  const core = await startQueries(page, {
    now: '2026-12-21T10:00:00+01:00', route: queryRoute('Obrázky'), vault: v, vaultPath: '/fake/Propojení',
    uiState: { version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 } } as any,
  });
  const want = (lane: string) => JSON.stringify([[`linked:${nfc(lane)}`, ['Images/dům.md']], ['none', ['Images/volná.md']]].map(([a, b]) => [a, (b as string[]).map(nfc)]));
  assert.equal(await eventually(() => drawn(page), (x) => x === want(APARTMAN), 8000), want(APARTMAN), 'dům is under Apartmán, volná under No Projekt');
  await core.setFile(APARTMAN, apartman);
  await core.setFile(ZAHRADA, zahrada + EMBED);
  assert.equal(await eventually(() => drawn(page), (x) => x === want(ZAHRADA), 3000), want(ZAHRADA), 'the open view moves dům to Zahrada');
});
