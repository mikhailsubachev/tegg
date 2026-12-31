// FR-ATT-02 AC-5, L1: the CSP of the pages of a PDF (docs/acceptance/trash-media.md, D-3606; NFR-SEC-01). `connect-src`
// gains the app's own files and `tegg-media`, and nothing else; scripts and every other source stay as they were
// (docs/contracts/ms6-trash-media.md §13 `The pages of a PDF`, CSP). Written from the AC and the contract only (D-61).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const TAURI = resolve(import.meta.dirname, '../src-tauri');

test('fr_att_02_ac5_csp_connect_src_gains_only_the_app_and_tegg_media', () => {
  const directives = (csp: string) => Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([name, ...sources]) => [name, sources.sort()]));
  const security = JSON.parse(readFileSync(resolve(TAURI, 'tauri.conf.json'), 'utf8'))?.app?.security ?? {};
  assert.deepEqual(directives(String(security.csp ?? '')), {
    'default-src': ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'connect-src': ["'self'", 'http://ipc.localhost', 'http://tegg-media.localhost', 'ipc:', 'tegg-media:'],
    'img-src': ["'self'", 'data:', 'http://tegg-media.localhost', 'tegg-media:'],
  }, 'connect-src as in the contract; no script-src, default-src and the others unchanged');
  // No other configuration replaces it.
  for (const name of ['tauri.preview.conf.json', 'tauri.android.conf.json', 'tauri.macos.conf.json']) {
    if (!existsSync(resolve(TAURI, name))) continue;
    assert.equal(JSON.parse(readFileSync(resolve(TAURI, name), 'utf8'))?.app?.security?.csp, undefined, `${name} sets no CSP of its own`);
  }
});
