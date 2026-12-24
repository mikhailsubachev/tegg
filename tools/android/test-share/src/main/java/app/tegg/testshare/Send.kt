package app.tegg.testshare

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/**
 * Slice SH (docs/contracts/android-share.md §12.1): sends one share to `target` and stays in front.
 *
 * `am start -n app.tegg.testshare/.Send --es spec <base64 of UTF-8 JSON>`, the JSON being
 * `{ target, action, type, text?, subject?, title?, processText?, editable?, forResult?, files?: [{ file, name }] }`.
 * With `forResult` a `SEND` or `SEND_MULTIPLE` is started for a result, as some apps share (Android then puts the
 * started activity into this app's task); a `PROCESS_TEXT` always is.
 */
class Send : Activity() {
    private var spec: JSONObject? = null
    private var sent = false
    private var source: EditText? = null
    private var result: TextView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        sent = savedInstanceState != null
        val extra = intent.getStringExtra("spec") ?: return
        spec = JSONObject(String(Base64.decode(extra, Base64.DEFAULT), Charsets.UTF_8))
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        layout.addView(TextView(this).apply { text = "sender" })
        if (spec!!.has("processText")) {
            source = EditText(this).apply {
                contentDescription = "source"
                setText(spec!!.getString("processText"))
            }
            layout.addView(source)
        }
        result = TextView(this)
        layout.addView(result)
        setContentView(layout)
    }

    override fun onPostResume() {
        super.onPostResume()
        val s = spec ?: return
        if (sent) return
        sent = true
        send(s)
    }

    private fun send(s: JSONObject) {
        val action = s.getString("action")
        val out = Intent(action).setPackage(s.getString("target")).setType(s.getString("type"))
        fun opt(key: String): String? = if (s.has(key)) s.getString(key) else null
        opt("text")?.let { out.putExtra(Intent.EXTRA_TEXT, it) }
        opt("subject")?.let { out.putExtra(Intent.EXTRA_SUBJECT, it) }
        opt("title")?.let { out.putExtra(Intent.EXTRA_TITLE, it) }
        val files = s.optJSONArray("files")
        if (files != null && files.length() > 0) {
            val uris = ArrayList<Uri>()
            for (i in 0 until files.length()) {
                val f = files.getJSONObject(i)
                val b = Uri.Builder().scheme("content").authority("app.tegg.testshare.files").appendPath(f.getString("file"))
                if (f.has("name") && !f.isNull("name")) b.appendQueryParameter("name", f.getString("name"))
                uris.add(b.build())
            }
            val clip = ClipData.newRawUri("", uris[0])
            for (i in 1 until uris.size) clip.addItem(ClipData.Item(uris[i]))
            out.clipData = clip
            out.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            if (action == Intent.ACTION_SEND_MULTIPLE) out.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
            else out.putExtra(Intent.EXTRA_STREAM, uris[0])
        }
        if (action == Intent.ACTION_PROCESS_TEXT) {
            out.putExtra(Intent.EXTRA_PROCESS_TEXT, s.getString("processText"))
            out.putExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, !s.optBoolean("editable", false))
            startActivityForResult(out, 1)
        } else if (s.optBoolean("forResult", false)) {
            startActivityForResult(out, 1)
        } else {
            startActivity(out)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        data?.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.let { source?.setText(it) }
        result?.text = "result:$resultCode"
    }
}
