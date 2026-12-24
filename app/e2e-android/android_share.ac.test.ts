// Slice SH, LA (the test APK on the arm64 emulator, shares sent by the test sender app; contract android-share §12):
// docs/acceptance/android-share.md (FR-CAP-08) AC-1, AC-2, AC-7, AC-10, AC-16, AC-17, AC-20, AC-27, AC-29, AC-30,
// AC-31, AC-32, AC-34…AC-36, AC-38…AC-43. Every run needs the owner's OK. Fixtures: new-empty + share/vault, media.
// Every test starts with `ready()` (requireDevice: fails, never skips, without an emulator).
// Red-test readings (reported): AC-36 kills the app as soon as the first attachment of two large pictures appears, and
// asserts the end state, which is the same whichever step the kill hit; AC-40's "within 1 s" compares the note's mtime
// with the time of the log line `tegg: share return`. Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adb, appops, back, clearPrivate, eventually, forceStop, foregroundPackage, home, pidOf, quote, resume, runAs, sh, SHARED, sleep, socketsOf, TEST_ID, uiDump, uidOf,
  webview, writeTestEnv, type WebView,
} from './helpers/device.ts';
import { amKill, caretIn, imeShown, logcatSince, rotate, systemFrames, tapEl, toDevice } from './helpers/phone.ts';
import { driveInit, driveTree, pairVault, REMOTE_ABS, shaTree, syncedAbs, waitSynced, SYNCED } from './helpers/drive.ts';
import { imeCompose, imeRestore, imeUse } from './helpers/ime.ts';
import {
  activities, changed, dialogGone, dialogShown, dialogSel, dialogText, draftStored, logcatMark, media, openTegg, pendingIds, prepare, press, previewCount, processGone, PROCESS_TEXT, pushShareVault,
  readVault, ready, send, SEND, SEND_MULTIPLE, SENDER, senderBigFile, senderFile, shareFiles, shareLog, sheetWith, stopSender, textSpec, tree, typeInto, values,
  seed, shareState, stackState, type Spec, uiNodes, withDiagnostics, wmEvents,
} from './helpers/share.ts';

const views: WebView[] = [];
after(() => {
  for (const v of views) v.close();
  imeRestore();
  sh('settings put secure font_weight_adjustment 0', false);
  rotate(0);
  forceStop(SENDER);
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});

const TEXT = 'Koupit hlínu a květináč #zahrada\n\nZastavit se v zahradnictví u nádraží.\nVzít s sebou tašku. ';
const TEXT_TITLE = 'Koupit hlínu a květináč';
const TEXT_NOTE = `Quick Notes/${TEXT_TITLE}.md`;
const PSANI = 'Pages/Psaní ž.md';
const PSANI_TEXT = '---\nid: 01JSHNOTE0000000000000001\ntype: page\ntitle: Psaní ž\n---\nPrvní odstavec.\n';

/** The WebView of the running app (after a share started it). */
async function view(): Promise<WebView> {
  const v = await webview(TEST_ID);
  views.push(v);
  return v;
}
/** A vault Tegg has opened before, Tegg not running. */
async function remembered(env: Record<string, string> = {}): Promise<string> {
  const vault = pushShareVault();
  prepare(vault, env);
  await openTegg(views);
  forceStop(TEST_ID);
  return vault;
}
function pictureSpec(o: Partial<Spec> = {}, name = 'Truhlík.jpg'): Spec {
  senderFile('obrazek.jpg', media('plain.jpg'));
  return { action: SEND, type: 'image/jpeg', files: [{ file: 'obrazek.jpg', name }], ...o };
}
const front = (id: string, ms = 10_000) => eventually(() => foregroundPackage(), (p) => p === id, ms);
async function expectFront(id: string, what: string, ms = 10_000) {
  const got = await front(id, ms);
  if (got !== id) console.error(`--- diagnostics (${what})\n${stackState()}`);
  assert.equal(got, id, `${what}: ${id} is the resumed activity`);
}
const vaultFiles = async (vault: string, before: Record<string, string>, prefix: string, ms = 30_000) =>
  eventually(() => changed(before, tree(vault)), (c) => c.some((p) => p.startsWith(prefix)), ms, 250);
