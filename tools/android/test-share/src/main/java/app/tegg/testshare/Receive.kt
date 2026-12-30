package app.tegg.testshare

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.TextView
import org.json.JSONObject
import java.io.File

/**
 * Slice EX-P (docs/contracts/android-export.md §3, §5): a target of Tegg's share sheet. It keeps the bytes it got in
 * `files/received.bin` and, written last, what it learned in `files/received.json`:
 * `{ type, name, size, write, beside, folder }`. `write`: opening the document for writing; `beside`, `folder`: reading an
 * address beside the document, and its folder. Each is `open`, or the exception's name: `SecurityException` when there is no
 * access (read access is to that one file only), whether or not something is there.
 */
class Receive : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(TextView(this).apply { text = "receiver" })
        if (savedInstanceState != null) return
        val out = JSONObject().put("type", intent.type ?: JSONObject.NULL)
        val uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        if (uri != null) {
            try {
                contentResolver.query(uri, null, null, null, null)?.use { c ->
                    if (c.moveToFirst()) {
                        val name = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (name >= 0) out.put("name", c.getString(name))
                    }
                }
                val file = File(filesDir, "received.bin")
                contentResolver.openInputStream(uri)!!.use { i -> file.outputStream().use { i.copyTo(it) } }
                out.put("size", file.length())
            } catch (e: Exception) {
                out.put("error", e.toString())
            }
            out.put("write", opens(uri, "rw"))
            val parts = uri.pathSegments
            fun beside(segments: List<String>): Uri = uri.buildUpon().path("").apply { segments.forEach { appendPath(it) } }.build()
            out.put("beside", opens(beside(parts.dropLast(1) + "jiny.md"), "r"))
            out.put("folder", opens(beside(parts.dropLast(1)), "r"))
        }
        val tmp = File(filesDir, "received.json.tmp")
        tmp.writeText(out.toString())
        tmp.renameTo(File(filesDir, "received.json"))
    }

    private fun opens(uri: Uri, mode: String): String = try {
        contentResolver.openFileDescriptor(uri, mode).use { "open" }
    } catch (e: Exception) {
        e.javaClass.simpleName
    }
}
