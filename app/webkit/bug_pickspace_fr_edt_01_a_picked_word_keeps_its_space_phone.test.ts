// The owner's video of 2026-12-31 (0.26.0): picking a keyboard suggestion that replaces typed letters (`ea` → `way`, `tf` →
// `to`) shows the word with its space, and about 60 ms later the space is gone (FR-EDT-01 AC-19 (i); T1). The keyboard
// deletes the letters and commits the word at once. On Android ProseMirror runs its own Backspace 50 ms after a deletion
// it saw no effect of, and the inserted text hid the effect. That code runs only with Android's user agent, so this file sets it.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { keyboard, needBody, noteBody, setCaret, sleep } from './phone-helpers';
import { ime } from './phone-ime';
import { P, startSyncPhone, syncVault } from './phone-sync';
import { needTabs } from './phone-tabs-helpers';
import { fileEventually } from './rename-helpers';

test.use({
  timezoneId: 'Europe/Prague',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36',
});

const HEAD = '---\nid: 01JBAN3000000000000000Q009\ntype: page\ntitle: Výlet\n---\n';
const shown = async (page: Page) => (await noteBody(page).locator('p').first().textContent() ?? '').replace(/\u00a0/g, ' ');

/** What a keyboard's deleteSurroundingText(n, 0) and the text after it do, with no time between them: the deletion comes as
 *  `beforeinput` `deleteContentBackward` over the letters, after a `keydown` 229. */
async function replaceLast(page: Page, n: number, sent: readonly Sent[]) {
  await page.evaluate((len) => {
    const s = getSelection()!;
    s.collapseToEnd();
    for (let i = 0; i < len; i++) s.modify('extend', 'backward', 'character');
  }, n);
  const cdp = await page.context().newCDPSession(page);
  await Promise.all([
    cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Unidentified', windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229, commands: ['deleteBackward'] }),
    ...sent.map((x) => ('compose' in x
      ? cdp.send('Input.imeSetComposition', { text: x.compose, selectionStart: x.compose.length, selectionEnd: x.compose.length })
      : cdp.send('Input.insertText', { text: x.text }))),
  ]);
}

type Sent = { compose: string } | { text: string };
const CASES: { what: string; typed: string; pick: string; sent: Sent[] }[] = [
  { what: 'the word and its space committed at once', typed: 'tf', pick: 'to ', sent: [{ text: 'to ' }] },
  { what: 'a longer word', typed: 'ea', pick: 'way ', sent: [{ text: 'way ' }] },
  { what: 'the word composed, then its space', typed: 'tf', pick: 'to ', sent: [{ compose: 'to' }, { text: 'to' }, { text: ' ' }] },
  { what: 'the same text again', typed: 'to ', pick: 'to ', sent: [{ text: 'to ' }] },
  { what: 'the same text again, composed', typed: 'to', pick: 'to', sent: [{ compose: 'to' }, { text: 'to' }] },
];
for (const [i, c] of CASES.entries()) {
  test(`bug_pickspace_fr_edt_01_a_picked_word_keeps_its_space_${i + 1}`, async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Android\'s WebView is Chromium; the user agent alone does not make WebKit one (D-2471)');
    const core = await startSyncPhone(page, { vault: syncVault((f) => { f[P.vylet] = `${HEAD}Druhý\n`; }), route: `note/${P.vylet}` });
    await needTabs(page, P.vylet);
    await needBody(page);
    await setCaret(page, 'Druhý', 'end');
    await keyboard(page, true);
    await ime(page, [{ text: ' ' }, { text: c.typed }]);
    await sleep(100); // fixed-wait: the typed letters have been read before the suggestion is picked
    await replaceLast(page, c.typed.length, c.sent);
    await sleep(300); // fixed-wait: longer than ProseMirror's 50 ms fallback
    assert.equal(await shown(page), `Druhý ${c.pick}`, `${c.what}: the word and its space stay`);
    await ime(page, [{ text: 'dům' }]);
    const text = await fileEventually(core, P.vylet, (t) => (t ?? '').includes('dům'), 4000);
    assert.equal((text ?? '').split('---\n').slice(2).join('---\n'), `Druhý ${c.pick}dům\n`, `${c.what}: typing goes on after the space`);
  });
}