/** The task cards on the Recents screen (Pixel launcher: `…:id/task`, without any text or description): their bounds. */
const taskCards = () => [...uiDump().matchAll(/<node[^>]*resource-id="[^"]*:id\/task"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) => m.slice(1).map(Number));
/** Removes every other app's task from Recents, so that the one card left there is Tegg's. */
function removeOtherTasks(): void {
  const tasks = [...sh('dumpsys activity recents', false).matchAll(/Task\{\w+ #(\d+) type=standard(?: [AI]=(?:\d+:)?([\w.]+))?/g)];
  assert.ok(tasks.some((m) => m[2] === TEST_ID), 'Tegg\'s task is in Recents');
  for (const id of new Set(tasks.filter((m) => m[2] !== TEST_ID).map((m) => m[1]))) sh(`cmd activity remove-task ${id} || am stack remove ${id}`, false);
}
/** Reopens Tegg from Recents with its card. */
async function fromRecents() {
  home();
  removeOtherTasks();
  sh('input keyevent KEYCODE_APP_SWITCH');
  const cards = await eventually(taskCards, (c) => c.length === 1, 10_000, 500);
  if (cards.length !== 1) {
    sh('screencap -p /sdcard/tegg-recents.png', false);
    console.error(`--- diagnostics (Recents; screenshot at /sdcard/tegg-recents.png)\n${sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"', false)}\n${uiNodes()}\n${stackState()}`);
  }
  assert.equal(cards.length, 1, 'one card in Recents, Tegg\'s');
  const [x1, y1, x2, y2] = cards[0];
  sh(`input tap ${Math.round((x1 + x2) / 2)} ${Math.round(y1 + (y2 - y1) * 0.6)}`);
  await expectFront(TEST_ID, 'from Recents');
}
function fromIcon() {
  home();
  // The launcher's own intent (MAIN/LAUNCHER, a new task or the one there is). `monkey` needs keys this headless
  // emulator doesn't have.
  sh(`am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n ${TEST_ID}/.MainActivity`);
}

// ------------------------------------------------------------------------------------------------ AC-1, AC-2

test('fr_cap_08_ac1_tegg_is_in_share_and_selection_menus', async () => {
  ready();
  const listed = (action: string, type: string) => sh(`cmd package query-activities --brief -a ${action} -c android.intent.category.DEFAULT -t ${quote(type)}`)
    .split('\n').map((l) => l.trim()).filter((l) => l.startsWith(`${TEST_ID}/`));
  const offered = (action: string, type: string) => listed(action, type).length > 0;
  for (const [action, type] of [
    [SEND, 'text/plain'], [SEND, 'image/jpeg'], [SEND, 'application/pdf'], [SEND_MULTIPLE, 'image/*'], [SEND_MULTIPLE, 'application/pdf'], [PROCESS_TEXT, 'text/plain'],
  ]) assert.ok(offered(action, type), `Tegg is listed for ${action} ${type}`);
  for (const [action, type] of [[SEND, 'text/plain'], [SEND_MULTIPLE, 'image/*'], [PROCESS_TEXT, 'text/plain']]) {
    const got = listed(action, type);
    assert.ok(got.length === 1 && got[0].endsWith('.ShareActivity'), `${action} starts .ShareActivity, not .MainActivity: ${got.join(', ')}`);
  }
  for (const type of ['audio/mpeg', 'video/mp4', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']) assert.ok(!offered(SEND, type), `Tegg is not listed for ${type}`);
});

for (const state of ['not running', 'in the background'] as const) {
  test(`fr_cap_08_ac2_sheet_opens_cold_and_running (${state})`, async () => {
    ready();
    const vault = await remembered();
    if (state === 'in the background') { await openTegg(views); home(); }
    for (const [what, spec, want] of [
      ['text', textSpec(TEXT), { title: TEXT_TITLE, files: [] as string[] }],
      ['one picture', pictureSpec(), { title: '', files: ['Truhlík.jpg'] }],
    ] as const) {
      if (state === 'not running') forceStop(TEST_ID);
      const before = tree(vault);
      const mark = logcatMark();
      send(spec);
      const v = await view();
      const got = await sheetWith(v, want.title);
      assert.deepEqual(got.files, want.files, `${what}: the sheet shows that share`);
      assert.equal(pendingIds().length, 1, `${what}: once`);
      assert.equal(shareLog(mark).filter((l) => l === 'share taken').length, 1, `${what}: the intent is taken once`);
      await sleep(1000); // fixed-wait: nothing may be written while the sheet is open
      assert.deepEqual(changed(before, tree(vault)), [], `${what}: no vault file is added or changed while the sheet is open`);
      await press(v, 'Cancel');
      await dialogGone(v);
      if (state === 'in the background') home();
    }
  });
}

// ------------------------------------------------------------------------------------------------ AC-7, AC-10

test('fr_cap_08_ac7_selection_passes_words_and_changes_nothing', async () => {
  ready();
  const vault = await remembered();
  const words = 'Sázejte ji do květináče';
  for (const how of ['Save', 'Cancel'] as const) {
    send({ action: PROCESS_TEXT, type: 'text/plain', processText: words, editable: true });
    const v = await view();
    const got = await sheetWith(v, words);
    assert.equal(got.text, '', 'an empty text');
    await press(v, how);
    await expectFront(SENDER, how);
    const dump = uiDump().normalize('NFC');
    assert.ok(dump.includes(`text="${words}"`), `${how}: the editable source text is unchanged`);
    assert.ok(dump.includes('text="result:0"'), `${how}: the activity returns no result`);
  }
  assert.ok(readVault(vault, `Quick Notes/${words}.md`).endsWith('---\n'), 'Save wrote the note');
});

test('fr_cap_08_ac10_text_with_picture_is_one_note', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  send(pictureSpec({ text: 'Truhlík je hotový\nPosílám fotku, zítra přivezu hlínu.' }));
  const v = await view();
  const got = await sheetWith(v, 'Truhlík je hotový');
  assert.equal(got.text, 'Posílám fotku, zítra přivezu hlínu.\n');
  await press(v, 'Save');
  await vaultFiles(vault, before, 'Quick Notes/');
  assert.deepEqual(changed(before, tree(vault)), ['Images/Truhlík.md', 'Quick Notes/Truhlík je hotový.md', '_attachments/Truhlík.jpg'], 'one note, one attachment, one object');
  assert.ok(readVault(vault, 'Quick Notes/Truhlík je hotový.md').endsWith('Posílám fotku, zítra přivezu hlínu.\n\n![Truhlík](../_attachments/Truhlík.jpg)\n'));
});

// ------------------------------------------------------------------------------------------------ AC-16, AC-17

test('fr_cap_08_ac16_keyboard_keeps_buttons_visible', async () => {
  ready();
  await remembered();
  send(textSpec(TEXT));
  const v = await view();
  const before = await sheetWith(v, TEXT_TITLE);
  await tapEl(v, `${dialogSel()} textarea`);
  assert.ok(await eventually(() => imeShown(), (s) => s, 10_000), 'the keyboard is up');
  const ime = systemFrames().ime;
  assert.ok(ime, 'the keyboard\'s frame');
  for (const name of ['Cancel', 'Save']) {
    const r = await eventually(() => v.eval<{ x: number; top: number; bottom: number } | null>(
      `(() => { const b = [...document.querySelectorAll('${dialogSel()} button')].find((e) => e.innerText.trim() === '${name}'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom }; })()`,
    ), (x) => !!x, 5000);
    assert.ok(r, name);
    const bottom = await toDevice(v, r!.x, r!.bottom);
    assert.ok(bottom.y <= ime!.top + 1, `${name} is fully above the keyboard (${bottom.y} <= ${ime!.top})`);
  }
  back();
  assert.ok(!(await eventually(() => imeShown(), (s) => !s, 10_000)), 'the first Back hides the keyboard');
  assert.deepEqual(await values(v), before, 'and keeps the sheet and its values');
});

test('fr_cap_08_ac17_only_cancel_and_back_discard', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  send(textSpec(TEXT));
  const v = await view();
  await sheetWith(v, TEXT_TITLE);
  back();
  await dialogGone(v);
  await expectFront(SENDER, 'Back');
  assert.deepEqual(pendingIds(), [], 'Back discards');
  assert.deepEqual(changed(before, tree(vault)), [], 'nothing is written');
});

// ------------------------------------------------------------------------------------------------ AC-20

for (const how of ['Cancel', 'Save'] as const) {
  test(`fr_cap_08_ac20_open_note_keeps_unsaved_typing (${how})`, async () => {
    ready();
    const vault = pushShareVault();
    seed(`${vault}/${PSANI}`, PSANI_TEXT);
    prepare(vault, { TEGG_ROUTE: `note/${PSANI}` });
    const v = await openTegg(views);
    assert.ok(await v.waitFor('[aria-label="Note body"]', 15_000), 'the note is open');
    await caretIn(v, 'První odstavec.');
    await v.type(' Psaní bez uložení ž');
    send(textSpec('Jiná věc'));
    await dialogShown(v);
    await press(v, how);
    await dialogGone(v);
    resume(TEST_ID);
    await expectFront(TEST_ID, 'back in Tegg');
    const body = await v.eval<string>(`(document.querySelector('[aria-label="Note body"]')?.innerText ?? '').normalize('NFC')`);
    assert.ok(body.includes('Psaní bez uložení ž'), 'the same note with the typed text');
    const file = await eventually(() => readVault(vault, PSANI).normalize('NFC'), (f) => f.includes('uložení'), 15_000, 250);
    assert.ok(file.includes('Psaní bez uložení ž'), `the file holds it: ${file}`);
    assert.ok(!file.includes('Jiná věc'), 'the share never changes that note\'s file');
  });
}

test('fr_cap_08_ac20_composing_word_is_kept', async () => {
  ready();
  imeUse();
  const vault = pushShareVault();
  seed(`${vault}/${PSANI}`, PSANI_TEXT);
  prepare(vault, { TEGG_ROUTE: `note/${PSANI}` });
  const v = await openTegg(views);
  assert.ok(await v.waitFor('[aria-label="Note body"]', 15_000), 'the note is open');
  await caretIn(v, 'První odstavec.');
  await tapEl(v, '[aria-label="Note body"] p');
  imeCompose(' květináč');
  send(textSpec('Jiná věc'));
  await dialogShown(v);
  await press(v, 'Cancel');
  await dialogGone(v);
  const file = await eventually(() => readVault(vault, PSANI).normalize('NFC'), (f) => f.includes('květináč'), 15_000, 250);
  assert.ok(file.includes('květináč'), `the composing word is saved: ${file}`);
  imeRestore();
});

// ------------------------------------------------------------------------------------------------ AC-27, AC-29, AC-30

test('fr_cap_08_ac27_pending_share_is_private_and_removed', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  send(pictureSpec());
  const v = await view();
  await sheetWith(v, '');
  const id = pendingIds()[0];
  assert.ok(shareFiles().includes(`./${id}/f0`), 'the copy is in app-private storage');
  assert.deepEqual(changed(before, tree(vault)), [], 'before Save nothing of it is in the vault');
  // The source file is deleted and the sender stopped (its grant is gone).
  runAs(SENDER, 'rm files/obrazek.jpg');
  stopSender();
  await press(v, 'Save');
  await vaultFiles(vault, before, 'Quick Notes/');
  assert.equal(tree(vault)['_attachments/Truhlík.jpg'], (await import('node:crypto')).createHash('sha256').update(media('plain.jpg')).digest('hex'), 'byte for byte');
  assert.deepEqual(await eventually(() => shareFiles(), (f) => f.length === 0, 10_000), [], 'the private copy and the pending share are removed after Save');
  send(pictureSpec({}, 'Jiný.jpg'));
  const v2 = await view();
  await sheetWith(v2, '');
  await press(v2, 'Cancel');
  assert.deepEqual(await eventually(() => shareFiles(), (f) => f.length === 0, 10_000), [], 'and after Cancel');
});

test('fr_cap_08_ac29_over_200_mb_has_its_own_message', async () => {
  ready();
  await remembered();
  await openTegg(views);
  const pid = pidOf(TEST_ID);
  senderBigFile('velky.jpg', media('plain.jpg'), 1024 * 1024 * 1024);
  send({ action: SEND, type: 'image/jpeg', files: [{ file: 'velky.jpg', name: 'Velký.jpg' }] });
  const v = await view();
  await dialogShown(v, 'Tegg can’t take this', 180_000);
  const text = await dialogText(v, 'Tegg can’t take this');
  assert.ok(text.includes('“Velký.jpg” is larger than 200 MB. Tegg takes files up to 200 MB.'), text);
  assert.ok(!text.includes('isn’t an image'), 'not the unsupported message');
  assert.equal(pidOf(TEST_ID), pid, 'Tegg neither stops nor crashes on a 1 GB file');
  assert.ok(!shareFiles().some((f) => /\/f\d+$/.test(f)), 'no copy of the refused file stays');
  await press(v, 'Close', 'Tegg can’t take this');
  runAs(SENDER, 'rm files/velky.jpg');
  // A file of exactly 200 MB is accepted.
  const max = 200 * 1024 * 1024;
  senderBigFile('presne.jpg', media('plain.jpg'), max);
  const mark = logcatMark();
  let v2: WebView | null = null;
  const got = await withDiagnostics(async () => {
    send({ action: SEND, type: 'image/jpeg', files: [{ file: 'presne.jpg', name: 'Přesně.jpg' }] });
    v2 = await view();
    return sheetWith(v2, '', 180_000);
  }, () => shareState(mark, v2));
  assert.deepEqual(got.files, ['Přesně.jpg'], 'listed in the sheet');
  assert.equal(await previewCount(v2!), 0, 'over 20 MB: no preview, a file row (D-3588)');
  assert.ok(!(await dialogText(v2!)).includes('is larger than 200 MB'), 'not refused');
  const id = pendingIds()[0];
  assert.equal(Number(runAs(TEST_ID, `stat -c %s files/share/${id}/f0`).trim()), max, 'the private copy is whole');
  await press(v2!, 'Cancel');
  runAs(SENDER, 'rm files/presne.jpg');
});

test('fr_cap_08_ac30_unsupported_content_message', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  for (const how of ['Close', 'Back'] as const) {
    senderFile('pozn.txt', Buffer.from('obsah\n'));
    send({ action: SEND, type: 'text/plain', files: [{ file: 'pozn.txt', name: 'poznámky.txt' }] });
    const v = await view();
    await dialogShown(v, 'Tegg can’t take this');
    if (how === 'Close') await press(v, 'Close', 'Tegg can’t take this');
    else back();
    await expectFront(SENDER, how);
    assert.deepEqual(await eventually(() => pendingIds(), (p) => p.length === 0, 10_000), [], `${how} discards`);
  }
  assert.deepEqual(changed(before, tree(vault)), [], 'nothing is written');
});

// ------------------------------------------------------------------------------------------------ AC-31, AC-32, AC-38

const M2 = 'Open a vault in Tegg first';
const M3 = 'Allow access to your notes';

async function chooseFolder(v: WebView, path: string) {
  await press(v, 'Choose a vault', M2);
  assert.ok(await v.waitFor('main[aria-label="Choose a vault"]', 10_000), 'the chooser');
  const ok = await v.eval<boolean>(`(() => { const m = document.querySelector('main[aria-label="Choose a vault"]'); const l = [...m.querySelectorAll('input')].pop(); if (!l) return false; l.focus(); l.select(); return true; })()`);
  assert.ok(ok, 'the Folder path field');
  await v.type(path);
  const opened = await v.eval<boolean>(`(() => { const b = [...document.querySelectorAll('main[aria-label="Choose a vault"] button')].find((x) => x.innerText.trim() === 'Open'); if (!b) return false; b.click(); return true; })()`);
  assert.ok(opened, 'the button Open');
}

test('fr_cap_08_ac31_no_vault_message', async () => {
  ready();
  const vault = pushShareVault();
  prepare(null);
  const before = tree(vault);
  send(textSpec(TEXT));
  let v = await view();
  await dialogShown(v, M2);
  // AC-38: killed with M2 showing.
  forceStop(TEST_ID);
  fromIcon();
  v = await view();
  await dialogShown(v, M2);
  await press(v, 'Choose a vault', M2);
  assert.ok(await v.waitFor('main[aria-label="Choose a vault"]', 10_000), 'the chooser');
  back();
  await dialogShown(v, M2);
  assert.equal(pendingIds().length, 1, 'Back inside the chooser does not discard');
  assert.deepEqual(changed(before, tree(vault)), [], 'nothing is written while the message shows');
  await chooseFolder(v, vault);
  const got = await sheetWith(v, TEXT_TITLE, 60_000);
  assert.deepEqual(got.tags, ['zahrada']);
  assert.ok((await dialogText(v)).includes('Zahrada'), 'that vault\'s name');
  await press(v, 'Cancel');
  prepare(null);
  for (const how of ['Cancel', 'Back'] as const) {
    send(textSpec(TEXT));
    const w = await view();
    await dialogShown(w, M2);
    if (how === 'Cancel') await press(w, 'Cancel', M2);
    else back();
    assert.deepEqual(await eventually(() => pendingIds(), (p) => p.length === 0, 10_000), [], `${how} on M2 discards`);
    forceStop(TEST_ID);
  }
});

test('fr_cap_08_ac32_no_file_access_message', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  appops(TEST_ID, 'deny');
  try {
    send(textSpec(TEXT));
    let v = await view();
    await dialogShown(v, M3);
    assert.ok((await dialogText(v, M3)).includes(`Vault: ${vault}`), 'the vault\'s path');
    // AC-38: killed in the background with M3 showing.
    amKill();
    await processGone();
    fromIcon();
    v = await view();
    await dialogShown(v, M3);
    await press(v, 'Open settings', M3);
    assert.ok((await front('com.android.settings')).includes('settings'), 'the system screen opens');
    back();
    await expectFront(TEST_ID, 'back from the system screen');
    await dialogShown(v, M3);
    assert.deepEqual(changed(before, tree(vault)), []);
    await press(v, 'Open settings', M3);
    // Settings is up before access is switched on and Back closes it; else it would open on top afterwards.
    await expectFront('com.android.settings', 'the system screen again');
    appops(TEST_ID, 'allow');
    back();
    resume(TEST_ID);
    await sheetWith(await view(), TEXT_TITLE);
  } finally {
    appops(TEST_ID, 'allow');
  }
});

for (const kill of ['am force-stop', 'am kill in the background'] as const) {
  test(`fr_cap_08_ac38_pending_share_survives_process_death (${kill})`, async () => {
    ready();
    const vault = await remembered();
    const before = tree(vault);
    senderFile('a.jpg', media('plain.jpg'));
    senderFile('b.webp', media('pixel.webp'));
    send({ action: SEND_MULTIPLE, type: 'image/*', files: [{ file: 'a.jpg', name: 'Záhon 1.jpg' }, { file: 'b.webp', name: 'Záhon 2.webp' }] });
    let v = await view();
    await sheetWith(v, '');
    await typeInto(v, 'Title', 'Záhony');
    await typeInto(v, 'Text', 'Na jaře přesadit.');
    await press(v, 'Remove Záhon 2.webp');
    const id = pendingIds()[0];
    await draftStored(id, 'Na jaře přesadit.');
    await draftStored(id, 'Záhony');
    const removed = await eventually(() => runAs(TEST_ID, `cat files/share/${id}/draft.json 2>/dev/null || true`, false), (d) => /"removed"\s*:\s*\[\s*1\s*\]/.test(d), 10_000, 200);
    assert.match(removed, /"removed"\s*:\s*\[\s*1\s*\]/, 'the removed file is stored in the draft');
    const shown = await values(v);
    stopSender();
    if (kill === 'am force-stop') forceStop(TEST_ID);
    else amKill();
    await processGone();
    fromIcon();
    v = await view();
    assert.deepEqual(await sheetWith(v, 'Záhony'), shown, 'the same share with its edits and files');
    assert.deepEqual(changed(before, tree(vault)), []);
    await press(v, 'Cancel');
  });
}

// ------------------------------------------------------------------------------------------------ AC-34, AC-35, AC-36, AC-39

/** Recreates the activity by changing the system font weight; returns the new page once the old one is gone. */
async function recreate(old: WebView, weight: number): Promise<WebView> {
  await old.eval(`(() => { window.__shBefore = true; return true; })()`);
  sh(`settings put secure font_weight_adjustment ${weight}`);
  let next = old;
  const fresh = await eventually(async () => {
    try {
      next = await view();
      return await next.eval<boolean>('window.__shBefore === undefined');
    } catch {
      return false;
    }
  }, (x) => x, 20_000, 500);
  if (!fresh) console.error(`--- diagnostics (no recreation)\n${sh('dumpsys activity activities | grep -E "mConfigChanges|ResumedActivity|Hist "', false)}\n${wmEvents()}`);
  assert.ok(fresh, 'the activity was recreated (a new page)');
  return next;
}

test('fr_cap_08_ac34_one_save_per_share', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  send(textSpec(TEXT));
  let v = await view();
  await sheetWith(v, TEXT_TITLE);
  await typeInto(v, 'Title', 'Po otočení');
  try {
    rotate(1);
    v = await view();
    await sheetWith(v, 'Po otočení');
    rotate(0);
    // Recreation, as with "Don't keep activities" (that setting is read at boot only): a configuration change the
    // manifest's configChanges doesn't list destroys the activity and creates it again from its saved state.
    v = await recreate(await view(), 300);
    await sheetWith(v, 'Po otočení');
    home();
    resume(TEST_ID);
    v = await recreate(await view(), 0);
    await sheetWith(v, 'Po otočení');
    assert.equal(pendingIds().length, 1, 'still one pending share');
  } finally {
    sh('settings put secure font_weight_adjustment 0', false);
    rotate(0);
  }
  await v.eval(`(() => { const b = [...document.querySelectorAll('${dialogSel()} button')].find((x) => x.innerText.trim() === 'Save'); b.click(); setTimeout(() => b.click(), 50); return true; })()`);
  await vaultFiles(vault, before, 'Quick Notes/');
  await sleep(2000); // fixed-wait: a second write would show
  assert.deepEqual(changed(before, tree(vault)), ['Quick Notes/Po otočení.md'], 'two taps within 100 ms write one capture');
});

