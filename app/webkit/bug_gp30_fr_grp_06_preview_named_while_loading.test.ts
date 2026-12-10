// Slice GP BP-30 (D-2939): while a preview's content loads, its popover was named `Preview: ` alone (plainTitle gave ''
// without a model), so FR-GRP-06 AC-17's name check raced the `embed_load` answer. While it loads, the popover is named
// from the target's file name (the title stem, NFC).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, clickNode, must, openGraph, previewOf, sleep, waitDrawn } from './graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

test('bug_gp30_fr_grp_06_preview_named_while_loading', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await waitDrawn(page, 10);
  await core.delayCommand('embed_load', 3000);
  await clickNode(page, P.rozpocet);
  const d = await must(previewOf(page, P.rozpocet), 'the popover with data-preview-path', 1500);
  await sleep(200); // still inside the 3 s delay: the content hasn't loaded
  assert.equal(await d.first().getAttribute('aria-label') ?? '', 'Preview: Rozpočet 2027', 'named from the file name while it loads (D-2939 BP-30)');
  await core.delayCommand('embed_load', 0);
});
