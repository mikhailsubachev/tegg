// Regression for slice AND-4's LA run (NFR-SEC-01 AC-3, D-2704, D-2757): the release APK has INTERNET for opt-in sync,
// and Android's WebView then opened a connection to Google (port 443) on a plain launch, with nothing synced: its Safe
// Browsing checks run in the app's own process. Tegg's WebView loads only the bundled app, so Safe Browsing and the
// WebView's metrics are off in the manifest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = readFileSync(new URL('../src-tauri/gen/android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
const meta = (name: string) => new RegExp(`<meta-data\\s+android:name="${name.replace(/\./g, '\\.')}"\\s+android:value="([^"]*)"`).exec(manifest)?.[1];

test('bug_and4la_nfr_sec_01_webview_safe_browsing_is_off', () => {
  assert.equal(meta('android.webkit.WebView.EnableSafeBrowsing'), 'false', 'EnableSafeBrowsing = false in the application element');
});

test('bug_and4la_nfr_sec_01_webview_metrics_are_off', () => {
  assert.equal(meta('android.webkit.WebView.MetricsOptOut'), 'true', 'MetricsOptOut = true in the application element');
});