for (const how of ['Save', 'Cancel'] as const) {
  test(`fr_cap_08_ac35_recents_does_not_share_again (${how})`, async () => {
    ready();
    const vault = await remembered();
    send(textSpec(TEXT));
    let v = await view();
    await sheetWith(v, TEXT_TITLE);
    await press(v, how);
    await eventually(() => pendingIds(), (p) => p.length === 0, 15_000);
    const after_ = tree(vault);
    for (const [what, reopen] of [
      ['Recents', fromRecents], ['its icon', async () => fromIcon()], ['am kill, then Recents', async () => { amKill(); await processGone(); await fromRecents(); }],
    ] as const) {
      await reopen();
      await expectFront(TEST_ID, what);
      v = await view();
      assert.ok(await v.waitFor('nav[aria-label="Main"]', 30_000), `${what}: the app shows`);
      await sleep(2000); // fixed-wait: a sheet would show
      assert.equal(await values(v), null, `${what}: no sheet`);
      assert.deepEqual(changed(after_, tree(vault)), [], `${what}: the vault is unchanged`);
      home();
    }
    // A new share of the same content is a new share.
    send(textSpec(TEXT));
    v = await view();
    await sheetWith(v, TEXT_TITLE);
    await press(v, 'Save');
    const want = how === 'Save' ? `Quick Notes/${TEXT_TITLE} (2).md` : TEXT_NOTE;
    assert.ok((await vaultFiles(vault, after_, 'Quick Notes/')).includes(want), `saves ${want}`);
  });
}

