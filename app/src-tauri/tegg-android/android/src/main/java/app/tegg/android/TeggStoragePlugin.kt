// Slice AND-1 (D-2016, D-2018, D-2037; docs/contracts/android-shell.md §6): "All files access" for the vault folder in
// shared storage, the system page that grants it, and the app's private files folder for machine-local data.
// Slice AND-2 (docs/contracts/android-phone.md §5; D-2429…D-2432, D-2444): the window seen by the page: safe-area
// insets and the keyboard, system Back, the bar icons, night mode and the font size, and links opened in other apps.
// Slice AND-3 (docs/contracts/android-edit.md §6; CP-3 → D-2529, CP-5 → D-2531): the soft keyboard on request, and a
// renderer that dies no longer takes the app with it.
// Slice AND-4 (docs/contracts/android-sync.md §11; D-2702, D-2703, D-2757): TLS for the sync transport (`TeggTls`), the
// Google sign-in in a Custom Tab with the `<applicationId>:/oauth2redirect` redirect, and the token store.
// 0.11.1 (docs/contracts/android-sync.md §24.1; D-2812): the sync service (`syncService`) and the notifications question
// (`askNotifications`). Like every command here, the shell calls them from Rust; the page can't.
// Slice SH (docs/contracts/android-share.md §6): after a shared capture is saved or discarded, the toast and the return
// to the other app (`shareDone`). Receiving a share is `ShareIntake`, which `MainActivity` calls itself.
// Slice EX-P (docs/contracts/android-export.md §3): the export commands, on top of `NoteExport`.
package app.tegg.android

import android.Manifest
import android.os.Build
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentCallbacks
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResult
import androidx.browser.customtabs.CustomTabsIntent
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsAnimationCompat
import androidx.core.view.WindowInsetsCompat
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import kotlin.concurrent.thread
import kotlin.math.ceil
import kotlin.math.roundToInt

@InvokeArg
class WindowArgs {
    var dark: Boolean = false
}

@InvokeArg
class OpenUrlArgs {
    var url: String = ""
}

@InvokeArg
class ImeArgs {
    var show: Boolean = false
}

@InvokeArg
class SignInArgs {
    var url: String = ""
}

@InvokeArg
class TokenArgs {
    var value: String = ""
}

@InvokeArg
class SyncServiceArgs {
    var action: String = ""
    var count: Int = 0
}

@InvokeArg
class ShareDoneArgs {
    var toast: Boolean = false
    var last: Boolean = false
}

@InvokeArg
class ExportArgs {
    var path: String = ""
    var name: String = ""
    var mime: String = ""
    var uri: String = ""
    var made: Boolean = false
    var keep: String = ""
}

@InvokeArg
class ExportPdfArgs {
    var input: String = ""
    var title: String = ""
    var letter: Boolean = false
    var to: String = ""
}

/**
 * android-edit §6.2 (FR-EDT-08 AC-18; CP-3 → D-2529): wry's client with the renderer's death handled. The methods wry's
 * `RustWebViewClient` overrides go to it unchanged; `onRenderProcessGone` drops the dead WebView and recreates the
 * activity, so the process and the Rust core (and the open vault) stay and the page starts again as on a resume.
 */
class TeggWebViewClient(private val inner: WebViewClient, private val activity: Activity) : WebViewClient() {
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
        inner.shouldInterceptRequest(view, request)

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
        inner.shouldOverrideUrlLoading(view, request)

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) = inner.onPageStarted(view, url, favicon)

    override fun onPageFinished(view: WebView, url: String?) = inner.onPageFinished(view, url)

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) =
        inner.onReceivedError(view, request, error)

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        Log.i("tegg", "tegg: renderer gone (crash=${detail.didCrash()})")
        (view.parent as? ViewGroup)?.removeView(view)
        view.destroy()
        activity.recreate()
        return true
    }
}

@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")])
class TeggStoragePlugin(private val activity: Activity) : Plugin(activity) {
    private var webView: WebView? = null
    /** wry's own client: it serves the app's pages and the vault's media. */
    private var pages: WebViewClient? = null
    /** When the file window was opened (android-export §3). */
    private var pickedSince = 0L
    private var insets = Insets(0, 0, 0, 0)
    private var keyboard = false

