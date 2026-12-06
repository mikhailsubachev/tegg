package app.tegg.desktop

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  // NFR-SEC-01 (D-2704): with INTERNET in the release APK, Chromium's autofill in the WebView asked
  // content-autofill.googleapis.com about the page's fields on every launch, and no WebView setting turns that off.
  // Tegg's pages never use the WebView's network (the shell serves them; sync is Rust's own client; external links
  // leave through the system), so every WebView request goes to a loopback port nothing listens on.
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    if (WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
      ProxyController.getInstance().setProxyOverride(ProxyConfig.Builder().addProxyRule("http://127.0.0.1:9").build(), { it.run() }, { })
    }
  }
}