test('fr_cap_08_ac36_interrupted_save_resumes_without_duplicates', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  senderBigFile('jedna.jpg', media('plain.jpg'), 80 * 1024 * 1024);
  senderBigFile('dva.jpg', media('exif6.jpg'), 80 * 1024 * 1024);
  send({ action: SEND_MULTIPLE, type: 'image/*', files: [{ file: 'jedna.jpg', name: 'Jedna.jpg' }, { file: 'dva.jpg', name: 'Dva.jpg' }] });
  let v = await view();
  await sheetWith(v, '', 120_000);
  await typeInto(v, 'Title', 'Záhon');
  await press(v, 'Save');
  await eventually(() => sh(`ls ${quote(`${vault}/_attachments`)} 2>/dev/null`, false), (x) => x.includes('.jpg'), 60_000, 50);
  forceStop(TEST_ID);
  fromIcon();
  v = await view();
  assert.ok(await v.waitFor('nav[aria-label="Main"]', 30_000));
  // Either the sheet shows again (the note was not written), or the save is finished without it.
  assert.ok(await eventually(async () => (await values(v)) !== null || pendingIds().length === 0, (x) => x, 60_000, 500), 'the sheet, or a finished save');
  if (!tree(vault)['Quick Notes/Záhon.md']) {
    await sheetWith(v, 'Záhon');
    await press(v, 'Save');
  }
  await eventually(() => pendingIds(), (p) => p.length === 0, 120_000, 500);
  await dialogGone(v);
  // A temporary file of the killed write may stay (it is never listed or uploaded).
  assert.deepEqual(changed(before, tree(vault)).filter((p) => !p.endsWith('.tegg-tmp')), ['Images/Dva.md', 'Images/Jedna.md', 'Quick Notes/Záhon.md', '_attachments/Dva.jpg', '_attachments/Jedna.jpg'], 'one note, two attachments, two objects, no picture twice');
  runAs(SENDER, 'rm files/jedna.jpg files/dva.jpg');
});