    private data class Insets(val top: Int, val bottom: Int, val left: Int, val right: Int)

    // android-sync §11.1: the pending `signIn` invoke, and whether the activity has left the screen since it began.
    private var signIn: Invoke? = null
    private var signInLeft = false
    private val main = Handler(Looper.getMainLooper())
    private val tokens by lazy { TeggTokenStore(activity.applicationContext) }

    override fun load(webView: WebView) {
        super.load(webView)
        this.webView = webView
        // android-sync §21 (D-2757): rustls-platform-verifier's JNI init first, on this (main, app class loader) thread.
        TeggTls.init(activity.applicationContext)
        // The test APK is debuggable (CP-6 → D-2041); the LA layer drives its page over DevTools (CP-4 → D-2039).
        // The release APK is not debuggable, so this never runs there.
        if ((activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        // §6.2: wry's client, wrapped (API 26+; minSdk is 30).
        val own = webView.webViewClient
        pages = own
        webView.webViewClient = TeggWebViewClient(own, activity)
        watchInsets()
        watchBack()
        watchConfiguration()
        applyConfiguration(activity.resources.configuration)
    }

    // ------------------------------------------------------------ §5.1 insets and the keyboard (CP-1 → D-2429)

    private fun watchInsets() {
        val content = activity.findViewById<View>(android.R.id.content) ?: return
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, all ->
            val bars = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = all.getInsets(WindowInsetsCompat.Type.ime())
            val imeShown = all.isVisible(WindowInsetsCompat.Type.ime())
            // The WebView ends at the keyboard's top, so the page's layout viewport shrinks.
            view.setPadding(0, 0, 0, if (imeShown) ime.bottom else 0)
            val d = activity.resources.displayMetrics.density
            // The WebView rounds its layout viewport up to whole CSS px (2400 device px at 2.625 → 915, not 914.29),
            // so its bottom and right edges lie up to 1 CSS px past the screen. A bottom or right bar's inset adds that
            // overhang, and every inset rounds up, so nothing ends under a bar (FR-UX-04 AC-3).
            val win = activity.windowManager.currentWindowMetrics.bounds
            val h = (win.height() - if (imeShown) ime.bottom else 0) / d
            val w = win.width() / d
            insets = Insets(
                ceil(bars.top / d).toInt(),
                if (imeShown || bars.bottom == 0) 0 else ceil(bars.bottom / d + (ceil(h) - h)).toInt(),
                ceil(bars.left / d).toInt(),
                if (bars.right == 0) 0 else ceil(bars.right / d + (ceil(w) - w)).toInt(),
            )
            keyboard = imeShown
            push("{insets:${insetsJs()},keyboard:$keyboard}")
            all
        }
        // With an animation callback the content view gets the keyboard's end state when its animation starts, not
        // when it ends, so the page fits the keyboard at once (FR-UX-04 AC-4, D-2467).
        ViewCompat.setWindowInsetsAnimationCallback(content, object : WindowInsetsAnimationCompat.Callback(DISPATCH_MODE_STOP) {
            override fun onProgress(insets: WindowInsetsCompat, running: MutableList<WindowInsetsAnimationCompat>) = insets
        })
        content.requestApplyInsets()
    }

    private fun insetsJs() = "{top:${insets.top},bottom:${insets.bottom},left:${insets.left},right:${insets.right}}"

    /** §6.1 (CP-2 → D-2430): the page's bridge `window.__TEGG_NATIVE__.receive('window', …)`. */
    private fun push(state: String) {
        val w = webView ?: return
        w.post { w.evaluateJavascript("window.__TEGG_NATIVE__ && window.__TEGG_NATIVE__.receive('window', $state)", null) }
    }

    // ------------------------------------------------------------ §5.3 system Back (CP-3 → D-2431)

    private fun watchBack() {
        val a = activity as? AppCompatActivity ?: return
        // Added after Tauri's AppPlugin, so it runs first.
        a.onBackPressedDispatcher.addCallback(a, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val w = webView
                if (w == null) {
                    activity.moveTaskToBack(true)
                    return
                }
                w.evaluateJavascript("window.__TEGG_NATIVE__ ? window.__TEGG_NATIVE__.back() : false") { r ->
                    if (r != "true") activity.moveTaskToBack(true)
                }
            }
        })
    }

    // ------------------------------------------------------------ §5.4 night mode and the font size (D-2444)

    private fun watchConfiguration() {
        activity.registerComponentCallbacks(object : ComponentCallbacks {
            override fun onConfigurationChanged(c: Configuration) = applyConfiguration(c)
            @Deprecated("not used") override fun onLowMemory() {}
        })
    }

    private fun systemDark(c: Configuration) = (c.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    private fun applyConfiguration(c: Configuration) {
        val w = webView ?: return
        w.post { w.settings.textZoom = (c.fontScale * 100).roundToInt() }
        push("{systemDark:${systemDark(c)},fontScale:${c.fontScale}}")
    }

    // ------------------------------------------------------------ commands

    @Command
    fun access(invoke: Invoke) {
        val ret = JSObject()
        ret.put("granted", Environment.isExternalStorageManager())
        ret.put("sharedRoot", Environment.getExternalStorageDirectory().absolutePath)
        invoke.resolve(ret)
    }

    @Command
    fun filesDir(invoke: Invoke) {
        val ret = JSObject()
        ret.put("path", activity.filesDir.absolutePath)
        invoke.resolve(ret)
    }

    @Command
    fun openSettings(invoke: Invoke) {
        val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + activity.packageName))
        activity.startActivity(intent)
        invoke.resolve(JSObject())
    }

    /** §5.2 (CP-4 → D-2432): the bar icons for the resolved theme, then the window state. */
    @Command
    fun window(invoke: Invoke) {
        val dark = invoke.parseArgs(WindowArgs::class.java).dark
        activity.runOnUiThread {
            val c = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
            c.isAppearanceLightStatusBars = !dark
            c.isAppearanceLightNavigationBars = !dark
            val cfg = activity.resources.configuration
            val ret = JSObject()
            val i = JSObject()
            i.put("top", insets.top); i.put("bottom", insets.bottom); i.put("left", insets.left); i.put("right", insets.right)
            ret.put("insets", i)
            ret.put("keyboard", keyboard)
            ret.put("systemDark", systemDark(cfg))
            ret.put("fontScale", cfg.fontScale.toDouble())
            invoke.resolve(ret)
        }
    }

    /** android-edit §6.1 (CP-5 → D-2531): the soft keyboard for the WebView, on the UI thread. */
    @Command
    fun ime(invoke: Invoke) {
        val show = invoke.parseArgs(ImeArgs::class.java).show
        activity.runOnUiThread {
            val w = webView
            val imm = activity.getSystemService(InputMethodManager::class.java)
            if (w == null || imm == null) {
                invoke.reject("no WebView", "Io")
                return@runOnUiThread
            }
            if (show) {
                w.requestFocus()
                imm.showSoftInput(w, 0)
            } else {
                imm.hideSoftInputFromWindow(w.windowToken, 0)
            }
            invoke.resolve(JSObject())
        }
    }

    /** §5.5 (D-2420): `ACTION_VIEW` for http, https, mailto and tel only; no connection of Tegg's own. */
    @Command
    fun openUrl(invoke: Invoke) {
        val url = invoke.parseArgs(OpenUrlArgs::class.java).url.trim()
        val scheme = Uri.parse(url).scheme?.lowercase()
        if (scheme !in setOf("http", "https", "mailto", "tel")) {
            invoke.reject("refused scheme", "Unsupported")
            return
        }
        try {
            activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            invoke.resolve(JSObject())
        } catch (e: ActivityNotFoundException) {
            invoke.reject("no app opens this link", "NoHandler")
        }
    }

    // ------------------------------------------------------------ android-sync §11.1 sign-in (D-2702, CP-4)

    /** The application id; the redirect is `<id>:/oauth2redirect`. */
    @Command
    fun appId(invoke: Invoke) {
        val ret = JSObject()
        ret.put("id", activity.packageName)
        invoke.resolve(ret)
    }

    /**
     * Opens Google's sign-in page in a Custom Tab (the system browser when no browser supports Custom Tabs); the WebView
     * never loads it. Resolves `{ redirect }` when the redirect comes back through the manifest filter, or
     * `{ cancelled: true }` when the activity returns without one for 1,500 ms. The URL is never logged.
     */
    @Command
    fun signIn(invoke: Invoke) {
        val url = invoke.parseArgs(SignInArgs::class.java).url
        activity.runOnUiThread {
            finishSignIn(null)
            signIn = invoke
            signInLeft = false
            val uri = Uri.parse(url)
            try {
                CustomTabsIntent.Builder().build().launchUrl(activity, uri)
            } catch (e: ActivityNotFoundException) {
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, uri))
                } catch (e2: ActivityNotFoundException) {
                    signIn = null
                    invoke.reject("no browser", "NoBrowser")
                }
            }
        }
    }

    /** Resolves the pending sign-in with the redirect, or as cancelled when `redirect` is null. */
    private fun finishSignIn(redirect: String?) {
        val pending = signIn ?: return
        signIn = null
        val ret = JSObject()
        if (redirect != null) ret.put("redirect", redirect) else ret.put("cancelled", true)
        pending.resolve(ret)
    }

    override fun onNewIntent(intent: Intent) {
        val data = intent.data ?: return
        if (data.scheme == activity.packageName && data.path == "/oauth2redirect") {
            activity.runOnUiThread { finishSignIn(data.toString()) }
        }
    }

    override fun onPause(activity: AppCompatActivity) {
        if (signIn != null) signInLeft = true
    }

    override fun onResume(activity: AppCompatActivity) {
        val pending = signIn ?: return
        if (!signInLeft) return
        main.postDelayed({ if (signIn === pending) finishSignIn(null) }, 1500)
    }

    // ------------------------------------------------------------ android-sync §11.2 the token store (D-2703)

    /** Arguments and results of these three are never logged (NFR-SEC-01 AC-8). */
    @Command
    fun tokenPut(invoke: Invoke) {
        val value = invoke.parseArgs(TokenArgs::class.java).value
        try {
            tokens.put(value)
            invoke.resolve(JSObject())
        } catch (e: Exception) {
            invoke.reject("token store unavailable", "Io")
        }
    }

    @Command
    fun tokenGet(invoke: Invoke) {
        val ret = JSObject()
        tokens.get()?.let { ret.put("value", it) } // absent: no token
        invoke.resolve(ret)
    }

    @Command
    fun tokenDrop(invoke: Invoke) {
        tokens.drop()
        invoke.resolve(JSObject())
    }

    // ------------------------------------------------------------ android-share §6 after a save or a discard

    /** `{ toast, last }`: the toast after a save; after the last pending share, back to the app it came from. */
    @Command
    fun shareDone(invoke: Invoke) {
        val args = invoke.parseArgs(ShareDoneArgs::class.java)
        main.post {
            val ctx = activity.applicationContext
            if (args.toast) {
                Toast.makeText(ctx, R.string.share_saved, Toast.LENGTH_SHORT).show()
                ShareIntake.log(ctx, "share toast")
            }
            if (args.last) ShareIntake.returnToSender()
            invoke.resolve(JSObject())
        }
    }

    // ------------------------------------------------------------ android-sync §24.1 the sync service (D-2812)

    /**
     * `{ action: "start" | "update" | "stop", count }`, on the main thread, in the order the shell sends them. `start`
     * resolves `{ started: false }` when Android refuses the service (a run that starts in the background); the run
     * goes on.
     */
    @Command
    fun syncService(invoke: Invoke) {
        val args = invoke.parseArgs(SyncServiceArgs::class.java)
        val ctx = activity.applicationContext
        main.post {
            val ret = JSObject()
            when (args.action) {
                "start" -> ret.put("started", SyncService.start(ctx, args.count))
                "update" -> SyncService.update(ctx, args.count)
                "stop" -> SyncService.stop()
                else -> {
                    invoke.reject("unknown action", "Unsupported")
                    return@post
                }
            }
            invoke.resolve(ret)
        }
    }

    /** Asks for POST_NOTIFICATIONS (Android 13+); resolves when the dialog closes, granted or not. */
    @Command
    fun askNotifications(invoke: Invoke) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            invoke.resolve(JSObject())
            return
        }
        requestPermissionForAlias("notifications", invoke, "notificationsAnswered")
    }

    @PermissionCallback
    fun notificationsAnswered(invoke: Invoke) {
        invoke.resolve(JSObject())
    }

    // ------------------------------------------------------------ android-export §3 (D-3602)

    private fun failed(invoke: Invoke, what: String, e: Exception) =
        invoke.reject("$what: ${e.javaClass.simpleName}", when (e) { is ActivityNotFoundException -> "NoHandler"; is Kept -> "Kept"; else -> "Io" })

    @Command
    fun exportShare(invoke: Invoke) {
        val args = invoke.parseArgs(ExportArgs::class.java)
        activity.runOnUiThread {
            try {
                activity.startActivity(NoteExport.shareIntent(activity, args.path, args.mime))
                invoke.resolve(JSObject())
            } catch (e: Exception) {
                failed(invoke, "share", e)
            }
        }
    }

    /** Android's file window; answered by `exportPicked`. */
    @Command
    fun exportPick(invoke: Invoke) {
        val args = invoke.parseArgs(ExportArgs::class.java)
        activity.runOnUiThread {
            try {
                pickedSince = System.currentTimeMillis()
                startActivityForResult(invoke, NoteExport.pickIntent(args.name, args.mime), "exportPicked")
            } catch (e: Exception) {
                failed(invoke, "file window", e)
            }
        }
    }

    @ActivityCallback
    fun exportPicked(invoke: Invoke, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            invoke.resolve(JSObject().apply { put("cancelled", true) })
            return
        }
        val name = invoke.parseArgs(ExportArgs::class.java).name
        // A cloud app may take its time to answer.
        thread {
            try {
                val p = NoteExport.picked(activity, uri, name, pickedSince)
                val ret = JSObject()
                ret.put("uri", p.uri.toString())
                ret.put("name", p.name)
                ret.put("paths", JSArray(p.paths))
                ret.put("made", p.made)
                invoke.resolve(ret)
            } catch (e: Exception) {
                failed(invoke, "chosen place", e)
            }
        }
    }

    @Command
    fun exportCopy(invoke: Invoke) {
        val args = invoke.parseArgs(ExportArgs::class.java)
        thread {
            try {
                NoteExport.copy(activity, File(args.path), Uri.parse(args.uri), args.made, File(args.keep))
                invoke.resolve(JSObject())
            } catch (e: Exception) {
                failed(invoke, "copy", e)
            }
        }
    }

    @Command
    fun exportDrop(invoke: Invoke) {
        val args = invoke.parseArgs(ExportArgs::class.java)
        thread {
            try {
                NoteExport.drop(activity, Uri.parse(args.uri))
                invoke.resolve(JSObject())
            } catch (e: Exception) {
                failed(invoke, "drop", e)
            }
        }
    }

    @Command
    fun exportOpen(invoke: Invoke) {
        val args = invoke.parseArgs(ExportArgs::class.java)
        activity.runOnUiThread {
            try {
                activity.startActivity(NoteExport.openIntent(args.uri, args.mime))
                invoke.resolve(JSObject())
            } catch (e: Exception) {
                failed(invoke, "open", e)
            }
        }
    }

    @Command
    fun exportPdf(invoke: Invoke) {
        val args = invoke.parseArgs(ExportPdfArgs::class.java)
        activity.runOnUiThread {
            val w = webView
            val client = pages
            val at = w?.url?.let { Uri.parse(it) }
            if (w == null || client == null || at == null) {
                invoke.reject("no WebView", "Io")
                return@runOnUiThread
            }
            try {
                PdfPage(activity, "${at.scheme}://${at.authority}/export.html", { client.shouldInterceptRequest(w, it) }, args.input, args.title, args.letter, File(args.to)) { error ->
                    if (error == null) invoke.resolve(JSObject()) else invoke.reject(error, if (error == "Timeout") "Timeout" else "Io")
                }.start()
            } catch (e: Exception) {
                failed(invoke, "pdf", e)
            }
        }
    }
}
