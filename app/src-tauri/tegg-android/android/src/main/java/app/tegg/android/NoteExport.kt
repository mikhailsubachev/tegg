// Slice EX-P (docs/contracts/android-export.md §3; D-3602, D-3603): Android's side of an export: the share sheet, the file
// window, the copy into the chosen document, the viewer, and the PDF. Only the shell calls it; the files it gets are in the
// app's private cache. Nothing here uses the network (NFR-SEC-01).
package app.tegg.android

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.CancellationSignal
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.print.PdfFile
import android.print.PrintAttributes
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.system.Os
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

/** What the file window gave. */
class Picked(val uri: Uri, val name: String, val paths: List<String>, val made: Boolean)

object NoteExport {
    /** A chooser for the file, with read access to it alone; Tegg's own share target is left out. */
    fun shareIntent(context: Context, path: String, mime: String): Intent {
        val file = File(path)
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
        val send = Intent(Intent.ACTION_SEND)
            .setType(mime)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_TITLE, file.name)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(file.name, uri)
        return Intent.createChooser(send, null)
            .putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(ComponentName(context.packageName, "app.tegg.desktop.ShareActivity")))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    fun pickIntent(name: String, mime: String): Intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name)

    fun openIntent(uri: String, mime: String): Intent =
        Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(uri), mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    /** The chosen document. `since`: when the file window was opened. */
    fun picked(context: Context, uri: Uri, fallback: String, since: Long): Picked {
        var name = fallback
        var size = -1L
        var modified = -1L
        val wanted = arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED)
        context.contentResolver.query(uri, wanted, null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val at = { column: String -> c.getColumnIndex(column).takeIf { it >= 0 && !c.isNull(it) } }
                at(OpenableColumns.DISPLAY_NAME)?.let { name = c.getString(it) }
                at(OpenableColumns.SIZE)?.let { size = c.getLong(it) }
                at(DocumentsContract.Document.COLUMN_LAST_MODIFIED)?.let { modified = c.getLong(it) }
            }
        }
        val paths = ArrayList<String>()
        var length = size
        try {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { fd ->
                if (fd.statSize >= 0) length = fd.statSize
                val real = Os.readlink("/proc/self/fd/" + fd.fd)
                if (real.startsWith("/")) paths.add(real)
            }
        } catch (e: Exception) {
            Log.i("tegg", "tegg: export place not readable (${e.javaClass.simpleName})")
        }
        // The phone's own storage says the path in the document's id (`primary:Documents/x.md`).
        if (uri.authority == "com.android.externalstorage.documents") {
            val id = DocumentsContract.getDocumentId(uri)
            if (id.startsWith("primary:")) paths.add(File(Environment.getExternalStorageDirectory(), id.substring(8)).absolutePath)
        }
        // File systems keep whole seconds at worst, two on FAT.
        return Picked(uri, name, paths, length == 0L && modified >= since - 2000)
    }

    fun drop(context: Context, uri: Uri) {
        DocumentsContract.deleteDocument(context.contentResolver, uri)
    }

    /** Puts the bytes of `from` into the document; on a failure a new one is deleted, another gets its old bytes back. */
    fun copy(context: Context, from: File, uri: Uri, made: Boolean) {
        val resolver = context.contentResolver
        val old = if (made) null else File(from.parentFile, ".before")
        try {
            if (old != null) {
                val input = resolver.openInputStream(uri) ?: throw IOException("the document can't be read")
                input.use { i -> FileOutputStream(old).use { i.copyTo(it) } }
            }
            try {
                fill(context, from, uri)
            } catch (e: Exception) {
                try {
                    if (old == null) drop(context, uri) else fill(context, old, uri)
                } catch (e2: Exception) {
                    Log.e("tegg", "tegg: export undo failed (${e2.javaClass.simpleName})")
                }
                throw e
            }
        } finally {
            old?.delete()
        }
    }

    private fun fill(context: Context, from: File, uri: Uri) {
        val to = context.contentResolver.openFileDescriptor(uri, "wt") ?: throw IOException("the document can't be written")
        ParcelFileDescriptor.AutoCloseOutputStream(to).use { out ->
            FileInputStream(from).use { it.copyTo(out) }
            out.flush()
            try {
                out.fd.sync()
            } catch (e: IOException) {
                // A document that isn't a plain file (a pipe of a cloud app) can't be synced.
                if (to.statSize >= 0) throw e
            }
        }
    }
}

/**
 * The PDF of a note: `export.html` in a WebView that is never shown, served by the app's own request handler (`serve`),
 * then printed into a file by the WebView's print adapter. On the main thread; `done` gets null, `Timeout` or what failed.
 */
@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
class PdfPage(
    private val activity: Activity,
    private val url: String,
    private val serve: (WebResourceRequest) -> WebResourceResponse?,
    private val input: String,
    private val title: String,
    private val letter: Boolean,
    private val to: File,
    private val done: (String?) -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())
    private val cancel = CancellationSignal()
    private var view: WebView? = null
    private var file: ParcelFileDescriptor? = null
    private var printing = false

    private inner class Bridge {
        @JavascriptInterface
        fun input(): String = input

        @JavascriptInterface
        fun ready(ok: Boolean) {
            main.post { if (ok) print() else end("Timeout") }
        }
    }

    fun start() {
        val w = WebView(activity)
        view = w
        w.settings.javaScriptEnabled = true
        w.settings.allowFileAccess = false
        w.settings.allowContentAccess = false
        // The system's font size is for the screen, not for paper.
        w.settings.textZoom = 100
        w.addJavascriptInterface(Bridge(), "TeggExport")
        w.webViewClient = object : WebViewClient() {
            // Whatever the app doesn't serve gets an empty answer, never the network.
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
                serve(request) ?: WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                end("the page's renderer is gone")
                return true
            }
        }
        // Never attached, so it gets its size here: wide enough for the text area (170 mm at the screen's density).
        val px = (activity.resources.displayMetrics.density * 800).toInt()
        w.layout(0, 0, px, px)
        main.postDelayed({ if (!printing) end("Timeout") }, READY_MS)
        w.loadUrl(url)
    }

    private fun print() {
        val w = view ?: return
        if (printing) return
        printing = true
        main.postDelayed({ end("the print takes too long") }, PRINT_MS)
        try {
            val out = ParcelFileDescriptor.open(to, ParcelFileDescriptor.MODE_READ_WRITE or ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE)
            file = out
            val attributes = PrintAttributes.Builder()
                .setMediaSize(if (letter) PrintAttributes.MediaSize.NA_LETTER else PrintAttributes.MediaSize.ISO_A4)
                .setResolution(PrintAttributes.Resolution("tegg", "tegg", 300, 300))
                .setMinMargins(PrintAttributes.Margins(MARGIN, MARGIN, MARGIN, MARGIN))
                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                .build()
            PdfFile.write(w.createPrintDocumentAdapter(title), attributes, out, cancel) { end(it) }
        } catch (e: Exception) {
            end(e.toString())
        }
    }

    private fun end(error: String?) {
        val w = view ?: return
        view = null
        main.removeCallbacksAndMessages(null)
        if (error != null) cancel.cancel()
        try {
            file?.close()
        } catch (e: IOException) {
            Log.i("tegg", "tegg: export file already closed")
        }
        // After the callback that led here has returned.
        main.post { w.destroy() }
        done(error)
    }

    private companion object {
        const val READY_MS = 30_000L
        const val PRINT_MS = 60_000L

        /** 20 mm is 787 mils; a little less, as the page breaks count on the whole text area (v1-export §6.3) and the
         *  WebView rounds the paper to whole dots. */
        const val MARGIN = 780
    }
}