test('fr_cap_08_ac39_second_share_waits', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  send(textSpec(TEXT));
  let v = await view();
  await sheetWith(v, TEXT_TITLE);
  await typeInto(v, 'Title', 'První upravený');
  send(textSpec('Druhá věc'));
  send(textSpec('Třetí věc'));
  await eventually(() => pendingIds(), (p) => p.length === 3, 15_000);
  v = await view();
  await sheetWith(v, 'První upravený');
  forceStop(TEST_ID);
  fromIcon();
  v = await view();
  await sheetWith(v, 'První upravený');
  assert.equal(pendingIds().length, 3, 'none is lost across a kill');
  await press(v, 'Save');
  await sheetWith(v, 'Druhá věc');
  await press(v, 'Cancel');
  await sheetWith(v, 'Třetí věc');
  await press(v, 'Save');
  await dialogGone(v);
  await eventually(() => pendingIds(), (p) => p.length === 0, 15_000);
  assert.deepEqual(changed(before, tree(vault)), ['Quick Notes/První upravený.md', 'Quick Notes/Třetí věc.md']);
});

// ------------------------------------------------------------------------------------------------ AC-40 … AC-43

/** The log's `HH:MM:SS.mmm` and a file's mtime as milliseconds of the device's day. */
const dayMs = (hms: string) => { const [h, m, s] = hms.split(':').map(Number); return Math.round((h * 3600 + m * 60 + s) * 1000); };

