package app.tegg.desktop

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Slice SH (FR-CAP-08 AC-7; android-share §2, §3.1): "Tegg" in the text selection menu. The source app starts this entry
 * for a result, and Android then puts the activity into that app's own task, `singleTask` or not; a `MainActivity` there
 * would be a second one, and moving its task back after Save would take the source app along. So this activity, which
 * shows nothing, hands the selected words to `MainActivity` in Tegg's task and finishes. It sets no result, so the source
 * app's text stays as it was.
 */
class SelectionActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // A recreated activity, or a start from Recents, holds an intent that was already handed over.
    if (savedInstanceState == null && (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) forward()
    // `Theme.NoDisplay`: it has to finish before it is resumed.
    finish()
  }

  private fun forward() {
    if (intent.action != Intent.ACTION_PROCESS_TEXT) return
    try {
      startActivity(
        Intent(this, MainActivity::class.java)
          .setAction(Intent.ACTION_PROCESS_TEXT)
          .setType("text/plain")
          // Null when the extra is missing or isn't text: the sheet then says there is nothing to take.
          .putExtra(Intent.EXTRA_PROCESS_TEXT, intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString())
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    } catch (e: RuntimeException) {
      // Extras another app built that can't be read: nothing is taken.
    }
  }
}
