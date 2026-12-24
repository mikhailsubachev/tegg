// Slice SH (FR-CAP-08; docs/contracts/android-share.md §3, §4.1, §6; D-3540…D-3585): what another app shares to Tegg.
// `ShareActivity`, which other apps start, hands a share over to `MainActivity`; `MainActivity` hands every intent here. A taken share is copied at once, while the activity holds the URI grant, into
// app-private storage (`<files_dir>/share`, never the vault), published by one rename, and the page is told. The Rust
// core reads the entries (`tegg_core::share`) and does the saving. Nothing here reads who sent it (D-3545), and no log
// line holds content, names or URIs.
package app.tegg.android

import android.app.Activity
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.OpenableColumns
import android.util.Log
import android.webkit.WebView
import androidx.core.content.IntentCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.lang.ref.WeakReference
import java.util.Locale
import java.util.concurrent.Executors

object ShareIntake {
    /** D-3555: a file of exactly this size is taken, one byte more is refused. */
    private const val MAX_FILE_BYTES = 200L * 1024 * 1024
    private val ACTIONS = setOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE, Intent.ACTION_PROCESS_TEXT)
    private val ENTRY = Regex("[0-9]{10}")

    /** One thread: entries appear in the order their intents came (CP-SH3). */
    private val copier = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    // Main thread only.
    private var activity = WeakReference<Activity>(null)
    private var webView = WeakReference<WebView>(null)
    private var takenSinceReturn = false
    private var copying = 0

    // Copier thread only.
    private var leftoversCleared = false

    private class Share(
        val action: String,
        val mimeType: String?,
        val text: String?,
        val subject: String?,
        val title: String?,
        val processText: String?,
        val streams: List<Uri>,
    )

    /**
     * For `ShareActivity`, from its `onCreate`: starts `target` in Tegg's own task with the share that `from` was started
     * with. Nothing is handed over for a recreated activity or a start from Recents (AC-35).
     */
    fun handOver(from: Activity, savedInstanceState: Bundle?, target: Class<out Activity>) {
        val intent = from.intent ?: return
        if (savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return
        if (intent.action !in ACTIONS) return
        val share = read(intent) ?: return
        try {
            try {
                from.startActivity(handedOver(from, target, share, grantable(from, share.streams)))
            } catch (e: SecurityException) {
                // A grant couldn't be passed on: the share still arrives, and what can't be read is named as such.
                from.startActivity(handedOver(from, target, share, emptyList()))
            }
        } catch (e: RuntimeException) {
            Log.w("tegg", "tegg: share not handed over (${e.javaClass.simpleName})")
        }
    }

    /**
     * From `onCreate`, after super. A recreated activity (`savedInstanceState` set) still holds the intent that was
     * already taken, so it takes nothing (AC-35).
     */
    fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        this.activity = WeakReference(activity)
        intake(activity, activity.intent, recreated = savedInstanceState != null)
    }

    /** From `onNewIntent`, after super. */
    fun onNewIntent(activity: Activity, intent: Intent) {
        this.activity = WeakReference(activity)
        intake(activity, intent, recreated = false)
    }

    /** The page's WebView, for the push; a recreated activity brings a new one. */
    fun attach(webView: WebView) {
        this.webView = WeakReference(webView)
    }

    /**
     * §6, after the last pending share (main thread): when a share was taken in this process since the last return, the
     * other app comes back (D-3543, D-3582). A share still being copied counts as waiting.
     */
    internal fun returnToSender() {
        if (!takenSinceReturn || copying > 0) return
        val current = activity.get() ?: return
        takenSinceReturn = false
        log(current, "share return")
        current.moveTaskToBack(true)
    }

    internal fun log(context: Context, line: String) {
        if ((context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) Log.i("tegg", "tegg: $line")
    }

    private fun intake(context: Context, intent: Intent?, recreated: Boolean) {
        if (intent == null || intent.action !in ACTIONS) return
        val app = context.applicationContext
        // A start from Recents hands the old intent out again (AC-35).
        val again = recreated || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
        val share = if (again) null else read(intent)
        if (share == null) {
            log(app, "share ignored")
            return
        }
        log(app, "share taken")
        takenSinceReturn = true
        copying++
        copier.execute {
            try {
                publish(app, share)
                log(app, "share published")
            } catch (e: Exception) {
                // Nothing to show: no entry could be written (the message could name a file).
                Log.w("tegg", "tegg: share not kept (${e.javaClass.simpleName})")
            } finally {
                main.post {
                    copying--
                    push()
                }
            }
        }
    }

    /**
     * The files Tegg can pass its read grant on for: another app's `content:` URIs that it was given one for. Starting
     * an activity with the grant flag for any other URI fails.
     */
    private fun grantable(context: Context, streams: List<Uri>): List<Uri> = streams.filter { uri ->
        isAnotherAppsContent(context, uri) &&
            context.checkUriPermission(uri, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION) ==
            PackageManager.PERMISSION_GRANTED
    }

    /** The share as `read` expects it, with a read grant for `granted`, which the receiving activity then holds. */
    private fun handedOver(context: Context, target: Class<out Activity>, share: Share, granted: List<Uri>): Intent {
        val out = Intent(context, target).setAction(share.action).setType(share.mimeType).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        share.text?.let { out.putExtra(Intent.EXTRA_TEXT, it) }
        share.subject?.let { out.putExtra(Intent.EXTRA_SUBJECT, it) }
        share.title?.let { out.putExtra(Intent.EXTRA_TITLE, it) }
        share.processText?.let { out.putExtra(Intent.EXTRA_PROCESS_TEXT, it) }
        if (share.action == Intent.ACTION_SEND_MULTIPLE) {
            out.putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(share.streams))
        } else {
            share.streams.firstOrNull()?.let { out.putExtra(Intent.EXTRA_STREAM, it) }
        }
        // Always a ClipData: without one, Android makes its own from EXTRA_STREAM, which asks for a grant on every URI
        // there and can turn a `file:` URI, which Tegg refuses, into a `content:` one.
        if (granted.isEmpty()) {
            out.clipData = ClipData.newPlainText("", "")
        } else {
            val clip = ClipData.newRawUri("", granted.first())
            granted.drop(1).forEach { clip.addItem(ClipData.Item(it)) }
            out.clipData = clip
            out.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return out
    }

    /** §3.2; null when the extras can't be read (another app built them). */
    private fun read(intent: Intent): Share? = try {
        val action = intent.action!!
        fun chars(key: String) = intent.getCharSequenceExtra(key)?.toString()
        Share(
            action,
            intent.type,
            chars(Intent.EXTRA_TEXT),
            chars(Intent.EXTRA_SUBJECT),
            chars(Intent.EXTRA_TITLE),
            if (action == Intent.ACTION_PROCESS_TEXT) chars(Intent.EXTRA_PROCESS_TEXT) else null,
            streams(intent),
        )
    } catch (e: RuntimeException) {
        null
    }

    /** `EXTRA_STREAM`; empty when it isn't what the action says, so that the rest of the share still arrives. */
    private fun streams(intent: Intent): List<Uri> = try {
        when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE ->
                IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty().filterIsInstance<Uri>()
            else -> emptyList()
        }
    } catch (e: RuntimeException) {
        emptyList()
    }

    /** The push carries nothing and may be lost: the page asks `share_current` (§6). */
    private fun push() {
        webView.get()?.evaluateJavascript("window.__TEGG_NATIVE__ && window.__TEGG_NATIVE__.receive('share', {})", null)
    }

    // ------------------------------------------------------------ §3.3, §4.1 the entry on disk (copier thread)

    private fun publish(context: Context, share: Share) {
        val root = File(context.filesDir, "share")
        if (!root.isDirectory && !root.mkdirs()) throw IOException("share folder")
        if (!leftoversCleared) {
            leftoversCleared = true
            root.listFiles()?.filter { it.name.startsWith("tmp-") }?.forEach { it.deleteRecursively() }
        }
        val number = nextNumber(root)
        val entry = File(root, "tmp-$number")
        if (!entry.mkdir()) throw IOException("share entry")
        try {
            val files = JSONArray()
            share.streams.forEachIndexed { i, uri -> files.put(copy(context, uri, File(entry, "f$i"))) }
            val json = JSONObject()
                .put("v", 1)
                .put("action", share.action)
                .put("mimeType", orNull(share.mimeType))
                .put("text", orNull(share.text))
                .put("subject", orNull(share.subject))
                .put("title", orNull(share.title))
                .put("processText", orNull(share.processText))
                .put("files", files)
            write(File(entry, "share.json"), json.toString())
            if (!entry.renameTo(File(root, String.format(Locale.ROOT, "%010d", number)))) throw IOException("publish")
        } catch (e: Exception) {
            entry.deleteRecursively()
            throw e
        }
    }

    /** `seq` holds the last number given; a lost or broken one never gives a number an entry still has. */
    private fun nextNumber(root: File): Long {
        val counter = File(root, "seq")
        val last = try { counter.readText().trim().toLong() } catch (e: Exception) { 0L }
        val used = root.list()?.filter { ENTRY.matches(it) }?.maxOfOrNull { it.toLong() } ?: 0L
        val next = maxOf(last, used) + 1
        val temp = File(root, "tmp-seq")
        write(temp, next.toString())
        if (!temp.renameTo(counter)) throw IOException("seq")
        return next
    }

    /** Copies one shared file and returns its `files[i]`. A refused file keeps no copy. */
    private fun copy(context: Context, uri: Uri, into: File): JSONObject {
        var name: String? = null
        var size = 0L
        var error: String? = "unreadable"
        if (isAnotherAppsContent(context, uri)) {
            name = displayName(context, uri)
            try {
                context.contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(into).use { out ->
                        val buffer = ByteArray(64 * 1024)
                        while (size <= MAX_FILE_BYTES) {
                            val n = input.read(buffer)
                            if (n < 0) break
                            size += n
                            if (size <= MAX_FILE_BYTES) out.write(buffer, 0, n)
                        }
                        out.fd.sync()
                    }
                    error = if (size > MAX_FILE_BYTES) "tooLarge" else null
                }
            } catch (e: Exception) {
                error = "unreadable"
            }
        }
        if (error != null) {
            into.delete()
            size = 0
        }
        return JSONObject().put("name", orNull(name)).put("size", size).put("error", orNull(error))
    }

    /**
     * CP-SH2: only `content:` URIs of other apps are opened, so a sender can't make Tegg copy its own private files into
     * the vault. An authority may carry a user id (`0@…`), which Android strips before it looks the provider up.
     */
    private fun isAnotherAppsContent(context: Context, uri: Uri): Boolean {
        val authority = uri.authority?.substringAfterLast('@') ?: return false
        return uri.scheme == "content" && !authority.startsWith(context.packageName)
    }

    private fun displayName(context: Context, uri: Uri): String? = try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            val column = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (column >= 0 && c.moveToFirst()) c.getString(column) else null
        }
    } catch (e: Exception) {
        null
    }

    private fun orNull(value: String?): Any = value ?: JSONObject.NULL

    private fun write(file: File, content: String) {
        FileOutputStream(file).use { out ->
            out.write(content.toByteArray(Charsets.UTF_8))
            out.fd.sync()
        }
    }
}