for (const state of ['closed', 'running behind'] as const) {
  test(`fr_cap_08_ac40_returns_to_the_other_app_with_toast (Tegg ${state})`, async () => {
    ready();
    const vault = await remembered();
    if (state === 'running behind') { await openTegg(views); home(); }
    let mark = logcatMark();
    send(textSpec(TEXT));
    let v = await view();
    await sheetWith(v, TEXT_TITLE);
    await press(v, 'Save');
    await expectFront(SENDER, 'after Save', 10_000);
    const lines = await eventually(() => logcatSince(mark, /tegg: share (toast|return)/), (l) => l.some((x) => x.includes('return')) && l.some((x) => x.includes('toast')), 5000);
    assert.equal(lines.filter((l) => l.includes('share toast')).length, 1, 'the toast Saved to Tegg shows once');
    const returned = /(\d\d:\d\d:\d\d\.\d{3})/.exec(lines.find((l) => l.includes('share return')) ?? '')?.[1];
    const written = /(\d\d:\d\d:\d\d\.\d+)/.exec(sh(`stat -c %y ${quote(`${vault}/${TEXT_NOTE}`)}`))?.[1];
    assert.ok(returned && written, `the return and the write have times (${returned}, ${written})`);
    assert.ok(dayMs(returned!) - dayMs(written!) <= 1000, `the other app is back within 1 s of the last write (${written} → ${returned})`);
    for (const how of ['Cancel', 'Back'] as const) {
      mark = logcatMark();
      send(textSpec('Nic'));
      v = await view();
      await sheetWith(v, 'Nic');
      if (how === 'Cancel') await press(v, 'Cancel');
      else back();
      await expectFront(SENDER, how);
      assert.deepEqual(shareLog(mark).filter((l) => l === 'share toast'), [], `${how}: no toast`);
    }
  });
}

