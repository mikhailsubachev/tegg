// Slice SH, L0 / L1 on the sources: docs/acceptance/android-share.md (FR-CAP-08) AC-1 (the intent filters in the
// project's manifest; the built APKs are apk-check's and LA's), AC-44 (no new permission), AC-46 (RSH2's strings in the
// catalog and the native toast's string resource), through docs/contracts/android-share.md §2, §5.1, §10.4. Written
// from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

type Mod = Record<string, any>;
const APP = resolve(import.meta.dirname, '..');
const read = (rel: string) => readFileSync(resolve(APP, rel), 'utf8');
const MAIN = 'src-tauri/gen/android/app/src/main';
const noComments = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, '');

async function catalog(): Promise<Mod> {
  const m = (await import(/* @vite-ignore */ String('../ui/src/i18n/catalog.ts'))) as Mod;
  assert.equal(typeof m.t, 'function', 'ui/src/i18n/catalog.ts exports t');
  return m;
}
afterEach(async () => {
  const cat = (await import(/* @vite-ignore */ String('../ui/src/i18n/catalog.ts'))) as Mod;
  cat.setCatalog?.(cat.en, 'en');
});

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-1

test('fr_cap_08_ac1_tegg_is_in_share_and_selection_menus', () => {
  const xml = noComments(read(`${MAIN}/AndroidManifest.xml`));
  const element = (name: string) => {
    const found = new RegExp(`<activity\\b[^>]*android:name="\\.${name}"[^>]*(?<!/)>[\\s\\S]*?</activity>`).exec(xml)?.[0];
    assert.ok(found, `the manifest has the .${name} element`);
    return found!;
  };
  const filtersOf = (activity: string) => [...activity.matchAll(/<intent-filter\b[\s\S]*?<\/intent-filter>/g)].map((m) => {
    const all = (re: RegExp) => [...m[0].matchAll(re)].map((x) => x[1]).sort();
    return { actions: all(/<action\s+android:name="([^"]+)"/g), categories: all(/<category\s+android:name="([^"]+)"/g), types: all(/android:mimeType="([^"]+)"/g) };
  });
  const found = (filters: ReturnType<typeof filtersOf>, action: string, where: string) => {
    const hits = filters.filter((f) => f.actions.includes(action));
    assert.equal(hits.length, 1, `one intent filter for ${action} on ${where}`);
    assert.deepEqual(hits[0].categories, ['android.intent.category.DEFAULT'], `${action}: CATEGORY_DEFAULT`);
    return hits[0].types;
  };

  const SHARE_ACTIONS = ['android.intent.action.SEND', 'android.intent.action.SEND_MULTIPLE', 'android.intent.action.PROCESS_TEXT'];
  const main = element('MainActivity');
  assert.match(main, /android:launchMode="singleTask"/);
  assert.deepEqual(filtersOf(main).flatMap((f) => f.actions).filter((x) => SHARE_ACTIONS.includes(x)), [],
    'no share filter on .MainActivity: an app that shares for a result would get it into its own task');

  const share = element('ShareActivity');
  assert.match(share, /android:label="@string\/main_activity_title"/, 'its label (Tegg) is what the share and selection menus show');
  assert.match(share, /android:exported="true"/, 'other apps can start it');
  const filters = filtersOf(share);
  assert.deepEqual(found(filters, 'android.intent.action.SEND', '.ShareActivity'), ['application/pdf', 'image/*', 'text/plain']);
  assert.deepEqual(found(filters, 'android.intent.action.SEND_MULTIPLE', '.ShareActivity'), ['application/pdf', 'image/*']);
  assert.deepEqual(found(filters, 'android.intent.action.PROCESS_TEXT', '.ShareActivity'), ['text/plain']);
  for (const action of SHARE_ACTIONS) assert.equal([...xml.matchAll(new RegExp(`"${action.replace(/\./g, '\\.')}"`, 'g'))].length, 1, `${action}: on no other activity`);
});

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-44

