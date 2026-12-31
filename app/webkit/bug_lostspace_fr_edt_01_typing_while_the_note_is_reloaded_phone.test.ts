// The owner's report of 2026-12-30: typing on the phone, the last character disappears now and then, mostly the space after a
// word (FR-EDT-01 AC-19; T1). A space at a paragraph's end isn't in the file (Markdown drops it), so whatever loaded the
// open note's text again took it away, and with it a word still being composed: a rename that ends while the user types in
// the body, and a newer version from Drive whose body is the same.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { barButton, caretInfo, eventually, keyboard, must, needBody, noteBody, setCaret, sleep, tap, titleField } from './phone-helpers';
import { ime, type ImeStep } from './phone-ime';
import { P, startSyncPhone, syncVault, type SyncHandle } from './phone-sync';
import { needTabs } from './phone-tabs-helpers';
import { callsOf, fileEventually } from './rename-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const RIP = 'Pages/Cesta na Říp.md';
const HEAD = '---\nid: 01JBAN3000000000000000Q009\ntype: page\ntitle: Výlet\n---\n';
/** The paragraphs of the body, their last spaces too. */
const paragraphs = (page: Page) => noteBody(page).locator('p').evaluateAll((ps) => ps.map((p) => (p.textContent ?? '').replace(/\u00a0/g, ' ')));

async function open(page: Page, body: string): Promise<SyncHandle> {
  const core = await startSyncPhone(page, { vault: syncVault((f) => { f[P.vylet] = HEAD + body; }), route: `note/${P.vylet}` });
  await needTabs(page, P.vylet);
  await needBody(page);
  return core;
}
async function rename(page: Page, core: SyncHandle, title: string) {
  const f = await must(titleField(page), 'the textbox "Title"', 4000);
  await tap(page, f, 'the textbox "Title"');
  await f.evaluate((e) => getSelection()!.selectAllChildren(e));
  await ime(page, [{ text: title }, { enter: true, via: '229' }]);
  await eventually(() => callsOf(core, 'note_rename'), (c) => c.length === 1, 3000);
}

const CASES: { what: string; body: string; at: string; during: ImeStep[]; after: ImeStep[]; shown: string[]; end: string }[] = [
  { what: 'a space after a word', body: 'První.\n\nDruhý\n', at: 'Druhý', during: [{ compose: 'den' }, { commit: 'den ' }], after: [{ compose: 'byl' }, { commit: 'byl ' }], shown: ['První.', 'Druhýden '], end: 'První.\n\nDruhýden byl\n' },
  { what: 'a word being composed', body: 'První.\n\nDruhý\n', at: 'Druhý', during: [{ text: ' ' }, { compose: 'de' }], after: [{ compose: 'den' }, { commit: 'den ' }], shown: ['První.', 'Druhý de'], end: 'První.\n\nDruhý den\n' },
  { what: 'a space in a note that links to itself', body: 'První [[Výlet]].\n\nDruhý\n', at: 'Druhý', during: [{ text: ' den ' }], after: [{ text: 'byl' }], shown: ['*', 'Druhý den '], end: 'První [[Cesta na Říp]].\n\nDruhý den byl\n' },
];
for (const [i, c] of CASES.entries()) {
  test(`bug_lostspace_fr_edt_01_a_rename_keeps_what_is_typed_${i + 1}`, async ({ page }) => {
    const core = await open(page, c.body);
    const release = await core.holdJob('writing');
    await rename(page, core, 'Cesta na Říp');
    await setCaret(page, c.at, 'end');
    await keyboard(page, true);
    await ime(page, c.during);
    await sleep(500); // fixed-wait: the autosave's turn comes while the rename still runs
    await release();
    assert.notEqual(await fileEventually(core, RIP, (t) => t !== undefined, 5000), undefined, `${c.what}: renamed`);
    await sleep(500); // fixed-wait: the page has taken the renamed note
    const shown = (await paragraphs(page)).map((t, n) => (c.shown[n] === '*' ? '*' : t));
    assert.deepEqual(shown, c.shown, `${c.what}: the body keeps it once the rename has ended`);
    await ime(page, c.after);
    const text = await fileEventually(core, RIP, (t) => (t ?? '').endsWith(`---\n${c.end}`), 4000);
    assert.equal((text ?? '').split('---\n').slice(2).join('---\n'), c.end, `${c.what}: typing goes on where it was (${JSON.stringify(await caretInfo(page))})`);
    assert.match(text ?? '', /^title: Cesta na Říp\s*$/m, `${c.what}: the new title stays`);
  });
}