/**
 * No activity of Tegg's is in the sender's task (the one that handed the share over has finished). With `teggRuns` the
 * check is not an empty one: Tegg has an activity to look at.
 */
async function inOwnTasks(what: string, teggRuns: boolean): Promise<void> {
  const shared = () => {
    const all = activities();
    const senders = all.filter((x) => x.pkg === SENDER);
    return { all, senders, tegg: all.filter((x) => x.pkg === TEST_ID), inSenders: all.filter((x) => x.pkg === TEST_ID && senders.some((y) => y.task === x.task)) };
  };
  const got = await eventually(shared, (g) => g.inSenders.length === 0, 5000, 250);
  assert.ok(got.senders.length > 0, `${what}: the sender's activity is listed: ${JSON.stringify(got.all)}`);
  if (teggRuns) assert.ok(got.tegg.length > 0, `${what}: Tegg's activity is listed: ${JSON.stringify(got.all)}`);
  assert.deepEqual(got.inSenders, [], `${what}: Tegg's activity is not in the sender's task`);
}

for (const state of ['closed', 'running behind'] as const) {
  test(`fr_cap_08_ac40_a_sender_that_asks_for_a_result_is_back_after_save (Tegg ${state})`, async () => {
    ready();
    const vault = await remembered();
    if (state === 'running behind') { await openTegg(views); home(); }
    for (const kind of ['SEND', 'SEND_MULTIPLE'] as const) {
      if (state === 'closed') forceStop(TEST_ID);
      const before = tree(vault);
      let spec: Spec = textSpec(TEXT, { forResult: true });
      let title = TEXT_TITLE;
      if (kind === 'SEND_MULTIPLE') {
        senderFile('a.jpg', media('plain.jpg'));
        senderFile('b.webp', media('pixel.webp'));
        spec = { action: SEND_MULTIPLE, type: 'image/*', forResult: true, files: [{ file: 'a.jpg', name: 'Záhon 1.jpg' }, { file: 'b.webp', name: 'Záhon 2.webp' }] };
        title = '';
      }
      send(spec);
      const v = await view();
      const got = await sheetWith(v, title);
      // The files came through the hand-over, with the permission to read them.
      assert.deepEqual(got.files, kind === 'SEND_MULTIPLE' ? ['Záhon 1.jpg', 'Záhon 2.webp'] : [], `${kind}: the sheet holds the share`);
      await inOwnTasks(`${kind}, the sheet open`, true);
      await press(v, 'Save');
      await expectFront(SENDER, `${kind}, after Save`);
      await inOwnTasks(`${kind}, after Save`, false);
      const shown = await eventually(() => uiDump(), (d) => d.includes('text="result:'), 5000);
      assert.ok(shown.includes('text="result:'), `${kind}: the sender did start Tegg for a result`);
      const written = await vaultFiles(vault, before, 'Quick Notes/');
      assert.ok(written.some((p) => p.startsWith('Quick Notes/')), `${kind}: the capture is saved`);
      if (kind === 'SEND_MULTIPLE') assert.equal(written.filter((p) => p.startsWith('_attachments/')).length, 2, 'both pictures');
    }
  });
}

