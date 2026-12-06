// Slice AND-4 (docs/contracts/android-sync.md §21, D-2757; spikes/android-tls/FINDINGS.md): hands the application context
// to rustls-platform-verifier, so the sync transport verifies TLS with Android's trust store. The native side is
// `Java_app_tegg_android_TeggTls_init` in libtegg_app_lib.so (app/src-tauri/src/transport.rs); R8 keeps it
// (proguard-rules.pro).
package app.tegg.android

import android.content.Context

object TeggTls {
    @JvmStatic
    external fun init(context: Context)
}
