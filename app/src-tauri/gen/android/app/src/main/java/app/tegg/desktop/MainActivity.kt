package app.tegg.desktop

import android.content.Intent
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import app.tegg.android.ShareIntake

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Slice SH (android-share §3.1; CP-SH1): here and not in the plugin, so a share that comes before the WebView
    // exists is not lost.
    ShareIntake.onCreate(this, savedInstanceState)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    ShareIntake.onNewIntent(this, intent)
  }

  // NFR-SEC-01 (D-2704): with INTERNET in the release APK, Chromium's autofill in the WebView asked
  // content-autofill.googleapis.com about the page's fields on every launch, and no WebView setting turns that off.
  // Tegg's pages never use the WebView's network (the shell serves them; sync is Rust's own client; external links
  // leave through the system), so every WebView request goes to a loopback port nothing listens on.
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    ShareIntake.attach(webView)
    if (WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
      ProxyController.getInstance().setProxyOverride(ProxyConfig.Builder().addProxyRule("http://127.0.0.1:9").build(), { it.run() }, { })
    }
  }
}