test('fr_cap_08_ac40_returns_after_the_last_waiting_share', async () => {
  ready();
  await remembered();
  send(textSpec(TEXT));
  let v = await view();
  await sheetWith(v, TEXT_TITLE);
  send(textSpec('Druhá věc'));
  await eventually(() => pendingIds(), (p) => p.length === 2, 15_000);
  v = await view();
  await sheetWith(v, TEXT_TITLE);
  const mark = logcatMark();
  await press(v, 'Save');
  await sheetWith(v, 'Druhá věc');
  await sleep(1000); // fixed-wait: no return in between
  assert.equal(foregroundPackage(), TEST_ID, 'stays in Tegg while a share waits');
  await press(v, 'Save');
  await expectFront(SENDER, 'after the last one');
  const lines = await eventually(() => shareLog(mark), (l) => l.includes('share return'), 5000);
  assert.equal(lines.filter((l) => l === 'share toast').length, 2, 'a toast per save');
  assert.equal(lines.filter((l) => l === 'share return').length, 1, 'one return');
});

test('fr_cap_08_ac41_capture_is_in_the_inbox', async () => {
  ready();
  const vault = await remembered();
  seed(`${vault}/Quick Notes/Starší zápis.md`, '---\nid: 01JSHOLDER000000000000001\ntype: quick-note\ntitle: Starší zápis\nreview: unreviewed\ncreated: 2026-12-01T10:00:00+01:00\nmodified: 2026-12-01T10:00:00+01:00\n---\nStarší.\n');
  let v = await openTegg(views);
  const count = async () => { const r = await v.invoke<{ ok: boolean; v: number }>('inbox_count'); assert.ok(r.ok, JSON.stringify(r)); return r.v; };
  const n = await count();
  home();
  send(textSpec(TEXT));
  v = await view();
  await sheetWith(v, TEXT_TITLE);
  await press(v, 'Save');
  await expectFront(SENDER, 'after Save');
  resume(TEST_ID);
  v = await view();
  assert.equal(await eventually(count, (c) => c === n + 1, 2000), n + 1, 'the Inbox count is raised by one within 2 s of opening Tegg');
  const r = await v.invoke<{ ok: boolean; v: { path: string }[] }>('inbox_list');
  assert.ok(r.ok && r.v[0]?.path.normalize('NFC') === TEXT_NOTE, `at the top of the Inbox: ${JSON.stringify(r)}`);
});

test('fr_cap_08_ac42_saved_share_uploads', async () => {
  ready();
  forceStop(TEST_ID);
  clearPrivate(TEST_ID);
  appops(TEST_ID, 'allow');
  driveInit();
  writeTestEnv(TEST_ID, { TEGG_TEST_REMOTE: REMOTE_ABS });
  const first = await openTeggUnpaired();
  await pairVault(first);
  await waitSynced(first);
  forceStop(TEST_ID);
  send(pictureSpec({ text: 'Truhlík je hotový' }));
  const v = await view();
  await sheetWith(v, 'Truhlík je hotový', 30_000);
  await press(v, 'Save');
  await expectFront(SENDER, 'after Save', 30_000);
  const want = ['Quick Notes/Truhlík je hotový.md', 'Images/Truhlík.md', '_attachments/Truhlík.jpg'];
  const remote = await eventually(() => driveTree('Tegg/sync'), (t) => want.every((p) => t[p] !== undefined), 90_000, 1000);
  const local = shaTree(syncedAbs('sync').replace(`/data/user/0/${TEST_ID}/`, ''));
  assert.ok(syncedAbs('sync').includes(SYNCED), 'the synced vault');
  for (const p of want) assert.equal(remote[p], local[p], `${p} is on Drive, complete, without Tegg being opened again`);
});

async function openTeggUnpaired(): Promise<WebView> {
  sh(`am start -W -n ${TEST_ID}/.MainActivity`);
  return view();
}

test('fr_cap_08_ac43_share_makes_no_connection', async () => {
  ready();
  const vault = await remembered();
  const before = tree(vault);
  const uid = uidOf(TEST_ID);
  const sockets: string[] = [];
  for (const spec of [
    textSpec('https://zahradnik.example/bylinky-na-balkone', { subject: 'Bylinky na malém balkoně' }),
    textSpec('„Sázejte ji do květináče.“\nhttps://zahradnik.example/bylinky-na-balkone#:~:text=M', { subject: 'Text ze stránky zahradnik.example' }),
    textSpec('Obrázek\n![x](https://example.org/a.png)'),
  ]) {
    send(spec);
    const v = await view();
    await dialogShown(v);
    sockets.push(...socketsOf(uid));
    assert.equal(await v.eval<number>(`document.querySelectorAll('${dialogSel()} img[src^="http://example"], ${dialogSel()} img[src^="https://"]').length`), 0, 'no remote image');
    await press(v, 'Save');
    await eventually(() => pendingIds(), (p) => p.length === 0, 15_000);
    sockets.push(...socketsOf(uid));
  }
  assert.equal(changed(before, tree(vault)).length, 3, 'three notes');
  assert.deepEqual(sockets, [], 'no socket of Tegg\'s uid');
});
