// FR-ATT-02 AC-5 real-app test (L6, Appium mac2 on the built test app, D-382): the pages of a PDF show in the real app,
// under its real CSP and through the real `tegg-media` scheme (docs/acceptance/trash-media.md, D-3606): the mark
// `pdf-ready:<path>`, no socket, nothing written. Interface docs/contracts/ms6-trash-media.md §13 (`The pages of a PDF`).
// Always TEGG_TEST=1 with TEGG_NOW, a temporary Application Support and a temporary copy of the synthetic trash-media
// fixture (D-62). Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { FX, NetMonitor, appiumDown, changedPaths, end, need, ready, session, support, testEnv, tmp, tree, waitMark, type Driver } from './helpers/capture.ts';

after(appiumDown);
process.on('exit', appiumDown);

test('fr_att_02_ac5_the_pages_show_in_the_real_app', { timeout: 300_000 }, async () => {
  await ready();
  const base = tmp('pdf-pages');
  const vault = join(base, 'Zahrada');
  const src = join(FX, 'trash-media');
  cpSync(src, vault, { recursive: true, filter: (s) => !['README.md', 'make-media.mjs'].includes(relative(src, s)) });
  cpSync(join(FX, 'new-empty/.tegg'), join(vault, '.tegg'), { recursive: true });
  const before = tree(vault);
  const log = join(base, 'perf.jsonl');
  const net = new NetMonitor().start();
  let d: Driver | undefined;
  try {
    d = await session(testEnv(support(base), log, { TEGG_VAULT: vault, TEGG_ROUTE: 'note/PDFs/Rozpočet.md', TEGG_NOW: '2026-10-22T10:00:00+02:00' }));
    assert.ok(await waitMark(log, 'route-ready:note/PDFs/Rozpočet.md'), 'the PDF page is shown');
    assert.ok(await waitMark(log, 'pdf-ready:_attachments/Rozpočet.pdf', 10_000), 'the first page is drawn (pdf-ready)');
    await need(d, 'Page 1 of 2');
    await (await need(d, 'Zoom in')).click();
    await need(d, 'Page 1 of 2');
    assert.deepEqual(net.stop().sockets, [], 'no network (NFR-SEC-01)');
    assert.deepEqual(changedPaths(before, tree(vault)), [], 'nothing written (FR-SYN-06)');
  } finally {
    net.stop();
    await end(d);
    rmSync(base, { recursive: true, force: true });
  }
});