for (const [i, change] of (['only the header', 'another paragraph'] as const).entries()) {
  test(`bug_lostspace_fr_edt_01_a_newer_version_keeps_the_last_space_${i + 1}`, async ({ page }) => {
    const core = await open(page, 'První.\n\nDruhý\n');
    await setCaret(page, 'Druhý', 'end');
    await keyboard(page, true);
    await ime(page, [{ compose: 'den' }, { commit: 'den ' }]);
    const saved = await fileEventually(core, P.vylet, (t) => (t ?? '').includes('Druhýden'), 4000);
    await sleep(500); // fixed-wait: the save has ended
    const next = i === 0 ? saved!.replace('type: page', 'type: page\nsource: Drive') : saved!.replace('První.', 'První z Macu.');
    await core.setFile(P.vylet, next);
    await sleep(500); // fixed-wait: the page has read the newer version
    assert.deepEqual(await paragraphs(page), [i === 0 ? 'První.' : 'První z Macu.', 'Druhýden '], `${change}: the space stays`);
    await ime(page, [{ text: 'byl' }]);
    const text = await fileEventually(core, P.vylet, (t) => (t ?? '').includes('byl'), 4000);
    assert.equal((text ?? '').split('---\n').slice(2).join('---\n'), `${i === 0 ? 'První.' : 'První z Macu.'}\n\nDruhýden byl\n`, `${change}: typing goes on after it`);
    if (i === 0) assert.match(text ?? '', /^source: Drive\s*$/m, 'the newer header stays');
  });
}

test('bug_lostspace_fr_vlt_05_a_new_object_keeps_the_last_space', async ({ page }) => {
  const core = await startSyncPhone(page, { vault: syncVault(), route: 'inbox' });
  await tap(page, barButton(page, 'New'), 'New');
  await must(titleField(page), 'the draft\'s Title');
  await keyboard(page, true);
  await ime(page, [{ text: 'Čajovna' }, { enter: true }, { compose: 'První' }, { commit: 'První ' }]);
  const at = await eventually(async () => Object.keys(await core.files()).find((f) => f.normalize('NFC').endsWith('/Čajovna.md')), (f) => !!f, 4000);
  assert.ok(at, 'the note is created');
  const saved = await fileEventually(core, at, (t) => (t ?? '').includes('První'), 4000);
  await sleep(500); // fixed-wait: the save has ended
  await core.setFile(at, saved!.replace(/^type: .*$/m, (l) => `${l}\nsource: Drive`)); // a newer version from Drive
  await sleep(500); // fixed-wait: the page has read it
  assert.deepEqual(await paragraphs(page), ['První '], 'the space after the word stays');
  await ime(page, [{ text: 'slovo' }]);
  assert.ok((await fileEventually(core, at, (t) => (t ?? '').endsWith('První slovo\n'), 4000) ?? '').endsWith('První slovo\n'), 'typing goes on after it');
});

// QA review of PR 286: the rename of a note that links to itself waits for the word being composed; leaving the note then
// waited for it too, and after a minute the text typed during the rename was lost (FR-EDT-08 AC-7, D-3601).
test('bug_286qa_fr_edt_08_leaving_while_a_word_is_composed_saves_it', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'the scripted composition of WebKit does not end when the body loses the focus (D-2471)');
  const core = await open(page, 'První [[Výlet]].\n\nDruhý\n');
  const release = await core.holdJob('writing');
  await rename(page, core, 'Cesta na Říp');
  await setCaret(page, 'Druhý', 'end');
  await keyboard(page, true);
  await ime(page, [{ text: ' ' }, { compose: 'den' }]);
  await release();
  assert.notEqual(await fileEventually(core, RIP, (t) => t !== undefined, 5000), undefined, 'renamed');
  await sleep(500); // fixed-wait: the page has read the renamed note and waits for the word
  await page.getByRole('link', { name: /Type: Page/ }).evaluate((b) => (b as HTMLElement).click()); // leaves without taking the focus from the body
  const text = await fileEventually(core, RIP, (t) => (t ?? '').includes('den'), 6000);
  assert.equal((text ?? '').split('---\n').slice(2).join('---\n'), 'První [[Cesta na Říp]].\n\nDruhý den\n', 'the word is saved once, at the new path');
});