test('fr_cap_08_ac44_no_new_permission', () => {
  const uses = (rel: string) => [...noComments(read(rel)).matchAll(/<uses-permission\s+android:name="android\.permission\.([A-Z_]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(uses(`${MAIN}/AndroidManifest.xml`), ['INTERNET', 'MANAGE_EXTERNAL_STORAGE'], 'the app manifest asks for no new permission (INTERNET is its removal)');
  assert.deepEqual(uses('src-tauri/tegg-android/android/src/main/AndroidManifest.xml'), ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_DATA_SYNC', 'POST_NOTIFICATIONS'], 'the plugin manifest too');
  const caps = readdirSync(resolve(APP, 'src-tauri/capabilities')).sort();
  assert.deepEqual(caps, ['android.json', 'capture.json', 'default.json', 'export.json'], 'no new capability file'); // export.json: slice EX-1, the Mac
  const perms = (JSON.parse(read('src-tauri/capabilities/android.json')) as { permissions: unknown[] }).permissions;
  assert.ok(perms.every((p) => typeof p === 'string' && (p === 'core:default' || /^allow-[a-z-]+$/.test(p))), 'no plugin permission: only app commands and core:default');
  const added = ['allow-capture-context', 'allow-capture-create', 'allow-capture-links', 'allow-share-current', 'allow-share-draft-set', 'allow-share-discard', 'allow-share-done'];
  assert.deepEqual(added.filter((p) => !perms.includes(p)), [], 'the contract\'s seven commands are allowed on Android');
  assert.deepEqual(perms.filter((p) => /^allow-(capture|share)-/.test(String(p))).sort(), [...added].sort(), 'and no other capture or share command');
});

// ------------------------------------------------------------------------------------------------ FR-CAP-08 AC-46

const STRINGS: [string, string][] = [
  ['share.heading', 'Save to Tegg'], ['share.title', 'Title'], ['share.text', 'Text'], ['share.footerInbox', 'Lands in the Inbox · unreviewed'], ['share.footerType', 'Saves to {plural}'],
  ['share.cancel', 'Cancel'], ['share.save', 'Save'], ['share.tryAgain', 'Try again'], ['share.saving', 'Saving'], ['share.keepOpen', 'Keep Tegg open until it’s done.'],
  ['share.failed', 'Couldn’t save. Your text is kept.'], ['share.cantTake', 'Tegg can’t take this'], ['share.refused', '“{name}” isn’t an image or PDF Tegg can add.'],
  ['share.tooLarge', '“{name}” is larger than 200 MB. Tegg takes files up to 200 MB.'], ['share.unreadable', '“{name}” couldn’t be read.'],
  ['share.restCanBeSaved', 'The rest can be saved.'], ['share.youCanShare', 'You can share text, links, pictures and PDFs.'], ['share.close', 'Close'],
  ['share.noVaultHeading', 'Open a vault in Tegg first'], ['share.noVault', 'There is no vault on this phone to save to yet.'],
  ['share.noVaultHelp', 'Choose or create one. What you shared is kept until you save it or cancel.'], ['share.chooseVault', 'Choose a vault'],
  ['share.accessHeading', 'Allow access to your notes'], ['share.accessBody', 'Your vault is a folder on this phone. Android lets Tegg save there only when “All files access” is on.'],
  ['share.vaultPath', 'Vault: {path}'], ['share.kept', 'What you shared is kept until you save it or cancel.'], ['share.openSettings', 'Open settings'], ['share.removeFile', 'Remove {name}'],
];

test('fr_cap_08_ac46_strings_are_externalized', async () => {
  const cat = await catalog();
  const bad = STRINGS.filter(([k, v]) => cat.en[k] !== v).map(([k, v]) => `${k}: want ${JSON.stringify(v)}, got ${JSON.stringify(cat.en[k])}`);
  assert.deepEqual(bad, [], 'every RSH2 string is a share.* catalog key with its English text');
  assert.equal(cat.t('share.pictures', { count: 1, size: '2 kB' }), '1 picture · 2 kB', 'the plural category one');
  assert.equal(cat.t('share.pictures', { count: 2, size: '2 kB' }), '2 pictures · 2 kB', 'other');
  const xml = read(`${MAIN}/res/values/strings.xml`);
  const toast = /<string name="share_saved">([\s\S]*?)<\/string>/.exec(xml)?.[1];
  assert.equal(toast?.replace(/^"|"$/g, ''), 'Saved to Tegg', 'the native toast comes from the app\'s string resources');
  const kt = resolve(APP, 'src-tauri/tegg-android/android/src/main/java/app/tegg/android/TeggStoragePlugin.kt');
  const src = existsSync(kt) ? readFileSync(kt, 'utf8') : '';
  assert.match(src, /R\.string\.share_saved/, 'the toast uses the resource');
  assert.doesNotMatch(src, /"Saved to Tegg"/, 'no literal in Kotlin');
});
